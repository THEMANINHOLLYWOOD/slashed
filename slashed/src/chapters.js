// The chapters of the rewind, as words and figures.
//
// One place decides what each chapter says and whether it appears at all, so
// the reel, the chapter index, the overview and the share poster always agree.
// A chapter (or a line inside one) drops out when its data does not exist:
//
//   clock   — dropped when the hours are evenly spread
//   map     — needs 3+ countries and a known HQ
//   agents  — needs 50+ customer-initiated calls
//
// Merchant names and wire amounts are private: they never reach the poster.

import { usd, usdShort, num, pct, hourShort } from './util.js';
import { TYPES, MONTHS_LONG } from './data.js';

const TIER_LINE = ['It did everything.', 'Lean.', 'That’s a team.', 'That’s a department.', 'That’s a company.', 'That’s a fleet.'];

function clockLine(h) {
  const at = hourShort(h);
  if (h >= 22 || h < 5) return `Peak hour was ${at}. The day shift doesn’t see this ledger.`;
  if (h < 9) return `Peak hour was ${at}. Before the coffee landed.`;
  if (h < 18) return `Peak hour was ${at}. Business hours, for once.`;
  return `Peak hour was ${at}. Dinner could wait.`;
}

export function typeLine(Y, id) {
  switch (id) {
    case 'globetrotter': return `Payments in ${Y.countries.length} countries. Your card has more stamps than your passport.`;
    case 'admachine': return `${pct(Y.mix[0].share)} of your spend went to ads. The algorithm knows you by name.`;
    case 'saas': return `${Y.software} software vendors. If there’s a tool for it, you’re paying for it.`;
    case 'nightshift': return clockLine(Y.peakHour >= 22 || Y.peakHour < 5 ? Y.peakHour : 23);
    case 'rocket': return Y.yoy === null ? 'Zero to here in one year. Straight up.' : `Up ${pct(Y.yoy)} on last year. Straight up.`;
    default: return `${num(Y.agents.total)} calls run by agents. You built the machine and let it work.`;
  }
}

/** More to say about a type: one line for each tap on its card. */
export function typeFacts(Y, id) {
  const nm = (m) => m.short || m.name;
  switch (id) {
    case 'globetrotter': return Y.countries.slice(0, 5).map((c) => `Next stop: ${c.city}. ${num(c.miles)} miles from HQ.`);
    case 'admachine': return Y.merchants.filter((m) => m.cat === 'ads').slice(0, 3).map((m) => `${nm(m)}: ${usdShort(m.amount)} this year.`);
    case 'saas': return [`${Y.software} software vendors on the books.`, ...Y.merchants.filter((m) => m.cat === 'saas').slice(0, 3).map((m) => `${nm(m)}: paid ${m.months} months out of 12.`)];
    case 'nightshift': return [`${pct(Y.lateShare)} of swipes landed between 10pm and 5am.`, `Busiest hour: ${hourShort(Y.peakHour)}.`, `${Y.streak} days in a row with a swipe.`];
    case 'rocket': return [
      Y.yoy === null ? `${usdShort(Y.spend)} in year one.` : `${usdShort(Y.spend)} this year, up from ${usdShort(Y.spend / (1 + Y.yoy))}.`,
      `Biggest month: ${MONTHS_LONG[Y.peakMonth]}, ${usdShort(Y.spendM[Y.peakMonth])}.`,
      `Biggest day: ${Y.spike.label}, ${usdShort(Y.spike.amount)}.`];
    default: return [`${num(Y.agents.api)} calls straight to the API.`, `${num(Y.agents.mcp)} calls through MCP.`, `${pct(Y.automation)} of the work ran without a hand on it.`];
  }
}

/** The rank line, or null when the business is outside the top quarter. */
export function rankChip(Y) {
  const r = Y.rank;
  if (!r) return null;
  if (r.overall <= 500) return `Top ${[10, 50, 100, 500].find((n) => r.overall <= n)} on Slash`;
  if (r.vSize >= 50 && r.vPct <= 25) return `Top ${Math.max(1, Math.round(r.vPct))}% in ${Y.vertical}`;
  if (r.pct <= 25) return `Top ${Math.max(1, Math.round(r.pct))}% on Slash`;
  return null;
}

/**
 * How one figure ranks. There are two fields to compare against — everyone on
 * Slash, and the businesses in the same vertical — and the one that flatters
 * more is the one shown. Outside the top quarter there is nothing to say.
 */
export function rankOf(Y, key) {
  const r = Y.ranks && Y.ranks[key];
  if (!r) return null;
  const [all, own] = r;
  const inOwn = !!Y.rank && Y.rank.vSize >= 50 && own != null && own <= all;
  const p = inOwn ? own : all;
  if (p == null || p > 25) return null;
  const n = Math.max(1, Math.round(p));
  return { pct: n, own: inOwn, text: `Top ${n}% ${inOwn ? `in ${Y.vertical}` : 'on Slash'}` };
}

// What goes in the sealed pouch for each vertical (see sealed.js for the shapes).
const VERTICAL_SYMBOL = { 'e-commerce': 'bag', retail: 'bag', marketing: 'megaphone', agency: 'megaphone', software: 'brackets', saas: 'brackets', travel: 'plane', logistics: 'plane' };

/**
 * Where this business stands, a figure at a time: first against its own
 * vertical as a whole, then each thing it did that put it in the top quarter.
 * Every entry names the shape that stands for it.
 */
export function fieldFeats(Y) {
  const out = [];
  const r = Y.rank, V = Y.vertical;
  if (r && r.vSize >= 50 && r.vPct <= 25) {
    const n = Math.max(1, Math.round(r.vPct));
    out.push({ id: 'field', symbol: VERTICAL_SYMBOL[V] || 'slash', kicker: `In ${V}`, pct: n, line: `${num(r.vSize)} ${V} businesses on Slash. You out-moved ${100 - n}% of them.` });
  } else if (r && r.pct <= 25) {
    const n = Math.max(1, Math.round(r.pct));
    out.push({ id: 'field', symbol: 'slash', kicker: 'On Slash', pct: n, line: `You out-moved ${100 - n}% of every business on Slash.` });
  }
  const rest = [];
  const add = (key, symbol, kicker, stat) => {
    const k = rankOf(Y, key);
    if (k) rest.push({ id: key, symbol, kicker, pct: k.pct, line: `${stat} More than ${100 - k.pct}% of ${k.own ? V : 'Slash'}.` });
  };
  add('issued', 'card', 'Cards issued', `${num(Y.cards)} cards.`);
  if (Y.agents.total >= 50) add('agents', 'bolt', 'Agent calls', `${num(Y.agents.total)} calls.`);
  if (Y.countries.length >= 3) add('map', 'pin', 'Countries', `${Y.countries.length} countries.`);
  if (Y.streak >= 14) add('streak', 'flame', 'Longest streak', `${Y.streak} days in a row.`);
  add('returned', 'coin', 'Money back', `${usd(Y.returned)} back.`);
  if (Y.hoursIn) add('hours', 'clock', 'Time on Slash', `${num(Y.hoursIn)} hours.`);
  rest.sort((p, q) => p.pct - q.pct);
  return out.concat(rest).slice(0, 4);
}

// The sentence that stands alone on screen before each chapter's figure.
const SETUP = {
  volume: ['Money moved this year.', 'We kept count.'],
  spike: ['One day stood above the rest.', null],
  issued: ['You issued a few cards.', 'We stacked them.'],
  vendors: ['Some vendors never left.', 'Month after month.'],
  mix: ['Here’s where it all went.', null],
  clock: ['There is an hour that is yours.', null],
  map: ['Your money travelled.', 'Further than you did, probably.'],
  agents: ['You weren’t the only one working.', null],
  hours: ['You spent some time with us.', 'We noticed.'],
  standing: ['All of that makes you a type.', null],
  field: ['Then we looked at everyone else.', null],
  twin: ['Don’t panic, but there is another you.', 'Financially speaking.'],
  thanks: ['Someone wants to say thanks.', null],
  returned: ['And some of it came back.', null],
};

/**
 * The chapters this business gets, in order. `type` overrides the computed
 * business type (used to preview the other five).
 */
export function chapters(Y, { type = null } = {}) {
  const out = [];
  const T = type && TYPES[type] ? type : Y.type;

  // 01 Volume
  out.push({
    id: 'volume', kicker: 'Volume', big: usdShort(Y.spend), value: Y.spend, fmt: usdShort,
    line: `You moved ${usdShort(Y.spend)} through Slash this year.`,
    small: [`Average month: ${usdShort(Y.avgMonth)}.`, Y.wires ? `Biggest in, ${usdShort(Y.wires.in)}. Biggest out, ${usdShort(Y.wires.out)}.` : null].filter(Boolean),
    rank: rankOf(Y, 'volume'),
  });

  // 02 Spike
  out.push({
    id: 'spike', kicker: 'Biggest day', big: usdShort(Y.spike.amount), value: Y.spike.amount, fmt: usdShort,
    line: `${Y.spike.label}. One day. ${usdShort(Y.spike.amount)}.`,
    small: [`Your biggest single charge was ${usdShort(Y.charge)}.`],
    rank: rankOf(Y, 'spike'),
  });

  // 03 Issued
  const n = Y.cards;
  out.push({
    id: 'issued', kicker: 'Cards', big: num(n), value: n, fmt: num,
    line: n === 1 ? `One card. ${TIER_LINE[0]}` : `${num(n)} cards. ${TIER_LINE[Y.tier]}`,
    small: [`Your first card went live in ${Y.firstCardMonth}.`, Y.since ? `On Slash since ${Y.since}.` : null].filter(Boolean),
    rank: rankOf(Y, 'issued'),
  });

  // 04 Vendors — the loyal merchant leads, unless it was paid in under 6 months
  const top = Y.top5[0];
  const loyal = Y.loyal.months >= 6 ? Y.loyal : null;
  const lead = loyal || top;
  const nm = (m) => m.short || m.name;
  out.push({
    id: 'vendors', kicker: 'Top vendors',
    big: loyal ? `${loyal.months} months` : usdShort(top.amount),
    line: loyal ? `You kept ${nm(loyal)} on payroll. ${loyal.months} months.` : `${nm(top)} took the most. ${usdShort(top.amount)}.`,
    small: [`${num(Y.uniqueMerchants)} different merchants in total.`],
    rows: Y.top5.map((m) => ({ name: nm(m), amount: m.amount, k: m.amount / top.amount, lit: m.id === lead.id })),
    private: true,
  });

  // 05 Mix
  const fast = Y.fastest && Y.fastest.id !== Y.topCat.id && Y.fastest.growth > 0.15 ? Y.fastest : null;
  out.push({
    id: 'mix', kicker: 'Spend mix', big: Y.topCat.label,
    line: `${Y.topCat.label} took the year.${fast ? ` ${fast.label} is catching up.` : ''}`,
    small: [],
    parts: Y.mix.map((c) => ({ id: c.id, label: c.label, share: c.share, top: c.id === Y.topCat.id })),
  });

  // 06 Clock — dropped when no hour stands out
  if (Y.peakShare >= 1.5 / 24) {
    out.push({
      id: 'clock', kicker: 'Peak hour', big: hourShort(Y.peakHour),
      line: clockLine(Y.peakHour),
      small: [`Your hardest quarter was Q${Y.hardestQuarter}.`, Y.streak >= 14 ? `${Y.streak} days in a row with a card swipe.` : null].filter(Boolean),
    });
  }

  // 07 Map
  if (Y.hq && Y.countries.length >= 3) {
    const far = Y.countries[0];
    out.push({
      id: 'map', kicker: 'Countries', big: String(Y.countries.length), value: Y.countries.length, fmt: num,
      line: `Payments in ${Y.countries.length} countries. Farthest was ${num(far.miles)} miles from HQ.`,
      small: [],
      far: Y.countries.slice(0, 3).map((c) => ({ name: c.short || c.name, miles: c.miles })),
      rank: rankOf(Y, 'map'),
    });
  }

  // 08 Agents
  if (Y.agents.total >= 50) {
    out.push({
      id: 'agents', kicker: 'Agents', big: num(Y.agents.total), value: Y.agents.total, fmt: num,
      line: `Your agents ran ${num(Y.agents.total)} calls. You didn’t.`,
      small: [[Y.agents.api ? `${num(Y.agents.api)} API` : null, Y.agents.mcp ? `${num(Y.agents.mcp)} MCP` : null].filter(Boolean).join('. ') + '.'],
      rank: rankOf(Y, 'agents'),
    });
  }

  // Time on Slash
  if (Y.hoursIn) {
    const days = Y.hoursIn / 24;
    out.push({
      id: 'hours', kicker: 'Time on Slash', big: num(Y.hoursIn), value: Y.hoursIn, fmt: num, unit: 'hrs',
      line: days >= 2 ? `${num(Y.hoursIn)} hours inside Slash. That’s ${Math.round(days)} days of your year.` : `${num(Y.hoursIn)} hours inside Slash this year.`,
      small: [`Busiest week: ${Y.weekLabels[Y.peakWeek]}, ${num(Y.weeks[Y.peakWeek])} hours.`],
      rank: rankOf(Y, 'hours'),
    });
  }

  // 09 Standing — the one people post
  out.push({
    id: 'standing', kicker: 'Your type', big: TYPES[T].name, type: T,
    line: typeLine(Y, T),
    small: [],
    chip: rankChip(Y),
  });

  // How it stacks up: one sealed pouch, and what is in it changes with each thing they did.
  const feats = fieldFeats(Y);
  if (feats.length >= 2) {
    out.push({
      id: 'field', kicker: feats[0].kicker, big: `Top ${feats[0].pct}%`, pct: feats[0].pct,
      line: feats[0].line, small: [], feats, rank: { pct: feats[0].pct, text: rankChip(Y) || `Top ${feats[0].pct}%` },
    });
  }

  // Your twin: the business that moves money most like this one. A place and a size, never a name.
  if (Y.twin) {
    const tw = Y.twin;
    out.push({
      id: 'twin', kicker: 'Your Slashed twin', big: tw.city,
      line: `A ${tw.people}-person ${Y.vertical} business in ${tw.city}, ${tw.region} moves money almost exactly like you.`,
      small: [],
      facts: [
        `Same type: ${TYPES[T].name}.`,
        `Same peak hour: ${hourShort(Y.peakHour)}.`,
        `Same top category: ${Y.topCat.label}, within two points.`,
        `On Slash since ${tw.since}.`,
      ],
    });
  }

  // A thank-you from a person: a letter, or a clip when there is one.
  if (Y.contact && (Y.contact.video || (Y.contact.letter || []).length)) {
    out.push({
      id: 'thanks', kicker: 'A thank you', big: Y.contact.name, line: `A word from ${Y.contact.name}.`, small: [],
      video: Y.contact.video || null, letter: Y.contact.letter || [], to: Y.first || null,
    });
  }

  // 10 Returned
  out.push({
    id: 'returned', kicker: Y.yield ? 'Cashback and yield' : 'Cashback', big: usd(Y.returned), value: Y.returned, fmt: usd,
    line: Y.yield ? `${usd(Y.returned)} came back to you.` : `${usd(Y.cashback)} came back. Cashback.`,
    small: Y.yield ? [`Cashback ${usd(Y.cashback)} plus treasury yield ${usd(Y.yield)}.`] : [],
    rank: rankOf(Y, 'returned'),
  });

  for (const c of out) { const su = SETUP[c.id]; if (su) c.setup = su; }
  return out;
}

/** What the public poster may show: type, rank, cards issued, top category, cashback. */
export function posterFacts(Y, type = null) {
  const T = type && TYPES[type] ? type : Y.type;
  return {
    year: Y.year, type: T, name: TYPES[T].name, chip: rankChip(Y),
    rows: [
      { k: 'Cards issued', v: num(Y.cards) },
      { k: 'Top category', v: Y.topCat.label },
      { k: 'Cashback', v: usd(Y.cashback) },
    ],
  };
}

// ---------------------------------------------------------------- chapter cards
//
// The index: one small card per chapter, shown when the reel ends and on the
// overview. Each is a button carrying `data-act="chapter"` and `data-id`.

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function chapterCards(list, { now = null } = {}) {
  return `<div class="cc-grid">${list.map((c, i) => `
    <button class="cc${c.id === now ? ' now' : ''}" data-act="chapter" data-id="${c.id}" style="--i:${i};--len:${Math.max(5, c.big.length)}" aria-label="${escHtml(c.kicker)}: ${escHtml(c.big)}">
      <span class="cc-k"><i>${String(i + 1).padStart(2, '0')}</i>${escHtml(c.kicker)}</span>
      <b class="cc-v">${escHtml(c.big)}</b>
    </button>`).join('')}</div>`;
}

/**
 * Cards lean toward the pointer and a band of light follows it across the
 * metal. Call once on a container; it handles every `.cc` inside, now or later.
 */
export function tiltCards(root) {
  if (root.dataset.tilt) return;
  root.dataset.tilt = '1';
  const reset = (el) => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); el.classList.remove('lit'); };
  let last = null;
  root.addEventListener('pointermove', (e) => {
    const el = e.target.closest ? e.target.closest('.cc') : null;
    if (last && last !== el) reset(last);
    last = el;
    if (!el || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    el.classList.add('lit');
  }, { passive: true });
  root.addEventListener('pointerleave', () => { if (last) reset(last); last = null; }, { passive: true });
}
