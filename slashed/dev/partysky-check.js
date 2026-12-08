// Walks what src/partysky.js throws into the air over a party's row and reports anything that would meet. In a browser
// on the site (any page; it only needs three.js from the page's import map):
//
//   const k = await import('/dev/partysky-check.js'); k.check()
//   k.check(await import('/src/partysky.js?v=' + Date.now()))    // the file as it is now, without reloading the page
//
// Minted (stack): for piles of 1 to 10 and rows of 2 to 6, every sheet of a column and its player's card, boxed exactly
// (card size, thickness), through the whole deal a 240th of a second at a time, the card turned any way about its
// upright (a slash can knock it round) and at the low end of its breathing. `gap` is the least room found between any
// two of them (above 0: none meet); `across` the least room left inside the column (0.88·s; above 0: none leaves it).
// Money moved (rise): every point of every player's file of coins. `col` and `up`: the least room inside its own column
// and over its own card while within 0.9·s of the row (above 0); `apart`: the closest two players' files come, across
// and in depth (above 0.17, a coin across).

import * as THREE from 'three';
import * as SKY from '/src/partysky.js';

const CW = 85.6 / 53.98 / 2, CH = 0.5, CT = 0.765 / 53.98 / 2;   // a card's half width, height and thickness
const m = new THREE.Matrix4();

function box(cx, cy, cz, q, sc) {
  const e = m.makeRotationFromQuaternion(q).elements;
  return { c: [cx, cy, cz], a: [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]], h: [CW * sc, CH * sc, CT * sc] };
}
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
/** The most two boxes are apart along any of the 15 axes that decide it: above 0, they do not meet. */
function gap(A, B) {
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
  const axes = [...A.a, ...B.a];
  for (const u of A.a) for (const v of B.a) { const w = cross(u, v), l = Math.hypot(...w); if (l > 1e-6) axes.push(w.map((k) => k / l)); }
  let best = -Infinity;
  for (const L of axes) {
    const ra = A.h[0] * Math.abs(dot(A.a[0], L)) + A.h[1] * Math.abs(dot(A.a[1], L)) + A.h[2] * Math.abs(dot(A.a[2], L));
    const rb = B.h[0] * Math.abs(dot(B.a[0], L)) + B.h[1] * Math.abs(dot(B.a[1], L)) + B.h[2] * Math.abs(dot(B.a[2], L));
    best = Math.max(best, Math.abs(dot(d, L)) - ra - rb);
  }
  return best;
}
const wide = (B) => B.h[0] * Math.abs(B.a[0][0]) + B.h[1] * Math.abs(B.a[1][0]) + B.h[2] * Math.abs(B.a[2][0]) + Math.abs(B.c[0]);

/** `M`: the module to walk (pass a fresh `import('/src/partysky.js?v=…')` to check an edit without reloading). */
export function check(M = SKY) {
  const { sheetPose, liftFor, home, SLOT, ribbon, along } = M;
  const out = { gap: Infinity, gapAt: null, across: Infinity };
  const o = { y: 0, z: 0, sc: 0, p: 0, f: 0, q: new THREE.Quaternion() };
  const qc = new THREE.Quaternion(), qt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.06);
  const AY = new THREE.Vector3(0, 1, 0), dt = 1 / 240;
  for (const s of [1, 0.86, 0.72]) {
    const foot = 0.55 - 0.5 * s - 0.03;
    for (let N = 1; N <= 10; N++) {
      let hc = 0;
      for (let tau = 0; tau < home(N) + 1; tau += dt) {
        hc += (liftFor(N, tau) - hc) * (1 - Math.exp(-14 * dt));
        const sh = [];
        for (let j = 0; j < N; j++) {
          sheetPose(o, j, N, tau, s, foot + (j + 0.5) * SLOT);
          if (o.sc > 0.01) sh.push([box(0, o.y, o.z, o.q, o.sc), j]);
        }
        for (const [B] of sh) out.across = Math.min(out.across, 0.88 * s - wide(B));
        for (let a = 0; a < sh.length; a++) for (let b = a + 1; b < sh.length; b++) {
          const g = gap(sh[a][0], sh[b][0]);
          if (g < out.gap) { out.gap = g; out.gapAt = { s, N, tau: +tau.toFixed(3), between: `sheets ${sh[a][1]} and ${sh[b][1]}` }; }
        }
        const cy = 0.55 + hc * (SLOT * 10) / 10 - 0.03;                  // the podium: 0.55 + h·1.6, h = hc / 10; breathing low
        for (const yaw of [0, 0.25, 0.8, 1.571, 2.4]) {
          const C = box(0, cy, 0, qc.setFromAxisAngle(AY, yaw).multiply(qt), s);
          for (const [B, j] of sh) {
            const g = gap(C, B);
            if (g < out.gap) { out.gap = g; out.gapAt = { s, N, tau: +tau.toFixed(3), between: `card (turned ${yaw}) and sheet ${j}` }; }
          }
        }
      }
    }
  }
  // Money moved.
  const R = 0.085, rib = { col: Infinity, up: Infinity, apart: Infinity };
  for (const n of [2, 3, 4, 5, 6]) {
    const s = n > 4 ? 0.72 : n > 3 ? 0.86 : 1, files = [];
    for (let i = 0; i < n; i++) {
      const L = ribbon(n, i, s), x0 = (i - (n - 1) / 2) * 1.8 * s, pts = [];
      for (let d = 0; d <= L; d += 0.02) {
        const p = along(d);
        if (p.z > -0.9 * s - R) { rib.col = Math.min(rib.col, 0.88 * s - Math.abs(p.x) - R); rib.up = Math.min(rib.up, p.y + 0.1 - R); }
        pts.push([x0 + p.x, p.z]);
      }
      files.push(pts);
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (const p of files[a]) for (const q of files[b]) rib.apart = Math.min(rib.apart, Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  const r = (v) => +v.toFixed(3);
  return { minted: { gap: r(out.gap), at: out.gapAt, across: r(out.across) }, money: { col: r(rib.col), up: r(rib.up), apart: r(rib.apart) } };
}
