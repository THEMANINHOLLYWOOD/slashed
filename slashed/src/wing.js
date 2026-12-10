// Wrapped — the paraglider's wing, folded from paper.
//
// One wing for both places it flies: out of the plane in Spatial (flight.js: the jump, the fall, and the wing opening
// over the pilot) and down onto the train in Story (walker.js: the glide in and the swing through the cab's doorway).
// The two are either side of one cut, so they have to be the same wing: change its shape here and both change.
//
// It knows nothing of either scene: whoever builds one hands it the two sheets its cells are cut from and the line
// its creases are drawn with, and draws its lines each frame from where the harness and the hands are (`wingLines`).

import * as THREE from 'three';
import { GOLD } from './gold.js';

// An arch of `n` cells, each from rib to rib of an aerofoil 0.3 long, round an arc of radius `R` and `A` either way
// of the top (so its lines are all as long, down to a harness at the arc's middle); it hangs `SK` over the feet of
// whoever flies it, as a pendulum does.
export const WING = { R: 0.75, A: 0.72, n: 14, SK: 0.93 };
// Its two sheets: the paper world's own white (rails.js PAPER.cream), and gold. (The page's gold, written out: the
// paper palette's `gold` is a silver now.)
export const WING_SHEETS = ['#e4e7ee', GOLD];
// The aerofoil, from its nose over the top to its tail and back under, in the wing's terms (forward, up).
const FOIL = [[0.12, 0], [0.104, 0.021], [0.058, 0.039], [-0.012, 0.046], [-0.092, 0.035], [-0.18, 0.004], [-0.092, -0.004], [0, -0.009], [0.078, -0.011]];

const V = new THREE.Vector3();

/**
 * The wing: an arch of cells, sheet `a` and sheet `b` by turns (two materials, drawn on both faces), each an aerofoil
 * from rib to rib whose top swells a little between them as a ram-air wing's does, narrowing and swept back a little
 * to the tips, with a crease (`crease`, a line material) along every fold. Its lines (`line`, their colour): from four
 * places along each half of its underside, two deep, down to the harness on that side, and a brake line from the outer
 * half of each side's tail to that hand. In its own terms its nose is +x and the top of the arch is at the origin.
 * `owned`, if given, collects what it made, to be let go of later.
 *
 * Returns { g, w, lines, lp, tops }: the group to place, the wing itself inside it (moved and scaled as it opens,
 * breathes and is put away), and its lines, drawn again each frame by `wingLines`.
 */
export function buildWing({ a, b, crease, line = 0x8a8f9a, owned = null }) {
  const g = new THREE.Group();
  g.name = 'wing';
  const { R, A, n } = WING, N = FOIL.length;
  // A point of the aerofoil `i` at angle `q` round the arch (`puff`: how much its top swells there).
  const at = (q, i, puff) => {
    const e = Math.abs(q) / A, cs = 1 - 0.38 * e * e, [ax, ay] = FOIL[i], r = R + (ay > 0 ? ay * puff : ay) * cs;
    return [ax * cs - 0.05 * e * e, r * Math.cos(q) - R, r * Math.sin(q)];
  };
  const tri = [[], []], uvs = [[], []];
  for (let j = 0; j < n; j++) {
    const q0 = -A + (2 * A * j) / n, q1 = q0 + (2 * A) / n, rows = [[q0, 1], [(q0 + q1) / 2, 1.28], [q1, 1]], T = tri[j % 2], U = uvs[j % 2];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < N; i++) {
        const p0 = at(rows[r][0], i, rows[r][1]), p1 = at(rows[r][0], (i + 1) % N, rows[r][1]);
        const p2 = at(rows[r + 1][0], (i + 1) % N, rows[r + 1][1]), p3 = at(rows[r + 1][0], i, rows[r + 1][1]);
        T.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
        const u0 = (j + r / 2) / n, u1 = (j + (r + 1) / 2) / n, v0 = i / N, v1 = (i + 1) / N;
        U.push(u0, v0, u0, v1, u1, v1, u0, v0, u1, v1, u1, v0);
      }
    }
    // (The tips closed, each with a rib of card.)
    if (j === 0 || j === n - 1) {
      const q = j ? q1 : q0, o = [0, 0, 0];
      for (let i = 0; i < N; i++) { const p = at(q, i, 1); o[0] += p[0] / N; o[1] += p[1] / N; o[2] += p[2] / N; }
      for (let i = 0; i < N; i++) { T.push(...o, ...at(q, i, 1), ...at(q, (i + 1) % N, 1)); U.push(0.5, 0.5, 0, 0, 1, 0); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...tri[0], ...tri[1]], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([...uvs[0], ...uvs[1]], 2));
  geo.computeVertexNormals();
  geo.addGroup(0, tri[0].length / 3, 0);
  geo.addGroup(tri[0].length / 3, tri[1].length / 3, 1);
  const w = new THREE.Mesh(geo, [a, b]);
  w.castShadow = w.receiveShadow = true;
  const edges = new THREE.EdgesGeometry(geo, 14);
  w.add(new THREE.LineSegments(edges, crease));
  g.add(w);
  // Where the lines meet the wing, in its own terms: along the underside (side by side, nose and back), and the tail.
  const under = (f, x) => { const q = f * A, e = Math.abs(f), cs = 1 - 0.38 * e * e; return [x * cs - 0.05 * e * e, (R - 0.009) * Math.cos(q) - R, (R - 0.009) * Math.sin(q)]; };
  const tops = [];
  for (const f of [0.12, 0.37, 0.62, 0.88]) for (const s of [1, -1]) for (const x of [0.07, -0.07]) tops.push({ p: under(f * s, x), side: s, hand: false });
  for (const f of [0.55, 0.85]) for (const s of [1, -1]) tops.push({ p: under(f * s, -0.175), side: s, hand: true });
  const lp = new Float32Array(tops.length * 6), lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const lm = new THREE.LineBasicMaterial({ color: line, transparent: true, opacity: 0.85 });
  const lines = new THREE.LineSegments(lg, lm);
  lines.frustumCulled = false;
  g.add(lines);
  if (owned) owned.push(geo, edges, lg, lm);
  g.visible = false;
  return { g, w, lines, lp, tops };
}

/**
 * The lines, as they are now: from where each meets the wing (wherever `c.w` has been put, in the group's terms) down
 * to the harness (`hx`, `hy`, and `hz` to either side of the middle), and the brake lines to the two hands (`hands`:
 * two points in the group's terms, the +z side's first; without them the brakes go to the harness too).
 */
export function wingLines(c, hx, hy, hz, hands = null) {
  const lp = c.lp, w = c.w;
  w.updateMatrix();
  for (let i = 0; i < c.tops.length; i++) {
    const a = c.tops[i], o = i * 6;
    V.fromArray(a.p).applyMatrix4(w.matrix);
    lp[o] = V.x; lp[o + 1] = V.y; lp[o + 2] = V.z;
    if (a.hand && hands) { const h = hands[a.side > 0 ? 0 : 1]; lp[o + 3] = h.x; lp[o + 4] = h.y + 0.012; lp[o + 5] = h.z; }
    else { lp[o + 3] = hx; lp[o + 4] = hy; lp[o + 5] = a.side * hz; }
  }
  c.lines.geometry.attributes.position.needsUpdate = true;
}
