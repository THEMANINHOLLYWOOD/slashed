// The blade: what the pointer is while the pack is still sealed.
//
// At rest it is a small gold slash. Move it and it turns to face the way it is
// going, lengthens with speed, and leaves a tapering ribbon of light behind it.
// A finger gets the same ribbon and no mark. When the pack is cut, one line of
// light crosses the screen along the stroke, holds for the held instant, then
// drains away the way the hand was going.
//
// It is one 2D canvas over the page, drawn only while there is something to
// draw. Everything is in CSS pixels.

import { GLOW, GLOW_HI } from './gold.js';
const DEEP = '232, 168, 40';   // the gold's shade, as light

const LIFE = 190;                         // how long a piece of the ribbon lasts, ms
const REST = -1.08;                       // the mark's lean when it is still: a forward slash

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const outCubic = (p) => 1 - Math.pow(1 - p, 3);
const inOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/** A curve through the samples, so a fast hand draws an arc and not a row of corners. */
function through(pts) {
  const n = pts.length;
  if (n < 3) return pts;
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = d > 36 ? 5 : d > 14 ? 3 : d > 5 ? 2 : 1;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (p2.x - p0.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (3 * p1.x - p0.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (p2.y - p0.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (3 * p1.y - p0.y - 3 * p2.y + p3.y) * t3),
        a: p1.a + (p2.a - p1.a) * t,
      });
    }
  }
  out.push(pts[n - 1]);
  return out;
}

// A colour for a blade, [r, g, b] (at a party: each player's own), as the three strengths its light is drawn in:
// the halo nearly the colour itself, the body paler, the core almost white. Worked out once per colour.
const TONES = new WeakMap();
const tone = (ink) => {
  if (!Array.isArray(ink) || ink.length !== 3) return null;
  let t = TONES.get(ink);
  if (!t) {
    const mix = (u) => ink.map((v) => Math.round(v + (255 - v) * u)).join(', ');
    t = { halo: mix(0.05), body: mix(0.42), core: mix(0.86) };
    TONES.set(ink, t);
  }
  return t;
};

export class Blade {
  constructor(canvas, { reduced = false } = {}) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.reduced = reduced;
    this.fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    this.armed = false;
    this.pts = [];
    this.p = { x: -100, y: -100, on: false, down: false, over: false, touch: false };
    this.ang = REST; this.sp = 0; this.show = 0;
    this.cuts = []; this.ghost = null;
    this.dirty = false;
    this.shown = true;                    // whether the layer is showing (it is hidden while there is nothing on it)
    this.L = []; this.R = [];             // the two edges of whatever ribbon is being drawn

    const add = (e) => {
      const p = this.p;
      if (e.pointerType === 'touch' && p.down && p.id != null && e.pointerId !== p.id) return;   // the trail follows one finger
      p.touch = e.pointerType === 'touch';
      p.x = e.clientX; p.y = e.clientY;
      p.over = !!(e.target && e.target.closest && e.target.closest('button, a'));
      if (!this.armed || (p.touch && !p.down)) return;
      // Every position the hand passed through, not only the one this frame saw.
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (list && list.length > 1) for (const c of list) this.pts.push({ x: c.clientX, y: c.clientY, t: c.timeStamp || performance.now() });
      else this.pts.push({ x: p.x, y: p.y, t: performance.now() });
      if (this.pts.length > 160) this.pts.splice(0, this.pts.length - 160);
    };
    addEventListener('pointermove', (e) => { this.p.on = true; add(e); }, { passive: true });
    addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; this.p.id = e.pointerId; this.p.on = true; this.p.down = true; this.pts.length = 0; add(e); }, { passive: true });
    const up = (e) => { if (this.p.id != null && e.pointerId !== this.p.id) return; this.p.down = false; if (e.pointerType === 'touch') this.p.on = false; };
    addEventListener('pointerup', up, { passive: true });
    addEventListener('pointercancel', up, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { this.p.on = false; }, { passive: true });
    addEventListener('blur', () => { this.p.on = false; });
    addEventListener('resize', () => this.resize(), { passive: true });
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth; this.h = window.innerHeight; this.dpr = dpr;
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.dirty = true;
  }

  /**
   * The pointer is a blade while this is on (the pack is on screen and still sealed). `ink`, an [r, g, b]: the colour
   * its light takes while it is (a party: yours); without one it is silver.
   */
  arm(on, ink = null) {
    this.armed = !!on;
    this.ink = on ? ink : null;
    if (!on) { this.pts.length = 0; this.ghost = null; }
    document.body.classList.toggle('blade', this.armed && this.fine);
  }

  /** The cut: a line of light along the stroke a→b, across the pack and well past it. */
  cut(ax, ay, bx, by, mx, my, reach, hold = 0.11, ink = null) {
    let dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    // Centred where the stroke passes the pack, so it overshoots both sides alike.
    const t = (mx - ax) * dx + (my - ay) * dy;
    const cx = ax + dx * t, cy = ay + dy * t;
    const half = Math.max(len * 0.7, reach);
    this.cuts.push({ x0: cx - dx * half, y0: cy - dy * half, x1: cx + dx * half, y1: cy + dy * half, t0: performance.now(), hold: hold * 1000, k: 1, w: 1, ink });
    this.ghost = null;
  }

  /**
   * Another cut, straight from a to b, `delay` s from now, at `k` of the light and `w` of the width: several can be
   * in the air at once (the party: everyone at the table slashes the row, each in a colour of their own, `ink`).
   */
  strike(ax, ay, bx, by, { delay = 0, k = 1, w = 1, hold = 0.08, ink = null } = {}) {
    if (this.reduced) return;
    this.cuts.push({ x0: ax, y0: ay, x1: bx, y1: by, t0: performance.now() + delay * 1000, hold: hold * 1000, k, w, ink });
  }

  /** The hint: a ghost of the blade crosses from a to b. */
  hint(ax, ay, bx, by) {
    if (this.reduced) return;
    this.ghost = { x0: ax, y0: ay, x1: bx, y1: by, t0: performance.now() };
  }

  // ---------------------------------------------------------------- drawing

  /** Fill a ribbon along `pts`; `half(i)` is its half-width there. */
  ribbon(pts, half, scale, style, blur = 0, glow = '') {
    const g = this.g, n = pts.length;
    if (n < 2) return;
    const L = this.L, R = this.R;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x, ty = b.y - a.y;
      const d = Math.hypot(tx, ty) || 1;
      tx /= d; ty /= d;
      const w = half(i) * scale;
      L[i * 2] = pts[i].x - ty * w; L[i * 2 + 1] = pts[i].y + tx * w;
      R[i * 2] = pts[i].x + ty * w; R[i * 2 + 1] = pts[i].y - tx * w;
    }
    g.beginPath();
    g.moveTo(L[0], L[1]);
    for (let i = 1; i < n; i++) g.lineTo(L[i * 2], L[i * 2 + 1]);
    for (let i = n - 1; i >= 0; i--) g.lineTo(R[i * 2], R[i * 2 + 1]);
    g.closePath();
    g.shadowBlur = blur * this.dpr; g.shadowColor = glow || 'transparent';
    g.fillStyle = style;
    g.fill();
  }

  /**
   * Light in three weights: a wide soft halo, a gold body, a pale core: the blade is the one gold thing over the
   * silver room. With an `ink` the halo and the body take that colour and the core stays nearly white, so a
   * coloured blade is still a blade of light.
   */
  light(pts, half, k, ink = null) {
    if (k <= 0.004) return;
    const t = tone(ink);
    if (t) {
      this.ribbon(pts, half, 2.3, `rgba(${t.halo}, ${(0.2 * k).toFixed(3)})`, 16, `rgba(${t.halo}, ${(0.9 * k).toFixed(3)})`);
      this.ribbon(pts, half, 1, `rgba(${t.body}, ${(0.86 * k).toFixed(3)})`, 5, `rgba(${t.halo}, ${(0.75 * k).toFixed(3)})`);
      this.ribbon(pts, half, 0.42, `rgba(${t.core}, ${(0.96 * k).toFixed(3)})`);
      return;
    }
    this.ribbon(pts, half, 2.3, `rgba(${GLOW}, ${(0.18 * k).toFixed(3)})`, 16, `rgba(${DEEP}, ${(0.85 * k).toFixed(3)})`);
    this.ribbon(pts, half, 1, `rgba(${GLOW_HI}, ${(0.84 * k).toFixed(3)})`, 5, `rgba(${GLOW}, ${(0.72 * k).toFixed(3)})`);
    this.ribbon(pts, half, 0.42, `rgba(255, 246, 226, ${(0.96 * k).toFixed(3)})`);
  }

  /** A straight blade from (x0, y0) to (x1, y1): pointed at both ends, thickest at `lead` of the way along. */
  lens(x0, y0, x1, y1, w, lead = 0.5) {
    const N = 22, pts = [];
    const pw = Math.log(0.5) / Math.log(clamp(lead, 0.2, 0.92));
    for (let i = 0; i <= N; i++) { const u = i / N; pts.push({ x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u }); }
    return [pts, (i) => w * Math.pow(Math.sin(Math.PI * Math.pow(i / N, pw)), 0.72)];
  }

  render(dt) {
    const g = this.g, p = this.p, now = performance.now();
    const pts = this.pts;
    while (pts.length && now - pts[0].t > LIFE) pts.shift();

    // How fast the hand is going, from the last 70 ms of it.
    let speed = 0, vx = 0, vy = 0;
    if (pts.length > 1) {
      const b = pts[pts.length - 1];
      let a = pts[0];
      for (let i = pts.length - 2; i >= 0; i--) { a = pts[i]; if (b.t - a.t > 70) break; }
      const ms = Math.max(8, b.t - a.t);
      vx = (b.x - a.x) / ms; vy = (b.y - a.y) / ms;
      if (now - b.t < 90) speed = Math.hypot(vx, vy);
    }
    const sp = smooth(0.1, 1.5, speed);
    this.sp += (sp - this.sp) * (1 - Math.exp(-dt * (sp > this.sp ? 34 : 9)));

    const mark = this.armed && this.fine && p.on && !p.over && !p.touch ? 1 : 0;
    this.show += (mark - this.show) * (1 - Math.exp(-dt * 14));

    const live = this.cuts.length || this.ghost || (this.armed && (pts.length > 1 || this.show > 0.01));
    // With nothing on it the layer is hidden, so the page's compositor does not blend a whole screen of nothing over
    // everything else every frame; it shows again on the frame something is drawn.
    if (!live) {
      if (this.dirty) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); this.dirty = false; }
      if (this.shown) { this.c.style.visibility = 'hidden'; this.shown = false; }
      return;
    }
    if (!this.shown) { this.c.style.visibility = ''; this.shown = true; }
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this.dirty = true;
    g.globalCompositeOperation = 'lighter';
    const unit = clamp(Math.min(this.w, this.h) / 760, 0.8, 1.25);

    // The ghost of a blade, showing the move.
    if (this.ghost) {
      const G = this.ghost, k = (now - G.t0) / 820;
      if (k >= 1) this.ghost = null;
      else {
        const head = inOut(clamp(k / 0.82)), tail = inOut(clamp((k - 0.2) / 0.8));
        const [gp, gw] = this.lens(G.x0 + (G.x1 - G.x0) * tail, G.y0 + (G.y1 - G.y0) * tail, G.x0 + (G.x1 - G.x0) * head, G.y0 + (G.y1 - G.y0) * head, 2.6 * unit, 0.8);
        this.light(gp, gw, 0.72 * Math.sin(Math.PI * clamp(k)), this.ink);
      }
    }

    if (this.armed) {
      // The ribbon behind a moving hand.
      if (pts.length > 2 && !this.reduced) {
        for (const q of pts) q.a = (now - q.t) / LIFE;
        const path = through(pts);
        const W = (1.3 + 2.5 * this.sp) * unit;
        this.light(path, (i) => W * Math.pow(1 - clamp(path[i].a), 1.35), 0.12 + 0.88 * this.sp, this.ink);
      }
      // The mark itself.
      if (this.show > 0.01) {
        const to = this.sp > 0.06 ? Math.atan2(vy, vx) : REST;
        // A slash looks the same either way up, so it only ever turns the short way round.
        let d = to - this.ang;
        d -= Math.PI * Math.round(d / Math.PI);
        this.ang += d * (1 - Math.exp(-dt * (this.sp > 0.06 ? 26 : 9)));
        const press = p.down ? 0.82 : 1;
        const half = (12 + 20 * this.sp) * unit * press;
        const cx = Math.cos(this.ang), cy = Math.sin(this.ang);
        // Going fast, it leads: the tip stays ahead of the hand, not centred on it.
        const fwd = Math.cos(Math.atan2(vy, vx) - this.ang) >= 0 ? 1 : -1;
        const ox = p.x - cx * fwd * 12 * this.sp * unit, oy = p.y - cy * fwd * 12 * this.sp * unit;
        const [mp, mw] = this.lens(ox - cx * half, oy - cy * half, ox + cx * half, oy + cy * half, (1.7 + 0.9 * this.sp) * unit * (p.down ? 1.25 : 1));
        this.light(mp, mw, this.show, this.ink);
      }
    }

    // The cuts.
    for (let n = this.cuts.length - 1; n >= 0; n--) {
      const F = this.cuts[n], ms = now - F.t0;
      const T = 62, H = Math.max(T + 30, F.hold), END = H + 300;
      if (ms < 0) continue;
      if (ms >= END) this.cuts.splice(n, 1);
      else {
        const head = outCubic(clamp(ms / T));
        // It lands whole, holds, then drains away the way the hand was going.
        const tail = ms < H ? 0 : inOut(clamp((ms - H) / 230));
        const x0 = F.x0 + (F.x1 - F.x0) * tail, y0 = F.y0 + (F.y1 - F.y0) * tail;
        const x1 = F.x0 + (F.x1 - F.x0) * head, y1 = F.y0 + (F.y1 - F.y0) * head;
        const settle = smooth(T, T + 70, ms);
        const w = (ms < T ? 5.2 : 5.2 - 2.4 * smooth(T, H, ms)) * (1 - smooth(H, END, ms)) * unit * F.w;
        const [fp, fw] = this.lens(x0, y0, x1, y1, w, 0.86 - 0.36 * settle + 0.3 * smooth(H, H + 160, ms));
        const k = (1 - smooth(H + 60, END, ms)) * F.k;
        // A breath of light off the blade over the whole frame, gone in a few frames.
        const wash = 0.06 * F.k * (1 - clamp(ms / 130));
        const t = tone(F.ink), air = t ? t.halo : DEEP;
        if (wash > 0.002) { g.shadowBlur = 0; g.fillStyle = `rgba(${t ? t.core : GLOW_HI}, ${wash.toFixed(3)})`; g.fillRect(0, 0, this.w, this.h); }
        this.ribbon(fp, fw, 7, `rgba(${air}, ${(0.07 * k).toFixed(3)})`, 30, `rgba(${air}, ${(0.7 * k).toFixed(3)})`);
        this.light(fp, fw, k, F.ink);
      }
    }
    g.shadowBlur = 0;
    g.globalCompositeOperation = 'source-over';
  }
}
