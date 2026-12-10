// Wrapped — Story, ridden by a party (together.js). Whoever in the party is on the ride rides it with you: a second
// line is laid beside yours and one train comes in on it, a coach for each of them in their colour (duorail.js), and
// at every stop each coach carries its rider's name and their figure for it over the roof, beside yours, so every
// stop is a comparison. The ride goes through the stops together: anyone can move it on, a stop's pages turn for
// everyone on it, and it waits while anyone on it is off the train, reading something, typing or playing. Under a
// stop's words, its game (duogames.js) for everyone on the ride. Talk is the party's (together.js), wherever it is.
//
// Nothing of this stands on Story's own top row: the Party section of the slash menu is where a ride is shared.
//
// What goes to other devices: where you are on the line (in stops), the stop and page, and whether to wait for you.
// The figures over the coaches are never sent: every device works them out for itself from the rider's id, the made-up
// year a party gives everyone (party.js `spoof`; here `vary`, the stops' headlines). Never a merchant, never a wire,
// and never a stop of the visitor's own (ownstops.js): a ride in a party is the year's stops and nothing else
// (journey.js `solo`, the `duo` class on Story).
//
// Removable: this file, duorail.js, duogames.js and duo.css, the lines marked "duo" in main.js, and the hooks in
// journey.js (onGo, onPage, onOpen, waitFor) and rails.js (RAILKIT, extras) that do nothing without it.

import { persona } from './crowd.js';
import { INKS } from './together.js';

const DEPART = 10;      // seconds everyone has to get on before the train leaves (while anyone is off it)
const BEAT = 0.2;                            // where you are, five times a second
// The sport at each stop (court.js has the same list).
const SPORT_AT = (i) => ['Hoops', 'Soccer', 'Mini golf', 'Bowling'][((i % 4) + 4) % 4];
const PINS = 8;                              // you and seven more (your group's first)
const MOST = 19;                             // riders shown, at most
// The game played at each stop, about its number.
export const GAMES = { depart: 'count', volume: 'hoops', spike: 'dunk', vendors: 'hoops', map: 'plane', agents: 'count', clock: 'count', terminus: 'dunk' };
export const GAME_NAME = { hoops: 'Hoops', dunk: 'Dunk tank', plane: 'Paper plane', count: 'Stop the count' };
// A made-up year's headlines lie between these multiples of the demo year's (log-even), whole where they are counts.
const SPREAD = { depart: [0.35, 2.6], volume: [0.3, 2.8], spike: [0.35, 3.2], vendors: [0.45, 2.3], map: [0.3, 1.5], agents: [0.2, 3.4], terminus: [0.3, 2.7] };
const WHOLE = new Set(['depart', 'vendors', 'agents', 'map']);

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const unit = (s) => (hash(s) % 10007) / 10007;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
const first = (n) => String(n || '').split(' ')[0];
const rgb = (c) => `${c[0]}, ${c[1]}, ${c[2]}`;
/** How many times one is the other, as people say it: 2×, 2.4×. */
const times = (a, b) => { const r = a / Math.max(1e-9, b); return `${r >= 10 ? Math.round(r) : r.toFixed(1).replace(/\.0$/, '')}×`; };
/** The seed of someone's made-up year: a person's id carries their device's (together.js `myId`), a bot's is its id. */
const seedOf = (p) => { const m = !p.bot && /^u-([a-z0-9]+)-/.exec(p.id); return m ? `me:${m[1]}` : p.id; };

/** Each stop's headline: the number on its first page. A stop of the visitor's own (ownstops.js, `own`) is never
 *  among them: what they wrote stays on their device, even if one were ever handed in here by mistake. */
export const headlines = (stops) => Object.fromEntries(stops.filter((s) => !s.own).map((s) => [s.id, s.pages ? s.pages[0].value : s.value]));

/** A made-up year's headlines, the same for the same seed every time, from the year's own (`base`, else the stops as
 *  they stand). Never a stop of their own: see above. */
export function vary(stops, seed, base = null) {
  const out = {};
  for (const s of stops) {
    if (s.own) continue;
    const v = base && base[s.id] != null ? base[s.id] : s.pages ? s.pages[0].value : s.value, u = unit(`${seed}:${s.id}`);
    if (s.id === 'clock') { out[s.id] = (((Math.round(v) + Math.round((u - 0.5) * 11)) % 24) + 24) % 24; continue; }
    const [lo, hi] = SPREAD[s.id] || [0.4, 2.5];
    let w = v * lo * Math.pow(hi / lo, u);
    if (s.id === 'map') w = Math.min(w, 12400);
    out[s.id] = WHOLE.has(s.id) ? Math.max(1, Math.round(w)) : w;
  }
  return out;
}

// What a bot says on a ride. Short, lower-case, the way a group chat sounds. {n}: by how much.
const SAYS = {
  ahead: ['beat you all to it', 'read it and weep', 'that one’s mine', 'not even close', '{n}. just saying', 'look at my coach'],
  behind: ['fine. you win this one', 'show-offs', 'we’re a smaller shop ok', 'next stop is mine', 'impressive. annoying, but impressive', 'last?? ok'],
  level: ['dead even', 'twins', 'great minds', 'too close to call'],
  play: ['play for it', 'loser buys lunch', 'settle it?', 'one game. right now.'],
  won: ['gg', 'light work', 'too easy', 'again?'],
  lost: ['rematch', 'lucky', 'my hand slipped', 'gg. annoyingly'],
  hello: ['hop on', 'nice train', 'i’ll race you down', 'which stop is your favourite'],
  reply: ['ha', 'true', 'facts', 'lol', 'ok ok', 'say that at the next stop'],
};
const say = (k, n = '') => pick(SAYS[k]).replace('{n}', n);

export class Duo {
  /** `J`: the Journey. `cb`: { stage() → the stage or null, sfx, together (the party) }. */
  constructor(J, cb = {}) {
    this.J = J;
    this.cb = cb;
    this.T = cb.together || null;
    this.on = false;                 // the ride is the party's (a party is on and the ride is open here)
    this.me = null;                  // { id, name, ink, vals }
    this.riders = [];                // everyone else on the ride, in the order they joined it (your group first)
    this.mates = []; this.others = [];   // …your group's (coaches of your train), and the rest (the train beside yours)
    this.byId = new Map();
    this.base = null;                // the year's own headlines, put back when the ride is no longer the party's
    this.game = null;                // a stop game running here (duogames.js)
    this.asked = 0;                  // a bot asked for a game (the chip under the words breathes until then)
    this.beatT = 0;
    this.atStop = -1;
    this.rail = null;
    this.rails = null;               // duorail.js, once loaded
    this.inbound = false;
    this.now = 0;
    this.cues = [];
    this.pinKey = '';
    this.msg = { t: 'here', pos: 0, at: 0, pg: 0, busy: false, out: false, gd: -1 };   // (one object, sent again and again)
    this.dep = null;                 // the train about to leave: { to, dur, end, mine } (everyone has DEPART seconds to get on)
    this.behind = -1;                // it left while you were off it: the stop it went to, for when you call it
    this.leaving = false;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.build();
    // Story tells the ride what it does (journey.js hooks): a stop gone to, a page turned, the ride opened.
    const prev = J.cb.onPage;
    J.cb.onGo = (i) => this.went(i);
    J.cb.depart = (i, dur) => this.depart(i, dur);
    J.cb.onPage = (i, p) => { if (prev) prev(i, p); this.turned(i, p); };
    J.cb.onOpen = () => this.opened();
    if (this.T) this.T.world('ride', { hear: (m, from) => this.hear(m, from), change: () => this.sync(), said: (p, text, mine) => this.said(p, text, mine), near: (p) => this.near(p), play: (o) => this.play(o) });
  }

  // ---------------------------------------------------------------- the page

  build() {
    const jy = this.J.root.querySelector('.jy'), cap = this.J.root.querySelector('.jy-cap');
    // Under a stop's words: its game, for everyone on the ride.
    const p = this.chip = document.createElement('button');
    p.className = 'jd-play';
    p.type = 'button';
    p.innerHTML = '<i class="jd-pg"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.6v6.8L9.4 6z" fill="currentColor"/></svg></i><span></span>';
    cap.appendChild(p);
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'wheel']) p.addEventListener(ev, (e) => e.stopPropagation());
    p.addEventListener('click', (e) => { e.stopPropagation(); this.tapPlay(); });
    // The names and figures over the coaches: a pool of six, filled as the riders are.
    const L = this.el = document.createElement('div');
    L.className = 'jd';
    L.setAttribute('aria-hidden', 'true');
    L.innerHTML = `<div class="jd-pins">${'<div class="jd-pin"><b></b><span></span><i class="jd-x2"></i></div>'.repeat(PINS)}</div>`;
    jy.appendChild(L);
    this.$pins = L.querySelector('.jd-pins');
    // The train leaving (everyone has a few seconds to get on), or gone without you (call it back). One small glass line.
    const D = this.$dep = document.createElement('div');
    D.className = 'jd-dep lg';
    D.setAttribute('role', 'status');
    D.innerHTML = '<span class="jd-dep-t"></span><button type="button" class="jd-dep-b"></button>';
    this.J.root.appendChild(D);
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'wheel']) D.addEventListener(ev, (e) => e.stopPropagation());
    D.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); this.depAct(); });
    this.$depT = D.querySelector('.jd-dep-t'); this.$depB = D.querySelector('.jd-dep-b'); this.depSig = '';
    this.pool = [...L.querySelectorAll('.jd-pin')].map((el) => ({ el, b: el.querySelector('b'), v: el.querySelector('span'), x2: el.querySelector('i'), up: false, w: 90, x: 0, y: 0, ok: false, row: 0, tf: '' }));
    this.order = this.pool.slice();
  }

  // ---------------------------------------------------------------- who rides

  /** The party changed (or the ride opened): who is on the ride with you now. */
  sync() {
    const T = this.T, J = this.J;
    const on = !!(T && T.on && J.active);
    if (on !== this.on) { this.on = on; if (on) this.share(); else this.unshare(); }
    if (!on) return;
    const me = T.person(T.id);
    if (me) { this.me.name = 'You'; this.me.ink = INKS[me.ink] || INKS[0]; }
    const stops = J.stops || [], list = T.w === 'ride' ? T.here('ride') : [];
    const next = [];
    // Your group first (they ride your train), then everyone else you see (the train beside yours).
    list.sort((a, b) => (T.mate(b.id) ? 1 : 0) - (T.mate(a.id) ? 1 : 0) || a.n - b.n);
    for (const p of list) {
      if (p.id === T.id || next.length >= MOST || !T.sees(p.id)) continue;
      let r = this.byId.get(p.id);
      if (!r) {
        r = { id: p.id, bot: p.bot, pos: J.pos - (p.bot ? 0.5 : 0), at: J.at, pg: J.pg, busy: false, out: false, seen: this.now, vals: vary(stops, seedOf(p), this.base) };
        this.byId.set(p.id, r);
        if (p.bot && T.driver('ride', p.g || '') === T.id && this.riders.length) this.later(2.4 + Math.random() * 2, () => { if (this.byId.get(r.id) === r) T.botSay(r.id, say('hello')); });
      }
      r.name = p.name; r.ink = INKS[p.ink] || INKS[0]; r.bot = p.bot; r.mate = T.mate(p.id); r.type = p.yr && p.yr.type ? p.yr.type : 'operator';
      next.push(r);
    }
    for (const id of [...this.byId.keys()]) if (!next.some((r) => r.id === id)) this.byId.delete(id);
    this.riders = next;
    // One train: everyone on the ride has a coach coupled into yours (your group's first), and nobody needs a second
    // line. (Who waits for whom still goes by group: `mate`.)
    this.mates = next;
    this.others = [];
    this.mates.forEach((r, j) => { r.slot = j; });
    this.pinKey = '';
  }

  /** The ride is the party's now: the year's stops only (journey.js drops the visitor's own), everyone with the
   *  made-up year a party gives them, and the second line on its way. */
  share() {
    const J = this.J, T = this.T;
    J.root.classList.add('duo');
    this.base = headlines(J.stops || []);
    this.me = { id: T.id, name: 'You', ink: INKS[0], vals: vary(J.stops || [], seedOf({ id: T.id }), this.base) };
    this.mine(this.me.vals);
    this.load();
  }

  /** Not the party's any more: your own figures back, everyone else's coach away. */
  unshare() {
    const J = this.J;
    J.root.classList.remove('duo');
    if (this.base) this.mine(this.base);
    this.base = null;
    if (this.game) this.game.abort();
    this.game = null;
    this.riders = []; this.mates = []; this.others = []; this.byId.clear();
    J.waitFor = false;
    if (this.rail) this.rail.begin(false);
    this.$pins.classList.remove('on');
    this.drawPlay();
  }

  /** The figure on each stop's first page, as given (a made-up year's, or the year's own again). */
  mine(vals) {
    // The words up ('<stop>:<page>'): a stop's first page is the one whose figure changes.
    const J = this.J, c = J.cap, [a, b, f] = c && c.shown ? c.shown.split(':') : [];
    const up = b === '0' && f == null && J.line ? J.line[Number(a)] : null, P0 = up && up.pages && up.pages[0];
    const was = P0 ? P0.value : null;
    for (const s of J.stops || []) {
      const v = vals[s.id];
      if (v == null || s.own) continue;
      s.value = v;
      if (s.pages && s.pages[0]) s.pages[0].value = v;
    }
    J.capY = null;
    // They still carry the figure they were said with. Let them go, and a breath later they come back with the new
    // one (journey.js says a page again when what is up is not what should be; a page already said lands at its
    // figure rather than counting up again). A fact being read is left: the page comes back after it anyway.
    if (P0 && P0.value !== was && !(c.out > 0)) c.shown = `~${c.shown}`;
  }

  /** The name you go by changed (it is the party's to say: you are "You" here). */
  renamed() { this.pinKey = ''; }

  // ---------------------------------------------------------------- together

  live() { return this.on && this.riders.some((r) => !r.bot); }
  send(m) { if (this.live() && !this.inbound) this.T.send('ride', m); }
  heard(fn) { const was = this.inbound; this.inbound = true; try { fn(); } finally { this.inbound = was; } }

  /** Story went to stop i (a tap, a key, or by itself): everyone's ride goes too. */
  went(i) { this.send({ t: 'go', i }); }
  /** …turned a page. */
  turned(i, p) { this.send({ t: 'pg', i, p }); }
  /** Story opened (again): its stops are made afresh, so the party's figures go on them again. */
  opened() {
    this.rail = null; this.atStop = -1;
    if (this.on) { this.on = false; this.base = null; }
    this.sync();
  }

  hear(m, from) {
    if (!this.on || !m || typeof m !== 'object') return;
    const J = this.J, r = this.byId.get(from);
    if (m.t === 'here') {
      if (!r || r.bot) return;
      r.pos = num(m.pos, -2, 99); r.at = num(m.at, 0, 99) | 0; r.pg = num(m.pg, 0, 99) | 0; r.busy = !!m.busy; r.out = !!m.out; r.seen = this.now; r.heard = true;
      r.gd = m.gd == null ? -1 : num(m.gd, -1, 5) | 0;      // which gondola cabin they ride in (gondola.js), −1 none
      return;
    }
    if (!r || !r.mate) return;                         // (another group's ride goes its own way)
    if (m.t === 'dep') {
      const i = num(m.i, -1, 99) | 0;
      if (i < 0 || i >= J.n) return;
      this.dep = { to: i, end: this.now + num(m.s, 0, DEPART), mine: false, by: from };
      this.whistle();
      return;
    }
    if (m.t === 'go') {
      const i = num(m.i, -1, 99) | 0;
      this.dep = null;
      // Off the train when it goes: it goes without you. You stay where you are, and can call it (depAct).
      if (J.out && i !== J.at && i >= 0 && i < J.n) { this.behind = i; return; }
      // (Two of you may have set off for the same stop at once: one going already is not sent again.)
      if (i !== J.at && i >= 0 && i < J.n) this.heard(() => J.go(i));
      return;
    }
    if (m.t === 'pg') {
      const i = num(m.i, -1, 99) | 0, p = num(m.p, 0, 99) | 0;
      if (i === J.at && p !== J.pg && !J.move) this.heard(() => J.page(p));
    }
  }

  /** Whether you are doing something the others should wait for. */
  busy() {
    const J = this.J, a = document.activeElement;
    return !!(J.out || J.fact || J.overlay || J.down || this.game || (a && a.classList && a.classList.contains('tg-say')));
  }

  /** You said something: a bot on the ride may answer. */
  said(p, text, mine) {
    if (!mine || !this.on) return;
    const bots = this.riders.filter((r) => r.bot);
    if (!bots.length || Math.random() > 0.7) return;
    const b = pick(bots);
    this.later(1.1 + Math.random() * 1.6, () => { if (this.byId.get(b.id) === b) this.T.botSay(b.id, say('reply')); });
  }

  // ---------------------------------------------------------------- the line beside yours, and the names on it

  /** duorail.js, the first time it is wanted (it brings the 3D code with it, which is already loaded by now). */
  load() {
    if (this.rails || this.loading) return;
    if (!this.paperP) this.paperP = import('./partychart.js').then((m) => { this.paper = m; }).catch((err) => { console.warn('[slashed] no paper row:', err); });   // papercraft
    this.loading = import('./duorail.js').then((m) => { this.rails = m; }).catch((err) => { console.warn('[slashed] second line unavailable', err); });
  }

  /** Over each coach, at the stop the ride stands at, its rider's name and figure; yours over your own train. */
  pins(S, live) {
    const J = this.J, R = this.riders, pool = this.pool;
    const at = J.cap.stop === J.at && !J.move && J.cap.out <= 0 && !J.done ? J.at : -1;
    const s = at >= 0 ? J.stops[at] : null;
    const show = this.on && R.length > 0 && !!s && live && !!this.rail && !this.game && !J.root.classList.contains('looking');
    this.$pins.classList.toggle('on', show);
    if (!show) return;
    const n = Math.min(R.length, PINS - 1);
    // The words: filled when the stop or the riders change, never per frame.
    const key = `${at}|${n}|${R.map((r) => `${r.id}${r.name}`).join()}`;
    if (key !== this.pinKey) {
      this.pinKey = key;
      const fmt = s.fmt || ((v) => String(Math.round(v)));
      const val = (k) => (k === 0 ? this.me.vals[s.id] ?? (s.pages ? s.pages[0].value : s.value) : R[k - 1].vals[s.id]);
      // The lead: the biggest figure, by more than a breath (an hour is not more or less than another: no lead).
      let top = -1, second = -Infinity, best = -Infinity;
      for (let k = 0; k <= n; k++) { const v = val(k); if (v == null) continue; if (v > best) { second = best; best = v; top = k; } else if (v > second) second = v; }
      const lead = s.id !== 'clock' && top >= 0 && second > -Infinity && (best - second) / Math.max(best, 1e-9) > 0.03 ? top : -1;
      for (let k = 0; k < PINS; k++) {
        const P = pool[k];
        if (k > n) { P.ok = false; continue; }
        const v = val(k), who = k === 0 ? this.me : R[k - 1];
        P.b.textContent = k === 0 ? 'You' : first(who.name);
        P.v.textContent = v == null ? '—' : fmt(v);
        P.x2.textContent = k === lead ? times(best, second) : '';
        P.el.classList.toggle('lead', k === lead);
        P.el.classList.toggle('me', k === 0);
        P.el.style.setProperty('--c', rgb(who.ink));
        P.w = P.el.offsetWidth || 90;
      }
    }
    // Where: over your train, and over each coach. Side by side, never one over another: where two would meet, the
    // later one stands a row higher; where that is taken too, it waits (fades) until there is room.
    const w = this.rail.where(S), box = J.root.getBoundingClientRect(), W = box.width, H = box.height;
    const list = this.order;
    let m = 0;
    for (let k = 0; k <= n; k++) {
      const P = pool[k], rr = k === 0 ? null : R[k - 1], q = k === 0 ? w.me : w.mates[rr.slot];
      P.ok = !!(q && q.ok && q.x > -40 && q.x < W + 40 && q.y > 60 && q.y < H);
      if (!P.ok) continue;
      P.x = Math.max(P.w / 2 + 8, Math.min(W - P.w / 2 - 8, q.x)); P.y = q.y; P.row = 0;
      list[m++] = P;
    }
    // (by x: a handful at most, so a plain insertion sort, in place)
    for (let i = 1; i < m; i++) { const P = list[i]; let j = i - 1; while (j >= 0 && list[j].x > P.x) { list[j + 1] = list[j]; j--; } list[j + 1] = P; }
    for (let i = 0; i < m; i++) {
      const P = list[i];
      for (let row = 0; row < 3; row++) {
        let clash = false;
        for (let j = 0; j < i; j++) {
          const Q = list[j];
          if (Q.row === row && Q.ok && Math.abs(Q.x - P.x) < (Q.w + P.w) / 2 + 10 && Math.abs(Q.y - Q.row * 46 - (P.y - row * 46)) < 46) { clash = true; break; }
        }
        P.row = row;
        if (!clash) break;
        if (row === 2) P.ok = false;
      }
    }
    for (let k = 0; k < PINS; k++) {
      const P = pool[k];
      if (P.ok !== P.up) { P.up = P.ok; P.el.classList.toggle('up', P.ok); }
      if (!P.ok) continue;
      const tf = `translate3d(${P.x.toFixed(1)}px, ${(P.y - P.row * 46).toFixed(1)}px, 0)`;
      if (tf !== P.tf) { P.tf = tf; P.el.style.transform = tf; }
    }
  }

  // ---------------------------------------------------------------- the stop's game (duogames.js)

  /** The stop the ride stands at, while you can get out there and play its sport (court.js). */
  playable() {
    const J = this.J;
    if (!this.on || !this.riders.length || this.game || J.out || J.move || J.done || J.cap.stop !== J.at) return null;
    const s = J.stops[J.at];
    return s || null;
  }

  /** The chip under a stop's words: get out and play this stop's sport, with whoever is out there. */
  drawPlay() {
    const p = this.chip, s = this.playable();
    const on = !!s && !this.J.fact;          // (on every page of the stop; not over something touched)
    if (p.classList.contains('on') !== on) p.classList.toggle('on', on);
    p.classList.toggle('asked', on && this.asked > this.now);
    if (!on) return;
    const label = `Get out and play ${SPORT_AT(this.J.at)}`;
    const span = p.querySelector('span');
    if (span.textContent !== label) { span.textContent = label; p.setAttribute('aria-label', label); }
  }

  tapPlay() { if (this.playable()) { this.asked = 0; this.J.getOut(); } }

  /**
   * together.js starts a stop game here (anyone's, or the tour's): `stop` the stop it is about (everyone's the same),
   * `players` [{ id, name, ink, me, bot, spect }], `host` this device plays the bots. Returns the game.
   */
  async play({ id, seed, players, host, stop = -1, send, end }) {
    const J = this.J, stops = J.stops || [];
    if (!stops.length) return null;
    // The stop: the one asked for, or the next with a game (every device has the same line, so the same one).
    let i = stop >= 0 && stop < stops.length ? stop : Math.max(0, J.at);
    for (let k = 0; k < stops.length && !GAMES[stops[i].id]; k++) i = (i + 1) % stops.length;
    const s = stops[i];
    if (!GAMES[s.id]) return null;
    if (i !== J.at) this.heard(() => J.go(i));
    let mod;
    try { mod = await import('./duogames.js'); } catch (err) { console.warn('[slashed] the game would not load', err); return null; }
    const base = this.base || headlines(stops), kind = GAMES[s.id];
    const list = players.map((p) => {
      const r = this.byId.get(p.id);
      const v = p.me && this.me ? this.me.vals[s.id] : r ? r.vals[s.id] : vary(stops, seedOf(p), base)[s.id];
      return { ...p, val: v == null ? base[s.id] : v };
    });
    const was = J.overlay;
    J.overlay = true;
    if (J.letGo) J.letGo();
    this.drawPlay();
    const T = this.T;
    const G = this.game = mod.play({
      root: J.root.querySelector('.jy'), kind, id, seed: hash(seed), players: list, host, stop: s, fmt: s.fmt,
      reduced: this.reduced, sfx: this.cb.sfx, send,
      end: (scores, off, res) => {
        if (this.game === G) this.game = null;
        J.overlay = was;
        if (T && !off && res) {
          const won = res.winner ? list.find((p) => p.id === res.winner) : null;
          if (won && won.me) T.line(`You won ${GAME_NAME[kind]}.`);
          else if (won) T.line(`won ${GAME_NAME[kind]}.`, T.person(won.id) || null);
          else T.line(`${GAME_NAME[kind]}: shared.`);
          // A bot on the ride has a word about it (the device that played the bots says it).
          if (host) { const b = list.find((p) => p.bot); if (b) this.later(1.4, () => T.botSay(b.id, say(res.winner === b.id ? 'won' : 'lost'))); }
        }
        this.drawPlay();
        end(scores, off, res);
      },
    });
    return G;
  }

  // ---------------------------------------------------------------- the bots

  /** The ride has drawn up at stop i: a word from a bot about the figures, sometimes (the ride's driver says it). */
  arrived(i) {
    const T = this.T, s = this.J.stops[i], bots = this.riders.filter((r) => r.bot);
    this.pinKey = '';
    if (!s || !bots.length || !T.drives('ride')) return;
    const b = pick(bots), Q = persona(b.id), v = b.vals[s.id];
    if (v == null) return;
    const all = [this.me.vals[s.id], ...this.riders.map((r) => r.vals[s.id])].filter((x) => x != null).sort((x, y) => y - x);
    if (Math.random() < 0.4 + Q.chatty * 0.4) {
      this.later(2.2 + Math.random() * 1.8, () => {
        if (this.J.at !== i || this.byId.get(b.id) !== b) return;
        if (s.id === 'clock') T.botSay(b.id, pick(['night owl', 'morning person', 'we keep different hours']));
        else if (all.length > 1 && Math.abs(all[0] - all[1]) / Math.max(all[0], 1e-9) < 0.05) T.botSay(b.id, say('level'));
        else if (v === all[0]) T.botSay(b.id, say('ahead', times(all[0], all[1] || all[0])));
        else if (v === all[all.length - 1]) T.botSay(b.id, say('behind'));
      });
    }
    if (Math.random() < 0.3 && GAMES[s.id]) {
      this.later(4 + Math.random() * 1.5, () => {
        if (this.J.at !== i || this.byId.get(b.id) !== b || !this.playable()) return;
        T.botSay(b.id, say('play'));
        this.asked = this.now + 12;
      });
    } else if (Math.random() < 0.4) this.later(3 + Math.random() * 2, () => { if (this.byId.get(b.id) === b) T.botEmo(b.id, pick(Q.faves)); });
  }

  // ---------------------------------------------------------------- each frame

  /** Something to do a little later, on the ride's own clock. */
  later(sec, fn) { this.cues.push({ at: this.now + sec, fn }); }

  /**
   * Taken to someone on the ride (together.js `toPerson`, or their name tapped): the ride goes to their stop, and if
   * they are out there playing, you get out and are over beside them (court.js `meet`, through `cb.meet`).
   */
  near(p) {
    this.goTo = p && p.id ? { id: p.id, i: p.at && p.at.i >= 0 ? p.at.i | 0 : -1, t: 5, mv: this.J.move } : null;
    this.toward(0);
  }

  /**
   * A `near` once it can be: just come onto the ride, it may not be up yet, so it waits a few seconds for that. Their
   * stop is the one they last said on the ride, or, not heard from on it yet (a rider is first put where you are), the
   * one the party has them at (together.js, as the menu shows it). A train still pulling in simply goes on to it
   * (journey.js `go` takes a move on from wherever the train is).
   */
  toward(dt) {
    const G = this.goTo, J = this.J;
    if (!G) return;
    if ((G.t -= dt) <= 0) { this.goTo = null; return; }
    if (J.move && J.move !== G.mv) { this.goTo = null; return; }   // (they set off somewhere else meanwhile: that stands)
    const r = this.byId.get(G.id);
    if (!this.on || !r) return;
    this.goTo = null;
    if (r.bot) return;
    const at = r.heard ? r.at : G.i;
    if (at >= 0 && at < J.n && at !== J.at) J.go(at);
    this.meet = r.out ? { id: r.id, t: 8 } : null;
  }

  /** A `near` still on its way: there, out, and beside them (or given up after a while). */
  meeting(dt) {
    const M = this.meet, J = this.J;
    if (!M) return;
    const r = this.byId.get(M.id);
    M.t -= dt;
    if (!this.on || !r || !r.out || M.t <= 0) { this.meet = null; return; }
    if (J.move || J.cap.stop !== J.at || J.at !== r.at) return;
    if (!J.out) { J.getOut(); return; }
    if (this.cb.meet && this.cb.meet(M.id)) this.meet = null;
  }

  // ---------------------------------------------------------------- the train leaving

  /**
   * The train asked to move on while someone in your group is off it: it does not go at once. It whistles, everyone
   * sees it leaving with a count, and those off it can get on; then it goes. (Journey's `go` asks here first.)
   */
  depart(i, dur) {
    if (!this.on || !this.live() || this.inbound || this.leaving) return false;
    // (Someone off the train at the stop it is going to is not left behind by it.)
    const off = this.mates.some((r) => r.mate && !r.bot && r.out && r.at !== i && this.now - r.seen < 3);   // (your group's riders only)
    if (!off) return false;
    if (this.dep && this.dep.mine) { this.dep.to = i; this.dep.dur = dur; }
    else this.dep = { to: i, dur, end: this.now + DEPART, mine: true, by: this.T.id };
    this.send({ t: 'dep', i, s: Math.max(0, Math.round((this.dep.end - this.now) * 10) / 10) });
    this.whistle();
    return true;
  }

  whistle() { const F = this.cb && this.cb.sfx; if (F && F.ui) try { F.ui('invite'); } catch (_) { /* no sound */ } }

  /** The one button on the line: get on (it is leaving), go now (the party's leader), or call the train (it left). */
  depAct() {
    const J = this.J, T = this.T;
    if (this.behind >= 0 || (this.dep && J.out)) { J.getIn(); return; }   // (once aboard, the train takes you on: `depTick`)
    if (this.dep && T && T.s && T.s.lead === T.id) this.go(this.dep.to, this.dep.dur);
  }

  /** The train goes now, for everyone (without asking again). */
  go(i, dur) {
    this.dep = null;
    this.leaving = true;
    try { this.J.go(i, dur); } finally { this.leaving = false; }
  }

  depTick() {
    const J = this.J, T = this.T, D = this.dep;
    // (Everyone aboard before the count is out: no one is left to wait for, so it goes.)
    if (D && D.mine && this.now < D.end && D.end - this.now < DEPART - 0.8 && !J.out && !this.mates.some((r) => r.mate && !r.bot && r.out && r.at !== D.to && this.now - r.seen < 3)) D.end = this.now;
    if (D && this.now >= D.end) {
      if (D.mine) this.go(D.to, D.dur);
      else if (this.now >= D.end + 4) this.dep = null;          // (whoever sent it off has gone: nothing to wait for)
    }
    // Back aboard after it left without you: it comes for you, and takes you to the others.
    if (this.behind >= 0 && !J.out) { const i = this.behind; this.behind = -1; if (i !== J.at) this.go(i, Math.min(4.2, 1.4 + Math.abs(i - J.pos) * 0.8)); }
    // The line.
    let t = '', b = '';
    const lead = !!(T && T.s && T.s.lead === T.id);
    if (this.behind >= 0) { t = 'The train left'; b = 'Call the train'; }
    else if (this.dep) {
      const n = Math.max(0, Math.ceil(this.dep.end - this.now));
      t = n > 0 ? `Choo-choo · leaving in ${n}` : 'Choo-choo · leaving';
      b = J.out ? 'Get on' : lead ? 'Go now' : '';
    }
    const sig = `${t}|${b}`;
    if (sig !== this.depSig) {
      this.depSig = sig;
      if (t) { this.$depT.textContent = t; this.$depB.textContent = b; this.$depB.hidden = !b; }
      this.$dep.classList.toggle('on', !!t);
    }
  }

  tick(dt) {
    this.now += dt;
    this.toward(dt);
    this.meeting(dt);
    if (this.on) this.depTick();
    else if (this.dep || this.behind >= 0) { this.dep = null; this.behind = -1; this.depTick(); }
    for (let k = this.cues.length - 1; k >= 0; k--) {
      const c = this.cues[k];
      if (c.at > this.now) continue;
      this.cues.splice(k, 1);
      if (this.on) c.fn();
    }
    const J = this.J, S = this.cb.stage ? this.cb.stage() : null;
    const live = !!S && S.shotName === 'rails' && !S.pending && !!S.state && !!S.state.K;
    const R = this.riders;
    // The second line: laid while anyone rides with you, taken up once nobody does.
    if (live && this.rails) {
      const want = this.on && R.length > 0;
      if (want && (!this.rail || this.rail.dropped || this.rail.st !== S.state)) { this.rail = this.rails.duoRail(S); if (this.rail && this.others && this.others.length) this.rail.begin(true); }
      if (this.rail && this.rail.st === S.state) {
        const lay = want && this.others && this.others.length > 0;
        if (lay) this.rail.begin(true);
        else if (!this.rail.gone) this.rail.begin(false);
        this.rail.riders = lay ? this.others : null;
        this.rail.mates = want ? this.mates : null;
        if (!want && this.rail.gone && this.rail.reach <= 0 && !this.rail.x2 && this.rail.grow < 0.01) { this.rail.remove(); this.rail = null; }
      }
    }
    // The gondola (gondola.js): who in the party rides it, and in which cabin.
    if (live && S.state.ropeway) S.state.ropeway.crew(this.on ? R : null, this.me);
    if (!this.on) { if (this.$pins.classList.contains('on')) this.$pins.classList.remove('on'); return; }
    // Bots ride a little behind where you are; people where they last said.
    let wait = !!this.game, nb = 0;
    for (const r of R) {
      // (bots take the gondola when you do, spread over the first few cabins)
      if (r.bot) { r.pos += (J.pos - r.pos) * (1 - Math.exp(-1.6 * dt)); r.at = J.at; r.pg = J.pg; r.gd = J.gond ? nb++ % 3 : -1; }
      else if (r.mate && r.busy && this.now - r.seen < 3) wait = true;
    }
    // Five times a second, where you are and whether to wait for you (only while someone else is here to hear it).
    if ((this.beatT -= dt) <= 0) {
      this.beatT = BEAT;
      if (this.live()) {
        const M = this.msg;
        M.pos = Math.round(J.pos * 1000) / 1000; M.at = J.at; M.pg = J.pg; M.busy = this.busy(); M.out = !!J.out;
        M.gd = J.gond && live && S.state.ropeway ? S.state.ropeway.slot : -1;
        this.T.send('ride', M);
      }
    }
    // The ride waits for whoever is busy: off the train, reading, typing, playing.
    J.waitFor = wait;
    // Arriving at a stop.
    const here = J.cap.stop === J.at && !J.move ? J.at : -1;
    if (here !== this.atStop) { this.atStop = here; if (here >= 0) this.arrived(here); }
    this.drawPlay();
    this.pins(S, live);
    this.papercraft(S, live);
  }

  /**
   * The stop's own paper (partychart.js): a column for each of you in front of the line, as tall as your figures for
   * the stop, standing while the train does and following whoever gets on or off.                       (papercraft)
   */
  papercraft(S, live) {
    if (!this.paper || !live) return;
    const J = this.J, R = this.riders;
    let C = this.chart && !this.chart.dropped && this.chart.st === S.state ? this.chart : null;
    const at = J.cap.stop === J.at && !J.move && !J.done ? J.at : -1;
    const s = at >= 0 ? J.stops[at] : null;
    const on = this.on && R.length > 0 && !!s && !s.own && !this.game;
    if (!on) { if (C) C.show(-1, null, null); return; }
    if (!C) C = this.chart = this.paper.partyChart(S);
    if (!C) return;
    const key = `${at}|${R.map((r) => `${r.id}${r.name}${r.ink}`).join()}|${this.me.ink}`;
    if (key !== this.paperKey || C.want !== at) {
      this.paperKey = key;
      const n = Math.min(R.length, PINS - 1);
      const mine = this.me.vals[s.id] ?? (s.pages ? s.pages[0].value : s.value);
      const rows = [{ id: 'me', name: 'You', ink: this.me.ink, v: mine }];
      for (let k = 0; k < n; k++) rows.push({ id: R[k].id, name: first(R[k].name), ink: R[k].ink, v: R[k].vals[s.id] });
      C.leadOk = s.id !== 'clock';
      C.show(at, rows, s.fmt || null, s.id === 'clock' ? 24 : null);
    }
  }

  /** Story closed (the overview, the reel, the table, the sky): the line beside it goes with it. */
  close() {
    if (this.on) { this.on = false; this.unshare(); }
    if (this.chart) { this.chart.show(-1, null, null); this.chart = null; }
    this.rail = null;
    this.cues.length = 0;
  }
}
