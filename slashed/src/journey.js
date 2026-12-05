// Slashed — Story: the year as a train ride.
//
// The stage plays one shot, `rails` (a paper line with a pop-up stop for each
// part of the year). This controller owns the one number that shot follows —
// where the train is, in stops — and the type that goes with it: a caption per
// stop whose figure counts up, a row of slashes for progress, and the way out.
//
// It never imports the 3D code, so the page still loads (and the captions still
// step through the year) if the stage is unavailable.

import { account, MONTHS, MONTHS_LONG } from './data.js';
import { usd, usdCompact, num, pct, hourShort, esc, digitize, ease } from './util.js';

const DWELL = 5;              // seconds a stop holds before the train moves on
const START = -0.4;           // the train rolls in along the summit, while the whole mountain is in view (rails.js has the same number)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sine = (p) => 0.5 - 0.5 * Math.cos(Math.PI * p);
const nm = (m) => m.short || m.name;

/**
 * The stops, in order, from this business's own year. The same rules as the
 * reel decide what is left out (chapters.js): no clock without a real peak, no
 * airfield without three countries, no works without fifty agent calls.
 */
export function stopsFor(Y) {
  const out = [];
  const first = Y.firstCardMonth || MONTHS_LONG[0];
  out.push({
    id: 'depart', kicker: 'Departure', value: Y.cards, fmt: num,
    line: `${Y.cards === 1 ? 'card' : 'cards'} left the station. The first, in ${first}.`,
    sign: account.business, sub: `First card · ${first} ${Y.year}`,
  });
  const top = Math.max(...Y.spendM, 1);
  out.push({
    id: 'volume', kicker: 'Volume', value: Y.spend, fmt: usdCompact,
    line: `moved down the line. ${MONTHS_LONG[Y.peakMonth]} carried the most.`,
    months: Y.spendM.map((v) => v / top), peak: Y.peakMonth,
  });
  if (Y.spike) {
    out.push({
      id: 'spike', kicker: 'Biggest day', value: Y.spike.amount, fmt: usdCompact,
      line: `${Y.spike.label}. One day.`,
      date: `${MONTHS[Y.spike.month].toUpperCase()} ${Y.spike.day}`,
    });
  }
  if (Y.top5 && Y.top5.length) {
    out.push({
      id: 'vendors', kicker: 'Main street', value: Y.uniqueMerchants, fmt: num,
      line: `vendors paid. ${nm(Y.top5[0])} took the most.`,
      shops: Y.top5.map(nm),
    });
  }
  if (Y.hq && Y.countries.length >= 3) {
    const far = Y.countries[0];
    out.push({
      id: 'map', kicker: 'Airfield', value: far.miles, fmt: (v) => `${num(v)} mi`,
      line: `to ${far.city || far.name}. The farthest of ${Y.countries.length} countries.`,
      places: Y.countries.slice(0, 3).map((c) => ({ name: c.city || c.name, miles: c.miles })),
    });
  }
  if (Y.agents.total >= 50) {
    out.push({ id: 'agents', kicker: 'The works', value: Y.agents.total, fmt: num, line: 'calls run by your agents. You didn’t.' });
  }
  if (Y.peakShare >= 1.5 / 24) {
    out.push({
      id: 'clock', kicker: 'Peak hour', value: Y.peakHour, fmt: (v) => hourShort(Math.round(v)),
      line: `Your busiest hour. ${pct(Y.peakShare)} of the year’s spend.`,
      hour: Y.peakHour,
    });
  }
  out.push({
    id: 'terminus', kicker: 'Terminus', value: Y.returned, fmt: usd,
    line: Y.yield ? 'came back to you. Cashback and yield.' : 'came back to you. Cashback.',
  });
  return out;
}

export class Journey {
  constructor(root, cb = {}) {
    this.root = root;
    this.cb = cb;
    this.stage = null;
    this.active = false;
    this.stops = [];
    this.n = 0;
    this.pos = this.goal = START;   // where the train is / is heading, in stops
    this.move = null;               // the run in progress: { from, to, t, dur }
    this.at = 0;                    // the stop it is at, or on its way to
    this.dwell = 0;
    this.down = null;               // a finger on the screen
    this.cap = { shown: -1, out: 0 };
    this.tweens = [];
    root.innerHTML = `
      <div class="jy">
        <div class="ticks jy-ticks" role="tablist" aria-label="Stops"></div>
        <button class="bare jy-exit" data-act="close">Exit</button>
        <div class="jy-cap out" aria-live="polite">
          <p class="eyebrow jy-k"></p>
          <p class="jy-fig"></p>
          <p class="jy-line"></p>
        </div>
        <button class="link quiet jy-again" data-act="again">Ride again</button>
      </div>`;
    const q = (s) => root.querySelector(s);
    this.$ = { ticks: q('.jy-ticks'), cap: q('.jy-cap'), k: q('.jy-k'), fig: q('.jy-fig'), line: q('.jy-line') };
    this.bind();
  }

  bind() {
    const r = this.root;
    window.addEventListener('resize', () => { this.capY = null; });
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { this.capY = null; });
    r.addEventListener('pointerdown', (e) => {
      if (!this.active || e.target.closest('button')) return;
      this.down = { x: e.clientX, t: performance.now(), goal: this.goal, on: false, lx: e.clientX, lt: performance.now(), v: 0 };
      try { r.setPointerCapture(e.pointerId); } catch (_) { /* not every pointer can be captured */ }
    });
    r.addEventListener('pointermove', (e) => {
      const d = this.down;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (!d.on && Math.abs(dx) > 8) { d.on = true; this.move = null; r.classList.add('scrub'); }
      if (!d.on) return;
      // Dragging pulls the line under the train: a little under one screen for one stop.
      const per = clamp(window.innerWidth * 0.62, 200, 520);
      this.goal = clamp(d.goal - dx / per, 0, this.n - 1);
      const now = performance.now(), dt = Math.max(1, now - d.lt);
      d.v = d.v * 0.6 + (-(e.clientX - d.lx) / per / (dt / 1000)) * 0.4;
      d.lx = e.clientX; d.lt = now;
    });
    const up = (e, cancelled) => {
      const d = this.down;
      if (!d) return;
      this.down = null;
      r.classList.remove('scrub');
      if (d.on) {
        // Let go: the train rolls on to the nearest stop, carried a little by the throw.
        const here = Math.round(this.goal);
        this.go(clamp(Math.round(this.goal + clamp(d.v * 0.22, -0.6, 0.6)), here - 1, here + 1));
      } else if (!cancelled && performance.now() - d.t < 450) {
        if (e.clientX > window.innerWidth * 0.34) this.next(); else this.prev();
      }
    };
    r.addEventListener('pointerup', (e) => up(e, false));
    r.addEventListener('pointercancel', (e) => up(e, true));
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose && this.cb.onClose();
      else if (a === 'tick') this.go(Number(b.dataset.i));
      else if (a === 'again') this.go(0);
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active || document.querySelector('.sheet-backdrop')) return;
      if (e.key === 'Escape') this.cb.onClose && this.cb.onClose();
      else if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest('button'))) { e.preventDefault(); this.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); }
    });
  }

  attach(stage) {
    this.stage = stage;
    if (this.active) stage.go('rails', { stops: this.stops, at: this.pos });
  }

  open(Y) {
    this.stops = stopsFor(Y);
    this.n = this.stops.length;
    this.active = true;
    this.pos = this.goal = START;
    this.down = null;
    this.tweens = [];
    this.cap = { shown: -1, out: 0 };
    this.$.cap.classList.add('out');
    this.root.classList.remove('done', 'scrub');
    this.$.ticks.innerHTML = this.stops.map((s, i) =>
      `<button class="tick" data-act="tick" data-i="${i}" role="tab" aria-label="${esc(s.kicker)}"><i><b></b></i></button>`).join('');
    this.fills = [...this.$.ticks.querySelectorAll('b')];
    this.done = false;
    this.go(0, 6.4);
    if (this.stage) this.stage.go('rails', { stops: this.stops, at: this.pos });
  }

  close() {
    this.active = false;
    this.move = null;
    this.down = null;
    this.tweens = [];
  }

  /** Send the train to stop `i`. Further is longer, but never a slog. */
  go(i, dur) {
    if (!this.n) return;
    i = clamp(i, 0, this.n - 1);
    this.at = i;
    this.dwell = 0;
    this.done = false;
    this.root.classList.remove('done');
    // One stop on is a leg with a travelling shot of its own (rails.js), so it is given the time to be one.
    this.move = { from: this.goal, to: i, t: 0, dur: dur || clamp(1.8 + Math.abs(i - this.goal) * 5.2, 1.2, 9) };
    this.mark();
  }
  next() { if (this.at < this.n - 1) this.go(this.at + 1); }
  prev() { if (this.at > 0) this.go(this.at - 1); }

  mark() {
    [...this.$.ticks.children].forEach((el, i) => {
      el.classList.toggle('now', i === this.at);
      el.setAttribute('aria-selected', i === this.at ? 'true' : 'false');
    });
  }

  /** Put stop `i` into words; its figure counts up from nothing. */
  say(i) {
    const s = this.stops[i], $ = this.$;
    $.k.textContent = s.kicker;
    $.line.textContent = s.line;
    const full = s.fmt(s.value);
    // Size the figure for the widest it gets on the way up ("$98.7K" is wider than "$132K").
    let n = 4;
    for (let k = 0; k <= 24; k++) n = Math.max(n, [...s.fmt(s.value * ease.outCubic(k / 24))].length);
    $.fig.style.setProperty('--n', n);
    $.fig.setAttribute('aria-label', full);
    $.fig.innerHTML = digitize(s.fmt(0));
    this.tweens = [{ el: $.fig, to: s.value, fmt: s.fmt, t: 0, dur: 1.7, k: 0 }];
    this.cb.onStop && this.cb.onStop(i);
    $.cap.classList.remove('out');
    this.cap.shown = i;
    this.capY = null;                             // new words: measure where they end again
  }

  /** Where the caption ends, as a share of the screen's height (0 on wide screens, where it stands beside the set). */
  measure() {
    if (matchMedia('(min-aspect-ratio: 9/10)').matches) return 0;
    return this.$.cap.getBoundingClientRect().bottom / Math.max(1, window.innerHeight);
  }

  tick(dt) {
    if (!this.active) return;
    const S = this.stage;
    const live = !!S && S.shotName === 'rails' && !S.pending;
    if (S && !live) return;                       // the ride waits for the stage to cut to it

    // Where the train is heading: a hand on the screen, or the run in progress.
    const held = !!(this.down && this.down.on);
    if (!held && this.move) {
      const m = this.move;
      m.t += dt;
      const p = Math.min(1, m.t / m.dur);
      this.goal = m.from + (m.to - m.from) * sine(p);
      if (p >= 1) this.move = null;
    }
    // …and where it is: it never jumps to its goal, it rolls there.
    this.pos += (this.goal - this.pos) * (1 - Math.exp(-7 * dt));
    if (live) {
      S.state.pos = this.pos;
      // The set keeps clear of the words above it (see `st.cap` in rails.js).
      if (this.capY == null) this.capY = this.measure();
      S.state.cap = this.capY;
      // What the camera needs to know: where the train is bound, how far this run goes, and whether the ride is over.
      S.state.to = this.at;
      S.state.span = this.move ? Math.abs(this.move.to - this.move.from) : 0;
      S.state.done = this.done;
    }

    const near = clamp(Math.round(this.pos), 0, this.n - 1);
    const off = Math.abs(this.pos - near);

    // The caption belongs to a stop: it leaves as the train pulls out and the next one arrives with it.
    const c = this.cap;
    // (Stops the train only runs through on a longer trip keep quiet.)
    const passing = !!this.move && near !== this.at;
    // The words come and go on the cut: the stage says which stop its shot belongs to (`zone`, rails.js).
    const zone = live ? S.state.zone ?? -1 : off < 0.2 ? near : -1;
    const want = !passing ? zone : -1;
    if (c.out > 0) {
      c.out -= dt;
      if (c.out <= 0) { c.shown = -1; if (want !== -1) this.say(want); }
    } else if (want !== c.shown) {
      if (c.shown === -1) this.say(want);
      else { c.out = 0.3; this.tweens = []; this.$.cap.classList.add('out'); }
    }

    // Arrived and untouched, the stop holds, then the train moves on by itself.
    const settled = !this.move && !this.down && off < 0.012;
    if (settled && this.dwell < DWELL && !(S && S.reduced)) {
      this.dwell = Math.min(DWELL, this.dwell + dt);
      if (this.dwell >= DWELL) {
        if (near < this.n - 1) this.go(near + 1);
        else { this.done = true; this.root.classList.add('done'); }
      }
    }
    if (this.fills) {
      for (let i = 0; i < this.fills.length; i++) {
        const p = i < this.at ? 1 : i === this.at ? this.dwell / DWELL : 0;
        this.fills[i].style.transform = `scaleY(${p.toFixed(3)})`;
      }
    }

    for (const tw of this.tweens) {
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur), e = ease.outCubic(p);
      tw.el.innerHTML = digitize(tw.fmt(tw.to * e));
      // Heard as well as seen: a tick for each step it climbs, a note where it lands.
      const k = Math.floor(e * 15);
      if (k > tw.k) { tw.k = k; if (p < 1) this.cb.onStep && this.cb.onStep(e); }
      if (p >= 1) { tw.done = true; this.cb.onLand && this.cb.onLand(); }
    }
    if (this.tweens.length) this.tweens = this.tweens.filter((tw) => !tw.done);
  }
}
