// Wrapped — a live party room: people at one party from their own devices (together.js says what is sent).
//
// Whoever opens the party hosts a room; the Invite link carries its name (`?room=`), and whoever opens the link
// joins it. The devices talk to each other directly (WebRTC data channels, through PeerJS). PeerJS's free public
// server only introduces them (it sees the room name and connection details, never what is said); when two phones
// cannot reach each other directly it relays the encrypted traffic. Until the platform runs a room server of its own, that
// is the whole backend. Nothing here knows about the game: party.js decides what is sent.
//
// The host is the hub: guests talk to the host, and the host passes on what one guest says to the others.
//
// A closed tab does not always close its connections: the other side can go on seeing it open for half a minute or
// more. So both sides send a heartbeat every two seconds, and a line silent for twelve is taken as gone. A page that
// is closed says goodbye first, so leaving shows at once. A guest whose line drops without a goodbye (a phone that
// slept, a tunnel) knocks again a few times before giving up on the host.
//
// Old links. Story's shared ride and the sky party had rooms of their own kind (other prefixes, other names kept on
// the device). Now there is one kind of room; a host that once gave out links of the old kinds also answers on
// those old names (`alias`), so a link sent yesterday still reaches today's party, and a guest with an old link
// knocks on the old name first (`join` with a list of prefixes).
//
// When the host goes, the party need not end: whoever is next in line opens the room again under the same name
// (`host(name, { claim })`, retried while the old host's name is still held), and the others' knocks find it.
//
//   const room = new Room({ message(msg, from), joined(conn, hello), left(id), lost(why), dropped() })
//   await room.host()            → the room's name (kept on this device, so a link sent yesterday still works)
//   await room.host(name, { claim: ms })  → host under that name, trying for up to `claim` ms while it is held
//   room.alias(prefix, name)     host: answer on an old name too
//   await room.join(name, hello, prefixes, { patience, waiting }) → true once the host has the hello (each prefix
//                                tried in turn; a room not answering yet is knocked on again for `patience` ms)
//   room.send(msg)               host: to every guest; guest: to the host (who passes it on)
//   room.to(id, msg)             host: to one guest
//   room.cut(id, ms)             host: close one guest's line (someone turned away: a full party)
//   room.close()

const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/+esm';
const PREFIX = 'slashed-party-';
const KEEP = 'slashed.room';                   // this device's room name, when it hosts
const BEAT = 2000;                             // a heartbeat this often, both ways
const GRACE = 12000;                           // nothing heard for this long: that device has gone
const KNOCKS = 3;                              // a guest whose line dropped tries the host this many times

let lib = null;
export const loadPeer = () => (lib || (lib = import(LIB).then((m) => m.Peer || (m.default && m.default.Peer) || m.default)));
const load = loadPeer;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');

export const roomLink = (name, path = 'party/') => {
  const url = new URL(path, new URL('.', location.href));
  url.searchParams.set('room', name);
  return url.toString();
};

export class Room {
  /** (`opts`: another kind of room, with names of its own: { prefix, keep }. Story's shared ride is one, duo.js.) */
  constructor(cb, opts = {}) {
    this.cb = cb;
    this.prefix = opts.prefix || PREFIX;
    this.keepKey = opts.keep || KEEP;
    this.knocks = opts.knocks || KNOCKS;
    this.peer = null;
    this.aliases = [];                          // host: peers answering on old names (alias)
    this.prefixes = [this.prefix];              // guest: the prefixes the room's name was found under, in turn
    this.conns = new Map();                     // host: guest id → connection
    this.hub = null;                            // guest: the connection to the host
    this.isHost = false;
    this.name = '';
    this.hello = null;
    this.closed = false;
    this.timer = 0;
    this.bye = (e) => this.leave(e);
  }

  /** The heartbeat, and a goodbye when the page goes. */
  start() {
    if (this.timer || this.closed) return;
    this.timer = setInterval(() => this.beat(), BEAT);
    addEventListener('pagehide', this.bye);
  }

  beat() {
    if (this.closed) return;
    const now = Date.now();
    const lines = this.isHost ? [...this.conns.values()] : this.hub ? [this.hub] : [];
    // This page was asleep (a phone in a pocket): the silence was ours, so nobody is dropped for it. If the other side
    // gave up on us meanwhile, its closing the line says so.
    const slept = now - (this.lastBeat || now) > BEAT * 3;
    this.lastBeat = now;
    if (slept) lines.forEach((c) => { c.heard = Math.max(c.heard || 0, now - BEAT); });
    for (const c of lines) {
      if (now - (c.heard || now) > GRACE) { c.drop && c.drop(); continue; }
      if (c.open) try { c.send({ t: '~' }); } catch (_) { /* the next beat will tell */ }
    }
  }

  /** The page is going: tell everyone, so they do not wait for the silence. */
  leave(e) {
    if (this.closed) return;
    const lines = this.isHost ? [...this.conns.values()] : this.hub ? [this.hub] : [];
    for (const c of lines) if (c.open) try { c.send({ t: 'bye' }); } catch (_) { /* going anyway */ }
    if (!e || !e.persisted) this.close();
  }

  /**
   * Open a room on this device. Resolves with its name. `want`: a name to open it under (the party's own, taken
   * over when its host has gone), tried for up to `claim` ms while the server still holds it for the old host.
   */
  async host(want = null, { claim = 0 } = {}) {
    const Peer = await load();
    this.isHost = true;
    let name = '';
    if (want && /^[a-z0-9]{6,12}$/.test(want)) name = want;
    else {
      try { name = localStorage.getItem(this.keepKey) || ''; } catch (_) { /* private mode */ }
      if (!/^[a-z0-9]{6,12}$/.test(name)) { name = rand(); try { localStorage.setItem(this.keepKey, name); } catch (_) { /* fine */ } }
    }
    const open = (id) => new Promise((resolve, reject) => {
      const peer = new Peer(this.prefix + id, { debug: 0 });
      const fail = (err) => { peer.destroy(); reject(err); };
      peer.once('open', () => { peer.off('error', fail); resolve(peer); });
      peer.once('error', fail);
    });
    const t0 = Date.now();
    for (;;) {
      try { this.peer = await open(name); break; }
      catch (err) {
        if (!err || err.type !== 'unavailable-id') throw err;
        if (this.closed) throw new Error('closed');
        // Taking over a party's name: the old host's hold on it lapses a little after it has gone.
        if (want && Date.now() - t0 < claim) { await wait(1500); continue; }
        if (want) throw err;
        // The name is in use (this room is already open in another tab, or the server still holds it): a fresh one.
        name = rand();
        try { localStorage.setItem(this.keepKey, name); } catch (_) { /* fine */ }
        this.peer = await open(name);
        break;
      }
    }
    if (this.closed) { this.peer.destroy(); throw new Error('closed'); }
    this.name = name;
    this.peer.on('connection', (conn) => this.greet(conn));
    this.peer.on('disconnected', () => { if (!this.closed && this.peer && !this.peer.destroyed) this.peer.reconnect(); });
    this.peer.on('error', (err) => { if (err && err.type === 'peer-unavailable') return; });
    this.start();
    return name;
  }

  /**
   * Host: answer on an old name as well (`prefix` + `name`: a ride's or a sky's from before there was one kind of
   * room), so a link that went out under it still arrives here. Quietly does nothing if the name is held elsewhere.
   */
  async alias(prefix, name) {
    if (!this.isHost || this.closed || !/^[a-z0-9]{6,12}$/.test(name || '') || (prefix === this.prefix && name === this.name)) return;
    if (this.aliases.some((p) => p.id === prefix + name)) return;
    try {
      const Peer = await load();
      const peer = new Peer(prefix + name, { debug: 0 });
      peer.on('error', () => { /* held elsewhere, or the line dropped: an old link simply finds nobody */ });
      peer.on('connection', (conn) => this.greet(conn));
      peer.on('disconnected', () => { if (!this.closed && !peer.destroyed) try { peer.reconnect(); } catch (_) { /* gone */ } });
      if (this.closed) { peer.destroy(); return; }
      this.aliases.push(peer);
    } catch (_) { /* no alias: only today's links reach the room */ }
  }

  /** Host: a guest is knocking. Their first message is a hello; after that, everything is the game's. */
  greet(conn) {
    let id = null, done = false;
    const gone = () => {
      if (done) return;
      done = true;
      if (conn.open) conn.close();
      if (!id || this.conns.get(id) !== conn) return;
      this.conns.delete(id);
      if (!this.closed) this.cb.left && this.cb.left(id);
    };
    conn.heard = Date.now();
    conn.drop = gone;
    conn.on('data', (msg) => {
      conn.heard = Date.now();
      if (!msg || typeof msg !== 'object' || msg.t === '~') return;
      if (msg.t === 'bye') return gone();
      if (!id) {
        if (msg.t !== 'hello' || !msg.player || !msg.player.id) return;
        id = String(msg.player.id);
        const was = this.conns.get(id);
        if (was && was !== conn) was.close();
        this.conns.set(id, conn);
        this.cb.joined && this.cb.joined(id, msg);
        return;
      }
      msg.from = id;                            // a guest speaks only for themself (and only to the host: what goes on to the others, the host writes)
      this.cb.message && this.cb.message(msg, id);
    });
    conn.on('close', gone);
    conn.on('error', gone);
  }

  /**
   * Join the room called `name`, saying hello. Resolves once the host has it; rejects if there is nobody there.
   * `prefixes`: the kinds of room to knock on, in turn (an old link's own kind first, then today's).
   */
  async join(name, hello, prefixes = null, { patience = 0, waiting = null } = {}) {
    const Peer = await load();
    this.isHost = false;
    this.name = name;
    this.hello = hello;
    if (prefixes && prefixes.length) this.prefixes = prefixes;
    // `patience`: how long to go on knocking on a room that does not answer yet (ms). An invite is usually opened
    // while its sender's phone is in Messages, where their page sleeps and the room is shut until they come back: a
    // link opened then used to be refused at once, and the guest sat down at a table of their own. Now the guest
    // waits at the door (`waiting(k)` each time it is refused) and is let in the moment the host is back.
    const t0 = Date.now(), more = () => !this.closed && Date.now() - t0 < patience;
    for (let k = 0; ; k++) {
      try {
        this.peer = await new Promise((resolve, reject) => {
          const peer = new Peer({ debug: 0 });
          const fail = (err) => { peer.destroy(); reject(err); };
          peer.once('open', () => { peer.off('error', fail); resolve(peer); });
          peer.once('error', fail);
        });
        break;
      } catch (err) {
        if (!more()) throw err;
        if (waiting) waiting(k);
        await wait(Math.min(4000, 1200 + 600 * k));
      }
    }
    if (this.closed) { this.peer.destroy(); throw new Error('closed'); }
    this.peer.on('error', () => { /* each knock listens for its own */ });
    // The first prefix the room answers on is the one knocked on from then on.
    for (let k = 0, j = 0; ; k++) {
      try { await this.dial(); break; }
      catch (err) {
        if (this.closed) throw err;
        const nobody = err && (err.type === 'peer-unavailable' || err.message === 'timeout' || err.message === 'offline');
        if (nobody && k < this.prefixes.length - 1) { this.prefixes.push(this.prefixes.shift()); continue; }
        if (!nobody || !more()) throw err;
        // Nobody answering on any of its names yet: knock on them all again in a moment.
        if (waiting) waiting(j);
        await wait(Math.min(3500, 1500 + 400 * j++));
        k = -1;
      }
    }
    this.start();
    return true;
  }

  /** Guest: the signalling line is needed to knock; a phone that slept may have lost it. */
  awake() {
    const peer = this.peer;
    if (!peer || peer.destroyed) return Promise.reject(new Error('closed'));
    if (peer.open) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const ok = () => { clearTimeout(t); resolve(); };
      const t = setTimeout(() => { peer.off('open', ok); reject(new Error('offline')); }, 8000);
      peer.once('open', ok);
      if (peer.disconnected) try { peer.reconnect(); } catch (err) { clearTimeout(t); peer.off('open', ok); reject(err); }
    });
  }

  /** Guest: knock on the host's door and say hello. */
  async dial(patience = 15000) {
    await this.awake();
    if (this.closed) throw new Error('closed');
    return new Promise((resolve, reject) => {
      const conn = this.peer.connect(this.prefixes[0] + this.name, { reliable: true, serialization: 'json' });
      if (!conn) return reject(new Error('offline'));
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true; clearTimeout(timer); this.peer && this.peer.off('error', onErr);
        conn.close();
        reject(err);
      };
      const onErr = (err) => { if (err && err.type === 'peer-unavailable') fail(err); };
      const timer = setTimeout(() => fail(new Error('timeout')), patience);
      this.peer.on('error', onErr);
      conn.on('open', () => {
        if (settled) return;
        settled = true; clearTimeout(timer); this.peer && this.peer.off('error', onErr);
        if (this.closed) { conn.close(); return reject(new Error('closed')); }
        conn.heard = Date.now();
        this.hub = conn;
        // (A hello may be a function: a guest that knocks again after a sleep says where it is now, not where it was.)
        conn.send({ t: 'hello', ...(typeof this.hello === 'function' ? this.hello() : this.hello) });
        resolve(true);
      });
      conn.on('data', (msg) => {
        conn.heard = Date.now();
        if (!msg || typeof msg !== 'object' || msg.t === '~') return;
        if (msg.t === 'bye') return this.lose(conn, true);
        this.cb.message && this.cb.message(msg, msg.from || null);
      });
      const lost = () => { if (settled) this.lose(conn, false); else fail(new Error('closed')); };
      conn.drop = lost;
      conn.on('close', lost);
      conn.on('error', lost);
    });
  }

  /** Guest: the line to the host has closed or gone quiet. Unless the host said goodbye, knock again a few times. */
  async lose(conn, bye) {
    if (this.hub !== conn || this.closed) return;
    this.hub = null;
    if (conn.open) conn.close();
    // A line that closed without a goodbye is as often this device's doing as the host's (a phone in a pocket, a
    // page that hung for a moment, and the host stopped waiting for it): knock a few times before anyone concludes the host
    // has gone. A host that is there answers, and nothing else changes; one that has gone is refused at once.
    if (!bye) {
      for (let k = 0; k < 4 && !this.closed && !this.hub; k++) {
        try { await this.dial(6000); return; }
        catch (err) { if (err && err.type === 'peer-unavailable') break; await wait(800); }   // (refused: the host has gone)
      }
      if (this.closed || this.hub) return;
    }
    // (Whoever is next in line may open the room again under its name now: together.js.)
    const again = this.cb.dropped ? this.cb.dropped(bye) !== false : !bye;
    if (again && !this.closed) {
      for (let k = 0; k < this.knocks && !this.closed && !this.hub; k++) {
        await wait(bye ? 1200 + 600 * k : 0);
        try { await this.dial(); return; } catch (_) { await wait(1500 * (k + 1)); }
      }
    }
    if (!this.closed && !this.hub) this.cb.lost && this.cb.lost(bye ? 'bye' : 'host');
  }

  get guests() { return [...this.conns.keys()]; }

  /** Host: to every guest (but `except`). Guest: to the host. */
  send(msg, except = null) {
    if (this.closed) return;
    if (this.isHost) { for (const [id, c] of this.conns) if (id !== except && c.open) c.send(msg); }
    else if (this.hub && this.hub.open) this.hub.send(msg);
  }

  to(id, msg) {
    const c = this.conns.get(id);
    if (c && c.open) c.send(msg);
  }

  /**
   * Host: close one guest's line (after `ms`, so a last message sent to them, such as `full`, gets there first).
   * Their leaving is not reported: they were never let in.
   */
  cut(id, ms = 0) {
    const c = this.conns.get(id);
    if (!c) return;
    setTimeout(() => {
      if (this.conns.get(id) !== c) return;
      this.conns.delete(id);
      try { c.close(); } catch (_) { /* gone already */ }
    }, ms);
  }

  /** Host: to some guests (ids), the same message. */
  toMany(ids, msg) { for (const id of ids) this.to(id, msg); }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    this.timer = 0;
    removeEventListener('pagehide', this.bye);
    for (const c of this.conns.values()) c.close();
    this.conns.clear();
    if (this.hub) this.hub.close();
    this.hub = null;
    if (this.peer && !this.peer.destroyed) this.peer.destroy();
    this.peer = null;
    for (const p of this.aliases) if (!p.destroyed) p.destroy();
    this.aliases = [];
  }
}
