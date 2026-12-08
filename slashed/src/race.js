// Slashed — the ring race in the sky: everyone in the sky against each other (a party's tour leg, or a game anyone in
// the sky starts: together.js), or against bots on your own (?view=space&race=1).
//
// Eight rings stand through the open air in a line round the map, laid out from the game's seed so that every device
// has the same course (they are the flight's own rings, moved there for the race and put back after: flight.js
// ringKit), clear of the mountains, the portals and the cards. Everyone goes into the dark for a breath and comes out
// on the start line, line abreast and rolling, the first ring ahead: three, two, one, go. Through each ring in turn
// (it catches fire as you go through; someone else's pass flashes it in their colour). One flown past, within 14 m of
// it, counts, but costs three seconds. In someone's wake you are drawn along faster (the sight tightens). Home through
// the eighth: your place and your time as you cross, and everyone else's as they do. The race ends once everyone is
// home, or twenty seconds after the first, and a board says how everyone did.
//
// On the screen: the compass along the top shows only the next ring (with how far) and the racers (a point each in
// their ink), and under it one line, "RING 3/8 · 2ND". The slash menu has Leave the race, Land and the standings.
// While it runs no portal opens and nothing draws the plane in, the agents stand down (and cannot be talked to), and
// everyone has the same throttle (a phone has none).
//
//   play({ root, kind, id, seed, players, host, reduced, sfx, send(msg), end(scores, off, result), flight, stage })
//     → { id, hear(msg, from), quit(), abort(), state() }
//   solo(flight, stage, { bots })   against bots, nobody else (flight.js calls it after take-off with ?race=1)
//
//   players  [{ id, name, ink: [r, g, b], me, bot, spect }]: six race at most (the rest watch); `spect`: arrived
//            mid-race, watches. `host`: this device flies the bots and says how it ended (default: the first player
//            who is not a bot is you). `flight`: flight.js's Flight (or fly.js's { ctl }); `stage`: the stage.
//   end      once: `scores` { [id]: points by place, first = how many raced … last = 1 }; `off`: called off (you left,
//            or the plane came down), not scored; `result` { order: [ids], winner, times: { [id]: seconds or null } }.
//   quit()   you leave it (the others hear); abort() it stops here (nobody is told). Neither does anything once it is
//            over: the board and the rings going home run their course.
//
// Messages (each carries `from`, the racer it is about; the bots' come from the host's device):
//   { k: 'at', p: [x, y, z], a: [heading, pitch, bank], s, n }   where they are, eight a second, from the start
//   { k: 'ring', n, miss }        through their n-th ring (1 … 8); `miss`: flown past it (+3 s)
//   { k: 'fin', t }               home, in t seconds (misses included)
//   { k: 'bye' }                  they left the race
//   { k: 'end', order, t }        the host: how it ended (everyone in place order; each one's time, or -1)
//   { k: 'state', t, phase, n, fin, gone }   to someone arriving mid-race (they watch)
// What goes out is a name and an ink (the party's own), positions and the race's events: never anything of anyone's
// year. Everything heard is clamped, and names are tidied and escaped.
//
// What it costs to draw: all the other racers' planes are one instanced draw, and a name each (a sprite): six at most
// for five others. Their trails are the crew's smoke (already one draw; the crew stand down for the race). Nothing is
// made once the start line is reached, and what the race shows is compiled and sent to the GPU in the dark before it.

import * as THREE from 'three';
import { TAU, clamp, lerp, damp, smooth, canvas2d } from './kit.js';
import { hideGhosts, resetGhosts, CREW_SIZE } from './ghosts.js';
import { underBand } from './portals.js';
import { FLAME } from './blaze.js';

const N = 8;                       // rings
const MAX = 6;                     // racers
const LANE = 2.6;                  // across the start line, between two (a wingspan and a little)
const LEAD = 22;                   // at Go the line is this far short of the first ring
const T_SNAP = 0.45;               // into the dark; then onto the line
const T_LIGHT = 0.95;              // the dark lifts
const T_GO = T_SNAP + 3.6;         // three, two, one (the line rolls on meanwhile)
const PEN = 3, MISS = 14;          // a ring flown past (within MISS of it) costs PEN seconds
const GRACE = 20;                  // after the first one home, the rest have this long
const CAP = 70;                    // the longest a race runs (a tour leg waits 80 s for everyone's result)
const BEAT = 0.125;                // positions, eight a second
const DRAFT = 0.25;                // in someone's wake, this much faster (as behind the crew: flight.js)
const BOARD = 6.5;                 // seconds the board stays
const SLOT0 = 1;                   // the trails: the crew's (1 …), free while the crew stand down
const LS = 2, LABEL_W = 240, LABEL_H = 34;
const MONO = `500 ${10 * LS}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
const SANS = `400 ${11 * LS}px Inter, -apple-system, "Helvetica Neue", sans-serif`;
// Everyone's colour, the six a party gives out (together.js INKS); the bots' names on your own.
const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96]];
const BOT_NAMES = ['Mason', 'Ivy', 'Theo', 'Nora', 'Kai'];
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
// The line under the compass, every one of them made now (nothing is made as it flies).
const SUB = [];
for (let n = 0; n <= N; n++) {
  SUB[n] = [];
  for (let k = 0; k <= MAX; k++) SUB[n][k] = n >= N ? `HOME${k ? ` · ${ORD[k].toUpperCase()}` : ''}` : `RING ${n + 1}/${N}${k ? ` · ${ORD[k].toUpperCase()}` : ''}`;
}
const WATCHING = 'WATCHING';

const num = (v, a, b, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const tidy = (s, n = 18) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const first = (n) => String(n || '').split(' ')[0];
const short = (n) => (n.length <= 11 ? n : first(n));   // (a party's bots are two words, "Burn Rate": kept whole)
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const r2 = (v) => Math.round(v * 100) / 100;
const fmtT = (t) => `${t.toFixed(1)}s`;
const FW = (psi, th, out) => out.set(-Math.sin(psi) * Math.cos(th), Math.sin(th), -Math.cos(psi) * Math.cos(th));

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), m1 = new THREE.Matrix4(), sc = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// The race's own sheet: the dark at the start, and the board.
let sheet = null;
function styles() {
  if (sheet || typeof document === 'undefined') return;
  sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('../race.css', import.meta.url).href;
  document.head.appendChild(sheet);
}

export function play(o) {
  styles();
  return new Race(o || {});
}

/** On your own, against bots (`bots`, or ?bots=, 1 … 5; three by default). */
export function solo(flight, stage, { bots = null } = {}) {
  const q = new URLSearchParams(location.search);
  const nb = clamp(Math.round(bots != null ? bots : Number(q.get('bots')) || 3), 1, 5);
  const players = [{ id: 'you', name: 'You', ink: INKS[0], me: true }];
  for (let i = 0; i < nb; i++) players.push({ id: `bot${i + 1}`, name: BOT_NAMES[i], ink: INKS[i + 1], bot: true });
  const seed = q.get('seed') || String((Math.random() * 1e9) | 0);
  const game = play({
    kind: 'race', id: 'solo', seed, players, host: true, flight, stage, sfx: flight && flight.sfx,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    send: () => {}, end: (scores, off, res) => { if (q.has('debug')) console.info('[slashed] race', off ? 'called off' : 'over', res); },
  });
  if (q.has('debug')) window.__race = game;
  return game;
}

// ---------------------------------------------------------------- what it draws (made once, kept with the flight)

/** A small biplane for each of the others: its wings and tail in their ink, the body and the cowl charcoal. */
function planeGeometry() {
  const parts = [
    [new THREE.CylinderGeometry(0.12, 0.06, 1.2, 6).rotateX(-Math.PI / 2).translate(0, 0, 0.08), 0.32],
    [new THREE.CylinderGeometry(0.128, 0.124, 0.15, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.47), 0],
    [new THREE.ConeGeometry(0.052, 0.12, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.6), 0],
    [new THREE.BoxGeometry(1.7, 0.03, 0.3).translate(0, 0.27, -0.22), 1],
    [new THREE.BoxGeometry(1.5, 0.03, 0.27).translate(0, -0.075, -0.19), 0.7],
    [new THREE.BoxGeometry(0.02, 0.345, 0.03).translate(0.56, 0.098, -0.2), 0],
    [new THREE.BoxGeometry(0.02, 0.345, 0.03).translate(-0.56, 0.098, -0.2), 0],
    [new THREE.BoxGeometry(0.62, 0.02, 0.17).translate(0, 0.02, 0.6), 1],
    [new THREE.BoxGeometry(0.02, 0.24, 0.2).translate(0, 0.15, 0.6), 1],
  ];
  const P = [], Nm = [], T = [];
  for (const [g0, tone] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); Nm.push(n.getX(i), n.getY(i), n.getZ(i)); T.push(tone); }
    if (g !== g0) g.dispose();
    g0.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nm, 3));
  geo.setAttribute('aTone', new THREE.Float32BufferAttribute(T, 1));
  return geo;
}

/** A name's sheet: one canvas and one texture for as long as the flight is kept (rewritten, never remade). */
function label(root) {
  const [cv, g] = canvas2d(LABEL_W * LS, LABEL_H * LS);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
  sprite.renderOrder = 992; sprite.center.set(0.5, 0); sprite.frustumCulled = false; sprite.visible = false;
  root.add(sprite);
  return { sprite, cv, g, tex, title: null, sub: null, o: 0, rect: [0, 0, 0, 0] };
}

/** A name (mono caps, in their colour) and under it a line (or none). No box behind them. */
function paint(L, title, sub, ink) {
  if (L.title === title && L.sub === sub) return;
  L.title = title; L.sub = sub;
  const g = L.g;
  g.clearRect(0, 0, L.cv.width, L.cv.height);
  g.textAlign = 'center'; g.textBaseline = 'top';
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 10 * LS; g.shadowOffsetY = LS;
  const k = (i) => Math.round(lerp(ink[i], 255, 0.35));
  g.font = MONO; g.fillStyle = `rgb(${k(0)},${k(1)},${k(2)})`;
  if ('letterSpacing' in g) g.letterSpacing = `${1.6 * LS}px`;
  g.fillText(title, (LABEL_W / 2) * LS, 3 * LS);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  if (sub) { g.font = SANS; g.fillStyle = 'rgba(233,237,244,.8)'; g.fillText(sub, (LABEL_W / 2) * LS, 18 * LS); }
  L.tex.needsUpdate = true;
}

/** The racers' planes (one instanced draw, each in its ink) and their names: made the first race, kept after. */
function kit3d(K) {
  if (K.raceKit3d) return K.raceKit3d;
  const root = new THREE.Group();
  root.name = 'race';
  root.visible = false;
  const geo = planeGeometry();
  const ink = new THREE.InstancedBufferAttribute(new Float32Array((MAX - 1) * 4).fill(1), 4);   // (rgb, and how much of it shows)
  geo.setAttribute('aInk', ink);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0.12, flatShading: true, emissive: 0xffffff, envMapIntensity: 0.7 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aTone;\nattribute vec4 aInk;\nvarying float vTone;\nvarying vec3 vInk;\nvarying float vShow;\nvoid main() {\n  vTone = aTone; vInk = aInk.rgb; vShow = aInk.a;');
    // (one close to the lens, as one in your wake is, thins out in a fine screen of pixels rather than filling it)
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vTone;\nvarying vec3 vInk;\nvarying float vShow;\nvoid main() {\n  if ( vShow < 0.995 && vShow < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( mix( vec3( 0.085, 0.09, 0.1 ), vInk, vTone ), opacity );')
      // (lit from within a little, in their ink: a plane far from the moon over yours still reads, and never blooms)
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vInk * vTone * 0.4 + vec3( 0.012 );');
  };
  mat.customProgramCacheKey = () => 'race-planes';
  const mesh = new THREE.InstancedMesh(geo, mat, MAX - 1);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let j = 0; j < MAX - 1; j++) mesh.setMatrixAt(j, ZERO);
  root.add(mesh);
  const labels = [];
  for (let j = 0; j < MAX - 1; j++) labels.push(label(root));
  K.root.add(root);
  return (K.raceKit3d = { root, mesh, ink, labels });
}

// ---------------------------------------------------------------- the race

class Race {
  constructor(o) {
    this.id = o.id || null;
    this.out = typeof o.send === 'function' ? o.send : () => {};
    this.ended = typeof o.end === 'function' ? o.end : () => {};
    this.reduced = !!o.reduced;
    const fl = o.flight && o.flight.hud ? o.flight : o.flight && o.flight.ctl && o.flight.ctl.hud ? o.flight.ctl : null;
    const S = o.stage || (fl && fl.stage) || null, F = S && S.state;
    this.fl = fl; this.S = S; this.F = F;
    this.t = 0; this.clock = 0; this.phase = 'in'; this.over = false; this.released = false; this.seq = 0; this.firstFin = -1;
    this.sendT = 0; this.beat = 0; this.subNow = null; this.drafted = false; this.tb = 0; this.homed = false; this.jumpT = null;
    this.roster(o);
    // Without a plane up there is no race here: called off at once.
    if (!fl || !fl.on || !S || !F || !F.K || !F.K.ringKit) {
      this.over = this.released = true;
      setTimeout(() => this.ended({}, true, { order: [], winner: null, times: {} }), 0);
      return;
    }
    if (F.race && F.race !== this && F.race.abort) { const old = F.race; old.abort(); old.release(); }
    const seed = typeof o.seed === 'number' ? o.seed >>> 0 : hash(String(o.seed == null ? '' : o.seed));
    this.rand = seeded(seed);                    // the course (every device)
    this.brand = seeded(seed ^ 0x5bd1e995);      // the bots' (the host's alone)
    const K = (this.K = F.K);
    this.RK = K.ringKit;
    this.k3 = kit3d(K);
    this.layout(F);
    // Each of the others: a plane, a name and a trail of their own.
    for (const p of this.others) {
      const j = p.slot;
      this.k3.ink.setXYZW(j, p.lin.r, p.lin.g, p.lin.b, 1);
      p.label = this.k3.labels[j];
      paint(p.label, p.nm.toUpperCase(), '', p.ink);
      p.smoke = SLOT0 + j < 1 + CREW_SIZE ? SLOT0 + j : -1;
      p.skill = 0.84 + 0.16 * this.brand();
      p.wob = this.brand() * TAU;
    }
    this.k3.ink.needsUpdate = true;
    this.saved = K.rings.map((R) => R.lit);
    this.goal = { on: false, x: 0, y: 0, z: 0, blips: this.others.map((p) => p.blip) };
    // The dark at the start, and the board at the end.
    const el = (this.el = document.createElement('div'));
    el.className = 'rc';
    el.innerHTML = '<div class="rc-dip"></div><section class="rc-board" aria-live="polite"></section>';
    document.body.appendChild(el);
    void el.offsetWidth;
    el.classList.add('dark');
    fl.closePanels();                                    // (the agents' talk, or the add prompt: the agents wait)
    F.race = this; fl.race = this;
  }

  /** Who races, as this device keeps them. Names are tidied, colours clamped, six race at most (the rest watch). */
  roster(o) {
    const P = (this.P = []);
    for (const q of Array.isArray(o.players) ? o.players : []) {
      if (!q || typeof q !== 'object') continue;
      const id = String(q.id == null ? '' : q.id).slice(0, 48);
      if (!id || P.some((p) => p.id === id)) continue;
      const name = tidy(q.name) || (q.me ? 'You' : 'Guest');
      const ink = Array.isArray(q.ink) && q.ink.length === 3 ? q.ink.map((v) => Math.round(num(v, 0, 255, 200))) : INKS[P.length % INKS.length];
      const lin = new THREE.Color().setRGB(ink[0] / 255, ink[1] / 255, ink[2] / 255, THREE.SRGBColorSpace);
      const css = `rgb(${ink.join(', ')})`;
      P.push({
        id, name, nm: q.me ? 'You' : short(name), ink, css, lin, fire: [lin.r, lin.g, lin.b], me: !!q.me, bot: !!q.bot,
        spect: !!(q.spect || q.spectate || q.watch), slot: -1, lane: 0, n: 0, pen: 0, fin: null, seq: 0, gone: false, place: 0, key: 0,
        p: new THREE.Vector3(), psi: 0, th: 0, ph: 0, s: 8.5, u: 0, zPrev: -1, skill: 0.9, wob: 0, smoke: -1, label: null,
        at: { p: new THREE.Vector3(), psi: 0, th: 0, ph: 0, s: 0, t: 0, ok: false }, M: null, blip: { x: 0, z: 0, css, on: false },
      });
      if (P.length >= 12) break;
    }
    let n = 0, mine = null;
    for (const p of P) {
      if (!p.spect && ++n > MAX) p.spect = true;
      if (p.me) { if (mine) { p.me = false; p.nm = short(p.name); } else mine = p; }
    }
    this.my = mine && !mine.spect ? mine : null;
    this.watch = !this.my;
    this.A = P.filter((p) => !p.spect);
    this.others = this.A.filter((p) => p !== this.my);
    this.others.forEach((p, j) => { p.slot = j; });
    this.A.forEach((p, j) => { p.lane = j; });
    this.byId = new Map(P.map((p) => [p.id, p]));
    const lead = P.find((p) => !p.bot && !p.spect) || P.find((p) => !p.bot);
    this.host = o.host != null ? !!o.host : !!mine && lead === mine;
    // (what the bots do is said only when someone else is here to hear it)
    this.heard = this.others.some((p) => !p.bot) || P.some((p) => p.spect && !p.me);
  }

  /**
   * The course, from the shared seed: eight rings round the middle of the map, swinging in and out, at 15 … 27 m (and
   * 8 m clear of the ground under them), none within 9 m of a flight of cards; the start line on the way into the
   * first, and every ring facing along the way through it.
   */
  layout(F) {
    const RK = this.RK, rnd = this.rand, cruise = RK.cruise;
    const dir = rnd() < 0.5 ? 1 : -1, a0 = rnd() * TAU, span = TAU * 0.72;   // (the last well clear of the start)
    const flocks = [];
    for (const c of F.cards || []) if (!flocks.includes(c.c)) flocks.push(c.c);
    const C = (this.C = []), T = (this.T = []);
    for (let i = 0; i < N; i++) {
      let pick = null;
      for (let k = 0; k < 10 && !pick; k++) {
        const a = a0 + dir * (i / (N - 1)) * span + (rnd() - 0.5) * 0.16;
        const r = i === 0 ? 31 + rnd() * 6 : 40 + (i % 2 ? 1 : -1) * (5 + rnd() * 7) + (rnd() - 0.5) * 3;
        const x = Math.sin(a) * r, z = -Math.cos(a) * r;
        const y = clamp(15 + rnd() * 12, RK.ground(x, z) + 8, RK.ceil - 12);
        const c = new THREE.Vector3(x, y, z);
        if (k < 9 && flocks.some((f) => f.distanceTo(c) < 9)) continue;
        pick = c;
      }
      C.push(pick);
    }
    // The way in: along the loop at the first ring, level. The line starts back along it, as far as it rolls in the
    // count and LEAD more; high enough over the ground all the way along (and the first ring at that height).
    const d0 = (this.d0 = new THREE.Vector3(Math.cos(a0) * dir, 0, Math.sin(a0) * dir).normalize());
    this.side = new THREE.Vector3(-d0.z, 0, d0.x);
    const back = LEAD + cruise * (T_GO - T_SNAP);
    const G = (this.G = C[0].clone().addScaledVector(d0, -back));
    let y = C[0].y;
    const half = ((this.A.length - 1) / 2) * LANE + 2;
    for (let s = 0; s <= 1.0001; s += 0.1) for (const w of [-half, 0, half]) {
      v1.copy(G).addScaledVector(d0, back * s).addScaledVector(this.side, w);
      y = Math.max(y, RK.ground(v1.x, v1.z) + 7);
    }
    y = Math.min(y, RK.ceil - 10);
    G.y = C[0].y = y;
    this.psi0 = Math.atan2(-d0.x, -d0.z);
    for (let i = 0; i < N; i++) {
      const t = new THREE.Vector3();
      if (i === 0) t.copy(d0).multiplyScalar(2).add(v1.subVectors(C[1], C[0]).normalize());
      else if (i === N - 1) t.subVectors(C[i], C[i - 1]);
      else t.subVectors(C[i + 1], C[i - 1]);
      t.y *= 0.4;
      T.push(t.normalize());
    }
    // (how far each ring is from the one before it, or from where the line is at Go: for the places)
    this.seg = C.map((c, i) => (i ? c.distanceTo(C[i - 1]) : LEAD));
    this.ri = [];
    for (let i = 0; i < N; i++) this.ri.push(i);          // (the flight's rings 0 … 7 stand on the course; 8, 9 away)
  }

  /** Where lane `j` of the line is `u` seconds after it formed, into `out`. */
  lanePos(j, u, out) {
    const off = (j - (this.A.length - 1) / 2) * LANE;
    return out.copy(this.G).addScaledVector(this.side, off).addScaledVector(this.d0, this.RK.cruise * Math.max(0, u));
  }

  ring(i) { return this.K.rings[this.ri[Math.min(N - 1, i)]]; }

  // ------------------------------------------------------------ the flight asks (flight.js, marked "race")

  /** Before Go the plane rolls along its lane, wings level: true while it does. */
  pin(F, dt) {
    if (!this.my || this.released || !(this.phase === 'count' || (this.phase === 'in' && this.t >= T_SNAP))) return false;
    this.lanePos(this.my.lane, this.t - T_SNAP, F.p);
    F.psi = this.psi0; F.th = 0; F.ph = lerp(F.ph, 0, damp(6, dt)); F.phV = 0; F.speed = this.RK.cruise;
    return true;
  }

  /**
   * Before Go the lens stands back and up behind the middle of the line, far enough for all of it to be in the picture
   * (a phone held upright sees little to either side); at Go it eases back in behind the plane. `pos`, `look`: where
   * the lens would go, rewritten.
   */
  lens(S, F, pos, look) {
    if (this.released || !(this.phase === 'count' || (this.phase === 'in' && this.t >= T_SNAP))) return;
    const cam = S.camera, aspect = (S.w_ || innerWidth) / Math.max(1, S.h_ || innerHeight);
    const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * aspect);
    const half = ((this.A.length - 1) / 2) * LANE + 1.4;
    const D = clamp(half / Math.tan(hf) + 4, 8, 30);
    this.lanePos((this.A.length - 1) / 2, this.t - T_SNAP, v1);           // (the middle of the line)
    pos.copy(v1).addScaledVector(this.d0, -D); pos.y += 1.6 + D * 0.16;
    look.copy(v1).addScaledVector(this.d0, 14); look.y -= 0.6;
  }

  /** Each frame, after the plane has moved and before the lens: the race. */
  step(S, F, dt) {
    if (this.released) return;
    this.t += dt;
    if (this.phase === 'in' && this.t >= T_SNAP) this.snap(S, F);
    if (this.el && this.dark && this.t >= T_LIGHT) { this.dark = false; this.el.classList.remove('dark'); }
    if (this.phase === 'count') this.count(F);
    else if (this.phase === 'race') this.clock += dt;
    this.fly(F, dt);
    if (this.phase === 'race') { this.mine(); this.ends(); }
    this.places();
    if (this.phase === 'done') this.back(dt);
    if (this.released) return;
    this.look(F, dt);
    this.net(dt);
  }

  /** After the lens: the others' names, a steady size on the screen, clear of the compass and its line. */
  late(S, F, dt) {
    if (this.released) return;
    const cam = S.camera, H_ = S.h_ || innerHeight, W_ = S.w_ || innerWidth;
    const f = H_ / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const band = F.hud && F.hud.band ? F.hud.band() : null;
    for (const p of this.others) {
      const L = p.label;
      if (!L) continue;
      v1.copy(p.p); v1.y += 0.62;
      const dist = cam.position.distanceTo(v1);
      v2.copy(v1).project(cam);
      let room = 0;
      if (v2.z < 1 && p.u > 0.05) {
        const sx = (v2.x * 0.5 + 0.5) * W_, sy = (-v2.y * 0.5 + 0.5) * H_, r = L.rect;
        r[0] = sx - 60; r[2] = sx + 60; r[3] = sy; r[1] = sy - (L.sub ? LABEL_H : 20);
        room = p.u * underBand(r, band) * smooth(150, 100, dist) * smooth(1.5, 4, dist)
          * Math.min(smooth(0, 16, sx), smooth(W_, W_ - 16, sx), smooth(40, 70, sy), smooth(H_, H_ - 40, sy));
      }
      L.o = lerp(L.o, room, damp(room > L.o ? 6 : 10, dt));
      const s = L.sprite;
      s.material.opacity = L.o;
      s.visible = L.o > 0.003;
      if (!s.visible) continue;
      const per = dist / f;
      s.scale.set(LABEL_W * per, LABEL_H * per, 1);
      s.position.copy(v1);
    }
  }

  /** The flight's shot is leaving (landed, out through Story, the stage gone): the race is left as it stands. */
  exit() {
    if (!this.over) { this.tell({ k: 'bye' }); this.finish(true); }
    this.release();
    if (this.el) { this.el.remove(); this.el = null; }
  }

  // ------------------------------------------------------------ the start

  /** In the dark: the course stands, the crew stand down, everyone is on the line. */
  snap(S, F) {
    const K = this.K, RK = this.RK;
    this.phase = 'count';
    this.dark = true;
    K.rings.forEach((R, i) => { this.saved[i] = R.lit; R.lit = false; R.t = 0; R.em = 0; R.ec.setHex(0xe3e9f6); R.ei = 0.06; R.fo = 0.22; });
    for (let i = 0; i < N; i++) RK.place(this.ri[i], this.C[i], this.T[i]);
    for (let k = N; k < K.rings.length; k++) RK.place(k, this.C[N - 1], this.T[N - 1], 0);
    hideGhosts(K.ghosts);                                                // (they come back after: resetGhosts)
    F.lockH = null; F.apH = null; F.ap = 0; F.draft = 0; F.draftCap = Infinity;
    if (this.my) {
      this.lanePos(this.my.lane, 0, F.p);
      F.psi = this.psi0; F.th = 0; F.ph = 0; F.phV = 0; F.speed = RK.cruise;
      F.snap = true;                                                     // (the lens goes straight there)
    }
    K.smoke.reset(0);
    for (const p of this.A) {
      if (p !== this.my) { this.lanePos(p.lane, 0, p.p); p.psi = this.psi0; p.th = 0; p.ph = 0; p.s = RK.cruise; p.u = p.gone ? 0 : 1; }
      p.zPrev = v1.copy(p.p).applyMatrix4(this.ring(0).inv).z || -1e-6;
      if (p.smoke >= 0) K.smoke.reset(p.smoke);
    }
    this.k3.root.visible = true;
    if (this.fl) { this.fl.hud.goal = this.goal; this.fl.$.msg.classList.remove('on'); }
    // Everything the race shows, compiled and sent to the GPU now, in the dark (the planes, their names).
    try {
      S.renderer.compile(S.scene, S.camera);
      for (const L of this.k3.labels) S.renderer.initTexture(L.tex);
    } catch (_) { /* it compiles as it draws instead */ }
    if (this.jumpT != null) this.go(this.jumpT);                         // (watching, arrived mid-race)
  }

  /** Three, two, one, go. */
  count() {
    const left = T_GO - this.t, k = Math.ceil(left);
    if (left <= 0) { this.go(0); return; }
    if (k <= 3 && k !== this.beat) {
      this.beat = k;
      this.say(String(k), 0.8);
      this.sound('tap');
    }
  }

  go(t) {
    this.phase = 'race';
    this.clock = t;
    this.beat = 0;
    if (!t) { this.say('Go', 1); this.sound('ring'); }
  }

  // ------------------------------------------------------------ everyone in the air

  fly(F, dt) {
    const now = performance.now();
    for (const p of this.A) {
      if (p === this.my) { p.p.copy(F.p); p.psi = F.psi; p.th = F.th; p.ph = F.ph; p.s = F.speed; p.u = 1; continue; }
      if (this.phase === 'in') { p.u = 0; continue; }
      let fade = p.gone || this.phase === 'done';
      if (p.bot && this.host) this.botFly(p, dt, F);
      else if (p.at.ok) {
        // Eased after where they last said they were, and a little ahead of it (they said it a moment ago).
        const A = p.at, ahead = Math.min(0.3, (now - A.t) / 1000);
        v1.copy(A.p).addScaledVector(FW(A.psi, A.th, v2), A.s * ahead);
        const k = damp(10, dt);
        p.p.lerp(v1, k); p.psi += wrap(A.psi - p.psi) * k; p.th = lerp(p.th, A.th, k); p.ph = lerp(p.ph, A.ph, k); p.s = A.s;
        if (now - A.t > 4000) fade = true;                               // (not heard from in a while)
      } else if (this.phase === 'count' || (this.phase === 'race' && this.clock < 4)) {
        // (not heard from yet: on their lane, and on along it until they are)
        this.lanePos(p.lane, this.t - T_SNAP, p.p); p.psi = this.psi0; p.th = 0; p.ph = 0;
      } else fade = true;
      p.u = fade ? Math.max(0, p.u - dt / 0.6) : Math.min(1, p.u + dt / 0.4);
    }
    // In someone's wake: drawn along (flight.js reads F.draft next frame; the sight tightens with it).
    if (this.my) {
      const w = this.phase === 'race' ? this.wake(this.my) : 0;
      F.draft = w; F.draftCap = Infinity;
      if (w > 0.55 && !this.drafted && !this.busy()) { this.drafted = true; this.say('Slipstream', 1.2); }
    }
  }

  /** How far `p` is in someone else's wake (0 … 1): 1.5 … 14 m behind them, within 2.6 m of their line. */
  wake(p) {
    let w = 0;
    for (const q of this.A) {
      if (q === p || q.u < 0.5 || q.gone) continue;
      v2.subVectors(p.p, q.p);
      FW(q.psi, q.th, v3);
      const along = -v2.dot(v3);
      if (along < 1.5 || along > 14) continue;
      const lat2 = v2.lengthSq() - along * along;
      if (lat2 > 2.6 * 2.6) continue;
      w = Math.max(w, smooth(14, 5, along) * smooth(2.6, 1, Math.sqrt(Math.max(0, lat2))));
    }
    return w;
  }

  /**
   * A bot (on the host's device): for a point short of its next ring along the way through it (or past it, once
   * close), turning no faster than a hand on the stick can, a little off its line the less able it is; drawn along
   * in a wake as anyone is, and giving way to anyone it would fly into.
   */
  botFly(p, dt, F) {
    const RK = this.RK, cruise = RK.cruise;
    if (this.phase === 'count') { this.lanePos(p.lane, this.t - T_SNAP, p.p); p.psi = this.psi0; p.th = 0; p.ph = 0; p.s = cruise; return; }
    if (this.phase !== 'race' && this.phase !== 'done') return;
    let room = 1;
    if (p.fin == null) {
      const R = this.C[Math.min(N - 1, p.n)], T = this.T[Math.min(N - 1, p.n)];
      v1.subVectors(R, p.p);
      const d = v1.length(), back = d > 9 ? clamp(d * 0.35, 0, 7) : -5;
      room = smooth(7, 14, d);                                          // (no pulling out with the ring close)
      v1.copy(R).addScaledVector(T, -back);
      v1.addScaledVector(v3.set(-T.z, 0, T.x).normalize(), Math.sin(this.t * 0.8 + p.wob) * (1 - p.skill) * 5 * smooth(6, 20, d));
    } else v1.set(Math.sin(this.t * 0.1 + p.wob) * 30, 24, -Math.cos(this.t * 0.1 + p.wob) * 30);   // (home: on round the middle)
    // (close behind someone, it pulls out to one side and goes by, rather than sitting on their tail)
    FW(p.psi, 0, v3);
    if (room > 0) for (const q of this.A) {
      if (q === p || q.u < 0.5 || q.gone) continue;
      v2.subVectors(q.p, p.p);
      const ahead = v2.dot(v3), lat = v2.x * -v3.z + v2.z * v3.x;      // (q ahead of it, and to its right)
      if (ahead < -1 || ahead > 9 || Math.abs(lat) > 3.2) continue;
      const side = Math.abs(lat) > 0.3 ? -Math.sign(lat) : Math.sign(Math.sin(p.wob)) || 1;
      const off = side * 3.4 * smooth(9, 4, ahead) * room;
      v1.x += -v3.z * off; v1.z += v3.x * off;
      break;
    }
    v1.sub(p.p);
    const yaw = clamp(wrap(Math.atan2(-v1.x, -v1.z) - p.psi) * 2.4, -1.1, 1.1);
    p.psi = wrap(p.psi + yaw * dt);
    const thD = clamp(Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -0.5, 0.5);
    p.th += clamp((thD - p.th) * 2.2, -0.9, 0.9) * dt;
    const g = RK.ground(p.p.x, p.p.z);
    if (p.p.y - g < 5) p.th = Math.max(p.th, 0.25);
    p.ph = lerp(p.ph, yaw * 0.8, damp(5, dt));
    const want = cruise * (0.86 + 0.08 * p.skill) - Math.sin(p.th) * 3 + cruise * DRAFT * this.wake(p);   // (a touch under a hand's pace)
    p.s = lerp(p.s, want, damp(1.3, dt));
    p.p.addScaledVector(FW(p.psi, p.th, v2), p.s * dt);
    // (never through anyone: it gives way, softly)
    for (const q of this.A) {
      if (q === p || q.u < 0.5) continue;
      v2.subVectors(p.p, q.p);
      const dd = v2.length();
      if (dd < 1.8 && dd > 1e-4) p.p.addScaledVector(v2, ((1.8 - dd) / dd) * Math.min(1, dt * 3));
    }
    // (nor into the space between your plane and the lens behind it)
    if (this.my) {
      v2.subVectors(p.p, this.S.camera.position);
      const dc = v2.length();
      if (dc < 3.4 && dc > 1e-4) p.p.addScaledVector(v2, ((3.4 - dc) / dc) * Math.min(1, dt * 3));
    }
    p.p.y = Math.max(p.p.y, g + 1.5);
    if (p.fin == null && this.phase === 'race') { const c = this.cross(p); if (c) this.passed(p, c < 0); }
  }

  // ------------------------------------------------------------ the rings

  /** Through `p`'s next ring this frame (1), past it within MISS (−1), or neither (0). Only the way through counts. */
  cross(p) {
    const l = v1.copy(p.p).applyMatrix4(this.ring(p.n).inv);
    const z0 = p.zPrev, z = l.z;
    p.zPrev = z || 1e-6;
    if (!(z0 < 0 && z >= 0) || z > 3) return 0;
    const d2 = l.x * l.x + l.y * l.y, R = this.RK.R;
    return d2 < R * R * 0.97 ? 1 : d2 < MISS * MISS ? -1 : 0;
  }

  /** Your passes. */
  mine() {
    const p = this.my;
    if (!p || p.fin != null) return;
    const c = this.cross(p);
    if (c) this.passed(p, c < 0);
  }

  /** Through (or past) a ring, by you or by one of the bots you fly. */
  passed(p, miss) {
    const R = this.ring(p.n);
    p.n++;
    if (miss) p.pen += PEN;
    if (p === this.my) {
      if (!miss) this.RK.light(this.S, this.F, R);
      else { this.say(`Missed · +${PEN}s`, 1.4); this.sound('tap'); }
      this.tell({ k: 'ring', n: p.n, miss: miss ? 1 : 0 });
    } else {
      this.flash(p, R, miss);
      this.botSays(p, { k: 'ring', n: p.n, miss: miss ? 1 : 0 });
    }
    if (p.n >= N) this.home(p);
    else p.zPrev = v1.copy(p.p).applyMatrix4(this.ring(p.n).inv).z || -1e-6;
  }

  /** Someone else through a ring: a ring of light off it, in their ink. */
  flash(p, R, miss) {
    if (miss || this.reduced || !this.F || p.u < 0.3) return;
    v2.set(0, 0, 1).transformDirection(R.g.matrixWorld);
    this.K.fire.shock(R.c.x, R.c.y, R.c.z, p.fire, this.RK.R * 1.7, 0.5, v2);
  }

  /** Home: their time (misses in), their place among those home so far. */
  home(p) {
    p.fin = r2(this.clock + p.pen);
    this.homeAt(p);
    if (p === this.my) {
      this.say(`${ORD[p.place]} · ${fmtT(p.fin)}`, 2.8);
      this.sound(p.place === 1 ? 'win' : 'ring');
      this.tell({ k: 'fin', t: p.fin });
    } else this.botSays(p, { k: 'fin', t: p.fin });
  }

  homeAt(p) {
    p.n = N;
    p.seq = ++this.seq;
    if (this.firstFin < 0) this.firstFin = this.clock;
    let place = 1;
    for (const q of this.A) if (q !== p && q.fin != null && (q.fin < p.fin || (q.fin === p.fin && q.seq < p.seq))) place++;
    p.place = place;
    if (p.label) paint(p.label, p.nm.toUpperCase(), `${ORD[place]} · ${fmtT(p.fin)}`, p.ink);
    if (p !== this.my && !this.busy()) this.say(`${p.nm} · ${ORD[place]}`, 1.6);
  }

  /** Where everyone stands now: home first (by time), then by rings, then by how near their next one. */
  places() {
    for (const p of this.A) {
      if (p.fin != null) p.key = 1e6 - p.fin * 1000 - p.seq * 1e-3;
      else p.key = p.n * 1000 - Math.min(999, p.p.distanceTo(this.C[Math.min(N - 1, p.n)]));
      if (p.gone) p.key -= 1e7;
    }
    for (const p of this.A) {
      let k = 1;
      for (const q of this.A) if (q !== p && q.key > p.key) k++;
      p.place = k;                                                      // (home with a miss: someone after can go above)
    }
  }

  ranking() { this.places(); return this.A.slice().sort((a, b) => b.key - a.key); }   // (fresh: the last one home may be this frame's)

  // ------------------------------------------------------------ the end

  ends() {
    let live = 0, home = 0;
    for (const p of this.A) if (!p.gone) { live++; if (p.fin != null) home++; }
    const all = live > 0 && home === live, late = this.firstFin >= 0 ? this.clock - this.firstFin : -1;
    if (this.host) {
      if (all || late > GRACE || this.clock > CAP) {
        const R = this.ranking(), t = {};
        for (const p of R) t[p.id] = p.fin != null ? p.fin : -1;
        if (this.heard) this.out({ k: 'end', order: R.map((p) => p.id), t, from: this.my ? this.my.id : undefined });
        this.finish(false, R);
      }
    } else if (all || late > GRACE + 5 || this.clock > CAP + 5) this.finish(false);   // (the host's word did not come)
  }

  /** Over: the result to whoever started it, the board, and the rings back home. */
  finish(off, order = null) {
    if (this.over) return;
    this.over = true;
    this.places();
    const R = order || this.ranking();
    const scores = {}, times = {};
    R.forEach((p, i) => { scores[p.id] = R.length - i; times[p.id] = p.fin != null ? p.fin : null; });
    const result = { order: R.map((p) => p.id), winner: off || !R.length ? null : R[0].id, times };
    try { this.ended(scores, off, result); } catch (err) { console.warn('[slashed] the race result went nowhere:', err); }
    if (!this.F || this.F.race !== this) { this.release(); return; }
    if (!off) this.board(R);
    this.phase = 'done';
    this.tb = 0;
  }

  /** How everyone did, over the sky for a few seconds (the plane flies on under it). */
  board(R) {
    const el = this.el;
    if (!el) return;
    const me = this.my, at = me ? R.indexOf(me) + 1 : 0;
    const verdict = me ? (at === 1 ? 'You won' : `${ORD[at]} place`) : R[0] ? `${esc(R[0].nm)} won` : 'The race is over';
    const rows = R.map((p, k) => `<li class="${p.me ? 'me' : ''}${k === 0 ? ' win' : ''}${p.gone ? ' gone' : ''}" style="--c:${p.ink.join(', ')};--k:${k}"><span>${k + 1}</span><b>${esc(p.nm)}</b><i>${p.fin != null ? fmtT(p.fin) : p.gone ? 'Left' : `${p.n}/${N}`}</i></li>`).join('');
    el.querySelector('.rc-board').innerHTML = `<p class="rc-k">Ring race</p><p class="rc-v">${verdict}</p><ol class="rc-rank">${rows}</ol>`;
    if (this.fl) this.fl.$.msg.classList.remove('on');
    el.classList.add('board');
    this.boardT = setTimeout(() => this.unboard(), BOARD * 1000);
  }

  unboard() {
    clearTimeout(this.boardT);
    const el = this.el;
    if (!el) return;
    el.classList.remove('board');
    setTimeout(() => { if (this.released && this.el === el) { el.remove(); this.el = null; } }, 700);
  }

  /** Over: the others go, the course folds away and the loop's own rings come back where they were. */
  back(dt) {
    this.tb += dt;
    const RK = this.RK;
    if (this.tb < 0.5) {
      const s = 1 - smooth(0, 0.5, this.tb);
      for (let i = 0; i < N; i++) RK.place(this.ri[i], this.C[i], this.T[i], s);
    } else if (!this.homed) { this.homed = true; this.restore(); RK.home(0); }
    else RK.home(smooth(0.5, 1.05, this.tb));
    if (this.tb >= 1.05) this.release();
  }

  /** The loop's rings as they were before the race: the ones lit burn on. */
  restore() {
    const K = this.K, F = this.F;
    K.rings.forEach((R, i) => {
      R.lit = !!this.saved[i]; R.t = 9; R.em = 0; R.fo = 0.22;
      if (R.lit) R.ec.setRGB(FLAME.hot[0], FLAME.hot[1] * 0.85, FLAME.hot[2] * 0.7); else { R.ec.setHex(0xe3e9f6); R.ei = 0.06; }
    });
    this.restored = true;
    void F;
  }

  /** Back to the free sky: the crew up again, the rings home, nothing of the race left. */
  release() {
    if (this.released && !this.K) return;
    this.released = true;
    const F = this.F, K = this.K;
    if (F && F.race === this) F.race = null;
    if (this.fl && this.fl.race === this) this.fl.race = null;
    if (K) {
      if (!this.restored) this.restore();
      this.RK.home(1);
      if (F && F.p) for (const R of K.rings) R.z = v1.copy(F.p).applyMatrix4(R.inv).z || 1e-6;
      this.RK.look();
      const k3 = this.k3;
      k3.root.visible = false;
      for (let j = 0; j < MAX - 1; j++) { k3.mesh.setMatrixAt(j, ZERO); const L = k3.labels[j]; L.o = 0; L.sprite.visible = false; L.sprite.material.opacity = 0; }
      k3.mesh.instanceMatrix.needsUpdate = true;
      for (const p of this.others) if (p.smoke >= 0) K.smoke.reset(p.smoke);
      if (F && F.p && K.ghosts) resetGhosts(K.ghosts, F);                // (the crew gather again round the plane)
      if (F) { F.draft = 0; F.draftCap = Infinity; }
      this.K = null;
    }
    if (this.fl) { if (this.fl.hud.goal === this.goal) this.fl.hud.goal = null; this.fl.hud.race(''); }
    if (this.el && !this.el.classList.contains('board')) { const el = this.el; el.classList.remove('dark'); setTimeout(() => { if (this.el === el) { el.remove(); this.el = null; } }, 500); }
  }

  // ------------------------------------------------------------ what shows

  look(F, dt) {
    const K = this.K, t = this.S.time;
    // The course: the next ring breathes; the ones lit burn (the flight's own fire); the rest wait, dark.
    const lead = this.leader();
    const next = this.my ? (this.my.fin == null ? this.my.n : -1) : lead ? lead.n : -1;
    if (this.phase !== 'done') for (let i = 0; i < N; i++) {
      const R = this.ring(i);
      if (R.lit) continue;
      R.ei = i === next ? 0.16 + 0.14 * (0.5 + 0.5 * Math.sin(t * 4.2)) : 0.06;
      R.fo = i === next ? 0.32 : 0.22;
    }
    // The compass: that ring, and the racers.
    const G = this.goal;
    G.on = next >= 0 && next < N && (this.phase === 'count' || this.phase === 'race');
    if (G.on) { const c = this.C[next]; G.x = c.x; G.y = c.y; G.z = c.z; }
    for (const p of this.others) { const b = p.blip; b.on = p.u > 0.3; b.x = p.p.x; b.z = p.p.z; }
    // The line under it.
    const sub = this.phase === 'done' || this.phase === 'in' ? '' : this.watch ? WATCHING
      : this.phase === 'count' ? SUB[0][0] : SUB[Math.min(N, this.my.n)][this.my.place];
    if (sub !== this.subNow) { this.subNow = sub; this.fl.hud.race(sub); }
    // The others' planes, and their trails.
    const k3 = this.k3, M = k3.mesh, cam = this.S.camera.position;
    let thin = false;
    for (const p of this.others) {
      if (p.u <= 0.001) { M.setMatrixAt(p.slot, ZERO); if (p.smoke >= 0) K.smoke.stop(p.smoke); continue; }
      // (within a few metres of the lens it thins away: one in your wake sits between it and you)
      const show = smooth(2, 4, p.p.distanceTo(cam));
      if (Math.abs(k3.ink.getW(p.slot) - show) > 0.01 || (show === 1 && k3.ink.getW(p.slot) !== 1)) { k3.ink.setW(p.slot, show); thin = true; }
      e1.set(p.th, p.psi, p.ph, 'YXZ');
      m1.compose(p.p, q1.setFromEuler(e1), sc.setScalar(0.35 + 0.65 * p.u));
      M.setMatrixAt(p.slot, m1);
      if (p.smoke >= 0) {
        FW(p.psi, p.th, v2);
        K.smoke.puff(p.smoke, p.p.x - v2.x * 0.72, p.p.y - v2.y * 0.72 + 0.03, p.p.z - v2.z * 0.72, clamp((p.s - 6) / 8) * p.u);
      }
    }
    M.instanceMatrix.needsUpdate = true;
    if (thin) k3.ink.needsUpdate = true;
    void dt;
  }

  leader() {
    let b = null;
    for (const p of this.A) if (!p.gone && (!b || p.key > b.key)) b = p;
    return b;
  }

  /** Where you are (and the bots, from the host), eight times a second, while there is someone to hear it. */
  net(dt) {
    if (this.phase !== 'race' || this.over || !this.heard) return;
    this.sendT -= dt;
    if (this.sendT > 0) return;
    this.sendT += BEAT;
    if (this.sendT < 0) this.sendT = BEAT;
    if (this.my) this.out(this.atOf(this.my));
    if (this.host) for (const p of this.others) if (p.bot && !p.gone) this.out(this.atOf(p));
  }

  atOf(p) {
    const M = p.M || (p.M = { k: 'at', p: [0, 0, 0], a: [0, 0, 0], s: 0, n: 0, from: p.id });
    M.p[0] = r2(p.p.x); M.p[1] = r2(p.p.y); M.p[2] = r2(p.p.z);
    M.a[0] = r2(p.psi); M.a[1] = r2(p.th); M.a[2] = r2(p.ph); M.s = r2(p.s); M.n = p.n;
    return M;
  }

  // ------------------------------------------------------------ what is said

  tell(m) { if (this.watch || !this.my) return; m.from = this.my.id; this.out(m); }
  botSays(p, m) { m.from = p.id; if (this.heard) this.out(m); }
  say(text, sec) { if (this.fl && this.fl.on) this.fl.hud.say(text, sec); }
  busy() { return !!(this.fl && this.fl.hud.busy && this.fl.hud.busy()); }
  sound(kind) { if (this.fl) this.fl.hud.sound(kind); }

  hear(m, from = null) {
    if (!m || typeof m !== 'object' || this.released && this.over) return;
    if (m.k === 'state') { this.hearState(m); return; }
    if (m.k === 'end') { if (!this.host && !this.over) this.hearEnd(m); return; }
    if (this.over) return;
    const id = m.from != null ? String(m.from).slice(0, 48) : from != null ? String(from).slice(0, 48) : null;
    const p = id && this.byId.get(id);
    if (!p || p === this.my || p.spect) return;
    if (from != null && String(from) !== id && !p.bot) return;          // (only a bot is spoken for by another device)
    if (p.bot && this.host) return;                                      // (the bots you fly, back again)
    switch (m.k) {
      case 'at': {
        if (p.gone) return;
        const A = p.at, P = Array.isArray(m.p) ? m.p : [], a = Array.isArray(m.a) ? m.a : [];
        A.p.set(num(P[0], -300, 300), num(P[1], -20, 150), num(P[2], -300, 300));
        A.psi = wrap(num(a[0], -10, 10)); A.th = num(a[1], -1.2, 1.2); A.ph = num(a[2], -1.6, 1.6); A.s = num(m.s, 0, 30, 8.5);
        A.t = performance.now();
        if (!A.ok) { A.ok = true; if (p.u < 0.05) { p.p.copy(A.p); p.psi = A.psi; } }
        const n = num(m.n, 0, N) | 0;
        if (n > p.n && p.fin == null) p.n = Math.min(N - 1, n);         // (a ring's own word may yet come)
        return;
      }
      case 'ring': {
        const n = num(m.n, 0, N) | 0;
        if (n <= p.n || p.fin != null) return;
        const R = this.ring(n - 1);
        p.n = Math.min(N, n);
        if (m.miss) p.pen += PEN; else this.flash(p, R, false);
        return;
      }
      case 'fin': {
        if (p.fin != null) return;
        p.fin = r2(num(m.t, 0, 900));
        this.homeAt(p);
        return;
      }
      case 'bye': this.left(p); return;
      default:
    }
  }

  /** The host's word on how it ended: its order (anyone it does not know goes after, as here). */
  hearEnd(m) {
    const ids = Array.isArray(m.order) ? m.order.map((x) => String(x).slice(0, 48)) : [];
    const t = m.t && typeof m.t === 'object' ? m.t : {};
    const R = [];
    for (const id of ids) { const p = this.byId.get(id); if (p && !p.spect && !R.includes(p)) R.push(p); }
    for (const p of this.A) {
      const tt = num(t[p.id], -1, 900, -1);
      if (p.fin == null && tt >= 0) { p.fin = r2(tt); p.n = N; }
    }
    this.places();
    for (const p of this.ranking()) if (!R.includes(p)) R.push(p);
    this.finish(false, R);
  }

  left(p) {
    if (p.gone) return;
    p.gone = true;
    if (this.phase === 'race' && !this.busy()) this.say(`${p.nm} left the race`, 1.6);
  }

  /** Arriving mid-race: who is where, who is home, who left, and the clock. */
  hearState(m) {
    if (this.over) return;
    const n = m.n && typeof m.n === 'object' ? m.n : {}, fin = m.fin && typeof m.fin === 'object' ? m.fin : {};
    for (const p of this.A) {
      if (p === this.my) continue;
      if (n[p.id] != null) p.n = Math.max(p.n, num(n[p.id], 0, N) | 0);
      if (fin[p.id] != null && p.fin == null) { p.fin = r2(num(fin[p.id], 0, 900)); p.n = N; p.seq = ++this.seq; if (this.firstFin < 0) this.firstFin = this.clock; }
    }
    if (Array.isArray(m.gone)) for (const id of m.gone) { const p = this.byId.get(String(id).slice(0, 48)); if (p) p.gone = true; }
    if (m.phase === 'race' && this.watch) {
      const t = num(m.t, 0, 900);
      if (this.phase === 'race') this.clock = t; else if (this.phase === 'count') this.go(t); else this.jumpT = t;
    }
  }

  /** A snapshot, for someone arriving now (and from now on, someone is here to hear the bots). */
  state() {
    this.heard = true;
    const n = {}, fin = {}, gone = [];
    for (const p of this.A) { n[p.id] = p.n; if (p.fin != null) fin[p.id] = p.fin; if (p.gone) gone.push(p.id); }
    return { k: 'state', t: r2(this.clock), phase: this.phase === 'done' ? 'race' : this.phase, n, fin, gone };
  }

  // ------------------------------------------------------------ the slash menu while it runs (flight.js menuModel)

  menu() {
    this.places();
    const me = this.my, R = this.ranking(), actions = [];
    if (this.over) actions.push({ label: 'Back to the sky', hint: 'The race is over', gold: true, fn: () => this.leaveNow() });
    else if (me) {
      const where = me.fin != null ? `Home · ${ORD[me.place]}` : `Ring ${Math.min(N, me.n + 1)}/${N}${this.phase === 'race' ? ` · ${ORD[me.place]}` : ''}`;
      actions.push({ label: 'Leave the race', hint: where, gold: true, fn: () => this.quit() });
    } else actions.push({ label: 'Stop watching', hint: `${R.length} racing`, gold: true, fn: () => this.quit() });
    const items = R.map((p, k) => ({ n: String(k + 1), label: p.nm, value: p.fin != null ? fmtT(p.fin) : p.gone ? 'Left' : `Ring ${Math.min(N, p.n + 1)}/${N}`, on: p.me }));
    return { actions, list: { kicker: 'The race', items } };
  }

  /** Out of it now (the board goes too). */
  leaveNow() {
    if (!this.over) { this.quit(); return; }
    this.release();
    this.unboard();
  }

  quit() {
    if (this.over) return;
    this.tell({ k: 'bye' });
    this.finish(true);
  }

  abort() {
    if (this.over) return;
    this.finish(true);
  }
}
