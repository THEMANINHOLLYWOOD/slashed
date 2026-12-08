// Slashed — the crew, flying with you (Spatial's flight).
//
// While the visitor flies, a few of the people at Slash who did the year's actual work fly along ahead of the plane:
// abstract figures cut like the Story figure (walker.js), drawn as translucent silver light (bright only at the
// edges, like folded paper held up to the moon), each with a small name over it and, in turn, a line about the work.
// They are not likenesses: the same paper figure for everyone, no faces, no pictures.
//
//   makeGhosts(K, S)          once, into the flight's kit
//   resetGhosts(G, F)         each take-off: they gather in place, from a spark, round the plane
//   stepGhosts(G, S, F, dt)   each frame, after the plane has moved
//
// Removable: delete this file and the lines in flight.js marked "ghosts".

import * as THREE from 'three';
import { clamp, lerp, damp, smooth, canvas2d } from './kit.js';
import { PAPER as C } from './rails.js';
import { figure, posed } from './walker.js';
import { SQ, HY, HZ, HIP, KNEE, ANK, SW, OUT, ELB, WIND, LEAN, NP } from './cast.js';

// Who flies, and where in the formation (metres, in the plane's own heading: x to its right, y up, z behind it).
// (Mason and Victor by name; the others stand for their teams. Change a name or a line here and nothing else.)
// They fly in three rows, as seen from the lens behind the plane: the nearest two low and to either side, the next two
// higher and further out, the last highest of all. Each row stands far enough above the one before it on screen that
// the names and lines over a row have the sky between them and the next row to themselves (about 100 px a row at the
// flight's 62° lens), so nobody's words land on anybody else.
const CREW = [
  { name: 'Victor', line: 'approving your limits since 6am', at: [-2.9, 0.7, -5.6] },
  { name: 'Mason', line: 'reconciling your ledger mid-air', at: [2.9, 0.5, -6] },
  { name: 'Support', line: 'answered before you asked', at: [-6.2, 2.7, -10.6] },
  { name: 'Risk', line: 'checking every swipe so you can fly', at: [6.4, 2.6, -11] },
  { name: 'Card ops', line: 'printing your next card at altitude', at: [2.8, 4.4, -16.8] },
];
const SIZE = 3.8;                 // a figure is built about 0.6 tall: this makes a flyer about 2.3 long
const WEAVE = 0.45, BOB = 0.3;    // how far each one drifts in its lane, side to side and up and down
const RING_R = 2.5, RING_Y = 1.32;
const TAG_H = 30;                 // the tag's height on screen, CSS pixels (its line, and its name under it)
const SAY = 4.6;                  // how long each one has the floor

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), B3 = new THREE.Box3();
const HEAD = new THREE.IcosahedronGeometry(0.032, 1);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The box round everything `obj` draws, in its own space. */
function localBox(obj) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), out = new THREE.Box3();
  obj.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    out.union(B3.copy(o.geometry.boundingBox).applyMatrix4(M4.multiplyMatrices(inv, o.matrixWorld)));
  });
  return out;
}

/** Where box `b` (in the space of matrix `m`) lands on screen, in CSS pixels [x0, y0, x1, y1]; null if behind the lens. */
function rectOf(b, m, cam, W, H) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < 8; k++) {
    v1.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(m).project(cam);
    if (v1.z > 1) return null;
    const x = (v1.x * 0.5 + 0.5) * W, y = (-v1.y * 0.5 + 0.5) * H;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
/** How far apart two screen rects are, in margins (`px` across, `py` up and down): 1 = by the margin, ≤ 0 = touching. */
const apart = (r, b, px, py) => Math.max((b[0] - r[2]) / px, (r[0] - b[2]) / px, (b[1] - r[3]) / py, (r[1] - b[3]) / py);

/** The flying pose: one arm reaching ahead, the other along the side, legs trailing, the scarf streaming. */
function flyPose(P, t, i, ph) {
  P.fill(0);
  P[SQ] = 1 + 0.015 * Math.sin(t * 2 + i);
  P[SW] = 2.85 + 0.06 * Math.sin(t * 1.3 + i); P[SW + 1] = -0.35;
  P[ELB] = 0.12; P[ELB + 1] = 0.25;
  P[OUT] = -0.1; P[OUT + 1] = 0.18;
  P[HIP] = 0.08 + 0.1 * Math.sin(t * 1.7 + i); P[HIP + 1] = -0.06 + 0.1 * Math.sin(t * 1.7 + i + 2);
  P[KNEE] = 0.25 + 0.15 * Math.sin(t * 1.7 + i + 0.5); P[KNEE + 1] = 0.35;
  P[ANK] = P[ANK + 1] = -0.5;
  P[LEAN] = -0.05;
  P[HY] = -ph * 0.3; P[HZ] = 0.85;
  P[WIND] = 1;
  return P;
}

const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform vec3 uCol;
uniform float uA;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  f = f * f;
  gl_FragColor = vec4(uCol * (0.12 + 0.95 * f) * uA, 1.0);
}`;

/**
 * The tag: a name in the mono caps the site uses for eyebrows, and the line over it. No box behind it. Two sheets of
 * one size, laid on one spot: the name (it stays) and the line (when it is that one's turn to speak), so a line coming
 * and going never moves or dims the name.
 */
function tag(name, line) {
  const scale = 2, H = TAG_H * scale;
  const [c, g] = canvas2d(4, 4);
  const mono = `500 ${10 * scale}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
  const sans = `400 ${12.5 * scale}px Inter, -apple-system, "Helvetica Neue", sans-serif`;
  g.font = sans;
  const lw = g.measureText(line).width;
  g.font = mono;
  const nm = name.toUpperCase(), nw = g.measureText(nm).width + nm.length * 1.6 * scale;
  const W = Math.ceil(Math.max(lw, nw) + 8 * scale);
  const sheet = (draw) => {
    const [cv, gg] = canvas2d(W, H);
    gg.textAlign = 'center'; gg.textBaseline = 'top';
    draw(gg);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    return t;
  };
  const tLine = sheet((gg) => { gg.font = sans; gg.fillStyle = 'rgba(233,237,244,.74)'; gg.fillText(line, W / 2, 0); });
  const tName = sheet((gg) => {
    gg.font = mono; gg.fillStyle = '#e9edf4';
    if ('letterSpacing' in gg) gg.letterSpacing = `${1.6 * scale}px`;
    gg.fillText(nm, W / 2, 18 * scale);
  });
  const mk = (map) => new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
  const said = new THREE.Sprite(mk(tLine)), named = new THREE.Sprite(mk(tName));
  for (const s of [said, named]) { s.renderOrder = 990; s.center.set(0.5, 0); s.frustumCulled = false; }
  return { line: said, name: named, w: W / scale, h: H / scale, nw: nw / scale + 8, lw: lw / scale + 8, maps: [tLine, tName] };
}

export function makeGhosts(K, S) {
  const root = new THREE.Group();
  root.name = 'ghosts';
  const list = CREW.map((who, i) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(0xdfe6f2) }, uA: { value: 0 } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const line = new THREE.LineBasicMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const fig = figure(C, '', K.owned);
    fig.root.traverse((o) => {
      if (o.isLineSegments) o.material = line;
      else if (o.isMesh) o.material = mat;
    });
    for (const m of fig.mats) m.dispose();
    // No face, no hat: the paper head (a box, with eyes) gives way to a small round light.
    for (const ch of fig.head.children) ch.visible = false;
    const head = new THREE.Mesh(HEAD, mat);
    head.position.set(0.004, 0.044, 0);
    fig.head.add(head);
    // Built standing and facing +x: turned to face the way the plane flies (-z), then laid out flat along it, head
    // first and a little raised, arms ahead (the way anyone flies in a dream).
    const g = new THREE.Group(), lie = new THREE.Group(), turn = new THREE.Group();
    turn.rotation.y = Math.PI / 2;
    turn.scale.setScalar(SIZE);
    lie.rotation.x = -Math.PI / 2 + 0.22;
    turn.add(fig.root); lie.add(turn); g.add(lie);
    g.visible = false;
    root.add(g);
    // (The room a flyer takes up, in its own space, in its flying pose: what the others' tags keep clear of.)
    const pose = flyPose(new Float32Array(NP), 0, i, 0);
    posed(fig, pose, 0);
    const box = localBox(g).expandByScalar(0.04);
    const T = tag(who.name, who.line);
    root.add(T.line, T.name);
    return { ...who, i, g, lie, fig, mat, line, T, box, pose, p: new THREE.Vector3(), up: 0, say: 0, show: 0 };
  });
  K.root.add(root);
  return { root, list, psi: 0, ph: 0, th: 0, t: 0, turn: 0, k: 1, planeBox: null };
}

/** Take-off: the formation stands round the plane where it starts, and each flyer gathers out of a spark. */
export function resetGhosts(G, F) {
  G.psi = F.psi; G.ph = 0; G.th = 0; G.t = 0; G.turn = 0;
  G.speaker = null; G.sayT = SAY; G.lastI = -1;
  for (const H of G.list) { H.up = 0; H.say = 0; H.show = 0; H.clear = 1; H.lineClear = 0; H.ls = 0; H.held = 0; H.sparked = false; H.g.visible = false; }
}

/**
 * Each frame. Why none of them ever passes through another, or through the plane:
 *   · every one keeps its own slot in a formation that is carried by the plane's position and a softened copy of its
 *     heading, turned only about the vertical. Turning a set of points about one of them keeps every distance among
 *     them, so the formation swings wide and late through a turn but nobody's distance to anybody changes;
 *   · a flyer takes up about 0.6 m across and 1.3 m along the way it flies (its `box`). The two in a row stand 2.3 m
 *     or more apart across it (at the narrowest screen, where the formation is drawn in toward the middle: `G.k`),
 *     more than a flyer's width plus both side-to-side drifts (0.6 + 2 × 0.45 m); the rows stand 4.6 m or more apart
 *     along it, and the nearest row 5.6 m ahead of the plane, more than a flyer's length and the plane's;
 *   · anything else they do is straight up or down (rising over a ring or a flight of cards ahead, keeping above the
 *     hills), which never brings two of them, or one and the plane, nearer across the ground;
 *   · and no slot is on the plane's own line (each is 1.1 m or more to one side), so its fire never goes through one.
 */
export function stepGhosts(G, S, F, dt) {
  const K = F.K, t = S.time;
  G.t += dt;
  // The formation draws in on a narrow screen (an upright phone sees little to either side).
  G.k = lerp(G.k, clamp((S.aspect || 1.6) / 1.3, 0.4, 1), damp(2, dt));
  G.psi += wrap(F.psi - G.psi) * damp(1.5, dt);
  G.ph = lerp(G.ph, F.ph, damp(2.2, dt));
  G.th = lerp(G.th, F.th, damp(1.8, dt));
  const c = Math.cos(G.psi), s = Math.sin(G.psi);
  // (None of them says anything while the flight's own message is up.)
  const busy = F.hud && F.hud.busy ? F.hud.busy() : false;
  const W = S.w_ || 1280, Hh = S.h_ || 800, f = Hh / 2 / Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2);
  // How much of a tag `r` (CSS px) the frame has room for: clear of its edges, and of the flight's own lines along the
  // top (the count) and the bottom (the hint).
  const roomFor = (r) => Math.min(smooth(10, 26, r[0]), smooth(10, 26, W - r[2]), smooth(64, 84, r[1]), smooth(90, 110, Hh - r[3]));
  const right = v3.setFromMatrixColumn(S.camera.matrixWorld, 0);

  for (const H of G.list) {
    const a = H.at, ox = a[0] * G.k + Math.sin(t * 0.62 + H.i * 1.9) * WEAVE, oz = a[2];
    // Plane-relative slot, turned by the softened heading (forward is -z at psi = 0).
    const x = F.p.x + c * ox + s * oz, z = F.p.z - s * ox + c * oz;
    let y = F.p.y + a[1] + Math.sin(t * 1.05 + H.i * 2.3) * BOB;
    // Over whatever stands ahead: a ring (its rim) or a flight of cards, by rising before reaching it.
    let lift = 0;
    for (const R of K.rings) {
      const d = Math.hypot(x - R.c.x, z - R.c.z), w = smooth(10, 4.8, d);
      if (w > 0) lift = Math.max(lift, (R.c.y + RING_R * RING_Y + 1.5 - y) * w);
    }
    for (const cd of F.cards) {
      if (cd.st !== 0) continue;
      const d = Math.hypot(x - cd.c.x, z - cd.c.z), w = smooth(10.5, 5.2, d);
      if (w > 0) lift = Math.max(lift, (cd.c.y + 2.8 - y) * w);
    }
    y += lift;
    // (hAt is the map's; the plane already keeps above it: this keeps a flyer off a hill beside its path.)
    y = Math.max(y, (F.ground ? F.ground(x, z) : 0) + 1.6);
    H.p.set(x, y, z);

    // Appear: a spark where the slot is, then the figure gathers out of it.
    H.up = Math.min(1, H.up + dt / 1.6 * (G.t > 0.5 + H.i * 0.22 ? 1 : 0));
    if (!H.sparked && H.up > 0) {
      H.sparked = true;
      for (let k = 0; k < 18; k++) K.fire.emit(x, y, z, (Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 2, (Math.random() - 0.5) * 2.4, 0.7 + Math.random() * 0.5, 0.3, 0.9);
    }
    const u = smooth(0, 1, H.up);
    H.g.visible = u > 0.002;
    H.g.position.copy(H.p);
    H.g.rotation.set(G.th * 0.5, G.psi, G.ph * 0.8 + Math.sin(t * 0.8 + H.i) * 0.08, 'YXZ');
    H.g.scale.setScalar(0.7 + 0.3 * u);
    H.mat.uniforms.uA.value = u;
    H.line.opacity = 0.22 * u;

    posed(H.fig, flyPose(H.pose, t, H.i, G.ph), t + H.i);

    // A thin wake of silver light off the feet.
    H.wake = (H.wake || 0) + dt * 9 * u;
    for (; H.wake >= 1; H.wake--) {
      v1.set(0, -0.05, 0.85).applyEuler(H.g.rotation).multiplyScalar(SIZE * 0.55).add(H.p);
      K.fire.emit(v1.x, v1.y, v1.z, (Math.random() - 0.5) * 0.3, 0.15, (Math.random() - 0.5) * 0.3, 0.55 + Math.random() * 0.3, 0.16, 0.35);
    }

    // The tag, over the head, a constant size on screen: the name, and its line when it is that one's turn.
    v2.copy(H.p); v2.y += 0.2;
    H.dist = S.camera.position.distanceTo(v2);
    const per = H.dist / f;                                              // metres per CSS pixel there
    v2.y += 6 * per;                                                     // and 6 px clear of the figure
    v1.copy(v2).project(S.camera);
    const sx = (v1.x * 0.5 + 0.5) * W, sy = (-v1.y * 0.5 + 0.5) * Hh, behind = v1.z > 1, T = H.T;
    // (A line near a side of the frame slides in to stay on it, still over its name.)
    const lx = clamp(sx, T.lw / 2 + 18, W - T.lw / 2 - 18);
    H.rName = [sx - T.nw / 2, sy - 13, sx + T.nw / 2, sy];
    H.rLine = [lx - T.lw / 2, sy - TAG_H, lx + T.lw / 2, sy - 15];
    H.roomName = behind ? 0 : roomFor(H.rName);
    H.roomLine = behind ? 0 : roomFor(H.rLine);
    H.u = u;
    for (const sprite of [T.line, T.name]) sprite.scale.set(T.w * per, T.h * per, 1);
    T.name.position.copy(v2);
    T.line.position.copy(v2).addScaledVector(right, (lx - sx) * per);
    // Where the figure itself is on screen (what the others' words keep off).
    H.g.updateMatrixWorld();
    H.rFig = u > 0.05 ? rectOf(H.box, H.g.matrixWorld, S.camera, W, Hh) : null;
  }

  // Words over a flyer are words nobody reads: every tag and line keeps clear of the other flyers (each one's figure
  // as it stands on screen), of the plane, and of the words already placed, and gives way (softly, with room to fade
  // before they meet) where it would not. Names first, nearest first; a line only where it is clear of all of that.
  if (!G.planeBox) G.planeBox = localBox(K.plane.g);
  const plane = rectOf(G.planeBox, K.plane.g.matrixWorld, S.camera, W, Hh);
  // How clear words at `r` are of all that: 1 or more, by the whole margin (24 × 10 px from other words, 14 × 9 from a
  // flyer or the plane); 0 or less, touching. What has given way waits for more than the margin to come back (no
  // flicker at the edge), and whatever the fades are doing, words are out altogether before anything touches them.
  const roomAmong = (H, r, words) => {
    let c = 9;
    for (const w of words) if (w.H !== H) c = Math.min(c, apart(r, w.r, 24, 10));
    if (plane) c = Math.min(c, apart(r, plane, 14, 9));
    for (const o of G.list) if (o !== H && o.rFig) c = Math.min(c, apart(r, o.rFig, 14, 9));
    return c;
  };
  const words = [];
  for (const H of G.list.slice().sort((a, b) => a.dist - b.dist)) {
    const c = roomAmong(H, H.rName, words), hit = c < (H.clear < 0.5 ? 2 : 1.3);
    H.clear = lerp(H.clear ?? 1, hit ? 0 : 1, damp(hit ? 16 : 6, dt));
    H.show = lerp(H.show, H.roomName * H.u * (busy ? 0 : 1), damp(6, dt));
    H.o = H.show * H.clear * H.roomName * smooth(0.1, 0.9, c);         // (room as it is now: never past an edge)
    H.named = !hit && H.o > 0.6;
    if (H.o > 0.02) words.push({ H, r: H.rName });
  }
  // A line may be said where its name is up and the line has the frame to itself (the line still going out from
  // whoever spoke last counts as in the way).
  for (const H of G.list) if (H.ls > 0.01) words.push({ H, r: H.rLine });
  for (const H of G.list) {
    H.cLine = roomAmong(H, H.rLine, words);
    H.free = H.named && H.roomLine >= 0.99 && H.cLine >= ((H.lineClear ?? 0) < 0.5 ? 2 : 1.3);
  }

  // One speaks at a time, in turn: the next one round whose line is free. One whose line stops being free (another
  // flyer has come in behind it, or it has run toward the edge) holds it back, and after a moment hands the turn on.
  if (!busy) G.sayT = (G.sayT ?? SAY) + dt;
  const cur = G.speaker;
  if (cur) cur.held = cur.free ? 0 : (cur.held || 0) + dt;
  if (!busy && G.t > 3 && (G.sayT >= SAY || (cur && cur.held > 0.8))) {
    const n = G.list.length;
    let next = null;
    for (let j = 1; j <= n; j++) { const H = G.list[((G.lastI ?? -1) + j) % n]; if (H.free && H.u >= 0.99 && H !== cur) { next = H; break; } }
    G.speaker = next;
    G.sayT = next ? 0 : SAY - 0.4;                                     // (nobody free: look again shortly)
    if (next) { G.lastI = next.i; next.held = 0; }
  }
  for (const H of G.list) {
    const on = H === G.speaker && !busy;
    H.say = on ? Math.min(smooth(0, 0.6, G.sayT), 1 - smooth(SAY - 0.7, SAY, G.sayT)) : Math.max(0, H.say - dt * 2.5);
    H.lineClear = lerp(H.lineClear ?? 0, H.free ? 1 : 0, damp(H.free ? 6 : 16, dt));
    H.ls = H.say * H.lineClear * H.roomLine * smooth(0.1, 0.9, H.cLine);
    H.T.name.material.opacity = H.o;
    H.T.line.material.opacity = H.o * H.ls;
  }
}

/** Off: the crew go when the flight does. */
export function hideGhosts(G) {
  if (!G) return;
  for (const H of G.list) { H.g.visible = false; H.T.line.material.opacity = H.T.name.material.opacity = 0; }
}
