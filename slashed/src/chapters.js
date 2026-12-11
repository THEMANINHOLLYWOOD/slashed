// The chapters of the rewind, as words and figures.
//
// One place decides what each chapter says and whether it appears at all, so
// the reel, the chapter index, the overview and the share poster always agree.
// A chapter (or a line inside one) drops out when its data does not exist:
//
//   clock   — dropped when the hours are evenly spread
//   map     — needs 3+ countries and a known HQ
//   agents  — needs 50+ customer-initiated calls
//   twin    — needs a business that matches 85% or better (data.js twinOf)
//
// Someone's own file (own.js, `Y.own`) has only what the file says: cards need a card column, the mix needs merchants
// that say what kind of spend they were, the clock needs times, the map a country column, and cashback has to be in
// the file. What only the platform knows (rank, agents, time signed in, the twin, a thank-you) is never there.
//
// Merchant names and wire amounts are private: they never reach the poster.

import { usd, usdShort, num, pct, hourShort, clamp, plural } from './util.js';
import { TYPES, MONTHS_LONG } from './data.js';
import { CHAPTER_MARK, TYPE_MARK } from './marks.js';

const TIER_LINE = ['It did everything.', 'Lean.', 'That’s a team.', 'That’s a department.', 'That’s a company.', 'That’s a fleet.'];

function clockLine(h) {
  const at = hourShort(h);
  if (h >= 22 || h < 5) return `Peak hour was ${at}. The day shift doesn’t see this ledger.`;
  if (h < 9) return `Peak hour was ${at}. Before the coffee landed.`;
  if (h < 18) return `Peak hour was ${at}. Business hours, for once.`;
  return `Peak hour was ${at}. Dinner could wait.`;
}

const adsShare = (Y) => (Y.mix.find((c) => c.id === 'ads') || { share: 0 }).share;

export function typeLine(Y, id) {
  if (Y.own) {
    // Someone's own file: a type whose figure is not in it says so, plainly.
    if (id === 'globetrotter' && !Y.countries.length) return 'No countries in your file.';
    if (id === 'admachine' && !Y.mixOk) return 'Your file doesn’t say which spend was ads.';
    if (id === 'nightshift' && !Y.hours) return 'No times in your file.';
    if (id === 'rocket' && Y.yoy === null) return `${usdShort(Y.spend)} in ${Y.year}. Add last year to see the climb.`;
    if (id === 'operator') return 'Agent calls live in the app, not in a file.';
  }
  // (A dealt year can have none of a type's figure, or a falling year: held up, that type's card says so plainly
  // rather than "0 countries. More stamps than your passport." or "Up -33%".)
  switch (id) {
    case 'globetrotter': return Y.countries.length ? `${plural(Y.countries.length, 'country', 'countries')}. More stamps than your passport.` : 'No stamps yet. Every payment stayed home.';
    case 'admachine': return Math.round(adsShare(Y) * 100) ? `${pct(adsShare(Y))} of your spend went to ads. The algorithm knows you.` : 'Not a dollar on ads. The algorithm hasn’t met you yet.';
    case 'saas': return Y.software ? `${plural(Y.software, 'software vendor')}. If there’s a tool for it, you’re paying for it.` : 'No software on the card. Not one subscription.';
    // (A year that IS the night type with its busiest hour in the day says what made it one, not a peak hour it never
    // had. Another type's card held up keeps its old line.)
    case 'nightshift': return Y.peakHour >= 22 || Y.peakHour < 5 ? clockLine(Y.peakHour)
      : id === Y.type ? `${pct(Y.lateShare)} of your swipes landed between 10pm and 5am. The day shift doesn’t see this ledger.` : clockLine(23);
    case 'rocket': return Y.yoy === null ? 'Zero to here in one year. Straight up.'
      : Y.yoy >= 0.005 ? `Up ${pct(Y.yoy)} on last year. Straight up.` : Y.yoy <= -0.005 ? `Down ${pct(-Y.yoy)} on last year. The next one climbs.` : 'Level with last year. The climb starts here.';
    default: return `${plural(Y.agents.total, 'call')} run by agents. You built the machine and let it work.`;
  }
}

/** The chapters as the cases show them (cases.js): what each case's label says, and the mark it grades with. */
export function caseItems(list) {
  return list.map((x) => ({
    id: x.id, kicker: x.kicker, big: x.big, rank: x.rank ? x.rank.text : x.chip || null,
    mark: (x.type && TYPE_MARK[x.type]) || CHAPTER_MARK[x.id] || null,
  }));
}

/**
 * What a type's collector card says for this year (typecards.js): the same for the overview's shelf and the reel, so
 * both are given the very same card and it is drawn once.
 */
export function typeCard(Y, id) {
  return { id, own: id === Y.type, year: Y.year, score: Math.round(((Y.scores && Y.scores[id]) || 0) * 100) / 100, line: typeLine(Y, id) };
}

/** More to say about a type: one line for each tap on its card. */
export function typeFacts(Y, id) {
  const nm = (m) => m.short || m.name;
  if (Y.own) {
    if (id === 'nightshift' && !Y.hours) return [`${Y.streak} days in a row with a payment.`];
    if (id === 'operator') return ['Agent calls are counted inside the app.', 'A file from your bank doesn’t have them.'];
  }
  switch (id) {
    case 'globetrotter': return Y.countries.slice(0, 5).map((c) => `Next stop: ${c.city}. ${num(c.miles)} miles from ${Y.own ? 'home' : 'HQ'}.`);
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

// What a slice of spend is called in a sentence.
const SPENT_ON = { ads: 'ads', saas: 'software', travel: 'travel', inventory: 'inventory' };
const FULL = { share: 0.6, late: 0.55, countries: 14, cards: 4000, years: 6 };   // what fills a stack to the top

/**
 * What a business has in common with its twin, closest first, then the one place they part, then how long the
 * twin has been here. Every fact carries the two values it compares, yours first: as words for the labels
 * under the two stacks of cards (`a`, `b`) and as the stacks' heights (`h`, 0…1). Level stacks are something
 * shared; stacks that part are the difference.
 */
export function twinFacts(Y, tw, T = Y.type) {
  const P = (v) => `${Math.round(v * 100)}%`;
  const fill = (v) => clamp(v, 0.08, 1);
  const gap = Object.fromEntries(tw.gaps.map((g) => [g.key, g.gap]));
  const same = [], part = [];
  const both = (key, f) => { same.push({ key, gap: gap[key], ...f.same, a: f.a, b: f.b, h: f.h }); if (f.part) part.push({ key, gap: gap[key], text: f.part, a: f.a, b: f.b, h: f.h }); };

  // Where the money went.
  for (const c of Y.mix) {
    const word = SPENT_ON[c.id], y = c.share, t = tw.mix[c.id];
    if (!word || Math.max(y, t) < 0.06) continue;
    const a = P(y), b = P(t), apart = Math.abs(y - t) >= 0.05 && Math.max(y, t) >= 1.5 * Math.min(y, t);
    both(c.id, {
      a, b, h: [fill(y / FULL.share), fill(t / FULL.share)],
      same: { share: true, w: 3 * Math.max(y, t), small: Math.max(y, t) < 0.12, text: a === b ? `You both put ${a} into ${word}.` : `${word[0].toUpperCase() + word.slice(1)}: ${a} of your spend, ${b} of theirs.` },
      part: apart && (t > y ? `The difference: ${b} of their spend is ${word}. ${a} of yours.` : `The difference: ${a} of your spend is ${word}. ${b} of theirs.`),
    });
  }
  // When.
  const dh = Math.min(Math.abs(Y.peakHour - tw.peakHour), 24 - Math.abs(Y.peakHour - tw.peakHour));
  const lateness = (hr) => 0.22 + (0.7 * Math.min(Math.abs(hr - 13), 24 - Math.abs(hr - 13))) / 11;   // taller, the further from midday
  const hy = hourShort(Y.peakHour), ht = hourShort(tw.peakHour);
  both('hour', {
    a: hy, b: ht, h: [lateness(Y.peakHour), lateness(tw.peakHour)],
    same: { w: dh === 0 ? 1.2 : 0.7, text: dh === 0 ? `Same peak hour: ${hy}.` : `Peak hour: ${hy} for you, ${ht} for them.` },
    part: dh >= 3 && `The difference: they peak at ${ht}. You peak at ${hy}.`,
  });
  const ly = P(Y.lateShare), lt = P(tw.lateShare);
  both('late', {
    a: ly, b: lt, h: [fill(Y.lateShare / FULL.late), fill(tw.lateShare / FULL.late)],
    same: { w: ly === lt ? 1 : 0.6, text: ly === lt ? `For both of you, ${ly} of swipes land after 10pm.` : `${ly} of your swipes land after 10pm. ${lt} of theirs.` },
    part: Math.abs(Y.lateShare - tw.lateShare) >= 0.1 && `The difference: ${lt} of their swipes land after 10pm. ${ly} of yours.`,
  });
  // How many cards, how far.
  const stack = (n) => fill(Math.log(1 + n) / Math.log(1 + FULL.cards));
  const cy = num(Y.cards), ct = num(tw.cards);
  both('cards', {
    a: cy, b: ct, h: [stack(Y.cards), stack(tw.cards)],
    same: { w: cy === ct ? 1 : 0.6, text: cy === ct ? `${cy} cards each.` : `${cy} cards for you, ${ct} for them.` },
    part: Math.max(Y.cards, tw.cards) >= 2 * Math.min(Y.cards, tw.cards) && `The difference: they run ${ct} card${tw.cards === 1 ? '' : 's'}. You run ${cy}.`,
  });
  const ny = Y.countries.length, nt = tw.countries, places = (n) => `${n} countr${n === 1 ? 'y' : 'ies'}`;
  if (Math.max(ny, nt) >= 2) {
    both('countries', {
      a: String(ny), b: String(nt), h: [fill(ny / FULL.countries), fill(nt / FULL.countries)],
      same: { w: ny === nt ? 1.4 : 0.9, text: ny === nt ? `You both paid in ${places(ny)}.` : `${places(ny)} for you, ${nt} for them.` },
      part: Math.abs(ny - nt) >= 3 && (nt === 0 ? `The difference: they never paid abroad. You paid in ${places(ny)}.`
        : ny === 0 ? `The difference: they paid in ${places(nt)}. You never paid abroad.` : `The difference: they paid in ${places(nt)}. You paid in ${ny}.`),
    });
  }
  if (Y.peakMonth === tw.peakMonth) {
    const m = MONTHS_LONG[Y.peakMonth];
    same.push({ key: 'month', gap: 0, w: 0.8, text: `You both peaked in ${m}.`, a: m.slice(0, 3), b: m.slice(0, 3), h: [0.62, 0.62] });
  }

  // The closest few (never a sliver of spend, at most two about spend), the most striking of them first, then the type,
  // then the rest; then the difference, if there is a real one (the largest), then the since. Four or five in all.
  const close = same.filter((f) => !f.small && (f.gap <= 0.75 || f.a === f.b)).sort((p, q) => p.gap - q.gap);
  const apart = part.sort((p, q) => q.gap - p.gap)[0] || null;
  const picks = [];
  let shares = 0;
  for (const f of close) {
    if (picks.length >= (apart ? 2 : 3) || (f.share && shares >= 2)) continue;
    if (apart && f.key === apart.key) continue;
    picks.push(f);
    if (f.share) shares++;
  }
  picks.sort((p, q) => q.w - p.w);
  const out = picks.slice(0, 1);
  out.push({ key: 'type', text: `Same type: ${TYPES[T].name}.`, a: null, b: null, h: [0.5, 0.5] });
  out.push(...picks.slice(1));
  if (apart) out.push(apart);
  const yours = Y.since ?? Y.year, n = Math.abs(tw.since - yours), yrs = `${n} year${n === 1 ? '' : 's'}`;
  out.push({
    key: 'since', text: `Here since ${tw.since}${n === 0 ? ', same as you' : tw.since < yours ? `, ${yrs} before you` : `, ${yrs} after you`}.`,
    a: String(yours), b: String(tw.since), h: [fill((Y.year - yours + 1) / FULL.years), fill((Y.year - tw.since + 1) / FULL.years)],
  });
  return out.map(({ text, a, b, h, key }) => ({ key, text, a, b, h }));
}

/** The rank line, or null when the business is outside the top quarter. */
export function rankChip(Y) {
  const r = Y.rank;
  if (!r) return null;
  if (r.overall <= 500) return `Top ${[10, 50, 100, 500].find((n) => r.overall <= n)} overall`;
  if (r.vSize >= 50 && r.vPct <= 25) return `Top ${Math.max(1, Math.round(r.vPct))}% in ${Y.vertical}`;
  if (r.pct <= 25) return `Top ${Math.max(1, Math.round(r.pct))}% overall`;
  return null;
}

/**
 * How one figure ranks. There are two fields to compare against — everyone on
 * the platform, and the businesses in the same vertical — and the one that flatters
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
  return { pct: n, own: inOwn, text: `Top ${n}% ${inOwn ? `in ${Y.vertical}` : 'overall'}` };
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
    out.push({ id: 'field', symbol: VERTICAL_SYMBOL[V] || 'slash', kicker: `In ${V}`, pct: n, line: `You out-moved ${100 - n}% of ${num(r.vSize)} ${V} businesses here.` });
  } else if (r && r.pct <= 25) {
    const n = Math.max(1, Math.round(r.pct));
    out.push({ id: 'field', symbol: 'slash', kicker: 'Overall', pct: n, line: `You out-moved ${100 - n}% of every business here.` });
  }
  const rest = [];
  const add = (key, symbol, kicker, stat) => {
    const k = rankOf(Y, key);
    if (k) rest.push({ id: key, symbol, kicker, pct: k.pct, line: `${stat} More than ${100 - k.pct}% of ${k.own ? V : 'everyone'}.` });
  };
  // (a count of one is no feat to brag about, however the field ranks it)
  if (Y.cards >= 2) add('issued', 'card', 'Cards issued', `${num(Y.cards)} cards.`);
  if (Y.agents && Y.agents.total >= 50) add('agents', 'bolt', 'Agent calls', `${num(Y.agents.total)} calls.`);
  if (Y.countries.length >= 3) add('map', 'pin', 'Countries', `${Y.countries.length} countries.`);
  if (Y.streak >= 14) add('streak', 'flame', 'Longest streak', `${Y.streak} days in a row.`);
  if (Y.returned) add('returned', 'coin', 'Money back', `${usd(Y.returned)} back.`);
  if (Y.hoursIn >= 2) add('hours', 'clock', 'Time signed in', `${num(Y.hoursIn)} hours.`);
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
  const own = !!Y.own;

  // 01 Volume
  out.push({
    id: 'volume', kicker: 'Volume', big: usdShort(Y.spend), value: Y.spend, fmt: usdShort,
    // (a file of a few months says which months: "from Mar 1 to May 30")
    line: own
      ? `You moved ${usdShort(Y.spend)} ${!Y.span || Y.span === 'Jan 1 – Dec 31' ? 'this year' : `from ${Y.span.replace(' – ', ' to ')}`}.`
      : `You moved ${usdShort(Y.spend)} this year.`,
    small: [`Average month: ${usdShort(Y.avgMonth)}.`, Y.wires ? `Biggest in, ${usdShort(Y.wires.in)}. Biggest out, ${usdShort(Y.wires.out)}.` : null].filter(Boolean),
    rank: rankOf(Y, 'volume'),
  });

  // 02 Spike
  out.push({
    id: 'spike', kicker: 'Biggest day', big: usdShort(Y.spike.amount), value: Y.spike.amount, fmt: usdShort,
    line: `${Y.spike.label}. One day. ${usdShort(Y.spike.amount)}.`,
    small: Y.charge ? [`Your biggest single charge was ${usdShort(Y.charge)}.`] : [],
    rank: rankOf(Y, 'spike'),
  });

  // 03 Issued (someone's own file: only when it names two cards or more)
  const n = Y.cards;
  if (!own || n >= 2) out.push({
    id: 'issued', kicker: 'Cards', big: num(n), value: n, fmt: num,
    line: n === 1 ? `One card. ${TIER_LINE[0]}` : `${num(n)} cards. ${TIER_LINE[Y.tier]}`,
    small: [own ? (Y.firstCardMonth ? `The first one paid in ${Y.firstCardMonth}.` : null) : `Your first card went live in ${Y.firstCardMonth}.`, Y.since ? `Here since ${Y.since}.` : null].filter(Boolean),
    rank: rankOf(Y, 'issued'),
  });

  // 04 Vendors — the loyal merchant leads, unless it was paid in under 6 months
  const top = Y.top5[0];
  const loyal = Y.loyal && Y.loyal.months >= 6 ? Y.loyal : null;
  const lead = loyal || top;
  const nm = (m) => m.short || m.name;
  if (!own || Y.top5.length >= 3) out.push({
    id: 'vendors', kicker: 'Top vendors',
    big: loyal ? `${loyal.months} months` : usdShort(top.amount),
    line: loyal ? `You kept ${nm(loyal)} on payroll. ${loyal.months} months.` : `${nm(top)} took the most. ${usdShort(top.amount)}.`,
    small: [`${num(Y.uniqueMerchants)} different merchants in total.`],
    rows: Y.top5.map((m) => ({ name: nm(m), logo: m.logo, amount: m.amount, k: m.amount / top.amount, lit: m.id === lead.id })),
    private: true,
  });

  // 05 Mix (someone's own file: only when its merchants say what kind of spend they were)
  const fast = Y.fastest && Y.fastest.id !== Y.topCat.id && Y.fastest.growth > 0.15 ? Y.fastest : null;
  if (!own || Y.mixOk) out.push({
    id: 'mix', kicker: 'Spend mix', big: Y.topCat.label,
    line: `${Y.topCat.label} took the year.${fast ? ` ${fast.label} is catching up.` : ''}`,
    small: [],
    parts: Y.mix.map((c) => ({ id: c.id, label: c.label, share: c.share, top: c.id === Y.topCat.id })),
  });

  // 06 Clock — dropped when no hour stands out
  if (Y.hours && Y.peakShare >= 1.5 / 24) {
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
      line: `Payments in ${Y.countries.length} countries. Farthest was ${num(far.miles)} miles from ${own ? 'home' : 'HQ'}.`,
      small: [],
      far: Y.countries.slice(0, 3).map((c) => ({ name: c.short || c.name, miles: c.miles })),
      rank: rankOf(Y, 'map'),
    });
  }

  // 08 Agents
  if (Y.agents && Y.agents.total >= 50) {
    out.push({
      id: 'agents', kicker: 'Agents', big: num(Y.agents.total), value: Y.agents.total, fmt: num,
      line: `Your agents ran ${num(Y.agents.total)} calls. You didn’t.`,
      small: [[Y.agents.api ? `${num(Y.agents.api)} API` : null, Y.agents.mcp ? `${num(Y.agents.mcp)} MCP` : null].filter(Boolean).join('. ') + '.'],
      rank: rankOf(Y, 'agents'),
    });
  }

  // Time signed in
  if (Y.hoursIn) {
    const days = Y.hoursIn / 24;
    out.push({
      id: 'hours', kicker: 'Time signed in', big: num(Y.hoursIn), value: Y.hoursIn, fmt: num, unit: 'hrs',
      line: days >= 2 ? `${num(Y.hoursIn)} hours signed in. That’s ${Math.round(days)} days of your year.` : `${plural(Y.hoursIn, 'hour')} signed in this year.`,
      // (a light year's busiest week can be under an hour: "24 minutes", never "0 hours"; from an hour up, whole hours as
      // they always were, so the fixed company's line reads as it did)
      small: [`Busiest week: ${Y.weekLabels[Y.peakWeek]}, ${Y.weeks[Y.peakWeek] < 0.95 ? plural(Math.max(1, Y.weeks[Y.peakWeek] * 60), 'minute') : plural(Y.weeks[Y.peakWeek], 'hour')}.`],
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

  // Your twin: the business that moves money most like this one (found in data.js). A place and a size, never a name.
  if (Y.twin) {
    const tw = Y.twin;
    out.push({
      id: 'twin', kicker: 'Your Wrapped twin', big: tw.city,
      line: `A ${tw.people === 1 ? 'one' : num(tw.people)}-person ${tw.vertical} business that moves money like you.`,
      small: [], chip: `${tw.match}% match`,
      facts: twinFacts(Y, tw, T),
    });
  }

  // A thank-you from a person: a letter, or a clip when there is one.
  if (Y.contact && (Y.contact.video || (Y.contact.letter || []).length)) {
    out.push({
      id: 'thanks', kicker: 'A thank you', big: Y.contact.name, line: `A word from ${Y.contact.name}.`, small: [],
      video: Y.contact.video || null, letter: Y.contact.letter || [], to: Y.first || null,
    });
  }

  // 10 Returned (someone's own file: only when cashback or interest is in it)
  if (own && Y.returned > 0 && !Y.cashback) {
    out.push({
      id: 'returned', kicker: 'Interest', big: usd(Y.returned), value: Y.returned, fmt: usd,
      line: `${usd(Y.yield)} came back. Interest.`, small: [], rank: null,
    });
  } else if (!own || Y.returned > 0) {
    out.push({
      id: 'returned', kicker: Y.yield ? 'Cashback and yield' : 'Cashback', big: usd(Y.returned), value: Y.returned, fmt: usd,
      line: Y.yield ? `${usd(Y.returned)} came back to you.` : `${usd(Y.cashback)} came back. Cashback.`,
      small: Y.yield ? [own ? `Cashback ${usd(Y.cashback)} plus interest ${usd(Y.yield)}.` : `Cashback ${usd(Y.cashback)} plus treasury yield ${usd(Y.yield)}.`] : [],
      rank: rankOf(Y, 'returned'),
    });
  }

  for (const c of out) { const su = (own && OWN_SETUP[c.id]) || SETUP[c.id]; if (su) c.setup = su; }
  return out;
}

// Someone's own file: the setups that would say "we" (the platform counted it) say it of the file instead.
const OWN_SETUP = {
  volume: ['All the money you moved.', 'Every row, added up.'],
  issued: ['You paid with a few cards.', 'Here they are, stacked.'],
};

/** What the public poster may show: type, rank, cards issued, top category, cashback. */
export function posterFacts(Y, type = null) {
  const T = type && TYPES[type] ? type : Y.type;
  return {
    year: Y.year, type: T, name: TYPES[T].name, chip: rankChip(Y),
    rows: [
      Y.cards != null && (!Y.own || Y.cards >= 2) ? { k: Y.own ? 'Cards' : 'Cards issued', v: num(Y.cards) } : null,
      !Y.own || Y.mixOk ? { k: 'Top category', v: Y.topCat.label } : null,
      Y.cashback != null && (!Y.own || Y.cashback > 0) ? { k: 'Cashback', v: usd(Y.cashback) } : null,
    ].filter(Boolean),
  };
}

// ---------------------------------------------------------------- chapter cards
//
// The index: one card per chapter, shown when the reel ends and on the overview.
// Each is a button carrying `data-act="chapter"` and `data-id`.
//
// They are made like the real thing: a black metal card at a card's own
// proportion (85.6 x 54 mm), with the chapter laser-etched into it the way a
// card carries its number, expiry and name — the coating cut away to
// bright metal underneath. Etched marks are `.eng`; their light moves with the
// card (see tiltCards below).

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The contactless mark, as on the back of the card: four arcs, opening to the right.
const WAVES = '<svg class="cc-nfc eng-s" viewBox="0 0 16 16" aria-hidden="true">' +
  [3.2, 6, 8.8, 11.6].map((r, i) => `<path d="M${(2.2 + i * 2.8).toFixed(1)} ${(8 - r * 0.62).toFixed(2)}a${r} ${r} 0 0 1 0 ${(r * 1.24).toFixed(2)}"/>`).join('') + '</svg>';
// The brand mark: one stroke.
const MARK = '<svg class="cc-mark eng-s" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.6 2.6 5.4 13.4"/></svg>';

/**
 * `holder` and `year` finish the card the way a real one is finished: a name
 * along the foot and a date at its end. Without them it is the chapter alone.
 */
export function chapterCards(list, { now = null, holder = '', year = null } = {}) {
  const foot = holder || year
    ? `<span class="cc-foot"><span class="eng">${escHtml(holder)}</span>${year ? `<span class="eng cc-yr"><i>FY</i>${String(year).slice(-2)}</span>` : ''}</span>`
    : '';
  return `<div class="cc-grid">${list.map((c, i) => `
    <button class="cc${foot ? ' full' : ''}${c.id === now ? ' now' : ''}" data-act="chapter" data-id="${c.id}" style="--i:${i};--len:${Math.max(5, c.big.length)};--kl:${Math.max(10, c.kicker.length)}" aria-label="${escHtml(c.kicker)}: ${escHtml(c.big)}">
      <span class="cc-top"><span class="cc-k"><i class="eng-g">${String(i + 1).padStart(2, '0')}</i><span class="eng">${escHtml(c.kicker)}</span></span>${foot ? MARK : ''}</span>
      <span class="cc-mid"><b class="cc-v eng">${escHtml(c.big)}</b>${foot ? WAVES : ''}</span>
      ${foot}
    </button>`).join('')}</div>`;
}

/**
 * The metal's grain: a small tile of brushed streaks, drawn once and shared by
 * every card through a custom property on the page.
 */
function brushed() {
  // Registered, so a card's light and lift can be animated (the launch into a chapter, hub.js), not only set.
  if (window.CSS && CSS.registerProperty) {
    for (const [name, initialValue] of [['--mx', '50'], ['--my', '30'], ['--lift', '0']]) {
      try { CSS.registerProperty({ name, syntax: '<number>', inherits: true, initialValue }); } catch (_) { /* already registered */ }
    }
  }
  const root = document.documentElement;
  if (root.style.getPropertyValue('--brush')) return;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Fine and faint: brushed steel under a black coat reads as a sheen that runs one way, not as stripes.
  for (let i = 0; i < 1400; i++) {
    const y = rnd() * 64, x = rnd() * 256, w = 20 + rnd() * 120, v = rnd(), h = 0.35 + rnd() * 0.4;
    g.fillStyle = v > 0.5 ? `rgba(244,247,255,${(0.006 + rnd() * 0.014).toFixed(4)})` : `rgba(0,0,0,${(0.012 + rnd() * 0.025).toFixed(4)})`;
    g.fillRect(x, y, w, h);
    g.fillRect(x - 256, y, w, h);   // and wrapped, so the tile repeats without a seam
  }
  root.style.setProperty('--brush', `url(${c.toDataURL('image/png')})`);
}

/**
 * Cards answer a hand. Under a cursor a card leans toward it, lifts a little
 * and the light runs across its metal; let go and it settles back. Every
 * number is carried by a damped spring (no keyframes, no easing curves), so a
 * card never jumps however fast the cursor goes, and it comes to rest without
 * a wobble. A finger presses the card down instead. Call once on a container;
 * it handles every `.cc` inside, now or later.
 */
export function tiltCards(root) {
  if (root.dataset.tilt) return;
  root.dataset.tilt = '1';
  brushed();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const live = new Map();
  const TILT_X = 9, TILT_Y = 7;   // degrees at the very edge of the card: enough to catch the light, never a flip
  let raf = 0, last = 0, hovered = null;

  const of = (el) => {
    let s = live.get(el);
    if (!s) {
      s = { rx: 0, ry: 0, l: 0, p: 0, v: [0, 0, 0, 0], t: [0, 0, 0, 0], mx: 50, my: 30, tmx: 50, tmy: 30 };
      live.set(el, s);
    }
    return s;
  };
  const rest = (el) => { const s = live.get(el); if (s) { s.t[0] = s.t[1] = s.t[2] = 0; s.tmx = 50; s.tmy = 30; } };
  const write = (el, s) => {
    const st = el.style;
    st.setProperty('--rx', s.rx.toFixed(3));
    st.setProperty('--ry', s.ry.toFixed(3));
    st.setProperty('--lift', s.l.toFixed(4));
    st.setProperty('--press', s.p.toFixed(4));
    st.setProperty('--mx', s.mx.toFixed(2));
    st.setProperty('--my', s.my.toFixed(2));
  };
  const step = (now) => {
    const dt = Math.min(0.034, last ? (now - last) / 1000 : 0.016);
    last = now;
    for (const [el, s] of live) {
      if (!el.isConnected) { live.delete(el); continue; }
      // Critically damped springs: k is the stiffness, 2√k the damping that lands without overshoot.
      const keys = ['rx', 'ry', 'l', 'p'], K = [120, 120, 160, 420];
      let busy = false;
      keys.forEach((k, i) => {
        const a = K[i] * (s.t[i] - s[k]) - 2 * Math.sqrt(K[i]) * s.v[i];
        s.v[i] += a * dt;
        s[k] += s.v[i] * dt;
        if (Math.abs(s.t[i] - s[k]) > 1e-3 || Math.abs(s.v[i]) > 1e-3) busy = true;
      });
      const kk = 1 - Math.exp(-10 * dt);
      s.mx += (s.tmx - s.mx) * kk; s.my += (s.tmy - s.my) * kk;
      if (Math.abs(s.tmx - s.mx) > 0.05 || Math.abs(s.tmy - s.my) > 0.05) busy = true;
      write(el, s);
      if (!busy && s.t[2] === 0 && s.t[3] === 0) { live.delete(el); }
    }
    raf = live.size ? requestAnimationFrame(step) : 0;
    if (!raf) last = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(step); };

  root.addEventListener('pointermove', (e) => {
    const el = e.target.closest ? e.target.closest('.cc') : null;
    if (hovered && hovered !== el) { rest(hovered); kick(); }
    hovered = e.pointerType === 'touch' ? null : el;
    if (!hovered) return;
    const r = el.getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width, 0, 1), y = clamp((e.clientY - r.top) / r.height, 0, 1);
    const s = of(el);
    if (!calm) { s.t[1] = (x - 0.5) * 2 * TILT_X; s.t[0] = (0.5 - y) * 2 * TILT_Y; }
    s.t[2] = 1;
    s.tmx = x * 100; s.tmy = y * 100;
    kick();
  }, { passive: true });
  root.addEventListener('pointerleave', () => { if (hovered) rest(hovered); hovered = null; kick(); }, { passive: true });
  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest ? e.target.closest('.cc') : null;
    if (!el) return;
    of(el).t[3] = 1;
    kick();
    const up = () => { const s = live.get(el); if (s) s.t[3] = 0; kick(); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointerup', up, { passive: true });
    addEventListener('pointercancel', up, { passive: true });
  }, { passive: true });
}
