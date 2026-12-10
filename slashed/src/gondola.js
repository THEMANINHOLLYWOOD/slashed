// Wrapped — the gondola (Story, instead of the train): a ropeway strung high over the whole mountain, one tower at
// every stop, and glass cabins that ride it above the year. Taken from the slash menu ("Take the gondola"), or by a
// tap on a cabin someone in the party rides; the one button on screen while it rides turns the view (from inside the
// cabin, or the whole ride), and "Back on the train" is in the menu.
//
// It follows the ride. The cabin goes where the train goes (`S.state.pos`, in stops), so the year plays exactly as
// it does from the train, its words and its pages, only seen from above: at each stop the cabin hangs over the
// page and the lens looks down past its roof onto the set; between stops the lens rides over its shoulder, the
// mountain going by below.
//
// The ropeway is a pop-up like everything else on the page. It is not there while the train has the ride (the
// train's own shots never see it): asked for, the towers stand up off the slope one after another, nearest first,
// the ropes run out between them and the cabin drops onto them; given up, it all folds away again.
//
// How it keeps clear. The rope runs FRONT out from the line at each stop (on the side the mountain falls away), and
// it is lifted until every point of every span, sag included, stands CLEAR above whatever is under it: the stacks of
// cards, the line and the train on it, and every stop's standing pages (`layout`). A tower stands ARM further out
// still, beside the rope and never under it, its foot on the cards (`topAt`), clear of the line and the pages.
//
// More than one. A short line of cabins rides the rope together (ropeseats.js), four seats in each, and everyone in
// the party who takes the gondola sits in one (duo.js says who is where), each as their own figure (walker.js
// `figure`, the one they walk the set as), sat on a bench looking out: seen through the glass, and a tap on a cabin
// (or on the name over it) hops you into it. The ropeway stands while anyone in the party rides
// it, so from the train you see them go over, and a tap on their cabin takes you up to them.
//
// Two ways to see it. The whole ride (`view` 'out'): over the cabin's roof at each stop as before, and between stops
// the lens goes round it from one angle to the next (over its shoulder, alongside, under it, round it), each easing
// into the next. Inside (`view` 'in'): you are standing in the cabin; a drag looks round, a tap on the floor walks
// there, and the others sit on the benches. Between the two, and from one cabin to another, the lens glides.
//
// Out of the door. Inside, a tap on a doorway slides its doors open, and a tap on the open doorway walks you to it and
// out: a moment's fall, a parachute opens over you, and you spiral down onto the page at the stop the train is bound
// for, where you are out of the train on your feet (journey.js `chuteTick`, walker.js `dropIn`). The lens follows.
//
// Cheap to draw: every cabin is the same few instanced meshes (one a material, the grips, the bodies and the doors), so
// ten cabins cost what one did. A rider's figure is made once as they get in and let go of as they get out.
//
// Hooks: rails.js builds it with the world (`gondola(K, st, path)`), moves it every frame (`G.update`), and frames it
// (`G.shot`) while `S.state.gondola` says so (journey.js). duo.js hands it the party (`G.crew`), journey.js the taps
// (`G.pick`, `G.tap`) and the view (`G.setView`). Removable: delete this file, ropeseats.js, its import and the
// `gondola` / `ropeway` lines in rails.js, the gondola lines in journey.js and duo.js.

import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, damp } from './kit.js';
import { mergeParts } from './bake.js';
import { SEATS, MAX, SPACE, cabins, seating, pickSlot, convoy, cabinAt, seat, ROOM, inRoom, soft, angleAt, chuteAt } from './ropeseats.js';
import { SQ, HY, HZ, HIP, SPREAD, KNEE, SW, OUT, ELB, LEAN, WIND, NP } from './cast.js';
import { GOLD, GOLD_RGB, hex } from './gold.js';

export const FRONT = 3.4;       // the rope runs this far out from the line at each stop
const LIFT = 8.2;               // …and at least this far above it
export const CLEAR = 2.7;       // every point of the rope stands this far above what is under it (the cabin hangs in that)
const ARM = 1.35;               // a tower stands this far out from the rope
// How the camera sits by the cabin at a stop: round to one side (an angle), out past it from the page, up, and how far its aim leans from the page toward the cabin.
export const SHOT = { tall: { a: 0.58, o: 4.6, u: 0.7, w: 0.74 }, wide: { a: 0.58, o: 4.2, u: 0.7, w: 0.66 } };
export const HANG = 0.92;       // from the grip on the rope down to the middle of the cabin
// The cabin, sized to the people in it (a figure stands 0.39, its eyes at 0.28): along the rope, high, across, how
// round its corners are; the floor's slab under the floor and the roof over the ceiling; the doorway in each long side
// (from the floor up), and how far out of the glass its two sliding doors run.
const W = 0.84, H = 0.62, D = 0.64, R = 0.08, SKIRT = 0.075, ROOF = 0.07, DOOR_W = 0.36;
const EYE = 0.28, SEAT_H = 0.052, BENCH_X = 0.355;
const SAG = 0.026;              // how far a span sags, for every unit of its length
const PAIR = 0.075;             // the two ropes, either side of the middle
const N = 36;                   // points along a span
const UP = 1.15;                // (s) a tower standing up
const STAGGER = 0.11;           // (s) …and the next one along after it
const DEG = 180 / Math.PI;

/** The walls of an extruded outline without its two flat ends (ExtrudeGeometry's second group). */
function sideWalls(shape, depth) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  const gr = g.groups && g.groups.find((q) => q.materialIndex === 1);
  if (!gr || g.index) return g;
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.attributes[name];
    if (a) out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
  }
  g.dispose();
  return out;
}
/** A rounded rectangle, centred. */
function rrect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
/** The part of a rounded rectangle between two heights (its corners rounded only where they fall inside). */
function band(w, h, r, y0, y1) {
  const s = new THREE.Shape(), x0 = -w / 2, x1 = w / 2, b = -h / 2, t = h / 2, seg = 6;
  const pts = [], ring = [];   // round the outline once, then keep what lies between y0 and y1
  const arc = (cx, cy, a0) => { for (let k = 0; k <= seg; k++) { const a = a0 + (k / seg) * (Math.PI / 2); ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  arc(x1 - r, b + r, -Math.PI / 2); arc(x1 - r, t - r, 0); arc(x0 + r, t - r, Math.PI / 2); arc(x0 + r, b + r, Math.PI);
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k], q = ring[(k + 1) % ring.length];
    const inP = p[1] >= y0 && p[1] <= y1;
    if (inP) pts.push(p);
    const cut = [];
    for (const yc of [y0, y1]) if ((p[1] - yc) * (q[1] - yc) < 0) { const u = (yc - p[1]) / (q[1] - p[1]); cut.push([u, p[0] + (q[0] - p[0]) * u, yc]); }
    cut.sort((a, b) => a[0] - b[0]).forEach((c) => pts.push([c[1], c[2]]));
  }
  pts.forEach(([x, y], k) => (k ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}
const extrude = (shape, depth, bevel) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  return g;
};

/**
 * Where the ropeway goes: a station over each stop, the rope's height at each, and the towers. Pure numbers (no
 * scene), so it can be checked on its own. `sites`: each stop's { x, y, z, psi }; `path`: the line (`at`, `s0`, `s1`);
 * `topAt(x, z)`: how high the cards stand there; `rel(o, lx, ly, lz)`: a point in a stop's own terms → the world.
 */
export function layout(sites, path, topAt, rel) {
  const n = sites.length;
  // What the rope has to clear besides the cards: the line with the train on it, and each stop's pages standing.
  const grid = new Map(), key = (x, z) => Math.round(x) + ',' + Math.round(z);
  const bump = (x, z, h) => { const k = key(x, z); if (!(grid.get(k) >= h)) grid.set(k, h); };
  const o = {};
  for (let s = path.s0; s <= path.s1; s += 0.5) {
    path.at(s, o);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) bump(o.x + dx, o.z + dz, o.y + 1.3);
  }
  for (const si of sites) for (let lx = -5.5; lx <= 5.5; lx += 0.75) for (let lz = -10; lz <= 2.5; lz += 0.75) { const p = rel(si, lx, 0, lz); bump(p[0], p[2], si.y + 4.4); }
  const solid = (x, z) => Math.max(topAt(x, z), grid.get(key(x, z)) ?? 0);
  const R = 0.75, ground = (x, z) => Math.max(solid(x, z), solid(x + R, z), solid(x - R, z), solid(x, z + R), solid(x, z - R));

  const B = sites.map((si) => rel(si, 0, 0, FRONT)), Y = sites.map((si) => si.y + LIFT);
  const len = [];
  for (let i = 0; i < n - 1; i++) len.push(Math.hypot(B[i + 1][0] - B[i][0], B[i + 1][2] - B[i][2]));
  const ropeY = (i, u) => lerp(Y[i], Y[i + 1], u) - SAG * len[i] * 4 * u * (1 - u);
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) { const d = ground(B[i][0], B[i][2]) + CLEAR - Y[i]; if (d > 0.005) { Y[i] += d; moved = true; } }
    for (let i = 0; i < n - 1; i++) {
      let d = 0;
      for (let k = 1; k < N; k++) {
        const u = k / N, x = lerp(B[i][0], B[i + 1][0], u), z = lerp(B[i][2], B[i + 1][2], u);
        d = Math.max(d, ground(x, z) + CLEAR - ropeY(i, u));
      }
      if (d > 0.005) { Y[i] += d; Y[i + 1] += d; moved = true; }
    }
    if (!moved) break;
  }
  // The rope, sampled: per span N + 1 points along its middle.
  const spans = [];
  for (let i = 0; i < n - 1; i++) {
    const P = new Float32Array((N + 1) * 3);
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      P[k * 3] = lerp(B[i][0], B[i + 1][0], u); P[k * 3 + 1] = ropeY(i, u); P[k * 3 + 2] = lerp(B[i][2], B[i + 1][2], u);
    }
    spans.push(P);
  }
  // The towers: beside the rope (square to where it runs through the station), on the side away from the mountain,
  // on open slope: a little further out where the line or a page is under that spot.
  const towers = sites.map((si, i) => {
    const a = B[Math.max(0, i - 1)], b = B[Math.min(n - 1, i + 1)], here = B[i];
    let tx = b[0] - a[0], tz = b[2] - a[2];
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let nx = tz, nz = -tx;
    if (nx * here[0] + nz * here[2] < 0) { nx = -nx; nz = -nz; }
    let arm = ARM, fx = here[0] + nx * arm, fz = here[2] + nz * arm;
    for (const tryArm of [ARM, 1.8, 2.4, 3.0]) {
      arm = tryArm; fx = here[0] + nx * arm; fz = here[2] + nz * arm;
      let busy = false;
      for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if ((grid.get(key(fx + dx, fz + dz)) ?? -1) > topAt(fx + dx, fz + dz)) busy = true;
      if (!busy) break;
    }
    const foot = Math.max(topAt(fx, fz), topAt(fx + 0.3, fz), topAt(fx - 0.3, fz), topAt(fx, fz + 0.3), topAt(fx, fz - 0.3));
    return { x: fx, z: fz, foot, top: Y[i] + 0.46, arm, nx, nz, tx, tz };
  });
  return { n, B, Y, spans, towers, ground, len };
}

/** A point along the rope: `c` in stops (0 … n−1). Returns [x, y, z] and the way the rope runs there. */
export function along(L, c, o = { p: [0, 0, 0], t: [1, 0, 0] }) {
  const n = L.n;
  if (n < 2) { o.p[0] = L.B[0][0]; o.p[1] = L.Y[0]; o.p[2] = L.B[0][2]; return o; }
  const cc = clamp(c, 0, n - 1), i = Math.min(n - 2, Math.floor(cc)), f = (cc - i) * N, k = Math.min(N - 1, Math.floor(f)), u = f - k;
  const P = L.spans[i];
  for (let j = 0; j < 3; j++) o.p[j] = lerp(P[k * 3 + j], P[(k + 1) * 3 + j], u);
  const dx = P[(k + 1) * 3] - P[k * 3], dy = P[(k + 1) * 3 + 1] - P[k * 3 + 1], dz = P[(k + 1) * 3 + 2] - P[k * 3 + 2], l = Math.hypot(dx, dy, dz) || 1;
  o.t[0] = dx / l; o.t[1] = dy / l; o.t[2] = dz / l;
  return o;
}

// ---------------------------------------------------------------- the things

function towerParts(T) {
  // In the tower's own terms: y up from its foot, x along the rope, z out from it (the rope is at z = −arm).
  const h = T.top - T.foot, parts = [];
  const wb = Math.min(0.78, 0.26 + 0.028 * h), wt = 0.15;
  const w = (y) => lerp(wb, wt, y / h);
  const member = (a, b, s) => parts.push({ a, b, s });
  const legs = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  const top = h - 0.06;
  for (const [sx, sz] of legs) member([sx * wb, 0, sz * wb], [sx * wt, top, sz * wt], 0.06);
  const lv = [];
  const panels = Math.max(2, Math.round(top / 0.95));
  for (let k = 0; k <= panels; k++) lv.push((k / panels) * top);
  lv.forEach((y, q) => {
    const a = w(y);
    if (q > 0) member([-a, y, a], [a, y, a], 0.03), member([-a, y, -a], [a, y, -a], 0.03), member([a, y, -a], [a, y, a], 0.03), member([-a, y, -a], [-a, y, a], 0.03);
    if (!q) return;
    const y0 = lv[q - 1], b = w(y0);
    // the X on each face
    member([-b, y0, b], [a, y, a], 0.018); member([b, y0, b], [-a, y, a], 0.018);
    member([-b, y0, -b], [a, y, -a], 0.018); member([b, y0, -b], [-a, y, -a], 0.018);
    member([b, y0, -b], [a, y, a], 0.018); member([b, y0, b], [a, y, -a], 0.018);
    member([-b, y0, -b], [-a, y, a], 0.018); member([-b, y0, b], [-a, y, -a], 0.018);
  });
  // The arm out over the rope, its strut, and the shoe the sheaves hang in.
  const arm = T.arm, ry = T.top - 0.46 - T.foot;
  member([0, top + 0.04, wt + 0.08], [0, top + 0.04, -arm - 0.22], 0.11);
  member([0, top - 0.85, -wt], [0, top + 0.02, -arm * 0.62], 0.05);
  member([-0.34, ry + 0.2, -arm], [0.34, ry + 0.2, -arm], 0.06);
  member([0, top + 0.02, -arm], [0, ry + 0.2, -arm], 0.05);
  return { parts, ry };
}

/**
 * The ropeway in the world: built hidden with the ride (rails.js setup), unfolded while the gondola has the ride.
 * `K`: the ride's kit (its root and its materials), `st`: the shot's state (its sites, its cards: `st.hill`).
 */
export function gondola(K, st, path, rel, opts = {}) {
  const L = layout(st.site, path, st.hill.topAt, rel);
  const root = new THREE.Group();
  root.name = 'gondola';
  K.root.add(root);
  const steel = K.std({ color: 0x2b2e35, metalness: 0.65, roughness: 0.42, envMapIntensity: 0.9 });
  const rope = K.std({ color: 0x1d1f24, metalness: 0.8, roughness: 0.34, envMapIntensity: 0.8 });
  const gold = K.std({ color: hex(GOLD), metalness: 1, roughness: 0.24, envMapIntensity: 1.35 });
  const coal = K.std({ color: 0x17181c, metalness: 0.55, roughness: 0.32, envMapIntensity: 1.1 });

  // ---- the towers: every member of every one, one draw
  const box = new THREE.BoxGeometry(1, 1, 1);
  const T = L.towers.map(towerParts);
  const total = T.reduce((s, q) => s + q.parts.length, 0);
  const members = new THREE.InstancedMesh(box, steel, Math.max(1, total));
  members.castShadow = members.receiveShadow = true;
  members.frustumCulled = false;
  root.add(members);
  // each member's matrix in its tower's own terms (foot at the origin, upright)
  const local = [], owner = [];
  const A = new THREE.Vector3(), Bv = new THREE.Vector3(), d = new THREE.Vector3(), f = new THREE.Vector3(), zz = new THREE.Vector3();
  T.forEach((q, i) => {
    for (const p of q.parts) {
      A.fromArray(p.a); Bv.fromArray(p.b);
      const len = A.distanceTo(Bv);
      d.subVectors(Bv, A).normalize();
      f.set(1, 0, 0); if (Math.abs(d.dot(f)) > 0.9) f.set(0, 0, 1);
      zz.crossVectors(f, d).normalize(); f.crossVectors(d, zz).normalize();
      const m = new THREE.Matrix4().makeBasis(f, d, zz).scale(new THREE.Vector3(p.s, len, p.s)).setPosition(A.add(Bv).multiplyScalar(0.5));
      local.push(m); owner.push(i);
    }
  });
  // where each tower stands, turned so its z runs out from the rope
  const place = L.towers.map((tw) => {
    const m = new THREE.Matrix4();
    // (right-handed: x = y × z, so the members keep their faces the right way out)
    const Z = new THREE.Vector3(tw.nx, 0, tw.nz), Yv = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(tw.nz, 0, -tw.nx);
    m.makeBasis(X, Yv, Z).setPosition(tw.x, tw.foot, tw.z);
    return m;
  });
  // ---- the sheaves: two at each station, gold-rimmed wheels the rope rides over
  const wheel = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 18);
  wheel.rotateX(Math.PI / 2);
  const sheaves = new THREE.InstancedMesh(wheel, gold, Math.max(1, L.n * 4));
  sheaves.frustumCulled = false;
  root.add(sheaves);
  const sheaveLocal = [], sheaveOwner = [];
  T.forEach((q, i) => {
    const arm = L.towers[i].arm;
    for (const sx of [-0.2, 0.2]) for (const sz of [-PAIR, PAIR]) {
      sheaveLocal.push(new THREE.Matrix4().makeTranslation(sx, q.ry - 0.1, -arm + sz)); sheaveOwner.push(i);
    }
  });

  // ---- the ropes: two, side by side, the whole way
  const ropes = [-PAIR, PAIR].map((side) => {
    const pts = [];
    for (let i = 0; i < L.n - 1; i++) {
      const P = L.spans[i], dx = P[N * 3] - P[0], dz = P[N * 3 + 2] - P[2], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
      for (let k = i ? 1 : 0; k <= N; k++) pts.push(new THREE.Vector3(P[k * 3] + nx * side, P[k * 3 + 1], P[k * 3 + 2] + nz * side));
    }
    if (pts.length < 2) pts.push(new THREE.Vector3(), new THREE.Vector3(0, 0.01, 0));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = new THREE.TubeGeometry(curve, pts.length * 2, 0.022, 5, false);
    const m = new THREE.Mesh(g, rope);
    m.frustumCulled = false;
    m.userData.full = g.index.count;
    g.setDrawRange(0, 0);
    root.add(m);
    return m;
  });


  // ---- the cabins: one shape (merged a material at a time), drawn once for every cabin on the rope. A real one, the
  // size of the people in it: a floor, a roof, glass all round, a bench across each end, and in each long side a
  // doorway with a pair of sliding doors (closed, they meet in the middle; open, they run apart along the outside).
  const FLOOR = -HANG - H / 2 + SKIRT;           // the floor, in a body's own terms
  const IN_H = H - SKIRT - ROOF, DH = IN_H - 0.035, LW = DOOR_W / 2;
  const GZ = (D - 0.06) / 2, LZ = D / 2 - 0.004;  // the glass in each long side, and the doors just outside it
  const part = (geo, x = 0, y = 0, z = 0, rx = 0) => ({ geo, matrix: new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z) });
  const top = -HANG + H / 2;
  const hangCurve = new THREE.CatmullRomCurve3([[0, top, 0], [0, top + 0.12, 0], [0, -0.42, -0.22], [0, -0.13, -0.25], [0, 0.03, -0.1], [0, 0.09, 0]].map((p) => new THREE.Vector3(...p)));
  const postY = FLOOR + IN_H / 2;
  const coalParts = [
    part(extrude(band(W, H, R, -H / 2, -H / 2 + SKIRT), D - 0.04, 0.02), 0, -HANG),   // the floor's slab
    part(extrude(band(W, H, R, H / 2 - ROOF, H / 2), D - 0.04, 0.02), 0, -HANG),      // the roof
    part(new THREE.TubeGeometry(hangCurve, 40, 0.026, 8, false)),                       // the hanger, round to the grip
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    coalParts.push(part(new THREE.BoxGeometry(0.035, IN_H, 0.02), sx * (W / 2 - 0.06), postY, sz * (GZ + 0.012)));    // a corner post
    coalParts.push(part(new THREE.BoxGeometry(0.022, IN_H, 0.02), sx * (LW + 0.012), postY, sz * (GZ + 0.012)));     // a side of the doorway
  }
  for (const sz of [-1, 1]) coalParts.push(part(new THREE.BoxGeometry(DOOR_W * 2.05, 0.022, 0.02), 0, FLOOR + DH + 0.011, sz * LZ));   // the rail the doors run on
  // (inside: a bench across each end, its back to the glass, the two facing each other)
  for (const sx of [-1, 1]) {
    coalParts.push(part(new THREE.BoxGeometry(0.08, SEAT_H, D - 0.16), sx * BENCH_X, FLOOR + SEAT_H / 2, 0));
    coalParts.push(part(new THREE.BoxGeometry(0.014, 0.13, D - 0.16), sx * (W / 2 - 0.03), FLOOR + SEAT_H + 0.075, 0));
  }
  const goldParts = [
    part(extrude(band(W + 0.012, H + 0.012, R + 0.006, -H / 2 + SKIRT - 0.03, -H / 2 + SKIRT - 0.01), D - 0.03, 0.01), 0, -HANG),   // the stripe
    part(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 16), 0, top + 0.03),                                                          // the collar
  ];
  // The grip: a carriage over both ropes on four little wheels.
  const gripCoal = [part(new THREE.BoxGeometry(0.5, 0.07, 0.24), 0, 0.15)];
  const gripGold = [];
  for (const sx of [-0.17, 0.17]) for (const sz of [-PAIR, PAIR]) gripGold.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), sx, 0.075, sz, Math.PI / 2));
  const done = (list) => { const g = mergeParts(list); for (const p of list) p.geo.dispose(); return g; };
  const inCoal = K.std({ color: 0x17181c, metalness: 0.55, roughness: 0.32, envMapIntensity: 1.1, side: THREE.DoubleSide });   // (seen from inside too)
  const glass = new THREE.MeshStandardMaterial({ color: 0xa9bccb, metalness: 0.15, roughness: 0.05, transparent: true, opacity: 0.1, envMapIntensity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const many = (geo, mat, cap, cast) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false; m.castShadow = !!cast;
    for (let i = 0; i < cap; i++) m.setMatrixAt(i, GONE);
    root.add(m);
    return m;
  };
  // (the glass: the ends and the curves of it all round, and each long side a pane with the doorway cut out of it)
  const pane = () => {
    const sh = rrect(W - 0.03, H - 0.03, R), y0 = -H / 2 + SKIRT, hole = new THREE.Path();
    hole.moveTo(-LW, y0); hole.lineTo(LW, y0); hole.lineTo(LW, y0 + DH); hole.lineTo(-LW, y0 + DH); hole.closePath();
    sh.holes.push(hole);
    return new THREE.ShapeGeometry(sh, 8);
  };
  const bodies = [
    many(done(coalParts), inCoal, MAX, true),
    many(done(goldParts), gold, MAX, true),
    many(done([part(new THREE.PlaneGeometry(W * 0.4, D * 0.4), 0, top - ROOF - 0.004, 0, Math.PI / 2)]), new THREE.MeshBasicMaterial({ color: 0xffe9c4 }), MAX),   // the lamp
    many(done([part(new THREE.PlaneGeometry(W - 0.1, D - 0.1), 0, FLOOR + 0.002, 0, -Math.PI / 2)]), K.std({ color: 0x3a2c1a, emissive: 0xffb860, emissiveIntensity: 0.42 }), MAX),
  ];
  const shell = many(done([part(sideWalls(rrect(W - 0.03, H - 0.03, R), D - 0.06), 0, -HANG), part(pane(), 0, -HANG, GZ), part(pane(), 0, -HANG, -GZ)]), glass, MAX);
  shell.renderOrder = 2;
  bodies.push(shell);
  const grips = [many(done(gripCoal), coal, MAX, true), many(done(gripGold), gold, MAX)];
  // The doors: four to a cabin, each a pane in a frame, hung outside the glass.
  const leafFrame = [];
  // (thin: where the two leaves meet is the middle of the first look from inside, and a hand's breadth away)
  for (const sy of [-1, 1]) leafFrame.push(part(new THREE.BoxGeometry(LW, 0.012, 0.01), 0, sy * (DH / 2 - 0.006), 0));
  for (const sx of [-1, 1]) leafFrame.push(part(new THREE.BoxGeometry(0.006, DH, 0.01), sx * (LW / 2 - 0.003), 0, 0));
  const leaves = [many(done(leafFrame), inCoal, MAX * 4, true), many(done([part(new THREE.PlaneGeometry(LW - 0.02, DH - 0.02))]), glass, MAX * 4)];
  leaves[1].renderOrder = 2;

  // ---- the parachute: a round canopy, its gores cream and gold, on eight lines down to the harness (made the first
  // time anyone jumps)
  let canopy = null;
  const makeCanopy = () => {
    const g = new THREE.Group(), dg = new THREE.Group();
    g.matrixAutoUpdate = false;
    dg.position.y = CANOPY_Y;
    g.add(dg);
    const RR = 0.34, PH = 1.1, rimY = RR * Math.cos(PH);
    const geo = new THREE.SphereGeometry(RR, 16, 4, 0, TAU, 0, PH).toNonIndexed();
    geo.scale(1, 0.7, 1); geo.translate(0, -rimY * 0.7, 0);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), cA = new THREE.Color(0xe4e7ee), cB = new THREE.Color(hex(GOLD));
    for (let i = 0; i < pos.count; i += 3) {
      const ax = pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2), az = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2);
      const c = Math.floor(((Math.atan2(az, ax) + Math.PI) / TAU) * 16) % 2 ? cB : cA;
      for (let k = 0; k < 3; k++) { col[(i + k) * 3] = c.r; col[(i + k) * 3 + 1] = c.g; col[(i + k) * 3 + 2] = c.b; }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, metalness: 0.05, flatShading: true }));
    dome.castShadow = true;
    dg.add(dome);
    const rr = RR * Math.sin(PH), L = [];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; L.push(Math.cos(a) * rr, CANOPY_Y, Math.sin(a) * rr, 0, HARNESS, 0); }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L), 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8a8f9a, transparent: true, opacity: 0.8 }));
    g.add(lines);
    g.visible = false;
    root.add(g);
    return { g, dg, lines };
  };

  // ---- the people in them: each rider is their own figure (walker.js `figure`, who the year says their business is,
  // the same one they walk about the set as), sat on a bench looking out of the window beside them, or standing
  // holding on when the benches are full. Made once each as they get in (one a frame at most), let go as they get out.
  const makeFigure = opts.figure || null, posed = opts.posed || null;
  const LAMP = new THREE.Color(1, 0.9, 0.74), LIT = 0.85;
  const folk = new Map();           // id → { F, type, P, stand, hy, hz, ph }
  const person = (type) => {
    let F = null;
    try { F = makeFigure(type); } catch (err) { F = null; G.figErr = err; }
    if (!F || !F.root) return null;
    F.root.matrixAutoUpdate = false;
    F.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    // (Under the roof the cabin's own lamp is the light they sit in: without it they are a shadow behind the glass.)
    for (const m of F.mats || []) if (m.emissive) { m.emissive.copy(m.color).multiply(LAMP); m.emissiveIntensity = LIT; }
    root.add(F.root);
    return { F, type, P: new Float32Array(NP), stand: null, hy: 0, hz: 0, ph: Math.random() * 9, lit: LIT };
  };
  /** How much of the cabin's lamp is on a figure: all of it sat inside, none once it is out of the door. */
  const lamp = (A, k) => {
    if (A.lit === k) return;
    A.lit = k;
    for (const m of A.F.mats || []) if (m.emissive) m.emissiveIntensity = k;
  };
  const letGo = (A) => {
    root.remove(A.F.root);
    for (const g of A.F.geos || []) g.dispose();
    for (const m of A.F.mats || []) m.dispose();
  };
  /** Sat (hands on its knees, its head turned out of the window), or standing holding the rail overhead. */
  const pose = (A, stand, t) => {
    const P = A.P;
    P.fill(0);
    P[SQ] = 1;
    P[OUT] = -0.16; P[OUT + 1] = 0.16;
    P[SPREAD] = -0.05; P[SPREAD + 1] = 0.05;
    if (stand) {
      P[KNEE] = P[KNEE + 1] = 0.05; P[HIP] = P[HIP + 1] = 0.025; P[ELB] = 0.22; P[SW] = 0.05;
      P[SW + 1] = 2.7; P[ELB + 1] = 0.35; P[OUT + 1] = 0.3;              // a hand up on the rail
    } else {
      P[HIP] = P[HIP + 1] = 1.45; P[KNEE] = P[KNEE + 1] = 1.45;
      P[SW] = P[SW + 1] = 0.72; P[ELB] = P[ELB + 1] = 0.95; P[LEAN] = -0.05;
    }
    P[WIND] = 0;
    A.stand = stand;
    try { posed(A.F, P, t); } catch (_) { /* a figure without some joint */ }
  };
  root.visible = false;

  // Each cabin's own state: where it is along the rope, which way it faces, how it swings, whether it is there.
  const cabs = Array.from({ length: MAX }, (_, k) => ({ c: 0, head: null, turn: 0, swing: 0, swingV: 0, sway: 0, swayV: 0, here: 0, ph: k * 1.93, M: new THREE.Matrix4(), B: new THREE.Matrix4(), V: new THREE.Matrix4(), p: [0, 0, 0], dz: [0, 0], dzTo: [0, 0] }));
  const n = L.n;
  const lenAt = (c) => L.len[clamp(Math.floor(c), 0, Math.max(0, n - 2))] || 24;
  /** `d` units along the rope from `c` (in stops), across the towers, never past its ends. */
  const step = (c, d) => {
    if (n < 2) return 0;
    let i = clamp(Math.floor(c), 0, n - 2), u = c - i;
    for (let guard = 0; guard < 64; guard++) {
      const l = L.len[i] || 24, u2 = u + d / l;
      if (u2 >= 0 && u2 <= 1) return i + u2;
      if (u2 > 1) { if (i >= n - 2) return n - 1; d -= (1 - u) * l; i++; u = 0; }
      else { if (i <= 0) return 0; d += u * l; i--; u = 1; }
    }
    return clamp(c, 0, n - 1);
  };
  const O = { p: [0, 0, 0], t: [1, 0, 0] };
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), SC = new THREE.Vector3(), PV = new THREE.Vector3(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), INV = new THREE.Matrix4();
  const UPY = new THREE.Vector3(0, 1, 0), ZX = new THREE.Vector3(0, 0, 1), XA = new THREE.Vector3(1, 0, 0);
  const QW = new THREE.Quaternion(), QJ = new THREE.Quaternion(), QB = new THREE.Quaternion(), MJ = new THREE.Matrix4(), PT = [0, 0, 0];
  const P2 = {};

  const G = {
    L, root, folk,
    on: false,              // you are riding it
    hide: false,            // lent to the share sheet: folded away whoever rides
    up: false,              // standing (you or anyone in the party rides)
    t: 0,                   // seconds since it stood up (or began to fold away)
    mid: 0, cv: 0,          // the middle of the line of cabins, in stops, and how fast it goes
    show: 0,                // 0 folded away … 1 all standing
    count: 3,               // cabins on the rope
    slot: 0,                // your cabin
    view: 'out',            // 'out': the whole ride; 'in': standing in the cabin
    vk: 1,                  // (s) since the view last changed
    hop: null,              // { from, t }: gliding from one cabin to another
    me: { id: 'me', ink: GOLD_RGB, type: opts.type || 'operator' },
    typeOf: new Map(),      // id → who the year says they are (their figure)
    chute: null,            // you, out of the door and on the way down (`doorTap`, `fly`)
    walk: { x: 0, z: 0, tx: 0, tz: 0, yaw: 0, pitch: -0.34, zoom: 0, side: 1, ly: 0, lz: 0, lp: 0, bob: 0 },
    riders: [],             // the party's riders: [{ id, gd, ink, name, mate, bot }]
    sig: [],                // (what `riders` were, to know when they change)
    seats: new Map(),       // slot → ids, in seat order
    pop: new Map(),         // id → 0 … 1, a rider sitting down
    from: 0, lastRise: -1, settled: false,
    cineT: 0,
    tagList: [],

    /** Asked for (or given up): you ride it or not; `hide` folds it away whoever rides. */
    want(on, pos, hide) {
      this.hide = !!hide;
      if (!!on !== this.on) this.dirty = true;
      if (on && !this.on) { this.walk.x = this.walk.tx = 0; this.walk.z = this.walk.tz = 0; this.vk = 9; this.hop = null; this.walk.side = 0; this.chute = null; }
      if (!on && this.on) { for (const q of cabs) q.dzTo[0] = q.dzTo[1] = 0; if (this.chute && this.chute.ph !== 'down') { this.chute = null; if (canopy) canopy.g.visible = false; } }
      this.on = !!on;
      this.pos = pos ?? 0;
    },
    /** The party (duo.js): everyone else riding with you, and you. Cheap to call every frame. */
    crew(list, me) {
      if (me) { this.me.id = me.id || this.me.id; if (me.ink) this.me.ink = me.ink; }
      const R = list || [], S0 = this.sig;
      let same = R.length * 4 === S0.length;
      for (let i = 0; same && i < R.length; i++) same = S0[i * 4] === R[i].id && S0[i * 4 + 1] === (R[i].gd ?? -1) && S0[i * 4 + 2] === R[i].ink && S0[i * 4 + 3] === R[i].type;
      this.riders = R;
      if (same) return;
      S0.length = 0;
      for (const q of R) S0.push(q.id, q.gd ?? -1, q.ink, q.type);
      this.dirty = true;
    },
    /** Into cabin `slot` (a hop if you are riding already: the lens glides across). */
    board(slot) {
      slot = clamp(slot | 0, 0, MAX - 1);
      if (this.on && slot !== this.slot && this.show > 0.5) { this.hop = { from: this.slot, t: 0 }; this.walk.tx = this.walk.tz = 0; }
      this.slot = slot;
      this.dirty = true;
    },
    /** The cabin to get into when nobody says which: with your friends if there is room. */
    pickFor() { return pickSlot(this.riders); },
    setView(v) {
      v = v === 'in' ? 'in' : 'out';
      if (v === this.view) return;
      this.view = v; this.vk = 0;
      const w = this.walk;
      w.yaw = 0; w.pitch = -0.34; w.zoom = 0; w.side = 0;
    },
    /** The ride opens again: all of it folded away. */
    reset() { if (this.nearAt && this.cam) { this.cam.near = this.near0 || 0.1; this.cam.updateProjectionMatrix(); this.nearAt = 0; } this.chute = null; this.letGoAll(); if (canopy) canopy.g.visible = false; for (const q of cabs) q.dz[0] = q.dz[1] = q.dzTo[0] = q.dzTo[1] = 0; this.on = false; this.up = false; this.t = 9; this.show = 0; root.visible = false; this.lastRise = -1; this.hop = null; this.view = 'out'; this.riders = []; this.sig.length = 0; this.dirty = true; },
    /** Whether anyone (not you) rides it. */
    others() { for (const q of this.riders) if (q.gd >= 0) return true; return false; },

    /** How far tower i has stood up (0 lying flat … 1 standing, with a little give at the top). */
    rise(i) {
      if (this.up) {
        const a = this.t - STAGGER * Math.abs(i - this.from);
        if (a <= 0) return 0;
        const s = a / UP;
        return s >= 1.4 ? 1 : 1 - Math.exp(-5.2 * s) * (Math.cos(8 * s) + (5.2 / 8) * Math.sin(8 * s));
      }
      const a = this.t - 0.25 - STAGGER * 0.5 * Math.abs(i - this.from) * (n > 1 ? 1 : 0);
      if (a <= 0) return 1;
      return Math.max(0, 1 - smooth(0, 0.75, a));
    },

    update(S, st, dt) {
      dt = Math.min(dt, 0.05);
      this.clock = (this.clock || 0) + dt;
      // (Inside, the glass and the doors are a hand's breadth away: the lens sees nearer while you are in there.)
      const nearWant = this.on && this.view === 'in' && this.vk > VIEW * 0.4 && !(this.chute && this.chute.ph !== 'walk') ? 0.03 : 0;
      if (nearWant !== (this.nearAt || 0) && S.camera && S.camera.updateProjectionMatrix) {
        if (nearWant) { this.cam = S.camera; this.near0 = S.camera.near; S.camera.near = nearWant; } else S.camera.near = this.near0 || 0.1;
        S.camera.updateProjectionMatrix();
        this.nearAt = nearWant;
      }
      const up = !this.hide && (this.on || this.others());
      if (up !== this.up) {
        this.up = up; this.t = 0; this.settled = false; this.lastRise = -1;
        if (up) {
          // (it stands up from where the train is, and the cabins come down there)
          const c0 = clamp(this.on ? this.pos : this.crewPos(this.pos), 0, n - 1);
          this.from = Math.round(c0);
          if (this.show < 0.05) { this.mid = c0; this.cv = 0; for (const q of cabs) { q.head = null; q.swing = 0.12; q.swingV = q.sway = q.swayV = 0; q.here = 0; } }
        }
      }
      this.t += dt;
      if (!up && this.t > 2.4) { if (root.visible) { root.visible = false; this.show = 0; } return; }
      root.visible = true;

      // The towers stand up off the slope (hinged at the foot, falling outwards when they lie down). Only while
      // they move are their members placed again.
      if (!this.settled) {
        let all = 1, sum = 0;
        const rs = this.rs || (this.rs = new Float32Array(n));
        for (let i = 0; i < n; i++) { const q = this.rise(i); rs[i] = q; all = Math.min(all, q); sum += q * (i + 1); }
        if (sum !== this.lastRise) {
          this.lastRise = sum;
          local.forEach((m, k) => {
            const i = owner[k], q = rs[i];
            if (q <= 0.002) { members.setMatrixAt(k, GONE); return; }
            M2.makeRotationX((1 - q) * (Math.PI / 2));
            members.setMatrixAt(k, M1.multiplyMatrices(place[i], M2).multiply(m));
          });
          members.instanceMatrix.needsUpdate = true;
          sheaveLocal.forEach((m, k) => {
            const i = sheaveOwner[k], q = rs[i];
            if (q <= 0.002) { sheaves.setMatrixAt(k, GONE); return; }
            M2.makeRotationX((1 - q) * (Math.PI / 2));
            sheaves.setMatrixAt(k, M1.multiplyMatrices(place[i], M2).multiply(m));
          });
          sheaves.instanceMatrix.needsUpdate = true;
        }
        this.allUp = all;
        if (up && all >= 1 && this.t > UP * 1.4 + STAGGER * n) this.settled = true;
      }
      // The ropes run out once the towers are up (and in again first, going).
      const run = up ? smooth(0, 0.9, this.t - UP * 0.8 - STAGGER * 2) : 1 - smooth(0, 0.5, this.t);
      for (const m of ropes) { const full = m.userData.full, per = 5 * 6, c = Math.floor((full / per) * run) * per; m.geometry.setDrawRange(0, c); m.visible = c > 0; }
      this.show = up ? Math.min(this.settled ? 1 : this.allUp ?? 0, run) : run;

      // Who sits where (only when someone gets in or out).
      if (this.dirty) this.seatAll();
      const count = this.count;

      // The line of cabins: it goes where the ride goes, on a spring. Your cabin hangs over the stop, the rest of the
      // line ahead of it and behind; with only friends aboard, theirs does.
      const lead = this.on ? this.slot : this.firstTaken();
      const aimAt = clamp(this.on ? this.pos : this.crewPos(this.pos), 0, n - 1);
      const wantMid = convoy(step(aimAt, -cabOff(lead)), n, count, lenAt(aimAt));
      const k = 3.2, prevV = this.cv;
      this.cv += (k * k * (wantMid - this.mid) - 2 * k * this.cv) * dt;
      this.mid = clamp(this.mid + this.cv * dt, 0, n - 1);
      const span = lenAt(this.mid);
      const acc = dt > 0 ? ((this.cv - prevV) / dt) * span : 0;
      const drop = up ? (1 - smooth(UP * 0.8, UP * 0.8 + 0.9, this.t)) * 2.4 : 0;
      const appear = up ? smooth(UP * 0.6, UP * 0.6 + 0.5, this.t) : 1 - smooth(0, 0.35, this.t);
      const tt = S.time || 0;
      const w2 = 9.8 / HANG, z = 2 * 0.3 * Math.sqrt(w2);
      for (let j = 0; j < MAX; j++) {
        const q = cabs[j];
        q.here += ((j < count ? 1 : 0) - q.here) * damp(3, dt);
        const s = appear * soft(q.here);
        if (s < 0.01) {
          if (q.shown !== false) {
            for (const m of bodies) m.setMatrixAt(j, GONE);
            for (const m of grips) m.setMatrixAt(j, GONE);
            for (const m of leaves) for (let f = 0; f < 4; f++) m.setMatrixAt(j * 4 + f, GONE);
            q.shown = false; q.dz[0] = q.dz[1] = q.dzTo[0] = q.dzTo[1] = 0;
          }
          q.head = null;
          continue;
        }
        q.shown = true;
        q.c = step(this.mid, cabOff(j));
        const o = along(L, q.c, O);
        const hx = o.t[0], hz = o.t[2], hl = Math.hypot(hx, hz) || 1;
        const yaw = Math.atan2(-hz / hl, hx / hl);
        if (q.head == null) q.head = yaw;
        let dy = yaw - q.head; dy -= Math.round(dy / TAU) * TAU;
        const turn = dy * damp(5, dt);
        q.head += turn;
        q.turn = dt > 0 ? turn / dt : 0;
        // Along the rope it lags its grip as it speeds up and runs on as it slows; across, it leans out of the bends.
        // (the world is a model, so the swing is scaled to look right, not to be right)
        q.swingV += (-w2 * q.swing - clamp(acc * 0.3, -1.4, 1.4) / HANG - z * q.swingV) * dt;
        q.swing = clamp(q.swing + q.swingV * dt, -0.3, 0.3);
        const lat = this.cv * span * q.turn;
        q.swayV += (-w2 * q.sway + clamp(lat, -4, 4) / HANG - z * q.swayV) * dt;
        q.sway = clamp(q.sway + q.swayV * dt, -0.22, 0.22);
        q.p[0] = o.p[0]; q.p[1] = o.p[1] + drop + (1 - soft(q.here)) * 1.6; q.p[2] = o.p[2];
        // where it hangs, turned the way it runs (q.M), its grip tipped with the rope, and its body swinging (q.B)
        PV.set(q.p[0], q.p[1], q.p[2]); SC.setScalar(Math.max(0.001, s));
        q.M.compose(PV, Q.setFromAxisAngle(UPY, q.head), SC);
        M2.makeRotationZ(Math.atan2(o.t[1], hl));
        M1.multiplyMatrices(q.M, M2);
        for (const m of grips) m.setMatrixAt(j, M1);
        const ws = 0.012 * Math.sin(tt * 0.9 + q.ph), wz = 0.01 * Math.sin(tt * 0.7 + 1 + q.ph);
        M2.makeRotationFromEuler(E.set(q.sway + ws, 0, q.swing + wz));
        q.B.multiplyMatrices(q.M, M2);
        for (const m of bodies) m.setMatrixAt(j, q.B);
        // Its doors: shut, but for yours when it is opened (`doorTap`), sliding apart along the outside of the glass.
        for (let e = 0; e < 2; e++) q.dz[e] += (q.dzTo[e] - q.dz[e]) * damp(q.dzTo[e] > q.dz[e] ? 3.2 : 4, dt);
        for (let f = 0; f < 4; f++) {
          const sz = f < 2 ? -1 : 1, sx = f % 2 ? 1 : -1, o2 = soft(q.dz[f < 2 ? 0 : 1]);
          M2.makeTranslation(sx * (LW / 2 + LW * 0.95 * o2), FLOOR + DH / 2, sz * LZ);
          M1.multiplyMatrices(q.B, M2);
          for (const m of leaves) m.setMatrixAt(j * 4 + f, M1);
        }
        // (the lens inside swings with it, but less: a third of the way)
        M2.makeRotationFromEuler(E.set((q.sway + ws) * 0.35, 0, (q.swing + wz) * 0.35));
        q.V.multiplyMatrices(q.M, M2);
      }
      for (const m of bodies) m.instanceMatrix.needsUpdate = true;
      for (const m of grips) m.instanceMatrix.needsUpdate = true;
      for (const m of leaves) m.instanceMatrix.needsUpdate = true;

      // You, inside: walking to where the floor was tapped.
      const w = this.walk;
      const dx = w.tx - w.x, dz = w.tz - w.z, dl = Math.hypot(dx, dz);
      if (dl > 0.002) { const v = Math.min(dl, Math.min(0.9, dl * 3 + 0.12) * dt); w.x += (dx / dl) * v; w.z += (dz / dl) * v; w.bob += v * 15; }
      if (this.hop) { this.hop.t += dt; if (this.hop.t >= HOP) this.hop = null; }
      this.vk += dt;
      if (this.chute) this.fly(st, dt);
      this.sit(dt);
    },

    /** The first cabin anyone is in (the one the line keeps over the stop when you are not aboard). */
    firstTaken() { for (const [s] of this.seats) return s; return 0; },
    /** Where the party's riders are (stops), for the line when you are not aboard. */
    crewPos(fall) { for (const q of this.riders) if (q.gd >= 0 && q.pos != null) return q.pos; return fall; },

    /** Seats: who sits in which cabin, and how many cabins hang on the rope for them. */
    seatAll() {
      this.dirty = false;
      const all = this.riders.filter((q) => q.gd >= 0 && q.gd < MAX);
      if (this.on) all.push({ id: this.me.id, gd: this.slot, ink: this.me.ink, me: true });
      this.seats = seating(all);
      this.inkOf = new Map(all.map((q) => [q.id, q.ink]));
      this.typeOf = new Map(all.map((q) => [q.id, q.type || 'operator']));
      this.count = cabins([...this.seats.keys(), this.on ? this.slot : -1]);
      for (const id of [...this.pop.keys()]) if (!this.inkOf.has(id)) this.pop.delete(id);
      for (const id of this.inkOf.keys()) if (!this.pop.has(id)) this.pop.set(id, 0);
    },
    /** Everyone in their seat, as themselves (and you, unless you are the one looking out of it, or jumping). */
    sit(dt) {
      const hideMe = this.on && (this.view === 'in' || this.vk < VIEW * 0.5);
      const seen = this.seen || (this.seen = new Set()), t = this.clock || 0;
      seen.clear();
      let built = 0;
      const crease = this.on && this.view === 'in' && this.vk > VIEW * 0.5;
      for (const [slot, ids] of this.seats) {
        const q = cabs[slot];
        for (let j = 0; j < ids.length; j++) {
          const id = ids[j], mine = id === this.me.id;
          seen.add(id);
          let pp = this.pop.get(id) ?? 1;
          pp = Math.min(1, pp + dt * 1.6); this.pop.set(id, pp);
          const type = mine ? this.me.type : this.typeOf.get(id) || 'operator';
          let A = folk.get(id);
          if (A && A.type !== type) { letGo(A); folk.delete(id); A = null; }
          if (!A) {
            if (built || !makeFigure) continue;
            built++;
            A = person(type);
            if (!A) continue;
            folk.set(id, A);
          }
          if (mine && this.chute && this.chute.ph !== 'walk') continue;     // (out of the door: `fly` has it)
          const shown = !!(q && q.shown) && !(mine && hideMe);
          A.F.root.visible = shown;
          if (!shown) continue;
          const stand = j >= SEATS;
          lamp(A, LIT);
          if (A.stand !== stand) pose(A, stand, t);
          if (A.F.crease) A.F.crease.visible = crease;
          const s = 0.001 + soft(pp) * 0.999;
          if (!stand) {
            const se = seat(j);
            // Looking out of the window beside it, now and then across at the others, or down.
            const w = Math.sin(t * 0.21 + A.ph), hy = w > -0.55 ? se.look : -se.look * 0.4, hz = Math.sin(t * 0.13 + A.ph * 2) > 0.4 ? -0.32 : -0.1;
            A.hy += (hy - A.hy) * damp(2.2, dt); A.hz += (hz - A.hz) * damp(2, dt);
            A.F.head.rotation.set(0, A.hy, A.hz);
            M2.compose(PV.set(se.x, FLOOR, se.z), Q.setFromAxisAngle(UPY, se.yaw), SC.setScalar(s));
          } else {
            const e = j - SEATS;
            M2.compose(PV.set(((e % 3) - 1) * 0.12, FLOOR, 0.05 * (e % 2 ? 1 : -1)), Q.setFromAxisAngle(UPY, e * 2.1 + 0.5), SC.setScalar(s));
          }
          A.F.root.matrix.multiplyMatrices(q.B, M2);
          A.F.root.matrixWorldNeedsUpdate = true;
        }
      }
      for (const [id, A] of folk) {
        if (seen.has(id)) continue;
        if (this.chute && id === this.me.id) continue;
        letGo(A); folk.delete(id);
      }
    },
    /** Every figure let go of (the ride is over). */
    letGoAll() { for (const A of folk.values()) letGo(A); folk.clear(); },

    // ------------------------------------------------------------------------------------------------ the lens
    /**
     * The lens while you ride. From outside ('out'): at a stop high over your cabin, looking down past it onto the
     * page (the cabin in the foreground, the set beyond, the words clear above it); between stops it goes round the
     * cabin from one angle to the next. From inside ('in'): your eyes, where you stand in it, looking where your hand
     * turns them. From one to the other, and from cabin to cabin, it glides.
     */
    shot(S, st, tall, site) {
      const w = this.walk, lk = st.look;
      // A drag turns your head (inside), by as much as the hand moved; a pinch draws in or out.
      if (lk && lk.live) {
        if (this.view === 'in') {
          w.yaw -= ((lk.az - w.ly) * Math.PI) / 180;
          w.pitch = clamp(w.pitch + ((lk.el - w.lz) * Math.PI) / 180, -1.25, 1.0);
          w.zoom = clamp(w.zoom + (lk.zoom - w.lp), -0.6, 0.4);
        }
        w.ly = lk.az; w.lz = lk.el; w.lp = lk.zoom;
      } else { w.ly = lk ? lk.az : 0; w.lz = lk ? lk.el : 0; w.lp = lk ? lk.zoom : 0; }
      const hop = this.hop, from = hop ? hop.from : this.slot, hk = hop ? soft(hop.t / HOP) : 1;
      const vin = this.view === 'in', ve = soft(this.vk / VIEW), e = vin ? ve : 1 - ve;      // e: 0 outside … 1 inside
      const a = this.frame(S, st, tall, site, this.slot, e, P2.a || (P2.a = {}));
      if (hk < 1) {
        // (across to the other cabin in an arc, over the gap between them)
        const b = this.frame(S, st, tall, site, from, e, P2.b || (P2.b = {}));
        const lift = Math.sin(Math.PI * hk) * lerp(1.4, 0.6, e);
        for (let i = 0; i < 3; i++) { a.C[i] = lerp(b.C[i], a.C[i], hk); a.A[i] = lerp(b.A[i], a.A[i], hk); }
        a.C[1] += lift; a.A[1] += lift * 0.6;
        a.fov = lerp(b.fov, a.fov, hk); a.here = lerp(b.here, a.here, hk);
      }
      // Out of the door: the lens comes out after you and follows you down, behind and above, looking on past you at
      // where you are coming down.
      const ch = this.chute;
      let ck = 0;
      if (ch && ch.ph !== 'walk') {
        ck = soft(ch.since / 1.2);
        const d = ch.dir, p = ch.p, back = lerp(0.75, 1.45, ch.open), upk = lerp(0.3, 0.75, ch.open);
        const Cc = [p.x - d.x * back + d.z * 0.3, p.y + upk, p.z - d.z * back - d.x * 0.3];
        const Ac = [lerp(p.x, ch.to[0], 0.3), lerp(p.y + 0.2, ch.to[1], 0.25), lerp(p.z, ch.to[2], 0.3)];
        for (let i = 0; i < 3; i++) { a.C[i] = lerp(a.C[i], Cc[i], ck); a.A[i] = lerp(a.A[i], Ac[i], ck); a.aim[i] = lerp(a.aim[i], Ac[i], ck); a.aim2[i] = lerp(a.aim2[i], Ac[i], ck); }
        a.fov = lerp(a.fov, tall ? 58 : 50, ck); a.here *= 1 - ck;
      }
      const ef = e * (1 - ck);
      // Never under the mountain.
      const g = L.ground(a.C[0], a.C[2]) + 0.8;
      if (a.C[1] < g) a.C[1] = g;
      const dx = a.C[0] - a.A[0], dyy = a.C[1] - a.A[1], dz = a.C[2] - a.A[2], Dd = Math.hypot(dx, dyy, dz) || 1;
      const here = a.here, fov = a.fov;
      return {
        at: a.A, az: Math.atan2(dx, dz) * DEG, el: Math.asin(clamp(dyy / Dd, -1, 1)) * DEG,
        box: [0.01, 2 * Dd * Math.tan((fov * Math.PI) / 360)],
        shift: [lerp(tall ? 0 : lerp(0, 0.2, here), 0, ef), lerp(tall ? lerp(-0.04, -0.16, here) : -0.02, 0, ef)],
        focus: 0, fov, tilt: lerp(0.55, 0, ef), band: lerp(lerp(0.3, 0.16, here), 0.6, ef), env: 0.36, wide: 0.55,
        aim: a.aim, aim2: a.aim2, stop: null, fp: ef > 0.5,
        light: { from: [a.A[0] - 9, a.A[1] + 22, a.A[2] + 13], at: [a.A[0] + 0.6, a.A[1] - 1, a.A[2] - 1.2], angle: 30, power: 300 * 2.6, haze: 0.6 },
        rim: 0.9, fill: 0.4,
      };
    },

    /** One cabin's framing, from outside and from inside blended by `e`: the lens (C), what it looks at (A), its fov. */
    frame(S, st, tall, site, slot, e, out) {
      const q = cabs[slot] || cabs[0];
      const pos = q.c, near = clamp(Math.round(pos), 0, n - 1), off = Math.abs(pos - near);
      const here = 1 - smooth(0.05, 0.36, off);
      const gp = q.p, h = q.head ?? 0;
      const tx = Math.cos(h), tz = -Math.sin(h);
      let nx = tz, nz = -tx;
      if (nx * gp[0] + nz * gp[2] < 0) { nx = -nx; nz = -nz; }
      const bx = gp[0], by = gp[1] - HANG, bz = gp[2];
      out.C = out.C || [0, 0, 0]; out.A = out.A || [0, 0, 0]; out.aim = out.aim || [0, 0, 0]; out.aim2 = out.aim2 || [0, 0, 0];
      let fov = tall ? 52 : 42;
      if (e < 1) {
        const o = site(near);
        const sx = o.x - Math.sin(o.psi) * 1.5, sy = o.y + 1.1, sz = o.z - Math.cos(o.psi) * 1.5;
        const t = S.time || 0, bob = 0.25 * Math.sin(t * 0.23);
        // At a stop: out past the cabin from the page and a little over it, so the cabin is in front with whoever is
        // in it seen through its side, and the page is beyond and below them. (Out along the line from the page to
        // the cabin, wherever the rope puts it at this stop: the two stay in the same frame at every one.)
        const sc = tall ? SHOT.tall : SHOT.wide;
        let ox = bx - sx, oz = bz - sz;
        const ol = Math.hypot(ox, oz);
        if (ol > 0.3) { ox /= ol; oz /= ol; } else { ox = nx; oz = nz; }
        // (…and round to one side of that line by `a`, whichever side stands clear of this stop's tower: it stands
        // out there too, and straight down the line the lens would be looking through it.)
        const tw = L.towers[near], ux = tw ? tw.x - bx : 0, uz = tw ? tw.z - bz : 0;
        const sd = ux * -oz + uz * ox > 0 ? -1 : 1, rc = Math.cos(sc.a), rs = Math.sin(sc.a) * sd;
        const rx = ox * rc - oz * rs, rz = oz * rc + ox * rs;
        const Cs = [gp[0] + rx * sc.o, gp[1] + sc.u + bob * 0.4, gp[2] + rz * sc.o];
        const As = [lerp(sx, bx, sc.w), lerp(sy, by, sc.w), lerp(sz, bz, sc.w)];
        // Between stops: round it, from one angle to the next (each held, then eased into the next).
        if (slot === this.slot && here < 0.5) this.cineT += st.dt || 0;
        const ang = S.reduced ? { a: 'shoulder', b: 'shoulder', w: 0 } : angleAt(this.cineT);
        const ca = this.angle(ang.a, gp, tx, tz, nx, nz, bob, t), cb = this.angle(ang.b, gp, tx, tz, nx, nz, bob, t);
        for (let i = 0; i < 3; i++) {
          const Cr = lerp(ca.C[i], cb.C[i], ang.w), Ar = lerp(ca.A[i], cb.A[i], ang.w);
          out.C[i] = lerp(Cr, Cs[i], here); out.A[i] = lerp(Ar, As[i], here);
        }
        out.aim[0] = lerp(bx, sx, here); out.aim[1] = lerp(by, sy, here); out.aim[2] = lerp(bz, sz, here);
        out.aim2[0] = bx; out.aim2[1] = by; out.aim2[2] = bz;
      }
      if (e > 0) {
        // Inside: your eyes, where you stand, turned where you have looked (out over the mountain's side to begin with).
        const w = this.walk;
        // (`side`: the long side that faces the mountain. A phone sees a narrow slice from in here, so the first look is
        // straight out through that doorway and down: the page at the stop, the people on it, and the door to tap.)
        if (!w.side) { v1.set(nx, 0, nz).applyQuaternion(Q.setFromAxisAngle(UPY, -h)); w.side = v1.z >= 0 ? -1 : 1; }
        const yaw = -w.side * FACE + w.yaw, p = w.pitch;
        v1.set(w.x, FLOOR + EYE + 0.004 * Math.sin(w.bob), w.z).applyMatrix4(q.V);
        v2.set(Math.cos(p) * Math.cos(yaw), Math.sin(p), -Math.cos(p) * Math.sin(yaw)).transformDirection(q.V);
        const C = [v1.x, v1.y, v1.z], A = [v1.x + v2.x * 2.5, v1.y + v2.y * 2.5, v1.z + v2.z * 2.5];
        const fi = clamp(64 * Math.exp(w.zoom * 0.6), 34, 86) * (tall ? 1.1 : 1);
        if (e >= 1) { for (let i = 0; i < 3; i++) { out.C[i] = C[i]; out.A[i] = A[i]; out.aim[i] = A[i]; out.aim2[i] = A[i]; } fov = fi; }
        else {
          // (out of the roof and down into it: an arc, so it never cuts through the cabin's side)
          const k = e, lift = Math.sin(Math.PI * k) * 0.9;
          for (let i = 0; i < 3; i++) { out.C[i] = lerp(out.C[i], C[i], k); out.A[i] = lerp(out.A[i], A[i], k); out.aim[i] = lerp(out.aim[i], A[i], k); out.aim2[i] = lerp(out.aim2[i], A[i], k); }
          out.C[1] += lift;
          fov = lerp(fov, fi, k);
        }
      }
      out.fov = fov; out.here = here * (1 - e);
      return out;
    },

    /** The angles round a cabin between stops: where the lens stands and what it looks at. */
    angle(name, gp, tx, tz, nx, nz, bob, t) {
      const o = this.ang || (this.ang = { C: [0, 0, 0], A: [0, 0, 0] });
      const res = name === 'shoulder' ? (this.angS || (this.angS = { C: [0, 0, 0], A: [0, 0, 0] })) : name === 'side' ? (this.angD || (this.angD = { C: [0, 0, 0], A: [0, 0, 0] })) : name === 'under' ? (this.angU || (this.angU = { C: [0, 0, 0], A: [0, 0, 0] })) : o;
      const by = gp[1] - HANG;
      if (name === 'shoulder') {         // over its shoulder, the way it goes and down: the mountain going by under it
        set3(res.C, gp[0] - tx * 3.4 + nx * 1.6, gp[1] + 2.6 + bob, gp[2] - tz * 3.4 + nz * 1.6);
        set3(res.A, gp[0] + tx * 7.5 - nx * 1.2, gp[1] - 5.2, gp[2] + tz * 7.5 - nz * 1.2);
      } else if (name === 'side') {      // alongside it, out over the drop, a little behind: the cabin against the sky
        set3(res.C, gp[0] + nx * 3.3 - tx * 1.0, by + 0.5 + bob * 0.5, gp[2] + nz * 3.3 - tz * 1.0);
        set3(res.A, gp[0] + tx * 1.0, by - 0.2, gp[2] + tz * 1.0);
      } else if (name === 'under') {     // under it and behind, looking up at it riding the rope
        set3(res.C, gp[0] - tx * 2.7 + nx * 0.85, by - 1.8, gp[2] - tz * 2.7 + nz * 0.85);
        set3(res.A, gp[0] + tx * 1.2, gp[1] - 0.2, gp[2] + tz * 1.2);
      } else {                           // round it, slowly
        const a = t * 0.11, Rr = 3.3, cx = Math.cos(a), sx = Math.sin(a);
        set3(res.C, gp[0] + (tx * cx + nx * sx) * Rr, by + 1.1 + bob * 0.5, gp[2] + (tz * cx + nz * sx) * Rr);
        set3(res.A, gp[0] + tx * 0.4, by - 0.1, gp[2] + tz * 0.4);
      }
      return res;
    },

    // ------------------------------------------------------------------------------------------------ the hand
    /** Which cabin is under a tap (canvas pixels), if any: [slot, how far off]. −1 when none. */
    pick(S, x, y, skip = -1) {
      if (!root.visible || this.show < 0.6) return -1;
      let best = -1, bd = Infinity;
      for (let j = 0; j < this.count; j++) {
        const q = cabs[j];
        if (!q.shown || j === skip) continue;
        v1.set(0, -HANG, 0).applyMatrix4(q.B);
        const c = S.project(v1.x, v1.y, v1.z, P2.p || (P2.p = {}));
        if (c.behind) continue;
        const cx = c.x, cy = c.y;
        v1.set(0, -HANG + H / 2, 0).applyMatrix4(q.B);
        const tp = S.project(v1.x, v1.y, v1.z, P2.p);
        const R = Math.max(34, Math.abs(tp.y - cy) * 1.5);
        const d = Math.hypot(cx - x, cy - y);
        if (d < R && d < bd) { bd = d; best = j; }
      }
      return best;
    },
    /** A tap inside (canvas pixels): you walk to that spot on the floor. Whether it was on the floor. */
    tap(S, x, y) {
      if (!this.on || this.view !== 'in' || !S.w_) return false;
      const q = cabs[this.slot];
      if (!q || !q.shown) return false;
      ndc.set((x / S.w_) * 2 - 1, -(y / S.h_) * 2 + 1);
      ray.setFromCamera(ndc, S.camera);
      INV.copy(q.B).invert();
      v1.copy(ray.ray.origin).applyMatrix4(INV);
      v2.copy(ray.ray.direction).transformDirection(INV);
      if (v2.y > -0.02) return false;
      const s = (FLOOR - v1.y) / v2.y;
      if (!(s > 0)) return false;
      const [px, pz] = inRoom(v1.x + v2.x * s, v1.z + v2.z * s);
      this.walk.tx = px; this.walk.tz = pz;
      return true;
    },
    /**
     * A tap on one of your cabin's doorways (inside, canvas pixels): shut, its doors slide open; open, you step out of
     * it (`jump`). `{ act: 'open' | 'jump', side }`, or null when the tap was not on a doorway.
     */
    doorTap(S, x, y) {
      if (!this.on || this.view !== 'in' || !S.w_ || this.chute || this.hop) return null;
      const q = cabs[this.slot];
      if (!q || !q.shown || !S.camera) return null;
      ndc.set((x / S.w_) * 2 - 1, -(y / S.h_) * 2 + 1);
      ray.setFromCamera(ndc, S.camera);
      INV.copy(q.B).invert();
      v1.copy(ray.ray.origin).applyMatrix4(INV);
      v2.copy(ray.ray.direction).transformDirection(INV);
      let side = 0, best = Infinity;
      for (const sz of [-1, 1]) {
        if (Math.abs(v2.z) < 1e-4) continue;
        const t = (sz * GZ - v1.z) / v2.z;
        if (!(t > 0) || t >= best) continue;
        const px = v1.x + v2.x * t, py = v1.y + v2.y * t;
        if (Math.abs(px) <= LW + 0.04 && py >= FLOOR - 0.02 && py <= FLOOR + DH + 0.03) { best = t; side = sz; }
      }
      if (!side) return null;
      const e = side > 0 ? 1 : 0;
      if (q.dzTo[e] < 0.5) { q.dzTo[e] = 1; return { act: 'open', side }; }
      return q.dz[e] > 0.6 ? { act: 'jump', side } : null;
    },
    /** The doorway on your cabin's mountain side (canvas pixels), for the walk-through to point at; null when out of sight. */
    doorSpot(S) {
      const q = cabs[this.slot], w = this.walk;
      if (!this.on || this.view !== 'in' || !q || !q.shown || this.chute) return null;
      v1.set(0, FLOOR + DH * 0.45, (w.side || 1) * LZ).applyMatrix4(q.B);
      const c = S.project(v1.x, v1.y, v1.z, {});
      return c.behind || c.y > S.h_ - 40 || c.y < 40 || c.x < 20 || c.x > S.w_ - 20 ? null : c;
    },
    /** Out of the open doorway on `side` and down under a parachute onto stop `i`: you walk to it and step out. */
    jump(i, side) {
      const q = cabs[this.slot];
      if (!this.on || !q || !q.shown || this.chute) return false;
      const w = this.walk;
      w.tx = 0; w.tz = side * ROOM.z;
      this.chute = {
        ph: 'walk', t: 0, since: 0, ft: 0, tf: 0, i, side, u: 0, T: 6, sweep: 3, hold: 0, ready: false, open: 0, yaw: null, turn: 0, bank: 0,
        p: new THREE.Vector3(), v: new THREE.Vector3(), vf: new THREE.Vector3(), dir: new THREE.Vector3(1, 0, 0), p0: [0, 0, 0], to: [0, 0, 0], spot: null, landed: null, taken: false, down: 0,
      };
      return true;
    },
    /** Where the parachute sets down: stop i's page, out in front of the train (walker.js `dropSpot`), in our terms. */
    target(st, c) {
      const f = st.fig, o = st.site && st.site[c.i];
      if (!f || !f.dropSpot || !o || !o.inner) return false;
      const sp = (c.spot = f.dropSpot(c.i));
      o.inner.updateMatrixWorld(true);
      v1.set(c.i * f.GAP + sp.x, sp.y, sp.z);
      o.inner.localToWorld(v1);
      root.updateMatrixWorld(true);
      root.worldToLocal(v1);
      set3(c.to, v1.x, v1.y, v1.z);
      // (which way it faces on landing, in the stop's own terms, for its figure there: the way it came in)
      o.inner.getWorldQuaternion(QW);
      c.innerQ = QW.clone().invert();
      return true;
    },
    /**
     * You, jumping (`jump`): across the cabin to the doorway, out of it (the doors close behind you), a moment's fall,
     * the canopy opening over you, and round and down onto the page in a wide spiral, flaring onto your feet. It
     * holds off the last of the way until the train is standing at the stop (the Journey says, `ready`), and once
     * down hands over to the figure on the set (`landed`: the Journey puts it there, walker.js `dropIn`).
     */
    fly(st, dt) {
      const c = this.chute, q = cabs[this.slot], A = folk.get(this.me.id);
      c.t += dt;
      if (c.ph === 'walk') {
        const w = this.walk;
        if (!q || !q.shown) { this.chute = null; return; }
        // (turned to the doorway, looking out and down)
        const want = -c.side * (Math.PI / 2) + (w.side || 1) * FACE;
        let dy = want - w.yaw; dy -= Math.round(dy / TAU) * TAU;
        w.yaw += dy * damp(5, dt); w.pitch += (-0.55 - w.pitch) * damp(4, dt);
        if (Math.hypot(w.tx - w.x, w.tz - w.z) > 0.02 && c.t < 1.6) return;
        v1.set(0, FLOOR + 0.01, c.side * (D / 2 + 0.03)).applyMatrix4(q.B);
        c.p.copy(v1);
        v2.set(0, 0, c.side).transformDirection(q.B); v2.y = 0; v2.normalize();
        c.dir.copy(v2);
        c.v.copy(v2).multiplyScalar(0.95); c.v.y = 0.4;
        if (!this.target(st, c)) { this.chute = null; return; }
        c.ph = 'fall'; c.ft = 0;
        if (!canopy) canopy = makeCanopy();
      }
      c.since += dt;
      const P = A ? A.P : null;
      if (c.ph === 'fall') {
        c.ft += dt;
        c.v.y -= 4.4 * dt;
        c.v.x *= 1 - 0.5 * dt; c.v.z *= 1 - 0.5 * dt;
        c.p.addScaledVector(c.v, dt);
        c.open = smooth(0.3, 0.95, c.ft);
        if (c.ft > 0.7 && q) q.dzTo[c.side > 0 ? 1 : 0] = 0;
        if (c.ft >= 0.95) {
          set3(c.p0, c.p.x, c.p.y, c.p.z);
          c.vf.copy(c.v);
          const dx = c.p.x - c.to[0], dz = c.p.z - c.to[2], dh = Math.max(0.4, c.p.y - c.to[1]);
          c.T = clamp(dh / 1.05 + Math.hypot(dx, dz) * 0.12, 4.5, 11);
          // (round the way it is already drifting, so the canopy opening never jerks it back)
          c.sweep = (dx * c.v.z - dz * c.v.x >= 0 ? 1 : -1) * clamp(c.T * 0.55, 2.4, 5.5);
          c.ph = 'fly'; c.u = 0; c.tf = 0;
        }
      } else if (c.ph === 'fly') {
        c.tf += dt;
        c.open = 1;
        if (c.u < 0.86 || c.ready) c.u = Math.min(1, c.u + dt / c.T);
        else { c.hold += dt; c.u = Math.min(1, c.u + (dt / c.T) * 0.12); if (c.hold > 14) c.ready = true; }
        chuteAt(c.u, c.p0, c.to, c.sweep, PT);
        if (c.tf < 0.8) {
          // (the fall carries on into the first of the glide, and gives way to it)
          const k = soft(c.tf / 0.8), ex = c.tf;
          for (let i = 0; i < 3; i++) PT[i] = lerp(c.p0[i] + [c.vf.x, c.vf.y * 0.3, c.vf.z][i] * ex, PT[i], k);
        }
        const vx = (PT[0] - c.p.x) / Math.max(dt, 1e-4), vz = (PT[2] - c.p.z) / Math.max(dt, 1e-4);
        c.p.set(PT[0], PT[1], PT[2]);
        if (Math.hypot(vx, vz) > 0.02) { v2.set(vx, 0, vz).normalize(); c.dir.lerp(v2, damp(4, dt)).normalize(); }
        if (c.u >= 1) {
          c.ph = 'down'; c.down = 0;
          v2.copy(c.dir).applyQuaternion(c.innerQ || QW.identity());
          c.landed = { i: c.i, x: c.spot.x, z: c.spot.z, yaw: Math.atan2(-v2.z, v2.x) };
        }
      } else if (c.ph === 'down') {
        c.down += dt;
        if (c.taken && A) A.F.root.visible = false;
        if ((c.taken && c.down > 1.1) || c.down > 3) { if (canopy) canopy.g.visible = false; this.chute = null; return; }
      }
      // Which way it faces (the way it goes), leaning into the turn.
      const yaw = Math.atan2(-c.dir.z, c.dir.x);
      if (c.yaw == null) c.yaw = yaw;
      let dy = yaw - c.yaw; dy -= Math.round(dy / TAU) * TAU;
      c.turn = dt > 0 ? dy / dt : 0;
      c.yaw += dy;
      c.bank += (clamp(-c.turn * 0.28, -0.35, 0.35) * (c.ph === 'fly' ? 1 : 0) - c.bank) * damp(3, dt);
      QJ.setFromAxisAngle(UPY, c.yaw).multiply(QB.setFromAxisAngle(XA, c.bank));
      MJ.compose(c.p, QJ, SC.setScalar(1));
      if (A && !(c.taken && c.ph === 'down')) {
        A.F.root.visible = true;
        A.F.root.matrix.copy(MJ);
        A.F.root.matrixWorldNeedsUpdate = true;
        lamp(A, 0);
        if (A.F.crease) A.F.crease.visible = false;
        // Out of the door spread-eagled; under the canopy sat in the harness, hands up on the lines; at the last its
        // legs come down under it to land on.
        P.fill(0); P[SQ] = 1;
        const fl = c.ph === 'fly' ? smooth(0.9, 1, c.u) : c.ph === 'down' ? 1 : 0, hang = c.ph === 'fall' ? smooth(0.5, 0.95, c.ft) : 1, sw = Math.sin(this.clock * 1.25) * (1 - fl);
        const outA = lerp(-1.45, lerp(-2.05, -0.42, fl), hang);
        P[OUT] = outA; P[OUT + 1] = -outA; P[SW] = P[SW + 1] = lerp(0.35, lerp(0.3, 0.22, fl), hang); P[ELB] = P[ELB + 1] = lerp(0.25, lerp(0.75, 0.4, fl), hang);
        P[HIP] = lerp(0.45, lerp(1.32, 0.5, fl), hang) + 0.06 * sw; P[HIP + 1] = lerp(0.4, lerp(1.26, 0.38, fl), hang) - 0.06 * sw;
        P[KNEE] = lerp(1.0, lerp(1.42, 0.42, fl), hang) - 0.1 * sw; P[KNEE + 1] = lerp(0.9, lerp(1.36, 0.3, fl), hang) + 0.1 * sw;
        P[SPREAD] = -0.07; P[SPREAD + 1] = 0.07;
        P[LEAN] = lerp(0.3, lerp(0.14, -0.04, fl), hang); P[HZ] = lerp(-0.3, lerp(-0.16, -0.28, fl), hang); P[WIND] = 1 - 0.4 * fl;
        A.stand = null;
        try { posed(A.F, P, this.clock); } catch (_) { /* a figure without some joint */ }
      }
      // The canopy: out of its pack as it falls, open over it, and down onto the page behind it once it has landed.
      if (canopy) {
        const g = canopy.g, k = c.open, gone = c.ph === 'down' ? smooth(0, 1, c.down) : 0;
        g.visible = k > 0.02 && gone < 0.999;
        if (g.visible) {
          g.matrix.copy(MJ);
          g.matrixWorldNeedsUpdate = true;
          const sx = lerp(0.12, 1, soft(k)) * (1 - 0.35 * gone), sy = lerp(0.35, 1, soft(k)) * (1 - 0.9 * gone);
          canopy.dg.scale.set(sx, sy, sx);
          canopy.dg.position.set(-0.25 * gone, lerp(HARNESS + 0.05, CANOPY_Y, soft(k)) * (1 - 0.92 * gone), 0);
          canopy.lines.visible = k > 0.97 && gone < 0.2;
        }
      }
    },
    /** Where the names go: over each cabin someone else rides in (canvas pixels), with who is in it. */
    tags(S) {
      const out = this.tagList;
      out.length = 0;
      if (!root.visible || this.show < 0.8) return out;
      for (const [slot, ids] of this.seats) {
        const q = cabs[slot];
        if (!q || !q.shown) continue;
        let anyone = false;
        for (const id of ids) if (id !== this.me.id) { anyone = true; break; }
        if (!anyone) continue;
        v1.set(0, -HANG + H / 2 + 0.26, 0).applyMatrix4(q.B);
        const c = S.project(v1.x, v1.y, v1.z, {});
        if (c.behind) continue;
        out.push({ slot, x: c.x, y: c.y, ids, mine: this.on && slot === this.slot });
      }
      return out;
    },
    /** A spot on the floor a step ahead of you, inside (canvas pixels), for the walk-through to point at. */
    floorAhead(S) {
      const q = cabs[this.slot], w = this.walk;
      if (!this.on || this.view !== 'in' || !q || !q.shown) return null;
      const yaw = -w.side * FACE + w.yaw;
      const [x, z] = inRoom(w.x + Math.cos(yaw) * 0.5, w.z - Math.sin(yaw) * 0.5);
      if (Math.hypot(x - w.x, z - w.z) < 0.12) return null;
      v1.set(x, FLOOR, z).applyMatrix4(q.B);
      const c = S.project(v1.x, v1.y, v1.z, {});
      return c.behind || c.y > S.h_ - 40 || c.y < 40 || c.x < 20 || c.x > S.w_ - 20 ? null : c;
    },
    /** A cabin's middle on the screen (canvas pixels), for the walk-through to point at. */
    spot(S, slot) {
      const q = cabs[slot];
      if (!q || !q.shown || !root.visible) return null;
      v1.set(0, -HANG, 0).applyMatrix4(q.B);
      const c = S.project(v1.x, v1.y, v1.z, {});
      return c.behind ? null : c;
    },
  };
  /** How far along the rope cabin k hangs from the middle of the line. */
  function cabOff(k) { return cabinAt(0, k, 1) * 1; }
  return G;
}

const HOP = 1.4;                  // (s) from one cabin to the next
const FACE = Math.PI / 2;         // inside, you begin square to the doorway on the mountain's side: the stop and whoever is on it, below
const CANOPY_Y = 0.78, HARNESS = 0.27;   // the parachute's rim over the jumper's feet, and where its lines meet
const VIEW = 1.6;                 // (s) from outside to inside, or back
function set3(a, x, y, z) { a[0] = x; a[1] = y; a[2] = z; }
