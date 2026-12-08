// Run the stop games (src/duogames.js) by hand on a stepped clock: one human (played here, a fair hand) against bots,
// and a second device beside it that only watches, hearing everything the first one sends, so the two can be checked
// to agree. Open any page with ?debug=1 (or none), then
//
//   const k = await import('/dev/games-check.js?v=' + Date.now());
//   await k.all()                       // every game with 3, 4 and 5 bots: the scores, the winner, and whether both
//                                       // devices agree on the order
//   await k.run('hoops', 4)             // one game: { kind, players, scores, order, winner, sd, agree, secs, msgs }
//   k.show('dunk', 5, 6)                // a game left on screen 6 s in (held: k.step(s) moves it on, k.close() ends it)
//
// Nothing here runs the page's own clock: each game is made with `clock: false` and stepped by `tick`.

const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96]];
const BOTS = ['Basis Point', 'Net Thirty', 'Dry Powder', 'Float Day', 'Ledger Lu'];
const STOPS = {
  hoops: { id: 'volume', kicker: 'Volume', fmt: (v) => `$${(v / 1e6).toFixed(1)}M` },
  dunk: { id: 'spike', kicker: 'Biggest day', fmt: (v) => `$${Math.round(v / 1e3)}K` },
  plane: { id: 'map', kicker: 'Furthest', fmt: (v) => `${Math.round(v).toLocaleString('en-US')} mi` },
  count: { id: 'depart', kicker: 'Departure', fmt: (v) => Math.round(v).toLocaleString('en-US') },
};
const VALS = { hoops: [4.2e6, 3.1e6, 6.6e6, 2.2e6, 5e6, 3.9e6], dunk: [310e3, 220e3, 480e3, 190e3, 260e3, 400e3], plane: [8400, 6100, 11200, 4300, 9900, 7000], count: [1280, 940, 2100, 610, 1660, 1200] };

let mod = null;
const load = async () => mod || (mod = await import('/src/duogames.js?v=' + Date.now()));
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function root() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;z-index:9000;';
  document.body.appendChild(el);
  return el;
}

/** Two devices: `a` (you and the bots: the host), `b` (a guest who watches, hearing what `a` sends). */
async function pair(kind, bots, seed = 7) {
  const M = await load();
  const n = bots + 1, vals = VALS[kind];
  const ps = [{ id: 'you', name: 'Andres Cruz', ink: INKS[0], val: vals[0] }];
  for (let i = 0; i < bots; i++) ps.push({ id: `bot:${i}`, name: BOTS[i], ink: INKS[(i + 1) % 6], bot: true, val: vals[(i + 1) % 6] });
  const out = { msgs: 0, a: null, b: null };
  const ra = root(), rb = document.createElement('div');
  const b = M.play({
    root: rb, kind, id: 'g', seed, clock: false, stop: STOPS[kind], reduced: false, sfx: null, host: false,
    players: [...ps.map((p) => ({ ...p })), { id: 'guest', name: 'Guest Watcher', ink: INKS[5], me: true, spect: true }],
    send: () => {}, end: (s, off, r) => { out.b = { s, off, r }; },
  });
  const a = M.play({
    root: ra, kind, id: 'g', seed, clock: false, stop: STOPS[kind], reduced: false, sfx: null,
    players: [...ps.map((p, i) => ({ ...p, me: i === 0 })), { id: 'guest', name: 'Guest Watcher', ink: INKS[5], spect: true }],
    send: (m) => { out.msgs++; b.hear(JSON.parse(JSON.stringify(m))); },
    end: (s, off, r) => { out.a = { s, off, r }; },
  });
  return { a, b, ra, rb, out, n };
}

/** A fair human hand: aims at the rim (or a target) with a little wobble, stops the count near its figure. */
function hand(g, rnd, dt) {
  if (!g.canPlay()) return;
  g.handT = (g.handT || 0) - dt;
  if (g.kind === 'count') {
    const R = g.run;
    if (!R) return;
    if (R.aim == null) R.aim = g.dur * Math.pow(g.goal / g.span, 1 / 2.1) * (1 + (rnd() - 0.5) * 0.12);
    if (R.t >= R.aim) g.tapCount();
    return;
  }
  if (g.handT > 0 || !g.ready()) return;
  g.handT = g.kind === 'plane' ? 2.2 : 0.9 + rnd() * 0.5;
  let vx, vy;
  if (g.kind === 'plane') { vx = 11 + rnd() * 5; vy = -6 - rnd() * 4; }
  else {
    const T = g.kind === 'hoops' ? 0.9 : 0.62, H = g.home;
    let tx, ty;
    if (g.kind === 'hoops') { tx = g.rim.x + (rnd() - 0.5) * 2.6; ty = g.rim.y - 0.2; }
    else { const up = g.others.filter((p) => p.seat.drop <= 0 && !p.gone); if (!up.length) return; const p = up[Math.floor(rnd() * up.length)]; tx = p.seat.x + (rnd() - 0.5) * 2.4; ty = p.seat.ty + (rnd() - 0.5) * 1.8; }
    vx = (tx - H.x) / T; vy = (ty - H.y - 0.5 * 26 * T * T) / T;
  }
  const k = g.kind === 'plane' ? 4.2 : 6.2, v = Math.hypot(vx, vy), d = v / k;
  g.launch((vx / v) * d, (vy / v) * d, d);
}

/** One game, start to end, both devices stepped together at 60 a second. */
export async function run(kind, bots = 4, seed = 7) {
  const P = await pair(kind, bots, seed), { a, b, out } = P, rnd = seeded(seed * 31 + 1);
  let secs = 0;
  try {
    for (let i = 0; i < 60 * 90 && !(out.a && out.b); i++) {
      hand(a, rnd, 1 / 60);
      a.tick(1 / 60); b.tick(1 / 60);
      secs += 1 / 60;
    }
  } finally { a.abort(); b.abort(); P.ra.remove(); }
  const A = out.a || {}, B = out.b || {};
  const name = (id) => (id === 'you' ? 'You' : (BOTS[Number(String(id).split(':')[1])] || id).split(' ')[0]);
  const agree = !!(A.r && B.r) && JSON.stringify(A.r.order) === JSON.stringify(B.r.order) && A.r.winner === B.r.winner && JSON.stringify(A.s) === JSON.stringify(B.s);
  return {
    kind, players: P.n, secs: Math.round(secs * 10) / 10, msgs: out.msgs, ...(agree ? {} : { watcher: { s: B.s, r: B.r, off: B.off } }),
    scores: Object.fromEntries(Object.entries(A.s || {}).map(([id, v]) => [name(id), v])),
    order: (A.r ? A.r.order : []).map(name), winner: A.r && A.r.winner ? name(A.r.winner) : A.r && A.r.tie.length ? `tie: ${A.r.tie.map(name).join(', ')}` : null,
    sd: A.r ? A.r.sd : null, off: !!A.off,
    agree: !!(A.r && B.r) && JSON.stringify(A.r.order) === JSON.stringify(B.r.order) && A.r.winner === B.r.winner && JSON.stringify(A.s) === JSON.stringify(B.s),
  };
}

export async function all(seeds = [7, 11]) {
  const rows = [];
  for (const kind of ['hoops', 'dunk', 'plane', 'count']) for (const bots of [3, 4, 5]) for (const s of seeds.slice(0, bots === 4 ? seeds.length : 1)) {
    rows.push(await run(kind, bots, s));
    await new Promise((r) => setTimeout(r, 0));
  }
  return rows;
}

// ---- a game left on screen, to look at

let held = null;
export async function show(kind, bots = 5, at = 5, seed = 7) {
  close();
  const P = await pair(kind, bots, seed), rnd = seeded(seed * 31 + 1);
  held = { P, rnd };
  P.rb.remove();
  step(at);
  return held.P.a;
}
export function step(sec) {
  if (!held) return null;
  const { P, rnd } = held;
  for (let i = 0, n = Math.round(sec * 60); i < n; i++) { hand(P.a, rnd, 1 / 60); P.a.tick(1 / 60); P.b.tick(1 / 60); }
  const g = P.a;
  return { phase: g.phase, t: Math.round(g.pt * 10) / 10, scores: g.A.map((p) => `${p.nm} ${p.n}`).join(' · ') };
}
export function close() { if (held) { held.P.a.abort(); held.P.b.abort(); held.P.ra.remove(); held = null; } }
