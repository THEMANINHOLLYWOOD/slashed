// Slashed — the answer's chart: one figure along the year, in strokes, at any timescale.
//
// The overview's own month chart (hub.js) is twelve buttons. An answer can follow a figure by the day (365 strokes),
// the week (52), the month or the quarter, with the year before behind it, so the answer's chart is drawn here, on a
// canvas, along one axis of the year: each stroke stands at the middle of the days it covers, in the page's colours
// and type (read from the CSS), at the size and place of the page's own bars, so the one can turn into the other.
//
// Nothing pops between two pictures:
//   · the same timescale, another figure: every stroke travels to its new height, left to right, as the page's bars do;
//   · finer: each new stroke starts at the height of the one it was part of and settles to its own (a month breaks
//     into its weeks); coarser: the strokes flatten into the one they become, which then rises to its own height.
//     The strokes leaving fade as they go, and the labels under them cross over when they change (months, quarters).
//   · interrupted, it carries on from wherever everything stands at that instant.
//
// A pointer along it reads any stroke out above it (when, how much, the year before), a finger drawn across it does
// the same, a tap keeps one read out, and so do the arrow keys (it is a slider to a screen reader). One stroke can
// stand open (a month opened under the chart): it is lit and the others step back for it.
//
//   const c = new TimeChart(box)
//   c.show(state, { live, done })
//      state: { key, spans[[from, to]] (fractions of the year), h[] (0–1), g[] | null (the year before, 0–1), pk,
//               focus (a stroke to read out, or -1), labels[{ c, a, b, text }], head (room kept over the tallest, px),
//               name, read(i) → { when, value, was } }
//      `done` runs once it has settled.
//   c.open(i, live)      the stroke that stands open (-1: none)
//   c.onTap = (i) => …   a tap or a click on stroke i, or Enter on it: true if it was answered (else it is kept read out)
//   c.onPin = (i) => …   the stroke kept read out has changed (-1: none)
//   c.destroy()          it is off the page for good
//
// Used by the overview's chart (yearchart.js), which the page's ask borrows (lens.js).

import { esc } from './util.js';

const DUR = 950, FADE = 320, STAG = 320;

/** cubic-bezier(.66, 0, .2, 1), the page's curve for things travelling between two places (hub.js IO). */
const EASE = (() => {
  const x1 = 0.66, y1 = 0, x2 = 0.2, y2 = 1;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Yt = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = X(t) - x, d = dX(t); if (Math.abs(e) < 1e-5) return Yt(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) { const v = X(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return Yt(t);
  };
})();
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, k) => a + (b - a) * k;

// Colours as the stylesheet gives them, as [r, g, b, a], so they can be mixed.
const probe = document.createElement('canvas').getContext('2d');
function rgb(c) {
  probe.fillStyle = '#000';
  probe.fillStyle = c;
  const s = String(probe.fillStyle);
  if (s[0] === '#') return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 1];
  const m = (s.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
  return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1];
}
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
const css = (c, alpha = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${Math.max(0, Math.min(1, c[3] * alpha)).toFixed(3)})`;

/** The first span that ends after `f` (spans are in order and touch). */
function first(spans, f) {
  let lo = 0, hi = spans.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (spans[mid][1] <= f) lo = mid + 1; else hi = mid; }
  return lo;
}
/** Each new span's height: the old heights over the same days, each as much as it covers. */
function resample(os, ov, ns) {
  return ns.map(([a, b]) => {
    let s = 0, w = 0;
    for (let k = first(os, a); k < os.length && os[k][0] < b; k++) {
      const o = Math.min(b, os[k][1]) - Math.max(a, os[k][0]);
      if (o > 0) { s += o * (ov[k] || 0); w += o; }
    }
    return w ? s / w : 0;
  });
}

export class TimeChart {
  /** `box`: the element to draw in (lens.css .lz-plot: its height, its padding, and its font for the labels). */
  constructor(box) {
    this.box = box;
    this.cv = document.createElement('canvas');
    this.cv.setAttribute('aria-hidden', 'true');
    this.tip = document.createElement('p');
    this.tip.className = 'yc-read';
    this.tip.setAttribute('aria-hidden', 'true');
    box.append(this.cv, this.tip);
    this.ctx = this.cv.getContext('2d');
    this.main = null;        // the strokes standing now, and where each set out from
    this.ghosts = [];        // strokes on their way out
    this.axis = null;        // the labels under them…
    this.axisWas = null;     // …and the ones they replaced, fading
    this.sel = -1;           // the stroke read out
    this.pinned = false;     // kept read out (a tap, a click, the keys), not just under the pointer
    this.op = { a: -1, b: -1, t0: -1e5, d0: 0 };   // the stroke standing open, and the one that was, as it changes
    this.onTap = null;
    this.onPin = null;
    this.touch = null;
    this.raf = 0;
    this.done = null;
    this.W = 0;
    this.H = 0;
    this.measure();
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(() => { this.measure(); this.draw(); this.place(); });
      this.ro.observe(box);
    }
    this.bind();
  }

  destroy() {
    if (this.ro) this.ro.disconnect();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.done = null;
  }

  /** Its size, its padding, its type and its colours, as the stylesheet has them now. */
  measure() {
    const B = this.box, cs = getComputedStyle(B);
    const v = (n, f) => cs.getPropertyValue(n).trim() || f;
    this.padL = parseFloat(cs.paddingLeft) || 0;
    this.padR = parseFloat(cs.paddingRight) || 0;
    this.fs = parseFloat(cs.fontSize) || 9.5;
    this.font = `${cs.fontWeight || 500} ${this.fs}px ${cs.fontFamily || 'monospace'}`;
    this.col = {
      bar: rgb('rgba(245, 239, 226, .22)'), was: rgb('rgba(245, 239, 226, .13)'), line: rgb('rgba(245, 239, 226, .3)'),
      gold: rgb(v('--gold', '#e8e2d4')), ink: rgb(v('--ink', '#f5efe2')), ink3: rgb(v('--ink-3', 'rgba(245, 239, 226, .4)')),
    };
    const W = B.clientWidth, H = B.clientHeight;
    if (!W || !H) { this.W = 0; return; }
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (W !== this.W || H !== this.H || dpr !== this.dpr) {
      this.cv.width = Math.round(W * dpr);
      this.cv.height = Math.round(H * dpr);
    }
    this.W = W;
    this.H = H;
    this.dpr = dpr;
  }

  // ------------------------------------------------------------------ what it shows

  /** A set of strokes setting out from `from` (heights, the year before, the peak's light, alpha, room overhead). */
  layer(st, t0, from = {}) {
    const n = st.h.length;
    return {
      st, n, t0, c: st.spans.map(([a, b]) => (a + b) / 2),
      wait: from.wait || 0, stag: from.stag ?? STAG,
      h0: from.h || st.h.slice(),
      g0: from.g || (st.g ? st.g.slice() : new Array(n).fill(0)),
      p0: from.p || st.h.map((_, i) => (i === st.pk ? 1 : 0)),
      ga0: from.ga ?? (st.g ? 1 : 0), a0: from.a ?? 1, head0: from.head ?? st.head,
    };
  }

  /** Where every stroke of a set stands at time `t`. */
  at(L, t) {
    const n = L.n, h = new Array(n), g = new Array(n), p = new Array(n), S = L.st;
    for (let i = 0; i < n; i++) {
      const k = EASE(clamp01((t - L.t0 - L.wait - L.c[i] * L.stag) / DUR));
      h[i] = lerp(L.h0[i], S.h[i], k);
      g[i] = lerp(L.g0[i], S.g ? S.g[i] : 0, k);
      p[i] = lerp(L.p0[i], i === S.pk ? 1 : 0, k);
    }
    const e = EASE(clamp01((t - L.t0) / DUR));
    return { h, g, p, ga: lerp(L.ga0, S.g ? 1 : 0, e), a: lerp(L.a0, 1, clamp01((t - L.t0) / FADE)), head: lerp(L.head0, S.head, e) };
  }

  /** Turn into `st`: from where it stands, or at once (`live` false, or nothing drawn yet). */
  show(st, { live = true, done = null } = {}) {
    const t = performance.now(), L = this.main, was = L && L.st;
    const same = !!was && was.key === st.key && was.spans.length === st.spans.length;
    this.done = done;
    if (!L || !live || !this.W) {
      this.main = this.layer(st, t - 1e5);
      this.ghosts = [];
    } else {
      const cur = this.at(L, t);
      if (same) {
        this.main = this.layer(st, t, { h: cur.h, g: cur.g, p: cur.p, ga: cur.ga, a: cur.a, head: cur.head });
      } else {
        const h0 = resample(was.spans, cur.h, st.spans), g0 = resample(was.spans, cur.g, st.spans);
        // What goes flattens into what replaces it, and fades.
        const hTo = L.c.map((c) => h0[first(st.spans, c)]);
        this.ghosts.push({ c: L.c, h: cur.h, hTo, g: cur.g, ga: cur.ga, p: cur.p, t0: t, a0: cur.a });
        this.main = this.layer(st, t, { h: h0, g: g0, p: new Array(st.h.length).fill(0), ga: cur.ga, a: 0, head: cur.head, wait: 160, stag: 260 });
      }
    }
    this.axisTo(st, t, live && !!L && !!this.W);
    if (!same) { this.sel = -1; this.pinned = false; }
    if (st.focus != null && st.focus >= 0) { this.sel = st.focus; this.pinned = true; }
    this.aria();
    this.place();
    this.kick();
  }

  /** The stroke standing open (-1: none): it lights, and the others step back for it; or, `live` false, at once. */
  open(i, live = true) {
    const O = this.op;
    if (i === O.b) return;
    const t = performance.now();
    this.op = { a: O.b, b: i, t0: live && this.main ? t : t - 1e5, d0: this.openAt(t).dim };
    this.kick();
  }
  /** How far the open stroke has lit, the one before it gone out, and the rest stepped back, at time `t`. */
  openAt(t) {
    const O = this.op, k = EASE(clamp01((t - O.t0) / 520));
    return { a: O.a, b: O.b, wa: O.a >= 0 && O.a !== O.b ? 1 - k : 0, wb: O.b >= 0 ? k : 0, dim: lerp(O.d0, O.b >= 0 ? 1 : 0, k) };
  }

  /** The labels under the strokes: the same ones relight; others cross over. */
  axisTo(st, t, live) {
    const L = st.labels, lit = this.litOf(st), A = this.axis;
    const same = !!A && A.L.map((x) => x.text).join() === L.map((x) => x.text).join();
    if (A && live) {
      const cur = this.axisAt(A, t);
      if (same) this.axis = { L, lit, t0: t, w0: cur.w, a0: cur.a };
      else {
        this.axisWas = { L: A.L, w: cur.w, t0: t, a0: cur.a };
        this.axis = { L, lit, t0: t, w0: L.map(() => 0), a0: 0 };
      }
    } else {
      this.axis = { L, lit, t0: t - 1e5, w0: L.map((_, i) => (i === lit ? 1 : 0)), a0: 1 };
      this.axisWas = null;
    }
  }
  axisAt(A, t) {
    const k = EASE(clamp01((t - A.t0) / DUR));
    return { w: A.L.map((_, i) => lerp(A.w0[i], i === A.lit ? 1 : 0, k)), a: lerp(A.a0, 1, clamp01((t - A.t0) / (FADE * 1.4))) };
  }
  /** The label under the highest stroke. */
  litOf(st) {
    if (!(st.pk >= 0)) return -1;
    const [a, b] = st.spans[st.pk], c = (a + b) / 2;
    return st.labels.findIndex((x) => c >= x.a && c < x.b);
  }

  // ------------------------------------------------------------------ drawing

  kick() { if (!this.raf) this.raf = requestAnimationFrame(() => this.tick()); }

  tick() {
    this.raf = 0;
    const t = performance.now();
    this.ghosts = this.ghosts.filter((G) => t - G.t0 < FADE);
    if (this.axisWas && t - this.axisWas.t0 >= FADE) this.axisWas = null;
    this.draw(t);
    if (this.busy(t)) this.kick();
    else { const d = this.done; this.done = null; if (d) d(); }
  }

  busy(t) {
    const L = this.main;
    if (!L) return false;
    return this.ghosts.length > 0 || !!this.axisWas || t < L.t0 + L.wait + L.stag + DUR || (!!this.axis && t < this.axis.t0 + DUR) || t < this.op.t0 + 520;
  }

  draw(t = performance.now()) {
    const L = this.main;
    if (!L || !this.W || !this.box.isConnected) return;
    const { ctx, W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cur = this.at(L, t), op = this.openAt(t);
    // The page's bars: they stand on a line 12px over their labels, and the tallest reaches the top less `head`.
    const geo = { x0: this.padL, iw: W - this.padL - this.padR, base: H - this.fs - 12, full: H - 22 - cur.head };
    for (const G of this.ghosts) {
      const k = clamp01((t - G.t0) / FADE), e = EASE(k);
      this.paint(G.c, G.h.map((v, i) => lerp(v, G.hTo[i], e)), G.g, G.p, G.ga, G.a0 * (1 - e), geo, -1, null);
    }
    this.paint(L.c, cur.h, cur.g, cur.p, cur.ga, cur.a, geo, this.sel, op);
    this.paintAxis(t, geo, op);
    // The stroke read out: a hairline from its top up to the words over it.
    if (this.sel >= 0 && this.sel < L.n && this.tip.classList.contains('on')) {
      const x = Math.round(geo.x0 + L.c[this.sel] * geo.iw) + 0.5, top = geo.base - Math.max(2, cur.h[this.sel] * geo.full) - 6;
      const from = this.tip.offsetTop + this.tip.offsetHeight + 6;
      if (top > from) {
        ctx.strokeStyle = css(this.col.ink, 0.28);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, from);
        ctx.lineTo(x, top);
        ctx.stroke();
      }
    }
  }

  /** One set of strokes, with the year before behind them; `op`, the one standing open, lit, and the rest stepped back. */
  paint(c, h, g, p, ga, alpha, geo, sel, op) {
    if (alpha <= 0.002) return;
    const { ctx } = this, n = c.length, { x0, iw, base, full } = geo;
    const ow = (i) => (!op ? 0 : i === op.b ? op.wb : i === op.a ? op.wa : 0), back = op ? 1 - 0.45 * op.dim : 1;
    const sp = iw / n;
    const w = n <= 12 ? 3 : n <= 60 ? Math.max(1.5, Math.min(3, sp * 0.42)) : Math.max(0.8, Math.min(2, sp * 0.62));
    const r = Math.min(w / 2, 1.5);
    const bar = (x, y, bw, bh) => { if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, r); else ctx.rect(x, y, bw, bh); };
    // The year before: a fainter stroke just behind each where there is room, else a faint line through its tops.
    if (g && ga > 0.002) {
      if (sp >= 12) {
        ctx.fillStyle = css(this.col.was, alpha * ga * back);
        ctx.beginPath();
        for (let i = 0; i < n; i++) { const hp = Math.max(2, g[i] * full); bar(x0 + c[i] * iw - 5.5 - w / 2, base - hp, w, hp); }
        ctx.fill();
      } else {
        ctx.strokeStyle = css(this.col.line, alpha * ga * back);
        ctx.lineWidth = 1;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < n; i++) { const x = x0 + c[i] * iw, y = base - Math.max(1, g[i] * full); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      }
    }
    // Plain strokes together; the lit ones (the highest, the one read out) one by one over them.
    ctx.fillStyle = css(this.col.bar, alpha * back);
    ctx.beginPath();
    const lit = [];
    for (let i = 0; i < n; i++) {
      if (p[i] > 0.002 || i === sel || ow(i) > 0.002) { lit.push(i); continue; }
      const hp = Math.max(2, h[i] * full);
      bar(x0 + c[i] * iw - w / 2, base - hp, w, hp);
    }
    ctx.fill();
    for (const i of lit) {
      const hp = Math.max(2, h[i] * full), o = i === sel ? 1 : ow(i);
      ctx.fillStyle = css(mix(mix(this.col.bar, this.col.gold, p[i]), this.col.ink, o), alpha * lerp(back, 1, o));
      ctx.beginPath();
      bar(x0 + c[i] * iw - w / 2, base - hp, w, hp);
      ctx.fill();
    }
  }

  paintAxis(t, geo, op) {
    const { ctx } = this;
    ctx.font = this.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const y = this.H - this.fs / 2;
    const L = this.main, at = (i) => (i >= 0 && L && i < L.n ? L.c[i] : -1), selC = at(this.sel), oa = at(op.a), ob = at(op.b);
    const back = 1 - 0.45 * op.dim;
    const one = (A, w, a) => A.L.forEach((x, i) => {
      const has = (c) => c >= x.a && c < x.b, o = has(selC) ? 1 : has(ob) ? op.wb : has(oa) ? op.wa : 0;
      ctx.fillStyle = css(mix(mix(this.col.ink3, this.col.gold, w[i]), this.col.ink, o), a * lerp(back, 1, o));
      ctx.fillText(x.text, geo.x0 + x.c * geo.iw, y);
    });
    if (this.axisWas) { const W = this.axisWas, k = clamp01((t - W.t0) / FADE); one(W, W.w, W.a0 * (1 - k)); }
    if (this.axis) { const cur = this.axisAt(this.axis, t); one(this.axis, cur.w, cur.a); }
  }

  // ------------------------------------------------------------------ reading it

  /** The stroke under `x` (client px). */
  under(clientX) {
    const L = this.main;
    if (!L || !this.W) return -1;
    const r = this.box.getBoundingClientRect();
    const f = (clientX - r.left - this.padL) / Math.max(1, this.W - this.padL - this.padR);
    return first(L.st.spans, Math.max(0, Math.min(0.999999, f)));
  }

  select(i) {
    if (i === this.sel) return;
    this.sel = i;
    this.aria();
    this.place();
    this.kick();
  }

  /** Keep stroke `i` read out (-1: let it go), and say so to whoever is following. */
  pin(i) {
    const was = this.pinned ? this.sel : -1;
    this.pinned = i >= 0;
    this.select(i);
    if (i !== was && this.onPin) this.onPin(i);
  }
  /** A tap on a stroke: whoever holds the chart may answer it; if not, the stroke is kept read out, or let go. */
  tapped(i, touch) {
    if (i < 0) return;
    if (this.onTap && this.onTap(i)) return;
    if (this.pinned && this.sel === i) { this.pinned = false; if (touch) this.select(-1); if (this.onPin) this.onPin(-1); } else this.pin(i);
  }

  /** The words over the stroke read out, centred on it and kept on the page. */
  place() {
    const T = this.tip, L = this.main;
    if (this.sel < 0 || !L || this.sel >= L.n || !this.W) { T.classList.remove('on'); return; }
    const r = L.st.read(this.sel);
    T.innerHTML = `<b>${esc(r.when)}</b>${esc(r.value)}${r.was ? `<em>${esc(r.was)}</em>` : ''}`;
    T.classList.add('on');
    const x = this.padL + L.c[this.sel] * (this.W - this.padL - this.padR), w = T.offsetWidth;
    T.style.translate = `${Math.round(Math.max(6, Math.min(this.W - w - 6, x - w / 2)))}px 0`;
  }

  aria() {
    const B = this.box, L = this.main;
    if (!L) return;
    const i = this.sel >= 0 ? this.sel : Math.max(0, L.st.pk), r = L.st.read(i);
    B.setAttribute('aria-label', L.st.name);
    B.setAttribute('aria-valuemin', '1');
    B.setAttribute('aria-valuemax', String(L.n));
    B.setAttribute('aria-valuenow', String(i + 1));
    B.setAttribute('aria-valuetext', `${this.sel >= 0 ? '' : 'Highest: '}${r.when}, ${r.value}${r.was ? `; ${r.was}` : ''}`);
  }

  bind() {
    const B = this.box;
    B.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, scrub: false }; });
    B.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { if (!this.pinned) this.select(this.under(e.clientX)); return; }
      const T = this.touch;
      if (!T || T.id !== e.pointerId) return;
      const dx = Math.abs(e.clientX - T.x);
      if (!T.scrub && dx > 8 && dx > Math.abs(e.clientY - T.y)) T.scrub = true;
      if (T.scrub) this.pin(this.under(e.clientX));
    });
    B.addEventListener('pointerup', (e) => {
      const i = this.under(e.clientX);
      if (e.pointerType === 'mouse') { if (e.button === 0) this.tapped(i, false); return; }
      const T = this.touch;
      this.touch = null;
      if (!T || T.scrub) return;
      this.tapped(i, true);
    });
    B.addEventListener('pointercancel', () => { this.touch = null; });
    B.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.pinned) this.select(-1); });
    B.addEventListener('keydown', (e) => {
      const L = this.main;
      if (!L) return;
      const n = L.n, k = e.key, step = Math.max(1, Math.round(n / 12));
      if (k === 'Escape') {
        if (this.sel < 0) return;
        this.pin(-1);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        // Nothing read out yet: the highest is, first (the arrows start from it too). Then Enter is a tap on it.
        if (this.sel < 0) { this.pin(Math.max(0, L.st.pk)); return; }
        if (this.onTap && this.onTap(this.sel)) return;
        if (!this.pinned) this.pin(this.sel);
        return;
      }
      let i = this.sel < 0 ? Math.max(0, L.st.pk) : this.sel;
      if (k === 'ArrowRight' || k === 'ArrowUp') i += this.sel < 0 ? 0 : 1;
      else if (k === 'ArrowLeft' || k === 'ArrowDown') i -= this.sel < 0 ? 0 : 1;
      else if (k === 'PageUp') i += step;
      else if (k === 'PageDown') i -= step;
      else if (k === 'Home') i = 0;
      else if (k === 'End') i = n - 1;
      else return;
      e.preventDefault();
      this.pin(Math.max(0, Math.min(n - 1, i)));
    });
  }
}
