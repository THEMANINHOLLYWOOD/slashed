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

import { Dunes } from './dunes.js';
import { wordmark } from './share.js';
import { ic } from './icons.js';
import { fontsReady } from './util.js';

const REC = 5;            // seconds of move recorded
const T = 10;             // the loop: out and back
const FPS = 30;
const XF = 10;            // frames dissolved into the start where the loop wraps
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const rad = (d) => (d * Math.PI) / 180;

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
const pose = () => ({ x: 0, y: 0, z: 0, r: 6, th: 0, ph: 1.2 });
const copy = (a, b) => { a.x = b.x; a.y = b.y; a.z = b.z; a.r = b.r; a.th = b.th; a.ph = b.ph; return a; };
const mix = (a, b, k, out = pose()) => {
  out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
  out.r = a.r * Math.pow(b.r / a.r, k); out.th = a.th + (b.th - a.th) * k; out.ph = a.ph + (b.ph - a.ph) * k;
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
   */
  constructor({ stage, dunes = null, year, hold = () => {}, site = () => location.origin + '/', onClose = null }) {
    this.S = stage;
    this.liveDunes = dunes;
    this.year = year;
    this.hold = hold;
    this.site = site;
    this.onClose = onClose;
    this.on = false;
    this.mode = 'photo';
    this.cur = pose(); this.goal = pose(); this.home = pose();
    this.ptrs = new Map();
    this.keys = new Set();
    this.rec = null;          // the move being recorded: { t, path: [{ t, p }] }
    this.busy = false;
    this.shot = null;         // what was taken: { kind, blob, url, file, still, link }
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      <div class="camx-foot">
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

    el.addEventListener('click', (e) => {
      const m = e.target.closest('[data-m]');
      if (m) return this.setMode(m.dataset.m);
      const c = e.target.closest('[data-c]');
      if (!c) return;
      const a = c.dataset.c;
      if (a === 'close') this.close();
      else if (a === 'shoot') this.shoot();
      else if (a === 'share') this.share();
      else if (a === 'save') this.save();
      else if (a === 'again') this.again();
    });
    // iOS shows :active only where something listens for touches.
    el.addEventListener('touchstart', () => {}, { passive: true });

    const P = this.pad;
    P.addEventListener('pointerdown', (e) => this.down(e));
    P.addEventListener('pointermove', (e) => this.move(e));
    P.addEventListener('pointerup', (e) => this.up(e));
    P.addEventListener('pointercancel', (e) => this.up(e));
    P.addEventListener('contextmenu', (e) => e.preventDefault());
    P.addEventListener('wheel', (e) => { e.preventDefault(); this.goal.r = this.clampR(this.goal.r * Math.exp(e.deltaY * 0.0012)); this.touched(); }, { passive: false });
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
    Object.assign(this.home, { x: look.x, y: look.y, z: look.z, r, th: Math.atan2(d.x, d.z), ph: Math.acos(clamp(d.y / r, -1, 1)) });
    copy(this.cur, this.home); copy(this.goal, this.home);
    this.r0 = r;
    this.fov0 = c.fov;
    this.on = true;
    this.hold(true);
    this.wrap();
    this.fit();
    this.setMode(this.mode);
    document.body.appendChild(this.el);
    document.body.classList.add('cam-on');
    requestAnimationFrame(() => this.el.classList.add('on'));
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.offKey, true);
    window.addEventListener('resize', this.onResize);
    const touch = matchMedia('(pointer: coarse)').matches;
    this.hintEl.textContent = touch ? 'Drag to orbit · pinch to move in · two fingers to slide' : 'Drag to orbit · scroll to move in · right-drag to slide';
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
    this.drop();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.offKey, true);
    window.removeEventListener('resize', this.onResize);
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
    S.paint = (...a) => {
      if (!this.on) return paint.apply(S, a);
      keep.p.copy(c.position); keep.q.copy(c.quaternion); keep.fov = c.fov; keep.focus = S.camFocus; keep.aspect = c.aspect;
      this.place(c, this.drawPose || this.cur, this.drawFov || 0);
      try { return paint.apply(S, a); } finally {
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
  }

  /** Stand the lens at pose `p`. `fov`: the lens for a picture of the frame alone (0: the screen's own). */
  place(c, p, fov) {
    const s = Math.sin(p.ph);
    c.position.set(p.x + p.r * s * Math.sin(p.th), p.y + p.r * Math.cos(p.ph), p.z + p.r * s * Math.cos(p.th));
    c.up.set(0, 1, 0);
    c.lookAt(p.x, p.y, p.z);
    if (fov) c.fov = fov;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // In focus: what it is looking at.
    this.S.camFocus = Math.max(0.05, p.r - ((this.S.look && this.S.look.focus) || 0));
  }

  /** The screen's lens narrowed to the frame inside the marks (the kept picture is exactly what they hold). */
  frameFov() {
    const B = this.box, f = B.h / B.sh;
    return (2 * Math.atan(Math.tan(rad(this.fov0) / 2) * f) * 180) / Math.PI;
  }

  clampR(r) { return clamp(r, this.r0 * 0.12, this.r0 * 4.5); }

  // ------------------------------------------------------------ hands

  touched() {
    if (!this.el.classList.contains('hinted')) { clearTimeout(this.hintT); this.hintT = setTimeout(() => this.el.classList.add('hinted'), 900); }
  }

  down(e) {
    if (this.shot || this.busy) return;
    this.pad.setPointerCapture(e.pointerId);
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey });
    const now = performance.now();
    if (this.ptrs.size === 1) {
      if (this.tapAt && now - this.tapAt < 300) { copy(this.goal, this.home); this.tapAt = 0; }
      else this.tapAt = now;
    }
    this.touched();
  }

  move(e) {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    const G = this.goal;
    if (this.ptrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) this.tapAt = 0;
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
    this.tapAt = 0;
  }

  up(e) { this.ptrs.delete(e.pointerId); }

  /** Slide the point looked at across the screen, by dx, dy CSS pixels. */
  pan(dx, dy) {
    const G = this.goal, k = (G.r * 2 * Math.tan(rad(this.fov0) / 2)) / (innerHeight || 800);
    const rx = Math.cos(G.th), rz = -Math.sin(G.th);                         // the lens's right, on the ground
    const ux = -Math.cos(G.ph) * Math.sin(G.th), uy = Math.sin(G.ph), uz = -Math.cos(G.ph) * Math.cos(G.th);   // its up
    G.x += (-dx * rx + dy * ux) * k; G.y += dy * uy * k; G.z += (-dx * rz + dy * uz) * k;
  }

  // ------------------------------------------------------------ each frame

  step(dt) {
    const G = this.goal, K = this.keys;
    if (K.size && !this.shot) {
      const sp = G.r * 0.9 * dt, f = (K.has('w') || K.has('ArrowUp') ? 1 : 0) - (K.has('s') || K.has('ArrowDown') ? 1 : 0);
      const sd = (K.has('d') || K.has('ArrowRight') ? 1 : 0) - (K.has('a') || K.has('ArrowLeft') ? 1 : 0);
      const up = (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0);
      // Forward moves the whole rig along where the lens looks (on the ground); sideways slides it.
      G.x += (-Math.sin(G.th) * f + Math.cos(G.th) * sd) * sp;
      G.z += (-Math.cos(G.th) * f - Math.sin(G.th) * sd) * sp;
      G.y += up * sp;
    }
    // Recording with nobody steering: the lens drifts by itself, round and a little in.
    if (this.rec && !this.ptrs.size && !K.size) {
      G.th += rad(7) * dt;
      G.r = this.clampR(G.r * Math.exp(-0.035 * dt));
    }
    // Glide toward the goal: the rails under the dolly.
    const k = damp(this.rec ? 3.2 : 5.5, dt), C = this.cur;
    C.x += (G.x - C.x) * k; C.y += (G.y - C.y) * k; C.z += (G.z - C.z) * k;
    C.r *= Math.pow(G.r / C.r, k); C.th += (G.th - C.th) * k; C.ph += (G.ph - C.ph) * k;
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
    this.photo();
  }

  flash() {
    const F = this.flashEl;
    F.classList.remove('go'); void F.offsetWidth; F.classList.add('go');
  }

  /** Draw the stage at w × h with the lens at `p` (stepping the world on by dt), onto `g` over its dunes. */
  frameInto(g, w, h, p, dt, dunes) {
    const S = this.S;
    this.drawPose = p; this.drawFov = this.frameFov();
    try { S.update(dt); } finally { this.drawPose = null; this.drawFov = 0; }
    g.globalAlpha = 1; g.filter = 'none';
    g.fillStyle = '#060504'; g.fillRect(0, 0, w, h);
    if (dunes) {
      const st = getComputedStyle(dunes.el);
      g.globalAlpha = clamp(Number(st.opacity) || 0, 0, 1);
      if (st.filter && st.filter !== 'none') g.filter = st.filter;
      const c = dunes.canvas, s = Math.max(w / c.width, h / c.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(c, (w - c.width * s) / 2, (h - c.height * s) / 2, c.width * s, c.height * s);
      g.globalAlpha = 1; g.filter = 'none';
    }
    g.drawImage(S.renderer.domElement, 0, 0, w, h);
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
    await fontsReady();
    const { w, h } = this.out, S = this.S;
    const out = layer(w, h), g = out.getContext('2d');
    const dn = this.dunesFor(w, h);
    if (dn) dn.d.render(performance.now() / 1000, 0);
    S.lend(w, h);
    try { this.frameInto(g, w, h, this.cur, 0, dn); } finally { S.giveBack(); if (dn) dn.d.destroy(); }
    this.sign(g, w, h);
    const blob = await toBlob(out, 'image/jpeg', 0.93);
    this.busy = false;
    if (!blob) { this.say('The picture could not be made here.'); return; }
    this.result({ kind: 'photo', blob, still: out });
  }

  startRec() {
    this.rec = { t: 0, path: [{ t: 0, p: copy(pose(), this.cur) }] };
    this.el.classList.add('rec');
    this.shut.setAttribute('aria-label', 'Stop recording');
    this.shut.style.setProperty('--rec', '0');
  }

  endRec() {
    const R = this.rec;
    if (!R) return;
    this.rec = null;
    this.el.classList.remove('rec');
    if (R.t < 0.6) { this.shut.style.setProperty('--rec', '0'); return; }    // a tap and a tap again: nothing to keep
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
      const dn = this.dunesFor(w, h, T);           // its dunes come round to the same frame every T seconds
      const canvas = layer(w, h), g = canvas.getContext('2d', { alpha: false });
      const tmp = layer(w, h), tg = tmp.getContext('2d', { alpha: false });
      const p = pose();
      // Frame i of the world: the lens out along the move and back, eased at both ends.
      const lensAt = (i) => this.at(R, D * (1 - Math.cos((TAU * (i % N)) / N)) / 2, p);
      const render = (i, into, ig) => {
        if (dn) dn.d.render(i / FPS, 0);
        this.frameInto(ig, w, h, lensAt(i), i ? 1 / FPS : 0, dn);
        this.sign(ig, w, h);
      };
      S.lend(w, h);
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
        made = await film({ loop, score, frames: N, fps: FPS });
      } finally {
        S.giveBack();
        if (dn) dn.d.destroy();
      }
      this.busy = false;
      this.el.classList.remove('making');
      this.result({ kind: 'video', blob: made.blob, still });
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

  result({ kind, blob, still }) {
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
