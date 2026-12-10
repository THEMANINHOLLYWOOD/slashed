// Wrapped — anything in the year, by the day, the week, the month or the quarter.
//
// The overview's chart (yearchart.js) follows one figure through the year, picked on it or asked for by the page's
// ask (lens.js): "track cards", "spend abroad by month", "Japan over the year", "spend week by week". Each series here
// is read from the year the page already has (nothing is estimated or made up), at whichever timescale that figure
// really has, with the same for the year before where there was one, and the words the page uses for it.
//
//   series(Y, id, name, scale)
//     →  { id, name, title, unit, chapter, sums, noun, scale, scales[], values[], prev[] | null, periods[], cap(i), total }
//        `scales`: the timescales this figure has, finest first. Spend is kept by the day, so it has all four; hours in
//        the platform by the week; cards and money abroad by the month, so a month or a quarter. Asked for one it does not
//        have, the nearest it does.
//        `periods[i]`: { t0, t1 (the days of the year it covers), short ("Nov 23 – 29"), long ("the week of
//        November 23"), at ("in the week of November 23"), of ("of the week of November 23") }
//        `noun`: what follows a figure in a sentence: "155 cards", "$1.1M abroad"
//   seriesFor(q, Y)  →  { id, name, scale } when the words ask to follow something through the year, else null
//   SERIES_ASKS(Y)   →  a few asks of this kind, for the suggestions under the box
//   SCALES, BY       →  the timescales, finest first; and how each is said ("week by week")
//
// Used by the overview's chart (yearchart.js) and its ask (lens.js).

import { YEARS, getYear, MONTHS, MONTHS_LONG } from './data.js';

export const SCALES = ['day', 'week', 'month', 'quarter'];
export const BY = { day: 'day by day', week: 'week by week', month: 'month by month', quarter: 'quarter by quarter' };

// (Someone's own year, own.js, is never set against the demo's.)
const prevYear = (Y) => (!Y.own && YEARS.includes(Y.year - 1) ? getYear(Y.year - 1) : null);
const twelve = (f) => Array.from({ length: 12 }, (_, m) => f(m));
const quarters = (m12) => [0, 1, 2, 3].map((q) => m12[q * 3] + m12[q * 3 + 1] + m12[q * 3 + 2]);
const tenth = (v) => Math.round(v * 10) / 10;

/** Hours signed in, by month: each week counted in the month it starts in. */
function hoursM(Y) {
  const t = new Array(12).fill(0);
  Y.weeks.forEach((v, i) => { t[new Date(Y.year, 0, 1 + i * 7).getMonth()] += v; });
  return t.map(tenth);
}
const abroadM = (Y) => twelve((m) => Y.countries.reduce((s, c) => s + (c.monthly[m] || 0), 0));
const countryOf = (Y, name) => {
  const n = String(name || '').toLowerCase();
  return n ? Y.countries.find((c) => [c.name, c.short, c.city, c.id].some((x) => x && String(x).toLowerCase() === n))
    || Y.countries.find((c) => [c.name, c.short, c.city].some((x) => x && n.includes(String(x).toLowerCase()))) : null;
};

// ---------------------------------------------------------------------------------------------- the year's spans

const daysOf = (Y) => Y.daily.length;
const monthEnd = (Y, m) => (m < 11 ? Y.monthStart[m + 1] : daysOf(Y));
const dateOf = (Y, d) => { const t = new Date(Y.year, 0, 1 + d); return { m: t.getMonth(), d: t.getDate() }; };

/** The days of the year each step of a timescale covers, [from, to). A week starts on New Year's Day and every
 *  seventh day after; the last one runs to the end of the year (the same weeks hours signed in are kept by). */
function spans(Y, scale) {
  const D = daysOf(Y);
  if (scale === 'day') return Array.from({ length: D }, (_, d) => [d, d + 1]);
  if (scale === 'week') { const n = Y.weeks ? Y.weeks.length : Math.ceil(D / 7); return Array.from({ length: n }, (_, i) => [i * 7, i < n - 1 ? i * 7 + 7 : D]); }
  if (scale === 'quarter') return [0, 1, 2, 3].map((q) => [Y.monthStart[q * 3], monthEnd(Y, q * 3 + 2)]);
  return twelve((m) => [Y.monthStart[m], monthEnd(Y, m)]);
}

/** How each step is said: on the axis, in the readout, and in a sentence. */
function periodsOf(Y, scale) {
  return spans(Y, scale).map(([t0, t1], i) => {
    if (scale === 'month') { const M = MONTHS_LONG[i]; return { t0, t1, short: M, long: M, at: `in ${M}`, of: `of ${M}` }; }
    if (scale === 'quarter') {
      const Q = `Q${i + 1}`;
      return { t0, t1, short: `${Q} · ${MONTHS[i * 3]} – ${MONTHS[i * 3 + 2]}`, long: Q, at: `in ${Q}`, of: `of ${Q}` };
    }
    const a = dateOf(Y, t0);
    if (scale === 'day') { const L = `${MONTHS_LONG[a.m]} ${a.d}`; return { t0, t1, short: `${MONTHS[a.m]} ${a.d}`, long: L, at: `on ${L}`, of: `of ${L}` }; }
    const b = dateOf(Y, t1 - 1), L = `the week of ${MONTHS_LONG[a.m]} ${a.d}`;
    return { t0, t1, short: `${MONTHS[a.m]} ${a.d} – ${a.m === b.m ? '' : `${MONTHS[b.m]} `}${b.d}`, long: L, at: `in ${L}`, of: `of ${L}` };
  });
}

/** The days of a span added up, at their highest, or on average. */
const over = (daily, sp, how) => sp.map(([a, b]) => {
  let s = 0, top = 0;
  for (let i = a; i < b; i++) { const v = daily[i] || 0; s += v; if (v > top) top = v; }
  return how === 'max' ? top : how === 'mean' ? Math.round(s / Math.max(1, b - a)) : s;
});

/** A figure kept by the month, at a month or a quarter. */
const monthly = (m12) => (Y, scale) => (scale === 'quarter' ? quarters(m12(Y)) : m12(Y).slice());

// ---------------------------------------------------------------------------------------------- what can be followed

/**
 * What can be followed. Each: its words (`re`), what it is called, its unit, the chapter of the reel it belongs to, the
 * timescales it is kept at, its figures at one of them, and how a step's figure is said under the big number
 * ("cards issued in June"). `sums`: the figures add up to something worth saying (a total for the year); an average
 * day or a biggest day do not.
 */
const KINDS = {
  spend: {
    re: /\bspend|\bspent|volume|money|moved|total|\bbills?\b|outflow/, title: 'Spend', unit: 'usd', chapter: 'volume', sums: true, noun: '',
    scales: ['day', 'week', 'month', 'quarter'],
    values: (Y, scale) => (scale === 'day' ? Y.daily.slice() : scale === 'month' ? Y.spendM.slice() : over(Y.daily, spans(Y, scale), 'sum')),
    cap: (p) => `spent ${p.at}`,
  },
  cards: {
    re: /\bcards?\b|issued|issuing/, title: 'Cards issued', unit: 'count', chapter: 'issued', sums: true, noun: 'cards',
    scales: ['month', 'quarter'], values: monthly((Y) => Y.cardsM), cap: (p) => `cards issued ${p.at}`,
    has: (Y) => !!Y.cardsM,
  },
  abroad: {
    re: /abroad|international|overseas|cross.?border|foreign|other countries|outside the (us|u\.s\.|states)/, title: 'Spend abroad', unit: 'usd', chapter: 'map', sums: true, noun: 'abroad',
    scales: ['month', 'quarter'], values: monthly(abroadM), cap: (p) => `spent abroad ${p.at}`,
    has: (Y) => Y.countries.length > 0,
  },
  hours: {
    re: /hours? (in|on) slash|time (in|on) slash|\bhours\b|time spent|logged in|sessions?/, title: 'Hours signed in', unit: 'hours', chapter: 'hours', sums: true, noun: 'signed in',
    scales: ['week', 'month', 'quarter'],
    values: (Y, scale) => (scale === 'week' ? Y.weeks.slice() : scale === 'quarter' ? quarters(hoursM(Y)).map(tenth) : hoursM(Y)),
    cap: (p) => `hours signed in ${p.at}`,
    has: (Y) => !!Y.weeks,
  },
  bigday: {
    re: /biggest day|best day|busiest day|top day|peak day|largest day/, title: 'Biggest day', unit: 'usd', chapter: 'spike', sums: false, noun: '',
    scales: ['week', 'month', 'quarter'], values: (Y, scale) => over(Y.daily, spans(Y, scale), 'max'), cap: (p) => `on the biggest day ${p.of}`,
  },
  avgday: {
    re: /average day|daily average|avg|per day|a day\b|each day|typical day/, title: 'Average day', unit: 'usd', chapter: 'volume', sums: false, noun: 'a day',
    scales: ['week', 'month', 'quarter'], values: (Y, scale) => over(Y.daily, spans(Y, scale), 'mean'), cap: (p) => `on an average day ${p.at}`,
  },
};
export const SERIES_IDS = [...Object.keys(KINDS), 'country'];

/** The nearest of `has` to `want` (a figure kept by the month, asked for by the day, comes by the month). */
const nearest = (has, want) => {
  const w = SCALES.indexOf(want);
  if (w < 0) return has.includes('month') ? 'month' : has[0];
  return has.reduce((b, s) => (Math.abs(SCALES.indexOf(s) - w) < Math.abs(SCALES.indexOf(b) - w) ? s : b), has[0]);
};

/** The year before at the same timescale, step for step (by the day: the same date). Missing days count as nothing. */
function prevAt(Y, P, scale, values) {
  const v = values(P, scale);
  if (scale !== 'day') return spans(Y, scale).map((_, i) => v[i] || 0);
  return spans(Y, 'day').map(([d]) => { const a = dateOf(Y, d), at = P.monthStart[a.m] + a.d - 1; return a.d - 1 < monthEnd(P, a.m) - P.monthStart[a.m] ? v[at] || 0 : 0; });
}

/** One series of the year, ready to draw. `name` is for a country. Null if there is no such thing in this year. */
export function series(Y, id, name = '', scale = 'month') {
  const P = prevYear(Y);
  let K = KINDS[id], label = '';
  if (id === 'country') {
    const c = countryOf(Y, name);
    if (!c) return null;
    const pc = P && P.countries.find((x) => x.id === c.id);
    label = c.name;
    K = {
      title: `Spend in ${c.name}`, unit: 'usd', chapter: 'map', sums: true, noun: `to ${c.name}`, scales: ['month', 'quarter'],
      values: (X, s) => { const cc = X === Y ? c : pc; const m12 = cc ? cc.monthly.slice() : new Array(12).fill(0); return s === 'quarter' ? quarters(m12) : m12; },
      cap: (p) => `paid into ${c.name} ${p.at}`, none: !pc,
    };
  }
  if (!K || (K.has && !K.has(Y))) return null;               // (not in this year: someone's own file has no hours signed in)
  const sc = nearest(K.scales, scale);
  const values = K.values(Y, sc), periods = periodsOf(Y, sc);
  return {
    id, name: label, title: K.title, unit: K.unit, chapter: K.chapter, sums: K.sums, noun: K.noun,
    scale: sc, scales: K.scales.slice(), values, periods,
    prev: P && !K.none ? prevAt(Y, P, sc, K.values) : null,
    cap: (i) => K.cap(periods[i]),
    total: K.sums ? values.reduce((s, v) => s + v, 0) : null,
  };
}

// The words that ask for something to be followed through the year rather than answered once.
const OVER_TIME = /\btrack|by month|per month|each month|every month|month.by.month|monthly|over the year|through the year|across the year|over time|trend|\bchart\b|\bgraph\b|\bplot\b|month over month|follow|\bweekly\b|by (the )?week|week.by.week|(each|every|per) week|\bdaily\b|by (the )?day\b|day.by.day|day view|week view|\bquarterly\b|by (the )?quarter|quarter.by.quarter/;
// And the timescale they ask for it at (by the month, unless they say otherwise).
const SCALE_RE = {
  day: /\bdaily\b(?! average)|\bby (the )?day\b|\bday[ -]by[ -]day\b|\bday view\b/,
  week: /\bweekly\b|\bby (the )?week\b|\bweek[ -]by[ -]week\b|\b(each|every|per) week\b|\bweek view\b/,
  quarter: /\bquarter(ly|s)?\b|\bq[1-4]\b/,
};
const scaleOf = (q) => SCALES.find((s) => SCALE_RE[s] && SCALE_RE[s].test(q)) || 'month';

/** "Track cards", "spend abroad by month", "Japan over the year", "spend week by week": which series, or null. */
export function seriesFor(question, Y) {
  const q = ` ${String(question).toLowerCase()} `;
  if (!OVER_TIME.test(q)) return null;
  const scale = scaleOf(q);
  const c = Y.countries.find((x) => [x.name, x.short, x.city].some((n) => n && n.length > 2 && q.includes(` ${String(n).toLowerCase()}`)));
  if (c) return { id: 'country', name: c.name, scale };
  // In the order that keeps the narrower words first ("biggest day" before "spend", "abroad" before "spend").
  for (const id of ['bigday', 'avgday', 'abroad', 'cards', 'hours', 'spend']) if (KINDS[id].re.test(q)) return { id, name: '', scale };
  return /\btrack|month|week|day|quarter/.test(q) ? { id: 'spend', name: '', scale } : null;
}

/** Asks of this kind that this year can answer, for the suggestions under the box. */
export function SERIES_ASKS(Y) {
  const top = [...Y.countries].sort((a, b) => b.amount - a.amount)[0];
  return [
    'Track cards issued by month',
    'Spend abroad, month by month',
    'Spend, week by week',
    'Track hours signed in by week',
    'Biggest day of each month',
    'Spend day by day',
    'Average day, month by month',
    ...(top ? [`Track ${top.name} by month`] : []),
  ];
}
