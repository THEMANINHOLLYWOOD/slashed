// The court games (slashed/src/court.js), played by several simulated phones in one process: no 3D court is built,
// the balls are set by hand, and each phone's party is a stub that delivers the ride's messages to the others. Covers
// the incidents fixed on Dec 10, 2026: who-you-see split the game (two keepers, two scores), a newcomer took the ball
// over and reset the score and the hole, a new match kept the old score on the others' phones, a word from the keeper
// sent before a shot pulled the ball back, a lost point pulled a golfer's own total down, bowling pins fell
// differently on each phone, an own goal counted for nobody, and the teams were dealt again whenever anyone came.
// (Played at soccer, the one game left with a shared ball and a keeper; hoops gives everyone their own ball: 11.)
//
//   cd /tmp/pt && npm i jsdom@25 three@0.170.0 && node /path/to/repo/tools/court-test.mjs /path/to/repo/slashed/src /tmp/pt/node_modules
//
// (jsdom and three are not part of the site's build, so they are installed beside the test, not in the repository.)
import { register } from 'node:module';
const src = process.argv[2], mods = process.argv[3];
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec === 'three') return { url: 'file://${mods}/three/build/three.module.js', shortCircuit: true };
  if (spec.startsWith('three/')) return { url: 'file://${mods}/three/' + spec.slice(6) + (spec.endsWith('.js') ? '' : '.js'), shortCircuit: true };
  return next(spec, ctx);
}`));
const { createRequire } = await import('node:module');
const { JSDOM } = createRequire(mods + '/../x.js')('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
for (const k of ['window', 'document', 'navigator', 'location', 'getComputedStyle', 'HTMLElement', 'Element', 'Event', 'MutationObserver', 'ResizeObserver', 'URLSearchParams', 'KeyboardEvent', 'requestAnimationFrame', 'addEventListener', 'removeEventListener', 'cancelAnimationFrame', 'CustomEvent', 'Node', 'innerWidth', 'innerHeight']) {
  try { globalThis[k] = w[k]; } catch { Object.defineProperty(globalThis, k, { value: w[k], configurable: true }); }
}
globalThis.matchMedia = w.matchMedia;
class Store { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }
Object.defineProperty(globalThis, 'localStorage', { value: new Store(), configurable: true, writable: true });
Object.defineProperty(globalThis, 'sessionStorage', { value: new Store(), configurable: true, writable: true });
w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({})), set: (t, k, v) => { t[k] = v; return true; } });

const { Court } = await import(src + '/court.js');
const THREE = await import('three');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

// ---------------------------------------------------------------- phones

let people = [], phones = [], held = [], clock = 0, lag = 0;
function phone(id, n, see = 'all') {
  people.push({ id, n, name: `P${n} ${id}`, ink: n % 6, g: 'g1' });
  const T = {
    on: true, id, s: { get people() { return people; } }, see,
    person: (x) => people.find((p) => p.id === x) || null,
    mate: (x) => { const p = people.find((q) => q.id === x); return !!p && p.g === 'g1'; },
    sees: (x) => x === id || T.see === 'all',
    listen(ch, fn) { this.fn = fn; },
    send(ch, m) { const out = JSON.parse(JSON.stringify(m)); for (const P of phones) if (P.T !== T && P.T.fn && !P.cut && !phones.find((q) => q.id === id).cut) held.push([P, out, id, clock + lag]); },
    note() {},
  };
  const J = { out: true, active: true };
  const C = new Court(J, { together: T, sfx: { ui() {} } });
  C.st = { fig: { x: 0, z: -1.5, yaw: 0, v: 0, y: 0, mode: 'out' }, site: [] };
  const P = { id, T, J, C };
  phones.push(P);
  return P;
}
function court(P, sport, balls = true) {
  const C = P.C;
  C.i = 0; C.sport = sport; C.live = true;
  if (sport === 'hoops') { C.g = new THREE.Group(); C.owned = []; return; }
  if (balls && !C.balls.has('')) C.balls.set('', { p: [0, 0.05, -1.7], v: [0, 0, 0], r: 0.032, bounce: 0.6, roll: 1.2, h: '', mesh: null, by: '', x2: false, rest: 0, scored: false, sunk: false });
}
/** Every phone a frame on: messages delivered first (all of them, or those `keep` says), its figure to the others. */
function frame(dt = 1 / 60, keep = () => true) {
  clock += dt;
  const now = held.filter((h) => h[3] <= clock + 1e-9); held = held.filter((h) => h[3] > clock + 1e-9);
  for (const [P, m, from] of now) { if (keep(P, m, from)) P.C.hear(m, from); }
  for (const P of phones) {
    const C = P.C;
    C.now += dt;
    if (P.J.out && C.i >= 0) { C.beatT = (C.beatT || 0) - dt; if (C.beatT <= 0) { C.beatT = 1 / 6; const F = C.st.fig; C.send({ t: 'fg', i: C.i, x: F.x, z: F.z, a: 0, v: 0 }); } }
    if (C.i < 0) continue;
    C.step(dt); C.keep(dt); C.matchTick(dt);
  }
}
const run = (s, keep) => { for (let t = 0; t < s; t += 1 / 60) frame(1 / 60, keep); };
const reset = () => { for (const P of phones) { P.C.el.remove(); } people = []; phones = []; held = []; lag = 0; };
const scoreOf = (P) => { const t = [0, 0]; for (const [id, n] of P.C.pts) t[P.C.team(id)] += n; return t.join(':'); };

// ---------------------------------------------------------------- 1. who you see doesn't split the game

{
  const A = phone('a', 1), B = phone('b', 2, 'none'), C = phone('c', 3);
  for (const P of phones) court(P, 'soccer');
  run(1.5);
  const keepers = phones.map((P) => P.C.keeper());
  ok(new Set(keepers).size === 1 && keepers[0] === 'a', `one keeper on every phone, "No one" on one of them (${keepers.join(',')})`);
  ok(phones.every((P) => P.C.players().length === 3), 'every phone counts all three players');
  const teams = phones.map((P) => ['a', 'b', 'c'].map((id) => P.C.team(id)).join(''));
  ok(new Set(teams).size === 1, `the same teams everywhere (${teams.join(' / ')})`);
  // B (who sees no one) scores: the keeper rules it, and every phone shows the same.
  const b = A.C.balls.get(''); b.by = 'b'; A.C.score('b', 2, 'Goal');
  run(0.6);
  const s = phones.map(scoreOf);
  ok(new Set(s).size === 1 && s[0] !== '0:0', `the same score on every phone (${s.join(' / ')})`);
  ok(B.C.pts.get('b') === 2, 'the scorer who sees no one has their points');
  reset();
}

// ---------------------------------------------------------------- 2. a newcomer doesn't take the game over

{
  const A = phone('a', 5), B = phone('b', 6);
  for (const P of phones) court(P, 'golf', false);
  A.C.k = 3; run(1);
  ok(B.C.k === 3, 'the second player is on the keeper\'s hole');
  A.C.pts.set('a', 7); run(0.5);
  // Someone who joined the party first (a lower number) walks on.
  const N = phone('n', 1); court(N, 'golf', false);
  run(2);
  ok(phones.every((P) => P.C.keeper() === 'a'), `the keeper stays the keeper (${phones.map((P) => P.C.keeper()).join(',')})`);
  ok(phones.every((P) => P.C.k === 3), `nobody sent back to hole 1 (${phones.map((P) => P.C.k).join(',')})`);
  ok(phones.every((P) => P.C.pts.get('a') === 7), 'the score survives someone walking on');
  // The keeper goes: everyone agrees on the next one at once.
  A.J.out = false; A.C.i = -1; A.C.send({ t: 'fg', i: -1 });
  run(0.5);
  const k2 = [B, N].map((P) => P.C.keeper());
  ok(k2[0] === k2[1], `the next keeper is the same on both phones (${k2.join(',')})`);
  reset();
}

// ---------------------------------------------------------------- 3. a new match starts from nil everywhere

{
  const A = phone('a', 1), B = phone('b', 2);
  for (const P of phones) court(P, 'soccer');
  run(1);
  A.C.score('a', 3, 'Goal'); run(0.5);
  ok(B.C.pts.get('a') === 3, 'points reach the other phone');
  B.J.out = false; B.C.send({ t: 'fg', i: -1 }); run(7.5);     // alone long enough: the match is over
  B.J.out = true; run(1.5);                                        // and a new one starts
  ok(scoreOf(A) === '0:0' && scoreOf(B) === '0:0', `the new match is nil on both phones (${scoreOf(A)} / ${scoreOf(B)})`);
  reset();
}

// ---------------------------------------------------------------- 4. an old word from the keeper can't pull a shot back

{
  const A = phone('a', 1), B = phone('b', 2);
  for (const P of phones) court(P, 'soccer');
  run(1);
  // The keeper's word, sent while B still held the ball, arrives after B's shot.
  A.C.balls.get('').h = 'b'; B.C.balls.get('').h = 'b';
  A.C.keepT = 0; A.C.keep(0.01);
  const stale = held.filter(([P, m]) => P === B && m.t === 'cb').map(([, m]) => m)[0]; held = [];
  const bb = B.C.balls.get('');
  B.C.shoot('', bb, [1, 0.3, -1.7], [1, 2, 0], false, false);
  run(0.6);
  bb.shotT = -9;                                               // (well after the shot: the old guard of half a second is over)
  B.C.hear(stale, 'a');
  ok(bb.h === '' && bb.v.some((x) => x !== 0), 'the ball stays in flight, not back in the shooter\'s hands');
  reset();
}

// ---------------------------------------------------------------- 5. a lost point can't pull a golfer's own total down

{
  const A = phone('a', 1), B = phone('b', 2);
  for (const P of phones) court(P, 'golf', false);
  run(1);
  B.C.pts.set('b', 4); B.C.score('b', 3, 'In, in 2');      // B's 7, but the word is lost on the way
  held = held.filter(([, m]) => m.t !== 'cp');
  run(2);
  ok(B.C.pts.get('b') === 7, `the golfer keeps their own 7 (${B.C.pts.get('b')})`);
  ok(A.C.pts.get('b') === 7, `the keeper hears it again (${A.C.pts.get('b')})`);
  reset();
}

// ---------------------------------------------------------------- 6. the pins fall the same on every phone

{
  const A = phone('a', 1), B = phone('b', 2);
  const pins = (P) => {
    const C = P.C; court(P, 'bowling', false);
    const PINS = []; for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) PINS.push([2.5 + row * 0.065, -1.75 + (k - row / 2) * 0.075]);
    C.pins = PINS.map(([x, z]) => ({ x, z, down: 0, fall: 0, by: '', o: { position: { set() {} }, rotation: { set() {} } } }));
    C.own = function (id) { let b = this.balls.get(id); if (!b) { b = { p: [-2.6, 0.05, -1.75], v: [0, 0, 0], r: 0.036, bounce: 0.2, roll: 0.25, h: '', mesh: { visible: true, position: { set() {} }, rotation: { x: 0, z: 0 } }, by: '', owner: id }; this.balls.set(id, b); } return b; };
  };
  pins(A); pins(B);
  run(0.5);
  const b = A.C.own('a');
  A.C.shoot('a', b, [-0.7, 0.05, -1.72], [3.3, 0, -0.02], false, false);
  run(2);
  const down = (P) => P.C.pins.map((p) => p.down).join('');
  ok(down(A) === down(B) && down(A).includes('1'), `the same pins down on both phones (${down(A)} / ${down(B)})`);
  reset();
}

// ---------------------------------------------------------------- 7. an own goal counts for the other side

{
  const A = phone('a', 1), B = phone('b', 2);
  for (const P of phones) court(P, 'soccer');
  run(1);
  const b = A.C.balls.get(''); b.by = 'a'; b.p = [-3.05, 0.05, -1.7]; b.v = [0, 0, 0]; b.scored = false;
  A.C.goal(b);                                                 // team Gold (0) aims right: this is into their own
  run(0.6);
  ok(scoreOf(A) === '0:1' && scoreOf(B) === '0:1', `an own goal is a point to Silver on both phones (${scoreOf(A)} / ${scoreOf(B)})`);
  reset();
}

// ---------------------------------------------------------------- 8. the teams stay as dealt

{
  const A = phone('a', 2), B = phone('b', 3);
  for (const P of phones) court(P, 'soccer');
  run(1);
  const before = ['a', 'b'].map((id) => A.C.team(id)).join('');
  const N = phone('n', 1); court(N, 'soccer'); run(1.5);
  const after = ['a', 'b'].map((id) => A.C.team(id)).join('');
  ok(before === after, `nobody changes side when someone joins (${before} → ${after})`);
  ok(new Set(phones.map((P) => P.C.team('n'))).size === 1, 'the newcomer is on the same side on every phone');
  reset();
}

// ---------------------------------------------------------------- 9. two walk on almost together, on a slow line

for (const gap of [0.3, 0.45, 0.6, 2.9, 3.1]) {
  lag = 0.25;
  const A = phone('a', 2);
  court(A, 'soccer'); run(gap);
  const B = phone('b', 1); court(B, 'soccer');
  run(6);
  const k = phones.map((P) => P.C.keeper());
  ok(k[0] === k[1], `one keeper when the second walks on ${gap}s after the first, a quarter second apart (${k.join(',')})`);
  reset();
}

// ---------------------------------------------------------------- 10. the keeper's line drops and comes back

{
  lag = 0.15;
  const A = phone('a', 1), B = phone('b', 2), C = phone('c', 3);
  for (const P of phones) court(P, 'soccer');
  run(2);
  A.C.score('a', 2, 'Goal'); run(0.6);
  A.cut = true; run(4);                                          // A hears no one and no one hears A
  const k1 = [B, C].map((P) => P.C.keeper());
  ok(k1[0] === k1[1] && k1[0] !== 'a', `the others agree on a new keeper (${k1.join(',')})`);
  B.C.keeps() ? B.C.score('c', 3, 'Goal') : C.C.score('c', 3, 'Goal');
  run(0.6);
  A.cut = false; run(4);
  const k2 = phones.map((P) => P.C.keeper()), s = phones.map(scoreOf);
  ok(new Set(k2).size === 1, `one keeper once A is back (${k2.join(',')})`);
  ok(new Set(s).size === 1 && s[0].split(':').reduce((x, y) => +x + +y) === 5, `every phone has all five points (${s.join(' / ')})`);
  // and the ball can still be picked up: the keeper's word is taken whatever turn it counted to
  const K = phones.find((P) => P.C.keeps());
  const bk = K.C.balls.get(''); bk.h = ''; bk.p = [0, 0.05, -1.7]; K.C.grant(C.id === K.id ? 'b' : 'c');
  run(0.8);
  const hs = phones.map((P) => P.C.balls.get('').h);
  ok(new Set(hs).size === 1 && hs[0], `the ball is in the same hands on every phone (${hs.join(',')})`);
  reset();
}

// ---------------------------------------------------------------- 11. hoops: a ball each, and nobody else's to take

{
  const A = phone('a', 1), B = phone('b', 2), C = phone('c', 3);
  for (const P of phones) court(P, 'hoops');
  run(1);
  ok(phones.every((P) => ['a', 'b', 'c'].every((id) => P.C.balls.has(id)) && !P.C.balls.has('')), 'three balls on every phone, one each, and no shared one');
  const spots = A.C.balls, apart = Math.min(...[['a', 'b'], ['a', 'c'], ['b', 'c']].map(([x, y]) => Math.hypot(spots.get(x).p[0] - spots.get(y).p[0], spots.get(x).p[2] - spots.get(y).p[2])));
  ok(apart > 0.1, `the balls wait apart on the rack (${apart.toFixed(2)})`);
  const spot = (P, id) => P.C.balls.get(id).p.map((v) => v.toFixed(2)).join(',');
  ok(phones.every((P) => spot(P, 'b') === spot(A, 'b')), 'each ball in the same place on every phone');
  // B picks theirs up and shoots it in; A is holding their own all the while.
  const fB = B.C.st.fig, bB = B.C.balls.get('b'); fB.x = bB.p[0]; fB.z = bB.p[2]; B.C.take();
  const fA = A.C.st.fig, bA = A.C.balls.get('a'); fA.x = bA.p[0]; fA.z = bA.p[2]; A.C.take();
  ok(bB.h === 'b' && bA.h === 'a', 'both have their own ball in hand at once');
  B.C.shoot('b', bB, [2.62, 0.62, -1.73], [0, -0.5, 0], false, false); run(0.6);
  ok(phones.every((P) => P.C.pts.get('b') === 2), `B's basket counts for B on every phone (${phones.map((P) => P.C.pts.get('b')).join(',')})`);
  ok(bA.h === 'a' && !A.C.pts.get('a'), 'A still has their own ball, and no points from B\'s');
  ok(C.C.stealable() === false && B.C.stealable() === false, 'there is nothing to steal');
  // C goes back aboard: their ball goes with them.
  C.J.out = false; C.C.i = -1; C.C.send({ t: 'fg', i: -1 }); run(0.5);
  ok(!A.C.balls.has('c') && !B.C.balls.has('c'), 'a player who leaves takes their ball with them');
  reset();
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
