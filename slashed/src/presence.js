// Wrapped — who else is on Wrapped right now (for testing parties: everyone shows up in everyone's slash menu).
//
// There is no server of the brand's behind this yet. Visitors' pages are the meeting points: one holds a name everyone
// knows (`slashed-lobby-…`, a PeerJS room like a party's, room.js), the others connect to it, each says who they are
// and where, and it sends everyone the list. When that page goes, whoever is next opens the meeting point again and
// the rest find it. So the list is as good as the browsers that are open: fine for people trying parties out, not the
// way to run it for a launch (that wants a presence service of the brand's own).
//
// A meeting point holds at most `PER` people (its own page included): every one of them is a live line to that one
// page, which may be a phone. Whoever finds it full is told so (`full`) and goes on to the next one (`main002`,
// `main002x1`, `main002x2`, …), the first free one or the first nobody holds, which they then hold. So a hundred
// people make four or five meeting points of twenty-five, not one page holding a hundred lines, and each person
// sees the others at their own meeting point. (Load-tested Dec 10, 2026: with one meeting point, 120 visitors put
// 119 lines on one page, the 80 past the list's limit were never told who else was there, and after that page went
// it took the rest over 40 seconds to find each other again.)
//
// WHAT GOES OUT, to everyone else with the site open: the name you go by, an ink, which place you are in (overview,
// reel, Story, Spatial, party table), how many are in your party, and that party's room name (so one tap joins it).
// Nothing of the year. While someone's own data is on screen (`hide(true)`, main.js) this page is not in the list at
// all: the line is closed.
//
// WHAT ANYONE CAN DO from the list (together.js builds the rows): Join (go into their party; if they have none, their
// page opens one) and Bring (their page joins yours). Both happen on the other page without asking, which is what
// testing wants and a launch would not: see `ASK_FIRST`.
//
//   const presence = new Presence({ me() → { name, at, room, n }, bring({ room, w, by }), open({ by }) })
//   presence.people            everyone else: [{ id, name, ink, at, room, n }]
//   presence.on(fn)            the list changed
//   presence.tell()            who or where I am changed (cheap: sent only when it differs)
//   presence.bring(id, { room, w })   their page joins that party      presence.open(id)   their page opens a party
//   presence.hide(on)          out of the list (and back)
//
// Removable: delete the `new Presence(...)` statement in main.js and the menus stop listing people.

import { Room } from './room.js';

const PREFIX = 'slashed-lobby-';
const NAME = 'main002';            // the first meeting point (bump it and old tabs and new ones stop seeing each other)
const PER = 25;                    // people at one meeting point, its own page included; the next one takes the rest
const SPREAD = 12;                 // meeting points looked for at most (300 people)
const MOST = 40;                   // people listed (a meeting point holds fewer: an older one's list is cut here too)
const at = (k) => (k ? `${NAME}x${k}` : NAME);   // the k-th meeting point's name
const PLACES = ['hub', 'reel', 'ride', 'sky', 'table'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const okId = (v) => (typeof v === 'string' && /^[\w.:-]{1,48}$/.test(v) ? v : null);
const okRoom = (v) => (typeof v === 'string' && /^[a-z0-9]{6,12}$/.test(v) ? v : '');
const tidy = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18);
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// A device's own seed (together.js myId: `u-<seed>-<tab>`). Every tab has an id of its own, so the same person with
// two tabs open was listed twice, and their own other tabs were listed to them as other people to bring in.
const seedOf = (id) => { const m = /^u-([a-z0-9]+)-/.exec(String(id || '')); return m ? m[1] : ''; };
/** The list as it is shown: none of this device's own tabs, and one line per device (the one in a party, if any). */
function oneEach(list, me) {
  const mine = seedOf(me), by = new Map(), out = [];
  for (const p of list) {
    const k = seedOf(p.id) || p.id;
    if (p.id === me || (mine && k === mine)) continue;
    const had = by.get(k);
    if (had === undefined) { by.set(k, out.length); out.push(p); }
    else if (!out[had].room && p.room) out[had] = p;
  }
  return out;
}
function clean(o, id) {
  if (!o || typeof o !== 'object' || !id) return null;
  return { id, name: tidy(o.name) || 'Guest', ink: hash(id) % 6, at: PLACES.includes(o.at) ? o.at : '', room: okRoom(o.room), n: Math.max(0, Math.min(20, Math.round(Number(o.n) || 0))) };
}

export class Presence {
  constructor(cb, id) {
    this.cb = cb;
    this.id = id;
    this.people = [];
    this.fns = [];
    this.room = null;
    this.hub = false;
    this.hidden = false;
    this.sent = '';
    this.tries = 0;
    this.all = new Map();          // the meeting point's own list: id → person
    // Late, and by itself: nothing on the page waits for it.
    setTimeout(() => this.connect(), 2500);
    addEventListener('online', () => { if (!this.room && !this.hidden) this.again(400); });
  }

  on(fn) { this.fns.push(fn); }
  emit() { for (const fn of this.fns) try { fn(this.people); } catch (_) { /* a listener's own trouble */ } }

  mine() { return clean(this.cb.me(), this.id); }

  /**
   * Find a meeting point with room, the first one first; where nobody holds one, be it. Back after the meeting point
   * went: its own first (`this.k`), where the others from it are gathering again, then the rest in turn.
   */
  async connect() {
    if (this.room || this.hidden || this.busy) return;
    this.busy = true;
    const from = this.k || 0;
    for (let j = 0; j < SPREAD; j++) {
      const k = (from + j) % SPREAD;
      const got = await this.tryAt(k);
      if (got === 'full') continue;
      this.busy = false;
      if (got === 'in') this.k = k; else this.again();
      return;
    }
    this.busy = false;
    this.k = 0;
    this.again();
  }

  /** The k-th meeting point: 'in' (there, or now holding it), 'full' (on to the next), or 'no' (try again later). */
  async tryAt(k) {
    // Held by a page that did not answer (it has just gone): its name comes free in a moment. A few tries.
    for (let a = 0; a < 3; a++) {
      const got = await this.knock(k);
      if (got !== 'taken') return got;
      if (this.hidden) return 'no';
      await wait(800 + Math.random() * 700);
    }
    return 'no';
  }

  /**
   * One try at the k-th meeting point. Holding it is tried first: the signalling server answers at once when its name
   * is taken, while knocking on a name nobody holds takes it five seconds to say so, and a crowd arriving together
   * would wait that out at every meeting point in turn. Taken: knock, and the list comes at once, or `full` does.
   */
  async knock(k) {
    const mine = new Room({
      message: (m, from) => this.fromGuest(m, from),
      joined: (id, hello) => this.joined(id, hello),
      left: (id) => { if (this.all.delete(id)) this.spread(); },
    }, { prefix: PREFIX, keep: 'slashed.lobby' });
    try {
      await mine.host(at(k), { claim: 0 });
      if (this.hidden) { mine.close(); return 'no'; }
      this.room = mine; this.hub = true; this.tries = 0;
      this.all = new Map();
      this.spread();
      return 'in';
    } catch (err) {
      mine.close();
      if (this.hidden || !err || err.type !== 'unavailable-id') return 'no';
    }
    let verdict = null;
    const heard = new Promise((r) => { verdict = r; });
    const room = new Room({
      message: (m, from) => { if (m && (m.t === 'who' || m.t === 'full')) verdict(m.t); return this.hub ? this.fromGuest(m, from) : this.fromHub(m); },
      joined: (id, hello) => this.joined(id, hello),
      left: (id) => { if (this.all.delete(id)) this.spread(); },
      dropped: () => false,                       // (no knocking: the meeting point is looked for afresh, below)
      lost: () => { if (this.room === room) this.drop(true); },
    }, { prefix: PREFIX, keep: 'slashed.lobby' });
    try {
      await room.join(at(k), { player: { id: this.id }, me: this.mine() });
    } catch (_) {
      // Its name is held, but nobody answered: a page that has just gone (its name lapses in a moment). Again soon.
      room.close();
      return this.hidden ? 'no' : 'taken';
    }
    // (A meeting point of before says nothing to someone past its limit: after a few seconds that is taken as in.)
    const v = await Promise.race([heard, wait(5000).then(() => 'in')]);
    if (v === 'full' || this.hidden) { room.close(); return this.hidden ? 'no' : 'full'; }
    this.hub = false;
    this.room = room; this.tries = 0;
    this.sent = JSON.stringify(this.mine());
    return 'in';
  }

  /** The line has gone (the meeting point left): look again, the earlier names in the list first. */
  drop(lost = false) {
    const R = this.room;
    this.room = null; this.hub = false;
    if (R) R.close();
    const rank = Math.max(0, this.people.map((p) => p.id).concat(this.id).sort().indexOf(this.id));
    if (lost) this.again(300 + rank * 600 + Math.random() * 300);
  }

  again(ms = 0) {
    clearTimeout(this.againT);
    if (this.hidden) return;
    this.tries++;
    this.againT = setTimeout(() => this.connect(), ms || Math.min(20000, 1500 * this.tries) + Math.random() * 800);
  }

  // ---------------------------------------------------------------- the meeting point

  joined(id, hello) {
    if (!this.hub || !this.room) return;
    if (this.all.size >= PER - 1 && !this.all.has(id)) { this.room.to(id, { t: 'full' }); this.room.cut(id, 1500); return; }
    const p = clean(hello && hello.me, okId(id));
    if (!p) return;
    this.all.set(p.id, p);
    this.spread();
  }

  fromGuest(m, from) {
    if (!this.hub || !m || typeof m !== 'object') return;
    if (m.t === 'me') {
      const p = clean(m.me, okId(from));
      if (p && this.all.has(p.id)) { this.all.set(p.id, p); this.spread(); }
      return;
    }
    if (m.t === 'bring' || m.t === 'open') {
      const to = okId(m.to), by = this.all.get(from);
      if (!to || !by) return;
      const out = { t: m.t, by: by.name, room: okRoom(m.room), w: PLACES.includes(m.w) ? m.w : '' };
      if (to === this.id) this.asked(out); else this.room.to(to, out);
    }
  }

  /** The meeting point: everyone hears the list (at most once per 200 ms). */
  spread() {
    this.see();
    if (this.spreadT) return;
    this.spreadT = setTimeout(() => {
      this.spreadT = 0;
      if (!this.hub || !this.room) return;
      const me = this.mine();
      this.room.send({ t: 'who', list: [...(me ? [me] : []), ...this.all.values()] });
    }, 200);
  }

  // ---------------------------------------------------------------- everyone

  fromHub(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'who' && Array.isArray(m.list)) {
      this.people = oneEach(m.list.slice(0, MOST + 1).map((o) => clean(o, okId(o && o.id))).filter(Boolean), this.id);
      this.emit();
      return;
    }
    if (m.t === 'bring' || m.t === 'open') this.asked({ t: m.t, by: tidy(m.by) || 'Someone', room: okRoom(m.room), w: PLACES.includes(m.w) ? m.w : '' });
  }

  see() {
    if (!this.hub) return;
    this.people = oneEach([...this.all.values()], this.id);
    this.emit();
  }

  /** Someone asked this page to join their party, or to open one for them to join. */
  asked(m) {
    if (this.hidden) return;
    if (m.t === 'bring' && m.room && this.cb.bring) this.cb.bring({ room: m.room, w: m.w, by: m.by });
    else if (m.t === 'open' && this.cb.open) this.cb.open({ by: m.by });
  }

  /** Who or where I am may have changed: said only if it has. */
  tell() {
    if (!this.room || this.hidden) return;
    const me = this.mine(), sig = JSON.stringify(me);
    if (sig === this.sent) return;
    this.sent = sig;
    if (this.hub) this.spread(); else this.room.send({ t: 'me', me });
  }

  bring(id, { room, w = '' } = {}) { this.ask('bring', id, { room, w }); }
  open(id) { this.ask('open', id, {}); }
  ask(t, id, o) {
    if (!this.room || !okId(id)) return;
    if (this.hub) { if (this.all.has(id)) this.room.to(id, { t, by: (this.mine() || {}).name || 'Someone', room: okRoom(o.room), w: PLACES.includes(o.w) ? o.w : '' }); }
    else this.room.send({ t, to: id, ...o });
  }

  /** Wait (a few seconds at most) for someone in the list to have a party open; resolves with its room name or ''. */
  async roomOf(id, ms = 9000) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(250)) {
      const p = this.people.find((x) => x.id === id);
      if (!p) return '';
      if (p.room) return p.room;
    }
    return '';
  }

  /** Out of the list (their own data is on screen), and back in. */
  hide(on) {
    on = !!on;
    if (on === this.hidden) return;
    this.hidden = on;
    clearTimeout(this.againT);
    if (on) { const R = this.room; this.room = null; this.hub = false; if (R) { R.leave(); R.close(); } this.people = []; this.all = new Map(); this.emit(); }
    else this.again(600);
  }
}
