// Slashed — a party in the sky: flying with other people in Spatial, and into their years.
//
// Party, in the flight's top row, opens a room (room.js, as a party or a shared ride does, with names of its own); once
// it is open the control reads Invite and hands out a link to it: whoever opens the link takes off into the same sky.
// Everyone flies their own plane; on everyone else's screen they are a slash, in a colour of their own (the six a party
// gives out), trailing a thin smoke, with their name over it. What is said rises in the corner, as at a party (Enter,
// or the bar at the foot, to talk). Until somebody comes, two bots (made-up people from crowd.js) fly with you; they
// leave the moment a real person comes.
//
// Everyone's sky is their year. Come up close behind someone and the slash tears open in the air in their wake, a rift
// (portal.js); through it, its passage plays over the screen (a cut of light that opens until the screen is all light,
// then closes again on the other side) and you are in their sky: their figures stand in the five frames round the map
// where your portals were (money moved, cards issued, how far their money went, hours inside, their type), their colour
// is in the rings and the haze, and a rift home stands where you came in. Only who is in the same sky is seen in it.
//
// What goes to the others: a name, a colour, where you are flying and in whose sky, what you say, and your year's four
// totals and its type (a made-up year, party.js `spoof`, as a party sends). Never a merchant, a vendor or a wire.
//
// Removable: this file, portal.js and skyparty.css, and the lines marked "sky party" in flight.js, portals.js, fly.js
// and flight.css.

import * as THREE from 'three';
import { clamp, lerp, damp, smooth, canvas2d, dotTexture } from './kit.js';
import { usdShort, num, esc } from './util.js';
import { TYPES, YEARS, getYear } from './data.js';
import { Room } from './room.js';
import { myName, spoof } from './party.js';
import { crowd } from './crowd.js';
import { Smoke } from './smoke.js';
import { setPortals, underBand } from './portals.js';

const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('../skyparty.css', import.meta.url).href;
document.head.appendChild(sheet);

const PREFIX = 'slashed-sky-', KEEP = 'slashed.sky';    // a room of its own kind (room.js)
const ME = 'slashed.me';                                 // { name, seed }: kept by party.js
const INKS = [[118, 176, 255], [244, 112, 210], [255, 186, 84], [86, 226, 168], [172, 140, 255], [255, 124, 96]];
const BEAT = 0.125;                                      // where you are, eight times a second
const SAY_MAX = 80;
const MAX = 5;                                           // others in one sky, at most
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
  bye: ['ok someone real is here, bye', 'gotta land', 'leaving you to it'],
};

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (_) { return d; } };
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
const tidy = (s, n = 18) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const tab = () => { try { let t = sessionStorage.getItem('slashed.tab'); if (!t) { t = Math.random().toString(36).slice(2, 6); sessionStorage.setItem('slashed.tab', t); } return t; } catch (_) { return 'x'; } };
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
const MONO = `500 ${10 * LS}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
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
  if ('letterSpacing' in g) g.letterSpacing = `${1.6 * LS}px`;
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
    this.room = null;
    this.players = new Map();
    const seed = (read(ME, null) || {}).seed || rand();
    this.seed = seed;
    const id = `${seed}:${tab()}`;
    this.me = { id, name: tidy(myName()) || 'Guest', ink: INKS[hash(id) % INKS.length], world: null, me: true };
    this.w = id;                          // whose sky this one flies in (their id)
    this.swap = false;                    // the sky has changed: the shot puts its look on at its next frame
    this.sendT = 0;
    this.k3 = null;
    this.timers = new Set();
    this.portal = import('./portal.js').catch((err) => { console.warn('[slashed] no rifts:', err); return null; });
    this.build();
  }

  // ---- the layer: what is said, and the bar to say it

  build() {
    const L = this.fl.el;
    const feed = (this.feed = document.createElement('div'));
    feed.className = 'pt-feed sk-feed';
    feed.setAttribute('aria-live', 'polite');
    const bar = (this.bar = document.createElement('form'));
    bar.className = 'pt-bar sk-bar';
    bar.autocomplete = 'off'; bar.noValidate = true;
    const touch = matchMedia('(pointer: coarse)').matches;
    bar.innerHTML = `<input class="pt-say" type="text" maxlength="${SAY_MAX}" placeholder="${touch ? 'Say something' : 'Enter to say something'}" aria-label="Say something to the party" enterkeyhint="send" autocapitalize="sentences" autocorrect="on">`;
    L.append(feed, bar);
    this.say = bar.querySelector('input');
    // A hand on the bar is not a hand on the stick (nor a shot).
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'wheel', 'contextmenu']) bar.addEventListener(ev, (e) => e.stopPropagation());
    bar.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.say.value.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
      this.say.value = '';
      if (text) this.talk(text);
      this.say.blur();
    });
    this.say.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); this.say.blur(); } e.stopPropagation(); });
    // On a phone the bar rides up on the keyboard while it is typed in.
    const vv = window.visualViewport;
    const rise = () => {
      const typing = document.activeElement === this.say, kb = vv && typing ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0;
      L.style.setProperty('--kb', `${kb > 60 ? kb : 0}px`);
      L.classList.toggle('sk-typing', typing);
      if (typing) { this.fl.input.fire = false; this.fl.keys.clear(); this.fl.mix(); }
    };
    if (vv) { vv.addEventListener('resize', rise); vv.addEventListener('scroll', rise); }
    this.say.addEventListener('focus', () => requestAnimationFrame(rise));
    this.say.addEventListener('blur', () => setTimeout(rise, 0));
    // Enter, anywhere in the flight, to talk.
    addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !this.on || !this.fl.on || this.fl.passing || this.fl.bailing) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (this.fl.el.classList.contains('ag-talking')) return;
      e.preventDefault();
      this.say.focus();
    });
  }

  /** A line in the corner: `who` said it (null: the party itself says it). */
  line(text, who = null) {
    const el = document.createElement('p');
    if (!who) { el.className = 'sys'; el.textContent = text; }
    else {
      el.className = who.me ? 'you' : '';
      el.innerHTML = `<b${who.me ? '' : ` style="color: rgb(${who.ink.join(', ')})"`}>${esc(who.me ? 'You' : who.name)}</b>${esc(text)}`;
    }
    el.addEventListener('animationend', (e) => { if (e.animationName === 'pt-feed-out') el.remove(); });
    this.feed.appendChild(el);
    while (this.feed.childElementCount > 3) this.feed.firstElementChild.remove();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => el.remove(), 6500);
  }

  later(sec, fn) {
    const t = setTimeout(() => { this.timers.delete(t); if (this.on) fn(); }, sec * 1000);
    this.timers.add(t);
  }

  /** The control in the top row: Party, and once one is open, Invite (with how many fly with you). */
  drawBtn() {
    const b = this.fl.$.party;
    if (!b) return;
    let n = 0;
    for (const p of this.players.values()) if (!p.gone) n++;
    b.classList.toggle('on', this.on);
    const s = b.querySelector('span'), word = this.on ? 'Invite' : 'Party';
    if (s.textContent !== word) s.textContent = word;
    const c = b.querySelector('b'), cn = this.on && n ? String(n) : '';
    if (c && c.textContent !== cn) c.textContent = cn;
    b.setAttribute('aria-label', this.on ? `Invite someone into this sky (${n} flying with you)` : 'Party: fly with other people');
  }

  // ---- open, join, close

  /** Open a party in this sky (or, with `join`, get into somebody else's). */
  async open(join = null) {
    if (this.on) return;
    this.on = true;
    this.me.name = tidy(myName()) || 'Guest';
    this.me.world = this.worldOf(this.seed);
    this.w = this.me.id; this.swap = true;
    this.fl.el.classList.add('party');
    this.drawBtn();
    const room = (this.room = new Room({
      message: (m, from) => this.heard(m, from),
      joined: (id, hello) => this.joined(id, hello),
      left: (id) => this.gone(id),
      lost: () => this.lost(),
    }, { prefix: PREFIX, keep: KEEP }));
    if (join) {
      this.line('Getting into the party…');
      try {
        await room.join(join, { player: this.pack(this.me) });
        if (!this.on || this.room !== room) return;
        this.line('In. Find them in the sky');
      } catch (_) {
        if (this.room === room) { room.close(); this.room = null; }
        if (!this.on) return;
        this.line('Nobody is flying there now. Here are some bots');
        this.botsIn();
      }
      return;
    }
    this.line('A party in your sky. Invite someone in');
    this.later(0.9, () => this.botsIn());
    try { this.name = await room.host(); }
    catch (_) { if (this.room === room) { room.close(); this.room = null; } this.offline = true; }
  }

  close() {
    if (!this.on) return;
    this.on = false;
    if (this.pass) { this.pass.stop(); this.pass = null; }
    this.going = false;
    if (this.fl.passing && this.fl.passing.rift) { this.fl.passing = null; this.fl.el.classList.remove('passing'); }
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    if (this.room) { this.room.close(); this.room = null; }
    // Back to your own sky before anything else is drawn.
    if (this.w !== this.me.id && this.ctx) { this.w = this.me.id; this.applySky(this.ctx.S, this.ctx.F, this.ctx.K); }
    this.w = this.me.id;
    this.players.clear();
    if (this.k3) this.hide3d();
    this.feed.textContent = '';
    this.say.value = ''; this.say.blur();
    this.fl.el.classList.remove('party', 'sk-typing');
    this.drawBtn();
  }

  /** The flight is starting again (a fresh map): your own sky. */
  reset() { this.w = this.me.id; this.swap = true; }

  /** Invite: the link to this sky (the share sheet on a phone, the clipboard on a computer). */
  async invite() {
    if (!this.on) return;
    if (!this.room || !this.room.isHost || !this.name) {
      this.line(this.offline ? 'Offline: only the bots can come' : this.room && !this.room.isHost ? 'Only whoever opened the party can invite' : 'Opening the room…');
      return;
    }
    const url = new URL('.', location.href);
    url.searchParams.set('view', 'space');
    if (this.fl.Y && this.fl.Y.year) url.searchParams.set('year', String(this.fl.Y.year));
    url.searchParams.set('sky', this.name);
    const link = url.toString();
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Fly with me on Slashed', url: link }); return; }
      await navigator.clipboard.writeText(link);
      this.line('Link copied. Whoever opens it flies in');
    } catch (_) { this.line(link); }
  }

  // ---- who is here

  worldOf(seed) {
    const Y = this.fl.Y || getYear(YEARS[0]);
    const s = spoof(Y, seed);
    return { type: s.type, spend: s.spend, cards: s.cards, miles: s.miles, hours: s.hours };
  }

  /** You, as the others' devices get you: a name, a colour, a year's four totals and its type. Numbers only. */
  pack(p) {
    const W = p.world || {};
    return { id: p.id, name: p.name, ink: p.ink, world: { type: W.type, spend: Math.round(W.spend || 0), cards: Math.round(W.cards || 0), miles: Math.round(W.miles || 0), hours: Math.round(W.hours || 0) } };
  }

  unpack(o) {
    if (!o || typeof o !== 'object' || !o.id || o.id === this.me.id) return null;
    const W = o.world || {};
    const ink = Array.isArray(o.ink) && o.ink.length === 3 ? o.ink.map((c) => Math.round(finite(c, 0, 255, 200))) : INKS[hash(o.id) % INKS.length];
    return this.player({
      id: String(o.id).slice(0, 48), name: tidy(o.name) || 'Guest', ink, bot: false,
      world: { type: TYPES[W.type] ? W.type : 'operator', spend: finite(W.spend, 0, 1e10), cards: finite(W.cards, 0, 1e6), miles: finite(W.miles, 0, 30000), hours: finite(W.hours, 0, 9000) },
    });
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

  add(p) {
    if (!p || this.players.has(p.id) || this.players.size >= MAX) return;
    // (a colour nobody else here has, where there is one)
    const used = new Set([this.me.ink.join()]);
    for (const q of this.players.values()) if (!q.gone) used.add(q.ink.join());
    if (used.has(p.ink.join())) { const free = INKS.find((c) => !used.has(c.join())); if (free) p.ink = free; }
    this.players.set(p.id, p);
    this.drawBtn();
  }

  remove(id, sayIt = true) {
    const p = this.players.get(id);
    if (!p || p.gone) return;
    p.gone = true;                                     // (it fades out, then goes: step)
    if (sayIt) this.line(`${p.name} flew off`);
    // In their sky as they go: home, the way you came.
    if (this.w === id && !this.through(null)) { this.w = this.me.id; this.swap = true; }
    this.drawBtn();
  }

  humans() { let n = 0; for (const p of this.players.values()) if (!p.bot && !p.gone) n++; return n; }

  // ---- the room

  joined(id, hello) {
    const p = this.unpack(hello && hello.player);
    if (!p || p.id !== id) return;
    this.botsOut();
    const was = this.players.get(id);
    if (was && was.gone) this.players.delete(id);
    if (!was || was.gone) { this.add(p); this.line(`${p.name} flew in`); }
    const others = [this.pack(this.me)];
    for (const q of this.players.values()) if (!q.bot && !q.gone && q.id !== id) others.push(this.pack(q));
    this.room.to(id, { t: 'who', from: this.me.id, players: others });
    this.room.send({ t: 'in', from: this.me.id, player: this.pack(p) }, id);
  }

  gone(id) {
    this.remove(id);
    if (this.room && this.room.isHost) this.room.send({ t: 'out', from: this.me.id, id });
    if (!this.humans()) this.later(4, () => { if (!this.humans()) this.botsIn(); });
  }

  lost() {
    this.line('The party has ended');
    if (this.room) { this.room.close(); this.room = null; }
    for (const p of this.players.values()) if (!p.bot) this.remove(p.id, false);
    this.later(2, () => this.botsIn());
  }

  heard(m, from) {
    if (!this.on || !m || typeof m !== 'object') return;
    if (m.t === 'who' && Array.isArray(m.players)) { this.botsOut(); for (const o of m.players.slice(0, MAX)) this.add(this.unpack(o)); return; }
    if (m.t === 'in') { this.botsOut(); const p = this.unpack(m.player); if (p && !this.players.has(p.id)) { this.add(p); this.line(`${p.name} flew in`); } return; }
    if (m.t === 'out') { this.remove(String(m.id || '')); return; }
    const p = this.players.get(String(from || m.from || ''));
    if (!p || p.bot || p.gone) return;
    if (m.t === 'at' && Array.isArray(m.p) && Array.isArray(m.a)) {
      const A = p.at;
      A.p.set(finite(m.p[0], -400, 400), finite(m.p[1], -50, 200), finite(m.p[2], -400, 400));
      A.psi = finite(m.a[0], -10, 10); A.th = finite(m.a[1], -2, 2); A.ph = finite(m.a[2], -3, 3); A.s = finite(m.s, 0, 40);
      A.t = performance.now(); A.ok = true;
      p.w = String(m.w || '').slice(0, 48);
      return;
    }
    if (m.t === 'say' && typeof m.text === 'string') { const text = m.text.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX); if (text) this.line(text, p); }
  }

  talk(text) {
    if (!this.on) return;
    this.line(text, this.me);
    if (this.room) this.room.send({ t: 'say', relay: true, from: this.me.id, text });
    // (a bot has something to say back, now and then)
    const bots = [];
    for (const p of this.players.values()) if (p.bot && !p.gone) bots.push(p);
    if (bots.length && Math.random() < 0.85) { const b = pick(bots); this.later(1 + Math.random() * 1.8, () => { if (!b.gone) this.line(pick(SKY.reply), b); }); }
  }

  // ---- bots (only while nobody real is here)

  botsIn() {
    if (!this.on || this.humans()) return;
    for (const p of this.players.values()) if (p.bot && !p.gone) return;
    let people = [];
    try { people = crowd.online().filter((q) => !q.busy); } catch (_) { /* the crowd is optional */ }
    const names = people.length >= 2 ? people.slice(0, 6).map((q) => q.name) : ['Basis Point', 'Net Thirty', 'Dry Powder'];
    const a = hash(this.seed) % names.length, b = (a + 1 + (hash(this.seed + 'b') % (names.length - 1))) % names.length;
    [names[a], names[b]].forEach((name, i) => {
      const id = `bot:${hash(name)}`;
      this.players.delete(id);
      const p = this.player({ id, name: tidy(name), ink: INKS[hash(id) % INKS.length], bot: true, world: this.worldOf(id) });
      // (their laps: high over the rings, round the middle of the map, one wider and lower than the other)
      p.lap = { a: i ? 2.4 : 0.3, r: i ? 40 : 54, y: i ? 37 : 31, k: i * 1.7, v: i ? 6.6 : 7.2 };
      this.later(i * 1.6, () => {
        if (this.humans()) return;
        this.add(p);
        this.later(1.2 + Math.random(), () => { if (!p.gone) this.line(pick(SKY.hello), p); });
      });
    });
    // Now and then, something to say.
    const idle = () => {
      const bots = [];
      for (const p of this.players.values()) if (p.bot && !p.gone) bots.push(p);
      if (!bots.length) return;
      this.line(pick(SKY.idle), pick(bots));
      this.later(28 + Math.random() * 30, idle);
    };
    this.later(14 + Math.random() * 10, idle);
  }

  botsOut() {
    let said = false;
    for (const p of this.players.values()) if (p.bot && !p.gone) {
      if (!said) { this.line(pick(SKY.bye), p); said = true; }
      this.remove(p.id, false);
    }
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

    // ---- where you are, for the others
    this.sendT -= dt;
    if (this.room && this.sendT <= 0) {
      this.sendT = BEAT;
      this.room.send({ t: 'at', relay: true, from: this.me.id, w: this.w, p: [r2(F.p.x), r2(F.p.y), r2(F.p.z)], a: [r2(F.psi), r2(F.th), r2(F.ph)], s: r2(F.speed) });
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
      const here = !p.gone && p.show.ok && p.w === this.w;
      const was = p.u;
      p.u = clamp(p.u + (here ? dt / 0.6 : -dt / 0.5));
      // (in a breath of sparks, not out of nowhere)
      if (was === 0 && p.u > 0) for (let k = 0; k < 16; k++) K.fire.spark(p.show.p.x, p.show.p.y, p.show.p.z, (Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 2, (Math.random() - 0.5) * 2.4, 0.7 + Math.random() * 0.5, 0.16);
    }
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
    for (const p of this.players.values()) if (p.gone && p.u === 0) { this.players.delete(p.id); this.drawBtn(); }
    const W_ = S.w_ || innerWidth, H_ = S.h_ || innerHeight, f = H_ / 2 / Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2);
    const todo = k3.todo;
    todo.length = 0;
    for (let j = 0; j < MAX; j++) this.fly(k3, k3.flyers[j], j, slots[j], S, F, H, t, fog, out, dt);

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
      const want = u > 0.95 && behind && near && along && this.w !== p.id && !this.going && !out;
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
    paint(L, p.name.toUpperCase(), R && R.open > 0.5 ? 'Fly through behind them' : null, p.ink);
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
      fl.$.msg.classList.remove('on');
      this.say.blur();
      fl.el.classList.add('passing');
      fl.hud.sound('ring');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const pass = (this.pass = P.riftPassage(fl.$.pass, { ink, reduced, onCovered: () => { if (this.pass === pass) { this.w = owner; this.swap = true; } } }));
      pass.done = () => {
        if (this.pass !== pass) return;
        this.pass = null; this.going = false;
        if (fl.passing && fl.passing.rift) { fl.passing = null; fl.el.classList.remove('passing'); fl.mix(); }
        const who = p ? this.players.get(p.id) : null;
        fl.hud.say(p ? `${first(p.name)}’s sky` : 'Your sky', 2.4);
        if (who && who.bot && !who.gone) this.later(1.4, () => this.line(pick(SKY.in), who));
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
