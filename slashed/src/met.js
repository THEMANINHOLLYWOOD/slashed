// Wrapped — friends: everyone you have been at a party with, kept on this device, each a tap from being with again.
//
// Nobody is asked to be friends for this list (crew.js keeps the friends people ask each other to be, for "who you
// see"). Whoever was a person in a party with you is kept here: their name, their type (the card they play with),
// their ink, and when you were last together. The list shows in the slash menu (together.js `friendsModel`) and on
// the overview (hub.js, `mount`), as a row of small cards; a tap on one takes you to them.
//
// WHERE THEY ARE NOW. "On Wrapped now" (presence.js) only lists the people at your own meeting point (25 at a time),
// so at any scale most friends are not on it. So each device that has been in a party also answers on a name of its
// own, made from its seed (`slashed-me-<seed>`, a PeerJS room like a party's: room.js): a friend's page asks that name
// and, if this page is open, it says where it is (overview, reel, Story, Spatial, party table) and the room of the party
// it is in. That is the same as presence sends everyone, and nothing of anyone's year. Asked only while a list of
// friends is on screen, a few at a time, and not again for a while. While someone's own data is on screen (`hide`) the
// name is not answered at all, as presence is closed then.
//
// A TAP: in a party, you go into it (together.js `join`, where they are); on Wrapped but in none, their page opens
// one and you go into that (as Join on "On Wrapped now"); not on, a line says so and when you were last together.
//
//   const met = new Met({ seed(), id(), me() → { name, at, room, n }, open({ by }), join(room, { w, by }), line(text) })
//   met.note(people)     the party's people now (together.js `s.people`): whoever is a person is kept
//   met.saw(list)        presence's list: whoever is a friend is on, there, now
//   met.list()           the friends, the latest together first: [{ s, name, type, ink, at }]
//   met.look()           ask where the first few are (while a list is shown)
//   met.go(seed)         go to them
//   met.mount(el)        the overview's row (hub.js) · met.on(fn): something changed · met.hide(on)
//
// Removable: delete `met.js`, its import and the `new Met` in main.js, the `friends` lines in together.js and menu.js
// and the friends part of hub.js.

import { Room, loadPeer } from './room.js';
import { TYPES } from './data.js';
import { TYPE_MARK, markSvg } from './marks.js';
import { esc } from './util.js';

const KEEP = 'slashed.met';
const PREFIX = 'slashed-me-';
const MOST = 48;                    // people kept
const SHOWN = 12;                   // cards in a row
const ASK = 8;                      // asked where they are, at most, each time a list is shown
const FRESH = 45000;                // an answer stands this long
const PLACE = { hub: 'Overview', reel: 'Reel', ride: 'Story', sky: 'Spatial', table: 'Party' };
const W = { reel: 'reel', ride: 'ride', sky: 'sky', table: 'table' };

const okSeed = (v) => typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v);
const okRoom = (v) => (typeof v === 'string' && /^[a-z0-9]{6,12}$/.test(v) ? v : '');
const tidy = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18);
const seedOf = (id) => { const m = /^u-([a-z0-9]+)-/.exec(String(id || '')); return m ? m[1] : ''; };
/** The name a device answers on: its seed, made the length a room's name is. */
const callOf = (seed) => (seed.length >= 6 ? seed.slice(0, 12) : `${seed}000000`.slice(0, 6));
const read = () => { try { const L = JSON.parse(localStorage.getItem(KEEP) || '[]'); return Array.isArray(L) ? L : []; } catch (_) { return []; } };
const write = (L) => { try { localStorage.setItem(KEEP, JSON.stringify(L)); } catch (_) { /* private mode: kept for this visit only */ } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** How long ago, in a few words. */
export function ago(t) {
  const s = Math.max(0, (Date.now() - (t || 0)) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 14) return `${Math.round(s / 86400)}d ago`;
  return `${Math.round(s / 86400 / 7)}w ago`;
}

/**
 * One friend as a small card: the mark of their type cut in gold with the type's name, their name, and where they are
 * (a dot in their ink when they are on). `item` is together.js `friendsModel`'s; `attrs` goes on the button.
 */
export function friendCard(f, i, attrs = '') {
  return `<button type="button" class="fc${f.on ? ' on' : ''}${f.busy ? ' busy' : ''}" style="--c:${f.ink};--i:${i}" ${attrs} aria-label="${esc(f.name)}, ${esc(f.typeName)}. ${esc(f.line)}. ${f.on ? 'Go to them' : 'See if they are on'}">
    <span class="fc-t"><svg viewBox="0 0 12 12" aria-hidden="true">${f.mark}</svg><em>${esc(f.typeName)}</em></span>
    <b class="fc-n">${esc(f.name)}</b>
    <span class="fc-w"><i aria-hidden="true"></i><span>${esc(f.line)}</span></span>
  </button>`;
}

export class Met {
  constructor(cb) {
    this.cb = cb;
    this.fns = [];
    this.seen = new Map();          // seed → { on, at, room, n, t } (what their page said, and when)
    this.asking = new Set();
    this.hidden = false;
    this.beacon = null;
    this.el = null;
    this.ink = (k) => '242,246,255';
    this.L = read().filter((f) => f && okSeed(f.s)).slice(0, MOST);
    if (this.L.length) this.answer();
  }

  on(fn) { this.fns.push(fn); }
  emit() { for (const fn of this.fns) try { fn(); } catch (_) { /* a listener's own trouble */ } this.draw(); }

  /** The friends, the latest together first. */
  list() { return this.L.slice(); }

  /** The party's people now: every person in it but you is kept (or kept up to date). */
  note(people) {
    if (this.hidden || !Array.isArray(people)) return;
    const mine = this.cb.seed(), now = Date.now();
    let changed = false;
    for (const p of people) {
      if (!p || p.bot) continue;
      const s = seedOf(p.id);
      if (!okSeed(s) || s === mine) continue;
      const type = p.yr && TYPES[p.yr.type] ? p.yr.type : 'operator';
      const name = tidy(p.name) || 'Guest', ink = Number.isFinite(p.ink) ? p.ink : 0;
      const j = this.L.findIndex((f) => f.s === s), was = j >= 0 ? this.L[j] : null;
      if (was && was.name === name && was.type === type && was.ink === ink && now - was.at < 60000) continue;
      if (was && name === 'Guest' && was.name !== 'Guest') continue;          // (someone not named yet keeps their old name)
      if (j >= 0) this.L.splice(j, 1);
      this.L.unshift({ s, name, type, ink, at: now });
      changed = true;
    }
    if (!changed) return;
    this.L = this.L.slice(0, MOST);
    write(this.L);
    this.answer();
    this.emit();
  }

  /** Presence's list: a friend on it is on, there, now (no need to ask their page). */
  saw(list) {
    if (!Array.isArray(list) || !this.L.length) return;
    const now = Date.now(), have = new Set(this.L.map((f) => f.s));
    let changed = false;
    for (const p of list) {
      const s = seedOf(p.id);
      if (!have.has(s)) continue;
      const was = this.seen.get(s);
      const at = { on: true, at: p.at || '', room: okRoom(p.room), n: p.n | 0, t: now };
      if (!was || !was.on || was.at !== at.at || was.room !== at.room || was.n !== at.n) changed = true;
      this.seen.set(s, at);
    }
    if (changed) this.emit();
  }

  /** Where each friend is, as it reads now: on (and where), not on, or not known yet. */
  where(s) {
    const w = this.seen.get(s);
    return w && Date.now() - w.t < FRESH * 4 ? w : null;
  }

  /** A friend as a card says it (together.js and the overview draw it the same way). */
  item(f, inkCss) {
    const w = this.where(f.s), type = TYPES[f.type] ? f.type : 'operator';
    const on = !!(w && w.on);
    const line = on ? (w.room && w.n > 1 ? `In a party · ${PLACE[w.at] || 'Wrapped'}` : `On now · ${PLACE[w.at] || 'Wrapped'}`) : `Together ${ago(f.at)}`;
    return { s: f.s, name: f.name, type, typeName: TYPES[type].name, mark: markSvg(TYPE_MARK[type]), ink: inkCss(f.ink), on, busy: this.asking.has(f.s) && !w, line };
  }

  /** Ask where the first few friends are (each one's page, by the name it answers on). */
  look() {
    if (this.hidden) return;
    const now = Date.now();
    const due = this.L.slice(0, ASK).filter((f) => !this.asking.has(f.s) && !(this.seen.get(f.s) && now - this.seen.get(f.s).t < FRESH));
    for (const f of due) {
      this.asking.add(f.s);
      this.ask(f.s).then((m) => {
        this.asking.delete(f.s);
        this.seen.set(f.s, m && !m.off ? { on: true, at: String(m.at || ''), room: okRoom(m.room), n: m.n | 0, t: Date.now() } : { on: false, t: Date.now() });
        if (m && tidy(m.name)) { const x = this.L.find((y) => y.s === f.s); if (x && x.name !== tidy(m.name)) { x.name = tidy(m.name); write(this.L); } }
        this.emit();
      });
    }
    if (due.length) this.draw();
  }

  /** Go to them: into their party, or one their page opens for you. */
  async go(s) {
    const f = this.L.find((x) => x.s === s);
    if (!f || this.hidden) return;
    let w = this.where(s);
    if (!w || !w.on || Date.now() - w.t > 8000) {
      this.asking.add(s); this.draw();
      const m = await this.ask(s);
      this.asking.delete(s);
      w = m && !m.off ? { on: true, at: String(m.at || ''), room: okRoom(m.room), n: m.n | 0, t: Date.now() } : { on: false, t: Date.now() };
      this.seen.set(s, w);
      this.emit();
    }
    if (!w.on) { this.cb.line(`${f.name} isn’t on Wrapped right now. You were last together ${ago(f.at)}.`); return; }
    let room = w.room;
    if (!room) {
      this.cb.line(`Asking ${f.name}’s page to open a party…`);
      const m = await this.ask(s, 'open');
      room = m && okRoom(m.room);
      if (!room) { this.cb.line(`${f.name} could not be reached.`); return; }
    }
    this.cb.join(room, { w: W[w.at] || '', by: f.name });
  }

  // ---------------------------------------------------------------- the name this device answers on

  /** Answer on this device's own name (once it has been in a party, and while nothing private is on screen). */
  answer() {
    if (this.beacon || this.hidden || !this.L.length) return;
    const seed = this.cb.seed();
    if (!okSeed(seed)) return;
    const room = this.beacon = new Room({ joined: (id, hello) => this.asked(room, id, hello) }, { prefix: PREFIX, keep: 'slashed.met.k' });
    // (held by another tab of this device: that tab answers)
    room.host(callOf(seed)).catch(() => { if (this.beacon === room) this.beacon = null; room.close(); });
  }

  /** A friend's page asks where this one is (and may ask it to open a party). */
  async asked(room, id, hello) {
    if (this.hidden) { room.to(id, { t: 'here', off: 1 }); room.cut(id, 800); return; }
    let me = this.cb.me();
    if (hello && hello.ask === 'open' && !me.room) {
      this.cb.open({ by: tidy(hello.by) });
      for (let k = 0; k < 16 && !this.cb.me().room; k++) await wait(500);
      me = this.cb.me();
    }
    room.to(id, { t: 'here', name: tidy(me.name), at: PLACE[me.at] ? me.at : '', room: okRoom(me.room), n: me.n | 0 });
    room.cut(id, 1500);
  }

  /** Ask a friend's page where it is: its answer, or null if nobody answers. One line out, shared by every ask. */
  async ask(s, what = '') {
    let P;
    try { P = await this.asker(); } catch (_) { return null; }
    this.askers = (this.askers || 0) + 1;
    const target = PREFIX + callOf(s);
    return new Promise((resolve) => {
      let done = false;
      const conn = P.connect(target, { reliable: true, serialization: 'json' });
      const end = (m) => {
        if (done) return;
        done = true; clearTimeout(timer); P.off('error', onErr);
        try { conn && conn.close(); } catch (_) { /* gone */ }
        if (--this.askers <= 0) this.idle();
        resolve(m);
      };
      const onErr = (err) => { if (err && err.type === 'peer-unavailable' && String(err.message || '').includes(target)) end(null); };
      const timer = setTimeout(() => end(null), what === 'open' ? 14000 : 7000);
      if (!conn) return end(null);
      P.on('error', onErr);
      conn.on('open', () => conn.send({ t: 'hello', player: { id: this.cb.id() }, ask: what, by: tidy(this.cb.me().name) }));
      conn.on('data', (m) => { if (m && m.t === 'here') end(m); });
      conn.on('close', () => end(null));
      conn.on('error', () => end(null));
    });
  }

  /** The line asks go out on: opened when first wanted, closed when nobody has asked for a while. */
  async asker() {
    clearTimeout(this.idleT);
    if (this.askPeer && !this.askPeer.destroyed) {
      if (this.askPeer.open) return this.askPeer;
      if (this.askOpen) return this.askOpen;
    }
    const Peer = await loadPeer();
    this.askOpen = new Promise((resolve, reject) => {
      const peer = this.askPeer = new Peer({ debug: 0 });
      const fail = (err) => { peer.destroy(); reject(err); };
      peer.once('open', () => { peer.off('error', fail); resolve(peer); });
      peer.once('error', fail);
    });
    try { return await this.askOpen; } finally { this.askOpen = null; }
  }
  idle() {
    clearTimeout(this.idleT);
    this.idleT = setTimeout(() => { if (!this.askers && this.askPeer) { this.askPeer.destroy(); this.askPeer = null; } }, 60000);
  }

  /** Someone's own data is on screen: nothing of this device goes out (the name is not answered), and back. */
  hide(on) {
    this.hidden = !!on;
    if (on && this.beacon) { this.beacon.close(); this.beacon = null; }
    if (!on) this.answer();
    this.draw();
  }

  // ---------------------------------------------------------------- the overview's row

  /** The overview's part for friends (hub.js): drawn while it is on the page, and each card a tap from them. */
  mount(el, inkCss) {
    if (inkCss) this.ink = inkCss;
    this.el = el || null;
    this.drawn = '';
    if (!el) return;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fs]');
      if (!b) return;
      b.classList.add('picked');
      setTimeout(() => b.classList.remove('picked'), 400);
      this.go(b.dataset.fs);
    });
    this.draw();
    if (this.L.length) this.look();
  }

  draw() {
    const el = this.el;
    if (!el || !el.isConnected) return;
    const items = this.hidden ? [] : this.L.slice(0, SHOWN).map((f) => this.item(f, this.ink));
    el.hidden = !items.length;
    if (!items.length) { el.innerHTML = ''; this.drawn = ''; return; }
    const on = items.filter((f) => f.on).length;
    const head = `<h3 class="sec"><span>Friends</span><i>${on ? `${on} on now` : String(items.length)}</i></h3>`;
    const sig = items.map((f) => f.s).join('|');
    if (sig !== this.drawn) {
      // A new row: the cards come in one after another.
      el.innerHTML = `${head}<div class="fcs" role="list">${items.map((f, i) => friendCard(f, i, `data-fs="${esc(f.s)}" role="listitem"`)).join('')}</div>`;
      this.drawn = sig;
      return;
    }
    // The same people: each card changes in place (no second entrance).
    el.querySelector('.sec').outerHTML = head;
    items.forEach((f) => {
      const b = el.querySelector(`[data-fs="${f.s}"]`);
      if (!b) return;
      b.classList.toggle('on', f.on); b.classList.toggle('busy', f.busy);
      b.querySelector('.fc-n').textContent = f.name;
      b.querySelector('.fc-w span').textContent = f.line;
    });
  }
}
