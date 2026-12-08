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
const CREW = [
  { name: 'Victor', line: 'approving your limits since 6am', at: [-3.8, 1.4, -5.5] },
  { name: 'Mason', line: 'reconciling your ledger mid-air', at: [4.2, 1.1, -7] },
  { name: 'Support', line: 'answered before you asked', at: [-8.2, 2.3, -12] },
  { name: 'Risk', line: 'checking every swipe so you can fly', at: [8.6, 2, -13.5] },
  { name: 'Card ops', line: 'printing your next card at altitude', at: [2.8, 3.4, -18] },
];
const SIZE = 3.8;                 // a figure is built about 0.6 tall: this makes a flyer about 2.3 long
const WEAVE = 0.45, BOB = 0.3;    // how far each one drifts in its lane, side to side and up and down
const RING_R = 2.5, RING_Y = 1.32;
const TAG_H = 30;                 // the tag's height on screen, CSS pixels (its line, and its name under it)
const SAY = 4.6;                  // how long each one has the floor

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const HEAD = new THREE.IcosahedronGeometry(0.032, 1);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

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

/** The tag: a name in the mono caps the site uses for eyebrows, and the line under it. No box behind it. */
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
  c.width = W; c.height = H;
  // The line on top and the name under it, next to the figure: a line coming and going never moves the name.
  g.textAlign = 'center'; g.textBaseline = 'top';
  g.font = sans; g.fillStyle = 'rgba(233,237,244,.74)';
  g.fillText(line, W / 2, 0);
  g.font = mono; g.fillStyle = '#e9edf4';
  if ('letterSpacing' in g) g.letterSpacing = `${1.6 * scale}px`;
  g.fillText(nm, W / 2, 18 * scale);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  // Two sheets: the name alone (it stays) and the name with its line (when it is that one's turn to speak).
  const [c2, g2] = canvas2d(W, H);
  g2.textAlign = 'center'; g2.textBaseline = 'top';
  g2.font = mono; g2.fillStyle = '#e9edf4';
  if ('letterSpacing' in g2) g2.letterSpacing = `${1.6 * scale}px`;
  g2.fillText(nm, W / 2, 18 * scale);
  const t2 = new THREE.CanvasTexture(c2);
  t2.colorSpace = THREE.SRGBColorSpace;
  t2.minFilter = THREE.LinearFilter; t2.generateMipmaps = false;
  const mk = (map) => new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
  const full = new THREE.Sprite(mk(t)), only = new THREE.Sprite(mk(t2));
  for (const s of [full, only]) { s.renderOrder = 990; s.center.set(0.5, 0); s.frustumCulled = false; }
  return { full, only, w: W / scale, h: H / scale, nw: nw / scale + 8, maps: [t, t2] };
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
    const T = tag(who.name, who.line);
    root.add(T.full, T.only);
    return { ...who, i, g, lie, fig, mat, line, T, pose: new Float32Array(NP), p: new THREE.Vector3(), up: 0, say: 0, show: 0 };
  });
  K.root.add(root);
  return { root, list, psi: 0, ph: 0, th: 0, t: 0, turn: 0, k: 1 };
}

/** Take-off: the formation stands round the plane where it starts, and each flyer gathers out of a spark. */
export function resetGhosts(G, F) {
  G.psi = F.psi; G.ph = 0; G.th = 0; G.t = 0; G.turn = 0;
  G.speaker = null; G.sayT = SAY; G.lastI = -1;
  for (const H of G.list) { H.up = 0; H.say = 0; H.show = 0; H.clear = 1; H.sparked = false; H.g.visible = false; }
}

/**
 * Each frame. Why none of them ever passes through another, or through the plane:
 *   · every one keeps its own slot in a formation that is carried by the plane's position and a softened copy of its
 *     heading, turned only about the vertical. Turning a set of points about one of them keeps every distance among
 *     them, so the formation swings wide and late through a turn but nobody's distance to anybody changes;
 *   · the slots stand at least 5.5 m from the plane and 3.5 m from each other across the ground (at the narrowest
 *     screen, where the formation is drawn in toward the middle: `G.k`), more than a flyer's length plus both drifts
 *     (2.3 m and 2 × 0.45 m);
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

    // Flying pose: one arm reaching ahead, the other along the side, legs trailing, the scarf streaming.
    const P = H.pose;
    P.fill(0);
    P[SQ] = 1 + 0.015 * Math.sin(t * 2 + H.i);
    P[SW] = 2.85 + 0.06 * Math.sin(t * 1.3 + H.i); P[SW + 1] = -0.35;
    P[ELB] = 0.12; P[ELB + 1] = 0.25;
    P[OUT] = -0.1; P[OUT + 1] = 0.18;
    P[HIP] = 0.08 + 0.1 * Math.sin(t * 1.7 + H.i); P[HIP + 1] = -0.06 + 0.1 * Math.sin(t * 1.7 + H.i + 2);
    P[KNEE] = 0.25 + 0.15 * Math.sin(t * 1.7 + H.i + 0.5); P[KNEE + 1] = 0.35;
    P[ANK] = P[ANK + 1] = -0.5;
    P[LEAN] = -0.05;
    P[HY] = -G.ph * 0.3; P[HZ] = 0.85;
    P[WIND] = 1;
    posed(H.fig, P, t + H.i);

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
    H.rName = [sx - T.nw / 2, sy - 13, sx + T.nw / 2, sy];
    H.rFull = [sx - T.w / 2, sy - TAG_H, sx + T.w / 2, sy];
    H.roomName = behind ? 0 : roomFor(H.rName);
    H.roomFull = behind ? 0 : roomFor(H.rFull);
    H.u = u;
    for (const sprite of [T.full, T.only]) { sprite.position.copy(v2); sprite.scale.set(T.w * per, T.h * per, 1); }
  }

  // One speaks at a time, in turn: the next one round whose line has room on the frame (on an upright phone the
  // ones out at the sides keep to their names).
  if (!busy) G.sayT = (G.sayT ?? SAY) + dt;
  const cur = G.speaker;
  if (!busy && (G.sayT >= SAY || (cur && cur.roomFull < 0.99)) && G.t > 3) {
    const n = G.list.length;
    let next = null;
    for (let j = 1; j <= n; j++) { const H = G.list[((G.lastI ?? -1) + j) % n]; if (H.roomFull >= 0.99 && H.u >= 0.99) { next = H; break; } }
    G.speaker = next; G.sayT = 0;
    if (next) G.lastI = next.i;
  }
  for (const H of G.list) {
    const on = H === G.speaker && !busy;
    H.say = on ? Math.min(smooth(0, 0.6, G.sayT), 1 - smooth(SAY - 0.7, SAY, G.sayT)) : Math.max(0, H.say - dt * 2.5);
  }
  // No two tags over each other: the one speaking first, then the nearest; whichever would land on one already
  // placed gives way (softly).
  const order = G.list.slice().sort((a, b) => (b.say - a.say) || (a.dist - b.dist));
  const placed = [];
  for (const H of order) {
    const r = H.say > 0.01 ? H.rFull : H.rName;
    const hit = placed.some((b) => r[0] < b[2] + 22 && b[0] < r[2] + 22 && r[1] < b[3] + 9 && b[1] < r[3] + 9);   // (with room to fade before they meet)
    H.clear = lerp(H.clear ?? 1, hit ? 0 : 1, damp(hit ? 16 : 6, dt));
    H.show = lerp(H.show, H.roomName * H.u * (busy ? 0 : 1), damp(6, dt));
    if (!hit && H.show * H.clear * H.roomName > 0.05) placed.push(r);
    const o = H.show * H.clear * H.roomName;                           // (room as it is now: never past an edge)
    H.T.full.material.opacity = o * H.say * H.roomFull;
    H.T.only.material.opacity = o * (1 - H.say);
  }
}

/** Off: the crew go when the flight does. */
export function hideGhosts(G) {
  if (!G) return;
  for (const H of G.list) { H.g.visible = false; H.T.full.material.opacity = H.T.only.material.opacity = 0; }
}
