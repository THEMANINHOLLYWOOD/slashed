// Slashed — the ways out of the sky (flight.js).
//
// Five silver portals stand in the air round the edge of the flight's map, each a tall opening leaning like the slash
// with its name over it: Story (the train), three of the reel's chapters (Volume, Countries, Your type) and the
// overview. Inside each, faintly, moves what it leads to: rails running in, bars rising, a globe turning, slashes
// going up, tiles in a wave. Lined up on one, the plane is drawn through its middle; through it, that portal's own
// passage plays over the screen (the rails rush in, the bars rise, the globe swallows the view, the slash opens, the
// tiles close in) into the dark, and out of the dark the page opens there (fly.js says where, from `dests`).
//
//   makePortals(K, groundAt)        the five, made once with the flight's kit: one draw for the frames, one for what
//                                   moves inside them, one for each name
//   setPortals(PT, dests)           which of them lead anywhere this time ({ id, kind, name } each), and their names
//   pullOf(PT, F)                   one lined up draws the plane through its middle: { psi, th, w } or null
//   stepPortals(PT, S, F, dt)       each frame: what moves in them, flown through, and the names (only near one, or
//                                   with the nose on it; clear of the plane, of the frame's edges, of the flight's own
//                                   lines and of each other)
//   passage(canvas, kind, opts)     the passage over the screen; `onCovered` once it is all but dark
//
// Removable: delete this file and the lines marked "portals" in flight.js, fly.js, ghosts.js, main.js and flight.css.

import * as THREE from 'three';
import { TAU, clamp, lerp, damp, smooth, canvas2d } from './kit.js';

const W = 6.6, H = 11, SHEAR = 0.34;      // the opening (metres), and how far its top leans over, like the slash
const CORNER = 0.9, TUBE = 0.13;           // its rounded corners, and the silver round it
const RING = 76, CLEAR = 6;                // how far out from the middle of the map, and the air under it
// Where round the map each stands (degrees, the way the rings' loop counts them), and the line over its name.
const SPOTS = {
  rails: { a: 40, kick: 'The train' },
  bars: { a: 112, kick: 'Chapter' },
  globe: { a: 184, kick: 'Chapter' },
  slash: { a: 256, kick: 'Chapter' },
  grid: { a: 328, kick: 'Back to' },
};
const KINDS = Object.keys(SPOTS);
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const m1 = new THREE.Matrix4();

/** The opening's edge: a rounded oblong, its top leaning over by SHEAR (local x across, y up). */
function outline(n) {
  const w = W / 2, h = H / 2, r = CORNER, s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  const pts = s.getSpacedPoints(n);
  pts.pop();
  return pts.map((p) => new THREE.Vector3(p.x + SHEAR * p.y, p.y, 0));
}

// ---------------------------------------------------------------- inside: what each one leads to, in hairlines

const MEM_V = /* glsl */`
  uniform float uGain[5];
  attribute float aId;
  varying vec2 vP;
  varying float vKind, vGain, vDist;
  void main() {
    vP = (uv - 0.5) * vec2(${W.toFixed(2)}, ${H.toFixed(2)});
    vKind = aId;                                  // (the five are in KINDS order: rails, bars, globe, slash, grid)
    vGain = uGain[int(aId + 0.5)];
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

const MEM_F = /* glsl */`
  uniform float uTime;
  uniform float uFog;
  varying vec2 vP;
  varying float vKind, vGain, vDist;
  const float PI = 3.14159265;
  // A hairline where d crosses 0, about px pixels wide whatever the distance.
  float ln(float d, float px) { float w = max(fwidth(d) * px, 1e-5); return 1.0 - smoothstep(0.0, w, abs(d)); }
  // Lines where x crosses a whole number.
  float lines(float x, float px) { float f = fract(x); return ln(min(f, 1.0 - f), px); }
  float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    if (vGain < 0.001) discard;
    vec2 p = vP;
    float t = uTime, pat = 0.0;
    int k = int(vKind + 0.5);
    if (k == 0) {
      // Rails: two running in to a far point, and the sleepers coming down them toward whoever looks in.
      float vy = 2.6, below = vy - p.y;
      if (below > 0.0) {
        float gw = 2.0 * below / (vy + ${(H / 2).toFixed(2)});
        pat += ln(abs(p.x) - gw, 1.3);
        float d = 7.0 / below;
        pat += 0.7 * lines(d - t * 1.4, 1.2) * step(abs(p.x), gw * 1.3) * smoothstep(0.4, 1.8, below);
      }
    } else if (k == 1) {
      // Volume: bars rising and falling, each to its own height.
      float bw = ${(W / 7).toFixed(3)};
      float i = floor((p.x + ${(W / 2).toFixed(2)}) / bw), cx = (i + 0.5) * bw - ${(W / 2).toFixed(2)};
      float top = -${(H / 2).toFixed(2)} + ${H.toFixed(2)} * (0.18 + 0.6 * (0.55 + 0.45 * sin(t * 1.25 + i * 2.1)) * (0.55 + 0.45 * hash(i + 3.0)));
      float inBar = step(abs(p.x - cx), bw * 0.34), under = step(p.y, top);
      pat += inBar * ln(p.y - top, 1.5);
      pat += 0.45 * under * ln(abs(p.x - cx) - bw * 0.34, 1.0);
      pat += 0.07 * inBar * under;
    } else if (k == 2) {
      // Countries: a globe turning, its meridians and its parallels (round in the air, not leaning with the opening).
      float R = 2.7;
      vec2 q = vec2(p.x + ${SHEAR.toFixed(2)} * p.y, p.y) - vec2(${(SHEAR * 0.5).toFixed(3)}, 0.5);
      float rr = length(q);
      pat += ln(rr - R, 1.3);
      if (rr < R) {
        float sl = q.y / R, cl = sqrt(max(1e-4, 1.0 - sl * sl));
        float lat = asin(clamp(sl, -1.0, 1.0)), lon = asin(clamp(q.x / (R * cl), -1.0, 1.0));
        pat += 0.6 * lines((lon + t * 0.45) / (PI / 6.0), 1.1) * smoothstep(0.98, 0.7, abs(sl));
        pat += 0.45 * lines(lat / (PI / 8.0), 1.1);
      }
    } else if (k == 3) {
      // Your type: three long slashes, a light running up each.
      float q = p.x - 0.42 * p.y;
      for (int j = 0; j < 3; j++) {
        float fj = float(j);
        float y = fract(p.y / ${H.toFixed(2)} - t * 0.24 + fj * 0.37);
        pat += ln(q - (fj - 1.0) * 1.65, 1.4) * (0.25 + 0.75 * smoothstep(0.0, 0.3, y) * smoothstep(1.0, 0.55, y));
      }
    } else {
      // The overview: a wall of tiles, a wave going out through them from the middle.
      vec2 g = p / 1.25, c = floor(g) + 0.5, f = abs(fract(g) - 0.5);
      float e = max(f.x, f.y), wave = 0.5 + 0.5 * sin(t * 2.1 - length(c) * 1.1);
      pat += ln(e - 0.4, 1.2) * (0.3 + 0.7 * wave * wave);
      pat += 0.06 * wave * step(e, 0.4);
    }
    // Far off, a pattern finer than the pixels would only shimmer: the opening keeps its edge and lets the rest go.
    pat *= smoothstep(0.32, 0.14, fwidth(p.x));
    float sd = sdBox(p, vec2(${(W / 2 - 0.1).toFixed(2)}, ${(H / 2 - 0.1).toFixed(2)}), ${CORNER.toFixed(2)});
    float inside = smoothstep(0.05, -0.2, sd);
    float rim = exp(sd * 7.0) * 0.3;
    float fog = exp(-pow(uFog * vDist, 2.0));
    float a = (pat * 0.42 + rim) * inside * vGain * fog;
    gl_FragColor = vec4(vec3(0.86, 0.89, 0.95) * a, 1.0);
  }`;

// ---------------------------------------------------------------- the names

const LS = 2;                                    // the sheet's pixels to a CSS pixel
const NAME = `400 ${26 * LS}px "ivypresto-display", "IvyPresto Display", "Instrument Serif", Georgia, serif`;
const KICK = `500 ${9.5 * LS}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
const PAD = 14;                                  // room round the words for their shadow (CSS px)

/** A name over a portal: its line in mono caps, the name under it in the display face. No box behind it. */
function paintName(P) {
  const kick = (P.dest.kicker || SPOTS[P.kind].kick).toUpperCase(), name = P.dest.name;   // (sky party: a figure's own line)
  const [, m] = canvas2d(4, 4);
  m.font = NAME; const nw = m.measureText(name).width / LS;
  m.font = KICK; const kw = (m.measureText(kick).width + kick.length * 2 * LS) / LS;
  const w = Math.ceil(Math.max(nw, kw) + PAD * 2), h = 52 + PAD * 2;
  if (!P.cv || P.cv.width !== w * LS) {
    [P.cv, P.g] = canvas2d(w * LS, h * LS);
    if (P.tex) P.tex.dispose();
    P.tex = new THREE.CanvasTexture(P.cv);
    P.tex.colorSpace = THREE.SRGBColorSpace;
    P.tex.minFilter = THREE.LinearFilter; P.tex.generateMipmaps = false;
    P.label.material.map = P.tex; P.label.material.needsUpdate = true;
  }
  const g = P.g;
  g.clearRect(0, 0, P.cv.width, P.cv.height);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 12 * LS; g.shadowOffsetY = 1 * LS;
  g.font = KICK; g.fillStyle = 'rgba(233,237,244,.62)';
  if ('letterSpacing' in g) g.letterSpacing = `${2 * LS}px`;
  g.fillText(kick, (w / 2) * LS, (PAD + 10) * LS);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.font = NAME; g.fillStyle = '#eef1f6';
  g.fillText(name, (w / 2) * LS, (PAD + 44) * LS);
  P.tex.needsUpdate = true;
  P.w = w; P.h = h;
  // (The faces may still be on their way: once they are in, the name is written again in them.)
  if (document.fonts && !(document.fonts.check(NAME) && document.fonts.check(KICK)) && !P.waiting) {
    P.waiting = true;
    Promise.all([document.fonts.load(NAME), document.fonts.load(KICK)]).then(() => { P.waiting = false; if (P.dest) paintName(P); }).catch(() => {});
  }
}

// ---------------------------------------------------------------- made once

export function makePortals(K, groundAt) {
  const root = new THREE.Group();
  root.name = 'portals';
  const list = KINDS.map((kind, i) => {
    const a = THREE.MathUtils.degToRad(SPOTS[kind].a);
    const n = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));       // out from the middle of the map
    const c = n.clone().multiplyScalar(RING);
    // Clear of the ground and the trees under the whole of it.
    const x = new THREE.Vector3().crossVectors(n, UP).normalize();
    let g = -Infinity;
    for (let u = -1; u <= 1.001; u += 0.2) for (let s = -1; s <= 1; s++) {
      g = Math.max(g, groundAt(c.x + x.x * u * (W / 2 + SHEAR * H / 2 + 1) + n.x * s * 3, c.z + x.z * u * (W / 2 + SHEAR * H / 2 + 1) + n.z * s * 3));
    }
    c.y = Math.max(g + CLEAR + H / 2, 14);
    const z = new THREE.Vector3().crossVectors(x, UP);
    const m = new THREE.Matrix4().makeBasis(x, UP, z).setPosition(c);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
    label.renderOrder = 995; label.center.set(0.5, 0); label.frustumCulled = false; label.visible = false;
    root.add(label);
    const top = new THREE.Vector3(SHEAR * (H / 2 + 0.35), H / 2 + 0.35, 0).applyMatrix4(m);
    return {
      i, kind, a, n, c, m, inv: m.clone().invert(), top, topY: c.y + H / 2 + TUBE, label,
      dest: null, z: 1, flash: 0, near: 0, o: 0, lift: 0, told: false, dist: 0,
      rect: [0, 0, 0, 0], word: null, cv: null, g: null, tex: null, w: 0, h: 0,
    };
  });
  for (const P of list) P.word = { H: null, r: P.rect };

  // The frames: one silver for all five.
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline(150), true, 'centripetal'), 150, TUBE, 6, true);
  const mat = K.std({ color: 0xc9cfda, roughness: 0.26, metalness: 0.8, flatShading: false, envMapIntensity: 1.15, emissive: 0xe3e9f6, emissiveIntensity: 0.08 });
  const frames = new THREE.InstancedMesh(tube, mat, list.length);
  for (const P of list) frames.setMatrixAt(P.i, P.m);
  frames.computeBoundingSphere();
  root.add(frames);

  // What moves inside them: one sheet each, all in one mesh (each sheet knows which it is and what it shows).
  const pos = [], uv = [], id = [], idx = [];
  for (const P of list) {
    const b = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const y = (v - 0.5) * H, x = (u - 0.5) * W + SHEAR * y;
      v1.set(x, y, 0).applyMatrix4(P.m);
      pos.push(v1.x, v1.y, v1.z); uv.push(u, v); id.push(P.i);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aId', new THREE.Float32BufferAttribute(id, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const gain = new Float32Array(list.length);
  const mem = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFog: { value: 0.0042 }, uGain: { value: gain } },
    vertexShader: MEM_V, fragmentShader: MEM_F,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  }));
  mem.renderOrder = 3;
  root.add(mem);
  K.root.add(root);

  const order = list.slice();
  return { root, list, frames, mem, gain, order, words: [], pull: { psi: 0, th: 0, w: 0, P: null }, byDist: (p, q) => p.dist - q.dist };
}

/** Which of them lead anywhere this flight: `dests` is [{ id, kind, name }]; a kind not among them stands dark and nameless. */
export function setPortals(PT, dests, F) {
  for (const P of PT.list) {
    const d = (dests || []).find((x) => x.kind === P.kind) || null;
    const same = P.dest && d && P.dest.name === d.name && P.dest.kicker === d.kicker;
    P.dest = d;
    P.flash = 0; P.near = 0; P.o = 0; P.lift = 0; P.told = false;
    P.z = F ? (v1.copy(F.p).applyMatrix4(P.inv).z || 1e-6) : 1;
    P.label.visible = !!d;
    P.label.material.opacity = 0;
    if (d && !same) paintName(P);
    // (one that leads nowhere this time is not there at all)
    m1.copy(P.m);
    if (!d) m1.makeScale(0, 0, 0);
    PT.frames.setMatrixAt(P.i, m1);
    PT.gain[P.i] = 0;
  }
  PT.frames.instanceMatrix.needsUpdate = true;
  PT.words.length = 0;
}

/**
 * Lined up on one (the plane's line meets the opening, or nearly, not far ahead), the plane is drawn through the middle
 * of it, more the nearer the edge it would have gone: { psi, th, w } to steer for, or null.
 */
export function pullOf(PT, F) {
  let best = null, bw = 0, near = 1e9;
  PT.lined = null;
  // (A line that is not the player's own, flight.js F.mine: none draws it in, and one it would meet, or pass close by,
  // steers it off to the side it is already on, clear of the frame.)
  const mine = F.mine !== false;
  for (const P of PT.list) {
    if (!P.dest || (mine && P.dest.figure)) continue;                 // (sky party: a figure leads nowhere, nor pulls)
    const l = v1.copy(F.p).applyMatrix4(P.inv), d = v2.copy(F.fw).transformDirection(P.inv);
    if (l.z * d.z >= 0 || Math.abs(l.z) > 34 || Math.abs(d.z) < 0.2) continue;
    const s = -l.z / d.z, cx = l.x + d.x * s, cy = l.y + d.y * s;
    const m = Math.max(Math.abs((cx - SHEAR * cy) / (W / 2)), Math.abs(cy / (H / 2)));
    if (!mine) {
      const w = smooth(32, 14, Math.abs(l.z)) * smooth(2.7, 2.1, m);
      // (over the top of it if its line would pass high in it or over it; otherwise out beside it, on the side it is on)
      const my = cy / (H / 2), mx = Math.abs((cx - SHEAR * cy) / (W / 2));
      if (w > bw) { bw = w; best = P; P.lz = l.z; P.side = Math.sign(cx - SHEAR * cy) || 1; P.over = my > 0.7 && my > mx ? cx : null; }
      continue;
    }
    // (lined up on it, some way off yet: the one to name)
    if (m < 1.15 && Math.abs(l.z) > 9 && Math.abs(l.z) < near) { near = Math.abs(l.z); PT.lined = P; }
    const w = smooth(18, 6, Math.abs(l.z)) * smooth(2, 1.25, m) * lerp(0.25, 0.7, smooth(0.45, 0.95, m));
    if (w > bw) { bw = w; best = P; P.lz = l.z; }
  }
  if (!best) return null;
  const out = PT.pull;
  if (!mine) {
    // Clear of it: for a point well over the top of it, or well out beside the opening at the height the plane is
    // flying, a little past it.
    if (best.over != null) v3.set(best.over, H / 2 + 3.5, -Math.sign(best.lz) * 3).applyMatrix4(best.m);
    else v3.set(best.side * (W / 2 + 7), 0, -Math.sign(best.lz) * 3).applyMatrix4(best.m);
    const dx = v3.x - F.p.x, dy = v3.y - F.p.y, dz = v3.z - F.p.z;
    out.psi = Math.atan2(-dx, -dz); out.th = best.over != null ? Math.max(F.th, Math.atan2(dy, Math.hypot(dx, dz))) : F.th; out.w = bw; out.P = null;
    return out;
  }
  // Aim for a point a little past the middle of it, so it is flown straight through.
  v2.set(0, 0, -Math.sign(best.lz)).transformDirection(best.m);
  v3.copy(best.c).addScaledVector(v2, 6);
  const dx = v3.x - F.p.x, dy = v3.y - F.p.y, dz = v3.z - F.p.z;
  out.psi = Math.atan2(-dx, -dz); out.th = Math.atan2(dy, Math.hypot(dx, dz)); out.w = bw; out.P = best;
  return out;
}

/**
 * Each frame, after the lens and the crew (ghosts.js leaves the plane's rect on screen as `planeRect`). `F.hud.portal`
 * is told the moment one is flown through; `F.portalWords` is where the names are, for the crew's to keep clear of.
 */
export function stepPortals(PT, S, F, dt) {
  const t = S.time, Hd = F.hud, passing = !!(Hd && Hd.passing && Hd.passing());
  PT.mem.material.uniforms.uTime.value = t;
  PT.mem.material.uniforms.uFog.value = S.scene.fog && S.scene.fog.density != null ? S.scene.fog.density : 0.0042;

  // ---- flown through: the opening flares, and the passage takes over (the flight layer)
  for (const P of PT.list) {
    if (!P.dest) continue;
    const l = v1.copy(F.p).applyMatrix4(P.inv);
    const inside = Math.abs(l.x - SHEAR * l.y) < W / 2 - 0.2 && Math.abs(l.y) < H / 2 - 0.2;
    // (only on the player's own line: one only watched, or the turn back's, never takes it anywhere. See pullOf.)
    if (!passing && F.mine !== false && Math.sign(l.z) !== Math.sign(P.z) && Math.abs(l.z) < 3 && inside) {
      P.flash = 1;
      F.flash = Math.max(F.flash || 0, 0.8);
      if (Hd && Hd.sound) Hd.sound('ring');
      if (P.dest.figure) { if (Hd && Hd.say) Hd.say(P.dest.say, 2.4); }  // (sky party: through a figure, it is said)
      else if (Hd && Hd.portal) Hd.portal(P.dest);
    }
    P.z = l.z || 1e-6;
    P.dist = S.camera.position.distanceTo(P.c);
    P.near = lerp(P.near, smooth(70, 12, P.dist), damp(3, dt));
    P.flash = Math.max(0, P.flash - dt * 1.4);
    PT.gain[P.i] = 1 + 0.7 * P.near + 3.5 * P.flash * P.flash;
  }
  for (const P of PT.list) if (!P.dest) PT.gain[P.i] = 0;

  // ---- lined up on one for the first time this flight: where it goes, said once
  const L = PT.lined;
  if (!passing && L && !L.told && Hd && Hd.say && !(Hd.busy && Hd.busy())) {
    L.told = true;
    Hd.say(`Through to ${L.dest.name}`, 1.8);
  }
  PT.lined = null;

  // ---- the names: a steady size on screen (a little larger near), over the top of the opening, never under the plane
  const W_ = S.w_ || 1280, H_ = S.h_ || 800, f = H_ / 2 / Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2);
  const G = F.K && F.K.ghosts, plane = G && G.planeRect ? G.planeRect : null;   // (ghosts.js: the plane on screen)
  const msg = Hd && Hd.busy && Hd.busy() ? MSG : null;
  if (msg) { MSG[0] = 0; MSG[1] = H_ * 0.23 - 6; MSG[2] = W_; MSG[3] = H_ * 0.23 + 46; }
  const band = Hd && Hd.band ? Hd.band() : null;                       // (flight.js: the HUD along the top, on screen)
  PT.order.sort(PT.byDist);
  PT.words.length = 0;
  for (const P of PT.order) {
    if (!P.dest) { P.o = 0; P.label.material.opacity = 0; P.label.visible = false; continue; }
    v1.copy(P.top).project(S.camera);
    const behind = v1.z > 1;
    const sx = (v1.x * 0.5 + 0.5) * W_, sy = (-v1.y * 0.5 + 0.5) * H_;
    const dist = S.camera.position.distanceTo(P.top), per = dist / f;
    const k = clamp(72 / Math.max(1, dist), 0.78, 1.25);             // (its size on screen, by how far)
    const w = P.w * k, h = P.h * k;
    // Never over the plane: where it would be (unlifted), it goes up past it instead, and down again once clear.
    const r = P.rect;
    r[0] = sx - w / 2; r[2] = sx + w / 2; r[3] = sy + 10; r[1] = r[3] - h;   // (the sheet's foot is shadow room)
    let want = 0;
    if (plane && !behind && r[0] < plane[2] + 12 && r[2] > plane[0] - 12 && r[3] > plane[1] - 10 && r[1] < plane[3] + 10) want = Math.min(160, r[3] - (plane[1] - 10));
    P.lift = lerp(P.lift, want, damp(want > P.lift ? 14 : 4, dt));
    r[3] = sy + 10 - P.lift; r[1] = r[3] - h;
    let room = behind ? 0 : Math.min(roomFor(r, W_, H_), underBand(r, band)) * smooth(175, 125, dist);
    if (msg) room *= smooth(0.2, 1, apart(r, msg, 24, 10));
    if (plane && !behind) room *= smooth(0.2, 1, apart(r, plane, 14, 9));   // (lifted as far as it goes and still on it)
    for (const w2 of PT.words) room *= smooth(0.1, 1, apart(r, w2.r, 24, 10));   // (a nearer name has the say)
    // Only near, or with the nose on it (within about 12°): otherwise the frame says enough, and the compass where.
    v2.subVectors(P.c, F.p);
    const pd = v2.length(), aim = pd > 1e-3 && F.fw ? v2.dot(F.fw) / pd : 0;
    room *= Math.max(smooth(46, 30, pd), smooth(0.972, 0.99, aim));
    if (passing) room = 0;
    P.o = lerp(P.o, room, damp(room > P.o ? 5 : 9, dt));
    P.label.material.opacity = P.o;
    P.label.visible = P.o > 0.003;                                     // (a name not showing is not drawn)
    P.label.scale.set(w * per, h * per, 1);
    // (where on screen it is, back in the air: straight up from the top of the opening, by the lift)
    P.label.position.copy(P.top);
    P.label.position.y += (P.lift - 10) * per;
    if (P.o > 0.02) PT.words.push(P.word);
  }
  F.portalWords = PT.words;
}

// (The message band, while there is a message; how far in a name stands from the screen's edges and the bands of the
// layer over it, 0 … 1; how far apart two rects are, in steps of px across or py down.)
const MSG = [0, 0, 0, 0];
const roomFor = (r, W_, H_) => Math.min(smooth(8, 24, r[0]), smooth(8, 24, W_ - r[2]), smooth(62, 82, r[1]), smooth(88, 108, H_ - r[3]));
/** Room for words at `r` (CSS px) under the HUD's pieces along the top (flight.js hud.band): none behind one, all of
 *  it 8 px clear below. (skyparty.js too) */
export function underBand(r, band) {
  let room = 1;
  if (band) for (const b of band) if (r[2] > b[0] - 8 && r[0] < b[2] + 8) room = Math.min(room, smooth(b[3] - 10, b[3] + 8, r[1]));
  return room;
}
const apart = (r, b, px, py) => Math.max((b[0] - r[2]) / px, (r[0] - b[2]) / px, (b[1] - r[3]) / py, (r[1] - b[3]) / py);

/** Off: the names go when the flight does. */
export function hidePortals(PT) {
  if (!PT) return;
  for (const P of PT.list) { P.o = 0; P.label.material.opacity = 0; }
  PT.words.length = 0;
}

// ---------------------------------------------------------------- the passage over the screen

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const eIn = (x) => { x = clamp(x); return x * x * x; };
const eOut = (x) => { x = 1 - clamp(x); return 1 - x * x * x; };
const SIL = (a) => `rgba(233,237,244,${clamp(a).toFixed(3)})`;
const hash = (n) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
const END = 1.25;                                // by here every passage is dark
const COVER = 0.95;                              // and from here the page may start its own dark over it

const PASS = {
  /**
   * Story: the line runs in from under the screen to a far point, its sleepers rush down it, and the world closes in
   * round it until only the far point is left, and then not that.
   */
  rails: {
    draw(g, w, h, t) {
      const cx = w / 2, vy = h * 0.42, base = h * 1.06, gauge = Math.min(w * 0.36, 300);
      g.fillStyle = `rgba(0,0,0,${(0.3 * ease(t / 0.3)).toFixed(3)})`;
      g.fillRect(0, 0, w, h);
      const grow = eOut(t / 0.32), a = 1 - ease((t - 0.95) / 0.3);
      g.lineCap = 'round';
      const D0 = 1.4, run = t * 5 + t * t * 9, N = 30;
      for (let k = 0; k < N; k++) {
        const d = (((k - run) % N) + N) % N, s = D0 / (D0 + d);
        const y = vy + (base - vy) * s;
        if (y < lerp(base, vy, grow) + 1) continue;                  // (not past where the rails have reached)
        const hw = gauge * s * 1.22;
        g.strokeStyle = SIL(0.8 * a * smooth(N, N - 5, d) * (0.45 + 0.55 * s));
        g.lineWidth = 1 + 2.4 * s;
        g.beginPath(); g.moveTo(cx - hw, y); g.lineTo(cx + hw, y); g.stroke();
      }
      g.strokeStyle = SIL(0.9 * a); g.lineWidth = 1.6;
      for (const sd of [-1, 1]) {
        const x0 = cx + sd * gauge;
        g.beginPath(); g.moveTo(x0, base); g.lineTo(lerp(x0, cx, grow), lerp(base, vy, grow)); g.stroke();
      }
      // (the dark closing in round the far point: the line goes first from the near end)
      const diag = Math.hypot(w, Math.max(vy, h - vy)), R1 = diag * 1.3 * (1 - ease(t / 1.05)) + 3;
      const dk = g.createRadialGradient(cx, vy, R1 * 0.3, cx, vy, R1);
      dk.addColorStop(0, 'rgba(0,0,0,0)'); dk.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = dk; g.fillRect(0, 0, w, h);
      // (the far point, where the line goes)
      const r = 2 + 10 * ease(t / 0.8);
      const gr = g.createRadialGradient(cx, vy, 0, cx, vy, r * 4);
      gr.addColorStop(0, SIL(0.8 * a * grow)); gr.addColorStop(1, SIL(0));
      g.fillStyle = gr; g.fillRect(cx - r * 4, vy - r * 4, r * 8, r * 8);
    },
  },

  /** Volume: bars rise out of the bottom of the screen, each to its own height, and then all the way into the dark. */
  bars: {
    init(w) {
      const n = Math.max(7, Math.round(w / 62)), bars = [];
      for (let i = 0; i < n; i++) bars.push({ s: 0.03 + 0.3 * hash(i + 1), r: 0.22 + 0.55 * hash(i + 11) });
      return { n, bars };
    },
    draw(g, w, h, t, st) {
      g.fillStyle = `rgba(0,0,0,${(0.3 * ease(t / 0.4)).toFixed(3)})`;
      g.fillRect(0, 0, w, h);
      const bw = w / st.n, capA = 0.9 * (1 - ease((t - 0.95) / 0.3));
      for (let i = 0; i < st.n; i++) {
        const b = st.bars[i];
        const h1 = b.r * h * eOut((t - b.s) / 0.5);
        const hh = lerp(h1, h * 1.04, ease((t - 0.45 - b.s * 0.6) / 0.45));
        if (hh <= 0.5) continue;
        const x = i * bw, y = h - hh;
        g.fillStyle = '#000';
        g.fillRect(x - 0.5, y, bw + 1, hh + 1);
        g.fillStyle = SIL(capA);
        g.fillRect(x + 3, y, bw - 6, 1.5);
        g.fillStyle = SIL(capA * 0.16);
        g.fillRect(x + 3, y, 1, hh); g.fillRect(x + bw - 4, y, 1, hh);
      }
    },
  },

  /** Countries: a globe comes up out of the middle, turning, and grows until the screen is inside it. */
  globe: {
    init() {
      const pins = [];
      for (let i = 0; i < 14; i++) pins.push({ lat: (hash(i + 5) - 0.5) * 2.2, lon: hash(i + 17) * TAU });
      return { pins };
    },
    draw(g, w, h, t, st) {
      const cx = w / 2, cy = h / 2, diag = Math.hypot(w, h) / 2;
      g.fillStyle = `rgba(0,0,0,${(0.28 * ease(t / 0.4)).toFixed(3)})`;
      g.fillRect(0, 0, w, h);
      // (growing by the same factor every moment: it comes on at one steady speed, as if flown into)
      const R = 24 * Math.pow((diag * 1.3) / 24, clamp(t / 1.1));
      g.fillStyle = '#000';
      g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
      const a = ease(t / 0.12) * (1 - ease((R / diag - 0.8) / 0.5));
      if (a <= 0.003) return;
      const spin = t * 1.5;
      g.lineWidth = 1.2;
      g.strokeStyle = SIL(0.85 * a);
      g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
      for (let k = 0; k < 12; k++) {
        const lon = (k * Math.PI) / 6 + spin, c = Math.cos(lon), s = Math.sin(lon);
        if (c < 0) continue;                                          // (the far side)
        g.strokeStyle = SIL(a * (0.2 + 0.5 * c));
        g.beginPath();
        if (s >= 0) g.ellipse(cx, cy, R * s + 0.01, R, 0, -Math.PI / 2, Math.PI / 2, false);
        else g.ellipse(cx, cy, -R * s + 0.01, R, 0, Math.PI / 2, Math.PI * 1.5, false);
        g.stroke();
      }
      g.strokeStyle = SIL(0.4 * a);
      for (let k = -3; k <= 3; k++) {
        const lat = (k * Math.PI) / 8, y = cy - R * Math.sin(lat), hw = R * Math.cos(lat);
        g.beginPath(); g.moveTo(cx - hw, y); g.lineTo(cx + hw, y); g.stroke();
      }
      // (and here and there, a country lit)
      for (const p of st.pins) {
        const lon = p.lon + spin, c = Math.cos(lon);
        if (c < 0.15) continue;
        const x = cx + R * Math.cos(p.lat) * Math.sin(lon), y = cy - R * Math.sin(p.lat);
        g.fillStyle = SIL(a * c);
        g.beginPath(); g.arc(x, y, 1.2 + R * 0.012, 0, TAU); g.fill();
      }
    },
  },

  /** Your type: one slash cuts the screen, and opens along its line into the dark. */
  slash: {
    draw(g, w, h, t) {
      const cx = w / 2, cy = h / 2, L = Math.hypot(w, h);
      const n0 = Math.hypot(0.42, 1), dx = 0.42 / n0, dy = -1 / n0;   // along it: up and leaning right
      const nx = -dy, ny = dx;                                          // across it
      g.fillStyle = `rgba(0,0,0,${(0.3 * ease(t / 0.3)).toFixed(3)})`;
      g.fillRect(0, 0, w, h);
      const cut = eOut(t / 0.26), hw = eIn((t - 0.2) / 0.95) * L * 0.62;
      const x0 = cx - dx * L * 0.6, y0 = cy - dy * L * 0.6;
      const x1 = lerp(x0, cx + dx * L * 0.6, cut), y1 = lerp(y0, cy + dy * L * 0.6, cut);
      if (hw > 0.5) {
        g.fillStyle = '#000';
        g.beginPath();
        g.moveTo(x0 + nx * hw, y0 + ny * hw); g.lineTo(x1 + nx * hw, y1 + ny * hw);
        g.lineTo(x1 - nx * hw, y1 - ny * hw); g.lineTo(x0 - nx * hw, y0 - ny * hw);
        g.closePath(); g.fill();
      }
      const ea = 1 - ease((t - 0.6) / 0.45);
      g.lineCap = 'round';
      for (const sd of hw > 0.5 ? [-1, 1] : [0]) {
        g.strokeStyle = SIL(0.95 * ea); g.lineWidth = 1.8;
        g.shadowColor = SIL(0.8 * ea); g.shadowBlur = 14;
        g.beginPath(); g.moveTo(x0 + sd * nx * hw, y0 + sd * ny * hw); g.lineTo(x1 + sd * nx * hw, y1 + sd * ny * hw); g.stroke();
      }
      g.shadowBlur = 0;
      // (two fainter ones beside it as it cuts)
      const ec = 0.35 * (1 - ease(t / 0.45));
      if (ec > 0.005) for (const off of [-46, 52]) {
        g.strokeStyle = SIL(ec); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0 + nx * off, y0 + ny * off); g.lineTo(lerp(x0, x1, 0.9) + nx * off, lerp(y0, y1, 0.9) + ny * off); g.stroke();
      }
    },
  },

  /** The overview: its tiles come in from the middle out, each turning up in its place, until they are a wall of dark. */
  grid: {
    init(w, h) {
      const s = Math.max(52, Math.round(Math.min(w, h) / 6)), cols = Math.ceil(w / s) + 1, rows = Math.ceil(h / s) + 1;
      const ox = (w - cols * s) / 2, oy = (h - rows * s) / 2, far = Math.hypot(w, h) / 2, tiles = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = ox + (i + 0.5) * s, y = oy + (j + 0.5) * s;
        tiles.push({ x, y, d: 0.05 + (Math.hypot(x - w / 2, y - h / 2) / far) * 0.58 + hash(i * 31 + j) * 0.05 });
      }
      return { s, tiles };
    },
    draw(g, w, h, t, st) {
      g.fillStyle = `rgba(0,0,0,${(0.28 * ease(t / 0.3)).toFixed(3)})`;
      g.fillRect(0, 0, w, h);
      const s = st.s;
      g.lineWidth = 1;
      for (const T of st.tiles) {
        const u = (t - T.d) / 0.38;
        if (u <= 0) continue;
        const k = eOut(u), z = s * lerp(0.35, 1.03, k), r = lerp(12, 0, k);
        g.globalAlpha = clamp(u * 3);
        g.fillStyle = '#000';
        g.beginPath();
        if (g.roundRect) g.roundRect(T.x - z / 2, T.y - z / 2, z, z, r); else g.rect(T.x - z / 2, T.y - z / 2, z, z);
        g.fill();
        g.globalAlpha = 1;
        const ea = 0.6 * (1 - ease((u - 0.55) / 0.5));
        if (ea > 0.005) { g.strokeStyle = SIL(ea); g.stroke(); }
      }
      g.globalAlpha = 1;
    },
  },

  /** With less motion asked for: only the dark. */
  fade: { draw(g, w, h, t) { g.fillStyle = `rgba(0,0,0,${ease(t / 0.3).toFixed(3)})`; g.fillRect(0, 0, w, h); } },
};

/**
 * Plays `kind`'s passage over `cv` (a canvas over the whole screen). `onCovered` is called once it is all but dark
 * (the page may lay its own dark over it then); it stays dark until stopped. Returns { stop(soft, done) }: `soft`
 * fades it off over the picture again (the way on was refused), then calls `done`.
 */
export function passage(cv, kind, { reduced = false, onCovered = null } = {}) {
  const touch = matchMedia('(pointer: coarse)').matches;
  const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
  const w = innerWidth, h = innerHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  cv.style.transition = ''; cv.style.opacity = '1';
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const P = reduced ? PASS.fade : PASS[kind] || PASS.fade;
  const st = P.init ? P.init(w, h) : null;
  const cover = reduced ? 0.3 : COVER, end = reduced ? 0.32 : END;
  const t0 = performance.now();
  let raf = 0, told = false, stopped = false;
  const frame = (now) => {
    if (stopped) return;
    const t = (now - t0) / 1000;
    g.clearRect(0, 0, w, h);
    P.draw(g, w, h, t, st);
    if (t > end - 0.15) { g.fillStyle = `rgba(0,0,0,${ease((t - (end - 0.15)) / 0.15).toFixed(3)})`; g.fillRect(0, 0, w, h); }
    if (!told && t >= cover) { told = true; if (onCovered) onCovered(); }
    if (t < end + 0.1) raf = requestAnimationFrame(frame);           // (and past that, it is dark and stays so)
  };
  raf = requestAnimationFrame(frame);
  return {
    stop(soft = false, done = null) {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      if (!soft) { g.clearRect(0, 0, w, h); if (done) done(); return; }
      cv.style.transition = 'opacity .5s ease';
      cv.style.opacity = '0';
      setTimeout(() => { g.clearRect(0, 0, w, h); cv.style.transition = ''; cv.style.opacity = '1'; if (done) done(); }, 520);
    },
  };
}
