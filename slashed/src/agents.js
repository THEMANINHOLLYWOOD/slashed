// Slashed — the person's agents, flying beside them in Spatial's Fly mode.
//
// The flyers beside the plane are the person's own agents on Slash: the ones that come with the year, and any they
// add about a topic of their own. They can be talked to in the air (agentchat.js), put away and brought back.
//
//   agentsFor(Y)          → [{ id, name, role, kind: 'year' | 'own', topic?, facts: [string], hidden: bool }]
//                           the year's agents, then the person's own (oldest first), kept per year in localStorage
//   addAgent(Y, topic)    → the new agent (kind 'own'), specialised in `topic` (cut to MAX_TOPIC characters); null
//                           when MAX_UP are already up or the topic is empty. A topic already flying gives that one back.
//   removeAgent(Y, id)    a year agent is put away (hidden: true) and can come back; an own agent is deleted.
//                           → true if anything changed
//   restoreAgent(Y, id)   → the agent, up again (or already up); null when MAX_UP are already up
//   onAgents(fn)          fn(list, Y) after any change, here or in another tab; returns off()
//   MAX_UP                6, the most flyers up at once. MAX_TOPIC: 60.
//   upCount(Y), canAdd(Y), cleanTopic(text), resetAgents(Y)
//
// What is the year's and what is presentation. The year (data.js) credits agents with exactly two things: the calls
// they made (`Y.agents`: api, mcp, total) and the share of the work that ran without a hand on it (`Y.automation`).
// It has no breakdown by agent. So the year's agents here are lenses on parts of the year, named plainly for what
// they look at, and none is credited with a count it did not make. Every line in `facts` states a figure the year
// records (each is marked FIGURE below, with where it comes from); the names, the roles, the wording of each line and
// which agent shows which line are presentation, decided here. An agent of their own gets the year's lines that bear
// on its topic when the year has any, and none when it has not (agentchat.js then says so in its opening line).
//
// A year with no agent calls has no API or MCP agent (there is nothing for them to show); the three agents on its
// areas are always there, and say plainly that no calls were made.

import { MONTHS_LONG } from './data.js';
import { rankOf } from './chapters.js';
import { num, pct, usd, usdShort } from './util.js';

export const MAX_UP = 6;
export const MAX_TOPIC = 60;
const KEY = 'slashed.agents';            // { [year]: { away: [id], own: [{ id, topic, at }] } }
const FACTS = 5;                          // lines kept per agent

const nm = (m) => m.short || m.name;
const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- the year's agents

/** Where a figure ranks on Slash, as a line, or null outside the top quarter. FIGURE: Y.ranks (chapters.js rankOf). */
function rankLine(Y, key, what) {
  const r = rankOf(Y, key);
  return r ? `${r.text} for ${what}.` : null;
}

/** The agents that come with the year: one on each kind of call (when there were any), one on each area it records. */
function yearAgents(Y) {
  const A = Y.agents, out = [];
  const both = A.api > 0 && A.mcp > 0;

  if (A.api > 0) {
    out.push({
      id: 'api', name: 'API agent', role: 'Your agents’ calls to the Slash API',
      facts: [
        `Your agents made ${num(A.api)} calls straight to the API.`,                       // FIGURE: Y.agents.api
        both ? `That is ${pct(A.api / A.total)} of every agent call.`                      // FIGURE: api / total
          : 'Every agent call this year went through the API.',                            // FIGURE: mcp = 0
        rankLine(Y, 'agents', 'agent calls'),                                              // FIGURE: Y.ranks.agents
        `${pct(Y.automation)} of the work ran without a hand on it.`,                      // FIGURE: Y.automation
      ],
    });
  }
  if (A.mcp > 0) {
    out.push({
      id: 'mcp', name: 'MCP agent', role: 'Your agents’ calls through MCP',
      facts: [
        `Your agents made ${num(A.mcp)} calls through MCP.`,                                // FIGURE: Y.agents.mcp
        both ? `That is ${pct(A.mcp / A.total)} of every agent call.`                      // FIGURE: mcp / total
          : 'Every agent call this year went through MCP.',                                // FIGURE: api = 0
        both ? `With the API, ${num(A.total)} agent calls in all.` : null,                 // FIGURE: Y.agents.total
      ],
    });
  }

  const top = Y.top5[0], loyal = Y.loyal;
  out.push({
    id: 'payments', name: 'Payments agent', role: 'Payments and vendors',
    facts: [
      `${usdShort(Y.spend)} moved through Slash in ${Y.year}.`,                             // FIGURE: Y.spend
      `${nm(top)} was paid the most: ${usdShort(top.amount)}.`,                             // FIGURE: Y.top5[0]
      `${num(Y.uniqueMerchants)} different merchants were paid.`,                           // FIGURE: Y.uniqueMerchants
      loyal.months >= 6 && loyal.id !== top.id ? `${nm(loyal)} was paid ${loyal.months} months out of 12.`   // FIGURE: Y.loyal
        : `Biggest single charge: ${usdShort(Y.charge)}.`,                                  // FIGURE: Y.charge
      `Biggest day: ${Y.spike.label}, ${usdShort(Y.spike.amount)}.`,                        // FIGURE: Y.spike
    ],
  });

  const pk = argmax(Y.cardsM);
  out.push({
    id: 'cards', name: 'Cards agent', role: 'The cards you issued',
    facts: [
      Y.cards === 1 ? `One card issued in ${Y.year}.` : `${num(Y.cards)} cards issued in ${Y.year}.`,   // FIGURE: Y.cards
      Y.cards > 1 ? `${MONTHS_LONG[pk]} issued the most: ${num(Y.cardsM[pk])}.` : null,     // FIGURE: Y.cardsM
      `The first went live in ${Y.firstCardMonth}.`,                                        // FIGURE: Y.firstCardMonth
      rankLine(Y, 'issued', 'cards issued'),                                                // FIGURE: Y.ranks.issued
      Y.since ? `On Slash since ${Y.since}.` : null,                                        // FIGURE: Y.since
    ],
  });

  out.push({
    id: 'books', name: 'Books agent', role: 'Cashback, yield and automation',
    facts: [
      Y.yield ? `${usd(Y.returned)} came back: cashback and yield.`                         // FIGURE: Y.returned
        : `${usd(Y.cashback)} came back as cashback.`,                                      // FIGURE: Y.cashback
      Y.yield ? `Cashback ${usd(Y.cashback)}, treasury yield ${usd(Y.yield)}.` : null,      // FIGURE: Y.cashback, Y.yield
      Y.automation > 0 ? `${pct(Y.automation)} of the work ran without a hand on it.`       // FIGURE: Y.automation
        : `None of ${Y.year}’s work ran without a hand on it.`,                             // FIGURE: Y.automation = 0
      A.total > 0 ? `${num(A.total)} agent calls in all.`                                   // FIGURE: Y.agents.total
        : `No agent calls were made in ${Y.year}.`,                                         // FIGURE: Y.agents.total = 0
      Y.wires ? `Biggest wire in: ${usdShort(Y.wires.in)}. Out: ${usdShort(Y.wires.out)}.` : null,   // FIGURE: Y.wires
    ],
  });

  return out.map((a) => ({ ...a, kind: 'year', facts: a.facts.filter(Boolean).slice(0, FACTS) }));
}

// ---------------------------------------------------------------- an agent of their own

// The areas the year records, and the words that point at each. Which words point where is presentation; every line
// each area gives is a figure the year records.
const AREAS = [
  { re: /travel|flight|airline|hotel|trip|lodging|per diem/, lines: (Y) => catLines(Y, 'travel', 'travel') },
  { re: /software|saas|subscription|tools?\b|tech|cloud|\bai\b|licen[cs]e/, lines: (Y) => [
    `${Y.software} software vendors were paid.`,                                            // FIGURE: Y.software
    ...catLines(Y, 'saas', 'software')] },
  { re: /\bads?\b|advertis|marketing|campaign|paid social|media buy|growth/, lines: (Y) => catLines(Y, 'ads', 'ads') },
  { re: /inventory|supplier|supply|shipping|freight|logistic|wholesale|stock|goods/, lines: (Y) => catLines(Y, 'inventory', 'inventory') },
  { re: /international|abroad|countr|foreign|\bfx\b|currenc|global|cross.?border|overseas|exchange rate/, lines: (Y) => abroadLines(Y) },
  { re: /cash ?back|reward|yield|treasury|interest|points|money back/, lines: (Y) => [
    Y.yield ? `${usd(Y.returned)} came back: cashback ${usd(Y.cashback)}, yield ${usd(Y.yield)}.`   // FIGURE: Y.returned …
      : `${usd(Y.cashback)} came back as cashback.`] },                                     // FIGURE: Y.cashback
  { re: /cards?\b|employee|headcount|spend control|limits?\b/, lines: (Y) => [
    `${num(Y.cards)} card${Y.cards === 1 ? '' : 's'} issued in ${Y.year}.`] },              // FIGURE: Y.cards
  { re: /vendor|merchant|procure|purchas/, lines: (Y) => [
    `${num(Y.uniqueMerchants)} different merchants were paid.`,                             // FIGURE: Y.uniqueMerchants
    `${nm(Y.top5[0])} was paid the most: ${usdShort(Y.top5[0].amount)}.`] },               // FIGURE: Y.top5[0]
  { re: /agent|automat|\bapi\b|\bmcp\b|workflow|\bbots?\b/, lines: (Y) => [
    Y.agents.total > 0 ? `Your agents made ${num(Y.agents.total)} calls: ${num(Y.agents.api)} to the API, ${num(Y.agents.mcp)} through MCP.`   // FIGURE: Y.agents
      : `No agent calls were made in ${Y.year}.`,                                           // FIGURE: Y.agents.total = 0
    `${pct(Y.automation)} of the work ran without a hand on it.`] },                        // FIGURE: Y.automation
  { re: /budget|spend|burn|cost|expense|money|payments?\b|cash ?flow|financ|accounting|books/, lines: (Y) => [
    `${usdShort(Y.spend)} moved through Slash in ${Y.year}.`,                               // FIGURE: Y.spend
    `${MONTHS_LONG[Y.peakMonth]} was the biggest month: ${usdShort(Y.spendM[Y.peakMonth])}.`] },   // FIGURE: Y.spendM
  { re: /night|late|hours?\b|time of day|clock|weekend/, lines: (Y) => [
    `${pct(Y.lateShare)} of swipes landed between 10pm and 5am.`] },                        // FIGURE: Y.lateShare
];

/** One slice of spend, and the named merchants in it. FIGURE: Y.mix, Y.merchants. */
function catLines(Y, id, word) {
  const c = Y.mix.find((x) => x.id === id);
  const out = [];
  if (c && c.amount > 0) out.push(`${cap1(word)} took ${pct(c.share)} of spend: ${usdShort(c.amount)}.`);
  for (const m of Y.merchants.filter((x) => x.cat === id).slice(0, 2)) out.push(`${nm(m)}: ${usdShort(m.amount)}, paid ${m.months} months of 12.`);
  return out;
}

/** Money paid abroad. FIGURE: Y.countries, Y.abroad. */
function abroadLines(Y) {
  const n = Y.countries.length;
  if (!n) return [`Nothing was paid abroad in ${Y.year}.`];
  const out = [`Payments in ${n} countr${n === 1 ? 'y' : 'ies'}: ${usdShort(Y.abroad.amount)} in all.`];
  if (Y.abroad.top) out.push(`${Y.abroad.top.short || Y.abroad.top.name} took the most: ${usdShort(Y.abroad.top.amount)}.`);
  return out;
}

/** What the year records that bears on a topic, as lines (none, when it records nothing on it). */
export function topicFacts(Y, topic) {
  const T = ` ${String(topic).toLowerCase()} `;
  const out = [];
  const word = (w) => w && w.length >= 3 && new RegExp(`(^|[^a-z])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(T);
  // A merchant or a place named outright comes first.
  for (const m of Y.merchants) if (word(m.name) || word(m.short)) out.push(`${m.name}: ${usdShort(m.amount)} this year, paid ${m.months} months of 12.`);   // FIGURE: Y.merchants
  for (const c of Y.countries) if (word(c.name) || word(c.short) || word(c.city)) out.push(`${c.short || c.name}: ${usdShort(c.amount)} in ${num(c.payments)} payments.`);   // FIGURE: Y.countries
  for (const a of AREAS) if (a.re.test(T)) out.push(...a.lines(Y));
  return [...new Set(out)].slice(0, 4);
}

/** "Software spend" → "Software spend agent"; a long topic is cut at a word. */
function nameFor(topic) {
  const t = topic.replace(/\s+agents?$/i, '').trim() || topic;
  const short = t.length <= 22 ? t : `${t.slice(0, 21).replace(/\s+\S*$/, '') || t.slice(0, 21)}…`;
  return `${cap1(short)} agent`;
}

/** The topic as it sits in a sentence: "Travel" → "travel", "AWS" stays "AWS". */
export function topicWords(topic) {
  return /^[A-Z][a-z]/.test(topic) ? topic.charAt(0).toLowerCase() + topic.slice(1) : topic;
}

function ownAgent(Y, o) {
  return { id: o.id, name: nameFor(o.topic), role: `Knows about ${topicWords(o.topic)}`, kind: 'own', topic: o.topic, facts: topicFacts(Y, o.topic), hidden: false };
}

/** A topic as typed, made safe to keep and to send: one line, no control characters, at most MAX_TOPIC long. */
export function cleanTopic(text) {
  return String(text ?? '')
    .replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^["'“”‘’]+|["'“”‘’.?!:;,]+$/g, '').trim()
    .slice(0, MAX_TOPIC).trim();
}

// ---------------------------------------------------------------- kept per year

let mem = {};                              // the same, for a browser that keeps nothing (private mode)
function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object') return v; } catch (_) { /* nothing kept */ }
  return mem;
}
function stateOf(year) {
  const s = load()[year] || {};
  return {
    away: Array.isArray(s.away) ? s.away.filter((x) => typeof x === 'string') : [],
    own: Array.isArray(s.own) ? s.own.filter((o) => o && typeof o.id === 'string' && typeof o.topic === 'string' && cleanTopic(o.topic)).map((o) => ({ ...o, topic: cleanTopic(o.topic) })) : [],
  };
}
function put(year, s) {
  const all = load();
  if (!s.away.length && !s.own.length) delete all[year]; else all[year] = s;
  mem = all;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (_) { /* kept for this visit only */ }
}

// ---------------------------------------------------------------- the list, and changes to it

const listeners = new Set();
const seen = new Map();                    // year → Y, to tell listeners when another tab changes the list

export function agentsFor(Y) {
  if (!Y) return [];
  seen.set(Y.year, Y);
  const S = stateOf(Y.year);
  return [
    ...yearAgents(Y).map((a) => ({ ...a, hidden: S.away.includes(a.id) })),
    ...S.own.map((o) => ownAgent(Y, o)),
  ];
}

export const upCount = (Y) => agentsFor(Y).filter((a) => !a.hidden).length;
export const canAdd = (Y) => upCount(Y) < MAX_UP;

function emit(Y) {
  const list = agentsFor(Y);
  for (const fn of [...listeners]) { try { fn(list, Y); } catch (err) { console.error(err); } }
}

export function addAgent(Y, topic) {
  const t = cleanTopic(topic);
  if (!Y || !t) return null;
  const S = stateOf(Y.year);
  const same = S.own.find((o) => o.topic.toLowerCase() === t.toLowerCase());
  if (same) return ownAgent(Y, same);
  if (!canAdd(Y)) return null;
  const o = { id: `own-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, topic: t, at: Date.now() };
  S.own.push(o);
  put(Y.year, S);
  emit(Y);
  return ownAgent(Y, o);
}

export function removeAgent(Y, id) {
  if (!Y) return false;
  const S = stateOf(Y.year);
  if (S.own.some((o) => o.id === id)) S.own = S.own.filter((o) => o.id !== id);
  else if (yearAgents(Y).some((a) => a.id === id) && !S.away.includes(id)) S.away.push(id);
  else return false;
  put(Y.year, S);
  emit(Y);
  return true;
}

export function restoreAgent(Y, id) {
  if (!Y) return null;
  const S = stateOf(Y.year);
  const a = agentsFor(Y).find((x) => x.id === id);
  if (!a) return null;
  if (!a.hidden) return a;
  if (!canAdd(Y)) return null;
  S.away = S.away.filter((x) => x !== id);
  put(Y.year, S);
  emit(Y);
  return { ...a, hidden: false };
}

export function onAgents(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Everything back as the year has it: every agent up, none of their own. (For the page's own checks.) */
export function resetAgents(Y) {
  if (!Y) return;
  put(Y.year, { away: [], own: [] });
  emit(Y);
}

// Another tab changed the list: the agents here follow.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    mem = {};
    for (const Y of seen.values()) emit(Y);
  });
}
