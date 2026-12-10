// Wrapped — the ground of Story's whole mountain, made to be walked on (walker.js) and rolled on (marbles.js).
//
// Out of the train the visitor is not kept to its stop's page: it can run off the page, up and down the stacks of
// cards the mountain is built of, along the line's deck from one stop to the next, and onto the train's roof. All of
// that is answered here, from what rails.js already built, so it can never disagree with what is drawn:
//   • the stacks: each stands in a cell of its own, its top a whole number of cards up (`hill.topAt`). The seams
//     between them (0.04) are too narrow to fall into, so a point stands on the highest stack within a foot of it;
//   • the line's deck between two terraces: a slab DECK either side of the line, its top the formation (with the
//     ballast on it) and its underside the girder's. It is walked on from above, and walked under from below (it is
//     carried high over the cards on its piers);
//   • the ground sheet round the mountain's foot, at 0.
//
// All of it in the world's terms (K.root): `top(x, z)` is the highest anything stands at a point (what a ball or a
// tap lands on), and `probe(x, z, y, tall)` is what a figure with its feet at y, `tall` high, finds there: the floor
// it can stand on (the highest surface no more than STEP above its feet) and whether something is in its way (a
// stack's side taller than that, or the deck's side at the height of its body).
//
// Made by rails.js (`st.ground`, from its own RAILKIT); walker.js and marbles.js ask for it only through that, and
// without it the figure keeps to its page as before.

export const STEP = 0.075;               // what a foot steps up without a jump (five cards)
const FOOT = 0.028;                       // the stacks are sounded this far round a point (bridges a seam)
const CELL = 1.0;                         // the line is found through a grid of its samples, this size
const DS = 0.2;                           // …taken this often along it
const BALLAST = 0.02;                     // the bank of stone on the formation, under the sleepers
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function terrain(st, R) {
  const { DECK, formAt, deckAt } = R;
  const hill = st.hill, path = st.path, n = st.n;
  if (!hill || !path) return null;
  // The line's samples, binned by where they fall.
  const S = [], X = [], Y = [], Z = [], A = [], bins = new Map(), o = {};
  for (let s = path.s0; s <= path.s1; s += DS) {
    path.at(s, o);
    const k = S.length;
    S.push(s); X.push(o.x); Y.push(o.y); Z.push(o.z); A.push(o.psi);
    const key = Math.floor(o.x / CELL) + ',' + Math.floor(o.z / CELL);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(k);
  }
  /** The nearest point of the line to (x, z) within a cell or so: its sample, how far across (towards the viewer of
   *  its stop, +), and how far along from the sample. Or null. */
  const NL = { k: -1, lz: 0, s: 0 };
  const near = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = Infinity, bk = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const L = bins.get(cx + a + ',' + (cz + b));
      if (!L) continue;
      for (const k of L) { const dx = x - X[k], dz = z - Z[k], d = dx * dx + dz * dz; if (d < best) { best = d; bk = k; } }
    }
    if (bk < 0) return null;
    const c = Math.cos(A[bk]), s = Math.sin(A[bk]), dx = x - X[bk], dz = z - Z[bk];
    NL.k = bk; NL.s = S[bk] + (dx * c - dz * s); NL.lz = dx * s + dz * c;
    return NL;
  };
  const DK = { top: 0, under: 0 }, O2 = {};
  /** The deck over (x, z), or null off it. (On a terrace it is the bed of stone the track lies in, on the page.) */
  const deck = (x, z) => {
    const q = near(x, z);
    if (!q || Math.abs(q.lz) > DECK) return null;
    const s = clamp(q.s, path.s0, path.s1);
    const y = path.at(s, O2).y;
    DK.top = y + formAt(path, s) + (Math.abs(q.lz) < 0.4 ? BALLAST : 0.035);
    DK.under = y + deckAt(path, s, n);
    return DK;
  };
  /** The highest stack within a foot of (x, z), or the ground. */
  const stacks = (x, z) => {
    let h = hill.topAt(x, z);
    h = Math.max(h, hill.topAt(x + FOOT, z), hill.topAt(x - FOOT, z), hill.topAt(x, z + FOOT), hill.topAt(x, z - FOOT));
    return h;
  };
  const top = (x, z) => {
    const h = stacks(x, z), d = deck(x, z);
    return d ? Math.max(h, d.top) : h;
  };
  const EDGE2 = (hill.rad - 2) ** 2;      // how far out round the mountain's foot it may go
  const P = { floor: 0, wall: false, high: 0, ceil: Infinity };
  /** What feet at y find at (x, z): `floor`, `wall` (and `high`, the top of what is in the way), `ceil` (a slab over). */
  const probe = (x, z, y, tall = 0.4) => {
    const h = stacks(x, z);
    P.floor = 0; P.wall = false; P.high = 0; P.ceil = Infinity;
    if (x * x + z * z > EDGE2) { P.wall = true; P.high = Infinity; return P; }      // (the edge of the world)
    if (h <= y + STEP) P.floor = h; else { P.wall = true; P.high = h; }
    const d = deck(x, z);
    if (d) {
      if (d.top <= y + STEP) P.floor = Math.max(P.floor, d.top);
      else if (d.under < y + tall) { P.wall = true; P.high = Math.max(P.high, d.top); }
      else P.ceil = d.under;
    }
    return P;
  };
  return { top, probe, stacks, deck, near, STEP, rad: Math.sqrt(EDGE2) };
}
