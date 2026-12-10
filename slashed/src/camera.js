// Wrapped — the camera: a free, cinematic lens on whatever the stage is showing, and a way to keep what it sees.
//
// The camera icon beside the slash (menu.js `camera`) opens it over the reel, Story or the party. Everything else
// leaves the screen; the world stays where it was and keeps breathing. One finger orbits round what the shot was
// looking at, two fingers pinch to dolly in and out and slide to move the lens, a double tap goes back to where it
// started (a mouse: drag, wheel, right-drag or shift-drag; keys: WASD / arrows move, Q and E lift and lower).
// Every move is a goal the lens glides toward, never a jump, so a hand on a phone reads as a dolly on rails.
//
// At the foot: Photo or Video, and the shutter.
//   • Photo: the frame inside the corner marks, at 1080 × 1920 (1920 × 1080 on a wide screen), signed
//     "Wrapped ’26" in the corner.
//   • Video: the shutter records five seconds of the move (the lens drifts by itself if nobody steers). It comes
//     back as a ten-second loop: the move out and back with eased ends, so the lens never stops dead, and the
//     world's own last frames dissolved into its first, so nothing jumps where it wraps. With the score.
// What was taken comes up over the world: Share (the phone's share sheet, so Instagram, X or anything else; on a
// computer the link is copied and the file saved), Save, and ✕ to go back and take another.
//
// The link that goes with it is the shot's own: the still is sent to /api/snap, which keeps it and answers with an
// address (/s/<id>) whose preview is that picture. Where that has not been set up (no store on the server) the
// link is the site's own, and everything else works the same.
//
// How it draws: the stage is not moved. `paint` is wrapped: for the length of one paint the lens stands where the
// camera says, then goes back, so whatever the view does with its own lens (rays, words placed on screen) is
// untouched, and closing leaves it exactly as it was.

import * as THREE from 'three';
import { Dunes } from './dunes.js';
import { wordmark } from './share.js';
import { ic } from './icons.js';
import { fontsReady } from './util.js';
import { fx } from './sound.js';

const REC = 5;            // seconds of move recorded
const T = 10;             // the loop: out and back
const FPS = 30;
const XF = 10;            // frames dissolved into the start where the loop wraps
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const ease = (t) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;

// Shots: one tap and the lens is there. `a` is where it starts, `b` where a video's move ends (anything `b` leaves
// out stays as `a` has it). r is a share of the distance the view was at; th turns from where the view was looking,
// ph is how high the lens is (0 straight down, π/2 level, more than that looking up); mm is the lens; roll cants it.
const SHOTS = [
  { id: 'free', name: 'Free' },
  { id: 'top', name: 'Top down', a: { ph: 0.1, r: 1.45, mm: 28 }, b: { r: 1.2, th: 0.7 }, tilt: 0.7 },
  { id: 'hero', name: 'Hero', a: { ph: 1.62, r: 0.62, mm: 21 }, b: { ph: 1.56, r: 0.46, th: 0.2 } },
  { id: 'orbit', name: 'Orbit', a: { ph: 1.12, r: 1, mm: 35 }, b: { th: 1.6 } },
  { id: 'push', name: 'Push in', a: { ph: 1.3, r: 1.5, mm: 50 }, b: { r: 0.62 } },
  { id: 'crane', name: 'Crane', a: { ph: 1.52, r: 0.85, mm: 28 }, b: { ph: 0.45, r: 1.35, th: 0.3 } },
  { id: 'dutch', name: 'Dutch', a: { ph: 1.3, r: 0.9, mm: 40, roll: 0.26 }, b: { roll: -0.12, th: 0.35 } },
  { id: 'vertigo', name: 'Vertigo', a: { ph: 1.38, r: 0.7, mm: 24 }, b: { r: 1.7, mm: 58 } },
  { id: 'macro', name: 'Macro', a: { ph: 1.25, r: 0.3, mm: 85 }, b: { th: 0.25, r: 0.26 }, f: 1.4 },
];

// Looks: a grade over the whole picture, the dunes and the cards alike.
const LOOKS = [
  { name: 'Natural', css: '' },
  { name: 'Gold', css: 'sepia(.3) saturate(1.3) contrast(1.06)' },
  { name: 'Noir', css: 'grayscale(1) contrast(1.22) brightness(.97)' },
  { name: 'Frost', css: 'sepia(.22) hue-rotate(175deg) saturate(.85) contrast(1.05)' },
  { name: 'Bleach', css: 'contrast(1.32) saturate(.5) brightness(1.04)' },
  { name: 'Ember', css: 'sepia(.55) saturate(1.9) hue-rotate(-14deg) contrast(1.12)' },
];

const fmtF = (v) => (v < 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v)));
const fmtIso = (v) => String(Math.round(v / (v < 1000 ? 10 : 100)) * (v < 1000 ? 10 : 100));
// The dials: each is one tape, dragged sideways. Lenses, stops and speeds are spaced as a camera spaces them.
const DIALS = {
  mm: { min: 14, max: 200, stops: [14, 18, 24, 28, 35, 50, 85, 135, 200], say: (v) => `${Math.round(v)}mm` },
  f: { min: 1.2, max: 16, stops: [1.2, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16], say: (v) => `f/${fmtF(v)}` },
  iso: { min: 100, max: 6400, stops: [100, 200, 400, 800, 1600, 3200, 6400], say: (v) => `ISO ${fmtIso(v)}` },
  look: { min: 0, max: LOOKS.length - 1, stops: LOOKS.map((_, i) => i), lin: true, say: (v) => LOOKS[Math.round(v)].name },
};
const toU = (D, v) => (D.lin ? (v - D.min) / (D.max - D.min) : Math.log(v / D.min) / Math.log(D.max / D.min));
const fromU = (D, u) => (D.lin ? D.min + (D.max - D.min) * clamp(u, 0, 1) : D.min * Math.pow(D.max / D.min, clamp(u, 0, 1)));
const TAPE = 260;          // px of tape from one end of a dial to the other

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../camera.css', import.meta.url).href;
document.head.appendChild(link);

function layer(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  return c;
}
const toBlob = (c, type = 'image/jpeg', q = 0.92) => new Promise((r) => c.toBlob(r, type, q));

/** A pose: the point looked at, and where the lens stands round it. */
const pose = () => ({ x: 0, y: 0, z: 0, r: 6, th: 0, ph: 1.2, roll: 0, mm: 35 });
const copy = (a, b) => { a.x = b.x; a.y = b.y; a.z = b.z; a.r = b.r; a.th = b.th; a.ph = b.ph; a.roll = b.roll; a.mm = b.mm; return a; };
const mix = (a, b, k, out = pose()) => {
  out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
  out.r = a.r * Math.pow(b.r / a.r, k); out.th = a.th + (b.th - a.th) * k; out.ph = a.ph + (b.ph - a.ph) * k;
  out.roll = a.roll + (b.roll - a.roll) * k; out.mm = a.mm * Math.pow(b.mm / a.mm, k);
  return out;
};

export class CamMode {
  /**
   * @param stage   the CardScene
   * @param dunes   the live Dunes behind it (its look is copied into the video's own), or null
   * @param year    for the signature
   * @param hold    (on) => the view underneath stops and starts (the reel's clock, the train)
   * @param site    () => the address to share when the shot has none of its own
   * @param onClose called once it has gone
   * @param onShot  called with each photo or loop kept ({ kind, blob, still, small, w, h })
   */
  constructor({ stage, dunes = null, year, hold = () => {}, site = () => location.origin + '/', onClose = null, onShot = null }) {
    this.S = stage;
    this.liveDunes = dunes;
    this.year = year;
    this.hold = hold;
    this.site = site;
    this.onClose = onClose;
    this.onShot = onShot;
    this.on = false;
    this.mode = 'photo';
    this.cur = pose(); this.goal = pose(); this.home = pose();
    this.ptrs = new Map();
    this.keys = new Set();
    this.rec = null;          // the move being recorded: { t, path: [{ t, p }] }
    this.busy = false;
    this.shot = null;         // what was taken: { kind, blob, url, file, still, link }
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.lens = { f: 2.8, iso: 400, look: 0, tilt: 0 };
    this.shotId = 'free';
    this.shotMove = null;     // the chosen shot's move: { a, b } poses
    this.focusAt = null;      // a point picked by a tap (null: in focus on what the lens orbits)
    this.dial = null;
    this.build();
  }

  // ------------------------------------------------------------ the screen

  build() {
    const el = (this.el = document.createElement('div'));
    el.className = 'camx';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Camera');
    el.innerHTML = `
      <div class="camx-pad" aria-hidden="true"></div>
      <div class="camx-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="camx-flash" aria-hidden="true"></div>
      <button class="camx-x" data-c="close" aria-label="Close the camera">${ic('x', { w: 'regular' })}</button>
      <p class="camx-hint" aria-hidden="true"></p>
      <i class="camx-af" aria-hidden="true"></i>
      <div class="camx-foot">
        <div class="camx-dial" hidden><span class="camx-dial-v"></span><div class="camx-tape"></div></div>
        <div class="camx-shots" role="tablist" aria-label="Shots">${SHOTS.map((S) => `<button role="tab" data-s="${S.id}" aria-selected="${S.id === 'free'}" class="${S.id === 'free' ? 'on' : ''}">${S.name}</button>`).join('')}</div>
        <div class="camx-lens">
          <button data-d="mm" aria-label="Lens">35mm</button>
          <button data-d="f" aria-label="Aperture">f/2.8</button>
          <button data-d="iso" aria-label="ISO">ISO 400</button>
          <button data-c="af" aria-label="Focus">AF</button>
          <button data-d="look" aria-label="Look">Natural</button>
        </div>
        <div class="camx-modes" role="tablist" aria-label="Photo or video">
          <button role="tab" data-m="photo" aria-selected="true" class="on">Photo</button>
          <button role="tab" data-m="video" aria-selected="false">Video</button>
        </div>
        <button class="camx-shut" data-c="shoot" aria-label="Take a photo"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="o" cx="40" cy="40" r="36"/><circle class="p" cx="40" cy="40" r="36"/><path class="i" d="M40 13L63.4 26.5V53.5L40 67L16.6 53.5V26.5Z"/></svg></button>
      </div>
      <div class="camx-out" hidden>
        <div class="camx-media"></div>
        <div class="camx-acts">
          <button class="cta gold" data-c="share"><span>Share</span></button>
          <button class="cta" data-c="save"><span>Save</span></button>
        </div>
        <p class="camx-note" aria-live="polite"></p>
        <button class="camx-x camx-back" data-c="again" aria-label="Take another">${ic('x', { w: 'regular' })}</button>
      </div>`;
    this.pad = el.querySelector('.camx-pad');
    this.frameEl = el.querySelector('.camx-frame');
    this.flashEl = el.querySelector('.camx-flash');
    this.hintEl = el.querySelector('.camx-hint');
    this.shut = el.querySelector('.camx-shut');
    this.outEl = el.querySelector('.camx-out');
    this.media = el.querySelector('.camx-media');
    this.note = el.querySelector('.camx-note');
    this.afEl = el.querySelector('.camx-af');
    this.dialEl = el.querySelector('.camx-dial');
    this.dialV = el.querySelector('.camx-dial-v');
    this.tape = el.querySelector('.camx-tape');
    this.lensEl = el.querySelector('.camx-lens');
    this.dialEl.addEventListener('pointerdown', (e) => this.dialDown(e));
    this.dialEl.addEventListener('pointermove', (e) => this.dialMove(e));
    this.dialEl.addEventListener('pointerup', (e) => this.dialUp(e));
    this.dialEl.addEventListener('pointercancel', (e) => this.dialUp(e));

    el.addEventListener('click', (e) => {
      const m = e.target.closest('[data-m]');
      if (m) return this.setMode(m.dataset.m);
      const sh = e.target.closest('[data-s]');
      if (sh) return this.setShot(sh.dataset.s);
      const d = e.target.closest('[data-d]');
      if (d) return this.openDial(this.dial === d.dataset.d ? null : d.dataset.d);
      const c = e.target.closest('[data-c]');
      if (!c) return;
      const a = c.dataset.c;
      if (a === 'close') this.close();
      else if (a === 'shoot') this.shoot();
      else if (a === 'share') this.share();
      else if (a === 'save') this.save();
      else if (a === 'again') this.again();
      else if (a === 'af') this.autoFocus();
    });
    // iOS shows :active only where something listens for touches.
    el.addEventListener('touchstart', () => {}, { passive: true });

    const P = this.pad;
    P.addEventListener('pointerdown', (e) => this.down(e));
    P.addEventListener('pointermove', (e) => this.move(e));
    P.addEventListener('pointerup', (e) => this.up(e));
    P.addEventListener('pointercancel', (e) => this.up(e));
    P.addEventListener('contextmenu', (e) => e.preventDefault());
    P.addEventListener('wheel', (e) => { e.preventDefault(); this.steer(); this.goal.r = this.clampR(this.goal.r * Math.exp(e.deltaY * 0.0012)); this.touched(); }, { passive: false });
    this.onKey = (e) => {
      if (!this.on) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (this.shot) this.again(); else this.close(); return; }
      if (this.shot) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.shoot(); return; }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if ('wasdqe'.includes(k) || k.startsWith('Arrow')) { e.preventDefault(); e.stopPropagation(); this.keys.add(k); }
    };
    this.offKey = (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; this.keys.delete(k); };
    this.onResize = () => this.fit();
  }

  setMode(m) {
    if (this.rec || this.busy) return;
    this.mode = m;
    this.el.querySelectorAll('[data-m]').forEach((b) => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    this.el.classList.toggle('vid', m === 'video');
    this.shut.setAttribute('aria-label', m === 'video' ? 'Record a five-second move' : 'Take a photo');
  }

  /** The frame that will be kept: the biggest 9:16 (or 16:9 on a wide screen) that fits, in the middle. */
  fit() {
    const w = innerWidth, h = innerHeight, wide = w > h * 1.05;
    const A = wide ? 16 / 9 : 9 / 16;
    let fw = w, fh = w / A;
    if (fh > h) { fh = h; fw = h * A; }
    this.box = { w: fw, h: fh, x: (w - fw) / 2, y: (h - fh) / 2, sw: w, sh: h, wide };
    const F = this.frameEl.style;
    F.left = `${this.box.x}px`; F.top = `${this.box.y}px`; F.width = `${fw}px`; F.height = `${fh}px`;
    this.out = wide ? { w: 1920, h: 1080 } : { w: 1080, h: 1920 };
  }

  // ------------------------------------------------------------ open and close

  open() {
    if (this.on) return;
    const S = this.S, c = S.camera;
    // Where the shot was looking: the point the lens was aimed at (the reel and Story keep it), else straight ahead.
    const look = S.camLook && S.camLook.lengthSq() > 0 && c.position.distanceToSquared(S.camLook) > 1e-4 ? S.camLook.clone()
      : c.position.clone().add(c.getWorldDirection(c.position.clone().set(0, 0, -1)).multiplyScalar(6));
    const d = c.position.clone().sub(look), r = Math.max(0.3, d.length());
    this.fov0 = c.fov;
    this.fit();
    // The lens it opens on is the one the view had: the same picture, called by its focal length.
    const mm0 = clamp(this.half() / Math.tan(Math.atan(Math.tan(rad(this.fov0) / 2) * (this.box.h / this.box.sh))), 14, 200);
    Object.assign(this.home, { x: look.x, y: look.y, z: look.z, r, th: Math.atan2(d.x, d.z), ph: Math.acos(clamp(d.y / r, -1, 1)), roll: 0, mm: mm0 });
    copy(this.cur, this.home); copy(this.goal, this.home);
    this.r0 = r;
    this.mm0 = mm0;
    this.range0 = (S.look && S.look.range) || 3.2;
    this.near0 = (S.look && S.look.near) || 3.2;
    this.dof = !!(S.post && S.post.enabled);
    this.lensEl.querySelector('[data-d="f"]').hidden = !this.dof;
    this.lensEl.querySelector('[data-c="af"]').hidden = !this.dof;
    this.on = true;
    this.hold(true);
    this.wrap();
    const LD = this.liveDunes;
    this.mood0 = LD && !LD.dead ? { horizon: LD.tgt.horizon, sun: LD.tgt.sun } : null;
    if (this.mood0) {
      // The view's horizon, wherever it was drawn, is kept as an offset: the lens then moves it as a lens would.
      const t0 = Math.tan(rad(this.screenFov(this.home.mm)) / 2);
      this.hzOff = this.mood0.horizon - (0.5 + (0.5 * Math.tan(clamp(Math.PI / 2 - this.home.ph, -1.45, 1.45))) / t0);
    }
    this.grade(true);
    this.setShot('free', true);
    this.openDial(null);
    this.setMode(this.mode);
    document.body.appendChild(this.el);
    document.body.classList.add('cam-on');
    requestAnimationFrame(() => this.el.classList.add('on'));
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.offKey, true);
    window.addEventListener('resize', this.onResize);
    const touch = matchMedia('(pointer: coarse)').matches;
    this.hintEl.textContent = touch ? 'Drag to orbit · pinch to move in · tap to focus' : 'Drag to orbit · scroll to move in · click to focus';
    this.el.classList.remove('hinted');
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => this.el.classList.add('hinted'), 3400);
    this.last = performance.now();
    const tick = (now) => {
      if (!this.on) return;
      this.step(Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  close() {
    if (!this.on || this.busy) return;
    if (this.rec) this.rec = null;
    this.on = false;
    cancelAnimationFrame(this.raf);
    this.unwrap();
    this.grade(false);
    if (this.mood0 && this.liveDunes && !this.liveDunes.dead) this.liveDunes.mood(this.mood0);
    this.mood0 = null;
    this.drop();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.offKey, true);
    window.removeEventListener('resize', this.onResize);
    if (this.keys && this.keys.clear) this.keys.clear();   // (a key held through Escape must not drive the next opening)
    this.el.classList.remove('on');
    document.body.classList.remove('cam-on');
    this.hold(false);
    setTimeout(() => { this.el.remove(); this.outEl.hidden = true; this.el.classList.remove('out'); }, 420);
    if (this.onClose) this.onClose();
  }

  /** For one paint the lens stands where the camera is; then it goes back to the view's own. */
  wrap() {
    const S = this.S;
    if (S.__camPaint) return;
    const paint = S.paint;
    const c = S.camera, keep = { p: c.position.clone(), q: c.quaternion.clone(), fov: 0, focus: 0, aspect: 1 };
    S.__camPaint = paint;
    // The view's words are hidden while the camera is up, so the set is drawn whole, as for a film: nothing is cut
    // short where the words would stand (shots.js ends, scene.js banded: `lee`, eased from `words`).
    const update = (S.__camUpdate = S.update);
    S.update = (...a) => {
      if (!this.on) return update.apply(S, a);
      const words = S.words;
      S.words = null;
      try { return update.apply(S, a); } finally { if (S.words === null) S.words = words; }
    };
    S.paint = (...a) => {
      if (!this.on) return paint.apply(S, a);
      keep.p.copy(c.position); keep.q.copy(c.quaternion); keep.fov = c.fov; keep.focus = S.camFocus; keep.aspect = c.aspect;
      const p = this.drawPose || this.cur;
      // Whatever room the view had made on screen (a panel's, the menu's) is not this lens's.
      const v = c.view && c.view.enabled ? { ...c.view } : null;
      if (v) c.clearViewOffset();
      this.place(c, p, this.screenFov(p.mm));
      const undo = this.dress(c, p);
      try { return paint.apply(S, a); } finally {
        undo();
        if (v) c.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height);
        c.position.copy(keep.p); c.quaternion.copy(keep.q); c.fov = keep.fov; c.aspect = keep.aspect; S.camFocus = keep.focus;
        c.updateProjectionMatrix(); c.updateMatrixWorld();
      }
    };
  }

  unwrap() {
    const S = this.S;
    if (!S.__camPaint) return;
    S.paint = S.__camPaint;
    delete S.__camPaint;
    if (S.__camUpdate) { S.update = S.__camUpdate; delete S.__camUpdate; }
  }

  /** Stand the lens at pose `p`. `fov`: the lens for a picture of the frame alone (0: the screen's own). */
  place(c, p, fov) {
    const s = Math.sin(p.ph);
    c.position.set(p.x + p.r * s * Math.sin(p.th), p.y + p.r * Math.cos(p.ph), p.z + p.r * s * Math.cos(p.th));
    c.up.set(0, 1, 0);
    c.lookAt(p.x, p.y, p.z);
    if (p.roll) c.rotateZ(p.roll);
    if (fov) c.fov = fov;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  /**
   * For one paint, the lens as set: in focus where it was tapped (or on what it orbits), the depth as thin as the
   * aperture, the focal length and the distance make it (calibrated so f/2.8 at the view's own lens and distance is
   * the view's own depth), the grain of the ISO, the miniature band of a shot that has one. Returns the undo.
   */
  dress(c, p) {
    const S = this.S, L = S.look;
    if (!L) return () => {};
    const k0 = { range: L.range, near: L.near, focus: L.focus, tilt: L.tilt, tiltY: L.tiltY, tiltBand: L.tiltBand };
    const d = this.focusAt ? Math.max(0.05, c.position.distanceTo(this.focusAt)) : Math.max(0.05, p.r);
    const k = (this.lens.f / 2.8) * Math.pow(d / this.r0, 2) * Math.pow(this.mm0 / p.mm, 2);
    S.camFocus = d;
    L.focus = 0;
    L.range = clamp(this.range0 * k, 0.03, 400);
    L.near = clamp(this.near0 * k, 0.03, 400);
    L.tilt = this.lens.tilt; L.tiltY = 0.5; L.tiltBand = 0.1;
    const u = S.post && S.post.mFinal && S.post.mFinal.uniforms.uGrain, g0 = u ? u.value : 0;
    if (u) u.value = 0.032 * Math.pow(this.lens.iso / 400, 0.6);
    return () => { Object.assign(L, k0); if (u) u.value = g0; };
  }

  /** Half the frame's height in millimetres: its long side is 36, as on a full-frame camera held that way. */
  half() { return this.box && this.box.wide ? 12 : 18; }
  /** The kept frame's lens, from the focal length. */
  boxFov(mm) { return deg(2 * Math.atan(this.half() / mm)); }
  /** The screen's lens: wider than the frame's, so the frame inside the marks is exactly what is kept. */
  screenFov(mm) { const B = this.box; return deg(2 * Math.atan(Math.tan(Math.atan(this.half() / mm)) * (B.sh / B.h))); }

  /** The grade over the live picture (the dunes and the stage), and off again when the camera closes. */
  grade(on) {
    const st = this.S.renderer.domElement, du = document.getElementById('dunes');
    if (on) {
      if (!this.gr) this.gr = { st: st.style.filter, stc: getComputedStyle(st).filter, du: du ? du.style.filter : '', dut: du ? du.style.transform : '', duc: du ? getComputedStyle(du).filter : 'none' };
      const f = this.filterCss();
      st.style.filter = f ? `${this.gr.stc === 'none' ? '' : this.gr.stc} ${f}` : this.gr.st;
      if (du) du.style.filter = f ? `${this.gr.duc === 'none' ? '' : this.gr.duc} ${f}` : this.gr.du;
    } else if (this.gr) {
      st.style.filter = this.gr.st;
      if (du) { du.style.filter = this.gr.du; du.style.transform = this.gr.dut; }
      this.rollShown = 0;
      this.gr = null;
    }
  }

  /**
   * The dunes behind are a painted horizon, not a place: they follow the lens as far as a horizon can. Looking down
   * raises it (straight down, the swells fill the frame), looking up lowers it, a longer lens moves it further, and
   * turning round the subject swings the light from one side to the other.
   */
  dunesMood(p, fov) {
    const M = this.mood0, t = Math.tan(rad(fov) / 2);
    const hz = 0.5 + (0.5 * Math.tan(clamp(Math.PI / 2 - p.ph, -1.45, 1.45))) / t + (this.hzOff || 0);
    const dth = p.th - this.home.th;
    return { horizon: clamp(hz, -0.4, 1.8), sun: clamp(M.sun * Math.cos(dth) - Math.sin(dth) * 0.8, -1, 1) };
  }

  /** How much bigger a picture must be drawn to still cover w × h when turned by `roll`. */
  cover(roll, w, h) {
    if (!roll) return 1;
    const c = Math.abs(Math.cos(roll)), s = Math.abs(Math.sin(roll));
    return c + s * Math.max(w / h, h / w);
  }

  syncDunes() {
    const LD = this.liveDunes, el = document.getElementById('dunes');
    if (!this.mood0 || !LD || LD.dead) return;
    const C = this.cur, m = this.dunesMood(C, this.screenFov(C.mm));
    LD.mood(m, true);
    if (el) {
      const r = Math.round(C.roll * 1000) / 1000;
      if (r !== this.rollShown) {
        this.rollShown = r;
        el.style.transform = r ? `rotate(${r}rad) scale(${this.cover(r, innerWidth, innerHeight).toFixed(4)})` : (this.gr ? this.gr.dut : '');
      }
    }
  }

  /** The look and the ISO's exposure, as a CSS filter ('' for none). */
  filterCss() {
    const b = Math.pow(this.lens.iso / 400, 0.42), css = LOOKS[this.lens.look].css;
    return [css, Math.abs(b - 1) > 0.01 ? `brightness(${b.toFixed(3)})` : ''].filter(Boolean).join(' ');
  }

  // ------------------------------------------------------------ shots and the lens

  /** One tap: the lens goes to the shot (and a video will make its move). `now`: no glide. */
  setShot(id, now = false) {
    if (this.rec || this.busy) return;
    const SH = SHOTS.find((x) => x.id === id) || SHOTS[0], H = this.home;
    this.shotId = SH.id;
    this.el.querySelectorAll('[data-s]').forEach((b) => { const on = b.dataset.s === SH.id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    if (!H) return;
    if (!SH.a) {
      this.shotMove = null;
      copy(this.goal, H);
      this.lens.tilt = 0;
    } else {
      const at = (o, base) => Object.assign(pose(), {
        x: H.x, y: H.y, z: H.z,
        r: this.r0 * (o.r ?? base.r / this.r0), th: H.th + (o.th ?? base.th - H.th), ph: o.ph ?? base.ph,
        roll: o.roll ?? base.roll, mm: o.mm ?? base.mm,
      });
      const a = at(SH.a, { ...H, roll: 0 });
      const b = at(SH.b || {}, a);
      this.shotMove = { a, b };
      copy(this.goal, a);
      this.lens.tilt = SH.tilt || 0;
      if (SH.f && this.dof) this.setDial('f', SH.f);
    }
    this.focusAt = null; this.showFocus();
    if (now) copy(this.cur, this.goal);
    this.readouts();
  }

  openDial(key) {
    this.dial = key;
    this.lensEl.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('on', b.dataset.d === key));
    this.dialEl.hidden = !key;
    this.el.classList.toggle('dialing', !!key);
    if (key) this.tapeTo(key);
  }

  value(key) { return key === 'mm' ? this.goal.mm : this.lens[key]; }

  setDial(key, v) {
    const D = DIALS[key];
    v = clamp(v, D.min, D.max);
    if (key === 'mm') this.goal.mm = v;
    else this.lens[key] = key === 'look' ? Math.round(v) : v;
    // A dial has detents: one is felt, and heard, every fortieth of its travel.
    const u = toU(D, v), notch = Math.round(u * 40);
    if (this.notch && this.notch.key === key && this.notch.n !== notch) fx('tick', { p: u });
    this.notch = { key, n: notch };
    if (key === 'iso' || key === 'look') this.grade(true);
    this.readouts();
    if (this.dial === key) this.tapeTo(key);
  }

  tapeTo(key) {
    const D = DIALS[key], v = this.value(key);
    this.tape.style.setProperty('--u', toU(D, v).toFixed(4));
    this.dialV.textContent = D.say(v);
  }

  readouts() {
    const L = this.lensEl;
    for (const k of ['mm', 'f', 'iso', 'look']) {
      const b = L.querySelector(`[data-d="${k}"]`), t = DIALS[k].say(this.value(k));
      if (b.textContent !== t) b.textContent = t;
    }
    L.querySelector('[data-c="af"]').textContent = this.focusAt ? 'MF' : 'AF';
  }

  dialDown(e) {
    if (!this.dial) return;
    this.dialEl.setPointerCapture(e.pointerId);
    this.dg = { id: e.pointerId, x: e.clientX, x0: e.clientX, u: toU(DIALS[this.dial], this.value(this.dial)) };
  }

  dialMove(e) {
    const g = this.dg;
    if (!g || g.id !== e.pointerId) return;
    // The tape moves with the finger: drag left and the numbers climb.
    g.u = clamp(g.u - (e.clientX - g.x) / TAPE, 0, 1);
    g.x = e.clientX;
    this.setDial(this.dial, fromU(DIALS[this.dial], g.u));
  }

  dialUp(e) {
    const g = this.dg;
    if (!g || g.id !== e.pointerId) return;
    this.dg = null;
    const D = DIALS[this.dial], v = this.value(this.dial);
    if (Math.abs(e.clientX - g.x0) < 6) {
      // A tap: one stop down on the left half, one up on the right.
      const r = this.dialEl.getBoundingClientRect(), up = e.clientX > r.left + r.width / 2;
      const next = up ? D.stops.find((s) => s > v * 1.001) : [...D.stops].reverse().find((s) => s < v * 0.999);
      if (next != null) this.setDial(this.dial, next);
      return;
    }
    // Let go near a stop and it settles on it (the look always does).
    const near = D.stops.reduce((a, s) => (Math.abs(toU(D, s) - toU(D, v)) < Math.abs(toU(D, a) - toU(D, v)) ? s : a), D.stops[0]);
    if (D.lin || this.dial !== 'mm' || Math.abs(toU(D, near) - toU(D, v)) < 0.025) this.setDial(this.dial, near);
  }

  /** Focus where the picture was tapped: the first thing under the finger (nothing there: back to auto). */
  focusTap(x, y) {
    if (!this.dof) return;
    const S = this.S;
    try {
      const rc = this.rayCam || (this.rayCam = new THREE.PerspectiveCamera());
      rc.near = S.camera.near; rc.far = S.camera.far; rc.aspect = innerWidth / Math.max(1, innerHeight);
      this.place(rc, this.cur, this.screenFov(this.cur.mm));
      const ray = this.ray || (this.ray = new THREE.Raycaster());
      ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), rc);
      const hit = ray.intersectObject(S.scene, true).find((h) => (h.object.isMesh || h.object.isInstancedMesh) && h.object !== S.beam && h.object !== S.floor && h.object.visible);
      this.focusAt = hit ? hit.point.clone() : null;
    } catch (_) {
      this.focusAt = null;
    }
    this.showFocus(x, y);
    this.readouts();
  }

  autoFocus() {
    if (!this.focusAt) { this.say('Tap the picture to focus there.'); return; }
    this.focusAt = null;
    this.showFocus();
    this.readouts();
  }

  showFocus(x, y) {
    const F = this.afEl;
    if (x == null) { F.classList.remove('go', 'held'); return; }
    F.style.left = `${x}px`; F.style.top = `${y}px`;
    F.classList.remove('go'); void F.offsetWidth; F.classList.add('go');
    F.classList.toggle('held', !!this.focusAt);
  }

  clampR(r) { return clamp(r, this.r0 * 0.12, this.r0 * 4.5); }

  /** A hand on the lens takes over from a shot's own move. */
  steer() { if (this.rec && this.rec.auto) this.rec.auto = null; }

  // ------------------------------------------------------------ hands

  touched() {
    if (!this.el.classList.contains('hinted')) { clearTimeout(this.hintT); this.hintT = setTimeout(() => this.el.classList.add('hinted'), 900); }
  }

  down(e) {
    if (this.shot || this.busy) return;
    this.pad.setPointerCapture(e.pointerId);
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), b: e.button, sh: e.shiftKey, moved: false });
    if (this.ptrs.size > 1) for (const q of this.ptrs.values()) q.moved = true;
    if (this.dial) this.openDial(null);
    this.touched();
  }

  move(e) {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    const G = this.goal;
    if (this.ptrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (Math.abs(e.clientX - p.x0) + Math.abs(e.clientY - p.y0) > 6) p.moved = true;
      if (!p.moved) return;
      this.steer();
      if (p.b === 2 || p.sh) this.pan(dx, dy);
      else { G.th -= dx * 0.0062; G.ph = clamp(G.ph - dy * 0.0062, 0.06, Math.PI - 0.06); }
      p.x = e.clientX; p.y = e.clientY;
      return;
    }
    // Two fingers: how far apart they are dollies; where their middle goes slides the lens.
    const [a, b] = [...this.ptrs.values()];
    const d0 = Math.hypot(a.x - b.x, a.y - b.y), m0x = (a.x + b.x) / 2, m0y = (a.y + b.y) / 2;
    p.x = e.clientX; p.y = e.clientY;
    const d1 = Math.hypot(a.x - b.x, a.y - b.y), m1x = (a.x + b.x) / 2, m1y = (a.y + b.y) / 2;
    if (d0 > 10 && d1 > 10) G.r = this.clampR(G.r * (d0 / d1));
    this.pan(m1x - m0x, m1y - m0y);
    this.steer();
  }

  up(e) {
    const p = this.ptrs.get(e.pointerId);
    this.ptrs.delete(e.pointerId);
    if (!p || p.moved || this.ptrs.size || performance.now() - p.t0 > 350 || this.shot) return;
    // A tap focuses there; two taps take the lens back to where it began.
    if (this.tapT) { clearTimeout(this.tapT); this.tapT = 0; this.setShot(this.shotId); return; }
    const x = e.clientX, y = e.clientY;
    this.tapT = setTimeout(() => { this.tapT = 0; this.focusTap(x, y); }, 260);
  }

  /** Slide the point looked at across the screen, by dx, dy CSS pixels. */
  pan(dx, dy) {
    const G = this.goal, k = (G.r * 2 * Math.tan(rad(this.screenFov(G.mm)) / 2)) / (innerHeight || 800);
    const rx = Math.cos(G.th), rz = -Math.sin(G.th);                         // the lens's right, on the ground
    const ux = -Math.cos(G.ph) * Math.sin(G.th), uy = Math.sin(G.ph), uz = -Math.cos(G.ph) * Math.cos(G.th);   // its up
    G.x += (-dx * rx + dy * ux) * k; G.y += dy * uy * k; G.z += (-dx * rz + dy * uz) * k;
  }

  // ------------------------------------------------------------ each frame

  step(dt) {
    const G = this.goal, K = this.keys;
    if (K.size && !this.shot) {
      this.steer();
      const sp = G.r * 0.9 * dt, f = (K.has('w') || K.has('ArrowUp') ? 1 : 0) - (K.has('s') || K.has('ArrowDown') ? 1 : 0);
      const sd = (K.has('d') || K.has('ArrowRight') ? 1 : 0) - (K.has('a') || K.has('ArrowLeft') ? 1 : 0);
      const up = (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0);
      // Forward moves the whole rig along where the lens looks (on the ground); sideways slides it.
      G.x += (-Math.sin(G.th) * f + Math.cos(G.th) * sd) * sp;
      G.z += (-Math.cos(G.th) * f - Math.sin(G.th) * sd) * sp;
      G.y += up * sp;
    }
    // Recording a shot's move: the lens makes it by itself (until a hand takes over).
    if (this.rec && this.rec.auto) mix(this.rec.auto.a, this.rec.auto.b, ease(this.rec.t / REC), G);
    // Recording with nobody steering and no shot: the lens drifts by itself, round and a little in.
    else if (this.rec && !this.ptrs.size && !K.size) {
      G.th += rad(7) * dt;
      G.r = this.clampR(G.r * Math.exp(-0.035 * dt));
    }
    // Glide toward the goal: the rails under the dolly.
    const k = damp(this.rec ? 3.2 : 5.5, dt), C = this.cur;
    C.x += (G.x - C.x) * k; C.y += (G.y - C.y) * k; C.z += (G.z - C.z) * k;
    C.r *= Math.pow(G.r / C.r, k); C.th += (G.th - C.th) * k; C.ph += (G.ph - C.ph) * k;
    C.roll += (G.roll - C.roll) * k; C.mm *= Math.pow(G.mm / C.mm, k);
    if (Math.round(C.mm) !== this.shownMm) { this.shownMm = Math.round(C.mm); this.readouts(); }
    this.syncDunes();
    if (this.rec) {
      const R = this.rec;
      R.t += dt;
      R.path.push({ t: R.t, p: copy(pose(), C) });
      const f = Math.min(1, R.t / REC);
      this.shut.style.setProperty('--rec', f.toFixed(4));
      if (R.t >= REC) this.endRec();
    }
  }

  // ------------------------------------------------------------ taking

  shoot() {
    if (!this.on || this.busy || this.shot) return;
    if (this.mode === 'video') return this.rec ? this.endRec() : this.startRec();
    this.flash();
    fx('shutter');
    this.photo();
  }

  flash() {
    const F = this.flashEl;
    F.classList.remove('go'); void F.offsetWidth; F.classList.add('go');
  }

  /**
   * Lend the stage for a w × h picture of the frame. It is drawn as the whole screen, scaled up, and the frame cut
   * out of it: the set is laid out for the screen's shape, so this is the only way the picture is what was framed.
   */
  lendFor(w) {
    const c = this.cutFor(w);
    this.cut = c;
    this.S.lend(c.W, c.H);
  }

  /** The whole screen at the scale of a w-wide picture of the frame, and where the frame sits in it. */
  cutFor(w) {
    const B = this.box, k = w / B.w;
    return { k, x: Math.round(B.x * k), y: Math.round(B.y * k), W: Math.round(B.sw * k), H: Math.round(B.sh * k) };
  }

  /** Draw the frame at w × h with the lens at `p` (stepping the world on by dt), onto `g` over its dunes. */
  frameInto(g, w, h, p, dt, dunes) {
    const S = this.S;
    this.drawPose = p;
    try { S.update(dt); } finally { this.drawPose = null; }
    g.globalAlpha = 1; g.filter = 'none';
    g.fillStyle = '#060504'; g.fillRect(0, 0, w, h);
    if (dunes) {
      const st = getComputedStyle(dunes.el);
      g.globalAlpha = clamp(Number(st.opacity) || 0, 0, 1);
      if (st.filter && st.filter !== 'none') g.filter = st.filter;
      // The dunes too are the screen's, as they stood behind the frame, cut to it.
      const Q = this.cut || { x: 0, y: 0, W: w, H: h };
      const c = dunes.canvas, s = Math.max(Q.W / c.width, Q.H / c.height) * this.cover(p.roll, Q.W, Q.H);
      g.imageSmoothingQuality = 'high';
      g.save(); g.translate(Q.W / 2 - Q.x, Q.H / 2 - Q.y); if (p.roll) g.rotate(p.roll);
      g.drawImage(c, (-c.width * s) / 2, (-c.height * s) / 2, c.width * s, c.height * s);
      g.restore();
      g.globalAlpha = 1; g.filter = 'none';
    }
    const f = this.filterCss();
    if (f) g.filter = f;
    const cut = this.cut || { x: 0, y: 0 };
    g.drawImage(S.renderer.domElement, cut.x, cut.y, w, h, 0, 0, w, h);
    g.filter = 'none';
  }

  /** The signature, in the corner the apps leave clear. */
  sign(g, w, h) {
    const wide = w > h, size = wide ? 50 : 60;
    wordmark(g, wide ? 64 : 72, wide ? 108 : 196, size, this.year);
  }

  /**
   * Dunes of its own for the picture, in the live ones' mood and seed, at w × h (soft: 720 wide is plenty), or null
   * where the live ones are not showing. `loop`: made to come round to the same frame every that many seconds.
   * (The live canvas itself cannot be copied: its picture is gone once it is on screen.)
   */
  dunesFor(w, h, loop = 0) {
    const el = document.getElementById('dunes'), L = this.liveDunes;
    if (!el || !L || L.dead) return null;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) <= 0.01) return null;
    const canvas = layer(2, 2);
    const d = new Dunes(canvas, { auto: false, preserve: true, grain: 0, seed: L.o.seed || 0, loop, hand: 0, tone: L.o.tone });
    if (d.dead) return null;
    d.mood({ ...L.cur }, true);
    const k = Math.min(1, 720 / w);
    d.resize(Math.round(w * k), Math.round(h * k));
    return { d, el, canvas };
  }

  async photo() {
    this.busy = true;
    let blob = null, out = null;
    // (A shot that fails must still let go of the camera: busy held on would leave the shutter and the close dead.)
    try {
      await fontsReady();
      const { w, h } = this.out, S = this.S;
      out = layer(w, h); const g = out.getContext('2d');
      const Q = this.cutFor(w), dn = this.dunesFor(Q.W, Q.H);
      if (dn) { dn.d.mood(this.dunesMood(this.cur, this.screenFov(this.cur.mm)), true); dn.d.render(performance.now() / 1000, 0); }
      this.lendFor(w);
      try { this.frameInto(g, w, h, this.cur, 0, dn); } finally { S.giveBack(); if (dn) dn.d.destroy(); }
      this.sign(g, w, h);
      blob = await toBlob(out, 'image/jpeg', 0.93);
    } catch (err) {
      console.warn('[slashed] the picture could not be made:', err);
      blob = null;
    } finally {
      this.busy = false;
    }
    if (!blob) { this.say('The picture could not be made here.'); return; }
    this.result({ kind: 'photo', blob, still: out });
  }

  startRec() {
    // A shot's move starts from wherever the lens is now (it may have been nudged), and goes as far as the shot does.
    let auto = null;
    if (this.shotMove) {
      const A = this.shotMove.a, B = this.shotMove.b, a = copy(pose(), this.cur), b = copy(pose(), a);
      b.th += B.th - A.th; b.ph = clamp(b.ph + B.ph - A.ph, 0.06, Math.PI - 0.06); b.r = this.clampR(b.r * (B.r / A.r));
      b.roll += B.roll - A.roll; b.mm = clamp(b.mm * (B.mm / A.mm), 14, 200);
      auto = { a, b };
    }
    this.openDial(null);
    this.rec = { t: 0, auto, path: [{ t: 0, p: copy(pose(), this.cur) }] };
    this.el.classList.add('rec');
    fx('on');
    this.shut.setAttribute('aria-label', 'Stop recording');
    this.shut.style.setProperty('--rec', '0');
  }

  endRec() {
    const R = this.rec;
    if (!R) return;
    this.rec = null;
    this.el.classList.remove('rec');
    fx('off');
    if (R.t < 0.6) { this.shut.style.setProperty('--rec', '0'); return; }    // a tap and a tap again: nothing to keep
    if (R.auto) copy(this.goal, R.auto.a);                                 // after the move, back to its first frame
    this.film(R);
  }

  /** The recorded move at path time s (seconds). */
  at(R, s, out) {
    const P = R.path;
    if (s <= P[0].t) return copy(out, P[0].p);
    for (let i = 1; i < P.length; i++) {
      if (P[i].t >= s) { const a = P[i - 1], b = P[i]; return mix(a.p, b.p, (s - a.t) / Math.max(1e-6, b.t - a.t), out); }
    }
    return copy(out, P[P.length - 1].p);
  }

  async film(R) {
    this.busy = true;
    this.el.classList.add('making');
    this.shut.setAttribute('aria-label', 'Making your loop');
    let made = null;
    try {
      const { film, canFilm } = await import('./film.js');
      if (!(await canFilm())) throw Object.assign(new Error('no encoder'), { quiet: true });
      await fontsReady();
      const D = R.t, { w, h } = this.out, S = this.S;
      const N = T * FPS;
      const Q = this.cutFor(w), dn = this.dunesFor(Q.W, Q.H, T);          // its dunes come round to the same frame every T seconds
      const canvas = layer(w, h), g = canvas.getContext('2d', { alpha: false });
      const tmp = layer(w, h), tg = tmp.getContext('2d', { alpha: false });
      const p = pose();
      // Frame i of the world: the lens out along the move and back, eased at both ends.
      const lensAt = (i) => this.at(R, D * (1 - Math.cos((TAU * (i % N)) / N)) / 2, p);
      const render = (i, into, ig) => {
        const at = lensAt(i);
        if (dn) { dn.d.mood(this.dunesMood(at, this.screenFov(at.mm)), true); dn.d.render(i / FPS, 0); }
        this.frameInto(ig, w, h, at, i ? 1 / FPS : 0, dn);
        this.sign(ig, w, h);
      };
      this.lendFor(w);
      const first = [];
      let still = null;
      try {
        // The first XF frames are kept: the last XF dissolve into them, so the world comes round without a jump.
        for (let i = 0; i < XF; i++) {
          render(i, tmp, tg);
          if (i === 0) { still = layer(w, h); still.getContext('2d').drawImage(tmp, 0, 0); }
          const k = layer(w, h); k.getContext('2d').drawImage(tmp, 0, 0); first.push(k);
        }
        // The film begins XF frames in (it is a loop: where it begins is only where the file starts).
        let score = null;
        try { score = this.shift(await import('./score.js').then((m) => m.renderScore()), XF / FPS); } catch (_) { score = null; }
        const loop = {
          w, h, canvas,
          draw: (t) => {
            const j = Math.round(t * FPS), i = j + XF;
            render(i, canvas, g);
            if (i >= N) {
              const a = (i - N + 1) / (XF + 1);
              g.globalAlpha = a; g.drawImage(first[i - N], 0, 0); g.globalAlpha = 1;
            }
            this.shut.style.setProperty('--rec', (1 - j / N).toFixed(4));
          },
        };
        made = await film({ loop, score, frames: N, fps: FPS, small: w > h ? { w: 512, h: 288 } : { w: 288, h: 512 } });
      } finally {
        S.giveBack();
        if (dn) dn.d.destroy();
        // Safari keeps a canvas's memory until it is sized to nothing, and caps the total: ten held frames are ~80 MB.
        for (const k of first) k.width = k.height = 0;
        tmp.width = tmp.height = 0; canvas.width = canvas.height = 0;
      }
      this.busy = false;
      this.el.classList.remove('making');
      this.result({ kind: 'video', blob: made.blob, still, small: made.small });
    } catch (err) {
      this.busy = false;
      this.el.classList.remove('making');
      this.shut.style.setProperty('--rec', '0');
      if (!err || !err.quiet) console.warn('[slashed] the loop could not be made:', err);
      this.say(err && err.quiet ? 'This browser cannot make video. Photos work.' : 'The loop could not be made on this device.');
      this.setMode(this.mode);
    }
  }

  /** The score turned so it starts `sec` in (the film starts there too). */
  shift(buf, sec) {
    if (!buf) return null;
    const n = buf.length, k = Math.round(sec * buf.sampleRate) % n;
    let out;
    try { out = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate }); } catch (_) { return buf; }
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const a = buf.getChannelData(c), b = out.getChannelData(c);
      b.set(a.subarray(k)); b.set(a.subarray(0, k), n - k);
    }
    return out;
  }

  say(text) {
    let el = this.el.querySelector('.camx-toast');
    if (!el) { el = document.createElement('p'); el.className = 'camx-toast'; el.setAttribute('role', 'status'); this.el.appendChild(el); }
    el.textContent = text;
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  }

  // ------------------------------------------------------------ what was taken

  result({ kind, blob, still, small = null }) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const ext = kind === 'video' ? 'mp4' : 'jpg';
    const url = URL.createObjectURL(blob);
    const file = new File([blob], `wrapped-${kind === 'video' ? 'loop' : 'shot'}-${stamp}.${ext}`, { type: blob.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg') });
    this.shot = { kind, blob, url, file, still, link: null };
    this.media.innerHTML = '';
    let m;
    if (kind === 'video') {
      m = document.createElement('video');
      Object.assign(m, { src: url, loop: true, muted: true, playsInline: true, autoplay: true });
      m.setAttribute('playsinline', '');
      m.setAttribute('aria-label', 'Your loop');
    } else {
      m = document.createElement('img');
      m.src = url; m.alt = 'Your photo';
    }
    this.media.appendChild(m);
    this.media.classList.toggle('wide', this.out.w > this.out.h);
    if (kind === 'video') m.play && m.play().catch(() => {});
    this.note.textContent = '';
    this.outEl.hidden = false;
    requestAnimationFrame(() => this.el.classList.add('out'));
    this.shot.linking = this.publish(this.shot);
    // Into the album on the overview, and to everyone in the party (album.js, through main.js).
    if (this.onShot) try { this.onShot({ kind, blob, still, small, w: this.out.w, h: this.out.h }); } catch (err) { console.warn('[slashed]', err); }
  }

  /**
   * Send the still to /api/snap; its answer is the shot's own address, whose preview is the picture. The preview
   * is 1200 × 630, so the frame is set into it: the picture whole in the middle over a dark, soft copy of itself.
   */
  async publish(shot) {
    try {
      const c = layer(1200, 630), g = c.getContext('2d', { alpha: false }), s = shot.still;
      g.fillStyle = '#060504'; g.fillRect(0, 0, 1200, 630);
      const k = Math.max(1200 / s.width, 630 / s.height);
      g.filter = 'blur(28px) brightness(.45)';
      g.drawImage(s, (1200 - s.width * k) / 2, (630 - s.height * k) / 2, s.width * k, s.height * k);
      g.filter = 'none';
      const f = Math.min(1200 / s.width, 630 / s.height);
      g.drawImage(s, (1200 - s.width * f) / 2, (630 - s.height * f) / 2, s.width * f, s.height * f);
      const body = await toBlob(c, 'image/jpeg', 0.86);
      const r = await fetch('/api/snap', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Kind': shot.kind }, body });
      if (!r.ok) return null;
      const j = await r.json();
      if (!j || !/^[A-Za-z0-9_-]{6,32}$/.test(j.id || '')) return null;
      shot.link = `${location.origin}/s/${j.id}`;
      return shot.link;
    } catch (_) {
      return null;
    }
  }

  caption() { return `Shot in Wrapped ’${String(this.year).slice(2)}. #Wrapped${this.year}`; }

  async share() {
    const S = this.shot;
    if (!S) return;
    // The share sheet needs this tap: what is not ready within a breath goes without (the site's own link).
    const link = S.link || (await Promise.race([S.linking, new Promise((r) => setTimeout(() => r(null), 700))])) || this.site();
    const text = `${this.caption()} ${link}`;
    let can = false;
    try { can = !!(navigator.canShare && navigator.canShare({ files: [S.file] })); } catch (_) { can = false; }
    if (can) {
      try { await navigator.share({ files: [S.file], text }); this.note.textContent = ''; }
      catch (err) { if (err && err.name !== 'AbortError') this.save(); }
      return;
    }
    // A computer: the link on the clipboard, the file in the downloads.
    let copied = false;
    try { await navigator.clipboard.writeText(link); copied = true; } catch (_) { copied = false; }
    this.save(true);
    this.note.textContent = copied ? 'Link copied, file saved. Paste the link anywhere.' : 'Saved to your downloads.';
  }

  save(quiet = false) {
    const S = this.shot;
    if (!S) return;
    const a = document.createElement('a');
    a.href = S.url; a.download = S.file.name;
    document.body.appendChild(a); a.click(); a.remove();
    if (!quiet) this.note.textContent = 'Saved to your downloads.';
  }

  /** Back to the camera, to take another. */
  again() {
    this.el.classList.remove('out');
    setTimeout(() => { if (!this.shot) this.outEl.hidden = true; }, 380);
    this.drop();
    this.shut.style.setProperty('--rec', '0');
  }

  drop() {
    const S = this.shot;
    this.shot = null;
    if (!S) return;
    const v = this.media.querySelector('video');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    setTimeout(() => URL.revokeObjectURL(S.url), 1000);
  }
}
