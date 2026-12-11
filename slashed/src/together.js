// Wrapped — one party, everywhere. People in a party are together in whichever of the year's worlds they are in: the
// table (the game show), the ride (Story's train), the sky (flight) and the reel. Anyone can go anywhere; everyone can
// see where everyone is; one tap takes you to someone.
//
// THE OWNER LEADS. Whoever started the party (or took it over, `dropped`) is its owner, and everyone follows them:
// wherever the owner goes (the row of places, a door inside a world, the overview), everyone else sees the line and
// the ring and goes too, unless they tap Stay (`led`, a trip). Anyone else's move is their own, until the owner's
// next. Joining goes straight to where the owner is; leaving goes back, through the same one breath of dark, to where
// this device was before it joined (`back`, `goBack`).
//
// PARTS
//   room.js        one live room (PeerJS). The host's device is the hub; guests talk to it and it passes things on.
//   together.js    this: who is here and where, who leads, the one chat, moving between worlds (trips), the reel
//                  watched together, the tour, the bots, and the Party section of the slash menu.
//   party.js       the table: the quiz rounds, played over `port('table')` (a room-shaped channel of this party).
//   duo.js         the ride: every rider's coach on the line beside yours (duorail.js), a stop game for whoever is on.
//   skyparty.js    the sky: the others' planes beside yours, the rifts, positions at 8 a second.
//   story.js       the reel: whoever drives it says where it is twice a second; the others ease to them.
//   duogames.js    a stop's game for everyone on the ride (through duo.js `play`): a leg of the tour, or anyone's.
//   race.js        the ring race in the sky (another hand's: play({ root, kind, id, seed, players, host, send, end,
//                  flight, stage, … })); someone arriving mid-race watches. A small stand-in at the foot of this file.
//   menu.js        the Party section at the head of every world's menu; a ring on the slash while a party is on.
//   main.js        where() and travel(world): moving between worlds is one breath of dark (its veil).
//   On screen, outside the menu, there are only two things: what is said, rising in a corner and fading, and the one
//   line when someone proposes a move ("Mason → the sky", a ring that runs out in three seconds, Stay). The chat bar
//   comes up only to talk (Enter on a computer; Chat in the menu on a phone) and goes once sent.
//
// PROTOCOL (every message is { t, … }; the host stamps `from` on what it passes on; everything received is cleaned)
//   guest → host  hello { player: { id, name, yr, wear }, w, at }   the first message (room.js); yr: the made-up year
//                 me    { w, at, name, ink, wear }   where I am now (world, and stop / chapter index), my name, my ink,
//                                              what my card wears ({ h, p, s }: wearlist.js)
//                 say   { text, as }           a line; `as`: one of the bots in my world speaking (its world only)
//                 emo   { e, as }              a reaction (one of a fixed few)
//                 w     { w, m, to }           a world's own message, to everyone in world w (or one person, `to`)
//                 trip  { to } | { cancel }    propose that everyone goes to world `to` (or take it back)
//                 bot   { op: add|drop|follow|stay|go|lead, id, w }   a bot in or out, or told what to do (see `botDo`)
//                 tour  { k: start|stop|res|quiz, leg, score, scores }
//   host → all    hi    { s, you }             welcome, with the whole state
//                 s     { s }                  the state, whenever it changes (coalesced to one per 80 ms)
//                 say / emo / w                as above, with `from`
//                 full  {}                     twenty people is the most
//                 b     { a: [msg…] }          many small messages at once (positions, pointers: `VOL`), ten a second
//                 lg    { e }                  a line for the party's log (every device keeps it: `history`)
//                 fr    { k: ask|yes, from }   a friend request, or its answer (to one person)
//   guest → host  grp   { op: make|join|leave, g }   a group within the party (a sub-party); `g` on each person
//                 lg    { text }               a line for the log
//                 fr    { to, k }              a friend request to someone, or the answer
//   state s       { v, name, host, lead, people: [{ id, name, ink, wear, w, at, bot, yr, n }], trip, tour }
//                 trip { id, by, to, tour }    tour { id, leg, ph: move|play|done, pts: { id: n }, seed, got, in }
//   Positions go as world messages ({ t: 'at', … }) only to the people in the same world, 5–8 a second.
//   What goes to other people: a name, an ink, what their card wears (a hat, a paint and a sticker, each by its id
//   on the list), which world, where in it (an index), positions, what they say, and the made-up year (totals and a
//   type). Never merchants, vendors, wire amounts or anyone's own Story stops.
//
// OLD LINKS. ?room=X (party/), ?view=story&room=X (ride/) and ?sky=X all join the same kind of party; an old ride or
// sky link knocks on its old name first (slashed-ride-X, slashed-sky-X), and a host that once gave those out answers on
// them too (room.alias). The world the link was for is where it lands (`w`, or the kind of the old link).
//
// THE HOST LEAVING. Whoever joined next opens the room again under the same name (room.host with a claim) and the
// others knock until it answers; the party goes on with the same people, the chat and the tour where they were.

import { Room, roomLink } from './room.js';
import { crowd, persona, line as crowdLine } from './crowd.js';
import { spoof, myName } from './party.js';
import { TYPES, SEED } from './data.js';
import { esc, num } from './util.js';
import { Fx } from './partyfx.js';
import { ic } from './icons.js';
import { cleanWear, sameWear, dealWear, myWear, keepWear } from './wearlist.js';
import { fx as snd } from './sound.js';

export const PREFIX = 'slashed-party-';
const OLD = { ride: { prefix: 'slashed-ride-', keep: 'slashed.ride' }, sky: { prefix: 'slashed-sky-', keep: 'slashed.sky' } };
export const OLD_PREFIX = { ride: OLD.ride.prefix, sky: OLD.sky.prefix };
export const WORLDS = ['table', 'ride', 'sky', 'reel'];
export const WORLD = {
  table: { label: 'Party', to: 'the party table', at: 'At the party table', is: 'is at the party table too', glyph: ic('users') },
  ride: { label: 'Story', to: 'Story', at: 'In Story', is: 'is in Story too', glyph: ic('book') },
  sky: { label: 'Spatial', to: 'Spatial', at: 'In Spatial', is: 'is in Spatial too', glyph: ic('airplane-tilt') },
  reel: { label: 'Reel', to: 'the reel', at: 'Watching the reel', is: 'is watching the reel too', glyph: ic('play') },
};
// The inks people wear in a party: their name in the chat, their mark in the menu, their coach, their plane's trail.
export const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96], [90, 214, 236], [236, 226, 92], [255, 150, 170], [150, 236, 110]];
export const EMOS = ['🔥', '👏', '😂', '😮', '💸'];
const FACES = new Set([...EMOS, '💀', '🫡', '👀']);
export const MAX = 20;          // people in a party, bots included (the train grows a coach for each: duorail.js)
const SAY_MAX = 80;
const NAME_MAX = 18;
const RING = 3;                 // seconds a proposed move waits before it goes
// What a host bundles (`queue`): where people are and what their hands do, many times a second.
const LOGS = 'slashed.partylog';     // the parties this device has been in, and what happened in them (`history`)
const VOL = new Set(['here', 'at', 'fg', 'cur', 'cb', 'ap']);
// How much of other people this device shows (`sees`): everyone, your group, your friends, or no one.
export const SEE = { all: 'Everyone', crew: 'My group', friends: 'Friends', none: 'No one' };
const BOTS = 0;                 // bots a party seats by itself: none (they come only from Add a bot, in the menu)
// The tour: quiz rounds at the table, a game at a stop of the ride, and the podium.
// (No ring race: it was flown in the empty mountain sky, which is no longer somewhere anyone is sent.)
export const LEGS = [{ k: 'quiz', w: 'table', name: 'Quiz' }, { k: 'stop', w: 'ride', name: 'Stop game' }, { k: 'final', w: 'table', name: 'Podium' }];
const RANK = [1000, 750, 550, 400, 300, 200];
const LEG_MAX = 80;             // seconds a leg waits for everyone's result
// The ring race (race.js, another hand's). (The stop game is duogames.js, through the ride: duo.js `play`.)
const REAL = { race: () => import('./race.js').then((m) => m.play) };

const myInk = () => { try { const v = localStorage.getItem('slashed.ink'); return v == null ? -1 : Math.max(0, Math.min(INKS.length - 1, Number(v) | 0)); } catch (_) { return -1; } };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (_) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode */ } };
const raw = (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
const rand = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join('');
const okName = (n) => /^[a-z0-9]{6,12}$/.test(n || '');
const okId = (v) => (typeof v === 'string' && /^[\w.:-]{1,48}$/.test(v) ? v : null);
const okW = (w) => (WORLDS.includes(w) ? w : '');
// Where a move can take the party: a world, or the overview (no world: everyone on their own year's page).
const okTo = (w) => (w === 'hub' ? 'hub' : okW(w));
const toName = (to) => (to === 'hub' ? 'the overview' : WORLD[to].to);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
export const tidy = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
const words = (s) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const unit = (s) => (hash(s) % 100000) / 100000;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const inkCss = (k) => INKS[((k | 0) % INKS.length + INKS.length) % INKS.length].join(',');

/** The made-up year as it may go to other people: totals, a type and two badges, each within reason. */
export function cleanYr(o) {
  o = o && typeof o === 'object' ? o : {};
  const type = TYPES[o.type] ? o.type : 'operator';
  const B = { rank: 1, hour: 1, reach: 1, agents: 1, since: 1 };
  const more = (Array.isArray(o.badges) ? o.badges : []).filter((b) => Array.isArray(b) && B[b[0]]).slice(0, 2).map(([k, v]) => [k, int(v, 0, 9999)]);
  return { type, badges: [['type', type], ...more], spend: int(o.spend, 0, 1e13), cards: int(o.cards, 0, 1e7), miles: int(o.miles, 0, 30000), hours: int(o.hours, 0, 1e5), returned: int(o.returned, 0, 1e11), vendors: int(o.vendors, 0, 1e5), software: int(o.software, 0, 1e4), streak: int(o.streak, 0, 366), countries: int(o.countries, 0, 300), agents: int(o.agents, 0, 1e9), peak: int(o.peak, 0, 1e12), late: int(o.late, 0, 100) };
}
const cleanAt = (o) => (o && typeof o === 'object' && Number.isFinite(Number(o.i)) ? { i: int(o.i, -1, 99) } : null);
function cleanPerson(o) {
  if (!o || typeof o !== 'object') return null;
  const id = okId(o.id);
  if (!id) return null;
  // (a bot: who it follows, `f`, and whether it has been told to stay where it is, `st`)
  // (what their card wears: only ids on the list; someone who says nothing wears the look dealt from their id)
  return { id, name: tidy(o.name) || 'Guest', ink: int(o.ink, 0, INKS.length - 1), wear: o.wear && typeof o.wear === 'object' ? cleanWear(o.wear) : dealWear(id), w: okW(o.w), at: cleanAt(o.at), bot: !!o.bot, yr: cleanYr(o.yr), n: int(o.n, 0, 1e6), g: okId(o.g) || '', ...(o.bot ? { f: okId(o.f) || '', st: !!o.st } : {}) };
}
function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const people = (Array.isArray(s.people) ? s.people : []).slice(0, MAX).map(cleanPerson).filter(Boolean);
  const T = s.trip && typeof s.trip === 'object' && okTo(s.trip.to) ? { id: okId(s.trip.id) || 'x', by: okId(s.trip.by) || '', to: s.trip.to, tour: !!s.trip.tour, g: okId(s.trip.g) || '' } : null;
  let tour = null;
  if (s.tour && typeof s.tour === 'object') {
    const pts = {}, got = {};
    for (const p of people) { pts[p.id] = int(s.tour.pts && s.tour.pts[p.id], 0, 1e6); if (s.tour.got && s.tour.got[p.id] != null) got[p.id] = int(s.tour.got[p.id], -1e6, 1e6); }
    tour = { id: okId(s.tour.id) || 'x', leg: int(s.tour.leg, 0, LEGS.length - 1), ph: ['move', 'play', 'done'].includes(s.tour.ph) ? s.tour.ph : 'move', pts, got, seed: okId(s.tour.seed) || 'x', in: (Array.isArray(s.tour.in) ? s.tour.in : []).map(okId).filter(Boolean).slice(0, MAX) };
  }
  // `ds`: the demo company everyone in the party watches (its seed: data.js). Whoever joins with another is moved onto it.
  const ds = typeof s.ds === 'string' && /^[a-z0-9]{1,16}$/.test(s.ds) ? s.ds : '';
  return { v: int(s.v, 0, 1e9), name: okName(s.name) ? s.name : '', host: okId(s.host) || '', lead: okId(s.lead) || '', people, trip: T, tour, ds };
}

/** This device in a party: a seed kept on it (the same as the game show's), and this tab. */
function seed() {
  const m = read('slashed.me', null) || {};
  if (!m.seed) { m.seed = Math.random().toString(36).slice(2, 10); write('slashed.me', m); }
  return m.seed;
}
const tabId = () => {
  try { let t = sessionStorage.getItem('slashed.tab'); if (!t) { t = Math.random().toString(36).slice(2, 6); sessionStorage.setItem('slashed.tab', t); } return t; } catch (_) { return 'x'; }
};
export const myId = () => `u-${seed()}-${tabId()}`;
/** The device a person's id is from (its seed): what a friend is kept by, whichever tab they come back in. */
export const seedOfId = (id) => { const m = /^u-([a-z0-9]+)-/.exec(String(id || '')); return m ? m[1] : ''; };
/** The room name this device hosts under (kept, so a link sent yesterday still finds it). */
function keptName() {
  let n = raw('slashed.room');
  if (!okName(n)) { n = rand(8); try { localStorage.setItem('slashed.room', n); } catch (_) { /* fine */ } }
  return n;
}

let current = null;
/** The party this page is in (worlds loaded later ask for it). */
export const party = () => current;

export class Together {
  /**
   * `cb`: { year(), where() → world or '', travel(world, { near }) → Promise, at(world) → index or -1, menu, story,
   * flight() (fly.js api), stage(), sfx, need(world) (load a world's party code) }.
   */
  constructor(cb) {
    current = this;
    this.cb = cb;
    this.on = false;
    this.host = false;
    this.room = null;
    this.s = null;
    this.id = '';
    this.w = '';
    this.at = -1;
    this.worlds = {};
    this.known = new Map();
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.now = 0;
    this.pollT = 0;
    this.trip = null;            // the move proposed now, as this device sees it: { id, to, left, stayed }
    this.rl = { i: -1, e: 0, t: 0, by: '' };   // the reel as its driver last said
    this.rlSend = 0; this.rlI = -1; this.rlNav = -1e9; this.rlGo = false; this.rlHand = -1e9;
    this.game = null;            // a leg game running here
    this.leg = { id: '', k: '' };
    this.tourSaid = '';
    this.presence = null;        // who else is on Wrapped now (presence.js; main.js hands it over)
    this.build();
  }

  // ---------------------------------------------------------------- on screen: what is said, the one line, the bar

  build() {
    // A hand on the page (a tap, a key): the reel watched together lets someone move it themselves (reel()).
    const hand = () => { this.rlHand = this.now; };
    addEventListener('pointerdown', hand, true);
    addEventListener('keydown', hand, true);
    const L = this.el = document.createElement('div');
    L.className = 'tg';
    L.innerHTML = `
      <div class="tg-col">
        <p class="tg-tour" hidden></p>
        <div class="tg-trip" hidden><svg class="tg-ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><circle class="run" cx="10" cy="10" r="8"/></svg><span class="tg-trip-t"></span><button class="tg-stay" type="button">Stay</button></div>
        <div class="tg-feed" aria-live="polite"></div>
      </div>
      <div class="tg-game" hidden></div>
      <form class="tg-bar" autocomplete="off" novalidate hidden>
        <span class="tg-emos">${EMOS.map((e) => `<button type="button" class="tg-emo" data-e="${e}" aria-label="React ${e}">${e}</button>`).join('')}</span>
        <input class="tg-say" type="text" maxlength="${SAY_MAX}" placeholder="Say something" aria-label="Say something to the party" enterkeyhint="send" autocapitalize="sentences" autocorrect="on">
        <button type="button" class="tg-x" aria-label="Close">${ic('x', { w: 'regular' })}</button>
      </form>`;
    document.body.appendChild(L);
    const fx = document.createElement('div');
    fx.className = 'tg-fx';
    document.body.appendChild(fx);
    this.fx = new Fx(fx, { reduced: this.reduced });
    const $ = (s) => L.querySelector(s);
    this.$ = { col: $('.tg-col'), feed: $('.tg-feed'), trip: $('.tg-trip'), tripT: $('.tg-trip-t'), stay: $('.tg-stay'), tour: $('.tg-tour'), bar: $('.tg-bar'), say: $('.tg-say'), game: $('.tg-game') };
    const B = this.$.bar;
    B.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = words(this.$.say.value);
      this.$.say.value = '';
      if (text) this.say(text);
      this.closeBar();
    });
    // A reaction keeps the field (and a phone its keyboard): the press never takes the focus.
    B.addEventListener('pointerdown', (e) => { if (e.target.closest('.tg-emo, .tg-x')) e.preventDefault(); });
    B.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('tg-x')) return this.closeBar();
      if (b.dataset.e) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); this.emo(b.dataset.e); }
    });
    this.$.say.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeBar(); } });
    this.$.say.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== this.$.say && !this.$.say.value) this.closeBar(); }, 160));
    this.$.stay.addEventListener('click', () => this.stay());
    // On a phone the bar rides up on the keyboard.
    const vv = window.visualViewport;
    const rise = () => {
      const typing = document.activeElement === this.$.say;
      const kb = vv && typing ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0;
      L.style.setProperty('--kb', `${kb > 60 ? kb : 0}px`);
      L.classList.toggle('typing', typing);
    };
    if (vv) { vv.addEventListener('resize', rise); vv.addEventListener('scroll', rise); }
    this.$.say.addEventListener('focus', () => requestAnimationFrame(rise));
    this.$.say.addEventListener('blur', () => setTimeout(rise, 0));
    // Enter, anywhere a party is on, to talk (unless the view had a use for it, or something else has the keys).
    addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !this.on || e.defaultPrevented || e.isComposing || this.game) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      if (document.querySelector('.sheet-backdrop, .dive.on, .slash-menu.open, .ask.on') || document.body.dataset.view === 'intro') return;
      if (this.cb.flight && this.cb.flight() && this.cb.flight().on && this.cb.flight().ctl && this.cb.flight().ctl.el && this.cb.flight().ctl.el.classList.contains('ag-talking')) return;
      e.preventDefault();
      this.openBar();
    });
  }

  /** The bar, to say something. `now`: from inside a tap, so a phone's keyboard comes up with it. */
  openBar() {
    if (!this.on) return;
    const B = this.$.bar;
    B.hidden = false;
    void B.offsetWidth;
    B.classList.add('on');
    this.el.classList.add('talking');
    this.$.say.focus({ preventScroll: true });
  }

  closeBar() {
    const B = this.$.bar;
    if (B.hidden) return;
    this.$.say.blur();
    B.classList.remove('on');
    this.el.classList.remove('talking');
    clearTimeout(this.barT);
    this.barT = setTimeout(() => { if (!B.classList.contains('on')) B.hidden = true; }, this.reduced ? 0 : 260);
  }

  /** A line in the corner. `who`: a person (their name in their ink); none: the party itself says it. */
  /**
   * The one clear sign of coming and going, at the top in glass: you are in (and whose party, with a dot for each
   * person in it), you are out, someone came, someone went. A word or two and a dot; it settles and goes.
   */
  cue(kind, text, people = []) {
    let el = this.cueEl;
    if (!el) { el = this.cueEl = document.createElement('div'); el.className = 'tg-cue'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    const dots = people.slice(0, 8).map((p, i) => `<i style="--c:${inkCss(p.ink)};--i:${i}"></i>`).join('');
    el.className = `tg-cue ${kind}`;
    snd(kind === 'in' || kind === 'plus' ? 'join' : 'part');
    el.innerHTML = `<span class="tg-cue-d">${dots || '<i></i>'}</span><span class="tg-cue-t">${esc(text)}</span>`;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this.cueT);
    this.cueT = setTimeout(() => el.classList.remove('show'), kind === 'out' ? 2600 : 2200);
  }

  line(text, who = null, { mine = false } = {}) {
    if (!text) return;
    const el = document.createElement('p');
    el.className = who ? (mine ? 'you' : '') : 'sys';
    if (who) el.innerHTML = `<b style="--c:${inkCss(who.ink)}">${esc(mine ? 'You' : who.name)}</b> `;
    el.appendChild(document.createTextNode(text));
    el.addEventListener('animationend', (e) => { if (e.animationName === 'tg-out') el.remove(); });
    const F = this.$.feed;
    F.appendChild(el);
    while (F.childElementCount > 3) F.firstElementChild.remove();
    if (this.reduced) setTimeout(() => el.remove(), 6500);
  }

  /** Where what is said sits: low on the left, above whatever the world has at its foot there (measured, twice a second). */
  place() {
    const avoid = WORLD_FLOOR[this.w] || WORLD_FLOOR[''];
    const H = innerHeight, W = innerWidth;
    let floor = 0;
    if (avoid) for (const el of document.querySelectorAll(avoid)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.top < H * 0.5 || r.left > W * 0.62 || r.right < 8) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
      floor = Math.max(floor, H - r.top);
    }
    const b = Math.round(floor ? floor + 12 : 0);
    if (b !== this.floor) { this.floor = b; this.el.style.setProperty('--floor', `${b}px`); }
  }

  // ---------------------------------------------------------------- joining, starting, leaving

  /** Who this device is in the party. */
  mine(w = this.w) {
    const Y = this.cb.year(), k = myInk();
    return { id: this.id, name: tidy(myName()) || 'Guest', yr: cleanYr(spoof(Y, `me:${seed()}`)), wear: myWear(seed()), w: okW(w), at: this.at >= 0 ? { i: this.at } : null, ...(k >= 0 ? { ink: k } : {}) };
  }

  /** Your slash's colour, chosen in the menu: kept on this device, and worn in every party from now on. */
  setInk(k) {
    k = int(k, 0, INKS.length - 1);
    try { localStorage.setItem('slashed.ink', String(k)); } catch (_) { /* private mode */ }
    if (!this.on || !this.s) return;
    if (this.host) { const me = this.person(this.id); if (me) { me.ink = k; this.dirty(); } }
    else if (this.room) this.room.send({ t: 'me', w: this.w, at: this.at >= 0 ? { i: this.at } : null, ink: k });
  }

  /**
   * What your card wears, chosen in the menu ({ h, p, s }: wearlist.js): kept on this device, and worn in every party
   * from now on. It shows here at once, before the party has heard of it (the worlds are told now: the table's row).
   */
  setWear(w) {
    w = keepWear(w);
    if (!this.on || !this.s) return w;
    const me = this.person(this.id);
    if (me) me.wear = w;
    if (this.host) this.dirty();
    else { if (this.room) this.room.send({ t: 'me', w: this.w, at: this.at >= 0 ? { i: this.at } : null, wear: w }); this.changed(); }
    return w;
  }

  begin() {
    this.on = true;
    this.id = this.cb.id ? this.cb.id() : myId();          // (a test can stand a second device up in one page)
    this.known = new Map();
    this.trip = null;
    crowd.quiet = true;
    this.el.classList.add('on');
    document.documentElement.classList.add('in-party');
    // (Spatial is a mode of its own: into a party, the lens comes home and the plane flies off. Flying together is
    // chosen from the party's menu: everyone in one plane, or each in their own.)
    if (this.cb.began) this.cb.began();
  }

  /** The invite link. Known at once (the room's name is chosen before it opens), so Invite never waits on the network. */
  link() {
    if (!this.on || !this.s || !this.s.name) return '';
    const url = new URL(roomLink(this.s.name));
    if (this.w) url.searchParams.set('w', this.w);
    // Who sent it, so the page that opens it can say whose party it is joining (and is waiting for).
    const by = tidy(myName());
    if (by) url.searchParams.set('by', by);
    // (and the company this party is watching, so the page that opens it deals the very same one)
    url.searchParams.set('seed', (this.s && this.s.ds) || SEED);
    return url.toString();
  }

  /** Joined a party that watches another company: open the page again on it, and into the party, beside its owner. */
  adopt(s) {
    if (this.adopting) return;
    this.adopting = true;
    const url = new URL(roomLink(s.name));
    const O = s.people.find((p) => p.id === s.lead) || s.people.find((p) => p.id === s.host);
    if (O && okW(O.w)) url.searchParams.set('w', okW(O.w));
    if (O && O.name) url.searchParams.set('by', tidy(O.name));
    url.searchParams.set('seed', s.ds);
    this.line(O && O.name ? `Joining ${O.name}’s party…` : 'Joining the party…');
    try { if (this.room) this.room.close(); } catch (_) { /* going anyway */ }
    location.replace(url.toString());
  }

  /** Start a party here. Already in one: nothing. */
  start(w = this.cb.where()) {
    if (this.on || this.off) return;
    this.begin();
    this.back = null;                              // (its own party: leaving it takes nobody anywhere)
    this.w = okW(w);
    this.seq = 0;
    this.log = []; this.took = false; this.gone = null;   // (a new party: nothing of the last one's history)
    this.s = { v: 0, name: keptName(), host: this.id, lead: this.id, people: [], trip: null, tour: null, ds: SEED };
    this.s.people.push({ ...this.mine(), ink: Math.max(0, myInk()), bot: false, n: this.seq++ });
    this.openHost(this.s.name, 0);
    this.botsSoon(1.4);
    this.changed();
    this.cue('in', 'Party on', this.s.people);
  }

  async openHost(name, claim) {
    const RoomC = this.cb.Room || Room;
    const room = this.room = new RoomC({
      message: (m, from) => this.fromGuest(m, from),
      joined: (id, hello) => this.joined(id, hello),
      left: (id) => this.left(id),
    });
    this.host = true;
    let opened = null;
    this.opened = new Promise((r) => { opened = r; });
    try {
      const got = await room.host(claim ? name : null, { claim });
      opened(this.room === room);
      if (this.room !== room) return;
      if (got !== this.s.name) { this.s.name = got; this.dirty(); }
      // Links of the old kinds this device once gave out reach the party too.
      for (const k of Object.keys(OLD)) { const n = raw(OLD[k].keep); if (okName(n)) room.alias(OLD[k].prefix, n); }
    } catch (err) {
      opened(false);
      if (this.room !== room) return;
      // Taking over, but the party's name never came free: its host is still there (it was this device whose line
      // went quiet). Back in as a guest, not out of the party.
      if (claim && err && err.type === 'unavailable-id' && this.on) { this.room = null; this.join(name, { w: this.cb.where() }); return; }
      this.end(claim ? 'The party ended.' : 'The party would not open. Check the connection.');
    }
  }

  /**
   * Join the party called `name`. `prefixes`: the kinds of room to knock on (an old link's kind first); `w`: the world
   * the link was for, where this device goes once in.
   */
  async join(name, { prefixes = null, w = '', by = '', patient = false } = {}) {
    if (!okName(name) || this.off) return false;
    if (this.on && this.s && this.s.name === name && this.room) return true;
    // Where this device is now, to come back to on leaving (from one party into another: where it was before the first).
    // (A page opened from a party link is nowhere yet: leaving that party leaves it where the party took it.)
    const back = this.on ? this.back : this.cb.spot ? this.cb.spot() : null;
    if (this.on) this.leave(true);
    this.begin();
    this.back = back && back.place ? back : null;
    this.host = false;
    this.s = null;
    this.want = okW(w);
    const RoomC = this.cb.Room || Room;
    const room = this.room = new RoomC({
      message: (m) => this.fromHost(m),
      dropped: (bye) => this.dropped(bye),
      lost: () => { if (this.room === room) this.end('The party ended.'); },
    }, { knocks: 6 });
    const whose = tidy(by);
    this.joining = { name, by: whose, t: Date.now() };
    this.line(whose ? `Joining ${whose}’s party…` : 'Joining the party…');
    // From a link (`patient`), the door is knocked on for two minutes: the person who sent it is often still in
    // Messages, where their page sleeps and their room is shut until they come back to it.
    let told = false;
    const waiting = () => {
      if (this.room !== room || told) return;
      told = true;
      this.line(whose ? `Waiting for ${whose} to come back to Wrapped. You go in the moment they do.` : 'Waiting for the party to answer. You go in the moment it does.');
      if (this.cb.waiting) this.cb.waiting(true, whose);
    };
    try {
      // (The hello is made at each knock: a phone that slept and knocks again says where it is by then.)
      await room.join(name, () => ({ player: this.mine(), w: this.cb.where(), at: this.at >= 0 ? { i: this.at } : null }), prefixes || [PREFIX], patient ? { patience: 120000, waiting } : {});
      if (this.room === room) this.joining = null;
      if (told && this.cb.waiting) this.cb.waiting(false, whose);
      return true;
    } catch (err) {
      if (told && this.cb.waiting) this.cb.waiting(false, whose);
      if (this.room !== room) return false;
      this.joining = null;
      this.end(whose ? `${whose}’s party has ended, or the link is old.` : 'That party has ended, or the link is old.');
      if (this.cb.where() === 'table') this.start('table');
      return false;
    }
  }

  /** Out of the party (`quiet`: to go into another one). */
  leave(quiet = false) {
    if (!this.on) return;
    const R = this.room;
    this.room = null;
    if (R) { R.leave(); R.close(); }
    this.end(quiet ? '' : 'You left the party');
  }

  end(why = '') {
    const was = this.on;
    // Out (not into another party): back to where this device was before it joined, if it joined one.
    const B = why ? this.back : null;
    if (why) this.back = null;
    if (this.room) { this.room.close(); this.room = null; }
    this.on = false; this.host = false; this.s = null;
    clearTimeout(this.flushT); this.flushT = 0; clearTimeout(this.botT); clearTimeout(this.tripT); clearTimeout(this.tripGoT); clearTimeout(this.legT);
    this.trip = null; this.showTrip();
    this.stopGame();
    this.closeBar();
    this.$.tour.hidden = true;
    this.el.classList.remove('on');
    document.documentElement.classList.remove('in-party');
    crowd.quiet = false;
    crowd.release();
    // Out: said once, plainly, at the top, and the slash's ring lets go with it.
    if (was && why) this.cue('out', why.replace(/\.$/, ''));
    else if (why) this.line(why);
    if (was) for (const w of WORLDS) this.worlds[w] && this.worlds[w].change && this.worlds[w].change();
    this.ring();
    if (was && B) this.goBack(B);
  }

  /**
   * Out of a party it came into: back to where this device was before, the place and the chapter or the stop in it,
   * through the same breath of dark as any move (main.js `followTo`). A beat first, for the line saying it is out.
   */
  goBack(B) {
    if (!B || !B.place || !this.cb.follow) return;
    clearTimeout(this.backT);
    this.backT = setTimeout(() => { if (!this.on) this.cb.follow(B.place, { ch: B.ch, stop: B.stop }); }, 450);
  }

  // ---------------------------------------------------------------- the host

  humans() { return this.s ? this.s.people.filter((p) => !p.bot) : []; }
  person(id) { return this.s ? this.s.people.find((p) => p.id === id) || null : null; }
  /** Someone's ink as [r, g, b], from the party's own ten (the table's older list stops at six); null: not in the party. */
  inkOf(id) { const p = this.person(id); return p ? INKS[p.ink] || null : null; }
  freeInk() { const used = new Set(this.s.people.map((p) => p.ink)); for (let k = 0; k < INKS.length; k++) if (!used.has(k)) return k; return this.s.people.length % INKS.length; }

  /** Host: the state has changed. Everyone hears it, at most once per 80 ms. */
  dirty() {
    if (!this.host || !this.s) return;
    this.s.v++;
    this.changed();
    if (this.flushT) return;
    this.flushT = setTimeout(() => { this.flushT = 0; if (this.room && this.s) this.room.send({ t: 's', s: this.s }); }, 80);
  }

  joined(id, hello) {
    if (!this.host || !this.s || id === this.id) return;       // (nobody knocks as the host)
    const P = cleanPerson({ ...(hello && hello.player), id, w: hello && hello.w, at: hello && hello.at, bot: false, ink: 0 });
    if (!P) return;
    let p = this.person(id);
    if (!p && this.humans().length >= MAX) { this.room.to(id, { t: 'full' }); if (this.room.cut) this.room.cut(id, 1500); return; }
    if (p) Object.assign(p, { name: P.name, yr: P.yr, wear: P.wear, w: P.w, at: P.at });
    else {
      // Someone whose line dropped a moment ago (a phone that slept, a tunnel) is back: their group and their place
      // in line stay theirs, and the bots someone asked for stay. Only a new person makes the bots make room.
      const old = this.gone && this.gone.get(id);
      if (old) this.gone.delete(id);
      const back = old && Date.now() - old.t < 120000;
      if (!back) this.s.people = this.s.people.filter((q) => !q.bot);
      clearTimeout(this.botT);
      const want = hello && hello.player && hello.player.ink != null ? int(hello.player.ink, 0, INKS.length - 1) : -1;
      p = { ...P, ink: want >= 0 ? want : this.freeInk(), n: back ? old.n : this.seq++ };
      if (back && old.g && this.s.people.some((q) => q.g === old.g)) p.g = old.g;
      this.s.people.push(p);
      if (this.s.tour) this.s.tour.pts[id] = this.s.tour.pts[id] || 0;
    }
    this.room.to(id, { t: 'hi', s: this.s, you: id });
    // What the party has done so far: theirs to keep too.
    if (this.log && this.log.length) this.room.to(id, { t: 'b', a: this.log.map((e) => ({ t: 'lg', e })) });
    if (!this.took && (!this.log || !this.log.length)) this.note(`${this.person(this.id) ? this.person(this.id).name : 'Someone'} started the party`);
    this.note(`${p.name} joined`);
    this.dirty();
  }

  left(id) {
    if (!this.host || !this.s || !this.person(id)) return;
    { const q = this.person(id); if (!q.bot) (this.gone || (this.gone = new Map())).set(id, { g: q.g || '', n: q.n, t: Date.now() }); }
    if (!this.person(id).bot) this.note(`${this.person(id).name} left`);
    this.s.people = this.s.people.filter((p) => p.id !== id);
    if (this.s.lead === id) this.s.lead = this.id;
    if (this.humans().length < 2) this.botsSoon(4);
    this.dirty();
  }

  /** Host: something from a guest. */
  fromGuest(m, from) {
    if (!this.s || !m || typeof m !== 'object') return;
    const p = this.person(from);
    if (!p) return;
    switch (m.t) {
      case 'me': {
        const w = okW(m.w), at = cleanAt(m.at), name = m.name != null ? tidy(m.name) : p.name, ink = m.ink != null ? int(m.ink, 0, INKS.length - 1) : p.ink;
        const wear = m.wear && typeof m.wear === 'object' ? cleanWear(m.wear) : p.wear;
        if (w === p.w && (at ? at.i : -1) === (p.at ? p.at.i : -1) && name === p.name && ink === p.ink && sameWear(wear, p.wear)) return;
        p.w = w; p.at = at; p.ink = ink; p.wear = wear; if (name) p.name = name;
        this.follow();
        this.dirty();
        return;
      }
      case 'say': case 'emo': return this.pass(m, from);
      case 'w': {
        const w = okW(m.w), to = m.to != null ? okId(m.to) : null;
        if (!w || !m.m || typeof m.m !== 'object') return;
        return this.route({ t: 'w', w, m: m.m, from }, to ? { to } : { w, except: from });
      }
      case 'trip': return this.tripFrom(m, from);
      case 'bot': return m.op === 'drop' ? this.dropBot(okId(m.id)) : m.op === 'add' || !m.op ? this.addBot(false, okId(m.id), from) : this.botDo(String(m.op), okId(m.id), okW(m.w), from);
      case 'tour': return this.tourFrom(m, from);
      case 'grp': return this.groupFrom(m, from);
      case 'cu': if (m.m && typeof m.m === 'object' && (m.m.t === 'cur' || m.m.t === 'ck')) this.handFrom(m.m, from); return;
      case 'lg': { const x = words(m.text); if (x) this.note(x); return; }
      case 'kick': return this.kick(okId(m.id), from);
      case 'all': return this.allFrom(m, from);
      case 'fr': { const to = okId(m.to); if (!to || !this.person(to) || (m.k !== 'ask' && m.k !== 'yes')) return; if (to === this.id) this.heardFriend({ t: 'fr', k: m.k, from }); else this.route({ t: 'fr', k: m.k, from }, { to }); return; }
      default: return undefined;
    }
  }

  /**
   * Host: to the people `to` one person, or everyone in world `w`, or everyone (but `except`). This device's own share
   * is heard here, as if it had come over the line.
   */
  route(msg, { w = null, to = null, except = null } = {}) {
    if (!this.s) return;
    // Positions and pointers (`VOL`) wait a moment and go ten a second, many in one, only the latest of each kind
    // from each person: with twenty people a host would otherwise pass on thousands of small messages a second.
    const vol = msg.t === 'w' && msg.m && VOL.has(msg.m.t);
    for (const p of this.s.people) {
      if (p.bot || p.id === except || (to && p.id !== to) || (w && p.w !== w)) continue;
      if (p.id === this.id) this.hear(msg);
      else if (this.room) { if (vol) this.queue(p.id, msg); else this.room.to(p.id, msg); }
    }
  }

  /** Host: a small message held for the next bundle to one person (the latest of its kind from its sender wins). */
  queue(id, msg) {
    const Q = this.outQ || (this.outQ = new Map());
    let q = Q.get(id);
    if (!q) Q.set(id, (q = new Map()));
    // One slot per sender and kind, and the newest always goes last, so a stale pose never lands after a fresh one.
    const key = `${msg.from}|${msg.w}|${msg.m.t}`;
    q.delete(key); q.set(key, msg);
    if (!this.outT) this.outT = setTimeout(() => this.flushQ(), 100);
  }

  flushQ() {
    this.outT = 0;
    const Q = this.outQ;
    if (!Q || !this.room) return;
    for (const [id, q] of Q) { if (q.size) this.room.to(id, q.size === 1 ? q.values().next().value : { t: 'b', a: [...q.values()] }); }
    Q.clear();
  }

  /** Host: a line or a reaction, passed on. A bot's goes only to its own world. */
  pass(m, from) {
    const as = m.as != null ? okId(m.as) : null, bot = as ? this.person(as) : null;
    if (as && (!bot || !bot.bot)) return;
    const out = { t: m.t, from, as: as || undefined };
    if (m.t === 'say') { out.text = words(m.text); if (!out.text) return; } else { if (!FACES.has(m.e)) return; out.e = m.e; }
    this.route(out, bot && bot.w ? { w: bot.w, except: from } : { except: from });
  }

  // ---------------------------------------------------------------- the guests

  fromHost(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hi' || m.t === 's') {
      const s = cleanState(m.s);
      if (!s) return;
      const first = !this.s;
      // (Not let in yet, or turned away: a state passed to every line on the host is not a welcome. Only `hi` is.)
      if (first && m.t !== 'hi' && !s.people.some((p) => p.id === this.id)) return;
      if (!first && s.v < this.s.v && s.host === this.s.host) return;
      // Into a party watching another company than this page's: the page opens again on theirs, straight back into the
      // party (the reel, the ride and the sky are drawn from the company, and everyone in a party sees the same one).
      if (first && s.ds && s.ds !== SEED && !this.host) { this.adopt(s); return; }
      this.s = s;
      if (first) {
        const H = this.person(s.host);
        this.cue('in', H && H.id !== this.id ? `In ${H.name}’s party` : 'You’re in', s.people);
        // Straight to where the owner is now, beside them: everyone follows the owner, the overview too. (The world a
        // link or a bring was for counts only when the owner is not known.) Then the slash glows once: the party
        // lives in it.
        const theirs = !!H && H.id !== this.id;
        const w = theirs ? okW(H.w) : this.want; this.want = '';
        const near = theirs && okW(H.w) === w ? H.id : null;
        if (w) { if (w !== this.cb.where()) this.go(w, near ? { near } : {}); else if (near) this.near(near); }
        else if (theirs && !H.w) this.goPlace('hub');
        if (this.cb.coach) setTimeout(() => this.cb.coach('slash'), 1400);
      }
      // The host has this device somewhere it is not (a hello that crossed a move): say again where it is, at most
      // every two seconds. (Only once this device's own note of where it is has caught up with the page: a page still
      // opening has not looked yet, and would say it is nowhere.)
      if (!first && !this.host && !this.moving) {
        const me = this.person(this.id);
        if (me && okW(this.cb.where()) === this.w && okW(me.w) !== this.w && this.now - (this.toldAt || -9) > 2) { this.toldAt = this.now; this.tell(); }
      }
      this.changed();
      return;
    }
    if (m.t === 'full') { this.end('That party is full: twenty is the most.'); return; }
    if (m.t === 'kick') { const by = this.person(okId(m.by)), B = this.back; this.leave(true); this.back = null; this.cue('out', by ? `${by.name} took you out` : 'Out of the party'); this.goBack(B); return; }
    if (m.t === 'all') { this.heardAll(m); return; }
    if (m.t === 'b') { if (Array.isArray(m.a)) for (const x of m.a.slice(0, 400)) if (x && typeof x === 'object' && x.t !== 'b') this.fromHost(x); return; }
    if (m.t === 'lg') { this.logged(m.e); return; }
    if (m.t === 'cu') { this.hearHand(m); return; }
    if (m.t === 'fr') { this.heardFriend(m); return; }
    this.hear(m);
  }

  /** What reaches this device, from the host or (on the host) from itself. */
  hear(m) {
    const from = okId(m.from);
    switch (m.t) {
      case 'say': case 'emo': {
        const who = this.person(okId(m.as) || from);
        if (!who) return;
        if (m.t === 'say') { const text = words(m.text); if (text) this.heardSay(who, text); }
        else if (FACES.has(m.e)) this.heardEmo(who, m.e);
        return;
      }
      case 'w': {
        const w = okW(m.w), A = this.worlds[w];
        if (!w || !m.m || typeof m.m !== 'object') return;
        if (w === 'reel' && m.m.t === 'rl') return this.heardReel(m.m, from);
        if (m.m.t === 'gm') return this.heardGame(m.m, from);
        if (this.ears) for (const E of this.ears) if (E.w === w) try { E.fn(m.m, from); } catch (err) { console.warn('[slashed]', err); }
        if (A && A.hear) A.hear(m.m, from);
        return;
      }
      default: return undefined;
    }
  }

  /** Guest: the line to the host went. Whoever joined next takes the party over; the rest knock until it answers. */
  dropped() {
    const S = this.s;
    if (!S) return true;
    const next = S.people.filter((p) => !p.bot && p.id !== S.host).sort((a, b) => a.n - b.n)[0];
    if (next && next.id === this.id) {
      // This device takes over: the room again, under the party's own name.
      const old = this.room;
      this.room = null;
      if (old) old.close();
      S.people = S.people.filter((p) => p.id !== S.host);
      if (S.lead === S.host) S.lead = this.id;
      S.host = this.id;
      this.seq = S.people.reduce((n, p) => Math.max(n, p.n + 1), 0);
      this.host = true;
      this.log = []; this.took = true; this.gone = null;   // (it did not start this party: say nobody started it)
      // Whoever does not knock again within half a minute has gone too.
      const was = new Set(S.people.filter((p) => !p.bot && p.id !== this.id).map((p) => p.id));
      this.openHost(S.name, 30000).then(() => {
        setTimeout(() => {
          if (!this.host || !this.s || !this.room) return;
          const here = new Set(this.room.guests);
          for (const id of was) if (!here.has(id)) this.left(id);
        }, 30000);
      });
      this.dirty();
      return false;
    }
    // Knock on the party's own name now (an old link's kind may have gone with the old host).
    if (this.room && S.name) { this.room.prefixes = [PREFIX]; this.room.name = S.name; }
    return true;
  }

  // ---------------------------------------------------------------- what changed

  /** The state has changed (here, or from the host): lines for who came and went, the worlds told, the menu's ring. */
  changed() {
    const S = this.s;
    if (!S) return;
    const was = this.known;
    // (A bot is announced as anyone is: it is how a party is tried out with nobody else there.)
    for (const p of S.people) {
      if (p.id === this.id) continue;
      const k = was.get(p.id);
      if (!k && was.size) { if (p.bot) { this.line('is here.', p); this.botHello(p); } else this.cue('plus', `${p.name} joined`, [p]); }
      else if (k && k.w !== p.w && p.w && p.w === this.w) this.line(`${WORLD[p.w].is}.`, p);
      else if (k && k.w !== p.w && k.w && k.w === this.w && p.w) this.line(`went to ${WORLD[p.w].to}.`, p);
    }
    for (const [id, k] of was) if (id !== this.id && !S.people.some((p) => p.id === id)) { if (k.bot) this.line('left.', k); else this.cue('minus', `${k.name} left`, [k]); }
    this.known = new Map(S.people.map((p) => [p.id, { name: p.name, ink: p.ink, w: p.w, bot: p.bot }]));
    this.seeTrip();
    this.seeTour();
    this.gameSeen();
    for (const w of WORLDS) { const A = this.worlds[w]; if (A && A.change) A.change(); }
    this.ring();
    // An open menu shows the party as it is now.
    const M = this.cb.menu;
    if (M && M.open) {
      const U = S.tour, sig = `${this.w}|${S.lead}|${S.people.map((p) => `${p.id}:${p.name}:${p.ink}:${p.w}:${p.at ? p.at.i : -1}:${p.f || ''}:${p.st ? 1 : 0}:${U ? U.pts[p.id] : ''}`).join(',')}|${U ? `${U.leg}${U.ph}` : ''}`;
      if (sig !== this.menuSig) { this.menuSig = sig; M.refresh(); }
    }
    // A world's party code comes when someone is in it with you.
    if (this.w && this.cb.need) this.cb.need(this.w);
    if (this.presence) this.presence.tell();
  }

  /** The slash says a party is on: a thin ring in your ink, and how many are here. */
  ring() {
    const M = this.cb.menu;
    if (!M || !M.party) return;
    const me = this.on && this.s ? this.person(this.id) : null;
    M.party(me ? { n: this.s.people.length, ink: inkCss(me.ink) } : null);
  }

  // ---------------------------------------------------------------- bots

  botsSoon(sec) {
    clearTimeout(this.botT);
    this.botT = setTimeout(() => this.botsIn(), sec * 1000);
  }

  /** Anyone, for this test (everyone has the leader's controls): take someone out of the party. */
  kick(id, by = this.id) {
    if (!this.on || !id || id === by) return;
    if (!this.host) { if (this.room) this.room.send({ t: 'kick', id }); return; }
    const p = this.person(id), who = this.person(by);
    if (!p) return;
    if (p.bot) { this.dropBot(id); return; }
    if (id === this.id) return;                                    // (the host's own device: it would end the party)
    if (this.room) this.room.to(id, { t: 'kick', by });
    this.note(`${who ? who.name : 'Someone'} took ${p.name} out of the party`);
    this.s.people = this.s.people.filter((q) => q.id !== id);
    if (this.s.lead === id) this.s.lead = by;
    this.dirty();
  }

  /** Anyone (the leader's controls, everyone's for now): everyone watching the reel into Spatial over it, or out.
   *  `one`: all in the one plane, the leader's (the others ride along), not each in their own. */
  allSpatial(on, one = false) {
    if (!this.on) return;
    const m = { k: 'sp', on: !!on, one: !!(on && one) };
    if (this.host) this.allFrom(m, this.id); else if (this.room) this.room.send({ t: 'all', ...m });
  }
  /** Host: one of the leader's controls, to everyone in the world it is for. */
  allFrom(m, from) {
    if (!this.s || m.k !== 'sp') return;
    const by = this.person(from);
    if (!by) return;
    // (The owner leads: flying everyone does not hand the lead to whoever asked; the plane's pilot is `by`.)
    const msg = { t: 'all', k: 'sp', on: !!m.on, one: !!(m.on && m.one), by: from };
    this.note(m.on ? `${by.name} is flying everyone ${msg.one ? 'in one plane' : 'together'}` : `${by.name} took everyone out of Spatial`);
    for (const q of this.s.people) {
      if (q.bot || q.w !== 'reel' || this.group(q.id) !== this.group(from)) continue;   // (the leader's group)
      if (q.id === this.id) this.heardAll(msg); else if (this.room) this.room.to(q.id, msg);
    }
    this.dirty();
  }
  heardAll(m) {
    if (m.k !== 'sp' || this.w !== 'reel' || !this.cb.spatial) return;
    // (In one plane: everyone but its pilot rides in the leader's, aloftparty.js takes it from here as it comes in.)
    this.rideWith = m.on && m.one && m.by && m.by !== this.id ? m.by : null;
    this.cb.spatial(!!m.on);
  }

  /** The leader's tap on the reel's set: a point on what was tapped, so it lands on the same thing on every screen. */
  reelTap(p) {
    if (!this.on || this.w !== 'reel' || this.driver('reel') !== this.id || !p) return;
    this.send('reel', { t: 'rl', k: 'tap', p: [p.x, p.y, p.z].map((v) => Math.round(v * 1000) / 1000) });
  }

  /** Host: the company a party with one person in it seats by itself, in the leader's world (`BOTS`: none now, so
   *  every bot is one somebody asked for). */
  botsIn() {
    if (!this.host || !this.s || this.humans().length > 1) return;
    let n = this.s.people.filter((p) => p.bot).length;
    while (n++ < BOTS) if (!this.addBot(true)) break;
    this.dirty();
  }

  /** A bot in (`cid`: someone from the crowd who said yes, crowd.js). It follows whoever asked for it (`by`). */
  addBot(quiet = false, cid = null, by = this.id) {
    if (!this.on) return false;
    if (!this.host) { this.room && this.room.send({ t: 'bot', op: 'add', id: cid || undefined }); return true; }
    const S = this.s;
    if (S.people.length >= MAX) { if (!quiet) this.line('Twenty is the most.'); return false; }
    const ids = new Set(S.people.map((p) => p.id));
    const c = (cid && !ids.has(cid) && crowd.people.find((x) => x.id === cid)) || crowd.online().find((x) => !x.busy && !ids.has(x.id)) || crowd.people.find((x) => !ids.has(x.id));
    if (!c) return false;
    const who = this.person(by) || this.person(S.lead);
    S.people.push({ id: c.id, name: tidy(c.name), ink: this.freeInk(), wear: dealWear(c.id), w: (who && who.w) || '', at: who && who.at ? { ...who.at } : null, bot: true, f: who ? who.id : '', st: false, yr: cleanYr(spoof(this.cb.year(), c.id)), n: this.seq++ });
    if (S.tour) S.tour.pts[c.id] = S.tour.pts[c.id] || 0;
    if (!quiet) this.dirty();
    return true;
  }

  dropBot(id) {
    if (!this.on || !id) return;
    if (!this.host) { this.room && this.room.send({ t: 'bot', op: 'drop', id }); return; }
    const p = this.person(id);
    if (!p || !p.bot) return;
    this.s.people = this.s.people.filter((q) => q.id !== id);
    this.dirty();
  }

  /**
   * Tell a bot what to do, from any device (the host carries it out): `follow` (whoever said so, from now on), `stay`
   * (where it is, whoever moves), `go` to world `w` by itself (and stay there), `lead` everyone to world `w` (it
   * proposes the move as a person would: the line, the ring, Stay).
   */
  botDo(op, id, w = '', by = this.id) {
    if (!this.on || !id) return;
    if (!this.host) { this.room && this.room.send({ t: 'bot', op, id, w: w || undefined }); return; }
    const p = this.person(id), who = this.person(by);
    if (!p || !p.bot) return;
    if (op === 'follow') { p.f = who ? who.id : ''; p.st = false; this.follow(); }
    else if (op === 'stay') p.st = true;
    else if (op === 'go' && okW(w)) { p.w = w; p.at = null; p.st = true; }
    else if (op === 'lead' && okW(w)) {
      if (by !== this.id) return;                 // (the owner leads: only the owner has a bot take everyone)
      // It goes ahead and waits there; once the move has had its time it follows again, if it was following.
      const was = !p.st;
      p.w = w; p.at = null; p.st = true;
      if (was) setTimeout(() => { const q = this.person(id); if (this.host && q && q.st && q.w === w) { q.st = false; this.follow(); this.dirty(); } }, (RING + 5) * 1000);
      if (this.humans().length > 1 || (who && who.w !== w)) { this.tripFrom({ to: w }, id); return; }
    } else return;
    this.dirty();
  }

  /** Host: each bot goes where the one it follows goes (the leader, if it follows nobody), unless told to stay. */
  follow() {
    const S = this.s, lead = this.person(S.lead);
    let moved = false;
    for (const p of S.people) {
      if (!p.bot || p.st) continue;
      const to = (p.f && this.person(p.f)) || lead;
      if (to && !to.bot && (p.g || '') !== (to.g || '')) { p.g = to.g || ''; moved = true; }
      if (!to || to.bot || !to.w) continue;
      const i = to.at ? to.at.i : -1;
      if (p.w !== to.w) { p.w = to.w; p.at = to.at ? { i } : null; moved = true; }
      else if ((p.at ? p.at.i : -1) !== i) { p.at = to.at ? { i } : null; moved = true; }
    }
    return moved;
  }

  /** A bot that has just come says hello, where the world it is in has no welcome of its own (the ride and the table do). */
  botHello(p) {
    if (p.w === 'ride' || p.w === 'table' || !this.botMine(p)) return;
    setTimeout(() => { if (this.person(p.id)) this.botSay(p.id, crowdLine('hello') || 'hey'); }, 1300 + Math.random() * 1200);
  }

  /** Whether this device speaks for that bot: its world's driver, or (nobody in its world) the host. */
  botMine(p) {
    if (!p || !p.bot) return false;
    const d = p.w ? this.driver(p.w, p.g || '') : '';   // (the driver of the bot's own group, not of this device's)
    return d ? this.on && d === this.id : this.host;
  }

  /** You said something, or reacted: a bot beside you answers, as someone would (the ride and the table have their own). */
  botsAnswer(kind, e = '') {
    if (this.w === 'ride' || this.w === 'table') return;
    const b = pick(this.s ? this.s.people.filter((p) => p.bot && p.w === this.w && this.botMine(p)) : []);
    if (!b) return;
    clearTimeout(this.ansT);
    this.ansT = setTimeout(() => {
      if (!this.person(b.id)) return;
      if (kind === 'emo') this.botEmo(b.id, Math.random() < 0.6 ? e : pick(EMOS));
      else this.botSay(b.id, crowdLine('reply') || pick(['ha', 'noted', 'love that', 'say less']));
    }, 1000 + Math.random() * 1500);
  }

  /** A bot in a world says something (from the device that runs that world's bots: its driver). */
  botSay(id, text) {
    const p = this.person(id);
    if (!this.on || !p || !p.bot || !(text = words(text))) return;
    this.heardSay(p, text);
    if (this.host) this.route({ t: 'say', from: this.id, as: id, text }, { w: p.w || null, except: this.id });
    else if (this.room) this.room.send({ t: 'say', as: id, text });
  }

  botEmo(id, e) {
    const p = this.person(id);
    if (!this.on || !p || !p.bot || !FACES.has(e)) return;
    this.heardEmo(p, e);
    if (this.host) this.route({ t: 'emo', from: this.id, as: id, e }, { w: p.w || null, except: this.id });
    else if (this.room) this.room.send({ t: 'emo', as: id, e });
  }

  // ---------------------------------------------------------------- the worlds

  /** A world's party code: { hear(m, from), change(), say(person, text) → handled, emo(person, e, mine) → handled, near(id) }. */
  world(w, A) { this.worlds[w] = A; if (this.on && A && A.change) A.change(); }

  /** Everyone in world `w` (bots too), in the order they joined. */
  here(w) { return this.s ? this.s.people.filter((p) => p.w === w).sort((a, b) => a.n - b.n) : []; }

  /**
   * The device that runs world `w` for a group in it (its bots, its clock, its reel, its ride): the leader if they are
   * in it with that group, else whoever of the group joined first. `g`: the group (yours, if not said).
   */
  driver(w, g = this.group()) {
    const S = this.s;
    if (!S) return '';
    const lead = this.person(S.lead);
    if (lead && !lead.bot && lead.w === w && (lead.g || '') === g) return lead.id;
    const h = this.here(w).find((p) => !p.bot && (p.g || '') === g);
    return h ? h.id : '';
  }

  drives(w) { return this.on && this.driver(w) === this.id; }

  // ---------------------------------------------------------------- groups within the party (sub-parties)

  /** Someone's group ('' : the party at large). */
  group(id = this.id) { const p = this.person(id); return p ? p.g || '' : ''; }
  /** Whether someone is in your group (or, with no group, in the party at large with you). */
  mate(id) { return this.on && this.group(id) === this.group(); }
  /** Everyone in world `w` in your group, in the order they joined. */
  crew(w) { const g = this.group(); return this.here(w).filter((p) => (p.g || '') === g); }
  /** The groups of the party now: [{ g, people }], the party at large first. */
  groups() {
    const M = new Map([['', []]]);
    for (const p of this.s ? this.s.people : []) { const g = p.g || ''; if (!M.has(g)) M.set(g, []); M.get(g).push(p); }
    return [...M].map(([g, people]) => ({ g, people }));
  }
  /** A group's name: whoever started it ('' : the whole party). */
  groupName(g) {
    if (!g) return 'Main party';
    const first = this.s && this.s.people.filter((p) => p.g === g).sort((a, b) => a.n - b.n)[0];
    return first ? `${first.id === this.id ? 'Your' : `${first.name.split(' ')[0]}’s`} group` : 'A group';
  }
  /** Start a group of your own, join one, or go back to the party at large (`op`: make | join | leave). */
  regroup(op, g = '') {
    if (!this.on) return;
    if (this.host) this.groupFrom({ op, g }, this.id); else if (this.room) this.room.send({ t: 'grp', op, g });
  }

  /** Host: someone moved between groups. Their bots go with them (`follow`). */
  groupFrom(m, from) {
    const p = this.person(from);
    if (!p || p.bot) return;
    const was = p.g || '';
    if (m.op === 'make') p.g = rand(5);
    else if (m.op === 'join') { const g = okId(m.g) || ''; if (g && !this.s.people.some((q) => q.g === g)) return; p.g = g; }
    else if (m.op === 'leave') p.g = '';
    else return;
    if ((p.g || '') === was) return;
    this.follow();
    this.note(p.g ? `${p.name} ${m.op === 'make' ? 'started a group' : `joined ${this.groupName(p.g)}`}` : `${p.name} went back to the main party`);
    this.dirty();
  }

  // ---------------------------------------------------------------- who you see

  /** How much of other people this device shows (kept on it): all | crew | friends | none. */
  get see() { if (!this.seeV) { const v = raw('slashed.see').replace(/"/g, ''); this.seeV = SEE[v] ? v : 'all'; } return this.seeV; }   // (asked for every figure, every frame: read once)
  set see(v) {
    if (!SEE[v]) return;
    write('slashed.see', v);
    this.seeV = v;
    for (const w of WORLDS) { const A = this.worlds[w]; if (A && A.change) A.change(); }
    for (const f of this.seeHooks || []) try { f(v); } catch (_) { /* gone */ }
    this.line(v === 'none' ? 'You see no one now. The party is still on.' : `You see ${SEE[v].toLowerCase()} now.`);
  }
  /** Something to be told when who you see changes (cursors, the court). */
  onSee(fn) { (this.seeHooks || (this.seeHooks = [])).push(fn); }
  /** Whether this device shows someone (their train, their figure, their pointer, their plane). Bots follow the one they follow. */
  sees(id) {
    if (!this.on || id === this.id) return true;
    const v = this.see;
    if (v === 'all') return true;
    if (v === 'none') return false;
    const p = this.person(id);
    if (!p) return false;
    const who = p.bot ? this.person(p.f) || p : p;
    if (who.id === this.id) return true;
    if (v === 'crew') return this.mate(who.id);
    return this.isFriend(who.id);
  }

  // ---------------------------------------------------------------- friends (kept on this device, by the other device's seed)

  friends() { const L = read('slashed.friends', []); return Array.isArray(L) ? L.filter((f) => f && okId(f.s)).slice(0, 200) : []; }
  /** (asked per person, per frame when only friends are shown: the seeds are read once and again when the list changes) */
  isFriend(id) { const sd = seedOfId(id); if (!sd) return false; if (!this.frSet) this.frSet = new Set(this.friends().map((f) => f.s)); return this.frSet.has(sd); }
  /** Ask someone in the party to be friends (they see it and say yes or not). Asked by them already: you are now. */
  befriend(id) {
    const p = this.person(id);
    if (!p || p.bot || id === this.id) return;
    if (this.isFriend(id)) return;
    const asked = this.askedBy || (this.askedBy = new Set());
    const k = asked.has(id) ? 'yes' : 'ask';
    if (k === 'yes') { this.keepFriend(p); asked.delete(id); }
    else (this.asking || (this.asking = new Set())).add(id);
    if (this.host) this.route({ t: 'fr', k, from: this.id }, { to: id }); else if (this.room) this.room.send({ t: 'fr', to: id, k });
    this.line(k === 'yes' ? `You and ${p.name} are friends now.` : `Asked ${p.name} to be friends.`);
    if (this.cb.menu && this.cb.menu.open) this.cb.menu.refresh();
  }
  heardFriend(m) {
    const p = this.person(okId(m.from));
    if (!p) return;
    if (m.k === 'yes') { if (this.asking && this.asking.has(p.id)) { this.asking.delete(p.id); this.keepFriend(p); this.line(`You and ${p.name} are friends now.`); } }
    else if (m.k === 'ask') {
      if (this.isFriend(p.id)) { this.befriendBack(p); return; }
      if (this.asking && this.asking.has(p.id)) { this.asking.delete(p.id); this.keepFriend(p); this.befriendBack(p); this.line(`You and ${p.name} are friends now.`); return; }
      (this.askedBy || (this.askedBy = new Set())).add(p.id);
      this.line(`${p.name} wants to be friends. Say yes in the Party page (the slash menu).`);
    }
    if (this.cb.menu && this.cb.menu.open) this.cb.menu.refresh();
  }
  befriendBack(p) { if (this.host) this.route({ t: 'fr', k: 'yes', from: this.id }, { to: p.id }); else if (this.room) this.room.send({ t: 'fr', to: p.id, k: 'yes' }); }
  keepFriend(p) {
    const sd = seedOfId(p.id);
    if (!sd) return;
    const L = this.friends().filter((f) => f.s !== sd);
    L.unshift({ s: sd, name: p.name, at: Date.now() });
    write('slashed.friends', L.slice(0, 200));
    this.frSet = null;
    this.note(`${p.name} and ${this.person(this.id) ? this.person(this.id).name : 'you'} became friends`);
  }
  unfriend(sd) { write('slashed.friends', this.friends().filter((f) => f.s !== sd)); this.frSet = null; }
  /** Whether someone has asked you to be friends and waits. */
  asked(id) { return !!(this.askedBy && this.askedBy.has(id)); }
  pending(id) { return !!(this.asking && this.asking.has(id)); }

  // ---------------------------------------------------------------- the party's log, kept by everyone in it

  /** Something happened in the party worth keeping (a goal, a game, who came): everyone hears it and keeps it. */
  note(text) {
    text = words(text);
    if (!this.on || !text) return;
    if (!this.host) { if (this.room) this.room.send({ t: 'lg', text }); return; }
    const e = { t: Date.now(), x: text };
    const L = this.log || (this.log = []);
    L.push(e);
    if (L.length > 120) L.splice(0, L.length - 120);
    this.logged(e);
    if (this.room) this.room.send({ t: 'lg', e });
  }

  /** A line of the log reached this device: kept with the party's record, on this device. */
  logged(e) {
    if (!e || typeof e !== 'object' || !this.s || !this.s.name) return;
    const x = words(e.x), t = Number(e.t) || Date.now();
    if (!x) return;
    const list = this.history();
    let r = list.find((q) => q.name === this.s.name);
    if (!r) { r = { name: this.s.name, from: t, to: t, people: [], log: [] }; list.unshift(r); }
    r.to = Math.max(r.to || 0, t);
    r.people = [...new Set([...(r.people || []), ...this.s.people.filter((p) => !p.bot).map((p) => (p.id === this.id ? 'You' : p.name))])].slice(0, 40);
    if (!(r.log || []).some((q) => q.t === t && q.x === x)) (r.log = r.log || []).push({ t, x });
    r.log.sort((a, b) => a.t - b.t);
    if (r.log.length > 120) r.log.splice(0, r.log.length - 120);
    list.sort((a, b) => (b.to || 0) - (a.to || 0));
    write(LOGS, list.slice(0, 24));
  }

  /** The parties this device has been in, newest first: [{ name, from, to, people, log }]. */
  history() {
    // (Until now these sat under the key the table keeps its finished games in, and each write dropped the other's.
    // What is still there from before is read once more from the old key; nothing is written to it from here.)
    let L = read(LOGS, null);
    if (!Array.isArray(L)) L = read('slashed.parties', []);
    return Array.isArray(L) ? L.filter((r) => r && typeof r === 'object' && okName(r.name) && Array.isArray(r.log)) : [];
  }

  // ---------------------------------------------------------------- hands (cursors.js): to whoever looks at the same thing

  sendHand(m) {
    if (!this.on) return;
    if (this.host) this.handFrom(m, this.id); else if (this.room) this.room.send({ t: 'cu', m });
  }
  /** Host: a pointer moved or tapped; to the others where its owner is (the overview counts: '' ). */
  handFrom(m, from) {
    const p = this.person(from);
    if (!p || !this.s) return;
    const msg = { t: 'cu', w: p.w || '', m, from };
    for (const q of this.s.people) {
      if (q.bot || q.id === from || q.w !== p.w) continue;
      if (q.id === this.id) this.hearHand(msg);
      else if (this.room) { if (m.t === 'cur') this.queue(q.id, msg); else this.room.to(q.id, msg); }
    }
  }
  hearHand(m) { if (this.cursors && m && m.m && typeof m.m === 'object') this.cursors.hear(m.m, okId(m.from)); }

  /** More ears for a world's messages (the court at a stop listens on the ride's). */
  listen(w, fn) { (this.ears || (this.ears = [])).push({ w, fn }); }

  /** A world's own message to the others in it (or to one of them). */
  send(w, m, to = null) {
    if (!this.on || !this.room) return;
    if (this.host) this.route({ t: 'w', w, m, from: this.id }, to ? { to } : { w, except: this.id });
    else this.room.send(to ? { t: 'w', w, m, to } : { t: 'w', w, m });
  }

  /** A room-shaped channel of world `w`, for a world written for a room of its own (party.js): host = its driver. */
  port(w, cb, hello = () => ({ player: this.mine() })) {
    const T = this;
    const P = {
      name: '', closed: false, isHost: T.drives(w),
      send(msg) { if (!P.closed) T.send(w, { t: 'pt', m: msg }); },
      to(id, msg) { if (!P.closed) T.send(w, { t: 'pt', m: msg }, id); },
      close() { P.closed = true; if (T.ports[w] === P) delete T.ports[w]; },
      hear(m, from) {
        if (P.closed || !m || typeof m !== 'object') return;
        if (m.t === 'pt') { const msg = m.m && typeof m.m === 'object' ? m.m : null; if (!msg) return; if (P.isHost && msg.t === 'hello') { cb.joined && cb.joined(from, msg); return; } cb.message && cb.message(msg, from); return; }
        if (m.t === 'pt-host' && !P.isHost) P.hello();         // a new driver: say hello to it
      },
      hello() { if (!P.isHost && T.driver(w)) T.send(w, { t: 'pt', m: { t: 'hello', ...hello() } }, T.driver(w)); },
    };
    this.ports = this.ports || {};
    this.ports[w] = P;
    P.name = this.s ? this.s.name : '';
    if (P.isHost) this.send(w, { t: 'pt-host' }); else P.hello();
    return P;
  }

  // ---------------------------------------------------------------- talking

  say(text) {
    text = words(text);
    if (!this.on || !text) return;
    const me = this.person(this.id) || { name: 'You', ink: 0, id: this.id };
    this.heardSay(me, text, true);
    if (this.host) this.route({ t: 'say', from: this.id, text }, { except: this.id });
    else if (this.room) this.room.send({ t: 'say', text });
    this.botsAnswer('say');
  }

  emo(e) {
    if (!this.on || !FACES.has(e)) return;
    const t = performance.now();
    if (t - (this.emoT || 0) < 80) return;
    this.emoT = t;
    const me = this.person(this.id) || { name: 'You', ink: 0, id: this.id };
    this.heardEmo(me, e, true);
    if (this.host) this.route({ t: 'emo', from: this.id, e }, { except: this.id });
    else if (this.room) this.room.send({ t: 'emo', e });
    if (Math.random() < 0.5) this.botsAnswer('emo', e);
  }

  heardSay(p, text, mine = false) {
    const A = this.worlds[this.w];
    if (A && A.said && p.w === this.w) A.said(p, text, mine);       // (the world shows it its own way too: a bubble, a nudge)
    this.line(text, p, { mine });
    snd(mine ? 'send' : 'get', mine ? {} : { level: 0.5 });
  }

  heardEmo(p, e, mine = false) {
    const A = this.worlds[this.w];
    snd('pop', mine ? {} : { level: 0.4 });
    if (A && A.emo && p.w === this.w && A.emo(p, e, mine)) return;   // the world has a place for it (a disc at the table)
    const x = innerWidth - 40, y = innerHeight - (this.floor || 0) - 90;
    this.fx.react(e, { name: mine ? '' : p.name.split(' ')[0], x, y, top: innerHeight * 0.4, mine });
  }

  /** Your name changed (the menu): everyone hears it. */
  renamed() {
    if (!this.on) return;
    const n = tidy(myName());
    if (!n) return;
    const me = this.person(this.id);
    if (this.host) { if (me) { me.name = n; this.dirty(); } }
    else this.tell(true);
  }

  // ---------------------------------------------------------------- moving between worlds

  /** Where this device is now (main.js says), and where in it; the host hears when either changes. */
  poll() {
    const w = okW(this.cb.where());
    const at = this.cb.at ? this.cb.at(w) : -1;
    if (w === this.w && at === this.at) return;
    const moved = w !== this.w;
    this.w = w; this.at = at;
    if (moved) this.closeGameIfAway();
    this.tell();
    if (moved && this.on) { if (this.cb.need) this.cb.need(w); for (const k of WORLDS) { const A = this.worlds[k]; if (A && A.change) A.change(); } }
  }

  tell(name = false) {
    if (!this.on) return;
    // (Said before the clock has looked where this device is, as a name typed while the page is still booting: it
    // says where it is now, not "nowhere", or the table would take it for gone.)
    if (!this.w) this.w = okW(this.cb.where());
    const at = this.at >= 0 ? { i: this.at } : null;
    if (this.host) {
      const me = this.person(this.id);
      if (!me) return;
      me.w = this.w; me.at = at;
      this.follow();
      this.dirty();
    } else if (this.room) this.room.send({ t: 'me', w: this.w, at, name: name ? tidy(myName()) : undefined });
  }

  /** Go somewhere alone (nobody else moves). `near`: someone to be beside there. */
  async go(w, opts = {}) {
    w = okW(w);
    if (!w || this.moving) return;
    if (w === this.cb.where()) { if (opts.near) this.near(opts.near); return; }
    this.moving = true;
    try { await this.cb.travel(w, opts); } catch (err) { console.warn('[slashed] could not go:', err); }
    this.moving = false;
    this.poll();
    if (opts.near) setTimeout(() => this.near(opts.near), 400);
  }

  /** To someone: their world, and beside them in it. */
  toPerson(id) {
    const p = this.person(id);
    if (!p || p.id === this.id || !p.w) return;
    this.go(p.w, { near: id });
  }

  near(id) {
    const p = this.person(id), A = p && this.worlds[p.w];
    if (p && p.w === 'reel') { const st = this.cb.story; if (st && p.at && p.at.i >= 0 && p.at.i !== st.i) { this.rlGo = true; st.go(p.at.i); this.rlGo = false; } return; }
    if (A && A.near) A.near(p);
  }

  /**
   * Go somewhere (a world, or 'hub': the overview). The owner takes everyone: they see who is taking them where, and
   * have three seconds to stay. Anyone else goes alone, and follows the owner's next move.
   */
  together(w) {
    w = okTo(w);
    if (!w) return undefined;
    if (!this.on || !this.host || this.humans().filter((p) => this.mate(p.id)).length < 2) {
      // (Only bots here: they simply come along, those not told to stay.)
      if (this.on && this.host) { this.s.lead = this.id; this.dirty(); }
      return this.goPlace(w);
    }
    this.tripFrom({ to: w }, this.id);
    return undefined;
  }

  /** To a place, the overview included, as this device's own move: nobody else is taken (main.js `followTo`). */
  async goPlace(to) {
    to = okTo(to);
    if (!to) return;
    if (this.moving) { this.nextTo = to; return; }   // (still on the way: on to there once arrived)
    if (!this.cb.follow) { if (to !== 'hub') this.go(to); else if (this.cb.home) this.cb.home(); return; }
    this.moving = true;
    try { await this.cb.follow(to); } catch (err) { console.warn('[slashed] could not go:', err); }
    this.moving = false;
    this.poll();
    const next = this.nextTo;
    this.nextTo = null;
    if (next && next !== this.spot()) this.goPlace(next);
  }

  /** Where this device is: 'hub' | 'reel' | 'ride' | 'sky' | 'table', '' on the opening (main.js `placeNow`). */
  spot() { return this.cb.place ? this.cb.place() : this.w; }

  /**
   * Owner: wherever this device has gone, by any door (a world's own way out, the overview, the row), everyone else
   * follows (a trip, as if proposed from the row). `ledTo` is where the party was last sent; while a move is under
   * way the next waits for it, so a second move made quickly still takes everyone.
   */
  led() {
    const sp = this.spot();
    if (this.moving) return;
    // (Seen twice running, half a second apart: a place only passed through on the way to another is not a move.)
    if (sp !== this.spotSeen) { this.spotSeen = sp; return; }
    if (!this.on || !this.host || !this.s) { this.ledTo = sp; return; }
    if (!sp || sp === this.ledTo) return;
    if (this.s.trip || (this.s.tour && this.s.tour.ph !== 'done')) return;
    this.ledTo = sp;
    if (this.humans().filter((p) => this.mate(p.id)).length < 2) return;
    this.tripFrom({ to: sp }, this.id);
  }

  /** Host: someone proposed a move (or took it back). */
  tripFrom(m, from, tour = false) {
    const S = this.s;
    if (!S) return;
    if (m.cancel) {
      if (S.trip && (S.trip.by === from || from === this.id)) { S.trip = null; this.dirty(); if (from === this.id) this.ledTo = this.spot(); }
      return;
    }
    const to = okTo(m.to);
    if (!to) return;
    // (The owner leads: a move proposed by anyone else, from a page of before, takes nobody. A bot told to lead may.)
    if (!tour && from !== this.id && !(this.person(from) || {}).bot) return;
    this.ledTo = to;                               // (where the party is going: the owner arriving there is no new move)
    S.trip = { id: rand(6), by: tour ? '' : from, to, tour, g: tour ? '' : this.group(from) };
    if (!tour && !(this.person(from) || {}).bot) S.lead = from;
    { const by = this.person(from); if (by && !tour) this.note(`${by.name} took ${S.trip.g ? 'their group' : 'everyone'} to ${toName(to)}`); }
    this.dirty();
    const id = S.trip.id;
    clearTimeout(this.tripT);
    this.tripT = setTimeout(() => { if (this.s && this.s.trip && this.s.trip.id === id) { this.s.trip = null; this.dirty(); } }, (RING + 2.5) * 1000);
  }

  /** A move proposed: the line, the ring, and three seconds (each device keeps its own). */
  seeTrip() {
    const T = this.s && this.s.trip;
    if (!T) {
      // Gone from the host's state: taken back (before its time), or let go after its time. A phone whose frames
      // stalled (a heavy scene, a hitch) may not have gone yet: past its time it is a move that stands, so go now.
      if (this.trip && !this.trip.going) { if (performance.now() >= this.trip.end - 120) this.tripDue(); else { this.trip = null; this.showTrip(); } }
      return;
    }
    if ((this.trip && this.trip.id === T.id) || this.tripSeen === T.id) return;   // (a move already taken or stayed out of)
    if (T.to === this.spot()) return;                                  // already there (the owner, who went first)
    if (!T.tour && (T.g || '') !== this.group()) return;              // another group's move
    const by = this.person(T.by);
    // (on the wall clock, as the ring is: a slow frame rate must not make the move outlast the host's patience)
    this.trip = { id: T.id, to: T.to, end: performance.now() + RING * 1000, mine: T.by === this.id, going: false };
    this.$.tripT.innerHTML = `${T.tour ? '<b>Tour</b>' : by ? `<b style="--c:${inkCss(by.ink)}">${esc(T.by === this.id ? 'You' : by.name)}</b>` : ''} <i>${ic('arrow-right', { w: 'regular' })}</i> ${esc(toName(T.to))}`;
    this.$.stay.textContent = this.trip.mine ? 'Cancel' : 'Stay';
    this.showTrip();
    // On its own clock too, not only the frame loop's: slow frames must not hold the move past the host's patience.
    clearTimeout(this.tripGoT);
    this.tripGoT = setTimeout(() => this.tripDue(), RING * 1000 + 20);
  }

  /** The move's three seconds are up (and nobody stayed): go. */
  tripDue() {
    const T = this.trip;
    if (!T || T.going || !this.on) return;
    T.going = true; this.tripSeen = T.id;
    this.trip = null; this.showTrip();
    this.goPlace(T.to);
  }

  showTrip() {
    const el = this.$.trip, on = !!this.trip;
    if (on) { el.hidden = false; el.classList.remove('run'); void el.offsetWidth; el.classList.add('on', 'run'); }
    else { el.classList.remove('on'); clearTimeout(this.tripHide); this.tripHide = setTimeout(() => { if (!this.trip) el.hidden = true; }, 320); }
  }

  stay() {
    const T = this.trip;
    if (!T) return;
    if (T.mine) { if (this.host) this.tripFrom({ cancel: 1 }, this.id); else if (this.room) this.room.send({ t: 'trip', cancel: T.id }); }
    else this.line('You stayed.');
    if (this.host) this.ledTo = this.spot();       // (the owner stayed: where it is, is where it leads from)
    this.tripSeen = T.id;
    this.trip = null;
    this.showTrip();
  }

  // ---------------------------------------------------------------- the reel, watched together

  /** Driver: where the reel is, twice a second. Everyone else: eased to it, unless they have just moved it themselves. */
  reel(dt) {
    const st = this.cb.story;
    if (!st || this.w !== 'reel' || !st.active) return;
    // (a chapter changed by a hand, not by the reel running on: for a while it is theirs, and nobody else's leads it)
    if (st.i !== this.rlI) { if (!this.rlGo && this.rlI !== -1 && this.now - this.rlHand < 1.5) this.rlNav = this.now; this.rlI = st.i; }
    // (and so is the reel scrubbed along its line, story.js `scrubT`: within a chapter too, and however long the drag)
    if (performance.now() - (st.scrubT || -1e9) < 500) this.rlNav = this.now;
    const others = this.here('reel').some((p) => !p.bot && p.id !== this.id);
    if (!others) return;
    if (this.drives('reel')) {
      this.rlSend -= dt;
      if (this.rlSend > 0) return;
      this.rlSend = 0.5;
      this.send('reel', { t: 'rl', i: st.i, e: Math.round(st.elapsed * 100) / 100 });
      return;
    }
    const R = this.rl;
    if (R.i < 0 || this.now - R.t > 4 || this.now - this.rlNav < 15) return;
    if (st.i !== R.i) {
      if (R.i < st.count + 1) { this.rlGo = true; try { st.go(R.i); } finally { this.rlGo = false; } this.rlI = st.i; }
      return;
    }
    if (st.paused || st.reading || st.overlay || st.diving || st.hold > 0 || st.touch > 0) return;
    const d = R.e + (this.now - R.t) - st.elapsed;
    if (Math.abs(d) > 6) st.elapsed += d;                           // far out (a slow phone): there at once
    else st.elapsed += Math.max(-1, Math.min(1, d)) * 0.3 * dt;     // close: a little faster or slower until level
  }

  heardReel(m, from) {
    if (from !== this.driver('reel')) return;
    if (m.k === 'tap') {
      // (What the leader tapped, tapped here too, and a ring in their ink where it is on this screen.)
      const S = this.cb.stage && this.cb.stage(), a = Array.isArray(m.p) ? m.p.map(Number) : null;
      if (!S || !a || a.length !== 3 || !a.every(Number.isFinite) || this.w !== 'reel' || !this.sees(from)) return;
      const o = S.project(a[0], a[1], a[2], {}), r = S.canvas.getBoundingClientRect();
      if (o.behind) return;
      const x = r.left + o.x, y = r.top + o.y;
      S.mirrorTap = true;
      try { S.tapAt(x, y); } finally { S.mirrorTap = false; }
      const by = this.person(from);
      if (this.cursors && by) this.cursors.ring(x, y, by.ink);
      return;
    }
    this.rl.i = int(m.i, -1, 99); this.rl.e = Math.max(0, Math.min(600, Number(m.e) || 0)); this.rl.t = this.now; this.rl.by = from;
  }

  // ---------------------------------------------------------------- the tour

  /** Anyone: the tour, from the table (everyone goes through every leg together). */
  startTour() {
    if (!this.on) this.start();
    if (this.host) this.tourFrom({ k: 'start' }, this.id);
    else if (this.room) this.room.send({ t: 'tour', k: 'start' });
  }

  stopTour() {
    if (!this.on) return;
    if (this.host) this.tourFrom({ k: 'stop' }, this.id);
    else if (this.room) this.room.send({ t: 'tour', k: 'stop' });
  }

  /** Host: the tour's own messages. */
  tourFrom(m, from) {
    const S = this.s;
    if (!S) return;
    // (The owner leads: only the owner starts or ends a tour, which takes everyone from world to world.)
    if ((m.k === 'start' || m.k === 'stop') && from !== this.id) return;
    if (m.k === 'start') {
      if (S.tour && S.tour.ph !== 'done') return;
      const pts = {};
      for (const p of S.people) pts[p.id] = 0;
      S.tour = { id: rand(6), leg: 0, ph: 'move', pts, got: {}, seed: rand(6), in: [] };
      this.legMove();
      return;
    }
    if (!S.tour) return;
    const U = S.tour;
    if (m.k === 'stop') { S.tour = null; clearTimeout(this.legT); this.dirty(); return; }
    if (int(m.leg, 0, 9) !== U.leg || U.ph !== 'play') return;
    if (m.k === 'quiz' && from === this.driver('table') && m.scores && typeof m.scores === 'object') {
      for (const p of S.people) if (m.scores[p.id] != null) U.got[p.id] = int(m.scores[p.id], 0, 1e6);
      return this.legDone();
    }
    if (m.k === 'res' && U.in.includes(from)) {
      U.got[from] = int(m.score, -1e6, 1e6);
      // (the device that played the bots says how they did)
      if (m.bots && typeof m.bots === 'object' && from === this.driver(LEGS[U.leg].w)) for (const p of S.people) if (p.bot && m.bots[p.id] != null) U.got[p.id] = int(m.bots[p.id], -1e6, 1e6);
      this.dirty();
      if (U.in.every((id) => U.got[id] != null || !this.person(id))) this.legDone();
    }
  }

  /** Host: everyone to this leg's world (the line and the ring; anyone can stay), then it begins. */
  legMove() {
    const S = this.s, U = S.tour, L = LEGS[U.leg];
    U.ph = 'move'; U.got = {}; U.in = [];
    S.lead = this.id;
    for (const p of S.people) if (p.bot) { p.w = L.w; p.at = null; }
    if (this.humans().length > 1 || this.w !== L.w) this.tripFrom({ to: L.w }, this.id, true);
    else this.dirty();
    clearTimeout(this.legT);
    this.legT = setTimeout(() => this.legPlay(), (RING + 2.6) * 1000);
  }

  legPlay() {
    const S = this.s;
    if (!S || !S.tour) return;
    const U = S.tour, L = LEGS[U.leg];
    U.ph = 'play';
    U.in = this.here(L.w).filter((p) => !p.bot).map((p) => p.id);
    this.dirty();
    clearTimeout(this.legT);
    if (L.k === 'final') { this.legT = setTimeout(() => { if (this.s && this.s.tour === U) { U.ph = 'done'; this.dirty(); } }, 12000); return; }
    this.legT = setTimeout(() => this.legDone(), (L.k === 'quiz' ? 240 : LEG_MAX) * 1000);
  }

  /** Host: a leg is over. Points by place (the bots' results made up here), then on to the next. */
  legDone() {
    const S = this.s;
    if (!S || !S.tour || S.tour.ph !== 'play') return;
    const U = S.tour, L = LEGS[U.leg];
    clearTimeout(this.legT);
    for (const p of S.people) if (p.bot && U.got[p.id] == null && (L.k !== 'quiz')) U.got[p.id] = Math.round(unit(`${U.seed}:${U.leg}:${p.id}`) * (L.k === 'race' ? 8 : 90));
    const ranked = Object.keys(U.got).filter((id) => this.person(id)).sort((a, b) => U.got[b] - U.got[a]);
    let place = 0;
    ranked.forEach((id, r) => {
      if (r > 0 && U.got[id] < U.got[ranked[r - 1]]) place = r;
      U.pts[id] = (U.pts[id] || 0) + RANK[Math.min(place, RANK.length - 1)];
    });
    U.leg = Math.min(LEGS.length - 1, U.leg + 1);
    this.legMove();
  }

  /** Every device: what the tour asks of it now (start this leg's game here, show the running line). */
  seeTour() {
    const U = this.s && this.s.tour;
    if (!U) { this.$.tour.hidden = true; this.tourSaid = ''; return; }
    const L = LEGS[U.leg], me = U.pts[this.id] || 0;
    // The one quiet line, while the tour runs (the podium says the rest; the menu keeps the points after).
    const text = L.k === 'final' ? '' : `Tour ${U.leg + 1}/${LEGS.length} · ${L.name} · ${num(me)}`;
    if (text !== this.tourSaid) { this.tourSaid = text; this.$.tour.textContent = text; this.$.tour.hidden = !text; }
    const key = `${U.id}:${U.leg}`;
    // (the podium is for whoever is at the table while it stands, or comes to it after)
    const podium = L.k === 'final' && U.ph !== 'move';
    if (this.leg.id !== key && this.w === L.w && (podium || (U.ph === 'play' && U.in.includes(this.id)))) {
      this.leg = { id: key, k: L.k };
      // Everyone in the leg, the bots in its world too (the world's driver plays them); a stop game is about the stop
      // the ride's driver stands at, as everyone heard it in this same state.
      const bots = this.here(L.w).filter((p) => p.bot).map((p) => p.id), d = this.person(this.driver(L.w));
      if (L.k === 'race' || L.k === 'stop') this.runGame(L.k, { tour: U, players: [...U.in, ...bots], seed: `${U.seed}:${U.leg}`, stop: d && d.at ? d.at.i : -1 });
      else { const A = this.worlds[L.w]; if (A && A.tour) A.tour(L.k, U); }
    }
  }

  /** Points so far: [{ id, name, ink, pts, you }], most first. */
  totals() {
    const U = this.s && this.s.tour;
    if (!U) return [];
    return this.s.people.map((p) => ({ id: p.id, name: p.name, ink: p.ink, pts: U.pts[p.id] || 0, you: p.id === this.id, bot: p.bot, yr: p.yr })).sort((a, b) => b.pts - a.pts);
  }

  /** The table's quiz is over: its driver says how everyone did. */
  quizDone(scores) {
    const U = this.s && this.s.tour;
    if (!U || U.ph !== 'play' || LEGS[U.leg].k !== 'quiz' || !this.drives('table')) return;
    const m = { t: 'tour', k: 'quiz', leg: U.leg, scores };
    if (this.host) this.tourFrom(m, this.id); else if (this.room) this.room.send(m);
  }

  // ---------------------------------------------------------------- a game in a world (a tour leg, or anyone's)

  /** Start this world's game for whoever is in it (outside the tour). */
  playHere() {
    const k = this.w === 'sky' ? 'race' : this.w === 'ride' ? 'stop' : '';
    if (!this.on || !k || this.game) return;
    const players = this.crew(this.w).map((p) => p.id);
    const id = rand(6), at = this.cb.at ? this.cb.at(this.w) : -1;
    const m = { t: 'gm', k: 'go', id, kind: k, seed: id, players, stop: at };
    this.send(this.w, m);
    this.heardGame(m, this.id);
  }

  heardGame(m, from) {
    if (m.k === 'go') {
      const kind = m.kind === 'race' || m.kind === 'stop' ? m.kind : '';
      const players = (Array.isArray(m.players) ? m.players : []).map(okId).filter(Boolean).slice(0, MAX);
      if (!kind || !players.length || (this.game && this.game.id === m.id)) return;
      if (!players.includes(this.id) && !this.mate(from)) return;          // another group's game
      const A = this.worlds[this.w];
      // Not among the players (here after it began): watch (the ride's stop game, and the race, which catches up
      // from its host's `state`).
      const watch = !players.includes(this.id);
      if (watch && kind === 'stop' && !(A && A.play)) return;
      if (this.game && !watch) this.stopGame(); else if (this.game) return;
      this.runGame(kind, { players, seed: okId(m.seed) || 'x', id: okId(m.id) || 'x', stop: int(m.stop, -1, 99), watch, host: okId(m.host) || from });
      return;
    }
    const G = this.game;
    if (!G || m.id !== G.id) return;
    const msg = m.m && typeof m.m === 'object' ? m.m : {};
    if (G.ctl && G.ctl.hear) G.ctl.hear(msg, from);
    else if (!G.ctl && G.q.length < 40) G.q.push([msg, from, performance.now()]);   // (heard before the game had loaded)
  }

  /**
   * A game here: `players` ids (bots among them are played by `host`'s device, the world's driver); `watch`: this
   * device only watches (it came after it began). The ride's stop game is the ride's own (duo.js `play`, duogames.js);
   * the race is race.js's, told which device is its host (the one that flies the bots and says how it ended).
   */
  async runGame(kind, { tour = null, players = [], seed = 'x', id = null, stop = -1, watch = false, host = null } = {}) {
    this.stopGame();
    const gid = id || (tour ? `${tour.id}-${tour.leg}` : rand(6));
    const w = this.w, lead = host || this.driver(w);
    const G = this.game = { id: gid, kind, tour: tour ? tour.leg : -1, ctl: null, w, q: [], host: lead === this.id, seen: new Set(this.here(w).map((p) => p.id)), go: { t: 'gm', k: 'go', id: gid, kind, seed, players, stop, host: lead } };
    const list = players.map((pid) => this.person(pid)).filter(Boolean).map((p) => ({ id: p.id, name: p.name, ink: INKS[p.ink], me: p.id === this.id, bot: p.bot }));
    if (watch) { const me = this.person(this.id); if (me) list.push({ id: me.id, name: me.name, ink: INKS[me.ink], me: true, spect: true }); }
    const send = (msg) => this.send(G.w, { t: 'gm', id: gid, m: msg });
    const end = (scores, off) => this.gameOver(G, scores, off);
    const A = this.worlds[w];
    let ctl = null;
    if (kind === 'stop' && A && A.play) ctl = await A.play({ id: gid, seed, players: list, host: G.host, stop, send, end });
    else {
      const play = (REAL[kind] && (await REAL[kind]())) || (kind === 'race' ? stubRace : stubStop);
      // The race needs a plane up: someone just arrived in the sky may still be taking off (a few seconds at most).
      if (kind === 'race') for (let k = 0; k < 40 && this.game === G && !this.planeUp(); k++) await new Promise((r) => setTimeout(r, 200));
      if (this.game !== G) return;
      this.$.game.hidden = false;
      ctl = play({
        root: this.$.game, kind, id: gid, seed, players: list, host: G.host, reduced: this.reduced, sfx: this.cb.sfx || null,
        flight: this.cb.flight ? this.cb.flight() : null, stage: this.cb.stage ? this.cb.stage() : null, tour: !!tour,
        send, end,
      }) || null;
    }
    if (this.game !== G) { if (ctl && ctl.abort) ctl.abort(); return; }
    if (!ctl) { this.game = null; return; }
    G.ctl = ctl;
    // What was heard while it loaded; a race's clock (someone arriving mid-race) moved on meanwhile.
    const now = performance.now();
    for (const [msg, from, at] of G.q) ctl.hear(msg.k === 'state' && Number.isFinite(msg.t) ? { ...msg, t: msg.t + (now - at) / 1000 } : msg, from);
    G.q.length = 0;
  }

  /** Whether this device's plane is up (the race flies in it). */
  planeUp() {
    const f = this.cb.flight ? this.cb.flight() : null, c = f && (f.hud ? f : f.ctl);
    return !!(c && c.on);
  }

  /** The game's host: someone came into its world while it runs. They are told about it, and watch. */
  gameSeen() {
    const G = this.game;
    if (!G || !G.host || !G.ctl) return;
    for (const p of this.here(G.w)) {
      if (p.bot || G.seen.has(p.id)) continue;
      G.seen.add(p.id);
      this.send(G.w, G.go, p.id);
      if (G.ctl.state) this.send(G.w, { t: 'gm', id: G.id, m: G.ctl.state() }, p.id);
    }
  }

  gameOver(G, scores, off = false) {
    if (this.game !== G) return;
    const S = scores && typeof scores === 'object' && !Array.isArray(scores) ? scores : null;
    const mine = typeof scores === 'number' ? scores : S ? Number(S[this.id]) : Array.isArray(scores) ? Number((scores.find((x) => x && x.id === this.id) || {}).score) : 0;
    const U = this.s && this.s.tour;
    if (U && G.tour === U.leg && U.ph === 'play') {
      const m = { t: 'tour', k: 'res', leg: U.leg, score: Number.isFinite(mine) && !off ? mine : 0 };
      // The bots' results, from the device that played them.
      if (G.host && S) { const b = {}; for (const p of this.s.people) if (p.bot && S[p.id] != null) b[p.id] = Number(S[p.id]) || 0; m.bots = b; }
      if (this.host) this.tourFrom(m, this.id); else if (this.room) this.room.send(m);
    }
    setTimeout(() => { if (this.game === G) this.stopGame(); }, 2600);
  }

  stopGame() {
    const G = this.game;
    this.game = null;
    // (out of a game still going: the others hear you left it)
    if (G && G.ctl) try { (G.ctl.quit || G.ctl.abort).call(G.ctl); } catch (_) { /* gone */ }
    this.$.game.hidden = true;
    this.$.game.textContent = '';
  }

  closeGameIfAway() { if (this.game && this.game.w !== this.w) this.stopGame(); }

  // ---------------------------------------------------------------- the menu's Party section

  /**
   * The Party section for the head of a world's menu (menu.js `party`): who is here and where (a tap on someone goes
   * to them; on a bot, opens its page), and a row of small words: talking, Invite, this world's game, the tour, a bot.
   * Going somewhere together is the menu's own row of places, at its foot (main.js `placed`), and so is leaving.
   */
  section() {
    const sync = this.coarse;
    const S = this.s, me = this.id, U = S.tour;
    const people = S.people.slice().sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.n - b.n)).map((p) => ({
      id: p.id, name: p.id === me ? 'You' : p.name, ink: inkCss(p.ink), you: p.id === me, bot: p.bot, lead: p.id === S.lead,
      where: p.bot ? this.botLine(p) : this.whereOf(p), pts: U ? num(U.pts[p.id] || 0) : '',
      fn: !p.bot && p.id !== me && p.w ? () => this.toPerson(p.id) : null,
      open: p.bot ? () => this.botPage(p.id) : null,
      x: p.bot ? () => this.dropBot(p.id) : p.id !== me && p.id !== S.host ? () => this.kick(p.id) : null,
    }));
    const n = S.people.filter((p) => p.id !== me).length;
    // Three words under the people, no more: bring someone in, talk, and the rest (bots, groups, everyone at once,
    // leaving) on the party's own page in the panel.
    // One line, always (menu.css, menu.js `fit`): Invite, Chat, the one thing to play here, More. Nothing wraps under
    // it; what does not fit on the line is on the party's page (More).
    const acts = [
      { label: 'Invite', sync: true, fn: () => this.invite() },
      { label: 'Chat', sync, fn: () => this.openBar() },
    ];
    const game = this.w === 'sky' ? 'Race the rings' : this.w === 'ride' ? 'Play this stop' : '';
    // (The owner leads: only the owner starts or ends a tour, which takes everyone from world to world.)
    if (U && U.ph !== 'done') { if (this.host) acts.push({ label: 'End the tour', fn: () => this.stopTour() }); }
    else if (game && !U && !this.game) acts.push({ label: game, fn: () => this.playHere() });
    else if (!U && this.w === 'table' && (this.host || !this.on)) acts.push({ label: 'Play the tour', fn: () => this.startTour() });
    acts.push({ label: 'More', stay: true, fn: () => this.panel && this.panel.page() });
    // Flying together is asked for where it can happen (the reel, with someone else here), on a line of its own
    // under the words (`row: 2`), also one line.
    if (n > 0 && this.w === 'reel') {
      const sp = !!(this.cb.spatialOn && this.cb.spatialOn());
      if (sp) acts.push({ label: 'Everyone out of Spatial', row: 2, fn: () => this.allSpatial(false) });
      else {
        acts.push({ label: 'Fly in one plane', row: 2, fn: () => this.allSpatial(true, true) });
        acts.push({ label: 'A plane each', row: 2, fn: () => this.allSpatial(true, false) });
      }
    }
    const mine = this.person(me), inks = { kicker: 'Your slash', items: INKS.map((c, k) => ({ ink: c.join(','), on: !!mine && mine.ink === k, fn: () => this.setInk(k) })) };
    const note = U ? (U.ph === 'done' ? 'Tour over' : `Tour ${U.leg + 1}/${LEGS.length} · ${LEGS[U.leg].name}`) : `${n + 1} here`;
    // What your card wears (wearmenu.js draws it): this device's own choice, in your ink, and what a pick does.
    const wear = { kicker: 'Your card', ink: inkCss(mine ? mine.ink : 0), wear: myWear(seed()), set: (w) => this.setWear(w) };
    return { kicker: 'Party', note, people, acts, inks, wear };
  }

  /** What the whole party can be sent to do from here (the party page): `[{ label, fn }]`. */
  everyone() {
    const S = this.s;
    if (!S) return [];
    const n = S.people.filter((p) => p.id !== this.id).length, out = [];
    if (n > 0 && this.host && this.w !== 'ride') out.push({ label: 'Everyone to Story', fn: () => this.together('ride') });   // (the owner leads)
    return out;
  }

  /** Room at the table for one more (a bot)? */
  roomFor() { return !!this.s && this.s.people.length < MAX; }

  whereOf(p) {
    if (!p.w) return 'On the overview';
    const i = p.at ? p.at.i : -1;
    if (p.w === 'ride' && i >= 0) return `${WORLD.ride.at} · stop ${i + 1}`;
    if (p.w === 'reel' && i >= 0) { const st = this.cb.story, c = st && st.list && st.list[i]; return c && c.kicker ? `${WORLD.reel.at} · ${c.kicker}` : WORLD.reel.at; }
    return WORLD[p.w].at;
  }

  /** What a bot is doing, in a few words: who it follows (or that it stays), and where it is. */
  botLine(p) {
    const f = p.st ? null : this.person(p.f) || this.person(this.s.lead);
    const what = p.st ? 'Staying' : f ? (f.id === this.id ? 'Following you' : `Following ${f.name}`) : '';
    const at = p.w ? WORLD[p.w].label : 'Overview';
    return what ? `${what} · ${at}` : at;
  }

  /** How many of the party are in world `w` ('' : on the overview). */
  count(w) { return this.s ? this.s.people.filter((p) => p.w === w).length : 0; }
  /** Whether anyone else (a person, not a bot) is in the party: a move is then proposed, not simply made. */
  get company() { return this.on && this.humans().length > 1; }

  /**
   * A view's menu with the party in it: in one, the Party section at its head; and always (unless someone's own year
   * is on screen) who else is on Wrapped now, with Join and Bring, and a bot to try a party with.
   */
  wrap(model) {
    if (!model || this.off) return model;        // (`off`: someone's own year is on screen, main.js; nothing of it leaves the device)
    const people = this.peopleModel(), friends = this.friendsModel();
    if (!this.on || !this.s) return { ...model, actions: [...(model.actions || []), { label: 'Party', hint: 'Share a link that brings people here', sync: true, fn: () => { this.start(); this.invite(); } }], friends, people };
    return { ...model, party: this.section(), friends, people };
  }

  /**
   * Your friends (met.js: everyone you have been at a party with), as a row of their cards: their type, their name and
   * where they are now. A tap takes you to them. Whoever is in this party with you now is not in the row.
   */
  friendsModel() {
    const M = this.met;
    if (!M || this.off) return null;
    const here = new Set(this.on && this.s ? this.s.people.map((p) => seedOfId(p.id)) : []);
    const all = M.list().filter((f) => !here.has(f.s)), L = all.slice(0, 6);
    if (!L.length) return null;
    M.look();
    const items = L.map((f) => ({ ...M.item(f, inkCss), fn: () => M.go(f.s) }));
    const on = items.filter((f) => f.on).length;
    return { kicker: 'Friends', note: on ? `${on} on now` : String(all.length), items };
  }

  /** Who else is on Wrapped now (presence.js), for the menu (menu.js `people`): each a tap from being brought in. */
  peopleModel() {
    const P = this.presence;
    const mine = new Set(this.s ? this.s.people.map((p) => p.id) : []);
    const AT = { hub: 'Overview', reel: 'Reel', ride: 'Story', sky: 'Spatial', table: 'Party' };
    const items = (P ? P.people : []).filter((p) => !mine.has(p.id)).slice(0, 12).map((p) => ({
      id: p.id, name: p.name, ink: inkCss(p.ink),
      where: `${AT[p.at] || 'Looking around'}${p.room && p.n > 1 ? ` · party of ${p.n}` : ''}`,
      // One tap brings them in, no questions on either side (a page already in a party with people gets an invite in
      // its menu instead: `brought`).
      // Or go to them instead: Join takes you into their party (their page opens one if they have none).
      acts: [{ label: 'Join', fn: () => this.joinPerson(p.id) }, { label: 'Bring in', fn: () => this.bringPerson(p.id) }],
    }));
    const full = this.s && this.s.people.length >= MAX;
    return {
      kicker: 'On Wrapped now', note: items.length ? String(items.length) : '',
      items, empty: P ? 'Nobody else is here right now.' : '',
      add: this.on || full ? null : { label: 'Add a bot', hint: 'Starts a party; it follows you', stay: true, fn: () => { this.start(); this.addBot(); } },
    };
  }

  /** Into their party, where they are. If they have none, their page opens one first. */
  async joinPerson(id) {
    const P = this.presence, p = P && P.people.find((x) => x.id === id);
    if (!p || this.off) return;
    const W = { reel: 'reel', ride: 'ride', sky: 'sky', table: 'table' };
    let room = p.room;
    if (!room) { this.line(`Asking ${p.name}’s page to open a party…`); P.open(id); room = await P.roomOf(id); }
    if (!room) { this.line(`${p.name} could not be reached.`); return; }
    const now = P.people.find((x) => x.id === id) || p;
    this.join(room, { w: W[now.at] || '' });
  }

  /** Have them join you: a party starts here if there is none, and their page comes into it, to the place you are in. */
  async bringPerson(id) {
    const P = this.presence, p = P && P.people.find((x) => x.id === id);
    if (!p || this.off) return;
    if (!this.on) this.start();
    this.line(`Bringing ${p.name} in`);
    // (the room must be open before they knock on it)
    const ok = this.host ? await this.opened : true;
    if (!ok || !this.on || !this.s) return;
    P.bring(id, { room: this.s.name, w: this.w || 'hub' });
  }

  /** Someone's page asked this one into their party (presence.js): it goes, to where they are. */
  brought({ room, w, by }) {
    if (this.off || !okName(room)) return;
    if (this.on && this.s && this.s.name === room) { if (okW(w) && w !== this.cb.where()) this.go(w); return; }
    const who = tidy(by) || 'Someone', at = okW(w);
    // Already in a party with people: nobody is pulled out of it. The invite waits in the menu, where Join takes it.
    if (this.company) { this.letter({ id: `in-${room}`, name: who, text: 'invited you to their party', act: 'Join', fn: () => this.join(room, { w: at }) }); return; }
    // Otherwise straight in, and a line in the menu says who did it.
    this.letter({ id: `by-${room}`, name: who, text: 'brought you into their party' });
    this.line(`${who} brought you into their party`);
    this.join(room, { w: at });
  }

  /** A line in the slash menu's inbox (menu.js `inbox`): the slash wears the count until it is put away or taken. */
  letter(m) {
    const M = this.cb.menu;
    if (!M || !M.inbox) return;
    const L = (this.letters || (this.letters = [])).filter((x) => x.id !== m.id);
    const drop = () => { this.letters = this.letters.filter((x) => x.id !== m.id); M.inbox(this.letters); };
    const fn = m.fn ? () => { drop(); m.fn(); } : drop;
    L.unshift({ ...m, fn, drop });
    this.letters = L.slice(0, 6);
    M.inbox(this.letters);
  }

  /** Someone wants to join this page: a party opens here for them to come into. */
  hostFor({ by }) {
    if (this.off) return;
    if (!this.on) { this.start(); this.line(`${tidy(by) || 'Someone'} is joining your party`); }
  }

  // ---------------------------------------------------------------- a bot's page, inside the menu

  /**
   * A bot's page in the slash menu (menu.js `enter`): what it is doing, and everything it can be told. Follow me or
   * stay; go somewhere by itself; take everyone somewhere (it proposes the move as a person would); say a line or
   * react; send it away. Its head line keeps up with the party while the page is open.
   */
  botPage(id) {
    const M = this.cb.menu;
    if (!M || !M.enter || !this.person(id)) return;
    const el = document.createElement('div');
    el.className = 'mn-pg';
    const draw = () => {
      const p = this.person(id);
      if (!p) { M.back(); return; }
      const mine = !p.st && (p.f ? p.f === this.id : this.s.lead === this.id);
      const grid = (op) => ['reel', 'ride', 'sky', 'table'].map((w) => `<button type="button" class="mn-go-b${p.w === w ? ' on' : ''}" data-op="${op}" data-w="${w}" aria-label="${op === 'go' ? 'Send it to' : 'It takes everyone to'} ${esc(WORLD[w].label)}">${WORLD[w].glyph}<span>${esc(WORLD[w].label)}</span></button>`).join('');
      const keep = el.querySelector('.mn-pg-in'), typed = keep ? keep.value : '', had = keep && document.activeElement === keep;
      el.style.setProperty('--c', inkCss(p.ink));
      el.innerHTML = `
        <p class="mn-pg-n"><i class="mn-pp-d" aria-hidden="true"></i><b>${esc(p.name)}</b><em>bot</em></p>
        <p class="mn-pg-w">${esc(this.botLine(p))}</p>
        <div class="mn-pg-two">
          <button type="button" class="mn-pg-b${mine ? ' on' : ''}" data-op="follow"${mine ? ' aria-pressed="true"' : ''}>Follow me</button>
          <button type="button" class="mn-pg-b${p.st ? ' on' : ''}" data-op="stay"${p.st ? ' aria-pressed="true"' : ''}>Stay here</button>
        </div>
        <p class="mn-pty-k">Send it to</p><div class="mn-go">${grid('go')}</div>
        ${this.host ? `<p class="mn-pty-k">Have it take everyone to</p><div class="mn-go">${grid('lead')}</div>` : ''}
        <p class="mn-pty-k">Have it say</p>
        <div class="mn-pg-says">${['hey', 'let’s go', 'nice', 'wait for me'].map((t) => `<button type="button" class="mn-pg-say" data-say="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <form class="mn-pg-f" autocomplete="off"><input class="mn-pg-in" type="text" maxlength="${SAY_MAX}" placeholder="Or type a line for it" aria-label="A line for ${esc(p.name)} to say" enterkeyhint="send"><button type="submit" class="mn-pg-send" aria-label="Say it">Say</button></form>
        <p class="mn-pty-k">Have it react</p>
        <div class="mn-pg-emos">${EMOS.map((e) => `<button type="button" class="mn-pg-emo" data-emo="${e}" aria-label="React ${e}">${e}</button>`).join('')}</div>
        <button type="button" class="mn-pg-out" data-op="drop">Send ${esc(p.name)} away</button>`;
      const input = el.querySelector('.mn-pg-in');
      input.value = typed;
      if (had) input.focus({ preventScroll: true });
    };
    const lit = (b) => { b.classList.remove('picked'); void b.offsetWidth; b.classList.add('picked'); };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.type === 'submit') return;
      lit(b);
      if (b.dataset.say) return this.botSay(id, b.dataset.say);
      if (b.dataset.emo) return this.botEmo(id, b.dataset.emo);
      const op = b.dataset.op;
      if (op === 'drop') { this.dropBot(id); M.back(); return; }
      if (op === 'lead') { this.botDo('lead', id, b.dataset.w); M.hide(); return; }      // (the move is watched happen)
      if (op) this.botDo(op, id, b.dataset.w || '');
    });
    el.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = el.querySelector('.mn-pg-in'), text = words(input.value);
      input.value = '';
      if (text) this.botSay(id, text);
    });
    draw();
    M.enter({ el, kicker: 'Party · bot', label: 'A bot in your party', refresh: draw });
  }

  /** Invite: the share sheet on a phone, the clipboard on a computer. The link lands in the world you are in. */
  async invite() {
    if (!this.on) this.start();
    const link = this.link();
    if (!link) { this.line('The room is still opening. Try Share again in a moment.'); return; }
    const me = tidy(myName()) || 'Someone';
    if (navigator.share && this.coarse) {
      try { await navigator.share({ title: 'Let’s play', text: `${me} wants you in their party.`, url: link }); this.line('Sent. Whoever opens it joins you here.'); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(link); this.line('Link copied. Whoever opens it joins you here.'); }
    catch (_) {
      // (No clipboard here: the phone's own box holds the link, selected, to copy by hand. A line in the feed fades and
      // cannot be selected.)
      try { window.prompt('Copy this link and send it:', link); } catch { this.line(`Send this link: ${link}`); }
    }
  }

  // ---------------------------------------------------------------- the clock

  tick(dt) {
    this.now += dt;
    this.fx.tick(dt);
    this.pollT -= dt;
    if (this.pollT <= 0) {
      this.pollT = 0.5;
      this.poll();
      this.led();
      if (this.on) this.place();
      if (this.panel) this.panel.tick();
    }
    if (this.cursors) this.cursors.tick(dt);
    if (!this.tapHook) { const S = this.cb.stage && this.cb.stage(); if (S) { this.tapHook = true; S.onTap = (p) => this.reelTap(p); } }
    if (!this.on) return;
    const T = this.trip;
    if (T && !T.going && performance.now() >= T.end) this.tripDue();
    this.reel(dt);
  }
}

// What each world has at its foot on the left, for the corner's lines to stand above (measured, not guessed).
const WORLD_FLOOR = {
  table: '.party-actions, .pt-next, .party-awards .actions, .pt-stake',
  ride: '.pline, .jy-hint, .jy-again, .jg-tip',
  sky: '.fl-stick, .fl-bottom, .fl-hint, .fl-touch',
  reel: '.pline, .reel-chrome .bl, #story .bl',
  '': '',
};

// ------------------------------------------------------------------ stand-ins for the leg games (until race.js and
// duogames.js for any number land): the same interface, kept small.

/** Ring race: as many rings as you can light in forty seconds, counted from the flight's own score. */
function stubRace({ root, players, stage, send, end, reduced }) {
  const S = stage && stage.state, start = S && Number.isFinite(S.lit) ? S.lit : 0;
  let left = 43, done = false, raf = 0, last = -1;
  root.className = 'tg-game race';
  root.innerHTML = '<p class="tg-g-k">Ring race</p><p class="tg-g-v"><b>3</b></p><p class="tg-g-s"></p>';
  const v = root.querySelector('b'), s = root.querySelector('.tg-g-s');
  const others = new Map();
  const step = (t) => {
    const dt = last < 0 ? 0 : Math.max(0, Math.min(0.1, (t - last) / 1000)); last = t;
    left -= dt;
    const lit = Math.max(0, (S && Number.isFinite(S.lit) ? S.lit : 0) - start);
    if (left > 40) v.textContent = String(Math.ceil(left - 40));
    else v.textContent = `${Math.ceil(left)}s · ${lit} ring${lit === 1 ? '' : 's'}`;
    if (left <= 0 && !done) { done = true; send({ lit }); s.textContent = `${lit} lit.`; end(lit); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  void players; void reduced;
  return { hear(m, from) { others.set(from, int(m.lit, 0, 99)); }, abort() { cancelAnimationFrame(raf); root.textContent = ''; } };
}

/** Stop game: a number runs up and round; stop it as near the mark as you can. One go each. */
function stubStop({ root, seed, players, send, end }) {
  const mark = 20 + Math.floor(unit(`${seed}:mark`) * 60);
  let n = 0, done = false, raf = 0, last = -1, left = 12;
  root.className = 'tg-game stop';
  root.innerHTML = `<p class="tg-g-k">Stop it on ${mark}</p><button class="tg-g-v" type="button"><b>0</b></button><p class="tg-g-s">Tap to stop</p>`;
  const v = root.querySelector('b'), s = root.querySelector('.tg-g-s'), btn = root.querySelector('button');
  const names = new Map(players.map((p) => [p.id, p.name]));
  const stop = () => {
    if (done) return;
    done = true;
    const got = Math.round(n), score = 100 - Math.abs(got - mark);
    s.textContent = got === mark ? 'Dead on.' : `${Math.abs(got - mark)} off.`;
    send({ got });
    end(score);
  };
  btn.addEventListener('click', stop);
  const key = (e) => {
    if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;   // (typing in the chat is not a stop)
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); stop(); }
  };
  addEventListener('keydown', key);
  const step = (t) => {
    const dt = last < 0 ? 0 : Math.max(0, Math.min(0.1, (t - last) / 1000)); last = t;
    if (!done) { n = (n + dt * 46) % 100; v.textContent = String(Math.round(n)); left -= dt; if (left <= 0) stop(); }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return {
    hear(m, from) { if (names.has(from) && Number.isFinite(Number(m.got))) s.textContent = `${names.get(from)}: ${int(m.got, 0, 99)}`; },
    abort() { cancelAnimationFrame(raf); removeEventListener('keydown', key); root.textContent = ''; },
  };
}

void persona; void crowdLine; void pick;
