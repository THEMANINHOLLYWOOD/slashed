// Wrapped — a game on every stop's page, played on foot (Story, out of the train). Each stop is a court of its own:
// a hoop (3 on 3, or one on one, or alone), a pitch with two goals, a putting green whose hole moves on each time
// someone sinks it, or a bowling lane. Nothing ends: you play for as long as you stand there. Out of the train you
// walk with a tap (or the keys), and one round button does the sport's one thing (shoot, kick, putt, bowl, steal). It
// shows only where it can be used (the ball in your hands or at your feet, behind the line, beside whoever has the
// ball); until then a soft ring on the floor shows where to go. Press it and the ball's whole flight is drawn on the
// court; drag (anywhere, from the button) and the arc follows your finger; it turns gold when it goes in; let go and
// it flies that way. It is the only button: a power that is ready goes with the next press that it helps (the gold
// ring round the button fills as it comes back). The first time at each sport, you are walked to the ball and shown
// one shot, without a word, then it's yours.
//
// MOVES. Shoot, dribble, steal, kick, putt, bowl and the stance held while aiming were keyframed in Blender
// (tools/moves.py) and play on every figure out here, yours and everyone's (moves.js).
//
// POWERS. Everyone is the best in the party at something: the figure of theirs (from their made-up year, and their
// year's stops) that is highest of everyone's here, or the nearest they come to it. That is their power, and what it
// is about says what it does: money (volume, spend, a big day) makes the next shot a sure one; counts (cards,
// vendors, agents) double what it scores; distance (miles, reach) bends it home from anywhere; time (hours, the
// clock) is eight seconds of shots that need no aim; money back pulls the ball to you. A business's type is a small
// gift on top (a Rocket jumps higher, an Operator picks the ball up from further, …).
//
// TOGETHER (together.js, the ride's messages). Everyone out at a stop sees everyone else out there (whoever the Party
// page says you see), walking and shooting. Your group plays the game, whoever you see of it: every phone keeps the
// same roster of who is on the court (`on`, from everyone's `fg`, before who-you-see is asked), so every phone agrees
// on who plays, the teams and who keeps the ball. One ball; one of you keeps it honest (where it is, five times a
// second; who has it; the score; the teams), and stays its keeper until they go: a newcomer never takes it over, and
// where two say they keep it, the one who has kept it longest does. A shot goes to everyone as where it left and how
// fast, so it flies the same on every phone (balls are stepped at a fixed 120 a second for that), and carries the
// ball's turn (`q`), so a word from the keeper sent before the shot can't pull it back. A match has an id (`mid`):
// a new one starts every phone from nil together; within one, a score only goes up. Golf and bowling balls are each
// player's own, and each player says their own total.
//
//   fg { i, x, z, a, v, j }        where you are at stop i, your heading and speed, arms up (six a second)
//      … r, y, b, p, u            riding (vehicles.js): what, how high, its roll and pitch, the burner on; x z a v are the vehicle's
//   cb { i, s, p, v, h, q, sc, k, kt, mid, tm }  the ball, who holds it, its turn, the score, the hole, how long
//                                  they have kept it, the match, the teams (five a second, the keeper)
//   cs { i, b, p, v, q, x2, d, z } a shot: whose ball (b, '' the shared one), from p at v; x2: it counts double;
//                                  z: only set down there (a Refund), no stroke
//   cg { i }                       may I have the ball (to the keeper)
//   cp { i, by, n, tot, why, re }  points, and the total they make (from the keeper, or golf and bowling: from the
//                                  player; re: only the total again, for a keeper that missed it). by '#0' or '#1':
//                                  a team's own (an own goal)
//   cx { i }                       the pins stand up again (a Refund in bowling)
//
// Nothing of anyone's own year goes out: the powers come from the made-up years a party gives everyone.

import * as THREE from 'three';
import { figure, posed, strideOf, PACE, wingFor, chuteOpenPose, chuteFoldPose, tumble } from './walker.js';
import { NP } from './cast.js';
import { RAILKIT } from './rails.js';
import { vary, headlines } from './duo.js';
import { INKS, inkCss } from './together.js';
import { TYPES } from './data.js';
import { Moves, moveAt } from './moves.js';
import { coach, coached } from './coach.js';
import { measure } from './boxes.js';
import { GOLD, GOLD_HI, hex } from './gold.js';
import { canvas2d } from './kit.js';
import { fx } from './sound.js';
import { onTap } from './util.js';

const { WALK, RUN, STRIDE, FLOOR, SIDE, FRONT } = PACE;
const BACK = -3.25;                            // the far edge of what is walked on (a page's back row stands behind it)
const G = 3.2;                                 // gravity, in a page's units (a figure is 0.36 tall)
export const SPORTS = ['hoops', 'soccer', 'golf', 'bowling'];
export const SPORT = { hoops: 'Hoops', soccer: 'Soccer', golf: 'Mini golf', bowling: 'Bowling' };
const VERB = { hoops: 'Shoot', soccer: 'Kick', golf: 'Putt', bowling: 'Bowl' };
// The stance held while aiming, the move that lets go, and a stance's code on the wire (fg k).
const STANCE = { hoops: 'set', soccer: 'set-kick', golf: 'address', bowling: 'set-bowl' };
const MOVE = { hoops: 'shoot', soccer: 'kick', golf: 'putt', bowling: 'bowl' };
const KCODE = { set: 1, 'set-kick': 2, address: 3, 'set-bowl': 4 };
const KNAME = Object.fromEntries(Object.entries(KCODE).map(([k, v]) => [v, k]));
const DRIB = 6.5;                              // bounces a second (the dribble move is one bounce long)
/** The sport played at stop i (every phone the same). */
export const sportAt = (i) => SPORTS[((i % SPORTS.length) + SPORTS.length) % SPORTS.length];

const HALF = Math.PI / 2;
const COOL = 20;                               // seconds a power takes to come back
const BEAT = 1 / 6, KEEP = 0.2;                // your figure, and the ball, to the others
const STALE = 2.5;                             // someone not heard from for this long has gone back in
const QUICK = 0.1;                             // …ten times a second while it does anything more than walk: a jump, a fall, a parachute, a roll, a move
const ROLL_DUR = 0.56;                         // (walker.js TUMBLE.dur: a roll out of a hard landing)
const FOLD = 1.1;                              // (walker.js CHUTE.fold: a parachute let go of, folding)
const WIDE = 90, HIGH = 240;                   // how far from its stop (and up or down the mountain) a figure out roaming can be heard to be
const APART = 6;                               // a match ends when only one player has been out here this long
const STEP = 1 / 120;                          // the balls are stepped this often, on every phone alike
const CLAIM = 1;                               // a keeper not heard from for this long no longer says it keeps the ball
const SETTLED = 1;                             // where two say they keep it, one who has kept it (with others) this much longer stays; else the first to join
const GONE = 4;                                // someone not out here for this long has left the game (a shaky line comes back sooner)
const TEAM = ['Gold', 'Silver'];
const SIGN_W = 320, SIGN_H = 104, SIGN_S = 0.5; // the score over the goal: its canvas, and its width in the world
const SILVER = '#dfe4ec';
const SIGN_FONT = (px, w = 700) => `${w} ${px}px Inter, -apple-system, "Helvetica Neue", sans-serif`;

const HOOP = { x: 2.62, y: 0.5, z: -1.75, r: 0.072, board: 2.75 };
const GOALS = { x: 2.98, z0: -2.15, z1: -1.3, h: 0.26 };
const PINS = (() => { const out = []; for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) out.push([2.5 + row * 0.065, -1.75 + (k - row / 2) * 0.075]); return out; })();
const LANE = -0.6;                             // bowl from behind this line (x)

// What each figure is about, and the power it gives.
const KIND = { spend: 'aim', volume: 'aim', spike: 'aim', terminus: 'aim', cards: 'big', depart: 'big', vendors: 'big', agents: 'big', miles: 'range', map: 'range', hours: 'rapid', clock: 'rapid', returned: 'steal' };
const POWER = {
  aim: { name: 'Money shot', does: 'Your next shot can’t miss' },
  big: { name: 'Double up', does: 'Your next score counts twice' },
  range: { name: 'Long haul', does: 'Your next shot bends home from anywhere' },
  rapid: { name: 'Overtime', does: 'Eight seconds of perfect shots' },
  steal: { name: 'Refund', does: 'The ball comes back to you' },
};
const YR = { spend: 'card spend', cards: 'cards', miles: 'miles', hours: 'hours saved', returned: 'cash back' };
// A business's type, as a small gift in every game.
const PERK = {
  globetrotter: { wide: 0.25, say: 'aims a little truer' }, admachine: { cool: 0.7, say: 'powers come back faster' },
  saas: { slow: 1.3, say: 'the ring fills slower' }, nightshift: { long: 1.5, say: 'Overtime lasts longer' },
  rocket: { hop: 1.45, say: 'jumps higher' }, operator: { reach: 1.6, say: 'grabs from further' },
};

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : lo; };
const r3 = (v) => Math.round(v * 1000) / 1000;
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const first = (n) => String(n || '').split(' ')[0];
const seedOf = (p) => { const m = p && !p.bot && /^u-([a-z0-9]+)-/.exec(p.id); return m ? `me:${m[1]}` : p ? p.id : 'me'; };
const vec = (a) => (Array.isArray(a) && a.length === 3 ? [num(a[0], -9, 9), num(a[1], -2, 9), num(a[2], -9, 9)] : null);

/** A ball: where, how fast, how big, and how it bounces. */
const ballOf = (r, bounce = 0.62, roll = 1.2) => ({ p: [0, FLOOR + r, -1.7], v: [0, 0, 0], r, bounce, roll, h: '', mesh: null, by: '', x2: false, rest: 0, scored: false, sunk: false });

export class Court {
  /** `J`: the Journey. `cb`: { stage(), together, sfx }. */
  constructor(J, cb = {}) {
    this.J = J; this.cb = cb; this.T = cb.together || null;
    this.st = null; this.i = -1; this.sport = '';
    this.g = null;                       // the court's things, in the stop's own group
    this.them = new Map();               // id → someone else out here (their figure, where they are)
    this.balls = new Map();              // hoops, golf and bowling: id → that player's own ball; '' soccer's shared ball
    this.pins = [];
    this.pts = new Map();                // id → points this match ('#0', '#1': a team's own, from an own goal)
    this.on = new Map();                 // id → { i, seen, x, z }: who of your group is out where (seen or not)
    this.claims = new Map();             // id → { kt, at }: who said they keep the ball, and how long they had
    this.kid = ''; this.keptSince = 0;   // who keeps the ball (and since when, if you)
    this.mid = '';                       // this match
    this.tm = new Map();                 // id → 0 | 1: the teams of this match (the keeper deals them)
    this.roll = null;                    // who was in the game last frame (to say who joins and leaves)
    this.acc = 0;                        // time not yet stepped (STEP)
    this.k = 0;                          // golf: which hole
    this.sank = [];                      // golf: who has sunk this hole, in order
    this.now = 0; this.beatT = 0; this.keepT = 0; this.grabT = 0; this.dribT = 0; this.resetT = 0; this.pinT = 0;
    this.power = { kind: '', ready: 0, armed: false, until: 0 };
    this.me = null;
    this.lastOut = -99; this.heardAt = -1; this.heardT = -99; this.act = 0;                      // { id, name, ink, type }
    this.V = new THREE.Vector3(); this.PJ = {};
    this.aim = null;                     // while the button is held: { T0, off, dx, dy, gain, … } (see `aimAt`)
    this.mv = new Moves();               // your figure's moves (the others have their own: A.M)
    this.demo = null;                    // the first time at a sport: walked to the ball and shown a shot
    this.P = new Float32Array(NP);
    if (this.T) this.T.listen('ride', (m, from) => this.hear(m, from));
    this.hud();
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
  }

  // ---------------------------------------------------------------- on screen: the score, the two buttons

  hud() {
    const H = this.el = document.createElement('div');
    H.className = 'ct';
    H.hidden = true;
    H.innerHTML = `
      <div class="ct-top"><b class="ct-sport"></b><span class="ct-score"></span></div>
      <p class="ct-toast"></p>
      <div class="ct-pads">
        <button type="button" class="ct-pw" aria-label="Use your power"><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="bg" cx="20" cy="20" r="18"/><circle class="fill" cx="20" cy="20" r="18"/></svg><i>⚡</i><span class="ct-pw-t"><b></b><small></small></span></button>
        <button type="button" class="ct-go lg" aria-label="Shoot"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="bg" cx="40" cy="40" r="34"/><circle class="pwr" cx="40" cy="40" r="38.5"/><circle class="sweet" cx="40" cy="40" r="34"/><circle class="fill" cx="40" cy="40" r="34"/></svg><i class="ct-knob"></i><b>Shoot</b></button>
      </div>`;
    document.body.appendChild(H);
    const $ = (s) => H.querySelector(s);
    this.$ = { sport: $('.ct-sport'), score: $('.ct-score'), toast: $('.ct-toast'), go: $('.ct-go'), goT: $('.ct-go b'), knob: $('.ct-knob'), fill: $('.ct-go .fill'), sweet: $('.ct-go .sweet'), pwr: $('.ct-go .pwr'), pw: $('.ct-pw'), pwFill: $('.ct-pw .fill'), pwName: $('.ct-pw-t b'), pwDoes: $('.ct-pw-t small') };
    const B = this.$.go;
    const stop = (e) => { e.stopPropagation(); };
    for (const ev of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'touchstart']) { B.addEventListener(ev, stop); this.$.pw.addEventListener(ev, stop); }
    B.addEventListener('pointerdown', (e) => { e.preventDefault(); try { B.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } this.press(true, e); });
    B.addEventListener('pointermove', (e) => this.drag(e));
    B.addEventListener('pointerup', (e) => { e.preventDefault(); this.press(false, e); });
    B.addEventListener('pointercancel', () => { this.unaim(); this.holding = false; this.waitHold = false; });
    B.addEventListener('contextmenu', (e) => e.preventDefault());
    this.$.pw.addEventListener('click', () => this.usePower());
  }

  key(e, down) {
    if (!this.live || !this.J.out || e.repeat && down) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); this.press(down); }
    else if ((e.key === 'q' || e.key === 'Q') && down) { e.preventDefault(); this.usePower(); }
  }

  toast(text, k = 2.2) {
    const t = this.$.toast;
    t.textContent = text;
    t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('on'), k * 1000);
  }

  // ---------------------------------------------------------------- who is who

  /** You, as the court knows you: your name and ink in the party, your made-up year's type. */
  who() {
    const T = this.T, on = !!(T && T.on && T.s);
    const p = on ? T.person(T.id) : null;
    const Y = this.cb.year ? this.cb.year() : null;
    return { id: on ? T.id : 'me', name: p ? p.name : 'You', ink: p ? p.ink : 0, type: p && p.yr ? p.yr.type : (Y && Y.type) || 'operator', yr: p ? p.yr : null, n: p ? p.n : 0 };
  }

  /** Everyone in the party (people and bots), for who is the best at what. */
  field() {
    const T = this.T;
    if (!T || !T.on || !T.s) return [this.who()];
    return T.s.people.map((p) => ({ id: p.id, name: p.name, yr: p.yr, bot: p.bot, n: p.n }));
  }

  /**
   * Your power: of every figure (your made-up year's five, and each stop's headline), the one where you stand
   * highest in the party (first, if you are first at anything; ties go to the widest lead). Alone: your biggest.
   */
  findPower() {
    const J = this.J, me = this.who(), F = this.field(), stops = (J.stops || []).filter((s) => !s.own && s.id !== 'clock');
    const base = headlines(J.stops || []);
    const vals = new Map();
    for (const p of F) {
      const v = {};
      if (p.yr) for (const k of Object.keys(YR)) v[k] = Number(p.yr[k]) || 0;
      const h = vary(J.stops || [], seedOf(p), base);
      for (const s of stops) if (h[s.id] != null) v[s.id] = h[s.id];
      vals.set(p.id, v);
    }
    const mine = vals.get(me.id) || {};
    let best = null;
    for (const k of Object.keys(mine)) {
      if (!KIND[k]) continue;
      const all = [...vals.values()].map((v) => v[k]).filter((x) => x != null).sort((a, b) => b - a);
      const rank = all.indexOf(mine[k]) + 1, next = all[rank] != null ? all[rank] : all[rank - 2] != null ? all[rank - 2] : mine[k];
      const lead = mine[k] / Math.max(1e-9, next);
      if (!best || rank < best.rank || (rank === best.rank && lead > best.lead)) best = { k, rank, lead, v: mine[k], of: all.length };
    }
    if (!best) best = { k: 'spend', rank: 1, lead: 1, v: 0, of: 1 };
    const s = stops.find((q) => q.id === best.k);
    const label = YR[best.k] || (s ? s.kicker : best.k);
    const fmt = s && s.fmt ? s.fmt : (x) => Math.round(x).toLocaleString();
    const kind = KIND[best.k] || 'aim';
    this.power.kind = kind;
    this.power.why = best.of > 1 ? `#${best.rank} in ${label} of ${best.of}` : `${label}: ${fmt(best.v)}`;
    this.perk = PERK[me.type] || {};
    this.power.ready = Math.min(this.power.ready, 0);
  }

  // ---------------------------------------------------------------- the court, laid on a stop's page

  /** The stop the court is at now: where you are out, or (on the train) the stop it stands at, if anyone is out there. */
  stopNow(st) {
    const J = this.J, F = st.fig;
    if (F && F.mode === 'out' && F.i >= 0) return F.i;
    if (J.cap && J.cap.stop === J.at && !J.move && Math.abs(st.vel || 0) < 0.05) return J.at;
    return -1;
  }

  build(i) {
    const st = this.st, K = st.K, site = st.site && st.site[i];
    if (!site) return;
    this.clear();
    this.i = i; this.sport = sportAt(i);
    const X = i * RAILKIT.GAP, g = this.g = new THREE.Group();
    g.position.x = X;
    site.inner.add(g);
    this.owned = [];
    const mat = (o) => { const m = K.std ? K.std(o) : new THREE.MeshStandardMaterial(o); this.owned.push(m); return m; };
    const geo = (q) => { this.owned.push(q); return q; };
    const mesh = (q, m, cast = true) => { const o = new THREE.Mesh(geo(q), m); o.castShadow = cast; o.receiveShadow = true; g.add(o); return o; };
    const lineM = mat({ color: 0xf5efe2, roughness: 0.8, transparent: true, opacity: 0.55 });
    const flat = (q, x, z, m = lineM) => { const o = mesh(q, m, false); o.rotation.x = -Math.PI / 2; o.position.set(x, FLOOR + 0.004, z); return o; };
    const white = mat({ color: 0xf2f0ea, roughness: 0.5 }), steel = mat({ color: 0x2d3138, metalness: 0.6, roughness: 0.45 }), orange = mat({ color: 0xff7a2f, roughness: 0.55, emissive: 0x3a1200 });
    this.balls.clear(); this.pins = [];
    if (this.sport === 'hoops') {
      // A pole, a board, a rim and a net, at the right end of the page, and the three-point line on the floor.
      const pole = mesh(new THREE.CylinderGeometry(0.012, 0.016, HOOP.y + 0.16, 10), steel); pole.position.set(HOOP.board + 0.09, (HOOP.y + 0.16) / 2, HOOP.z);
      const arm = mesh(new THREE.BoxGeometry(0.1, 0.012, 0.012), steel); arm.position.set(HOOP.board + 0.045, HOOP.y + 0.1, HOOP.z);
      const board = mesh(new THREE.BoxGeometry(0.01, 0.16, 0.26), mat({ color: 0xffffff, roughness: 0.3, transparent: true, opacity: 0.85 })); board.position.set(HOOP.board, HOOP.y + 0.07, HOOP.z);
      const sq = mesh(new THREE.BoxGeometry(0.004, 0.06, 0.09), orange, false); sq.position.set(HOOP.board - 0.006, HOOP.y + 0.04, HOOP.z);
      const rim = mesh(new THREE.TorusGeometry(HOOP.r, 0.0045, 6, 28), orange); rim.rotation.x = Math.PI / 2; rim.position.set(HOOP.x, HOOP.y, HOOP.z);
      const net = mesh(new THREE.CylinderGeometry(HOOP.r, HOOP.r * 0.6, 0.07, 14, 1, true), mat({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.45, side: THREE.DoubleSide, wireframe: true }), false); net.position.set(HOOP.x, HOOP.y - 0.036, HOOP.z);
      this.net = net;
      const arc = flat(new THREE.RingGeometry(1.58, 1.6, 48, 1, Math.PI * 0.5, Math.PI), HOOP.x, HOOP.z); arc.rotation.z = 0;
      flat(new THREE.RingGeometry(0.34, 0.355, 32), HOOP.x - 0.75, HOOP.z);
      // (No shared ball: everyone out here has their own, by them on the rack, made as they come: `own`.)
    } else if (this.sport === 'soccer') {
      for (const side of [-1, 1]) {
        const x = side * GOALS.x, gz = (GOALS.z0 + GOALS.z1) / 2, w = GOALS.z1 - GOALS.z0;
        for (const z of [GOALS.z0, GOALS.z1]) { const p = mesh(new THREE.CylinderGeometry(0.007, 0.007, GOALS.h, 8), white); p.position.set(x, GOALS.h / 2, z); }
        const bar = mesh(new THREE.CylinderGeometry(0.007, 0.007, w, 8), white); bar.rotation.x = Math.PI / 2; bar.position.set(x, GOALS.h, gz);
        const net = mesh(new THREE.PlaneGeometry(w, GOALS.h, 8, 4), mat({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35, side: THREE.DoubleSide }), false);
        net.rotation.y = Math.PI / 2; net.position.set(x + side * 0.08, GOALS.h / 2, gz);
        flat(new THREE.PlaneGeometry(0.012, w + 0.5), x - side * 0.35, gz);
      }
      flat(new THREE.RingGeometry(0.34, 0.355, 40), 0, -1.72);
      flat(new THREE.PlaneGeometry(0.012, 2.8), 0, -1.72);
      const bm = mat({ color: 0xffffff, roughness: 0.6, map: this.panels(K) });
      this.balls.set('', this.dress(ballOf(0.036, 0.55, 1.0), bm, g));
      this.reset('', true);
    } else if (this.sport === 'golf') {
      this.green = mat({ color: 0x5fae6a, roughness: 0.95 });
      this.hole(this.k);
    } else {
      // The lane's lines and ten pins at its end.
      flat(new THREE.PlaneGeometry(3.6, 0.012), 0.75, -1.75 - 0.32);
      flat(new THREE.PlaneGeometry(3.6, 0.012), 0.75, -1.75 + 0.32);
      flat(new THREE.PlaneGeometry(0.012, 0.64), LANE, -1.75);
      const pinG = geo(new THREE.LatheGeometry([[0, 0], [0.016, 0.004], [0.02, 0.03], [0.011, 0.062], [0.008, 0.078], [0.012, 0.094], [0.009, 0.108], [0, 0.112]].map(([x, y]) => new THREE.Vector2(x, y)), 12));
      const pinM = mat({ color: 0xfbfaf6, roughness: 0.35 });
      for (const [x, z] of PINS) {
        const o = new THREE.Mesh(pinG, pinM); o.castShadow = true; g.add(o);
        this.pins.push({ x, z, o, down: 0, fall: 0, dir: 0, by: '' });
      }
      this.setPins();
    }
    this.guides(g, mat, geo);
    this.signs = this.makeSigns(g);
    this.match = false; this.apart = 0;
    this.findPower();
    this.$.sport.textContent = SPORT[this.sport];
    this.$.goT.textContent = VERB[this.sport];
    this.$.go.setAttribute('aria-label', VERB[this.sport]);
    this.pts.clear();
    this.drawScore();
    // The court's programs are made off the frame, and it is on the page once they are. Made as it was first drawn,
    // they held the frame you got out on (seven of them at hoops).
    const S = this.cb.stage ? this.cb.stage() : null;
    if (S && S.ready) { g.visible = false; S.ready(g).then(() => { g.visible = true; }); }
  }

  /** A ball's mesh, in the court's group. */
  dress(b, m, g) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(b.r, 18, 12), m);
    this.owned.push(o.geometry);
    o.castShadow = true;
    g.add(o);
    b.mesh = o;
    return b;
  }

  /** A football's black and white panels, drawn once. */
  panels(K) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#f4f2ec'; x.fillRect(0, 0, 128, 64);
    x.fillStyle = '#1b1d22';
    for (let k = 0; k < 6; k++) { x.beginPath(); const cx = (k % 3) * 44 + 20 + (k > 2 ? 22 : 0), cy = k > 2 ? 46 : 16; for (let j = 0; j < 5; j++) { const a = (j / 5) * Math.PI * 2; x[j ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 9, cy + Math.sin(a) * 9); } x.fill(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.owned.push(t);
    void K;
    return t;
  }

  /** Golf: hole `k` (the same for everyone: from the stop and its number), its tee and two blocks between. */
  hole(k) {
    const g = this.g;
    if (!g) return;
    if (this.holeG) { g.remove(this.holeG); this.holeG = null; }
    const R = rng(hash(`${this.i}:${k}`));
    const hx = -2.2 + R() * 4.6, hz = -2.9 + R() * 2.0;
    let tx = 0, tz = 0;
    for (let n = 0; n < 20; n++) { tx = -2.6 + R() * 5.2; tz = -2.9 + R() * 2.1; if (Math.hypot(tx - hx, tz - hz) > 1.8) break; }
    this.cup = { x: hx, z: hz, r: 0.04 };
    this.tee = { x: tx, z: tz };
    this.blocks = [];
    const H = this.holeG = new THREE.Group();
    const add = (q, m, cast = true) => { this.owned.push(q); const o = new THREE.Mesh(q, m); o.castShadow = cast; o.receiveShadow = true; H.add(o); return o; };
    const cupM = new THREE.MeshBasicMaterial({ color: 0x050403 }); this.owned.push(cupM);
    const cup = add(new THREE.CircleGeometry(this.cup.r, 20), cupM, false); cup.rotation.x = -Math.PI / 2; cup.position.set(hx, FLOOR + 0.005, hz);
    const apron = add(new THREE.CircleGeometry(0.32, 32), this.green, false); apron.rotation.x = -Math.PI / 2; apron.position.set(hx, FLOOR + 0.003, hz);
    const flagM = new THREE.MeshStandardMaterial({ color: 0xff4a4a, roughness: 0.6, side: THREE.DoubleSide }); this.owned.push(flagM);
    const pole = add(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); pole.position.set(hx, 0.15, hz);
    const flag = add(new THREE.PlaneGeometry(0.09, 0.05), flagM); flag.position.set(hx + 0.045, 0.27, hz);
    this.flag = flag;
    const teeM = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.8 }); this.owned.push(teeM);
    const tee = add(new THREE.RingGeometry(0.05, 0.06, 20), teeM, false); tee.rotation.x = -Math.PI / 2; tee.position.set(tx, FLOOR + 0.004, tz);
    const blockM = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 0.8 }); this.owned.push(blockM);
    for (let n = 0; n < 2; n++) {
      const f = 0.3 + 0.4 * R(), bx = tx + (hx - tx) * f + (R() - 0.5) * 0.5, bz = tz + (hz - tz) * f + (R() - 0.5) * 0.5;
      const w = 0.18 + R() * 0.22, d = 0.06;
      const along = R() < 0.5;
      const b = { x0: bx - (along ? w : d) / 2, x1: bx + (along ? w : d) / 2, z0: bz - (along ? d : w) / 2, z1: bz + (along ? d : w) / 2 };
      if (Math.hypot(bx - hx, bz - hz) < 0.3 || Math.hypot(bx - tx, bz - tz) < 0.3) continue;
      this.blocks.push(b);
      const o = add(new THREE.BoxGeometry(b.x1 - b.x0, 0.05, b.z1 - b.z0), blockM); o.position.set(bx, 0.025 + FLOOR, bz);
    }
    g.add(H);
    // Everyone's ball back on the tee.
    for (const b of this.balls.values()) { b.p = [tx, FLOOR + b.r, tz]; b.v = [0, 0, 0]; b.sunk = false; b.strokes = 0; if (b.mesh) b.mesh.visible = true; }
    this.sank = [];
    this.sunkAt = 0;
  }

  /** A player's own golf or bowling ball (made the first time they play). */
  own(id, ink) {
    let b = this.balls.get(id);
    if (b) return b;
    if (!this.g) return null;
    const golf = this.sport === 'golf', c = INKS[ink] || INKS[0];
    if (this.sport === 'hoops') {
      // A basketball of your own: orange, with a band in your colour round it, set down on the rack by the half line.
      b = ballOf(0.032, 0.66);
      const m = new THREE.MeshStandardMaterial({ color: 0xff7a2f, roughness: 0.55, emissive: 0x3a1200 });
      const bm = new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255) });
      this.owned.push(m, bm);
      this.dress(b, m, this.g);
      const band = new THREE.Mesh(new THREE.TorusGeometry(b.r * 1.01, 0.0042, 6, 24), bm);
      this.owned.push(band.geometry);
      b.mesh.add(band);
      b.owner = id;
      this.balls.set(id, b);
      this.rack(id);
      return b;
    }
    const m = new THREE.MeshStandardMaterial({ color: golf ? 0xffffff : new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255), roughness: golf ? 0.4 : 0.25, metalness: golf ? 0 : 0.2, emissive: golf ? new THREE.Color(c[0] / 600, c[1] / 600, c[2] / 600) : 0x000000 });
    this.owned.push(m);
    this.dress(b, m, this.g);
    if (golf) { b.p = [this.tee.x, FLOOR + b.r, this.tee.z]; b.strokes = 0; }
    else { b.p = [-2.6, FLOOR + b.r, -1.75]; b.mesh.visible = false; }
    b.owner = id;
    this.balls.set(id, b);
    return b;
  }

  reset(key, now = false) {
    const b = this.balls.get(key);
    if (!b) return;
    b.p = [this.sport === 'hoops' ? 0.6 : 0, FLOOR + b.r, -1.72]; b.v = [0, 0, 0]; b.h = ''; b.scored = false; b.by = ''; b.q = (b.q || 0) + 1;
    if (!now) this.resetT = 0;
  }

  /** Hoops: a ball put down on the rack, at its owner's place along it (by the order they joined: alike everywhere). */
  rack(id) {
    const b = this.balls.get(id);
    if (!b) return;
    let k = this.players().findIndex((p) => p.id === id);
    if (k < 0) k = hash(id) % 9;
    const row = Math.floor(k / 7), j = k % 7, off = (j % 2 ? -1 : 1) * Math.ceil(j / 2) * 0.15;
    b.p = [0.6 - row * 0.16, FLOOR + b.r, -1.72 + off]; b.v = [0, 0, 0]; b.h = ''; b.scored = false; b.by = ''; b.rest = 0;
    b.racked = true;
  }
  /** Hoops: the ball of someone who has left the court, gone with them. */
  unown(id) {
    const b = this.balls.get(id);
    this.balls.delete(id);
    if (!b || !b.mesh) return;
    if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
    b.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
  /** Soccer is played by two sides with one ball; hoops, golf and bowling each for themselves. */
  teamy() { return this.sport === 'soccer'; }

  setPins() { for (const P of this.pins) { P.down = 0; P.fall = 0; P.by = ''; P.o.position.set(P.x, FLOOR, P.z); P.o.rotation.set(0, 0, 0); } this.pinT = 0; }

  clear() {
    if (this.g && this.g.parent) this.g.parent.remove(this.g);
    for (const o of this.owned || []) try { o.dispose(); } catch (_) { /* fine */ }
    this.owned = [];
    this.blink = null;
    this.g = null; this.holeG = null; this.i = -1; this.sport = '';
    this.balls.clear(); this.pins = [];
    if (this.demo) this.stopDemo();
    if (this.aim) this.unaim();
    this.holding = false; this.waitHold = false;
    this.arc = null; this.halo = null; this.aim = null; this.demo = null;
    this.signs = null; this.match = false; this.apart = 0;
    this.kid = ''; this.claims.clear(); this.mid = ''; this.tm.clear(); this.roll = null; this.acc = 0; this.told = false;
    this.cbs = null; this.cbFrom = ''; this.away = null; this.pc = this.kc = null; this.solo = true; this.contest = null;
  }
  /** Everyone else's figures, gone (the stage is put away). */
  dropAll() { for (const id of [...this.them.keys()]) this.drop(id); if (this.st) { this.st.crowd = []; this.st.roamOthers = null; } }

  // ---------------------------------------------------------------- the others out here

  /** Someone else's figure, out at stop `i` (wherever they have roamed to: theirs, not only the court's). */
  avatar(id, i) {
    let A = this.them.get(id);
    const st = this.st;
    if (A) {
      if (A.i !== i && st && st.site[i]) {
        // (They walked on into another stop's ground: it is theirs now, and where they are is told from it.)
        const inner = st.site[i].inner;
        inner.add(A.root); inner.add(A.ring);
        A.inner = inner; A.i = i; A.fresh = true;
      }
      return A;
    }
    const T = this.T, p = T && T.person(id);
    if (!p || !st || !st.site[i]) return null;
    let F = null;
    try { F = figure(RAILKIT.PAPER, p.yr ? p.yr.type : 'operator', st.K.owned); } catch (err) { F = null; }
    const root = F ? F.root : new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 4, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
    const c = INKS[p.ink] || INKS[0];
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255), transparent: true, opacity: 0.85, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    st.site[i].inner.add(root);
    st.site[i].inner.add(ring);
    const tag = document.createElement('div');
    tag.className = 'ct-tag';
    tag.style.setProperty('--c', inkCss(p.ink));
    tag.textContent = first(p.name);
    tag.style.opacity = '0';
    tag.setAttribute('role', 'button'); tag.tabIndex = 0;
    onTap(tag, () => this.meet(id));                                     // (a tap on a name: to them)
    this.el.parentNode.appendChild(tag);
    A = { id, F, root, ring, tag, x: 0, z: -1.5, a: 0, tx: 0, tz: -1.5, ta: 0, v: 0, amt: 0, runK: 0, phase: 0, act: 0, seen: this.now, P: new Float32Array(NP), fresh: true, inner: st.site[i].inner, M: new Moves(), k: 0,
      i, y: FLOOR, ty: FLOOR, vy: 0, Pt: new Float32Array(NP), Pc: new Float32Array(NP), pT: -9, pk: 0, ch: null, wing: null, wingOwned: [], sway: Math.random() * 6.3, ru: -1, l: -1 };
    this.them.set(id, A);
    return A;
  }

  drop(id) {
    const A = this.them.get(id);
    if (!A) return;
    A.inner.remove(A.root); A.inner.remove(A.ring);
    A.ring.geometry.dispose(); A.ring.material.dispose();
    // (Their figure's own shapes and paints go with it: twenty people getting on and off the train all ride would
    // otherwise leave every figure ever built on the graphics card. Its printed textures are the stage's, and stay.)
    if (A.F) { for (const g of A.F.geos || []) g.dispose(); for (const m of A.F.mats || []) m.dispose(); }
    else { A.root.geometry.dispose(); A.root.material.dispose(); }
    for (const o of A.wingOwned) try { o.dispose(); } catch (_) { /* fine */ }
    A.tag.remove();
    this.them.delete(id);
  }

  /**
   * Who plays the game with you: you (if out) and your group out here, in the order they joined the party. From the
   * roster every phone keeps alike (`on`), not from whose figures this one shows, so who-you-see never splits a game.
   */
  players() {
    if (this.pAt === this.now && this.pOut === this.J.out && this.pc) return this.pc;
    const T = this.T, me = this.who(), out = [];
    if (this.J.out) out.push({ id: me.id, n: me.n, me: true });
    if (T && T.on) for (const [id, R] of this.on) if (id !== me.id && R.i === this.i && this.now - R.seen < STALE && T.mate(id)) { const p = T.person(id); if (p) out.push({ id, n: p.n }); }
    out.sort((a, b) => a.n - b.n);
    this.pc = out; this.pAt = this.now; this.pOut = this.J.out;       // (asked many times a frame: worked out once)
    return out;
  }
  /**
   * The one who keeps the ball honest. Alone, you. Together: whoever keeps it now, for as long as they are out here;
   * where more than one says they keep it, the one who has kept it SETTLED seconds longer, else the first to join
   * (a rule both phones read the same way, however late each heard the other); with no one saying so (the keeper
   * went), the first of the players. So someone walking on never takes it over from a game already going; and a new
   * keeper starts from the last word of the one before (`took`).
   */
  keeper() {
    if (this.kAt === this.now && this.kOut === this.J.out && this.kc) return this.kc;
    const P = this.players(), me = this.who().id;
    // (Only time kept with others counts: someone who was alone at the court a moment ago has kept nothing yet.)
    const solo = P.length <= 1;
    if (!solo && this.solo && this.kid === me) this.keptSince = this.now;
    this.solo = solo;
    if (solo) { const id = P.length ? P[0].id : me; this.keepBy(id); return id; }
    const kt = (id) => {
      if (id === me) return this.kid === me ? this.now - this.keptSince : -1;
      const c = this.claims.get(id);
      return c && this.now - c.at < CLAIM ? c.kt + (this.now - c.at) : -1;
    };
    const nOf = (id) => { const p = P.find((q) => q.id === id); return p ? p.n : 1e9; };
    let best = this.kid && P.some((p) => p.id === this.kid) ? this.kid : '', bk = best ? kt(best) : -1;
    for (const p of P) {
      if (p.id === best) continue;
      const k = kt(p.id);
      if (k >= 0 && (bk < 0 || k > bk + SETTLED || (k > bk - SETTLED && p.n < nOf(best)))) { best = p.id; bk = k; }
    }
    if (!best) best = P[0].id;
    // Still two saying so after a while (each heard the other late, right at the edge of SETTLED): the first to join
    // keeps it, and the other gives way, so it never stays two.
    const rival = best === me ? P.find((p) => p.id !== me && kt(p.id) >= 0 && p.n < nOf(me)) : null;
    if (rival) { if (this.contest == null) this.contest = this.now; if (this.now - this.contest > 2.5) best = rival.id; } else this.contest = null;
    this.keepBy(best);
    this.kc = best; this.kAt = this.now; this.kOut = this.J.out;
    return best;
  }
  keepBy(id) {
    if (id === this.kid) return;
    const me = this.who().id;
    this.kid = id;
    if (id === me) { this.keptSince = this.now; this.took(); }
  }

  /** You keep the ball now: carry on from the last word of whoever kept it before (its match, teams, hole, score, ball). */
  took() {
    let L = null;
    for (const [from, c] of this.cbs || []) if (from !== this.who().id && this.now - c.at < 3 && (!L || c.at > L.at)) L = c;
    if (!L) return;
    const m = L.m;
    if (typeof m.mid === 'string' && m.mid) { if (m.mid !== this.mid) this.pts.clear(); this.mid = m.mid.slice(0, 16); }
    if (m.tm && typeof m.tm === 'object') for (const [id, k] of Object.entries(m.tm)) if (this.T && this.T.person(id)) this.tm.set(id, k ? 1 : 0);
    if (m.sc && typeof m.sc === 'object') for (const [id, n] of Object.entries(m.sc)) this.pts.set(id, Math.max(this.pts.get(id) || 0, num(n, 0, 1e6) | 0));
    if (this.sport === 'golf' && Number.isFinite(Number(m.k)) && (m.k | 0) > this.k) { this.k = m.k | 0; this.hole(this.k); }
    const b = this.balls.get(''), p = vec(m.p), v = vec(m.v);
    if (b && m.s === this.sport && p && v) { b.p = p; b.v = v; b.h = typeof m.h === 'string' ? m.h : ''; }
    if (b) b.q = Math.max(b.q || 0, num(m.q, 0, 1e9) | 0) + 1;
  }
  keeps() { return this.keeper() === this.who().id; }
  /** 0 Gold, 1 Silver: as the keeper dealt them for this match (until it says, by the order of joining). */
  team(id) {
    if (this.tm.has(id)) return this.tm.get(id);
    if (id === '#0' || id === '#1') return id === '#1' ? 1 : 0;
    const P = this.players(), k = P.findIndex((p) => p.id === id);
    return k < 0 ? 0 : k % 2;
  }
  together() { return !!(this.T && this.T.on && this.players().length > 1); }
  /** A player's first name ('You' for you). */
  nameOf(id) { if (id === this.who().id) return 'You'; const p = this.T && this.T.person(id); return first(p ? p.name : '') || 'Someone'; }

  // ---------------------------------------------------------------- the match, and its score in the air

  /** Two or more out at one sport is a match: it starts on its own, from nil, and ends when you are alone a while. */
  matchTick(dt) {
    const tog = this.together(), P = this.players(), me = this.who().id, T = this.T;
    const team = this.teamy();
    this.apart = tog ? 0 : this.apart + dt;
    if (tog && !this.match) {
      this.match = true; this.told = false; this.roll = null;
      if (this.keeps()) { this.pts.clear(); this.tm.clear(); this.mid = Math.random().toString(36).slice(2, 10); P.forEach((p, k) => this.tm.set(p.id, k % 2)); }
      this.drawScore();
      for (const L of this.signs || []) L.pop = 1;
      if (this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui('go'); } catch (_) { /* quiet */ }
    } else if (this.match && this.apart > APART) { this.match = false; this.final(); return; }
    if (!this.match) return;
    // The keeper deals anyone new in to the side with fewer of you out here.
    if (team && this.keeps()) for (const p of P) if (!this.tm.has(p.id)) { const n = [0, 0]; for (const q of P) if (this.tm.has(q.id)) n[this.tm.get(q.id)]++; this.tm.set(p.id, n[1] < n[0] ? 1 : 0); }
    // Told once you know your side (from the keeper): which it is, and whether some of the game is hidden from you.
    if (!this.told && (!team || this.tm.has(me) || this.keeps())) {
      this.told = true;
      const hid = T ? P.filter((p) => !p.me && !T.sees(p.id)).length : 0;
      const also = hid ? ` · ${hid} you don't see ${hid === 1 ? 'is' : 'are'} playing` : '';
      this.toast(team ? `Match on · you're ${TEAM[this.team(me)]}${also}` : `Match on · most points wins${also}`, 3);
    }
    // Who walks on and who goes, said (a line that drops and comes back within GONE: nothing said).
    const ids = new Set(P.map((p) => p.id)), away = this.away || (this.away = new Map());
    if (this.roll) {
      const came = [...ids].filter((id) => id !== me && !this.roll.has(id) && !away.delete(id));
      for (const id of this.roll) if (id !== me && !ids.has(id) && !away.has(id)) away.set(id, this.now);
      const went = [];
      for (const [id, t] of away) if (ids.has(id)) away.delete(id); else if (this.now - t >= GONE) { away.delete(id); went.push(id); }
      if (came.length) this.toast(came.length > 1 ? `${came.length} joined the game` : `${this.nameOf(came[0])} joined${team ? ` ${TEAM[this.team(came[0])]}` : ' the game'}`);
      else if (went.length) this.toast(went.length > 1 ? `${went.length} left the game` : `${this.nameOf(went[0])} left the game`);
    }
    this.roll = new Set([...ids, ...away.keys()]);
  }

  /** The match is over (everyone else went): who won, said. */
  final() {
    const me = this.who().id, team = this.teamy();
    let text = '', won = false;
    if (team) {
      const t = [0, 0];
      for (const [id, n] of this.pts) t[this.team(id)] += n;
      if (!t[0] && !t[1]) return;
      const w = t[0] === t[1] ? -1 : t[0] > t[1] ? 0 : 1;
      text = w < 0 ? `Match over · a tie at ${t[0]}` : `Match over · ${TEAM[w]} wins ${Math.max(...t)} to ${Math.min(...t)}`;
      won = w >= 0 && this.team(me) === w;
    } else {
      const top = [...this.pts].filter(([id]) => id[0] !== '#').sort((a, b) => b[1] - a[1]);
      if (!top.length || !top[0][1]) return;
      text = top[1] && top[1][1] === top[0][1] ? `Match over · a tie at ${top[0][1]}` : `Match over · ${this.nameOf(top[0][0])} ${top[0][0] === me ? 'win' : 'wins'} with ${top[0][1]}`;
      won = top[0][0] === me;
    }
    this.toast(text, 3.4);
    if (won && this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui('win'); } catch (_) { /* quiet */ }
  }

  /** Where the score hangs: over the hoop's board, over both goals, over the pins, over the cup. */
  makeSigns(g) {
    const at = [];
    if (this.sport === 'hoops') at.push([HOOP.board - 0.03, HOOP.y + 0.26, HOOP.z]);
    else if (this.sport === 'soccer') for (const side of [-1, 1]) at.push([side * GOALS.x, GOALS.h + 0.13, (GOALS.z0 + GOALS.z1) / 2]);
    else if (this.sport === 'bowling') at.push([PINS[6][0], 0.3, -1.75]);
    else at.push([this.cup ? this.cup.x : 0, 0.3, this.cup ? this.cup.z : -1.75]);
    return at.map(([x, y, z]) => {
      const [cv, c] = canvas2d(SIGN_W, SIGN_H);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
      this.owned.push(tex, m);
      const s = new THREE.Sprite(m);
      s.center.set(0.5, 0); s.renderOrder = 992; s.frustumCulled = false; s.visible = false;
      s.position.set(x, y, z); s.scale.set(SIGN_S, SIGN_S * SIGN_H / SIGN_W, 1);
      g.add(s);
      return { s, m, cv, c, tex, key: null, pop: 0, o: 0, x, y, z, ph: at.length > 1 ? x : 0 };
    });
  }

  /** What a sign says now: the teams' totals (soccer), or the best three (hoops, golf, bowling). */
  tally() {
    const T = this.T, me = this.who().id;
    if (this.teamy()) {
      const t = [0, 0];
      for (const [id, n] of this.pts) t[this.team(id)] += n;
      return { team: t };
    }
    const P = this.players(), rows = P.map((p) => [p.id === me ? 'You' : first((T && T.person(p.id) || {}).name || ''), this.pts.get(p.id) || 0]);
    return { rows: rows.sort((a, b) => b[1] - a[1]).slice(0, 3) };
  }

  paintSign(L, v) {
    const c = L.c, W = SIGN_W, H = SIGN_H;
    c.clearRect(0, 0, W, H);
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0,0,0,.65)'; c.shadowBlur = 12; c.shadowOffsetY = 2;
    if (v.team) {
      c.textAlign = 'right'; c.font = SIGN_FONT(70); c.fillStyle = GOLD; c.fillText(String(v.team[0]), W / 2 - 26, H / 2 + 4);
      c.textAlign = 'left'; c.fillStyle = SILVER; c.fillText(String(v.team[1]), W / 2 + 26, H / 2 + 4);
      c.textAlign = 'center'; c.font = SIGN_FONT(40, 400); c.fillStyle = 'rgba(240,242,246,.55)'; c.fillText('·', W / 2, H / 2 + 2);
    } else {
      const rows = v.rows, n = Math.max(1, rows.length), h = Math.min(40, (H - 8) / n);
      c.font = SIGN_FONT(Math.round(h * 0.78), 600);
      rows.forEach(([name, pts], k) => {
        const y = 4 + h * (k + 0.5) + (H - 8 - h * n) / 2;
        c.fillStyle = k === 0 && pts > 0 ? GOLD_HI : 'rgba(240,242,246,.9)';
        c.textAlign = 'left'; c.fillText(name.slice(0, 10), 26, y);
        c.textAlign = 'right'; c.fillText(String(pts), W - 26, y);
      });
    }
    L.tex.needsUpdate = true;
  }

  /** The signs fade in for a match, pop when a point lands, and bob a little; golf's sign follows the cup. */
  signTick(dt) {
    if (!this.signs) return;
    const on = this.match && this.i >= 0, v = on ? this.tally() : null, key = v ? JSON.stringify(v) : null;
    for (const L of this.signs) {
      if (key && key !== L.key) { if (L.key) L.pop = 1; L.key = key; this.paintSign(L, v); }
      L.o += ((on ? 1 : 0) - L.o) * damp(5, dt);
      L.pop = Math.max(0, L.pop - dt * 2.2);
      const k = SIGN_S * (1 + 0.32 * Math.sin(Math.PI * L.pop) * L.pop);
      L.s.scale.set(k, k * SIGN_H / SIGN_W, 1);
      L.m.opacity = L.o;
      L.s.visible = L.o > 0.01;
      if (this.sport === 'golf' && this.cup) { L.x = this.cup.x; L.z = this.cup.z; }
      L.s.position.set(L.x, L.y + Math.sin(this.now * 1.7 + L.ph) * 0.008 + 0.03 * Math.sin(Math.PI * L.pop), L.z);
    }
  }

  // ---------------------------------------------------------------- the network

  send(m) { if (this.T && this.T.on) this.T.send('ride', m); }

  hear(m, from) {
    if (!m || typeof m !== 'object' || !this.T) return;
    const T = this.T, i = num(m.i, -1, 99) | 0;
    if (m.t === 'fg') {
      // The roster of who of your group is out where, whoever this phone shows: the game is played by it.
      if (T.mate(from)) {
        const O = this.on.get(from);
        if (i < 0) this.on.delete(from);
        else { const N = O || {}; N.i = i; N.seen = this.now; N.x = num(m.x, -WIDE, WIDE); N.z = num(m.z, -WIDE, WIDE); this.on.set(from, N); }
        if (!O || i < 0 || O.i !== i) this.pc = this.kc = null;
        // Hoops: whether their own ball is in their hands (and where it lies when it isn't, in case a shot was lost).
        if (i >= 0 && i === this.i && this.sport === 'hoops' && this.g) {
          const b = this.own(from, (T.person(from) || {}).ink);
          if (b && m.o && this.now - (b.csT || -9) > 0.4) { if (b.h !== from) { const A = this.them.get(from); if (A) A.M.play('grab', 0.05); } b.h = from; b.v = [0, 0, 0]; b.racked = false; }
          else if (b && !m.o && b.h === from) b.h = '';
          const bp = vec(m.bp);
          if (b && bp && !b.h && !b.racked && b.rest > 0.5 && Math.hypot(bp[0] - b.p[0], bp[2] - b.p[2]) > 0.25) { b.p = bp; b.v = [0, 0, 0]; }
        }

      }
      if (i >= 0 && i !== this.i && T.sees(from)) { this.heardAt = i; this.heardT = this.now; }
      if (i < 0 || !T.sees(from) || !this.st || !this.st.site[i]) { if (this.them.has(from)) this.drop(from); return; }
      const A = this.avatar(from, i);
      if (!A) return;
      const rk = typeof m.r === 'string' && /^[a-z]{3,10}$/.test(m.r) ? m.r : '';     // riding (vehicles.js)
      // (Out roaming they can be well away from the stop's page, up a ledge or down the mountain: as far as that.)
      const nx = rk ? num(m.x, -4.6, 4.6) : num(m.x, -WIDE, WIDE), nz = rk ? num(m.z, -4.7, 1.2) : num(m.z, -WIDE, WIDE);
      const ny = rk ? num(m.y, -0.2, 3) : m.y == null ? FLOOR : num(m.y, -HIGH, HIGH);
      // How fast they were going between the last two words from them: between words they are drawn carrying on at
      // that pace, so a walker glides (and a faller falls) instead of stepping from one heard place to the next.
      const gap = this.now - A.seen;
      if (!A.fresh && !rk && gap > 0.04 && gap < 0.6) { A.vx = (nx - A.tx) / gap; A.vz = (nz - A.tz) / gap; A.vy = (ny - A.ty) / gap; } else { A.vx = 0; A.vz = 0; A.vy = 0; }
      A.tx = nx; A.tz = nz; A.ta = num(m.a, -10, 10); A.v = num(m.v, 0, 3); A.act = m.j ? 1 : A.act; A.seen = this.now;
      A.k = rk ? 0 : num(m.k, 0, 4) | 0;
      A.rk = rk; A.ty = ny; A.tb = rk ? num(m.b, -7, 7) : 0; A.tp = rk ? num(m.p, -2, 2) : 0; A.burn = rk && m.u ? 1 : 0;
      // How they are posed, when it is more than a walk (a jump, a fall, a parachute, a roll, a move): as they are.
      if (!rk && Array.isArray(m.p) && m.p.length === NP) {
        if (this.now - A.pT > 0.4) for (let j = 0; j < NP; j++) A.Pc[j] = A.P[j];
        for (let j = 0; j < NP; j++) A.Pt[j] = num(m.p[j], -7, 7);
        A.pT = this.now;
      }
      // Their parachute: how far open and how hard flared, or how far folded once they are down.
      if (!rk && Array.isArray(m.c) && m.c.length === 3) A.ch = [num(m.c[0], 0, 1), num(m.c[1], 0, 1), num(m.c[2], -1, 1)];
      else A.ch = null;
      // Rolling out of a hard landing: how far over.
      if (!rk && m.u != null) { A.ru = num(m.u, 0, 1); A.ruT = this.now; } else A.ru = -1;
      // A landing: the cards near it shake and the balls near it skitter, for everyone as for them.
      const l = m.l == null ? -1 : num(m.l, 0, 1e9) | 0;
      if (!rk && l >= 0 && A.l >= 0 && l !== A.l) this.landing(A, num(m.ls, 0, 30), nx, ny, nz);
      A.l = l;
      if (A.fresh) { A.x = A.tx; A.z = A.tz; A.a = A.ta; A.y = A.ty; A.fresh = false; }
      return;
    }
    if (m.t === 'ft') {
      // A card they touched: it answers here too (if its page is open here).
      const F = this.st && this.st.fig;
      if (i >= 0 && T.sees(from) && F && F.fireAt && typeof m.k === 'string' && m.k.length < 80) F.fireAt(i, m.k, num(m.g, 0, 999) | 0);
      return;
    }
    if (i !== this.i || !T.mate(from)) return;
    const S = this.sport;
    if (m.t === 'cs') {
      const key = typeof m.b === 'string' ? m.b : '';
      if (key && key !== from) return;
      const p = vec(m.p), v = vec(m.v);
      if (!p || !v) return;
      const b = key ? this.own(from, (T.person(from) || {}).ink) : this.balls.get('');
      if (!b) return;
      b.p = p; b.v = v; b.h = ''; b.by = from; b.x2 = !!m.x2; b.scored = false; b.rest = 0; b.knocked = 0; b.csT = this.now; b.racked = false;
      b.rand = rng(hash(`${b.p.join()}|${b.v.join()}`));
      if (m.q != null) b.q = Math.max(b.q || 0, num(m.q, 0, 1e9) | 0);
      if (key && b.mesh) b.mesh.visible = true;
      if (key && S === 'golf' && !m.z) b.strokes = (b.strokes || 0) + 1;
      const A = this.them.get(from);
      if (A && !m.d) A.M.play(MOVE[S], Math.max(0, moveAt(MOVE[S])));
      return;
    }
    if (m.t === 'cx') { if (S === 'bowling') this.setPins(); return; }
    if (m.t === 'cb') {
      this.claims.set(from, { kt: num(m.kt, 0, 1e7), at: this.now });
      (this.cbs || (this.cbs = new Map())).set(from, { m, at: this.now });
      this.kc = null;
      const me = this.who().id;
      if (from !== this.keeper()) {
        // Someone else who says they keep it, in the same match (a line that dropped and came back): no point of theirs is lost.
        if (m.mid && m.mid === this.mid && m.sc && typeof m.sc === 'object') for (const [id, n] of Object.entries(m.sc)) if (T.person(id) || id === '#0' || id === '#1') this.pts.set(id, Math.max(this.pts.get(id) || 0, num(n, 0, 1e6) | 0));
        return;
      }
      // A keeper other than the last one heard: its ball is taken as it says, whatever turn it has counted to.
      const fresh = from !== this.cbFrom;
      this.cbFrom = from;
      // A new match: every phone from nil, together. (A keeper from before match ids says none: its score as it is.)
      if (typeof m.mid === 'string' && m.mid && m.mid !== this.mid) { this.mid = m.mid.slice(0, 16); this.pts.clear(); }
      else if (!m.mid && m.sc) this.pts.clear();
      if (m.tm && typeof m.tm === 'object') {
        const was = this.tm.get(me);
        this.tm = new Map(Object.entries(m.tm).filter(([id]) => T.person(id)).slice(0, 64).map(([id, k]) => [id, k ? 1 : 0]));
        if (this.told && was != null && this.tm.has(me) && this.tm.get(me) !== was) this.toast(`You're ${TEAM[this.tm.get(me)]} now`);
      }
      const b = this.balls.get('');
      // (Its turn: a word from the keeper sent before a shot it hadn't heard yet is older than the ball here.)
      const q = m.q == null ? null : num(m.q, 0, 1e9) | 0;
      if (b && m.s === S && (q == null || fresh || q >= (b.q || 0)) && !(b.by === me && this.now - (b.shotT || -9) < 0.5)) {   // (just shot it: the keeper hasn't heard yet)
        const p = vec(m.p), v = vec(m.v), h = typeof m.h === 'string' ? m.h : '';
        if (q != null) b.q = q;
        if (p && v && !(b.h && b.h === me && h === me)) {
          const far = Math.hypot(p[0] - b.p[0], p[1] - b.p[1], p[2] - b.p[2]);
          if (far > 0.25 || h !== b.h) { b.p = p; b.v = v; }
          else { for (let k = 0; k < 3; k++) { b.p[k] += (p[k] - b.p[k]) * 0.35; b.v[k] += (v[k] - b.v[k]) * 0.5; } }
        }
        this.handOff(b.h, h);
        b.h = h;
      }
      if (S === 'golf' && Number.isFinite(Number(m.k)) && (m.k | 0) !== this.k) { this.k = m.k | 0; this.hole(this.k); if (this.match || this.J.out) this.toast(`Hole ${this.k + 1}`); }
      // Within a match a score only goes up, so a word that left before the last point can't take it away again.
      if (m.sc && typeof m.sc === 'object') for (const [id, n] of Object.entries(m.sc)) if (T.person(id) || id === '#0' || id === '#1') this.pts.set(id, Math.max(this.pts.get(id) || 0, num(n, 0, 1e6) | 0));
      // Golf and bowling: your own total is yours to say. The keeper is behind it (it missed a word): say it again.
      if (this.sport === 'golf' || this.sport === 'bowling') {
        const mine = this.pts.get(me) || 0, said = m.sc && m.sc[me] ? num(m.sc[me], 0, 1e6) | 0 : 0;
        if (mine > said && this.now - (this.reT || -9) > 1) { this.reT = this.now; this.send({ t: 'cp', i: this.i, by: me, n: 0, tot: mine, re: 1 }); }
      }
      this.drawScore();
      return;
    }
    if (m.t === 'cg') { if (this.keeps()) { if (m.s) this.robbery(from); else this.grant(from); } return; }
    if (m.t === 'cp') {
      const by = typeof m.by === 'string' && (T.person(m.by) || m.by === '#0' || m.by === '#1') ? m.by : from;
      const n = num(m.n, 0, 50) | 0, me = this.who().id;
      if (from !== this.keeper() && by !== from) return;
      const now = m.tot != null ? num(m.tot, 0, 1e6) | 0 : (this.pts.get(by) || 0) + (by === me ? 0 : n);
      this.pts.set(by, Math.max(this.pts.get(by) || 0, now));
      this.drawScore();
      if (m.re) return;
      if (m.why) this.toast(by[0] === '#' ? String(m.why).slice(0, 60) : `${this.nameOf(by)} · ${String(m.why).slice(0, 40)}`);
      if (by === me && n && this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui('coin'); } catch (_) { /* quiet */ }
      if (S === 'golf' && n && !this.sank.includes(by)) this.sank.push(by);
    }
  }

  /** Keeper: the shared ball is theirs now (if it is free and they are near it). */
  grant(id) {
    const b = this.balls.get('');
    if (!b || b.h || b.p[1] > 0.3) return;
    this.handOff('', id);
    b.h = id; b.v = [0, 0, 0]; b.q = (b.q || 0) + 1;
    this.keepT = 0;
  }

  // ---------------------------------------------------------------- your hand on it

  press(down, e = null) {
    if (!this.live || !this.J.out) return;
    if (this.st && this.st.fig && this.st.fig.ride) { this.unaim(); return; }          // riding: hands full
    if (e && this.demo) this.stopDemo();
    this.holding = down;
    if (down) {
      // One button: a power that is ready goes with this press, without a button of its own.
      const need = this.need();
      if (this.autoPower(need)) { this.waitHold = !!this.need(); return; }
      if (this.stealable()) { this.steal(); return; }
      // Not near what you play (the keys, or a press as it goes away): off to it first, and the aim starts once you
      // are there, if it is still held.
      if (need) { this.goTo(need); this.waitHold = true; return; }
      if (this.rapid()) { this.release(this.aimAt(this.goalPoint())); return; }
      this.startAim(e);
      return;
    }
    this.waitHold = false;
    if (!this.aim) return;
    const T = this.target();
    this.unaim(false);
    this.release(T);
  }

  /** Where it should go: the rim, the goal's middle, the cup, the head pin. */
  goalPoint() {
    const S = this.sport, me = this.who().id;
    if (S === 'hoops') return { x: HOOP.x, y: HOOP.y, z: HOOP.z };
    if (S === 'soccer') { const side = this.together() && this.team(me) === 1 ? -1 : 1; return { x: side * (GOALS.x + 0.05), y: 0, z: (GOALS.z0 + GOALS.z1) / 2 }; }
    if (S === 'golf') return { x: this.cup.x, y: 0, z: this.cup.z };
    return { x: PINS[0][0], y: 0, z: PINS[0][1] };
  }

  /** Where the ball leaves from: your hands (hoops, bowling), or where it lies (soccer, golf). */
  origin() {
    const F = this.st.fig, S = this.sport, me = this.who();
    if (S === 'hoops') { const h = this.handAt(F.fig, F.x, F.z, F.yaw); return h || [F.x + Math.cos(F.yaw) * 0.04, 0.34, F.z - Math.sin(F.yaw) * 0.04]; }
    if (S === 'soccer') { const b = this.balls.get(''); return b ? b.p.slice() : [F.x, FLOOR + 0.036, F.z]; }
    if (S === 'golf') return this.own(me.id, me.ink).p.slice();
    return [F.x + 0.06, FLOOR + 0.036, F.z];
  }

  /**
   * Press: aiming starts at where it should go, put off by a little (more from further away, none with a power that
   * can't miss): what your finger does from here is the shot. `e` is the press (none: the keys, or the walk-through).
   */
  startAim(e) {
    const P = this.power, S = this.sport, R = Math.random;
    const sure = this.rapid() || (P.armed && (P.kind === 'aim' || P.kind === 'range'));
    const T0 = this.goalPoint(), o = this.origin(), d = Math.hypot(T0.x - o[0], T0.z - o[2]);
    const wide = 1 - ((this.perk && this.perk.wide) || 0);
    const r = sure ? 0 : (S === 'golf' ? 0.05 + 0.05 * d : S === 'bowling' ? 0.06 : 0.05 + 0.045 * d) * wide * (0.65 + 0.35 * R());
    const a = S === 'bowling' ? (R() < 0.5 ? HALF : -HALF) : R() * Math.PI * 2;
    this.aim = { T0, off: { x: Math.cos(a) * r, z: Math.sin(a) * r }, sx: e ? e.clientX : 0, sy: e ? e.clientY : 0, dx: 0, dy: 0, gain: this.pxGain(T0), show: null, on: false, t: 0 };
    this.mv.hold(STANCE[S]);
    this.$.go.classList.add('aiming');
  }

  /** World units a pixel of drag moves the aim, near where it should go (half the finger's speed: fine control). */
  pxGain(T) {
    const S = this.cb.stage ? this.cb.stage() : null, X = this.i * RAILKIT.GAP;
    if (!S || !S.project) return 0.004;
    const a = {}, b = {};
    S.project(X + T.x - 0.25, T.y || FLOOR, T.z, a); S.project(X + T.x + 0.25, T.y || FLOOR, T.z, b);
    const px = Math.hypot(b.x - a.x, b.y - a.y);
    return px > 8 && Number.isFinite(px) ? clamp((0.5 / px) * 0.55, 0.0008, 0.02) : 0.004;
  }

  drag(e) {
    const A = this.aim;
    if (!A || !e || A.demo) return;
    A.dx = e.clientX - A.sx; A.dy = e.clientY - A.sy;
  }

  /** Where the ball is aimed now: where it should go, put off, moved by your finger (right is right, up is away). */
  target() {
    const A = this.aim;
    if (!A) return this.goalPoint();
    return { x: A.T0.x + A.off.x + A.dx * A.gain, y: A.T0.y, z: A.T0.z + A.off.z + A.dy * A.gain };
  }
  aimAt(T) { return { x: T.x, y: T.y, z: T.z }; }

  unaim(fade = true) {
    this.aim = null;
    this.$.go.classList.remove('aiming', 'on');
    this.$.knob.style.transform = '';
    if (fade || !this.mv.busy()) this.mv.hold(this.sport === 'hoops' && this.mine() ? 'dribble' : null);
    if (this.arc) this.arc.g.visible = false;
  }

  mine() { const me = this.who().id, b = this.balls.get(this.sport === 'hoops' ? me : ''); return !!b && b.h === me; }

  /** How fast the ball goes from `p` to land at `T` (hoops: through the rim's height on a high arc). */
  velOf(p, T) {
    const S = this.sport, d = Math.hypot(T.x - p[0], T.z - p[2]), a = Math.atan2(T.z - p[2], T.x - p[0]);
    if (S === 'hoops') {
      const to = [T.x + 0.006, HOOP.y + 0.006, T.z], t = 0.62 + 0.27 * d;     // (a high arc: it drops in, clear of the front of the rim)
      return [(to[0] - p[0]) / t, (to[1] - p[1]) / t + 0.5 * G * t, (to[2] - p[2]) / t];
    }
    if (S === 'soccer') { const sp = Math.min(5.2, 1.5 + 1.05 * d), up = Math.min(1.3, 0.25 + 0.2 * d); return [Math.cos(a) * sp, up, Math.sin(a) * sp]; }
    if (S === 'golf') { const sp = Math.sqrt(2 * 1.4 * Math.max(0.02, d)); return [Math.cos(a) * sp, 0, Math.sin(a) * sp]; }
    const sp = 3.3; return [Math.cos(a) * sp, 0, Math.sin(a) * sp];
  }

  /**
   * The ball's flight from `p` at `v`, as it will go (the same rules as `step`, without anyone in the way): points
   * along it for the arc, and whether it goes in.
   */
  predict(p, v, out) {
    const S = this.sport, r = S === 'hoops' ? 0.032 : S === 'golf' ? 0.017 : 0.036, dt = 1 / 60;
    const bounce = S === 'hoops' ? 0.66 : S === 'soccer' ? 0.55 : S === 'golf' ? 0.3 : 0.2, roll = S === 'soccer' ? 1.0 : S === 'golf' ? 1.5 : S === 'hoops' ? 1.2 : 0.25;
    const q = p.slice(), u = v.slice(), pts = out.pts;
    let n = 0, on = false, end = 0, bounces = 0;
    const me = this.who().id, side = this.together() && this.team(me) === 1 ? -1 : 1;
    for (let k = 0; k < 150; k++) {
      const y0 = q[1];
      u[1] -= G * dt;
      q[0] += u[0] * dt; q[1] += u[1] * dt; q[2] += u[2] * dt;
      if (q[1] < FLOOR + r) { q[1] = FLOOR + r; if (u[1] < -0.15) { u[1] = -u[1] * bounce; bounces++; } else u[1] = 0; }
      if (q[1] <= FLOOR + r + 0.002) { const sp = Math.hypot(u[0], u[2]); if (sp > 0) { const dec = S === 'golf' ? 1.4 * dt : sp * roll * dt; const f = Math.max(0, sp - dec) / sp; u[0] *= f; u[2] *= f; } }
      if (S === 'golf') for (const B of this.blocks || []) if (q[0] > B.x0 - r && q[0] < B.x1 + r && q[2] > B.z0 - r && q[2] < B.z1 + r) { const ox = Math.min(q[0] - (B.x0 - r), B.x1 + r - q[0]), oz = Math.min(q[2] - (B.z0 - r), B.z1 + r - q[2]); if (ox < oz) { u[0] = -u[0] * 0.8; q[0] = q[0] < (B.x0 + B.x1) / 2 ? B.x0 - r : B.x1 + r; } else { u[2] = -u[2] * 0.8; q[2] = q[2] < (B.z0 + B.z1) / 2 ? B.z0 - r : B.z1 + r; } }
      if (Math.abs(q[0]) > SIDE - r && S !== 'soccer') { q[0] = Math.sign(q[0]) * (SIDE - r); u[0] = -u[0] * 0.6; }
      if (q[2] < BACK + r) { q[2] = BACK + r; u[2] = Math.abs(u[2]) * 0.6; }
      if (k % 3 === 0 && n < pts.length / 3) { pts[n * 3] = q[0]; pts[n * 3 + 1] = q[1]; pts[n * 3 + 2] = q[2]; n++; }
      end = k;
      if (S === 'hoops') {
        if (u[1] < 0 && y0 >= HOOP.y && q[1] < HOOP.y && Math.hypot(q[0] - HOOP.x, q[2] - HOOP.z) < HOOP.r - r * 0.4) { on = true; }
        if (u[1] < 0 && q[1] < HOOP.y - 0.12 || bounces) break;
      } else if (S === 'soccer') {
        if (side * q[0] > GOALS.x && q[2] > GOALS.z0 && q[2] < GOALS.z1 && q[1] < GOALS.h) { on = true; break; }
        if (Math.abs(q[0]) > SIDE - r) break;
        if (Math.hypot(u[0], u[2]) < 0.05 && q[1] < FLOOR + r + 0.01) break;
      } else if (S === 'golf') {
        if (Math.hypot(q[0] - this.cup.x, q[2] - this.cup.z) < this.cup.r && Math.hypot(u[0], u[2]) < 1.3) { on = true; break; }
        if (Math.hypot(u[0], u[2]) < 0.02) break;
      } else {
        if (q[0] >= PINS[0][0]) { on = Math.abs(q[2] - PINS[0][1]) < 0.05; break; }
        if (Math.hypot(u[0], u[2]) < 0.05) break;
      }
    }
    if (n < pts.length / 3) { pts[n * 3] = q[0]; pts[n * 3 + 1] = q[1]; pts[n * 3 + 2] = q[2]; n++; }
    out.n = n; out.on = on; out.t = end * dt; out.end = q;
    return out;
  }

  /** Let go: the move plays, and the ball goes at its moment, at `T` (from where the hands are then). */
  release(T) {
    const S = this.sport, me = this.who().id;
    if (S === 'hoops' && !this.mine()) return;
    const go = () => { if (S === 'hoops' && !this.mine()) return; this.fire(T); };
    this.mv.hold(null);
    this.mv.play(MOVE[S], 0, go);
    this.shotPend = this.now;
    this.act = 1;
    void me;
  }

  /** The sport's one thing, at once, toward `T` (where it should go if none is given). */
  fire(T = null) {
    const F = this.st && this.st.fig, me = this.who(), S = this.sport;
    if (!F) return;
    const P = this.power, armed = P.armed;
    if (!T || this.rapid() || (armed && P.kind === 'aim')) T = this.goalPoint();       // (Money shot, Overtime: it can't miss)
    const x2 = armed && P.kind === 'big';
    if (armed) { P.armed = false; P.ready = this.now + COOL * ((this.perk && this.perk.cool) || 1); this.drawPower(); }
    const home = armed && P.kind === 'range';
    if (S === 'hoops') {
      const b = this.balls.get(me.id);
      if (!b || b.h !== me.id) return;
      const from = this.origin(), v = this.velOf(from, T);
      b.three = Math.hypot(HOOP.x - F.x, HOOP.z - F.z) > 1.6;
      this.shoot(me.id, b, from, v, x2, home);
    } else if (S === 'soccer') {
      const b = this.balls.get('');
      if (!b) return;
      if (!home && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) > 0.26) return;
      this.shoot('', b, b.p.slice(), this.velOf(b.p, T), x2, home);
    } else if (S === 'golf') {
      const b = this.own(me.id, me.ink);
      if (b.sunk) return;
      b.strokes = (b.strokes || 0) + 1;
      this.shoot(me.id, b, b.p.slice(), this.velOf(b.p, home ? this.goalPoint() : T), x2, home);
    } else {
      const b = this.own(me.id, me.ink);
      if (F.x > LANE) return;
      const from = this.origin();
      b.mesh.visible = true;
      this.shoot(me.id, b, from, this.velOf(from, T), x2, home);
    }
    if (this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui('throw'); } catch (_) { /* quiet */ }
  }

  // ---------------------------------------------------------------- stealing (the shared ball)

  /**
   * Beside whoever has the shared ball, and not just after it changed hands: a press takes it. (Hoops was played with
   * one ball and stolen from; since Dec 11, 2026 everyone has their own ball there, and nothing is taken off anyone.)
   */
  stealable() {
    if (this.sport !== 'hoops' || this.balls.has('') === false) return false;
    const b = this.balls.get(''), F = this.st && this.st.fig, me = this.who().id;
    if (!b || !b.h || b.h === me || !F || F.ride) return false;
    if (this.now - (this.stoleT || -9) < 1.2) return false;
    return Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < 0.2 * ((this.perk && this.perk.reach) || 1);
  }

  steal() {
    this.stoleT = this.now;
    this.mv.play('steal');
    this.act = 1;
    if (this.keeps()) this.robbery(this.who().id);
    else this.send({ t: 'cg', i: this.i, s: 1 });
  }

  /** Keeper: `id` reached in for the ball. It is theirs if they are beside it and it hasn't only just changed hands. */
  robbery(id) {
    const b = this.balls.get('');
    if (!b || !b.h || b.h === id) { if (b && !b.h) this.grant(id); return; }
    if (this.now - (b.handT || -9) < 0.8) return;
    const me = this.who().id, F = this.st && this.st.fig;
    const O = id === me ? null : this.on.get(id);
    const at = id === me ? (F ? { x: F.x, z: F.z } : null) : O ? { x: O.x, z: O.z } : null;   // (where they last said they are, not an eased figure)
    if (!at || Math.hypot(b.p[0] - at.x, b.p[2] - at.z) > 0.26) return;
    this.handOff(b.h, id);
    b.h = id; b.q = (b.q || 0) + 1;
    this.keepT = 0;
  }

  /** The ball changed hands (heard from the keeper, or the keeper's own call): the moves that go with it. */
  handOff(from, to) {
    if (from === to) return;
    const b = this.balls.get('');
    if (b) b.handT = this.now;
    const me = this.who().id;
    const fig = (id) => (id === me ? this.mv : (this.them.get(id) || {}).M);
    if (from && to) {
      const s = fig(to), r = fig(from);
      if (s && to !== me) s.play('steal', 0.12);
      if (r) r.play('robbed');
      if (from === me) this.unaim();
      // Said, so a ball gone from your hands is never a mystery.
      if (to === me) this.toast(`You stole it from ${this.nameOf(from)}`);
      else if (from === me) this.toast(`${this.nameOf(to)} stole it`);
      if ((to === me || from === me) && this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui(to === me ? 'right' : 'wrong'); } catch (_) { /* quiet */ }
    } else if (to && !from) {
      const s = fig(to);
      if (s && !(to === me && this.aim)) s.play('grab', 0.05);
    }
  }

  /** The power, used by the one button when it is ready and would help now. Says whether this press was spent on it. */
  autoPower(need) {
    const P = this.power, S = this.sport;
    if (!P.kind || P.ready > this.now || P.armed || (P.kind === 'rapid' && P.until > this.now)) return false;
    if (P.kind === 'steal') {
      // money back: the ball comes to you when it is away from you (hoops, soccer) or your putt is long (golf)
      if ((need && (S === 'hoops' || S === 'soccer')) || S === 'golf') { this.usePower(); return S !== 'golf'; }
      return false;
    }
    if (need) return false;                        // armed only when the shot is about to go
    this.usePower();
    return false;
  }

  rapid() { return this.power.kind === 'rapid' && this.power.until > this.now; }

  /** Where you must be to play, if you are not there: { x, z } (or null). */
  need() {
    const F = this.st && this.st.fig, me = this.who().id;
    if (!F) return null;
    const S = this.sport, reach = 0.16 * ((this.perk && this.perk.reach) || 1);
    if (S === 'hoops') { const b = this.own(me, this.who().ink); if (b && b.h === me) return null; if (b && !b.h && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < reach && b.p[1] < 0.35) { this.take(); return null; } return b ? { x: b.p[0], z: b.p[2] } : null; }
    if (S === 'soccer') { const b = this.balls.get(''); return b && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) > 0.22 ? { x: b.p[0] - 0.08, z: b.p[2] } : null; }
    if (S === 'golf') { const b = this.own(me, this.who().ink); if (b.sunk) return null; return Math.hypot(b.p[0] - F.x, b.p[2] - F.z) > 0.3 ? { x: b.p[0] - 0.1, z: b.p[2] + 0.06 } : null; }
    return F.x > LANE ? { x: LANE - 0.4, z: -1.75 } : null;
  }

  /**
   * To someone out here (their name tapped, or the party's `near`): a quick glide to just beside them, turning to face
   * them as it lands. False: they are not out here (or you are not).
   */
  meet(id) {
    const F = this.st && this.st.fig, A = this.them.get(id);
    if (!F || F.mode !== 'out' || F.ride || !this.J.out || !A || A.rk || this.now - A.seen > STALE) return false;
    if (this.demo) this.stopDemo();
    if (this.aim) this.unaim();
    let dx = F.x - A.x, dz = F.z - A.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) { dx = -1; dz = 0; d = 1; }
    const x = clamp(A.x + (dx / d) * 0.24, -SIDE + 0.08, SIDE - 0.08), z = clamp(A.z + (dz / d) * 0.24, BACK + 0.1, FRONT - 0.04);
    try { F.cancel(); } catch (_) { /* nothing to cancel */ }
    this.blink = { x0: F.x, z0: F.z, x, z, y0: F.yaw, yaw: Math.atan2(-(A.z - z), A.x - x), t: 0, dur: clamp(0.28 + Math.hypot(x - F.x, z - F.z) * 0.06, 0.3, 0.55) };
    return true;
  }

  /** The glide `meet` started, a frame of it (eased in and out, the figure turning toward them as it goes). */
  blinkTick(dt, F) {
    const B = this.blink;
    if (!B) return;
    if (!F || F.mode !== 'out' || F.ride) { this.blink = null; return; }
    B.t = Math.min(1, B.t + dt / B.dur);
    const e = B.t * B.t * B.t * (B.t * (B.t * 6 - 15) + 10);
    F.x = B.x0 + (B.x - B.x0) * e; F.z = B.z0 + (B.z - B.z0) * e;
    F.yaw = B.y0 + wrap(B.yaw - B.y0) * Math.min(1, e * 1.4);
    F.vx = F.vz = 0;
    if (B.t >= 1) this.blink = null;
  }

  goTo(at) {
    const F = this.st && this.st.fig;
    if (!F || F.mode !== 'out') return;
    try { F.cancel(); F.goTo(clamp(at.x, -SIDE + 0.08, SIDE - 0.08), clamp(at.z, BACK + 0.1, FRONT - 0.04), true); } catch (_) { /* its own path finding said no */ }
  }

  /** Your own ball, picked up (hoops). The shared ball: the keeper says so (on the keeper's own phone, at once). */
  take() {
    const me = this.who().id;
    if (this.sport === 'hoops') {
      const b = this.balls.get(me);
      if (!b || b.h) return;
      b.h = me; b.v = [0, 0, 0]; b.racked = false;
      if (!this.aim) this.mv.play('grab', 0.05);
      return;
    }
    if (this.keeps()) this.grant(me);
    else if (this.now - this.grabT > 0.3) { this.grabT = this.now; this.send({ t: 'cg', i: this.i }); }
  }

  shoot(key, b, p, v, x2, home, drib = false) {
    const me = this.who().id;
    b.p = p.map(r3); b.v = v.map(r3); b.h = ''; b.by = me; b.shotT = this.now; b.racked = false; b.x2 = x2; b.home = home; b.scored = false; b.rest = 0; b.knocked = 0;
    b.q = (b.q || 0) + 1;
    b.rand = rng(hash(`${b.p.join()}|${b.v.join()}`));                   // (the pins fall the same way on every phone)
    this.send({ t: 'cs', i: this.i, b: key, p: b.p, v: b.v, q: b.q, x2: x2 ? 1 : undefined, d: drib ? 1 : undefined });
    this.act = 1;
  }

  usePower() {
    if (!this.live || !this.J.out) return;
    const P = this.power;
    if (P.ready > this.now) { this.toast(`${POWER[P.kind].name} is back in ${Math.ceil(P.ready - this.now)}s`); return; }
    if (P.kind === 'rapid') {
      P.until = this.now + 8 * ((this.perk && this.perk.long) || 1);
      P.ready = this.now + COOL * ((this.perk && this.perk.cool) || 1);
      this.toast('Overtime: every shot is perfect');
    } else if (P.kind === 'steal') {
      const me = this.who().id, hoops = this.sport === 'hoops', b = this.balls.get(hoops ? me : '');
      if (b && (hoops || this.sport === 'soccer')) {
        const F = this.st.fig;
        const v = [(F.x - b.p[0]) / 0.7, 0.5 * G * 0.7 + (0.1 - b.p[1]) / 0.7, (F.z - b.p[2]) / 0.7];
        b.h = '';
        this.shoot(hoops ? me : '', b, b.p.slice(), v, false, false, true);
        const at = this.i;
        if (hoops) setTimeout(() => { if (this.i !== at || this.sport !== 'hoops') return; this.take(); }, 650);
      } else if (this.sport === 'golf') {
        const g2 = this.own(me, this.who().ink);
        g2.p = [g2.p[0] + (this.cup.x - g2.p[0]) * 0.6, g2.p[1], g2.p[2] + (this.cup.z - g2.p[2]) * 0.6].map(r3); g2.v = [0, 0, 0];
        this.send({ t: 'cs', i: this.i, b: me, p: g2.p, v: g2.v, d: 1, z: 1 });       // (set down nearer: the others see it there too)
      } else { this.setPins(); this.send({ t: 'cx', i: this.i }); }
      P.ready = this.now + COOL * ((this.perk && this.perk.cool) || 1);
      this.toast('Refund: it’s back with you');
    } else {
      P.armed = !P.armed;
      if (P.armed) this.toast(`${POWER[P.kind].name}: ${POWER[P.kind].does.toLowerCase()}`);
    }
    this.drawPower();
  }

  // ---------------------------------------------------------------- the balls, each frame

  step(dt) {
    const S = this.sport, me = this.who().id;
    // The balls at a fixed step, so a shot off the rim goes the same way on a 120 Hz phone as on a 60 Hz one.
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) { this.acc -= STEP; this.fly(STEP); }
    this.after(dt, S, me);
  }

  /** One step of every ball. */
  fly(dt) {
    const S = this.sport;
    for (const [key, b] of this.balls) {
      if (S === 'golf' && b.sunk) {
        if (b.p[1] > FLOOR - 0.06) b.p[1] -= dt * 0.25;
        this.place(b);
        continue;
      }
      if (b.h) { this.held(b, dt); this.place(b); continue; }
      const p = b.p, v = b.v;
      if (b.home) {
        // Long haul: it bends toward where it is going, whatever it was given.
        const tx = S === 'hoops' ? HOOP.x : S === 'soccer' ? (this.together() && this.team(b.by) === 1 ? -GOALS.x - 0.1 : GOALS.x + 0.1) : S === 'golf' ? this.cup.x : PINS[0][0];
        const tz = S === 'hoops' ? HOOP.z : S === 'soccer' ? (GOALS.z0 + GOALS.z1) / 2 : S === 'golf' ? this.cup.z : -1.75;
        const a = Math.atan2(tz - p[2], tx - p[0]), sp = Math.hypot(v[0], v[2]);
        const cur = Math.atan2(v[2], v[0]), na = cur + wrap(a - cur) * Math.min(1, 6 * dt);
        v[0] = Math.cos(na) * sp; v[2] = Math.sin(na) * sp;
        if (sp < 0.2 || (S === 'hoops' && p[1] < HOOP.y - 0.1 && v[1] < 0)) b.home = false;
      }
      v[1] -= G * dt;
      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
      const floor = FLOOR + b.r;
      if (p[1] < floor) {
        p[1] = floor;
        if (v[1] < -0.15) { fx('bounce', { force: Math.min(1, -v[1] / 2.5) }); v[1] = -v[1] * b.bounce; } else v[1] = 0;
      }
      if (p[1] <= floor + 0.002) {
        // rolling: it slows (golf by a fixed amount a second: a putt's length is the speed it is given)
        const sp = Math.hypot(v[0], v[2]);
        if (sp > 0) {
          const dec = S === 'golf' ? 1.4 * dt : sp * b.roll * dt;
          const k = Math.max(0, sp - dec) / sp;
          v[0] *= k; v[2] *= k;
        }
      }
      // The set's edges (a goal's mouth lets it through to its net).
      const mouth = S === 'soccer' && p[2] > GOALS.z0 && p[2] < GOALS.z1 && p[1] < GOALS.h;
      const xEdge = mouth ? GOALS.x + 0.12 : SIDE - b.r;
      if (p[0] > xEdge) { p[0] = xEdge; v[0] = mouth ? 0 : -Math.abs(v[0]) * 0.6; if (mouth) v[2] *= 0.2; }
      if (p[0] < -xEdge) { p[0] = -xEdge; v[0] = mouth ? 0 : Math.abs(v[0]) * 0.6; if (mouth) v[2] *= 0.2; }
      if (p[2] < BACK + b.r) { p[2] = BACK + b.r; v[2] = Math.abs(v[2]) * 0.6; }
      if (p[2] > FRONT + 0.25) { p[2] = FRONT + 0.25; v[2] = -Math.abs(v[2]) * 0.6; }
      if (S === 'hoops') this.hoop(b);
      else if (S === 'golf') this.putting(b, key);
      else if (S === 'bowling') this.bowling(b, key);
      else if (S === 'soccer') this.goal(b);
      b.rest = Math.hypot(v[0], v[1], v[2]) < 0.03 && p[1] < floor + 0.01 ? b.rest + dt : 0;
      this.place(b);
    }
  }

  /** What follows from where the balls are, once a frame. */
  after(dt, S, me) {
    // Soccer: running into the ball pushes it on (a dribble), from your own phone, which says so.
    if (S === 'soccer' && this.J.out) {
      const b = this.balls.get(''), F = this.st.fig;
      if (b && F && F.v > 0.08 && b.p[1] < 0.07 && F.y < 0.2 && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < (F.ride ? 0.13 : 0.075) && this.now - this.dribT > 0.22) {
        this.dribT = this.now;
        const a = -(F.ride ? F.ride.a : F.yaw), sp = F.v * 1.5 + 0.2;
        this.shoot('', b, b.p.slice(), [Math.cos(a) * sp, 0.05, Math.sin(a) * sp], false, false, true);
      }
    }
    // Hoops: a ball for everyone out here (on the rack until they come for it), gone with them when they leave; and
    // your own, rolled back to your feet, is in your hands again.
    if (S === 'hoops') {
      const P = this.players(), ids = new Set(P.map((p) => p.id)), roll = P.map((p) => p.id).join();
      for (const p of P) if (!this.balls.has(p.id)) this.own(p.id, p.me ? this.who().ink : (this.T && this.T.person(p.id) || {}).ink);
      for (const id of [...this.balls.keys()]) if (!ids.has(id)) this.unown(id);
      // (Someone came or went: the balls nobody has touched yet take their places along the rack again, the same everywhere.)
      if (roll !== this.rackRoll) { this.rackRoll = roll; for (const [id, x] of this.balls) if (x.racked && !x.h) this.rack(id); }
      const b = this.balls.get(me), F = this.st.fig, reach = 0.11 * ((this.perk && this.perk.reach) || 1);
      if (this.J.out && b && !b.h && F && !F.ride && b.p[1] < 0.2 && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < reach && !(b.v[1] > -0.1 && this.now - (b.shotT || 0) < 0.6)) this.take();
    }
    // The keeper puts a ball back where it starts after a goal, and in golf moves the hole on.
    if (this.keeps()) {
      // (Whoever keeps it: a ball left in a net, a keeper having gone before it was put back, goes back too.)
      if (S === 'soccer' && !(this.resetT > 0)) { const b = this.balls.get(''); if (b && !b.h && Math.abs(b.p[0]) > GOALS.x && b.p[2] > GOALS.z0 && b.p[2] < GOALS.z1) this.resetT = 1.6; }
      if (this.resetT > 0 && (this.resetT -= dt) <= 0) { this.resetT = 0; this.reset(''); this.keepT = 0; }
      if (S === 'golf' && this.sank.length) {
        const P = this.players(), all = P.length && P.every((p) => this.sank.includes(p.id));
        this.sunkAt += dt;
        if (all ? this.sunkAt > 2.5 : this.sunkAt > 25) { this.k++; this.hole(this.k); this.keepT = 0; if (this.match || this.J.out) this.toast(`Hole ${this.k + 1}`); }
      }
    }
    // Bowling: the pins stand up again once the ball has done its work.
    if (S === 'bowling' && this.pins.some((p) => p.down)) {
      const moving = [...this.balls.values()].some((b) => b.mesh && b.mesh.visible && Math.hypot(b.v[0], b.v[2]) > 0.05);
      if (!moving && (this.pinT += dt) > 2.4) { this.setPins(); for (const b of this.balls.values()) if (b.mesh) b.mesh.visible = false; }
    }
    for (const P of this.pins) {
      if (!P.down) continue;
      P.fall = Math.min(1, P.fall + dt * 3.2);
      const k = P.fall * P.fall * (Math.PI / 2 - 0.05);
      P.o.rotation.set(Math.sin(P.dir) * k, 0, -Math.cos(P.dir) * k);
      P.o.position.set(P.x + Math.cos(P.dir) * 0.02 * P.fall, FLOOR, P.z + Math.sin(P.dir) * 0.02 * P.fall);
    }
  }

  /** A held ball: bounced as its holder dribbles, in front of them. */
  held(b, dt) {
    const me = this.who().id;
    let x = 0, z = 0, a = 0, M = null, fig = null;
    if (b.h === me) { const F = this.st.fig; x = F.x; z = F.z; a = F.yaw; M = this.mv; fig = F.fig; }
    else {
      const A = this.them.get(b.h), O = this.on.get(b.h);
      if (A) { x = A.x; z = A.z; a = A.a; M = A.M; fig = A.F; }
      else if (O && O.i === this.i && this.now - O.seen < STALE) { x = O.x; z = O.z; a = 0; }     // (someone this phone doesn't show: the ball where they are)
      else { if (b.owner || this.keeps()) b.h = ''; return; }
    }
    // Up in the hands while aiming and shooting (until it goes); otherwise bounced in time with the dribble move.
    const up = M && (M.want === 'set' || (M.busy() === 'shoot' && !M.fired) || M.busy() === 'grab' || M.busy() === 'steal');
    const h = up ? this.handAt(fig, x, z, a) : null;
    if (h) { b.p[0] += (h[0] - b.p[0]) * damp(40, dt); b.p[1] += (h[1] - b.p[1]) * damp(40, dt); b.p[2] += (h[2] - b.p[2]) * damp(40, dt); }
    else {
      const t = M && M.held && M.held.name === 'dribble' ? M.heldT : this.now;
      b.p[0] = x + Math.cos(a) * 0.065; b.p[2] = z - Math.sin(a) * 0.065;
      b.p[1] = FLOOR + b.r + 0.13 * Math.abs(Math.sin(t * DRIB));
    }
    b.v = [0, 0, 0];
  }

  /** Just above a figure's right hand, in the court's own terms (none for a figure without hands). */
  handAt(fig, x, z, a) {
    const hand = fig && fig.arms && fig.arms[0] && fig.arms[0].hand;
    if (!hand || !this.g) return null;
    hand.getWorldPosition(this.V);
    this.g.worldToLocal(this.V);
    if (!Number.isFinite(this.V.x) || Math.hypot(this.V.x - x, this.V.z - z) > 0.3) return null;
    return [this.V.x + Math.cos(a) * 0.012, this.V.y + 0.028, this.V.z - Math.sin(a) * 0.012];
  }

  hoop(b) {
    const p = b.p, v = b.v;
    // the board
    if (p[0] + b.r > HOOP.board && p[0] < HOOP.board + 0.02 && Math.abs(p[2] - HOOP.z) < 0.13 && p[1] > HOOP.y - 0.01 && p[1] < HOOP.y + 0.15) { p[0] = HOOP.board - b.r; v[0] = -Math.abs(v[0]) * 0.55; }
    // the rim: a ring of steel the ball comes off
    const dx = p[0] - HOOP.x, dz = p[2] - HOOP.z, d = Math.hypot(dx, dz) || 1e-6;
    const cx = HOOP.x + (dx / d) * HOOP.r, cz = HOOP.z + (dz / d) * HOOP.r;
    const qx = p[0] - cx, qy = p[1] - HOOP.y, qz = p[2] - cz, q = Math.hypot(qx, qy, qz);
    if (q < b.r + 0.004 && q > 1e-6) {
      const nx = qx / q, ny = qy / q, nz = qz / q, dot = v[0] * nx + v[1] * ny + v[2] * nz;
      if (dot < 0) { v[0] -= 1.6 * dot * nx; v[1] -= 1.6 * dot * ny; v[2] -= 1.6 * dot * nz; if (dot < -0.3) fx('bounce', { force: Math.min(1, -dot / 2) }); }
      p[0] = cx + nx * (b.r + 0.004); p[1] = HOOP.y + ny * (b.r + 0.004); p[2] = cz + nz * (b.r + 0.004);
    }
    // through it, going down: in
    if (!b.scored && v[1] < 0 && Math.abs(p[1] - HOOP.y) < 0.02 && d < HOOP.r - b.r * 0.4) {
      b.scored = true;
      if (this.net) this.net.scale.y = 1.6;
      const n = (b.three ? 3 : 2) * (b.x2 ? 2 : 1);
      this.score(b.by, n, `${n} in Hoops${b.three ? ' from deep' : ''}`);
    }
  }

  goal(b) {
    const p = b.p;
    if (b.scored || this.resetT > 0) return;
    if (Math.abs(p[0]) > GOALS.x && p[2] > GOALS.z0 && p[2] < GOALS.z1 && p[1] < GOALS.h) {
      b.scored = true;
      const right = p[0] > 0, by = b.by;
      // (into your own goal: the other team's)
      const own = this.together() && ((this.team(by) === 0) !== right);
      const n = (b.x2 ? 2 : 1);
      if (own) { const t = 1 - this.team(by); this.score(`#${t}`, n, `Own goal · ${n} to ${TEAM[t]}`); }
      else this.score(by, n, n > 1 ? 'Goal, counted twice' : 'Goal');
      if (this.keeps()) this.resetT = 1.6;
    }
  }

  putting(b, key) {
    const p = b.p, v = b.v;
    for (const B of this.blocks || []) {
      if (p[0] > B.x0 - b.r && p[0] < B.x1 + b.r && p[2] > B.z0 - b.r && p[2] < B.z1 + b.r) {
        const ox = Math.min(p[0] - (B.x0 - b.r), B.x1 + b.r - p[0]), oz = Math.min(p[2] - (B.z0 - b.r), B.z1 + b.r - p[2]);
        if (ox < oz) { v[0] = -v[0] * 0.8; p[0] = p[0] < (B.x0 + B.x1) / 2 ? B.x0 - b.r : B.x1 + b.r; } else { v[2] = -v[2] * 0.8; p[2] = p[2] < (B.z0 + B.z1) / 2 ? B.z0 - b.r : B.z1 + b.r; }
      }
    }
    const d = Math.hypot(p[0] - this.cup.x, p[2] - this.cup.z), sp = Math.hypot(v[0], v[2]);
    if (d < this.cup.r && sp < 1.3 && !b.sunk) {
      b.sunk = true; b.v = [0, 0, 0]; b.p[0] = this.cup.x; b.p[2] = this.cup.z;
      if (key === this.who().id) {
        const place = this.sank.length, strokes = b.strokes || 1;
        const n = (Math.max(1, 3 - place) + (strokes === 1 ? 2 : 0)) * (b.x2 ? 2 : 1);
        this.score(key, n, strokes === 1 ? 'Hole in one' : `In, in ${strokes}`);
      }
      if (!this.sank.includes(key)) this.sank.push(key);
      if (this.sank.length === 1) this.sunkAt = 0;
    } else if (d < this.cup.r * 2 && sp >= 1.3) { v[0] *= 0.9; v[2] *= 0.9; }
  }

  bowling(b, key) {
    if (!b.mesh || !b.mesh.visible) return;
    for (const P of this.pins) {
      if (P.down) continue;
      const d = Math.hypot(b.p[0] - P.x, b.p[2] - P.z);
      if (d < b.r * (b.x2 ? 2 : 1) + 0.02) {
        P.down = 1; P.by = key; P.dir = Math.atan2(P.z - b.p[2], P.x - b.p[0]); b.knocked = (b.knocked || 0) + 1;
        b.v[0] *= 0.92; b.v[2] *= 0.92;
        // and it takes its neighbours with it, the way it falls
        for (const Q of this.pins) {
          if (Q.down) continue;
          const e = Math.hypot(Q.x - P.x, Q.z - P.z), ang = Math.abs(wrap(Math.atan2(Q.z - P.z, Q.x - P.x) - P.dir));
          const r = b.rand || Math.random;
          if (e < 0.085 && ang < 0.9 && r() < 0.75) { Q.down = 1; Q.by = key; Q.dir = P.dir + (r() - 0.5) * 0.6; b.knocked++; }
        }
      }
    }
    // the roll is over: your own phone counts your pins
    if (b.p[0] > 2.9 || Math.hypot(b.v[0], b.v[2]) < 0.05) {
      if (!b.scored && b.knocked != null && key === this.who().id && (b.knocked > 0 || b.p[0] > 2.0)) {
        b.scored = true;
        const n = b.knocked, all = n >= this.pins.length;                  // (a strike is all ten from this ball)
        this.score(key, n + (all ? 5 : 0), all ? 'Strike' : n ? `${n} pin${n === 1 ? '' : 's'}` : 'Gutter ball');
      }
      if (b.p[0] > 2.9) { b.v = [0, 0, 0]; b.mesh.visible = false; }      // (into the pit behind the pins)
    }
  }

  /** Points to someone (from the keeper, or your own phone for golf and bowling). */
  score(by, n, why) {
    const T = this.T, me = this.who();
    const mine = by === me.id, keeperCall = this.teamy();
    if (keeperCall && !this.keeps()) return;            // (the keeper says, and everyone hears)
    if (!keeperCall && !mine) return;
    if (by && n) this.pts.set(by, (this.pts.get(by) || 0) + n);
    const who = by && by[0] !== '#' ? this.nameOf(by) : '';
    this.toast(who ? `${who} · ${why}` : why);
    this.drawScore();
    if (this.together()) {
      this.send({ t: 'cp', i: this.i, by, n, tot: this.pts.get(by) || 0, why });
      if (by && n >= 2 && T && by[0] !== '#') { const p = T.person(by); if (p) T.note(`${p.name}: ${why} (${SPORT[this.sport]}, stop ${this.i + 1})`); }
    }
    if (this.cb.sfx && this.cb.sfx.ui && mine) try { this.cb.sfx.ui('coin'); } catch (_) { /* quiet */ }
  }

  place(b) { if (b.mesh) { b.mesh.position.set(b.p[0], b.p[1], b.p[2]); b.mesh.rotation.z -= b.v[0] * 0.3; b.mesh.rotation.x += b.v[2] * 0.3; } }

  drawScore() {
    const T = this.T, P = this.players(), S = this.sport;
    let text = '';
    if (this.teamy() && P.length > 1) {
      const t = [0, 0];
      for (const [id, n] of this.pts) t[this.team(id)] += n;
      text = `Gold ${t[0]} · ${t[1]} Silver`;
    } else {
      const list = [...this.pts].filter(([id]) => id[0] !== '#').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${id === this.who().id ? 'You' : first((T && T.person(id) || {}).name || '')} ${n}`);
      text = list.length ? list.join(' · ') : S === 'golf' ? `Hole ${this.k + 1}` : 'Endless: play as long as you like';
    }
    if (this.$.score.textContent !== text) this.$.score.textContent = text;
  }

  drawPower() {
    const P = this.power;
    if (!P.kind) return;
    const left = Math.max(0, P.ready - this.now), cool = COOL * ((this.perk && this.perk.cool) || 1);
    const k = P.kind === 'rapid' && P.until > this.now ? (P.until - this.now) / (8 * ((this.perk && this.perk.long) || 1)) : 1 - left / cool;
    this.$.pwFill.style.strokeDashoffset = String(113 * (1 - clamp(k)));
    this.$.pwr.style.strokeDashoffset = String(242 * (1 - clamp(k)));
    this.$.go.classList.toggle('pready', left <= 0 && !P.armed);
    this.$.go.classList.toggle('parmed', P.armed || (P.kind === 'rapid' && P.until > this.now));
    this.$.pw.classList.toggle('ready', left <= 0);
    this.$.pw.classList.toggle('armed', P.armed || (P.kind === 'rapid' && P.until > this.now));
    const name = POWER[P.kind].name;
    if (this.$.pwName.textContent !== name) { this.$.pwName.textContent = name; this.$.pwDoes.textContent = P.why || POWER[P.kind].does; this.$.pw.title = `${POWER[P.kind].does}. ${P.why || ''}`; }
  }

  // ---------------------------------------------------------------- each frame

  tick(dt) {
    this.now += dt;
    const J = this.J, S = this.cb.stage ? this.cb.stage() : null;
    const live = !!S && S.shotName === 'rails' && !S.pending && !!S.state && !!S.state.K && J.active && !!S.state.site;
    if (live && this.st && this.st !== S.state) { this.clear(); this.dropAll(); this.st = null; }
    if (!live) { this.off(); return; }
    this.st = S.state;
    const st = this.st, T = this.T;
    const i = this.stopNow(st);
    // The court is laid when you or anyone you see is out at the stop.
    let anyone = J.out;
    if (!anyone && T && T.on) for (const A of this.them.values()) if (A.i === i && A.seen > this.now - STALE) { anyone = true; break; }
    if (i >= 0 && (anyone || (this.heardAt === i && this.now - this.heardT < STALE)) && i !== this.i) this.build(i);
    if ((i < 0 || (!anyone && this.now - this.lastOut > 6)) && this.i >= 0) this.clear();
    if (J.out) this.lastOut = this.now;
    this.live = this.i >= 0;
    if (!this.live) { this.show(false); this.beat(dt, i); if (this.them.size) this.others(dt, S); else if (st.crowd && st.crowd.length) { st.crowd = []; st.roamOthers = null; } return; }
    // You, for the others: where you are out here.
    this.beat(dt, i);
    this.step(dt);
    this.others(dt, S);
    this.keep(dt);
    this.matchTick(dt);
    this.signTick(dt);
    // Your moves: they play on your figure (walker.js calls `over` as it poses), and are timed here.
    const F = st.fig;
    if (F && F.over !== this.overFn) F.over = this.overFn || (this.overFn = (P) => this.mv.apply(P));
    this.mv.tick(dt);
    if (this.sport === 'hoops' && J.out && !this.aim && !this.mv.busy()) this.mv.hold(this.mine() ? 'dribble' : null);
    if (this.demo) this.demoTick(dt);
    this.blinkTick(dt, F);
    const need = J.out ? this.need() : null;
    // Still holding from a press that walked you over: there now, so the aim starts.
    if (this.waitHold && this.holding && !need && !this.aim && !(F && F.ride)) { this.waitHold = false; this.press(true); }
    const ctx = J.out ? this.context() : '';
    const label = ctx === 'steal' ? 'Steal' : VERB[this.sport];
    if (this.$.goT.textContent !== label) { this.$.goT.textContent = label; this.$.go.setAttribute('aria-label', label); }
    this.$.go.classList.toggle('away', !ctx && !this.aim && !this.waitHold);
    this.drawAim(dt);
    this.drawHalo(dt, ctx);
    this.drawPower();
    this.show(J.out);
    if (this.net) this.net.scale.y += (1 - this.net.scale.y) * damp(6, dt);
    if (this.flag) this.flag.rotation.y = Math.sin(this.now * 2.3) * 0.35;
    if (this.act > 0) this.act = Math.max(0, this.act - dt * 2);
  }

  /** What the one button does here and now ('' where there is nothing to do: it steps aside). */
  context() {
    const F = this.st && this.st.fig, S = this.sport, me = this.who();
    if (!F || F.ride || this.mv.busy() === MOVE[S]) return this.aim ? MOVE[S] : '';
    if (S === 'hoops') return this.mine() ? 'shoot' : '';
    if (S === 'soccer') { const b = this.balls.get(''); return b && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < 0.24 && b.p[1] < 0.12 ? 'kick' : ''; }
    if (S === 'golf') { const b = this.balls.get(me.id); if (!b) return this.need() ? '' : 'putt'; return !b.sunk && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < 0.3 && Math.hypot(b.v[0], b.v[2]) < 0.05 ? 'putt' : ''; }
    return F.x <= LANE ? 'bowl' : '';
  }

  /** Where to go to play (the floor's ring shows it while the button is away). */
  spot() {
    const S = this.sport, me = this.who();
    if (S === 'hoops' || S === 'soccer') { const b = this.balls.get(S === 'hoops' ? me.id : ''); return b ? { x: b.p[0], z: b.p[2] } : null; }
    if (S === 'golf') { const b = this.balls.get(me.id); return b && !b.sunk ? { x: b.p[0], z: b.p[2] } : this.tee ? { x: this.tee.x, z: this.tee.z } : null; }
    return { x: LANE - 0.3, z: -1.75 };
  }

  /** The arc (dots along the ball's whole flight) and where it lands; and the floor's ring. Made with the court. */
  guides(g, mat, geo) {
    const N = 34;
    const dotM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
    const ringM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const haloM = new THREE.MeshBasicMaterial({ color: hex(GOLD), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    this.owned.push(dotM, ringM, haloM);
    const dots = new THREE.InstancedMesh(geo(new THREE.SphereGeometry(0.0085, 8, 6)), dotM, N);
    dots.frustumCulled = false; dots.renderOrder = 3;
    const mark = new THREE.Mesh(geo(new THREE.RingGeometry(0.05, 0.062, 40)), ringM);
    mark.rotation.x = -Math.PI / 2; mark.renderOrder = 3;
    const AG = new THREE.Group();
    AG.add(dots, mark); AG.visible = false;
    g.add(AG);
    this.arc = { g: AG, dots, mark, dotM, ringM, N, pts: new Float32Array(160 * 3), out: { pts: null, n: 0 }, M: new THREE.Matrix4(), show: null, gold: 0 };
    this.arc.out.pts = this.arc.pts;
    const halo = new THREE.Mesh(geo(new THREE.RingGeometry(0.07, 0.09, 44)), haloM);
    halo.rotation.x = -Math.PI / 2; halo.renderOrder = 2; halo.position.y = FLOOR + 0.006;
    g.add(halo);
    this.halo = { o: halo, m: haloM, k: 0 };
    void mat;
  }

  /** While aiming: the ball's flight, drawn as it will go; gold when it goes in. Eased, so it glides. */
  drawAim(dt) {
    const A = this.aim, R = this.arc;
    if (!R) return;
    if (!A) { R.g.visible = false; R.show = null; return; }
    A.t += dt;
    const T = this.target();
    if (!R.show) R.show = { x: T.x, z: T.z };
    const k = damp(22, dt);
    R.show.x += (T.x - R.show.x) * k; R.show.z += (T.z - R.show.z) * k;
    const o = this.origin(), v = this.velOf(o, { x: R.show.x, y: T.y, z: R.show.z });
    const P = this.predict(o, v, R.out);
    A.on = P.on;
    R.gold += ((P.on ? 1 : 0) - R.gold) * damp(14, dt);
    const c = R.dotM.color; c.setRGB(1, 1 - 0.2 * R.gold, 1 - 0.58 * R.gold); R.ringM.color.copy(c);
    // Dots spread along the flight by time, drifting forward (the ball's way), smaller toward the end.
    const n = Math.max(2, P.n), N = R.N, flow = (this.now * 1.2) % 1, grow = clamp(A.t / 0.18);
    for (let j = 0; j < N; j++) {
      const f = (j + flow) / N, x = f * (n - 1), q = Math.min(n - 2, Math.floor(x)), u = x - q;
      const px = R.pts[q * 3] + (R.pts[q * 3 + 3] - R.pts[q * 3]) * u, py = R.pts[q * 3 + 1] + (R.pts[q * 3 + 4] - R.pts[q * 3 + 1]) * u, pz = R.pts[q * 3 + 2] + (R.pts[q * 3 + 5] - R.pts[q * 3 + 2]) * u;
      const s = (f < grow ? 1 : 0) * (1 - 0.55 * f) * (1 + 0.25 * R.gold);
      R.M.makeScale(s, s, s).setPosition(px, py, pz);
      R.dots.setMatrixAt(j, R.M);
    }
    R.dots.instanceMatrix.needsUpdate = true;
    const S = this.sport, e = P.end;
    if (S === 'hoops') R.mark.position.set(R.show.x, HOOP.y + 0.002, R.show.z);
    else R.mark.position.set(e[0], FLOOR + 0.006, e[2]);
    R.mark.scale.setScalar(grow * (1 + 0.12 * Math.sin(this.now * 7) * R.gold));
    R.g.visible = true;
    // The button: its ring full and gold when it goes in; the knob under your finger (as far as the rim).
    this.$.go.classList.toggle('on', P.on);
    this.$.fill.style.strokeDashoffset = String(214 * (1 - (0.35 + 0.65 * R.gold)));
    const kx = A.dx, ky = A.dy, kl = Math.hypot(kx, ky), lim = 26, m = kl > lim ? lim / kl : 1;
    this.$.knob.style.transform = `translate3d(${(kx * m).toFixed(1)}px, ${(ky * m).toFixed(1)}px, 0)`;
  }

  /** The floor's ring: where to go, while there is nothing for the button to do where you are. */
  drawHalo(dt, ctx) {
    const H = this.halo;
    if (!H) return;
    const at = this.J.out && !ctx && !this.aim ? this.spot() : null;
    H.k += ((at ? 1 : 0) - H.k) * damp(at ? 3 : 8, dt);
    H.o.visible = H.k > 0.01;
    if (!H.o.visible) return;
    if (at) H.o.position.set(at.x, FLOOR + 0.006, at.z);
    const p = (this.now * 0.9) % 1;
    H.o.scale.setScalar(0.8 + 0.9 * p);
    H.m.opacity = H.k * 0.75 * (1 - p);
  }

  // ---------------------------------------------------------------- the first time: shown, not told

  /** Walked to the ball and shown one shot (the arc swings onto the rim, goes gold, it flies), then it's yours. */
  startDemo() {
    const key = `court-${this.sport}`;
    if (this.demo || coached(key) || !this.st || !this.st.fig) return;
    coach(document.createElement('i'), key, 1);                 // (seen: once per sport on this device)
    this.demo = { stage: 'walk', t: 0, goT: -9, sport: this.sport };
    this.$.go.classList.add('demo');
    this.demoOff = (e) => { if (e && e.target && e.target.closest && e.target.closest('.ct-go') && this.demo && this.demo.stage === 'done') return; this.stopDemo(); };
    addEventListener('pointerdown', this.demoOff, true);
    addEventListener('keydown', this.demoOff, true);
  }

  stopDemo() {
    if (!this.demo) return;
    const was = this.demo.stage;
    this.demo = null;
    this.$.go.classList.remove('demo');
    if (was === 'aim' && this.aim) this.unaim();
    removeEventListener('pointerdown', this.demoOff, true);
    removeEventListener('keydown', this.demoOff, true);
  }

  demoTick(dt) {
    const D = this.demo, F = this.st && this.st.fig;
    if (!F || D.sport !== this.sport || !this.J.out || F.ride) { this.stopDemo(); return; }
    D.t += dt;
    if (D.stage === 'walk') {
      if (this.stealable()) { this.steal(); D.stage = 'after'; D.t = 0; return; }
      const n = this.need();
      if (n) { if (D.t - D.goT > 0.9) { D.goT = D.t; this.goTo(n); } if (D.t > 9) this.stopDemo(); return; }
      if (F.path) return;
      if (D.t < 0.5) return;
      D.stage = 'aim'; D.t = 0;
      this.startAim(null);
      this.aim.demo = true;
      // (a shot that would miss as it stands, so that the drag onto it shows)
      if (Math.hypot(this.aim.off.x, this.aim.off.z) < 0.08) { const a = Math.random() * Math.PI * 2; this.aim.off = { x: Math.cos(a) * 0.1, z: Math.sin(a) * 0.1 }; }
      return;
    }
    if (D.stage === 'aim') {
      const A = this.aim;
      if (!A) { this.stopDemo(); return; }
      // The finger that isn't there: a beat at the start, then a slow drag onto it, a beat held gold, and go.
      const e = clamp((D.t - 0.45) / 1.1), s = e * e * (3 - 2 * e);
      A.dx = (-A.off.x / A.gain) * s; A.dy = (-A.off.z / A.gain) * s;
      if (D.t > 2.1) { const T = this.target(); this.unaim(false); this.release(T); D.stage = 'after'; D.t = 0; }
      return;
    }
    if (D.stage === 'after' && D.t > 1.3) {
      D.stage = 'done';
      this.$.go.classList.remove('demo');
      coach(this.$.go, `court-go-${this.sport}`, 6000);
      this.stopDemo();
    }
  }

  /** Where your own ball (the shared one at soccer) is on the screen, in the page's pixels; null if it isn't in view. */
  screenOf() {
    const S = this.cb.stage ? this.cb.stage() : null, me = this.who().id;
    const b = this.balls.get(this.sport === 'soccer' ? '' : me);
    if (!S || !S.project || !b || !b.mesh) return null;
    b.mesh.getWorldPosition(this.V);
    const P = {}, box = S.renderer && S.renderer.domElement ? measure(S.renderer.domElement) : { left: 0, top: 0 };
    S.project(this.V.x, this.V.y, this.V.z, P);
    return P.behind || !Number.isFinite(P.x) ? null : { x: P.x + (box.left || 0), y: P.y + (box.top || 0) };
  }

  show(on) {
    if (this.el.hidden === !on) return;
    this.el.hidden = !on;
    document.documentElement.classList.toggle('in-court', on);
    if (on) this.startDemo();
  }

  off() {
    if (this.wasOut) { this.wasOut = false; this.send({ t: 'fg', i: -1 }); }          // (gone: the others needn't wait to hear it)
    if (this.i >= 0 || this.g) this.clear();
    if (this.them.size) this.dropAll();
    this.st = null; this.live = false;
    this.show(false);
  }

  /**
   * Where you are, six times a second, while anyone else is on the ride with you: ten times, and how you are posed,
   * while you do anything more than walk (so a jump, a parachute, a roll or a move looks to them as it does to you);
   * your landings (they shake what is near for them too), and a card as you touch it.
   */
  beat(dt, i) {
    const T = this.T, F = this.st && this.st.fig;
    if (!T || !T.on || !F) return;
    if (this.firedN == null || this.firedF !== F) { this.firedF = F; this.firedN = F.fired ? F.fired.n : 0; }     // (none told from before)
    if (F.fired && F.fired.n !== this.firedN) {
      this.firedN = F.fired.n;
      if (F.fired.i >= 0 && F.mode === 'out') this.send({ t: 'ft', i: F.fired.i, k: String(F.fired.key), g: F.fired.pg | 0 });
    }
    if ((this.beatT -= dt) > 0) return;
    if (!this.J.out || F.mode !== 'out') { this.beatT = BEAT; if (this.wasOut) { this.wasOut = false; this.send({ t: 'fg', i: -1 }); } return; }
    this.wasOut = true;
    const R = F.ride && F.ride.wire ? F.ride.wire() : null;                     // riding something (vehicles.js)
    const at = F.i >= 0 ? F.i : i;
    if (R) { this.beatT = BEAT; this.send({ t: 'fg', i: at, ...R }); return; }
    const C = F.chute, more = !!(F.air || C || F.roll || F.crouch > 0 || F.landT < 0.7 || F.act || F.fid || F.duckK > 0.05 || F.hangK > 0.02 || this.aim || this.mv.busy());
    this.beatT = more ? QUICK : BEAT;
    const m = { t: 'fg', i: at, x: r3(F.x), y: r3(F.y), z: r3(F.z), a: Math.round(F.yaw * 100) / 100, v: Math.round((F.v || 0) * 100) / 100, j: this.act > 0.5 ? 1 : undefined, k: this.aim ? KCODE[STANCE[this.sport]] : undefined, l: F.lands || 0 };
    if (F.landed) m.ls = Math.round(F.landed.v * 100) / 100;
    if (more && F.P) m.p = Array.from(F.P, (v) => Math.round(v * 100) / 100);
    if (C) m.c = [Math.round(C.k * 100) / 100, Math.round(C.flare * 100) / 100, C.down ? Math.round(C.f * 100) / 100 : -1];
    if (F.roll) m.u = Math.round((F.roll.t / F.roll.dur) * 100) / 100;
    if (this.sport === 'hoops' && at === this.i) { const b = this.balls.get(this.who().id); if (b && b.h) m.o = 1; else if (b && b.rest > 0.5) m.bp = b.p.map(r3); }
    this.send(m);
  }

  /** The keeper: the shared ball and the score, five times a second, while there are others in the game. */
  keep(dt) {
    if (!this.together() || !this.keeps()) return;
    if ((this.keepT -= dt) > 0) return;
    this.keepT = KEEP;
    const b = this.balls.get(''), sc = {};
    for (const [id, n] of this.pts) sc[id] = n;
    const tm = {};
    for (const [id, k] of this.tm) tm[id] = k;
    this.send({ t: 'cb', i: this.i, s: this.sport, p: b ? b.p.map(r3) : undefined, v: b ? b.v.map(r3) : undefined, h: b ? b.h : '', q: b ? b.q || 0 : undefined, sc, k: this.k,
      kt: Math.round((this.now - this.keptSince) * 10) / 10, mid: this.mid || undefined, tm });
  }

  /** A landing of someone else's: the cards near it shake, and the balls near it skitter. */
  landing(A, v, x, y, z) {
    const F = this.st && this.st.fig;
    if (F && F.thudAt) F.thudAt(A.i, x, z, v);
    A.land = v;
  }

  /**
   * Everyone else out: their figures walk to where they said they were (at whichever stop they have roamed to), posed
   * as they are when it is more than a walk, under their parachutes, rolling out of their landings; a name over each.
   * Where their feet are goes to the balls (`st.crowd`, marbles.js) and which stops they stand at to the cards
   * (`st.roamOthers`, rails.js), and the cards they brush past give.
   */
  others(dt, S) {
    // (Where the picture is in the window: asked only with someone else out here, and then kept from frame to frame,
    // boxes.js. It was read from the page on every frame, for nobody.)
    const t = this.now, st = this.st, Fm = st && st.fig, box = this.them.size && S.renderer && S.renderer.domElement ? measure(S.renderer.domElement) : { left: 0, top: 0 };
    const crowd = st.crowd || (st.crowd = []), stops = st.roamOthers || (st.roamOthers = new Set());
    crowd.length = 0; stops.clear();
    for (const [id, A] of this.them) {
      if (this.now - A.seen > STALE || (this.T && (!this.T.person(id) || !this.T.sees(id))) || !st.site[A.i]) { this.drop(id); continue; }
      // Where they will be by now (carried on from the last word, for a beat and a little more at most), followed closely.
      const ahead = Math.min(this.now - A.seen, BEAT * 1.5), px = A.tx + (A.vx || 0) * ahead, pz = A.tz + (A.vz || 0) * ahead, py = A.ty + (A.vy || 0) * ahead;
      const k = damp(12, dt);
      A.x += (px - A.x) * k; A.z += (pz - A.z) * k; A.a += wrap(A.ta - A.a) * damp(10, dt);
      A.y += (py - A.y) * damp(16, dt);
      const sp = A.v, here = A.i === this.i && this.live;
      A.amt += (clamp(sp / (WALK * 0.6)) - A.amt) * damp(10, dt);
      A.runK += (clamp((sp - WALK) / (RUN - WALK)) - A.runK) * damp(6, dt);
      A.phase += (sp / (STRIDE[0] + (STRIDE[1] - STRIDE[0]) * A.runK)) * Math.PI * 2 * dt;
      if (A.act > 0) A.act = Math.max(0, A.act - dt * 2.5);
      const X = A.i * RAILKIT.GAP, foot = A.rk ? 0 : A.y;
      A.root.position.set(X + A.x, A.rk ? A.ty : A.y, A.z);
      A.root.rotation.set(0, A.a, 0);
      A.ring.position.set(X + A.x, foot + 0.003, A.z);
      // Their moves: the stance they hold while aiming (they say which), a dribble while the ball is theirs, and
      // whatever move they made (heard with their shot, or seen as the ball changed hands).
      const bb = here && this.sport === 'hoops' ? this.balls.get(id) : null;
      A.M.hold(here && A.k ? KNAME[A.k] : bb && bb.h === id && !A.rk ? 'dribble' : null);
      A.M.tick(dt);
      if (A.F) {
        strideOf(A.P, t, A.amt, A.runK, A.phase, A.M.busy() || A.k ? 0 : A.act);
        A.M.apply(A.P);
        // As they are posed, when they said (a jump, a fall, a parachute, a move): eased into, and out of again.
        const fresh = this.now - A.pT < 0.35;
        A.pk += ((fresh ? 1 : 0) - A.pk) * damp(fresh ? 14 : 6, dt);
        if (A.pk > 0.002) {
          const kk = damp(18, dt);
          for (let j = 0; j < NP; j++) { A.Pc[j] += (A.Pt[j] - A.Pc[j]) * kk; A.P[j] += (A.Pc[j] - A.P[j]) * A.pk; }
        }
        try { posed(A.F, A.P, t); } catch (_) { /* a figure without some joint */ }
        // Their parachute, open over them or folding away where they came down.
        if (A.ch && !A.rk) {
          if (!A.wing) { try { A.wing = wingFor(st.K, (Fm && Fm.C) || RAILKIT.PAPER, A.F, A.wingOwned); A.F.root.add(A.wing.g); } catch (_) { A.wing = null; } }
          if (A.wing) {
            if (A.ch[2] < 0) { A.chf = -1; chuteOpenPose(A.wing, A.ch[0], A.ch[1], A.sway, A.F, t); }
            else { A.chf = Math.max(A.chf == null ? 0 : A.chf, A.ch[2]); A.chf = Math.min(1, A.chf + dt / FOLD); chuteFoldPose(A.wing, A.chf); }
          }
        } else if (A.wing && A.wing.g.visible) A.wing.g.visible = false;
        // Rolling out of a hard landing: over forward, as they did.
        if (A.ru >= 0) { const u = A.ru + (this.now - A.ruT) / ROLL_DUR; if (u < 1) tumble(A.root, u); }
      }
      // What they do to what is about: the cards they brush past give; their feet go to the balls.
      if (!A.rk) {
        stops.add(A.i);
        if (Fm && Fm.brushAt) Fm.brushAt(A.i, A.x, A.z, sp);
        const o = st.site[A.i], c = Math.cos(o.psi), s = Math.sin(o.psi), vx = A.vx || 0, vz = A.vz || 0;
        crowd.push({ i: A.i, x: o.x + A.x * c + A.z * s, z: o.z - A.x * s + A.z * c, y: o.y + A.y, vx: vx * c + vz * s, vz: -vx * s + vz * c, v: Math.hypot(vx, vz), r: 0.06, land: A.land || 0, ride: false });
        A.land = 0;
      }
      // the name over its head
      A.root.getWorldPosition(this.V);
      S.project(this.V.x, this.V.y + 0.44, this.V.z, this.PJ);
      const P = this.PJ, ok = !P.behind && P.x > -40 && P.y > 0;
      A.tag.style.opacity = ok ? '1' : '0';
      if (ok) A.tag.style.transform = `translate3d(${(P.x + (box.left || 0)).toFixed(1)}px, ${(P.y + (box.top || 0)).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}

export { POWER, PERK, TYPES };
