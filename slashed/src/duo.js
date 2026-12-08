// Slashed — Story, ridden together.
//
// One button in Story's top row, "Ride together", hands over a link (the share sheet on a phone, the clipboard on a
// computer) and opens a room for it: the party's own (room.js), where the two devices talk to each other directly.
// Whoever opens the link is put on the same ride. A second track is laid beside yours and their train comes in on it
// (duorail.js), and each train carries its rider's name and figure for the stop it stands at, so every stop is a
// comparison. You go through the stops together: either of you can move the ride on, a stop's pages turn for both,
// and the ride waits while either of you is off the train, reading something, typing or playing. You can talk (the
// party's chat: what is said rises in the corner, reactions go up the side) and at every stop take each other on at
// a game about that stop's number (duogames.js).
//
// Until someone opens the link a bot rides with you, as at a party: anyone can send it away or ask for one, and it
// gets off the moment a real person gets on.
//
// What goes to the other device: a name, a colour and one number for each stop (its headline: cards, money moved,
// the biggest day, how many vendors, miles, agent calls, an hour, money back). Never a merchant, never a wire.
// Nobody has a year of their own yet (the app runs on one demo account), so whoever joins a ride rides with a
// made-up year, drawn from a seed kept on their device, as a party does (party.js `spoof`): their stops' headlines
// are their own, everything under them is the demo year's. With real accounts `vary` is the one thing to replace.
//
// Removable: this file, duorail.js, duogames.js and duo.css, the lines marked "duo" in main.js, and the four hooks
// in journey.js (onGo, onOpen, waitFor) and rails.js (RAILKIT, extras) that do nothing without it.

import { Room, roomLink } from './room.js';
import { Fx } from './partyfx.js';
import { friends, account } from './data.js';
import { esc } from './util.js';
import { line, persona } from './crowd.js';
import { myName } from './party.js';

const PREFIX = 'slashed-ride-';
const KEEP = 'slashed.ride';                 // this device's ride, when it shares one (a link sent yesterday still works)
const ME = 'slashed.me';                     // { name, seed }: kept by party.js
const BEAT = 0.2;                            // where each of you is, five times a second
const SAY_MAX = 80;
const REACTIONS = ['🔥', '👏', '😂', '😮', '💸'];
// Everyone's colour, the same six a party gives out (party.js INKS), so a person is the same colour in both.
const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96]];
// The game played at each stop, about its number.
export const GAMES = { depart: 'count', volume: 'hoops', spike: 'dunk', vendors: 'hoops', map: 'plane', agents: 'count', clock: 'count', terminus: 'dunk' };
export const GAME_NAME = { hoops: 'Hoops', dunk: 'Dunk tank', plane: 'Paper plane', count: 'Stop the count' };
// A made-up year's headlines lie between these multiples of the demo year's (log-even), whole where they are counts.
const SPREAD = { depart: [0.35, 2.6], volume: [0.3, 2.8], spike: [0.35, 3.2], vendors: [0.45, 2.3], map: [0.3, 1.5], agents: [0.2, 3.4], terminus: [0.3, 2.7] };
const WHOLE = new Set(['depart', 'vendors', 'agents', 'map']);

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const unit = (s) => (hash(s) % 10007) / 10007;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (_) { return d; } };
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
const tidy = (s, n = 18) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const rgb = (c) => `${c[0]}, ${c[1]}, ${c[2]}`;
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** How many times one is the other, as people say it: 2×, 2.4×. */
const times = (a, b) => { const r = a / Math.max(1e-9, b); return `${r >= 10 ? Math.round(r) : r.toFixed(1).replace(/\.0$/, '')}×`; };

/** Each stop's headline: the number on its first page. A stop of the visitor's own (ownstops.js, `own`) is never
 *  among them: what they wrote stays on their device, even if one were ever handed in here by mistake. */
export const headlines = (stops) => Object.fromEntries(stops.filter((s) => !s.own).map((s) => [s.id, s.pages ? s.pages[0].value : s.value]));

/** A made-up year's headlines, the same for the same seed every time. (Never a stop of their own: see above.) */
export function vary(stops, seed) {
  const out = {};
  for (const s of stops) {
    if (s.own) continue;
    const v = s.pages ? s.pages[0].value : s.value, u = unit(`${seed}:${s.id}`);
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
  ahead: ['beat you to it', 'read it and weep', 'that one’s mine', 'not even close', '{n}. just saying', 'look at my track'],
  behind: ['fine. you win this one', 'show-off', 'we’re a smaller shop ok', 'next stop is mine', 'impressive. annoying, but impressive', '{n}?? ok'],
  level: ['dead even', 'twins', 'great minds', 'too close to call'],
  play: ['play me for it', 'loser buys lunch', 'settle it?', 'one game. right now.'],
  won: ['gg', 'light work', 'too easy', 'again?'],
  lost: ['rematch', 'lucky', 'my hand slipped', 'gg. annoyingly'],
  hello: ['hop on', 'nice train', 'i’ll race you down', 'which stop is your favourite'],
  reply: ['ha', 'true', 'facts', 'lol', 'ok ok', 'say that at the next stop'],
};
const say = (k, n = '') => pick(SAYS[k]).replace('{n}', n);

export class Duo {
  /**
   * `J`: the Journey. `cb`: { stage() → the stage or null, sfx, onLink(link) (optional) }.
   */
  constructor(J, cb = {}) {
    this.J = J;
    this.cb = cb;
    this.on = false;                 // the ride is shared
    this.net = null;                 // { room, host, state, name }
    this.me = null;
    this.other = null;               // the other rider: { id, name, ink, vals, bot, pos, at, pg, busy, gone }
    this.game = null;                // a game in progress (duogames.js)
    this.ask = null;                 // a game asked for and not yet answered: { id, game, from, t }
    this.tally = [0, 0];             // games won: yours, theirs
    this.beatT = 0;
    this.atStop = -1;
    this.rail = null;
    this.rails = null;               // duorail.js, once loaded
    this.inbound = false;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.tab = rand();
    this.build();
    // Story tells the ride what it does (journey.js hooks): a stop gone to, the ride opened.
    const prev = J.cb.onPage;
    J.cb.onGo = (i) => this.went(i);
    J.cb.onPage = (i, p) => { if (prev) prev(i, p); this.turned(i, p); };
    J.cb.onOpen = () => this.opened();
  }

  // ---------------------------------------------------------------- the page

  build() {
    const jy = this.J.root.querySelector('.jy'), ctl = this.J.root.querySelector('.jy-ctl'), cap = this.J.root.querySelector('.jy-cap');
    // The one control: on the row of the slashes, beside "Get out". Alone it says what it does; shared, it is who
    // you ride with.
    const b = this.btn = document.createElement('button');
    b.className = 'jd-ride lg lg-pill';
    b.type = 'button';
    b.dataset.duo = 'ride';
    b.innerHTML = `<svg class="jd-g" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 9.5h18M3 14.5h18"/><path d="M6.5 7.5v4M11 7.5v4M15.5 7.5v4M19.5 7.5v4" opacity=".55"/><path d="M4.5 12.5v4M9 12.5v4M13.5 12.5v4M18 12.5v4" opacity=".55"/></g></svg><span class="jd-who"></span><span class="jd-lbl">Ride together</span>`;
    ctl.prepend(b);
    const x = this.xBtn = document.createElement('button');
    x.className = 'jd-x lg lg-round';
    x.type = 'button';
    x.dataset.duo = 'bot';
    x.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    b.after(x);
    // Under a stop's words: the game for this stop, against the other rider.
    const p = this.play = document.createElement('button');
    p.className = 'jd-play';
    p.type = 'button';
    p.dataset.duo = 'play';
    p.innerHTML = '<i class="jd-pg"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.6v6.8L9.4 6z" fill="currentColor"/></svg></i><span></span>';
    cap.appendChild(p);
    // The layer: the names over the trains, the chat, the reactions.
    const L = this.el = document.createElement('div');
    L.className = 'jd';
    L.innerHTML = `
      <div class="jd-pins" aria-hidden="true">
        <div class="jd-pin me"><b></b><span></span><i class="jd-x2"></i></div>
        <div class="jd-pin them"><b></b><span></span><i class="jd-x2"></i></div>
      </div>
      <div class="pt-feed jd-feed" aria-live="polite"></div>
      <form class="pt-bar jd-bar" autocomplete="off" novalidate>
        <input class="pt-say" type="text" maxlength="${SAY_MAX}" placeholder="Say something" aria-label="Say something to who you ride with" enterkeyhint="send" autocapitalize="sentences" autocorrect="on">
        <span class="pt-emos">${REACTIONS.map((e) => `<button type="button" class="pt-emo" data-duo="react" data-e="${e}" aria-label="React ${e}">${e}</button>`).join('')}</span>
      </form>`;
    jy.appendChild(L);
    const q = (s) => L.querySelector(s);
    this.$ = { pins: q('.jd-pins'), me: q('.jd-pin.me'), them: q('.jd-pin.them'), feed: q('.jd-feed'), bar: q('.jd-bar'), say: q('.pt-say') };
    this.fx = new Fx(L, { reduced: this.reduced });

    // A hand on any of this is not a hand on the picture.
    for (const el of [L, b, x, p]) for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'wheel']) el.addEventListener(ev, (e) => { if (e.target.closest('button, input, form')) e.stopPropagation(); });
    const click = (e) => {
      const t = e.target.closest('[data-duo]');
      if (!t) return;
      e.stopPropagation();
      const a = t.dataset.duo;
      if (a === 'ride') this.tapRide();
      else if (a === 'bot') (this.other && this.other.bot ? this.dropBot() : this.addBot());
      else if (a === 'play') this.tapPlay();
      else if (a === 'react') this.react(t);
    };
    for (const el of [L, b, x, p]) el.addEventListener('click', click);
    this.$.bar.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.$.say.value.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
      this.$.say.value = '';
      if (text) this.talk(text);
    });
    // On a phone the bar rides up on the keyboard (as the party's does), and only while it is being typed in.
    const vv = window.visualViewport;
    const rise = () => {
      const on = document.activeElement === this.$.say, kb = vv && on ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0;
      this.J.root.style.setProperty('--kb', `${kb > 60 ? kb : 0}px`);
      this.J.root.classList.toggle('typing', on);
    };
    if (vv) { vv.addEventListener('resize', rise); vv.addEventListener('scroll', rise); }
    this.$.say.addEventListener('focus', () => requestAnimationFrame(rise));
    this.$.say.addEventListener('blur', () => setTimeout(rise, 0));
    this.$.say.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.$.say.blur(); e.stopPropagation(); });
    this.draw();
  }

  /** The control in the top row, and everything that is only there while the ride is shared. */
  draw() {
    const o = this.other, b = this.btn, R = this.J.root;
    if (R.classList.contains('duo') !== this.on) this.J.capY = null;     // (the game's chip joins the words: measured again)
    R.classList.toggle('duo', this.on);
    R.classList.toggle('duo-two', !!(this.on && o && !o.gone));
    b.classList.toggle('shared', this.on);
    const who = b.querySelector('.jd-who'), lbl = b.querySelector('.jd-lbl');
    if (!this.on) { who.innerHTML = ''; lbl.textContent = 'Ride together'; b.setAttribute('aria-label', 'Ride together: share a link to this ride'); }
    else if (o && !o.gone) {
      who.innerHTML = `<i class="jd-dot" style="--c:${rgb(o.ink)}">${esc(o.name.charAt(0))}</i>`;
      lbl.innerHTML = `${esc(o.name.split(' ')[0])}<em>${o.bot ? 'Bot' : 'Live'}</em>`;
      b.setAttribute('aria-label', `Riding with ${o.name}${o.bot ? ' (a bot)' : ''}. Send the link again`);
    } else {
      who.innerHTML = '';
      lbl.innerHTML = this.net && !this.net.host ? 'Joining…' : 'Link sent<em>Waiting</em>';
      b.setAttribute('aria-label', 'Send the link again');
    }
    // The ✕ sends the bot away; with nobody there it is a + that asks for one.
    const host = !this.net || this.net.host;
    this.xBtn.classList.toggle('on', this.on && host && (!o || o.gone || o.bot));
    this.xBtn.classList.toggle('add', !(o && !o.gone));
    this.xBtn.setAttribute('aria-label', o && o.bot ? `Send ${o.name} away` : 'Add a bot');
  }

  /** A line in the corner: someone's, or nobody's (`who` null). */
  line(text, who = null) {
    const el = document.createElement('p');
    if (who == null) { el.className = 'sys'; el.textContent = text; }
    else {
      el.className = who === this.me ? 'you' : '';
      el.innerHTML = `<b${who.ink && who !== this.me ? ` style="color: rgb(${rgb(who.ink)})"` : ''}>${esc(who === this.me ? 'You' : who.name)}</b> ${esc(text)}`;
    }
    el.addEventListener('animationend', (e) => { if (e.animationName === 'pt-feed-out') el.remove(); });
    this.$.feed.appendChild(el);
    while (this.$.feed.childElementCount > 3) this.$.feed.firstElementChild.remove();
    if (this.reduced) setTimeout(() => el.remove(), 6500);
  }

  // ---------------------------------------------------------------- who rides

  /** You, as the other device sees you: a name, a colour, a number per stop. */
  pack(p) { return { id: p.id, name: p.name, ink: p.ink, vals: Object.fromEntries(Object.entries(p.vals || {}).map(([k, v]) => [k, Math.round(v * 100) / 100])), bot: !!p.bot }; }
  unpack(o) {
    if (!o || typeof o !== 'object' || !o.id) return null;
    const vals = {};
    for (const [k, v] of Object.entries(o.vals || {})) if (/^[a-z]{2,12}$/.test(k) && Number.isFinite(Number(v))) vals[k] = Math.max(0, Number(v));
    const ink = Array.isArray(o.ink) && o.ink.length === 3 ? o.ink.map((c) => clampByte(c)) : INKS[hash(o.id) % 6];
    return { id: String(o.id).slice(0, 48), name: tidy(o.name) || 'Guest', ink, vals, bot: !!o.bot, pos: this.J.pos, at: this.J.at, pg: 0, busy: false };
  }

  /** Who you are on this ride. A guest rides with a year of their own (see the top of this file). */
  seatMe(guest) {
    const m = read(ME, null) || {};
    const seed = m.seed || this.tab;
    const id = `r-${seed}-${this.tab}`;
    const stops = this.J.stops || [];
    this.me = { id, name: tidy(myName()) || (guest ? 'Guest' : tidy(account.first || account.business)) || 'You', ink: INKS[hash(id) % 6], vals: guest ? vary(stops, `me:${seed}`) : headlines(stops), you: true };
    if (guest) this.mine();
  }

  /** A guest's own headlines on their own stops: the figure on each stop's first page is theirs. */
  mine() {
    if (!this.me || !this.net || this.net.host) return;
    for (const s of this.J.stops || []) {
      const v = this.me.vals[s.id];
      if (v == null) continue;
      s.value = v;
      if (s.pages && s.pages[0]) s.pages[0].value = v;
    }
  }

  /** A bot from the businesses a party starts with. */
  botFor(k = 0) {
    const Y = this.cb.year ? this.cb.year() : null, list = Y ? friends(Y) : [{ id: 'kestrel', name: 'Kestrel Supply' }];
    const f = list[k % list.length];
    const id = `bot-${f.id}`;
    let ink = INKS[hash(id) % 6];
    if (this.me && ink === this.me.ink) ink = INKS[(INKS.indexOf(ink) + 1) % 6];
    return { id, name: f.name, ink, vals: vary(this.J.stops || [], id), bot: true, pos: this.J.pos - 0.5, at: this.J.at, pg: this.J.pg, busy: false };
  }

  addBot(quiet = false) {
    if (!this.on || (this.net && !this.net.host)) return;
    if (this.other && !this.other.gone) return;
    this.bots = (this.bots || 0) + 1;
    this.setOther(this.botFor(this.bots - 1));
    if (!quiet) this.line(`${this.other.name} is a bot. It rides with you until someone opens your link.`);
    this.later(2.6, () => { if (this.other && this.other.bot) this.botSays(say('hello')); });
  }

  dropBot() {
    const o = this.other;
    if (!o || !o.bot) return;
    this.line(`${o.name} got off.`);
    this.setOther(null);
  }

  setOther(o) {
    if (this.other && !this.other.gone) this.other.gone = true;
    this.other = o;
    this.ask = null;
    if (this.game && this.game.vs && (!o || this.game.vs.id !== o.id)) this.game.abort();
    this.pinFor = null;
    this.draw();
    this.drawPlay();
  }

  // ---------------------------------------------------------------- sharing, and joining

  /** The room's name: this device's, kept, so the link can be given out before the room is open. */
  roomName() {
    let name = '';
    try { name = localStorage.getItem(KEEP) || ''; } catch (_) { /* private mode */ }
    if (!/^[a-z0-9]{6,12}$/.test(name)) { name = rand(); try { localStorage.setItem(KEEP, name); } catch (_) { /* fine */ } }
    return name;
  }

  link() { return roomLink(this.net && this.net.name ? this.net.name : this.roomName(), 'ride/'); }

  /** The button in the top row. Not shared: share it. Shared: the link again. */
  tapRide() {
    if (!this.on) return this.share();
    if (!this.net || this.net.host) this.offer();
  }

  /** Share the ride: the link goes out at once (the tap is still in hand), and the room opens behind it. */
  share() {
    if (!this.J.active) return;
    if (!this.on) {
      this.on = true;
      this.seatMe(false);
      this.open();
      this.load();
    }
    this.offer();
    if (!this.other) this.later(1.2, () => { if (this.on && !this.other) this.addBot(); });
    this.draw();
  }

  /** Give out the link: the share sheet where there is one, else the clipboard. */
  offer() {
    const url = this.link();
    if (this.cb.onLink) this.cb.onLink(url);
    if (navigator.share && COARSE) {
      navigator.share({ title: 'Ride with me', text: `${this.me && this.me.name !== 'You' ? this.me.name : 'Someone'} wants you on their ride through the year.`, url })
        .then(() => this.line('Sent. Whoever opens it rides beside you.'), (err) => { if (!err || err.name !== 'AbortError') this.copy(url); });
      return;
    }
    this.copy(url);
  }

  copy(url) {
    const done = () => this.line('Link copied. Whoever opens it rides beside you, live.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => this.line(`Send this link: ${url}`));
    else this.line(`Send this link: ${url}`);
  }

  /** Open this device's room. */
  open() {
    if (this.net) return;
    const room = new Room({
      message: (msg, from) => this.hear(msg, from),
      joined: (id, hello) => this.arrived(id, hello),
      left: (id) => this.departed(id),
      lost: () => this.hostGone(),
    }, { prefix: PREFIX, keep: KEEP });
    const net = this.net = { room, host: true, state: 'connecting', name: this.roomName() };
    room.host().then((name) => {
      if (this.net !== net) return;
      const was = net.name;
      net.state = 'open'; net.name = name;
      // (The name was taken, by this ride open in another tab: the link that went out leads nowhere. Say so.)
      if (was && name !== was) this.line('That link was in use. Tap your ride at the top to send the new one.');
    }, () => {
      if (this.net !== net) return;
      this.net = null; room.close();
      this.line('The live room would not open. Check the connection: your bot still rides with you.');
      this.draw();
    });
  }

  /** Get on someone's ride (a link was opened). */
  join(name) {
    if (!/^[a-z0-9]{6,12}$/.test(name || '')) return;
    this.leave();
    this.on = true;
    const room = new Room({
      message: (msg, from) => this.hear(msg, from),
      joined: () => {}, left: () => {},
      lost: () => this.hostGone(),
    }, { prefix: PREFIX, keep: KEEP });
    const net = this.net = { room, host: false, state: 'connecting', name };
    this.seatMe(true);
    this.load();
    this.draw();
    this.line('Getting on the ride…');
    room.join(name, { player: this.pack(this.me) }).then(() => {
      if (this.net !== net) return;
      net.state = 'open';
    }, () => {
      if (this.net !== net) return;
      this.leave();
      this.line('That ride has ended, or the link is old. This one is yours: Ride together sends a link.');
    });
  }

  /** Stop riding together: the room closes, the other train goes, the second line is taken up. */
  leave() {
    const N = this.net;
    this.net = null;
    if (N) N.room.close();
    if (this.game) this.game.abort();
    this.on = false;
    this.other = null;
    this.ask = null;
    this.J.waitFor = false;
    // A guest's stops go back to the year they are (the next opening computes them afresh in any case).
    if (this.rail) this.rail.begin(false);
    this.draw();
    this.drawPlay();
    this.hidePins();
  }

  /** Story closed (the overview, the reel, the party): the shared ride ends with it. */
  close() { if (this.on) this.leave(); this.rail = null; }

  live() { return !!(this.net && this.net.state === 'open' && this.net.room); }
  send(msg) { if (this.live() && !this.inbound) try { this.net.room.send({ ...msg, from: this.me && this.me.id }); } catch (_) { /* the next beat tells */ } }
  heard(fn) { const was = this.inbound; this.inbound = true; try { fn(); } finally { this.inbound = was; } }

  /** Host: someone opened the link. The bot gets off and they get on. */
  arrived(id, hello) {
    if (!this.on || !this.net || !this.net.host) return;
    const p = this.unpack(hello && hello.player);
    if (!p) return;
    p.id = id;
    const o = this.other;
    if (o && !o.gone && !o.bot && o.id !== id) { this.net.room.to(id, { t: 'full', from: this.me.id }); return; }
    if (p.ink.join() === this.me.ink.join() || INKS.findIndex((c) => c.join() === p.ink.join()) < 0) p.ink = INKS[(INKS.indexOf(this.me.ink) + 3) % 6];
    if (o && o.bot) this.line(`${o.name} got off.`);
    p.pos = this.J.pos - 0.8;
    this.setOther(p);
    this.line(`${p.name} is riding with you.`);
    this.net.room.to(id, { t: 'seat', from: this.me.id, host: this.pack(this.me), you: { ink: p.ink }, at: this.J.at, pg: this.J.pg, tally: [this.tally[1], this.tally[0]] });
    if (this.cb.sfx) this.cb.sfx.ui('invite');
  }

  /** Host: their device has gone. */
  departed(id) {
    if (!this.other || this.other.id !== id) return;
    this.line(`${this.other.name} got off.`);
    this.setOther(null);
  }

  /** Guest: the ride's own device has gone. The ride goes on, yours alone. */
  hostGone() {
    if (!this.net || this.net.host) return;
    const n = this.other ? this.other.name : 'They';
    this.leave();
    this.line(`${n} got off. The ride goes on: Ride together sends a link of your own.`);
  }

  /** Something from the other device. */
  hear(msg) {
    if (!this.on || !msg || typeof msg !== 'object') return;
    const o = this.other, J = this.J;
    if (msg.t === 'seat' && this.net && !this.net.host) {
      const h = this.unpack(msg.host);
      if (!h) return;
      if (Array.isArray(msg.you && msg.you.ink)) this.me.ink = msg.you.ink.map(clampByte);
      h.pos = J.pos;
      this.setOther(h);
      if (Array.isArray(msg.tally)) this.tally = [Number(msg.tally[0]) || 0, Number(msg.tally[1]) || 0];
      this.line(`You’re riding with ${h.name}.`);
      this.heard(() => { const i = Number(msg.at) | 0; if (i !== J.at) J.go(i); });
      return;
    }
    if (msg.t === 'full') { this.leave(); this.line('That ride already has two on it. This one is yours: Ride together sends a link.'); return; }
    if (!o || o.gone) return;
    if (msg.t === 'here') {
      o.pos = Number(msg.pos) || 0; o.at = Number(msg.at) | 0; o.pg = Number(msg.pg) | 0; o.busy = !!msg.busy; o.out = !!msg.out; o.seen = performance.now();
      return;
    }
    if (msg.t === 'go') {
      const i = Number(msg.i) | 0;
      // (Both trains may have set off for the same stop at once: one going already is not sent again.)
      if (i !== J.at && i >= 0 && i < J.n) this.heard(() => J.go(i));
      return;
    }
    if (msg.t === 'pg') {
      const i = Number(msg.i) | 0, p = Number(msg.p) | 0;
      if (i === J.at && p !== J.pg && !J.move) this.heard(() => J.page(p));
      return;
    }
    if (msg.t === 'say') { const t = tidy(msg.text, SAY_MAX); if (t) { this.line(t, o); if (this.cb.sfx) this.cb.sfx.ui('tap'); } return; }
    if (msg.t === 'emo') { if (REACTIONS.includes(msg.e) || /^\p{Extended_Pictographic}/u.test(msg.e || '')) this.emote(o, String(msg.e).slice(0, 4)); return; }
    if (msg.t === 'name') { const n = tidy(msg.name); if (n) { o.name = n; this.draw(); this.pinFor = null; } return; }
    if (msg.t === 'gm') this.gameMsg(msg);
  }

  /** The name you go by was changed (the slash menu). */
  renamed() {
    if (!this.me) return;
    const n = tidy(myName());
    if (!n) return;
    this.me.name = n;
    this.send({ t: 'name', name: n });
  }

  // ---------------------------------------------------------------- together

  /** Story went to stop i (a tap, a key, or by itself): the other train goes too. */
  went(i) { if (this.on && !this.inbound) this.send({ t: 'go', i }); }
  /** …turned a page. */
  turned(i, p) { if (this.on && !this.inbound) this.send({ t: 'pg', i, p }); }
  /** Story opened (again): a guest's stops carry their own headlines, and the second line is laid again. */
  opened() { if (this.on) this.mine(); this.rail = null; this.atStop = -1; }

  /** Whether you are doing something the other train should wait for. */
  busy() { const J = this.J; return !!(J.out || J.fact || J.overlay || J.down || this.game || this.ask || document.activeElement === this.$.say); }

  // ---------------------------------------------------------------- the other train, and the names on the trains

  /** duorail.js, the first time it is wanted (it brings the 3D code with it, which is already loaded by now). */
  load() {
    if (this.rails || this.loading) return;
    this.loading = import('./duorail.js').then((m) => { this.rails = m; }).catch((err) => { console.warn('[slashed] second line unavailable', err); });
  }

  /** Where the names go: over each train's roof at the stop the ride stands at, with that stop's figure. */
  pins(S, live) {
    const J = this.J, o = this.other, $ = this.$;
    const at = J.cap.stop === J.at && !J.move && J.cap.out <= 0 && !J.done ? J.at : -1;
    const s = at >= 0 ? J.stops[at] : null;
    const show = this.on && !!o && !o.gone && !!s && live && !!this.rail && !J.root.classList.contains('looking');
    $.pins.classList.toggle('on', show);
    if (!show) return;
    const key = `${at}|${o.id}|${o.name}|${this.me.name}`;
    if (this.pinFor !== key) {
      this.pinFor = key;
      const fmt = s.fmt || ((v) => String(Math.round(v)));
      const a = this.me.vals[s.id] ?? (s.pages ? s.pages[0].value : s.value), b = o.vals[s.id];
      const fill = (el, name, v, lead, by, ink) => {
        el.querySelector('b').textContent = name;
        el.querySelector('span').textContent = v == null ? '—' : fmt(v);
        el.querySelector('i').textContent = lead ? by : '';
        el.classList.toggle('lead', lead);
        el.style.setProperty('--c', rgb(ink));
      };
      // (An hour is not more or less than another: the clock's figures stand side by side with no lead.)
      const cmp = s.id !== 'clock' && b != null && Math.abs(a - b) / Math.max(a, b, 1e-9) > 0.03;
      fill($.me, 'You', a, cmp && a > b, cmp ? times(a, b) : '', this.me.ink);
      fill($.them, o.name.split(' ')[0], b, cmp && b > a, cmp ? times(b, a) : '', o.ink);
    }
    const w = this.rail.where(S), box = J.root.getBoundingClientRect();
    const place = (el, p) => {
      if (!p || p.behind || p.x < -40 || p.x > box.width + 40 || p.y < 60 || p.y > box.height) { el.classList.remove('up'); return null; }
      el.classList.add('up');
      return { el, x: p.x, y: p.y, w: el.offsetWidth || 90 };
    };
    const A = place($.me, w.me), B = place($.them, w.them);
    // Side by side, never one over the other: if they would meet, each steps aside from their middle.
    if (A && B && Math.abs(A.x - B.x) < (A.w + B.w) / 2 + 10 && Math.abs(A.y - B.y) < 46) {
      const mid = (A.x + B.x) / 2, gap = (A.w + B.w) / 4 + 6, left = A.x <= B.x;
      A.x = mid + (left ? -gap : gap); B.x = mid + (left ? gap : -gap);
      const y = Math.min(A.y, B.y); A.y = B.y = y;
    }
    for (const P of [A, B]) if (P) {
      const x = Math.max(P.w / 2 + 8, Math.min(box.width - P.w / 2 - 8, P.x));
      P.el.style.transform = `translate3d(${x.toFixed(1)}px, ${P.y.toFixed(1)}px, 0)`;
    }
  }

  hidePins() { this.$.pins.classList.remove('on'); }

  // ---------------------------------------------------------------- talk

  talk(text) {
    if (!this.on || !this.me) return;
    this.line(text, this.me);
    this.send({ t: 'say', text });
    const o = this.other;
    if (o && o.bot && Math.random() < 0.75) this.later(1.1 + Math.random() * 1.6, () => { if (this.other === o) this.botSays(Math.random() < 0.3 ? line('youRight', { you: this.me.name }) || say('reply') : say('reply')); });
  }

  emote(p, e) {
    const L = this.lane();
    this.fx.react(e, p === this.me ? { x: L.x, y: L.y - 26, top: L.top, mine: true } : { name: p.name.split(' ')[0], x: L.x - 14, y: L.y - 34, top: L.top });
  }

  /** Where reactions go up: a column at the right edge, from just over the bar to under the words. */
  lane() {
    const box = this.el.getBoundingClientRect(), bar = this.$.bar.getBoundingClientRect();
    const cap = this.J.root.querySelector('.jy-cap').getBoundingClientRect();
    return { x: bar.right - box.left - 18, y: bar.top - box.top - 14, top: Math.max(box.height * 0.36, cap.bottom - box.top + 10) };
  }

  react(btn) {
    if (!this.on || !this.me) return;
    const t = performance.now();
    if (t - (this.lastSent || 0) < 90) return;
    this.lastSent = t;
    btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
    this.emote(this.me, btn.dataset.e);
    this.send({ t: 'emo', e: btn.dataset.e });
    const o = this.other;
    if (o && o.bot && Math.random() < 0.35) this.later(0.8 + Math.random(), () => { if (this.other === o) this.emote(o, pick(persona(o.id).faves)); });
  }

  botSays(text) { const o = this.other; if (o && o.bot && text) this.line(text, o); }

  // ---------------------------------------------------------------- games (duogames.js)

  /** The stop the ride stands at, if its game can be played now. */
  playable() {
    const J = this.J, o = this.other;
    if (!this.on || !o || o.gone || this.game || J.move || J.done || J.cap.stop !== J.at) return null;
    const s = J.stops[J.at];
    return s && GAMES[s.id] && o.vals[s.id] != null ? s : null;
  }

  /** The chip under a stop's words: the game, an ask waiting on an answer, or one to answer. */
  drawPlay() {
    const p = this.play, s = this.playable(), o = this.other, A = this.ask;
    const on = !!s && !this.J.fact;          // (on every page of the stop; not over something touched)
    p.classList.toggle('on', on);
    p.classList.toggle('asked', !!(on && A));
    if (!on) return;
    const g = GAMES[s.id], label = !A ? `${GAME_NAME[g]} · vs ${o.name.split(' ')[0]}`
      : A.from === 'me' ? `Waiting for ${o.name.split(' ')[0]}…` : `${o.name.split(' ')[0]}: ${GAME_NAME[A.game]}? · Play`;
    const span = p.querySelector('span');
    if (span.textContent !== label) span.textContent = label;
    p.setAttribute('aria-label', label);
  }

  tapPlay() {
    const s = this.playable(), o = this.other;
    if (!s || !o) return;
    const A = this.ask;
    if (A && A.from === 'them') { this.send({ t: 'gm', k: 'yes', id: A.id }); this.ask = null; this.startGame(A.game, s, A.id, A.seed, false); return; }
    if (A && A.from === 'me') return;
    const id = rand(), seed = (Math.random() * 1e9) | 0, g = GAMES[s.id];
    if (o.bot) { this.startGame(g, s, id, seed, true); return; }
    this.ask = { id, game: g, stop: s.id, seed, from: 'me', t: 0 };
    this.send({ t: 'gm', k: 'ask', id, game: g, stop: s.id, seed });
    this.drawPlay();
  }

  gameMsg(msg) {
    const s = this.playable();
    if (msg.k === 'ask') {
      if (this.game || !s || s.id !== msg.stop || !GAME_NAME[msg.game]) { this.send({ t: 'gm', k: 'no', id: msg.id }); return; }
      this.ask = { id: String(msg.id), game: msg.game, stop: msg.stop, seed: Number(msg.seed) | 0, from: 'them', t: 0 };
      this.line(`wants to play ${GAME_NAME[msg.game]}.`, this.other);
      if (this.cb.sfx) this.cb.sfx.ui('invite');
      this.drawPlay();
      return;
    }
    if (msg.k === 'yes' && this.ask && this.ask.from === 'me' && this.ask.id === msg.id && s) { const A = this.ask; this.ask = null; this.startGame(A.game, s, A.id, A.seed, true); return; }
    if (msg.k === 'no' && this.ask && this.ask.id === msg.id) { this.ask = null; this.line('can’t play right now.', this.other); this.drawPlay(); return; }
    if (this.game && msg.id === this.game.id) this.game.hear(msg);
  }

  async startGame(kind, s, id, seed, lead) {
    const o = this.other, J = this.J;
    if (!o || this.game) return;
    const stub = this.game = { id, vs: o, abort: () => { this.game = null; }, hear: () => {} };
    let mod;
    try { mod = await import('./duogames.js'); } catch (err) { this.game = null; this.line('The game would not load.'); return; }
    if (this.game !== stub || this.other !== o) return;
    const mine = this.me.vals[s.id] ?? s.pages[0].value, theirs = o.vals[s.id];
    const was = J.overlay;
    J.overlay = true;
    J.letGo && J.letGo();
    this.drawPlay();
    this.game = mod.play({
      root: J.root.querySelector('.jy'), kind, id, seed, lead,
      stop: s, mine, theirs, fmt: s.fmt, me: this.me, them: o, reduced: this.reduced, sfx: this.cb.sfx,
      send: (m) => this.send({ t: 'gm', id, ...m }),
      end: (a, b, off) => {
        J.overlay = was;
        this.game = null;
        if (off) { this.line(`${GAME_NAME[kind]}: called off.`); this.drawPlay(); return; }
        if (a > b) this.tally[0]++; else if (b > a) this.tally[1]++;
        const t = this.tally;
        this.line(a > b ? `You won ${GAME_NAME[kind]}. ${t[0]}–${t[1]} on the ride.` : b > a ? `${o.name.split(' ')[0]} won ${GAME_NAME[kind]}. ${t[0]}–${t[1]} on the ride.` : `${GAME_NAME[kind]}: a tie. ${t[0]}–${t[1]} on the ride.`);
        if (o.bot && this.other === o) this.later(1.4, () => this.botSays(say(b > a ? 'won' : a > b ? 'lost' : 'level')));
        this.drawPlay();
      },
    });
    this.game.vs = o;
  }

  // ---------------------------------------------------------------- the bot

  /** A bot rides a little behind you, has a word at some stops, and now and then asks for a game. */
  botTick(dt) {
    const o = this.other, J = this.J;
    o.pos += (J.pos - o.pos) * (1 - Math.exp(-1.6 * dt));
    o.at = J.at; o.pg = J.pg; o.busy = !!this.game;
  }

  /** The ride has drawn up at stop i: a word about the two numbers from the bot, sometimes. */
  arrived2(i) {
    const o = this.other, s = this.J.stops[i];
    if (!o || o.gone || !s) return;
    this.pinFor = null;
    if (!o.bot) return;
    const a = this.me.vals[s.id] ?? s.pages[0].value, b = o.vals[s.id];
    if (b == null) return;
    const Q = persona(o.id);
    if (Math.random() < 0.45 + Q.chatty * 0.4) {
      this.later(2.2 + Math.random() * 1.8, () => {
        if (this.other !== o || this.J.at !== i) return;
        if (s.id === 'clock') this.botSays(pick(['night owl', 'morning person', 'we keep different hours']));
        else if (Math.abs(a - b) / Math.max(a, b, 1e-9) < 0.05) this.botSays(say('level'));
        else this.botSays(b > a ? say('ahead', times(b, a)) : say('behind', times(a, b)));
      });
    }
    if (Math.random() < 0.3 && GAMES[s.id]) {
      this.later(4 + Math.random() * 1.5, () => {
        if (this.other !== o || this.J.at !== i || this.game || this.ask) return;
        this.ask = { id: rand(), game: GAMES[s.id], stop: s.id, seed: (Math.random() * 1e9) | 0, from: 'them', t: 0 };
        this.botSays(say('play'));
        this.drawPlay();
      });
    } else if (Math.random() < 0.4) this.later(3 + Math.random() * 2, () => { if (this.other === o) this.emote(o, pick(Q.faves)); });
  }

  // ---------------------------------------------------------------- each frame

  /** Something to do a little later, on the ride's own clock. */
  later(sec, fn) { (this.cues || (this.cues = [])).push({ at: (this.now || 0) + sec, fn }); }

  tick(dt) {
    this.now = (this.now || 0) + dt;
    if (this.cues && this.cues.length) {
      const due = this.cues.filter((c) => c.at <= this.now);
      if (due.length) { this.cues = this.cues.filter((c) => c.at > this.now); for (const c of due) c.fn(); }
    }
    this.fx.tick(dt);
    const J = this.J, S = this.cb.stage ? this.cb.stage() : null;
    const live = !!S && S.shotName === 'rails' && !S.pending && !!S.state && !!S.state.K;
    // The second line: laid while the ride is shared, taken up once it is not.
    if (live && this.rails) {
      if (this.on && (!this.rail || this.rail.dropped || this.rail.st !== S.state)) { this.rail = this.rails.duoRail(S); if (this.rail) this.rail.begin(true); }
      if (this.rail && this.rail.st === S.state) {
        const o = this.other;
        this.rail.rider = this.on && o && !o.gone ? { id: o.id, pos: o.pos, ink: o.ink } : null;
        S.state.footPad = this.on ? 96 : 0;
        if (!this.on && this.rail.gone && this.rail.reach <= 0 && !this.rail.x2) { this.rail.remove(); this.rail = null; }
      }
    }
    if (!this.on) { this.hidePins(); return; }
    const o = this.other;
    if (o && o.bot) this.botTick(dt);
    // Five times a second, where you are and whether to wait for you.
    if ((this.beatT -= dt) <= 0) { this.beatT = BEAT; this.send({ t: 'here', pos: Math.round(J.pos * 1000) / 1000, at: J.at, pg: J.pg, busy: this.busy(), out: !!J.out }); }
    // The ride waits for whoever is busy: off the train, reading, typing, playing, or still deciding about a game.
    J.waitFor = !!(o && !o.gone && o.busy) || !!this.game || !!this.ask;
    // An ask nobody answers lapses.
    if (this.ask && (this.ask.t += dt) > 14) {
      const A = this.ask;
      this.ask = null;
      if (A.from === 'me') { this.line(`No answer. ${o ? o.name.split(' ')[0] : 'They'} must be busy.`); this.send({ t: 'gm', k: 'no', id: A.id }); }
      else this.send({ t: 'gm', k: 'no', id: A.id });
    }
    // Arriving at a stop.
    const here = J.cap.stop === J.at && !J.move ? J.at : -1;
    if (here !== this.atStop) { this.atStop = here; if (here >= 0) this.arrived2(here); }
    if (this.ask && this.ask.stop && J.stops[J.at] && J.stops[J.at].id !== this.ask.stop) this.ask = null;
    this.drawPlay();
    this.pins(S, live);
  }

  /** What the slash in the corner offers on the ride, added to Story's own. */
  menu(model) {
    if (!model || !this.J.active) return model;
    const o = this.other, acts = [];
    if (!this.on) acts.push({ label: 'Ride together', hint: 'Send a link: they ride beside you', gold: !(model.actions || []).some((x) => x.gold), fn: () => this.share() });
    else {
      if (!this.net || this.net.host) acts.push({ label: 'Send the ride’s link', fn: () => this.offer() });
      if (o && o.bot) acts.push({ label: `Send ${o.name} away`, fn: () => this.dropBot() });
      else if (!o && (!this.net || this.net.host)) acts.push({ label: 'Add a bot', fn: () => this.addBot() });
      acts.push({ label: 'Stop riding together', fn: () => { this.leave(); this.line('The ride is yours alone again.'); } });
    }
    return { ...model, actions: [...acts, ...(model.actions || [])] };
  }
}

function clampByte(c) { return Math.max(0, Math.min(255, Math.round(Number(c) || 0))); }
