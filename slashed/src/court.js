// Slashed — a game on every stop's page, played on foot (Story, out of the train). Each stop is a court of its own:
// a hoop (3 on 3, or one on one, or alone), a pitch with two goals, a putting green whose hole moves on each time
// someone sinks it, or a bowling lane. Nothing ends: you play for as long as you stand there. Out of the train you
// walk with a tap (or the keys), and one round button does the sport's one thing (shoot, kick, putt, bowl): hold it,
// let go when the ring is full. It is the only button: a power that is ready goes with the next press that it helps
// (the gold ring round the button fills as it comes back).
//
// POWERS. Everyone is the best in the party at something: the figure of theirs (from their made-up year, and their
// year's stops) that is highest of everyone's here, or the nearest they come to it. That is their power, and what it
// is about says what it does: money (volume, spend, a big day) makes the next shot a sure one; counts (cards,
// vendors, agents) double what it scores; distance (miles, reach) bends it home from anywhere; time (hours, the
// clock) is eight seconds of shots that need no aim; money back pulls the ball to you. A business's type is a small
// gift on top (a Rocket jumps higher, an Operator picks the ball up from further, …).
//
// TOGETHER (together.js, the ride's messages). Everyone out at a stop sees everyone else out there (whoever the Party
// page says you see), walking and shooting. Your group plays the game: one ball, the first of you out there keeps it
// honest (where it is, five times a second; who has it; the score), and a shot goes to everyone as where it left and
// how fast, so it flies the same on every phone. Golf and bowling balls are each player's own.
//
//   fg { i, x, z, a, v, j }        where you are at stop i, your heading and speed, arms up (six a second)
//      … r, y, b, p, u            riding (vehicles.js): what, how high, its roll and pitch, the burner on; x z a v are the vehicle's
//   cb { i, s, p, v, h, sc, k, r } the ball, who holds it, the score, the hole, a reset (five a second, the keeper)
//   cs { i, b, p, v, by, x2 }      a shot: whose ball (b, '' the shared one), from p at v; x2: it counts double
//   cg { i }                       may I have the ball (to the keeper)
//   cp { i, by, n, why }           points (from the keeper, or golf and bowling: from the player)
//
// Nothing of anyone's own year goes out: the powers come from the made-up years a party gives everyone.

import * as THREE from 'three';
import { figure, posed, strideOf, PACE } from './walker.js';
import { NP } from './cast.js';
import { RAILKIT } from './rails.js';
import { vary, headlines } from './duo.js';
import { INKS, inkCss } from './together.js';
import { TYPES } from './data.js';

const { WALK, RUN, STRIDE, FLOOR, SIDE, FRONT } = PACE;
const BACK = -3.25;                            // the far edge of what is walked on (a page's back row stands behind it)
const G = 3.2;                                 // gravity, in a page's units (a figure is 0.36 tall)
export const SPORTS = ['hoops', 'soccer', 'golf', 'bowling'];
export const SPORT = { hoops: 'Hoops', soccer: 'Soccer', golf: 'Mini golf', bowling: 'Bowling' };
const VERB = { hoops: 'Shoot', soccer: 'Kick', golf: 'Putt', bowling: 'Bowl' };
/** The sport played at stop i (every phone the same). */
export const sportAt = (i) => SPORTS[((i % SPORTS.length) + SPORTS.length) % SPORTS.length];

const SWEET = 0.78;                            // the charge a perfect shot is let go at
const COOL = 20;                               // seconds a power takes to come back
const BEAT = 1 / 6, KEEP = 0.2;                // your figure, and the ball, to the others
const STALE = 2.5;                             // someone not heard from for this long has gone back in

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
    this.balls = new Map();              // golf and bowling: id → that player's ball; '' the shared ball
    this.pins = [];
    this.pts = new Map();                // id → points this visit
    this.k = 0;                          // golf: which hole
    this.sank = [];                      // golf: who has sunk this hole, in order
    this.now = 0; this.beatT = 0; this.keepT = 0; this.grabT = 0; this.dribT = 0; this.resetT = 0; this.pinT = 0;
    this.charge = 0; this.charging = false; this.chargeT = 0;
    this.power = { kind: '', ready: 0, armed: false, until: 0 };
    this.me = null;
    this.lastOut = -99; this.heardAt = -1; this.heardT = -99; this.act = 0;                      // { id, name, ink, type }
    this.V = new THREE.Vector3(); this.PJ = {};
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
        <button type="button" class="ct-go lg" aria-label="Shoot"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="bg" cx="40" cy="40" r="34"/><circle class="pwr" cx="40" cy="40" r="38.5"/><circle class="sweet" cx="40" cy="40" r="34"/><circle class="fill" cx="40" cy="40" r="34"/></svg><b>Shoot</b></button>
      </div>`;
    document.body.appendChild(H);
    const $ = (s) => H.querySelector(s);
    this.$ = { sport: $('.ct-sport'), score: $('.ct-score'), toast: $('.ct-toast'), go: $('.ct-go'), goT: $('.ct-go b'), fill: $('.ct-go .fill'), sweet: $('.ct-go .sweet'), pwr: $('.ct-go .pwr'), pw: $('.ct-pw'), pwFill: $('.ct-pw .fill'), pwName: $('.ct-pw-t b'), pwDoes: $('.ct-pw-t small') };
    const B = this.$.go;
    const stop = (e) => { e.stopPropagation(); };
    for (const ev of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'touchstart']) { B.addEventListener(ev, stop); this.$.pw.addEventListener(ev, stop); }
    B.addEventListener('pointerdown', (e) => { e.preventDefault(); try { B.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } this.press(true); });
    B.addEventListener('pointerup', (e) => { e.preventDefault(); this.press(false); });
    B.addEventListener('pointercancel', () => { this.charging = false; this.holding = false; this.waitHold = false; });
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
      this.balls.set('', this.dress(ballOf(0.032, 0.66), orange, g));
      this.reset('', true);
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
    this.findPower();
    this.$.sport.textContent = SPORT[this.sport];
    this.$.goT.textContent = VERB[this.sport];
    this.$.go.setAttribute('aria-label', VERB[this.sport]);
    this.pts.clear();
    this.drawScore();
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
    const golf = this.sport === 'golf';
    b = golf ? ballOf(0.017, 0.3, 1.5) : ballOf(0.036, 0.2, 0.25);
    const c = INKS[ink] || INKS[0];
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
    b.p = [this.sport === 'hoops' ? 0.6 : 0, FLOOR + b.r, -1.72]; b.v = [0, 0, 0]; b.h = ''; b.scored = false; b.by = '';
    if (!now) this.resetT = 0;
  }

  setPins() { for (const P of this.pins) { P.down = 0; P.fall = 0; P.by = ''; P.o.position.set(P.x, FLOOR, P.z); P.o.rotation.set(0, 0, 0); } this.pinT = 0; }

  clear() {
    if (this.g && this.g.parent) this.g.parent.remove(this.g);
    for (const o of this.owned || []) try { o.dispose(); } catch (_) { /* fine */ }
    this.owned = [];
    this.g = null; this.holeG = null; this.i = -1; this.sport = '';
    this.balls.clear(); this.pins = [];
    for (const id of [...this.them.keys()]) this.drop(id);
  }

  // ---------------------------------------------------------------- the others out here

  /** Someone else's figure out at this stop. */
  avatar(id) {
    let A = this.them.get(id);
    if (A) return A;
    const T = this.T, p = T && T.person(id), st = this.st;
    if (!p || !st || !st.site[this.i]) return null;
    let F = null;
    try { F = figure(RAILKIT.PAPER, p.yr ? p.yr.type : 'operator', st.K.owned); } catch (err) { F = null; }
    const root = F ? F.root : new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 4, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
    const c = INKS[p.ink] || INKS[0];
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255), transparent: true, opacity: 0.85, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    st.site[this.i].inner.add(root);
    st.site[this.i].inner.add(ring);
    const tag = document.createElement('div');
    tag.className = 'ct-tag';
    tag.style.setProperty('--c', inkCss(p.ink));
    tag.textContent = first(p.name);
    this.el.parentNode.appendChild(tag);
    A = { id, F, root, ring, tag, x: 0, z: -1.5, a: 0, tx: 0, tz: -1.5, ta: 0, v: 0, amt: 0, runK: 0, phase: 0, act: 0, seen: this.now, P: new Float32Array(NP), fresh: true, inner: st.site[this.i].inner };
    this.them.set(id, A);
    return A;
  }

  drop(id) {
    const A = this.them.get(id);
    if (!A) return;
    A.inner.remove(A.root); A.inner.remove(A.ring);
    A.ring.geometry.dispose(); A.ring.material.dispose();
    A.tag.remove();
    this.them.delete(id);
  }

  /** Who plays the game with you: you (if out) and your group out here, in the order they joined the party. */
  players() {
    const T = this.T, me = this.who(), out = [];
    if (this.J.out) out.push({ id: me.id, n: me.n, me: true });
    if (T && T.on) for (const A of this.them.values()) if (this.now - A.seen < STALE && T.mate(A.id)) { const p = T.person(A.id); if (p) out.push({ id: A.id, n: p.n }); }
    return out.sort((a, b) => a.n - b.n);
  }
  /** The one who keeps the ball honest: the first of the players. Alone, you. */
  keeper() { const P = this.players(); return P.length ? P[0].id : this.who().id; }
  keeps() { return this.keeper() === this.who().id; }
  team(id) { const P = this.players(); const k = P.findIndex((p) => p.id === id); return k < 0 ? 0 : k % 2; }
  together() { return !!(this.T && this.T.on && this.players().length > 1); }

  // ---------------------------------------------------------------- the network

  send(m) { if (this.T && this.T.on) this.T.send('ride', m); }

  hear(m, from) {
    if (!m || typeof m !== 'object' || !this.T) return;
    const T = this.T, i = num(m.i, -1, 99) | 0;
    if (m.t === 'fg') {
      if (i >= 0 && i !== this.i && T.sees(from)) { this.heardAt = i; this.heardT = this.now; }
      if (i !== this.i || !T.sees(from)) { if (this.them.has(from) && i !== this.i) this.drop(from); return; }
      const A = this.avatar(from);
      if (!A) return;
      const rk = typeof m.r === 'string' && /^[a-z]{3,10}$/.test(m.r) ? m.r : '';     // riding (vehicles.js)
      A.tx = rk ? num(m.x, -4.6, 4.6) : num(m.x, -SIDE, SIDE); A.tz = rk ? num(m.z, -4.7, 1.2) : num(m.z, BACK - 0.5, FRONT + 0.4); A.ta = num(m.a, -10, 10); A.v = num(m.v, 0, 3); A.act = m.j ? 1 : A.act; A.seen = this.now;
      A.rk = rk; A.ty = rk ? num(m.y, -0.2, 3) : 0; A.tb = rk ? num(m.b, -7, 7) : 0; A.tp = rk ? num(m.p, -2, 2) : 0; A.burn = rk && m.u ? 1 : 0;
      if (A.fresh) { A.x = A.tx; A.z = A.tz; A.a = A.ta; A.fresh = false; }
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
      b.p = p; b.v = v; b.h = ''; b.by = from; b.x2 = !!m.x2; b.scored = false; b.rest = 0;
      if (key && b.mesh) b.mesh.visible = true;
      if (key && S === 'golf') b.strokes = (b.strokes || 0) + 1;
      const A = this.them.get(from); if (A) A.act = 1;
      return;
    }
    if (m.t === 'cb') {
      if (from !== this.keeper()) return;
      const b = this.balls.get('');
      if (b && m.s === S && !(b.by === this.who().id && this.now - (b.shotT || -9) < 0.5)) {   // (just shot it: the keeper hasn't heard yet)
        const p = vec(m.p), v = vec(m.v), h = typeof m.h === 'string' ? m.h : '';
        if (p && v && !(b.h && b.h === this.who().id && h === this.who().id)) {
          const far = Math.hypot(p[0] - b.p[0], p[1] - b.p[1], p[2] - b.p[2]);
          if (far > 0.25 || h !== b.h) { b.p = p; b.v = v; }
          else { for (let k = 0; k < 3; k++) { b.p[k] += (p[k] - b.p[k]) * 0.35; b.v[k] += (v[k] - b.v[k]) * 0.5; } }
        }
        b.h = h;
      }
      if (S === 'golf' && Number.isFinite(Number(m.k)) && (m.k | 0) !== this.k) { this.k = m.k | 0; this.hole(this.k); }
      if (m.sc && typeof m.sc === 'object') for (const [id, n] of Object.entries(m.sc)) if (T.person(id)) this.pts.set(id, num(n, 0, 1e6) | 0);
      this.drawScore();
      return;
    }
    if (m.t === 'cg') { if (this.keeps()) this.grant(from); return; }
    if (m.t === 'cp') {
      const by = typeof m.by === 'string' && T.person(m.by) ? m.by : from;
      const n = num(m.n, 0, 50) | 0;
      if (from !== this.keeper() && by !== from) return;
      if (by !== this.who().id) this.pts.set(by, (this.pts.get(by) || 0) + n);
      this.drawScore();
      if (m.why) this.toast(`${first((T.person(by) || {}).name)} · ${String(m.why).slice(0, 40)}`);
      if (S === 'golf' && !this.sank.includes(by)) this.sank.push(by);
    }
  }

  /** Keeper: the shared ball is theirs now (if it is free and they are near it). */
  grant(id) {
    const b = this.balls.get('');
    if (!b || b.h || b.p[1] > 0.3) return;
    b.h = id; b.v = [0, 0, 0];
    this.keepT = 0;
  }

  // ---------------------------------------------------------------- your hand on it

  press(down) {
    if (!this.live || !this.J.out) return;
    if (this.st && this.st.fig && this.st.fig.ride) { this.charging = false; return; }          // riding: hands full
    this.holding = down;
    if (down) {
      // One button: a power that is ready goes with this press, without a button of its own.
      const need = this.need();
      if (this.autoPower(need)) { this.waitHold = !!this.need(); this.charging = false; return; }
      // Not near what you play: off to it first (the ball, your ball, behind the line), and the charge starts once
      // you are there, if the button is still held.
      if (need) { this.goTo(need); this.charging = false; this.waitHold = true; return; }
      this.charging = true; this.chargeT = 0;
      if (this.rapid()) { this.charge = SWEET; this.fire(); this.charging = false; }
      return;
    }
    this.waitHold = false;
    if (!this.charging) return;
    this.charging = false;
    this.fire();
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
    if (S === 'hoops') { const b = this.balls.get(''); if (b && b.h === me) return null; if (b && !b.h && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < reach && b.p[1] < 0.35) { this.take(); return null; } return b ? { x: b.p[0], z: b.p[2] } : null; }
    if (S === 'soccer') { const b = this.balls.get(''); return b && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) > 0.22 ? { x: b.p[0] - 0.08, z: b.p[2] } : null; }
    if (S === 'golf') { const b = this.own(me, this.who().ink); if (b.sunk) return null; return Math.hypot(b.p[0] - F.x, b.p[2] - F.z) > 0.3 ? { x: b.p[0] - 0.1, z: b.p[2] + 0.06 } : null; }
    return F.x > LANE ? { x: LANE - 0.4, z: -1.75 } : null;
  }

  goTo(at) {
    const F = this.st && this.st.fig;
    if (!F || F.mode !== 'out') return;
    try { F.cancel(); F.goTo(clamp(at.x, -SIDE + 0.08, SIDE - 0.08), clamp(at.z, BACK + 0.1, FRONT - 0.04), true); } catch (_) { /* its own path finding said no */ }
  }

  /** The shared ball, picked up (the keeper says so; on the keeper's own phone, at once). */
  take() {
    const me = this.who().id;
    if (this.keeps()) this.grant(me);
    else if (this.now - this.grabT > 0.3) { this.grabT = this.now; this.send({ t: 'cg', i: this.i }); }
  }

  /** Let it go: the sport's one thing, at the charge the ring stood at. */
  fire() {
    const F = this.st && this.st.fig, me = this.who(), S = this.sport;
    if (!F) return;
    const c = this.rapid() ? SWEET : this.charge;
    const wide = 1 - ((this.perk && this.perk.wide) || 0);
    let err = clamp(Math.abs(c - SWEET) * 2.4) * wide;
    const P = this.power, armed = P.armed;
    if (armed && (P.kind === 'aim' || P.kind === 'range')) err = 0;
    const x2 = armed && P.kind === 'big';
    if (armed) { P.armed = false; P.ready = this.now + COOL * ((this.perk && this.perk.cool) || 1); this.drawPower(); }
    const home = armed && P.kind === 'range';
    const rnd = Math.random;
    if (S === 'hoops') {
      const b = this.balls.get('');
      if (!b || b.h !== me.id) return;
      const from = [F.x + Math.cos(F.yaw) * 0.04, 0.34, F.z - Math.sin(F.yaw) * 0.04];
      const miss = err * (0.12 + 0.05 * Math.hypot(HOOP.x - F.x, HOOP.z - F.z)), ang = rnd() * Math.PI * 2;
      const to = [HOOP.x + Math.cos(ang) * miss + 0.006, HOOP.y + 0.006, HOOP.z + Math.sin(ang) * miss];
      const d = Math.hypot(to[0] - from[0], to[2] - from[2]), t = 0.62 + 0.27 * d;     // (a high arc: it drops in, clear of the front of the rim)
      const v = [(to[0] - from[0]) / t, (to[1] - from[1]) / t + 0.5 * G * t, (to[2] - from[2]) / t];
      b.three = d > 1.6;
      this.shoot('', b, from, v, x2, home);
      try { F.jump((this.perk && this.perk.hop) || 1); } catch (_) { /* in the air already */ }
    } else if (S === 'soccer') {
      const b = this.balls.get('');
      if (!b) return;
      const side = this.together() && this.team(me.id) === 1 ? -1 : 1;
      const gx = side * (GOALS.x + 0.05), gz = (GOALS.z0 + GOALS.z1) / 2 + (rnd() - 0.5) * 0.3;
      let a = Math.atan2(gz - b.p[2], gx - b.p[0]) + (rnd() - 0.5) * err * 0.9;
      if (!home && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) > 0.24) return;
      const sp = 1.4 + 3.2 * c;
      this.shoot('', b, b.p.slice(), [Math.cos(a) * sp, 0.4 + 1.1 * c * (0.5 + rnd() * 0.5), Math.sin(a) * sp], x2, home);
    } else if (S === 'golf') {
      const b = this.own(me.id, me.ink);
      if (b.sunk) { this.toast('In! Wait for the next hole'); return; }
      const d = Math.hypot(this.cup.x - b.p[0], this.cup.z - b.p[2]);
      const a = Math.atan2(this.cup.z - b.p[2], this.cup.x - b.p[0]) + (rnd() - 0.5) * err * 0.55;
      // (the charge is how far: a full ring rolls it past; the sweet spot is just about right)
      const want = home ? d : d * (0.35 + c * 0.83) * (1 + (rnd() - 0.5) * err * 0.3), sp = Math.sqrt(2 * 1.4 * Math.max(0.02, want)) * 1.04;
      b.strokes = (b.strokes || 0) + 1;
      this.shoot(me.id, b, b.p.slice(), [Math.cos(a) * sp, 0, Math.sin(a) * sp], x2, home);
    } else {
      const b = this.own(me.id, me.ink);
      if (F.x > LANE) return;
      const from = [F.x + 0.06, FLOOR + b.r, F.z];
      const a = Math.atan2(-1.75 - from[2] + (rnd() - 0.5) * 0.1, PINS[0][0] - from[0]) + (rnd() - 0.5) * err * 0.35;
      const sp = 1.6 + 2.4 * c;
      b.mesh.visible = true;
      this.shoot(me.id, b, from, [Math.cos(a) * sp, 0, Math.sin(a) * sp], x2, home);
    }
    if (this.cb.sfx && this.cb.sfx.ui) try { this.cb.sfx.ui('tap'); } catch (_) { /* quiet */ }
  }

  shoot(key, b, p, v, x2, home) {
    const me = this.who().id;
    b.p = p.map(r3); b.v = v.map(r3); b.h = ''; b.by = me; b.shotT = this.now; b.x2 = x2; b.home = home; b.scored = false; b.rest = 0; b.knocked = 0;
    this.send({ t: 'cs', i: this.i, b: key, p: b.p, v: b.v, x2: x2 ? 1 : undefined });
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
      const me = this.who().id, b = this.balls.get('');
      if (b && (this.sport === 'hoops' || this.sport === 'soccer')) {
        const F = this.st.fig;
        const v = [(F.x - b.p[0]) / 0.7, 0.5 * G * 0.7 + (0.1 - b.p[1]) / 0.7, (F.z - b.p[2]) / 0.7];
        b.h = '';
        this.shoot('', b, b.p.slice(), v, false, false);
        if (this.sport === 'hoops') setTimeout(() => { if (this.keeps()) this.grant(me); else this.send({ t: 'cg', i: this.i }); }, 650);
      } else if (this.sport === 'golf') {
        const g2 = this.own(me, this.who().ink);
        g2.p = [g2.p[0] + (this.cup.x - g2.p[0]) * 0.6, g2.p[1], g2.p[2] + (this.cup.z - g2.p[2]) * 0.6]; g2.v = [0, 0, 0];
      } else this.setPins();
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
        if (v[1] < -0.15) v[1] = -v[1] * b.bounce; else v[1] = 0;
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
    // Soccer: running into the ball pushes it on (a dribble), from your own phone, which says so.
    if (S === 'soccer' && this.J.out) {
      const b = this.balls.get(''), F = this.st.fig;
      if (b && F && F.v > 0.08 && b.p[1] < 0.07 && F.y < 0.2 && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < (F.ride ? 0.13 : 0.075) && this.now - this.dribT > 0.22) {
        this.dribT = this.now;
        const a = -(F.ride ? F.ride.a : F.yaw), sp = F.v * 1.5 + 0.2;
        this.shoot('', b, b.p.slice(), [Math.cos(a) * sp, 0.05, Math.sin(a) * sp], false, false);
      }
    }
    // Hoops: a free ball that rolls to your feet is yours.
    if (S === 'hoops' && this.J.out) {
      const b = this.balls.get(''), F = this.st.fig, reach = 0.11 * ((this.perk && this.perk.reach) || 1);
      if (b && !b.h && F && !F.ride && b.p[1] < 0.2 && Math.hypot(b.p[0] - F.x, b.p[2] - F.z) < reach && !(b.by === me && b.v[1] > -0.1 && this.now - (b.shotT || 0) < 0.6)) this.take();
    }
    // The keeper puts a ball back where it starts after a goal, and in golf moves the hole on.
    if (this.keeps()) {
      if (this.resetT > 0 && (this.resetT -= dt) <= 0) { this.resetT = 0; this.reset(''); this.keepT = 0; }
      if (S === 'golf' && this.sank.length) {
        const P = this.players(), all = P.length && P.every((p) => this.sank.includes(p.id));
        this.sunkAt += dt;
        if (all ? this.sunkAt > 2.5 : this.sunkAt > 25) { this.k++; this.hole(this.k); this.keepT = 0; this.toast(`Hole ${this.k + 1}`); }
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
    const me = this.who().id, t = this.now;
    let x = 0, z = 0, a = 0;
    if (b.h === me) { const F = this.st.fig; x = F.x; z = F.z; a = F.yaw; }
    else { const A = this.them.get(b.h); if (!A) { if (this.keeps()) { b.h = ''; } return; } x = A.x; z = A.z; a = A.a; }
    b.p[0] = x + Math.cos(a) * 0.065; b.p[2] = z - Math.sin(a) * 0.065;
    b.p[1] = FLOOR + b.r + 0.13 * Math.abs(Math.sin(t * 6.5));
    b.v = [0, 0, 0];
    void dt;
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
      if (dot < 0) { v[0] -= 1.6 * dot * nx; v[1] -= 1.6 * dot * ny; v[2] -= 1.6 * dot * nz; }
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
      if (own) this.score('', 0, 'Own goal');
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
          if (e < 0.085 && ang < 0.9 && Math.random() < 0.75) { Q.down = 1; Q.by = key; Q.dir = P.dir + (Math.random() - 0.5) * 0.6; b.knocked++; }
        }
      }
    }
    // the roll is over: your own phone counts your pins
    if (b.p[0] > 2.9 || Math.hypot(b.v[0], b.v[2]) < 0.05) {
      if (!b.scored && b.knocked != null && key === this.who().id && (b.knocked > 0 || b.p[0] > 2.0)) {
        b.scored = true;
        const n = b.knocked, all = this.pins.every((P) => P.down);
        this.score(key, n + (all ? 5 : 0), all ? 'Strike' : n ? `${n} pin${n === 1 ? '' : 's'}` : 'Gutter ball');
      }
      if (b.p[0] > 2.9) { b.v = [0, 0, 0]; b.mesh.visible = false; }      // (into the pit behind the pins)
    }
  }

  /** Points to someone (from the keeper, or your own phone for golf and bowling). */
  score(by, n, why) {
    const T = this.T, me = this.who();
    const mine = by === me.id, keeperCall = this.sport === 'hoops' || this.sport === 'soccer';
    if (keeperCall && !this.keeps()) return;            // (the keeper says, and everyone hears)
    if (!keeperCall && !mine) return;
    if (by && n) this.pts.set(by, (this.pts.get(by) || 0) + n);
    const who = by ? (mine ? 'You' : first((T && T.person(by) || {}).name || 'Someone')) : '';
    this.toast(who ? `${who} · ${why}` : why);
    this.drawScore();
    if (this.together()) {
      this.send({ t: 'cp', i: this.i, by, n, why });
      if (by && n >= 2 && T) { const p = T.person(by); if (p) T.note(`${p.name}: ${why} (${SPORT[this.sport]}, stop ${this.i + 1})`); }
    }
    if (this.cb.sfx && this.cb.sfx.ui && mine) try { this.cb.sfx.ui('open'); } catch (_) { /* quiet */ }
  }

  place(b) { if (b.mesh) { b.mesh.position.set(b.p[0], b.p[1], b.p[2]); b.mesh.rotation.z -= b.v[0] * 0.3; b.mesh.rotation.x += b.v[2] * 0.3; } }

  drawScore() {
    const T = this.T, P = this.players(), S = this.sport;
    let text = '';
    if ((S === 'hoops' || S === 'soccer') && P.length > 1) {
      const t = [0, 0];
      for (const [id, n] of this.pts) t[this.team(id)] += n;
      text = `Gold ${t[0]} · ${t[1]} Silver`;
    } else {
      const list = [...this.pts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${id === this.who().id ? 'You' : first((T && T.person(id) || {}).name || '')} ${n}`);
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
    if (live && this.st && this.st !== S.state) { this.clear(); this.st = null; }
    if (!live) { this.off(); return; }
    this.st = S.state;
    const st = this.st, T = this.T;
    const i = this.stopNow(st);
    // The court is laid when you or anyone you see is out at the stop.
    let anyone = J.out;
    if (!anyone && T && T.on) for (const A of this.them.values()) if (A.seen > this.now - STALE) { anyone = true; break; }
    if (i >= 0 && (anyone || (this.heardAt === i && this.now - this.heardT < STALE)) && i !== this.i) this.build(i);
    if ((i < 0 || (!anyone && this.now - this.lastOut > 6)) && this.i >= 0) this.clear();
    if (J.out) this.lastOut = this.now;
    this.live = this.i >= 0;
    if (!this.live) { this.show(false); this.beat(dt, i); return; }
    // You, for the others: where you are out here.
    this.beat(dt, i);
    this.step(dt);
    this.others(dt, S);
    this.keep(dt);
    // The ring: it fills and empties while held (slower for a SaaS business), and the sweet spot is marked on it.
    if (this.charging) { this.chargeT += dt / (1.35 * ((this.perk && this.perk.slow) || 1)); this.charge = 1 - Math.abs(1 - (this.chargeT % 2)); }
    else this.charge += (0 - this.charge) * damp(10, dt);
    this.$.fill.style.strokeDashoffset = String(214 * (1 - this.charge));
    this.$.go.classList.toggle('hot', this.charging && Math.abs(this.charge - SWEET) < 0.07);
    const need = J.out ? this.need() : null;
    // Still holding from a press that walked you over: there now, so the charge starts.
    if (this.waitHold && this.holding && !need && !this.charging && !(this.st.fig && this.st.fig.ride)) { this.waitHold = false; this.press(true); }
    const label = VERB[this.sport];
    if (this.$.goT.textContent !== label) this.$.goT.textContent = label;
    this.$.go.classList.toggle('go', !!need);
    this.drawPower();
    this.show(J.out);
    if (this.net) this.net.scale.y += (1 - this.net.scale.y) * damp(6, dt);
    if (this.flag) this.flag.rotation.y = Math.sin(this.now * 2.3) * 0.35;
    if (this.act > 0) this.act = Math.max(0, this.act - dt * 2);
  }

  show(on) {
    if (this.el.hidden === !on) return;
    this.el.hidden = !on;
    document.documentElement.classList.toggle('in-court', on);
    if (on && !this.told) { this.told = true; this.toast(`${SPORT[this.sport]} · tap to move, hold the button to ${VERB[this.sport].toLowerCase()}`, 4); }
  }

  off() {
    if (this.i >= 0 || this.g) this.clear();
    this.st = null; this.live = false;
    this.show(false);
  }

  /** Where you are, six times a second, while anyone else is on the ride with you. */
  beat(dt, i) {
    const T = this.T, F = this.st && this.st.fig;
    if (!T || !T.on || !F) return;
    if ((this.beatT -= dt) > 0) return;
    this.beatT = BEAT;
    if (!this.J.out || F.mode !== 'out') { if (this.wasOut) { this.wasOut = false; this.send({ t: 'fg', i: -1 }); } return; }
    this.wasOut = true;
    const R = F.ride && F.ride.wire ? F.ride.wire() : null;                     // riding something (vehicles.js)
    this.send(R ? { t: 'fg', i: F.i >= 0 ? F.i : i, ...R } : { t: 'fg', i: F.i >= 0 ? F.i : i, x: r3(F.x), z: r3(F.z), a: Math.round(F.yaw * 100) / 100, v: Math.round((F.v || 0) * 100) / 100, j: this.act > 0.5 ? 1 : undefined });
  }

  /** The keeper: the shared ball and the score, five times a second, while there are others in the game. */
  keep(dt) {
    if (!this.together() || !this.keeps()) return;
    if ((this.keepT -= dt) > 0) return;
    this.keepT = KEEP;
    const b = this.balls.get(''), sc = {};
    for (const [id, n] of this.pts) sc[id] = n;
    this.send({ t: 'cb', i: this.i, s: this.sport, p: b ? b.p.map(r3) : undefined, v: b ? b.v.map(r3) : undefined, h: b ? b.h : '', sc, k: this.k });
  }

  /** Everyone else out here: their figures walk to where they said they were; a name over each. */
  others(dt, S) {
    const t = this.now, box = S.renderer && S.renderer.domElement ? S.renderer.domElement.getBoundingClientRect() : { left: 0, top: 0 };
    for (const [id, A] of this.them) {
      if (this.now - A.seen > STALE || (this.T && (!this.T.person(id) || !this.T.sees(id)))) { this.drop(id); continue; }
      const k = damp(8, dt);
      A.x += (A.tx - A.x) * k; A.z += (A.tz - A.z) * k; A.a += wrap(A.ta - A.a) * k;
      const sp = A.v;
      A.amt += (clamp(sp / (WALK * 0.6)) - A.amt) * damp(10, dt);
      A.runK += (clamp((sp - WALK) / (RUN - WALK)) - A.runK) * damp(6, dt);
      A.phase += (sp / (STRIDE[0] + (STRIDE[1] - STRIDE[0]) * A.runK)) * Math.PI * 2 * dt;
      if (A.act > 0) A.act = Math.max(0, A.act - dt * 2.5);
      const X = this.i * RAILKIT.GAP;
      A.root.position.set(X + A.x, A.rk ? A.ty : FLOOR, A.z);
      A.root.rotation.set(0, A.a, 0);
      A.ring.position.set(X + A.x, FLOOR + 0.003, A.z);
      if (A.F) { strideOf(A.P, t, A.amt, A.runK, A.phase, A.act); try { posed(A.F, A.P, t); } catch (_) { /* a figure without some joint */ } }
      // the name over its head
      A.root.getWorldPosition(this.V);
      S.project(this.V.x, this.V.y + 0.44, this.V.z, this.PJ);
      const P = this.PJ, ok = !P.behind && P.x > -40 && P.y > 0;
      A.tag.style.opacity = ok ? '1' : '0';
      if (ok) A.tag.style.transform = `translate3d(${(P.x + (box.left || 0)).toFixed(1)}px, ${(P.y + (box.top || 0)).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}

/** A short line about your power, for the stop's chip. */
export const powerName = (kind) => (POWER[kind] ? POWER[kind].name : '');
export { POWER, PERK, TYPES };
