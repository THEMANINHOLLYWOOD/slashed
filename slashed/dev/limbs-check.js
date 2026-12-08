// Whether the paper figure's limbs ever pass through it or through each other (walker.js, "room for the limbs"),
// and how close they come. For a browser that is not on screen: open /?debug=1&mute=1 (any page of the site: it makes
// figures of its own, off the stage), then
//
//   const L = await import('/dev/limbs-check.js?v=' + Date.now());
//   await L.check()                     // { frames, through, min, byType, byScene, fix, intersections, ms }
//   await L.check({ walker: '/dev/old-walker.js' })   // the same, against another copy of walker.js, to compare
//
// The visitor and each of the six of the cast (cast.js) gets a figure and a walker of its own, set down on a bare page,
// and is played through by walker.js itself (its own `move`, `play` and `pose`, stepped 60 times a second):
//   stroll   a walk across the page, and a stop
//   dash     a run with two sharp turns in it, and a stop
//   stand    left standing until it has done both its fidgets, then called away in the middle of the second
//   jumps    a jump standing, a jump running, and a drop from high up that lands hard
//   touch    up to a card, and every way it has of having a go at one (a push, a kick, a leap, its own)
//   climb    out of the cab and down beside the train, a few steps, back up and forward to the controls
//   cab      at the controls as the train pulls away (the whistle), driven, and slowing to a stop
//   sky      in from the sky (`fromSky`): down under its canopy onto the coach roof as the train rolls in, the
//            canopy folded away, off the roof beside the line and up into the cab
// Every frame, from where its parts really are (the joints' world matrices and the meshes' own geometry), it measures
// the room between surfaces, in the set's units (the figure stands 0.39 tall; a hand is 0.027 across):
//   armBody   each arm (a capsule round each of its two bones and a ball for its hand) against the coat, the
//             pelvis, the head and everything worn on the head and the chest; the top fifth of the upper arm is
//             where it is joined on, and is measured apart as `shoulder`
//   armArm    the two arms against each other
//   armLeg    the arms against both legs and feet
//   legLeg    the two legs and feet against each other
//   chute     the canopy (every edge of its gores) and its lines against the coat, pelvis, head and all it wears, in
//             every other frame it is out
//   train     off the train or on its way in and out (`climb`, `sky`): every part of it, what it wears included,
//             against the first coach (its body and roof), the cab's roof, its sides (what is left of each round its
//             window and its doorway) and the coupling between them, as boxes, where the train stands
//   worn      the same, for what it wears alone (every hat, and whatever is on its chest or back): kept apart from
//             `train`, where a foot standing on the coach roof is 0
// Below 0 two parts pass into each other (`through`: how many frames had any such). `fix` is how far the rule in
// walker.js moved an arm (its tip, elbow or swing) to keep it clear: the most, and the most from one frame to the
// next (whether it ever jumps).
//
// Distances are exact near a surface (to the mesh's own triangles) and a lower bound further off. Something worn
// that is not convex (a cog, a band of torus) is taken as its box.

import * as THREE from 'three';
import { PAPER } from '/src/rails.js';
import { CAST, OUT, ELB, SW, NP } from '/src/cast.js';

const TYPES = ['visitor', ...Object.keys(CAST)];
const DT = 1 / 60, FLOOR = 0.011, WALK = 0.42, RUN = 1.15;
const CAP = 0.03;                       // past this, how far exactly does not matter
const RAD = { upper: 0.0105, fore: 0.0095, hand: 0.0135, thigh: 0.0125, shin: 0.011 };
const CONVEX = new Set(['BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'IcosahedronGeometry']);
const FLAT = new Set(['PlaneGeometry', 'CircleGeometry', 'RingGeometry']);

// ---------------------------------------------------------------- pieces: a mesh as planes and triangles

const NM = new THREE.Matrix3();

/** A solid part of the figure, from its mesh: the planes that bound it and its surface's triangles (local). */
function piece(mesh, name) {
  const g = mesh.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingSphere) g.computeBoundingSphere();
  const b = g.boundingBox, L = [], T = [];
  const put = (nx, ny, nz, d) => {
    for (let k = 0; k < L.length; k += 4) if (Math.abs(L[k] - nx) < 1e-5 && Math.abs(L[k + 1] - ny) < 1e-5 && Math.abs(L[k + 2] - nz) < 1e-5 && Math.abs(L[k + 3] - d) < 1e-7) return;
    L.push(nx, ny, nz, d);
  };
  put(1, 0, 0, -b.max.x); put(-1, 0, 0, b.min.x); put(0, 1, 0, -b.max.y); put(0, -1, 0, b.min.y); put(0, 0, 1, -b.max.z); put(0, 0, -1, b.min.z);
  // (An open band, round the coat or the head, is taken as the solid prism it wraps: its box closes the ends.)
  if (CONVEX.has(g.type)) {
    const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < p.count; i++) { cx += p.getX(i); cy += p.getY(i); cz += p.getZ(i); }
    cx /= p.count; cy /= p.count; cz /= p.count;
    for (let t = 0; t < n; t += 3) {
      const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2;
      const ax = p.getX(ia), ay = p.getY(ia), az = p.getZ(ia), bx = p.getX(ib), by = p.getY(ib), bz = p.getZ(ib), qx = p.getX(ic), qy = p.getY(ic), qz = p.getZ(ic);
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-12) continue;
      nx /= l; ny /= l; nz /= l;
      let d = -(nx * ax + ny * ay + nz * az);
      if (nx * cx + ny * cy + nz * cz + d > 0) { nx = -nx; ny = -ny; nz = -nz; d = -d; }
      put(nx, ny, nz, d);
      T.push(ax, ay, az, bx, by, bz, qx, qy, qz);
    }
  } else {
    // Not convex (or open): its box.
    const x = [b.min.x, b.max.x], y = [b.min.y, b.max.y], z = [b.min.z, b.max.z];
    const c = (i) => [x[i & 1], y[(i >> 1) & 1], z[(i >> 2) & 1]];
    for (const [a, bb, cc, dd] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) T.push(...c(a), ...c(bb), ...c(cc), ...c(a), ...c(cc), ...c(dd));
  }
  return { mesh, name, L: Float64Array.from(L), W: new Float64Array(L.length), T: Float64Array.from(T), TW: new Float64Array(T.length), c: [0, 0, 0], r: 0, at: -1, tat: -1 };
}

/** Its planes into the world, as the mesh is now (and its bounding ball). */
function place(P, frame) {
  if (P.at === frame) return;
  P.at = frame;
  const m = P.mesh.matrixWorld, e = m.elements;
  NM.getNormalMatrix(m);
  const n = NM.elements, L = P.L, W = P.W;
  for (let k = 0; k < L.length; k += 4) {
    const a = L[k], b = L[k + 1], c = L[k + 2], d = L[k + 3];
    // A point on the plane, carried; the normal, carried by the normal matrix.
    const px = -d * a, py = -d * b, pz = -d * c;
    const wx = e[0] * px + e[4] * py + e[8] * pz + e[12], wy = e[1] * px + e[5] * py + e[9] * pz + e[13], wz = e[2] * px + e[6] * py + e[10] * pz + e[14];
    let nx = n[0] * a + n[3] * b + n[6] * c, ny = n[1] * a + n[4] * b + n[7] * c, nz = n[2] * a + n[5] * b + n[8] * c;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    W[k] = nx; W[k + 1] = ny; W[k + 2] = nz; W[k + 3] = -(nx * wx + ny * wy + nz * wz);
  }
  const s = P.mesh.geometry.boundingSphere, sc = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
  const x = s.center.x, y = s.center.y, z = s.center.z;
  P.c[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; P.c[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P.c[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  P.r = s.radius * sc;
}
function tris(P, frame) {
  if (P.tat === frame) return;
  P.tat = frame;
  const e = P.mesh.matrixWorld.elements, T = P.T, W = P.TW;
  for (let k = 0; k < T.length; k += 3) {
    const x = T[k], y = T[k + 1], z = T[k + 2];
    W[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
}

/** Squared distance from p to the triangle a b c (Ericson, Real-Time Collision Detection 5.1.5). */
function triD2(px, py, pz, W, o) {
  const ax = W[o], ay = W[o + 1], az = W[o + 2], bx = W[o + 3], by = W[o + 4], bz = W[o + 5], cx = W[o + 6], cy = W[o + 7], cz = W[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let qx, qy, qz;
  if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; }
  else {
    const bpx = px - bx, bpy = py - by, bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { qx = bx; qy = by; qz = bz; }
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); qx = ax + abx * v; qy = ay + aby * v; qz = az + abz * v; }
      else {
        const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
        const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { qx = cx; qy = cy; qz = cz; }
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); qx = ax + acx * w; qy = ay + acy * w; qz = az + acz * w; }
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); qx = bx + (cx - bx) * w; qy = by + (cy - by) * w; qz = bz + (cz - bz) * w; }
            else { const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w; }
          }
        }
      }
    }
  }
  return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
}

/** Signed distance from a point to a piece: inside, how deep; near, exactly how far; further off, at least how far. */
function sd(P, x, y, z, frame) {
  const W = P.W;
  let m = -Infinity;
  for (let k = 0; k < W.length; k += 4) { const v = W[k] * x + W[k + 1] * y + W[k + 2] * z + W[k + 3]; if (v > m) m = v; }
  if (m <= 0 || m > CAP) return m;
  tris(P, frame);
  const T = P.TW;
  let best = Infinity;
  for (let o = 0; o < T.length; o += 9) { const d = triD2(x, y, z, T, o); if (d < best) best = d; }
  return Math.sqrt(best);
}

/** Room between a capsule (a to b, radius r) and a piece. */
function segPiece(P, a, b, r, frame) {
  place(P, frame);
  // Too far to matter: say so without looking closer.
  const far = segPt(a, b, P.c) - P.r - r;
  if (far > CAP) return far;
  const f = (u) => sd(P, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, frame);
  let bu = 0, bv = Infinity;
  for (let i = 0; i <= 8; i++) { const v = f(i / 8); if (v < bv) { bv = v; bu = i / 8; } }
  if (bv - r <= CAP) {
    // The distance to a convex solid along a line is convex: narrow in on its least.
    let lo = Math.max(0, bu - 0.125), hi = Math.min(1, bu + 0.125);
    for (let it = 0; it < 20; it++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (f(m1) < f(m2)) hi = m2; else lo = m1; }
    bv = Math.min(bv, f((lo + hi) / 2));
  }
  return bv - r;
}
function ptPiece(P, p, r, frame) { place(P, frame); const far = Math.hypot(p[0] - P.c[0], p[1] - P.c[1], p[2] - P.c[2]) - P.r - r; return far > CAP ? far : sd(P, p[0], p[1], p[2], frame) - r; }
/** The room between two convex pieces (boxes here): every edge of each against the other. */
function piecePiece(A, B, frame) {
  place(A, frame); place(B, frame);
  if (Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1], A.c[2] - B.c[2]) - A.r - B.r > CAP) return CAP;
  let best = Infinity;
  for (const [X, Y] of [[A, B], [B, A]]) {
    tris(X, frame);
    const T = X.TW;
    for (let o = 0; o < T.length; o += 9) for (const [i, j] of [[0, 3], [3, 6], [6, 0]]) best = Math.min(best, segPiece(Y, [T[o + i], T[o + i + 1], T[o + i + 2]], [T[o + j], T[o + j + 1], T[o + j + 2]], 0, frame));
  }
  return best;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
function segPt(a, b, p) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const t = clamp01(((p[0] - a[0]) * ux + (p[1] - a[1]) * uy + (p[2] - a[2]) * uz) / (ux * ux + uy * uy + uz * uz || 1));
  return Math.hypot(p[0] - a[0] - ux * t, p[1] - a[1] - uy * t, p[2] - a[2] - uz * t);
}
/** Distance between segments p1 q1 and p2 q2 (Ericson 5.1.9). */
function segSeg(p1, q1, p2, q2) {
  const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]], d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]], r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a <= 1e-12 && e <= 1e-12) { s = t = 0; }
  else if (a <= 1e-12) { s = 0; t = clamp01(f / e); }
  else {
    const c = dot(d1, r);
    if (e <= 1e-12) { t = 0; s = clamp01(-c / a); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-14 ? clamp01((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp01(-c / a); } else if (t > 1) { t = 1; s = clamp01((b - c) / a); }
    }
  }
  return Math.hypot(p1[0] + d1[0] * s - p2[0] - d2[0] * t, p1[1] + d1[1] * s - p2[1] - d2[1] * t, p1[2] + d1[2] * s - p2[2] - d2[2] * t);
}

// ---------------------------------------------------------------- a figure, off the ride

function rig(M, type) {
  const K = { owned: [], pops: [], touches: [], reduced: false, paper: () => new THREE.MeshStandardMaterial() };
  const site = { inner: new THREE.Group(), x: 0, y: 0, z: 0, psi: 0 };
  const st = { cars: [new THREE.Group()], site: [site], books: [{ page: 0, zs: -3.4 }], x: 0, vel: 0, drive: null, keys: null };
  const w = M.makeWalker(K, st, PAPER, 7.6, type === 'visitor' ? null : type);
  const F = w.fig;
  // What it is made of. The arms, legs and hands are measured as capsules and balls; what the hands hold is not.
  const skip = new Set();
  F.arms.forEach((A) => A.sh.traverse((o) => skip.add(o)));
  F.legs.forEach((L) => L.hip.traverse((o) => skip.add(o)));
  F.tail.forEach((g) => g.traverse((o) => skip.add(o)));
  // (Glows, flames and steam are light, not card.)
  const solid = (o) => o.isMesh && o.geometry && !FLAT.has(o.geometry.type) && !skip.has(o) && !o.material.isMeshBasicMaterial;
  const body = [];
  const coat = F.chest.children.find((o) => o.isMesh && o.geometry.type === 'CylinderGeometry');
  body.push(piece(coat, 'coat'));
  body.push(piece(F.body.children.find((o) => o.isMesh), 'pelvis'));
  const head = F.head.children.find((o) => o.isMesh && o.geometry.type === 'BoxGeometry');
  body.push(piece(head, 'head'));
  const seen = new Set([coat, head]);
  F.head.traverse((o) => { if (!seen.has(o) && solid(o) && !F.eyes.some((e) => e === o.parent)) { seen.add(o); body.push(piece(o, 'hat ' + o.geometry.type.replace('Geometry', '').toLowerCase())); } });
  F.chest.traverse((o) => { if (!seen.has(o) && solid(o)) { seen.add(o); let p = o, under = 'chest'; while (p && p !== F.chest) { if (p === F.head) under = 'head'; p = p.parent; } if (under === 'chest') body.push(piece(o, 'worn ' + o.geometry.type.replace('Geometry', '').toLowerCase())); } });
  const feet = F.legs.map((L) => piece(L.ankle.children.find((o) => o.isMesh), 'foot'));
  return { w, st, F, body, feet, type, raw: new Float32Array(NP), frame: 0 };
}

/** Set it down on the page at (x, z), standing, everything it was doing forgotten. */
function out(w, x, z) {
  w.seat();
  w.standOn(0);
  Object.assign(w, {
    mode: 'out', x, z, y: FLOOR, floor: FLOOR, yaw: 0, v: 0, vy: 0, vx: 0, vz: 0, air: false, crouch: 0, landT: 9, landK: 0,
    amt: 0, runK: 0, airK: 0, actK: 0, ck: 0, fidK: 0, fid: null, fidLast: null, fidN: 0, still: 0, watch: null, gaze: null,
    acc: 0, vPrev: 0, turnE: 0, turnS: 0, yawRate: 0, yawPrev: 0, phase: 0,
  });
  w.sway = { x: 0, v: 0 }; w.look = { y: 0, z: 0 };
}

// ---------------------------------------------------------------- what it is put through (one yield a frame)

function* frames(n) { for (let i = 0; i < n; i++) yield; }
function* until(ok, secs) { for (let i = 0; i < secs * 60 && !ok(); i++) yield; }
const stopped = (w) => () => !w.path && w.v < 0.01 && !w.air && w.crouch <= 0;
const landed = (w, after = 0.4) => () => !w.air && w.crouch <= 0 && w.landT > after;

const SCENES = {
  *stroll(w) { out(w, -0.6, -1.2); yield* frames(20); w.goTo(0.8, -1.7, false); yield* until(stopped(w), 8); yield* frames(60); },
  *dash(w) {
    out(w, -1.2, -1.0); yield* frames(10);
    w.goTo(0, -2.0, true); w.path = [{ x: 0, z: -2.0 }, { x: 1.2, z: -1.0 }, { x: 0.3, z: -0.6 }];
    yield* until(stopped(w), 9); yield* frames(60);
  },
  *stand(w) {
    out(w, 0, -1.2);
    const L = w.cast ? w.cast.fidgets.length : 0;
    if (L) yield* until(() => w.fidN >= L && w.fid && w.fid.t > w.fid.f.dur * 0.5, 20);
    else yield* frames(240);
    w.goTo(0.7, -1.6, false); yield* until(stopped(w), 8); yield* frames(40);
  },
  *jumps(w) {
    out(w, -1.0, -1.2); yield* frames(20);
    w.jump(); yield* until(landed(w), 3);
    w.goTo(1.4, -1.2, true); yield* frames(50); w.jump(); yield* until(landed(w, 0.1), 3);
    yield* until(stopped(w), 6); yield* frames(20);
    w.y = 0.42; w.air = true; w.vy = 0; yield* until(landed(w, 0.6), 3);
  },
  *touch(w) {
    out(w, 0, -1.2); yield* frames(20);
    const kinds = [...(w.cast && w.cast.sig ? ['sig'] : []), 'push', 'kick', 'leap'];
    for (let i = 0; i < kinds.length; i++) {
      const c = { at: [w.x + 0.2, 0.12, w.z - 0.32], key: 'card' + i, goes: 0 };
      w.use(c, w.st.books[0]);
      const A = w.act;
      A.kind = kinds[i]; A.end = A.kind === 'sig' ? w.cast.sig.end : A.kind === 'leap' ? 0.62 : 0.72;
      yield* until(() => !w.act && !w.air, 6);
      yield* frames(45);
    }
  },
  *climb(w) {
    w.seat(); w.st.x = 0;
    w.alight(0);
    yield* until(() => w.mode === 'out' && stopped(w)(), 8);
    yield* frames(30);
    w.board();
    yield* until(() => w.mode === 'cab', 10);
    yield* frames(30);
  },
  *sky(w) {
    const st = w.st;
    st.x = -10.4; st.vel = 0; st.key = 'open';
    w.fromSky(st);
    // (The train rolls in as journey.js brings it in from the sky: 4.4 s, eased, and the ride's own lag behind that.)
    let pos = -0.4, T = 0;
    while (w.mode !== 'cab' && T < 16) {
      const p = Math.min(1, T / 4.4), goal = -0.4 + 0.4 * (0.5 - 0.5 * Math.cos(Math.PI * p));
      pos += (goal - pos) * (1 - Math.exp(-7 * DT));
      st.vel = (pos * 26 - st.x) / DT; st.x = pos * 26;
      T += DT;
      yield;
    }
    st.vel = 0;
    yield* frames(30);
  },
  *cab(w) {
    w.seat(); const st = w.st; st.vel = 0; st.drive = null;
    yield* frames(40);
    for (let i = 0; i < 180; i++) { st.vel = 2.5 * (i / 180) ** 2; yield; }
    st.drive = { hold: true }; yield* frames(90);
    st.drive = { hold: false }; yield* frames(60);
    st.drive = null;
    for (let i = 0; i < 120; i++) { st.vel = 2.5 * (1 - i / 120) ** 2; yield; }
    st.vel = 0; yield* frames(40);
  },
};

// ---------------------------------------------------------------- measuring a frame

const pos = (o) => { const e = o.matrixWorld.elements; return [e[12], e[13], e[14]]; };
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

function measure(R, note) {
  const F = R.F, f = ++R.frame;
  F.root.updateMatrixWorld(true);
  const arms = F.arms.map((A) => { const s = pos(A.sh), e = pos(A.el), h = pos(A.hand); return { s, s2: mix(s, e, 0.2), e, h }; });
  const legs = F.legs.map((L) => ({ h: pos(L.hip), k: pos(L.knee), a: pos(L.ankle) }));
  for (let j = 0; j < 2; j++) {
    const A = arms[j];
    for (const P of R.body) {
      note('armBody', segPiece(P, A.s2, A.e, RAD.upper, f), P.name, j);
      note('armBody', segPiece(P, A.e, A.h, RAD.fore, f), P.name, j);
      note('armBody', ptPiece(P, A.h, RAD.hand, f), P.name + ' (hand)', j);
      note('shoulder', segPiece(P, A.s, A.s2, RAD.upper, f), P.name, j);
    }
  }
  const segs = (A) => [[A.s, A.e, RAD.upper, 'upper arm'], [A.e, A.h, RAD.fore, 'forearm'], [A.h, A.h, RAD.hand, 'hand']];
  const lsegs = (L) => [[L.h, L.k, RAD.thigh, 'thigh'], [L.k, L.a, RAD.shin, 'shin']];
  for (const a of segs(arms[0])) for (const b of segs(arms[1])) note('armArm', segSeg(a[0], a[1], b[0], b[1]) - a[2] - b[2], a[3] + ' / ' + b[3]);
  for (let j = 0; j < 2; j++) for (const a of segs(arms[j])) {
    for (const L of legs) for (const b of lsegs(L)) note('armLeg', segSeg(a[0], a[1], b[0], b[1]) - a[2] - b[2], a[3] + ' / ' + b[3], j);
    for (const P of R.feet) note('armLeg', segPiece(P, a[0], a[1], a[2], f), a[3] + ' / foot', j);
  }
  for (const a of lsegs(legs[0])) for (const b of lsegs(legs[1])) note('legLeg', segSeg(a[0], a[1], b[0], b[1]) - a[2] - b[2], a[3] + ' / ' + b[3]);
  for (let j = 0; j < 2; j++) for (const b of lsegs(legs[1 - j])) note('legLeg', segPiece(R.feet[j], b[0], b[1], b[2], f), 'foot / ' + b[3]);
  note('legLeg', piecePiece(R.feet[0], R.feet[1], f), 'foot / foot');
  // The train, while it is not at the controls (in the stop's terms, where the train stands: `st.x`).
  if (R.w.mode !== 'cab' && R.w.i === 0) {
    const tx = R.st.x;
    // (Each of the cab's sides is what is left of it round its window and the doorway at its back, walker.js `fitCab`:
    // over them both, ahead of the window, and under it ahead of the doorway.)
    const B = [[tx - 0.55, tx + 0.4, 0.12, 0.48, -0.19, 0.19, 'coach'], [tx - 0.575, tx + 0.425, 0.48, 0.508, -0.24, 0.24, 'coach roof'],
      [tx + 0.46, tx + 0.98, 0.64, 0.668, -0.24, 0.24, 'cab roof'], [tx + 0.4, tx + 0.5, 0.135, 0.165, -0.03, 0.03, 'coupling']];
    for (const [z0, z1] of [[0.186, 0.19], [-0.19, -0.186]]) {
      B.push([tx + 0.51, tx + 0.93, 0.5672, 0.64, z0, z1, 'cab side (over the doorway)'], [tx + 0.846, tx + 0.93, 0.12, 0.5672, z0, z1, 'cab side (ahead of the window)'],
        [tx + 0.6444, tx + 0.846, 0.12, 0.4112, z0, z1, 'cab side (under the window)']);
    }
    const box = (p, b) => {
      const dx = Math.max(b[0] - p[0], p[0] - b[1]), dy = Math.max(b[2] - p[1], p[1] - b[3]), dz = Math.max(b[4] - p[2], p[2] - b[5]);
      return dx > 0 || dy > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) : Math.max(dx, dy, dz);
    };
    const pts = (P, what, cls) => { tris(P, f); const W = P.TW; for (let k = 0; k < W.length; k += 3) for (const b of B) note(cls, box([W[k], W[k + 1], W[k + 2]], b), what + ' / ' + b[6]); };
    // (What it wears, on its head and on its chest, is kept apart as `worn`: a hat's brim and a pack are what stand
    // furthest out from it.)
    for (const P of R.body) pts(P, P.name, /^(hat|worn) /.test(P.name) ? 'worn' : 'train');
    // (A foot on the coach roof stands on it: a few thousandths into it as it rolls off its heel or toe is standing.)
    for (const P of R.feet) { tris(P, f); const W = P.TW; for (let k = 0; k < W.length; k += 3) for (const b of B) { const v = box([W[k], W[k + 1], W[k + 2]], b); note('train', b[6] === 'coach roof' && v > -0.006 ? Math.max(v, 0) : v, 'foot / ' + b[6]); } }
    const cap = (a, b, r, what) => { for (let u = 0; u <= 1.0001; u += 0.2) { const p = mix(a, b, u); for (const bx of B) note('train', box(p, bx) - r, what + ' / ' + bx[6]); } };
    for (let j = 0; j < 2; j++) { const A = arms[j]; cap(A.s, A.e, RAD.upper, 'upper arm'); cap(A.e, A.h, RAD.fore, 'forearm'); cap(A.h, A.h, RAD.hand, 'hand'); }
    for (const L of legs) { cap(L.h, L.k, RAD.thigh, 'thigh'); cap(L.k, L.a, RAD.shin, 'shin'); }
  }
  // The canopy and its lines, while it is out (every other frame: it is a few hundred edges).
  const C = R.w.chute;
  if (C && C.g.visible && f % 2 === 0) {
    const mesh = C.dome.children[0], A = mesh.geometry.attributes.position, M = mesh.matrixWorld, v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const at = (x) => [x.x, x.y, x.z];
    for (let i = 0; i < A.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(A, i + k).applyMatrix4(M);
      for (const P of R.body) for (let k = 0; k < 3; k++) note('chute', segPiece(P, at(v[k]), at(v[(k + 1) % 3]), 0, f), P.name + ' / canopy');
    }
    if (C.lines.visible) {
      const L = C.lp, W = R.F.root.matrixWorld, a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let i = 0; i < L.length; i += 6) {
        a.set(L[i], L[i + 1], L[i + 2]).applyMatrix4(W); b.set(L[i + 3], L[i + 4], L[i + 5]).applyMatrix4(W);
        for (const P of R.body) note('chute', segPiece(P, at(a), at(b), 0, f), P.name + ' / line');
      }
    }
  }
}

// ---------------------------------------------------------------- the run

/**
 * One figure put through one scene until `when` (seconds into it, or `(w, t) => true`) and left there, for a picture:
 * its rig ({ w, F, … }); `F.root` is the figure.
 */
export async function stage(type, scene, when, walker = '/src/walker.js') {
  const M = await import(walker + (walker.includes('?') ? '&' : '?') + 'v=' + Date.now());
  const R = rig(M, type), w = R.w;
  let t = 0;
  for (const _ of SCENES[scene](w)) {
    void _;
    if (w.sky) w.skyStep(R.st, DT);
    if (w.mode !== 'cab' && w.mode !== 'sky') w.move(null, R.st, DT);
    w.pose(R.st, DT, t);
    t += DT;
    if (typeof when === 'function' ? when(w, t) : t >= when) break;
  }
  return R;
}

const yieldNow = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });

export async function check({ walker = '/src/walker.js', types = TYPES, scenes = Object.keys(SCENES), trace = null } = {}) {
  const t0 = performance.now();
  const M = await import(walker + (walker.includes('?') ? '&' : '?') + 'v=' + Date.now());
  const CLS = ['armBody', 'armArm', 'armLeg', 'legLeg', 'shoulder', 'chute', 'train', 'worn'];
  const min = {}, byType = {}, byScene = {}, worst = [];
  for (const c of CLS) min[c] = { v: Infinity };
  const fix = { most: 0, step: 0, at: null };
  let frames = 0, through = 0;
  for (const type of types) {
    const R = rig(M, type), w = R.w, st = R.st;
    // The pose as asked for, before walker.js holds it to its rule (to see how much the rule changes it).
    w.apply = function (P, t) { R.raw.set(P); M.posed(this.fig, P, t); };
    byType[type] = {};
    let t = 0;
    for (const scene of scenes) {
      byScene[scene] = byScene[scene] || {};
      const prev = [NaN, NaN, NaN, NaN, NaN, NaN];   // (a scene starts where it starts: no step into its first frame)
      let hit = false;
      const note = (cls, v, what, j) => {
        if (v < 0) hit = true;
        if (!(v < (min[cls].v))) { /* not the least yet */ } else min[cls] = { v: +v.toFixed(4), type, scene, t: +t.toFixed(2), what, arm: j };
        if (!(v >= (byType[type][cls] ?? Infinity))) byType[type][cls] = v;
        if (!(v >= (byScene[scene][cls] ?? Infinity))) byScene[scene][cls] = v;
        if (v < 0) worst.push({ cls, v: +v.toFixed(4), type, scene, t: +t.toFixed(2), what, arm: j });
      };
      for (const _ of SCENES[scene](w)) {
        void _;
        if (w.sky) w.skyStep(st, DT);
        if (w.mode !== 'cab' && w.mode !== 'sky') w.move(null, st, DT);
        w.pose(st, DT, t);
        t += DT; frames++;
        for (let j = 0; j < 2; j++) for (const [n, q] of [[0, OUT], [1, ELB], [2, SW]]) {
          const d = w.P[q + j] - R.raw[q + j], i = j * 3 + n;
          fix.most = Math.max(fix.most, Math.abs(d));
          if (Math.abs(d - prev[i]) > fix.step) { fix.step = Math.abs(d - prev[i]); fix.at = { type, scene, t: +t.toFixed(2), arm: j, joint: ['out', 'elbow', 'swing'][n], from: +prev[i].toFixed(3), to: +d.toFixed(3) }; }
          prev[i] = d;
        }
        hit = false;
        measure(R, note);
        if (hit) through++;
        // (`trace: { type, scene, from, to }`: every joint of the arms, as asked and as held, frame by frame.)
        if (trace && trace.type === type && trace.scene === scene && t >= trace.from && t <= trace.to) {
          (trace.rows = trace.rows || []).push([+t.toFixed(3), ...[15, 16, 17, 18, 19, 20].map((k) => +R.raw[k].toFixed(3)), ...[15, 16, 17, 18, 19, 20].map((k) => +w.P[k].toFixed(3))]);
        }
      }
      await yieldNow();
    }
    for (const g of R.F.geos) g.dispose();
    for (const m of R.F.mats) m.dispose();
    for (const x of R.w.K.owned) if (x.dispose) x.dispose();
  }
  const r4 = (o) => { for (const k in o) if (typeof o[k] === 'number') o[k] = +o[k].toFixed(4); else if (o[k] && typeof o[k] === 'object') r4(o[k]); return o; };
  worst.sort((a, b) => a.v - b.v);
  const hits = {};
  for (const x of worst) { const k = `${x.cls} ${x.type} ${x.scene} ${x.what}`; if (!hits[k] || hits[k].v > x.v) hits[k] = { ...x, frames: (hits[k] ? hits[k].frames : 0) + 1 }; else hits[k].frames++; }
  return { walker, frames, through, ms: Math.round(performance.now() - t0), min, byType: r4(byType), byScene: r4(byScene), fix: r4(fix), intersections: Object.values(hits).sort((a, b) => a.v - b.v).slice(0, 40) };
}
