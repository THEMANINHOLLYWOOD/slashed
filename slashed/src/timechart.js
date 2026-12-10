// Wrapped — the year's chart: one figure along the year, in bars, at any timescale.
//
// The overview's chart (yearchart.js) follows a figure by the day (365 bars), the week (52), the month or the quarter,
// with the year before as a line over it, and the page's ask borrows it for its answers. It is drawn here, on a
// canvas, along one axis of the year: each bar stands at the middle of the days it covers, as wide as there is room
// for (wide by the month and the quarter, close together by the week, touching by the day), in the page's colours
// and type (read from the CSS). A scale runs up its left side, faint lines across it at round figures, and the
// average lies across it as a dashed line with its figure, so a bar's height means something at a glance. Where one
// to three bars stand far over all the rest (one huge day), the scale is set by the rest and those few run off the
// top with a break under it, the highest with its figure over it, so they do not flatten the year. The average's
// figure and the year before's name stand at opposite ends of their lines, wherever the bars leave room.
//
// Nothing pops between two pictures:
//   · the same timescale, another figure: every bar grows or shrinks to its new height, left to right;
//   · finer: each new bar starts at the height of the one it was part of and settles to its own (a month breaks
//     into its weeks); coarser: the bars flatten into the one they become, which then rises to its own height.
//     The bars leaving fade as they go, and the labels under them cross over when they change (months, quarters);
//   · the scale slides to its new round figures with them (lines it no longer has fade on their way, new ones come
//     in on theirs), the average line travels to its new height (its old figure lifting away as the new one rises
//     in), and the year before rises out of the baseline; what is written on the bars leaving fades with them;
//   · interrupted, it carries on from wherever everything stands at that instant.
//
// A pointer along it reads any bar out above it (when, how much, the year before), a finger drawn across it does
// the same, a tap keeps one read out, and so do the arrow keys (it is a slider to a screen reader). One bar can
// stand open (a month opened under the chart): it is lit and the others step back for it.
//
//   const c = new TimeChart(box)
//   c.show(state, { live, done })
//      state: { key, spans[[from, to]] (fractions of the year), h[] (0–1), g[] | null (the year before, 0–1), pk,
//               focus (a bar to read out, or -1), labels[{ c, a, b, text }], head (room kept over the tallest, px),
//               unit (its kind of figure: the scale slides between two of a kind, and crosses over between kinds),
//               ticks[{ v, f, text }] (the scale's round figures; f, as a share of the full height),
//               avg { f, text } | null, was (what the year before's line is called), over (the highest bar's figure
//               when it runs over the top, else ''), name, read(i) → { when, value, was } }
//      `done` runs once it has settled.
//   c.open(i, live)      the bar that stands open (-1: none)
//   c.onTap = (i) => …   a tap or a click on bar i, or Enter on it: true if it was answered (else it is kept read out)
//   c.onPin = (i) => …   the bar kept read out has changed (-1: none)
//   c.destroy()          it is off the page for good
//
// Used by the overview's chart (yearchart.js), which the page's ask borrows (lens.js).

import { esc } from './util.js';
import { fx } from './sound.js';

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
    this.main = null;        // the bars standing now, and where each set out from
    this.ghosts = [];        // bars on their way out
    this.axis = null;        // the labels under them…
    this.axisWas = null;     // …and the ones they replaced, fading
    this.sel = -1;           // the bar read out
    this.pinned = false;     // kept read out (a tap, a click, the keys), not just under the pointer
    this.op = { a: -1, b: -1, t0: -1e5, d0: 0 };   // the bar standing open, and the one that was, as it changes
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
    const gold = rgb(v('--gold', '#e2ad55')), silver = rgb(v('--silver', '#d3d8e0')), ink = rgb(v('--ink', '#f5efe2'));
    const a = (c, k) => [c[0], c[1], c[2], k];
    this.col = {
      // A bar: a faint body under a brighter top edge (by the day, where they touch, the body alone, a little brighter).
      body: rgb('rgba(245, 239, 226, .12)'), edge: rgb('rgba(245, 239, 226, .5)'), dense: rgb('rgba(245, 239, 226, .26)'),
      // …the highest in the light; the one read out, or open, in the ink.
      goldBody: a(gold, 0.3), goldEdge: gold, inkBody: a(ink, 0.3), inkEdge: ink,
      grid: rgb('rgba(245, 239, 226, .07)'), floor: rgb('rgba(245, 239, 226, .16)'), was: rgb('rgba(245, 239, 226, .7)'),
      gold, silver, ink, ink2: rgb(v('--ink-2', 'rgba(245, 239, 226, .62)')), ink3: rgb(v('--ink-3', 'rgba(245, 239, 226, .4)')),
    };
    // The scale's figures stand in a margin of their own, as wide as the widest of them.
    this.ctx.font = this.font;
    this.gut = Math.ceil(this.ctx.measureText('$000K').width) + 10;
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

  /** A set of bars setting out from `from` (heights, the year before, the peak's light, alpha, room overhead). */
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

  /** Where every bar of a set stands at time `t`. */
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
        this.ghosts.push({ c: L.c, h: cur.h, hTo, g: cur.g, ga: cur.ga, p: cur.p, t0: t, a0: cur.a, st: was, end: !!this.avgSide });
        this.main = this.layer(st, t, { h: h0, g: g0, p: new Array(st.h.length).fill(0), ga: cur.ga, a: 0, head: cur.head, wait: 160, stag: 260 });
      }
    }
    this.axisTo(st, t, live && !!L && !!this.W);
    this.gridTo(st, t, live && !!L && !!this.W);
    if (!same) { this.sel = -1; this.pinned = false; }
    if (st.focus != null && st.focus >= 0) { this.sel = st.focus; this.pinned = true; }
    this.aria();
    this.place();
    this.kick();
  }

  /** The bar standing open (-1: none): it lights, and the others step back for it; or, `live` false, at once. */
  open(i, live = true) {
    const O = this.op;
    if (i === O.b) return;
    const t = performance.now();
    this.op = { a: O.b, b: i, t0: live && this.main ? t : t - 1e5, d0: this.openAt(t).dim };
    this.kick();
  }
  /** How far the open bar has lit, the one before it gone out, and the rest stepped back, at time `t`. */
  openAt(t) {
    const O = this.op, k = EASE(clamp01((t - O.t0) / 520));
    return { a: O.a, b: O.b, wa: O.a >= 0 && O.a !== O.b ? 1 - k : 0, wb: O.b >= 0 ? k : 0, dim: lerp(O.d0, O.b >= 0 ? 1 : 0, k) };
  }

  /**
   * The scale up the side and the average across: from where they stand to `st`'s. Between two figures of a kind the
   * lines slide to where their figures now fall (the ones it no longer has go on sliding as they fade; new ones arrive
   * from where they would have stood); between kinds the old set fades where it is and the new comes in.
   */
  gridTo(st, t, live) {
    const G = this.grid, ticks = st.ticks || [], avg = st.avg || null;
    if (!G || !live) {
      this.grid = { unit: st.unit, t0: t - 1e5, ticks: ticks.map((x) => ({ text: x.text, v: x.v, f0: x.f, f1: x.f, a0: 1, a1: 1 })),
        avg: avg ? { f0: avg.f, f1: avg.f, a0: 1, a1: 1, text: avg.text, was: '' } : null };
      return;
    }
    const cur = this.gridAt(t), kind = G.unit === st.unit;
    // The figure the full height stands for, before and after: how far up a line of the one would stand in the other.
    const topOf = (list) => { const x = list.find((y) => y.f > 0 && y.a1 !== 0); return x ? x.v / x.f : 0; };
    const top0 = topOf(cur.ticks), top1 = topOf(ticks);
    const next = ticks.map((x) => {
      const o = kind && cur.ticks.find((y) => y.text === x.text && y.a1 > 0);
      return o ? { text: x.text, v: x.v, f0: o.f, f1: x.f, a0: o.a, a1: 1 } : { text: x.text, v: x.v, f0: kind && top0 ? x.v / top0 : x.f, f1: x.f, a0: 0, a1: 1 };
    });
    for (const y of cur.ticks) {
      if (y.a < 0.01 || next.some((x) => x.text === y.text)) continue;
      next.push({ text: y.text, v: y.v, f0: y.f, f1: kind && top1 ? y.v / top1 : y.f, a0: y.a, a1: 0 });
    }
    const A = cur.avg;
    this.grid = {
      unit: st.unit, t0: t, ticks: next,
      avg: avg || A ? {
        f0: A ? A.f : avg.f, f1: avg ? avg.f : A.f, a0: A ? A.a : 0, a1: avg ? 1 : 0,
        text: avg ? avg.text : A.text, was: A && avg && A.text !== avg.text ? A.text : '', l0: !!this.avgSide,
      } : null,
    };
  }
  /** Where the scale's lines and the average stand at time `t`, and how far in they are. */
  gridAt(t) {
    const G = this.grid;
    if (!G) return { ticks: [], avg: null };
    const k = EASE(clamp01((t - G.t0) / DUR)), kin = clamp01((t - G.t0 - 120) / (FADE * 1.6)), kout = clamp01((t - G.t0) / FADE);
    const fade = (a0, a1) => (a1 > a0 ? lerp(a0, a1, kin) : lerp(a0, a1, kout));
    const ticks = G.ticks.map((x) => ({ text: x.text, v: x.v, f: lerp(x.f0, x.f1, k), a: fade(x.a0, x.a1), a1: x.a1 }));
    const V = G.avg;
    return { ticks, avg: V ? { f: lerp(V.f0, V.f1, k), a: fade(V.a0, V.a1), text: V.text, was: V.was, l0: V.l0, kt: kin } : null };
  }

  /** The labels under the bars: the same ones relight; others cross over. */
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
  /** The label under the highest bar. */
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
    if (this.grid && t - this.grid.t0 >= DUR) this.grid.ticks = this.grid.ticks.filter((x) => x.a1 > 0);
    this.draw(t);
    if (this.busy(t)) this.kick();
    else { const d = this.done; this.done = null; if (d) d(); }
  }

  busy(t) {
    const L = this.main;
    if (!L) return false;
    return this.ghosts.length > 0 || !!this.axisWas || t < L.t0 + L.wait + L.stag + DUR || (!!this.axis && t < this.axis.t0 + DUR) || t < this.op.t0 + 520 || (!!this.grid && t < this.grid.t0 + DUR + 120);
  }

  /** Where the bars stand: after the scale's margin, on a line 12px over their labels, the full height less `head`. */
  geo(head) {
    const x0 = this.padL + this.gut;
    return { x0, iw: Math.max(1, this.W - x0 - this.padR), base: this.H - this.fs - 12, full: this.H - 22 - head };
  }

  draw(t = performance.now()) {
    const L = this.main;
    if (!L || !this.W || !this.box.isConnected) return;
    const { ctx, W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cur = this.at(L, t), op = this.openAt(t), geo = this.geo(cur.head), grid = this.gridAt(t);
    const back = 1 - 0.45 * op.dim;
    this.paintGrid(grid, geo, back);
    for (const G of this.ghosts) {
      const k = clamp01((t - G.t0) / FADE), e = EASE(k);
      const h = G.h.map((v, i) => lerp(v, G.hTo[i], e));
      this.paint(G.c, h, G.p, G.a0 * (1 - e), geo, -1, null);
      this.paintWas(G.c, G.g, G.ga * G.a0 * (1 - e) * back, geo, G.st.was || '', G.end);
      this.paintOver(G.c, h, G.st, G.a0 * (1 - e) * back, geo);
    }
    this.paint(L.c, cur.h, cur.p, cur.a, geo, this.sel, op);
    // The average's figure and the year before's name stand at opposite ends, so they never sit on each other.
    const avgLeft = (this.avgSide = this.avgLeft(grid.avg, geo, L));
    this.paintAvg(grid.avg, geo, back, avgLeft);
    this.paintWas(L.c, cur.g, cur.ga * cur.a * back, geo, L.st.was || '', avgLeft);
    if (this.sel < 0) this.paintOver(L.c, cur.h, L.st, cur.a * back, geo);
    this.paintAxis(t, geo, op);
    // The bar read out: a hairline from its top up to the words over it.
    if (this.sel >= 0 && this.sel < L.n && this.tip.classList.contains('on')) {
      const x = Math.round(geo.x0 + L.c[this.sel] * geo.iw) + 0.5, top = geo.base - Math.max(2, Math.min(1, cur.h[this.sel]) * geo.full) - 6;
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

  /** Words on the canvas in the page's small type: mono, spaced out a little (where the canvas can space letters). */
  type(align, base = 'middle') {
    const { ctx } = this;
    ctx.font = this.font;
    ctx.textAlign = align;
    ctx.textBaseline = base;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  /** The scale: the floor the bars stand on, faint lines at round figures, and the figures in the margin. */
  paintGrid(grid, geo, back) {
    const { ctx } = this, { x0, iw, base, full } = geo, right = x0 + iw;
    ctx.lineWidth = 1;
    ctx.strokeStyle = css(this.col.floor, back);
    ctx.beginPath();
    ctx.moveTo(x0 - 4, Math.round(base) + 0.5);
    ctx.lineTo(right, Math.round(base) + 0.5);
    ctx.stroke();
    this.type('left');
    for (const x of grid.ticks) {
      if (x.a <= 0.01 || x.f <= 0.02 || x.f > 1.06) continue;
      const y = Math.round(base - x.f * full) + 0.5, edge = clamp01((1.06 - x.f) / 0.06);
      ctx.strokeStyle = css(this.col.grid, x.a * edge * back);
      ctx.beginPath();
      ctx.moveTo(x0 - 4, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillStyle = css(this.col.ink3, x.a * edge * back);
      ctx.fillText(x.text, this.padL, y);
    }
  }

  /**
   * Which end of the average's line its figure stands at: the right, unless the bars there reach it and those at the
   * left do not (judged by where the bars are going, so it does not change ends on the way).
   */
  avgLeft(A, geo, L) {
    if (!A) return false;
    const { ctx } = this, { x0, iw } = geo;
    this.type('left', 'alphabetic');
    const lw = ctx.measureText(`AVG ${A.text}`).width + 8, sp = iw / L.n;
    const under = (a, b) => L.c.reduce((m, c, i) => { const x = x0 + c * iw; return x + sp / 2 > a && x - sp / 2 < b ? Math.max(m, L.st.h[i]) : m; }, 0);
    const left = under(x0, x0 + lw), right = under(x0 + iw - lw, x0 + iw);
    return right > A.f - 0.03 && left < right;
  }

  /**
   * The average, a dashed line across the bars, with its figure at the end `avgLeft` picked; when the figure or its
   * end changes, the old one fades where it stood as the new one comes in.
   */
  paintAvg(A, geo, alpha, atLeft) {
    if (!A || A.a * alpha <= 0.01) return;
    const { ctx } = this, { x0, iw, base, full } = geo, y = Math.round(base - A.f * full) + 0.5;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = css(this.col.silver, 0.7 * A.a * alpha);   // a measure, not a highlight: silver
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + iw, y);
    ctx.stroke();
    ctx.restore();
    // The figure going lifts a little as it fades, and the one coming rises into its place, so the two never overlap.
    const say = (text, k, left, dy) => {
      if (k <= 0.01) return;
      this.type(left ? 'left' : 'right', 'alphabetic');
      ctx.fillStyle = css(this.col.silver, 0.95 * k * k * A.a * alpha);
      ctx.fillText(`AVG ${text}`, left ? x0 + 2 : x0 + iw, y - 5 + dy);
    };
    if (A.was || A.l0 !== atLeft) {
      const k = EASE(A.kt);
      say(A.was || A.text, 1 - k, A.l0, -5 * k);
      say(A.text, k, atLeft, 5 * (1 - k));
    } else say(A.text, 1, atLeft, 0);
  }

  /**
   * The year before: a line through where each of its steps came to, a point on each where there is room, and its
   * name over the start of it (over the end, when the average's figure is at the start).
   */
  paintWas(c, g, alpha, geo, name, atEnd) {
    if (!g || alpha <= 0.01) return;
    const { ctx } = this, n = c.length, { x0, iw, base, full } = geo, X = (i) => x0 + c[i] * iw, Y = (i) => base - Math.max(1, Math.min(1, g[i]) * full);
    ctx.strokeStyle = css(this.col.was, alpha);
    ctx.lineWidth = n > 60 ? 1 : 1.25;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) { if (i) ctx.lineTo(X(i), Y(i)); else ctx.moveTo(X(i), Y(i)); }
    ctx.stroke();
    if (n <= 60) {
      const r = n <= 12 ? 2.25 : 1.5;
      ctx.fillStyle = css(this.col.ink, alpha);
      ctx.beginPath();
      for (let i = 0; i < n; i++) { ctx.moveTo(X(i) + r, Y(i)); ctx.arc(X(i), Y(i), r, 0, Math.PI * 2); }
      ctx.fill();
    }
    // Named only where its points stand apart; by the week and the day the line is too close for a name to sit clear.
    if (name && n <= 12) {
      this.type(atEnd ? 'right' : 'left', 'alphabetic');
      ctx.fillStyle = css(this.col.ink2, alpha);
      // Over the higher of the end point and its neighbour, so the name sits clear of both.
      if (atEnd) ctx.fillText(name, Math.min(x0 + iw, X(n - 1) + 4), Math.min(Y(n - 1), Y(Math.max(0, n - 2))) - 8);
      else ctx.fillText(name, Math.max(x0, X(0) - 4), Math.min(Y(0), Y(Math.min(n - 1, 1))) - 8);
    }
  }

  /** One set of bars; `op`, the one standing open, lit, and the rest stepped back. */
  paint(c, h, p, alpha, geo, sel, op) {
    if (alpha <= 0.002) return;
    const { ctx } = this, n = c.length, { x0, iw, base, full } = geo, C = this.col;
    const ow = (i) => (!op ? 0 : i === op.b ? op.wb : i === op.a ? op.wa : 0), back = op ? 1 - 0.45 * op.dim : 1;
    // As wide as there is room for: well apart by the month and the quarter, close by the week, touching by the day.
    const sp = iw / n, dense = n > 60;
    const w = dense ? Math.max(0.6, sp * 0.86) : Math.max(1.5, Math.min(n <= 4 ? 72 : n <= 12 ? 56 : 44, sp * (n <= 12 ? 0.6 : 0.66)));
    const r = w >= 6 ? 2 : 0, cap = w >= 3 ? 1.5 : 0;
    // A bar over the top of the scale stops at the top with a break opening just under it, wider as it runs further over.
    const shape = (i, hp) => {
      const x = x0 + c[i] * iw - w / 2, y = base - hp, gap = 3 * clamp01((h[i] - 1) / 0.3);
      if (gap > 0.2) { ctx.rect(x, y + 6 + gap, w, hp - 6 - gap); hp = 6; }
      if (r && ctx.roundRect) ctx.roundRect(x, y, w, hp, [r, r, 0, 0]); else ctx.rect(x, y, w, hp);
    };
    const edge = (i, hp) => ctx.rect(x0 + c[i] * iw - w / 2 + (r ? 0.5 : 0), base - hp, w - (r ? 1 : 0), Math.min(cap, hp));
    const hOf = (i) => Math.max(dense ? 1 : 2, Math.min(1, h[i]) * full);
    // The plain ones together, their bodies and then their edges; the lit ones (the highest, the one read out, the one
    // open) one by one over them.
    const lit = [], plain = [];
    for (let i = 0; i < n; i++) (p[i] > 0.002 || i === sel || ow(i) > 0.002 ? lit : plain).push(i);
    ctx.fillStyle = css(dense ? C.dense : C.body, alpha * back);
    ctx.beginPath();
    for (const i of plain) shape(i, hOf(i));
    ctx.fill();
    if (cap) {
      ctx.fillStyle = css(C.edge, alpha * back);
      ctx.beginPath();
      for (const i of plain) edge(i, hOf(i));
      ctx.fill();
    }
    for (const i of lit) {
      const hp = hOf(i), o = i === sel ? 1 : ow(i), k = alpha * lerp(back, 1, o);
      ctx.fillStyle = css(mix(mix(dense ? C.dense : C.body, C.goldBody, p[i]), C.inkBody, o), k);
      ctx.beginPath();
      shape(i, hp);
      ctx.fill();
      ctx.fillStyle = css(mix(mix(C.edge, C.goldEdge, p[i]), C.inkEdge, o), k);
      ctx.beginPath();
      if (cap) edge(i, hp); else shape(i, hp);
      ctx.fill();
    }
  }

  /** The highest bar, when it runs over the top of the scale, has its figure over it (put away while a bar is read out). */
  paintOver(c, h, st, alpha, geo) {
    const i = st.pk, text = st.over, k = text ? clamp01((h[i] - 1) / 0.3) * alpha : 0;
    if (k <= 0.01) return;
    const { ctx } = this, { x0, iw, base, full } = geo;
    this.type('center', 'alphabetic');
    const half = ctx.measureText(text).width / 2 + 1, x = Math.min(x0 + iw - half, Math.max(x0 + half, x0 + c[i] * iw));
    ctx.fillStyle = css(this.col.gold, 0.95 * k);
    ctx.fillText(text, x, base - full - 7);
  }

  paintAxis(t, geo, op) {
    const { ctx } = this;
    this.type('center');
    const y = this.H - this.fs / 2;
    const L = this.main, at = (i) => (i >= 0 && L && i < L.n ? L.c[i] : -1), selC = at(this.sel), oa = at(op.a), ob = at(op.b);
    const back = 1 - 0.45 * op.dim;
    // A month's name where every month has room for its own (its initial where they do not: a phone).
    const full = (A) => {
      if (A.fw == null || A.fwFont !== this.font) { A.fwFont = this.font; A.fw = A.L.reduce((w, x) => (x.full ? Math.max(w, ctx.measureText(x.full).width) : w), 0); }
      return A.fw > 0 && A.L.every((x) => (x.b - x.a) * geo.iw >= A.fw + this.fs * 1.1);
    };
    const one = (A, w, a) => { const named = full(A); A.L.forEach((x, i) => {
      const has = (c) => c >= x.a && c < x.b, o = has(selC) ? 1 : has(ob) ? op.wb : has(oa) ? op.wa : 0;
      ctx.fillStyle = css(mix(mix(this.col.ink3, this.col.gold, w[i]), this.col.ink, o), a * lerp(back, 1, o));
      ctx.fillText(named && x.full ? x.full : x.text, geo.x0 + x.c * geo.iw, y);
    }); };
    if (this.axisWas) { const W = this.axisWas, k = clamp01((t - W.t0) / FADE); one(W, W.w, W.a0 * (1 - k)); }
    if (this.axis) { const cur = this.axisAt(this.axis, t); one(this.axis, cur.w, cur.a); }
  }

  // ------------------------------------------------------------------ reading it

  /** The bar under `x` (client px). */
  under(clientX) {
    const L = this.main;
    if (!L || !this.W) return -1;
    const r = this.box.getBoundingClientRect(), G = this.geo(0);
    const f = (clientX - r.left - G.x0) / G.iw;
    return first(L.st.spans, Math.max(0, Math.min(0.999999, f)));
  }

  select(i) {
    if (i === this.sel) return;
    this.sel = i;
    this.aria();
    this.place();
    this.kick();
  }

  /** Keep bar `i` read out (-1: let it go), and say so to whoever is following. */
  pin(i) {
    const was = this.pinned ? this.sel : -1;
    this.pinned = i >= 0;
    this.select(i);
    // A finger run along the bars feels each one go by; a bar tapped is a thing chosen, and let go, put back.
    if (i !== was) fx(i < 0 ? 'back' : this.touch && this.touch.scrub ? 'tick' : 'pick', { p: this.main && this.main.st.spans.length > 1 ? i / (this.main.st.spans.length - 1) : 0.5 });
    if (i !== was && this.onPin) this.onPin(i);
  }
  /** A tap on a bar: whoever holds the chart may answer it; if not, the bar is kept read out, or let go. */
  tapped(i, touch) {
    if (i < 0) return;
    if (this.onTap && this.onTap(i)) return;
    if (this.pinned && this.sel === i) { this.pinned = false; fx('back'); if (touch) this.select(-1); if (this.onPin) this.onPin(-1); } else this.pin(i);
  }

  /** The words over the bar read out, centred on it and kept on the page. */
  place() {
    const T = this.tip, L = this.main;
    if (this.sel < 0 || !L || this.sel >= L.n || !this.W) { T.classList.remove('on'); return; }
    const r = L.st.read(this.sel);
    T.innerHTML = `<b>${esc(r.when)}</b>${esc(r.value)}${r.was ? `<em>${esc(r.was)}</em>` : ''}`;
    T.classList.add('on');
    const G = this.geo(0), x = G.x0 + L.c[this.sel] * G.iw, w = T.offsetWidth;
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
      if (!T || T.id !== e.pointerId) return;                 // (a second finger lifting is not the end of the first's)
      this.touch = null;
      if (T.scrub) return;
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
