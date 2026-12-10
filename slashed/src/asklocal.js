// Wrapped — Ask, answered on the device.
//
// Ask (ask.js) sends a question to the model on the server. Where there is no model to reach (no key set, no
// network, a local preview), the question is answered here instead, from the year the page already has: a short
// sentence, the picture that goes with it (viz.js), three ways on, and now and then something done (a chapter
// opened, a party started, a line sent to someone here). It reads a question by the words in it, so it is no
// conversationalist; but every button Ask offers is a question this file can answer, which is what lets the chat
// be played from start to finish without typing a word.
//
//   answerLocal(q, Y, mem)  →  { text, show, paths: [{ kind, label, ask }], act, topic }
//     show   what viz.js draws: { view, focus, guess, prompt } or { figure }
//     act    something to do: { do: 'chapter' | 'party' | 'story' | 'share' | 'spatial' | 'overview' | 'angle'
//                                  | 'message' | 'invite' | 'online', chapter, angle, to, text }
//     mem    what this conversation has covered so far ({ seen: Set, last, quizzed }): the ways on avoid repeats
//
// Removable with Ask: nothing else uses this file.

import { YEARS, getYear, MONTHS_LONG, DAYS_LONG, TYPES } from './data.js';
import { usd, usdShort, num, pct, hourShort } from './util.js';

const prevYear = (Y) => (!Y.own && YEARS.includes(Y.year - 1) ? getYear(Y.year - 1) : null);   // (never the demo against someone's own year)
const times = (a, b) => { const k = a / Math.max(1, b); return k >= 10 ? `${Math.round(k)}×` : `${k.toFixed(1)}×`; };
const change = (a, b) => { const d = a / Math.max(1, b) - 1; return d >= 1 ? `${(d + 1).toFixed(1)}× ` : `${d >= 0 ? 'up' : 'down'} ${Math.round(Math.abs(d) * 100)}% on `; };
const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;
const nth = (n) => (n === 1 ? '' : `${ord(n)} `);          // "the biggest", "the 2nd biggest"
const has = (q, re) => re.test(q);

/** The chapters of the reel, and the words someone might use for each. */
export const CHAPTERS = {
  volume: ['Volume', /volume|spend|month/], spike: ['Biggest day', /biggest day|spike/], issued: ['Cards', /cards?|issued/],
  vendors: ['Top vendors', /vendor|merchant/], mix: ['Spend mix', /mix|categor/], clock: ['Peak hour', /hour|clock|time of day/],
  map: ['Countries', /countr|map|globe|world|abroad/], agents: ['Agents', /agent|api|mcp/], hours: ['Time signed in', /time on slash|hours in/],
  standing: ['Your type', /type/], field: ['Your field', /field|rank|standing/], twin: ['Your Wrapped twin', /twin/],
  thanks: ['A thank you', /thank/], returned: ['Cashback and yield', /cashback|yield|came back|finale|returned/],
};
export const ANGLES = ['cinema', 'orbit', 'overhead', 'low', 'macro', 'tilt'];

/**
 * What the year can be asked about. Each: the words that mean it (`re`), the question that opens it (`ask`, with
 * the short name a button gives it), whether its picture makes a quiz, and how it answers.
 */
const TOPICS = {
  compare: {
    re: /compar|last year|year before|previous year|versus|\bvs\b|grow|growth|yoy|one picture|at a glance|overview of|how did (we|i|it|the year|\d{4}) (do|go)|how was (the|our|my) year|summary|summar/,
    label: 'Against last year', ask: (Y) => (prevYear(Y) ? `How does ${Y.year} compare to ${Y.year - 1}?` : `How did ${Y.year} go?`),
    say: (Y) => {
      const P = prevYear(Y);
      return {
        text: P
          ? `${Y.year} moved ${usdShort(Y.spend)}, ${change(Y.spend, P.spend)}${P.year}. Cards went from ${num(P.cards)} to ${num(Y.cards)}, and ${usd(Y.returned)} came back.`
          : `${Y.year} moved ${usdShort(Y.spend)} across ${num(Y.cards)} cards and ${Y.countries.length} countries, and ${usd(Y.returned)} came back. There is no earlier year here to set it against.`,
        show: { view: 'compare' },
        deeper: ['Month by month', 'What was my biggest month?'],
      };
    },
  },
  vendors: {
    re: /vendor|merchant|supplier|paid the most|who did we pay|pay the most/, quiz: 'Which vendor took the most?',
    label: 'Top vendors', ask: () => 'Which vendor did we pay the most?', chapter: 'vendors',
    say: (Y, q) => {
      const hit = Y.merchants.find((m) => q.includes(m.name.toLowerCase()) || (m.short && q.includes(m.short.toLowerCase())) || q.includes(m.name.toLowerCase().split(' ')[0]));
      const t = Y.merchants[0];
      if (hit && /tell me about|more on|about|how much/.test(q)) {
        return {
          text: `${hit.name}: ${usdShort(hit.amount)}, ${pct(hit.share, 1)} of card spend, your ${nth(hit.rank)}biggest vendor. It was paid in ${hit.months} of 12 months.`,
          show: { view: 'vendors', focus: hit.name }, deeper: ['The mix behind it', 'Where did most of the money go?'],
        };
      }
      return {
        text: `${t.name} took the most: ${usdShort(t.amount)}, ${pct(t.share)} of card spend. ${Y.loyal.name} was paid every single month.`,
        show: { view: 'vendors', focus: t.name }, deeper: [`More on ${Y.merchants[1].short || Y.merchants[1].name}`, `Tell me about ${Y.merchants[1].name}`],
      };
    },
  },
  mix: {
    re: /\bmix\b|categor|where did (most of )?(the|our|my) money go|where it went|went on|\bads\b|saas|software/, quiz: 'Which took the biggest share?',
    label: 'Where it went', ask: () => 'Where did most of the money go?', chapter: 'mix',
    say: (Y) => ({
      text: `${Y.topCat.label} took ${pct(Y.topCat.share)} of the spend, ${usdShort(Y.topCat.amount)}.${Y.fastest ? ` ${Y.fastest.label} grew fastest of all.` : ''}`,
      show: { view: 'mix', focus: Y.topCat.label }, deeper: ['The vendors behind it', 'Which vendor did we pay the most?'],
    }),
  },
  countries: {
    re: /countr|abroad|international|overseas|world|global|furthest|farthest|miles|\bmap\b|where in the world/, quiz: 'Which country took the most?',
    label: 'Round the world', ask: () => 'Which countries did we pay into?', chapter: 'map',
    say: (Y, q) => {
      const by = [...Y.countries].sort((a, b) => b.amount - a.amount), far = [...Y.countries].sort((a, b) => b.miles - a.miles)[0];
      const hit = Y.countries.find((c) => q.includes(c.name.toLowerCase()) || q.includes(c.city.toLowerCase()));
      if (hit) {
        return {
          text: `${hit.city}, ${hit.name}: ${usdShort(hit.amount)} over ${num(hit.payments)} payments, ${num(hit.miles)} miles from ${Y.hq.city}.`,
          show: { view: 'countries', focus: hit.name }, deeper: ['How far it all went', 'What was the furthest payment?'],
        };
      }
      if (/furthest|farthest|far\b|miles/.test(q)) {
        return {
          text: `The furthest was ${far.city}, ${far.name}: ${num(far.miles)} miles from ${Y.hq.city}. ${num(far.payments)} payments went there, ${usdShort(far.amount)} in all.`,
          show: { view: 'countries', focus: far.name }, deeper: [`More on ${by[0].name}`, `Tell me about ${by[0].name}`],
        };
      }
      return {
        text: `You paid into ${Y.countries.length} countries. ${by[0].name} took the most, ${usdShort(by[0].amount)}; the furthest was ${far.city}, ${num(far.miles)} miles from ${Y.hq.city}.`,
        show: { view: 'countries', focus: by[0].name }, deeper: [`More on ${by[0].name}`, `Tell me about ${by[0].name}`],
      };
    },
  },
  weekdays: {
    re: /weekday|day of the week|days of the week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend/, quiz: 'Which day of the week is biggest?',
    label: 'Day of the week', ask: () => 'Which day of the week is biggest?', chapter: 'spike',
    say: (Y) => {
      const t = new Array(7).fill(0), first = new Date(Y.year, 0, 1).getDay();
      Y.daily.forEach((v, i) => { t[(first + i) % 7] += v; });
      const hi = t.indexOf(Math.max(...t)), lo = t.indexOf(Math.min(...t));
      return {
        text: `${DAYS_LONG[hi]}s were the biggest: ${usdShort(t[hi])} across the year. ${DAYS_LONG[lo]}s were the quietest, at ${usdShort(t[lo])}.`,
        show: { view: 'weekdays', focus: DAYS_LONG[hi] }, deeper: ['The biggest single day', 'What was the biggest day?'],
      };
    },
  },
  spike: {
    re: /biggest day|busiest day|best day|single day|spike|one day/,
    label: 'Biggest day', ask: () => 'What was the biggest day?', chapter: 'spike',
    say: (Y) => {
      const typical = [...Y.daily].sort((a, b) => a - b)[Math.floor(Y.daily.length / 2)];
      return {
        text: `${Y.spike.label}: ${usdShort(Y.spike.amount)} in a single day, ${times(Y.spike.amount, typical)} an ordinary one.`,
        show: { view: 'spike', focus: Y.spike.label }, deeper: [`All of ${MONTHS_LONG[Y.spike.month]}`, `What happened in ${MONTHS_LONG[Y.spike.month]}?`],
      };
    },
  },
  hours: {
    re: /hour|time of day|what time|late|night|morning|afternoon|evening|peak hour|\bclock\b|when (do|did|are|were)/, quiz: 'Which hour is the busiest?',
    label: 'Time of day', ask: () => 'What time of day do we spend?', chapter: 'clock',
    say: (Y) => ({
      text: `${hourShort(Y.peakHour)} is the peak: ${pct(Y.peakShare)} of every swipe lands in that one hour. ${pct(Y.lateShare)} of them come late at night.`,
      show: { view: 'hours', focus: hourShort(Y.peakHour) }, deeper: ['By day of the week', 'Which day of the week is biggest?'],
    }),
  },
  cards: {
    re: /\bcards?\b|issued|issue/, quiz: 'Which month issued the most cards?',
    label: 'Cards issued', ask: () => 'How many cards did we issue?', chapter: 'issued',
    say: (Y) => {
      const m = Y.cardsM.indexOf(Math.max(...Y.cardsM)), P = prevYear(Y);
      return {
        text: `${num(Y.cards)} cards issued${P ? `, ${change(Y.cards, P.cards)}${P.year}` : ''}. ${MONTHS_LONG[m]} was the busiest month, with ${num(Y.cardsM[m])}.`,
        show: { view: 'cards', focus: MONTHS_LONG[m] }, deeper: ['What they spent', 'What was my biggest month?'],
      };
    },
  },
  returned: {
    re: /cash ?back|yield|came back|come back|earn|reward|returned|got back|get back/,
    label: 'What came back', ask: () => 'How much came back to us?', chapter: 'returned',
    say: (Y) => ({
      text: Y.yield
        ? `${usd(Y.returned)} came back: ${usd(Y.cashback)} in cashback and ${usd(Y.yield)} in treasury yield, on ${usdShort(Y.spend)} of spend.`
        : `${usd(Y.returned)} came back in cashback, on ${usdShort(Y.spend)} of spend.`,
      show: Y.yield ? { view: 'returned' } : { figure: 'returned' }, deeper: ['On how much spend?', 'What was my biggest month?'],
    }),
  },
  agents: {
    re: /agent|\bapi\b|\bmcp\b|automat|\bbots?\b|\bai\b/,
    label: 'Agents', ask: () => 'How much did agents do?', chapter: 'agents',
    say: (Y) => ({
      text: `Agents made ${num(Y.agents.total)} payments: ${num(Y.agents.api)} through the API and ${num(Y.agents.mcp)} through MCP. That is ${pct(Y.automation)} of the work done without a hand on it.`,
      show: { view: 'agents' }, deeper: ['The hours people did put in', 'How much time did we spend signed in?'],
    }),
  },
  weeks: {
    re: /time (on|in) slash|hours in|how many hours|how long|how much time|sessions?|logged in|busiest week/,
    label: 'Time signed in', ask: () => 'How much time did we spend signed in?', chapter: 'hours',
    say: (Y) => ({
      text: `${num(Y.hoursIn)} hours signed in this year. The busiest week was the week of ${Y.weekLabels[Y.peakWeek]}; the longest single sitting ran ${Y.longestSession} hours.`,
      show: { view: 'weeks', focus: `Week of ${Y.weekLabels[Y.peakWeek]}` }, deeper: ['What agents took off your hands', 'How much did agents do?'],
    }),
  },
  type: {
    re: /\btype\b|who am i|who are we|what kind|personality|archetype/,
    label: 'Your type', ask: () => 'What type are we?', chapter: 'standing',
    say: (Y) => {
      const T = TYPES[Y.type] || {};
      return {
        text: `You are ${/^[aeiou]/i.test(T.name || '') ? 'an' : 'a'} ${T.name || 'one of a kind'}: ${Y.countries.length} countries, ${pct(Y.crossBorder)} of your spend across a border. Top ${Y.rank.pct}% overall.`,
        show: { figure: 'countries' }, deeper: ['Where it all went', 'Which countries did we pay into?'],
      };
    },
  },
  months: {
    re: /month|spend|spent|volume|how much did we (move|spend)|moved|january|february|march|april|\bmay\b|june|july|august|september|october|november|december/, quiz: 'Which month was the biggest?',
    label: 'Biggest month', ask: () => 'What was my biggest month?', chapter: 'volume',
    say: (Y, q) => {
      const named = MONTHS_LONG.findIndex((m) => q.includes(m.toLowerCase()));
      if (named >= 0) {
        const rank = [...Y.spendM].sort((a, b) => b - a).indexOf(Y.spendM[named]) + 1;
        const a = Y.monthStart[named], b = named < 11 ? Y.monthStart[named + 1] : Y.daily.length;
        const days = Y.daily.slice(a, b), top = days.indexOf(Math.max(...days));
        return {
          text: `${MONTHS_LONG[named]}: ${usdShort(Y.spendM[named])}, the ${nth(rank)}biggest month of twelve. Its biggest day was the ${ord(top + 1)}, at ${usdShort(days[top])}, and ${num(Y.cardsM[named])} cards were issued.`,
          show: { view: 'months', focus: MONTHS_LONG[named] }, deeper: ['The biggest single day', 'What was the biggest day?'],
        };
      }
      const m = Y.peakMonth;
      return {
        text: `${MONTHS_LONG[m]} was the biggest month: ${usdShort(Y.spendM[m])}, ${times(Y.spendM[m], Y.avgMonth)} your average. The year came to ${usdShort(Y.spend)}.`,
        show: { view: 'months', focus: MONTHS_LONG[m] }, deeper: [`What happened in ${MONTHS_LONG[m]}?`, `What happened in ${MONTHS_LONG[m]}?`],
      };
    },
  },
};
const ORDER = ['compare', 'vendors', 'mix', 'countries', 'weekdays', 'spike', 'weeks', 'hours', 'cards', 'returned', 'agents', 'type', 'months'];
const QUIZZES = ORDER.filter((id) => TOPICS[id].quiz);

/** Three ways on from `topic`: further into it, somewhere else in the year, and something to play or do. */
function waysOn(Y, id, mem, deeper, played = false) {
  const T = TOPICS[id];
  const out = [];
  if (deeper) out.push({ kind: 'Deeper', label: deeper[0], ask: deeper[1] });
  // Somewhere they have not been yet (failing that, anywhere else), and never the same question twice.
  const taken = new Set(out.map((o) => o.ask));
  const free = (x) => x !== id && !taken.has(TOPICS[x].ask(Y));
  const fresh = ORDER.filter((x) => free(x) && !mem.seen.has(x));
  const pool = fresh.length ? fresh : ORDER.filter(free);
  const next = pool[(mem.seen.size * 3) % pool.length];
  out.push({ kind: 'Elsewhere', label: TOPICS[next].label, ask: TOPICS[next].ask(Y) });
  // Nothing further in to offer: a second place to look instead.
  if (out.length < 2) {
    const other = TOPICS[pool.find((x) => x !== next) || ORDER.find((x) => x !== id && x !== next)];
    out.unshift({ kind: 'See', label: other.label, ask: other.ask(Y) });
  }
  if (played) out.push({ kind: 'Play', label: 'Another one', ask: 'Quiz me again' });
  else if (T && T.quiz && mem.quizzed !== id && deeper) out.push({ kind: 'Play', label: 'Quiz me on this', ask: `Quiz me on ${T.label.toLowerCase()}` });
  else if (!deeper) out.push({ kind: 'Play', label: 'Quiz me', ask: 'Quiz me on my year' });   // (under something done, "this" would point at nothing)
  else if (T && T.chapter) out.push({ kind: 'Go', label: `Watch “${CHAPTERS[T.chapter][0]}”`, ask: `Take me to the ${CHAPTERS[T.chapter][0]} chapter` });
  else out.push({ kind: 'Play', label: 'Quiz me', ask: 'Quiz me on my year' });
  return out.slice(0, 3);
}

/** Something to do, if that is what was asked for. */
function action(q, Y, mem) {
  const go = /take me|go to|open|jump to|bring me|watch|play the|show me the .*chapter|start the reel/.test(q);
  if (/who('s| is| are)? ?(online|on slash|here|around)|anyone (on|online|here|around)|who can i (message|invite)/.test(q)) return { do: 'online' };
  let m = q.match(/^(?:please )?(?:message|dm|text|tell|say to|write to|ping)\s+(.+?)(?:\s*[:,]\s*|\s+that\s+|\s+saying\s+|\s+“|\s+")(.+)$/);
  if (m) return { do: 'message', to: m[1].trim(), text: m[2].replace(/[”"]$/, '').trim() };
  m = q.match(/^(?:please )?(?:message|dm|text|ping|say hi to|say hello to)\s+(.+)$/);
  if (m) return { do: 'message', to: m[1].trim(), text: `Hi from ${Y.first || 'us'}. How did your year come out?` };
  m = q.match(/invite\s+(.+?)(?:\s+(?:to|into)\b.*)?$/);
  if (m && !/everyone|people|friends|someone/.test(m[1])) return { do: 'invite', to: m[1].trim() };
  if (/party|game show|play with (people|friends|others)/.test(q) && (go || /start|begin|host|throw|join|let'?s/.test(q))) return { do: 'party' };
  if (/\bspatial\b|\bvr\b|in space|immersive|look around/.test(q)) return { do: 'spatial' };
  if (/\bshare\b|post (it|this|my year)|send my year/.test(q)) return { do: 'share' };
  if (/\boverview\b|home screen|all the cards|back to the start/.test(q) && (go || /show/.test(q))) return { do: 'overview' };
  if (/\bstory\b|the ride|the mountain|journey/.test(q) && (go || /start|ride/.test(q))) return { do: 'story' };
  const angle = ANGLES.find((a) => new RegExp(`\\b${a}\\b`).test(q));
  if (angle && /angle|camera|view|shot|look|from|\bset\b|switch|change/.test(q)) return { do: 'angle', angle };
  // "Default", "reset", "normal", "how it was": the camera the reel was cut for (its id is still `cinema`). After
  // another angle was asked for here, "back to normal" or "undo" alone means the same.
  const back = /\b(default|reset|normal|original|usual|regular)\b|how it was|the way it was|put it back/.test(q);
  if (/^(please )?(reset|default|normal)( it| that)?( please)?$/.test(q)
    || (back && /angle|camera|\bview\b|\bshot\b|\blens\b/.test(q))
    || ((back || /\bundo\b/.test(q)) && mem && mem.angle && mem.angle !== 'cinema' && q.split(' ').length < 9)) return { do: 'angle', angle: 'cinema' };
  if (go) {
    for (const [id, [, re]] of Object.entries(CHAPTERS)) if (re.test(q)) return { do: 'chapter', chapter: id };
    if (/reel|my year|the year|beginning|start/.test(q)) return { do: 'chapter', chapter: 'volume' };
  }
  return null;
}

const DONE = {
  party: 'Starting a party. I’ll see you in the lobby.', spatial: 'Stepping into Spatial.', share: 'Opening your share card.',
  overview: 'Back to the overview.', story: 'Starting Story. Hold on.',
};

/** Answer `q` about year `Y` from the page's own figures. */
export function answerLocal(question, Y, mem = { seen: new Set(), last: null, quizzed: null }) {
  const q = ` ${String(question).toLowerCase().replace(/[?!.]+$/g, '')} `.replace(/\s+/g, ' ').trim();

  // ---- something to do
  const act = action(q, Y, mem);
  if (act) {
    if (act.do === 'angle') mem.angle = act.angle;
    const id = mem.last || 'compare';
    if (act.do === 'chapter') return { text: `Opening “${CHAPTERS[act.chapter][0]}”.`, act, paths: [], topic: null };
    if (act.do === 'angle') return { text: act.angle === 'cinema' ? 'Back to the Default camera. It applies on the reel.' : `Switching the camera to ${act.angle[0].toUpperCase()}${act.angle.slice(1)}. It applies on the reel.`, act, paths: waysOn(Y, id, mem, null), topic: null };
    if (act.do === 'message' || act.do === 'invite' || act.do === 'online') return { text: '', act, paths: waysOn(Y, id, mem, null), topic: null };
    return { text: DONE[act.do], act, paths: [], topic: null };
  }

  // ---- a quiz: the picture with its figures hidden
  if (has(q, /quiz|guess|play|game|test me|trivia|another one/)) {
    const named = QUIZZES.find((id) => q.includes(TOPICS[id].label.toLowerCase()) || TOPICS[id].re.test(q.replace(/quiz me( on)?|guess|play|game|my year|again/g, ' ')));
    // One they have not had yet; once they have had them all, round again (never the same twice running).
    const had = mem.quizSeen || new Set();
    const fresh = QUIZZES.filter((id) => !had.has(id));
    const pool = fresh.length ? fresh : QUIZZES.filter((id) => id !== mem.quizzed);
    const id = named || pool[0];
    const T = TOPICS[id], S = T.say(Y, '');
    return { text: 'No peeking. Pick one.', show: { view: S.show.view, guess: true, prompt: T.quiz }, paths: waysOn(Y, id, mem, [`The answer, explained`, T.ask(Y)], true), topic: id, quiz: true, again: !fresh.length };
  }

  // ---- a question about the year
  // A vendor or a place named outright is about that, whatever else the words suggest.
  const named = (list) => list.some((n) => n && n.length > 2 && q.includes(n.toLowerCase()));
  const id = named(Y.merchants.flatMap((m) => [m.name, m.short])) ? 'vendors'
    : named(Y.countries.flatMap((c) => [c.name, c.city])) ? 'countries'
      : ORDER.find((k) => TOPICS[k].re.test(q));
  if (id) {
    const S = TOPICS[id].say(Y, q);
    return { text: S.text, show: S.show, paths: waysOn(Y, id, mem, S.deeper), topic: id };
  }
  // Nothing it knows the words for: the year in a line, and three places to start.
  const S = TOPICS.compare.say(Y, q);
  return {
    text: `I can only speak for your year in review. Here it is in one picture: ${usdShort(Y.spend)} moved, ${num(Y.cards)} cards, ${Y.countries.length} countries.`,
    show: S.show, paths: waysOn(Y, 'compare', mem, ['Month by month', 'What was my biggest month?']), topic: 'compare',
  };
}
