// Slashed — anything in the year, month by month.
//
// The overview's ask (lens.js) can follow one figure through the year: "track cards", "spend abroad by month",
// "Japan over the year". Each series here is twelve real figures read from the year the page already has (nothing
// is estimated or made up), with the same twelve for the year before where there was one, and the words the page
// uses for it. The month chart on the overview turns into whichever is asked for, bar by bar.
//
//   series(Y, id, name)  →  { id, name, title, unit, chapter, noun, values[12], prev[12] | null, cap(m), total }
//                            (`noun`: what follows a figure in a sentence: "155 cards", "$1.1M abroad")
//   seriesFor(q, Y)       →  { id, name } when the words ask to follow something through the year, else null
//   SERIES_ASKS(Y)        →  a few asks of this kind, for the suggestions under the box
//
// Removable with lens.js: nothing else uses this file.

import { YEARS, getYear, MONTHS_LONG } from './data.js';

const prevYear = (Y) => (YEARS.includes(Y.year - 1) ? getYear(Y.year - 1) : null);
const twelve = (f) => Array.from({ length: 12 }, (_, m) => f(m));

/** Hours signed in to Slash, by month: each week counted in the month it starts in. */
function hoursM(Y) {
  const t = new Array(12).fill(0);
  Y.weeks.forEach((v, i) => { t[new Date(Y.year, 0, 1 + i * 7).getMonth()] += v; });
  return t.map((v) => Math.round(v * 10) / 10);
}
const abroadM = (Y) => twelve((m) => Y.countries.reduce((s, c) => s + (c.monthly[m] || 0), 0));
const countryOf = (Y, name) => {
  const n = String(name || '').toLowerCase();
  return n ? Y.countries.find((c) => [c.name, c.short, c.city, c.id].some((x) => x && String(x).toLowerCase() === n))
    || Y.countries.find((c) => [c.name, c.short, c.city].some((x) => x && n.includes(String(x).toLowerCase()))) : null;
};

/**
 * What can be followed. Each: its words (`re`), what it is called, its unit, the chapter of the reel it belongs to,
 * its twelve figures, and how a month's figure is said under the big number ("cards issued in June").
 * `sums`: the twelve add up to something worth saying (a total for the year); an average day or a biggest day do not.
 */
const KINDS = {
  spend: {
    re: /\bspend|\bspent|volume|money|moved|total|\bbills?\b|outflow/, title: 'Spend', unit: 'usd', chapter: 'volume', sums: true, noun: '',
    values: (Y) => Y.spendM, cap: (m) => `spent in ${MONTHS_LONG[m]}`,
  },
  cards: {
    re: /\bcards?\b|issued|issuing/, title: 'Cards issued', unit: 'count', chapter: 'issued', sums: true, noun: 'cards',
    values: (Y) => Y.cardsM, cap: (m) => `cards issued in ${MONTHS_LONG[m]}`,
  },
  abroad: {
    re: /abroad|international|overseas|cross.?border|foreign|other countries|outside the (us|u\.s\.|states)/, title: 'Spend abroad', unit: 'usd', chapter: 'map', sums: true, noun: 'abroad',
    values: abroadM, cap: (m) => `spent abroad in ${MONTHS_LONG[m]}`,
  },
  hours: {
    re: /hours? (in|on) slash|time (in|on) slash|\bhours\b|time spent|logged in|sessions?/, title: 'Hours in Slash', unit: 'hours', chapter: 'hours', sums: true, noun: 'in Slash',
    values: hoursM, cap: (m) => `hours in Slash in ${MONTHS_LONG[m]}`,
  },
  bigday: {
    re: /biggest day|best day|busiest day|top day|peak day|largest day/, title: 'Biggest day', unit: 'usd', chapter: 'spike', sums: false, noun: '',
    values: (Y) => twelve((m) => Y.month(m).biggestDay.amount), cap: (m) => `on the biggest day of ${MONTHS_LONG[m]}`,
  },
  avgday: {
    re: /average day|daily average|avg|per day|a day\b|each day|typical day/, title: 'Average day', unit: 'usd', chapter: 'volume', sums: false, noun: 'a day',
    values: (Y) => twelve((m) => Math.round(Y.spendM[m] / Y.month(m).days)), cap: (m) => `on an average day in ${MONTHS_LONG[m]}`,
  },
};
export const SERIES_IDS = [...Object.keys(KINDS), 'country'];

/** One series of the year, ready to draw. `name` is for a country. Null if there is no such thing in this year. */
export function series(Y, id, name = '') {
  const P = prevYear(Y);
  if (id === 'country') {
    const c = countryOf(Y, name);
    if (!c) return null;
    const pc = P && P.countries.find((x) => x.id === c.id);
    return {
      id, name: c.name, title: `Spend in ${c.name}`, unit: 'usd', chapter: 'map', sums: true, noun: `to ${c.name}`,
      values: c.monthly.slice(), prev: pc ? pc.monthly.slice() : null,
      cap: (m) => `paid into ${c.name} in ${MONTHS_LONG[m]}`, total: c.amount,
    };
  }
  const K = KINDS[id];
  if (!K) return null;
  const values = K.values(Y).slice();
  return {
    id, name: '', title: K.title, unit: K.unit, chapter: K.chapter, sums: K.sums, noun: K.noun,
    values, prev: P ? K.values(P).slice() : null, cap: K.cap,
    total: K.sums ? values.reduce((s, v) => s + v, 0) : null,
  };
}

// The words that ask for something to be followed through the year rather than answered once.
const OVER_TIME = /\btrack|by month|per month|each month|every month|month.by.month|monthly|over the year|through the year|across the year|over time|trend|\bchart\b|\bgraph\b|\bplot\b|month over month|follow/;

/** "Track cards", "spend abroad by month", "Japan over the year": which series, or null. */
export function seriesFor(question, Y) {
  const q = ` ${String(question).toLowerCase()} `;
  if (!OVER_TIME.test(q)) return null;
  const c = Y.countries.find((x) => [x.name, x.short, x.city].some((n) => n && n.length > 2 && q.includes(` ${String(n).toLowerCase()}`)));
  if (c) return { id: 'country', name: c.name };
  // In the order that keeps the narrower words first ("biggest day" before "spend", "abroad" before "spend").
  for (const id of ['bigday', 'avgday', 'abroad', 'cards', 'hours', 'spend']) if (KINDS[id].re.test(q)) return { id, name: '' };
  return /\btrack|month/.test(q) ? { id: 'spend', name: '' } : null;
}

/** Asks of this kind that this year can answer, for the suggestions under the box. */
export function SERIES_ASKS(Y) {
  const top = [...Y.countries].sort((a, b) => b.amount - a.amount)[0];
  return [
    'Track cards issued by month',
    'Spend abroad, month by month',
    'Track hours in Slash by month',
    'Biggest day of each month',
    'Average day, month by month',
    ...(top ? [`Track ${top.name} by month`] : []),
  ];
}
