// Slashed — Story: stops of your own.
//
// Out of the train at a stop (journey.js, `getOut`), the visitor can add a stop of their own to the ride, after the
// one they are standing at: one of three that stop suggests, or one typed in. What is typed becomes a stop straight
// away only where it names something the year records: a vendor, a country or a city, a kind of spend, a month (or a
// holiday in one), a day of the week, or one of the year's own figures by its name ("biggest charge", "the month we
// spent the most"). A word for a kind of thing on its own ("month", "day", "vendor") names nothing. What the year does
// not record (hiring, an office, a launch, clients, a person) is said to be so, and the visitor places it themselves:
// on a month, beside what is nearest (the model on the server, ask.js `askServer`, told it is not in the year; on
// the device, asklocal.js `answerLocal`), or as their words alone with no figure. A figure on a stop is always the
// year's own for the very thing it is about, never one picked for something the year does not know. Typed as a
// sentence ("We opened in Sydney in June"), a stop keeps the visitor's own words as its line.
//
// A stop of one's own is a real station (rails.js, `own`): a name board with its name and what it is, a shelter,
// a lamp and a signal, and three things on it that answer a touch (`facts`). It is kept on this device only, per
// year, as what it was read as and nothing else (no figure, no name: it is made afresh from the year every time),
// and it is never in a share, a shared ride or a party: the Journey keeps it out of `stops`, which those read.
//
//   loadOwn(year) → records       saveOwn(year, records)
//   ownStop(record, Y) → a stop, as `stopsFor` makes them (journey.js), or null
//   rideFor(stops, Y, records) → the ride: the year's stops with the visitor's own after the one each was made at
//   suggest(stop, Y, records) → three { tag, label, rec } to offer at a stop
//   draft(text, Y, { signal, ask }) → { rec, stop, ways }, or { away, words, mine, ways } (not in the year: placed by
//     hand), or { none: true, words, mine, ways }

import { MONTHS_LONG, DAYS_LONG } from './data.js';
import { usd, usdCompact, num, pct, hourShort } from './util.js';

const KEY = 'slashed.ownstops';
/** At most this many of one's own on one year's ride (the mountain takes one more leg for each). */
export const MAX_OWN = 3;
/** The longest a line of one's own words can be. */
export const WORDS = 90;
/** How long the model on the server is given to say what something typed is about. */
const PATIENCE = 6500;

const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;
const one = (v) => (Math.abs(v) >= 100 ? num(v) : (Math.round(v * 10) / 10).toFixed(1));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const nm = (m) => m.short || m.name;
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- kept on the device

function readAll() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (_) { return {}; }
}
const valid = (r) => !!r && typeof r === 'object' && typeof r.uid === 'string' && typeof r.after === 'string' && typeof r.kind === 'string' && !!KINDS[r.kind]
  && (r.kind !== 'words' || (typeof r.words === 'string' && !!r.words.trim()));

/** This year's stops of one's own, in the order they stand on the line. */
export function loadOwn(year) {
  const list = readAll()[year];
  return Array.isArray(list) ? list.filter(valid).slice(0, MAX_OWN) : [];
}
export function saveOwn(year, list) {
  const all = readAll();
  const keep = list.filter(valid).slice(0, MAX_OWN).map(({ uid, after, kind, ref, words }) => ({ uid, after, kind, ref, ...(words ? { words } : {}) }));
  if (keep.length) all[year] = keep; else delete all[year];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (_) { /* private mode: kept for this visit only */ }
}
export const newUid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('');

// ---------------------------------------------------------------- what a stop of one's own can be about
// Each gives the stop's words and figure from the year (`ref` says which vendor, place, month…), its name board
// (`sign`, and `sub` under it), and what the three things on its set say when touched (`facts`: board, hall,
// signal). Null if this year has nothing by that name.

function weekdays(Y) {
  const t = new Array(7).fill(0), n = new Array(7).fill(0), best = new Array(7).fill(-1), first = new Date(Y.year, 0, 1).getDay();
  (Y.daily || []).forEach((v, i) => { const d = (first + i) % 7; t[d] += v; n[d]++; if (best[d] < 0 || v > Y.daily[best[d]]) best[d] = i; });
  return { t, n, best };
}
const dateOf = (Y, i) => { const d = new Date(Y.year, 0, 1 + i); return `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`; };

const KINDS = {
  vendor(Y, id) {
    const m = (Y.merchants || []).find((x) => x.id === id);
    if (!m) return null;
    const name = nm(m), many = Y.uniqueMerchants || Y.merchants.length;
    return {
      tag: 'Vendor', kicker: name, value: m.amount, fmt: usdCompact,
      line: `paid to ${name}, over ${m.months} ${m.months === 1 ? 'month' : 'months'}. ${pct(m.share, 1)} of card spend.`,
      sign: m.name, sub: `Vendor no. ${m.rank} · ${Y.year}`,
      facts: {
        board: { kicker: 'By spend', value: m.rank, from: Math.max(m.rank, Math.min(many, 40)), fmt: (v) => `No. ${Math.round(v)}`, line: `of your ${num(many)} vendors.` },
        hall: { kicker: 'Months paid', value: m.months, fmt: (v) => `${Math.round(v)}/12`, line: m.months >= 12 ? 'Never missed one.' : `months of twelve, ${name} was paid.` },
        signal: { kicker: 'A month', value: m.amount / Math.max(1, m.months), fmt: usdCompact, line: `to ${name}, in a month it was paid.` },
      },
    };
  },
  country(Y, id) {
    const c = (Y.countries || []).find((x) => x.id === id);
    if (!c) return null;
    const home = (Y.hq && Y.hq.city) || 'home';
    return {
      tag: 'Place', kicker: c.name, value: c.amount, fmt: usdCompact,
      line: `went to ${c.city}, ${num(c.miles)} mi from ${home}.`,
      sign: c.city, sub: `${c.name} · ${num(c.payments)} payments · ${Y.year}`,
      facts: {
        board: { kicker: 'Payments', value: c.payments, fmt: num, line: `went to ${c.city}${c.months ? `, over ${c.months} ${c.months === 1 ? 'month' : 'months'}` : ''}.` },
        hall: { kicker: 'From ' + home, value: c.miles, fmt: (v) => `${num(v)} mi`, line: `to ${c.city}, as the crow flies.` },
        signal: c.biggest
          ? { kicker: 'Biggest payment', value: c.biggest.amount, fmt: usd, line: `to ${c.city}, on ${c.biggest.label}.` }
          : { kicker: 'An average one', value: c.amount / Math.max(1, c.payments), fmt: usd, line: `a payment to ${c.city}.` },
      },
    };
  },
  month(Y, m) {
    m = Number(m);
    if (!(m >= 0 && m < 12) || !Y.spendM) return null;
    const M = MONTHS_LONG[m], v = Y.spendM[m], rank = [...Y.spendM].sort((a, b) => b - a).indexOf(v) + 1;
    const a = Y.monthStart ? Y.monthStart[m] : 0, b = Y.monthStart && m < 11 ? Y.monthStart[m + 1] : (Y.daily || []).length;
    const days = (Y.daily || []).slice(a, b), top = days.length ? days.indexOf(Math.max(...days)) : -1;
    const cards = Y.cardsM ? Y.cardsM[m] : 0;
    return {
      tag: 'Month', kicker: M, value: v, fmt: usdCompact,
      line: rank === 1 ? `moved in ${M}. No month moved more.` : `moved in ${M}. The ${ord(rank)} biggest month of twelve.`,
      sign: M, sub: `${num(cards)} ${cards === 1 ? 'card' : 'cards'} issued · ${Y.year}`,
      facts: {
        board: { kicker: 'Cards issued', value: cards, fmt: num, line: `in ${M}.` },
        hall: top >= 0 ? { kicker: 'Its biggest day', value: days[top], fmt: usdCompact, line: `moved on ${M} ${top + 1}.` } : { kicker: 'Every day', value: v / 30, fmt: usdCompact, line: `in ${M}, on average.` },
        signal: { kicker: 'Of the year', value: v / Math.max(1, Y.spend), fmt: (x) => pct(x), line: `moved in ${M}.` },
      },
    };
  },
  weekday(Y, d) {
    d = Number(d);
    if (!(d >= 0 && d < 7) || !(Y.daily && Y.daily.length)) return null;
    const { t, n, best } = weekdays(Y), D = DAYS_LONG[d], rank = [...t].sort((a, b) => b - a).indexOf(t[d]) + 1;
    return {
      tag: 'Day', kicker: `${D}s`, value: t[d], fmt: usdCompact,
      line: rank === 1 ? `moved on ${D}s. No day of the week moved more.` : `moved on ${D}s. The ${ord(rank)} busiest day of the week.`,
      sign: `${D}s`, sub: `Every ${D} · ${Y.year}`,
      facts: {
        board: { kicker: `An average ${D}`, value: t[d] / Math.max(1, n[d]), fmt: usdCompact, line: 'is what one moved.' },
        hall: { kicker: 'Of the week', value: t[d] / Math.max(1, sum(t)), fmt: (x) => pct(x), line: `moved on ${D}s.` },
        signal: { kicker: `Biggest ${D}`, value: Y.daily[best[d]] || 0, fmt: usdCompact, line: `on ${dateOf(Y, best[d])}.` },
      },
    };
  },
  cat(Y, id) {
    const c = (Y.mix || []).find((x) => x.id === id);
    if (!c) return null;
    const lead = (Y.merchants || []).filter((m) => m.cat === id)[0], all = (Y.merchants || []).filter((m) => m.cat === id).length;
    return {
      tag: 'Spend', kicker: c.label, value: c.amount, fmt: usdCompact,
      line: `went on ${c.label}. ${pct(c.share)} of everything spent.`,
      sign: c.label, sub: `Where it went · ${Y.year}`,
      facts: {
        board: { kicker: 'Of all spend', value: c.share, fmt: (x) => pct(x), line: `went on ${c.label}.` },
        hall: lead ? { kicker: nm(lead), value: lead.amount, fmt: usdCompact, line: `took the most of it.` } : { kicker: 'Every month', value: c.amount / 12, fmt: usdCompact, line: `on ${c.label}, on average.` },
        signal: Y.fastest && Y.fastest.id === id
          ? { kicker: 'On last year', value: Y.fastest.growth, fmt: (x) => `+${pct(x)}`, line: 'Nothing grew faster.' }
          : all ? { kicker: 'Vendors', value: all, fmt: num, line: `of your top ones sell ${c.label}.` } : { kicker: 'Every week', value: c.amount / 52, fmt: usdCompact, line: `on ${c.label}.` },
      },
    };
  },
  topic(Y, id) { const f = TOPIC[id]; return f ? f(Y) : null; },
  // The visitor's words on their own, about something the year does not record: no figure. Its name is their words
  // when they are short, or else what they are about (`ref`, one of AWAY's).
  words(Y, ref, rec) {
    const w = rec && typeof rec.words === 'string' ? rec.words.trim() : '';
    if (!w) return null;
    const bare = w.replace(/[.!…]+$/, ''), a = AWAY.find((x) => x[1] === ref);
    const name = bare.length <= 14 ? bare : a ? a[2] : 'Your stop';
    return { tag: 'Yours', kicker: 'In your words', value: 0, fmt: () => name, line: w, sign: name, sub: `In your words · ${Y.year}`, facts: {} };
  },
};

// The year's own figures, each one a stop.
const TOPIC = {
  year: (Y) => ({
    tag: 'Year', kicker: 'All told', value: Y.spend, fmt: usdCompact, line: 'moved down the line this year.', sign: String(Y.year), sub: `${num(Y.cards)} cards · ${(Y.countries || []).length} countries`,
    facts: {
      board: { kicker: 'Every month', value: Y.spend / 12, fmt: usdCompact, line: 'on average.' },
      hall: { kicker: 'Every day', value: Y.spend / 365, fmt: usdCompact, line: 'on an ordinary day.' },
      signal: { kicker: 'Biggest month', value: Y.spendM[Y.peakMonth], fmt: usdCompact, line: `${MONTHS_LONG[Y.peakMonth]}.` },
    },
  }),
  yoy: (Y) => (Y.yoy == null ? null : {
    tag: 'Year', kicker: 'On last year', value: Y.yoy, fmt: (v) => `${v >= 0 ? '+' : '−'}${pct(Math.abs(v))}`, line: `From ${usdCompact(Y.spend / (1 + Y.yoy))} to ${usdCompact(Y.spend)}.`,
    sign: `${Y.year - 1} → ${Y.year}`, sub: `${Y.yoy >= 0 ? 'Up' : 'Down'} ${pct(Math.abs(Y.yoy))} · ${Y.year}`,
    facts: {
      board: { kicker: String(Y.year), value: Y.spend, fmt: usdCompact, line: 'moved this year.' },
      hall: { kicker: String(Y.year - 1), value: Y.spend / (1 + Y.yoy), fmt: usdCompact, line: 'moved the year before.' },
      signal: { kicker: 'Cards issued', value: Y.cards, fmt: num, line: `in ${Y.year}.` },
    },
  }),
  spike: (Y) => (!Y.spike ? null : {
    tag: 'Day', kicker: 'Biggest day', value: Y.spike.amount, fmt: usdCompact, line: `${Y.spike.label}. One day.`, sign: Y.spike.label, sub: `The biggest day · ${Y.year}`,
    facts: {
      board: { kicker: 'Of the year', value: Y.spike.amount / Math.max(1, Y.spend), fmt: (v) => pct(v, 1), line: 'in that one day.' },
      hall: { kicker: 'A normal day', value: Y.spend / 365, fmt: usdCompact, line: 'is what most days moved.' },
      signal: { kicker: MONTHS_LONG[Y.spike.month], value: Y.spendM[Y.spike.month], fmt: usdCompact, line: 'moved in its month, all told.' },
    },
  }),
  charge: (Y) => (!Y.charge ? null : {
    tag: 'Charge', kicker: 'Biggest charge', value: Y.charge, fmt: usd, line: 'on one swipe of a card, all year.', sign: 'One swipe', sub: `The biggest charge · ${Y.year}`,
    facts: {
      board: { kicker: 'Biggest day', value: Y.spike ? Y.spike.amount : Y.charge, fmt: usdCompact, line: Y.spike ? `${Y.spike.label}.` : 'all in one go.' },
      hall: { kicker: 'Cards', value: Y.cards, fmt: num, line: 'could have made it.' },
      signal: { kicker: 'A normal day', value: Y.spend / 365, fmt: usdCompact, line: 'moved, all told.' },
    },
  }),
  cards: (Y) => {
    const cm = Y.cardsM || [], peak = cm.indexOf(Math.max(...cm, 0));
    return {
      tag: 'Cards', kicker: 'Cards issued', value: Y.cards, fmt: num, line: `cards issued. ${MONTHS_LONG[Math.max(0, peak)]} sent out the most.`, sign: 'Cards issued', sub: `${num(Y.cards)} cards · ${Y.year}`,
      facts: {
        board: { kicker: 'Every week', value: Y.cards / 52, fmt: one, line: 'new cards a week.' },
        hall: { kicker: MONTHS_LONG[Math.max(0, peak)], value: cm[peak] || 0, fmt: num, line: 'cards in the busiest month.' },
        signal: { kicker: 'Every month', value: Y.cards / 12, fmt: one, line: 'new cards a month.' },
      },
    };
  },
  returned: (Y) => ({
    tag: 'Back', kicker: 'Came back', value: Y.returned || 0, fmt: usd, line: Y.yield ? 'came back. Cashback and yield.' : 'came back in cashback.', sign: 'What came back', sub: `Cashback${Y.yield ? ' and yield' : ''} · ${Y.year}`,
    facts: {
      board: { kicker: 'Cashback', value: Y.cashback ?? Y.returned ?? 0, fmt: usd, line: 'on the cards.' },
      hall: { kicker: 'Every month', value: (Y.returned || 0) / 12, fmt: usd, line: 'came back, on average.' },
      signal: { kicker: 'On every dollar', value: (Y.returned || 0) / Math.max(1, Y.spend), fmt: (v) => pct(v, 2), line: 'came back to you.' },
    },
  }),
  agents: (Y) => (!Y.agents || !Y.agents.total ? null : {
    tag: 'Agents', kicker: 'Agent calls', value: Y.agents.total, fmt: num, line: 'calls run by your agents.', sign: 'The agents', sub: `${num(Y.agents.total)} calls · ${Y.year}`,
    facts: {
      board: { kicker: 'Every day', value: Y.agents.total / 365, fmt: one, line: 'agent calls a day.' },
      hall: { kicker: 'Through MCP', value: Y.agents.mcp || 0, fmt: num, line: 'calls came from an AI agent.' },
      signal: { kicker: 'Ran itself', value: Y.automation || 0, fmt: (v) => pct(v), line: 'of the work, without a hand on it.' },
    },
  }),
  hours: (Y) => ({
    tag: 'Hour', kicker: 'Peak hour', value: Y.peakHour, fmt: (v) => hourShort(Math.round(v)), line: `Your busiest hour. ${pct(Y.peakShare)} of the year’s spend.`, sign: hourShort(Y.peakHour), sub: `The busiest hour · ${Y.year}`,
    facts: {
      board: { kicker: 'After hours', value: Y.lateShare || 0, fmt: (v) => pct(v), line: 'of spend came between ten at night and five.' },
      hall: { kicker: 'In Slash', value: Y.hoursIn || 0, fmt: (v) => `${num(v)} h`, line: 'signed in, over the year.' },
      signal: { kicker: 'That hour', value: Y.peakShare || 0, fmt: (v) => pct(v), line: 'of every swipe.' },
    },
  }),
  weeks: (Y) => (!Y.hoursIn ? null : {
    tag: 'Time', kicker: 'In Slash', value: Y.hoursIn, fmt: (v) => `${num(v)} h`, line: 'signed in, over the year.', sign: 'Time in Slash', sub: `${num(Y.hoursIn)} hours · ${Y.year}`,
    facts: {
      board: { kicker: 'Longest sitting', value: Y.longestSession || 0, fmt: (v) => `${one(v)} h`, line: 'in one go.' },
      hall: { kicker: 'An average week', value: Y.hoursIn / 52, fmt: (v) => `${one(v)} h`, line: 'is what most weeks took.' },
      signal: { kicker: 'Busiest week', value: (Y.weeks || [])[Y.peakWeek] || 0, fmt: (v) => `${one(v)} h`, line: Y.weekLabels ? `the week of ${Y.weekLabels[Y.peakWeek]}.` : 'in one week.' },
    },
  }),
  streak: (Y) => (!(Y.streak >= 2) ? null : {
    tag: 'Streak', kicker: 'Longest streak', value: Y.streak, fmt: num, line: 'days in a row with a swipe.', sign: `${Y.streak} days`, sub: `Without a break · ${Y.year}`,
    facts: {
      board: { kicker: 'Of the year', value: Y.streak / 365, fmt: (v) => pct(v), line: 'without a day’s break.' },
      hall: { kicker: 'Weeks on end', value: Y.streak / 7, fmt: one, line: 'without a day off.' },
      signal: { kicker: 'Hardest quarter', value: Y.hardestQuarter || 1, from: 1, fmt: (v) => `Q${Math.round(v)}`, line: 'your busiest three months.' },
    },
  }),
  wires: (Y) => (!Y.wires ? null : {
    tag: 'Wires', kicker: 'By wire', value: Y.wires.in + Y.wires.out, fmt: usdCompact, line: `went by wire. ${usdCompact(Y.wires.in)} in, ${usdCompact(Y.wires.out)} out.`, sign: 'By wire', sub: `In and out · ${Y.year}`,
    facts: {
      board: { kicker: 'Wired in', value: Y.wires.in, fmt: usdCompact, line: 'arrived by wire.' },
      hall: { kicker: 'Wired out', value: Y.wires.out, fmt: usdCompact, line: 'left by wire.' },
      signal: { kicker: 'Every month', value: (Y.wires.in + Y.wires.out) / 12, fmt: usdCompact, line: 'went by wire, on average.' },
    },
  }),
  since: (Y) => (!Y.since ? null : {
    tag: 'Slash', kicker: 'On Slash since', value: Y.since, from: Y.since - 24, fmt: (v) => String(Math.round(v)), line: Y.year > Y.since ? `${Y.year - Y.since} ${Y.year - Y.since === 1 ? 'year' : 'years'} on the line.` : 'Your first year on the line.',
    sign: `Since ${Y.since}`, sub: `On Slash · ${Y.year}`,
    facts: {
      board: { kicker: 'Cards issued', value: Y.cards, fmt: num, line: `in ${Y.year}.` },
      hall: { kicker: 'All told', value: Y.spend, fmt: usdCompact, line: `moved in ${Y.year}.` },
      signal: { kicker: 'Came back', value: Y.returned || 0, fmt: usd, line: `in ${Y.year}.` },
    },
  }),
};

/** A stop of one's own, as the ride has its stops (journey.js, `stopsFor`). Null if this year has nothing by its name. */
export function ownStop(rec, Y) {
  if (!valid(rec)) return null;
  const P = KINDS[rec.kind](Y, rec.ref, rec);
  if (!P) return null;
  const line = rec.words || P.line;
  const page = { kicker: P.kicker, value: P.value, from: P.from, fmt: P.fmt, line, facts: P.facts, priv: true };
  return {
    id: 'own', own: true, uid: rec.uid, after: rec.after, kind: rec.kind, ref: rec.ref, tag: P.tag,
    kicker: P.kicker, value: P.value, from: P.from, fmt: P.fmt, line, sign: P.sign, sub: P.sub, facts: P.facts, priv: true, pages: [page],
  };
}

/**
 * The ride: the year's stops (`stops`, never changed) with this device's own after the stop each was made at, in
 * the order they were put there. The last stop stays the last: one made there stands just before it.
 */
export function rideFor(stops, Y, recs) {
  const made = (recs || []).map((r) => ownStop(r, Y)).filter(Boolean);
  if (!made.length) return stops;
  const last = stops[stops.length - 1], out = [];
  const ids = new Set(stops.map((s) => s.id));
  const before = (o) => (o.after === last.id || !ids.has(o.after));
  for (const s of stops) {
    if (s === last) out.push(...made.filter(before));
    out.push(s);
    if (s !== last) out.push(...made.filter((o) => o.after === s.id));
  }
  return out;
}

// ---------------------------------------------------------------- what to offer

const same = (a, b) => a.kind === b.kind && String(a.ref) === String(b.ref);

/** The things a stop of the year leads on to, most telling first (more than three: some may be taken already). */
function leadsFrom(s, Y) {
  const out = [], push = (kind, ref) => { if (ref != null && ref !== -1) out.push({ kind, ref }); };
  const ms = Y.merchants || [], cs = [...(Y.countries || [])];
  const byAmt = [...cs].sort((a, b) => b.amount - a.amount), far = [...cs].sort((a, b) => b.miles - a.miles), near = [...cs].sort((a, b) => a.miles - b.miles);
  const sm = Y.spendM || [], low = sm.indexOf(Math.min(...sm)), cm = Y.cardsM || [], cpeak = cm.indexOf(Math.max(...cm, 0));
  const wk = Y.daily && Y.daily.length ? weekdays(Y).t : null, wtop = wk ? wk.indexOf(Math.max(...wk)) : -1, wlow = wk ? wk.indexOf(Math.min(...wk)) : -1;
  const sdow = Y.spike ? new Date(Y.year, Y.spike.month, Y.spike.day).getDay() : -1;
  const mix = [...(Y.mix || [])].sort((a, b) => b.share - a.share);
  switch (s && s.id) {
    case 'depart': push('month', cpeak); push('topic', 'since'); push('weekday', wtop); push('topic', 'cards'); break;
    case 'volume': push('month', low); push('weekday', wtop); push('topic', 'yoy'); push('month', Y.peakMonth); break;
    case 'spike': push('month', Y.spike ? Y.spike.month : -1); push('weekday', sdow); push('topic', 'charge'); break;
    case 'vendors': if (ms[1]) push('vendor', ms[1].id); if (ms[2]) push('vendor', ms[2].id); if (mix[0]) push('cat', mix[0].id); if (Y.loyal) push('vendor', Y.loyal.id); break;
    case 'map': if (byAmt[0]) push('country', byAmt[0].id); if (near[0]) push('country', near[0].id); if (far[1]) push('country', far[1].id); if (byAmt[1]) push('country', byAmt[1].id); break;
    case 'agents': push('topic', 'weeks'); push('topic', 'hours'); if (mix.find((c) => c.id === 'saas')) push('cat', 'saas'); break;
    case 'clock': push('topic', 'streak'); push('weekday', wtop); push('topic', 'weeks'); push('weekday', wlow); break;
    case 'terminus': push('topic', 'yoy'); push('topic', 'charge'); if (mix[0]) push('cat', mix[0].id); push('topic', 'year'); break;
    default: break;
  }
  // Whatever else the year has to tell, for anywhere the above runs out.
  if (ms[1]) push('vendor', ms[1].id);
  if (byAmt[0]) push('country', byAmt[0].id);
  push('month', Y.peakMonth); push('weekday', wtop); push('topic', 'yoy'); push('topic', 'charge');
  if (mix[1]) push('cat', mix[1].id);
  return out;
}

/** What to offer once something has been asked: the same kind of thing, the next one along. */
function nextTo(rec, Y) {
  const out = [], push = (kind, ref) => { if (ref != null && ref !== -1) out.push({ kind, ref }); };
  const ms = Y.merchants || [], cs = [...(Y.countries || [])].sort((a, b) => b.amount - a.amount);
  if (rec.kind === 'vendor') {
    const i = ms.findIndex((m) => m.id === rec.ref), m = ms[i];
    if (ms[i + 1]) push('vendor', ms[i + 1].id); else if (ms[i - 1]) push('vendor', ms[i - 1].id);
    if (m && m.cat) push('cat', m.cat);
  } else if (rec.kind === 'country') {
    const i = cs.findIndex((c) => c.id === rec.ref), c = cs[i];
    if (cs[i + 1]) push('country', cs[i + 1].id); else if (cs[i - 1]) push('country', cs[i - 1].id);
    if (c && c.first) push('month', c.first.month);
  } else if (rec.kind === 'month') {
    const m = Number(rec.ref);
    push('month', m === Y.peakMonth ? (m + 11) % 12 : Y.peakMonth);
    if (Y.spike && Y.spike.month === m) push('topic', 'spike'); else push('month', (m + 1) % 12);
  } else if (rec.kind === 'weekday') {
    const d = Number(rec.ref), t = weekdays(Y).t, top = t.indexOf(Math.max(...t));
    push('weekday', d === top ? t.indexOf(Math.min(...t)) : top);
    push('topic', 'spike');
  } else if (rec.kind === 'cat') {
    const lead = ms.find((m) => m.cat === rec.ref);
    if (lead) push('vendor', lead.id);
    const mix = [...(Y.mix || [])].sort((a, b) => b.share - a.share), k = mix.findIndex((c) => c.id === rec.ref);
    if (mix[k + 1]) push('cat', mix[k + 1].id); else if (mix[0]) push('cat', mix[0].id);
  } else {
    const near = { year: ['yoy', 'charge'], yoy: ['year', 'cards'], spike: ['charge', 'streak'], charge: ['spike', 'year'], cards: ['since', 'agents'], returned: ['year', 'yoy'], agents: ['weeks', 'hours'], hours: ['weeks', 'streak'], weeks: ['hours', 'streak'], streak: ['hours', 'spike'], wires: ['year', 'charge'], since: ['cards', 'yoy'] }[rec.ref] || ['year', 'spike'];
    for (const t of near) push('topic', t);
  }
  return out;
}

/** An offer: what kind of thing it is, its name, and the record it makes. */
function offer(rec, Y) {
  const P = rec.kind !== 'words' && KINDS[rec.kind] && KINDS[rec.kind](Y, rec.ref);
  return P ? { tag: P.tag, label: rec.kind === 'topic' ? P.kicker : P.sign, rec: { kind: rec.kind, ref: rec.ref } } : null;
}
/** The first `n` offers out of `list` that are not on the ride already, nor in `skip`. */
function pick(list, Y, have, skip = [], n = 3) {
  const out = [];
  for (const r of list) {
    if (out.length >= n) break;
    if (have.some((h) => same(h, r)) || skip.some((h) => same(h, r)) || out.some((o) => same(o.rec, r))) continue;
    const o = offer(r, Y);
    if (o) out.push(o);
  }
  return out;
}

/** Three stops to offer at the stop `s` the visitor has got out at (none they have made already). */
export function suggest(s, Y, have = []) {
  if (s && s.own) return pick([...nextTo(s, Y), ...leadsFrom(null, Y)], Y, have);
  return pick(leadsFrom(s, Y), Y, have);
}

// ---------------------------------------------------------------- reading what was typed

const QUESTION = /^(how|what|which|when|where|who|why|did|do|does|was|were|is|are|can|could|show|tell|give|list|compare|find)\b/i;

// What a year on Slash does not record, by the words for it: [pattern, what to call it ("Your year doesn't record
// hiring"), the name of a stop of words about it, and whether it is money coming in]. Money coming in is never read
// as the place or the vendor it is about: what the year has for those is money that went out to them.
const AWAY = [
  [/\bhir(?:e|ed|es|ing)\b|recruit|headcount|new joiners?|\bonboard(?:ed|ing)\b/, 'hiring', 'Hiring'],
  [/\bemployees?\b|\bstaff\b|\bcolleagues?\b|\bco-?founders?\b|\bfounders?\b|\bceo\b|\bcto\b|\binterns?\b|\bjoined\b(?! slash)/, 'people', 'The team'],
  [/\boffices?\b|\bheadquarters\b|\bhq\b/, 'offices', 'The office'],
  [/\bopen(?:ed|ing)\b/, 'openings', 'The opening'],
  [/\blaunch(?:ed|es|ing)?\b|\bwent live\b|\bship(?:ped|ping)\b|\breleas(?:e|ed|ing)\b/, 'launches', 'The launch'],
  [/\bproducts?\b|\bfeatures?\b/, 'products', 'The product'],
  [/fundrais|\braised?\b|\bfunding\b|\bseries [a-e]\b|\bseed round\b|\binvestors?\b|\bipo\b|\bvaluation\b/, 'fundraising', 'The raise'],
  [/\bacqui(?:red|sition)/, 'acquisitions', 'The deal'],
  [/\bdeals?\b|\bcontracts?\b|\bsigned\b(?! in\b)/, 'deals', 'The deal'],
  [/\bclients?\b/, 'clients', 'Clients', true],
  [/\bcustomers?\b/, 'customers', 'Customers', true],
  [/\busers?\b|\bsubscribers?\b|\bsign-?ups?\b/, 'users', 'Users', true],
  [/\brevenue\b|\bincome\b|\bprofits?\b|\bmargins?\b|\bmrr\b|\barr\b|\bbookings\b/, 'revenue', 'Revenue', true],
  [/\bsales\b|\bsold\b|\bsell(?:s|ing)?\b/, 'sales', 'Sales', true],
  [/\bbirthdays?\b/, 'birthdays', 'A birthday'],
  [/\bweddings?\b|\bmarried\b/, 'weddings', 'A wedding'],
  [/\bbab(?:y|ies)\b|\bborn\b/, 'births', 'A new arrival'],
  [/\banniversar/, 'anniversaries', 'Anniversary'],
  [/\bawards?\b|\bprizes?\b|\bwon\b/, 'awards', 'The award'],
  [/\bpress\b|\bpodcast\b|\bfeatured\b|\binterview/, 'press', 'In the press'],
  [/\boffsites?\b/, 'offsites', 'The offsite'],
  [/\bmilestones?\b/, 'milestones', 'A milestone'],
];
// Days that fall in one month. (Black Friday and Cyber Monday are the year's biggest day only if it was that day.)
const HOLIDAY = [
  [/christmas|\bxmas\b|new year'?s eve|holiday season/, 11], [/thanksgiving|black friday|cyber monday/, 10], [/halloween/, 9],
  [/labou?r day/, 8], [/independence day|fourth of july|4th of july/, 6], [/memorial day/, 4], [/valentine/, 1], [/new year'?s day/, 0],
];
// Words written with a capital in the middle of a sentence that are not the name of someone or something.
const PLAIN = new Set(['the', 'our', 'we', 'my', 'it', 'this', 'that', 'and', 'a', 'an', 'in', 'on', 'of', 'for', 'to', 'at', 'by', 'slash', 'i', 'im', 'ive', 'us', 'q1', 'q2', 'q3', 'q4', 'today', 'last', 'next', 'everyone', 'nobody']);

const lower = (text) => ` ${String(text).toLowerCase().replace(/[’']/g, '\'')} `;
const hasIn = (q) => (w) => !!w && w.length > 2 && new RegExp(`[^a-z0-9]${rx(w.toLowerCase())}(?:'?s)?[^a-z0-9]`).test(q);

/** Black Friday's day of November in `year` (the day after the fourth Thursday). */
const blackFriday = (year) => 1 + ((4 - new Date(year, 10, 1).getDay() + 7) % 7) + 21 + 1;

/** A thing the year records, named outright: a vendor, a place, a kind of spend, a month (or a holiday in one), a day of
 *  the week. Never a word for a kind of thing on its own. */
function specific(text, Y) {
  const q = lower(text), has = hasIn(q);
  if (/black friday|cyber monday/.test(q) && Y.spike && Y.spike.month === 10 && Y.spike.day === blackFriday(Y.year) + (/cyber/.test(q) ? 3 : 0)) return { kind: 'topic', ref: 'spike' };
  const h = HOLIDAY.find(([re]) => re.test(q));
  if (h) return { kind: 'month', ref: h[1] };
  const m = (Y.merchants || []).find((x) => has(x.name) || has(x.short) || (x.name.split(' ')[0].length >= 4 && has(x.name.split(' ')[0])));
  if (m) return { kind: 'vendor', ref: m.id };
  const c = (Y.countries || []).find((x) => has(x.name) || has(x.city));
  if (c) return { kind: 'country', ref: c.id };
  const k = (Y.mix || []).find((x) => x.id !== 'other' && (has(x.label) || has(x.id) || (x.id === 'saas' && has('software'))));
  if (k) return { kind: 'cat', ref: k.id };
  // A month by its name, or the short form of one that is not also a word. (May is a word as well as a month: it
  // is the month only where it is written as one, or said as one.)
  const mo = MONTHS_LONG.findIndex((M, i) => (i === 4
    ? /\bMay\b/.test(text) || /\b(in|of|during|since|by|until|last|this) may\b/.test(q)
    : has(M) || ([0, 1, 3, 7, 9, 10, 11].includes(i) && has(M.slice(0, 3)))));
  if (mo >= 0) return { kind: 'month', ref: mo };
  const d = DAYS_LONG.findIndex((D) => has(D));
  if (d >= 0) return { kind: 'weekday', ref: d };
  return null;
}

/** One of the year's own figures by its name ("biggest charge", "cashback"), or a kind of thing with how much of the
 *  year's money it took ("the month we spent the most", "which country did we pay the most"): never the kind alone. */
function figure(text, Y) {
  const q = lower(text), T = (ref) => ({ kind: 'topic', ref });
  if (/\bwires?\b|\bwired\b/.test(q)) return T('wires');
  if (/(biggest|largest) (charge|purchase|payment|swipe|transaction)|one swipe/.test(q)) return T('charge');
  if (/(biggest|busiest) day\b(?! of the week)|\bspike\b/.test(q)) return T('spike');
  if (/\bstreak\b|in a row/.test(q)) return T('streak');
  if (/on slash since|joined slash|years on slash|how long (have|had) we been on slash/.test(q)) return T('since');
  if (/cash ?back|\byield\b|came back|\brewards?\b/.test(q)) return T('returned');
  if (/agent calls|\bagents?\b|\bapi\b|\bmcp\b|automat/.test(q)) return T('agents');
  if (/time (on|in) slash|hours in slash|logged in|signed in/.test(q)) return T('weeks');
  if (/(peak|busiest) hour|time of day|what time|late at night|\bo'?clock\b/.test(q)) return T('hours');
  if (/cards? (we )?issued|\bissued\b|how many cards|new cards/.test(q)) return T('cards');
  if (/last year|year before|year over year|\byoy\b|compar|\bspen(d|ding|t)\b.*\bgr(ew|ow|owth)\b/.test(q)) return T('yoy');
  if (/all told|in total|total spend|whole year/.test(q)) return T('year');
  const most = /\b(most|biggest|largest|busiest|highest|top|heaviest)\b/.test(q), least = /\b(least|smallest|lowest|quietest|slowest|lightest)\b/.test(q);
  const money = /\bspen(d|ding|t)\b|\bpa(y|id|ying)\b|\bpayments?\b|\bcost\b|\bmoney\b|\bmoved\b|\bbusiest\b|\bquietest\b/.test(q);
  const cs = Y.countries || [];
  if (cs.length && /countr|abroad|overseas|internationa|foreign/.test(q)) {
    if (/furthest|farthest|far away/.test(q)) return { kind: 'country', ref: [...cs].sort((a, b) => b.miles - a.miles)[0].id };
    if (money && (most || least)) return { kind: 'country', ref: [...cs].sort((a, b) => (least ? a.amount - b.amount : b.amount - a.amount))[0].id };
    return null;
  }
  // (A vendor, or a kind of spend, is only ever as big as what was paid to it: "our biggest vendor" says enough.)
  if (most && /\bvendors?\b|\bmerchants?\b|\bsuppliers?\b/.test(q) && (Y.merchants || [])[0]) return { kind: 'vendor', ref: Y.merchants[0].id };
  if (most && /\bcategor|kind of spend/.test(q)) { const c = [...(Y.mix || [])].filter((x) => x.id !== 'other').sort((a, b) => b.share - a.share)[0]; return c ? { kind: 'cat', ref: c.id } : null; }
  if (!money || !(most || least)) return null;
  if (/day of the week|\bweekdays?\b/.test(q) && Y.daily && Y.daily.length) { const t = weekdays(Y).t; return { kind: 'weekday', ref: t.indexOf((least ? Math.min : Math.max)(...t)) }; }
  if (/\bmonths?\b/.test(q) && Y.spendM) return { kind: 'month', ref: least ? Y.spendM.indexOf(Math.min(...Y.spendM)) : Y.peakMonth };
  if (!most) return null;
  if (/\bday\b/.test(q)) return T('spike');
  if (/\bhour\b/.test(q)) return T('hours');
  return null;
}

/** What the words are about, if it is something the year does not record: { id, label, inflow }. A name the year does
 *  not know (someone's, a client's) counts too, with no label. Null when nothing of the kind is in them. */
function awayFrom(text, Y) {
  const q = lower(text);
  const a = AWAY.find(([re]) => re.test(q));
  if (a) return { id: a[1], label: a[1], inflow: !!a[3] };
  const known = new Set(PLAIN);
  const add = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).forEach((w) => w && known.add(w));
  [...MONTHS_LONG, ...DAYS_LONG, 'black', 'friday', 'cyber', 'christmas', 'xmas', 'thanksgiving', 'halloween', 'valentine', 'easter', 'new', 'year', 'eve'].forEach(add);
  (Y.merchants || []).forEach((m) => { add(m.name); add(m.short); });
  (Y.countries || []).forEach((c) => { add(c.name); add(c.city); });
  (Y.mix || []).forEach((c) => add(c.label));
  // (A sentence starts with a capital, so its first word is a name only when it is someone's: "Sarah's".)
  const toks = String(text).split(/\s+/);
  for (let i = 0; i < toks.length; i++) {
    const own = /[’']s\W*$/.test(toks[i]);
    if (i === 0 ? !own : /[.!?:;]$/.test(toks[i - 1])) continue;
    const w = toks[i].replace(/[’']s\W*$/, '').replace(/[^A-Za-z]/g, '');
    if (/^[A-Z][a-z]+$/.test(w) && !known.has(w.toLowerCase())) return { id: '', label: '', inflow: false };
  }
  return null;
}

/** What a picture Ask would show is of (ask.js notes, and asklocal.js `show`), as a stop. */
function fromShow(show, Y) {
  if (!show) return null;
  const f = String(show.focus || '').toLowerCase(), v = show.view || show.figure;
  const find = (list, keys) => list.find((x) => keys.some((k) => x[k] && String(x[k]).toLowerCase() === f)) || list.find((x) => keys.some((k) => x[k] && f && f.includes(String(x[k]).toLowerCase())));
  if (v === 'vendors') { const m = find(Y.merchants || [], ['name', 'short']) || (Y.merchants || [])[0]; return m ? { kind: 'vendor', ref: m.id } : null; }
  if (v === 'countries') { const c = find(Y.countries || [], ['name', 'city']) || [...(Y.countries || [])].sort((a, b) => b.amount - a.amount)[0]; return c ? { kind: 'country', ref: c.id } : null; }
  if (v === 'mix') { const c = find(Y.mix || [], ['label', 'id']) || Y.topCat; return c ? { kind: 'cat', ref: c.id } : null; }
  if (v === 'months') { const m = MONTHS_LONG.findIndex((M) => f.includes(M.toLowerCase())); return { kind: 'month', ref: m >= 0 ? m : Y.peakMonth }; }
  if (v === 'weekdays') { const d = DAYS_LONG.findIndex((D) => f.includes(D.toLowerCase())); return { kind: 'weekday', ref: d >= 0 ? d : weekdays(Y).t.indexOf(Math.max(...weekdays(Y).t)) }; }
  const T = { spike: 'spike', hours: 'hours', cards: 'cards', returned: 'returned', agents: 'agents', weeks: 'weeks', compare: 'yoy' }[v];
  return T ? { kind: 'topic', ref: T } : null;
}

/** One's own words, as a line under a figure: a capital, a stop at the end, no longer than WORDS. */
function tidyWords(text) {
  let s = String(text).replace(/\s+/g, ' ').trim().slice(0, WORDS);
  if (!s) return '';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return /[.!?…]$/.test(s) ? s : `${s}.`;
}

let offline = false;            // no model to reach here: everything is read on the device from now on

/**
 * Read what was typed as a stop of one's own. Resolves one of:
 *   { rec, stop, ways }: it names something the year records; the record to keep (with the visitor's words, typed
 *     as a sentence), the stop it makes, and two others like it;
 *   { away, words, mine, ways }: it is about something the year does not record (`away`: { id, label }, no label for
 *     a name it does not know): nothing is made of it here; the visitor places it (on a month, beside one of `ways`)
 *     with their `words`, or keeps it as `mine`, their words with no figure;
 *   { none: true, near, words, mine, ways }: nothing by that name; `near` when `ways` are what it is nearest to.
 * Null if it was called off. `have`: the records on the ride already. `ask`: { askServer, contextOf, answerLocal }
 * (ask.js and asklocal.js, handed in so this file does not pull them in on its own).
 */
export async function draft(text, Y, { have = [], signal, ask = null, server = true } = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim().slice(0, WORDS);
  const said = !!raw && !QUESTION.test(raw) && !/\?\s*$/.test(raw);
  const words = said && raw.split(' ').length >= 4 ? tidyWords(raw) : '';
  const mine = said && /[a-z]/i.test(raw) ? tidyWords(raw) : '';
  const sp = specific(raw, Y), away = awayFrom(raw, Y);
  // Named outright, and the year has it: its own figure, under their words. (Money coming in, from a place or a
  // vendor the year paid, is not what the year has for them: that is placed by hand.)
  const hit = sp && !(away && away.inflow) ? sp : !away && figure(raw, Y);
  if (hit) {
    const full = { ...hit, ...(words ? { words } : {}) };
    const stop = ownStop({ uid: 'draft', after: 'depart', ...full }, Y);
    if (stop) return { rec: full, stop, ways: pick([...nextTo(hit, Y), ...leadsFrom(null, Y)], Y, have, [hit], 2) };
  }
  // Nothing the year records was named. What it is nearest to is offered, never put under their words for them: the
  // model on the server says (told, if so, that the year does not record it); failing that, the device.
  const near = sp ? [sp] : [];
  if (ask && server && !offline) {
    const ac = new AbortController(), stop = () => ac.abort();
    const t = setTimeout(stop, PATIENCE);
    if (signal) signal.addEventListener('abort', stop, { once: true });
    const note = away ? `\n\n(A stop of my own for the ride through ${Y.year}. The year's data does not record ${away.label || 'this'}: say so, and show only something it does record that this could sit beside.)` : '';
    try {
      const r = await ask.askServer({ context: ask.contextOf(Y), messages: [{ role: 'user', content: raw + note }], signal: ac.signal });
      for (const n of r.notes || []) {
        if (n.t === 'show') { const s = fromShow(n.show, Y); if (s) near.push(s); }
        if (n.t === 'paths') for (const p of n.items || []) { const s = specific(`${p.label} ${p.ask}`, Y) || figure(`${p.label} ${p.ask}`, Y); if (s) near.push(s); }
      }
    } catch (err) {
      if (err && err.gone) offline = true;
    } finally {
      clearTimeout(t);
      if (signal) signal.removeEventListener('abort', stop);
    }
    if (signal && signal.aborted) return null;
  }
  // (The device reads words, not what they are about: where the year does not record it, it is not asked.)
  if (!away && near.length < 2 && ask && ask.answerLocal) {
    const A = ask.answerLocal(raw, Y);
    // (Its answer to anything it has no words for is the year in one picture: that is not a reading of the question.)
    if (A && A.show && !A.act && !/^I can only speak/.test(A.text || '')) { const s = fromShow(A.show, Y); if (s) near.push(s); }
  }
  if (away) return { away, words, mine, ways: pick(near.filter((r) => r.kind !== 'month'), Y, have, [], 2) };
  const ways = pick(near, Y, have);
  return { none: true, near: ways.length > 0, words, mine, ways: ways.length ? ways : pick(leadsFrom(null, Y), Y, have) };
}

/** A record offered (a suggestion, a way on, a month to put something on, one's words alone) as a draft, at once. */
export function draftOf(rec, Y, have = []) {
  const full = { kind: rec.kind, ref: rec.ref, ...(rec.words ? { words: rec.words } : {}) };
  const stop = ownStop({ uid: 'draft', after: 'depart', ...full }, Y);
  if (!stop) return null;
  const ways = rec.kind === 'words' ? pick(leadsFrom(null, Y), Y, have, [], 2) : pick([...nextTo(rec, Y), ...leadsFrom(null, Y)], Y, have, [rec], 2);
  return { rec: full, stop, ways };
}
