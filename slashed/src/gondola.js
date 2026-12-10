// Slashed — the gondola (Story, instead of the train): a ropeway strung high over the whole mountain, one tower at
// every stop, and a glass cabin that rides it above the year. Taken from the slash menu ("Take the gondola"); the
// one button on screen while it rides is "Back on the train".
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
// Hooks: rails.js builds it with the world (`gondola(K, st, path)`), moves it every frame (`G.update`), and frames it
// (`G.shot`) while `S.state.gondola` says so (journey.js). Removable: delete this file, its import and the four
// `gondola` lines in rails.js, and `takeGondola` / `leaveGondola` with their menu lines in journey.js.

import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, damp } from './kit.js';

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
  const gold = K.std({ color: 0xe2ad55, metalness: 1, roughness: 0.3, envMapIntensity: 1.2 });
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

  // ---- the cabin
  const cab = new THREE.Group();          // at the grip, on the rope; turned the way it runs
  const grip = new THREE.Group();         // tipped with the rope
  const body = new THREE.Group();         // hangs from the grip, and swings
  cab.add(grip, body);
  root.add(cab);
  {
    const W = 1.2, H = 1.02, D = 0.9, r = 0.27;
    const glass = new THREE.MeshStandardMaterial({ color: 0xa9bccb, metalness: 0.15, roughness: 0.05, transparent: true, opacity: 0.3, envMapIntensity: 2, depthWrite: false });
    const shell = new THREE.Mesh(extrude(rrect(W - 0.04, H - 0.04, r), D - 0.08, 0.04), glass);
    const skirt = new THREE.Mesh(extrude(band(W, H, r, -H / 2, -H / 2 + 0.38), D - 0.06, 0.045), coal);
    const roof = new THREE.Mesh(extrude(band(W, H, r, H / 2 - 0.15, H / 2), D - 0.06, 0.045), coal);
    const stripe = new THREE.Mesh(extrude(band(W + 0.02, H + 0.02, r + 0.01, -H / 2 + 0.38, -H / 2 + 0.415), D - 0.04, 0.05), gold);
    const posts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, H - 0.5, 0.06), coal);
      p.position.set(sx * (W / 2 - 0.2), 0.06, sz * (D / 2 + 0.005));
      posts.push(p);
    }
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, H - 0.5, 0.05), coal);
      p.position.set(0.02, 0.06, sz * (D / 2 + 0.01));
      posts.push(p);
    }
    // Inside: two benches face each other, and the cabin is lit.
    const benches = [-1, 1].map((sx) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, D - 0.2), coal); b.position.set(sx * (W / 2 - 0.22), -H / 2 + 0.28, 0); return b; });
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.5, D * 0.5), new THREE.MeshBasicMaterial({ color: 0xffe9c4 }));
    lamp.rotation.x = Math.PI / 2; lamp.position.y = H / 2 - 0.16;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, D - 0.15), K.std({ color: 0x3a2c1a, emissive: 0xffb860, emissiveIntensity: 0.18 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -H / 2 + 0.17;
    const cabin = new THREE.Group();
    cabin.add(skirt, roof, stripe, ...posts, ...benches, lamp, floor, shell);
    cabin.position.y = -HANG;
    for (const m of [skirt, roof, stripe, ...posts]) m.castShadow = true;
    shell.renderOrder = 2;
    body.add(cabin);
    // The hanger: up from the roof and round to the grip, clear of the ropes.
    const top = -HANG + H / 2;
    const hang = new THREE.CatmullRomCurve3([[0, top, 0], [0, top + 0.22, 0], [0, -0.5, -0.3], [0, -0.16, -0.34], [0, 0.03, -0.14], [0, 0.09, 0]].map((p) => new THREE.Vector3(...p)));
    const arm = new THREE.Mesh(new THREE.TubeGeometry(hang, 40, 0.034, 8, false), coal);
    arm.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16), gold);
    collar.position.y = top + 0.04;
    body.add(arm, collar);
    // The grip: a carriage over both ropes on four little wheels.
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.24), coal);
    car.position.y = 0.15;
    grip.add(car);
    for (const sx of [-0.17, 0.17]) for (const sz of [-PAIR, PAIR]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), gold);
      w.rotation.x = Math.PI / 2; w.position.set(sx, 0.075, sz);
      grip.add(w);
    }
  }
  cab.visible = false;
  root.visible = false;

  const G = {
    L, root, cab,
    on: false,              // asked for
    t: 0,                   // seconds since it was asked for (or given up)
    c: 0, cv: 0,            // where the cabin is along the rope (stops), and how fast it goes
    swing: 0, swingV: 0, sway: 0, swayV: 0, head: null, turnRate: 0,
    show: 0,                // 0 folded away … 1 all standing
    grip: [0, 0, 0], tan: [1, 0, 0],
    O: { p: [0, 0, 0], t: [1, 0, 0] },
    M: new THREE.Matrix4(), H: new THREE.Matrix4(), GONE: new THREE.Matrix4().makeScale(0, 0, 0),
    from: 0,                // the station the towers stand up from (where the cabin is when it is asked for)
    lastRise: null,

    /** Asked for (or given up). The cabin starts where the train is. */
    want(on, pos) {
      if (on === this.on) return;
      this.on = on; this.t = 0;
      if (on) { this.c = clamp(pos ?? 0, 0, L.n - 1); this.cv = 0; this.swing = 0.12; this.swingV = 0; this.sway = 0; this.swayV = 0; this.head = null; this.from = Math.round(this.c); }
    },
    /** The ride opens again: all of it folded away. */
    reset() { this.on = false; this.t = 9; this.show = 0; root.visible = false; cab.visible = false; this.lastRise = null; },

    /** How far tower i has stood up (0 lying flat … 1 standing, with a little give at the top). */
    rise(i) {
      const n = L.n;
      if (this.on) {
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
      this.t += dt;
      const n = L.n;
      if (!this.on && this.t > 2.4) { if (root.visible) { root.visible = false; cab.visible = false; } return; }
      root.visible = true;
      // The towers stand up off the slope (hinged at the foot, falling outwards when they lie down).
      let all = 1, key = '';
      const rs = [];
      for (let i = 0; i < n; i++) { const r = this.rise(i); rs.push(r); all = Math.min(all, r); key += r.toFixed(3) + ','; }
      if (key !== this.lastRise) {
        this.lastRise = key;
        const tilt = new THREE.Matrix4();
        local.forEach((m, k) => {
          const i = owner[k], r = rs[i];
          if (r <= 0.002) { members.setMatrixAt(k, this.GONE); return; }
          tilt.makeRotationX((1 - r) * (Math.PI / 2));
          members.setMatrixAt(k, this.M.multiplyMatrices(place[i], tilt).multiply(m));
        });
        members.instanceMatrix.needsUpdate = true;
        sheaveLocal.forEach((m, k) => {
          const i = sheaveOwner[k], r = rs[i];
          if (r <= 0.002) { sheaves.setMatrixAt(k, this.GONE); return; }
          tilt.makeRotationX((1 - r) * (Math.PI / 2));
          sheaves.setMatrixAt(k, this.M.multiplyMatrices(place[i], tilt).multiply(m));
        });
        sheaves.instanceMatrix.needsUpdate = true;
      }
      // The ropes run out once the towers are up (and in again first, going).
      const run = this.on ? smooth(0, 0.9, this.t - UP * 0.8 - STAGGER * 2) : 1 - smooth(0, 0.5, this.t);
      for (const m of ropes) { const full = m.userData.full, per = 5 * 6, c = Math.floor((full / per) * run) * per; m.geometry.setDrawRange(0, c); m.visible = c > 0; }
      this.show = this.on ? Math.min(all, run) : run;

      // The cabin: it goes where the train goes, on a spring, and swings from its grip as it starts and stops.
      const want = clamp(st.pos ?? 0, 0, n - 1);
      const k = 3.2, prevV = this.cv;
      this.cv += (k * k * (want - this.c) - 2 * k * this.cv) * dt;
      this.c = clamp(this.c + this.cv * dt, 0, n - 1);
      const o = along(L, this.c, this.O);
      const drop = this.on ? smooth(0, 1, (1 - smooth(UP * 0.8, UP * 0.8 + 0.9, this.t))) * 2.4 : 0;
      const shrink = this.on ? smooth(UP * 0.6, UP * 0.6 + 0.5, this.t) : 1 - smooth(0, 0.35, this.t);
      cab.visible = shrink > 0.01;
      this.grip[0] = o.p[0]; this.grip[1] = o.p[1]; this.grip[2] = o.p[2];
      this.tan[0] = o.t[0]; this.tan[1] = o.t[1]; this.tan[2] = o.t[2];
      cab.position.set(o.p[0], o.p[1] + drop, o.p[2]);
      cab.scale.setScalar(Math.max(0.001, shrink));
      const hx = o.t[0], hz = o.t[2], hl = Math.hypot(hx, hz) || 1;
      const yaw = Math.atan2(-hz / hl, hx / hl);
      if (this.head == null) this.head = yaw;
      let dy = yaw - this.head; dy -= Math.round(dy / TAU) * TAU;
      const turn = dy * damp(5, dt);
      this.head += turn;
      this.turnRate = dt > 0 ? turn / dt : 0;
      cab.rotation.set(0, this.head, 0);
      grip.rotation.z = Math.atan2(o.t[1], hl);
      // Along the rope it lags its grip as it speeds up and runs on as it slows; across, it leans out of the bends.
      const span = L.len[Math.min(n - 2, Math.floor(this.c))] || 24;
      const acc = dt > 0 ? ((this.cv - prevV) / dt) * span : 0;
      const w2 = 9.8 / HANG, z = 2 * 0.3 * Math.sqrt(w2);
      // (the world is a model, so the swing is scaled to look right, not to be right)
      this.swingV += (-w2 * this.swing - clamp(acc * 0.3, -1.4, 1.4) / HANG - z * this.swingV) * dt;
      this.swing = clamp(this.swing + this.swingV * dt, -0.3, 0.3);
      const lat = this.cv * span * this.turnRate;
      this.swayV += (-w2 * this.sway + clamp(lat, -4, 4) / HANG - z * this.swayV) * dt;
      this.sway = clamp(this.sway + this.swayV * dt, -0.22, 0.22);
      // (and a breath of wind, always)
      const tt = S.time || 0;
      body.rotation.set(this.sway + 0.012 * Math.sin(tt * 0.9), 0, this.swing + 0.01 * Math.sin(tt * 0.7 + 1));
    },

    /**
     * The lens while the gondola has the ride: over the cabin's roof. At a stop it is high over the cabin and looks
     * down past it onto the page (the cabin in the foreground, the set beyond, the words clear above it); between
     * stops it rides over its shoulder and looks on ahead and down, the mountain going by under it.
     */
    shot(S, st, tall, site) {
      const pos = this.c, near = clamp(Math.round(pos), 0, L.n - 1), off = Math.abs(pos - near);   // (where the cabin is, so the lens never leaves it behind)
      const here = 1 - smooth(0.05, 0.36, off);
      const gp = this.grip, h = this.head ?? 0;
      const tx = Math.cos(h), tz = -Math.sin(h);
      let nx = tz, nz = -tx;
      if (nx * gp[0] + nz * gp[2] < 0) { nx = -nx; nz = -nz; }
      const body = [gp[0], gp[1] - HANG, gp[2]];
      const o = site(near);
      const stop = [o.x - Math.sin(o.psi) * 1.5, o.y + 1.1, o.z - Math.cos(o.psi) * 1.5];
      const t = S.time || 0, bob = 0.25 * Math.sin(t * 0.23);
      // At a stop: high over the cabin, a little behind it and out, looking down past it onto the page.
      const sc = tall ? SHOT.tall : SHOT.wide;
      const Cs = [gp[0] - tx * sc.b + nx * sc.o, gp[1] + sc.u + bob, gp[2] - tz * sc.b + nz * sc.o];
      const As = [lerp(stop[0], body[0], sc.w), lerp(stop[1], body[1], sc.w), lerp(stop[2], body[2], sc.w)];
      // Between stops: over its shoulder, the way it goes and down.
      const Cr = [gp[0] - tx * 3.4 + nx * 1.6, gp[1] + 2.6 + bob, gp[2] - tz * 3.4 + nz * 1.6];
      const Ar = [gp[0] + tx * 7.5 - nx * 1.2, gp[1] - 5.2, gp[2] + tz * 7.5 - nz * 1.2];
      const C = [lerp(Cr[0], Cs[0], here), lerp(Cr[1], Cs[1], here), lerp(Cr[2], Cs[2], here)];
      const Aa = [lerp(Ar[0], As[0], here), lerp(Ar[1], As[1], here), lerp(Ar[2], As[2], here)];
      const dx = C[0] - Aa[0], dyy = C[1] - Aa[1], dz = C[2] - Aa[2], D = Math.hypot(dx, dyy, dz);
      const fov = tall ? 52 : 42;
      const f = {
        at: Aa, az: Math.atan2(dx, dz) * DEG, el: Math.asin(clamp(dyy / D, -1, 1)) * DEG,
        box: [0.01, 2 * D * Math.tan((fov * Math.PI) / 360)],
        shift: tall ? [0, lerp(-0.04, -0.16, here)] : [lerp(0, 0.2, here), -0.02],
        focus: 0, fov, tilt: 0.55, band: lerp(0.3, 0.16, here), env: 0.36, wide: 0.55,
        aim: [lerp(body[0], stop[0], here), lerp(body[1], stop[1], here), lerp(body[2], stop[2], here)], aim2: body, stop: null,
        light: { from: [Aa[0] - 9, Aa[1] + 22, Aa[2] + 13], at: [Aa[0] + 0.6, Aa[1] - 1, Aa[2] - 1.2], angle: 30, power: 300 * 2.6, haze: 0.6 },
        rim: 0.9, fill: 0.4,
      };
      return f;
    },
  };
  return G;
}
