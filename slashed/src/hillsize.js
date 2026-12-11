// Wrapped — how big a company's mountain is.
//
// Story's mountain (rails.js) is built from a handful of measures: the track between two stops, how far out from the
// axis each leg runs, how many cards the line comes down from one stop to the next. Those are its base, and the base
// is the smallest mountain anyone gets. This file says how much bigger than the base one company's stands: a size
// from 1 (the base) up, worked out from its year, and what that size does to the measures. rails.js reads the answer
// (`hillNow`) each time it builds a world; nothing here draws anything, so the ride (journey.js) reads it too.
//
// It is off until it is switched on: with nothing set, every measure is the base's and the mountain is exactly the one
// it has always been. The switch, and every choice below, is the test panel's for now (hilllab.js).

/** The base: every factor 1, nothing added. (Frozen: a world built on it is the one in the repo's history.) */
export const BASE = Object.freeze({ gap: 1, rad: 1, dr: 1, drop: 1, crown: 0, seed: 0, size: 1, key: 'base' });

/** What the panel can choose, and what it starts on. */
export const DRIVERS = ['spend', 'rank', 'cards', 'blend'];
export const SHAPES = ['whole', 'taller', 'wider'];
export const CURVES = { gentle: 0.6, even: 1, steep: 1.8 };
export const TOP = { min: 1.1, max: 2, step: 0.05 };           // how big the biggest mountain may be, against the base
export const DEFAULTS = Object.freeze({
  on: true, driver: 'spend', shape: 'whole', top: 1.5, curve: 'even',
  lo: 1e6, hi: 2e9,                                             // spend: the base up to `lo` a year, the top size from `hi`
  crown: true,                                                  // a summit of its own for each company
  force: null,                                                  // (a size to build whatever the figures say: the panel's slider)
});
const FIELD = 12000;                                            // businesses ranked (data.js deals `rank.overall` out of this many)
const CARDS = [5, 5000];                                        // cards issued in the year: the base up to the first, the top from the second

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const logk = (v, a, b) => (v > 0 && b > a ? clamp(Math.log(v / a) / Math.log(b / a)) : 0);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** How far up the field a year stands on one measure, 0 (the base) … 1 (the top). null: the year does not say. */
export function standing(Y, driver, cfg = DEFAULTS) {
  if (!Y) return null;
  const spend = Number.isFinite(Y.spend) ? logk(Y.spend, cfg.lo ?? DEFAULTS.lo, cfg.hi ?? DEFAULTS.hi) : null;
  const overall = Y.rank && Number.isFinite(Y.rank.overall) ? Y.rank.overall : null;
  const rank = overall == null ? null : clamp(1 - Math.log(Math.max(1, overall)) / Math.log(FIELD));
  const cards = Number.isFinite(Y.cards) ? logk(Y.cards, ...CARDS) : null;
  if (driver === 'rank') return rank ?? spend;
  if (driver === 'cards') return cards ?? spend;
  if (driver === 'blend') {
    const parts = [[spend, 0.5], [rank, 0.35], [cards, 0.15]].filter(([v]) => v != null), w = parts.reduce((a, [, k]) => a + k, 0);
    return w ? parts.reduce((a, [v, k]) => a + v * k, 0) / w : null;
  }
  return spend;
}

/** A size's measures. `size` is 1 (the base) and up; `shape` is what grows with it. */
export function dimsFor(size, shape = 'whole', crown = 0, seed = 0) {
  const g = Math.max(1, Math.round(size * 100) / 100);          // (to the hundredth: two companies a hair apart share a world)
  const c = crown ? 1 : 0, s = c ? seed >>> 0 : 0;
  if (g === 1 && !c) return BASE;
  const V = VARIANT[shape] || VARIANT.whole, f = (e) => Math.round(Math.pow(g, e) * 1e4) / 1e4;
  const gap = f(V.gap), rad = f(V.rad), dr = f(V.dr), drop = f(V.drop);
  return Object.freeze({ gap, rad, dr, drop, crown: c, seed: s, size: g, key: `${gap}|${rad}|${dr}|${drop}|${c}|${s}` });
}
// What each shape does with a size g: the power of g each measure takes (0: stays the base's).
//   whole   everything in proportion: the base, scaled.
//   taller  the full size in height (cards between two stops, and the legs as far apart as that needs), half of it
//           (√g) in plan: a steeper, sharper mountain, the line a little steeper with it.
//   wider   longer legs, further out, at the base's fall: a broad mountain and a gentle line.
const VARIANT = {
  whole: { gap: 1, rad: 1, dr: 1, drop: 1 },
  taller: { gap: 0.5, rad: 0.5, dr: 1, drop: 1 },
  wider: { gap: 1, rad: 1, dr: 1, drop: 0 },
};

/** The mountain a year earns under `cfg`: `{ dims, k, size }` (k: where it stands, 0…1). Off, or no year: the base. */
export function sizeFor(Y, cfg = DEFAULTS, name = '') {
  if (!cfg || !cfg.on || !Y) return { dims: BASE, k: 0, size: 1 };
  const top = clamp(cfg.top ?? DEFAULTS.top, 1, TOP.max), k = standing(Y, cfg.driver, cfg) ?? 0;
  const size = cfg.force != null ? clamp(cfg.force, 1, TOP.max) : 1 + (top - 1) * Math.pow(k, CURVES[cfg.curve] ?? 1);
  return { dims: dimsFor(size, cfg.shape, cfg.crown, hash(String(name || 'wrapped'))), k, size: Math.round(size * 100) / 100 };
}

let now = BASE;
/** The mountain the next world is built as. (rails.js reads it as it sets up; main.js sets it before Story opens.) */
export const hillNow = () => now;
export function setHill(dims) { now = dims && dims.key ? dims : BASE; return now; }

/** Track between two stops, and where the ride opens (in stops), at the size set: journey.js reads these, rails.js has the same. */
export const gapNow = () => 26 * now.gap;
export const startNow = () => -0.4 / now.gap;
/** How much longer a leg takes to ride than the base's: the train arrives and pulls away as it always did, and is faster in between. */
export const paceNow = () => Math.sqrt(now.gap);
