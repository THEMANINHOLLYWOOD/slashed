// Wrapped — the games played at a stop, each about that stop's number: by two riders (duo.js) or by a whole party
// on its tour (together.js), two to six players at once.
//
//   Hoops           pull back and let go: baskets in sixteen seconds. The biggest number shoots at a wider rim.
//   Dunk tank       throw at the targets over the tank and drop whoever sits there in; they throw at yours. Two: first
//                   to three, or the most in eighteen seconds. More: the most in twenty. The biggest number throws at
//                   bigger targets.
//   Paper plane     three throws, the furthest counts, measured in miles against a flag at each player's figure. The
//                   biggest number flies with a tailwind.
//   Stop the count  your own number counts up, faster and faster: stop it as near to your figure as you can, three
//                   tries, the nearest counts. The biggest number counts faster (it is harder to stop).
//
// A level top at the end goes to sudden death: the players level get one more go each (a shot, a throw, a try), and
// the best go takes it; still level, again, three times at most, and then they share it.
//
// Each device plays its own side and says what happened (a point, a shot, a dunk, the end). Everyone else is drawn
// from that, in their colour and with their name: their ball from their own spot on the floor going in or off the
// iron, their plane to where it came down, their marks on a lane of their own under the count. The host's device
// plays the bots' sides and says what they did. Two players keep the head-to-head look (a score either side); more
// get a live board that reorders as the lead changes. Everything is on one canvas over whatever carries on behind it.
//
//   play({ root, kind, id, seed, players, host, stop, fmt, reduced, sfx, send(msg), end(scores, off, result), clock })
//     → { id, hear(msg), abort(), state(), tick(dt) }
//
//   players   [{ id, name, ink: [r, g, b], me, bot, val, spect }]: `val` is that player's number for the stop (or give
//             `vals: { [id]: number }`); `spect` (or `spectate`): arrived mid-game, watches. Six play at most.
//   host      this device plays the bots' sides and sends what they do (default: the first player who is not a bot
//             is you). A shared `seed` makes the luck agree on every device.
//   end       once: `scores` { [id]: points } for everyone who played; `off`: it was called off (you left, or nobody
//             else is left), not scored; `result` { order: [ids, first place first], winner: id or null (shared),
//             tie: [ids] (shared first place), sd: rounds of sudden death played }.
//   clock     false: nothing runs by itself; `tick(dt)` steps and draws (dev/games-check.js).
//   state()   a snapshot to send to someone arriving mid-game (they hear it as { k: 'state' } and watch).
//
// Messages (each carries `from`, the player it is about; bots' come from the host's device):
//   { k: 'pt', n }                    their score now (baskets, dunks, best miles, best %)
//   { k: 'shot', made }               hoops: a shot went up, in or not
//   { k: 'shot', d }                  paper plane: a throw came down, d miles out
//   { k: 'shot', r, p }               stop the count: a try stopped at r × the figure, p % near
//   { k: 'dunk', who }                dunk tank: they hit `who`'s target (two players, no `who`: yours)
//   { k: 'end', n }                   their final score
//   { k: 'sd', r, n }                 their go in round r of sudden death (1 or 0, miles, %)
//   { k: 'bye' }                      they left
//   { k: 'state', t, phase, n: { [id]: points }, spect: [ids] }   to someone arriving mid-game
//
// The old two-rider call (duo.js: me, them, mine, theirs, end(yours, theirs, off)) still works, through `duo`.

import { ic } from './icons.js';
import { fx as snd } from './sound.js';
const G = { hoops: 16, dunk: 18, plane: 20, count: 22 };          // seconds, at most
const SDT = { hoops: 5, dunk: 5, plane: 7.5, count: 5 };         // a go in sudden death, at most
const SD_MAX = 3;
const SILVER = '#d3d8e0', HI = '#ffffff', INK = '#ece6da', DIM = 'rgba(236, 230, 218, .42)';
// Everyone's colour, the six a party gives out (party.js INKS).
const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96]];
// Others' spots on the floor, in turn: hoops (yours is at 2.6), the dunk tank (yours at 5.0, your tank bottom left).
const SPOT_H = [0.7, 1.6, 3.6, 4.5, 5.4], SPOT_D = [2.6, 3.6, 6.4, 7.4, 8.4];
const POOL = 180;                                                // bits of light at once
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = { out: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), back: (t) => Math.max(0, 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2)) };   // (never under 0: a radius)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const first = (n) => String(n || '').split(' ')[0];
const tidy = (s, n = 18) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, a, b, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const same = (a, b) => Math.abs(a - b) < 1e-6;
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const times = (a, b) => { const r = a / Math.max(1e-9, b); return `${r >= 10 ? Math.round(r) : r.toFixed(1).replace(/\.0$/, '')}×`; };
/** A seeded random, so every device can agree on a game's luck. */
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const NAMES = { hoops: 'Hoops', dunk: 'Dunk tank', plane: 'Paper plane', count: 'Stop the count' };
// What the biggest number gets (said as `you` or by name).
const EDGE = {
  hoops: (you, n) => (you ? 'You shoot at a wider rim.' : `${n} shoots at a wider rim.`),
  dunk: (you, n) => (you ? 'You throw at bigger targets.' : `${n} throws at bigger targets.`),
  plane: (you, n) => (you ? 'Your plane flies with a tailwind.' : `${n}’s plane flies with a tailwind.`),
  count: (you, n) => (you ? 'Your count runs faster: harder to stop.' : `${n}’s count runs faster: harder to stop.`),
};
const GO = { hoops: 'One shot each', dunk: 'One throw each', plane: 'One throw each', count: 'One try each' };

// The games' own sheet, beside duo.css: the board for more than two, the ranking at the end.
let sheet = null;
function styles() {
  if (sheet || typeof document === 'undefined') return;
  sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('../games.css', import.meta.url).href;
  document.head.appendChild(sheet);
}

export function play(o) {
  styles();
  if (!Array.isArray(o.players) && o.me && o.them) return duo(o);
  return new Game(o);
}

/** The two-rider call (duo.js): `end(yours, theirs, off)`. A level game settled in sudden death puts its winner a hair
 *  ahead, so the ride's tally counts it. */
function duo(o) {
  const me = { id: String(o.me.id || 'me'), name: o.me.name, ink: o.me.ink, me: true, val: o.mine };
  const them = { id: String(o.them.id || 'them'), name: o.them.name, ink: o.them.ink, bot: !!o.them.bot, val: o.theirs };
  if (them.id === me.id) them.id += ':2';
  return new Game({
    ...o, players: [me, them], host: true,
    end: (s, off, res) => {
      let a = s[me.id] || 0, b = s[them.id] || 0;
      if (!off && res && res.winner && same(a, b)) { if (res.winner === me.id) a += 1e-6; else b += 1e-6; }
      o.end(a, b, off);
    },
  });
}

class Game {
  constructor(o) {
    this.root = o.root;
    this.kind = NAMES[o.kind] ? o.kind : 'hoops';
    this.id = o.id;
    this.seed = typeof o.seed === 'string' ? hash(o.seed) | 0 : o.seed | 0;   // (a party's seed is a word: "abc12:2")
    this.stop = o.stop || { id: '', kicker: '' };
    this.fmt = typeof o.fmt === 'function' ? o.fmt : typeof this.stop.fmt === 'function' ? this.stop.fmt : (v) => Math.round(v).toLocaleString('en-US');
    this.reduced = !!o.reduced;
    this.sfx = o.sfx || null;
    this.out = typeof o.send === 'function' ? o.send : () => {};
    this.ended = typeof o.end === 'function' ? o.end : () => {};
    this.rand = seeded(this.seed);                       // the shared luck (every device)
    this.brand = seeded(this.seed ^ 0x2c1b3c6d);         // the bots' (the host's alone)
    this.roster(o);
    this.t = 0; this.phase = 'intro'; this.pt = 0;
    this.balls = []; this.flights = []; this.marks = []; this.cues = [];
    this.bits = Array.from({ length: POOL }, () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0, len: 0, t: 0, life: 1, c: SILVER }));
    this.nb = 0;
    this.shocks = Array.from({ length: 8 }, () => ({ x: 0, y: 0, r: 0, t: 9, life: 0.5, c: HI }));
    this.freeze = 0; this.kick = 0; this.kx = 0; this.ky = 0;
    this.sdRound = 0; this.sdIn = []; this.winner = null; this.shared = null;
    this.lastShot = -9; this.streak = 0; this.goLeft = Infinity;
    this.T = this.kind === 'dunk' && !this.two ? 20 : G[this.kind];
    this.edges();
    this.build();
    this.size();
    this.setup();
    this.board();
    if (o.clock === false) return;
    this.last = performance.now();
    this.loop = (now) => {
      if (this.over) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt);
      this.raf = requestAnimationFrame(this.loop);
    };
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Who plays, as this device keeps them. Names are tidied, colours clamped, six play at most (the rest watch). */
  roster(o) {
    const vals = o.vals || {}, P = (this.P = []);
    for (const q of o.players || []) {
      if (!q || typeof q !== 'object') continue;
      const id = String(q.id == null ? '' : q.id).slice(0, 48);
      if (!id || P.some((p) => p.id === id)) continue;
      const name = tidy(q.name) || (q.me ? 'You' : 'Guest');
      const ink = Array.isArray(q.ink) && q.ink.length === 3 ? q.ink.map((v) => Math.round(num(v, 0, 255, 200))) : INKS[P.length % INKS.length];
      P.push({
        id, name, nm: q.me ? 'You' : first(name), ink, css: `rgb(${ink.join(', ')})`, me: !!q.me, bot: !!q.bot,
        spect: !!(q.spect || q.spectate || q.watch), val: num(q.val != null ? q.val : vals[id], -1e15, 1e15, 0),
        i: P.length, lane: -1, n: 0, show: 0, end: null, gone: false, tries: 0, bestD: 0, marks: [],
        sdb: {}, sdr: null, sdk: 0, rk: P.length, slot: -1, botT: 1.2, skill: 0.5, seat: null, spot: null, flying: 0,
      });
      if (P.length >= 12) break;
    }
    let n = 0, mine = null;
    for (const p of P) {
      if (!p.spect && ++n > 6) p.spect = true;
      if (p.me) { if (mine) { p.me = false; p.nm = first(p.name); } else mine = p; }
    }
    this.my = mine && !mine.spect ? mine : null;
    this.watch = !this.my;
    this.A = P.filter((p) => !p.spect);
    this.others = this.A.filter((p) => p !== this.my);
    this.others.forEach((p, j) => { p.lane = j; });
    this.byId = new Map(P.map((p) => [p.id, p]));
    this.two = !!this.my && this.A.length === 2;
    this.other = this.two ? this.others[0] : null;
    const lead = P.find((p) => !p.bot && !p.spect) || P.find((p) => !p.bot);
    this.host = o.host != null ? !!o.host : !!mine && lead === mine;
    // (what the bots do is said to the others only when someone else is here to hear it)
    this.heard = this.others.some((p) => !p.bot) || P.some((p) => p.spect && !p.me);
    this.order = this.A.slice();
  }

  /** Who has the edge: the biggest number, by more than a breath. (An hour is not bigger than another.) */
  edges() {
    const clock = this.stop.id === 'clock';
    if (this.two) {
      const m = this.my.val, th = this.other.val;
      this.edge = clock || Math.abs(m - th) / Math.max(m, th, 1e-9) < 0.03 ? 0 : m > th ? 1 : -1;
      this.edgeP = this.edge > 0 ? this.my : this.edge < 0 ? this.other : null;
    } else {
      const by = this.A.slice().sort((a, b) => b.val - a.val), top = by[0], next = by[1];
      this.edgeP = !clock && top && (!next || (top.val - next.val) / Math.max(Math.abs(top.val), 1e-9) >= 0.03) ? top : null;
      this.edge = !this.edgeP ? 0 : this.edgeP === this.my ? 1 : -1;
    }
    for (const p of this.A) {
      p.skill = 0.42 + (hash(p.id) % 10) / 40 + (p === this.edgeP ? 0.08 : this.edgeP ? -0.03 : 0);
      p.botT = 1.2 + this.brand();
    }
  }

  // ------------------------------------------------------------ the page

  build() {
    const el = (this.el = document.createElement('div'));
    el.className = `jg${this.two ? '' : ' many'}${this.watch ? ' watch' : ''}`;
    el.dataset.kind = this.kind;
    const s = this.stop, k = String(s.kicker || '').toLowerCase(), clock = s.id === 'clock';
    let edge;
    if (this.two) {
      const them = this.other.nm;
      const bigger = this.edge > 0 ? `Your ${k} is ${times(this.my.val, this.other.val)} ${them}’s.` : this.edge < 0 ? `${them}’s ${k} is ${times(this.other.val, this.my.val)} yours.` : clock ? 'Stop on your own hour.' : 'Neck and neck. No edge either way.';
      edge = this.edge ? `${bigger} ${EDGE[this.kind](this.edge > 0, them)}` : bigger;
    } else {
      const E = this.edgeP;
      edge = !E ? (clock ? 'Stop on your own hour.' : 'Neck and neck. No edge for anyone.')
        : E === this.my ? `Your ${k} is the biggest here. ${EDGE[this.kind](true)}` : `${E.nm}’s ${k} is the biggest here. ${EDGE[this.kind](false, E.nm)}`;
      if (this.watch) edge = `Watching. ${edge}`;
    }
    const score = this.two
      ? `<div class="jg-score"><span class="me" style="--c:${this.my.ink.join(', ')}"><b>You</b><i>0</i></span><span class="them" style="--c:${this.other.ink.join(', ')}"><i>0</i><b>${esc(this.other.nm)}</b></span></div>`
      : `<div class="jg-board" style="--n:${this.A.length}">${this.A.map((p) => `<span class="jg-p${p.me ? ' me' : ''}" style="--c:${p.ink.join(', ')}"><b>${esc(p.nm)}</b><i>0</i></span>`).join('')}</div>`;
    el.innerHTML = `
      <canvas class="jg-c"></canvas>
      <div class="jg-hud">
        <p class="eyebrow jg-k">${esc(NAMES[this.kind])} · ${esc(s.kicker || '')}</p>
        ${score}
        <i class="jg-time"><b></b></i>
        <p class="jg-edge">${esc(edge)}</p>
      </div>
      <p class="jg-call" aria-live="polite"></p>
      <ol class="jg-rank" aria-live="polite"></ol>
      <p class="jg-tip"></p>
      <button class="jg-x lg lg-round" type="button" aria-label="Leave the game">${ic('x', { w: 'regular' })}</button>`;
    this.root.appendChild(el);
    const q = (x) => el.querySelector(x);
    this.$ = { c: q('canvas'), time: q('.jg-time b'), call: q('.jg-call'), tip: q('.jg-tip'), hud: q('.jg-hud'), rank: q('.jg-rank') };
    if (this.two) { this.my.num = q('.me i'); this.other.num = q('.them i'); }
    else el.querySelectorAll('.jg-p').forEach((c, j) => { const p = this.A[j]; p.chip = c; p.num = c.querySelector('i'); });
    this.g = this.$.c.getContext('2d');
    requestAnimationFrame(() => el.classList.add('on'));
    // The game has the hand: nothing reaches what is under it.
    const stop = (e) => e.stopPropagation();
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'click']) el.addEventListener(ev, stop);
    q('.jg-x').addEventListener('click', () => this.quit());
    const c = this.$.c;
    c.addEventListener('pointerdown', (e) => { try { c.setPointerCapture(e.pointerId); } catch (_) { /* gone */ } this.down(this.pt2(e)); });
    c.addEventListener('pointermove', (e) => this.move(this.pt2(e)));
    c.addEventListener('pointerup', (e) => this.up(this.pt2(e)));
    c.addEventListener('pointercancel', () => { this.aim = null; });
    this.keys = (e) => {
      // (what is typed into a field, the party's talk say, is the field's own)
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape') { e.preventDefault(); this.quit(); }
      else if ((e.key === ' ' || e.key === 'Enter') && this.kind === 'count') { e.preventDefault(); this.tapCount(); }
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', this.keys, true);
    this.resize = () => this.size();
    window.addEventListener('resize', this.resize);
  }

  size() {
    const r = this.el.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
    this.w = r.width || innerWidth; this.h = r.height || innerHeight; this.k = k;
    this.$.c.width = Math.round(this.w * k); this.$.c.height = Math.round(this.h * k);
    // The court: under the scores, ten units across and about as tall, in the middle of what is left. (Always the same
    // shape, so a throw that scores on a phone scores on a computer: a tall court would put the rim out of reach.)
    const top = (this.$.hud.getBoundingClientRect().bottom - r.top) + 12, bottom = 34;
    const cw = Math.min(this.w - 28, 560), ch = Math.max(240, Math.min(this.h - top - bottom, cw * 1.05));
    this.U = cw / 10;
    this.ox = (this.w - cw) / 2; this.oy = top + Math.max(0, (this.h - top - bottom - ch) * 0.5);
    this.H = ch / this.U;
    const U = this.U, mono = (s) => `600 ${Math.max(8, Math.round(U * s))}px Inter, -apple-system, sans-serif`;
    this.font = { m24: mono(0.24), m20: mono(0.2), m18: mono(0.18), name: `600 ${Math.max(8, Math.round(U * (this.two ? 0.21 : 0.18)))}px Inter, -apple-system, sans-serif` };
    // The floor's light, made once a size (not every frame).
    const y = this.Y(this.H), x0 = this.X(0), x1 = this.X(10), g = this.g;
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(211,216,224,0)'); gr.addColorStop(0.5, 'rgba(211,216,224,.38)'); gr.addColorStop(1, 'rgba(211,216,224,0)');
    this.floorGr = gr; this.floorY = y;
    if (this.laid) this.layout();
  }

  pt2(e) { const r = this.$.c.getBoundingClientRect(); return { x: (e.clientX - r.left - this.ox) / this.U, y: (e.clientY - r.top - this.oy) / this.U }; }
  X(u) { return this.ox + u * this.U; }
  Y(u) { return this.oy + u * this.U; }

  call(text, cls = '') {
    const c = this.$.call;
    c.className = 'jg-call';
    c.textContent = text;
    void c.offsetWidth;
    c.className = `jg-call on ${cls}`;
    // (With motion reduced the words stand still: they are taken away again instead of fading.)
    clearTimeout(this.callT);
    if (this.reduced && cls !== 'win' && cls !== 'end') this.callT = setTimeout(() => { c.className = 'jg-call'; }, cls === 'num' ? 600 : 1100);
  }
  tip(text) { if (this.$.tip.textContent !== text) this.$.tip.textContent = text; this.$.tip.classList.toggle('on', !!text); }

  /** A score as the board shows it: the count's best %, the plane's best miles (short where the board is narrow). */
  fmtScore(v, short = false) {
    if (this.kind === 'count') return v ? `${v.toFixed(1)}%` : '—';
    if (this.kind === 'plane') {
      if (!v) return '—';
      if (!short) return this.miles(v);
      return v >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(v));
    }
    return String(v);
  }

  /** The scores on the board: either side (two), or in order, the lead first, each chip sliding to its place. */
  board() {
    if (this.two) {
      for (const p of this.A) if (p.num) { const s = this.fmtScore(p.show); if (p.num.textContent !== s) p.num.textContent = s; }
      return;
    }
    const L = this.order;
    L.sort((a, b) => (b.show - a.show) || (a.gone - b.gone) || (a.rk - b.rk));
    L.forEach((p, i) => {
      p.rk = i;
      if (!p.chip) return;
      if (p.slot !== i) { p.slot = i; p.chip.style.setProperty('--i', i); }
      p.chip.classList.toggle('lead', i === 0 && p.show > 0);
      p.chip.classList.toggle('gone', p.gone);
      const s = this.fmtScore(p.show, this.A.length > 3);
      if (p.num.textContent !== s) p.num.textContent = s;
    });
  }
  bump(p) { const el = p && p.num; if (!el) return; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

  /** Your own score changed: the board, and everyone else. */
  mine(n) {
    const p = this.my;
    p.n = p.show = n;
    this.board(); this.bump(p);
    this.tell({ k: 'pt', n });
  }
  /** Someone's score as heard: shown once what they did has reached here on the screen. */
  showPt(p, n) { if (n > p.show) { p.show = n; this.board(); this.bump(p); } }

  /** Something you did, to everyone else. */
  tell(m) { if (this.watch) return; m.from = this.my.id; this.out(m); }
  /** Something a bot did (this is the host): to everyone else, and drawn here as theirs would be. */
  botSays(p, m) { m.from = p.id; if (this.heard) this.out(m); this.hearFrom(p, m); }

  // ------------------------------------------------------------ what the others say

  hear(m) {
    if (this.over || !m || typeof m !== 'object') return;
    if (m.k === 'state') { this.hearState(m); return; }
    const id = m.from != null ? String(m.from).slice(0, 48) : null;
    // (two players, an older device that does not say who it is: the other one)
    const p = (id && this.byId.get(id)) || (this.others.length === 1 ? this.others[0] : null);
    if (!p || p === this.my || p.spect || (p.bot && this.host)) return;      // (your own, or the bots' you play, come back)
    this.hearFrom(p, m);
  }

  hearFrom(p, m) {
    switch (m.k) {
      case 'pt': {
        if (p.end != null) return;
        const n = num(m.n, 0, 1e9);
        p.n = Math.max(p.n, n);
        const d = this.delay();
        if (d) this.later(d, () => this.showPt(p, n)); else this.showPt(p, n);
        return;
      }
      case 'shot': this.theirShot(p, m); return;
      case 'dunk': this.theirDunk(p, m); return;
      case 'end': p.end = num(m.n, 0, 1e9); p.n = p.end; this.showPt(p, p.n); return;
      case 'sd': { const r = num(m.r, 0, 9) | 0, n = num(m.n, 0, 1e9); p.sdb[r] = n; if (r === this.sdRound && this.sdIn.includes(p)) p.sdr = n; return; }
      case 'bye': this.left(p); return;
      default:
    }
  }

  /** What they did takes this long to arrive on the screen (their ball, their plane): their score waits for it. */
  delay() { return this.kind === 'hoops' ? 0.95 : this.kind === 'plane' ? 1.6 : this.kind === 'dunk' && !this.two ? 0.45 : 0; }

  /** Arriving mid-game: the scores as they stand, the clock as it is, and who watches. */
  hearState(m) {
    if (m.n && typeof m.n === 'object') for (const p of this.A) if (m.n[p.id] != null && p !== this.my) { p.n = p.show = num(m.n[p.id], 0, 1e9); }
    if (Array.isArray(m.spect) && this.my && m.spect.map(String).includes(this.my.id)) { this.watch = true; this.el.classList.add('watch'); this.aim = null; }
    const t = num(m.t, 0, 60);
    if (m.phase === 'play' && (this.phase === 'intro' || this.phase === 'count3')) { this.phase = 'play'; this.pt = t; this.begin(); }
    this.board();
  }

  /** A snapshot, for someone arriving now. */
  state() {
    const n = {};
    for (const p of this.A) n[p.id] = p.n;
    return { k: 'state', t: this.phase === 'play' ? Math.round(this.pt * 100) / 100 : 0, phase: this.phase, n, spect: this.P.filter((p) => p.spect).map((p) => p.id) };
  }

  left(p) {
    if (p.gone) return;
    p.gone = true;
    if (p.sdr == null && this.sdIn.includes(p)) p.sdr = -1;
    this.board();
    let live = 0;
    for (const q of this.A) if (!q.gone) live++;
    this.call(`${p.nm} left the game`);
    if (live < 2 || (this.watch && live < 1)) this.finish(true);
  }

  // ------------------------------------------------------------ the clock

  tick(dt) {
    if (this.over) return;
    dt = Math.min(0.05, Math.max(0, dt));
    try { this.step(dt); this.draw(); } catch (err) { console.error('[slashed] game frame failed', err); }
  }

  step(dt) {
    this.t += dt; this.pt += dt;
    if (this.cues.length) {
      let j = 0;
      const due = [];
      for (const c of this.cues) { if (c.at <= this.t) due.push(c); else this.cues[j++] = c; }
      this.cues.length = j;
      for (const c of due) if (!this.over) c.fn();
      if (this.over) return;
    }
    // A hit holds the world still for an instant (the clock runs on).
    let sim = dt;
    if (this.freeze > 0) { this.freeze = Math.max(0, this.freeze - dt); sim = 0; }
    this.kick = Math.max(0, this.kick - dt * 4);
    const ph = this.phase;
    if (ph === 'intro') { this.playStep(sim); if (this.pt > 1.7) { this.phase = 'count3'; this.pt = 0; this.n3 = 4; } }
    else if (ph === 'count3' || ph === 'sdcount') this.counting(ph === 'count3' ? 0.62 : 0.45);
    else if (ph === 'play') {
      this.playStep(sim);
      if (this.host) for (const p of this.A) if (p.bot && !p.gone) this.botStep(p, dt);
      if (this.pt >= this.T || this.doneEarly()) this.stopPlay();
    } else if (ph === 'wait') {
      this.playStep(sim);
      if (this.endDue && (!this.busyGo(true) || this.pt > 2.4)) { this.endDue = false; this.my.end = this.my.n; this.tell({ k: 'end', n: this.my.n }); }
      if (!this.endDue && (this.allIn() || this.pt > 3)) this.settle();
    } else if (ph === 'sdintro') {
      this.playStep(sim);
      if (this.pt > 1.5) { this.phase = 'sdcount'; this.pt = 0; this.n3 = 4; }
    } else if (ph === 'sdplay') {
      this.playStep(sim);
      const M = this.my, W = SDT[this.kind];
      if (this.host) for (const p of this.sdIn) if (p.bot && !p.gone && p.sdr == null) this.botGo(p, dt);
      if (M && !this.watch && this.sdIn.includes(M) && M.sdr == null && this.pt > W && !this.busyGo()) this.sdMine(0);
      if (this.sdAll()) { if (this.sdT == null) this.sdT = this.pt; if (this.pt - this.sdT > this.delay() + 0.6) this.resolveSD(); }
      else if (this.pt > W + 3) this.resolveSD();
    } else if (ph === 'result') { this.playStep(sim); if (this.pt > 3.9) this.finish(); }
    // Bits of light, flying; rings of light, opening.
    for (let i = this.nb - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.t += dt;
      if (b.t > b.life) { this.nb--; const last = this.bits[this.nb]; this.bits[this.nb] = b; this.bits[i] = last; continue; }
      b.vx *= Math.exp(-1.6 * dt); b.vy = b.vy * Math.exp(-1.6 * dt) + 22 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    }
    for (const s of this.shocks) if (s.t < s.life) s.t += dt;
  }

  counting(per) {
    const n = 3 - Math.floor(this.pt / per);
    if (n !== this.n3 && n > 0) { this.n3 = n; this.call(String(n), 'num'); if (this.sfx) this.sfx.step(0.2 + (3 - n) * 0.2); }
    if (this.pt >= per * 3) {
      const sd = this.phase === 'sdcount';
      this.phase = sd ? 'sdplay' : 'play'; this.pt = 0;
      this.call('Go', 'go');
      if (this.sfx) this.sfx.land();
      if (sd) this.beginSD(); else this.begin();
    }
  }

  /** The clock's bar runs down by itself (a transition: nothing to write each frame). */
  bar(sec) {
    const b = this.$.time;
    b.style.transition = 'none';
    b.style.transform = `scaleX(${sec > 0 ? 1 : 0})`;
    if (!(sec > 0)) return;
    void b.offsetWidth;
    b.style.transition = `transform ${sec.toFixed(2)}s linear`;
    b.style.transform = 'scaleX(0)';
  }

  stopPlay() {
    this.phase = 'wait'; this.pt = 0; this.aim = null;
    this.bar(0);
    // (A ball or a plane already in the air when time is up still counts: your end is said once it has come down. A
    // count still running stops where it is, unscored.)
    this.run = null;
    this.endDue = !!this.my && !this.watch;
    if (this.host) for (const p of this.A) if (p.bot && !p.gone) this.botSays(p, { k: 'end', n: p.n });
    this.call('Time', 'go');
  }

  allIn() { for (const p of this.A) if (!p.gone && p.end == null) return false; return true; }

  /** The scores are in: a level top goes to sudden death; otherwise the ranking. */
  settle() {
    for (const p of this.A) if (p.end != null) { p.n = p.end; p.show = p.end; }
    this.board();
    let top = -Infinity;
    for (const p of this.A) if (!p.gone) top = Math.max(top, p.n);
    const tied = this.A.filter((p) => !p.gone && same(p.n, top));
    if (tied.length > 1) this.sudden(tied); else this.result();
  }

  // ------------------------------------------------------------ sudden death

  sudden(tied) {
    this.sdRound++;
    this.sdIn = tied; this.sdT = null;
    for (const p of tied) { p.sdr = p.sdb[this.sdRound] != null ? p.sdb[this.sdRound] : null; p.sdk = this.sdRound; }
    this.phase = 'sdintro'; this.pt = 0; this.aim = null;
    this.el.classList.add('sd');
    this.call(this.sdRound > 1 ? 'Still level' : 'Sudden death', 'go');
    this.tip(`${GO[this.kind]} · ${tied.map((p) => p.nm).join(' · ')}`);
    if (this.sfx) this.sfx.ui('invite');
  }

  beginSD() {
    const M = this.my;
    this.goLeft = M && !this.watch && this.sdIn.includes(M) ? 1 : 0;
    if (this.kind === 'plane') { this.throws = 0; this.maxThrows = this.goLeft; }
    if (this.kind === 'count') { this.tries = 0; this.maxTries = this.goLeft; if (this.goLeft) this.nextRun(0.35); }
    for (const p of this.sdIn) p.botT = 0.7 + this.brand() * 1.4;
    this.bar(SDT[this.kind]);
    this.tip(this.goLeft ? `${GO[this.kind].replace(' each', '')}: make it count` : `Sudden death · ${this.sdIn.map((p) => p.nm).join(' · ')}`);
  }

  /** Your go in sudden death, as it came out. */
  sdMine(n) {
    const M = this.my;
    if (!M || M.sdr != null || this.phase !== 'sdplay') return;
    M.sdr = n; this.goLeft = 0;
    this.tell({ k: 'sd', r: this.sdRound, n });
  }
  sdAll() { for (const p of this.sdIn) if (!p.gone && p.sdr == null) return false; return true; }
  /** Something of yours still in the air (in sudden death: your go; `any`: any throw at all). */
  busyGo(any = false) {
    if (this.plane || this.run) return true;
    for (const b of this.balls) if (b.mine && (any || b.sd) && !b.told) return true;
    return false;
  }

  resolveSD() {
    const T = this.sdIn;
    for (const p of T) if (p.sdr == null) p.sdr = p.gone ? -1 : 0;
    let best = -Infinity;
    for (const p of T) best = Math.max(best, p.sdr);
    const win = T.filter((p) => same(p.sdr, best) && !p.gone);
    if (win.length === 1) { this.winner = win[0]; win[0].sdk = this.sdRound + 1; this.result(); }
    else if (this.sdRound < SD_MAX && win.length > 1) this.sudden(win);
    else { this.shared = win; this.result(); }
  }

  // ------------------------------------------------------------ the end

  ranking() {
    return this.A.slice().sort((a, b) => (a.gone - b.gone) || (b.n - a.n) || (b.sdk - a.sdk) || (a.i - b.i));
  }

  result() {
    this.phase = 'result'; this.pt = 0; this.aim = null;
    this.el.classList.remove('sd');
    this.tip('');
    const R = (this.ranked = this.ranking());
    if (!this.winner && !this.shared) {
      const top = R[0], next = R[1];
      if (top && (!next || next.gone || !same(top.n, next.n))) this.winner = top;
      else this.shared = R.filter((p) => !p.gone && same(p.n, top.n));
    }
    const W = this.winner, M = this.my;
    const text = W ? (W === M ? 'You win' : `${W.nm} wins`) : this.shared && M && this.shared.includes(M) && this.shared.length === 2 ? 'A tie' : this.shared && this.shared.length > 1 ? `${this.shared.map((p) => p.nm).join(' & ')} share it` : 'A tie';
    this.call(text, W === M && M ? 'win' : 'end');
    if (W && W === M) { this.burst(this.w / 2, this.h * 0.36, 60); if (this.sfx) this.sfx.ui('win'); }
    else if (this.sfx) this.sfx.verdict(false);
    // The ranking under the verdict, one line after another.
    const tie = this.shared ? new Set(this.shared) : null;
    let place = 0, prev = null;
    this.$.rank.innerHTML = R.map((p, j) => {
      if (!prev || !(same(p.n, prev.n) && tie && tie.has(p) && tie.has(prev))) place = j + 1;
      prev = p;
      const sd = p === W && this.sdRound ? '<em>sudden death</em>' : '';
      return `<li class="${p.me ? 'me' : ''}${p === W ? ' win' : ''}${p.gone ? ' gone' : ''}" style="--c:${p.ink.join(', ')};--k:${j}"><span>${place}</span><b>${esc(p.nm)}</b><i>${esc(this.fmtScore(p.n))}</i>${sd}</li>`;
    }).join('');
    this.el.classList.add('done');
  }

  finish(quiet = false) {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.keys, true);
    window.removeEventListener('resize', this.resize);
    clearTimeout(this.callT);
    this.el.classList.remove('on');
    this.el.classList.add('off');
    setTimeout(() => this.el.remove(), 700);
    // (`quiet`: called off before the end, by you or for want of anyone to play. Nobody won it.)
    const scores = {};
    for (const p of this.A) scores[p.id] = p.n;
    const R = this.ranked || this.ranking();
    this.ended(scores, quiet, {
      order: R.map((p) => p.id),
      winner: !quiet && this.winner ? this.winner.id : null,
      tie: !quiet && this.shared ? this.shared.map((p) => p.id) : [],
      sd: this.sdRound,
    });
  }

  quit() {
    if (this.over) return;
    // Closed on the result: the game was played out, so the win stands (and nobody is told it was called off).
    if (this.phase === 'result') { this.finish(); return; }
    this.tell({ k: 'bye' }); this.finish(true);
  }
  abort() { if (this.over) return; this.finish(true); }

  /** Bits of light thrown out from x, y (screen px), from the pool. */
  burst(x, y, n = 30, c = null) {
    if (this.reduced) n = Math.min(n, 8);
    for (let i = 0; i < n && this.nb < POOL; i++) {
      const b = this.bits[this.nb++], a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = (this.reduced ? 60 : 120) + Math.random() * (this.reduced ? 160 : 380);
      b.x = x; b.y = y; b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v - 60; b.r = Math.random() * 6; b.vr = (Math.random() - 0.5) * 10;
      b.len = 6 + Math.random() * 10; b.t = 0; b.life = 0.9 + Math.random() * 0.9; b.c = c || (Math.random() < 0.5 ? SILVER : HI);
    }
  }
  /** A ring of light opening from x, y (screen px). */
  shock(x, y, r, c = HI) {
    let s = this.shocks[0];
    for (const q of this.shocks) if (q.t >= q.life) { s = q; break; }
    s.x = x; s.y = y; s.r = r; s.t = 0; s.life = this.reduced ? 0.7 : 0.5; s.c = c;
  }
  /** A hit: the world holds still an instant and the picture punches in toward it (not with motion reduced). */
  hit(x, y, hold = 0.07, kick = 1) {
    this.freeze = Math.max(this.freeze, hold);
    if (!this.reduced) { this.kick = Math.max(this.kick, kick); this.kx = x; this.ky = y; }
  }

  // ------------------------------------------------------------ input (pull back and let go)

  canPlay() {
    if (this.watch || this.over || !this.my) return false;
    if (this.phase === 'play') return true;
    return this.phase === 'sdplay' && this.goLeft > 0;
  }

  down(p) {
    if (!this.canPlay()) return;
    if (this.kind === 'count') { this.tapCount(); return; }
    if (!this.ready()) return;
    this.aim = { x0: p.x, y0: p.y, x: p.x, y: p.y };
  }
  move(p) { if (this.aim) { this.aim.x = p.x; this.aim.y = p.y; } }
  up(p) {
    const A = this.aim;
    this.aim = null;
    if (!A || !this.canPlay()) return;
    A.x = p.x; A.y = p.y;
    const dx = A.x0 - A.x, dy = A.y0 - A.y, d = Math.hypot(dx, dy);
    if (d < 0.35) { this.tip(this.kind === 'plane' ? 'Pull back, then let go' : 'Pull back from the ball, then let go'); return; }
    this.launch(dx, dy, d);
  }
  /** The velocity a pull gives (units a second): the further back, the harder, to a limit. */
  pull(dx, dy, d, k = 4.6, max = 19) { const s = Math.min(max, d * k) / Math.max(d, 1e-6); return { vx: dx * s, vy: dy * s }; }

  // ------------------------------------------------------------ each game

  setup() {
    if (this.kind === 'hoops') { this.net = 0; this.tip('Pull back from the ball and let go'); }
    else if (this.kind === 'dunk') {
      this.mineTank = { drop: 0 };
      for (const p of this.others) p.seat = { drop: 0, hit: 0, x: 0, ty: 0, r: 0.6 };
      this.tip(this.two ? 'Hit the target to dunk them' : 'Hit a target to dunk whoever sits over it');
    } else if (this.kind === 'plane') {
      // A mile is this much of the field, the same on every device: the biggest figure stands about as far out as a
      // strong throw goes, the others nearer, in proportion.
      let big = 1;
      for (const p of this.A) big = Math.max(big, p.val);
      this.perU = big / 56;
      this.throws = 0; this.maxThrows = 3; this.plane = null; this.cam = 0; this.best = 0;
      this.tip('Pull back from the plane and let go. Three throws');
    } else if (this.kind === 'count') {
      this.tries = 0; this.maxTries = 3; this.run = null; this.best = 0;
      // The figure to stop on, and where it stands in the count: past half way, where the count is fast. (On the clock
      // the count is a day, from twelve hours before your hour: every hour is as hard to stop on as any other.)
      const clock = this.stop.id === 'clock', mineV = this.my ? this.my.val : this.A[0] ? this.A[0].val : 1;
      this.target = Number(mineV) || 1;
      this.goal = clock ? 12 : this.target;
      this.base = clock ? this.target - 12 : 0;
      this.span = this.goal * 1.6;
      this.dur = this.edge > 0 ? 2.15 : 2.6;
      this.targetTxt = `Stop it on ${String(this.fmt(this.target))}`;
      this.tip(this.watch ? '' : 'Tap to stop it on your number');
    }
    this.laid = true;
    this.layout();
  }

  /** Where things stand on the court (again, should the window change size). */
  layout() {
    const H = this.H, two = this.two;
    if (this.kind === 'hoops') {
      this.rim = { x: 7.1, y: Math.min(3.6, H * 0.3), w: this.edge > 0 ? 0.88 : 0.76 };
      this.home = { x: 2.6, y: H - 1.5 };
      for (const p of this.others) p.spot = two ? { x: 0.9, y: H - 2.4 } : { x: SPOT_H[p.lane], y: H - 0.27 };
    } else if (this.kind === 'dunk') {
      const top = Math.min(2.4, H * 0.18);
      if (two) {
        this.tank = { x0: 4.0, x1: 9.4, y: top + 2.4, w0: top + 2.9, w1: top + 5.1 };
        const S = this.other.seat;
        S.x = 2.0; S.ty = top + 1.4; S.r = this.edge > 0 ? 0.74 : 0.6;
        this.home = { x: 5.0, y: H - 1.4 };
      } else {
        // One long tank across the top, a plank and a target over it for each of the others, a lane each.
        this.tank = { x0: 0.4, x1: 9.6, y: top + 3.2, w0: top + 3.7, w1: top + 5.8 };
        const m = this.others.length, cw = 9.2 / m;
        for (const p of this.others) {
          const S = p.seat;
          S.x = 0.4 + cw * (p.lane + 0.5); S.ty = top + 1.0; S.r = clamp(cw * 0.3, 0.44, 0.62) * (this.edge > 0 ? 1.15 : 1); S.cw = cw;
          p.spot = { x: SPOT_D[p.lane], y: H - 0.27 };
        }
        this.home = { x: 5.0, y: H - 1.4 };
      }
    } else if (this.kind === 'plane') {
      this.home = { x: 1.4, y: H - 2.2 };
      // Each figure's flag, in turn along the field; a flag whose words would land on another's stands taller.
      const g = this.g, F = (this.flags = []);
      g.font = this.font.m20;
      for (const p of this.A) F.push({ p, u: p.val / this.perU, label: p === this.my ? 'You' : p.nm, w: 0, lv: 0 });
      for (const f of F) f.w = g.measureText(f.label).width / this.U + 0.55;
      F.sort((a, b) => a.u - b.u);
      const ends = [];
      for (const f of F) {
        let lv = 0;
        while (ends[lv] != null && ends[lv] > f.u - 0.05) lv++;
        f.lv = lv; ends[lv] = f.u + f.w;
      }
      this.ticks = null;
    }
  }

  begin() {
    if (this.kind === 'count' && !this.watch) this.nextRun(0.4);
    this.bar(this.T - this.pt);
    if (this.watch) { this.tip('Watching'); return; }
    this.tip(this.kind === 'count' ? `Stop it on ${this.fmt(this.target)}` : this.$.tip.textContent);
    this.later(2.6, () => { if (this.phase === 'play') this.tip(''); });
  }

  doneEarly() {
    if (this.kind === 'dunk' && this.two) return this.my.n >= 3 || this.other.n >= 3;
    if (this.kind === 'plane' || this.kind === 'count') {
      const mine = this.watch || (this.kind === 'plane' ? this.throws >= 3 && !this.plane : this.tries >= 3 && !this.run);
      if (!mine) return false;
      for (const p of this.others) if (!p.gone && p.tries < 3) return this.pt > (this.kind === 'plane' ? 15 : 16);
      return true;
    }
    return false;
  }

  ready() {
    if (this.phase === 'sdplay' && this.goLeft <= 0) return false;
    if (this.kind === 'hoops') return this.t - this.lastShot > 0.35;
    if (this.kind === 'dunk') return this.t - this.lastShot > 0.42;
    if (this.kind === 'plane') return !this.plane && this.throws < this.maxThrows;
    return false;
  }

  launch(dx, dy, d) {
    const sd = this.phase === 'sdplay';
    if (this.kind === 'hoops' || this.kind === 'dunk') {
      const v = this.pull(dx, dy, d, 6.2, 21);
      this.balls.push({ x: this.home.x, y: this.home.y, vx: v.vx, vy: v.vy, t: 0, mine: true, r: 0.34, scored: false, spin: 0, iron: false, hit: false, told: false, gone: false, sd, p: this.my, tr: this.streak >= 2 ? new Float32Array(20) : null, tn: 0 });
      this.lastShot = this.t;
      if (sd) this.goLeft = 0;
      if (this.sfx) this.sfx.ui('throw');
    } else if (this.kind === 'plane') {
      const v = this.pull(dx, dy, d, 4.2, 17);
      this.throws++;
      if (sd) this.goLeft = 0;
      this.plane = { x: this.home.x, y: this.home.y, vx: Math.max(2, v.vx), vy: v.vy, t: 0, sd };
      if (this.sfx) this.sfx.ui('throw');
    }
  }

  theirShot(p, m) {
    if (this.kind === 'hoops') this.ghostBall(p, !!m.made);
    else if (this.kind === 'plane') { p.tries++; this.flights.push({ p, d: num(m.d, 0, 1e8) / this.perU, t: 0, mine: false }); }   // (told in miles; drawn in the field's units)
    else if (this.kind === 'count') {
      p.tries++;
      const mk = { r: num(m.r, 0, 1.6), p: num(m.p, 0, 100), t: 0, txt: '', lv: 0 };
      mk.txt = mk.p ? `${mk.p.toFixed(1)}%` : '—';
      this.stack(p.marks, mk);
      p.marks.push(mk);
    }
  }

  /** Their ball, in their colour, from their spot to the rim: in, or off the iron. */
  ghostBall(p, made) {
    const R = this.rim, s = p.spot, x0 = s.x, y0 = s.y, T = 0.95, g = 26;
    const tx = made ? R.x : R.x + (this.rand() < 0.5 ? -1 : 1) * R.w * 1.02, ty = R.y - (made ? 0.25 : 0.1);
    p.flying++;
    this.balls.push({ x: x0, y: y0, vx: (tx - x0) / T, vy: (ty - y0 - 0.5 * g * T * T) / T, t: 0, mine: false, r: this.two ? 0.3 : 0.26, scored: true, spin: 0, iron: false, hit: false, told: true, gone: false, sd: false, p, tr: null, tn: 0 });
  }

  /** Their throw hit a target: yours (you go in) or someone's over the tank (they go in), once it gets there. */
  theirDunk(p, m) {
    if (this.kind !== 'dunk') return;
    const who = m.who != null ? this.byId.get(String(m.who).slice(0, 48)) : this.two ? this.my : null;
    if (!who || who === p) return;
    if (this.two) { if (who === this.my) this.dunked(p); return; }
    // (from their spot on the floor, in their colour, to the target: it goes in when it gets there)
    const T = 0.45, g = 26, s = p.spot;
    const tx = who === this.my ? 1.1 : who.seat ? who.seat.x : 5, ty = who === this.my ? this.H - 2.35 : who.seat ? who.seat.ty : 2;
    this.balls.push({ x: s.x, y: s.y, vx: (tx - s.x) / T, vy: (ty - s.y - 0.5 * g * T * T) / T, t: 0, mine: false, r: 0.26, scored: true, spin: 0, iron: false, hit: false, told: true, gone: false, sd: false, p, tgt: who, T, tr: null, tn: 0 });
  }

  playStep(dt) {
    if (this.kind === 'hoops' || this.kind === 'dunk') this.ballsStep(dt);
    if (this.kind === 'dunk') this.tankStep(dt);
    if (this.kind === 'plane') this.planeStep(dt);
    if (this.kind === 'count') this.countStep(dt);
    if (this.net > 0) this.net = Math.max(0, this.net - dt * 1.8);
  }

  ballsStep(dt) {
    const g = 26, n = 4, h = dt / n, H = this.H;
    for (const b of this.balls) {
      if (b.gone) { b.t += dt; continue; }
      b.t += dt;
      for (let k = 0; k < n; k++) {
        const py = b.y;
        b.vy += g * h; b.x += b.vx * h; b.y += b.vy * h; b.spin += b.vx * h * 1.4;
        if (this.kind === 'hoops') {
          const R = this.rim;
          // The iron: a small ring either side; the board behind it.
          for (let sx = -1; sx <= 1; sx += 2) {
            const cx = R.x + sx * R.w, cy = R.y, dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy), m = b.r + 0.06;
            if (d < m && d > 1e-6) {
              const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
              if (vn < 0) { b.vx -= 1.55 * vn * nx; b.vy -= 1.55 * vn * ny; b.vx *= 0.92; b.vy *= 0.92; if (vn < -1) snd('bounce', { force: Math.min(1, -vn / 14) }); }
              b.x = cx + nx * m; b.y = cy + ny * m; b.iron = true;
            }
          }
          const bx = R.x + R.w + 0.32;
          if (b.x + b.r > bx && b.x < bx + 0.2 && b.y > R.y - 1.9 && b.y < R.y + 0.3 && b.vx > 0) { b.x = bx - b.r; b.vx *= -0.55; b.iron = true; snd('bounce', { force: 0.5 }); }
          // In: down through the ring, between the irons.
          // (yours counts until it has been said how it went: a shot still rolling round the iron at 2 s is a miss)
          if (!b.scored && !(b.mine && b.told) && py < R.y && b.y >= R.y && b.vy > 0 && Math.abs(b.x - R.x) < R.w - 0.1) this.basket(b);
          else if (b.scored && !b.mine && !b.net && py < R.y && b.y >= R.y && Math.abs(b.x - R.x) < R.w - 0.1) { b.net = true; this.net = Math.max(this.net, 0.6); this.shock(this.X(R.x), this.Y(R.y), R.w * this.U * 0.9, b.p.css); }
        } else if (this.kind === 'dunk' && !b.hit) {
          if (b.mine && !b.told) {
            for (const p of this.others) {
              const S = p.seat;
              if (p.gone || S.drop >= 0.05) continue;
              if (Math.hypot(b.x - S.x, b.y - S.ty) < S.r + b.r * 0.6) { this.dunk(b, p); break; }
            }
          } else if (b.tgt && b.t >= b.T) {
            b.hit = true; b.vx = -b.vx * 0.3; b.vy = -Math.abs(b.vy) * 0.25;
            if (b.tgt === this.my) this.dunked(b.p);
            else if (b.tgt.seat) this.drop(b.tgt, b.p.css);
          }
        }
        if (b.y > H - b.r && b.vy > 0) { b.y = H - b.r; b.vy *= -0.45; b.vx *= 0.8; }
      }
      if (b.tr) { const i = (b.tn % 10) * 2; b.tr[i] = b.x; b.tr[i + 1] = b.y; b.tn++; }
      // The shot went out (what it did is said once it is over): in or not.
      if (b.mine && !b.told && (b.t > 2 || b.scored || b.hit)) {
        b.told = true;
        const ok = b.scored || b.hit;
        if (this.kind === 'hoops') this.tell({ k: 'shot', made: ok });
        if (b.sd) this.sdMine(ok ? 1 : 0);
        else if (ok) this.streak++;
        else { this.streak = 0; }
      }
      if (b.t > 2.4 || b.x < -2 || b.x > 12) { b.gone = true; if (!b.mine && b.p.flying > 0 && this.kind === 'hoops') b.p.flying--; }
    }
    let j = 0;
    for (const b of this.balls) if (!b.gone || b.t < 2.6) this.balls[j++] = b;
    this.balls.length = j;
  }

  /** Yours, in: the point, the net, the light. Clean through (nothing but net), a little more. */
  basket(b) {
    b.scored = true; this.net = 1;
    if (!b.mine) return;
    const R = this.rim, x = this.X(R.x), y = this.Y(R.y);
    if (!b.sd) this.mine(this.my.n + 1);
    const swish = !b.iron;
    this.burst(x, this.Y(R.y + 0.6), swish ? 30 : 18);
    this.shock(x, y, R.w * this.U * (swish ? 1.5 : 1.1));
    this.hit(x, y, swish ? 0.09 : 0.06, swish ? 1 : 0.7);
    if (swish) this.call('Swish', 'small');
    else if (!b.sd && this.streak + 1 === 3) this.call('On fire', 'small');
    if (this.sfx) this.sfx.verdict(true);
  }

  /** Your throw hit `p`'s target: they go in. */
  dunk(b, p) {
    const S = p.seat;
    b.hit = true; b.vx = -b.vx * 0.35; b.vy = -Math.abs(b.vy) * 0.3;
    if (!b.sd) this.mine(this.my.n + 1);
    this.tell({ k: 'dunk', who: p.id });
    this.drop(p, HI);
    const x = this.X(S.x), y = this.Y(S.ty);
    this.burst(x, y, 22);
    this.shock(x, y, S.r * this.U * 1.6);
    this.hit(x, y, 0.09, 1);
    this.call(this.two ? 'Dunk!' : `Dunked ${p.nm}`, 'go');
    if (this.sfx) this.sfx.land();
  }

  /** `p`'s plank swings down and in they go (a splash once they hit the water). */
  drop(p, c) {
    const S = p.seat;
    if (S.drop > 0) return;
    S.drop = 0.001; S.hit = 1; S.splashed = false; S.c = c;
  }

  /** The tanks: a seat drops when its target is hit, and whoever sat there climbs back up; yours, when they hit yours. */
  tankStep(dt) {
    const M = this.mineTank;
    for (const p of this.others) {
      const S = p.seat;
      if (S.drop > 0) {
        S.drop += dt;
        if (!S.splashed && S.drop > 0.42) {
          S.splashed = true;
          snd('splash');
          if (!this.reduced) for (let i = 0; i < 10 && this.nb < POOL; i++) this.burst(this.X(this.two ? (this.tank.x0 + 1.9) : S.x), this.Y(this.tank.w0), 1, 'rgba(190, 206, 232, .9)');
        }
        if (S.drop > 1.9) S.drop = 0;
      }
      S.hit = Math.max(0, S.hit - dt * 2);
    }
    if (M.drop > 0) { M.drop += dt; if (M.drop > 1.9) M.drop = 0; }
  }
  /** They hit your target: you go in. */
  dunked(by) {
    this.mineTank.drop = 0.001;
    this.call(`${by.nm} dunked you`, 'end');
    if (!this.two) this.hit(this.X(1.1), this.Y(this.H - 1.5), 0.05, 0.5);
    if (this.sfx) this.sfx.land();
  }

  planeStep(dt) {
    const P = this.plane, wind = this.edge > 0 ? 0.45 : 0;
    if (P) {
      const n = 3, h = dt / n;
      for (let k = 0; k < n; k++) {
        const sp = Math.hypot(P.vx, P.vy);
        // Lift with forward speed, drag with the square of it, a little tailwind for the biggest number.
        // (Near the top of the court the lift goes: a plane thrown up levels off instead of leaving the picture.)
        const lift = 0.05 * P.vx * P.vx * clamp((P.y - 0.2) / 1.6), drag = 0.0095 * sp * sp;
        P.vy += (9 - lift) * h - (drag * P.vy) / Math.max(sp, 1e-6) * h;
        P.vx += (-(drag * P.vx) / Math.max(sp, 1e-6) + wind) * h;
        P.vx = Math.max(0.6, P.vx);
        P.x += P.vx * h; P.y += P.vy * h;
      }
      P.t += dt;
      if (P.y >= this.H - 0.9 || P.t > 9) {
        P.y = this.H - 0.9;
        const d = Math.max(0, P.x - this.home.x), mi = Math.round(d * this.perU);
        this.flights.push({ p: this.my, d, t: 0, mine: true });
        this.tell({ k: 'shot', d: mi });
        const x = this.X(P.x - this.cam), y = this.Y(this.H - 0.9);
        if (P.sd) { this.sdMine(mi); this.call(this.miles(mi), 'small'); }
        else if (d > this.best) {
          const was = this.best;
          this.best = d; this.my.bestD = d; this.mine(mi);
          this.call(was > 0 ? `${this.miles(mi)} · best` : this.miles(mi), 'small');
          this.shock(x, y, 26); this.hit(x, y, 0.06, 0.6);
        } else this.call(this.miles(mi), 'small');
        this.burst(x, y, 10, DIM);
        this.plane = null;
        if (this.sfx) this.sfx.land();
      }
    }
    // The lens follows your plane down the field, and comes back for the next throw.
    const want = P ? Math.max(0, P.x - 4) : 0;
    this.cam += (want - this.cam) * (1 - Math.exp(-(P ? 4 : 2.2) * dt));
    for (const f of this.flights) {
      const was = f.t;
      f.t += dt;
      // (theirs comes down after its glide: their best marked where it fell)
      if (!f.mine && was < 1.6 && f.t >= 1.6 && f.d > f.p.bestD) f.p.bestD = f.d;
    }
  }
  miles(v) { return this.stop.id === 'map' ? `${Math.round(v).toLocaleString('en-US')} mi` : this.fmt(v); }

  countStep(dt) {
    const R = this.run;
    if (R) {
      R.t += dt;
      const p = clamp(R.t / this.dur);
      R.v = this.span * Math.pow(p, 2.1);
      if (p >= 1) this.stopCount(true);
    } else if (this.nextAt != null && this.pt >= this.nextAt && this.tries < this.maxTries && this.canPlay()) { this.nextAt = null; this.run = { t: 0, v: 0 }; }
    for (const p of this.A) for (const m of p.marks) m.t += dt;
    for (const m of this.marks) m.t += dt;
    if (this.pop > 0) this.pop = Math.max(0, this.pop - dt * 3);
  }
  nextRun(after) { this.nextAt = this.pt + after; }
  tapCount() { if (this.canPlay() && this.run) this.stopCount(false); }
  stopCount(late) {
    const R = this.run, T = this.goal, sd = this.phase === 'sdplay';
    this.run = null; this.tries++;
    // (A try is told as how far along the count it stopped, against the figure: each device draws it on its own.)
    const off = this.stop.id === 'clock' ? Math.abs(R.v - T) * 8 : (Math.abs(R.v - T) / Math.max(T, 1e-9)) * 100;
    const p = late ? 0 : Math.round(Math.max(0, 100 - off) * 10) / 10, r = R.v / T;
    const mk = { r, p, t: 0, txt: p ? `${p.toFixed(1)}%` : '—', lv: 0 };
    this.stack(this.marks, mk);
    this.marks.push(mk);
    this.stopped = R.v; this.pop = 1;
    this.tell({ k: 'shot', r, p });
    const x = this.X(0.8) + (this.X(9.2) - this.X(0.8)) * clamp(R.v / this.span), y = this.Y(this.H * (this.two ? 0.62 : 0.55));
    if (sd) this.sdMine(p);
    else if (p > this.best) { this.best = p; this.mine(p); }
    if (!late) {
      this.hit(x, y, p >= 98 ? 0.1 : 0.06, p >= 98 ? 1 : 0.5);
      this.shock(x, y, p >= 98 ? 40 : 22);
      if (p >= 98) this.burst(x, y, 34);
    }
    this.call(late ? 'Too far' : p >= 99.5 ? 'Perfect' : `${p.toFixed(1)}%`, 'small');
    if (this.sfx) this.sfx.step(p / 100);
    if (this.tries < this.maxTries) this.nextRun(1.25);
  }
  /** Tries that land close together stack their figures (worked out once, as each is made). */
  stack(list, mk) {
    const span = this.span, w = 46 / Math.max(1, this.X(9.2) - this.X(0.8)) * span / this.goal;
    let lv = 0;
    for (const q of list) if (Math.abs(q.r - mk.r) < w) lv++;
    mk.lv = lv;
  }

  // ------------------------------------------------------------ the bots' sides (on the host's device)

  botStep(p, dt) {
    if ((p.botT -= dt) > 0) return;
    const r = this.brand, sk = p.skill;
    if (this.kind === 'hoops') {
      p.botT = 1.05 + r() * 0.9;
      const made = r() < sk;
      this.botSays(p, { k: 'shot', made });
      if (made) this.botSays(p, { k: 'pt', n: p.n + 1 });
    } else if (this.kind === 'dunk') {
      p.botT = 1.4 + r() * 1.2;
      if (r() < sk * 0.72) {
        // (at you, or at anyone else up on a plank; never at a seat already down)
        const pool = this.A.filter((q) => q !== p && !q.gone && (q === this.my || !q.seat || q.seat.drop <= 0));
        const who = pool.length ? pool[Math.floor(r() * pool.length)] : null;
        if (!who) return;
        this.botSays(p, { k: 'dunk', who: who.id });
        this.botSays(p, { k: 'pt', n: p.n + 1 });
      }
    } else if (this.kind === 'plane') {
      if (p.tries >= 3) return;
      p.botT = 3.2 + r();
      const d = (34 + 22 * sk + (r() - 0.5) * 16) * this.perU;
      this.botSays(p, { k: 'shot', d: Math.round(d) });
      if (Math.round(d) > p.n) this.botSays(p, { k: 'pt', n: Math.round(d) });
    } else if (this.kind === 'count') {
      if (p.tries >= 3) return;
      p.botT = 3 + r() * 1.4;
      const { pc, rr } = this.botTry(p);
      this.botSays(p, { k: 'shot', r: rr, p: pc });
      if (pc > p.n) this.botSays(p, { k: 'pt', n: pc });
    }
  }
  botTry(p) {
    const r = this.brand, pc = Math.round(Math.max(0, 100 - Math.abs((r() - 0.5) * 2) * (22 - p.skill * 14)) * 10) / 10;
    const off = this.stop.id === 'clock' ? (100 - pc) / 8 / 12 : (100 - pc) / 100;
    return { pc, rr: 1 + off * (r() < 0.5 ? -1 : 1) };
  }
  /** A bot's go in sudden death. */
  botGo(p, dt) {
    if ((p.botT -= dt) > 0) return;
    p.botT = 99;
    const r = this.brand, sk = p.skill;
    let n = 0;
    if (this.kind === 'hoops') { const made = r() < sk; this.botSays(p, { k: 'shot', made }); n = made ? 1 : 0; }
    else if (this.kind === 'dunk') {
      const hit = r() < sk * 0.72, pool = this.A.filter((q) => q !== p && !q.gone);
      if (hit && pool.length) this.botSays(p, { k: 'dunk', who: pool[Math.floor(r() * pool.length)].id });
      n = hit ? 1 : 0;
    } else if (this.kind === 'plane') { n = Math.round((34 + 22 * sk + (r() - 0.5) * 16) * this.perU); this.botSays(p, { k: 'shot', d: n }); }
    else { const { pc, rr } = this.botTry(p); this.botSays(p, { k: 'shot', r: rr, p: pc }); n = pc; }
    this.botSays(p, { k: 'sd', r: this.sdRound, n });
  }
  /** Something on the game's own clock, a little later. */
  later(sec, fn) { this.cues.push({ at: this.t + sec, fn }); }

  // ------------------------------------------------------------ drawing

  draw() {
    const g = this.g, k = this.k;
    // (a hit punches the picture in toward it, a touch, and lets go)
    const kk = this.kick * this.kick, z = 1 + 0.03 * kk;
    const sx = kk ? (Math.random() - 0.5) * 5 * kk : 0, sy = kk ? (Math.random() - 0.5) * 5 * kk : 0;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.setTransform(k * z, 0, 0, k * z, k * (sx + this.kx * (1 - z)), k * (sy + this.ky * (1 - z)));
    g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = 1;
    if (this.kind === 'hoops') this.drawHoops(g);
    else if (this.kind === 'dunk') this.drawDunk(g);
    else if (this.kind === 'plane') this.drawPlane(g);
    else this.drawCount(g);
    if (this.aim) this.drawAim(g);
    for (const s of this.shocks) {
      if (s.t >= s.life) continue;
      const u = s.t / s.life, e = ease.out(u);
      g.globalAlpha = (1 - u) * 0.8; g.strokeStyle = s.c; g.lineWidth = 1.5 + 2 * (1 - u);
      g.beginPath(); g.arc(s.x, s.y, s.r * (0.4 + 1.2 * e), 0, Math.PI * 2); g.stroke();
    }
    g.lineWidth = 2;
    for (let i = 0; i < this.nb; i++) {
      const b = this.bits[i], a = Math.min(1, (b.life - b.t) / 0.4), dx = Math.cos(b.r) * b.len / 2, dy = Math.sin(b.r) * b.len / 2;
      g.globalAlpha = a; g.strokeStyle = b.c;
      g.beginPath(); g.moveTo(b.x - dx, b.y - dy); g.lineTo(b.x + dx, b.y + dy); g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** The floor, a hairline, with the court's own light on it. */
  floor(g) {
    g.strokeStyle = this.floorGr; g.lineWidth = 1;
    g.beginPath(); g.moveTo(this.X(0), this.floorY); g.lineTo(this.X(10), this.floorY); g.stroke();
  }

  /** A ball's shading, drawn once for each colour and kept. */
  sprite(c) {
    const key = c.join();
    const memo = this.sprites || (this.sprites = new Map());
    let s = memo.get(key);
    if (s) return s;
    const R = 48;
    s = document.createElement('canvas'); s.width = s.height = R * 2;
    const g = s.getContext('2d');
    const gr = g.createRadialGradient(R * 0.65, R * 0.6, R * 0.1, R, R, R);
    gr.addColorStop(0, `rgb(${Math.min(255, c[0] + 40)}, ${Math.min(255, c[1] + 40)}, ${Math.min(255, c[2] + 40)})`);
    gr.addColorStop(0.6, `rgba(${c[0]}, ${c[1]}, ${c[2]}, .95)`); gr.addColorStop(1, `rgb(${Math.round(c[0] * 0.35)}, ${Math.round(c[1] * 0.35)}, ${Math.round(c[2] * 0.35)})`);
    g.fillStyle = gr; g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.fill();
    memo.set(key, s);
    return s;
  }

  /** A ball: silver (or their colour), lit from the top left, its seams turning with it. */
  ball(g, b, alpha = 1) {
    const x = this.X(b.x), y = this.Y(b.y), r = b.r * this.U;
    g.globalAlpha = alpha;
    g.drawImage(this.sprite(b.mine ? [226, 231, 240] : b.p.ink), x - r, y - r, r * 2, r * 2);
    g.strokeStyle = 'rgba(10,10,12,.45)'; g.lineWidth = Math.max(1, r * 0.08);
    g.save(); g.translate(x, y); g.rotate(b.spin || 0);
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke();
    g.beginPath(); g.arc(0, -r * 1.4, r * 1.15, 0.85, Math.PI - 0.85); g.stroke();
    g.beginPath(); g.arc(0, r * 1.4, r * 1.15, -Math.PI + 0.85, -0.85); g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  /** On fire: the last of your ball's way, a fading streak. */
  trail(g, b) {
    const n = Math.min(10, b.tn);
    if (n < 2) return;
    g.strokeStyle = HI; g.lineCap = 'round';
    for (let j = 1; j < n; j++) {
      const i0 = ((b.tn - j) % 10) * 2, i1 = ((b.tn - j - 1) % 10) * 2;
      g.globalAlpha = 0.5 * (1 - j / n); g.lineWidth = b.r * this.U * 1.4 * (1 - j / n);
      g.beginPath(); g.moveTo(this.X(b.tr[i0]), this.Y(b.tr[i0 + 1])); g.lineTo(this.X(b.tr[i1]), this.Y(b.tr[i1 + 1])); g.stroke();
    }
    g.globalAlpha = 1;
  }

  drawAim(g) {
    const A = this.aim, from = this.home;
    const dx = A.x0 - A.x, dy = A.y0 - A.y, d = Math.hypot(dx, dy);
    if (d < 0.2) return;
    const v = this.kind === 'plane' ? this.pull(dx, dy, d, 4.2, 17) : this.pull(dx, dy, d, 6.2, 21), gg = this.kind === 'plane' ? 6 : 26;
    // The first part of the way it would go, as dots that thin out.
    g.fillStyle = INK;
    for (let i = 1; i <= 11; i++) {
      const t = i * 0.042, x = from.x + v.vx * t, y = from.y + v.vy * t + 0.5 * gg * t * t;
      g.globalAlpha = Math.max(0.05, 0.78 - i * 0.065);
      g.beginPath(); g.arc(this.X(x), this.Y(y), Math.max(1.3, 3.2 - i * 0.18), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // The pull itself: a thread from the hand back to the ball.
    g.strokeStyle = 'rgba(211,216,224,.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(this.X(from.x), this.Y(from.y)); g.lineTo(this.X(from.x - dx * 0.5), this.Y(from.y - dy * 0.5)); g.stroke();
  }

  /** A name on the court, small, in its owner's colour. */
  tag(g, p, x, y, align = 'center', a = 0.85) {
    g.font = this.font.name; g.textAlign = align; g.textBaseline = 'alphabetic';
    g.globalAlpha = a; g.fillStyle = p.css;
    g.fillText(p.tagTxt || (p.tagTxt = p.nm.slice(0, 10)), x, y);
    g.globalAlpha = 1;
  }

  drawHoops(g) {
    const R = this.rim, U = this.U, x = this.X(R.x), y = this.Y(R.y), w = R.w * U, e = w * 0.28;
    this.floor(g);
    // Everyone else's spot on the floor, their name under it and their ball waiting there (more than two).
    if (!this.two) for (const p of this.others) {
      const s = p.spot;
      if (!p.flying) this.ball(g, { x: s.x, y: s.y, r: 0.26, mine: false, p, spin: 0 }, p.gone ? 0.15 : 0.55);
      this.tag(g, p, this.X(s.x), this.floorY + 13 + (p.lane % 2) * 11, 'center', p.gone ? 0.3 : 0.85);
    }
    // The board: glass, an inner square, on a post.
    const bx = this.X(R.x + R.w + 0.32);
    g.fillStyle = 'rgba(236,230,218,.05)'; g.strokeStyle = 'rgba(211,216,224,.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.rect(bx, this.Y(R.y - 1.9), 0.18 * U, 2.2 * U); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(211,216,224,.25)'; g.beginPath(); g.moveTo(bx + 0.18 * U, this.Y(R.y + 0.3)); g.lineTo(bx + 0.18 * U, this.Y(this.H)); g.stroke();
    // The back of the ring, then the balls, then its front and the net, so a ball goes through it.
    g.strokeStyle = SILVER; g.lineWidth = 2.2;
    g.beginPath(); g.ellipse(x, y, w, e, 0, Math.PI, Math.PI * 2); g.stroke();
    for (const b of this.balls) { if (b.tr && !b.gone) this.trail(g, b); this.ball(g, b, b.gone ? 0.3 : b.mine ? 1 : 0.85); }
    const sw = this.net, drop = 0.95 * U * (1 + 0.35 * sw);
    g.strokeStyle = INK; g.globalAlpha = 0.45 + 0.3 * sw; g.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (i / 6), sx = x - Math.cos(a) * w, sy = y + Math.sin(a) * e;
      const ex = x - Math.cos(a) * w * 0.55 + Math.sin(this.t * 9) * 2 * sw, ey = y + drop;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + ex) / 2 + (i - 3) * 1.5 * sw, (sy + ey) / 2, ex, ey); g.stroke();
    }
    for (const f of [0.35, 0.7]) { g.beginPath(); g.ellipse(x, y + drop * f, w * (1 - 0.45 * f), e * (1 - 0.4 * f), 0, 0, Math.PI); g.stroke(); }
    g.globalAlpha = 1;
    g.strokeStyle = HI; g.lineWidth = 2.4;
    g.beginPath(); g.ellipse(x, y, w, e, 0, 0, Math.PI); g.stroke();
    this.waiting(g);
  }

  /** Your ball, waiting to be thrown (it pops up again after each throw). */
  waiting(g) {
    if (this.watch || !this.my) return;
    const H = this.home, on = this.canPlay() && this.ready();
    if (this.aim) this.ball(g, { x: H.x, y: H.y, r: 0.34, mine: true, spin: 0 });
    else if (on) {
      const k = ease.back(clamp((this.t - this.lastShot - (this.kind === 'dunk' ? 0.42 : 0.35)) / 0.3));
      this.ball(g, { x: H.x, y: H.y + Math.sin(this.t * 3) * 0.04, r: 0.34 * Math.max(0.05, k), mine: true, spin: 0 }, 0.9);
    }
  }

  /** A paper figure on a plank: a head and a body, in a rider's colour. */
  figure(g, x, y, s, css, wave = 0, a = 0.92) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.globalAlpha = a; g.fillStyle = css; g.strokeStyle = 'rgba(8,8,10,.5)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(-15, -26, 0, -28); g.quadraticCurveTo(15, -26, 14, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, -38, 10, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = css; g.lineWidth = 4;
    g.beginPath(); g.moveTo(-12, -20); g.lineTo(-22, -34 - wave * 10); g.moveTo(12, -20); g.lineTo(22, -34 + wave * 6); g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  /** The water's top: a line that moves (more where someone has just gone in). */
  water(g, x0, x1, wy, by, splash, from = 0, to = 1) {
    g.fillStyle = 'rgba(160,180,210,.10)';
    g.beginPath(); g.moveTo(x0, wy);
    for (let i = 0; i <= 24; i++) {
      const u = i / 24, xx = lerp(x0, x1, u), near = u >= from && u <= to ? 1 : 0.25;
      g.lineTo(xx, wy + Math.sin(this.t * 3 + i * 0.7) * (2 + 6 * splash * near));
    }
    g.lineTo(x1, by); g.lineTo(x0, by); g.closePath(); g.fill();
  }

  drawDunk(g) {
    const T = this.tank, U = this.U;
    this.floor(g);
    const x0 = this.X(T.x0), x1 = this.X(T.x1), wy = this.Y(T.w0), by = this.Y(T.w1);
    if (this.two) this.drawDunk2(g, x0, x1, wy, by);
    else {
      // The long tank: glass walls, the water, and over it a plank and a target for each of the others.
      let sp = 0, from = 0, to = 1;
      for (const p of this.others) { const s = this.splash(p.seat.drop); if (s > sp) { sp = s; from = (p.seat.x - p.seat.cw / 2 - T.x0) / (T.x1 - T.x0); to = from + p.seat.cw / (T.x1 - T.x0); } }
      this.water(g, x0, x1, wy, by, sp, from, to);
      g.strokeStyle = 'rgba(211,216,224,.55)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x0, wy - 0.7 * U); g.lineTo(x0, by); g.lineTo(x1, by); g.lineTo(x1, wy - 0.7 * U); g.stroke();
      for (const p of this.others) this.seat(g, p, wy, by);
    }
    // You, in your own small tank: in when they hit yours. (Two: top left; more: bottom left.)
    const M = this.mineTank, mx = this.two ? this.X(0.3) : this.X(0.25), my = this.two ? this.Y(0.15) : this.Y(this.H - 2.25), mw = (this.two ? 2.0 : 1.7) * U, mh = (this.two ? 1.5 : 1.4) * U;
    if (this.my) {
      const mIn = M.drop > 0 ? clamp(M.drop / 0.4) * (1 - (M.drop > 1.3 ? clamp((M.drop - 1.3) / 0.6) : 0)) : 0;
      g.fillStyle = 'rgba(160,180,210,.09)'; g.fillRect(mx, my + mh * 0.55, mw, mh * 0.45);
      g.strokeStyle = 'rgba(211,216,224,.4)'; g.lineWidth = 1; g.strokeRect(mx, my + mh * 0.3, mw, mh * 0.7);
      this.figure(g, mx + mw * 0.5, my + mh * lerp(0.42, 0.98, ease.inOut(mIn)), U / 70, this.my.css);
      g.fillStyle = DIM; g.font = this.font.m18; g.textAlign = 'center'; g.fillText('YOU', mx + mw * 0.5, my + mh + 0.32 * U);
    }
    for (const b of this.balls) { if (b.tr && !b.gone) this.trail(g, b); this.ball(g, b, b.gone ? 0.3 : b.mine ? 1 : 0.85); }
    this.waiting(g);
  }

  /** Two players: their tank on the right, its plank swung by the target on the left (the head-to-head look). */
  drawDunk2(g, x0, x1, wy, by) {
    const T = this.tank, U = this.U, o = this.other, S = o.seat;
    this.water(g, x0, x1, wy, by, this.splash(S.drop));
    g.strokeStyle = 'rgba(211,216,224,.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x0, wy - 0.9 * U); g.lineTo(x0, by); g.lineTo(x1, by); g.lineTo(x1, wy - 0.9 * U); g.stroke();
    // The plank they sit on: it swings down when the target is hit.
    const fall = S.drop > 0 ? ease.out(clamp(S.drop / 0.35)) : 0, back = S.drop > 1.3 ? ease.inOut(clamp((S.drop - 1.3) / 0.6)) : 0;
    const ang = (fall - back) * 1.25, px = this.X(T.x0 + 0.5), py = this.Y(T.y);
    g.save(); g.translate(px, py); g.rotate(ang);
    g.fillStyle = 'rgba(236,230,218,.75)'; g.fillRect(0, -3, 2.7 * U, 5); g.restore();
    // …and them: up on it, in, then climbing back.
    const inT = S.drop > 0 ? clamp(S.drop / 0.5) : 0, outT = back;
    const fy = lerp(py - 2, by - 0.9 * U, ease.inOut(inT) * (1 - outT)), fx = this.X(T.x0 + 1.9);
    g.save(); g.beginPath(); g.rect(0, 0, this.w, wy + (inT > 0.4 && outT < 0.6 ? 0 : this.h)); g.clip();
    this.figure(g, fx, fy, U / 34, o.css, Math.sin(this.t * 4) * (1 - inT));
    g.restore();
    if (inT > 0.4 && outT < 0.6) this.figure(g, fx, fy, U / 34, o.css, 0, 0.45);
    g.fillStyle = INK; g.font = this.font.m24; g.textAlign = 'center';
    g.fillText(o.tagTxt || (o.tagTxt = o.nm.slice(0, 10)), this.X((T.x0 + T.x1) / 2), by + 0.5 * U);
    // The target, on its arm to the plank's catch.
    const tx = this.X(S.x), ty = this.Y(S.ty), tr = S.r * U * (1 + 0.18 * S.hit);
    g.strokeStyle = 'rgba(211,216,224,.4)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(tx + tr, ty); g.lineTo(px, py - 0.2 * U); g.stroke();
    this.target(g, o, tx, ty, tr, S.hit);
  }

  /** A target: rings in its owner's colour, flaring when hit. */
  target(g, p, tx, ty, tr, hit, a = 1) {
    for (let i = 3; i >= 1; i--) {
      if (i % 2) { g.fillStyle = p.css; g.globalAlpha = a * (0.25 + 0.5 * hit); } else { g.fillStyle = 'rgba(236,230,218,.12)'; g.globalAlpha = a; }
      g.beginPath(); g.arc(tx, ty, (tr * i) / 3, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = a; g.strokeStyle = HI; g.lineWidth = 1.6; g.beginPath(); g.arc(tx, ty, tr, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
  }

  /** One of the others over the long tank: their target, its arm, their plank, and them on it (or in). */
  seat(g, p, wy, by) {
    const S = p.seat, U = this.U, T = this.tank, cx = this.X(S.x), half = Math.min(0.62, S.cw * 0.34) * U;
    const py = this.Y(T.y), fall = S.drop > 0 ? ease.out(clamp(S.drop / 0.35)) : 0, back = S.drop > 1.3 ? ease.inOut(clamp((S.drop - 1.3) / 0.6)) : 0;
    const a = p.gone ? 0.3 : 1;
    // The target, high over them; its arm down to the plank's catch.
    const tx = cx, ty = this.Y(S.ty), tr = S.r * U * (1 + 0.18 * S.hit);
    g.strokeStyle = 'rgba(211,216,224,.3)'; g.lineWidth = 1.5; g.globalAlpha = a;
    g.beginPath(); g.moveTo(tx + tr * 0.7, ty + tr * 0.7); g.lineTo(cx + half, py - 0.15 * U); g.stroke();
    g.globalAlpha = 1;
    this.target(g, p, tx, ty, tr, S.hit, S.drop > 0 ? 0.45 * a : a);
    // The plank swings down from its far end; they drop in, and climb back.
    g.save(); g.translate(cx + half, py); g.rotate(-(fall - back) * 1.25);
    g.globalAlpha = 0.75 * a; g.fillStyle = INK; g.fillRect(-2 * half, -2.5, 2 * half, 4); g.restore();
    g.globalAlpha = 1;
    const inT = S.drop > 0 ? clamp(S.drop / 0.5) : 0, fy = lerp(py - 2, by - 0.7 * U, ease.inOut(inT) * (1 - back));
    const sc = Math.min(U / 34, (S.cw * U) / 90);
    g.save(); g.beginPath(); g.rect(0, 0, this.w, wy + (inT > 0.4 && back < 0.6 ? 0 : this.h)); g.clip();
    this.figure(g, cx, fy, sc, p.css, Math.sin(this.t * 4 + p.lane) * (1 - inT), 0.92 * a);
    g.restore();
    if (inT > 0.4 && back < 0.6) this.figure(g, cx, fy, sc, p.css, 0, 0.4 * a);
    this.tag(g, p, cx, by + 0.42 * U, 'center', 0.9 * a);
  }
  splash(d) { return d > 0 && d < 1.2 ? Math.sin(Math.PI * clamp((d - 0.3) / 0.9)) : 0; }

  /** A paper plane, folded: two wings and a keel, nose along its heading. */
  dart(g, x, y, ang, s, c, a = 1) {
    g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s); g.globalAlpha = a;
    g.fillStyle = c; g.strokeStyle = 'rgba(8,8,10,.4)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(14, 0); g.lineTo(-12, -7); g.lineTo(-7, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.3)';
    g.beginPath(); g.moveTo(14, 0); g.lineTo(-12, 5); g.lineTo(-7, 0); g.closePath(); g.fill();
    g.fillStyle = c; g.globalAlpha = a * 0.7; g.fill(); g.globalAlpha = a; g.stroke();
    g.restore(); g.globalAlpha = 1;
  }

  drawPlane(g) {
    const U = this.U, cam = this.cam, gy = this.Y(this.H - 0.9);
    const X = (u) => this.X(u - cam);
    // The field: a line, and a mark every so many miles.
    g.strokeStyle = 'rgba(211,216,224,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(this.X(0), gy); g.lineTo(this.X(10), gy); g.stroke();
    const stepMi = niceStep(this.perU * 6), stepU = stepMi / this.perU;
    const tk = this.ticks || (this.ticks = []);
    g.font = this.font.m20; g.textAlign = 'center'; g.fillStyle = DIM;
    for (let j = Math.max(0, Math.ceil((cam - this.home.x) / stepU)), u = j * stepU; u < cam + 12; j++, u = j * stepU) {
      const xx = X(this.home.x + u);
      if (xx < this.X(-0.2) || xx > this.X(10.2)) continue;
      g.strokeStyle = 'rgba(211,216,224,.3)'; g.beginPath(); g.moveTo(xx, gy); g.lineTo(xx, gy + 6); g.stroke();
      g.fillText(tk[j] || (tk[j] = Math.round(u * this.perU).toLocaleString('en-US')), xx, gy + 0.42 * U);
    }
    // A flag at each figure: how far each one's money really flew. (Words that would meet stand on a taller pole.)
    for (const f of this.flags) {
      const xx = X(this.home.x + f.u);
      if (xx < this.X(-0.5) || xx > this.X(10.5)) continue;
      const me = f.p === this.my, hi = me ? 0.95 : 0.7, top = gy - (1.3 + 0.42 * f.lv) * U;
      g.globalAlpha = f.p.gone ? 0.3 : 1;
      g.strokeStyle = me ? SILVER : f.p.css; g.lineWidth = 1.4; g.globalAlpha *= hi;
      g.beginPath(); g.moveTo(xx, gy); g.lineTo(xx, top); g.stroke();
      g.fillStyle = me ? SILVER : f.p.css;
      g.beginPath(); g.moveTo(xx, top); g.lineTo(xx + 0.42 * U, top + 0.18 * U); g.lineTo(xx, top + 0.36 * U); g.fill();
      g.globalAlpha = f.p.gone ? 0.3 : 1; g.fillStyle = INK; g.textAlign = 'left'; g.font = this.font.m20;
      g.fillText(f.label, xx + 0.1 * U, top - 0.12 * U);
      g.textAlign = 'center'; g.globalAlpha = 1;
    }
    // Where each throw came down: yours in ivory, theirs in their colour (their best a little taller).
    for (const f of this.flights) {
      const p = f.p, mine = f.mine, u = f.d, xx = X(this.home.x + u), k = ease.out(clamp(f.t / (mine ? 0.3 : 1.6)));
      if (!mine && k < 1) {
        // Theirs flies in along a glide of its own before it lands, their name over it.
        const pp = k, px = this.home.x + u * pp, py = this.home.y - 2.2 * Math.sin(Math.PI * pp) * (1 - pp * 0.4) + (this.H - 0.9 - this.home.y) * pp * pp;
        this.dart(g, X(px), this.Y(py), 0.3 * pp - 0.15, U / 30, p.css, 0.9);
        if (!this.two) this.tag(g, p, X(px), this.Y(py) - 0.32 * U, 'center', 0.8 * (1 - smoothEdge(pp)));
      }
      if (k >= 1 || mine) {
        const best = !mine && !this.two && same(f.d, p.bestD);
        g.fillStyle = mine ? INK : p.css; g.globalAlpha = 0.85;
        g.beginPath(); g.arc(xx, gy, best ? 4 : 3, 0, Math.PI * 2); g.fill();
        if (best) { g.strokeStyle = p.css; g.lineWidth = 1.4; g.beginPath(); g.moveTo(xx, gy - 5); g.lineTo(xx, gy - 0.42 * U); g.stroke(); }
        g.globalAlpha = 1;
      }
    }
    const P = this.plane;
    if (P) this.dart(g, X(P.x), this.Y(P.y), Math.atan2(P.vy, P.vx), U / 26, INK);
    else if (this.canPlay() && this.throws < this.maxThrows) {
      const A = this.aim, ang = A ? Math.atan2(A.y0 - A.y, A.x0 - A.x) : -0.35;
      this.dart(g, X(this.home.x), this.Y(this.home.y + (A ? 0 : Math.sin(this.t * 3) * 0.05)), ang, U / 26, INK);
      g.fillStyle = DIM; g.textAlign = 'center'; g.font = this.font.m20;
      g.fillText(this.phase === 'sdplay' ? 'SUDDEN DEATH · ONE THROW' : THROW[this.throws] || '', X(this.home.x), this.Y(this.home.y + 0.9));
    }
  }

  drawCount(g) {
    const U = this.U, cx = this.X(5), T = this.goal, span = this.span, two = this.two;
    const R = this.run, v = R ? R.v : this.stopped != null ? this.stopped : 0;
    const shown = (c) => (this.stop.id === 'clock' ? (((this.base + c) % 24) + 24) % 24 : Math.max(0, c));
    // The figure, as the ride sets its own: big, in the display face, counting (it pops when stopped).
    const size = Math.min(U * 2.1, this.w * 0.2) * (1 + 0.08 * ease.out(this.pop || 0));
    g.font = `400 ${Math.round(size)}px "Instrument Serif", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = R ? SILVER : DIM;
    const fy = this.Y(this.H * (two ? 0.36 : 0.31));
    if (!this.watch) g.fillText(this.fmt(shown(v)), cx, fy);
    g.font = this.font.m24; g.fillStyle = DIM;
    if (!this.watch) g.fillText(this.targetTxt, cx, fy + U * 0.75);
    // The rail: the count running along it, and the mark it is to be stopped on.
    const y = this.Y(this.H * (two ? 0.62 : 0.55)), x0 = this.X(0.8), x1 = this.X(9.2), at = (val) => x0 + (x1 - x0) * clamp(val / span);
    g.strokeStyle = 'rgba(211,216,224,.22)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    if (R) { g.strokeStyle = SILVER; g.beginPath(); g.moveTo(x0, y); g.lineTo(at(v), y); g.stroke(); }
    g.strokeStyle = HI; g.lineWidth = 1.5; g.beginPath(); g.moveTo(at(T), y - 14); g.lineTo(at(T), y + 14); g.stroke();
    // Every try: yours above the rail; theirs under it (two), or on a lane each under it, their name at its end (more).
    const dot = (m, css, up, yy0, labels) => {
      const k = ease.back(clamp(m.t / 0.45)), xx = at(m.r * T), yy = yy0 + (up ? -1 : 1) * 22 * k;
      g.fillStyle = css; g.globalAlpha = 0.9; g.beginPath(); g.arc(xx, yy, labels ? 4 : 3.2, 0, Math.PI * 2); g.fill();
      if (labels) { g.font = this.font.m18; g.globalAlpha = 0.85 * k; g.fillText(m.txt, xx, yy + (up ? -10 - m.lv * 13 : 18 + m.lv * 13)); }
      g.globalAlpha = 1;
    };
    g.textAlign = 'center';
    for (const m of this.marks) dot(m, INK, true, y, true);
    if (two) for (const m of this.other.marks) dot(m, this.other.css, false, y, true);
    else for (const p of this.others) {
      const ly = y + 30 + p.lane * 17;
      g.strokeStyle = p.css; g.globalAlpha = p.gone ? 0.08 : 0.2; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, ly); g.lineTo(x1, ly); g.stroke();
      g.globalAlpha = 1;
      for (const m of p.marks) {
        const k = ease.back(clamp(m.t / 0.45));
        g.fillStyle = p.css; g.globalAlpha = 0.9 * k; g.beginPath(); g.arc(at(m.r * T), ly, 3.4 * k, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      this.tag(g, p, x1, ly - 4, 'right', p.gone ? 0.3 : 0.85);
    }
    g.font = this.font.m20; g.fillStyle = DIM; g.textAlign = 'center';
    const label = this.phase === 'play' && !this.watch ? TRY[Math.min(3, this.tries + (this.run ? 1 : 0)) || 1] : this.phase === 'sdplay' && this.goLeft > 0 ? 'SUDDEN DEATH · ONE TRY' : '';
    if (label) g.fillText(label, cx, this.Y(this.H * (two ? 0.86 : 0.95)));
  }
}

const THROW = ['THROW 1 OF 3', 'THROW 2 OF 3', 'THROW 3 OF 3'];
const TRY = ['', 'TRY 1 OF 3 · TAP ANYWHERE', 'TRY 2 OF 3 · TAP ANYWHERE', 'TRY 3 OF 3 · TAP ANYWHERE'];
const smoothEdge = (u) => clamp((u - 0.75) / 0.25);

/** A round step for the field's marks: 1, 2 or 5 of a power of ten. */
function niceStep(v) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, v)))), m = v / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
