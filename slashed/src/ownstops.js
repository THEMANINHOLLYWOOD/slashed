// Slashed — Story: stops of your own.
//
// Out of the train at a stop (journey.js, `getOut`), the visitor can add a stop of their own to the ride, after the
// one they are standing at: one of three that stop suggests, or one typed in. What is typed is read the way Ask
// reads a question: a vendor, a country or a city, a month, a day of the week, a kind of spend or one of the year's
// own figures, named outright; failing that, the model on the server is asked what it is about (ask.js,
// `askServer`, which answers with what it would show), and where there is no model to reach, the device reads it
// (asklocal.js, `answerLocal`). Either way the stop takes its figure from the year itself, never from what was
// typed or said back, so it is always right. Typed as a sentence ("We opened in Sydney in June"), it keeps the
// visitor's own words as its line.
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
//   draft(text, Y, { signal, offline }) → { rec, stop, ways } or { none: true, ways }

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
const valid = (r) => !!r && typeof r === 'object' && typeof r.uid === 'string' && typeof r.after === 'string' && typeof r.kind === 'string' && !!KINDS[r.kind];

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
  const P = KINDS[rec.kind](Y, rec.ref);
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
  const P = KINDS[rec.kind] && KINDS[rec.kind](Y, rec.ref);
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

/** What was named outright, if anything: a vendor, a place, a kind of spend, a month, a day or one of the year's figures. */
function named(text, Y) {
  const q = ` ${text.toLowerCase().replace(/[’']/g, '\'')} `;
  const has = (w) => !!w && w.length > 2 && new RegExp(`[^a-z0-9]${rx(w.toLowerCase())}(?:'?s)?[^a-z0-9]`).test(q);
  const m = (Y.merchants || []).find((x) => has(x.name) || has(x.short) || (x.name.split(' ')[0].length >= 4 && has(x.name.split(' ')[0])));
  if (m) return { kind: 'vendor', ref: m.id };
  const c = (Y.countries || []).find((x) => has(x.name) || has(x.city));
  if (c) return { kind: 'country', ref: c.id };
  const k = (Y.mix || []).find((x) => x.id !== 'other' && (has(x.label) || has(x.id) || (x.id === 'saas' && has('software'))));
  if (k) return { kind: 'cat', ref: k.id };
  // Abroad without a place named: the farthest, if that is what was asked; otherwise where most of it went.
  if ((Y.countries || []).length && /countr|abroad|overseas|internationa|foreign|furthest|farthest/.test(q)) {
    const cs = [...Y.countries].sort(/furthest|farthest|far away/.test(q) ? (a, b) => b.miles - a.miles : (a, b) => b.amount - a.amount);
    return { kind: 'country', ref: cs[0].id };
  }
  if (/wires?\b|wired/.test(q)) return { kind: 'topic', ref: 'wires' };
  if (/biggest (charge|purchase|payment|swipe|transaction)|largest (charge|purchase|payment|swipe)|one swipe/.test(q)) return { kind: 'topic', ref: 'charge' };
  if (/biggest day|busiest day|best day|black friday|single day|\bspike\b/.test(q)) return { kind: 'topic', ref: 'spike' };
  // A month by its name, or the short form of one that is not also a word. (May is a word as well as a month: it
  // is the month only where it is written as one, or said as one.)
  const mo = MONTHS_LONG.findIndex((M, i) => (i === 4
    ? /\bMay\b/.test(text) || /\b(in|of|during|since|by|until|last|this) may\b/.test(q)
    : has(M) || ([0, 1, 3, 7, 9, 10, 11].includes(i) && has(M.slice(0, 3)))));
  if (mo >= 0) return { kind: 'month', ref: mo };
  const d = DAYS_LONG.findIndex((D) => has(D));
  if (d >= 0) return { kind: 'weekday', ref: d };
  if (/streak|in a row/.test(q)) return { kind: 'topic', ref: 'streak' };
  if (/on slash since|joined|how long have we|years on slash|since we started/.test(q)) return { kind: 'topic', ref: 'since' };
  if (/cash ?back|yield|came back|rewards?\b|returned/.test(q)) return { kind: 'topic', ref: 'returned' };
  if (/agents?\b|\bapi\b|\bmcp\b|automat/.test(q)) return { kind: 'topic', ref: 'agents' };
  if (/time (on|in) slash|hours in|logged in|sessions?\b/.test(q)) return { kind: 'topic', ref: 'weeks' };
  if (/peak hour|time of day|what time|late at night|\bo'?clock\b|\bhours?\b/.test(q)) return { kind: 'topic', ref: 'hours' };
  if (/\bcards?\b|issued/.test(q)) return { kind: 'topic', ref: 'cards' };
  if (/last year|year before|growth|grew|\byoy\b|compar/.test(q)) return { kind: 'topic', ref: 'yoy' };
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
 * Read what was typed as a stop of one's own. Resolves { rec, stop, ways } (the record to keep, the stop it makes and
 * what else to offer), or { none: true, ways } when the year has nothing by that name. `have`: the records on the
 * ride already. `ask`: { askServer, contextOf, answerLocal } (ask.js and asklocal.js, handed in so this file does
 * not pull them in on its own).
 */
export async function draft(text, Y, { have = [], signal, ask = null, server = true } = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim().slice(0, WORDS);
  const words = !QUESTION.test(raw) && !/\?\s*$/.test(raw) && raw.split(' ').length >= 4 ? tidyWords(raw) : '';
  let rec = named(raw, Y), more = [];
  // Nothing named outright: the model on the server says what it would show for it; failing that, the device does.
  if (!rec && ask && server && !offline) {
    const ac = new AbortController(), stop = () => ac.abort();
    const t = setTimeout(stop, PATIENCE);
    if (signal) signal.addEventListener('abort', stop, { once: true });
    try {
      const r = await ask.askServer({ context: ask.contextOf(Y), messages: [{ role: 'user', content: raw }], signal: ac.signal });
      for (const n of r.notes || []) {
        if (n.t === 'show' && !rec) rec = fromShow(n.show, Y);
        if (n.t === 'paths') more = n.items.map((p) => named(`${p.label} ${p.ask}`, Y)).filter(Boolean);
      }
    } catch (err) {
      if (err && err.gone) offline = true;
    } finally {
      clearTimeout(t);
      if (signal) signal.removeEventListener('abort', stop);
    }
    if (signal && signal.aborted) return null;
  }
  if (!rec && ask && ask.answerLocal) {
    const A = ask.answerLocal(raw, Y);
    // (Its answer to anything it has no words for is the year in one picture: that is not a reading of the question.)
    if (A && A.show && !A.act && !/^I can only speak/.test(A.text || '')) rec = fromShow(A.show, Y);
  }
  if (!rec) return { none: true, ways: pick(leadsFrom(null, Y), Y, have) };
  const full = { ...rec, ...(words ? { words } : {}) };
  const stop = ownStop({ uid: 'draft', after: 'depart', ...full }, Y);
  if (!stop) return { none: true, ways: pick(leadsFrom(null, Y), Y, have) };
  return { rec: full, stop, ways: pick([...more, ...nextTo(rec, Y), ...leadsFrom(null, Y)], Y, have, [rec], 2) };
}

/** A record offered (a suggestion, a way on) as a draft, at once. */
export function draftOf(rec, Y, have = []) {
  const stop = ownStop({ uid: 'draft', after: 'depart', ...rec }, Y);
  return stop ? { rec: { kind: rec.kind, ref: rec.ref }, stop, ways: pick([...nextTo(rec, Y), ...leadsFrom(null, Y)], Y, have, [rec], 2) } : null;
}
