// Wrapped — things to ride at a stop (Story, out of the train): a hot-air balloon, the biplane, a dune buggy, a
// scooter and a skateboard, folded from the same card as the train.
//
// Out of the train, "Ride something" in the slash menu (or V) opens a tray of the five. Pick one and it unfolds at your feet and you are
// on it, and on AUTOPILOT: the ground ones go round the track laid along the front of the page (a road with a dashed
// line down it), the balloon and the plane round a loop in the sky over the stop. Any move of your own (a tap on the
// ground, the keys, up or down) takes the controls: you go where you tap, at that vehicle's own pace, round the
// cards and inside the page (the two flying ones anywhere over it). Back on track (or doing nothing for a moment
// near the track) puts the autopilot back on. Get out (or V) stops, lands if you are flying, and sets you down.
//
// The space bar (or a tap of the vehicle's own button) is its trick: a hop on the ground ones, a blast of the burner
// in the balloon (up, in a cloud of smoke), a roll in the plane. The balloon trails 3D smoke from its crown, the plane
// from its tail, and the buggy throws up dust.
//
// Together: what you ride goes out with where you are (court.js `fg`: r, y, b, p), so everyone out at the stop sees
// you go by in it, and you see them. Riding needs nobody else.
//
//   const garage = new Garage(journey, { stage(), together, sfx })
//   garage.court = court        (it rides the court's stop, and draws the others the court has heard from)
//   garage.tick(dt)             each frame in Story, after the court's
//   garage.off()                out of Story
//
// Removable: delete this file and its lines in main.js ("vehicles"), the ride hooks in walker.js (`ride`, `unride`,
// `wish`) and the `ride` lines in court.js.

import * as THREE from 'three';
import { posed, strideOf, PACE } from './walker.js';
import { HY, HZ, LEAN, TWIST, HIP, SPREAD, KNEE, SW, OUT, ELB, WIND } from './cast.js';
import { RAILKIT, PAPER as C, paperTex } from './rails.js';
import { paperKit, plane as buildPlane } from './plane.js';
import { INKS } from './together.js';
import { ic } from './icons.js';
import { bake } from './bake.js';

const { FLOOR, SIDE, FRONT } = PACE;
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * The five. `v` cruising pace (units a second; a figure walks at 0.42), `top` flat out, `turn` how fast it can come
 * round (radians a second), `air` whether it flies, `seat` where the rider is in its own terms (+x its nose) and how
 * (`sit`, `stand` side-on, `scoot`, `basket`), and `yaw` which way the rider faces on it.
 */
export const RIDES = {
  balloon: { name: 'Balloon', long: 'hot-air balloon', air: true, v: 0.42, top: 0.62, turn: 1.0, seat: [0, 0.012, 0], pose: 'basket' },
  plane:   { name: 'Plane', long: 'plane', air: true, v: 1.35, top: 1.95, turn: 1.7, seat: [-0.1, -0.054, 0], pose: 'sit' },
  buggy:   { name: 'Buggy', long: 'dune buggy', v: 1.2, top: 1.6, turn: 2.8, seat: [-0.025, -0.031, 0], pose: 'sit' },
  scooter: { name: 'Scooter', long: 'scooter', v: 0.95, top: 1.25, turn: 3.4, seat: [-0.025, 0.036, 0], pose: 'scoot' },
  skate:   { name: 'Skateboard', long: 'skateboard', v: 0.85, top: 1.15, turn: 3.2, seat: [0, 0.043, 0], pose: 'stand', yaw: Math.PI / 2 },
};
export const KINDS = Object.keys(RIDES);
const TRICK = { balloon: 'Burner', plane: 'Roll', buggy: 'Hop', scooter: 'Hop', skate: 'Ollie' };

// Where the ground track runs: a loop along the open front of the page (between the line and the front row of cards,
// which stand at z −0.95), two straights joined by a turn at each end.
const TRACK = { L: 2.62, zf: -0.48, zb: -0.76, w: 0.12 };
// The loops in the sky over the stop (their middle, how far out along and across, how high, how much it rises and falls).
const SKY = {
  plane:   { cx: 0, cz: -1.85, rx: 2.9, rz: 1.3, y: 1.35, dy: 0.22, k: 2 },
  balloon: { cx: 0.2, cz: -2.0, rx: 2.3, rz: 0.95, y: 1.05, dy: 0.32, k: 1 },
};
const AIR = { x: 4.3, z0: -4.4, z1: 0.9, y0: 0.12, y1: 2.6 };     // as far as a flying one goes from the stop's middle
const G = 6.4;                                                    // a hop comes down like the figure's jump
const GRAV = G;
const BEAT_IDLE = 1.5;                                            // seconds of doing nothing near the track before it takes over again
// On wheels: from its front wheels to its back ones (L), and from side to side (T: 0 for one line of wheels), for
// tipping it with the ground under it.
const BASE = { skate: { L: 0.124, T: 0.05 }, scooter: { L: 0.173, T: 0 }, buggy: { L: 0.187, T: 0.176 } };

// ---------------------------------------------------------------- the tracks

/** A closed path through points `P` ([x, y, z] each), with its length so far at each point, and a pace cap by curve. */
function path(P, lat) {
  const n = P.length, L = new Float32Array(n + 1), cap = new Float32Array(n);
  for (let i = 1; i <= n; i++) { const a = P[i - 1], b = P[i % n]; L[i] = L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n];
    const h1 = Math.atan2(b[2] - a[2], b[0] - a[0]), h2 = Math.atan2(c[2] - b[2], c[0] - b[0]);
    const ds = (Math.hypot(b[0] - a[0], b[2] - a[2]) + Math.hypot(c[0] - b[0], c[2] - b[2])) / 2 || 1e-3;
    const k = Math.abs(wrap(h2 - h1)) / ds;                        // curvature
    cap[i] = k > 1e-3 ? Math.sqrt(lat / k) : 99;
  }
  return { P, L, len: L[n], cap, n };
}
/** Where on path T distance s is: x, y, z and the heading there. */
function at(T, s, out = {}) {
  s = ((s % T.len) + T.len) % T.len;
  let lo = 0, hi = T.n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T.L[m] <= s) lo = m; else hi = m; }
  const a = T.P[lo], b = T.P[(lo + 1) % T.n], k = (s - T.L[lo]) / ((T.L[lo + 1] - T.L[lo]) || 1);
  out.x = lerp(a[0], b[0], k); out.y = lerp(a[1], b[1], k); out.z = lerp(a[2], b[2], k);
  out.h = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  out.i = lo;
  return out;
}
/** The distance along T nearest to (x, z) (and y, if given), and how far off it is; near s0 if given. */
function nearest(T, x, z, y = null, s0 = null, win = 0.8) {
  let best = 0, bd = Infinity;
  const check = (i) => {
    const a = T.P[i], b = T.P[(i + 1) % T.n];
    const dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1e-9;
    const u = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / l2);
    const px = a[0] + dx * u, pz = a[2] + dz * u, py = lerp(a[1], b[1], u);
    const d = Math.hypot(x - px, z - pz, y == null ? 0 : (y - py) * 0.6);
    if (d < bd) { bd = d; best = T.L[i] + u * (T.L[i + 1] - T.L[i]); }
  };
  if (s0 == null) for (let i = 0; i < T.n; i++) check(i);
  else {
    const i0 = at(T, s0).i, span = Math.ceil(win / (T.len / T.n));
    for (let k = -span; k <= span; k++) check(((i0 + k) % T.n + T.n) % T.n);
  }
  return { s: best, d: bd };
}
function groundTrack() {
  const { L, zf, zb } = TRACK, r = (zf - zb) / 2, zc = (zf + zb) / 2, P = [], y = FLOOR;
  const step = 0.04;
  for (let x = -L; x < L; x += step) P.push([x, y, zf]);
  for (let k = 0; k < 14; k++) { const f = (k / 14) * Math.PI; P.push([L + r * Math.sin(f), y, zc + r * Math.cos(f)]); }
  for (let x = L; x > -L; x -= step) P.push([x, y, zb]);
  for (let k = 0; k < 14; k++) { const f = (k / 14) * Math.PI; P.push([-L - r * Math.sin(f), y, zc - r * Math.cos(f)]); }
  return path(P, 2.2);
}
function skyTrack(o) {
  const P = [], n = 160;
  for (let k = 0; k < n; k++) { const f = (k / n) * TAU; P.push([o.cx + o.rx * Math.cos(f), o.y + o.dy * Math.sin(f * o.k), o.cz - o.rz * Math.sin(f)]); }
  return path(P, 9);
}

// ---------------------------------------------------------------- smoke: puffs of card-white cotton

/** Smoke you can walk round: low-poly puffs that rise (or hang), swell and shrink away, all one draw. */
// The smoke's material, made once and kept: a disposed material's program is compiled again at the next stop.
const puffMat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, flatShading: true, envMapIntensity: 0.4 });

class Puffs {
  constructor(parent, n, reduced, mat = puffMat()) {
    this.n = n; this.reduced = reduced;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.m = new THREE.InstancedMesh(geo, mat, n);
    this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.m.frustumCulled = false; this.m.castShadow = false; this.m.receiveShadow = false;
    this.m.count = 0;
    parent.add(this.m);
    this.list = [];
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.Pv = new THREE.Vector3(); this.Sv = new THREE.Vector3(); this.Cl = new THREE.Color();
  }
  /** A puff at x, y, z going v, `s` its size full grown, alive `life` seconds, `col` [r, g, b] 0…1, `up` how it rises. */
  emit(x, y, z, vx, vy, vz, s, life, col, up = 0.25) {
    if (this.reduced && Math.random() < 0.6) return;
    if (this.list.length >= this.n) this.list.shift();
    this.list.push({ x, y, z, vx, vy, vz, s, life, age: 0, col, up, rx: Math.random() * TAU, ry: Math.random() * TAU, spin: (Math.random() - 0.5) * 1.5 });
  }
  step(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) { L.splice(i, 1); continue; }
      const k = damp(1.6, dt);
      p.vx -= p.vx * k; p.vz -= p.vz * k; p.vy += (p.up - p.vy) * k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.spin * dt;
    }
    const M = this.M, Q = this.Q, E = this.E, P = this.Pv, S = this.Sv, Cl = this.Cl;
    for (let i = 0; i < L.length; i++) {
      const p = L[i], u = p.age / p.life;
      const s = p.s * (0.35 + 0.65 * Math.min(1, u * 4)) * (1 - smooth(0.55, 1, u));
      M.compose(P.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.rx, p.ry, 0)), S.set(s, s * 0.86, s));
      this.m.setMatrixAt(i, M);
      const g = 1 - 0.35 * u;                                     // whiter fresh, greyer as it goes
      this.m.setColorAt(i, Cl.setRGB(p.col[0] * g, p.col[1] * g, p.col[2] * g));
    }
    this.m.count = L.length;
    this.m.instanceMatrix.needsUpdate = true;
    if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true;
  }
  clear() { this.list.length = 0; this.m.count = 0; }
}
const WHITE = [0.93, 0.94, 0.97], SOOT = [0.72, 0.74, 0.79], DUST = [0.55, 0.5, 0.44];

// ---------------------------------------------------------------- the vehicles, folded from card

const inkOf = (ink) => { const c = INKS[ink] || INKS[0]; return new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255); };

/** The shop: the card each vehicle is cut from, made once. */
class Shop {
  constructor(S) {
    this.S = S;
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, flatShading: true, envMapIntensity: 0.35, ...o });
    this.std = std;
    this.cream = std({ map: paperTex(C.cream) });
    this.bone = std({ map: paperTex(C.bone) });
    this.coal = std({ map: paperTex(C.coal) });
    this.slate = std({ map: paperTex(C.slate) });
    this.night = std({ map: paperTex(C.night) });
    this.foil = std({ color: C.gold, roughness: 0.36, metalness: 0.62, envMapIntensity: 0.9 });
    this.wicker = std({ map: paperTex(C.rust, 'check', C.coal, 9) });
    this.rope = new THREE.MeshBasicMaterial({ color: 0x9aa1ad });
    this.flame = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.crease = new THREE.LineBasicMaterial({ color: 0x3b404a, transparent: true, opacity: 0.55 });
    this.inks = new Map();
    this.planeT = null;
    // Each kind is built once (and baked: one mesh a material, its creases one set of lines) with stand-ins where the
    // rider's colour goes; every vehicle after that is a copy of it, sharing its geometry, with the colour put in.
    this.INK = std({ color: 0xffffff });
    this.GORE = std({ color: 0xffffff, side: THREE.DoubleSide });
    this.tpl = new Map();
    this.goreM = new Map();
  }
  ink(ink) {
    if (!this.inks.has(ink)) this.inks.set(ink, this.std({ color: inkOf(ink), roughness: 0.6 }));
    return this.inks.get(ink);
  }
  part(geo, m, parent, x = 0, y = 0, z = 0, fold = true) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
    if (fold) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), this.crease));
    parent.add(o);
    return o;
  }
  wheel(parent, r, w, x, y, z, m = this.coal) {
    // (the wheel, its spinning part, and in that the tyre and its hub: it turns about its axle, `children[0].rotation.y`)
    const g = new THREE.Group(), s = new THREE.Group();
    g.position.set(x, y, z); g.name = 'wheel';
    s.rotation.x = Math.PI / 2; g.add(s);
    this.part(new THREE.CylinderGeometry(r, r, w, 10), m, s);
    this.part(new THREE.CylinderGeometry(r * 0.45, r * 0.45, w * 1.05, 8), this.cream, s, 0, 0, 0, false);
    parent.add(g);
    return g;
  }

  /** One vehicle of kind k, with the rider's ink on it: { W, wheels, prop, flame, vent, tail, ground }. A copy of the
   *  kind's one baked build: nothing new is made but the colour (once a colour). */
  make(k, ink) {
    const T = this.template(k), W = T.W.clone(true);
    const out = { W, body: W.children[0], kind: k, wheels: [], prop: null, flame: null, vent: T.vent, tail: T.tail, ground: T.ground };
    const A = this.ink(ink), gore = k === 'balloon' ? this.goreMat(ink) : null;
    W.traverse((o) => {
      if (o.material === this.INK) o.material = A;
      else if (o.material === this.GORE) o.material = gore;
      if (o.name === 'wheel') out.wheels.push(o);
      else if (o.name === 'prop') out.prop = o;
      else if (o.name === 'flame') out.flame = o;
    });
    return out;
  }
  /** The balloon's envelope in a rider's colours (made once a colour). */
  goreMat(ink) {
    if (!this.goreM.has(ink)) this.goreM.set(ink, this.std({ map: this.gores(ink), side: THREE.DoubleSide }));
    return this.goreM.get(ink);
  }
  template(k) {
    if (this.tpl.has(k)) return this.tpl.get(k);
    const T = this.build(k);
    const keep = new Set([...T.wheels, T.flame, T.inner].filter(Boolean));
    bake(T.body, keep);
    for (const w of T.wheels) bake(w.children[0]);
    const tp = { W: T.W, vent: T.vent, tail: T.tail, ground: T.ground };
    this.tpl.set(k, tp);
    return tp;
  }

  /** Kind k built part by part (the template `make` copies), the rider's colour a stand-in (`INK`, `GORE`). */
  build(k) {
    const W = new THREE.Group(), body = new THREE.Group();
    W.add(body);
    const A = this.INK, out = { W, body, kind: k, wheels: [], prop: null, flame: null, vent: null, tail: null, ground: 0, inner: null };
    if (k === 'skate') {
      this.part(new THREE.BoxGeometry(0.17, 0.011, 0.062), this.coal, body, 0, 0.036, 0);
      for (const s of [-1, 1]) {
        const kick = this.part(new THREE.BoxGeometry(0.035, 0.011, 0.062), this.coal, body, s * 0.1, 0.041, 0); kick.rotation.z = s * 0.38;
        this.part(new THREE.BoxGeometry(0.014, 0.012, 0.05), this.slate, body, s * 0.062, 0.025, 0, false);
        for (const z of [-0.025, 0.025]) out.wheels.push(this.wheel(body, 0.011, 0.012, s * 0.062, 0.012, z, this.bone));
      }
      this.part(new THREE.BoxGeometry(0.15, 0.002, 0.014), A, body, 0, 0.0425, 0, false);
    } else if (k === 'scooter') {
      this.part(new THREE.BoxGeometry(0.15, 0.012, 0.045), this.slate, body, 0, 0.03, 0);
      this.part(new THREE.BoxGeometry(0.13, 0.002, 0.03), A, body, -0.005, 0.0365, 0, false);
      out.wheels.push(this.wheel(body, 0.021, 0.014, -0.085, 0.021, 0), this.wheel(body, 0.021, 0.014, 0.088, 0.021, 0));
      const stem = this.part(new THREE.CylinderGeometry(0.006, 0.006, 0.23, 8), this.foil, body, 0.08, 0.135, 0); stem.rotation.z = 0.1;
      const bar = this.part(new THREE.CylinderGeometry(0.005, 0.005, 0.1, 8), this.foil, body, 0.069, 0.248, 0); bar.rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) this.part(new THREE.CylinderGeometry(0.0075, 0.0075, 0.022, 8), A, body, 0.069, 0.248, s * 0.042, false).rotation.x = Math.PI / 2;
    } else if (k === 'buggy') {
      this.part(new THREE.BoxGeometry(0.27, 0.034, 0.13), this.coal, body, 0, 0.056, 0);
      for (const s of [-1, 1]) this.part(new THREE.BoxGeometry(0.2, 0.07, 0.01), A, body, -0.01, 0.1, s * 0.066);
      const nose = this.part(new THREE.BoxGeometry(0.07, 0.04, 0.124), A, body, 0.115, 0.085, 0); nose.rotation.z = -0.32;
      this.part(new THREE.BoxGeometry(0.06, 0.07, 0.11), this.slate, body, -0.125, 0.105, 0);
      this.part(new THREE.BoxGeometry(0.035, 0.02, 0.04), this.foil, body, -0.16, 0.11, 0, false);
      out.tail = [-0.17, 0.05, 0];
      for (const x of [-0.05, 0.06]) for (const z of [-0.062, 0.062]) this.part(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 6), this.foil, body, x, 0.22, z, false);
      for (const z of [-0.062, 0.062]) this.part(new THREE.BoxGeometry(0.114, 0.007, 0.007), this.foil, body, 0.005, 0.37, z, false);
      for (const x of [-0.05, 0.06]) this.part(new THREE.BoxGeometry(0.007, 0.007, 0.13), this.foil, body, x, 0.37, 0, false);
      const wheel = this.part(new THREE.TorusGeometry(0.022, 0.004, 5, 14), this.night, body, 0.055, 0.16, 0, false); wheel.rotation.y = Math.PI / 2; wheel.rotation.x = 0.5;
      for (const x of [-0.092, 0.095]) for (const z of [-0.088, 0.088]) out.wheels.push(this.wheel(body, 0.043, 0.032, x, 0.043, z));
    } else if (k === 'balloon') {
      this.part(new THREE.BoxGeometry(0.13, 0.1, 0.13), this.wicker, body, 0, 0.05, 0);
      this.part(new THREE.BoxGeometry(0.14, 0.012, 0.14), A, body, 0, 0.104, 0);
      // ropes up to the mouth, the burner in its frame, its flame
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const a = new THREE.Vector3(sx * 0.06, 0.11, sz * 0.06), b = new THREE.Vector3(sx * 0.045, 0.37, sz * 0.045);
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, a.distanceTo(b), 4), this.rope);
        r.position.copy(a).add(b).multiplyScalar(0.5);
        r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        body.add(r);
      }
      this.part(new THREE.CylinderGeometry(0.022, 0.018, 0.035, 10), this.foil, body, 0, 0.33, 0, false);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.09, 8), this.flame);
      fl.position.set(0, 0.395, 0); fl.name = 'flame'; body.add(fl); out.flame = fl;
      // the envelope: twelve gores, card and charcoal by turns, a band of the rider's colour round its middle
      const prof = [[0.045, 0.38], [0.09, 0.45], [0.2, 0.58], [0.275, 0.72], [0.3, 0.84], [0.285, 0.95], [0.22, 1.04], [0.12, 1.1], [0.0001, 1.12]].map(([x, y]) => new THREE.Vector2(x, y));
      const env = new THREE.LatheGeometry(prof, 12);
      this.part(env, this.GORE, body);
      out.vent = [0, 1.12, 0];
    } else if (k === 'plane') {
      const T = this.planeTemplate();
      const inner = T.g.clone(true);
      inner.rotation.y = -Math.PI / 2;
      inner.scale.setScalar(0.77);
      inner.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      body.add(inner);
      out.inner = inner;
      out.prop = inner.getObjectByName('prop');
      out.ground = T.ground;
      out.tail = [-0.42, 0.02, 0];
      // the rider's colour down the fuselage, under the cockpit
      for (const s of [-1, 1]) this.part(new THREE.BoxGeometry(0.22, 0.012, 0.003), A, body, -0.05, 0.02, s * 0.058, false);
    }
    return out;
  }
  /** The balloon's sheet: twelve gores round it (canvas: u round, v up), the rider's band at its widest. */
  gores(ink) {
    const c = document.createElement('canvas'); c.width = 384; c.height = 96;
    const g = c.getContext('2d');
    const ic = INKS[ink] || INKS[0];
    for (let k = 0; k < 12; k++) { g.fillStyle = k % 2 ? C.slate : C.cream; g.fillRect((k * c.width) / 12, 0, c.width / 12 + 1, c.height); }
    g.fillStyle = `rgb(${ic[0]},${ic[1]},${ic[2]})`;
    g.fillRect(0, c.height * 0.42, c.width, c.height * 0.1);
    g.fillStyle = C.coal; g.fillRect(0, 0, c.width, c.height * 0.06);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  /** The biplane from the flight in Spatial (plane.js), made once and copied for each of its pilots. */
  planeTemplate() {
    if (this.planeT) return this.planeT;
    const K = paperKit({ root: new THREE.Group() }, this.S);
    const P = buildPlane(K);
    P.prop.name = 'prop';
    P.mount.visible = false;
    const box = new THREE.Box3().setFromObject(P.g);
    bake(P.g, new Set([P.prop, P.mount].filter(Boolean)));          // (its tail does not move here: baked with the rest)
    this.planeT = { g: P.g, ground: -box.min.y * 0.77 };
    return this.planeT;
  }
}

// ---------------------------------------------------------------- how a rider sits (or stands) on each

/** The rider's pose on a vehicle of this kind (onto a pose that is standing still already). */
export function ridePose(P, kind, t, q = {}) {
  const R = RIDES[kind], sp = q.v || 0;
  if (!R) return;
  if (R.pose === 'stand') {
    // side-on, knees bent, arms out, looking where it goes
    P[HIP] = P[HIP + 1] = 0.3; P[KNEE] = P[KNEE + 1] = 0.62;
    P[SPREAD] = -0.3; P[SPREAD + 1] = 0.3;
    P[OUT] = -0.85 - 0.08 * Math.sin(t * 2.1); P[OUT + 1] = 0.85 + 0.08 * Math.sin(t * 2.1 + 1); P[ELB] = P[ELB + 1] = 0.3; P[SW] = P[SW + 1] = 0.1;
    P[TWIST] = -0.22; P[HY] = -0.85; P[HZ] = 0.05; P[LEAN] = 0;
  } else if (R.pose === 'scoot') {
    P[HIP] = 0.18; P[HIP + 1] = 0.12; P[KNEE] = 0.3; P[KNEE + 1] = 0.22;
    P[SW] = P[SW + 1] = 0.8; P[ELB] = P[ELB + 1] = 0.35; P[OUT] = -0.12; P[OUT + 1] = 0.12;
    P[LEAN] = -0.12 - 0.06 * clamp(sp); P[HZ] = 0.1; P[HY] = 0;
  } else if (R.pose === 'sit') {
    P[HIP] = P[HIP + 1] = 1.45; P[KNEE] = P[KNEE + 1] = 1.45;
    P[SPREAD] = -0.08; P[SPREAD + 1] = 0.08;
    P[SW] = 0.85; P[SW + 1] = 0.85; P[ELB] = P[ELB + 1] = 0.6; P[OUT] = -0.15; P[OUT + 1] = 0.15;
    P[LEAN] = -0.04; P[HZ] = 0.06;
    if (q.wave) { P[SW + 1] = 2.6; P[ELB + 1] = 0.2; }
  } else if (R.pose === 'basket') {
    // a hand on the rim, and up to the burner's valve when it fires; looking out over the side now and then
    P[SW] = 0.35; P[ELB] = 0.4; P[OUT] = -0.4;
    const burn = clamp(q.burn || 0);
    P[SW + 1] = lerp(0.35, 2.75, burn); P[ELB + 1] = lerp(0.4, 0.15, burn); P[OUT + 1] = lerp(0.4, 0.12, burn);
    P[HY] = 0.5 * Math.sin(t * 0.31); P[HZ] = -0.08 + 0.1 * Math.sin(t * 0.23);
  }
  P[WIND] = clamp(sp / 1.2);
}

/** Its tilt (roll about its nose, pitch about its side) and heading, as one turn: what the figure is turned by too. */
const QR = new THREE.Quaternion(), QP = new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
function turnOf(out, a, roll, pitch) {
  out.setFromAxisAngle(AY, a).multiply(QR.setFromAxisAngle(AX, roll)).multiply(QP.setFromAxisAngle(AZ, pitch));
  return out;
}
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), QW = new THREE.Quaternion(), QT = new THREE.Quaternion();

// ---------------------------------------------------------------- your ride

class Ride {
  constructor(G, kind, F, ink) {
    const R = RIDES[kind];
    this.G = G; this.kind = kind; this.R = R; this.air = !!R.air;
    this.m = G.shop.make(kind, ink);
    G.inner().add(this.m.W);
    this.x = F.x; this.z = F.z; this.a = F.yaw; this.v = 0;
    this.base = G.gnd(F, F.x, F.z); this.y = this.base + (this.m.ground || 0); this.vy = 0; this.hop = 0;
    this.gy = this.base; this.gv = 0; this.tp = 0; this.tr = 0;     // (on wheels: the ground as it follows it, and its tip)
    this.roll = 0; this.pitch = 0; this.trickT = 9; this.burn = 0; this.wave = 0;
    this.auto = true; this.locked = false; this.s = null; this.target = null; this.idle = 0; this.climb = 0;
    this.phase = 'in'; this.t = 0; this.landAt = null;
    this.from = { x: F.x, y: F.y, z: F.z };
    this.yawR = 0;
    this.emitT = 0;
    this.track = this.air ? G.sky[kind] : G.ground;
  }
  get name() { return this.R.long; }

  /** You touched the ground (or a card): steer there. */
  tap(F, to) {
    if (this.phase !== 'ride') return;
    this.target = { x: to.x, z: to.z };
    this.takeOver();
  }
  takeOver() {
    if (this.auto) { this.auto = false; this.locked = false; this.G.said('steer'); }
    this.idle = 0;
  }
  backOnTrack() { if (this.phase !== 'ride') return; this.auto = true; this.locked = false; this.target = null; this.s = null; this.G.said('auto'); }
  trick() {
    if (this.phase !== 'ride') return;
    if (this.kind === 'balloon') { this.burn = 1.4; return; }
    if (this.kind === 'plane') { if (this.trickT > 1.2) this.trickT = 0; return; }
    if (this.hop <= 0.0005 && this.vy === 0) { this.vy = this.kind === 'buggy' ? 0.95 : 1.15; this.trickT = 0; }
  }
  /** Get out: stop where it is (coming down first, if it flies), then off. */
  end() {
    if (this.phase !== 'ride') return;
    this.phase = 'out'; this.t = 0; this.target = null;
    if (this.air) {
      const F = this.G.fig();
      let lx = clamp(this.x, -2.8, 2.8), lz = clamp(this.z, -2.6, FRONT - 0.15);
      if (F && F.grid && F.shut && F.shut(lx, lz)) {
        const g = F.grid, k = F.nearOpen(Math.floor((lz - g.z0) / 0.05) * g.nx + Math.floor((lx - g.x0) / 0.05));
        if (k >= 0) { lx = g.x0 + ((k % g.nx) + 0.5) * 0.05; lz = g.z0 + (((k / g.nx) | 0) + 0.5) * 0.05; }
      }
      this.landAt = { x: lx, z: lz };
    }
  }

  /** Each frame, from the figure's own update (walker.js): where it goes, and the figure with it. */
  step(F, S, st, dt) {
    dt = Math.min(dt, 0.05);                 // (a stalled frame is not a leap across the page)
    this.t += dt;
    if (st.jump) { st.jump = false; this.trick(); }
    st.useNear = false;
    const want = F.wish ? F.wish(S, st) : null;
    const G = this.G;
    if (this.phase === 'in') {
      // it unfolds under you and you step on
      const u = clamp(this.t / 0.4);
      this.m.W.scale.setScalar(0.05 + 0.95 * (1 - Math.pow(1 - u, 3)));
      if (u >= 1) { this.phase = 'ride'; this.t = 0; }
    } else if (this.phase === 'ride') {
      if (want || G.climbing()) { this.takeOver(); if (want) this.target = null; }
      if (this.air) this.fly(F, dt, want); else this.drive(F, dt, want);
    } else if (this.phase === 'out') {
      if (this.air) this.landing(F, dt); else { this.v += (0 - this.v) * damp(9, dt); this.move(F, dt, this.a); if (this.v < 0.03 || this.t > 0.6) this.phase = 'done'; }
    }
    if (!this.air) this.terrain(F, dt);
    this.place(F, dt);
    this.smoke(dt);
    if (this.phase === 'done') F.unride();
  }

  /** On the ground: round the track, or where you sent it, or with the keys. */
  drive(F, dt, want) {
    const R = this.R;
    let head = null, pace = 0;
    if (this.auto) {
      const T = this.track;
      const n = nearest(T, this.x, this.z, null, this.locked ? this.s : null);
      this.s = n.s;
      if (n.d < 0.03) this.locked = true;
      if (n.d > 0.12) this.locked = false;
      const look = this.locked ? 0.12 : 0.3, p = at(T, this.s + look);
      head = Math.atan2(-(p.z - this.z), p.x - this.x);
      // slower into the turns (looking a little ahead for them)
      let cap = 99;
      for (let d = 0; d <= 0.45; d += 0.05) cap = Math.min(cap, T.cap[at(T, this.s + d).i]);
      pace = Math.min(this.locked ? R.v : R.v * 0.7, cap);
    } else {
      this.idle += dt;
      if (want) { head = Math.atan2(-want.z, want.x); pace = want.run ? R.top : R.v; this.idle = 0; }
      else if (this.target) {
        const dx = this.target.x - this.x, dz = this.target.z - this.z, d = Math.hypot(dx, dz);
        if (d < 0.05) this.target = null;
        else { head = Math.atan2(-dz, dx); pace = R.v * clamp(d / 0.35, 0.3, 1); this.idle = 0; }
      }
      // doing nothing near the track: the autopilot has it again
      if (!want && !this.target && this.idle > BEAT_IDLE && nearest(this.track, this.x, this.z).d < 0.09) this.backOnTrack();
    }
    if (head != null) {
      const e = wrap(head - this.a), cap = R.turn * (0.45 + 0.55 * clamp(this.v / R.v));
      const turn = clamp(e, -cap * dt, cap * dt);
      this.a += turn;
      this.yawR += (turn / dt - this.yawR) * damp(10, dt);
      pace *= 0.35 + 0.65 * Math.max(0, Math.cos(e));
    } else this.yawR += (0 - this.yawR) * damp(10, dt);
    this.v += (pace - this.v) * damp(pace > this.v ? 2.6 : 4.5, dt);
    this.move(F, dt, this.a);
    // the hop
    if (this.vy !== 0 || this.hop > 0) {
      this.vy -= G * dt; this.hop += this.vy * dt;
      if (this.hop <= 0) { this.hop = 0; this.vy = 0; if (this.kind === 'buggy') this.dust(4); }
    }
    this.roll = clamp(-this.yawR * this.v * (this.kind === 'buggy' ? 0.05 : 0.13), -0.32, 0.32);
    const flip = this.trickT < 0.5 && this.kind === 'skate' ? Math.sin(Math.PI * this.trickT / 0.5) : 0;
    this.trickT += dt;
    this.pitch = this.hop > 0 ? clamp(this.vy * 0.12, -0.2, 0.25) + 0.25 * flip : 0;
  }
  /** Move on the page, round the cards and inside its edges. */
  move(F, dt, a) {
    const fx = Math.cos(a), fz = -Math.sin(a);
    let nx = clamp(this.x + fx * this.v * dt, -SIDE + 0.08, SIDE - 0.08);
    let nz = clamp(this.z + fz * this.v * dt, (F.grid ? F.grid.z0 : -3.4) + 0.08, FRONT - 0.035);
    const shut = (x, z) => !!(F.shut && F.grid && F.shut(x, z));
    if (!this.air && this.hop < 0.05 && shut(nx, nz) && !shut(this.x, this.z)) {
      if (!shut(nx, this.z)) nz = this.z;
      else if (!shut(this.x, nz)) nx = this.x;
      else { nx = this.x; nz = this.z; this.v *= 0.4; }
      if (this.auto) this.locked = false;
    }
    this.x = nx; this.z = nz;
    if (!this.air) this.base = this.G.gnd(F, this.x, this.z);
  }
  /**
   * On wheels, over whatever is under it: up onto a card lying flat at once (eased a touch), off its edge with a drop
   * the way a hop comes down, tipped with the ground under its wheels, and over a low card in its way with a hop
   * (bumping on over it if it is a wide one) rather than through it.
   */
  terrain(F, dt) {
    const G = this.G, g = this.base, D = BASE[this.kind] || BASE.skate;
    if (g >= this.gy - 1e-4) { this.gy += (g - this.gy) * damp(30, dt); this.gv = 0; }
    else { this.gv -= GRAV * dt; this.gy = Math.max(g, this.gy + this.gv * dt); if (this.gy <= g) this.gv = 0; }
    const a = this.a, fx = Math.cos(a), fz = -Math.sin(a), lx = Math.sin(a), lz = Math.cos(a), x = this.x, z = this.z;
    const hf = G.gnd(F, x + (fx * D.L) / 2, z + (fz * D.L) / 2), hb = G.gnd(F, x - (fx * D.L) / 2, z - (fz * D.L) / 2);
    let tp = Math.atan2(hf - hb, D.L), tr = 0;
    if (D.T > 0) tr = -Math.atan2(G.gnd(F, x + (lx * D.T) / 2, z + (lz * D.T) / 2) - G.gnd(F, x - (lx * D.T) / 2, z - (lz * D.T) / 2), D.T);
    this.tp += (clamp(tp, -0.45, 0.45) - this.tp) * damp(14, dt);
    this.tr += (clamp(tr, -0.45, 0.45) - this.tr) * damp(14, dt);
    if (this.phase !== 'ride' || !F.cell || !F.grid || this.hop > 0.0005 || this.vy !== 0) return;
    const ah = 0.05 + this.v * 0.07, here = F.cell(x, z);
    if (here === 1 && this.v > 0.08) this.vy = 0.55 + this.v * 0.2;                                   // bumping over a wide one
    else if (this.v > 0.2 && F.cell(x + fx * ah, z + fz * ah) === 1) this.vy = this.kind === 'buggy' ? 1.05 : 1.2;   // over it
  }

  /** In the air: round its loop, or where you sent it (holding its height unless asked), never off over the edge. */
  fly(F, dt, want) {
    const R = this.R, G = this.G;
    let head = null, pace = this.kind === 'plane' ? R.v : 0, ty = null;
    if (this.auto) {
      const T = this.track;
      const n = nearest(T, this.x, this.z, this.y, this.locked ? this.s : null, 1.5);
      this.s = n.s;
      if (n.d < 0.08) this.locked = true;
      if (n.d > 0.5) this.locked = false;
      const p = at(T, this.s + (this.kind === 'plane' ? 0.7 : 0.35));
      head = Math.atan2(-(p.z - this.z), p.x - this.x);
      pace = R.v; ty = p.y;
      // up off the ground first
      if (this.y - this.base < 0.25) { ty = Math.max(ty, this.base + 0.6); pace = this.kind === 'plane' ? R.v : 0.15; }
    } else {
      this.idle += dt;
      if (want) { head = Math.atan2(-want.z, want.x); pace = want.run ? R.top : R.v; this.idle = 0; }
      else if (this.target) {
        const dx = this.target.x - this.x, dz = this.target.z - this.z, d = Math.hypot(dx, dz);
        if (d < (this.kind === 'plane' ? 0.25 : 0.06)) this.target = null;
        else { head = Math.atan2(-dz, dx); pace = this.kind === 'plane' ? R.v : R.v * clamp(d / 0.4, 0.25, 1); this.idle = 0; }
      } else if (this.kind === 'plane') head = this.a;           // straight on (a plane does not stop)
      // off the edge of the stop: it comes round by itself
      const out = Math.max(Math.abs(this.x) - (AIR.x - 0.6), this.z - (AIR.z1 - 0.5), (AIR.z0 + 0.6) - this.z);
      if (out > 0) { head = Math.atan2(-(-1.8 - this.z), 0 - this.x); this.target = null; }
      const c = G.climbing();
      if (c) { this.idle = 0; this.climb = c; } else this.climb = 0;
      if (!want && !this.target && !c && this.idle > BEAT_IDLE && nearest(this.track, this.x, this.z, this.y).d < 0.3) this.backOnTrack();
    }
    if (head != null) {
      const e = wrap(head - this.a), cap = R.turn;
      const turn = clamp(e, -cap * dt, cap * dt);
      this.a += turn;
      this.yawR += (turn / dt - this.yawR) * damp(6, dt);
    } else this.yawR += (0 - this.yawR) * damp(6, dt);
    this.v += (pace - this.v) * damp(1.6, dt);
    // up and down
    const minY = this.base + (this.kind === 'plane' ? 0.32 : (this.m.ground || 0));
    let vy;
    if (ty != null) vy = clamp((ty - this.y) * 1.4, -0.45, 0.6);
    else vy = this.climb * 0.55;
    if (this.burn > 0) { vy = Math.max(vy, 0.5 * this.burn); this.burn = Math.max(0, this.burn - dt); }
    if (this.kind === 'balloon') this.vy += (vy - this.vy) * damp(1.5, dt); else this.vy = vy;
    this.y = clamp(this.y + this.vy * dt, minY, AIR.y1);
    const fx = Math.cos(this.a), fz = -Math.sin(this.a);
    this.x = clamp(this.x + fx * this.v * dt, -AIR.x, AIR.x);
    this.z = clamp(this.z + fz * this.v * dt, AIR.z0, AIR.z1);
    this.base = this.inside() ? G.gnd(F, this.x, this.z) : FLOOR;
    if (this.kind === 'plane') {
      this.trickT += dt;
      const barrel = this.trickT < 1.1 ? TAU * smooth(0, 1.1, this.trickT) : 0;
      this.roll = clamp(-this.yawR * 0.55, -0.9, 0.9) + barrel;
      this.pitch = clamp(this.vy * 0.5, -0.35, 0.4);
    } else {
      this.roll = 0.04 * Math.sin(this.t * 0.8); this.pitch = 0.03 * Math.sin(this.t * 0.6 + 1);
    }
  }
  inside() { return Math.abs(this.x) < SIDE && this.z < FRONT && this.z > -3.4; }

  /** Coming down to where it sets you down. */
  landing(F, dt) {
    const L = this.landAt || { x: this.x, z: this.z }, R = this.R;
    const dx = L.x - this.x, dz = L.z - this.z, d = Math.hypot(dx, dz);
    const head = Math.atan2(-dz, dx);
    if (d > 0.04) { const e = wrap(head - this.a); this.a += clamp(e, -R.turn * dt * 1.4, R.turn * dt * 1.4); }
    const pace = this.kind === 'plane' ? clamp(d * 1.2, 0.25, R.v) : clamp(d * 1.5, 0, 0.5);
    this.v += (pace - this.v) * damp(3, dt);
    const fx = Math.cos(this.a), fz = -Math.sin(this.a);
    if (d > 0.04) { this.x += fx * this.v * dt; this.z += fz * this.v * dt; }
    const floor = this.G.gnd(F, this.x, this.z) + (this.m.ground || 0);
    this.base = floor - (this.m.ground || 0);
    const down = d < 0.6 || this.kind === 'balloon' ? 0.55 : 0.15;
    this.y = Math.max(floor, this.y - down * dt);
    this.roll += (0 - this.roll) * damp(4, dt); this.pitch += ((this.kind === 'plane' ? -0.12 : 0) - this.pitch) * damp(4, dt);
    if ((this.y <= floor + 0.002 && d < 0.08) || this.t > 7) { this.y = floor; this.x = d < 0.3 ? L.x : this.x; this.z = d < 0.3 ? L.z : this.z; this.phase = 'done'; }
  }

  /** The vehicle where it is, and you on it. */
  place(F, dt) {
    const W = this.m.W, X = this.G.X();
    const y = this.air ? this.y : this.gy + this.hop;
    W.position.set(X + this.x, y, this.z);
    turnOf(QW, this.a, this.roll + (this.air ? 0 : this.tr), this.pitch + (this.air ? 0 : this.tp));
    W.quaternion.copy(QW);
    for (const w of this.m.wheels) w.children[0].rotation.y += (this.v * dt) / 0.03;
    if (this.m.prop) this.m.prop.rotation.z += dt * (30 + this.v * 20);
    if (this.m.flame) {
      const f = this.burn > 0 ? 1.6 + 0.4 * Math.sin(this.t * 40) : 0.55 + 0.15 * Math.sin(this.t * 23);
      this.m.flame.scale.set(f * 0.8, f, f * 0.8);
    }
    // the rider: where its seat is on it, turned as it is (and as it faces on it)
    const R = this.R, seat = V1.set(R.seat[0], R.seat[1], R.seat[2]).applyQuaternion(QW);
    const k = this.phase === 'in' ? 1 - Math.pow(1 - clamp(this.t / 0.4), 2) : 1;
    F.x = lerp(this.from.x, this.x + seat.x, k); F.z = lerp(this.from.z, this.z + seat.z, k);
    F.y = lerp(this.from.y, y + seat.y, k) + (this.phase === 'in' ? 0.08 * Math.sin(Math.PI * k) : 0);
    F.yaw = this.a + (R.yaw || 0);
    F.tilt.copy(QW).multiply(QT.setFromAxisAngle(AY, -this.a));
    F.v = this.v; F.vx = Math.cos(this.a) * this.v; F.vz = -Math.sin(this.a) * this.v;
    F.floor = this.base; F.air = false; F.crouch = 0;
  }
  pose(P, F, t) { ridePose(P, this.kind, t, { v: this.v, burn: this.burn > 0 ? 1 : this.y - this.base < 0.2 ? 0.6 : 0 }); }

  smoke(dt) {
    const G = this.G, X = G.X();
    this.emitT -= dt;
    if (this.emitT > 0 || !G.puffs) return;
    emitFrom(G.puffs, this.m, this.kind, X, this.x, this.y, this.z, this.a, this.v, this.burn > 0, QW);
    this.emitT = this.kind === 'balloon' ? (this.burn > 0 ? 0.04 : 0.16) : this.kind === 'plane' ? 0.05 : 0.07;
  }
  dust(n) { const G = this.G; if (!G.puffs) return; for (let i = 0; i < n; i++) G.puffs.emit(G.X() + this.x + (Math.random() - 0.5) * 0.2, this.base + 0.02, this.z + (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.3, 0.05, (Math.random() - 0.5) * 0.3, 0.03, 0.7, DUST, 0.05); }

  /** For the others: what you ride and where it is. */
  wire() {
    const y = this.air ? this.y : this.gy + this.hop;
    const b = this.roll + (this.air ? 0 : this.tr), p = this.pitch + (this.air ? 0 : this.tp);
    return { r: this.kind, x: r3(this.x), z: r3(this.z), a: Math.round(this.a * 100) / 100, y: r3(y), b: Math.round(b * 100) / 100, p: Math.round(p * 100) / 100, v: Math.round(this.v * 100) / 100, u: this.burn > 0 ? 1 : undefined };
  }

  /** Off it (walker.js `unride`): you step down beside it, and it folds itself away. */
  off(F) {
    const G = this.G;
    const rx = -Math.sin(this.a), rz = -Math.cos(this.a);        // its right
    let x = this.x + rx * 0.13, z = this.z + rz * 0.13;
    x = clamp(x, -SIDE + 0.05, SIDE - 0.05); z = clamp(z, (F.grid ? F.grid.z0 : -3.4) + 0.05, FRONT - 0.03);
    if (F.shut && F.grid && F.shut(x, z)) { x = clamp(this.x, -SIDE + 0.05, SIDE - 0.05); z = clamp(this.z, -3.3, FRONT - 0.03); }
    F.x = x; F.z = z; F.y = F.ground ? F.ground(x, z) : FLOOR; F.floor = F.y;
    F.yaw = this.a; F.v = 0; F.vx = F.vz = 0; F.vy = 0; F.air = false; F.path = null; F.then = null; F.act = null;
    G.parked(this);
    G.rideOver(this);
  }
}

/** Smoke (or dust) off a vehicle of kind k at x, y, z heading a going v. */
function emitFrom(Pf, m, k, X, x, y, z, a, v, burn, Q) {
  const bx = -Math.cos(a), bz = Math.sin(a);                      // behind it
  if (k === 'balloon' && m.vent) {
    const n = burn ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const p = V2.set(m.vent[0] + (Math.random() - 0.5) * 0.05, m.vent[1] - 0.01, m.vent[2] + (Math.random() - 0.5) * 0.05).applyQuaternion(Q);
      Pf.emit(X + x + p.x, y + p.y, z + p.z, bx * v * 0.6 + (Math.random() - 0.5) * 0.05, burn ? 0.32 : 0.16, bz * v * 0.6 + (Math.random() - 0.5) * 0.05, burn ? 0.085 : 0.06, burn ? 2.6 : 2.2, burn ? SOOT : WHITE, burn ? 0.24 : 0.12);
    }
  } else if (k === 'plane' && m.tail) {
    const p = V2.set(m.tail[0], m.tail[1], m.tail[2]).applyQuaternion(Q);
    Pf.emit(X + x + p.x, y + p.y, z + p.z, bx * 0.1, 0, bz * 0.1, 0.035 + 0.02 * clamp(v / 1.9), 1.7, WHITE, 0.02);
  } else if (k === 'buggy' && v > 0.45) {
    for (const s of [-1, 1]) {
      const p = V2.set(-0.1, 0.02, s * 0.085).applyQuaternion(Q);
      Pf.emit(X + x + p.x, y + p.y, z + p.z, bx * 0.15 + (Math.random() - 0.5) * 0.1, 0.06, bz * 0.15 + (Math.random() - 0.5) * 0.1, 0.022 + 0.012 * clamp(v / 1.6), 0.75, DUST, 0.03);
    }
  }
}

// ---------------------------------------------------------------- the garage: the tray, your ride, everyone else's

// Their icons (Tabler's, src/icons.js).
const ICON = { balloon: 'hot-air-balloon', plane: 'airplane-tilt', buggy: 'jeep', scooter: 'scooter', skate: 'skateboard' };
const svg = (k) => ic(ICON[k]);

export class Garage {
  /** `J`: the Journey. `cb`: { stage(), together, sfx }. */
  constructor(J, cb = {}) {
    this.J = J; this.cb = cb; this.T = cb.together || null;
    this.court = null;
    this.st = null; this.i = -1; this.g = null;
    this.ride = null;                         // yours
    this.them = new Map();                    // id → { m, kind, y, ink, emitT, …}: the others' vehicles
    this.folding = [];
    this.now = 0; this.climbV = 0; this.keyClimb = 0;
    this.gC = new Map(); this.gT = 0;         // the ground's heights, kept a moment (`gnd`)
    this.used = new Set();                    // kinds you have ridden at this stop (for the party's log)
    this.ground = groundTrack();
    this.sky = { plane: skyTrack(SKY.plane), balloon: skyTrack(SKY.balloon) };
    this.shop = null; this.puffs = null; this.dots = null;
    this.hud();
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
  }

  // ---------------------------------------------------------------- on screen

  hud() {
    const H = this.el = document.createElement('div');
    H.className = 'vh';
    H.hidden = true;
    H.innerHTML = `
      <div class="vh-tray" role="menu" aria-label="Ride something" hidden>${KINDS.map((k) => `<button type="button" role="menuitem" data-k="${k}">${svg(k)}<span>${RIDES[k].name}</span></button>`).join('')}</div>
      <p class="vh-line" aria-live="polite"></p>
      <div class="vh-pads">
        <div class="vh-alt" hidden><button type="button" class="vh-up" aria-label="Up">▲</button><button type="button" class="vh-dn" aria-label="Down">▼</button></div>
        <button type="button" class="vh-trick lg" hidden></button>
        <button type="button" class="vh-track" hidden>Back on track</button>
        <button type="button" class="vh-go" aria-expanded="false"><span class="vh-ico">${svg('skate')}</span><b>Ride</b></button>
      </div>`;
    document.body.appendChild(H);
    const $ = (s) => H.querySelector(s);
    this.$ = { tray: $('.vh-tray'), line: $('.vh-line'), alt: $('.vh-alt'), up: $('.vh-up'), dn: $('.vh-dn'), trick: $('.vh-trick'), track: $('.vh-track'), go: $('.vh-go'), goT: $('.vh-go b'), ico: $('.vh-ico') };
    const stop = (e) => e.stopPropagation();
    for (const b of H.querySelectorAll('button')) for (const ev of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'touchstart']) b.addEventListener(ev, stop);
    this.$.go.addEventListener('click', () => { if (this.ride) this.getOff(); else this.tray(this.$.tray.hidden); });
    for (const b of this.$.tray.querySelectorAll('button')) b.addEventListener('click', () => this.mount(b.dataset.k));
    this.$.track.addEventListener('click', () => { if (this.ride) this.ride.backOnTrack(); });
    this.$.trick.addEventListener('click', () => { if (this.ride) this.ride.trick(); });
    const hold = (b, v) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } this.climbV = v; });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { if (this.climbV === v) this.climbV = 0; });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    hold(this.$.up, 1); hold(this.$.dn, -1);
    // the tray goes away at a tap anywhere else
    addEventListener('pointerdown', (e) => { if (!this.$.tray.hidden && !(e.target && e.target.closest && e.target.closest('.vh-tray, .mn, .slash-btn'))) this.tray(false); }, true);
  }
  /** The slash menu's lines for riding (main.js puts them under "Back on the train"): nothing else stands on screen
   *  for it but the one round button for the trick while you ride. */
  /**
   * Asked for from the menu's Explore row (main.js `withRide`): a ride by its kind, or something to do once off the one
   * being ridden (back on the train, on foot). It is granted as soon as it can be: what is being ridden lands first, and
   * a figure still climbing down from the train is waited for.
   */
  want(what) { this.wish = { what, t: this.now, off: false }; }
  grant() {
    const W = this.wish;
    if (!W) return;
    const R = this.ride;
    if (R) {
      if (R.kind === W.what && (R.phase === 'ride' || R.phase === 'in')) { this.wish = null; return; }   // (already on it, or getting on)
      if (!W.off) { W.off = true; this.getOff(); }
      W.t = this.now;                                                                     // (however long it takes to come down)
      return;
    }
    if (typeof W.what === 'function') { this.wish = null; W.what(); return; }
    if (!this.J.out || this.now - W.t > 12) { this.wish = null; return; }                 // (back aboard, or it never came to be)
    const F = this.fig();
    if (!this.live || !F || F.mode !== 'out' || F.i !== this.i || F.air || F.crouch > 0) return;
    this.wish = null;
    this.mount(W.what);
  }
  tray(open) {
    this.$.tray.hidden = !open;
    this.$.go.setAttribute('aria-expanded', String(!!open));
    document.documentElement.classList.toggle('vh-picking', !!open);
  }
  /** One line about what you are doing, under the buttons. */
  said(what) {
    const R = this.ride, air = R && R.air;
    const text = !R ? '' : what === 'steer' ? (air ? 'Steering. Tap where to fly' : 'Steering. Tap where to go') : what === 'auto' ? `Autopilot${air ? ' in the sky' : ' on the track'}. Tap anywhere to steer` : '';
    this.$.line.textContent = text;
    this.lineT = this.now;
  }
  climbing() { return this.climbV || this.keyClimb; }

  key(e, down) {
    if (!this.J.out || !this.live) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'v' && down && !e.repeat) { e.preventDefault(); if (this.ride) this.getOff(); else this.tray(this.$.tray.hidden); }
    else if (this.ride && this.ride.air && (k === 'r' || k === 'PageUp')) { e.preventDefault(); this.keyClimb = down ? 1 : this.keyClimb === 1 ? 0 : this.keyClimb; }
    else if (this.ride && this.ride.air && (k === 'f' || k === 'PageDown')) { e.preventDefault(); e.stopImmediatePropagation(); this.keyClimb = down ? -1 : this.keyClimb === -1 ? 0 : this.keyClimb; }
    else if (this.ride && down && k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.getOff(); }
    else if (!this.$.tray.hidden && down && k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.tray(false); }
    else if (!this.$.tray.hidden && down && /^[1-5]$/.test(k)) { e.preventDefault(); e.stopImmediatePropagation(); this.mount(KINDS[Number(k) - 1]); }
  }

  // ---------------------------------------------------------------- where

  stage() { return this.cb.stage ? this.cb.stage() : null; }
  fig() { return this.st && this.st.fig; }
  inner() { return this.st.site[this.i].inner; }
  X() { return this.i * RAILKIT.GAP; }
  me() {
    const T = this.T, on = !!(T && T.on && T.s);
    const p = on ? T.person(T.id) : null;
    return { id: on ? T.id : 'me', name: p ? p.name : 'You', ink: p ? p.ink : 0 };
  }

  /**
   * The height of the ground under (x, z) at this stop (walker.js `ground`, which casts a ray at the cards lying flat),
   * kept for a moment on a grid of 2 cm: a vehicle asks five times a frame, and the others' ask too.
   */
  gnd(F, x, z) {
    if (!F || !F.ground) return FLOOR;
    if (this.now - this.gT > 0.5 || this.gC.size > 6000) { this.gC.clear(); this.gT = this.now; }
    const kx = Math.round(x * 50), kz = Math.round(z * 50), key = kx * 65536 + kz;
    let y = this.gC.get(key);
    if (y === undefined) { y = F.ground(kx / 50, kz / 50); this.gC.set(key, y); }
    return y;
  }

  /** The stop's own things: the track, the sky's route marks, the smoke. */
  build(i) {
    this.clear();
    this.gC.clear();
    const st = this.st, S = this.stage();
    if (!st || !st.site || !st.site[i]) return;
    this.i = i;
    if (!this.shop) this.shop = new Shop(S);
    const g = this.g = new THREE.Group();
    g.position.x = this.X();
    this.inner().add(g);
    this.own = [];
    const keep = (o) => { this.own.push(o); return o; };
    // The materials stay from stop to stop (only the shapes are let go): each one dropped would compile again.
    const MT = this.mats || (this.mats = {
      road: new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
      dash: new THREE.MeshBasicMaterial({ color: 0xd9dee8, transparent: true, opacity: 0.55, depthWrite: false }),
      dot: new THREE.MeshBasicMaterial({ color: 0xffd38a }),
      puff: puffMat(),
    });
    // the track: a road of card laid along the front of the page, a dashed line down its middle
    const T = this.ground, n = T.n, w = TRACK.w / 2, pos = new Float32Array((n + 1) * 2 * 3), idx = [];
    for (let k = 0; k <= n; k++) {
      const a = T.P[(k - 1 + n) % n], b = T.P[k % n], c = T.P[(k + 1) % n];
      let tx = c[0] - a[0], tz = c[2] - a[2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx, o = k * 6;
      pos.set([b[0] + nx * w, FLOOR + 0.0025, b[2] + nz * w, b[0] - nx * w, FLOOR + 0.0025, b[2] - nz * w], o);
      if (k < n) { const v = k * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    }
    const rg = keep(new THREE.BufferGeometry());
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
    const road = new THREE.Mesh(rg, MT.road);
    road.receiveShadow = true;
    g.add(road);
    const dashG = keep(new THREE.PlaneGeometry(0.07, 0.008)), dashM = MT.dash;
    const dashes = new THREE.InstancedMesh(dashG, dashM, Math.ceil(T.len / 0.16));
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Sc = new THREE.Vector3(1, 1, 1);
    let c = 0;
    for (let s = 0; s < T.len - 0.08; s += 0.16) { const p = at(T, s); M.compose(P.set(p.x, FLOOR + 0.004, p.z), Q.setFromEuler(E.set(-Math.PI / 2, 0, p.h, 'YXZ')), Sc); dashes.setMatrixAt(c++, M); }
    dashes.count = c;
    g.add(dashes);
    // the routes in the sky: a line of small lights, shown while you fly that one
    this.dots = {};
    const dotG = keep(new THREE.SphereGeometry(0.012, 6, 4)), dotM = MT.dot;
    for (const k of ['plane', 'balloon']) {
      const R = this.sky[k], m = new THREE.InstancedMesh(dotG, dotM, Math.ceil(R.len / 0.3));
      let j = 0;
      for (let s = 0; s < R.len; s += 0.3) { const p = at(R, s); M.compose(P.set(p.x, p.y, p.z), Q.identity(), Sc); m.setMatrixAt(j++, M); }
      m.count = j; m.visible = false;
      g.add(m);
      this.dots[k] = m;
    }
    this.puffs = new Puffs(this.inner(), 260, !!(st.K && st.K.reduced), MT.puff);
    this.used.clear();
    // The road's and the smoke's programs are made off the frame, and they are on the page once they are (scene.js
    // `ready`): made as they were first drawn, they held the frame you got out on.
    if (S && S.ready) {
      const pm = this.puffs.m;
      g.visible = pm.visible = false;
      S.ready(g).then(() => { g.visible = true; });
      S.ready(pm).then(() => { pm.visible = true; });
    }
  }

  clear() {
    const F = this.fig();
    if (this.ride && F && F.ride === this.ride) F.unride();
    else if (this.ride) this.drop(this.ride.m);
    this.ride = null;
    for (const id of [...this.them.keys()]) this.forget(id);
    for (const f of this.folding) this.drop(f.m);
    this.folding = [];
    if (this.g && this.g.parent) this.g.parent.remove(this.g);
    if (this.own) for (const o of this.own) o.dispose && o.dispose();
    if (this.g) this.g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
    this.own = [];
    if (this.puffs) { this.puffs.m.parent && this.puffs.m.parent.remove(this.puffs.m); this.puffs.m.geometry.dispose(); this.puffs.m.dispose(); this.puffs = null; }
    this.g = null; this.i = -1; this.dots = null;
    this.tray(false);
  }

  drop(m) {
    if (!m) return;
    if (m.W.parent) m.W.parent.remove(m.W);
    if (m.own) for (const o of m.own) o.dispose && o.dispose();
  }

  // ---------------------------------------------------------------- yours

  mount(kind) {
    this.tray(false);
    const F = this.fig();
    if (!RIDES[kind] || !F || F.mode !== 'out' || F.i !== this.i || !this.g || this.ride) return;
    if (F.air || F.crouch > 0) return;
    F.cancel();
    const me = this.me();
    const R = this.ride = new Ride(this, kind, F, me.ink);
    F.ride = R;
    this.said('auto');
    document.documentElement.classList.add('riding');
    if (this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui('hop'); } catch (_) { /* quiet */ }
    if (!this.used.has(kind) && this.T && this.T.on) { this.used.add(kind); this.T.note(`${me.name} took the ${R.name} (stop ${this.i + 1})`); }
  }
  getOff() { if (this.ride) { this.ride.end(); this.$.line.textContent = this.ride.air ? 'Coming down' : ''; } }
  /** Called as the ride ends (walker.js `unride`, by way of the ride's `off`). */
  rideOver(R) {
    if (this.ride === R) this.ride = null;
    document.documentElement.classList.remove('riding');
    this.climbV = 0; this.keyClimb = 0;
    this.$.line.textContent = '';
  }
  parked(R) { this.folding.push({ m: R.m, t: 0 }); }

  // ---------------------------------------------------------------- the others'

  forget(id) { const o = this.them.get(id); if (o) this.drop(o.m); this.them.delete(id); }

  /** Everyone the court has heard is riding: their vehicle under them, and them sitting (or standing) on it. */
  others(dt) {
    const C = this.court, t = this.now, X = this.X();
    const seen = new Set();
    for (const [id, A] of C.them) {
      if (!A.rk || !RIDES[A.rk] || !A.F) continue;
      seen.add(id);
      let o = this.them.get(id);
      if (o && o.kind !== A.rk) { this.forget(id); o = null; }
      if (!o) {
        const p = this.T && this.T.person(id);
        const m = this.shop.make(A.rk, p ? p.ink : 0);
        this.inner().add(m.W);
        o = { m, kind: A.rk, y: A.ty, b: A.tb || 0, p: A.tp || 0, emitT: 0, t: 0 };
        this.them.set(id, o);
      }
      const k = damp(8, dt);
      o.t += dt;
      o.y += ((A.ty || 0) - o.y) * k; o.b += wrap((A.tb || 0) - o.b) * k; o.p += ((A.tp || 0) - o.p) * k;
      const W = o.m.W;
      W.position.set(X + A.x, o.y, A.z);
      turnOf(QW, A.a, o.b, o.p);
      W.quaternion.copy(QW);
      W.scale.setScalar(Math.min(1, 0.05 + o.t / 0.4));
      for (const w of o.m.wheels) w.children[0].rotation.y += ((A.v || 0) * dt) / 0.03;
      if (o.m.prop) o.m.prop.rotation.z += dt * 40;
      if (o.m.flame) { const f = A.burn ? 1.6 + 0.4 * Math.sin(t * 40) : 0.55 + 0.15 * Math.sin(t * 23); o.m.flame.scale.set(f * 0.8, f, f * 0.8); }
      // the figure the court walks about, put on its seat instead, and posed for it
      const R = RIDES[A.rk], seat = V1.set(R.seat[0], R.seat[1], R.seat[2]).applyQuaternion(QW);
      A.root.position.set(X + A.x + seat.x, o.y + seat.y, A.z + seat.z);
      A.root.quaternion.copy(QW).multiply(QT.setFromAxisAngle(AY, R.yaw || 0));
      A.ring.visible = false;
      strideOf(A.P, t, 0, 0, 0, 0);
      ridePose(A.P, A.rk, t, { v: A.v || 0, burn: A.burn ? 1 : 0 });
      try { posed(A.F, A.P, t); } catch (_) { /* a figure without some joint */ }
      if ((o.emitT -= dt) <= 0 && this.puffs) {
        emitFrom(this.puffs, o.m, A.rk, X, A.x, o.y, A.z, A.a, A.v || 0, !!A.burn, QW);
        o.emitT = A.rk === 'balloon' ? (A.burn ? 0.04 : 0.16) : A.rk === 'plane' ? 0.05 : 0.07;
      }
    }
    for (const id of [...this.them.keys()]) if (!seen.has(id)) {
      const A = C.them.get(id);
      if (A) { A.ring.visible = true; A.root.quaternion.identity(); }
      const o = this.them.get(id); this.them.delete(id);
      this.folding.push({ m: o.m, t: 0 });
    }
  }

  // ---------------------------------------------------------------- each frame

  tick(dt) {
    this.now += dt;
    const C = this.court, S = this.stage();
    const live = !!C && C.live && C.i >= 0 && !!C.st && !!S && S.state === C.st;
    if (!live) { this.off(); this.grant(); return; }
    if (this.st !== C.st || this.i !== C.i) { this.st = C.st; this.build(C.i); }
    this.live = !!this.g;
    if (!this.live) { this.grant(); return; }
    const F = this.fig(), J = this.J;
    // yours ends when you are no longer out here
    if (this.ride && (!F || F.ride !== this.ride)) { const R = this.ride; this.ride = null; this.drop(R.m); this.rideOver(R); }
    if (this.ride && (!J.out || F.mode !== 'out' || F.i !== this.i)) F.unride();
    this.grant();
    this.others(dt);
    // what folds away
    for (let k = this.folding.length - 1; k >= 0; k--) {
      const f = this.folding[k];
      f.t += dt;
      f.m.W.scale.setScalar(Math.max(0.01, 1 - f.t / 0.35));
      if (f.t >= 0.35) { this.drop(f.m); this.folding.splice(k, 1); }
    }
    if (this.puffs) this.puffs.step(dt);
    if (this.dots) for (const k of ['plane', 'balloon']) this.dots[k].visible = !!(this.ride && this.ride.kind === k && this.ride.auto);
    // the buttons
    const out = !!(J.out && F && F.mode === 'out' && F.i === this.i);
    this.show(out);
    if (!out) return;
    const R = this.ride;
    const label = R ? (R.phase === 'out' ? 'Landing' : 'Get out') : 'Ride';
    if (this.$.goT.textContent !== label) this.$.goT.textContent = label;
    this.$.go.classList.toggle('on', !!R);
    // (Each is written when it changes: an attribute set again to what it was is still a write, on every frame.)
    const hide = (el, v) => { if (el.hidden !== v) el.hidden = v; };
    hide(this.$.ico, !!R);
    const riding = !!(R && R.phase === 'ride');
    hide(this.$.track, !(riding && !R.auto));
    hide(this.$.alt, !(riding && R.air));
    hide(this.$.trick, !riding);
    if (riding && this.$.trick.textContent !== TRICK[R.kind]) this.$.trick.textContent = TRICK[R.kind];
    if (this.$.line.textContent && this.now - (this.lineT || 0) > 5 && (!R || R.auto)) this.$.line.textContent = '';
  }

  show(on) {
    if (this.el.hidden === !on) return;
    this.el.hidden = !on;
    if (!on) this.tray(false);
  }

  off() {
    if (this.g || this.i >= 0) this.clear();
    this.st = null; this.live = false;
    this.show(false);
    document.documentElement.classList.remove('riding');
  }
}
