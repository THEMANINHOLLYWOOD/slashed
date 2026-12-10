// Wrapped — the party in the sky: flying with the others in Spatial, and into their years.
//
// The party is together.js's (one party across every world: who is here, the chat, Invite, the bots); this is what it
// looks like in the air. Everyone in the party who is in the sky flies their own plane; on everyone else's screen they
// are a slash, in their party ink, trailing a thin smoke, with their name over it. Where everyone is goes eight times a
// second, only to the others in the sky. The party's bots fly laps high over the rings while they are in the sky.
//
// Everyone's sky is their year. Come up close behind someone and the slash tears open in the air in their wake, a rift
// (portal.js); through it, its passage plays over the screen (a cut of light that opens until the screen is all light,
// then closes again on the other side) and you are in their sky: their figures stand in the five frames round the map
// where your portals were (money moved, cards issued, how far their money went, hours inside, their type), their colour
// is in the rings and the haze, and a rift home stands where you came in. Only who is in the same sky is seen in it.
//
// What goes to the others: where you are flying and in whose sky (positions only; the rest is the party's: a name, an
// ink, a made-up year's totals and type). Never a merchant, a vendor or a wire.
//
// An old sky link (?sky=, fly.js) joins the party it now belongs to (`open(join)`: the old name is knocked on first).
//
// Removable: this file, portal.js, and the lines marked "sky party" in flight.js, portals.js, fly.js
// and flight.css.

import * as THREE from 'three';
import { clamp, lerp, damp, smooth, canvas2d, dotTexture } from './kit.js';
import { usdShort, num } from './util.js';
import { TYPES } from './data.js';
import { Smoke } from './smoke.js';
import { setPortals, underBand } from './portals.js';
import { party, INKS, PREFIX, OLD_PREFIX } from './together.js';

const BEAT = 0.125;                                      // where you are, eight times a second
const MAX = 19;                                          // others in one sky, at most (a party of twenty)
const WAKE = 10;                                         // a rift stands this far behind whoever it leads to
const NEAR = 42;                                         // close behind someone, within this: their rift opens
const SHEAR = 0.42;                                      // how the slash leans (x per y)
const LABEL_W = 240, LABEL_H = 34;                       // a name's sheet (CSS px): one size, made once

// What a bot says in the air. Short, lower-case, the way a group chat sounds.
const SKY = {
  hello: ['hi hi', 'oh nice, a sky party', 'let’s fly', 'who’s up here', 'ok i see you'],
  idle: ['race you to the next ring', 'come up behind me, there’s a door', 'come see my year', 'the view up here though', 'follow me in', 'i’m the one up high'],
  in: ['welcome to my year', 'mind the mountains', 'don’t judge the spend', 'this is my sky', 'you made it'],
  reply: ['ha', 'same', 'come find me', 'i’m up high', 'catch me if you can', 'right behind you', 'lol', 'say less'],
};

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const r2 = (v) => Math.round(v * 100) / 100;
const finite = (v, a, b, d = 0) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, a, b) : d; };
const first = (name) => String(name || '').split(' ')[0];
const apart = (r, b, px, py) => Math.max((b[0] - r[2]) / px, (r[0] - b[2]) / px, (b[1] - r[3]) / py, (r[1] - b[3]) / py);
const roomFor = (r, W, H) => Math.min(smooth(8, 24, r[0]), smooth(8, 24, W - r[2]), smooth(62, 82, r[1]), smooth(88, 108, H - r[3]));
const byDist = (a, b) => a.dist - b.dist;

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), WHITE = new THREE.Color(1, 1, 1);
const FW = (psi, th, out) => out.set(-Math.sin(psi) * Math.cos(th), Math.sin(th), -Math.cos(psi) * Math.cos(th));
/** Into v3: how far a flyer at `at` is pushed off something at `q` it is within `r` of (it gives way, never through). */
const shove = (at, q, r) => { v2.subVectors(at, q); const d = v2.length(); if (d < r && d > 1e-4) v3.addScaledVector(v2.multiplyScalar(1 / d), (r - d) * 1.2); };

/** A year's figures as the frames round the map show them in its sky (portals.js: one a frame, its line over it). */
function figures(p) {
  const W = p.world, f = first(p.name), type = (TYPES[W.type] || TYPES.operator).name;
  return [
    { id: 'fig-rails', kind: 'rails', kicker: 'Hours inside', name: `${num(W.hours)} hrs`, figure: true, say: `${f}: ${num(W.hours)} hours inside` },
    { id: 'fig-bars', kind: 'bars', kicker: 'Money moved', name: usdShort(W.spend), figure: true, say: `${f} moved ${usdShort(W.spend)}` },
    { id: 'fig-globe', kind: 'globe', kicker: 'Furthest', name: `${num(W.miles)} mi`, figure: true, say: `${f}’s money went ${num(W.miles)} miles` },
    { id: 'fig-slash', kind: 'slash', kicker: 'Their type', name: type, figure: true, say: `${f} is ${type}` },
    { id: 'fig-grid', kind: 'grid', kicker: 'Cards issued', name: num(W.cards), figure: true, say: `${f} issued ${num(W.cards)} cards` },
  ];
}

// ---------------------------------------------------------------- the names over them

const LS = 2;
const MONO = `600 ${11 * LS}px Inter, -apple-system, "Helvetica Neue", sans-serif`;
const SANS = `400 ${11.5 * LS}px Inter, -apple-system, "Helvetica Neue", sans-serif`;

/** A name's sheet: one canvas and one texture for as long as the party is up (rewritten, never remade). */
function label(root) {
  const [cv, g] = canvas2d(LABEL_W * LS, LABEL_H * LS);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
  sprite.renderOrder = 993; sprite.center.set(0.5, 0); sprite.frustumCulled = false; sprite.visible = false;
  root.add(sprite);
  return { sprite, cv, g, tex, w: 0, h: LABEL_H, title: null, sub: null, o: 0, a: 0, rect: [0, 0, 0, 0], at: new THREE.Vector3(), dist: 0 };
}

/** A name (mono caps, in their colour) and under it a line (or none). No box behind them. */
function paint(L, title, sub, ink) {
  if (L.title === title && L.sub === sub) return;
  L.title = title; L.sub = sub;
  const g = L.g;
  g.clearRect(0, 0, L.cv.width, L.cv.height);
  g.textAlign = 'center'; g.textBaseline = 'top';
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 10 * LS; g.shadowOffsetY = LS;
  const c = ink || [233, 237, 244], k = (i) => Math.round(lerp(c[i], 255, 0.35));
  g.font = MONO; g.fillStyle = `rgb(${k(0)},${k(1)},${k(2)})`;
  const tw = g.measureText(title).width / LS;
  g.fillText(title, (LABEL_W / 2) * LS, 3 * LS);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  let sw = 0;
  if (sub) { g.font = SANS; g.fillStyle = 'rgba(233,237,244,.78)'; sw = g.measureText(sub).width / LS; g.fillText(sub, (LABEL_W / 2) * LS, 18 * LS); }
  L.tex.needsUpdate = true;
  L.w = Math.min(LABEL_W, Math.ceil(Math.max(tw, sw) + 12));        // (what of the sheet has words on it)
  L.h = sub ? LABEL_H : 20;
}

// ---------------------------------------------------------------- the party

export class SkyParty {
  /** `fl`: the flight's layer (flight.js `Flight`): its root, its message band, its passage canvas, its input. */
  constructor(fl) {
    this.fl = fl;
    this.on = false;
    this.players = new Map();
    this.me = { id: '', name: '', ink: INKS[0], world: null, me: true };
    this.w = '';                          // whose sky this one flies in (their id)
    this.swap = false;                    // the sky has changed: the shot puts its look on at its next frame
    this.sendT = 0;
    this.k3 = null;
    this.timers = new Set();
    this.portal = import('./portal.js').catch((err) => { console.warn('[slashed] no rifts:', err); return null; });
  }

  later(sec, fn) {
    const t = setTimeout(() => { this.timers.delete(t); if (this.on) fn(); }, sec * 1000);
    this.timers.add(t);
  }

  // ---- open, join, close

  /**
   * In the sky with the party (together.js; none yet: one starts here). `join`: an old sky link's room, joined as the
   * party it now belongs to.
   */
  open(join = null) {
    const T = party();
    if (!T) return;
    if (join) T.join(join, { prefixes: [OLD_PREFIX.sky, PREFIX], w: 'sky' });
    else if (!T.on) T.start('sky');
    if (this.on) return;
    this.on = true;
    this.T = T;
    this.me.id = T.id;
    this.w = this.me.id; this.swap = true;
    this.fl.el.classList.add('party');
    T.world('sky', {
      hear: (m, from) => this.heard(m, from),
      change: () => this.sync(),
      said: (p, text) => this.said(p, text),
      near: (p) => this.near(p),
    });
    this.sync();
    this.idleT = 14 + Math.random() * 10;
  }

  /** The plane is down (or the party is over): the layer goes. The party goes on wherever everyone else is. */
  close() {
    if (!this.on) return;
    this.on = false;
    if (this.pass) { this.pass.stop(); this.pass = null; }
    this.going = false;
    if (this.fl.passing && this.fl.passing.rift) { this.fl.passing = null; this.fl.el.classList.remove('passing'); }
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    // Back to your own sky before anything else is drawn.
    if (this.w !== this.me.id && this.ctx) { this.w = this.me.id; this.applySky(this.ctx.S, this.ctx.F, this.ctx.K); }
    this.w = this.me.id;
    this.players.clear();
    if (this.k3) { this.hide3d(); if (this.k3.blips) for (const b of this.k3.blips) b.on = false; }
    this.fl.el.classList.remove('party');
  }

  /** The flight is starting again (a fresh map): your own sky. */
  reset() { this.w = this.me.id; this.swap = true; }

  /** Invite: the party's (the link lands in the sky). */
  invite() { if (this.T) this.T.invite(); }

  // ---- who is here: the party's people in the sky

  /** The party has changed: whoever is in the sky now flies here; whoever has left it fades out. */
  sync() {
    const T = this.T;
    if (!this.on || !T) return;
    if (!T.on) { this.close(); return; }
    const me = T.person(T.id);
    if (me) { this.me.ink = INKS[me.ink]; this.me.name = me.name; this.me.world = me.yr; }
    const here = new Set();
    for (const q of T.here('sky')) {
      if (q.id === T.id || !T.sees(q.id)) continue;            // (who you see: the Party page)
      here.add(q.id);
      let p = this.players.get(q.id);
      if (p && p.gone) { this.players.delete(q.id); p = null; }
      if (!p) {
        if (this.players.size >= MAX) continue;
        p = this.player({ id: q.id, name: q.name, ink: INKS[q.ink], bot: q.bot, world: q.yr });
        if (q.bot) {
          // (their laps: high over the rings, round the middle of the map, one wider and lower than the next)
          const k = hash(q.id) % 3;
          p.lap = { a: (hash(q.id + 'a') % 628) / 100, r: [54, 40, 47][k], y: [31, 37, 34][k], k: k * 1.7, v: [7.2, 6.6, 6.9][k] };
          if (T.drives('sky')) this.later(1.2 + Math.random(), () => { if (!p.gone) T.botSay(p.id, pick(SKY.hello)); });
        }
        this.players.set(q.id, p);
      } else { p.name = q.name; p.ink = INKS[q.ink]; p.world = q.yr; }
    }
    for (const p of this.players.values()) if (!here.has(p.id)) this.remove(p.id);
  }

  /** Someone said something: now and then, one of the bots up here has something to say back. */
  said(p, text) {
    const T = this.T;
    if (!this.on || !T || p.bot || !T.drives('sky') || !text) return;
    const bots = [];
    for (const q of this.players.values()) if (q.bot && !q.gone) bots.push(q);
    if (bots.length && Math.random() < 0.7) { const b = pick(bots); this.later(1 + Math.random() * 1.8, () => { if (!b.gone) T.botSay(b.id, pick(SKY.reply)); }); }
  }

  /**
   * Taken to someone (together.js `toPerson`, or their name tapped in the air): through to their sky if they fly in
   * their own, then a glide in, eased, to just behind and over their shoulder (`glideStep`).
   */
  near(q) {
    const p = q && this.players.get(q.id);
    if (!this.on || !p || p.gone) return;
    if (p.w && p.w !== this.w && p.w === p.id) this.through(p);
    this.glide = { id: p.id, t: 0, from: null, psi: 0, th: 0, wait: 6 };
  }

  /** Whose name is under (x, y) on the screen (CSS px), if one is up there to tap. */
  tagAt(x, y) {
    if (!this.on || !this.k3) return null;
    for (const fl of this.k3.flyers) {
      const L = fl.label, r = L.rect;
      if (fl.p && !fl.p.gone && L.o > 0.3 && x >= r[0] - 10 && x <= r[2] + 10 && y >= r[1] - 10 && y <= r[3] + 10) return fl.p;
    }
    return null;
  }

  /** A `near` on its way: once they are in this sky, the plane is eased in behind them (and steered as they fly). */
  glideStep(F, dt, out) {
    const g = this.glide;
    if (!g) return;
    const p = this.players.get(g.id);
    g.wait -= dt;
    if (!p || p.gone || (g.wait < 0 && !g.from)) { this.glide = null; return; }
    if (out || this.going || this.fl.passing || !p.show.ok || p.w !== this.w) return;
    if (!g.from) { g.from = F.p.clone(); g.psi = F.psi; g.th = F.th; g.dur = clamp(0.55 + F.p.distanceTo(p.show.p) / 160, 0.6, 1.2); }
    g.t = Math.min(1, g.t + dt / g.dur);
    const e = g.t * g.t * g.t * (g.t * (g.t * 6 - 15) + 10);
    const S2 = p.show, fw = FW(S2.psi, 0, v1);
    v2.copy(S2.p).add(p.dodge).addScaledVector(fw, -8.5);
    v2.y += 3.2;
    if (F.ground) v2.y = Math.max(v2.y, F.ground(v2.x, v2.z) + 3);
    F.p.lerpVectors(g.from, v2, e);
    F.psi = g.psi + wrap(S2.psi - g.psi) * e;
    F.th = lerp(g.th, S2.th * 0.5, e);
    if (g.t >= 1) { F.speed = Math.max(F.speed, p.at.s || F.speed); this.glide = null; }
  }

  /** Someone in the air, as this device keeps them. */
  player(o) {
    return {
      ...o, w: null, gone: false, u: 0, told: false, slot: -1,
      at: { p: new THREE.Vector3(), psi: 0, th: 0, ph: 0, s: 0, t: 0, ok: false },
      show: { p: new THREE.Vector3(), psi: 0, th: 0, ph: 0, ok: false }, dodge: new THREE.Vector3(),
      rift: { z: null },
    };
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p || p.gone) return;
    p.gone = true;                                     // (it fades out, then goes: step)
    // In their sky as they go: home, the way you came.
    if (this.w === id && !this.through(null)) { this.w = this.me.id; this.swap = true; }
  }

  humans() { let n = 0; for (const p of this.players.values()) if (!p.bot && !p.gone) n++; return n; }

  /** Where someone in the sky is (and in whose sky), eight times a second. */
  heard(m, from) {
    if (!this.on || !m || typeof m !== 'object' || m.t !== 'at') return;
    const p = this.players.get(String(from || ''));
    if (!p || p.bot || p.gone || !Array.isArray(m.p) || !Array.isArray(m.a)) return;
    const A = p.at;
    A.p.set(finite(m.p[0], -400, 400), finite(m.p[1], -50, 200), finite(m.p[2], -400, 400));
    A.psi = finite(m.a[0], -10, 10); A.th = finite(m.a[1], -2, 2); A.ph = finite(m.a[2], -3, 3); A.s = finite(m.s, 0, 40);
    A.t = performance.now(); A.ok = true;
    p.w = typeof m.w === 'string' ? m.w.slice(0, 48) : '';
  }

  /** A bot's lap: high over the rings, round the middle of the map, easing off while someone is close behind. */
  botFly(p, dt, F) {
    const L = p.lap, S = p.show;
    let v = L.v;
    if (this.going) v = L.v * 1.6;                     // (someone through its rift: it draws ahead, clear of them)
    else if (S.ok) {
      // Close behind it, it eases off until its rift is reached (come on in); past that, it keeps ahead of you.
      v2.subVectors(F.p, S.p);
      const d = v2.length(), behind = v2.dot(FW(S.psi, S.th, v1)) < 0;
      if (behind && d < 30) v = d > WAKE - 1 && this.w !== p.id ? L.v * 0.62 : Math.max(L.v, F.speed * 1.12);
    }
    const at = (a, out) => { const r = L.r + 6 * Math.sin(2 * a + L.k); return out.set(Math.sin(a) * r, L.y + 3 * Math.sin(3 * a + L.k * 2), -Math.cos(a) * r); };
    L.a += (dt * v) / Math.max(20, L.r + 6 * Math.sin(2 * L.a + L.k));
    at(L.a, S.p); at(L.a + 0.02, v3);
    v3.sub(S.p).normalize();
    const psi = Math.atan2(-v3.x, -v3.z), th = Math.asin(clamp(v3.y, -1, 1));
    const turn = S.ok ? wrap(psi - S.psi) / Math.max(1e-3, dt) : 0;
    S.ph = lerp(S.ph, clamp(-turn * 0.9, -0.6, 0.6), damp(3, dt));          // (banked into its turn)
    S.psi = psi; S.th = th; S.ok = true;
    p.w = this.w;                                      // (bots go wherever you go)
  }

  // ---- in the air (each frame, from the shot: flight.js)

  /** One lined up on an open rift is drawn through its middle, as a portal does: { psi, th, w } or null. */
  pullOf(F) {
    if (!this.k3 || this.going) return null;
    // (Not the player's own line, flight.js F.mine: none draws it in, and one it would meet steers it off to the side
    // it is already on, as a portal does.)
    const mine = F.mine !== false;
    let best = null, bw = 0;
    for (let j = 0; j <= this.k3.rifts.length; j++) {
      const R = j < this.k3.rifts.length ? this.k3.rifts[j] : this.k3.homeRift;
      if (!R || R.open < 0.6 || !R.mesh.visible) continue;
      const l = v1.copy(F.p).applyMatrix4(R.inv), d = v2.copy(F.fw).transformDirection(R.inv);
      if (l.z * d.z >= 0 || Math.abs(l.z) > 24 || Math.abs(d.z) < 0.25) continue;
      const s = -l.z / d.z, cx = l.x + d.x * s, cy = l.y + d.y * s;
      const m = Math.max(Math.abs((cx - SHEAR * cy) / 1.6), Math.abs(cy / 4.8));   // (portal.js RIFT: half its width, half its height)
      const w = mine ? smooth(22, 6, Math.abs(l.z)) * smooth(2.4, 1.1, m) * 0.85 : smooth(26, 10, Math.abs(l.z)) * smooth(3.2, 2.3, m);
      if (w > bw) { bw = w; best = R; best.lz = l.z; best.side = Math.sign(cx - SHEAR * cy) || 1; }
    }
    if (!best) return null;
    const out = this.k3.pull, e = best.mesh.matrix.elements;
    if (!mine) {
      // (for a point well out beside it, a little past it, at the height the plane is flying)
      v1.copy(best.c).addScaledVector(v2.set(e[0], e[1], e[2]).normalize(), best.side * 6).addScaledVector(v2.set(e[8], e[9], e[10]), -Math.sign(best.lz) * 3);
      const dx = v1.x - F.p.x, dz = v1.z - F.p.z;
      out.psi = Math.atan2(-dx, -dz); out.th = F.th; out.w = bw;
      return out;
    }
    // (for a point a little past the middle of it, along its own way through, so it is flown straight through)
    v1.copy(best.c).addScaledVector(v2.set(e[8], e[9], e[10]), -Math.sign(best.lz) * 6);
    const dx = v1.x - F.p.x, dy = v1.y - F.p.y, dz = v1.z - F.p.z;
    out.psi = Math.atan2(-dx, -dz); out.th = Math.atan2(dy, Math.hypot(dx, dz)); out.w = bw;
    return out;
  }

  make3d(S, K) {
    const root = new THREE.Group();
    root.name = 'skyparty';
    // The slash each of them flies as: a bar leaning right and forward, so it reads as "/" from behind and from the
    // side alike (and, with its lean into the way it goes, as going).
    const blade = new THREE.BoxGeometry(0.4, 2.1, 0.4);
    const bp = blade.attributes.position;
    for (let j = 0; j < bp.count; j++) { const y = bp.getY(j); bp.setX(j, bp.getX(j) + SHEAR * y); bp.setZ(j, bp.getZ(j) - 0.32 * y); }
    blade.computeVertexNormals(); blade.computeBoundingSphere();
    const edges = new THREE.EdgesGeometry(blade, 20);
    const dot = dotTexture(64);
    const flyers = [];
    for (let i = 0; i < MAX; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const mat = K.std({ color: 0x23272e, roughness: 0.35, metalness: 0.5, emissive: 0xffffff, emissiveIntensity: 1.15, transparent: true, opacity: 0 });
      const m = new THREE.Mesh(blade, mat);
      const edge = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, toneMapped: false });
      const e = new THREE.LineSegments(edges, edge);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      glow.scale.setScalar(3.6);
      g.add(m, e, glow);
      root.add(g);
      flyers.push({ g, mat, edge, glow, label: label(root), p: null });
    }
    const home = label(root);
    const smoke = new Smoke(root, MAX, { reduced: S.reduced });
    K.root.add(root);
    const k3 = { root, flyers, home, smoke, rifts: [], homeRift: null, pull: { psi: 0, th: 0, w: 0 }, todo: [], placed: [], msg: [0, 0, 0, 0], warm: 0, slots: new Array(MAX).fill(null), freed: new Array(MAX).fill(-1e9) };
    // Everything it can show goes to the GPU once it is compiled: one frame drawn with all of it there at nothing
    // (step), so a flyer, a name or a rift is never made the first time it shows.
    const ready = () => S.renderer.compileAsync(S.scene, S.camera).catch(() => {}).then(() => { if (this.k3 === k3) k3.warm = 1; });
    // The rifts (portal.js; three.js's part of it comes when the first is made).
    this.portal.then(async (P) => {
      if (!P || this.k3 !== k3) return;
      try {
        for (let i = 0; i < MAX; i++) k3.rifts.push(await P.makeRift(root));
        k3.homeRift = await P.makeRift(root);
      } catch (err) { console.warn('[slashed] no rifts:', err); }
      ready();
    });
    ready();
    return k3;
  }

  hide3d() {
    const k3 = this.k3;
    for (const f of k3.flyers) { f.g.visible = false; f.p = null; f.label.sprite.visible = false; f.label.o = 0; }
    k3.home.sprite.visible = false; k3.home.o = 0;
    for (const R of k3.rifts) { R.open = 0; R.step(0); }
    if (k3.homeRift) { k3.homeRift.open = 0; k3.homeRift.step(0); }
    k3.smoke.clear();
    k3.slots.fill(null); k3.freed.fill(-1e9);
    k3.root.visible = false;
  }

  /**
   * Each frame, after the crew and the portals (their words are where they are now): where everyone is, their names,
   * their rifts and the way home, and where you are, for the others.
   */
  step(S, F, K, dt) {
    if (!this.on) return;
    if (!this.ctx) this.ctx = { S, F, K };
    else { this.ctx.S = S; this.ctx.F = F; this.ctx.K = K; }
    const k3 = this.k3 || (this.k3 = this.make3d(S, K));
    k3.root.visible = true;
    const t = S.time, now = performance.now(), H = F.hud, fog = S.scene.fog ? S.scene.fog.density : null;
    if (this.swap) this.applySky(S, F, K);
    const out = !!(H.passing && H.passing());
    // A ring race on (race.js, F.race): whoever races is its to draw, name and place on the compass, and where they
    // are goes through it, so here they stand down (else each would fly twice) and so do your own positions while
    // you race. Whoever watches it, or has left it, is the party's here as before.
    const R = F.race && F.race.byId ? F.race : null;

    // ---- where you are, for the others in the sky (only while there is someone real to see it)
    this.sendT -= dt;
    if (this.sendT <= 0 && this.humans() && !(R && R.my)) {
      this.sendT = BEAT;
      const M = this.atMsg || (this.atMsg = { t: 'at', w: '', p: [0, 0, 0], a: [0, 0, 0], s: 0 });
      M.w = this.w; M.p[0] = r2(F.p.x); M.p[1] = r2(F.p.y); M.p[2] = r2(F.p.z); M.a[0] = r2(F.psi); M.a[1] = r2(F.th); M.a[2] = r2(F.ph); M.s = r2(F.speed);
      this.T.send('sky', M);
    }
    // ---- now and then, one of the bots says something (from whichever device runs the sky)
    this.idleT -= dt;
    if (this.idleT <= 0) {
      this.idleT = 28 + Math.random() * 30;
      if (this.T.drives('sky')) { let b = null; for (const p of this.players.values()) if (p.bot && !p.gone && (!b || Math.random() < 0.5)) b = p; if (b) this.T.botSay(b.id, pick(SKY.idle)); }
    }

    // ---- everyone else in this sky: eased after where they last said they were (and a little ahead of it)
    const G = K.ghosts;
    for (const p of this.players.values()) {
      if (p.bot) { if (!p.gone) this.botFly(p, dt, F); }
      else if (p.at.ok) {
        const A = p.at, S2 = p.show, ahead = Math.min(0.4, (now - A.t) / 1000);
        v1.copy(A.p).addScaledVector(FW(A.psi, A.th, v2), A.s * ahead);
        if (!S2.ok) { S2.p.copy(v1); S2.psi = A.psi; S2.th = A.th; S2.ph = A.ph; S2.ok = true; }
        else {
          const k = damp(9, dt);
          S2.p.lerp(v1, k); S2.psi += wrap(A.psi - S2.psi) * k; S2.th = lerp(S2.th, A.th, k); S2.ph = lerp(S2.ph, A.ph, k);
        }
      }
      // (never through your plane, nor through one of the crew: whoever it is gives way, softly)
      if (p.show.ok) {
        v3.set(0, 0, 0);
        shove(p.show.p, F.p, 7);
        if (G && G.list) for (const C of G.list) if (C.on && C.u > 0.05) shove(p.show.p, C.g.position, 4);
        p.dodge.lerp(v3, damp(6, dt));
      }
      const racer = R && R.byId.get(p.id), racing = !!(racer && !racer.spect && !racer.gone);
      const here = !p.gone && !racing && p.show.ok && p.w === this.w;
      const was = p.u;
      p.u = racing ? 0 : clamp(p.u + (here ? dt / 0.6 : -dt / 0.5));          // (gone at once into a race: never two)
      // (in a breath of sparks, not out of nowhere)
      if (was === 0 && p.u > 0) for (let k = 0; k < 16; k++) K.fire.spark(p.show.p.x, p.show.p.y, p.show.p.z, (Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 2, (Math.random() - 0.5) * 2.4, 0.7 + Math.random() * 0.5, 0.16);
    }
    this.glideStep(F, dt, out);
    // ---- the flyers: a slot each for whoever shows, kept while they do (their smoke and their rift are the slot's)
    const slots = k3.slots, freed = k3.freed;
    for (let j = 0; j < MAX; j++) { const q = slots[j]; if (q && (this.players.get(q.id) !== q || q.u === 0)) { slots[j] = null; freed[j] = t; q.slot = -1; } }
    for (const p of this.players.values()) {
      if (p.slot >= 0 || p.u === 0) continue;
      let best = -1;
      for (let j = 0; j < MAX; j++) if (!slots[j] && (best < 0 || freed[j] < freed[best])) best = j;
      if (best < 0) { p.u = 0; continue; }
      if (t - freed[best] < 2.4) k3.smoke.reset(best);                 // (what the last one in it left has to go)
      slots[best] = p; p.slot = best;
    }
    for (const p of this.players.values()) if (p.gone && p.u === 0) this.players.delete(p.id);
    const W_ = S.w_ || innerWidth, H_ = S.h_ || innerHeight, f = H_ / 2 / Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2);
    const todo = k3.todo;
    todo.length = 0;
    for (let j = 0; j < MAX; j++) this.fly(k3, k3.flyers[j], j, slots[j], S, F, H, t, fog, out, dt);
    // ---- on the flight's compass: a point in their ink for each of them (flight.js hud.blips; written in place)
    const B = k3.blips || (k3.blips = Array.from({ length: MAX }, () => ({ x: 0, z: 0, css: '', on: false })));
    if (H.blips !== B) H.blips = B;
    for (let j = 0; j < MAX; j++) {
      const p = slots[j], b = B[j];
      b.on = !!(p && p.u > 0.3 && p.show.ok);
      if (!b.on) continue;
      b.x = p.show.p.x; b.z = p.show.p.z;
      if (p.css == null || p.cssOf !== p.ink) { p.cssOf = p.ink; p.css = `rgb(${p.ink[0]}, ${p.ink[1]}, ${p.ink[2]})`; }
      b.css = p.css;
    }

    // ---- the way home, while in somebody else's sky
    const HR = k3.homeRift, L = k3.home;
    if (HR) {
      const away = this.w !== this.me.id && !this.going;
      HR.open = clamp(HR.open + (away ? dt / 0.9 : -dt / 0.45));
      HR.step(t, fog);
      if (HR.open > 0) {
        const l = v3.copy(F.p).applyMatrix4(HR.inv);
        if (this.homeZ != null && HR.open > 0.6 && !out && F.mine !== false && Math.sign(l.z) !== Math.sign(this.homeZ) && Math.abs(l.z) < 3 && HR.inside(l)) this.through(null);
        this.homeZ = l.z || 1e-6;
        paint(L, 'YOUR SKY', 'Fly through to go home', this.me.ink);
        L.at.copy(HR.c); L.at.y += 4.9;
        L.a = HR.open * smooth(170, 110, S.camera.position.distanceTo(L.at));
        todo.push(L);
      } else this.homeZ = null;
    }

    // ---- the names: nearest first, each clear of the frame's edges, the plane, every word already up; else it fades
    const plane = G && G.planeRect, PT = K.portals;
    const msg = H.busy && H.busy() ? k3.msg : null;
    if (msg) { msg[0] = 0; msg[1] = H_ * 0.23 - 6; msg[2] = W_; msg[3] = H_ * 0.23 + 46; }
    for (const q of todo) q.dist = S.camera.position.distanceTo(q.at);
    todo.sort(byDist);
    const placed = k3.placed;
    placed.length = 0;
    for (const q of todo) { this.place(q, S, f, W_, H_, plane, msg, G, PT, placed, out, dt); if (q.o > 0.02) placed.push(q); }
    for (const fl of k3.flyers) if (!todo.includes(fl.label)) { fl.label.o = 0; fl.label.sprite.visible = false; }
    if (!todo.includes(L)) { L.o = 0; L.sprite.visible = false; }
    k3.smoke.step(t);

    // ---- once, everything it can show drawn at nothing (its buffers and pictures go to the GPU now, not mid-flight)
    if (k3.warm > 0) {
      k3.warm--;
      for (const fl of k3.flyers) if (!fl.g.visible) {
        fl.g.visible = true; fl.mat.opacity = 0; fl.edge.opacity = 0; fl.glow.material.opacity = 0;
        fl.label.sprite.visible = true; fl.label.sprite.material.opacity = 0;
      }
      if (!L.sprite.visible) { L.sprite.visible = true; L.sprite.material.opacity = 0; }
      for (const R of k3.rifts) if (!R.mesh.visible) R.warm();
      if (HR && !HR.mesh.visible) HR.warm();
    }
  }

  /** One flyer this frame: `p` in slot `i` (null: the slot is empty), its smoke, its rift, its name to place. */
  fly(k3, fl, i, p, S, F, H, t, fog, out, dt) {
    const R = k3.rifts[i] || null;
    if (fl.p !== p) {
      fl.p = p;
      if (p) {
        fl.mat.emissive.setRGB(p.ink[0] / 255, p.ink[1] / 255, p.ink[2] / 255, THREE.SRGBColorSpace);
        fl.glow.material.color.copy(fl.mat.emissive);
        fl.edge.color.copy(fl.mat.emissive).lerp(WHITE, 0.55);
        fl.label.title = null;
        p.rift.z = null;
      }
      if (R) R.open = 0;
    }
    if (!p) {
      fl.g.visible = false;
      k3.smoke.stop(i);
      if (R) { R.open = 0; R.step(t, fog); }
      return;
    }
    const S2 = p.show, u = smooth(0, 1, p.u);
    fl.g.visible = u > 0.002;
    fl.g.position.copy(S2.p).add(p.dodge);
    fl.g.rotation.set(S2.th, S2.psi, S2.ph + 0.1 * Math.sin(t * 1.3 + i), 'YXZ');
    fl.g.scale.setScalar(lerp(0.2, 1, u));
    fl.mat.opacity = u; fl.edge.opacity = 0.8 * u; fl.glow.material.opacity = 0.42 * u * (0.85 + 0.15 * Math.sin(t * 3 + i));
    const fw = FW(S2.psi, S2.th, v1);
    v2.copy(fl.g.position).addScaledVector(fw, -0.55);
    if (u > 0.5) k3.smoke.puff(i, v2.x, v2.y, v2.z, 0.5); else k3.smoke.stop(i);

    // Their rift, in their wake: open while you are close behind them and going their way (not in their sky already).
    if (R) {
      v2.copy(fl.g.position).addScaledVector(fw, -WAKE);
      if (F.ground) v2.y = Math.max(v2.y, F.ground(v2.x, v2.z) + 5);
      v3.subVectors(F.p, fl.g.position);
      const behind = v3.dot(fw) < -1.5, near = v3.lengthSq() < NEAR * NEAR, along = F.fw.dot(fw) > 0.3;
      const want = u > 0.95 && behind && near && along && this.w !== p.id && !this.going && !out && !this.glide;
      R.open = clamp(R.open + (want ? dt / 0.7 : -dt / 0.45));
      R.set(v2, fw, p.ink);
      R.step(t, fog);
      const l = v3.copy(F.p).applyMatrix4(R.inv);
      if (p.rift.z != null && R.open > 0.6 && !out && F.mine !== false && Math.sign(l.z) !== Math.sign(p.rift.z) && Math.abs(l.z) < 3 && R.inside(l)) this.through(p);
      p.rift.z = l.z || 1e-6;
      // (where it leads, said once each time it opens: to the player, flying their own line. Only that line goes
      // through one; any other is steered clear of it. See pullOf.)
      if (R.open > 0.6 && !p.told && !out && F.mine !== false && !(H.busy && H.busy())) { p.told = true; H.say(`Through to ${first(p.name)}’s sky`, 1.8); }
      if (R.open === 0) p.told = false;
    }

    // The name over them (and, while their rift is open, the way in).
    const L = fl.label;
    paint(L, p.name, R && R.open > 0.5 ? 'Fly through behind them' : null, p.ink);
    L.at.copy(fl.g.position); L.at.y += 1.55 * fl.g.scale.y;
    L.a = u * smooth(150, 100, S.camera.position.distanceTo(L.at));
    k3.todo.push(L);
  }

  /** A name on screen: a steady size, clear of the frame's edges, of the plane, of every word already up; else it fades. */
  place(L, S, f, W_, H_, plane, msg, G, PT, placed, out, dt) {
    v1.copy(L.at).project(S.camera);
    const behind = v1.z > 1, sx = (v1.x * 0.5 + 0.5) * W_, sy = (-v1.y * 0.5 + 0.5) * H_;
    const per = L.dist / f;
    const r = L.rect;
    r[0] = sx - L.w / 2; r[2] = sx + L.w / 2; r[3] = sy - 2; r[1] = sy - L.h;
    const Hd = this.fl.hud, band = Hd && Hd.band ? Hd.band() : null;   // (flight.js: the HUD along the top, on screen)
    let room = behind || out ? 0 : Math.min(roomFor(r, W_, H_), underBand(r, band)) * L.a;
    if (room > 0) {
      if (plane) room *= smooth(0.2, 1, apart(r, plane, 14, 9));
      if (msg) room *= smooth(0.2, 1, apart(r, msg, 24, 10));
      if (PT) for (const w of PT.words) room *= smooth(0.1, 1, apart(r, w.r, 24, 10));
      if (G && G.words) for (const w of G.words) room *= smooth(0.1, 1, apart(r, w.r, 24, 10));
      if (G && G.list) for (const C of G.list) if (C.rFig && C.u > 0.05) room *= smooth(0.1, 1, apart(r, C.rFig, 14, 9));
      for (const o of placed) room *= smooth(0.1, 1, apart(r, o.rect, 24, 10));
    }
    L.o = lerp(L.o, room, damp(room > L.o ? 5 : 9, dt));
    const sp = L.sprite;
    sp.material.opacity = L.o;
    sp.visible = L.o > 0.003;
    sp.scale.set(LABEL_W * per, LABEL_H * per, 1);
    sp.position.copy(L.at);
    sp.position.y -= (LABEL_H - L.h) * per;                             // (a name alone sits where a name and line would)
  }

  /** Through a rift: into `p`'s sky (null: back to your own), with portal.js's passage over the screen. */
  through(p) {
    const fl = this.fl;
    if (this.going || fl.passing || fl.bailing || !fl.on || !this.k3 || !this.k3.rifts.length) return false;
    this.going = true;
    this.portal.then((P) => {
      if (!P || !this.on || !fl.on || fl.passing || fl.bailing) { this.going = false; if (!p) { this.w = this.me.id; this.swap = true; } return; }
      const owner = p ? p.id : this.me.id, ink = p ? p.ink : this.me.ink;
      fl.passing = { rift: true };
      const I = fl.input;
      I.fire = false; I.burst = 0; I.boost = false;
      fl.keys.clear(); fl.steer = null; fl.$.stick.classList.remove('on');
      fl.mix();
      if (fl.chatClose) { const c = fl.chatClose; fl.chatClose = null; c(); }
      if (fl.$.msg) fl.$.msg.classList.remove('on');
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      fl.el.classList.add('passing');
      fl.hud.sound('enter');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const pass = (this.pass = P.riftPassage(fl.$.pass, { ink, reduced, onCovered: () => { if (this.pass === pass) { this.w = owner; this.swap = true; } } }));
      pass.done = () => {
        if (this.pass !== pass) return;
        this.pass = null; this.going = false;
        if (fl.passing && fl.passing.rift) { fl.passing = null; fl.el.classList.remove('passing'); fl.mix(); }
        const who = p ? this.players.get(p.id) : null;
        fl.hud.say(p ? `${first(p.name)}’s sky` : 'Your sky', 2.4);
        if (who && who.bot && !who.gone && this.T && this.T.drives('sky')) this.later(1.4, () => this.T.botSay(who.id, pick(SKY.in)));
      };
    });
    return true;
  }

  /** The sky this one is in now, put on: whose figures stand in the frames, their colour in the rings and the haze. */
  applySky(S, F, K) {
    this.swap = false;
    const home = this.w === this.me.id, owner = home ? this.me : this.players.get(this.w);
    if (!owner) { this.w = this.me.id; this.applySky(S, F, K); return; }
    if (!this.base) {
      this.base = {
        hor: K.sky.material.uniforms.uHor.value.clone(), fog: S.scene.fog.color.clone(),
        ring: new THREE.Color(0xe3e9f6), fine: K.rings.mesh.fine ? K.rings.mesh.fine.color.clone() : null,
      };
    }
    const B = this.base, ink = new THREE.Color().setRGB(owner.ink[0] / 255, owner.ink[1] / 255, owner.ink[2] / 255, THREE.SRGBColorSpace);
    setPortals(K.portals, home ? F.homeDests || [] : figures(owner), F);
    K.sky.material.uniforms.uHor.value.copy(B.hor).lerp(ink, home ? 0 : 0.035);
    S.scene.fog.color.copy(B.fog).lerp(ink, home ? 0 : 0.035);
    for (const R of K.rings) if (!R.lit) R.ec.copy(B.ring).lerp(ink, home ? 0 : 0.5);
    if (B.fine) K.rings.mesh.fine.color.copy(B.fine).lerp(ink, home ? 0 : 0.45);
    // A rift home, where you came in: behind you, facing the way you came.
    const k3 = this.k3;
    if (k3 && k3.homeRift && !home) {
      v1.copy(F.p).addScaledVector(F.fw, -14);
      if (F.ground) v1.y = Math.max(v1.y, F.ground(v1.x, v1.z) + 6);
      k3.homeRift.set(v1, F.fw, this.me.ink);
      this.homeZ = null;
    }
    for (const p of this.players.values()) p.rift.z = null;
  }
}
