// Wrapped Party: your year against other people's, played as a live game show.
//
// You say who you are, a lobby shows whoever is in (and who else is here right
// now, to ask in), then five rounds. Each asks a question ("who moved the most
// money?") and gives everyone ten seconds to lock in an answer: you see the others
// lock in as they do. Then the numbers count up, the cards answer in that round's
// own way, every vote flies to the card it was cast for, and points go to whoever
// was right (more for being quick, more again for a run of right answers). The
// players along the top are the scoreboard: they change places as the points land.
// All the way through people can talk and send reactions. Nothing waits for a tap:
// the next question asks itself.
//
// Who the players are, for now. Nobody has a year of their own yet (the app
// runs on one demo account), so two people playing would bring the same numbers
// and tie every round. Until real data exists, everyone who sits down gets a
// made-up year instead (`spoof`): totals for the five rounds, a type, and two
// or three badges of the kind their own Wrapped would give them, all drawn
// from a seed kept on their device so they are the same person every time.
// The only thing a player chooses is the name they go by. When accounts have
// data, `spoof` is the one function to replace.
//
// How people join. Whoever opens the party hosts a live room (room.js): Invite
// sends a link to it, and whoever opens the link sits down at the same table from
// their own device and plays the same game at the same moment. The host's device
// keeps the game in step (it asks each question, closes each vote, moves everyone
// on); every device runs its own clock and draws its own stage. Votes, the slash,
// what is said and the reactions reach everyone. Bots (made-up businesses) are
// there for testing: two sit at an empty table, anyone at the table can add or
// remove them in the lobby, and they all leave the moment a real person joins.
//
// What is kept. A finished game is saved on the device: the players, what everyone
// picked each round and when, the points, and everything that was said and sent.
// The overview lists them as cards; opening one plays the game back on its own,
// with the chat arriving when it did, and the whole chat can be read through.
//
// What is shared is only what goes in a party: five totals, a type, badges and
// a name. No merchants, no wires, no vendors. A finished game can be posted as
// a picture (`partyFacts`, drawn by share.js): the names, each player's card
// and title, and how many you called.

import { friends, TYPES, SEED } from './data.js';
import { usd, usdShort, num, esc, setDigits, ease } from './util.js';
import { crowd, persona, line } from './crowd.js';
import { Fx } from './partyfx.js';
import { TYPE_MARK, markSvg } from './marks.js';
import { Room, roomLink } from './room.js';
import { ic } from './icons.js';
import { coach } from './coach.js';
import { measure } from './boxes.js';
import { cleanWear, dealWear, myWear } from './wearlist.js';
import { fx as snd } from './sound.js';

// `move` is how the cards answer on stage (shot `podium` in shots.js).
// `tease` is the host's aside under the question.
// Each game is five of these, drawn at random by whoever runs the table (and sent to everyone at it), so no two games
// ask the same things in the same order.
const POOL = [
  { key: 'spend', ask: 'Who moved the most money?', tease: 'Follow the money.', fmt: usdShort, move: 'rise', award: 'The Heavyweight', why: (v) => `${usdShort(v)} moved` },
  { key: 'cards', ask: 'Who minted the most cards?', tease: 'One for every vendor, probably.', fmt: num, move: 'stack', award: 'The Card Minter', why: (v) => `${num(v)} cards issued` },
  { key: 'miles', ask: 'Whose money flew the furthest?', tease: 'From home, in a straight line.', fmt: (v) => `${num(v)} mi`, move: 'glide', award: 'The Long Hauler', why: (v) => `${num(v)} miles from home` },
  { key: 'hours', ask: 'Who practically lives here?', tease: 'Hours inside. No judgment.', fmt: (v) => `${num(v)} hrs`, move: 'wind', award: 'The Regular', why: (v) => `${num(v)} hours inside` },
  { key: 'returned', ask: 'Who clawed the most back?', tease: 'Money that came home.', fmt: usd, move: 'flip', award: 'The Collector', why: (v) => `${usd(v)} came back` },
  { key: 'vendors', ask: 'Who paid the most different vendors?', tease: 'Everyone gets a slice.', fmt: num, move: 'hop', award: 'The Networker', why: (v) => `${num(v)} vendors paid` },
  { key: 'software', ask: 'Who runs on the most software?', tease: 'Subscriptions all the way down.', fmt: num, move: 'stack', award: 'The Stack', why: (v) => `${num(v)} tools paid for` },
  { key: 'streak', ask: 'Who spent the most days in a row?', tease: 'Not one day off.', fmt: (v) => `${num(v)} days`, move: 'hop', award: 'The Machine', why: (v) => `${num(v)} days in a row` },
  { key: 'countries', ask: 'Who paid the most countries?', tease: 'Passport stamps, but for money.', fmt: num, move: 'glide', award: 'The Globetrotter', why: (v) => `${num(v)} countries paid` },
  { key: 'agents', ask: 'Whose agents did the most work?', tease: 'Who let the robots pay?', fmt: num, move: 'wind', award: 'The Automator', why: (v) => `${num(v)} payments by agents` },
  { key: 'peak', ask: 'Who had the biggest single day?', tease: 'One day. One number.', fmt: usdShort, move: 'tumble', award: 'The Big Day', why: (v) => `${usdShort(v)} in one day` },
  { key: 'late', ask: 'Who spends the latest at night?', tease: 'After 10 pm. Asking for a friend.', fmt: (v) => `${num(v)}%`, move: 'tumble', award: 'The Night Owl', why: (v) => `${num(v)}% after 10 pm` },
];
const KEYS = POOL.map((r) => r.key);
const PER = 5;                                  // questions in a game
const BY_KEY = new Map(POOL.map((r) => [r.key, r]));
const FIRST = POOL.slice(0, PER).map((r) => r.key);   // (a game saved before the draw: these, in this order)
/** The questions of a game, from their keys. */
const roundsOf = (keys) => {
  const out = (Array.isArray(keys) ? keys : []).map((k) => BY_KEY.get(k)).filter(Boolean);
  return out.length === PER && new Set(out).size === PER ? out : FIRST.map((k) => BY_KEY.get(k));
};
/** Five at random. */
const deal = () => {
  const k = KEYS.slice();
  for (let i = k.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [k[i], k[j]] = [k[j], k[i]]; }
  return k.slice(0, PER);
};
// The game being played here now (one table to a page).
let ROUNDS = roundsOf(FIRST);
const ME = 'slashed.me';            // { name, seed }: who this device is in a party
const GAMES = 'slashed.parties';    // finished games, newest first
const NAME_MAX = 18;

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (_) { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* private mode: it just won't persist */ } };

// ------------------------------------------------------------------ emblems
// Beside a name: who this player is, the way their Wrapped would put it. Each
// is a small plate of the same dark metal as the cards in the overview, with a
// mark cut into it in gold and one or two words. An emblem is [kind, value];
// the first is always the player's type, and every type has a mark of its own.
// Marks are drawn on a 12-unit square: lines by default, `class="f"` for solid.

const BADGE = {
  type: (v) => (TYPES[v] ? TYPES[v].name : TYPES.operator.name),
  rank: (v) => `Top ${v}%`,
  hour: (v) => ['Early bird', '9 to 5', 'Night owl'][v] || '9 to 5',
  reach: (v) => `${v} countries`,
  agents: () => 'Agent-run',
  since: (v) => `Since ${v}`,
};
// (The six type marks are marks.js's: the same ones the mint cuts into a card.)
const KIND = Object.fromEntries(Object.entries(TYPE_MARK).map(([k, m]) => [k, markSvg(m)]));
const HOURS = [
  '<path d="M1.4 8.7h9.2M3.5 8.7a2.5 2.5 0 0 1 5 0M6 2.4v1.3M2.6 4.3l.9.9M9.4 4.3l-.9.9"/>',     // the sun coming up
  '<circle cx="6" cy="6" r="4.4"/><path d="M6 3.4V6l1.9 1.2"/>',                                 // a clock
  '<path d="M9 8.3A4.2 4.2 0 0 1 3.8 3.1 4.2 4.2 0 1 0 9 8.3z"/><circle class="f" cx="8.9" cy="2.9" r=".95"/>',   // a moon and a star
];
const GLYPH = {
  type: (v) => KIND[v] || KIND.operator,
  rank: () => '<path d="M2.6 6.2 6 2.8l3.4 3.4M2.6 9.6 6 6.2l3.4 3.4"/>',                                  // stripes
  hour: (v) => HOURS[v] || HOURS[1],
  reach: () => '<path d="M6 10.6C3.6 8 2.5 6.4 2.5 4.9a3.5 3.5 0 0 1 7 0C9.5 6.4 8.4 8 6 10.6z"/><circle class="f" cx="6" cy="4.9" r="1.15"/>',   // a pin on a map
  agents: () => '<path class="f" d="M6 1 7.3 4.7 11 6 7.3 7.3 6 11 4.7 7.3 1 6 4.7 4.7z"/>',               // a spark
  since: () => '<path class="f" d="M7.3 1.5h2.5L4.7 10.5H2.2z"/>',                                         // the slash
};
const cleanBadges = (list, type) => {
  const out = (Array.isArray(list) ? list : []).filter((b) => Array.isArray(b) && BADGE[b[0]] && b[0] !== 'type').slice(0, 2)
    .map(([k, v]) => [k, Math.max(0, Math.min(9999, Number(v) || 0))]);
  return [['type', type], ...out];
};
/** A player's emblems; `marks` leaves only the marks, on smaller plates (for under a card). */
const badges = (p, marks = false) => `<span class="bdgs${marks ? ' marks' : ''}">${(p.badges || [['type', p.type]]).map(([k, v], j) =>
  `<span class="bdg k-${k}" style="--j:${j}" title="${esc(BADGE[k](v))}"><svg viewBox="0 0 12 12" aria-hidden="true">${GLYPH[k](v)}</svg><em>${esc(BADGE[k](v))}</em></span>`).join('')}</span>`;

// ------------------------------------------------------------------ players

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

/**
 * A made-up year for one player: plausible figures around the demo account's,
 * a type, and badges. The same seed always gives the same year.
 */
export function spoof(Y, seed) {
  const r = rng(hash(seed));
  const far = Y.countries.length ? Y.countries[0].miles : 6000;
  const k = () => 0.42 + r() * 1.36;
  const ids = Object.keys(TYPES);
  const type = ids[Math.floor(r() * ids.length)];
  const more = [['rank', [1, 2, 3, 4, 5, 8, 10, 15, 20][Math.floor(r() * 9)]], ['hour', Math.floor(r() * 3)], ['reach', 3 + Math.floor(r() * 38)], ['agents', 1], ['since', Y.year - 1 - Math.floor(r() * 5)]];
  for (let i = more.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [more[i], more[j]] = [more[j], more[i]]; }
  return {
    type, badges: [['type', type], ...more.slice(0, 2)],
    spend: roundish(Y.spend * k()), cards: Math.max(3, Math.round(Y.cards * k())), miles: Math.round(far * (0.25 + r() * 1.2)),
    hours: Math.max(4, Math.round(Y.hoursIn * k())), returned: Math.round(Y.returned * k()),
    ...more5(Y, k),
  };
}

/** A made-up dollar figure, rounded the way a person would say it: to the thousand when it runs to six figures or
 *  more (or to `big` when given), to the hundred from a thousand up, to the dollar below that (so a tiny year never
 *  rounds to nothing, and the fixed company's guests come out as they always did). */
const roundish = (x, big = 1000) => { const st = x >= 1e5 ? big : x >= 1e3 ? Math.min(big, 100) : 1; return Math.round(x / st) * st; };

/** The other figures a game can ask about, scaled off the year like the first five (each with a floor, so no year
 *  leaves a question where everyone is at nothing). */
export function more5(Y, k) {
  const ag = Y.agents ? Y.agents.total || 0 : 0;
  return {
    vendors: Math.max(5, Math.round((Y.uniqueMerchants || 40) * k())),
    software: Math.max(2, Math.round((Y.software || 8) * k())),
    streak: Math.min(365, Math.max(3, Math.round((Y.streak || 30) * k()))),
    countries: Math.max(1, Math.round(Math.max(2, (Y.countries || []).length) * k())),
    agents: Math.max(12, Math.round(Math.max(60, ag) * k())),
    peak: Math.max(1, roundish(((Y.spike && Y.spike.amount) || Y.spend / 120) * k(), 100)),
    late: Math.min(95, Math.max(2, Math.round((Y.lateShare || 0.12) * 100 * k()))),
  };
}

const me = () => read(ME, null);
const setMe = (name) => { const m = me() || { seed: Math.random().toString(36).slice(2, 10) }; m.name = name; write(ME, m); return m; };
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
/** This tab, so one person in two tabs is two seats (the same year, though). */
const tabId = () => {
  try { let t = sessionStorage.getItem('slashed.tab'); if (!t) { t = Math.random().toString(36).slice(2, 6); sessionStorage.setItem('slashed.tab', t); } return t; } catch (_) { return 'x'; }
};

/** The name this device goes by (in a party, and wherever else a name is shown); '' before one is chosen. */
export const myName = () => ((me() || {}).name || '');
/** Change it (the slash menu offers this everywhere). Returns the name kept, or '' if there was nothing to keep. */
export function setMyName(raw) { const n = tidy(raw); if (n) setMe(n); return n; }
export { NAME_MAX };

// ------------------------------------------------------------------ games played

/** Finished games on this device, newest first. */
export const savedGames = () => read(GAMES, []).filter((g) => g && Array.isArray(g.players) && g.players.length > 1);

const day = (at) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const others = (g) => g.players.filter((p) => !p.you).map((p) => p.name);

const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

/**
 * What a game's card says: the day, how many you called, who you played, where you came. One card per game and
 * nothing else on it; the rest (the ranking, the titles, the chat, watching it back) is inside, on its final.
 * The overview strikes this in metal (hub.js, mint.js); `partyCard` is the same thing in CSS until it has.
 */
export function partySpec(g) {
  const who = others(g), you = g.players.findIndex((p) => p.you);
  const place = Array.isArray(g.scores) && you >= 0 ? g.scores.filter((v) => v > g.scores[you]).length : -1;
  return {
    n: day(g.at), kicker: 'Party', big: `${g.right} of ${ROUNDS.length}`,
    left: who.length ? `${who[0]}${who.length > 1 ? ` +${who.length - 1}` : ''}` : 'Party',
    right: place >= 0 ? ORD[place] || '' : '',
  };
}

// The same two marks the chapter cards carry (chapters.js keeps its own copies): the one-stroke mark, the contactless waves.
const MARK = '<svg class="cc-mark eng-s" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.6 2.6 5.4 13.4"/></svg>';
const WAVES = '<svg class="cc-nfc eng-s" viewBox="0 0 16 16" aria-hidden="true">' +
  [3.2, 6, 8.8, 11.6].map((r, i) => `<path d="M${(2.2 + i * 2.8).toFixed(1)} ${(8 - r * 0.62).toFixed(2)}a${r} ${r} 0 0 1 0 ${(r * 1.24).toFixed(2)}"/>`).join('') + '</svg>';

/** One game as a card for the overview: the same card a chapter gets. Opening it lands on that game's final. */
export function partyCard(g, i = 0) {
  const s = partySpec(g), who = others(g);
  return `
    <button class="cc full" data-act="replay" data-id="${esc(g.id)}" style="--i:${i};--len:${Math.max(5, s.big.length)};--kl:${Math.max(10, s.n.length + s.kicker.length + 1)}" aria-label="Party on ${esc(s.n)} with ${esc(who.join(', '))}: you called ${esc(s.big)}${s.right ? ` and came ${esc(s.right)}` : ''}. Open it.">
      <span class="cc-top"><span class="cc-k"><i class="eng-g">${esc(s.n)}</i><span class="eng">${esc(s.kicker)}</span></span>${MARK}</span>
      <span class="cc-mid"><b class="cc-v eng">${esc(s.big)}</b>${WAVES}</span>
      <span class="cc-foot"><span class="eng">${esc(s.left)}</span>${s.right ? `<span class="eng cc-yr">${esc(s.right)}</span>` : ''}</span>
    </button>`;
}

/** Who leaves with which title: the round each won, or came closest to winning; no title twice while others are left. */
function titles(players, rounds = ROUNDS) {
  const taken = new Set();
  return players.map((p) => {
    let best = null;
    for (const R of rounds) {
      const max = Math.max(...players.map((x) => x[R.key] || 0), 1);
      const score = (p[R.key] || 0) / max - (taken.has(R.key) ? 0.25 : 0);
      if (!best || score > best.score) best = { R, score };
    }
    taken.add(best.R.key);
    return { p, R: best.R };
  });
}

/**
 * A finished game as its share poster needs it (share.js draws it). Only this leaves the device: the names
 * people chose, their types, the title each left with and the one figure behind it, how many rounds each
 * won, and how many you called.
 */
export function partyFacts(game, year) {
  const P = game.players, won = P.map(() => 0), RS = roundsOf(game.qs);
  for (const R of RS) won[most(P, R.key)]++;
  const said = game.right >= RS.length ? `all ${RS.length}` : game.right > 0 ? `${game.right} of ${RS.length}` : 'none';
  return {
    year, day: day(game.at), head: `I called ${said}.`, caption: `Wrapped Party: I called ${said}. #Wrapped${year}`,
    rows: titles(P, RS).map(({ p, R }, k) => ({ name: p.name, you: !!p.you, type: TYPES[p.type] ? p.type : 'operator', title: R.award, why: R.why(p[R.key] || 0), won: won[k] })),
  };
}

// ------------------------------------------------------------------ the game

const LIMIT = 10;                       // seconds everyone has to lock in
const REST = 5.4;                       // seconds an answer stays up before the next question asks itself
const REACTIONS = ['🔥', '👏', '😂', '😮', '💸'];
const SAY_MAX = 80;
// Everyone's slash lands in a colour of their own, so a table of slashes can be told apart. The colours go round the
// ids in order, so they come out the same on every device whoever sits where on its screen: Mia is pink everywhere.
const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96]];
const LATE = 1.15;                      // seconds after the row is cut that the others at a live table can still add theirs
const STAKE = 7;                        // seconds, before the last question, to go all in (double or nothing) or keep
const ALL_IN = ['All in.', 'Double it.', 'Feeling lucky.', 'Go big or go home.', 'Everything. On this.'];
const KEEP = ['Keeping mine.', 'Not today.', 'I like my points.', 'Playing it safe.'];
/** A colour for each player at the table: the one its id leans to, or the next one still free. */
const inkMap = (P) => {
  const taken = new Set(), out = new Map();
  P.map((p) => String(p.id)).sort().forEach((id) => {
    let k = hash(id) % INKS.length;
    for (let n = 0; taken.has(k) && n < INKS.length; n++) k = (k + 1) % INKS.length;
    taken.add(k); out.set(id, k);
  });
  return out;
};

const pickOf = (list) => list[Math.floor(Math.random() * list.length)];
/** Who has the most of `key`. A tie goes to the same player on every device at a live table (by id, not by seat). */
const most = (P, key) => P.reduce((w, p, j) => {
  if (w < 0) return j;
  const a = p[key] || 0, b = P[w][key] || 0;
  return a > b || (a === b && String(p.id) < String(P[w].id)) ? j : w;
}, -1);
/** Two letters for a player's disc: "Kestrel Supply" → KS, "Ada" → AD. */
const mono = (name) => {
  const w = String(name).trim().split(/\s+/).filter(Boolean);
  const a = [...(w[0] || '?')], b = w.length > 1 ? [...w[w.length - 1]] : a.slice(1);
  return (a[0] + (b[0] || '')).toUpperCase();
};
const disc = (p, cls = 'pc-a') => `<i class="${cls}${p.you ? ' you' : ''}"><b>${esc(mono(p.name))}</b></i>`;
/** Points for a right answer locked in at `t` seconds, the `run`-th in a row. */
const award = (t, run) => 500 + Math.round(500 * (1 - Math.min(LIMIT, Math.max(0, t || 0)) / LIMIT)) + Math.min(300, 100 * (run - 1));

/** Everything said and sent in a game, to read through: grouped under the question it was said at. */
function transcript(game, players) {
  const chat = (game && game.chat) || [];
  if (!chat.length) return '<p class="pt-none">Nobody said a word.</p>';
  const RS = roundsOf(game && game.qs);
  const head = (r) => (r < 0 ? 'Before the first question' : r >= RS.length ? 'After the last answer' : `Round ${r + 1} · ${RS[r].ask}`);
  let out = '', at = null;
  for (const c of chat) {
    const p = players[c.p];
    if (!p) continue;
    if (c.r !== at) { at = c.r; out += `<p class="eyebrow pt-line-k">${esc(head(c.r))}</p>`; }
    out += `<p class="pt-line${p.you ? ' you' : ''}${c.e ? ' emo' : ''}"><b>${esc(p.you ? 'You' : p.name)}</b><span>${esc(c.e || c.m || '')}</span></p>`;
  }
  return out;
}

export class Party {
  constructor(root, cb) {
    this.root = root;
    this.lateQ = [];                                           // slashes heard before this device's row was up
    this.cb = cb;
    this.stage = null;
    this.active = false;
    this.tweens = [];
    this.rolls = [];
    this.cues = [];
    this.botList = null;                 // the bots at the table (null: the two an empty table starts with)
    this.remote = [];                    // real people at the table, on their own devices
    this.waiting = [];                   // real people who arrived mid-game: they sit down for the next one
    this.benched = [];                   // a guest’s copy of the host’s `waiting` (their cards stand at the end of the row)
    this.net = null;                     // the live room (room.js) while the party is open
    this.joinRoom = null;                // the room a link asked us into
    this.now = 0;
    this.token = 0;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.innerHTML = `
      <div class="party">
        <header class="party-top">
          <span class="party-step" aria-live="polite"></span>
        </header>

        <ol class="pt-strip" aria-label="Players and their points"></ol>

        <section class="party-name" data-phase="name">
          <p class="eyebrow">Wrapped Party</p>
          <h2 class="party-h">What should we call you?</h2>
          <form class="party-form" novalidate>
            <input class="party-input" name="who" type="text" autocomplete="nickname" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="${NAME_MAX}" placeholder="Your name" aria-label="The name you go by in the party">
            <div class="actions"><button class="link gold" type="submit">Join</button></div>
          </form>
          <p class="party-note" aria-live="polite"></p>
        </section>

        <section class="party-lobby" data-phase="lobby">
          <p class="eyebrow">Wrapped Party</p>
          <h2 class="party-h">Who’s in?</h2>
          <ol class="party-roster"></ol>
          <p class="eyebrow pt-on" hidden><i class="pt-live"></i>On Wrapped now <b class="pt-count"></b></p>
          <div class="pt-people" role="list" hidden></div>
          <div class="actions">
            <button class="link gold" data-act="invite" aria-label="Share: send the link, and whoever opens it is here">Share</button>
            <button class="link" data-act="start">Start</button>
          </div>
          <p class="party-note" aria-live="polite"></p>
        </section>

        <section class="party-round" data-phase="round">
          <div class="pt-ask"><h2 class="party-q"></h2><p class="pt-tease"></p>
            <div class="pt-timer" aria-hidden="true"><i class="pt-drain"></i><b class="pt-sec"></b></div>
            <div class="pt-stake" role="group" aria-label="Double or nothing">
              <button class="link gold" data-act="stake" data-on="1"><span>All in</span></button>
              <button class="link" data-act="stake" data-on="0"><span>Keep my points</span></button>
            </div></div>
          <div class="pt-lock" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
          <div class="party-labels"></div>
          <p class="party-hint" aria-live="polite"></p>
          <button class="pt-next" data-act="next" hidden><span>Next</span><i></i></button>
        </section>

        <section class="party-awards" data-phase="awards">
          <p class="eyebrow">Final</p>
          <h2 class="party-h pt-won"></h2>
          <ol class="party-list"></ol>
          <p class="party-score"><span></span><button class="pt-read" data-act="log" hidden></button></p>
          <div class="actions">
            <button class="link gold" data-act="again">Again</button>
            <button class="link" data-act="share">Share</button>
            <button class="link" data-act="close">Done</button>
          </div>
        </section>

        <div class="pt-feed" aria-live="polite"></div>
        <form class="pt-bar" autocomplete="off" novalidate>
          <input class="pt-say" type="text" maxlength="${SAY_MAX}" placeholder="Say something" aria-label="Say something to the party" enterkeyhint="send" autocapitalize="sentences" autocorrect="on">
          <span class="pt-emos">${REACTIONS.map((e) => `<button type="button" class="pt-emo" data-act="react" data-e="${e}" aria-label="React ${e}">${e}</button>`).join('')}</span>
        </form>

        <section class="pt-log" aria-label="The party chat" hidden>
          <header><p class="eyebrow"></p><button class="pt-log-x" data-act="log-close" aria-label="Close the chat">Close</button></header>
          <div class="pt-log-in"></div>
        </section>
      </div>
`;
    const $ = (s) => root.querySelector(s);
    this.el = {
      step: $('.party-step'), form: $('.party-form'), input: $('.party-input'), hello: $('.party-name .party-note'),
      roster: $('.party-roster'), note: $('.party-lobby .party-note'), people: $('.pt-people'), count: $('.pt-count'), on: $('.pt-on'),
      strip: $('.pt-strip'), drain: $('.pt-drain'), sec: $('.pt-sec'), lock: $('.pt-lock'),
      q: $('.party-q'), tease: $('.pt-tease'), hint: $('.party-hint'), stake: $('.pt-stake'),
      labels: $('.party-labels'), next: $('.pt-next'), nextBar: $('.pt-next i'), nextWord: $('.pt-next span'),
      list: $('.party-list'), score: $('.party-score span'), read: $('.pt-read'), awardsK: $('.party-awards .eyebrow'), won: $('.pt-won'), again: $('[data-act="again"]'),
      feed: $('.pt-feed'), bar: $('.pt-bar'), say: $('.pt-say'),
      log: $('.pt-log'), logK: $('.pt-log .eyebrow'), logIn: $('.pt-log-in'),
    };
    this.fx = new Fx(root, { reduced: this.reduced });
    this.bind();
  }

  bind() {
    const r = this.root;
    let down = null;
    r.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;                      // one finger draws the slash; a second one is not part of it
      this.strokeId = e.pointerId;
      // While the row waits to be slashed, a stroke may start anywhere but the bar you talk from.
      if (this.canSlash() && !e.target.closest('.pt-bar, .pt-log')) { this.stroke = [{ x: e.clientX, y: e.clientY }]; return; }
      if (!e.target.closest('button, input, .pt-log')) down = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    r.addEventListener('pointermove', (e) => {
      if (!this.stroke || !this.canSlash() || e.pointerId !== this.strokeId) return;
      this.stroke.push({ x: e.clientX, y: e.clientY });
      this.tryCut();
    }, { passive: true });
    const lift = () => { if (this.stroke && this.canSlash()) this.tryCut(true); this.stroke = null; };
    r.addEventListener('pointercancel', (e) => { if (e.pointerId === this.strokeId) { this.stroke = null; down = null; } });
    r.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.strokeId) return;
      if (this.stroke) return lift();
      if (!down) return;
      const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12 && performance.now() - down.t < 450;
      down = null;
      if (tap && this.stage && this.voting && !this.replay) this.stage.tapAt(e.clientX, e.clientY);
    });
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose();
      else if (a === 'start') this.start();
      else if (a === 'again') (this.replay ? this.watch(this.replay) : this.start());
      else if (a === 'bot') this.addBot();
      else if (a === 'unbot') this.dropBot(b.dataset.id);
      else if (a === 'invite') this.invite();
      else if (a === 'tour') { if (this.T) this.T.startTour(); }
      else if (a === 'share') { const game = this.replay || this.last; if (game && this.cb.onShare) this.cb.onShare(partyFacts(game, this.Y.year)); }
      else if (a === 'rename') this.askName();
      else if (a === 'next') this.advance(true);
      else if (a === 'guess' && !this.replay) this.guess(Number(b.dataset.i));
      else if (a === 'stake' && !this.replay) this.stakeMine(b.dataset.on === '1');
      else if (a === 'react') this.react(b);
      else if (a === 'ask') this.ask(b.dataset.id, b.closest('.pp'));
      else if (a === 'pjoin') { if (this.T && this.phase === 'lobby') this.T.joinPerson(b.dataset.id); }
      else if (a === 'log') this.showLog(true);
      else if (a === 'log-close') this.showLog(false);
    });
    this.el.form.addEventListener('submit', (e) => { e.preventDefault(); this.join(); });
    this.el.bar.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.el.say.value.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
      this.el.say.value = '';
      if (text && !this.replay) this.say(0, text);
    });
    // On a phone the bar rides up on the keyboard, so what is being typed is never under it. Only while a field here
    // is being typed in, and straight there (no easing to chase Safari's own move, which made it let go of the field);
    // let go of, the bar is back at the foot at once (viewport.js puts the page right after the keyboard).
    const vv = window.visualViewport;
    const typing = () => document.activeElement === this.el.say || document.activeElement === this.el.input;
    const rise = () => {
      const kb = vv && typing() ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0;
      this.root.style.setProperty('--kb', `${kb > 60 ? kb : 0}px`);
      this.root.classList.toggle('typing', typing());
    };
    if (vv) { vv.addEventListener('resize', rise); vv.addEventListener('scroll', rise); }
    this.root.addEventListener('focusin', () => requestAnimationFrame(rise));
    this.root.addEventListener('focusout', () => setTimeout(rise, 0));
    window.addEventListener('keydown', (e) => {
      if (!this.active || document.querySelector('.sheet-backdrop')) return;
      if (e.key === 'Escape') {
        if (!this.el.log.hidden) return this.showLog(false);
        if (e.target === this.el.say) return this.el.say.blur();
        return this.cb.onClose();
      }
      if (e.target === this.el.input || e.target === this.el.say) return;       // typing: the keys are the field's
      if (this.voting && !this.replay && e.key >= '1' && e.key <= '6') { e.preventDefault(); return this.guess(Number(e.key) - 1); }
      if (e.key === 'ArrowRight' || e.key === ' ' || (e.key === 'Enter' && !this.tgOn())) {
        if (e.target.closest && e.target.closest('button') && e.key !== 'ArrowRight') return;   // a focused button answers for itself
        e.preventDefault();
        if (this.phase === 'lobby') this.start(); else this.advance(true);
      }
    });
  }

  attach(stage) {
    this.stage = stage;
    stage.on('focus', (d) => { if (this.active && !this.replay && d && d.pick != null) this.guess(d.pick); });
    if (this.active) this.setStage();
  }

  /** The stage, when it is showing the row of cards and ready to be told things. */
  onStage() {
    const S = this.stage;
    return S && S.shotName === 'podium' && !S.pending ? S : null;
  }

  /** True while a pick still counts: the question is up and the clock has not run out. */
  get voting() {
    return this.phase === 'round' && !!this.clock && (this.clock.stage === 'ask' || this.clock.stage === 'vote');
  }

  /**
   * Open the party; `watch` (a saved game's id) plays that game back, or with `final` opens it on its last
   * screen; `host` is someone who asked you in.
   */
  open(Y, { watch = null, host = null, final = false, room = null } = {}) {
    this.Y = Y;
    this.active = true;
    this.ended = null;                    // (an old 'that party has ended' belongs to the last visit, not this one)
    this.replay = null;
    this.phase = null;
    this.clock = null;
    this.cues = [];
    this.token++;
    this.chat = [];
    this.fx.clear();
    this.showLog(false);
    this.el.feed.textContent = '';
    this.root.classList.remove('leaving', 'turn', 'shown', 'replay', 'voting', 'hurry', 'drum', 'slashing');
    this.right = 0;
    crowd.quiet = true;
    const game = watch ? savedGames().find((g) => g.id === watch) : null;
    if (game) return final ? this.finalOf(game) : this.watch(game);
    if (room && !this.T) this.joinRoom = room;
    if (host && !this.joinRoom && this.T) { if (!this.T.on) this.T.start('table'); this.T.addBot(false, host.id); }
    else if (host && !this.joinRoom) { this.bench(); if (!this.botList.some((g) => g.id === host.id)) this.botList.push(this.guestOf(host)); }
    this.root.classList.toggle('in-tg', !!this.T);
    this.seat();
    const m = me();
    if (m && m.name) { this.lobby(); this.link(); }
    else {
      // Someone who came by a link and has not given a name yet sits down at once, as Guest: the table sees their card
      // drop in the moment the link opens, and their name follows when they type it.
      this.askName();
      if (this.T && this.T.on) this.link();
    }
    if (host && !this.joinRoom) this.later(0.9, () => { this.el.note.textContent = `${host.name} asked you in.`; this.say(this.players.findIndex((p) => p.id === host.id), line('hello')); });
  }

  /** What the slash in the corner offers at the party (menu.js): Ask, the chat, and the other ways through the year. */
  menuModel() {
    const cb = this.cb, said = ((this.replay ? this.replay.chat : this.chat) || []).length;
    return {
      actions: [
        ...(cb.onAsk ? [{ label: 'Ask about your year', stay: true, fn: () => cb.onAsk() }] : []),
        ...(said ? [{ label: 'Read the chat', hint: String(said), fn: () => this.showLog(true) }] : []),
      ],
      links: [
        ...(cb.onReel ? [{ label: 'The reel', fn: () => cb.onReel() }] : []),
        ...(cb.onStory ? [{ label: 'Story', fn: () => cb.onStory() }] : []),
        ...(cb.onSpace ? [{ label: 'Spatial', fn: () => cb.onSpace() }] : []),
        { label: 'Overview', fn: () => cb.onClose() },
      ],
    };
  }

  /** The name was changed elsewhere (the slash menu): the table says the new one. */
  renamed() {
    if (!this.active || this.replay || !this.players) return;
    const n = myName();
    if (!n) return;
    this.players[0].name = n;
    this.labelsFor = null;
    if (this.guest()) this.send({ t: 'name', name: n });
    else this.share();
    if (this.phase === 'lobby') this.lobby();
    else if (this.phase === 'name') { this.seat(); this.lobby(); }
    else if (this.phase === 'round') { this.drawStrip(true); }
  }

  close() {
    this.active = false;
    if (this.cb.blade && this.clock && this.clock.stage === 'slash') this.cb.blade.arm(false);
    this.root.classList.remove('slashing');
    this.tweens = []; this.rolls = []; this.cues = [];
    this.token++;
    this.replay = null;
    this.clock = null;
    clearTimeout(this.swapT); clearTimeout(this.turnT);
    this.el.input.blur(); this.el.say.blur();
    this.fx.clear();
    this.unlink();
    this.botList = null;
    if (!(this.T && this.T.on)) { crowd.release(); crowd.quiet = false; }
  }

  /** Something to do a little later, on the game's own clock. It is dropped if the game has moved on by then. */
  later(sec, fn) { this.cues.push({ at: this.now + sec, fn, token: this.token }); }

  /** A bot from the crowd (someone here who said yes, made up on this device). */
  guestOf(person) { return { id: person.id, name: person.name, bot: true, crowd: true, ...spoof(this.Y, person.id) }; }
  /** A bot from the businesses a table starts with. */
  botOf(f) { const sp = spoof(this.Y, f.id); return { ...sp, ...f, bot: true, badges: [['type', f.type], ...sp.badges.slice(1)] }; }
  /** The bots at the table. An empty table starts with none: every bot is one somebody added (Add a bot, here or in
   *  the menu). */
  bench() {
    if (this.tgOn()) { this.botList = this.T.here('table').filter((p) => p.bot).map((p) => this.guestOf(p)); return; }
    if (this.botList == null) this.botList = [];
  }

  /** Who is playing: you, the real people at the table from their own devices, and any bots (six at most). */
  seat() {
    // The seed is the party's own (together.js keeps it in the same place), so a guest who has no name yet sits at
    // the table as the same person the party knows, and naming them later changes only the name.
    const m = me() || {};
    if (!m.seed) { m.seed = Math.random().toString(36).slice(2, 10); write(ME, m); }
    const you = { id: `u-${m.seed}-${tabId()}`, you: true, name: m.name || 'You', ...spoof(this.Y, `me:${m.seed}`) };
    this.bench();
    // On the way to someone else's table, only you until their host says who is there.
    this.players = [you, ...this.remote, ...(this.joinRoom ? [] : this.botList)].slice(0, 6);
  }

  /** One screen at a time: the one that is up leaves first, then the next rises. */
  setPhase(p) {
    const was = this.phase;
    this.phase = p;
    clearTimeout(this.swapT);
    const swap = () => { this.root.dataset.phase = p; this.root.classList.remove('leaving'); };
    if (!was || was === p || this.reduced) return swap();
    this.root.classList.add('leaving');
    this.swapT = setTimeout(swap, 240);
  }

  /** The row of cards, back in line. It stands higher on the screens that have a list under it. */
  setStage() {
    const S = this.stage, parked = this.phase !== 'round';
    if (!S) return;
    this.fitFor = '';
    const room = parked ? this.room() : null;
    const n = this.players.length;
    // Someone came or went while the row stands in the lobby: it changes in place (a newcomer drops in) instead of the
    // whole row going dark and rising again.
    const seats = this.seats();
    if (S.shotName === 'podium' && !S.pending && S.state.n !== n && parked && S.shot.seat) S.shot.seat(S, n, seats);
    if (S.shotName !== 'podium' || S.pending || S.state.n !== n) S.go('podium', { count: n, parked, room, seats });
    else { S.shot.show(S, null); S.shot.park(S, parked, room); if (S.shot.dress) S.shot.dress(S, seats); }
  }

  /**
   * What each card in the row wears and the ink it wears it in, left to right (a seat: wearlist.js). In a party a look
   * is the party's word for that person, the same on every device; yours is this device's own choice, so a pick shows
   * here before the party has heard of it. Outside a party, and in a game watched again, the others wear what the room
   * said of them, or the look their id deals.
   */
  seats() {
    const T = this.tgOn() ? this.T : null, mine = myWear((me() || {}).seed);
    return (this.players || []).map((p, j) => {
      const q = T && T.person(String(p.id));
      return { id: p.id, wear: p.you ? mine : (q && q.wear) || p.wear || dealWear(p.id), ink: this.ink(j) || [242, 246, 255] };
    });
  }

  /**
   * Someone's look or ink changed while the row stands: the row is told (shots.js `dress`). A row still on its way up
   * takes the new seats with it. (While the row and the table disagree about how many there are, someone is being
   * seated: `setStage` is about to say it all.)
   */
  dress() {
    const S = this.stage, G = S && S.pending;
    if (!S || !this.players) return;
    const seats = this.seats();
    if (G) { if (G.name === 'podium' && G.params && G.params.seats && G.params.count === seats.length) G.params.seats = seats; return; }
    if (S.shotName === 'podium' && S.shot.dress && S.state.n === seats.length) S.shot.dress(S, seats);
  }

  /**
   * Where the list under the cards begins, for the row to stand clear of (shots.js, parkFor): the top of everything
   * the screen that is up has to show, measured as if nothing squeezed it, and the bar the cards may not pass.
   * Null on a screen with no list.
   */
  room() {
    const pane = this.root.querySelector(this.phase === 'lobby' ? '.party-lobby' : this.phase === 'awards' ? '.party-awards' : '.none');
    if (!pane || !pane.offsetParent) return null;
    const kids = [...pane.children].filter((el) => el.offsetParent);
    const gap = parseFloat(getComputedStyle(pane).rowGap) || 0;
    // A list that scrolls counts for all of its lines: what matters is the room it would like.
    const tall = kids.reduce((sum, el) => {
      const cs = getComputedStyle(el);
      return sum + (el === this.el.roster || el === this.el.list ? el.scrollHeight : el.offsetHeight) + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
    }, 0) + gap * Math.max(0, kids.length - 1);
    const bar = this.root.querySelector('.party-top').getBoundingClientRect().bottom;
    const rise = this.phase === 'awards' && this.final ? this.climb()[1] : 0;
    return { above: pane.getBoundingClientRect().bottom - tall - 12, top: bar + 6, rise, tall: Math.round(tall) };
  }

  /**
   * Keep the row and the list apart as things change under them (someone joins, the window is resized, the stage
   * arrives late): the row is told where the list begins, and the list where the row ends (`--row`, which the
   * stylesheet takes as the highest the list may start; past that the roster scrolls).
   */
  fit() {
    const S = this.onStage();
    if (!S || (this.phase !== 'lobby' && this.phase !== 'awards')) return;
    const key = `${this.phase}|${this.players.length}|${innerWidth}x${innerHeight}|${this.el.roster.childElementCount}|${this.el.list.childElementCount}|${this.final ? 1 : 0}`;
    if (key === this.fitFor) return;
    // Measured loose first. If the list would still run under the cards with the row as high as it goes, the
    // final's ranked row climbs less (`low`); if that is not enough, or there is no climb to give up, the screen
    // is set tighter (smaller heading, closer lines: `tight` in party.css); and if a full table still does not
    // fit and the screen is wide (a short laptop window), the names go in two columns (`cols`). Measured again
    // after each.
    this.root.classList.remove('tight', 'cols');
    this.low = false;
    let room = this.room();
    if (!room) return;
    this.fitFor = key;
    S.shot.park(S, true, room);
    const under = () => S.state.band && room.above < S.state.band.bottom - 3;
    if (under() && room.rise) { this.low = true; room = this.room(); S.shot.park(S, true, room); }
    if (under()) { this.root.classList.add('tight'); room = this.room(); S.shot.park(S, true, room); }
    if (under() && this.players.length > 3 && this.root.querySelector('.party').clientWidth >= 460) {
      this.el.list.style.setProperty('--half', Math.ceil(this.players.length / 2));
      this.root.classList.add('cols'); room = this.room(); S.shot.park(S, true, room);
    }
    if (this.phase === 'awards' && this.posed) this.pose();
    const band = S.state.band;
    if (band) this.root.style.setProperty('--row', `${Math.round(band.bottom + 10)}px`);
    for (const el of [this.el.roster, this.el.list]) el.classList.toggle('runs', el.scrollHeight > el.clientHeight + 2);
  }

  // ---------------------------------------------------------------- starting, and bots

  /** A new game, from the lobby or the final. At someone else's table their host is asked to start it. */
  start() {
    if (this.replay) return;
    if (this.guest()) { this.send({ t: 'start' }); if (this.phase === 'lobby') this.el.note.textContent = 'Starting…'; return; }
    if (this.hosting()) this.settle();
    if (this.players.length < 2) { if (this.phase === 'lobby') this.el.note.textContent = 'It takes two: add a bot, or bring someone in from the menu.'; return; }
    this.round(0, true);
  }

  /** Another bot at the table (for testing). At someone else's table, their host is asked. */
  addBot() {
    if (this.replay) return;
    if (this.tgOn()) { if (this.phase === 'lobby' && this.players.length >= 6) this.el.note.textContent = 'The table is full: six is the most.'; else this.T.addBot(); return; }
    if (this.guest()) return this.send({ t: 'bot', op: 'add' });
    if (this.phase !== 'lobby') return;
    if (this.players.length >= 6) { this.el.note.textContent = 'The table is full: six is the most.'; return; }
    this.bench();
    const seated = new Set(this.players.map((p) => p.id));
    const f = friends(this.Y).find((x) => !seated.has(x.id)), c = f ? null : crowd.people.find((x) => !seated.has(x.id));
    const bot = f ? this.botOf(f) : c ? this.guestOf(c) : null;
    if (!bot) return;
    this.botList.push(bot);
    this.seat();
    this.lobby(bot.id);
    this.share();
  }

  /** A bot leaves the table. */
  dropBot(id) {
    if (this.replay) return;
    if (this.tgOn()) { this.T.dropBot(id); return; }
    if (this.guest()) return this.send({ t: 'bot', op: 'drop', id });
    if (this.phase !== 'lobby' || !this.botList) return;
    this.botList = this.botList.filter((p) => p.id !== id);
    this.seat();
    this.lobby();
    this.share();
  }

  // ---------------------------------------------------------------- the live room (room.js)

  live() { return !!(this.net && !this.replay); }
  hosting() { return !!(this.net && this.net.host && !this.replay); }
  guest() { return !!(this.net && !this.net.host && !this.replay); }
  /** Whether what player `p` does here goes to the room: yours, and the bots' when this device plays for them. */
  speaks(p) { return !this.inbound && this.live() && (p.you || (p.bot && this.hosting())); }
  send(msg) { if (this.live()) this.net.room.send({ ...msg, from: this.players[0].id }); }
  /** Run `fn` as something heard from the room (so it is not sent back). */
  heard(fn) { const was = this.inbound; this.inbound = true; try { fn(); } finally { this.inbound = was; } }
  ix(id) { return this.players ? this.players.findIndex((p) => p.id === id) : -1; }

  pack(p) {
    const wear = p.you ? myWear((me() || {}).seed) : p.wear || dealWear(p.id);          // (what their card wears: wearlist.js)
    return { id: p.id, name: p.you && !myName() ? '' : p.name, type: p.type, bot: !!p.bot, wear, badges: (p.badges || []).filter((b) => b[0] !== 'type'), ...Object.fromEntries(KEYS.map((k) => [k, Math.round(p[k] || 0)])) };
  }

  unpack(o) {
    if (!o || typeof o !== 'object' || !o.id) return null;
    const type = TYPES[o.type] ? o.type : 'operator';
    const p = { id: String(o.id).slice(0, 48), name: tidy(o.name) || 'Guest', type, bot: !!o.bot, badges: cleanBadges(o.badges, type) };
    p.wear = o.wear && typeof o.wear === 'object' ? cleanWear(o.wear) : dealWear(p.id);
    KEYS.forEach((k) => { p[k] = Math.max(0, Number(o[k]) || 0); });
    return p;
  }

  roster() { return this.players.map((p) => this.pack(p)); }

  /** Host: everyone's devices get the table as it is now. */
  share() { if (this.hosting()) this.send({ t: 'roster', host: this.players[0].id, players: this.roster() }); }

  /** Who is in for the next game: the host's own list, or the host's word for it. */
  onDeck() { return (this.hosting() ? this.waiting : this.benched || []).filter((p) => !this.players.some((q) => q.id === p.id)); }

  /**
   * Host: whoever opened the link mid-game is seen at once, on every device: their card comes into the row of
   * players (at its end, for the next game), and the row makes room for it.
   */
  shareDeck() {
    if (this.hosting()) this.send({ t: 'bench', players: this.waiting.map((p) => this.pack(p)) });
    if (this.phase === 'round') this.drawStrip();
  }

  /** Host, before a game: whoever left goes, whoever was waiting sits down (and with a real person here, no bots). */
  settle() {
    if (this.waiting.length) this.botList = [];
    this.remote = [...this.remote.filter((p) => !p.gone), ...this.waiting].slice(0, 5);
    this.waiting = [];
    this.seat();
    this.labelsFor = null;
  }

  /**
   * Open this table's room, or with a link to someone else's, join theirs. The game never waits for it: a table
   * with no room is still a table.
   */
  link() {
    if (this.net || this.replay || !this.active || !this.players) return;
    if (this.T) return this.linkParty();
    const name = this.joinRoom;
    const room = new Room({
      message: (msg, from) => this.hear(msg, from),
      joined: (id, hello) => this.arrived(id, hello),
      left: (id) => this.departed(id),
      lost: () => this.hostGone(),
    });
    const net = this.net = { room, host: !name, state: 'connecting', hostId: null, ready: null };
    // The frame loop stops while this page is in the background, but the others at the table are waiting on it: a live
    // game goes on from here at a few steps a second.
    clearInterval(this.awayTimer);
    let last = performance.now();
    this.awayTimer = setInterval(() => {
      const now = performance.now(), gap = Math.min(1, (now - last) / 1000);
      last = now;
      if (!document.hidden || !this.active || this.net !== net || this.phase === 'lobby') return;
      for (let t = gap; t > 1e-3; t -= 0.05) this.tick(Math.min(0.05, t));
    }, 250);
    const done = () => { if (this.net === net) { net.state = 'open'; this.status(); } };
    if (name) net.ready = room.join(name, { player: this.pack(this.players[0]) }).then(done, () => { if (this.net === net) this.unreachable(); });
    else net.ready = room.host().then(done, () => { if (this.net === net) { this.net = null; room.close(); this.status(); } });
    this.status();
  }

  // ---------------------------------------------------------------- in a party (together.js)
  // The table is one of the party's worlds: its room is the party's, as a channel (`port('table')`) whose host is
  // whoever runs the table (together.js `driver`). Who is at the table, the bots, the chat and Invite are the party's.

  tgOn() { return !!(this.T && this.T.on && !this.replay); }

  /** The party this table is part of (main.js). */
  together(T) {
    this.T = T;
    T.world('table', {
      hear: (m, from) => { const N = this.net; if (N && N.port) N.room.hear(m, from); },
      change: () => this.tgChange(),
      said: (p, text) => { const j = this.ix(p.id); if (j >= 0 && this.active && !this.replay) { this.nudge(j); this.note({ p: j, m: text }); } },
      emo: (p, e, mine) => {
        const j = this.ix(p.id);
        if (j < 0 || !this.active || this.replay || this.phase === 'name') return false;
        this.heard(() => this.emote(j, e, mine, true));
        return true;
      },
      tour: (k) => this.tgTour(k),
    });
  }

  linkParty() {
    const T = this.T;
    if (!T.on) T.start('table');
    if (!T.on) return;
    const port = T.port('table', { message: (m, from) => this.hear(m, from), joined: (id, hello) => this.arrived(id, hello) }, () => ({ player: this.pack(this.players[0]) }));
    this.net = { room: port, host: port.isHost, state: 'open', hostId: T.driver('table'), ready: Promise.resolve(), port: true };
    this.fullAt = Date.now();                                  // (the port has just said hello: no second knock for a moment)
    this.joinRoom = null;
    clearInterval(this.awayTimer);
    let last = performance.now();
    const net = this.net;
    this.awayTimer = setInterval(() => {
      const now = performance.now(), gap = Math.min(1, (now - last) / 1000);
      last = now;
      if (!document.hidden || !this.active || this.net !== net || this.phase === 'lobby') return;
      for (let t = gap; t > 1e-3; t -= 0.05) this.tick(Math.min(0.05, t));
    }, 250);
    if (port.isHost) { this.bench(); this.seat(); if (this.phase === 'lobby') this.lobby(); this.share(); }
    this.status();
  }

  /** The party changed: whoever runs the table now, who has left it, the bots at it. */
  tgChange() {
    if (!this.active || this.replay || !this.players) return;
    this.dress();                                              // (someone's look or ink may be what changed: yours too, on the name screen, where your card already stands)
    const T = this.T, N = this.net;
    if (this.phase === 'name' && !(T.on && N && N.port)) { if (T.on && !N) this.link(); return; }
    if (!T.on) {
      // Out of the party: the table is this device's own again (its bots, no room until Invite).
      if (N && N.port) { this.unlink(); this.botList = null; this.seat(); if (this.phase === 'lobby') this.lobby(); }
      return;
    }
    if (!N) { this.link(); return; }
    if (!N.port) return;
    if (N.hostId !== T.driver('table')) { this.unlink(); this.link(); return; }
    if (!this.hosting()) {
      // At the table without a seat (a full table someone may just have left, or a phone that slept and was taken
      // for gone): knock again, a few seconds apart at most. Mid-game the host only says "wait" again.
      const me = T.person(T.id);
      if (this.sitting !== true && me && me.w === 'table' && Date.now() - (this.fullAt || 0) > 4000 && N.room.hello) { this.fullAt = Date.now(); N.room.hello(); }
      return;
    }
    const at = new Set(T.here('table').map((p) => p.id));
    this.known = this.known || new Set();
    for (const p of (T.s ? T.s.people : [])) this.known.add(p.id);
    // (Someone whose hello has only just come stays: a phone still opening the link says hello to the table before
    // the party has heard of it, and seating them, unseating them and seating them again showed as a card in, out
    // and in again. They go once the party says they are somewhere else, or loses them after knowing them, or has not
    // heard of them for a long while. The table looks again when that time is up.)
    for (const p of this.remote.slice()) {
      if (at.has(p.id)) continue;
      const q = T.person(p.id), age = Date.now() - (p.came || 0), wait = q ? (q.w ? 6000 : Infinity) : this.known.has(p.id) ? 0 : 60000;
      if (age >= wait) { this.departed(p.id); continue; }
      if (wait === Infinity) continue;
      clearTimeout(this.recheck);
      this.recheck = setTimeout(() => this.tgChange(), wait + 100 - age);
    }
    // ...and whoever was taken for gone mid-game and is at the table again has their seat back. (A phone that slept,
    // a tunnel: its line comes up again by itself, and its own table, which never knew, says no second hello.)
    for (const p of this.remote) if (p.gone && at.has(p.id)) { p.gone = false; const q = this.players.find((x) => x.id === p.id); if (q) q.gone = false; this.notice(`${p.name} is back.`); }
    const had = this.waiting.length;
    this.waiting = this.waiting.filter((p) => at.has(p.id));
    if (had !== this.waiting.length) this.shareDeck();
    // Someone at the table again who has no seat (taken for gone between games, a phone that slept, and back in the
    // party since): the table says who is seated, and their page, not on the list, knocks for its seat again.
    const seated = new Set([...this.remote, ...this.waiting].map((p) => p.id));
    if (T.here('table').some((p) => !p.bot && p.id !== T.id && !seated.has(p.id)) && Date.now() - (this.rosterAt || 0) > 3000) { this.rosterAt = Date.now(); this.share(); }
    if (this.phase === 'lobby' || this.phase === 'awards') {
      const want = T.here('table').filter((p) => p.bot).map((p) => p.id).join('|');
      if (want !== (this.botList || []).map((p) => p.id).join('|')) {
        this.bench(); this.seat();
        if (this.phase === 'lobby') this.lobby();
        this.share();
      }
    }
  }

  /** The tour asks the table for its leg: the quiz (its driver starts it), or the podium (everyone at the table). */
  tgTour(k) {
    if (!this.active || this.replay || !this.players) return;
    if (k === 'quiz' && this.hosting() && (this.phase === 'lobby' || this.phase === 'awards')) { this.settle(); if (this.players.length >= 2) this.round(0, true); else this.T.quizDone({}); }   // (nobody to play: on to the next leg)
    if (k === 'final') this.heard(() => this.tourFinal(this.T.totals()));
  }

  /** The tour's podium: everyone in the tour by their points over every leg. */
  tourFinal(rows) {
    if (!rows.length) return;
    const you = this.players[0];
    this.players = rows.slice(0, 6).map((r) => (r.you ? you : { id: r.id, name: r.name, bot: r.bot, remote: !r.bot, ...r.yr }));
    if (!this.players.includes(you)) this.players[this.players.length - 1] = you;
    this.labelsFor = null; this.stripFor = null;
    this.begin();
    this.scores = this.players.map((p) => (rows.find((r) => r.id === p.id) || { pts: 0 }).pts);
    this.tourEnd = true;
    this.i = ROUNDS.length - 1;
    this.awards();
    this.tourEnd = false;
    this.el.awardsK.textContent = 'The tour';
    this.el.score.textContent = 'Quiz and stop game: every leg counted.';
    this.setStage();
  }

  /** Leave the room (close it, if it is ours). */
  unlink() {
    const N = this.net;
    this.net = null;
    clearInterval(this.awayTimer);
    if (N) N.room.close();
    this.remote = []; this.waiting = [];
    this.tableFull = false;
  }

  /** The line under the lobby that says where this table is. */
  roomLine() {
    const N = this.net;
    if (this.ended) return this.ended;
    if (this.joinRoom && (!N || N.state === 'connecting')) return 'Joining the party…';
    if (!N || N.state !== 'open') return '';
    if (!N.host) return this.sitting === false ? (this.tableFull ? 'The table is full: six play at a time. You sit down when a seat frees.' : 'A game is on. You sit down for the next one.') : `At ${this.hostName() || 'their'}’s table. Anyone here can start.`;
    const live = this.remote.filter((p) => !p.gone).length;
    return live ? `Live: ${live + 1} at the table.` : '';
  }

  hostName() { const N = this.net, h = N && this.players && this.players.find((p) => p.id === N.hostId); return h ? h.name : ''; }

  status() {
    if (!this.active || this.phase !== 'lobby') return;
    this.el.note.textContent = this.roomLine();
    this.root.classList.toggle('guest', this.guest() || !!this.joinRoom);
  }

  /** A line in the corner from nobody in particular (someone left; someone is waiting for the next game). */
  notice(text) {
    const el = document.createElement('p');
    el.className = 'sys';
    el.textContent = text;
    el.addEventListener('animationend', (e) => { if (e.animationName === 'pt-feed-out') el.remove(); });
    this.el.feed.appendChild(el);
    while (this.el.feed.childElementCount > 3) this.el.feed.firstElementChild.remove();
    if (this.reduced) setTimeout(() => el.remove(), 6500);
  }

  /** Host: a real person has opened the link. In the lobby they sit down at once (and the bots get up). */
  arrived(id, hello) {
    if (!this.active || !this.hosting()) return;
    const p = this.unpack(hello && hello.player);
    if (!p) return;
    p.bot = false; p.remote = true; p.id = id; p.came = Date.now();
    this.ended = null;
    const here = this.remote.findIndex((x) => x.id === id);
    if (here < 0 && 1 + this.remote.length + this.waiting.length >= 6) {
      // Six sit at a table. In a party the table is the party's one table, so a seventh is told who is sat and waits
      // for a seat (sent off to "a table of their own" they would knock here again at once, and for ever).
      if (this.net.port) this.net.room.to(id, { t: 'wait', full: 1, host: this.players[0].id, players: this.roster(), from: this.players[0].id });
      else this.net.room.to(id, { t: 'full', from: this.players[0].id });
      return;
    }
    if (this.phase !== 'lobby') {
      if (here >= 0) { this.remote[here].gone = false; const q = this.players.find((x) => x.id === id); if (q) q.gone = false; return; }
      this.waiting = [...this.waiting.filter((x) => x.id !== id), p];
      this.net.room.to(id, { t: 'wait', host: this.players[0].id, players: this.roster(), from: this.players[0].id });
      this.notice(`${p.name} is here for the next game.`);
      this.shareDeck();
      return;
    }
    if (here >= 0) this.remote[here] = p; else this.remote.push(p);
    this.botList = [];                                         // a real person: the bots get up
    this.seat();
    this.lobby(p.id);
    this.el.note.textContent = `${p.name} is in.`;
    this.share();
    this.cb.onLock && this.cb.onLock(0);
  }

  /** Host: someone's device has gone. In the lobby their seat goes; mid-game it stays empty until the game ends. */
  departed(id) {
    if (!this.active) return;
    const had = this.waiting.length;
    this.waiting = this.waiting.filter((p) => p.id !== id);
    if (had !== this.waiting.length) this.shareDeck();
    const p = this.remote.find((x) => x.id === id);
    if (!p) return;
    if (this.phase === 'lobby') {
      this.remote = this.remote.filter((x) => x.id !== id);
      this.seat();
      this.lobby();
      this.el.note.textContent = `${p.name} left.`;
      this.share();
    } else {
      p.gone = true;
      const q = this.players.find((x) => x.id === id);
      if (q) q.gone = true;
      this.notice(`${p.name} left.`);
    }
  }

  /** Guest: the host's device has gone. Whatever is on carries on here, and this becomes a table of its own. */
  hostGone() {
    const name = this.hostName();
    this.unlink();
    this.joinRoom = null;
    this.botList = null;
    this.sitting = null;
    (this.players || []).forEach((p) => { if (!p.you) p.gone = true; });
    this.ended = `${name || 'The host'} left. This is your table now.`;
    if (this.phase === 'lobby' || this.phase === 'name') { this.seat(); this.lobby(); }
    else this.notice(`${name || 'The host'} left.`);
    this.link();
  }

  /** Guest: the link's room is not there (or full). This becomes a table of its own. */
  unreachable(why = '') {
    this.unlink();
    this.joinRoom = null;
    this.botList = null;
    this.sitting = null;
    this.ended = why === 'full' ? 'That table is full. This one is yours.' : 'That party has ended, or the link is old. This table is yours.';
    this.seat();
    if (this.phase === 'lobby') this.lobby();
    this.link();
  }

  /** Guest: the host says who is at the table (`wait`: everyone but you, until the next game). */
  setRoster(msg, waiting = false, quiet = false) {
    const you = this.players[0];
    if (msg.host) this.net.hostId = String(msg.host);
    const list = (msg.players || []).map((o) => this.unpack(o)).filter(Boolean);
    this.sitting = !waiting && list.some((p) => p.id === you.id);
    this.ended = null;
    // Not on the host's list, though at the table (the host took this page for gone while it was quiet): knock again.
    const N = this.net, T = this.T, mine = T && T.on ? T.person(T.id) : null;
    if (!waiting && !this.sitting && !this.tableFull && N && N.port && N.room.hello && mine && mine.w === 'table' && Date.now() - (this.fullAt || 0) > 1500) { this.fullAt = Date.now(); N.room.hello(); }
    const others = list.filter((p) => p.id !== you.id).map((p) => ({ ...p, remote: !p.bot }));
    if (this.phase === 'round' && !quiet) {                    // mid-game only names change; the seats stay as they are
      others.forEach((o) => { const q = this.players.find((p) => p.id === o.id); if (q) { q.name = o.name; q.wear = o.wear; } });
      this.drawStrip(true);
      this.dress();
      return;
    }
    this.players = [you, ...others].slice(0, 6);
    this.remote = others.filter((p) => !p.bot);
    this.botList = others.filter((p) => p.bot);
    this.labelsFor = null; this.stripFor = null;
    if (quiet) return;
    if (this.phase === 'lobby' || (waiting && this.phase !== 'name')) this.lobby();
  }

  /** Guest: the host has closed the vote: what everyone had locked in by then is what counts, here too. */
  closeFrom(msg) {
    if (this.phase !== 'round' || !this.votes) return;
    const got = new Map();
    (msg.votes || []).forEach((v) => { const j = this.ix(v.id); if (j >= 0) got.set(j, v); });
    this.closing = true;
    try {
      this.votes.forEach((v, j) => {
        const w = got.get(j);
        if (!w) {                                              // the host never had it in time
          if (v.k >= 0) { this.votes[j] = { k: -1, t: null }; if (j === 0) { this.picked = -1; this.mark(-1); } }
          return;
        }
        const k = this.ix(w.k);
        if (k >= 0 && (v.k !== k || v.t !== Number(w.at))) this.lock(j, k, Number(w.at) || 0);
      });
    } finally { this.closing = false; }
    if (this.clock && (this.clock.stage === 'ask' || this.clock.stage === 'vote')) this.toDrum(msg.word || 'Time.');
  }

  /** Something from the room. */
  hear(msg, from) {
    if (!this.active || !msg || this.replay || !this.players) return;
    // Asks of the host (from a guest): handled as if done here, so they reach the room.
    if (this.hosting() && msg.t === 'start') { if (this.phase === 'lobby' || this.phase === 'awards') this.start(); return; }
    if (this.hosting() && msg.t === 'bot') { if (this.phase === 'lobby') (msg.op === 'drop' ? this.dropBot(String(msg.id)) : this.addBot()); return; }
    if (this.hosting() && msg.t === 'name') {
      const n = tidy(msg.name), p = this.remote.find((x) => x.id === from);
      if (!p || !n) return;
      p.name = n;
      const q = this.players.find((x) => x.id === from);
      if (q) q.name = n;
      this.labelsFor = null;
      if (this.phase === 'lobby') this.lobby(); else this.drawStrip(true);
      this.share();
      return;
    }
    this.heard(() => {
      const j = this.ix(msg.id != null ? String(msg.id) : from);
      switch (msg.t) {
        case 'roster': if (this.guest()) { this.setRoster(msg); if (this.sitting) this.tableFull = false; } break;
        case 'wait': if (this.guest()) { this.tableFull = !!msg.full; this.fullAt = Date.now(); this.setRoster(msg, true); } break;
        case 'bench': if (this.guest()) { this.benched = (Array.isArray(msg.players) ? msg.players : []).slice(0, 6).map((o) => this.unpack(o)).filter(Boolean); if (this.phase === 'round') this.drawStrip(); } break;
        case 'full':
          if (!this.guest()) break;
          if (this.net.port) { this.tableFull = true; this.fullAt = Date.now(); this.sitting = false; if (this.phase === 'lobby') this.lobby(); }   // (an older host's word for it)
          else this.unreachable('full');
          break;
        case 'round':
          if (!this.guest()) break;
          if (msg.players) this.setRoster(msg, false, true);
          if (Array.isArray(msg.qs)) this.qsIn = roundsOf(msg.qs).map((r) => r.key);
          if (this.sitting) this.round(Number(msg.i) || 0, !!msg.fresh);
          break;
        case 'vote': {
          // A guest votes only for themself; the host also for its bots.
          const k = this.ix(String(msg.k));
          if (j > 0 && k >= 0 && (this.guest() || String(msg.id) === from)) this.lock(j, k, Number(msg.at) || 0);
          break;
        }
        case 'close': if (this.guest()) this.closeFrom(msg); break;
        // Double or nothing, before the last question: each player says for themself (the host also for its bots),
        // and the host's list, when its clock runs out, is what everyone plays by.
        case 'stake':
          if (j > 0 && (this.guest() || String(msg.id) === from)) this.stake(j, !!msg.on, Number(msg.at) || 0);
          break;
        case 'stakes': if (this.guest()) this.stakesFrom(msg); break;
        case 'cut': {
          if (msg.i != null && Number(msg.i) !== this.i) break;  // a slash from a round already gone
          const ang = msg.ang == null || !Number.isFinite(Number(msg.ang)) ? null : Number(msg.ang);
          if (this.waitingCut()) this.cutRow(ang, j);
          else if (this.phase === 'round' && this.clock && ['ask', 'vote', 'drum'].includes(this.clock.stage)) {
            if (this.pendingCut === undefined) this.pendingCut = { ang, j };
            else if (ang != null && j > 0) this.lateQ.push({ j, ang });
          } else if (ang != null && j > 0) this.heardStroke(j, ang);   // two at once: the row was cut here by the other
          break;
        }
        case 'stroke':
          if (j > 0 && Number(msg.i) === this.i && Number.isFinite(Number(msg.ang))) this.heardStroke(j, Number(msg.ang));
          break;
        case 'say': if (j > 0 && typeof msg.text === 'string') this.say(j, msg.text.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX), msg.keep !== false); break;
        case 'emo': if (j > 0 && typeof msg.e === 'string' && msg.e.length <= 8) this.emote(j, msg.e, false, msg.keep !== false); break;
        case 'final':
          if (this.guest() && this.phase === 'round') this.awards();
          else if (this.guest() && this.phase === 'lobby' && this.sitting === false) { this.sitting = null; this.el.note.textContent = 'That game is over. Anyone here can start the next.'; }
          break;
        default: break;
      }
    });
  }

  // ---------------------------------------------------------------- name

  askName() {
    const m = me();
    this.setPhase('name');
    this.el.step.textContent = '';
    this.el.input.value = (m && m.name) || '';
    this.el.hello.textContent = this.joinRoom ? 'You’re joining a party. Everyone plays with a made-up year for now.' : 'Everyone plays with a made-up year for now.';
    this.setStage();
    // A pointer that can hover has a keyboard under it: take the name straight away. (On a phone the
    // keyboard would cover the page before it has been seen; there the field waits for a tap.)
    if (typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches) setTimeout(() => { if (this.active && this.phase === 'name') this.el.input.focus({ preventScroll: true }); }, 420);
  }

  join() {
    const name = tidy(this.el.input.value);
    if (!name) {
      this.el.hello.textContent = 'Any name will do.';
      this.el.input.focus({ preventScroll: true });
      return;
    }
    setMe(name);
    this.el.input.blur();
    this.seat();
    this.lobby();
    this.link();
    // Already at the party's table as Guest (open): the table, and the party, hear the name.
    if (this.net && this.net.port) { if (this.guest()) this.send({ t: 'name', name }); else this.share(); }
    if (this.T && this.T.on) this.T.renamed();
  }

  // ---------------------------------------------------------------- lobby

  lobby(fresh = null) {
    this.setPhase('lobby');
    this.clock = null;
    this.el.step.textContent = '';
    this.el.note.textContent = this.roomLine();
    this.root.classList.toggle('guest', this.guest() || !!this.joinRoom);
    // A line each: the name, then the plates with their marks alone (what each mark says is in its title).
    const dense = true;
    this.el.roster.classList.toggle('dense', dense);
    this.el.roster.innerHTML = this.players.map((p, i) => `
      <li class="${p.id === fresh ? 'new' : ''}" style="--i:${p.id === fresh ? 0 : i};${this.inkCss(i)}">
        ${p.you ? `<button class="pr-n" data-act="rename" aria-label="${esc(p.name)}. Change your name">${esc(p.name)}</button>` : `<b class="pr-n">${esc(p.name)}</b>`}
        <span class="pr-r">${p.you ? 'You' : p.bot ? `Bot<button class="pr-x" data-act="unbot" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">${ic('x', { w: 'regular' })}</button>` : p.gone ? 'Left' : 'Live'}</span>
        ${badges(p, dense)}
      </li>`).join('');
    this.peopleFor = null;
    this.drawPeople();
    this.setStage();
  }

  /**
   * Who else is on Wrapped right now (presence.js): real people, each a tap away from this table. Nobody is made up:
   * with nobody else on, the row and its heading are not there. Rebuilt only when the faces change.
   */
  drawPeople() {
    const P = this.T && this.T.presence;
    const seated = new Set(this.players.map((p) => p.id));
    const list = (P ? P.people : []).filter((p) => !seated.has(p.id)).slice(0, 12);
    this.el.count.textContent = list.length ? String(list.length) : '';
    // Everyone else on Wrapped right now, by name, right here: one tap brings them to this table, no question asked
    // of them (together.js `bringPerson`). With nobody else on, the row and its heading are not there.
    this.el.on.hidden = this.el.people.hidden = !list.length;
    const sig = list.map((p) => p.id).join('|');
    this.el.people.classList.toggle('full', this.players.length >= 6);
    if (sig !== this.peopleFor) {
      const keep = new Map([...this.el.people.children].map((el) => [el.dataset.id, el]));
      const frag = document.createDocumentFragment();
      list.forEach((p, i) => {
        let el = keep.get(p.id);
        if (!el) {
          // Each face: tap it (or Bring in) and they come to this table; Join takes you into their party instead.
          el = document.createElement('div');
          el.className = 'pp'; el.dataset.id = p.id; el.setAttribute('role', 'listitem');
          el.style.setProperty('--i', this.peopleFor == null ? i : 0);
          el.innerHTML = `<button type="button" class="pp-b" data-act="ask" data-id="${esc(p.id)}">${disc(p)}<span class="pp-n">${esc(p.name)}</span></button>`
            + `<span class="pp-acts"><button type="button" class="pp-j" data-act="pjoin" data-id="${esc(p.id)}" aria-label="Join ${esc(p.name)}’s party">Join</button>`
            + `<button type="button" class="pp-w" data-act="ask" data-id="${esc(p.id)}"></button></span>`;
        }
        frag.appendChild(el);
      });
      this.el.people.replaceChildren(frag);
      this.peopleFor = sig;
    }
    for (const el of this.el.people.children) {
      const p = list.find((x) => x.id === el.dataset.id);
      if (!p || el.classList.contains('asked')) continue;
      el.querySelector('.pp-w').textContent = 'Bring in';
      el.querySelector('.pp-b').setAttribute('aria-label', `${p.name}. Bring them to your table`);
    }
    this.lead();
  }

  /**
   * The lobby's next step, shown and not said: alone, inviting is the gold one (and the first face in the row, or
   * Invite, glows once); with someone else at the table, Start is. A guest's next step is Start.
   */
  lead() {
    const r = this.root, inv = r.querySelector('[data-act="invite"]'), st = r.querySelector('.party-lobby [data-act="start"]');
    if (!inv || !st) return;
    const company = this.players.filter((p) => !p.bot).length > 1 || (this.remote && this.remote.some((p) => !p.gone));
    inv.classList.toggle('gold', !company); st.classList.toggle('gold', !!company);
    if (this.phase !== 'lobby' || !this.active) return;
    const first = this.el.people.hidden ? null : this.el.people.querySelector('.pp:not(.asked)');
    if (company) coach(st, 'lobby-start');
    else if (first) coach(first, 'lobby-bring');
    else coach(inv, 'lobby-invite');
  }
  /** The people online changed (main.js, from presence.js). */
  peopleChanged() { if (this.active && this.phase === 'lobby') this.drawPeople(); }

  /** Bring someone from the row to this table: their page joins this party (together.js `bringPerson`). */
  ask(id, el) {
    if (!el || el.classList.contains('asked') || this.phase !== 'lobby') return;
    if (this.players.length >= 6) { this.el.note.textContent = 'The table is full: six is the most.'; return; }
    if (!(this.T && typeof this.T.bringPerson === 'function')) return;
    el.classList.add('asked');
    el.querySelector('.pp-w').textContent = 'Bringing';
    this.T.bringPerson(id);
    // (Seated, they leave the row by themselves. If they never arrive, the row offers them again.)
    setTimeout(() => { el.classList.remove('asked'); this.peopleFor = ''; if (this.active && this.phase === 'lobby') this.drawPeople(); }, 8000);
  }

  /**
   * The link to this table's live room (someone else's table: theirs). It opens on a page of its own, so what it
   * shows when pasted is the party's. Null if the room could not open.
   */
  async inviteLink() {
    if (!this.net) this.link();
    if (!this.net) return null;
    try { await this.net.ready; } catch (_) { /* below */ }
    if (!(this.net && this.net.state === 'open' && this.net.room.name)) return null;
    const url = new URL(roomLink(this.net.room.name));
    url.searchParams.set('seed', SEED);                 // (the company this table is drawn from: data.js)
    return url.toString();
  }

  async invite() {
    if (this.T) { this.T.invite(); return; }
    if (!this.net || this.net.state !== 'open') this.el.note.textContent = 'Opening the room…';
    const link = await this.inviteLink();
    if (!link) { this.el.note.textContent = 'The live room would not open. Check the connection, then Invite again.'; return; }
    // Where the device has a share sheet, the invite goes out through it (Messages, Slack, wherever).
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Let’s play', text: `${this.players[0].name} wants to see whose year was bigger.`, url: link }); this.el.note.textContent = 'Sent. Whoever opens it sits down here, live.'; return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(link);
      this.el.note.textContent = 'Link copied. Whoever opens it sits down here and plays live.';
    } catch (_) {
      this.el.note.innerHTML = `Send this link: <span class="party-link">${esc(link)}</span>`;
    }
  }

  // ---------------------------------------------------------------- talk

  /** Player `j` says something: it rises in the corner, and is kept with the game. */
  say(j, text, note = true) {
    const p = this.players && this.players[j];
    if (!p || !text) return;
    // In a party what is said is the party's (together.js shows it, and tells this table: `said`).
    if (this.tgOn()) { if (this.speaks(p)) (p.you ? this.T.say(text) : this.T.botSay(p.id, text)); return; }
    if (this.speaks(p)) this.send({ t: 'say', id: p.id, text, keep: note, relay: 1 });
    const el = document.createElement('p');
    el.className = p.you ? 'you' : '';
    el.innerHTML = `<b>${esc(p.you ? 'You' : p.name)}</b> ${esc(text)}`;
    el.addEventListener('animationend', (e) => { if (e.animationName === 'pt-feed-out') el.remove(); });
    this.el.feed.appendChild(el);
    while (this.el.feed.childElementCount > 3) this.el.feed.firstElementChild.remove();
    if (this.reduced) setTimeout(() => el.remove(), 6500);
    this.nudge(j);
    snd(p.you ? 'send' : 'get', p.you ? {} : { level: 0.45 });   // (the table talks a lot: what others say is kept under what you do)
    if (note) this.note({ p: j, m: text });
  }

  /**
   * Where reactions go up (as on a live stream): one column at the right edge, rising from just above the bar, or
   * from above Next while Next is showing. Every line of text on the screen is centred or on the left, so nothing
   * in the column ever crosses a word. In the party's box.
   */
  lane() {
    const box = this.fx.root.getBoundingClientRect();
    const barEl = this.root.querySelector('.pt-bar'), bar = barEl && barEl.offsetParent ? barEl.getBoundingClientRect() : null;
    // Over the last button of the bar: the screen's right edge on a phone, the column's on a wide screen.
    const right = bar ? bar.right : box.right - 12, cx = right - 18;
    const nx = this.el.next && !this.el.next.hidden && this.el.next.offsetParent ? this.el.next.getBoundingClientRect() : null;
    const next = nx && nx.right > cx - 24 && nx.left < cx + 24 ? nx : null;
    const floor = next ? next.top : bar ? bar.top : box.bottom - 96;
    // How high the column may go: it fades out under the lowest thing in its path (the names under the cards;
    // in the lobby, the row of people), so a reaction never floats across a word either.
    let top = box.height * 0.42;
    const x0 = cx - 22, x1 = cx + 24, below = floor - 40;
    const over = (el) => { const r = el.getBoundingClientRect(); if (r.width && r.height && r.right > x0 && r.left < x1 && r.bottom < below) top = Math.max(top, r.bottom - box.top + 10); };
    if (this.phase === 'round') [...this.el.labels.children].forEach(over);
    else { const pane = this.root.querySelector(`section[data-phase="${this.phase}"]`); if (pane) pane.querySelectorAll('b, span, i, button, h2, p, li').forEach(over); }
    return { x: cx - box.left, y: floor - box.top - 14, right: right - box.left, top };
  }

  /**
   * The lobby is a room with people in it: the stand-ins say hello, and now and then one of them says something
   * or sends a reaction while you wait. A handful at most, so it never turns into noise.
   */
  mingle() {
    const L = this.lobbyLife || (this.lobbyLife = { next: this.now + 1.3, n: 0 });
    if (this.now < L.next || L.n >= 5 || this.root.dataset.phase !== 'lobby') return;
    const b = this.bots();
    if (!b.length) return;
    const j = b[(L.n + (b.length > 1 && L.n > 1 ? 1 : 0)) % b.length], Q = persona(this.players[j].id);
    if (L.n === 0) this.say(j, line('hello'), false);
    else if (L.n === 3) this.say(j, line('wait'), false);
    else this.emote(j, pickOf(Q.faves), false, false);
    L.n++;
    L.next = this.now + [0, 2.4, 4.2, 5.5, 7][L.n] + Math.random() * 2;
  }

  /**
   * Player `j` sends a reaction. Yours (`mine`) goes up the column at the right; someone else's pops out on their
   * disc in the row of players, or, where there is no row (the lobby, the final), goes up the same column with their
   * name under it.
   */
  emote(j, emoji, mine = false, note = true) {
    const p = this.players && this.players[j];
    if (!p || !emoji) return;
    if (this.tgOn() && !this.inbound) { if (this.speaks(p)) (p.you ? this.T.emo(emoji) : this.T.botEmo(p.id, emoji)); return; }
    if (this.speaks(p)) this.send({ t: 'emo', id: p.id, e: emoji, keep: note, relay: 1 });
    const chip = this.phase === 'round' && this.root.dataset.phase === 'round' ? this.chip(j) : null;
    const box = this.fx.root.getBoundingClientRect(), L = this.lane();
    if (!mine) snd('pop', { level: 0.4 });
    if (mine) this.fx.react(emoji, { x: L.x, y: L.y - 26, top: L.top, mine: true });
    else if (chip && chip.offsetParent) {
      const r = chip.querySelector('.pc-a').getBoundingClientRect();
      this.fx.badge(emoji, { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height });
    } else this.fx.react(emoji, { name: p.you ? '' : p.name.split(' ')[0], x: L.x - 14, y: L.y - 34, top: L.top });
    this.nudge(j);
    if (note) this.note({ p: j, e: emoji });
  }

  /** Your own reaction: the button bumps and it goes up the column. The same one again and again builds a streak. */
  react(btn) {
    if (this.replay) return;
    const t = performance.now(), e = btn.dataset.e;
    if (t - (this.lastSent || 0) < 80) return;                 // a finger drumming the button: one each 80 ms
    this.lastSent = t;
    this.sent = (this.sent || []).filter((x) => t - x < 2000);
    btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
    snd('pop');
    const C = this.streakOf && this.streakOf.e === e && t - this.streakOf.t < 900 ? this.streakOf : { e, n: 0 };
    C.n++; C.t = t; this.streakOf = C;
    if (C.n >= 3) { const L = this.lane(); this.fx.combo(e, C.n, L.right, L.y); }
    // Past a dozen in two seconds the count still climbs, but no more go up into the air (and none into the chat).
    if (this.sent.length >= 12) return;
    this.sent.push(t);
    this.emote(0, e, true, C.n < 3 || C.n % 4 === 0);
  }

  /** Keep a line or a reaction with the game: which question it came at, and how far into it. */
  note(entry) {
    if (this.replay || !this.chat) return;
    const r = this.phase === 'round' ? this.i : this.phase === 'awards' ? ROUNDS.length : -1;
    const c = this.clock;
    this.chat.push({ r, s: c ? c.stage : '', t: c ? Math.round(c.t * 10) / 10 : 0, ...entry });
    if (this.chat.length > 160) this.chat.shift();
    if (this.phase === 'awards' && this.last) { this.last.chat = this.chat.slice(); write(GAMES, [this.last, ...savedGames().filter((g) => g.id !== this.last.id)].slice(0, 12)); this.drawRead(); }
  }

  /** A player's disc gives a little jump: they just did something. */
  nudge(j) {
    const c = this.chip(j);
    if (!c) return;
    c.classList.remove('nudge'); void c.offsetWidth; c.classList.add('nudge');
  }

  /** In a replay: whatever was said at this point of the game is said again now. */
  echo() {
    const g = this.replay, c = this.clock;
    if (!g || !g.chat || !c) return;
    const r = this.phase === 'awards' ? ROUNDS.length : this.i;
    g.chat.forEach((x, n) => {
      if (this.said.has(n) || x.r !== r || (x.s && x.s !== c.stage) || c.t < (x.t || 0)) return;
      this.said.add(n);
      if (x.e) this.emote(x.p, x.e, null, false); else this.say(x.p, x.m, false);
    });
  }

  /** The whole chat of this game (or the one being watched), to read through. */
  showLog(on) {
    const L = this.el.log;
    if (!on) { L.classList.remove('on'); clearTimeout(this.logT); this.logT = setTimeout(() => { L.hidden = true; }, 420); return; }
    clearTimeout(this.logT);
    const g = this.replay || { chat: this.chat, at: Date.now() };
    this.el.logK.textContent = `Chat · ${day(g.at)}`;
    this.el.logIn.innerHTML = transcript(g, this.players || []);
    L.hidden = false; void L.offsetWidth; L.classList.add('on');
    this.el.logIn.scrollTop = 0;
  }

  drawRead() {
    const n = ((this.replay ? this.replay.chat : this.chat) || []).length;
    this.el.read.hidden = !n;
    this.el.read.textContent = n ? `Read the chat · ${n}` : '';
  }

  // ---------------------------------------------------------------- rounds

  /** A new game: nobody has a point. */
  begin() {
    this.right = 0; this.picks = []; this.allVotes = [];
    this.scores = this.players.map(() => 0);
    this.streak = this.players.map(() => 0);
    this.said = new Set();
    if (!this.replay) this.chat = (this.chat || []).filter((c) => c.r < 0);   // what was said in the lobby stays with the game
    this.el.feed.textContent = '';
    this.drawStrip(true);
  }

  /** The players along the top: a disc, a name, their points. The row is the scoreboard. */
  drawStrip(force = false) {
    const deck = this.replay ? [] : this.onDeck().slice(0, 3);
    const sig = this.players.map((p) => p.id + p.name).join('|') + '/' + deck.map((p) => p.id + p.name).join('|');
    if (!force && sig === this.stripFor) return;
    this.stripFor = sig;
    // Whoever came in mid-game stands at the end of the row, for the next game. A card that is new here comes in
    // (it rises, turns to face the table and lights), and the cards beside it slide over to make room.
    const key = (c) => c.dataset.j != null ? `j${c.dataset.j}` : `w${c.dataset.w}`;
    const moving = this.el.strip.childElementCount && !this.reduced && this.phase === 'round';
    const before = moving ? new Map([...this.el.strip.children].map((c) => [key(c), c.getBoundingClientRect().left])) : null;
    const seen = this.deckSeen || (this.deckSeen = new Set());
    this.el.strip.style.setProperty('--n', this.players.length + deck.length);
    this.el.strip.innerHTML = this.players.map((p, j) => `
      <li class="pc${p.you ? ' you' : ''}" data-j="${j}" style="order:${j};${this.inkCss(j)}">
        ${disc(p)}<span class="pc-n">${esc(p.you ? 'You' : p.name)}</span><b class="pc-p">${num(this.scores ? this.scores[j] : 0)}</b><em class="pc-g"></em>
      </li>`).join('') + deck.map((p) => {
        const ink = this.tgOn() && this.T.inkOf(String(p.id));
        return `
      <li class="pc deck${seen.has(p.id) || this.reduced ? '' : ' arrive'}" data-w="${esc(p.id)}" style="order:99;${ink ? `--slash:${ink.join(',')}` : ''}" title="${esc(p.name)} plays the next game">
        ${disc(p)}<span class="pc-n">${esc(p.name)}</span><b class="pc-p">Next game</b>
      </li>`;
      }).join('');
    deck.forEach((p) => seen.add(p.id));
    this.rank(false);
    if (!before) return;
    for (const c of this.el.strip.children) {
      const was = before.get(key(c));
      const dx = was == null ? 0 : was - c.getBoundingClientRect().left;
      if (Math.abs(dx) > 1) c.animate([{ transform: `translate3d(${dx}px, 0, 0)` }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(.16, .84, .24, 1)' });
    }
  }

  chip(j) { return this.el.strip.querySelector(`.pc[data-j="${j}"]`); }

  /** Put the row in order of points; whoever moves slides to their new place. */
  rank(move = true) {
    const chips = [...this.el.strip.children];
    if (!chips.length || !this.scores) return;
    const before = new Map(chips.map((c) => [c, c.getBoundingClientRect().left]));
    const order = this.players.map((_, j) => j).sort((a, b) => this.scores[b] - this.scores[a] || a - b);
    order.forEach((j, r) => { const c = this.chip(j); if (c) { c.style.order = r; c.classList.toggle('lead', r === 0 && this.scores[j] > 0); } });
    if (!move || this.reduced) return;
    chips.forEach((c) => {
      const dx = before.get(c) - c.getBoundingClientRect().left;
      if (Math.abs(dx) > 1) c.animate([{ transform: `translate3d(${dx}px, 0, 0)` }, { transform: 'none' }], { duration: 760, easing: 'cubic-bezier(.16, .84, .24, 1)' });
    });
  }

  /** The names under the cards: built once for a table of players, then only their figures change. */
  labels() {
    const sig = this.players.map((p) => p.id + p.name).join('|');
    if (this.labelsFor !== sig) {
      this.labelsFor = sig;
      this.el.labels.style.setProperty('--n', this.players.length);
      this.el.labels.innerHTML = this.players.map((p, k) => `
        <button class="pl" data-act="guess" data-i="${k}" aria-label="${esc(p.name)}"><b class="pl-v">&nbsp;</b><span class="pl-n">${esc(p.name)}</span>${badges(p, true)}<span class="pl-votes"></span></button>`).join('');
    }
    // When one name has to take two lines, every name gets two (the short ones sit on the lower), so the marks
    // under them stay in one straight row. Measured the way the styles size them (see .pl-n).
    const W = this.root.clientWidth || innerWidth, n = this.players.length;
    const room = Math.min(0.27 * W, 0.9 * W / n - 10), em = Math.min(9.5, 0.86 * W / n / 7) * 0.69;
    this.el.labels.classList.toggle('two', this.players.some((p) => p.name.length * em > room));
    this.el.labels.querySelectorAll('.pl').forEach((b) => {
      b.classList.remove('picked', 'won');
      b.querySelector('.pl-v').innerHTML = '&nbsp;';
      b.querySelector('.pl-votes').textContent = '';
    });
  }

  /** When each of the others locks in this round, and on whom. (In a replay: when everyone did, you included.) */
  planFor(i) {
    const P = this.players, R = ROUNDS[i];
    const win = most(P, R.key);
    if (this.replay) {
      const kept = (this.replay.votes || [])[i];
      return P.map((p, j) => {
        const v = kept ? kept[j] : (p.you && this.replay.picks[i] >= 0 ? { k: this.replay.picks[i], t: 2 } : null);
        return v && v.k >= 0 && P[v.k] ? { at: Math.max(0.6, v.t ?? 2), k: v.k } : null;
      });
    }
    return P.map((p, j) => {
      if (p.you || !p.bot || this.guest()) return null;       // people pick for themselves; the host's device picks for the bots
      const Q = persona(p.id);
      let k = win;
      if (Math.random() > Q.sharp) {
        if (Q.cocky && Math.random() < 0.6) k = j;
        else { const rest = P.map((_, n) => n).filter((n) => n !== win); k = pickOf(rest); }
      }
      return { at: Math.min(9.3, 1.2 + (1 - Q.speed) * 5 + Math.random() * 2.2), k };
    });
  }

  /** Ask round `i`. */
  round(i, fresh = false) {
    if (!this.players) return;                                 // nobody seated yet (the party has never opened)
    if (this.guest() && !this.inbound) return;                 // at someone else's table their host moves the game
    if (fresh && this.hosting()) this.settle();
    // The game's five questions: a replay's own, the host's (heard with its 'round'), or five drawn here.
    if (this.replay) this.qs = roundsOf(this.replay.qs).map((r) => r.key);
    else if (this.guest()) { if (this.qsIn) this.qs = this.qsIn; }
    else if (fresh || !this.qs) this.qs = deal();
    ROUNDS = roundsOf(this.qs);
    if (this.hosting()) this.send({ t: 'round', i, fresh, qs: this.qs, host: this.players[0].id, players: fresh ? this.roster() : null });
    this.pendingCut = undefined;
    this.lateQ = [];
    this.token++;
    this.cues = [];
    if (fresh) { this.benched = []; this.deckSeen = null; this.begin(); }
    const turning = this.phase === 'round' && !fresh && !this.reduced;   // the next question, on the same screen
    this.i = i;
    this.picked = -1;
    this.revealed = false;
    this.tweens = [];
    this.spent = -1;
    this.votes = this.players.map(() => ({ k: -1, t: null }));
    this.plan = this.planFor(i);
    // The last round opens on a bet: double or nothing, before anyone has seen the question.
    const staking = this.betRound(i);
    this.stakes = staking ? this.players.map(() => null) : null;
    this.stakePlan = staking ? this.planStakes() : null;
    this.clock = { stage: staking ? 'stake' : 'ask', t: 0 };
    const R = ROUNDS[i];
    this.cb.onRound && this.cb.onRound(i);
    this.root.classList.toggle('replay', !!this.replay);
    this.fx.say('');
    const fill = () => {
      this.root.classList.remove('shown', 'turn', 'voting', 'hurry', 'drum', 'slashing', 'staking', 'bet-in', 'bet-out');
      this.el.strip.querySelectorAll('.pc').forEach((c) => c.classList.remove('allin', 'dbl', 'burn'));
      this.el.step.textContent = `${this.replay ? 'Replay · ' : ''}${i + 1} / ${ROUNDS.length}`;
      if (staking && this.clock.stage === 'stake') {
        this.root.classList.add('staking');
        this.el.q.textContent = 'Last round. Double or nothing?';
        this.el.tease.textContent = 'Bet every point you have. Call it right, they double. Miss, they’re gone.';
      } else {
        this.el.q.textContent = R.ask;
        this.el.tease.textContent = R.tease;
      }
      this.el.hint.textContent = '';
      this.el.next.hidden = !this.replay;
      this.el.nextWord.textContent = this.replay ? 'Skip' : 'Next';
      this.el.nextBar.style.transform = 'scaleX(0)';
      this.el.drain.style.transform = 'scaleX(1)';
      this.el.sec.textContent = String(this.clock.stage === 'stake' ? STAKE : LIMIT);
      this.el.stake.querySelectorAll('button').forEach((b) => b.removeAttribute('aria-pressed'));
      this.labels();
      this.el.strip.querySelectorAll('.pc').forEach((c) => c.classList.remove('in', 'hit', 'miss'));
      this.el.lock.classList.remove('on');
      [this.el.q, this.el.tease].forEach((el) => { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); });
      if (this.picked >= 0) this.mark(this.picked);            // a pick made while the last question was still leaving
    };
    clearTimeout(this.turnT);
    if (turning) { this.root.classList.add('turn'); this.turnT = setTimeout(fill, 260); } else fill();
    this.setPhase('round');
    this.setStage();
    const S = this.onStage();
    if (S && S.shot.frame) S.shot.frame(S, 'ask', i);
    if (!this.replay && i === 0) this.later(1.2, () => { const b = this.bots(); if (b.length) this.say(pickOf(b), line('ask')); });
  }

  // ---------------------------------------------------------------- double or nothing

  /**
   * Whether round `i` opens on the bet: the last one, live or played back. (A game kept before there was a bet has
   * none to show, so its replay goes straight to the question.)
   */
  betRound(i) {
    if (i !== ROUNDS.length - 1 || !this.players || this.players.length < 2) return false;
    return !this.replay || Array.isArray(this.replay.stakes);
  }

  /** When each bot (or, played back, everyone) makes up their mind, and which way. */
  planStakes() {
    const P = this.players;
    if (this.replay) {
      const kept = this.replay.stakes || [];
      return P.map((_, j) => (kept[j] ? { at: Math.max(0.5, kept[j].t ?? 1.5), on: !!kept[j].on } : null));
    }
    const best = Math.max(...(this.scores || [0]));
    return P.map((p, j) => {
      if (p.you || !p.bot || this.guest()) return null;       // people decide for themselves; the host's device for the bots
      const Q = persona(p.id), mine = (this.scores || [])[j] || 0;
      // The cocky ones and whoever is behind go all in; a comfortable leader mostly keeps what they have.
      const behind = best > 0 ? 1 - mine / best : 0.5;
      const lean = 0.18 + (Q.cocky ? 0.4 : 0) + behind * 0.45 - (mine === best && best > 0 ? 0.25 : 0);
      return { at: Math.min(STAKE - 1.4, 1.1 + (1 - Q.speed) * 3 + Math.random() * 1.6), on: Math.random() < lean };
    });
  }

  /** You, from the two buttons. */
  stakeMine(on) {
    if (!this.stakes || !this.clock || this.clock.stage !== 'stake') return;
    this.stake(0, on, this.clock.t);
  }

  /**
   * Player `j` bets everything (`on`) or keeps their points, `t` seconds in. Everyone sees who went all in: the
   * bet is the show. It can be changed until the clock runs out.
   */
  stake(j, on, t) {
    const p = this.players[j];
    if (!p || !this.stakes) return;
    if (this.inbound && !this.closing && (!this.clock || this.clock.stage !== 'stake')) return;   // too late
    const was = this.stakes[j];
    if (was && was.on === on) return;
    this.stakes[j] = { on, t: Math.round(t * 10) / 10 };
    if (this.speaks(p)) this.send({ t: 'stake', id: p.id, on: on ? 1 : 0, at: this.stakes[j].t, relay: 1 });
    const c = this.chip(j);
    if (c) {
      c.classList.toggle('allin', on);
      if (on) {
        c.classList.remove('in'); void c.offsetWidth; c.classList.add('in');
        // A flare off their disc, and their card jumps.
        const a = c.querySelector('.pc-a'), box = this.fx.root.getBoundingClientRect();
        if (a && !this.reduced) { const r = a.getBoundingClientRect(); this.fx.burst(r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top, 14, 0.45); }
      }
    }
    const S = this.onStage();
    if (S && on) { if (S.shot.lock) S.shot.lock(S, j); if (S.state.flash) S.state.flash[j] = 1; }
    if (on) this.cb.onLock && this.cb.onLock(j, !!p.you);
    else if (p.you) snd('back');
    if (p.you) {
      this.el.stake.querySelectorAll('button').forEach((b) => b.toggleAttribute('aria-pressed', (b.dataset.on === '1') === on));
      this.root.classList.toggle('bet-in', on);
      this.root.classList.toggle('bet-out', !on);
      const pts = (this.scores || [])[0] || 0;
      this.el.hint.textContent = this.replay ? (on ? 'You went all in.' : 'You kept your points.')
        : on ? (pts ? `All ${num(pts)} on the line.` : 'All in. Nothing to lose.') : 'Keeping your points.';
      if (!this.replay && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(on ? [10, 30, 18] : 8);
    } else if (!this.replay && !was && p.bot && Math.random() < persona(p.id).chatty * 0.8) this.later(0.25, () => this.say(j, pickOf(on ? ALL_IN : KEEP)));
  }

  /** The clock for the bet: the same line as the vote's, draining over its seven seconds. */
  drawStake(left) {
    this.el.drain.style.transform = `scaleX(${Math.max(0, left / STAKE).toFixed(4)})`;
    const s = Math.max(0, Math.ceil(left - 1e-4));
    if (String(s) !== this.el.sec.textContent) this.el.sec.textContent = String(s);
  }

  /**
   * The bets are in (whoever never said keeps their points), and the last question is asked. The host's device
   * says what everyone bet, so every screen plays by the same list.
   */
  toAsk() {
    if (!this.stakes || !this.clock || this.clock.stage !== 'stake') return;
    this.stakes = this.stakes.map((s) => s || { on: false, t: null });
    if (this.hosting() && !this.inbound) this.send({ t: 'stakes', list: this.stakes.map((s, j) => ({ id: this.players[j].id, on: s.on ? 1 : 0, at: s.t })) });
    this.clock = { stage: 'ask', t: 0 };
    const R = ROUNDS[this.i], n = this.stakes.filter((s) => s.on).length;
    this.root.classList.remove('staking');
    this.el.q.textContent = R.ask;
    this.el.tease.textContent = n ? `${n === this.players.length ? 'Everyone' : n === 1 ? 'One of you' : `${n} of you`} all in. ${R.tease}` : R.tease;
    [this.el.q, this.el.tease].forEach((el) => { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); });
    this.el.sec.textContent = String(LIMIT);
    this.el.drain.style.transform = 'scaleX(1)';
    if (this.stakes[0].on) this.el.hint.textContent = 'All in. Now call it.';
    else if (!this.replay) this.el.hint.textContent = '';
    const S = this.onStage();
    if (S && S.shot.tension) S.shot.tension(S, 0);
  }

  /** At someone else's table: the host's list of bets, as it stood when its clock ran out. */
  stakesFrom(msg) {
    if (this.phase !== 'round' || !this.stakes) return;
    const got = new Map();
    (msg.list || []).forEach((v) => { const j = this.ix(String(v.id)); if (j >= 0) got.set(j, v); });
    this.closing = true;
    try {
      this.players.forEach((_, j) => {
        const v = got.get(j), on = !!(v && v.on);
        if (!this.stakes[j] || this.stakes[j].on !== on) this.stake(j, on, Number(v && v.at) || 0);
      });
    } finally { this.closing = false; }
    this.toAsk();
  }

  /** The bots this device plays for: all of them, unless this is someone else's table (there the host plays them). */
  bots() { return this.guest() ? [] : this.players.map((p, j) => (p.bot ? j : -1)).filter((j) => j >= 0); }
  /** Everyone at the table but you. */
  others() { return this.players.map((p, j) => (p.you ? -1 : j)).filter((j) => j >= 0); }

  /**
   * Player `j`'s colour, [r, g, b]: what their slash lands in, and the bead on their disc. In a party it is the ink
   * they wear everywhere else (together.js `people[].ink`, the same on every device); outside one, and in a game
   * watched again, the ids' own order.
   */
  ink(j) {
    const P = this.players, p = P && P[j];
    if (!p) return null;
    if (this.tgOn()) { const c = this.T.inkOf(String(p.id)); if (c) return c; }   // (the party's own ten: the list here stops at six)
    const sig = P.map((q) => q.id).join('|');
    if (sig !== this.inksFor) { this.inksFor = sig; this.inkBy = inkMap(P); }
    return INKS[this.inkBy.get(String(p.id))] || null;
  }
  inkCss(j) { const c = this.ink(j); return c ? `--slash:${c.join(',')}` : ''; }

  /** Your pick. It can be changed until the clock runs out; the points go by when it was last made. */
  guess(k) {
    if (!this.voting || this.replay || !this.players[k]) return;
    this.lock(0, k, this.clock.stage === 'vote' ? this.clock.t : 0);
  }

  mark(k) {
    const S = this.onStage();
    if (S) S.state.pick = k;
    this.el.labels.querySelectorAll('.pl').forEach((b, j) => b.classList.toggle('picked', j === k));
  }

  /** Player `j` locks in on player `k`, `t` seconds into the ten. Everyone sees that they have, not on whom. */
  lock(j, k, t) {
    const p = this.players[j];
    if (!p || !this.players[k] || !this.votes) return;
    if (this.inbound && !this.voting && !this.closing) return;   // from the room, after the vote closed: too late
    const first = this.votes[j].k < 0;
    this.votes[j] = { k, t: Math.round(t * 10) / 10 };
    if (this.speaks(p)) this.send({ t: 'vote', id: p.id, k: this.players[k].id, at: this.votes[j].t, relay: 1 });
    const c = this.chip(j);
    if (c) { c.classList.remove('in'); void c.offsetWidth; c.classList.add('in'); }
    const S = this.onStage();
    if (S && S.shot.lock) S.shot.lock(S, j);
    if (first) this.cb.onLock && this.cb.onLock(j, !!p.you);
    else if (p.you && this.picked !== k) snd('pick');                  // (changed their mind: chosen again, not locked again)
    if (p.you) {
      const again = this.picked === k;
      this.picked = k;
      this.mark(k);
      if (!again) {
        if (S && S.shot.picked) S.shot.picked(S, k);
        const L = this.el.lock;
        L.classList.remove('on'); void L.offsetWidth; L.classList.add('on');
        if (!this.replay && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(12);
      }
      const who = this.players[k];
      this.el.hint.textContent = this.replay ? `You said ${who.you ? 'yourself' : who.name}.` : who.you ? 'Backing yourself. Bold.' : `Locked in: ${who.name}.`;
    } else if (!this.replay && first && Math.random() < persona(p.id).chatty * 0.2) this.later(0.3, () => this.say(j, line('locked')));
  }

  /** The clock starts: ten seconds. */
  toVote() {
    this.clock = { stage: 'vote', t: 0 };
    this.root.classList.add('voting');
    if (this.picked < 0 && !this.replay) this.el.hint.textContent = 'Ten seconds. Tap a card.';
  }

  /** The clock, drawn: a line that drains toward its middle, the seconds beside it, the last three counted aloud. */
  drawClock(left) {
    this.el.drain.style.transform = `scaleX(${Math.max(0, left / LIMIT).toFixed(4)})`;
    const gone = Math.min(LIMIT, Math.floor(LIMIT - left + 1e-4));
    if (gone === this.spent) return;
    this.spent = gone;
    const s = Math.max(0, Math.ceil(left - 1e-4));
    this.el.sec.textContent = String(s);
    if (s <= 3 && s >= 1) {
      this.root.classList.add('hurry');
      this.fx.say(String(s), 'num');
      this.cb.onTick && this.cb.onTick(s);
      const S = this.onStage();
      if (S && S.shot.tension) { S.shot.tension(S, 0.4 + (3 - s) * 0.3); if (s === 3 && S.shot.frame) S.shot.frame(S, 'tense'); }
      if (s === 3 && this.picked < 0 && !this.replay) { const b = this.bots(); if (b.length && Math.random() < 0.5) this.say(pickOf(b), line('slow', { you: this.players[0].name })); }
    }
  }

  /** Votes are closed. A held breath, and then the answer. */
  toDrum(word) {
    // At a live table the host says when the vote closed, and what everyone had locked in by then.
    if (this.hosting() && !this.inbound) this.send({ t: 'close', word, votes: this.votes.map((v, j) => (v.k >= 0 ? { id: this.players[j].id, k: this.players[v.k].id, at: v.t } : null)).filter(Boolean) });
    this.clock = { stage: 'drum', t: 0 };
    this.root.classList.remove('voting', 'hurry');
    this.root.classList.add('drum');
    this.el.drain.style.transform = 'scaleX(0)';
    this.el.sec.textContent = '';
    this.fx.say(word, 'say');
    const S = this.onStage();
    if (S && S.shot.tension) S.shot.tension(S, 1);
    if (this.picked < 0 && !this.replay) this.el.hint.textContent = 'Too slow.';
  }

  // ---------------------------------------------------------------- the slash

  /** True while the row is closed and waiting for its slash. */
  waitingCut() { return this.phase === 'round' && !!this.clock && this.clock.stage === 'slash' && !this.clock.cut; }
  /** True in the moment after someone else cut the row at a live table, while yours can still be added. */
  lateOK() { const c = this.clock; return this.phase === 'round' && !!c && c.stage === 'slash' && !!c.cut && !!c.late && !c.mine && !this.replay; }
  canSlash() { return this.waitingCut() || this.lateOK(); }
  /** Whether the others at this table get a moment to add their slash after the first: only real people do. */
  lateOpen() { return this.live() && !this.replay && !this.reduced && this.players.some((p) => !p.you && !p.bot && !p.gone); }

  /**
   * The votes are in and the cards are still closed: the host asks for the slash. Anyone at the table can make it
   * (a stroke across the row); if nobody has within a few seconds the host makes it, so the game never stops for a hand.
   */
  toSlash() {
    this.clock = { stage: 'slash', t: 0, cut: 0, hintAt: 0.55 };
    this.stroke = null;
    this.root.classList.add('slashing');
    // Someone at the table slashed before this device got here: theirs lands as soon as the row is up.
    if (this.pendingCut !== undefined) { const a = this.pendingCut; this.pendingCut = undefined; this.later(0.08, () => { if (this.waitingCut()) this.heard(() => this.cutRow(a.ang, a.j)); }); }
    if (this.replay || this.reduced) return;
    // The word stands under the row, in the room between the names and the bar: never over a card.
    const B = this.rowBox(), names = [...this.el.labels.children].reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
    this.fx.call.style.setProperty('--cue', B ? `${Math.round(Math.max(B.y1, names) + 34)}px` : '58vh');
    // One word; the ghost of the blade crossing the row shows the stroke.
    this.fx.say('Unwrap it.', 'cue');
    if (this.cb.blade) this.cb.blade.arm(true, this.ink(0));
  }

  /** The row on screen, as one box (client pixels), or null when the stage is not showing it. */
  rowBox() {
    const S = this.onStage();
    if (!S || !S.shot.rects) return null;
    const R = S.shot.rects(S);
    const x0 = Math.min(...R.map((r) => r.x)), y0 = Math.min(...R.map((r) => r.y));
    const x1 = Math.max(...R.map((r) => r.x + r.w)), y1 = Math.max(...R.map((r) => r.y + r.h));
    return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }

  /** A slash's line through the middle of the row at `ang` (radians from the horizontal, screen y down), well past both ends. */
  lineAt(ang, B, off = 0) {
    const half = B.w * 0.5 + 90, dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
    const cx = B.cx + nx * off, cy = B.cy + ny * off;
    return [cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half];
  }

  /** The stroke to make, shown by a ghost of the blade crossing the row. */
  hintCut() {
    const B = this.rowBox();
    if (B && this.cb.blade) this.cb.blade.hint(...this.lineAt(-0.5, B));
  }

  /**
   * A stroke is being made: once it has run far enough and crossed the row, that is the slash, along the way the hand
   * went (it does not wait for the finger to lift). `done`: the hand has lifted; a short stroke that crossed still counts.
   */
  tryCut(done = false) {
    const P = this.stroke, B = this.rowBox();
    if (!P || P.length < 2 || !B) return;
    const a = P[0], b = P[P.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < (done ? 34 : 64)) return;
    // Did the stroke pass over the row? Its points, and the straight line between its ends, are asked.
    const pad = 14, inside = (x, y) => x > B.x0 - pad && x < B.x1 + pad && y > B.y0 - pad && y < B.y1 + pad;
    let over = P.some((q) => inside(q.x, q.y));
    for (let k = 0; !over && k <= 16; k++) over = inside(a.x + (b.x - a.x) * k / 16, a.y + (b.y - a.y) * k / 16);
    if (!over) return;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    if (this.waitingCut()) this.cutRow(ang); else if (this.lateOK()) this.strokeIn(ang);
  }

  /**
   * The slash lands: a line of light across the row in the colour of whoever made it (yours along your stroke;
   * someone's at the table along theirs; when no hand did, a silver one the way the mark leans), then the bots', a
   * beat apart and fainter, every card knocked once round as each crosses it. At a live table the others still have a
   * moment to add theirs (strokeIn, heardStroke), and every one of them is seen on every screen.
   * `ang` null: nobody's. `by`: whose, when it was heard from the room.
   */
  cutRow(ang, by = -1) {
    const c = this.clock;
    if (!c || c.stage !== 'slash' || c.cut) return;
    c.cut = Math.max(0.001, c.t);
    this.stroke = null;
    if (!this.inbound && this.live()) this.send({ t: 'cut', i: this.i, ang, relay: 1 });
    const who = ang == null ? -1 : this.inbound ? by : 0;
    c.mine = who === 0;
    c.late = this.lateOpen() ? LATE : 0;
    const blade = this.cb.blade, late = this.lateOK(), p = this.players[who];
    if (!late) { this.root.classList.remove('slashing'); if (blade) blade.arm(false); }
    if (late && who > 0 && p) this.fx.say(`${p.name} slashed it.`, 'cue'); else this.fx.say('');
    const B = this.rowBox(), S = this.onStage();
    if (this.reduced || !B) { this.lateQ = []; return; }
    const a0 = ang != null ? ang : -0.62;
    const [x0, y0, x1, y1] = this.lineAt(a0, B);
    const dir = Math.cos(a0) >= 0 ? 1 : -1;
    if (blade) blade.cut(x0, y0, x1, y1, B.cx, B.cy, B.w * 0.5 + 80, 0.1, who >= 0 ? this.ink(who) : null);
    if (S && S.shot.knock) S.shot.knock(S, dir, 0.05);
    this.cb.onCut && this.cb.onCut({ x0, y0, x1, y1 });
    if (who === 0 && !this.replay && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(16);
    if (who > 0) this.nudge(who);
    // The bots' (in a replay, everyone's): each at a lean of its own off the first, the same on every device.
    const auto = this.players.map((q, j) => (j !== who && !q.you && (q.bot || this.replay || !this.live()) ? j : -1)).filter((j) => j >= 0);
    const order = auto.map((j) => String(this.players[j].id)).sort();
    auto.forEach((j) => {
      const id = String(this.players[j].id), h = hash(`${id}:${this.i}`), side = h & 1 ? 1 : -1;
      this.slashOf(j, a0 + side * (0.3 + ((h >>> 1) % 100) / 400), 0.16 + order.indexOf(id) * 0.13, { k: 0.6, w: 0.65, off: -side * B.h * 0.16 });
    });
    // Anyone's that reached this device before its row was up.
    this.lateQ.splice(0).forEach(({ j, ang: a }, n) => this.slashOf(j, a, 0.12 + n * 0.1, { loud: true }));
  }

  /** Your slash, after someone else cut the row: it lands here and on every screen at the table. */
  strokeIn(ang) {
    const c = this.clock;
    c.mine = true;
    this.stroke = null;
    this.root.classList.remove('slashing');
    if (this.cb.blade) this.cb.blade.arm(false);
    this.fx.say('');
    if (this.live()) this.send({ t: 'stroke', i: this.i, ang, relay: 1 });
    this.slashOf(0, ang, 0, { k: 1, w: 0.9, loud: true });
    if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(16);
  }

  /** Someone at the table slashed after the first: theirs lands too (or waits for the row here to be up). */
  heardStroke(j, ang) {
    const c = this.clock, p = this.players[j];
    if (!p || p.you || !c || this.phase !== 'round') return;
    if ((c.stage === 'slash' && c.cut) || (c.stage === 'count' && c.t < 0.5)) this.slashOf(j, ang, 0, { loud: true });
    else if (['ask', 'vote', 'drum', 'slash'].includes(c.stage)) this.lateQ.push({ j, ang });
  }

  /** Player `j`'s slash across the row at `ang`, `delay` s from now, in their colour; `loud`: a person's (heard and felt). */
  slashOf(j, ang, delay = 0, { k = 0.88, w = 0.82, off = null, loud = false } = {}) {
    const B = this.rowBox(), p = this.players[j], blade = this.cb.blade;
    if (!B || !p || this.reduced) return;
    const h = hash(`${p.id}:${this.i}:${ang.toFixed(2)}`);
    const L = this.lineAt(ang, B, off ?? ((h % 3) - 1) * B.h * 0.12);
    if (blade) blade.strike(...L, { delay, k, w, ink: this.ink(j) });
    this.later(delay, () => {
      const T = this.onStage();
      if (T && T.state.flash) T.state.flash.forEach((_, i) => { T.state.flash[i] = Math.max(T.state.flash[i], loud ? 0.75 : 0.55); });
      if (loud && T && T.shot.knock) T.shot.knock(T, Math.cos(ang) >= 0 ? 1 : -1, 0.03);
      this.nudge(j);
      if (loud && this.cb.onCut) this.cb.onCut({ x0: L[0], y0: L[1], x1: L[2], y1: L[3] });
    });
  }

  /** Count every player's number up, and let the cards answer. */
  reveal() {
    const R = ROUNDS[this.i];
    const vals = this.players.map((p) => p[R.key] || 0);
    const max = Math.max(...vals, 1);
    const win = most(this.players, R.key);
    this.revealed = true;
    this.clock = { stage: 'count', t: 0 };
    this.root.classList.remove('drum', 'slashing');
    if (this.cb.blade) this.cb.blade.arm(false);
    this.root.classList.add('shown');
    this.fx.say('');
    const S = this.onStage();
    if (S) {
      if (S.shot.tension) S.shot.tension(S, 0);
      S.shot.show(S, vals.map((v) => v / max), win, R.move);
      if (S.shot.frame) S.shot.frame(S, 'win', win);
    }
    const out = this.el.labels.querySelectorAll('.pl-v');
    vals.forEach((v, k) => this.tweens.push({ el: out[k], to: v, fmt: R.fmt, t: 0, dur: 1.5, done: false }));
  }

  /** The numbers are in: name the winner, send every vote to the card it was for, and hand out the points. */
  verdict() {
    const R = ROUNDS[this.i], P = this.players;
    const win = most(P, R.key);
    this.clock = { stage: 'verdict', t: 0 };
    this.el.labels.querySelectorAll('.pl').forEach((b, j) => b.classList.toggle('won', j === win));
    const led = this.leader();
    const gained = P.map((_, j) => {
      if (this.votes[j].k !== win) { this.streak[j] = 0; return 0; }
      return award(this.votes[j].t, ++this.streak[j]);
    });
    const before = this.scores.slice();
    gained.forEach((g, j) => { this.scores[j] += g; });
    // Double or nothing: whoever went all in and called it has everything doubled; whoever missed, loses it all.
    const bet = this.stakes && this.i === ROUNDS.length - 1 ? this.stakes : null;
    if (bet) this.scores = this.scores.map((s, j) => (bet[j] && bet[j].on ? (gained[j] > 0 ? s * 2 : 0) : s));
    const outcome = P.map((_, j) => (bet && bet[j] && bet[j].on ? (gained[j] > 0 ? 'dbl' : 'burn') : ''));
    if (!this.replay) { this.picks[this.i] = this.votes[0].k; this.allVotes[this.i] = this.votes.map((v) => ({ k: v.k, t: v.t })); }
    // What the host says to you.
    const mine = this.votes[0].k, name = P[win].you ? 'It was you' : P[win].name;
    if (mine === win) {
      if (!this.replay) this.right++;
      const run = this.streak[0];
      this.el.hint.textContent = outcome[0] === 'dbl' ? `${name}. Called it, all in: ${num(before[0] + gained[0])} doubled to ${num(this.scores[0])}.`
        : `${name}. You called it${run > 2 ? `: ${run} in a row` : run === 2 ? ', twice running' : ''}. +${num(gained[0])}`;
    } else this.el.hint.textContent = outcome[0] === 'burn' ? `${name}. All in, and all gone.` : mine < 0 ? `${name}.` : `${name}. Not this time.`;
    if (!this.replay && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(mine === win ? [14, 40, 14] : 10);
    this.cb.onVerdict && this.cb.onVerdict(mine === win);
    // Light in the air over the winner's card.
    const S = this.onStage();
    if (S && S.state.under) {
      const a = S.state.under[win], at = S.project(a[0], a[1] + 1.1, a[2]), box = this.fx.root.getBoundingClientRect();
      this.fx.burst(at.x - box.left, at.y - box.top, mine === win ? 34 : 16, mine === win ? 0.9 : 0.7);   // a handful, not a storm
    }
    this.flyVotes(win, gained, before, outcome);
    this.later(bet ? 2.1 : 1.3, () => this.rank());
    if (!this.replay) this.chatter(win, gained, this.leader() === 0 && led !== 0);
    const last = this.i >= ROUNDS.length - 1;
    this.el.next.hidden = false;
    this.el.nextWord.textContent = last ? 'Final' : 'Next';
  }

  /** Who is ahead (the earliest seat wins a tie); -1 before anyone has a point. */
  leader() {
    let best = -1;
    this.scores.forEach((s, j) => { if (s > 0 && (best < 0 || s > this.scores[best])) best = j; });
    return best;
  }

  /** Each vote leaves its player's disc and lands under the card it was cast for; then the points go up. */
  flyVotes(win, gained, before = null, outcome = []) {
    const P = this.players, slots = this.el.labels.querySelectorAll('.pl-votes');
    const order = P.map((_, j) => j).filter((j) => this.votes[j].k >= 0).sort((a, b) => (this.votes[a].t || 0) - (this.votes[b].t || 0));
    order.forEach((j, n) => {
      const k = this.votes[j].k, slot = slots[k], chip = this.chip(j);
      if (!slot || !chip) return;
      const mini = document.createElement('i');
      mini.className = `pv${P[j].you ? ' you' : ''}${k === win ? ' hit' : ''}`;
      mini.innerHTML = `<b>${esc(mono(P[j].name))}</b>`;
      slot.appendChild(mini);
      this.later(0.1 + n * 0.09, () => {
        const from = chip.querySelector('.pc-a').getBoundingClientRect(), to = mini.getBoundingClientRect();
        this.fx.fly(`<b>${esc(mono(P[j].name))}</b>`, from, to).then(() => mini.classList.add('in'));
      });
    });
    P.forEach((_, j) => this.later(0.75 + j * 0.06, () => {
      const c = this.chip(j);
      if (!c) return;
      c.classList.add(gained[j] ? 'hit' : 'miss');
      const was = before ? before[j] : this.scores[j] - gained[j], bet = outcome[j];
      if (!gained[j] && !bet) return;
      const g = c.querySelector('.pc-g'), pts = c.querySelector('.pc-p');
      const show = (text) => { g.textContent = text; g.classList.remove('on'); void g.offsetWidth; g.classList.add('on'); };
      if (!bet) {
        show(`+${num(gained[j])}`);
        this.rolls.push({ el: pts, from: was, to: this.scores[j], t: 0, dur: 0.9 });
        return;
      }
      // All in. The points first land as any right answer's would, then double; or, missed, burn away to nothing.
      if (bet === 'dbl') {
        show(`+${num(gained[j])}`);
        this.rolls.push({ el: pts, from: was, to: was + gained[j], t: 0, dur: 0.6 });
        this.later(0.85, () => {
          c.classList.add('dbl');
          show('×2');
          this.rolls.push({ el: pts, from: was + gained[j], to: this.scores[j], t: 0, dur: 1.1 });
          const a = c.querySelector('.pc-a'), box = this.fx.root.getBoundingClientRect();
          if (a && !this.reduced) { const r = a.getBoundingClientRect(); this.fx.burst(r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top, 40, 0.8); }
        });
      } else {
        c.classList.add('burn');
        show(was ? `−${num(was)}` : '×0');
        this.rolls.push({ el: pts, from: was, to: 0, t: 0.25, dur: 1.2 });
      }
    }));
  }

  /** What the others have to say about it. */
  chatter(win, gained, youLead) {
    const P = this.players, you = P[0].name, bots = this.bots();
    bots.forEach((j) => {
      const Q = persona(P[j].id), at = 0.5 + Math.random() * 2.6, right = gained[j] > 0;
      if (j === win && Math.random() < 0.7) this.later(at, () => this.say(j, line('mine')));
      else if (Math.random() < Q.chatty) this.later(at, () => (Math.random() < 0.55 ? this.say(j, line(right ? 'right' : 'wrong')) : this.emote(j, right ? Q.faves[0] : pickOf(['💀', '😮', '😂']))));
      else if (Math.random() < 0.5) this.later(at, () => this.emote(j, pickOf(Q.faves)));
    });
    if (bots.length && Math.random() < 0.6) {
      const j = pickOf(bots);
      this.later(1.7 + Math.random() * 1.8, () => this.say(j, line(youLead ? 'youLead' : gained[0] ? 'youRight' : 'youWrong', { you })));
    }
  }

  /** On to the next question, or to the final. */
  onward() {
    if (this.guest()) return;                                  // the host's device moves everyone on
    if (this.i < ROUNDS.length - 1) this.round(this.i + 1);
    else this.awards();
  }

  /** One step on, by hand (Next, or a key). A replay can be skipped ahead; a live game cannot be hurried past a vote. */
  advance() {
    if (this.phase !== 'round' || this.root.classList.contains('turn') || !this.clock) return;
    const s = this.clock.stage;
    if (s === 'verdict') return this.onward();
    if (!this.replay) return;
    if (s === 'stake') {
      (this.stakePlan || []).forEach((pl, j) => { if (pl && !pl.done) { pl.done = true; this.stake(j, pl.on, pl.at); } });
      this.toAsk();
    } else if (s === 'ask' || s === 'vote') {
      this.plan.forEach((pl, j) => { if (pl && !pl.done) { pl.done = true; this.lock(j, pl.k, pl.at); } });
      this.toDrum('');
    } else if (s === 'drum') this.toSlash();
    else if (s === 'slash') { if (!this.clock.cut) this.cutRow(null); }
    else if (s === 'count') this.tweens.forEach((t) => { t.t = t.dur; });
  }

  /** The round's own clock: question, ten seconds, a held breath, the count, the verdict, on. */
  run(dt) {
    const c = this.clock;
    if (c.stage === 'stake') {
      c.t += dt * (this.replay ? 2 : 1);                         // a replay's bet passes in half the time
      (this.stakePlan || []).forEach((pl, j) => { if (pl && !pl.done && c.t >= pl.at) { pl.done = true; this.stake(j, pl.on, pl.at); } });
      this.drawStake(STAKE - c.t);
      const all = this.stakes.every((s, j) => s || this.players[j].gone || (this.replay && !this.stakePlan[j]));
      if (this.guest()) { if (c.t >= STAKE + 3) this.toAsk(); }  // the host says when the bets close; this only if it never does
      else {
        if (all) { c.all = (c.all || 0) + dt; if (c.all > 1.1) this.toAsk(); }
        if (c.t >= STAKE) this.toAsk();
      }
    } else if (c.stage === 'ask') {
      c.t += dt;
      if (c.t >= (this.replay ? 1.0 : 1.5)) this.toVote();
    } else if (c.stage === 'vote') {
      c.t += dt * (this.replay ? 2 : 1);                         // a replay's ten seconds pass in five
      this.plan.forEach((pl, j) => { if (pl && !pl.done && c.t >= pl.at) { pl.done = true; this.lock(j, pl.k, pl.at); } });
      this.drawClock(LIMIT - c.t);
      const all = this.votes.every((v, j) => v.k >= 0 || (this.replay && !this.plan[j]) || this.players[j].gone);
      if (this.guest()) { if (c.t >= LIMIT + 3) return this.toDrum('Time.'); }   // the host closes the vote; this only if it never does
      else {
        if (all) { c.all = (c.all || 0) + dt; if (c.all > 0.75) return this.toDrum(this.replay ? '' : 'All in.'); }
        if (c.t >= LIMIT) return this.toDrum('Time.');
      }
    } else if (c.stage === 'drum') {
      c.t += dt;
      if (c.t >= 0.85) this.toSlash();
    } else if (c.stage === 'slash') {
      c.t += dt;
      // Nobody waits on a hand: shown the stroke, and if nobody makes it the host does.
      if (!c.cut && !this.replay && c.t >= c.hintAt) { c.hintAt += 1.6; this.hintCut(); }
      if (!c.cut && c.t >= (this.replay ? 0.35 : this.guest() ? 4.5 : 2.9)) this.cutRow(null);
      if (c.cut && c.t >= c.cut + (c.late || 0.42)) this.reveal();
    } else if (c.stage === 'count') {
      c.t += dt;
      if (this.tweens.length && this.tweens.every((t) => t.done)) this.verdict();
    } else if (c.stage === 'verdict') {
      c.t += dt;
      const rest = this.replay ? 3.8 : REST;
      this.el.nextBar.style.transform = `scaleX(${Math.min(1, c.t / rest).toFixed(3)})`;
      if (c.t >= rest) return this.onward();
    }
    this.echo();
  }

  /** The final: everyone in order of points, each with the title their year earns them. */
  awards() {
    if (this.guest() && !this.inbound) return;
    if (this.hosting()) this.send({ t: 'final' });
    this.token++;
    this.cues = [];
    if (this.cb.blade) this.cb.blade.arm(false);
    this.root.classList.remove('slashing');
    this.setPhase('awards');
    this.clock = { stage: 'final', t: 0 };
    this.root.classList.remove('voting', 'hurry', 'drum');
    this.fx.say('');
    const P = this.players, g = this.replay;
    const scored = !g || Array.isArray(g.scores);              // games kept before there were points have none to show
    if (g && scored) this.scores = P.map((_, j) => g.scores[j] || 0);
    const order = P.map((_, j) => j);
    if (scored) order.sort((a, b) => this.scores[b] - this.scores[a] || a - b);
    const top = order[0], tie = scored && order.length > 1 && this.scores[order[1]] === this.scores[top];
    this.el.step.textContent = g ? 'Replay' : '';
    this.el.awardsK.textContent = g ? `Final · ${day(g.at)}` : 'Final';
    this.el.won.textContent = !scored ? 'Everyone leaves with a title.' : tie ? 'A dead heat.' : P[top].you ? 'You take it.' : `${P[top].name} takes it.`;
    this.el.won.classList.remove('in'); void this.el.won.offsetWidth; this.el.won.classList.add('in');
    const T = titles(P);
    this.el.list.innerHTML = order.map((j, r) => {
      const p = P[j], R = T[j].R;
      return `<li class="${p.you ? 'you' : ''}${scored && r === 0 && !tie ? ' top' : ''}" style="--i:${r}">
        ${scored ? `<span class="aw-r">${r + 1}</span>` : ''}<span class="aw-n">${esc(p.name)}${badges(p, true)}</span><b class="aw-t">${esc(R.award)}</b>${scored ? '<b class="aw-p">0</b>' : `<span class="aw-w">${esc(R.why(p[R.key] || 0))}</span>`}</li>`;
    }).join('');
    this.el.list.style.setProperty('--n', order.length);
    this.el.list.classList.toggle('scored', scored);
    this.el.list.classList.toggle('dense', order.length > 4);
    if (scored) this.el.list.querySelectorAll('.aw-p').forEach((el, r) => this.rolls.push({ el, from: 0, to: this.scores[order[r]], t: -0.25 - r * 0.12, dur: 1.1 }));
    const right = g ? g.right : this.right;
    this.el.score.textContent = `You called ${right} of ${ROUNDS.length}.`;
    if (!g && !this.tourEnd) this.keep();
    if (!g && !this.tourEnd && this.tgOn() && this.hosting()) this.T.quizDone(Object.fromEntries(P.map((p, j) => [p.id, this.scores[j] || 0])));
    this.drawRead();
    this.el.again.textContent = g ? 'Watch' : 'Again';
    this.final = { scored, top };
    this.posed = this.pose();                                  // (a game opened on its final poses once the row is on stage: tick)
    if (scored && !tie) {
      if (P[top].you) { this.fx.rain(80); this.later(0.5, () => this.fx.burst(this.fx.w / 2, this.fx.h * 0.42, 60, 1.2)); }
      else this.later(0.4, () => this.fx.burst(this.fx.w / 2, this.fx.h * 0.36, 34, 0.9));
      this.cb.onVerdict && this.cb.onVerdict(!!P[top].you);
    }
    if (!g && !this.tourEnd) this.bots().forEach((j) => { if (Math.random() < 0.75) this.later(0.8 + Math.random() * 3.4, () => (Math.random() < 0.6 ? this.say(j, line('end')) : this.emote(j, pickOf(persona(P[j].id).faves)))); });
  }

  /** Save the game that just ended, so it can be watched again from the overview. */
  keep() {
    const at = Date.now();
    const game = {
      id: at.toString(36), at, right: this.right, qs: (this.qs || FIRST).slice(), picks: ROUNDS.map((_, i) => (this.picks[i] ?? -1)),
      players: this.players.map((p) => ({ id: p.id, you: !!p.you, bot: !!p.bot, name: p.name, type: p.type, badges: p.badges, ...Object.fromEntries(KEYS.map((k) => [k, p[k] || 0])) })),
      votes: ROUNDS.map((_, i) => this.allVotes[i] || this.players.map(() => ({ k: -1, t: null }))),
      scores: this.scores.slice(),
      stakes: this.stakes ? this.stakes.map((s) => (s ? { on: !!s.on, t: s.t } : null)) : null,
      chat: (this.chat || []).slice(),
    };
    write(GAMES, [game, ...savedGames()].slice(0, 12));
    this.last = game;
  }

  /** Play a saved game back: the same table, the same votes at the moments they were cast, the same chat. Skip moves it along. */
  watch(game) {
    this.replay = game;
    this.players = game.players.map((p) => ({ ...p, badges: cleanBadges(p.badges, TYPES[p.type] ? p.type : 'operator') }));
    this.labelsFor = null;
    this.round(0, true);
  }

  /**
   * A saved game opened on its last screen (its card on the overview): who took it, the points, the titles, the
   * chat to read. Watch plays it from the top.
   */
  finalOf(game) {
    this.replay = game;
    this.qs = roundsOf(game.qs).map((r) => r.key);
    ROUNDS = roundsOf(this.qs);
    this.players = game.players.map((p) => ({ ...p, badges: cleanBadges(p.badges, TYPES[p.type] ? p.type : 'operator') }));
    this.labelsFor = null;
    this.token++;
    this.cues = []; this.tweens = []; this.rolls = [];
    this.i = ROUNDS.length - 1;
    this.begin();
    // What was said during the game is there to read, not said again; what was said on this screen is.
    (game.chat || []).forEach((x, n) => { if (x.r < ROUNDS.length) this.said.add(n); });
    this.root.classList.add('replay');
    this.awards();
    this.setStage();
  }

  /** On the final the cards stand by points, with the light on whoever took it. False until the row is on stage. */
  /** How high the final's cards stand, lowest and highest (0…1): less where the list under them needs the room (fit). */
  climb() { return this.low ? [0.08, 0.38] : [0.15, 0.7]; }

  pose() {
    const S = this.onStage(), P = this.players, f = this.final;
    if (!S || !f) return false;
    const max = Math.max(...this.scores, 1), [lo, hi] = this.climb();
    S.shot.show(S, P.map((p, j) => (f.scored ? lo + (hi - lo) * (this.scores[j] / max) : p.you ? lo + (hi - lo) * 0.75 : lo + (hi - lo) * 0.2)), f.scored ? f.top : P.findIndex((p) => p.you), 'rise');
    S.shot.park(S, true);
    return true;
  }

  /** The brackets of your lock-in, closed round the card you picked (eased there when the pick changes). */
  placeLock(S, dt) {
    const L = this.el.lock, k = this.picked;
    const on = this.phase === 'round' && k >= 0 && S && S.shot.rects && !this.root.classList.contains('shown') && !this.root.classList.contains('turn');
    L.classList.toggle('off', !on);
    if (!on) { this.lockAt = null; return; }
    const r = S.shot.rects(S)[k];
    if (!r) return;
    const pad = 9, to = { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
    // They sit on the card exactly, wherever it goes; a new pick starts them from where they were, and the
    // difference eases away.
    if (this.lockAt && this.lockK !== k) this.lockOff = { x: this.lockAt.x - to.x, y: this.lockAt.y - to.y, w: this.lockAt.w - to.w, h: this.lockAt.h - to.h };
    this.lockK = k;
    const o = this.lockOff || { x: 0, y: 0, w: 0, h: 0 }, f = Math.exp(-dt * 13);
    for (const key in o) o[key] *= f;
    this.lockOff = o;
    this.lockAt = { x: to.x + o.x, y: to.y + o.y, w: to.w + o.w, h: to.h + o.h };
    const q = this.lockAt;
    L.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
    L.style.width = `${q.w.toFixed(1)}px`; L.style.height = `${q.h.toFixed(1)}px`;
  }

  tick(dt) {
    if (!this.active) return;
    this.now += dt;
    if (this.phase === 'awards' && !this.posed) this.posed = this.pose();
    if (this.phase === 'lobby' && !this.replay) this.mingle(); else this.lobbyLife = null;
    this.fit();
    if (this.cues.length) {
      const due = this.cues.filter((c) => c.at <= this.now);
      if (due.length) {
        this.cues = this.cues.filter((c) => c.at > this.now);
        for (const c of due) if (c.token === this.token) c.fn();
      }
    }
    this.fx.tick(dt);
    // Numbers count up together; the verdict waits for them.
    let running = false, landed = false;
    for (const tw of this.tweens) {
      if (tw.done) continue;
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur), e = ease.outCubic(p);
      setDigits(tw.el, tw.fmt(tw.to * e));
      // They count as one: one set of ticks between them, one note when they are all in.
      const k = Math.floor(e * 14);
      if (k > (tw.k || 0)) { tw.k = k; if (p < 1) this.cb.onStep && this.cb.onStep(e); }
      if (p >= 1) { tw.done = true; landed = true; } else running = true;
    }
    if (landed && !running) this.cb.onLand && this.cb.onLand();
    // Points roll up on the scoreboard.
    if (this.rolls.length) {
      for (const r of this.rolls) {
        r.t += dt;
        const p = Math.min(1, Math.max(0, r.t) / r.dur);
        r.el.textContent = num(r.from + (r.to - r.from) * ease.outCubic(p));
        r.done = p >= 1;
      }
      this.rolls = this.rolls.filter((r) => !r.done);
    }
    const live = this.phase === 'round' && this.root.dataset.phase === 'round';
    if (live && this.clock && !this.root.classList.contains('turn')) this.run(dt);
    else if (this.phase === 'awards' && this.clock) { this.clock.t += dt; this.echo(); }
    // Each player's name sits under their card.
    const S = this.onStage();
    this.placeLock(S, dt);
    if (live && S && S.state.under) {
      const off = measure(this.el.labels);               // (kept from frame to frame, measured when it can have changed: boxes.js)
      this.el.labels.querySelectorAll('.pl').forEach((b, k) => {
        const a = S.state.under[k];
        if (!a) return;
        const p = S.project(a[0], a[1], a[2]);
        b.style.transform = `translate3d(${(p.x - off.left).toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateX(-50%)`;
        if (!b.classList.contains('placed')) b.classList.add('placed');
      });
    }
  }
}
