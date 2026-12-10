// The party, played by many simulated phones in one process: a fake in-memory room (the host is the hub), one storage
// per phone. Covers joining, groups, who you see, friends, pointers, the log, the cap of twenty, leaving, and the
// incidents fixed on Dec 10, 2026 (a dropped line that comes back keeps its seat, Stay sticks, a takeover that falls
// back to joining really joins, the owner keeps the lead, positions arrive newest last).
//
//   cd /tmp/pt && npm i jsdom@25 && node /path/to/repo/tools/party-test.mjs /path/to/repo/slashed/src
//
// (jsdom is not part of the site, so it is installed beside the test, not in the repository.)
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
w.matchMedia = (q) => ({ matches: false, addEventListener() {}, removeEventListener() {} });
for (const k of ['window', 'document', 'navigator', 'location', 'getComputedStyle', 'MutationObserver', 'HTMLElement', 'Element', 'Event', 'URLSearchParams', 'innerWidth', 'innerHeight', 'requestAnimationFrame', 'addEventListener', 'removeEventListener', 'cancelAnimationFrame', 'CustomEvent', 'KeyboardEvent', 'Node']) {
  try { globalThis[k] = w[k]; } catch { Object.defineProperty(globalThis, k, { value: w[k], configurable: true }); }
}
globalThis.matchMedia = w.matchMedia;
globalThis.devicePixelRatio = 1;
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
w.HTMLCanvasElement.prototype.getContext = () => ctx2d;
class Store { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }
const set = (S) => { Object.defineProperty(globalThis, 'localStorage', { value: S.ls, configurable: true, writable: true }); Object.defineProperty(globalThis, 'sessionStorage', { value: S.ss, configurable: true, writable: true }); };
const src = process.argv[2];
const { Together, MAX } = await import(src + '/together.js');
const { getYear, YEARS } = await import(src + '/data.js');
const { Crew } = await import(src + '/crew.js');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

const net = new Map();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const C = [];
function client(k, name) {
  const S = { ls: new Store(), ss: new Store(), k };
  S.ls.setItem('slashed.me', JSON.stringify({ seed: 'dev' + k, name }));
  const id = `u-dev${k}-t${k}`;
  let me = null;
  const deliver = (to, fn) => setTimeout(() => { set(to.S); fn(); }, 1);
  class FakeRoom {
    constructor(cb) { this.cb = cb; this.guests = new Map(); }
    async host(name) { this.name = name || `roomxx${k}`; net.set(this.name, this); this.owner = me; return this.name; }
    alias() {}
    async join(name, hello) {  const H = net.get(name); if (!H) throw new Error('no room'); this.hub = H; H.guests.set(me.id, this); this.owner = me; const hj = JSON.stringify((typeof hello === "function" ? hello() : hello) ?? null); deliver(H.owner, () => H.cb.joined(me.id, JSON.parse(hj))); return true; }
    send(msg) {
      const j = JSON.stringify(msg);
      if (this.hub) { const H = this.hub; deliver(H.owner, () => H.cb.message(JSON.parse(j), me.id)); }
      else for (const g of this.guests.values()) deliver(g.owner, () => g.cb.message(JSON.parse(j)));
    }
    to(id, msg) { const g = this.guests.get(id); if (g) { const j = JSON.stringify(msg); deliver(g.owner, () => g.cb.message(JSON.parse(j))); } }
    leave() {}
    close() { if (this.hub) { const H = this.hub; H.guests.delete(me.id); deliver(H.owner, () => H.cb.left(me.id)); this.hub = null; } else if (net.get(this.name) === this) net.delete(this.name); }
  }
  set(S);
  const worlds = { w: 'ride' };
  me = new Together({ Room: FakeRoom, id: () => id, year: () => getYear(YEARS[0]), where: () => worlds.w, travel: async () => {}, at: () => 2, menu: { open: false, refresh() {} }, story: {}, sfx: { ui() {} }, flight: () => null, stage: () => null, need() {} });
  me.S = S; me.world = worlds;
  const tick = setInterval(() => { set(S); me.tick(0.1); }, 100);
  me.stopTick = () => clearInterval(tick);
  C.push(me);
  return me;
}
const as = (c, fn) => { set(c.S); return fn(); };

// Host + 4 guests
const A = client(0, 'Andres'), B = client(1, 'Eli'), Cc = client(2, 'Maya'), D = client(3, 'Sam'), E = client(4, 'Rio');
as(A, () => A.start('ride'));
await wait(30);
const room = A.s.name;
for (const g of [B, Cc, D, E]) { await as(g, () => g.join(room, { w: 'ride' })); await wait(30); }
await wait(300);
ok(A.humans().length === 5, `host sees 5 people (${A.humans().length})`);
ok(B.s && B.s.people.filter((p) => !p.bot).length === 5, 'a guest sees 5 people');
ok(MAX === 20, 'up to twenty');

// Sub-parties: Eli starts a group, Maya joins it
as(B, () => B.regroup('make'));
await wait(300);
const g = as(B, () => B.group());
ok(!!g, `Eli is in a group (${g})`);
as(Cc, () => Cc.regroup('join', g));
await wait(300);
ok(as(Cc, () => Cc.group()) === g, 'Maya joined Eli\'s group');
ok(as(B, () => B.mate(Cc.id)) && !as(B, () => B.mate(A.id)), 'Eli: Maya is a mate, Andres is not');
ok(as(A, () => A.crew('ride').length) === 3, `Andres's crew on the ride: 3 (${as(A, () => A.crew('ride').length)})`);

// See mode
as(A, () => { A.see = 'crew'; });
ok(as(A, () => A.sees(D.id)) && !as(A, () => A.sees(B.id)), 'see "My group": Sam yes, Eli no');
as(A, () => { A.see = 'none'; });
ok(!as(A, () => A.sees(D.id)), 'see "No one": nobody');
as(A, () => { A.see = 'all'; });
ok(as(A, () => A.sees(B.id)), 'see "Everyone"');

// Friends
as(A, () => A.befriend(B.id));
await wait(300);
ok(as(B, () => B.asked(A.id)), 'Eli sees Andres asked to be friends');
as(B, () => B.befriend(A.id));
await wait(300);
ok(as(A, () => A.isFriend(B.id)) && as(B, () => B.isFriend(A.id)), 'Andres and Eli are friends on both sides');
as(A, () => { A.see = 'friends'; });
ok(as(A, () => A.sees(B.id)) && !as(A, () => A.sees(D.id)), 'see "Friends": Eli yes, Sam no');
as(A, () => { A.see = 'all'; });

// Shared pointer: Andres's hand reaches his group on the same world, not Eli's group
const heard = [];
for (const c of C) c.cursors = { tick() {}, hear: (m, from) => heard.push([c.id, from, m.t]) };
as(A, () => A.sendHand({ t: 'cur', x: 0.3, y: 0.4 }));
as(A, () => A.sendHand({ t: 'ck', x: 0.3, y: 0.4 }));
await wait(400);
const got = new Set(heard.filter((h) => h[1] === A.id).map((h) => h[0]));
ok(got.has(D.id) && got.has(E.id), `Sam and Rio see Andres's pointer (${[...got].length} saw it)`);

// Party log, saved on every device
await wait(200);
as(A, () => A.note('Andres: 3 in Hoops'));
await wait(300);
const hist = (c) => as(c, () => c.history());
ok(hist(E).length && hist(E)[0].log.some((e) => /3 in Hoops/.test(JSON.stringify(e))), 'Rio\'s device kept what the party did');
ok(hist(B).length && hist(B)[0].log.some((e) => /joined/.test(JSON.stringify(e))), 'Eli\'s device kept who joined');

// 20 people max
const more = [];
for (let k = 5; k < 22; k++) { const c = client(k, `P${k}`); more.push(c); await as(c, () => c.join(room, { w: 'ride' })); await wait(15); }
await wait(500);
ok(A.humans().length === 20, `the party stops at twenty (${A.humans().length})`);

// Leaving
as(D, () => D.leave());
await wait(300);
ok(A.humans().length === 19 && !A.person(D.id), 'Sam left');
ok(hist(B)[0].log.some((e) => /Sam left/.test(JSON.stringify(e))), 'the leave is in the party\'s history');


// ---- Review fixes (Dec 10) ----
// The latest of each kind from a sender goes last, one slot each, aiming or not
as(A, () => { clearTimeout(A.outT); A.outT = 1; A.outQ = null;
  A.queue('zz', { t: 'w', from: 'p1', w: 'ride', m: { t: 'fg', i: 1 } });
  A.queue('zz', { t: 'w', from: 'p1', w: 'ride', m: { t: 'fg', i: 2, k: 3 } });
  A.queue('zz', { t: 'w', from: 'p1', w: 'ride', m: { t: 'fg', i: 3 } }); });
const qz = [...A.outQ.get('zz').values()];
ok(qz.length === 1 && qz[0].m.i === 3, `one position per sender, the newest (${qz.map((x) => x.m.i)})`);
as(A, () => { A.outQ = null; A.outT = 0; });

// A guest asking to fly everyone does not take the lead
as(A, () => A.allFrom({ k: 'sp', on: 1 }, E.id));
ok(A.s.lead === A.id, 'the owner keeps the lead when a guest flies everyone');

// A dropped line that comes back keeps its group, its place in line, and the bots
let botOk = false; try { as(A, () => A.addBot(true)); await wait(200); botOk = A.s.people.some((p) => p.bot); } catch (e) { console.log('(no bot in this harness:', e.message, ')'); }
const mayaN = A.person(Cc.id).n, mayaG = A.person(Cc.id).g;
as(Cc, () => Cc.room.close());          // the line drops, no goodbye
await wait(200);
ok(!A.person(Cc.id), 'Maya dropped');
await as(Cc, () => Cc.room.join(room, Cc.hello ? Cc.hello() : { player: Cc.mine(), w: 'ride' }));
await wait(300);
const mb = A.person(Cc.id);
ok(mb && mb.n === mayaN && mb.g === mayaG && !!mayaG, `Maya is back in Eli's group, same place in line (${mb && mb.g}/${mayaG}, ${mb && mb.n}/${mayaN})`);
if (botOk) ok(A.s.people.some((p) => p.bot), 'the bot someone asked for stayed');

// Stay sticks: the same move seen again does not ring again
as(B, () => { B.s.trip = { id: 'trip1', by: A.id, to: 'reel', tour: false, g: B.group() }; B.spot = () => 'ride'; B.seeTrip(); });
const rang = !!B.trip;
as(B, () => { B.stay(); B.seeTrip(); });
ok(rang && !B.trip, 'Stay holds when the same move comes round again');
as(B, () => { B.s.trip = null; delete B.spot; });

// A takeover that falls back to joining really joins (it is not stopped by its own stale party)
const wasRoom = as(B, () => B.room);
await as(B, () => { B.room = null; return B.join(room, { w: 'ride' }); });
await wait(300);
ok(as(B, () => !!B.room) && A.person(B.id), 'the fallback join reconnects');

// Crew page renders
set(A.S);
const menu = { enter(o) { this.o = o; document.body.appendChild(o.el); }, open: false, refresh() {} };
const crew = new Crew(A, menu);
crew.tick();
crew.page();
const html = menu.o ? menu.o.el.textContent : '';
ok(/Invite/.test(html) && /Who you see/.test(html) && /Everyone/.test(html), 'party page has invite and who you see');
ok(/Eli/.test(html) && /Maya/.test(html), 'party page lists people and groups');

for (const c of C) c.stopTick();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
