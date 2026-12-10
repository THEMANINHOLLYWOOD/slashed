// Wrapped — the visitor: a paper figure on the Story's ride (rails.js).
//
// It drives the train. Out at a stop (Get out, journey.js) it climbs down from the cab by the doorway at its back,
// and the set is its own to walk about: it walks where it is sent and runs when that is far, hops anything low in
// its way, jumps when asked, and goes up to whatever is touched and has a go at it (a push, a kick, a jump and a
// punch for what is high) before the card answers. Back in, it walks to the cab and climbs up; at the controls it
// pulls the regulator as the train pulls away and whistles, and with Drive the throttle is the visitor's.
//
// It is folded card like everything else on the mountain: each part a few flat faces with a crease along every
// fold. Its stock is a step darker than the set's (pale silver head, grey coat, slate legs) so that under the
// stop's lamp its folds still read and it never goes to a white shape; silver foil for its hat and the slash on its
// chest, and a white scarf that streams out behind it.
//
// Remove this file and its hooks in rails.js (`st.fig`) and journey.js (Drive, the keys) and the ride goes back
// to the lens stepping off the train by itself.

import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, damp, ease, canvas2d } from './kit.js';
import { CAST, coatOf, printer, spring, BY, LEAN, ROLL, TWIST, SQ, HY, HZ, HIP, SPREAD, KNEE, ANK, SW, OUT, ELB, WIND, FWD, NP } from './cast.js';
import { WING as WING_SHAPE, WING_SHEETS, buildWing, wingLines } from './wing.js';    // the paraglider's wing (the flight's too: one wing either side of the cut)
import { SKYLINE, skyRun } from './skyline.js';                                       // the way in from the sky: where the train is met, and when
import { fx as snd } from './sound.js';

const HALF = Math.PI / 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Its sizes, in the set's own units: a coach is 0.95 long and 0.5 to its roof, a stop's page 6.6 across. It stands
// 0.39 to the top of its hat: a little under the cab's roof.
const FOOT = 0.016, SHIN = 0.046, THIGH = 0.044, PELVIS = 0.012, TORSO = 0.094, NECK = 0.012;
// Where the shoulders stand out from the middle: beyond the coat's widest edge (0.041, at its top) by the upper arm's
// own thickness and a little more, so an arm hanging straight down clears it (see `ROOM`, below `posed`).
const SHOULDER = 0.053;
const RAD = 0.055;                          // the room it takes on the ground
const WALK = 0.42, RUN = 1.15;              // its two paces, units a second
const STRIDE = [0.2, 0.36];                 // ground covered by one cycle of the legs at each
const G = 6.4, LEAP = 1.66;                 // how fast it falls, and how fast a jump leaves the ground (0.21 up)
const FLOOR = 0.011;                        // the face of the page (rails.js FORM)
const CELL = 0.025;                         // the plan it finds its way by (fine enough to find the tight ways through)
// How close it goes to a card: the room it takes across, so it brushes past an edge rather than keeping clear of it.
const SNUG = 0.047;
// What it has to bend to go under: how tall it stands, and how low it goes when it ducks (walker `duckK`), the most
// of either while it walks, for each of the cast (measured off the figures themselves: tools walk-measure.mjs).
const HEADROOM = { plain: [0.40, 0.225], globetrotter: [0.367, 0.231], admachine: [0.355, 0.225], saas: [0.343, 0.303], nightshift: [0.403, 0.228], rocket: [0.388, 0.22], operator: [0.357, 0.228] };
const HOP = 0.15;                            // lower than this it hops over
// Off the page (terrain.js, `st.ground`): the whole mountain is its to run about. A ledge it walks into it goes up in
// one leap if it is no taller than LEAP_MAX (it springs as high as the ledge needs and a little over, and comes down on
// top); an edge it walks off it drops from. A step of up to STEP_UP it just steps up.
const LEAP_MAX = 3.2, STEP_UP = 0.075, PUSH = 0.1;
// A big drop opens the wing as a parachute: falling this fast with this much still under it. It comes down at
// CHUTE.sink (faster from high up, so a long way down takes seconds, not minutes), drifts on ahead at CHUTE.glide
// (steered like walking), flares near the ground and lands soft; the wing falls ahead of it and folds away.
const CHUTE = { open: 0.75, fall: 1.2, sink: [0.42, 2.4], high: [1.5, 12], glide: 0.18, steer: 0.62, take: 0.42, fold: 1.1 };
// A hard landing (no wing): over this fast down it lands deep and comes up slower; running, it rolls out of it.
const HARD = [2.0, 3.4], TUMBLE = { v: 0.3, dur: 0.56, c: 0.11 };
const PAGE_X = 3.3, PAGE_Z = -0.72;           // the page's own sheet (rails.js): its half-width, and its front edge just behind the line
const COL = 0.01;                            // a standing card is seen as columns this wide (`profile`)
// In the engine's own terms (it is drawn 1.05 ahead of the train's middle, rails.js buildTrain): where the driver
// stands, at the outer window and high enough that its head fills it; where it crosses the cab's sides, by the doorway
// cut in each at its back (`fitCab`), climbing in and out; and the spot on the ground beside it. The gap behind the
// cab is only 0.11 across (0.085 under the coach roof's overhang), less than any of them is from front to back with
// what they wear (a hat's brim, a pack: up to 0.19), and more across the shoulders. So the cab's sides are open at the
// back, a third of the way along (`DOOR`), from their foot to the head of the window, as an engine's cab often is: the
// gap and the doorway are 0.245 across together. It goes through them side-on, at `DOOR_X`, where every one of them
// clears both the coach's end and the side beyond the doorway whichever way it faces.
const ENGINE = 1.05, CAB = { x: -0.29, y: 0.2, z: 0.05 }, DOOR = 0.32, DOOR_X = -0.526, DOOR_Z = -0.44;
// The hops in and out by the doorway (`play`), each way over its own part of the move. In: across the line of the
// cab's side low, and up onto the footplate only then. Out: up off it and down, and out.
const IN_DOOR = { h: 0.05, dur: 0.66, zAt: [0, 1], yAt: [0.4, 1] };
const OUT_DOOR = { h: 0.03, dur: 0.66, zAt: [0, 1], yAt: [0.1, 0.7] };
// What there is to walk on at a stop: the open page, to the edge of the ballast and to just short of the spine.
const FRONT = -0.38, SIDE = 3.15;
// Coming in from the sky (`fromSky`), flying a paraglider onto the train, which is out on the track it lays itself in
// the air (rails.js `skyTrack`, skyline.js). `path` is where its wing goes, in the terms of where it is met: the
// train's own, as the train is the moment it lets go (along the track from the train's middle, up from the rails,
// across; rails.js `st.skyRig`). It comes the other way to the train, high over the track ahead of the engine and
// down along its outer side (the lens's: the shots all keep to it, with the mountain behind), turns in, and comes on
// a last leg straight at the cab's doorway on that side at the height of its footplate (at `door`, in the engine's
// terms: a little further in from the coach's end than it is climbed through on foot, `DOOR_X`, as it comes with its
// arms and what it holds flung wider, and the widest of that still clears both sides). The train is climbing to
// the place for most of that and crawling through it for the rest, so the last of the path is carried along with the
// train wherever it is (`glide`). It flies at `v`, and over the last `brake` of the way it flares, slowing to
// `flare`; once its feet are `letGo` from the track's middle, at the door, it lets go of the wing and swings in.
const SKY = {
  path: [[4.5, 4.55, -0.7], [3.3, 3.75, -1.35], [2.15, 2.95, -2.5], [0.8, 2.12, -2.5], [0.46, 1.54, -1.6], [0.542, 1.2, -0.75], [0.542, 1.17, -0.1]],
  v: 1.15, flare: 0.36, brake: 1.05, letGo: 0.34, door: -0.508,
};
// The wing is wing.js's (its shape, and its lines). What is this figure's own: it hangs from the wing `SK` over its
// feet, as a pendulum does, and swings like one (`swing`: how fast, and how soon it settles); and where the wing
// comes to rest once let go of: lying along the engine's cab roof (`rest`, in the engine's terms).
// (`riser`: its lines are gathered this far out to either side, clear of the widest brim any of the cast wears.)
const WING = { ...WING_SHAPE, swing: [6.4, 0.3], roof: 0.668, cab: [-0.59, -0.07], rest: [-0.33, 0.69, 0], riser: 0.09 };

// A pose is every joint's angle in one row of numbers, so two can be mixed.
const mixP = (P, Q, w) => { if (w <= 0) return; if (w >= 1) { P.set(Q); return; } for (let k = 0; k < NP; k++) P[k] += (Q[k] - P[k]) * w; };

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), PJ = { x: 0, y: 0 }, PJ2 = { x: 0, y: 0 };
const WP = [0, 0];
const GA = new THREE.Vector3(), GB = new THREE.Vector3(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), B1 = new THREE.Box3();
const RC = new THREE.Raycaster();
const QI = new THREE.Quaternion(), M2Q = new THREE.Quaternion(), VC = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), QY = new THREE.Quaternion(), QID = new THREE.Quaternion(), HAND = [new THREE.Vector3(), new THREE.Vector3()];
let SKY_PATH = null;
const skyPath = () => SKY_PATH || (SKY_PATH = new THREE.CatmullRomCurve3(SKY.path.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal'));
/** How each of the cast carries itself when it has no style of its own (the visitor). */
const PLAIN = { pace: 1, stride: 1, bounce: 1, swing: 1, twist: 1, lean: 0, droop: 0, knees: 1 };

/** The figure, built at rest: feet on y = 0, facing +x. Joints are groups; `pose` turns them. */
function buildFigure(C, cast, owned) {
  const geos = [], mats = [];
  const mat = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, envMapIntensity: 0.35, ...o }); mats.push(m); return m; };
  const look = cast ? cast.look : { coat: 'rust', face: 'sky', leg: 'cobalt' };
  const k = { C, mat, geos, mats, print: printer(owned) };
  const M = {
    coat: coatOf(k, look), face: mat(C[look.face]), leg: mat(C[look.leg]), ink: mat(C.coal),
    foil: mat(C.gold, { roughness: 0.38, metalness: 0.6 }),
    scarf: mat(C.cream, { side: THREE.DoubleSide }),
  };
  // Every fold of the paper shows as a fine crease.
  const crease = new THREE.LineBasicMaterial({ color: 0x3b404a, transparent: true, opacity: 0.6 });
  mats.push(crease);
  const add = (geo, m, parent, x = 0, y = 0, z = 0, fold = true) => {
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    if (fold) { const e = new THREE.EdgesGeometry(geo, 15); geos.push(e); mesh.add(new THREE.LineSegments(e, crease)); }
    parent.add(mesh);
    return mesh;
  };
  const prism = (r0, r1, len, n = 5) => new THREE.CylinderGeometry(r0, r1, len, n).translate(0, -len / 2, 0);
  const joint = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  const root = new THREE.Group();
  root.name = 'visitor';
  // The pelvis carries the legs; the chest stands on it and leans and twists by itself.
  const body = joint(root, 0, FOOT + SHIN + THIGH + PELVIS, 0);
  add(new THREE.CylinderGeometry(0.033, 0.029, 0.03, 6).scale(0.72, 1, 1), M.leg, body, 0, -0.004, 0);
  const legs = [1, -1].map((s) => {
    const hip = joint(body, 0, -PELVIS, s * 0.018);
    add(prism(0.0125, 0.011, THIGH), M.leg, hip);
    const knee = joint(hip, 0, -THIGH, 0);
    add(prism(0.011, 0.0095, SHIN), M.leg, knee);
    const ankle = joint(knee, 0, -SHIN, 0);
    add(new THREE.BoxGeometry(0.042, FOOT, 0.026).translate(0.009, -FOOT / 2, 0), M.ink, ankle, 0, 0, 0, false);
    return { hip, knee, ankle };
  });
  const chest = joint(body, 0, 0.008, 0);
  add(new THREE.CylinderGeometry(0.041, 0.033, TORSO, 6).scale(0.72, 1, 1), M.coat, chest, 0, TORSO / 2, 0);
  const mark = add(new THREE.BoxGeometry(0.004, 0.044, 0.008), M.foil, chest, 0.025, TORSO * 0.55, 0, false);
  mark.rotation.x = -0.5;                                  // the slash, as it reads from in front
  const arms = [1, -1].map((s) => {
    const sh = joint(chest, 0, TORSO - 0.013, s * SHOULDER);
    add(prism(0.0105, 0.0095, 0.048), M.coat, sh);
    const el = joint(sh, 0, -0.048, 0);
    add(prism(0.0095, 0.0085, 0.042), M.coat, el);
    const hand = joint(el, 0, -0.05, 0);
    add(new THREE.IcosahedronGeometry(0.0135, 0), M.face, hand);
    return { sh, el, hand };
  });
  const head = joint(chest, 0, TORSO + NECK, 0);
  add(new THREE.BoxGeometry(0.08, 0.084, 0.09), M.face, head, 0, 0.042, 0);
  // Its eyes (they blink: `pose`), as open as the character keeps them.
  const eye = look.eye ?? 1;
  const eyes = [1, -1].map((s) => { const g = joint(head, 0.0405, 0.047 - (1 - eye) * 0.004, s * 0.019); add(new THREE.BoxGeometry(0.004, 0.02, 0.011), M.ink, g, 0, 0, 0, false); g.scale.y = eye; return g; });
  if (!cast) {
    // A hat folded from one sheet, its crown across the head, a band of card at its foot.
    const hat = add(new THREE.CylinderGeometry(0.046, 0.046, 0.104, 3), M.foil, head, 0, 0.111, 0);
    hat.rotation.x = -HALF;
    add(new THREE.BoxGeometry(0.088, 0.011, 0.11), M.coat, head, 0, 0.0895, 0);
  }
  // The scarf: once round the neck, and its end out behind on whatever wind there is.
  const tail = [];
  if (!cast || cast.scarf) {
    add(new THREE.CylinderGeometry(0.03, 0.034, 0.018, 6, 1, true).scale(0.8, 1, 1), M.scarf, chest, 0, TORSO - 0.004, 0, false);
    let at = joint(chest, -0.024, TORSO - 0.008, 0.012);
    for (let n = 0; n < 3; n++) {
      const seg = n ? joint(at, 0, -0.03, 0) : at;
      const strip = add(new THREE.PlaneGeometry(0.016, 0.031).translate(0, -0.0155, 0), M.scarf, seg, 0, 0, 0, false);
      strip.rotation.y = 0.9;
      tail.push(seg);
      at = seg;
    }
  }
  const F = { root, body, chest, legs, arms, head, eyes, eye, tail, geos, mats, M, crease };
  // What this one wears and carries (cast.js).
  k.add = add; k.joint = joint;
  F.gear = cast ? cast.build(k, F) : {};
  F.worn = wornOf(F);
  return F;
}

/** Where a ray (from p, along d) first meets an axis-aligned box, or Infinity. */
function rayBox(p, d, b) {
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-9) { if (p[k] < b[k * 2] || p[k] > b[k * 2 + 1]) return Infinity; continue; }
    let a = (b[k * 2] - p[k]) / d[k], c = (b[k * 2 + 1] - p[k]) / d[k];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

/**
 * A standing card seen from the front, as it really is: for each column `COL` wide across it, how low and how high
 * there is card (in the hinge's terms: x along it from the hinge, y up from it). A sign on a post is in the way only
 * at its post; under a raised panel, an arch or a table there is room. Anything that turns takes the whole circle it
 * sweeps (as rails.js `footprint`). Kept on the card until a part of it moves or grows.
 */
const TV = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], PM = new THREE.Matrix4();
function profile(q) {
  const parts = [];
  q.g.updateMatrixWorld(true);
  PM.copy(q.g.matrixWorld).invert();
  let sig = '';
  for (const m of q.g.children) {
    m.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      let turns = o === m ? !!(m.userData.turns || m.rotation.z) : !!o.userData.turns;
      for (let a = o.parent; !turns && a && a !== q.g; a = a.parent) if (a.userData.turns) turns = true;
      parts.push({ o, turns });
      // (What would change the shape: a part shown or hidden, grown, or moved or turned more than a little.)
      const r2 = (v) => Math.round(v * 50);
      sig += `${o.id}:${o.visible ? 1 : 0}:${o.scale.x.toFixed(2)},${o.scale.y.toFixed(2)},${r2(o.position.x)},${r2(o.position.y)},${turns ? '' : Math.round(o.rotation.z * 10)};`;
    });
  }
  if (q.prof && q.prof.sig === sig) return q.prof;
  // Every triangle (or circle) in the card's own terms.
  const tris = [], circles = [];
  let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
  for (const { o, turns } of parts) {
    if (turns) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const sp = o.geometry.boundingSphere, r = (Math.hypot(sp.center.x, sp.center.y) + sp.radius) * Math.max(o.scale.x, o.scale.y);
      circles.push([o.position.x, o.position.y, r]);
      xa = Math.min(xa, o.position.x - r); xb = Math.max(xb, o.position.x + r);
      za = Math.min(za, o.position.z - 0.01); zb = Math.max(zb, o.position.z + 0.01);
      continue;
    }
    const M = new THREE.Matrix4().multiplyMatrices(PM, o.matrixWorld);
    if (o.isInstancedMesh) {
      // (Many copies: taken as the box round all of them, from the front.)
      o.computeBoundingBox();
      const b = new THREE.Box3().copy(o.boundingBox).applyMatrix4(M);
      tris.push(new Float32Array([b.min.x, b.min.y, b.max.x, b.min.y, b.max.x, b.max.y]), new Float32Array([b.min.x, b.min.y, b.max.x, b.max.y, b.min.x, b.max.y]));
      xa = Math.min(xa, b.min.x); xb = Math.max(xb, b.max.x); za = Math.min(za, b.min.z); zb = Math.max(zb, b.max.z);
      continue;
    }
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const tri = new Float32Array(6);
      for (let v = 0; v < 3; v++) {
        TV[v].fromBufferAttribute(pos, idx ? idx.getX(t + v) : t + v).applyMatrix4(M);
        tri[v * 2] = TV[v].x; tri[v * 2 + 1] = TV[v].y;
        xa = Math.min(xa, TV[v].x); xb = Math.max(xb, TV[v].x); za = Math.min(za, TV[v].z); zb = Math.max(zb, TV[v].z);
      }
      tris.push(tri);
    }
  }
  if (!(xb > xa)) return (q.prof = { sig, x0: 0, n: 0, za: 0, zb: 0, lo: new Float32Array(0), hi: new Float32Array(0) });
  const x0 = Math.floor(xa / COL) * COL, n = Math.max(1, Math.ceil((xb - x0) / COL));
  const lo = new Float32Array(n).fill(Infinity), hi = new Float32Array(n).fill(-Infinity);
  const put = (k, y) => { if (y < lo[k]) lo[k] = y; if (y > hi[k]) hi[k] = y; };
  for (const t of tris) {
    const ta = Math.min(t[0], t[2], t[4]), tb = Math.max(t[0], t[2], t[4]);
    const k0 = clamp(Math.floor((ta - x0) / COL), 0, n - 1), k1 = clamp(Math.floor((tb - x0) / COL), 0, n - 1);
    for (let k = k0; k <= k1; k++) {
      const c0 = x0 + k * COL, c1 = c0 + COL;
      // The triangle's height range within this column: its corners in it, and where its sides cross the column's.
      for (let v = 0; v < 3; v++) {
        const ax = t[v * 2], ay = t[v * 2 + 1], bx = t[((v + 1) % 3) * 2], by = t[((v + 1) % 3) * 2 + 1];
        if (ax >= c0 && ax <= c1) put(k, ay);
        for (const cx of [c0, c1]) if ((ax - cx) * (bx - cx) < 0) put(k, ay + ((by - ay) * (cx - ax)) / (bx - ax));
      }
    }
  }
  for (const [cx, cy, r] of circles) {
    const k0 = clamp(Math.floor((cx - r - x0) / COL), 0, n - 1), k1 = clamp(Math.floor((cx + r - x0) / COL), 0, n - 1);
    for (let k = k0; k <= k1; k++) {
      const d = Math.max(0, Math.abs(x0 + (k + 0.5) * COL - cx) - COL / 2), h = Math.sqrt(Math.max(0, r * r - d * d));
      put(k, cy - h); put(k, cy + h);
    }
  }
  return (q.prof = { sig, x0, n, za, zb, lo, hi });
}

class Walker {
  constructor(K, st, C, GAP, type) {
    this.K = K; this.st = st; this.GAP = GAP;
    this.cast = CAST[type] || null;
    this.style = { ...PLAIN, ...(this.cast ? this.cast.walk : {}) };
    this.fig = buildFigure(C, this.cast, K.owned);
    this.gear = this.fig.gear;
    // How it moves between the poses: its speed a moment ago and how fast that is changing (it leans into a start
    // and rocks back from a stop), how fast it is turning, what it does when left standing, and its blinks.
    this.acc = 0; this.vPrev = 0; this.yawRate = 0; this.yawPrev = 0; this.turnE = 0; this.turnS = 0; this.sway = { x: 0, v: 0 };
    this.still = 0; this.fid = null; this.fidLast = null; this.fidK = 0; this.fidN = 0;
    this.blinkT = 2; this.blink = 9; this.S = null;
    this.P = new Float32Array(NP); this.Q = new Float32Array(NP);
    this.mode = 'cab';          // 'cab' at the controls, 'script' climbing in or out, 'out' on the set
    this.i = -1; this.X = 0;
    this.x = 0; this.y = FLOOR; this.floor = FLOOR; this.flat = null; this.z = 0; this.yaw = 0; this.v = 0; this.vy = 0; this.vx = 0; this.vz = 0;
    this.air = false; this.crouch = 0; this.boost = 1; this.landT = 9; this.landK = 0;
    this.path = null; this.pace = WALK; this.then = null; this.act = null; this.script = null; this.boarding = false;
    this.phase = 0; this.amt = 0; this.runK = 0; this.airK = 0; this.actK = 0;
    this.duckK = 0; this.duckW = 0;
    this.room = HEADROOM[type] || HEADROOM.plain;
    this.look = { y: 0, z: 0 }; this.gaze = null;
    this.thr = 0; this.whistle = 0; this.vel0 = 0;
    this.grid = null; this.gridT = 0;
    this.bumped = new Set();
    this.ghosts = new Set();
    this.ride = null;          // what it is riding, if anything (vehicles.js)
    this.pushT = 0; this.pushH = 0; this.leap = null; this.carBox = null; this.LND = { floor: 0, wall: false, high: 0, ceil: Infinity };
    this.C = C; this.sky = null; this.wing = null; this.hangT = this.hangK = 0; this.roofY = 0.508; this.aboard = false;
    this.tilt = new THREE.Quaternion();     // how far it hangs off upright, under its wing (`glide`)
    this.chute = null; this.roll = null; this.landHard = 0;   // a parachute on a big drop, a roll out of a hard landing
    this.home = -1; this.homeT = 0;          // the stop it got out at (it may roam onto another's page: `rehome`)
    this.fitCab(C);
    this.fitMark(C);
    this.fitWing();
    this.seat();
  }
  /** Off the train (out on the set, or on the way out or in). */
  get away() { return this.mode !== 'cab'; }
  /**
   * Out of the train on its feet, or climbing in or out of it: what the train waits for (journey.js `tick`). Not
   * while it is in the air under its wing: the train rolls in under that.
   */
  get afoot() { return this.mode === 'out' || this.mode === 'script'; }
  /** Out and off its stop's page: up the mountain, along the line, on the train (rails.js follows it differently). */
  get roam() {
    if (this.mode !== 'out' || this.i < 0) return false;
    const z0 = this.grid ? this.grid.z0 : -3.5;
    return Math.abs(this.x) > SIDE + 0.15 || this.z < z0 - 0.15 || this.z > FRONT + 0.12 || Math.abs((this.floor ?? FLOOR) - FLOOR) > 0.12;
  }
  /** Going somewhere, or in the air: not standing idle (journey.js brings an idle visitor back aboard). */
  get busy() { return this.mode === 'out' && (!!this.path || this.air || this.crouch > 0 || this.v > 0.1 || !!this.act); }

  // ------------------------------------------------------------------ the cab

  /**
   * The cab, made to be stood in: its back is open (as a real engine's is, to the tender), its walls are card on
   * both faces, its windows are cut through instead of printed lit, each side has a doorway at its back (open from
   * its foot to the window's head, and into the window: `DOOR`), and a warm sheet on the inside of its front wall
   * lights whoever is at the controls from in front. A regulator to pull, and a floor to stand on.
   */
  fitCab(C) {
    const car = this.st.cars[0], K = this.K;
    const cab = car.children.find((m) => m.geometry && m.geometry.parameters && m.geometry.parameters.width === 0.42 && m.geometry.parameters.height === 0.52);
    if (!cab || !Array.isArray(cab.material)) return;
    const two = (m) => { const c = m.clone(); c.side = THREE.DoubleSide; return c; };
    const [px, , py, ny, pz] = cab.material;              // [+x, −x, +y, −y, +z, −z]
    // What is cut out of a side: its window, as the side is printed (rails.js), and the doorway at its back. (The
    // back is the print's left on the +z side and its right on the −z side, which is seen from the other way.)
    const cut = (back) => {
      const [cv, g] = canvas2d(84, 104);
      g.fillStyle = '#fff'; g.fillRect(0, 0, 84, 104);
      g.fillStyle = '#000'; g.fillRect(84 * 0.2, 104 * 0.14, 84 * 0.6, 104 * 0.3);
      g.fillRect(back ? 84 * (1 - DOOR) : 0, 104 * 0.14, 84 * DOOR, 104 * 0.86);
      const alpha = new THREE.CanvasTexture(cv);
      K.owned.push(alpha);
      const side = two(pz);
      side.alphaMap = alpha; side.alphaTest = 0.5; side.emissiveIntensity = 0;
      return side;
    };
    cab.material = [two(px), new THREE.MeshBasicMaterial({ visible: false }), two(py), two(ny), cut(0), cut(1)];
    cab.castShadow = true;
    const cx = cab.position.x;
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), K.glow('lit', 0.9));
    lamp.position.set(cx + 0.2, 0.47, 0);
    lamp.rotation.y = -HALF;
    car.add(lamp);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.012, 0.34), two(py));
    plate.position.set(cx, CAB.y - 0.006, 0);
    plate.receiveShadow = true;
    car.add(plate);
    const lever = new THREE.Group();
    lever.position.set(CAB.x + 0.085, CAB.y + 0.155, 0.002);
    const steel = K.std({ color: C.gold, metalness: 0.7, roughness: 0.35 });
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.056, 0.007).translate(0, 0.028, 0), steel);
    const knob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.009, 0), steel);
    knob.position.y = 0.058;
    lever.add(rod, knob);
    car.add(lever);
    this.lever = lever;
  }

  /** Where it has been sent: a ring of foil on the ground that opens and fades. */
  fitMark(C) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.04, 28).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: C.lit, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false;
    m.renderOrder = 3;
    this.mark = { m, t: 9 };
    // A soft dark patch under it: on a dark page a cast shadow is lost, and without one a jump reads as a slide up
    // the screen. It shrinks and fades as it leaves the ground.
    const [cv, g] = canvas2d(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    this.K.owned.push(tex);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17).rotateX(-HALF), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
    this.blob.visible = false;
    this.blob.renderOrder = 2;
    this.K.root.add(this.blob);                     // (in the world from the start, for scene.js `warm`; put where it is wanted when it is)
  }

  /** At the controls: on the engine, wherever it is. */
  seat() {
    this.unride();
    const r = this.fig.root;
    this.st.cars[0].add(r);
    r.position.set(CAB.x, CAB.y, CAB.z);
    r.rotation.set(0, 0, 0);
    this.mode = 'cab';
    this.path = this.act = this.script = this.then = null;
    this.boarding = false; this.air = false; this.vy = 0; this.v = 0; this.crouch = 0; this.i = -1; this.watch = null;
    this.fid = null; this.still = 0;
    this.mark.m.visible = false;
    this.blob.visible = false;
    this.sky = null; this.hangT = this.hangK = 0; this.snug = false; this.snugK = 0;
    this.tilt.identity(); this.sliding = false; this.slideK = 0; this.slideT = 0; this.upT = 1; this.aboard = false;
    // (A wing it has let go of is the engine's by now, and finishes folding itself away: `settle`.)
    if (this.chute) this.chuteAway();
    if (this.wing) this.wing.g.visible = false;
    this.roll = null; this.landHard = 0; this.home = -1;
    if (this.st) this.st.roamAt = -1;
    this.unbump();
    this.grace = 0;
  }
  /**
   * Down off the gondola's parachute (gondola.js): where it sets down at stop i, in that stop's own terms (on the page,
   * out in front of the train), and onto its feet there, facing `yaw`. Its figure takes over from the one that flew
   * down, in the same place, the frame it lands; it is given a moment on its feet before the train's rules about who
   * is out apply to it (`grace`), as the Journey lets it out of the train only once it is down (journey.js `getOut`).
   */
  dropSpot(i, x = 0.3, z = -1.25) {
    const i0 = this.i; this.i = i;
    const y = this.land(x, z, FLOOR + 0.6).floor;
    this.i = i0;
    return { x, y, z };
  }
  dropIn(i, x, z, yaw) {
    this.unride(); this.cancel(); this.act = null;
    this.standOn(i);
    this.home = i; this.homeT = 0;
    this.mode = 'out'; this.script = null; this.boarding = false; this.sky = null; this.aboard = false; this.sliding = false;
    this.x = x; this.z = z; this.yaw = yaw; this.v = this.vx = this.vz = this.vy = 0;
    this.y = this.floor = this.land(x, z, FLOOR + 0.6).floor;
    this.air = false; this.crouch = 0; this.landT = 0; this.landK = 1; this.grace = 1.5;
    this.tilt.identity(); this.fid = null; this.still = 0;
    this.fig.root.visible = true;
  }
  /** Onto stop i's page (its group is in the stop's own terms, `x` along the line from the stop's middle). */
  standOn(i) {
    this.i = i; this.X = i * this.GAP;
    this.st.site[i].inner.add(this.fig.root);
    this.st.site[i].inner.add(this.mark.m);
    this.st.site[i].inner.add(this.blob);
    this.grid = null;
    this.flat = this.sheets(i);
  }

  /**
   * What lies flat on stop i's page and is walked on (a street, a square, an apron, a sheet or two thick): the page
   * itself is FLOOR, these stand a few hundredths above it, and without them its feet and its shadow sink into them.
   */
  sheets(i) {
    const inner = this.st.site[i].inner, skip = new Set([this.fig.root, this.blob, this.mark.m]), out = [];
    for (const q of this.K.pops) if (q.g) skip.add(q.g);
    inner.updateMatrixWorld(true);
    M1.copy(inner.matrixWorld).invert();
    const look = (o) => {
      if (skip.has(o) || !o.visible) return;
      if (o.isMesh && o.geometry && !o.isInstancedMesh) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        B1.copy(o.geometry.boundingBox).applyMatrix4(M2.multiplyMatrices(M1, o.matrixWorld));
        const area = (B1.max.x - B1.min.x) * (B1.max.z - B1.min.z);
        if (B1.max.y - B1.min.y < 0.03 && B1.max.y > FLOOR + 0.002 && B1.max.y < 0.08 && area > 0.3) out.push(o);
      }
      for (const c of o.children) look(c);
    };
    look(inner);
    return out;
  }
  /** The height of what it stands on at (x, z), in the stop's terms. */
  ground(x, z) {
    const L = this.flat;
    if (!L || !L.length || this.i < 0) return FLOOR;
    const inner = this.st.site[this.i].inner;
    GA.set(this.X + x, 0.3, z).applyMatrix4(inner.matrixWorld);
    GB.set(this.X + x, 0, z).applyMatrix4(inner.matrixWorld).sub(GA).normalize();
    RC.set(GA, GB);
    let y = FLOOR;
    for (const h of RC.intersectObjects(L, false)) {
      const ly = inner.worldToLocal(GA.copy(h.point)).y;
      if (ly > y && ly < 0.09) y = ly;
    }
    return y;
  }

  // ------------------------------------------------------------------ the mountain (terrain.js)

  /** (x, z) of stop i's terms, in the world's. */
  toWorld(x, z, o = this.st.site[this.i]) {
    const c = Math.cos(o.psi), s = Math.sin(o.psi);
    WP[0] = o.x + x * c + z * s; WP[1] = o.z - x * s + z * c;
    return WP;
  }
  /**
   * Roamed onto another stop's page (down the line's deck, or down the mountain): from here it is that stop's, in its
   * terms, so its cards are solid round it and answer when touched, its game is laid out, and its cards stand up for
   * it (rails.js reads `st.roamAt`). Where it stands, which way it faces and where the lens is looking from are kept
   * exactly: only the terms change. Back on its own page, it is its own stop's again.
   */
  rehome() {
    const st = this.st;
    if (this.mode !== 'out' || this.i < 0 || !st.ground || this.air || this.ride || this.act || this.boarding || this.crouch > 0) return;
    const W = this.toWorld(this.x, this.z), wx = W[0], wz = W[1], oi = st.site[this.i], wy = oi.y + this.y;
    let to = -1, best = Infinity;
    for (let j = 0; j < st.site.length; j++) {
      const o = st.site[j];
      if (!o) continue;
      const dx = wx - o.x, dz = wz - o.z, c = Math.cos(o.psi), s = Math.sin(o.psi);
      const x = dx * c - dz * s, z = dx * s + dz * c, y = wy - o.y;
      // (On its page: inside the sheet, at the page's height. Its own stop's page wins when it is on two.)
      if (Math.abs(x) > SIDE + 0.05 || z > FRONT + 0.05 || z < -3.2 || Math.abs(y - FLOOR) > 0.1) continue;
      const d = j === this.i ? -1 : dx * dx + dz * dz;
      if (d < best) { best = d; to = j; }
    }
    if (to < 0 || to === this.i) { st.roamAt = this.home >= 0 && this.i !== this.home ? this.i : -1; return; }
    const oj = st.site[to], c = Math.cos(oj.psi), s = Math.sin(oj.psi);
    const local = (x, z) => { const P = this.toWorld(x, z, oi), dx = P[0] - oj.x, dz = P[1] - oj.z; return [dx * c - dz * s, dx * s + dz * c]; };
    const dy = oi.y - oj.y, dpsi = oi.psi - oj.psi, cd = Math.cos(dpsi), sd = Math.sin(dpsi);
    if (this.path) for (const w of this.path) { const L = local(w.x, w.z); w.x = L[0]; w.z = L[1]; }
    if (st.walk) { const L = local(st.walk.x, st.walk.z); st.walk.x = L[0]; st.walk.z = L[1]; }
    if (st.walkTo) { const L = local(st.walkTo.x, st.walkTo.z); st.walkTo.x = L[0]; st.walkTo.z = L[1]; }
    const L = local(this.x, this.z);
    this.x = L[0]; this.z = L[1]; this.y += dy; this.floor += dy;
    const vx = this.vx, vz = this.vz; this.vx = vx * cd + vz * sd; this.vz = -vx * sd + vz * cd;
    this.yaw = wrap(this.yaw + dpsi);
    if (this.cam) { if (this.cam.rth != null) this.cam.rth += oi.deg - oj.deg; if (this.cam.ry != null) this.cam.ry += dy; }
    this.mark.m.visible = false;
    this.unbump();
    this.standOn(to);
    st.roamAt = this.home >= 0 && to !== this.home ? to : -1;
  }
  /** The train's three cars as boxes in this stop's terms (each car's own outline, where it stands now). */
  trainBoxes() {
    const cars = this.st.cars, o = this.st.site[this.i];
    if (!cars || !o) return null;
    if (!this.carBox) {
      // Each car's outline in its own terms, measured once (the figure is not in the cab while it is out).
      this.carBox = cars.map((car) => {
        const b = new THREE.Box3();
        car.updateMatrixWorld(true);
        M1.copy(car.matrixWorld).invert();
        car.traverse((m) => {
          if (!m.isMesh || !m.geometry || m === this.fig.root || !m.visible) return;
          let p = m.parent;
          while (p && p !== car) { if (p === this.fig.root) return; p = p.parent; }
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          b.union(B1.copy(m.geometry.boundingBox).applyMatrix4(M2.multiplyMatrices(M1, m.matrixWorld)));
        });
        return b;
      });
      this.boxes = cars.map(() => ({ x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 }));
    }
    const c = Math.cos(o.psi), s = Math.sin(o.psi);
    cars.forEach((car, k) => {
      const b = this.carBox[k], q = this.boxes[k], dx = car.position.x - o.x, dz = car.position.z - o.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c, ly = car.position.y - o.y;
      q.x0 = lx + b.min.x; q.x1 = lx + b.max.x; q.y0 = ly + b.min.y; q.y1 = ly + b.max.y; q.z0 = lz + b.min.z; q.z1 = lz + b.max.z;
    });
    return this.boxes;
  }
  /**
   * What feet at height y find at (x, z), in the stop's terms: the floor they can stand on, and whether something
   * is in the way (a stack's side, the deck's, the train's) and how high its top is. On the page this is the page
   * (and whatever lies flat on it); off it, the mountain (terrain.js); and the train standing at the stop.
   */
  land(x, z, y) {
    const R = this.LND, T = this.st.ground, o = this.st.site[this.i], tall = this.room[0];
    R.floor = FLOOR; R.wall = false; R.high = 0; R.ceil = Infinity;
    if (!T || !o) { R.floor = this.ground(x, z); return R; }
    const W = this.toWorld(x, z), P = T.probe(W[0], W[1], y + o.y, tall);
    R.floor = P.floor - o.y; R.wall = P.wall; R.high = P.high - o.y; R.ceil = P.ceil - o.y;
    // The page's own sheet (and what lies flat on it) over the cards it is laid on.
    // (rails.js lays it from PAGE_Z, just behind the line, back as far as its spine needs.)
    const sp = this.K.spines ? this.K.spines[this.i] ?? -4.5 : -4.5, back = PAGE_Z - Math.max(7.8, 2 * (PAGE_Z - sp) + 0.15);
    if (Math.abs(x) <= PAGE_X && z >= back && z <= PAGE_Z && R.floor < FLOOR + 0.03) R.floor = Math.max(R.floor, Math.abs(x) <= SIDE ? this.ground(x, z) : FLOOR);
    const B = this.trainBoxes();
    if (B) for (const b of B) {
      if (x < b.x0 - 0.01 || x > b.x1 + 0.01 || z < b.z0 - 0.01 || z > b.z1 + 0.01) continue;
      if (b.y1 <= y + STEP_UP) R.floor = Math.max(R.floor, b.y1);
      else if (b.y0 < y + tall) { R.wall = true; R.high = Math.max(R.high, b.y1); }
    }
    return R;
  }
  /** Whether something stands in its way at (x, z) for feet at y: a card (the page's plan), or the mountain's ground. */
  solid(x, z, y = this.y) { return this.shut(x, z) || (!!this.st.ground && this.land(x, z, y).wall); }
  /** The highest thing a ray (in the stop's terms, from p along d) meets first: the mountain, the line, the train. */
  sight(p, d, far = 90) {
    if (!this.st.ground) return Infinity;
    // (The ground's own heights, the page's sheet and the train's roofs; the sheets laid flat on the page are too thin
    // to matter to where a tap lands, and sounding them takes a ray each.)
    const T = this.st.ground, o = this.st.site[this.i], B = this.trainBoxes();
    const tops = (x, z) => {
      const W = this.toWorld(x, z);
      let h = T.top(W[0], W[1]) - o.y;
      if (Math.abs(x) <= PAGE_X && z <= PAGE_Z && z > -9) h = Math.max(h, FLOOR);
      if (B) for (const b of B) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) h = Math.max(h, b.y1);
      return h;
    };
    let s0 = 0, s = 0.05;
    while (s < far) {
      const x = p[0] + d[0] * s, y = p[1] + d[1] * s, z = p[2] + d[2] * s;
      if (y <= tops(x, z)) {
        let a = s0, b = s;
        for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (p[1] + d[1] * m <= tops(p[0] + d[0] * m, p[2] + d[2] * m)) b = m; else a = m; }
        return b;
      }
      s0 = s; s += 0.03 + s * 0.012;
    }
    return Infinity;
  }

  /**
   * Out of the cab, back to its doorway and down onto the ground beside the line, and a few steps into the set.
   * (Through the doorway side-on: there is room for it that way and not for its shoulders, so it turns to the page
   * only once it is out, as it drops.)
   */
  alight(i) {
    // (Facing back along the cab on the way out, a hat's brim leads toward the coach: it crosses a little further in.)
    const tx = this.st.x - i * this.GAP, dx = tx + ENGINE + DOOR_X + 0.008;
    this.x = tx + ENGINE + CAB.x; this.y = CAB.y; this.z = CAB.z; this.yaw = 0;
    this.standOn(i);
    this.home = i;
    this.mode = 'script';
    this.script = [
      { face: Math.PI, dur: 0.3 },
      { walk: [dx, 0], pace: WALK * 0.85, snug: true },
      // (Up off the footplate and down out of the doorway, turning to the page once it is clear of the cab.)
      { hop: [dx, FLOOR, DOOR_Z], ...OUT_DOOR, turn: HALF, turnAt: [0.75, 1], snug: true },
      { fn: () => { this.mode = 'out'; this.goTo(clamp(dx + 0.15, -SIDE, SIDE), -1.25, false); } },
    ];
  }
  /**
   * Back to the cab's doorway (running if it is far, or if the train is held for it, `hurry`: the ride was sent on
   * while it was out, and waits), up into it and forward to the controls.
   */
  board(hurry = false) {
    this.unride();
    const tx = this.st.x - this.X, dx = tx + ENGINE + DOOR_X, cx = tx + ENGINE + CAB.x;
    this.cancel(true);
    this.boarding = true;
    const up = () => {
      this.mode = 'script';
      this.script = [
        // (Into the doorway side-on, turned to the cab's front before it is level with its side: see `alight`.)
        { hop: [dx, CAB.y, 0], ...IN_DOOR, turn: 0, turnAt: [0, 0.3], snug: true },
        { walk: [cx, CAB.z], pace: WALK * 0.85, snug: true },
        { fn: () => this.seat() },
      ];
    };
    // Off roaming the mountain, far from the train or up or down a ledge from it: it is put back in the cab at once
    // (the lens comes back to the train with it). Near, it runs back to the doorway (straight there if off the page).
    const far = Math.hypot(dx - this.x, DOOR_Z - this.z);
    if (this.st.ground && (far > 6 || Math.abs(this.y - FLOOR) > 0.3 || this.air)) { this.boarding = false; this.seat(); return; }
    this.goTo(dx, DOOR_Z, hurry || far > 1.1, up, this.roam);
  }

  // ------------------------------------------------------------------ from the sky

  /**
   * In from the sky (journey.js `from: 'sky'`, rails.js `sky`), flying a paraglider onto the train, which is out on
   * the track it lays itself in the air. It is already flying as the ride opens (the wing opened over the flight's
   * scene, the other side of the cut): sat in its harness with its hands up on the brakes, high over the track ahead
   * of the engine and coming the other way, down along the train's outer side as the train climbs to meet it, round,
   * and in on a last leg straight at the cab's doorway. Over the last of the way it flares (both brakes down, its
   * legs down under it), slowing, and swings forward under the wing as it slows; at the doorway it lets go and swings
   * on in through it feet first, leaning back with its knees up, onto the footplate, stands, turns to the cab's front
   * and walks forward to the controls. The wing, let go of, settles over the cab's roof and folds itself away.
   *
   * The train is moving all the while (slowly, where it is met). So it flies in the terms of the place it is met at,
   * which stands still, with the last of its path carried along with the train; and from the moment it lets go it is
   * in the engine's own terms (`aboard`), as the cab is: whatever the train does then, it comes through the doorway
   * and across the footplate exactly as it would if the train stood.
   */
  fitWing() {
    // Its two sheets are the flight's (wing.js): the paper world's own card, coloured to each. (Made with the figure
    // and kept folded away on it: it is in the world when the world is made ready, scene.js `warm`, so opening it
    // costs nothing.)
    this.wing = wingFor(this.K, this.C, this.fig, this.K.owned);
    this.wing.low = null; this.wing.loose = null;
    this.fig.root.add(this.wing.g);
  }
  fromSky(st) {
    this.seat();
    const body = st.cars[1] && st.cars[1].children.find((m) => m.name === 'fused');
    if (body) { if (!body.geometry.boundingBox) body.geometry.computeBoundingBox(); this.roofY = body.geometry.boundingBox.max.y; }
    const c = this.wing;
    this.wingAway();
    if (c.g.parent !== this.fig.root) this.fig.root.add(c.g);
    c.g.visible = true;
    // In the terms of where it is met.
    this.i = -1; this.X = 0;
    st.skyRig.add(this.fig.root);
    st.skyRig.add(this.blob);
    this.mode = 'sky';
    this.sky = { ph: 'fall', t: 0, s: 0, L: skyPath().getLength(), h: 0, vy: 0, fl: 0, inGap: false, tx: null, vt: 0, vx: 0, vz: 0, wy: 0, ax: 0, az: 0, sx: 0, sz: 0, svx: 0, svz: 0, yawW: 0, fv: [0, 0, 0] };
    this.hangT = this.hangK = 1; this.landT = 9; this.landK = 0;
    this.v = 0; this.amt = 0; this.runK = 0; this.air = false;
    this.glide(st, 0);
  }
  /** Each frame of it: flying, until it lets go; from there it is a script like any other (`play`), in the engine's terms. */
  skyStep(st, dt) {
    if (this.mode === 'sky') this.glide(st, dt);
  }
  /**
   * Flying. Its wing goes along `SKY.path` at its pace (slower in the flare, and held back if the train it is flying
   * onto is behind its time, so they still meet), and it hangs from the wing as a pendulum does: pushed out from
   * under it by how the wing speeds up, slows and turns (out of a turn, forward in the flare), and swinging back.
   */
  glide(st, dt) {
    const k = this.sky, cur = skyPath(), SK = WING.SK, rig = st.skyRig;
    // How far the train is from where it will be when it is let go for (along the track there, which is straight
    // and level): from where the engine is, once it is on that stretch; from the timetable before that.
    let tx = st.x - SKYLINE.at;
    if (dt > 0) { rig.updateMatrixWorld(); tx = lerp(tx, rig.worldToLocal(st.cars[0].getWorldPosition(V1)).x - ENGINE, smooth(-2.5, -1.5, tx)); }
    if (k.tx == null) k.tx = tx;
    const late = skyRun(k.t) - st.x;
    const fl = smooth(SKY.brake, 0.15, k.L - k.s), slow = 1 - 0.85 * smooth(0.3, 1.3, late) * smooth(0.45, 0.7, k.s / k.L);
    const v = lerp(SKY.v, SKY.flare, fl) * slow;
    k.t += dt * slow;
    k.fl = fl;
    k.s = Math.min(k.L + 0.3, k.s + v * dt);
    const u = Math.min(1, k.s / k.L), W = GA, T = GB;
    cur.getPointAt(u, W); cur.getTangentAt(u, T);
    if (k.s > k.L) W.addScaledVector(T, k.s - k.L);
    // (Carried with the train over the last of the way, so it comes in to the doorway wherever the train is. It is
    // going with the train well before the door: what that pulls it back by, as it hangs, has swung out by then.)
    const w = smooth(0.5, 0.8, u);
    W.x += tx * w;
    k.vt = dt > 0 ? (tx - k.tx) / dt : k.vt;
    const vx = T.x * v + k.vt * w, vz = T.z * v;
    k.tx = tx; k.wy = T.y * v;
    if (dt > 0) {
      k.ax += ((vx - k.vx) / dt - k.ax) * damp(14, dt);
      k.az += ((vz - k.vz) / dt - k.az) * damp(14, dt);
      // (On the last leg it steadies itself across the way it is going, as a pilot does on the brakes: it comes to
      // the doorway swinging forward, not from side to side.)
      const [g, ze] = WING.swing, om = Math.sqrt(g / SK), m = Math.ceil(dt * 120), h = dt / m, zx = lerp(ze, 1.1, smooth(0.62, 0.86, k.s / k.L));
      for (let i = 0; i < m; i++) {
        k.svx += (-om * om * k.sx - 2 * zx * om * k.svx - k.ax) * h; k.sx += k.svx * h;
        k.svz += (-om * om * k.sz - 2 * ze * om * k.svz - k.az) * h; k.sz += k.svz * h;
      }
    }
    k.vx = vx; k.vz = vz;
    // Its heading is the wing's, along its own path (at the door that is square on to the cab, though the train is
    // carrying both of them along).
    const yw = Math.atan2(-T.z, T.x);
    k.yawW = dt > 0 ? k.yawW + wrap(yw - k.yawW) * damp(5, dt) : yw;
    this.yaw = k.yawW;
    // Its feet, out from under the wing as far as it has swung (never so far it would be over the top), and it
    // hangs along the line from them up to the wing.
    const r = Math.hypot(k.sx, k.sz), q = Math.min(1, (0.55 * SK) / Math.max(r, 1e-6)), sx = k.sx * q, sz = k.sz * q;
    const dy = Math.sqrt(SK * SK - sx * sx - sz * sz), fx = W.x + sx, fy = W.y - dy, fz = W.z + sz;
    this.tilt.setFromUnitVectors(UP, V1.set(-sx, dy, -sz).divideScalar(SK));
    if (dt > 0) { k.fv[0] = (fx - this.x) / dt; k.fv[1] = (fy - this.y) / dt; k.fv[2] = (fz - this.z) / dt; }
    this.x = fx; this.y = fy; this.z = fz;
    this.floor = FLOOR;
    const hh = Math.max(0, fy - this.roofY);
    k.vy = dt > 0 ? (hh - k.h) / dt : 0; k.h = hh;
    if (dt > 0 && ((u > 0.8 && Math.abs(fz) <= SKY.letGo) || k.s >= k.L + 0.3)) this.letGo(st);
  }
  /**
   * At the doorway: it lets go of the wing and swings on in on what it was going, down onto the footplate. From here
   * both are the engine's, and go with it: the wing to come down onto the cab's roof (`settle`), the figure through
   * the doorway and to the controls.
   */
  letGo(st) {
    const k = this.sky, c = this.wing, car = st.cars[0], r = this.fig.root;
    k.ph = 'in'; k.inGap = true; k.fl = 1;
    // Where its lines end now, in the wing's own terms, to gather up to it from there.
    c.w.updateMatrix();
    M1.copy(c.w.matrix).invert();
    c.low = [];
    for (let i = 0; i < c.tops.length; i++) c.low.push(V2.fromArray(c.lp, i * 6 + 3).applyMatrix4(M1).toArray());
    // (From where it is now, this frame, which `pose` has not drawn yet: handed over from where it was last drawn
    // it would stand still for a frame.)
    r.position.set(this.X + this.x, this.y, this.z);
    r.quaternion.copy(this.tilt).multiply(QY.setFromAxisAngle(UP, this.yaw));
    st.skyRig.updateMatrixWorld(true);
    car.updateMatrixWorld(true);
    car.attach(c.w);
    c.w.add(c.lines);
    // How the wing was going, and how the figure was, as the engine sees them (it is going too), in its terms.
    st.skyRig.getWorldQuaternion(QI);
    car.getWorldQuaternion(M2Q).invert();
    V2.set(k.vx - k.vt, k.wy, k.vz).applyQuaternion(QI).applyQuaternion(M2Q);
    const fv = V1.set(k.fv[0] - k.vt, k.fv[1], k.fv[2]).applyQuaternion(QI).applyQuaternion(M2Q).toArray();
    // …and how the wing will lie: level along the roof, nose whichever way across it is nearer the way it faces now.
    V1.set(1, 0, 0).applyQuaternion(c.w.quaternion);
    const yaw = Math.abs(wrap(Math.atan2(-V1.z, V1.x) - HALF)) < HALF ? HALF : -HALF;
    // (`s0`: as full as it was at that breath, which it goes on from.)
    c.loose = { t: 0, p: c.w.position.clone(), v: V2.clone(), q0: c.w.quaternion.clone(), q1: new THREE.Quaternion().setFromAxisAngle(UP, yaw), s0: c.w.scale.clone() };
    // The figure, into the engine's terms where it is (it turns no way it was not turned: the two point the same way).
    car.attach(r);
    car.add(this.blob);
    this.aboard = true;
    this.X = 0; this.x = r.position.x; this.y = r.position.y; this.z = r.position.z;
    this.tilt.copy(r.quaternion).multiply(QY.setFromAxisAngle(UP, this.yaw).invert());
    this.mode = 'script';
    this.script = [
      // (Facing the doorway, feet first and leaning back: its head comes through under the doorway's head, which
      // standing it would not; there is room across for its shoulders with the gap behind the cab, and it lands at
      // `SKY.door`, where it can turn. Then up, round to the cab's front, and forward as climbing in from the ground is.)
      { swing: [SKY.door, CAB.y, 0], v0: fv, lean: 0.64 },
      { wait: 0.2 },
      { face: 0, dur: 0.42 },
      { walk: [CAB.x, CAB.z], pace: WALK * 0.85, snug: true, soft: true },
      { fn: () => this.seat() },
    ];
  }
  /**
   * The wing, let go of: on the way it was going for a moment, then down onto the cab's roof, emptying as it comes
   * (flatter and flatter), its lines gathering up to it; then folded up along its length, smaller and smaller until it
   * is gone. Never into the roof: wherever it is over it, it is held clear of it by its lowest point there.
   */
  settle(dt) {
    const c = this.wing, L = c.loose, w = c.w;
    L.t += dt;
    const t = L.t, R = WING.R, [rx, ry, rz] = WING.rest, sk = 16, sd = 2 * 0.85 * Math.sqrt(sk), p = L.p, v = L.v;
    v.x += (sk * (rx - p.x) - sd * v.x) * dt; p.x += v.x * dt;
    v.y += (sk * (ry - p.y) - sd * v.y) * dt; p.y += v.y * dt;
    v.z += (sk * (rz - p.z) - sd * v.z) * dt; p.z += v.z * dt;
    w.quaternion.slerpQuaternions(L.q0, L.q1, smooth(0, 0.85, t));
    const flat = smooth(0.05, 0.85, t), fold = smooth(0.65, 1.5, t), gone = 1 - ease.in(smooth(1.3, 1.95, t));
    const sx = lerp(1, 0.7, fold) * gone, sy = lerp(1, 0.28, flat) * gone, sz = lerp(1, 0.14, fold) * gone;
    const b0 = smooth(0, 0.35, t), s0 = L.s0;
    w.scale.set(Math.max(lerp(s0.x, 1, b0) * sx, 1e-4), Math.max(lerp(s0.y, 1, b0) * sy, 1e-4), Math.max(lerp(s0.z, 1, b0) * sz, 1e-4));
    // (Its lowest point over the roof: the arch drops away from its middle, so the furthest of it over the roof,
    // which is the roof's far edge while it is its full length and its own tips once it has folded in over it. It
    // goes from the one to the other with the fold's first half, a little ahead of where the tips really are, so
    // it rises off the roof and stops rising gently: followed exactly, it would stop dead as they came over.)
    const [c0, c1] = WING.cab, half = R * Math.sin(WING.A), span = half * sz;
    if (Math.abs(p.z) - 0.18 * sx < 0.24 && p.x - span < c1 && p.x + span > c0) {
      const far = Math.min(Math.max(Math.abs(c0 - p.x), Math.abs(c1 - p.x)), half);
      const drop = lerp(R - Math.sqrt(R * R - far * far), R - Math.sqrt(R * R - half * half), smooth(0.65, 1.0, t));
      p.y = Math.max(p.y, WING.roof + 0.006 + sy * (drop + 0.011));
    }
    w.position.copy(p);
    // Its lines, gathering up to it and going.
    const g = ease.out(smooth(0, 0.6, t)), lp = c.lp;
    for (let i = 0; i < c.tops.length; i++) {
      const a = c.tops[i].p, b = c.low[i], o = i * 6;
      lp[o] = a[0]; lp[o + 1] = a[1]; lp[o + 2] = a[2];
      lp[o + 3] = lerp(b[0], a[0], g); lp[o + 4] = lerp(b[1], a[1] - 0.02, g); lp[o + 5] = lerp(b[2], a[2], g);
    }
    c.lines.geometry.attributes.position.needsUpdate = true;
    c.lines.material.opacity = 0.85 * (1 - smooth(0.12, 0.6, t));
    c.lines.visible = c.lines.material.opacity > 0.01;
    if (t >= 1.95) this.wingAway();
  }
  /**
   * The parachute: the same wing it flies in on, opened over it on a big drop. It comes out of a bundle on its back,
   * up and open over it as the lines come tight, and it hangs under it as it does from the wing coming in, hands up
   * on the brakes. Near the ground it flares (`flare`) and lands soft; the wing is let go of and falls on ahead,
   * emptying, and folds away into nothing where it lies.
   */
  chuteOpen() {
    const c = this.wing;
    if (!c) return;
    this.wingAway();
    this.chute = { t: 0, k: 0, flare: 0, down: false, f: 0, sway: Math.random() * TAU };
    snd('chute');
    c.g.visible = true;
    this.leap = null;
  }
  chuteDown() {
    const C = this.chute, c = this.wing, r = this.fig.root;
    C.down = true; C.f = 0;
    // (Let go of where it is: it stays where it falls, in the page's terms, as the figure runs on out of the landing.)
    if (r.parent) {
      r.position.set(this.X + this.x, this.y, this.z);
      r.updateMatrixWorld(true);
      r.parent.updateMatrixWorld(true);
      r.parent.attach(c.w);
      C.p0 = c.w.position.clone(); C.q0 = c.w.quaternion.clone(); C.s0 = c.w.scale.clone();
      C.fwd = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    }
  }
  chuteAway() { this.chute = null; this.wingAway(); }
  chutePose(dt, t) {
    const C = this.chute, c = this.wing, w = c.w, F = this.fig;
    if (!C.down) { chuteOpenPose(c, C.k, C.flare, C.sway, F, t); return; }
    // Let go of: on ahead and down, tipping over onto its nose as it empties, flatter, then folded up to nothing.
    const f = C.f, on = ease.out(smooth(0, 0.7, f)), dn = ease.inOut(smooth(0, 0.75, f)), gone = 1 - ease.in(smooth(0.6, 1, f));
    w.position.copy(C.p0).addScaledVector(C.fwd, 0.42 * on);
    w.position.y = lerp(C.p0.y, this.y + 0.02, dn);
    QI.setFromAxisAngle(V1.set(-C.fwd.z, 0, C.fwd.x).normalize(), -1.15 * dn);
    w.quaternion.copy(QI).multiply(C.q0);
    w.scale.set(Math.max(1e-4, C.s0.x * lerp(1, 0.7, f) * gone), Math.max(1e-4, C.s0.y * lerp(1, 0.12, smooth(0, 0.6, f)) * gone), Math.max(1e-4, C.s0.z * lerp(1, 0.5, smooth(0.3, 1, f)) * gone));
    c.lines.material.opacity = 0.85 * (1 - smooth(0, 0.2, f)); c.lines.visible = c.lines.material.opacity > 0.01;
    void dt;
  }
  /** The wing put back, out of sight, for next time. */
  wingAway() {
    const c = this.wing;
    if (!c) return;
    c.loose = null;
    if (c.w.parent !== c.g) c.g.add(c.w);
    if (c.lines.parent !== c.g) c.g.add(c.lines);
    c.w.position.set(0, WING.SK, 0); c.w.quaternion.identity(); c.w.scale.set(1, 1, 1);
    c.lines.material.opacity = 0.85; c.lines.visible = true;
    c.g.visible = false;
  }

  // ------------------------------------------------------------------ the plan of the page

  /** Which of the set's cards stand on this stop's open page right now (a card lying flat is walked over). */
  standing(q, i, B) { return q.si === i && q.z < 0 && q.fp && (q.pg < 0 || q.pg === B.page) && q.o > 0.35; }
  /**
   * The page as it can be walked: each standing card as what it really is from the front (`profile`), not its box,
   * so it is stopped only where there is card and brushes past edges: open where there is room under it to walk
   * through upright, ducked under (`duck`) where there is room only crouched, hopped where it is low, and shut
   * (grown by the room the figure takes) where there is no way past. Kept as strips (`g.rects`, exact: what it walks
   * by) and as a grid of cells for finding a way round. Cards stand and fold as pages turn, so it is drawn again
   * twice a second while it is out.
   */
  plan(i, B) {
    const x0 = -SIDE, z0 = B.zs + 0.3, nx = Math.ceil((2 * SIDE) / CELL), nz = Math.max(4, Math.ceil((FRONT - z0) / CELL));
    let g = this.grid;
    if (!g || g.nx !== nx || g.nz !== nz) g = { nx, nz, c: new Uint8Array(nx * nz), gs: new Float32Array(nx * nz), from: new Int32Array(nx * nz), shut: new Uint8Array(nx * nz) };
    g.x0 = x0; g.z0 = z0; g.i = i; g.page = B.page;
    g.c.fill(0);
    const X = i * this.GAP, [tall, low] = this.room, rects = (g.rects = []);
    for (const q of this.K.pops) {
      if (!this.standing(q, i, B)) continue;
      const fp = q.fp, pr = profile(q);
      // Front to back: as thick as it is, and as far as it tips back as it settles, up to the height of the figure.
      const tip = 0.085 * Math.min(fp.h, tall);
      const r0 = q.z + Math.min(0, pr.za) - SNUG - (q.dir < 0 ? 0.005 : tip), r1 = q.z + Math.max(0, pr.zb) + SNUG + (q.dir < 0 ? tip : 0.005);
      // Runs of columns of one kind, each a strip.
      let run = null;
      const close = () => {
        if (!run) return;
        const a = q.x - X + pr.x0 + run.k0 * COL, b = q.x - X + pr.x0 + (run.k1 + 1) * COL;
        rects.push({ x0: a - SNUG, x1: b + SNUG, z0: r0, z1: r1, kind: run.kind, clr: run.clr });
        run = null;
      };
      for (let k = 0; k <= pr.n; k++) {
        let kind = 0, clr = Infinity;
        if (k < pr.n && pr.hi[k] > pr.lo[k]) {
          const lo = pr.lo[k], hi = pr.hi[k];
          if (lo >= tall + 0.012) kind = 0;                  // room to walk under it upright
          else if (hi < HOP) kind = 1;                       // low: hopped
          else if (lo >= low + 0.012) { kind = 4; clr = lo; } // room only crouched
          else kind = 2;
        }
        if (run && kind !== run.kind) close();
        if (!kind) continue;
        if (!run) run = { kind, k0: k, k1: k, clr: Infinity };
        run.k1 = k; run.clr = Math.min(run.clr, clr);
      }
      close();
    }
    // The grid: a cell takes the kind of the strip its middle is in (shut over low over open).
    for (const r of rects) {
      if (r.kind === 4) continue;
      const ix0 = Math.max(0, Math.ceil((r.x0 - x0) / CELL - 0.5)), ix1 = Math.min(nx - 1, Math.floor((r.x1 - x0) / CELL - 0.5));
      const iz0 = Math.max(0, Math.ceil((r.z0 - z0) / CELL - 0.5)), iz1 = Math.min(nz - 1, Math.floor((r.z1 - z0) / CELL - 0.5));
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const k = iz * nx + ix; if (g.c[k] < r.kind) g.c[k] = r.kind; }
    }
    this.grid = g;
  }
  /** What is at (x, z): 0 open, 1 low (hopped), 2 a card, 3 off the page. (Exact, from the strips: not the grid.) */
  cell(x, z) {
    const g = this.grid;
    if (!g) return 0;
    if (z > FRONT || z < g.z0 || Math.abs(x) > SIDE) return this.st.ground ? 0 : 3;   // (the mountain's own ground answers there: `land`)
    let c = 0;
    for (const r of g.rects) {
      if (r.kind === 4 || x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
      if (r.kind === 2) return 2;
      c = 1;
    }
    return c;
  }
  /** How much room there is over (x, z) under a card it has to duck under (Infinity: none over it). */
  headroom(x, z) {
    const g = this.grid;
    let m = Infinity;
    if (g) for (const r of g.rects) if (r.kind === 4 && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && r.clr < m) m = r.clr;
    return m;
  }
  shut(x, z) { const c = this.cell(x, z); return c >= 2; }
  /** The open cell nearest to cell k (rings outwards), or -1. */
  nearOpen(k) {
    const g = this.grid, ix = k % g.nx, iz = (k / g.nx) | 0;
    for (let r = 1; r < 80; r++) {
      let best = -1, bd = Infinity;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = ix + dx, z = iz + dz;
        if (x < 0 || z < 0 || x >= g.nx || z >= g.nz || g.c[z * g.nx + x] >= 2) continue;
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = z * g.nx + x; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  /** Whether it can go straight from a to b (a low card on the way is hopped, so that is clear too). */
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * 0.5));
    for (let k = 1; k <= n; k++) if (this.shut(lerp(ax, bx, k / n), lerp(az, bz, k / n))) return false;
    return true;
  }
  /** A way from here to there, round whatever stands between: A* over the cells, then pulled as straight as it goes. */
  route(bx, bz) {
    const g = this.grid;
    if (!g) return [{ x: bx, z: bz }];
    if (this.clear(this.x, this.z, bx, bz) && !this.shut(bx, bz)) return [{ x: bx, z: bz }];
    const { nx, nz, c, gs, from, shut: done } = g;
    const ci = (x, z) => clamp(Math.floor((z - g.z0) / CELL), 0, nz - 1) * nx + clamp(Math.floor((x - g.x0) / CELL), 0, nx - 1);
    const s = ci(this.x, this.z);
    let e = ci(bx, bz), exact = true;
    if (c[e] >= 2) { e = this.nearOpen(e); exact = false; if (e < 0) return null; }
    gs.fill(Infinity); from.fill(-1); done.fill(0);
    const ex = e % nx, ez = (e / nx) | 0;
    const h = (k) => { const dx = Math.abs((k % nx) - ex), dz = Math.abs(((k / nx) | 0) - ez); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    // A binary heap of [f, cell].
    const hf = [], hk = [];
    const push = (f, k) => { let i = hf.length; hf.push(f); hk.push(k); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= hf[i]) break; [hf[p], hf[i]] = [hf[i], hf[p]]; [hk[p], hk[i]] = [hk[i], hk[p]]; i = p; } };
    const pop = () => {
      const k = hk[0], lf = hf.pop(), lk = hk.pop();
      if (hf.length) {
        hf[0] = lf; hk[0] = lk;
        let i = 0;
        for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hf.length && hf[l] < hf[m]) m = l; if (r < hf.length && hf[r] < hf[m]) m = r; if (m === i) break; [hf[m], hf[i]] = [hf[i], hf[m]]; [hk[m], hk[i]] = [hk[i], hk[m]]; i = m; }
      }
      return k;
    };
    gs[s] = 0; push(h(s), s);
    let found = false, n = 0;
    while (hf.length && n++ < nx * nz * 2) {
      const k = pop();
      if (done[k]) continue;
      done[k] = 1;
      if (k === e) { found = true; break; }
      const kx = k % nx, kz = (k / nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const x = kx + dx, z = kz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        const j = z * nx + x;
        if (c[j] >= 2 || done[j]) continue;
        if (dx && dz && (c[kz * nx + x] >= 2 || c[z * nx + kx] >= 2)) continue;     // never round a corner of a card
        const w = gs[k] + (dx && dz ? 1.414 : 1) * (c[j] === 1 ? 3 : 1);
        if (w < gs[j]) { gs[j] = w; from[j] = k; push(w + h(j), j); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let k = e; k >= 0 && k !== s; k = from[k]) cells.push(k);
    cells.reverse();
    const pts = [{ x: this.x, z: this.z }, ...cells.map((k) => ({ x: g.x0 + ((k % nx) + 0.5) * CELL, z: g.z0 + (((k / nx) | 0) + 0.5) * CELL }))];
    if (exact) pts[pts.length - 1] = { x: bx, z: bz };
    // Pulled straight: from each point, on to the furthest one that can be gone to directly.
    const out = [];
    for (let i = 0; i < pts.length - 1;) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.clear(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
  /** Off whatever it is riding (vehicles.js), where it is: set down on the ground beside it. */
  unride() {
    const r = this.ride;
    if (!r) return;
    this.ride = null;
    if (r.off) r.off(this);
    this.tilt.identity();
  }
  /** The keys held, as a heading on the page (camera-relative), and whether to hurry: or null. */
  wish(S, st) {
    const keys = st.keys;
    if (!keys || !(keys.x || keys.y) || !S || !S.camera || this.i < 0) return null;
    S.camera.getWorldDirection(V1);
    const o = st.site[this.i], cs = Math.cos(o.psi), sn = Math.sin(o.psi);
    let fx = V1.x * cs - V1.z * sn, fz = V1.x * sn + V1.z * cs;
    const l = Math.hypot(fx, fz) || 1;
    fx /= l; fz /= l;
    const x = fx * keys.y - fz * keys.x, z = fz * keys.y + fx * keys.x, m = Math.hypot(x, z) || 1;
    return { x: x / m, z: z / m, run: !!keys.run };
  }
  goTo(x, z, run, then = null, straight = false) {
    // (Off the page there is no plan of it to route through: straight there, up and down what is in the way.)
    this.path = (!straight && this.route(x, z)) || [{ x, z }];
    this.stuckT = 0;
    this.pace = (run ? RUN : WALK) * this.style.pace;
    this.then = then;
  }
  /** Stop what it was going to do (a touch it has not yet reached; a walk back to the train). */
  cancel(keepAct = false) {
    if (!keepAct && this.act && !this.act.fired) this.act = null;
    this.path = null; this.then = null; this.boarding = false;
  }

  // ------------------------------------------------------------------ what it does

  jump(boost = 1) {
    if (this.mode !== 'out' || this.air || this.crouch > 0 || this.duckK > 0.3 || this.roll) return;   // (not under something: its head would go into it)
    this.crouch = 0.075; this.boost = boost * ((this.cast && this.cast.jump) || 1);
    snd('hop');
    // A ledge just in front of it (a stack, the deck, the train's roof): the jump is sized to go up onto it.
    const top = this.ledge();
    if (top != null) {
      this.boost = Math.max(this.boost, Math.sqrt(2 * G * (top - this.y + 0.16)) / LEAP);
      this.crouch = 0.075 + 0.05 * clamp((top - this.y) / LEAP_MAX);     // (a deeper crouch for a bigger spring)
      this.leap = { top, v: Math.max(this.v, 0.5) };
    } else this.leap = null;
  }
  /** The top of a ledge in front of it it can leap onto (no taller than LEAP_MAX over its feet), or null. */
  ledge() {
    if (!this.st.ground || this.i < 0) return null;
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    for (let d = 0.06; d <= 0.62; d += 0.04) {
      const L = this.land(this.x + fx * d, this.z + fz * d, this.y);
      if (!L.wall) continue;
      const top = L.high;                                   // (`land` answers in one object: keep it before asking again)
      if (top - this.y <= STEP_UP || top - this.y > LEAP_MAX) return null;
      // (Room on top for it to stand: no slab just over it.)
      const R = this.land(this.x + fx * (d + 0.12), this.z + fz * (d + 0.12), top);
      return R.wall && R.high > top + STEP_UP ? null : top;
    }
    return null;
  }
  /**
   * Go up to something that can be touched and have a go at it; the card answers when it is hit (`fire`). What it
   * does is the thing's own (each has one of the three, and a second touch gets the next): a shove with both hands,
   * a kick, or a jump and a punch at it.
   */
  use(c, B) {
    if (this.mode !== 'out') return false;
    if (this.ride) { if (this.ride.tap) this.ride.tap(this, { x: clamp(c.at[0], -SIDE + 0.1, SIDE - 0.1), z: clamp(c.at[2] + 0.16, B.zs + 0.4, FRONT - 0.04) }); return true; }
    const sx = clamp(c.at[0], -SIDE + 0.1, SIDE - 0.1), sz = clamp(c.at[2] + 0.16, B.zs + 0.4, FRONT - 0.04);
    c.goes = (c.goes || 0) + 1;
    let h = c.goes;
    for (const ch of c.key) h = (h * 31 + ch.charCodeAt(0)) % 9973;
    // The character's own move the first time, and every other time after; the plain ones in between.
    const sig = this.cast && this.cast.sig, kind = sig && c.goes % 2 === 1 ? 'sig' : ['push', 'leap', 'kick'][h % 3];
    this.cancel();
    this.act = { c, B, kind, t: -1, fired: false, went: false, end: kind === 'sig' ? sig.end : kind === 'leap' ? 0.62 : 0.72 };
    this.goTo(sx, sz, Math.hypot(sx - this.x, sz - this.z) > 1.3);
    return true;
  }
  /**
   * The page's activity (journey.js `ACTIVITY`): it goes up to the one thing on the page made to be played with and
   * has a proper go at it, three moves running into one another (its own signature first, a jump at it, a kick to
   * finish), and the thing answers every hit; the last throws the page's notes up into the air.
   * (Not `play`: that name is the climb in and out, `play(dt)` below, which a second method of the same name replaced.)
   */
  playAt(c, B) {
    if (!this.use(c, B)) return false;
    if (this.ride) return true;
    const A = this.act, sig = this.cast && this.cast.sig;
    const first = sig ? 'sig' : 'push';
    A.kind = first; A.end = first === 'sig' ? sig.end : 0.72;
    A.combo = ['leap', 'kick'];
    A.play = true;
    return true;
  }
  /** The next move of the activity, from where the last one left it (already facing the thing). */
  chain(A) {
    const kind = A.combo.shift();
    this.act = { c: A.c, B: A.B, kind, t: 0, fired: false, went: false, end: kind === 'leap' ? 0.62 : 0.72, combo: A.combo, play: true };
  }
  fire(A) {
    A.fired = true;
    this.watch = { at: A.c.at, t: 0 };                    // the lens opens out to see the card answer (rails.js `follow`)
    A.c.t = 0;
    if ((A.c.burst || (A.play && !(A.combo && A.combo.length))) && !this.K.reduced) A.B.burst = { at: A.c.at, t: 0 };
    this.st.hits = (this.st.hits || 0) + 1;
    this.fired = { i: this.i, key: A.c.key, pg: A.c.pg, n: (this.fired ? this.fired.n : 0) + 1 };   // (court.js tells the others)
  }
  /** A card of stop i touched by someone else (court.js): it answers here as it did for them, if its page is open. */
  fireAt(i, key, pg) {
    const B = this.st.books && this.st.books[i];
    if (!B || B.page !== pg) return false;
    const c = this.K.touches.find((q) => q.si === i && q.pg === pg && q.key === key);
    if (!c) return false;
    c.t = 0;
    if (c.burst && !this.K.reduced) B.burst = { at: c.at, t: 0 };
    return true;
  }
  /** Cards it brushes past give a little on their hinges. */
  bump(dt) {
    for (const q of this.bumped) { q.bump *= Math.exp(-5 * dt); if (q.bump < 1e-4) { q.bump = 0; this.bumped.delete(q); } }
    if (this.v < 0.05 || this.mode !== 'out') return;
    const B = this.st.books[this.i], X = this.X;
    for (const q of this.K.pops) {
      if (!this.standing(q, this.i, B)) continue;
      if (this.x < q.fp.x0 - X - 0.02 || this.x > q.fp.x1 - X + 0.02 || Math.abs(this.z - (q.z + 0.03)) > RAD + 0.05) continue;
      const k = 0.03 + 0.05 * clamp(this.v / RUN);
      if ((q.bump || 0) < k) { q.bump = k; this.bumped.add(q); }
    }
  }
  /** Someone else (court.js: a figure from the party) brushing past the cards of stop i: they give as for its own. */
  brushAt(i, x, z, v) {
    const B = this.st.books[i], X = i * this.GAP;
    if (!B || v < 0.05) return;
    for (const q of this.K.pops) {
      if (!this.standing(q, i, B)) continue;
      if (x < q.fp.x0 - X - 0.02 || x > q.fp.x1 - X + 0.02 || Math.abs(z - (q.z + 0.03)) > RAD + 0.05) continue;
      const k = 0.03 + 0.05 * clamp(v / RUN);
      if ((q.bump || 0) < k) { q.bump = k; this.bumped.add(q); }
    }
  }
  /** A landing shakes the cards standing near where it comes down: the harder and the nearer, the more. */
  thud(s) { if (this.i >= 0) this.thudAt(this.i, this.x, this.z, s); }
  thudAt(i, x, z, s) {
    const B = this.st.books[i];
    if (!B || s < 0.3) return;
    const X = i * this.GAP, k = clamp(0.025 + s * 0.035, 0, 0.17);
    for (const q of this.K.pops) {
      if (!this.standing(q, i, B)) continue;
      const d = Math.hypot(clamp(x, q.fp.x0 - X, q.fp.x1 - X) - x, q.z + 0.03 - z);
      if (d > 0.5) continue;
      const kk = k * (1 - d / 0.5);
      if ((q.bump || 0) < kk) { q.bump = kk; this.bumped.add(q); }
    }
  }
  unbump() { for (const q of this.bumped) q.bump = 0; this.bumped.clear(); }

  /**
   * A card standing between the lens and the figure turns to tracing paper for as long as it is in the way, and
   * back to card once it is not: the figure is never lost behind the set (the lens cannot go round among the cards,
   * which fold away from it, and it only looks so far over them: rails.js `follow`).
   */
  ghost(S, st, dt) {
    const out = this.mode !== 'cab' && this.i >= 0, B = out ? st.books[this.i] : null;
    let px = 0, py = 0, pz = 0;
    if (out) {
      const o = st.site[this.i], c = S.camPos, cs = Math.cos(o.psi), sn = Math.sin(o.psi), wx = c.x - o.x, wz = c.z - o.z;
      px = wx * cs - wz * sn; py = c.y - o.y; pz = wx * sn + wz * cs;
    }
    const X = this.X;
    for (const q of out ? this.K.pops : this.ghosts) {
      let want = 0;
      if (out && this.standing(q, this.i, B) && q.z > this.z + 0.04 && pz > q.z + 0.03) {
        for (const ty of [0.05, 0.2, 0.34]) {
          const s = (q.z + 0.03 - pz) / (this.z - pz);
          if (s <= 0 || s >= 1) continue;
          const hx = px + (this.x - px) * s, hy = py + (this.y + ty - py) * s;
          if (hx > q.fp.x0 - X - 0.06 && hx < q.fp.x1 - X + 0.06 && hy > -0.02 && hy < q.fp.h + 0.02) { want = 1; break; }
        }
      }
      if (!want && !q.ghost) continue;
      q.ghost = (q.ghost || 0) + (want - (q.ghost || 0)) * damp(want ? 9 : 4, dt);
      if (!want && q.ghost < 0.01) { q.ghost = 0; veil(q, 1); this.ghosts.delete(q); continue; }
      veil(q, 1 - 0.88 * q.ghost);
      this.ghosts.add(q);
    }
  }

  /**
   * A tap on the picture while it is out (a point of the screen, as it was last drawn). On the figure: it jumps.
   * On the train: it gets back in. On a card: it goes to the card's foot, on this side of it. Otherwise it goes to
   * the place on the ground under the tap. Far, or tapped twice, it runs.
   */
  tap(S, st, tp) {
    if (this.mode !== 'out' || !S.w_ || !S.h_) return;
    const r = this.fig.root, B = st.books[this.i], X = this.X;
    r.getWorldPosition(V1);
    S.project(V1.x, V1.y, V1.z, PJ);
    S.project(V1.x, V1.y + 0.36, V1.z, PJ2);
    const hpx = Math.abs(PJ.y - PJ2.y), cx = (PJ.x + PJ2.x) / 2, cy = (PJ.y + PJ2.y) / 2;
    if (Math.abs(tp.x - cx) < Math.max(24, hpx * 0.4) && Math.abs(tp.y - cy) < Math.max(30, hpx * 0.65)) { if (!this.ride) this.jump(); return; }
    const o = st.site[this.i], cam = S.camera, cs = Math.cos(o.psi), sn = Math.sin(o.psi);
    V2.set((tp.x / S.w_) * 2 - 1, 1 - (tp.y / S.h_) * 2, 0.5).unproject(cam).sub(cam.position);
    const wx = cam.position.x - o.x, wz = cam.position.z - o.z;
    const p = [wx * cs - wz * sn, cam.position.y - o.y, wx * sn + wz * cs], d = [V2.x * cs - V2.z * sn, V2.y, V2.x * sn + V2.z * cs];
    const tx = st.x - X;
    // (Not while it rides something, vehicles.js: the train is in most of what there is to tap from up there, and a tap
    // that was meant to steer would end the ride. Then the tap steers, and the button at the foot gets off.)
    if (!this.ride && rayBox(p, d, [tx - 1.65, tx + 1.62, 0.04, 0.68, -0.24, 0.24]) < Infinity) { st.wantIn = true; return; }
    let best = Infinity, to = null;
    for (const q of this.K.pops) {
      if (!this.standing(q, this.i, B) || Math.abs(d[2]) < 1e-6) continue;
      const s = (q.z + 0.02 - p[2]) / d[2];
      if (!(s > 0) || s >= best) continue;
      const hx = p[0] + d[0] * s, hy = p[1] + d[1] * s;
      if (hx < q.fp.x0 - X || hx > q.fp.x1 - X || hy < 0 || hy > q.fp.h) continue;
      best = s; to = { x: hx, z: q.z + 0.15 };
    }
    // Where the tap meets the ground: the page; or, with the whole mountain to roam (terrain.js), whatever it meets
    // first, the page, a stack, the line's deck or the train's roof, and there it goes (up and down as it must).
    const free = !!st.ground;
    const sg = free ? this.sight(p, d) : d[1] < -1e-4 ? (FLOOR - p[1]) / d[1] : Infinity;
    if (sg < best && sg < 1e4) to = { x: p[0] + d[0] * sg, z: p[2] + d[2] * sg };
    if (!to) return;
    const onPage = (x, z) => Math.abs(x) <= SIDE && z <= FRONT && z >= (this.grid ? this.grid.z0 : -3.5);
    if (!free || (onPage(to.x, to.z) && !this.roam)) {
      to.x = clamp(to.x, -SIDE + 0.05, SIDE - 0.05);
      to.z = clamp(to.z, (this.grid ? this.grid.z0 : -3.5) + 0.05, FRONT - 0.02);
    }
    if (this.ride) { if (this.ride.tap) this.ride.tap(this, to); return; }                   // vehicles.js: steer there
    const now = performance.now(), twice = this.lastTap && now - this.lastTap.t < 380 && Math.hypot(this.lastTap.x - tp.x, this.lastTap.y - tp.y) < 48;
    this.lastTap = { t: now, x: tp.x, y: tp.y };
    this.cancel();
    const far = Math.hypot(to.x - this.x, to.z - this.z);
    this.goTo(to.x, to.z, twice || far > 1.0, null, free && (this.roam || !onPage(to.x, to.z)));
    const m = this.mark, L = this.land(to.x, to.z, 1e4);
    m.t = 0; m.m.visible = true;
    m.m.position.set(X + to.x, L.floor + 0.002, to.z);
  }

  // ------------------------------------------------------------------ each frame

  update(S, st, dt, t) {
    this.S = S;
    const still = Math.abs(st.vel) < 0.05;
    if (this.wing && this.wing.loose && dt > 0) this.settle(dt);
    const flying = this.mode === 'sky';
    if (this.sky) {
      // In from the sky, under the opening shot (or the first stop's, the moment the lens is down), onto a train
      // that is under way: it flies in the terms of where it is met, and from letting go it is in the engine's own
      // (`fromSky`). It is only ever put aboard where it is not seen to be: the ride taken on elsewhere before it is
      // in, and the shot with it (the Journey makes a move wait until it is in: journey.js `go`).
      if (st.key != null && st.key !== 'open' && st.key !== 'stop0') this.seat();
      else if (dt > 0) this.skyStep(st, dt);
    } else if (this.mode === 'cab') {
      if (st.out && st.zone >= 0 && still && dt > 0) this.alight(st.zone);
    } else if (this.grace > 0 && this.mode === 'out') {
      this.grace -= dt;                                 // just down off the gondola's parachute (`dropIn`)
    } else if (!still || (st.zone >= 0 && st.zone !== (this.home >= 0 ? this.home : this.i)) || st.key == null || !String(st.key).startsWith('stop')) {
      this.seat();                                      // the train is going (or the shot has gone): aboard at once
    } else if (!st.out && this.mode === 'out' && !this.boarding) this.board(st.to != null && st.to !== (this.home >= 0 ? this.home : this.i));
    else if (st.out && this.boarding && this.mode === 'out') this.cancel(true);
    // (The frame it lets go of its wing it has already moved, flying.)
    if (this.mode !== 'cab' && this.mode !== 'sky' && !flying && dt > 0) {
      if (this.aboard) { this.play(dt); this.vx = this.vz = 0; }
      else if (this.ride && this.mode === 'out') { this.still = 0; this.fid = null; this.ride.step(this, S, st, dt); this.follow(st); }   // vehicles.js: it rides
      else this.move(S, st, dt);
    }
    this.bump(dt);
    if (dt > 0) this.ghost(S, st, dt);
    // The mark where it was sent.
    const m = this.mark;
    if (m.m.visible) {
      m.t += dt;
      const k = clamp(m.t / 0.75);
      m.m.scale.setScalar(0.7 + 1.1 * ease.out(k));
      m.m.material.opacity = 0.85 * (1 - ease.inOut(k));
      if (k >= 1 || this.mode !== 'out') m.m.visible = false;
    }
    const b = this.blob, h = Math.max(0, this.y - this.floor);
    // (Flying, there is no ground under it to throw one on. It is drawn all the same, clear and at the figure's feet:
    // the first time a thing is drawn is the time it costs, and that is not to be the moment it lands.)
    const fly = this.mode === 'sky';
    b.visible = fly || (this.mode !== 'cab' && h < 0.3 && (this.i >= 0 || this.aboard));
    b.frustumCulled = !fly;
    if (fly) { b.position.set(this.X + this.x, this.y, this.z); b.scale.setScalar(1); b.material.opacity = 0; }
    else if (b.visible) {
      b.position.set(this.X + this.x, this.floor + 0.002, this.z);
      b.scale.setScalar(1 + 1.4 * h);
      b.material.opacity = 0.6 * clamp(1 - 3.2 * h);
    }
    // The creases are hairlines, one pixel wide however near the lens is: on a figure a few dozen pixels tall they
    // would crawl along its edges as it moves, so they come in only as it fills enough of the frame to carry them.
    const cr = this.fig.crease, cam = S.camera;
    if (cr && cam) {
      const d = Math.max(0.05, cam.position.distanceTo(this.fig.root.getWorldPosition(VC)));
      const px = (0.26 / (2 * d * Math.tan((cam.fov * Math.PI) / 360))) * (S.h_ || 800);
      cr.opacity = 0.6 * smooth(80, 210, px);
      cr.visible = cr.opacity > 0.01;
    }
    this.pose(st, dt, t);
  }

  move(S, st, dt) {
    const B = st.books[this.i];
    if (!this.grid || this.grid.page !== B.page || (this.gridT -= dt) <= 0) {
      this.plan(this.i, B);
      this.gridT = 0.5;
      // A card has come up where it stands (a page turned under it): it steps out of the way.
      if (this.mode === 'out' && !this.path && !this.air && this.shut(this.x, this.z)) {
        const g = this.grid, k = this.nearOpen(Math.floor((this.z - g.z0) / CELL) * g.nx + Math.floor((this.x - g.x0) / CELL));
        if (k >= 0) this.goTo(g.x0 + ((k % g.nx) + 0.5) * CELL, g.z0 + (((k / g.nx) | 0) + 0.5) * CELL, false);
      }
    }
    if (this.mode === 'script') { this.duckK += -this.duckK * damp(6, dt); this.play(dt); this.vx = this.vz = 0; this.follow(st); return; }

    // What it has been asked: the keys (camera-relative), a jump, the thing nearest it.
    const keys = st.keys;
    let dir = null, want = 0;
    if (keys && (keys.x || keys.y)) {
      S.camera.getWorldDirection(V1);
      const o = st.site[this.i], cs = Math.cos(o.psi), sn = Math.sin(o.psi);
      let fx = V1.x * cs - V1.z * sn, fz = V1.x * sn + V1.z * cs;
      const l = Math.hypot(fx, fz) || 1;
      fx /= l; fz /= l;
      dir = { x: fx * keys.y - fz * keys.x, z: fz * keys.y + fx * keys.x };
      want = (keys.run ? RUN : WALK) * this.style.pace;
      if (this.path || (this.act && !this.act.fired)) this.cancel();
    } else if (this.path) {
      let w = this.path[0];
      while (w && Math.hypot(w.x - this.x, w.z - this.z) < (this.path.length > 1 ? 0.08 : Math.max(0.012, this.v * dt * 1.2))) {
        if (this.path.length === 1) { this.x = w.x; this.z = w.z; }
        this.path.shift(); w = this.path[0];
      }
      if (!w) {
        this.path = null;
        const f = this.then; this.then = null;
        if (f) f();
      } else {
        const d = Math.hypot(w.x - this.x, w.z - this.z);
        dir = { x: (w.x - this.x) / d, z: (w.z - this.z) / d };
        want = this.pace * (this.path.length === 1 ? clamp(d / (this.pace > 1 ? 0.4 : 0.16), 0.3, 1) : 1);
      }
    }
    if (st.jump) { st.jump = false; this.jump(); }
    if (st.useNear) {
      st.useNear = false;
      let best = null, bd = 1.4;
      for (const c of this.K.touches) {
        if (c.si !== this.i || c.pg !== B.page) continue;
        const dd = Math.hypot(c.at[0] - this.x, c.at[2] - this.z);
        if (dd < bd) { bd = dd; best = c; }
      }
      if (best) this.use(best, B);
    }

    // A touch it has reached: it turns to face it, then has its go.
    const A = this.act;
    if (A && !this.path && !dir) {
      if (A.t < 0) {
        const e = wrap(Math.atan2(-(A.c.at[2] - this.z), A.c.at[0] - this.x) - this.yaw);
        this.yaw += e * damp(14, dt);
        if (Math.abs(e) < 0.14) A.t = 0;
      } else {
        A.t += dt;
        if (A.kind === 'leap' && !A.went && A.t >= 0.02) { A.went = true; this.crouch = 0; this.jump(1.1); }
        const hit = A.kind === 'push' ? 0.25 : A.kind === 'kick' ? 0.21 : A.kind === 'sig' ? this.cast.sig.hit : -1;
        if (!A.fired && (hit > 0 ? A.t >= hit : A.went && this.air && this.vy <= 0)) this.fire(A);
        if (A.t >= A.end && !this.air && this.crouch <= 0 && (A.kind !== 'leap' || this.landT > 0.2)) {
          if (A.combo && A.combo.length) this.chain(A);
          else { this.gaze = { at: A.c.at, t: 1.6 }; this.act = null; }
        }
      }
    }

    // Turning and pace. It turns towards where it is going before it gets up speed in that direction.
    this.turnE = 0;
    if (dir) {
      const e = wrap(Math.atan2(-dir.z, dir.x) - this.yaw);
      this.turnE = e;
      this.yaw += e * damp(this.chute && !this.chute.down ? 2.2 : this.air ? 4 : 13, dt);
      want *= 0.2 + 0.8 * Math.max(0, Math.cos(e));
    }
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    // Something low over the way: it ducks under it before its head gets there, goes on crouched (and no faster than
    // a brisk walk) for as long as it is under, and straightens up as it comes out. Nothing to press: it just does.
    const [tall, low] = this.room, reach = 0.06 + Math.max(this.v, want * 0.6) * 0.3;
    const room = Math.min(this.headroom(this.x, this.z), this.headroom(this.x + fx * reach, this.z + fz * reach), this.headroom(this.x + fx * reach * 0.5, this.z + fz * reach * 0.5));
    this.duckW = room === Infinity ? 0 : clamp((tall + 0.02 - room) / (tall - low) + 0.12);
    this.duckK += (this.duckW - this.duckK) * damp(this.duckW > this.duckK ? 10 : 5, dt);
    if (this.duckK > 0.05) want = Math.min(want, lerp(want, WALK * 1.15, smooth(0.05, 0.6, this.duckK)));
    this.v += (want - this.v) * damp(this.air ? 0.8 : want > this.v ? 7 : 11, dt);
    // (On its way up onto a ledge it keeps going over it: `jump`.)
    if (this.air && this.leap) this.v = Math.max(this.v, this.leap.v);
    // (Under the chute it drifts on ahead, steered; rolling out of a landing, it keeps going.)
    const C = this.chute;
    if (C && !C.down) this.v = lerp(this.v, Math.max(want * CHUTE.steer, CHUTE.glide), damp(1.6, dt));
    if (this.roll) this.v = Math.max(this.v, lerp(0.75, 0.35, this.roll.t / TUMBLE.dur));
    let nx = this.x + fx * this.v * dt, nz = this.z + fz * this.v * dt;
    // Into a card, or the side of a stack, the deck or the train, it slides along it; out of bounds it stops. (If it
    // is already in one, it may walk out.)
    let stopped = false;
    if (this.solid(nx, nz) && !this.solid(this.x, this.z)) {
      if (!this.solid(nx, this.z)) nz = this.z;
      else if (!this.solid(this.x, nz)) nx = this.x;
      else { nx = this.x; nz = this.z; if (!this.air) this.v *= 0.5; }
      stopped = true;
    }
    // Pressing on into a ledge: up it goes, in one leap, if it can be (`ledge`). Nothing to press: it just does.
    // (Sent somewhere it can't get to, up a face too tall, it gives up after a moment rather than walk on the spot.)
    if (stopped && !this.air && this.crouch <= 0 && want > 0.1 && this.st.ground) {
      if ((this.pushT += dt) > PUSH && this.ledge() != null) { this.pushT = 0; this.jump(); }
      if (this.path && (this.stuckT = (this.stuckT || 0) + dt) > 1.2) { this.path = null; this.then = null; this.stuckT = 0; }
    } else { this.pushT = 0; if (!stopped) this.stuckT = 0; }
    // Something low just ahead: over it.
    const ahead = 0.07 + this.v * 0.13;
    if (!this.air && this.crouch <= 0 && this.duckK < 0.05 && this.v > 0.15 && this.cell(this.x + fx * ahead, this.z + fz * ahead) === 1) this.jump(0.85);
    this.vx = (nx - this.x) / dt; this.vz = (nz - this.z) / dt;
    this.x = nx; this.z = nz;

    // Up and down (on whatever lies under it: the page, or a sheet laid on it; off the page, the mountain's own
    // ground, the line's deck or the train's roof). Off an edge, it drops.
    const LD = this.land(this.x, this.z, this.y), fl = (this.floor = LD.floor), th = this.room[0];
    if (this.crouch > 0) { this.crouch -= dt; if (this.crouch <= 0) { this.crouch = 0; this.vy = LEAP * this.boost; this.air = true; } }
    if (this.air) {
      // A big drop: the chute opens (`CHUTE`), and from then on it sinks at the chute's pace, flaring to the ground.
      const h = this.y - fl;
      if ((!this.chute || this.chute.down) && !this.ride && this.vy < -CHUTE.fall && h > CHUTE.open && this.wing) this.chuteOpen();
      const C = this.chute;
      if (C && !C.down) {
        C.t += dt;
        C.k = Math.min(1, C.t / CHUTE.take);
        const sink = lerp(CHUTE.sink[0], CHUTE.sink[1], smooth(CHUTE.high[0], CHUTE.high[1], h)) * lerp(1, 0.55, smooth(0.45, 0.08, h));
        C.flare = smooth(0.5, 0.1, h);
        this.vy -= G * dt * (1 - C.k);
        this.vy += (-sink - this.vy) * damp(6, dt) * ease.out(C.k);
      } else this.vy -= G * dt;
      this.y += this.vy * dt;
      if (this.y + th > LD.ceil && this.vy > 0) { this.vy = 0; this.y = Math.max(fl, LD.ceil - th); }    // (its head under the deck)
      if (this.y <= fl) {
        const s = -Math.min(0, this.vy);
        this.landed = { v: s, t: 0 };      // (marbles.js: a landing knocks what lies about)
        this.lands = (this.lands || 0) + 1;   // (court.js: the others see it land, and what it shakes)
        this.thud(s);
        if (s > 0.25) snd('land', { force: clamp(s / LEAP - 0.15) });
        this.landHard = C && !C.down ? 0 : clamp((s - HARD[0]) / (HARD[1] - HARD[0]));
        this.landK = C && !C.down ? 0.32 : clamp(s / LEAP, 0.4, 1);
        if (C && !C.down) this.chuteDown();
        else if (this.landHard > 0.25 && this.v > TUMBLE.v && !this.path) this.roll = { t: 0, dur: TUMBLE.dur };
        this.y = fl; this.air = false; this.vy = 0; this.landT = 0; this.leap = null;
      }
    } else if (fl < this.y - STEP_UP) { this.air = true; this.vy = 0; this.leap = null; }
    else this.y += (fl - this.y) * (Math.abs(fl - this.y) < 0.002 ? 1 : damp(30, dt));
    this.landT += dt;
    if (this.roll && (this.roll.t += dt) >= this.roll.dur) this.roll = null;
    if (this.chute && this.chute.down && (this.chute.f += dt / CHUTE.fold) >= 1) this.chuteAway();
    if ((this.homeT += dt) > 0.2) { this.homeT = 0; this.rehome(); }
    if (this.gaze && (this.gaze.t -= dt) <= 0) this.gaze = null;
    if (this.watch && (this.watch.t += dt) > 2.6) this.watch = null;
    // How it is moving, for the pose: the change in its speed and its heading.
    this.acc += ((this.v - this.vPrev) / dt - this.acc) * damp(14, dt);
    this.vPrev = this.v;
    this.yawRate += (wrap(this.yaw - this.yawPrev) / dt - this.yawRate) * damp(12, dt);
    this.yawPrev = this.yaw;
    // Left standing, it finds something to do (cast.js `fidgets`); anything asked of it, it stops.
    const busy = this.path || this.act || this.air || this.crouch > 0 || this.v > 0.06 || (keys && (keys.x || keys.y)) || st.jump;
    if (busy || !this.cast) { this.still = 0; this.fid = null; }
    else {
      this.still += dt;
      if (this.fid) { if ((this.fid.t += dt) >= this.fid.f.dur) { this.fid = null; this.still = 0.4; } }
      else if (this.still > (this.fidN ? 3.2 : 1.6) && !this.watch) {
        const L = this.cast.fidgets;
        this.fid = this.fidLast = { f: L[this.fidN++ % L.length], t: 0 };
      }
    }
    this.follow(st);
  }

  /** The lens follows it (rails.js `follow`): where it is, a little ahead of where it is going. */
  follow(st) {
    st.walkTo = { x: this.x + this.vx * 0.3, z: this.z + this.vz * 0.3, k: 1 };
  }

  /** Turning as it goes (`turn`, the heading it ends on; over `turnAt` of the move), the shorter way round. */
  turning(s, k) {
    if (s.turn == null) return;
    const [a, b] = s.turnAt || [0.15, 0.95];
    this.yaw = s.yaw0 + wrap(s.turn - s.yaw0) * ease.inOut(smooth(a, b, k));
  }
  /** Climbing in or out: a few set moves, one after another. */
  play(dt) {
    const s = this.script && this.script[0];
    if (!s) { this.script = null; this.snug = false; if (this.mode === 'script') this.mode = 'out'; return; }
    if (s.t == null) { s.t = 0; s.x0 = this.x; s.y0 = this.y; s.z0 = this.z; s.yaw0 = this.yaw; }
    s.t += dt;
    this.snug = !!s.snug;
    this.landT += dt;                                     // (it comes up out of a landing here too, not only on foot)
    let done = false;
    this.v = 0;
    if (s.face != null) {
      const k = clamp(s.t / s.dur);
      this.yaw = s.yaw0 + wrap(s.face - s.yaw0) * ease.inOut(k);
      this.v = 0.22 * Math.sin(Math.PI * k);              // (a shuffle of the feet as it turns)
      done = k >= 1;
    } else if (s.walk) {
      // (`soft`: into its stride over its first steps and out of it over its last, not at its pace from a standstill.)
      const [wx, wz] = s.walk, dx = wx - this.x, dz = wz - this.z, d = Math.hypot(dx, dz);
      const sp = (s.pace || WALK) * (s.soft ? smooth(-0.04, 0.22, s.t) * lerp(0.3, 1, smooth(0, 0.07, d)) : 1);
      if (d <= sp * dt) { this.x = wx; this.z = wz; done = true; }
      else { this.x += (dx / d) * sp * dt; this.z += (dz / d) * sp * dt; this.v = sp; }
    } else if (s.hop) {
      // A crouch, then up and over in an arc, and down into a landing. (Each way over its own part of the move if
      // it is asked to be, `xAt`, `yAt`, `zAt`, eased: one before another, round a corner.)
      const pre = 0.09, k = clamp((s.t - pre) / (s.dur - pre)), [hx, hy, hz] = s.hop;
      const at = (w) => (w ? smooth(w[0], w[1], k) : k);
      this.crouch = s.t < pre ? 0.01 : 0;
      this.x = lerp(s.x0, hx, at(s.xAt)); this.z = lerp(s.z0, hz, at(s.zAt));
      this.turning(s, k);
      const y = lerp(s.y0, hy, at(s.yAt)) + 4 * s.h * k * (1 - k);
      this.vy = dt > 0 && k > 0 ? (y - this.y) / dt : 0;
      this.y = y;
      this.air = k > 0 && k < 1;
      done = k >= 1;
      if (done) { this.air = false; this.vy = 0; this.landT = 0; this.landK = 0.6; this.crouch = 0; }
    } else if (s.drop) {
      // Off a roof (`over`, its height) and down beside it, turning on the way (`turn`): out over the edge first and
      // only then down, so it is clear of the roof before it is below it, and down hard into a deep landing.
      const pre = 0.08, k = clamp((s.t - pre) / (s.dur - pre)), [hx, hy, hz] = s.drop, o = 1 - (1 - k) * (1 - k) * (1 - k);
      this.crouch = s.t < pre ? 0.01 : 0;
      this.x = lerp(s.x0, hx, o); this.z = lerp(s.z0, hz, o);
      const y = lerp(s.y0, hy, Math.pow(k, 2.2)) + 4 * s.h * k * (1 - k);
      this.vy = dt > 0 && k > 0 ? (y - this.y) / dt : 0;
      this.y = y;
      this.turning(s, k);
      this.floor = Math.abs(this.z) < 0.27 ? s.over : hy;
      this.air = k > 0 && k < 1;
      done = k >= 1;
      if (done) { this.air = false; this.vy = 0; this.landT = 0; this.landK = 1; this.crouch = 0; this.floor = hy; }
    } else if (s.swing) {
      // Swinging in off the wing (`letGo`): on from where it let go, as fast and the way it was going, through the
      // doorway and down onto the footplate, all one curve (so nothing stops at the letting go). Feet first: it
      // leans back the way it came as far as `lean`, on from how it hung, and comes through low, just over the
      // footplate's edge and in the doorway's middle; it comes upright once it is down (`pose`).
      const [hx, hy, hz] = s.swing, v = s.v0;
      if (s.T == null) {
        s.T = clamp((2 * Math.hypot(hx - s.x0, hy - s.y0, hz - s.z0)) / (Math.hypot(v[0], v[1], v[2]) + 0.25), 0.4, 0.75);
        const d = Math.hypot(v[0], v[2]) || 1;
        s.q0 = this.tilt.clone();
        s.q1 = new THREE.Quaternion().setFromUnitVectors(UP, V1.set((-v[0] / d) * Math.sin(s.lean), Math.cos(s.lean), (-v[2] / d) * Math.sin(s.lean)));
      }
      const T = s.T, k = clamp(s.t / T), k2 = k * k, k3 = k2 * k;
      const a = 2 * k3 - 3 * k2 + 1, b = (k3 - 2 * k2 + k) * T, c = 3 * k2 - 2 * k3, d = (k3 - k2) * T;
      // (`m`: which side of the train it comes from.)
      const m = s.z0 < 0 ? -1 : 1, z = a * s.z0 + b * m * clamp(m * v[2], -1.2, 0) + c * hz - d * 0.06 * m, inside = smooth(0.3, 0.2, m * z);
      const x = a * s.x0 + b * clamp(v[0], -0.4, 0.4) + c * hx;
      this.x = lerp(x, clamp(x, hx - 0.02, hx + 0.02), inside); this.z = z;
      this.y = lerp(s.y0, hy + 0.014, smooth(0, 0.3, k)) - 0.014 * smooth(0.72, 1, k);
      this.tilt.slerpQuaternions(s.q0, s.q1, smooth(0, 0.55, k));
      this.sliding = k < 1;
      done = k >= 1;
      if (done) { this.vy = 0; this.landT = 0; this.landK = 0.5; this.floor = hy; }
    } else if (s.wait != null) done = s.t >= s.wait;
    else done = true;
    if (done) { this.script.shift(); if (s.fn) s.fn(); }
  }

  // ------------------------------------------------------------------ its pose

  pose(st, dt, t) {
    const F = this.fig, P = this.P, Q = this.Q;
    if (this.mode === 'cab') {
      // At the controls. The regulator comes back as the train pulls away (or as Drive asks), and on the pull away
      // it reaches up for the whistle.
      const acc = dt > 0 ? (st.vel - this.vel0) / dt : 0, drv = st.drive;
      if (dt > 0 && Math.abs(this.vel0) < 0.06 && Math.abs(st.vel) >= 0.06) this.whistle = 1;
      this.vel0 = st.vel;
      const want = drv ? (drv.hold ? 1 : 0) : clamp(acc * 0.7, 0, 1);
      this.thr += (want - this.thr) * damp(4, dt);
      if (this.whistle > 0) this.whistle = Math.max(0, this.whistle - dt / 1.1);
      rest(P, t);
      P[SW + 1] = 1.05 + 0.3 * this.thr; P[ELB + 1] = 1.0 - 0.35 * this.thr; P[OUT + 1] = 0.16;   // on the regulator
      P[SW] = 0.5; P[ELB] = 1.45; P[OUT] = -0.55;                                                // an elbow on the sill
      P[LEAN] = -0.05 - 0.12 * this.thr;
      P[HY] = -0.4 * smooth(0.2, 0.9, Math.sin(t * 0.23 + 1)) + 0.1 * Math.sin(t * 0.61);    // up the line, and now and then out of the window
      P[HZ] = 0.04;
      P[WIND] = clamp(Math.abs(st.vel) / 4.5);
      if (this.whistle > 0) {
        const k = Math.sin(Math.PI * (1 - this.whistle));
        P[SW] = lerp(P[SW], 2.75, k); P[ELB] = lerp(P[ELB], 0.3, k); P[OUT] = lerp(P[OUT], 0.15, k); P[HZ] += 0.2 * k;
      }
      if (this.lever) this.lever.rotation.z = 0.3 - 0.75 * this.thr;
      this.blinks(dt);
      this.apply(P, t);
      if (this.cast) this.cast.tick(this.gear, this, P, dt, t);
      return;
    }
    if (this.lever) this.lever.rotation.z = 0.3;
    // Its gait: how much it is walking, how much of that is a run, and where in the stride its legs are.
    const sp = this.air || this.ride ? 0 : this.v;
    this.amt += (clamp(sp / (WALK * 0.6)) - this.amt) * damp(10, dt);
    this.runK += (smooth(WALK * 1.05, RUN * 0.9, sp) - this.runK) * damp(6, dt);
    const S = this.style;
    if (!this.air) this.phase += (sp / (lerp(STRIDE[0], STRIDE[1], this.runK) * S.stride)) * TAU * dt;
    // A foot comes down twice a stride: heard, left then right, a little harder at a run.
    const foot = Math.floor(this.phase / Math.PI);
    if (foot !== this.foot) { this.foot = foot; if (this.amt > 0.4 && !this.air && !this.ride) snd('step', { n: foot, level: 0.7 + 0.5 * this.runK }); }
    rest(P, t);
    // Standing, it is never quite still: its weight goes from foot to foot, its shoulders rise and fall.
    const idle = 1 - this.amt;
    P[ROLL] += 0.022 * Math.sin(t * 0.7) * idle;
    P[HIP] += 0.03 * Math.sin(t * 0.7) * idle; P[HIP + 1] -= 0.03 * Math.sin(t * 0.7) * idle;
    P[OUT] -= 0.03 * Math.sin(t * 2.2) * idle; P[OUT + 1] += 0.03 * Math.sin(t * 2.2) * idle;
    P[HZ] += S.droop; P[LEAN] -= S.lean * 0.5;
    gait(P, this.phase, this.amt, this.runK, S);
    // It leans into setting off and rocks back as it pulls up (a spring, so it settles past and back), and its head
    // goes round to where it is turning before its body does.
    P[LEAN] += spring(this.sway, clamp(-this.acc * 0.045, -0.16, 0.16), dt, 140, 9);
    // (Eased: a new heading comes all at once, and the head would snap round to it.)
    this.turnS += (clamp(this.turnE, -0.9, 0.9) - this.turnS) * damp(10, dt);
    P[HY] += this.turnS * 0.5; P[TWIST] += this.turnS * 0.15;
    if (this.cast && this.cast.carry) this.cast.carry(P, this.gear, this);
    // Where it looks: at what it has just hit, or something near it that can be touched, or about.
    const B = st.books[this.i], X = this.X;
    let tgt = this.gaze ? this.gaze.at : this.act ? this.act.c.at : null;
    if (!tgt && this.v < 0.1 && B) {
      let bd = 1.1;
      for (const c of this.K.touches) {
        if (c.si !== this.i || c.pg !== B.page) continue;
        const d = Math.hypot(c.at[0] - this.x, c.at[2] - this.z);
        if (d < bd) { bd = d; tgt = c.at; }
      }
    }
    let ly = 0.3 * Math.sin(t * 0.37) * (1 - this.amt), lz = 0;
    if (tgt) {
      const dx = tgt[0] - this.x, dz = tgt[2] - this.z;
      ly = clamp(wrap(Math.atan2(-dz, dx) - this.yaw), -1.1, 1.1);
      lz = clamp(Math.atan2(tgt[1] - (this.y + 0.27), Math.hypot(dx, dz)), -0.3, 0.55);
    }
    this.look.y += (ly - this.look.y) * damp(5, dt);
    this.look.z += (lz - this.look.z) * damp(5, dt);
    P[HY] += this.look.y * (1 - 0.6 * this.amt);
    P[HZ] += this.look.z * (1 - 0.6 * this.amt);
    void X;

    // In the air: tucked going up, reaching for the ground coming down.
    this.airK += ((this.air ? 1 : 0) - this.airK) * damp(this.air ? 22 : 14, dt);
    if (this.airK > 0.002) {
      rest(Q, t);
      const u = smooth(0.5, -0.5, this.vy);              // 0 rising … 1 falling
      Q[HIP] = lerp(0.8, 0.3, u); Q[HIP + 1] = lerp(0.2, -0.05, u);
      Q[KNEE] = lerp(1.35, 0.45, u); Q[KNEE + 1] = lerp(0.75, 0.3, u);
      Q[SW] = lerp(2.5, 1.1, u); Q[SW + 1] = lerp(2.1, 1.2, u);
      Q[OUT] = lerp(0.15, -0.95, u); Q[OUT + 1] = lerp(-0.15, 0.95, u);       // (up beside its head, then out wide)
      Q[ELB] = Q[ELB + 1] = lerp(0.3, 0.2, u);
      Q[LEAN] = lerp(-0.14, 0.02, u) - 0.2 * this.runK;
      Q[SQ] = lerp(1.07, 0.99, u);
      Q[HZ] = lerp(0.15, -0.1, u);
      Q[WIND] = 0.5;
      Q[HY] = P[HY];
      mixP(P, Q, this.airK);
    }
    // Under its wing (`fromSky`): sat back in the harness, its legs hanging from the knee and swinging a little, a
    // hand up on each brake, looking down ahead at where it is going. In the flare both brakes come down to its hips
    // and its legs come down under it, to land on. It lets go as it lands.
    // (Over half a second each way, eased at both ends: the arms leave the brakes at rest.)
    const hung = this.mode === 'sky' || (this.mode === 'out' && this.chute && !this.chute.down);
    this.hangT = clamp((this.hangT || 0) + (hung ? dt : -dt) / (this.mode === 'sky' ? 0.5 : 0.34));
    this.hangK = this.hangT * this.hangT * this.hangT * (this.hangT * (this.hangT * 6 - 15) + 10);
    if (this.hangK > 0.002) {
      rest(Q, t);
      const fl = this.mode === 'sky' && this.sky ? ease.inOut(this.sky.fl) : this.chute ? ease.inOut(this.chute.flare) : 1, sw = Math.sin(t * 1.25) * (1 - fl);
      // (Raised out through the side, not up past the face, so pulling down they come to its sides the same way.)
      Q[OUT] = lerp(-2.05, -0.42, fl); Q[OUT + 1] = -Q[OUT]; Q[SW] = Q[SW + 1] = lerp(0.3, 0.22, fl); Q[ELB] = Q[ELB + 1] = lerp(0.75, 0.4, fl);
      Q[HIP] = lerp(1.32, 0.5, fl) + 0.06 * sw; Q[HIP + 1] = lerp(1.26, 0.38, fl) - 0.06 * sw;
      Q[KNEE] = lerp(1.42, 0.42, fl) - 0.1 * sw; Q[KNEE + 1] = lerp(1.36, 0.3, fl) + 0.1 * sw;
      Q[SPREAD] = -0.07; Q[SPREAD + 1] = 0.07;
      Q[LEAN] = lerp(0.14, -0.04, fl); Q[HZ] = lerp(-0.16, -0.28, fl); Q[HY] = P[HY]; Q[WIND] = lerp(0.75, 0.4, fl);
      mixP(P, Q, this.hangK);
    }
    // Swinging in through the doorway off its wing (`play`, a `swing`): its knees drawn up and its feet out ahead of
    // it, its hands down at its sides, its chin down to see where it is going.
    // (Into it and up out of it gathering way: `slideT` and `upT` are how long it has been at each.)
    this.slideT = this.sliding ? (this.slideT || 0) + dt : 0;
    this.upT = this.mode === 'sky' || this.sliding ? 0 : Math.min((this.upT || 0) + dt, 1);
    this.slideK = (this.slideK || 0) + ((this.sliding ? 1 : 0) - (this.slideK || 0)) * damp(this.sliding ? 14 * smooth(0, 0.14, this.slideT) : 9 * smooth(0, 0.3, this.upT), dt);
    if (this.slideK > 0.002) {
      rest(Q, t);
      Q[HIP] = 1.08; Q[HIP + 1] = 0.92; Q[KNEE] = 1.6; Q[KNEE + 1] = 1.42; Q[SPREAD] = -0.05; Q[SPREAD + 1] = 0.05;
      Q[OUT] = -0.3; Q[OUT + 1] = 0.3; Q[SW] = Q[SW + 1] = -0.12; Q[ELB] = Q[ELB + 1] = 0.45;
      Q[HZ] = -0.3; Q[WIND] = 0.4;
      mixP(P, Q, this.slideK);
    }
    // Crouched: before a jump, and as it lands (as deep as it came down hard).
    const crouch = Math.max(this.crouch > 0 ? 1 : 0, (1 - ease.out(clamp(this.landT / (0.24 + 0.34 * this.landHard)))) * this.landK);
    this.ck = (this.ck || 0) + (crouch - (this.ck || 0)) * damp(this.crouch > 0 ? 40 : 30, dt);
    if (this.ck > 0.002) {
      const c = this.ck;
      P[HIP] += 0.55 * c; P[HIP + 1] += 0.55 * c; P[KNEE] += 1.05 * c; P[KNEE + 1] += 1.05 * c;
      P[LEAN] -= 0.3 * c; P[SW] -= 0.55 * c; P[SW + 1] -= 0.55 * c; P[SQ] *= 1 - 0.08 * c; P[HZ] += 0.25 * c;
      // (Down hard: deeper, its arms out wide to take it and one hand reaching for the ground.)
      const hd = this.landHard * c;
      if (hd > 0.002) {
        P[HIP] += 0.35 * hd; P[HIP + 1] += 0.2 * hd; P[KNEE] += 0.5 * hd; P[KNEE + 1] += 0.35 * hd; P[LEAN] -= 0.25 * hd;
        P[OUT] -= 0.7 * hd; P[OUT + 1] += 0.35 * hd; P[SW + 1] += 1.4 * hd; P[ELB + 1] = lerp(P[ELB + 1], 0.1, hd); P[HZ] -= 0.15 * hd;
      }
    }
    // Rolling out of a hard landing: tucked tight, chin down, arms round its knees, and open again as it comes up.
    if (this.roll) {
      const u = this.roll.t / this.roll.dur, k = smooth(0, 0.15, u) * (1 - smooth(0.78, 1, u));
      rest(Q, t);
      Q[HIP] = Q[HIP + 1] = 1.75; Q[KNEE] = Q[KNEE + 1] = 2.15; Q[SW] = Q[SW + 1] = 1.2; Q[ELB] = Q[ELB + 1] = 1.3;
      Q[OUT] = -0.2; Q[OUT + 1] = 0.2; Q[LEAN] = -0.55; Q[HZ] = -0.45; Q[HY] = 0; Q[SQ] = 0.94; Q[WIND] = 0.6;
      mixP(P, Q, k);
    }
    // Under something low (`duck`, in move): knees bent and the back rounded over, the head tucked, walking on in
    // that crouch for as long as it is under, and up again as it comes out.
    if (this.duckK > 0.002) {
      const c = ease.inOut(clamp(this.duckK));
      P[HIP] += 1.05 * c; P[HIP + 1] += 1.05 * c; P[KNEE] += 1.85 * c; P[KNEE + 1] += 1.85 * c;
      P[LEAN] -= 0.95 * c; P[HZ] -= 0.35 * c; P[SQ] *= 1 - 0.12 * c;
      P[SW] += 0.25 * c; P[SW + 1] += 0.25 * c; P[ELB] += 0.4 * c; P[ELB + 1] += 0.4 * c;
    }
    // Left standing: what it does with itself (cast.js `fidgets`), eased in, and out again if it is called away.
    this.fidK += ((this.fid ? 1 : 0) - this.fidK) * damp(this.fid ? 6 : 9, dt);
    const FL = this.fid || this.fidLast;
    if (this.fidK > 0.002 && FL) {
      Q.set(P);
      FL.f.pose(Q, FL.t, this.gear, this, t);
      mixP(P, Q, this.fidK);
      if (this.fid && FL.f.props) FL.f.props(FL.t, this.gear, this);
    }
    // Having a go at something.
    const A = this.act, aw = A && A.t >= 0 ? smooth(0, 0.06, A.t) * (A.kind === 'leap' ? 1 - smooth(0.1, 0.32, this.landT * (this.air ? 0 : 1)) * (A.fired ? 1 : 0) : 1 - smooth(A.end - 0.3, A.end, A.t)) : 0;
    this.actK += (aw - this.actK) * damp(A ? 30 : 10, dt);
    if (this.actK > 0.002 && A) {
      Q.set(P);
      const tt = Math.max(0, A.t);
      if (A.kind === 'push') {
        const wind = smooth(0, 0.16, tt), go = smooth(0.15, 0.27, tt);
        Q[LEAN] = lerp(0.14 * wind, -0.36, go);
        Q[HIP] = lerp(0.05, 0.62, go); Q[KNEE] = lerp(0.3 * wind, 0.58, go); Q[HIP + 1] = lerp(0, -0.4, go); Q[KNEE + 1] = 0.08;
        Q[SW] = Q[SW + 1] = lerp(-0.45 * wind, 1.5, go); Q[ELB] = Q[ELB + 1] = lerp(1.3 * wind + 0.2, 0.1, go);
        Q[OUT] = -0.06; Q[OUT + 1] = 0.06; Q[FWD] = 0.024 * go; Q[HZ] = 0.15; Q[HY] = 0;
      } else if (A.kind === 'sig') {
        this.cast.sig.pose(Q, tt, this.gear, this, t);
        if (this.cast.sig.props) this.cast.sig.props(tt, this.gear, this);
      } else if (A.kind === 'kick') {
        const wind = smooth(0, 0.14, tt), go = smooth(0.13, 0.24, tt);
        Q[HIP + 1] = lerp(-0.6 * wind, 1.35, go); Q[KNEE + 1] = lerp(1.0 * wind, 0.05, go);
        Q[HIP] = 0.04; Q[KNEE] = 0.2;
        Q[LEAN] = lerp(-0.1 * wind, 0.2, go);
        Q[SW] = lerp(0, 0.85, go); Q[SW + 1] = lerp(0.4 * wind, -0.7, go); Q[OUT] = -0.5; Q[OUT + 1] = 0.5; Q[ELB] = Q[ELB + 1] = 0.5;
        Q[HZ] = -0.1; Q[HY] = 0;
      } else {
        const up = A.went ? smooth(0.0, 0.2, tt) : 0;
        Q[SW + 1] = lerp(0.6, 3.05, up); Q[ELB + 1] = lerp(0.6, 0.04, up); Q[OUT + 1] = 0.06;
        Q[SW] = -0.3; Q[OUT] = -0.5; Q[ELB] = 0.9;
        if (this.air) { Q[HIP] = 0.95; Q[KNEE] = 1.45; Q[HIP + 1] = 0.08; Q[KNEE + 1] = 0.35; }
        Q[HZ] = 0.5; Q[HY] = 0;
      }
      mixP(P, Q, this.actK);
    }
    // A move of a game's (court.js: a shot, a dribble, a steal, the stance held while aiming; moves.js plays them).
    if (this.over && this.mode === 'out' && !this.ride) this.over(P, dt);
    // Through the cab's doorway (a `snug` step of the climb): its arms in at its sides, where there is room
    // for them, and not swinging or reaching out ahead into the coach's end or the cab's sides; its knees not drawn
    // up ahead of it as they are in a jump, and its head up.
    this.snugK = clamp((this.snugK || 0) + ((this.snug && this.mode === 'script') ? dt : -dt) / 0.14);
    if (this.snugK > 0) {
      const k = ease.inOut(this.snugK);
      P[SW] = lerp(P[SW], 0.06, k); P[SW + 1] = lerp(P[SW + 1], 0.06, k); P[ELB] = lerp(P[ELB], 0.2, k); P[ELB + 1] = lerp(P[ELB + 1], 0.2, k);
      P[OUT] = lerp(P[OUT], -0.3, k); P[OUT + 1] = lerp(P[OUT + 1], 0.3, k);
      for (const j of [0, 1]) { P[HIP + j] = lerp(P[HIP + j], Math.min(P[HIP + j], 0.32), k); P[KNEE + j] = lerp(P[KNEE + j], Math.min(P[KNEE + j], 0.9), k); }
      P[LEAN] = lerp(P[LEAN], clamp(P[LEAN], -0.08, 0.08), k); P[HZ] = lerp(P[HZ], clamp(P[HZ], -0.15, 0.15), k); P[HY] *= 1 - k;
    }
    if (this.ride && this.ride.pose) this.ride.pose(P, this, t, dt);                             // vehicles.js: how it rides
    P[WIND] = Math.max(P[WIND], clamp(this.v / RUN) * 0.9, this.air ? 0.45 : 0);
    this.blinks(dt);
    this.apply(P, t);
    // Where it is and which way it faces; and, under its wing, hung along the line up to it (upright again over a
    // moment once it has let go).
    this.fig.root.position.set(this.X + this.x, this.y, this.z);
    if (this.mode !== 'sky' && !this.sliding && !this.ride) this.tilt.slerp(QID, damp(9 * smooth(0, 0.3, this.upT), dt));
    this.fig.root.quaternion.copy(this.tilt).multiply(QY.setFromAxisAngle(UP, this.yaw));
    if (this.roll) tumble(this.fig.root, this.roll.t / this.roll.dur);
    if (this.mode === 'sky' && this.wing) this.wingPose(t);
    else if (this.chute && this.wing) this.chutePose(dt, t);
    if (this.cast) this.cast.tick(this.gear, this, P, dt, t);
  }
  /**
   * The wing as it flies: over its feet where it hangs from, its cells breathing a little; and its lines, from the
   * wing down to the harness on each side, and the brake lines to its hands, wherever they are.
   */
  wingPose(t) {
    const c = this.wing, F = this.fig, w = c.w, br = 0.014 * Math.sin(t * 2.3);
    w.position.set(0, WING.SK, 0);
    w.rotation.set(0, 0, 0);
    w.scale.set(1, 1 + br, 1 - 0.4 * br);
    w.updateMatrix();
    F.root.updateMatrixWorld(true);
    M1.copy(F.root.matrixWorld).invert();
    for (let j = 0; j < 2; j++) HAND[j].setFromMatrixPosition(F.arms[j].hand.matrixWorld).applyMatrix4(M1);
    wingLines(c, -0.012, F.body.position.y + 0.104, WING.riser, HAND);
  }
  /** Its eyes: a blink every few seconds, now and then two together. */
  blinks(dt) {
    const E = this.fig.eyes;
    if ((this.blinkT -= dt) <= 0) { this.blink = 0; this.blinkT = 2.2 + Math.random() * 3.4; if (Math.random() < 0.2) this.blinkT = 0.28; }
    this.blink += dt;
    const shut = this.blink < 0.16 ? Math.sin((Math.PI * this.blink) / 0.16) : 0;
    for (const e of E) e.scale.y = this.fig.eye * (1 - 0.9 * shut);
  }
  /** Turn something of the figure's (a Z over its head) to face the lens. */
  faceLens(m) {
    const cam = this.S && this.S.camera;
    if (!cam) return;
    this.fig.root.getWorldQuaternion(QI).invert();
    m.quaternion.copy(QI).multiply(cam.quaternion);
  }

  apply(P, t) { posed(this.fig, P, t); }
}

/** The visitor on its own, for somewhere other than the ride (the plane in Spatial, flight.js): who the year says
 *  the business is (cast.js), folded from the same card. `owned` collects what it made, to be let go of later. */
export function figure(C, type, owned) { return buildFigure(C, CAST[type] || null, owned); }

/** Set a figure's joints to a pose (one number per joint, cast.js) at time `t`: held first to the room its limbs need
 *  (`roomy`, below), so `P` comes back as it is shown. */
export function posed(F, P, t) {
  if (F.worn) wear(F);
  roomy(P, F.worn, F);
  let depth = 0;
  for (let j = 0; j < 2; j++) {
    const h = P[HIP + j], k = P[KNEE + j], s = P[SPREAD + j];
    // The body stands on whichever foot reaches lower (so a stride lowers it, a crouch sits it down).
    depth = Math.max(depth, (PELVIS + THIGH * Math.cos(h) + SHIN * Math.cos(h - k)) * Math.cos(s));
    const L = F.legs[j];
    L.hip.rotation.set(s, 0, h);
    L.knee.rotation.z = -k;
    L.ankle.rotation.z = -(h - k) + P[ANK + j];
    const A = F.arms[j];
    A.sh.rotation.set(P[OUT + j], 0, P[SW + j]);
    A.el.rotation.z = P[ELB + j];
  }
  F.body.position.set(P[FWD], FOOT + depth + P[BY], 0);
  F.body.rotation.set(P[ROLL], -P[TWIST] * 0.5, 0);
  F.chest.rotation.set(0, P[TWIST] * 1.5, P[LEAN]);
  const sq = P[SQ], w = 1 / Math.sqrt(sq);
  F.chest.scale.set(w, sq, w);
  F.head.rotation.set(0, P[HY], P[HZ]);
  // The scarf's end streams back on the wind and flutters; still, it hangs and sways a little.
  const wnd = clamp(P[WIND]), fr = lerp(2.2, 17, wnd), amp = lerp(0.07, 0.3, wnd);
  F.tail.forEach((g, k) => {
    g.rotation.z = (k ? -lerp(0.05, 0.22, wnd) : -lerp(0.12, 1.4, wnd)) + Math.sin(t * fr - k * 1.3) * amp;
    g.rotation.x = Math.sin(t * fr * 0.7 + k) * amp * 0.6;
  });
}

// ---------------------------------------------------------------- room for the limbs
//
// Its limbs never pass through it or through each other: by how it is built, and by one rule applied to every pose.
//   • Each leg swings in a plane of its own: the hip turns it about z (forward and back), then tips that plane out
//     about x by SPREAD. The hips stand 0.036 apart and both planes tip outward from them, so the legs can stride,
//     kick, fold and land as they like and never meet: SPREAD is only ever let tip a plane outward (`SPLAY`).
//   • A knee or an elbow folds one way only, and never so far that a shin meets its thigh or a forearm its upper arm
//     (`BEND`).
//   • The shoulders stand out at SHOULDER, past the coat's widest edge by the upper arm's thickness, so an arm hanging
//     straight down clears the coat, and a swing (about z) keeps it in its own plane beside the body.
//   • But an arm can also be brought in (OUT) to hold something in front of the chest, raised over the head, bent
//     to the face; the poses ask for all of that. So after every pose each arm is measured, as capsules round its two
//     bones and a ball for the hand, against the coat, the pelvis, the head as it is turned, both legs, what the
//     figure wears on its back and front (`wornOf`), and the other arm. Wherever any of it comes nearer than ROOM,
//     the arm is moved by the least that clears it: its tip out about the shoulder first, then its elbow, then its
//     swing, each by as much as it helps (a hand at the shoulder's own height is cleared by its elbow, which a tip
//     would hardly move). The pose keeps its line, and an arm that would have gone into the figure stops at its
//     surface.
//   • A pose can carry an arm right through the figure and out the other side (a hand brought down past the face).
//     Held to the surface on the way in, it would then jump across once the pose came clear. So what an arm was
//     moved by is let go of only so fast (RELEASE a frame), and only as far as it stays clear: it comes back round,
//     never through. And it is never moved more than STEP in one frame, so it never jumps.
//   • The head can nod and turn far enough to bring a lower corner of it down onto a shoulder, where no move of the
//     arm would help: the nod goes only as far as clears them.
// dev/limbs-check.js steps every gait, the climb in and out, standing, every act and every fidget of the visitor and
// all six of the cast, and reports the closest any two parts come and how far, and how fast, this ever moves an arm.
const ROOM = 0.002;
const RELEASE = 0.05, STEP = 0.2;
// What an arm is moved by, in the order it is moved by them, and how readily (a weight on each's share).
const MOVE = [OUT, ELB, SW], WEIGH = [1, 0.45, 0.2];
const SPLAY = 0.02;
const BEND = { knee: [0, 2.3], elbow: [-0.05, 2.45] };
const ARM = { upper: 0.048, fore: 0.05, ru: 0.0105, rf: 0.0095, rh: 0.0135 };
const LEG = { rt: 0.0125, rs: 0.011 };
const AR = new Float64Array(3), AQ = new Float64Array(3), AL = new Float64Array(30), LG = new Float64Array(18);
const HC = [0, 0, 0], HH = [0.04, 0.042, 0.045], PT = [0, 0, 0];

/** v ← Rx(a) Ry(b) Rz(c) v, on a 3-array (so Rz is applied first). */
function rot(v, a, b, c) {
  let x = v[0], y = v[1], z = v[2], s, k;
  if (c) { s = Math.sin(c); k = Math.cos(c); const nx = x * k - y * s; y = x * s + y * k; x = nx; }
  if (b) { s = Math.sin(b); k = Math.cos(b); const nx = x * k + z * s; z = -x * s + z * k; x = nx; }
  if (a) { s = Math.sin(a); k = Math.cos(a); const ny = y * k - z * s; z = y * s + z * k; y = ny; }
  v[0] = x; v[1] = y; v[2] = z;
}
/**
 * Signed distance from (x, y, z) to an upright six-sided prism, radius r0 at y0 to r1 at y1, pressed to 0.72 in x (as
 * three.js makes a cylinder of six sides: corners at ±z, flat sides at ±x). Exact outside it (to the nearer of a flat
 * side and a slope, not just past their planes, which comes up short at a corner), and its depth inside.
 */
function hexAt(x, y, z, y0, y1, r0, r1) {
  const r = r0 + (r1 - r0) * clamp((y - y0) / (y1 - y0)), ax = Math.abs(x), az = Math.abs(z);
  const cx = 0.6235 * r, cz = 0.5 * r, sz = r - cz;               // the corner between flat side and slope; the slope's rise
  let d = Math.max(ax - cx, 0.6256 * ax + 0.7801 * az - 0.7801 * r);
  if (d > 0) {
    const t = clamp(((cx - ax) * cx + (az - cz) * sz) / (cx * cx + sz * sz));
    d = Math.min(Math.hypot(ax - cx, Math.max(0, az - cz)), Math.hypot(ax - cx + t * cx, az - cz - t * sz));
  }
  const dy = Math.max(y0 - y, y - y1);
  return d > 0 && dy > 0 ? Math.hypot(d, dy) : Math.max(d, dy);
}
/** Signed distance from p to a box of half-sizes h about c, turned by Ry(ry) Rz(rz). */
function boxAt(p, c, h, ry, rz) {
  AQ[0] = p[0] - c[0]; AQ[1] = p[1] - c[1]; AQ[2] = p[2] - c[2];
  rot(AQ, 0, -ry, 0); rot(AQ, 0, 0, -rz);
  const qx = Math.abs(AQ[0]) - h[0], qy = Math.abs(AQ[1]) - h[1], qz = Math.abs(AQ[2]) - h[2];
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
}
/** Distance from p to the segment from B[a] to B[b] (points of 3 in one buffer). */
function segAt(p, B, a, b) {
  const ux = B[b] - B[a], uy = B[b + 1] - B[a + 1], uz = B[b + 2] - B[a + 2];
  const t = clamp(((p[0] - B[a]) * ux + (p[1] - B[a + 1]) * uy + (p[2] - B[a + 2]) * uz) / (ux * ux + uy * uy + uz * uz || 1));
  return Math.hypot(p[0] - B[a] - ux * t, p[1] - B[a + 1] - uy * t, p[2] - B[a + 2] - uz * t);
}

/** Arm j's shoulder, elbow and hand in the chest's terms, into AL at j × 15. */
function armOf(P, j) {
  const o = j * 15, sz = j ? -SHOULDER : SHOULDER, out = P[OUT + j], sw = P[SW + j], el = P[ELB + j];
  AL[o] = 0; AL[o + 1] = TORSO - 0.013; AL[o + 2] = sz;
  AR[0] = 0; AR[1] = -ARM.upper; AR[2] = 0; rot(AR, out, 0, sw);
  AL[o + 3] = AR[0]; AL[o + 4] = AL[o + 1] + AR[1]; AL[o + 5] = sz + AR[2];
  AR[0] = 0; AR[1] = -ARM.fore; AR[2] = 0; rot(AR, 0, 0, el); rot(AR, out, 0, sw);
  AL[o + 6] = AL[o + 3] + AR[0]; AL[o + 7] = AL[o + 4] + AR[1]; AL[o + 8] = AL[o + 5] + AR[2];
}
/** Both legs' hip, knee and ankle in the chest's terms, into LG at j × 9. */
function legsOf(P) {
  const lean = P[LEAN], tw = P[TWIST] * 1.5;
  for (let j = 0; j < 2; j++) {
    const h = P[HIP + j], k = P[KNEE + j], s = P[SPREAD + j], o = j * 9, hz = j ? -0.018 : 0.018;
    // In the pelvis's terms…
    LG[o] = 0; LG[o + 1] = -PELVIS; LG[o + 2] = hz;
    AR[0] = 0; AR[1] = -THIGH; AR[2] = 0; rot(AR, s, 0, h);
    LG[o + 3] = AR[0]; LG[o + 4] = -PELVIS + AR[1]; LG[o + 5] = hz + AR[2];
    AR[0] = 0; AR[1] = -SHIN; AR[2] = 0; rot(AR, 0, 0, -k); rot(AR, s, 0, h);
    LG[o + 6] = LG[o + 3] + AR[0]; LG[o + 7] = LG[o + 4] + AR[1]; LG[o + 8] = LG[o + 5] + AR[2];
    // …and then the chest's, which stands 0.008 up on the pelvis, leaning and twisted on it.
    for (let q = o; q < o + 9; q += 3) {
      AR[0] = LG[q]; AR[1] = LG[q + 1] - 0.008; AR[2] = LG[q + 2];
      rot(AR, 0, -tw, 0); rot(AR, 0, 0, -lean);
      LG[q] = AR[0]; LG[q + 1] = AR[1]; LG[q + 2] = AR[2];
    }
  }
}

/**
 * The room arm j has: the least, over its upper arm (below the shoulder itself), its forearm and its hand, of how
 * far they stand clear of the coat, the pelvis, the head as it is turned, the legs, what is worn (`worn`, boxes in
 * the chest's terms) and, with `other`, the other arm. `py`: how far below the shoulder the closest point is before
 * the arm's plane is tipped (which says which way a tip moves it out, and how fast).
 */
const ROOMY = { v: 0, py: 0 };
function roomOf(P, j, other, worn) {
  const o = j * 15, q = (1 - j) * 15, sw = P[SW + j], el = P[ELB + j], hy = P[HY], hz = P[HZ];
  AR[0] = 0; AR[1] = 0.042; AR[2] = 0; rot(AR, 0, hy, hz);
  HC[0] = AR[0]; HC[1] = TORSO + NECK + AR[1]; HC[2] = AR[2];
  let best = Infinity, py = 0;
  for (let n = 0; n < 10; n++) {
    let u, a, b, r, y;
    if (n < 5) { u = 0.12 + n * 0.22; a = o; b = o + 3; r = ARM.ru; y = -ARM.upper * u * Math.cos(sw); }
    else if (n < 9) { u = ((n - 5) / 3) * 0.84; a = o + 3; b = o + 6; r = ARM.rf; y = -ARM.upper * Math.cos(sw) - ARM.fore * u * Math.cos(sw + el); }
    else { u = 1; a = o + 3; b = o + 6; r = ARM.rh; y = -ARM.upper * Math.cos(sw) - ARM.fore * Math.cos(sw + el); }
    PT[0] = AL[a] + (AL[b] - AL[a]) * u; PT[1] = AL[a + 1] + (AL[b + 1] - AL[a + 1]) * u; PT[2] = AL[a + 2] + (AL[b + 2] - AL[a + 2]) * u;
    let d = hexAt(PT[0], PT[1], PT[2], 0, TORSO, 0.033, 0.041);
    d = Math.min(d, boxAt(PT, HC, HH, hy, hz));
    // The pelvis stands under the chest; the point is carried into its terms.
    AQ[0] = PT[0]; AQ[1] = PT[1]; AQ[2] = PT[2]; rot(AQ, 0, P[TWIST] * 1.5, P[LEAN]);
    d = Math.min(d, hexAt(AQ[0], AQ[1] + 0.008, AQ[2], -0.019, 0.011, 0.029, 0.033));
    for (let l = 0; l < 2; l++) d = Math.min(d, segAt(PT, LG, l * 9, l * 9 + 3) - LEG.rt, segAt(PT, LG, l * 9 + 3, l * 9 + 6) - LEG.rs);
    if (worn) for (const w of worn) d = Math.min(d, boxAt(PT, w.c, w.h, 0, 0));
    if (other) {
      d = Math.min(d, segAt(PT, AL, q, q + 3) - ARM.ru, segAt(PT, AL, q + 3, q + 6) - ARM.rf);
      d = Math.min(d, Math.hypot(PT[0] - AL[q + 6], PT[1] - AL[q + 7], PT[2] - AL[q + 8]) - ARM.rh);
    }
    d -= r;
    if (d < best) { best = d; py = y; }
  }
  ROOMY.v = best; ROOMY.py = py;
  return ROOMY;
}

/**
 * Hold a pose to the rules above (in place): legs splayed out, knees and elbows in their range, arms clear. `worn`:
 * boxes in the chest's terms (`wornOf`). `F`: a figure, to remember the turn each arm was given from one frame to
 * the next (without it, each pose is held on its own).
 */
export function roomy(P, worn = null, F = null) {
  P[SPREAD] = Math.min(P[SPREAD], -SPLAY); P[SPREAD + 1] = Math.max(P[SPREAD + 1], SPLAY);
  for (let j = 0; j < 2; j++) P[KNEE + j] = clamp(P[KNEE + j], BEND.knee[0], BEND.knee[1]);
  legsOf(P);
  // A nod far enough forward or back, with the head turned, brings a lower corner of it down onto a shoulder: the
  // nod goes only as far as clears them.
  if (headRoom(P[HY], P[HZ]) < ROOM) {
    let lo = 0, hi = 1;
    for (let b = 0; b < 8; b++) { const m = (lo + hi) / 2; if (headRoom(P[HY], P[HZ] * m) >= ROOM) lo = m; else hi = m; }
    P[HZ] *= lo;
  }
  // Each arm as it was last held: the pose, and what it was moved by then.
  const D = F ? (F.roomD = F.roomD || new Float64Array(6)) : null;
  for (let j = 0; j < 2; j++) {
    for (let k = 0; k < 3; k++) { const q = MOVE[k] + j; RAW[j * 3 + k] = P[q]; if (D) P[q] += D[j * 3 + k]; }
    P[ELB + j] = clamp(P[ELB + j], BEND.elbow[0], BEND.elbow[1]);
    for (let k = 0; k < 3; k++) HELD[j * 3 + k] = P[MOVE[k] + j];
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < 2; j++) {
      let v = roomAt(P, j, worn);
      if (v >= ROOM) {
        // Clear: let go of a little of what it was moved by, as much of that as leaves it clear.
        if (pass || !D) continue;
        let any = false;
        for (let k = 0; k < 3; k++) { const d = D[j * 3 + k]; LET[k] = Math.sign(d) * Math.min(Math.abs(d), RELEASE); any = any || LET[k] !== 0; }
        if (!any) continue;
        const go = (s) => {
          for (let k = 0; k < 3; k++) P[MOVE[k] + j] = RAW[j * 3 + k] + D[j * 3 + k] - LET[k] * s;
          P[ELB + j] = clamp(P[ELB + j], BEND.elbow[0], BEND.elbow[1]);
        };
        go(1);
        if (roomAt(P, j, worn) < ROOM) {
          let lo = 0, hi = 1;
          for (let b = 0; b < 6; b++) { const m = (lo + hi) / 2; go(m); if (roomAt(P, j, worn) >= ROOM) lo = m; else hi = m; }
          go(lo);
        }
        continue;
      }
      // In: how much room each way of moving the arm makes (a step's worth), and the least move that makes enough.
      for (let it = 0; it < 8 && v < ROOM; it++) {
        let den = 0;
        for (let k = 0; k < 3; k++) {
          const q = MOVE[k] + j, keep = P[q];
          P[q] = keep + 0.01;
          GR[k] = (roomAt(P, j, worn) - v) / 0.01;
          P[q] = keep;
          den += WEIGH[k] * GR[k] * GR[k];
        }
        if (den < 1e-6) P[OUT + j] += (j ? 0.1 : -0.1) * (P[SW + j] > HALF ? -1 : 1);    // (deep in: out, as it hangs)
        else {
          const need = ROOM - v + 0.0005;
          for (let k = 0; k < 3; k++) P[MOVE[k] + j] += clamp((WEIGH[k] * GR[k] * need) / den, -0.3, 0.3);
        }
        // Never more in one frame than an arm can be seen to move (what it cannot clear by then, it clears next).
        if (D) for (let k = 0; k < 3; k++) { const q = MOVE[k] + j, h = HELD[j * 3 + k]; P[q] = clamp(P[q], h - STEP, h + STEP); }
        P[ELB + j] = clamp(P[ELB + j], BEND.elbow[0], BEND.elbow[1]);
        v = roomAt(P, j, worn);
      }
    }
  }
  if (D) for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) D[j * 3 + k] = P[MOVE[k] + j] - RAW[j * 3 + k];
}
const LET = new Float64Array(3), HELD = new Float64Array(6);
/** How far the head as it is turned (Ry hy, then Rz hz) stands clear of both shoulders, less an upper arm's thickness. */
function headRoom(hy, hz) {
  AR[0] = 0; AR[1] = 0.042; AR[2] = 0; rot(AR, 0, hy, hz);
  HC[0] = AR[0]; HC[1] = TORSO + NECK + AR[1]; HC[2] = AR[2];
  PT[0] = 0; PT[1] = TORSO - 0.013;
  PT[2] = SHOULDER; const a = boxAt(PT, HC, HH, hy, hz);
  PT[2] = -SHOULDER; const b = boxAt(PT, HC, HH, hy, hz);
  return Math.min(a, b) - ARM.ru;
}
const RAW = new Float64Array(6), GR = new Float64Array(3);
/** The room arm j has in pose P. */
function roomAt(P, j, worn) {
  armOf(P, j);
  armOf(P, 1 - j);
  return roomOf(P, j, true, worn).v;
}

/**
 * What it wears on its chest and back that an arm could meet (cast.js: a pack, a sandwich board, a hood, a cog; the
 * slash on its coat): a box for each thing hung on the chest, in the chest's terms, kept up with as it swings
 * (`posed`). A band round the coat lies on it, and is left to the coat's own room.
 */
function wornOf(F) {
  const out = [], skip = new Set(), coat = F.chest.children.find((o) => o.isMesh);
  for (const A of F.arms) A.sh.traverse((o) => skip.add(o));
  F.head.traverse((o) => skip.add(o));
  for (const g of F.tail) g.traverse((o) => skip.add(o));
  for (const o of F.chest.children) {
    if (skip.has(o) || o === coat) continue;
    const box = new THREE.Box3();
    o.traverse((m) => {
      const g = m.geometry;
      if (!m.isMesh || m.material.isMeshBasicMaterial || /Plane|Circle|Ring/.test(g.type) || (g.type === 'CylinderGeometry' && g.parameters.openEnded)) return;
      if (!g.boundingBox) g.computeBoundingBox();
      M1.identity();
      for (let p = m; p !== o; p = p.parent) { p.updateMatrix(); M1.premultiply(p.matrix); }
      box.union(B1.copy(g.boundingBox).applyMatrix4(M1));
    });
    if (!box.isEmpty()) out.push({ o, box, c: [0, 0, 0], h: [0, 0, 0] });
  }
  return out;
}
function wear(F) {
  for (const w of F.worn) {
    w.o.updateMatrix();
    B1.copy(w.box).applyMatrix4(w.o.matrix);
    w.c[0] = (B1.min.x + B1.max.x) / 2; w.c[1] = (B1.min.y + B1.max.y) / 2; w.c[2] = (B1.min.z + B1.max.z) / 2;
    w.h[0] = (B1.max.x - B1.min.x) / 2; w.h[1] = (B1.max.y - B1.min.y) / 2; w.h[2] = (B1.max.z - B1.min.z) / 2;
  }
}

/**
 * A card at `a` of its full opacity: as tracing paper (its own materials, made see-through) below 1, and back to
 * the materials it was built with at 1. What glows on it goes out while it is see-through.
 */
function veil(q, a) {
  q.g.traverse((m) => {
    if (!m.isMesh) return;
    const u = m.userData;
    if (a >= 0.999) {
      if (u.solid) { m.material = u.solid; u.solid = null; }
      if (u.dim) { m.visible = true; u.dim = false; }
      return;
    }
    if (!u.solid) {
      const list = Array.isArray(m.material) ? m.material : [m.material];
      if (!list.every((x) => x.isMeshStandardMaterial)) { if (m.visible) { m.visible = false; u.dim = true; } return; }
      u.solid = m.material;
      u.ghost = u.ghost || list.map((x) => { const c = x.clone(); c.transparent = true; c.depthWrite = false; return c; });
      m.material = Array.isArray(u.solid) ? u.ghost : u.ghost[0];
    }
    if (u.ghost) for (const x of u.ghost) x.opacity = a;
  });
}

/** At rest: standing easy, breathing. */
function rest(P, t) {
  P.fill(0);
  P[SQ] = 1 + 0.012 * Math.sin(t * 2.2);
  P[OUT] = -0.14; P[OUT + 1] = 0.14;
  P[ELB] = P[ELB + 1] = 0.22;
  P[SW] = P[SW + 1] = 0.05;
  P[SPREAD] = -0.035; P[SPREAD + 1] = 0.035;
  P[KNEE] = P[KNEE + 1] = 0.05;
  P[HIP] = P[HIP + 1] = 0.025;
  P[LEAN] = 0.015 * Math.sin(t * 1.1);
}

/** Walking (`a`, 0…1) and how much of it is a run (`r`): the legs swing and fold through, the arms swing against them. */
function gait(P, ph, a, r, S = PLAIN) {
  if (a < 1e-3) return;
  const s = Math.sin(ph), c = Math.cos(ph);
  const A = lerp(0.42, 0.9, r) * S.stride, kb = lerp(0.45, 1.6, r) * S.knees, k0 = lerp(0.04, 0.22, r), sw = lerp(0.34, 1.0, r) * S.swing, el = lerp(0.12, 1.25, r);
  // Its own carriage: how high it bounces off each step, how far it sways onto the foot it stands on, how it leans.
  P[BY] += 0.0035 * S.bounce * Math.abs(c) * a;
  P[ROLL] += 0.035 * s * a * S.bounce * (1 - 0.6 * r);
  P[LEAN] -= S.lean * a;
  P[HIP] += A * s * a; P[HIP + 1] -= A * s * a;
  P[KNEE] += (kb * Math.max(0, c) + k0) * a; P[KNEE + 1] += (kb * Math.max(0, -c) + k0) * a;
  P[ANK] -= 0.25 * Math.max(0, -s) * a; P[ANK + 1] -= 0.25 * Math.max(0, s) * a;      // the trailing foot comes up on its toes
  P[BY] += lerp(0, 0.012, r) * Math.abs(c) * a;                                         // (running, it is off the ground between strides)
  P[LEAN] -= lerp(0.07, 0.34, r) * a;
  P[TWIST] += 0.13 * s * a * S.twist;
  P[SW] -= sw * s * a; P[SW + 1] += sw * s * a;
  P[ELB] += el * a; P[ELB + 1] += el * a;
  P[OUT] -= 0.06 * r * a; P[OUT + 1] += 0.06 * r * a;
  P[HZ] += lerp(0.04, 0.2, r) * a;
  P[HY] -= 0.1 * s * a;
}

export function makeWalker(K, st, C, GAP, type) {
  return new Walker(K, st, C, GAP, type);
}

/**
 * Someone else's figure, posed from what is known of it (court.js: the others out at a stop): standing (`amt` 0) or
 * walking and running (`amt` 1, `runK` how much of a run), at stride `phase`; `act` (0…1) has its arms up, as for a
 * shot. Fills `P` (cast.js joints) for `posed`.
 */
export function strideOf(P, t, amt, runK, phase, act = 0) {
  rest(P, t);
  const idle = 1 - amt;
  P[ROLL] += 0.022 * Math.sin(t * 0.7) * idle;
  P[HIP] += 0.03 * Math.sin(t * 0.7) * idle; P[HIP + 1] -= 0.03 * Math.sin(t * 0.7) * idle;
  gait(P, phase, amt, runK, PLAIN);
  if (act > 0) {
    P[SW] = lerp(P[SW], 2.6, act); P[SW + 1] = lerp(P[SW + 1], 2.6, act);
    P[ELB] = lerp(P[ELB], 0.5, act); P[ELB + 1] = lerp(P[ELB + 1], 0.5, act);
    P[LEAN] -= 0.1 * act;
  }
}
/** Its two paces and the stride each covers, the page's face, and the set's walls (court.js). */
export const PACE = { WALK, RUN, STRIDE, FLOOR, SIDE, FRONT };

/** The wing (wing.js) in the paper world's two sheets, for a figure: this one's own, or one of the party's (court.js). */
export function wingFor(K, C, fig, owned) {
  let sh = K.wingSheets;
  if (!sh) {
    const base = new THREE.Color(C.cream);
    const sheet = (hex) => { const m = K.paper('cream').clone(), c = new THREE.Color(hex); m.side = THREE.DoubleSide; m.color.setRGB(c.r / base.r, c.g / base.g, c.b / base.b); return m; };
    sh = K.wingSheets = [sheet(WING_SHEETS[0]), sheet(WING_SHEETS[1])];
    K.owned.push(sh[0], sh[1]);
  }
  return buildWing({ a: sh[0], b: sh[1], crease: fig.crease, line: 0xaab2c0, owned });
}
/**
 * The wing open over a figure as a parachute, `k` of the way out of its bundle (its span first, then its height
 * filling), swaying a little and its nose up as it flares (`flare`); its lines to the harness and the brakes to the
 * hands, wherever they are. (The figure `F` posed this frame.)
 */
export function chuteOpenPose(c, k, flare, sway, F, t) {
  const w = c.w, sp = ease.out(smooth(0, 0.8, k)), fill = 1 - Math.pow(1 - smooth(0.25, 1, k), 3), sw = Math.sin(t * 1.3 + sway) * k;
  if (w.parent !== c.g) c.g.add(w);
  w.position.set(lerp(-0.06, 0, sp), lerp(0.22, WING.SK, ease.out(k)), 0);
  w.rotation.set(0.07 * sw, 0, lerp(0.5, -0.06 - 0.16 * flare, sp));
  w.scale.set(lerp(0.4, 1, fill), Math.max(1e-3, lerp(0.15, 1, fill) * (1 + 0.012 * Math.sin(t * 2.3))), Math.max(1e-3, lerp(0.06, 1, sp)));
  w.updateMatrix();
  F.root.updateMatrixWorld(true);
  M1.copy(F.root.matrixWorld).invert();
  for (let j = 0; j < 2; j++) HAND[j].setFromMatrixPosition(F.arms[j].hand.matrixWorld).applyMatrix4(M1);
  wingLines(c, -0.012, F.body.position.y + 0.104, WING.riser, HAND);
  c.lines.material.opacity = 0.85 * smooth(0, 0.3, k); c.lines.visible = true;
  c.g.visible = true;
}
/** The wing let go of, folding where the figure is (`f` 0 … 1): on ahead and down onto its nose, flatter, gone. */
export function chuteFoldPose(c, f) {
  const w = c.w, on = ease.out(smooth(0, 0.7, f)), dn = ease.inOut(smooth(0, 0.75, f)), gone = 1 - ease.in(smooth(0.6, 1, f));
  w.position.set(0.42 * on, lerp(WING.SK, 0.02, dn), 0);
  w.rotation.set(0, 0, -1.15 * dn);
  w.scale.set(Math.max(1e-4, lerp(1, 0.7, f) * gone), Math.max(1e-4, lerp(1, 0.12, smooth(0, 0.6, f)) * gone), Math.max(1e-4, lerp(1, 0.5, smooth(0.3, 1, f)) * gone));
  c.lines.material.opacity = 0.85 * (1 - smooth(0, 0.2, f)); c.lines.visible = c.lines.material.opacity > 0.01;
  c.g.visible = f < 1;
}
/** Rolling out of a hard landing, `u` of the way: over forward once, about its middle (`TUMBLE.c` up), not its feet. */
export function tumble(r, u) {
  r.quaternion.multiply(QI.setFromAxisAngle(V1.set(0, 0, 1), -TAU * ease.inOut(clamp(u))));
  V1.set(0, TUMBLE.c, 0).applyQuaternion(r.quaternion);
  r.position.x -= V1.x; r.position.y += TUMBLE.c - V1.y; r.position.z -= V1.z;
}
