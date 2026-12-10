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
// the party who takes the gondola sits in one (duo.js says who is where): their figures are seen through the glass,
// and a tap on a cabin (or on the name over it) hops you into it. The ropeway stands while anyone in the party rides
// it, so from the train you see them go over, and a tap on their cabin takes you up to them.
//
// Two ways to see it. The whole ride (`view` 'out'): over the cabin's roof at each stop as before, and between stops
// the lens goes round it from one angle to the next (over its shoulder, alongside, under it, round it), each easing
// into the next. Inside (`view` 'in'): you are standing in the cabin; a drag looks round, a tap on the floor walks
// there, and the others sit on the benches. Between the two, and from one cabin to another, the lens glides.
//
// Cheap to draw: every cabin is the same few instanced meshes (one a material, the grips and the bodies), every
// sitter three more, so ten cabins full of people cost what one did. Nothing is made or let go while it rides.
//
// Hooks: rails.js builds it with the world (`gondola(K, st, path)`), moves it every frame (`G.update`), and frames it
// (`G.shot`) while `S.state.gondola` says so (journey.js). duo.js hands it the party (`G.crew`), journey.js the taps
// (`G.pick`, `G.tap`) and the view (`G.setView`). Removable: delete this file, ropeseats.js, its import and the
// `gondola` / `ropeway` lines in rails.js, the gondola lines in journey.js and duo.js.

import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, damp } from './kit.js';
import { mergeParts } from './bake.js';
import { SEATS, MAX, SPACE, cabins, seating, pickSlot, convoy, cabinAt, seat, ROOM, inRoom, soft, angleAt } from './ropeseats.js';
import { GOLD, GOLD_RGB, hex } from './gold.js';

export const FRONT = 3.4;       // the rope runs this far out from the line at each stop
const LIFT = 8.2;               // …and at least this far above it
export const CLEAR = 2.7;       // every point of the rope stands this far above what is under it (the cabin hangs in that)
const ARM = 1.35;               // a tower stands this far out from the rope
// How the camera sits over the cabin at a stop: back along the rope, out from the mountain, up, and how far its aim leans from the page toward the cabin.
export const SHOT = { tall: { b: 0, o: 2, u: 11, w: 0.2 }, wide: { b: 0, o: 2, u: 4.4, w: 0.3 } };
export const HANG = 1.18;       // from the grip on the rope down to the middle of the cabin
const SAG = 0.026;              // how far a span sags, for every unit of its length
const PAIR = 0.075;             // the two ropes, either side of the middle
const N = 36;                   // points along a span
const UP = 1.15;                // (s) a tower standing up
const STAGGER = 0.11;           // (s) …and the next one along after it
const DEG = 180 / Math.PI;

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
export function gondola(K, st, path, rel) {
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


  // ---- the cabins: one shape (merged a material at a time), drawn once for every cabin on the rope
  const W = 1.2, H = 1.02, D = 0.9, r = 0.27;
  const FLOOR = -HANG - H / 2 + 0.17;            // the floor, in a body's own terms
  const part = (geo, x = 0, y = 0, z = 0, rx = 0) => ({ geo, matrix: new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z) });
  const top = -HANG + H / 2;
  const hangCurve = new THREE.CatmullRomCurve3([[0, top, 0], [0, top + 0.22, 0], [0, -0.5, -0.3], [0, -0.16, -0.34], [0, 0.03, -0.14], [0, 0.09, 0]].map((p) => new THREE.Vector3(...p)));
  const coalParts = [
    part(extrude(band(W, H, r, -H / 2, -H / 2 + 0.38), D - 0.06, 0.045), 0, -HANG),   // the skirt
    part(extrude(band(W, H, r, H / 2 - 0.15, H / 2), D - 0.06, 0.045), 0, -HANG),     // the roof
    part(new THREE.TubeGeometry(hangCurve, 40, 0.034, 8, false)),                       // the hanger, round to the grip
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) coalParts.push(part(new THREE.BoxGeometry(0.06, H - 0.5, 0.06), sx * (W / 2 - 0.2), -HANG + 0.06, sz * (D / 2 + 0.005)));
  for (const sz of [-1, 1]) coalParts.push(part(new THREE.BoxGeometry(0.05, H - 0.5, 0.05), 0.02, -HANG + 0.06, sz * (D / 2 + 0.01)));
  // (inside: two benches face each other)
  for (const sx of [-1, 1]) coalParts.push(part(new THREE.BoxGeometry(0.26, 0.2, D - 0.2), sx * (W / 2 - 0.22), -HANG - H / 2 + 0.28, 0));
  const goldParts = [
    part(extrude(band(W + 0.02, H + 0.02, r + 0.01, -H / 2 + 0.38, -H / 2 + 0.415), D - 0.04, 0.05), 0, -HANG),   // the stripe
    part(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16), 0, top + 0.04),                                          // the collar
  ];
  // The grip: a carriage over both ropes on four little wheels.
  const gripCoal = [part(new THREE.BoxGeometry(0.5, 0.07, 0.24), 0, 0.15)];
  const gripGold = [];
  for (const sx of [-0.17, 0.17]) for (const sz of [-PAIR, PAIR]) gripGold.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), sx, 0.075, sz, Math.PI / 2));
  const done = (list) => { const g = mergeParts(list); for (const p of list) p.geo.dispose(); return g; };
  const inCoal = K.std({ color: 0x17181c, metalness: 0.55, roughness: 0.32, envMapIntensity: 1.1, side: THREE.DoubleSide });   // (seen from inside too)
  const glass = new THREE.MeshStandardMaterial({ color: 0xa9bccb, metalness: 0.15, roughness: 0.05, transparent: true, opacity: 0.3, envMapIntensity: 2, depthWrite: false, side: THREE.DoubleSide });
  const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const many = (geo, mat, cap, cast) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false; m.castShadow = !!cast;
    for (let i = 0; i < cap; i++) m.setMatrixAt(i, GONE);
    root.add(m);
    return m;
  };
  const bodies = [
    many(done(coalParts), inCoal, MAX, true),
    many(done(goldParts), gold, MAX, true),
    many(done([part(new THREE.PlaneGeometry(W * 0.5, D * 0.5), 0, top - 0.16, 0, Math.PI / 2)]), new THREE.MeshBasicMaterial({ color: 0xffe9c4 }), MAX),   // the lamp
    many(done([part(new THREE.PlaneGeometry(W - 0.2, D - 0.15), 0, FLOOR, 0, -Math.PI / 2)]), K.std({ color: 0x3a2c1a, emissive: 0xffb860, emissiveIntensity: 0.18 }), MAX),
  ];
  const shell = many(done([part(extrude(rrect(W - 0.04, H - 0.04, r), D - 0.08, 0.04), 0, -HANG)]), glass, MAX);
  shell.renderOrder = 2;
  bodies.push(shell);
  const grips = [many(done(gripCoal), coal, MAX, true), many(done(gripGold), gold, MAX)];

  // ---- the people in them: one sitting shape and one standing, each tinted with its rider's colour
  const SITTERS = MAX * SEATS, STANDERS = MAX * 3;
  const sitGeo = done([
    part(new THREE.CapsuleGeometry(0.072, 0.15, 3, 8), -0.03, 0.17, 0),
    part(new THREE.SphereGeometry(0.066, 12, 8), -0.025, 0.37, 0),
    part(new THREE.BoxGeometry(0.17, 0.07, 0.15), 0.07, 0.03, 0),
    part(new THREE.BoxGeometry(0.065, 0.2, 0.14), 0.15, -0.09, 0),
  ]);
  const standGeo = done([
    part(new THREE.BoxGeometry(0.09, 0.26, 0.15), 0, 0.13, 0),
    part(new THREE.CapsuleGeometry(0.07, 0.15, 3, 8), 0, 0.4, 0),
    part(new THREE.SphereGeometry(0.062, 12, 8), 0, 0.6, 0),
  ]);
  const skin = K.std({ color: 0xffffff, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.6 });
  const sitters = many(sitGeo, skin, SITTERS), standers = many(standGeo, skin, STANDERS);
  const WHITE = new THREE.Color(1, 1, 1);
  for (let i = 0; i < SITTERS; i++) sitters.setColorAt(i, WHITE);
  for (let i = 0; i < STANDERS; i++) standers.setColorAt(i, WHITE);
  root.visible = false;

  // Each cabin's own state: where it is along the rope, which way it faces, how it swings, whether it is there.
  const cabs = Array.from({ length: MAX }, (_, k) => ({ c: 0, head: null, turn: 0, swing: 0, swingV: 0, sway: 0, swayV: 0, here: 0, ph: k * 1.93, M: new THREE.Matrix4(), B: new THREE.Matrix4(), V: new THREE.Matrix4(), p: [0, 0, 0] }));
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
  const UPY = new THREE.Vector3(0, 1, 0), ZX = new THREE.Vector3(0, 0, 1);
  const tint = new THREE.Color();
  const P2 = {};

  const G = {
    L, root,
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
    me: { id: 'me', ink: GOLD_RGB },
    walk: { x: 0, z: 0, tx: 0, tz: 0, yaw: 0, pitch: -0.42, zoom: 0, side: 1, ly: 0, lz: 0, lp: 0, bob: 0 },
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
      if (on && !this.on) { this.walk.x = this.walk.tx = 0; this.walk.z = this.walk.tz = 0; this.vk = 9; this.hop = null; this.walk.side = 0; }
      this.on = !!on;
      this.pos = pos ?? 0;
    },
    /** The party (duo.js): everyone else riding with you, and you. Cheap to call every frame. */
    crew(list, me) {
      if (me) { this.me.id = me.id || this.me.id; if (me.ink) this.me.ink = me.ink; }
      const R = list || [], S0 = this.sig;
      let same = R.length * 3 === S0.length;
      for (let i = 0; same && i < R.length; i++) same = S0[i * 3] === R[i].id && S0[i * 3 + 1] === (R[i].gd ?? -1) && S0[i * 3 + 2] === R[i].ink;
      this.riders = R;
      if (same) return;
      S0.length = 0;
      for (const q of R) S0.push(q.id, q.gd ?? -1, q.ink);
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
      w.yaw = 0; w.pitch = -0.42; w.zoom = 0; w.side = 0;
    },
    /** The ride opens again: all of it folded away. */
    reset() { this.on = false; this.up = false; this.t = 9; this.show = 0; root.visible = false; this.lastRise = -1; this.hop = null; this.view = 'out'; this.riders = []; this.sig.length = 0; this.dirty = true; },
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
          if (q.shown !== false) { for (const m of bodies) m.setMatrixAt(j, GONE); for (const m of grips) m.setMatrixAt(j, GONE); q.shown = false; }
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
        // (the lens inside swings with it, but less: a third of the way)
        M2.makeRotationFromEuler(E.set((q.sway + ws) * 0.35, 0, (q.swing + wz) * 0.35));
        q.V.multiplyMatrices(q.M, M2);
      }
      for (const m of bodies) m.instanceMatrix.needsUpdate = true;
      for (const m of grips) m.instanceMatrix.needsUpdate = true;

      // You, inside: walking to where the floor was tapped.
      const w = this.walk;
      const dx = w.tx - w.x, dz = w.tz - w.z, dl = Math.hypot(dx, dz);
      if (dl > 0.002) { const v = Math.min(dl, Math.min(0.9, dl * 3 + 0.12) * dt); w.x += (dx / dl) * v; w.z += (dz / dl) * v; w.bob += v * 15; }
      if (this.hop) { this.hop.t += dt; if (this.hop.t >= HOP) this.hop = null; }
      this.vk += dt;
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
      this.count = cabins([...this.seats.keys(), this.on ? this.slot : -1]);
      for (const id of [...this.pop.keys()]) if (!this.inkOf.has(id)) this.pop.delete(id);
      for (const id of this.inkOf.keys()) if (!this.pop.has(id)) this.pop.set(id, 0);
    },
    /** Everyone in their seat (and you, unless you are the one looking out of it). */
    sit(dt) {
      let a = 0, b = 0;
      const hideMe = this.on && (this.view === 'in' || this.vk < VIEW * 0.5);
      for (const [slot, ids] of this.seats) {
        const q = cabs[slot];
        if (!q || !q.shown) continue;
        for (let j = 0; j < ids.length; j++) {
          const id = ids[j];
          let pp = this.pop.get(id) ?? 1;
          pp = Math.min(1, pp + dt * 1.6); this.pop.set(id, pp);
          const mine = id === this.me.id;
          if (mine && hideMe) continue;
          const s = 0.001 + soft(pp) * 0.999;
          if (j < SEATS) {
            const se = seat(j);
            M2.compose(PV.set(se.x, -HANG + se.y, se.z), Q.setFromAxisAngle(UPY, se.yaw), SC.setScalar(s));
            if (a < SITTERS) { sitters.setMatrixAt(a, M1.multiplyMatrices(q.B, M2)); sitters.setColorAt(a, inkColor(this.inkOf.get(id))); a++; }
          } else {
            const e = j - SEATS;
            M2.compose(PV.set(((e % 3) - 1) * 0.15, FLOOR, 0.04 * (e % 2 ? 1 : -1)), Q.setFromAxisAngle(UPY, e * 2.1 + 0.5), SC.setScalar(s));
            if (b < STANDERS) { standers.setMatrixAt(b, M1.multiplyMatrices(q.B, M2)); standers.setColorAt(b, inkColor(this.inkOf.get(id))); b++; }
          }
        }
      }
      // (a few dozen at most, so their colours simply go up with them)
      if (a) sitters.instanceColor.needsUpdate = true;
      if (b) standers.instanceColor.needsUpdate = true;
      for (let i = a; i < (this.na ?? SITTERS); i++) sitters.setMatrixAt(i, GONE);
      for (let i = b; i < (this.nb ?? STANDERS); i++) standers.setMatrixAt(i, GONE);
      this.na = a; this.nb = b;
      sitters.count = Math.max(1, a); standers.count = Math.max(1, b);
      sitters.instanceMatrix.needsUpdate = true; standers.instanceMatrix.needsUpdate = true;
    },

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
      // Never under the mountain.
      const g = L.ground(a.C[0], a.C[2]) + 0.8;
      if (a.C[1] < g) a.C[1] = g;
      const dx = a.C[0] - a.A[0], dyy = a.C[1] - a.A[1], dz = a.C[2] - a.A[2], Dd = Math.hypot(dx, dyy, dz) || 1;
      const here = a.here, fov = a.fov;
      return {
        at: a.A, az: Math.atan2(dx, dz) * DEG, el: Math.asin(clamp(dyy / Dd, -1, 1)) * DEG,
        box: [0.01, 2 * Dd * Math.tan((fov * Math.PI) / 360)],
        shift: [lerp(tall ? 0 : lerp(0, 0.2, here), 0, e), lerp(tall ? lerp(-0.04, -0.16, here) : -0.02, 0, e)],
        focus: 0, fov, tilt: lerp(0.55, 0, e), band: lerp(lerp(0.3, 0.16, here), 0.6, e), env: 0.36, wide: 0.55,
        aim: a.aim, aim2: a.aim2, stop: null, fp: e > 0.5,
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
        // At a stop: high over the cabin, a little behind it and out, looking down past it onto the page.
        const sc = tall ? SHOT.tall : SHOT.wide;
        const Cs = [gp[0] - tx * sc.b + nx * sc.o, gp[1] + sc.u + bob, gp[2] - tz * sc.b + nz * sc.o];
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
        // Inside: your eyes, where you stand, turned where you have looked (out over the open side to begin with).
        const w = this.walk;
        if (!w.side) { v1.set(nx, 0, nz).applyQuaternion(Q.setFromAxisAngle(UPY, -h)); w.side = v1.z >= 0 ? 1 : -1; }
        const yaw = -w.side * 0.95 + w.yaw, p = w.pitch;
        v1.set(w.x, -HANG + ROOM.eye + 0.006 * Math.sin(w.bob), w.z).applyMatrix4(q.V);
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
        set3(res.C, gp[0] + nx * 4.6 - tx * 1.4, by + 0.7 + bob * 0.5, gp[2] + nz * 4.6 - tz * 1.4);
        set3(res.A, gp[0] + tx * 1.4, by - 0.25, gp[2] + tz * 1.4);
      } else if (name === 'under') {     // under it and behind, looking up at it riding the rope
        set3(res.C, gp[0] - tx * 3.6 + nx * 1.1, by - 2.4, gp[2] - tz * 3.6 + nz * 1.1);
        set3(res.A, gp[0] + tx * 1.6, gp[1] - 0.2, gp[2] + tz * 1.6);
      } else {                           // round it, slowly
        const a = t * 0.11, R = 4.4, cx = Math.cos(a), sx = Math.sin(a);
        set3(res.C, gp[0] + (tx * cx + nx * sx) * R, by + 1.5 + bob * 0.5, gp[2] + (tz * cx + nz * sx) * R);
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
        v1.set(0, -HANG + H / 2 + 0.32, 0).applyMatrix4(q.B);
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
      const yaw = -w.side * 0.95 + w.yaw;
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
  function inkColor(ink) { const c = ink || GOLD_RGB; return tint.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); }
  return G;
}

const HOP = 1.4;                  // (s) from one cabin to the next
const VIEW = 1.6;                 // (s) from outside to inside, or back
function set3(a, x, y, z) { a[0] = x; a[1] = y; a[2] = z; }
