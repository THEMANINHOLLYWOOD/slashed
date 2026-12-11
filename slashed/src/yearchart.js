// Wrapped — the overview's chart: one figure along the year, changed where it stands.
//
// Under its section line the overview draws the year in bars (timechart.js), and it can be changed right there,
// with nothing to ask:
//   · the section's line is the figures to pick from: spend, cards issued, hours signed in, the biggest and the average
//     day, spend abroad, and each country paid into. The one picked stands after the slash, in the light;
//   · under the bars (at the right end of the section's line, on a wide screen) are its timescales, the day, the
//     week, the month and the quarter, and the year before. A timescale the figure is not kept at stays dim, and says
//     so if it is tapped (track.js has what each figure is kept by; nothing is estimated);
//   · a pointer along it reads any bar out over it (when, how much, the year before), a finger drawn across it does
//     the same, and so do the arrow keys (to a screen reader it is a slider);
//   · by the month, a tap opens that month under the chart, as the page's months always have (hub.js pick), and the
//     same tap folds it away. At the other timescales a tap keeps that bar read out, and the line under the chart
//     follows it: how much, against the step before, and the same step a year earlier.
//
// The page's ask (lens.js) borrows it. An answer that follows a figure through the year is drawn here in the page's
// place (`answer`), picks made on it go to the ask while the answer stands (`claim`), and when the answer goes, the
// page's own pick comes back, bar by bar. An answer that is another picture puts it away (`away`).
//
//   const chart = new YearChart(hub)          // once; hub.fill calls chart.mount(part, caption, still) on every draw
//
// It loads its own stylesheet, yearchart.css.

import { MONTHS, MONTHS_LONG } from './data.js';
import { usd, usdShort, num, pct, esc, moneySign } from './util.js';
import { series, SCALES, BY } from './track.js';
import { TimeChart } from './timechart.js';
import { fx } from './sound.js';

const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('../yearchart.css', import.meta.url).href;
document.head.appendChild(sheet);

// The page's curves (hub.js): what leaves goes first and fast, what arrives settles slowly.
const IO = 'cubic-bezier(.66, 0, .2, 1)', EASE = 'cubic-bezier(.16, .84, .24, 1)';
const GONE = { opacity: 0, translate: '0 -8px', filter: 'blur(8px)' };
const COMING = { opacity: 0, translate: '0 12px', filter: 'blur(10px)' };
const HERE = { opacity: 1, translate: '0 0', filter: 'blur(0px)' };

// The figures that can be picked, in the order the line gives them (the countries follow, biggest first).
const KINDS = [['spend', 'Spend'], ['cards', 'Cards'], ['hours', 'Hours'], ['bigday', 'Biggest day'], ['avgday', 'Average day'], ['abroad', 'Abroad']];

// Figures as the page writes them.
const FIG = {
  usd: (v) => usdShort(v),
  count: (v) => num(v),
  hours: (v) => `${v >= 10 ? num(v) : Math.round(v * 10) / 10}h`,
  share: (v) => pct(v, v < 0.1 ? 1 : 0),
  miles: (v) => `${num(v)} mi`,
};
export const fig = (unit, v) => (FIG[unit] || FIG.count)(v);
export const full = (unit, v) => (unit === 'usd' ? usd(Math.round(v)) : unit === 'hours' ? `${num(v)} hours` : fig(unit, v));
/** A figure in a sentence, with what it counts: "155 cards", "$1.1M abroad", "312 hours signed in". */
export const phrase = (S, v) => `${S.unit === 'hours' ? `${num(v)} hours` : fig(S.unit, v)}${S.noun ? ` ${S.noun}` : ''}`;
const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);

/**
 * Round figures for the scale up the side: three to five lines a round step apart (1, 2, 2.5 or 5 of a power of ten;
 * counts and hours in whole steps), the top one at or over the highest bar, and as low as that allows.
 */
function scaleOf(max, unit) {
  if (!(max > 0)) return { top: 1, ticks: [] };
  const mag = 10 ** Math.floor(Math.log10(max));
  let best = null;
  for (const e of [mag / 10, mag, mag * 10]) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * e;
      if (unit !== 'usd' && (step < 1 || (m === 2.5 && step < 10))) continue;
      const n = Math.ceil(max / step - 1e-9);
      if (n < 3 || n > 5) continue;
      if (!best || n * step < best.top || (n * step === best.top && n < best.n)) best = { step, n, top: n * step };
    }
  }
  if (!best) return { top: max, ticks: [max] };
  return { top: best.top, ticks: Array.from({ length: best.n }, (_, k) => +((k + 1) * best.step).toFixed(6)) };
}
/**
 * How high the scale has to reach: the highest bar, unless (more than twelve of them: by the week, by the day, a
 * month's days) one to three stand far over all the rest, when it reaches the rest and lets those few run off the
 * top, so one huge day does not flatten the year. The month's days and the answers' columns go by it as well.
 */
export function reach(all, n) {
  const max = Math.max(...all);
  if (n <= 12 || all.length < 8) return max;
  const rest = all.slice().sort((a, b) => b - a)[3] * 1.15;
  return max > 1.8 * rest ? rest : max;
}
/** A round figure on the scale: "$250K", "$1.5M", "40", "6h". */
function tick(unit, v) {
  const t = (x) => String(+x.toFixed(2));
  const $ = moneySign();
  if (unit === 'usd') return v >= 1e12 ? `${$}${t(v / 1e12)}T` : v >= 1e9 ? `${$}${t(v / 1e9)}B` : v >= 1e6 ? `${$}${t(v / 1e6)}M` : v >= 1e3 ? `${$}${t(v / 1e3)}K` : `${$}${t(v)}`;
  return unit === 'hours' ? `${t(v)}h` : num(v);
}
const sum = (a) => a.reduce((s, v) => s + v, 0);
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** A step of the year as the readout over a bar says it, with its year: "Mar 14, 2026", "March 2026", "Q1 2026 · Jan – Mar". */
const dated = (when, scale, year) => (scale === 'quarter' ? when.replace(' · ', ` ${year} · `) : scale === 'month' ? `${when} ${year}` : `${when}, ${year}`);

/** The chart's own part of the page, under the section's line (hub.js yearBody). Pure: returns HTML. */
export function yearChartHtml(Y) {
  return `<div class="yc" data-rv>
      ${Y ? `<p class="yc-yr">${Y.own ? `Your data · ${Y.year} · ${esc(Y.span)}` : `${Y.year} · Jan 1 – Dec 31`}</p>` : ''}
      <div class="yc-plot" tabindex="0" role="slider" aria-label="Spend, month by month"></div>
      <div class="yc-when" role="group" aria-label="Timescale">${SCALES.map((s) => `<button type="button" data-scale="${s}" aria-pressed="false">${cap1(s)}</button>`).join('')}<i class="yc-line" aria-hidden="true"></i><button type="button" class="yc-vs" aria-pressed="false" hidden></button></div>
    </div>`;
}

export class YearChart {
  constructor(hub) {
    this.hub = hub;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.want = { id: 'spend', name: '', scale: 'month', against: false };   // the page's own pick, kept across draws
    this.over = null;      // an answer drawn in its place (lens.js): { S, against, focus, cap }
    this.claim = null;     // (want) => true when a pick is someone else's to answer (the ask, while its figure stands)
    this.el = null;        // the page's elements, as last drawn
    this.plot = null;
    this.S = null;         // the series on it now
    this.st = null;        // …as the bars draw it
    this.capWant = '';     // what the line under it says when no bar is kept read out
    this.capAt = -1;       // the bar it is following instead
  }

  /** The page was drawn again (hub.fill): the chart in it, as it stood. `cap`: the line under it (it can be off the page). */
  mount(part, cap, still) {
    if (this.plot) this.plot.destroy();
    if (this.mo) { this.mo.disconnect(); this.mo = null; }
    if (this.ro) { this.ro.disconnect(); this.ro = null; }
    const Y = this.hub.Y, wrap = part && part.querySelector('.yc');
    this.el = null;
    this.plot = null;
    if (!Y || !wrap) return;
    const sec = part.querySelector('.sec'), title = sec.querySelector('span'), nav = document.createElement('nav');
    nav.className = 'yc-what';
    nav.setAttribute('aria-label', 'What the chart shows');
    const cs = [...Y.countries].sort((a, b) => b.amount - a.amount);
    // (Only what this year has: someone's own file may have no cards, no hours signed in, nothing abroad.)
    nav.innerHTML = `<b class="yc-slash" aria-hidden="true">/</b>${KINDS.filter(([id]) => !Y.own || series(Y, id)).map(([id, l]) => `<button type="button" data-id="${id}" aria-pressed="false">${l}</button>`).join('')}${
      cs.map((c) => `<button type="button" data-id="country" data-name="${esc(c.name)}" aria-pressed="false" aria-label="Spend in ${esc(c.name)}">${esc(c.short || c.name)}</button>`).join('')}`;
    title.after(nav);
    title.hidden = true;
    const E = this.el = { part, wrap, sec, title, nav, cap, box: wrap.querySelector('.yc-plot'), when: wrap.querySelector('.yc-when'), line: 'nav' };
    const plot = this.plot = new TimeChart(E.box);
    plot.onTap = (i) => this.tap(i);
    plot.onPin = (i) => this.follow(i);
    E.when.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('yc-vs')) this.pick({ against: b.getAttribute('aria-pressed') !== 'true' });
      else if (b.getAttribute('aria-disabled') === 'true') this.cannot(b.dataset.scale);
      else this.pick({ scale: b.dataset.scale });
    });
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (b) this.pick({ id: b.dataset.id, name: b.dataset.name || '' });
    });
    // Its edges fade deeper the more of the line is under them.
    E.edges = () => {
      const pad = parseFloat(getComputedStyle(nav).paddingRight) || 24, L = nav.scrollLeft, R = nav.scrollWidth - nav.clientWidth - L;
      nav.style.setProperty('--fl', `${(pad - 6 + Math.min(1, L / 40) * (62 - pad)).toFixed(1)}px`);
      nav.style.setProperty('--fr', `${(Math.min(1, Math.max(0, R) / 40) * 48).toFixed(1)}px`);
    };
    nav.addEventListener('scroll', E.edges, { passive: true });
    this.draw(false);
    // The slash and the line under the timescale are placed by measuring the words, so again whenever they change size:
    // the page coming into view from behind the loader, the type arriving, a wide screen setting them larger.
    if (window.ResizeObserver) {
      const ro = this.ro = new ResizeObserver(() => { if (this.el === E) this.mark(false); });
      [E.nav, E.when, ...E.nav.querySelectorAll('button'), ...E.when.querySelectorAll('button')].forEach((el) => ro.observe(el));
    }
    // Further down the page it comes up the first time it is scrolled to (hub.js watch), and its bars grow as it
    // does, left to right. (It is drawn whole until then: before the page knows what is in sight, nothing waits.)
    if (!still && !this.reduced && window.MutationObserver) {
      const mo = this.mo = new MutationObserver(() => {
        if (!wrap.classList.contains('in')) return;
        mo.disconnect();
        if (this.mo === mo) this.mo = null;
        if (wrap.classList.contains('was') || this.plot !== plot || !this.st) return;
        plot.show(this.flat(this.st), { live: false });
        plot.show(this.st, { live: true });
      });
      mo.observe(wrap, { attributes: true, attributeFilter: ['class'] });
    }
  }

  // ------------------------------------------------------------------ what it shows

  /** The page's own pick, as this year has it (a country it did not pay into is spend instead). */
  own(Y) {
    const w = this.want;
    return series(Y, w.id, w.name, w.scale) || series(Y, 'spend', '', w.scale);
  }

  /** Draw what it should show now: the answer it was lent to, or the page's own pick. */
  draw(live) {
    const Y = this.hub.Y, E = this.el;
    if (!Y || !E) return;
    live = live && !this.reduced;
    const o = this.over, S = o ? o.S : this.own(Y);
    const against = !!((o ? o.against : this.want.against) && S.prev);
    this.S = S;
    this.st = this.state(S, against, o ? o.focus : null, Y);
    this.plot.show(this.st, { live });
    this.opened(this.hub.homes.chart.month, live);
    this.tools(S, against, live);
    this.line('nav', live);
    this.capWant = o ? o.cap : this.capOf(S, against, Y);
    // A bar kept read out through the change goes on being followed (an answer's own month is the answer's to say).
    this.capAt = this.plot.pinned && !(o && o.focus != null) ? this.plot.sel : -1;
    this.say(this.capAt >= 0 ? this.strokeCap(this.capAt) : this.capWant, live);
  }

  /** A pick on the chart: another figure, another timescale, the year before or not. */
  pick(want) {
    if (this.claim && this.claim(want)) return;
    const Y = this.hub.Y;
    if (!Y || !this.el) return;
    const w = { ...this.want, ...want };
    if (want.id) w.name = want.name || '';
    const S = series(Y, w.id, w.name, w.scale);
    if (!S) return;
    w.scale = S.scale;
    const was = this.S;
    if (was && !this.over && S.id === was.id && S.name === was.name && S.scale === was.scale && w.against === this.want.against) return;
    this.want = w;
    // A month open under the chart folds away once the chart is no longer by the month.
    if (S.scale !== 'month' && this.hub.homes.chart.month !== null) this.hub.pick('chart', null);
    this.draw(true);
  }

  /** An answer drawn in the page's place (`o`: { S, against, focus, cap }), or the page's own pick back (null). */
  answer(o, live) {
    const E = this.el;
    if (!E) return false;
    live = live && !this.reduced;
    this.over = o;
    if (!o) E.box.style.height = '';
    const came = E.wrap.hidden;
    if (came) {
      // Back from another picture: the bars grow from nothing.
      E.wrap.hidden = false;
      this.plot.measure();
      const S = o ? o.S : this.own(this.hub.Y);
      this.plot.show(this.flat(this.state(S, !!((o ? o.against : this.want.against) && S.prev), null, this.hub.Y)), { live: false });
      if (live) E.wrap.animate([COMING, HERE], { duration: 760, delay: 80, easing: EASE, fill: 'backwards' });
    }
    this.draw(live);
    return came;
  }

  /** Another picture takes its place for a while (lens.js): the bars and their timescales are put away. */
  away() {
    if (!this.el) return;
    this.el.wrap.hidden = true;
    this.plot.done = null;
  }

  /** Every bar of a state at nothing, to grow from. */
  flat(st) { return { ...st, h: st.h.map(() => 0), g: st.g && st.g.map(() => 0), pk: -1, focus: -1 }; }

  /**
   * A series as the bars draw it: where each stands in the year, its height against a scale of round figures, the
   * scale's lines, the average, the year before, and what each bar reads out.
   */
  state(S, against, focus, Y) {
    const D = Y.daily.length, vals = S.values, prev = against ? S.prev : null;
    const { top, ticks } = scaleOf(reach(prev ? vals.concat(prev) : vals, vals.length), S.unit), pk = argmax(vals);
    const say = (v) => (S.unit === 'hours' ? `${Math.round(v * 10) / 10} hours` : full(S.unit, v)), mean = sum(vals) / vals.length;
    return {
      key: S.scale, spans: S.periods.map((p) => [p.t0 / D, p.t1 / D]),
      h: vals.map((v) => v / top), g: prev ? prev.map((v) => v / top) : null,
      pk, over: vals[pk] > top ? fig(S.unit, vals[pk]) : '', focus: focus != null && S.scale === 'month' ? focus : -1,
      labels: this.axisOf(Y, S.scale), head: 30, name: `${S.title}, ${BY[S.scale]}`,
      unit: S.unit, ticks: ticks.map((v) => ({ v, f: v / top, text: tick(S.unit, v) })),
      avg: mean > 0 ? { f: mean / top, text: fig(S.unit, mean) } : null, was: prev ? String(Y.year - 1) : '',
      read: (i) => ({ when: dated(S.periods[i].short, S.scale, Y.year), value: say(vals[i]), was: prev ? `${Y.year - 1}: ${fig(S.unit, prev[i])}` : '' }),
    };
  }

  /** The labels along the year: each month (its initial, or its name where the chart has room: timechart), or the quarters. */
  axisOf(Y, scale) {
    const D = Y.daily.length, ms = Y.monthStart, end = (m) => (m < 11 ? ms[m + 1] : D);
    const at = (a, b, text, full) => ({ a: a / D, b: b / D, c: (a + b) / 2 / D, text, full });
    if (scale === 'quarter') return [0, 1, 2, 3].map((q) => at(ms[q * 3], end(q * 3 + 2), `Q${q + 1}`));
    return MONTHS.map((M, m) => at(ms[m], end(m), M[0], M));
  }

  // ------------------------------------------------------------------ its controls

  /** The figure picked and the timescale lit, the ones it is not kept at dimmed, and the year before if there was one. */
  tools(S, against, live) {
    const E = this.el, Y = this.hub.Y;
    E.nav.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.id === S.id && (S.id !== 'country' || b.dataset.name === S.name);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    E.when.querySelectorAll('[data-scale]').forEach((b) => {
      const s = b.dataset.scale, on = s === S.scale;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-disabled', String(!S.scales.includes(s)));
    });
    const vs = E.when.querySelector('.yc-vs');
    vs.hidden = !S.prev;
    vs.textContent = `Against ${Y.year - 1}`;
    vs.classList.toggle('on', against);
    vs.setAttribute('aria-pressed', String(against));
    this.mark(live);
  }

  /** The slash before the figure picked and the line under the timescale glide to where they now belong. */
  mark(live) {
    const E = this.el;
    const put = (el, x, w = null) => {
      const at = el._x == null || !live;
      if (at) el.style.transition = 'none';
      el.style.translate = `${x}px 0`;
      if (w != null) el.style.width = `${w}px`;
      if (at) { void el.offsetWidth; el.style.transition = ''; }
      el._x = x;
    };
    const on = E.nav.querySelector('button.on'), sl = E.nav.querySelector('.yc-slash');
    if (on && sl && !E.nav.hidden) {
      put(sl, on.offsetLeft - sl.offsetWidth - 7);
      // The one picked comes into sight, if the line had run it under the edge.
      const L = E.nav.scrollLeft, V = E.nav.clientWidth;
      if (on.offsetLeft - 48 < L || on.offsetLeft + on.offsetWidth + 56 > L + V) {
        E.nav.scrollTo({ left: Math.max(0, on.offsetLeft - (V - on.offsetWidth) / 2), behavior: live ? 'smooth' : 'auto' });
      }
    }
    if (!E.nav.hidden) E.edges();
    const s = E.when.querySelector('[data-scale].on'), ln = E.when.querySelector('.yc-line');
    if (s && ln) put(ln, s.offsetLeft, s.offsetWidth);
  }

  /** The section's line: the figures to pick from (`nav`), or a title (`title`) while another picture stands. */
  line(want, live) {
    const E = this.el;
    if (!E || E.line === want) return;
    E.line = want;
    const show = want === 'nav' ? E.nav : E.title, hide = want === 'nav' ? E.title : E.nav;
    const swap = () => {
      if (E.line !== want) return;
      hide.hidden = true;
      show.hidden = false;
      if (want === 'nav') { const sl = E.nav.querySelector('.yc-slash'); if (sl) sl._x = null; this.mark(false); }
      if (live && show.animate) show.animate([COMING, HERE], { duration: 720, easing: EASE });
    };
    if (!live || this.reduced || hide.hidden || !hide.animate) { swap(); return; }
    const go = hide.animate(GONE, { duration: 280, easing: IO, fill: 'forwards' });
    go.onfinish = () => { swap(); go.cancel(); };
  }

  /** A timescale the figure is not kept at: said under the chart, and nothing else changes. */
  cannot(scale) {
    const S = this.S;
    if (!S) return;
    this.capAt = -1;
    fx('no');
    this.say(`There are no ${scale}-by-${scale} figures for ${S.id === 'country' ? `spend in ${S.name}` : S.title.toLowerCase()}, only ${BY[S.scales[0]]}.`, true);
  }

  // ------------------------------------------------------------------ a bar, picked

  /** A tap on a bar. By the month it opens that month under the chart (or folds it); otherwise it is read out. */
  tap(i) {
    if (!this.S || this.S.scale !== 'month' || i < 0) return false;
    this.hub.pick('chart', i);
    return true;
  }

  /** The month open under the chart (hub.js mark): its bar lit, the others stepping back for it. */
  opened(m, live = true) {
    if (!this.plot) return;
    this.plot.open(m != null && this.S && this.S.scale === 'month' ? m : -1, live && !this.reduced);
  }

  /** The keys come back to the chart from a month that has just folded away, on the bar it was. */
  focus(m) {
    if (!this.el) return;
    this.el.box.focus({ preventScroll: true });
    if (m != null && this.S && this.S.scale === 'month') this.plot.select(m);
  }

  /** The line under the chart follows the bar kept read out, and goes back to its own words when none is. */
  follow(i) {
    if (!this.S) return;
    const was = this.capAt;
    this.capAt = i;
    // From one bar to the next it simply changes (a finger drawn along it); to or from its own words, they cross.
    this.say(i >= 0 ? this.strokeCap(i) : this.capWant, true, was >= 0 && i >= 0);
  }

  /** "$171,230 spent in the week of November 23. Up 18% on the week before. The same week in 2025: $140,000." */
  strokeCap(i) {
    const S = this.S, Y = this.hub.Y, v = S.values[i], per = S.scale, P = S.periods[i], hrs = S.unit === 'hours';
    const say = (x) => (hrs ? `${Math.round(x * 10) / 10} hours` : full(S.unit, x));
    // (Hours signed in say what they count themselves: "6.5 hours signed in in the week of March 2".)
    const out = [v ? `${hrs ? Math.round(v * 10) / 10 : say(v)} ${S.cap(i)}.` : `Nothing ${P.at}.`];
    if (i === argmax(S.values) && v) out.push(`The highest ${per} of the year.`);
    else if (i > 0 && S.values[i - 1] && v) {
      const d = v / S.values[i - 1] - 1, before = per === 'quarter' ? `Q${i}` : per === 'month' ? MONTHS_LONG[i - 1] : `the ${per} before`;
      out.push(d >= 1 ? `${(d + 1).toFixed(1)}× ${before}.` : `${d >= 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(d) * 100)}% on ${before}.`);
    }
    if (this.over ? this.over.against && S.prev : this.want.against && S.prev) out.push(`The same ${per} in ${Y.year - 1}: ${say(S.prev[i])}.`);
    return out.join(' ');
  }

  /** The page's own words under the chart: where it ran highest, and the year in all. */
  capOf(S, against, Y) {
    const vals = S.values, pk = argmax(vals), M = cap1(S.periods[pk].long);
    if (S.id === 'spend' && S.scale === 'month' && !against) return `${MONTHS_LONG[pk]} ran hottest: ${usdShort(vals[pk])}.`;
    const top = `${M} ran ${S.id === 'spend' ? 'hottest' : 'highest'}: ${phrase(S, vals[pk])}.`;
    if (S.sums) return `${top} ${cap1(phrase(S, S.total))} across ${Y.year}${against ? `, against ${phrase(S, sum(S.prev))} in ${Y.year - 1}` : ''}.`;
    return against ? `${top} In ${Y.year - 1} the best ${S.scale} came to ${phrase(S, Math.max(...S.prev))}.` : top;
  }

  /** The line under the chart says something else: the old words lift away and the new ones rise (or, `quick`, it just changes). */
  say(text, live, quick = false) {
    const el = this.el && this.el.cap;
    if (!el) return;
    if (el._want === undefined) el._want = el.textContent;
    if (el._want === text) return;
    el._want = text;
    if (el._go) return;                                   // on its way out: it comes back as whatever was asked last
    if (!live || quick || this.reduced || !el.animate || !el.isConnected) { el.textContent = text; return; }
    const go = el._go = el.animate(GONE, { duration: 260, easing: IO, fill: 'forwards' });
    go.onfinish = () => {
      if (el._go !== go) return;
      el._go = null;
      el.textContent = el._want;
      el.animate([COMING, HERE], { duration: 620, easing: EASE });
      go.cancel();
    };
  }
}
