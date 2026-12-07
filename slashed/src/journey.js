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

const DWELL = 8.6;            // seconds a stop holds before the train moves on: its words, then the lens goes in and its act plays out
const HOLD = 4;               // …and how long it goes on waiting after a hand has been on the picture
const RESUME = 1.2;           // the same, out on the line: the train stops for a hand and soon rolls again
const STAY = 0.9;             // a press cannot send the train on before a stop has been there this long
const HURRY = 2.2;            // pressing on again while it rolls only hurries it, this much at most
const NOLOOK = { az: 0, el: [0, 0], zoom: [0, 0] };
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
    // Looking round: how far a hand has turned the lens from the shot (degrees round, degrees up) and brought it
    // nearer (a log of the frame's size). The stage reads it and eases to it (`st.look` in rails.js).
    this.look = { az: 0, el: 0, zoom: 0, live: false };
    this.hold = 0;                  // seconds the train still waits after a hand has left the picture
    this.stay = 0;                  // seconds this stop's words have been up
    this.cap = { shown: -1, out: 0 };
    this.tweens = [];
    root.innerHTML = `
      <div class="jy">
        <div class="ticks jy-ticks" role="tablist" aria-label="Stops"></div>
        <button class="pline" data-act="line" aria-label="How far along the ride"><i></i></button>
        <div class="jy-cap out" aria-live="polite">
          <p class="eyebrow jy-k"></p>
          <p class="jy-fig"></p>
          <p class="jy-line"></p>
        </div>
        <p class="jy-hint" aria-hidden="true">Drag to look around</p>
        <button class="link quiet jy-again" data-act="again">Ride again</button>
      </div>`;
    const q = (s) => root.querySelector(s);
    this.$ = { ticks: q('.jy-ticks'), cap: q('.jy-cap'), k: q('.jy-k'), fig: q('.jy-fig'), line: q('.jy-line'), rail: q('.pline') };
    this.bind();
  }

  bind() {
    const r = this.root;
    window.addEventListener('resize', () => { this.capY = null; });
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { this.capY = null; });
    // The train runs itself, stop to stop: there is no dragging the line. A hand on the picture does three things.
    // A tap on the right goes on to the next stop, on the left back to the last one. A drag turns the lens about
    // what it is looking at; two fingers, or the wheel, bring it nearer. And while a hand is on the picture, and for
    // a few seconds after, the train waits: at a stop it holds, out on the line it draws to a halt.
    const pts = new Map();
    const spread = () => { const [p, q] = [...pts.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
    r.addEventListener('pointerdown', (e) => {
      if (!this.active || e.target.closest('button')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { r.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      if (pts.size === 1) this.down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), drag: false, pinch: null };
      else if (this.down && pts.size === 2) { this.down.drag = true; this.down.pinch = { d: Math.max(1, spread()), z: this.look.zoom }; }
    });
    r.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId), d = this.down;
      if (!p || !d) return;
      p.x = e.clientX; p.y = e.clientY;
      if (d.pinch && pts.size >= 2) { this.turn(0, 0, d.pinch.z - Math.log(Math.max(1, spread()) / d.pinch.d) - this.look.zoom); return; }
      if (!d.drag) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 10) return;
        d.drag = true; d.lx = e.clientX; d.ly = e.clientY;
      }
      // The picture follows the hand, as if it had been taken hold of: the full width of a phone is a third of a turn.
      const k = clamp(120 / Math.max(1, window.innerWidth), 0.09, 0.3);
      this.turn(-(e.clientX - d.lx) * k, (e.clientY - d.ly) * k * 0.7, 0);
      d.lx = e.clientX; d.ly = e.clientY;
    });
    const up = (e, cancelled) => {
      if (!pts.delete(e.pointerId)) return;
      const d = this.down;
      if (!d) return;
      // One of two fingers lifted: the one still down goes on turning from where it is.
      if (pts.size) { const q = [...pts.values()][0]; d.lx = q.x; d.ly = q.y; d.pinch = null; return; }
      this.down = null;
      this.root.classList.remove('grab');
      const long = performance.now() - d.t > 450;
      if (d.drag || long) { this.hold = this.move ? RESUME : HOLD; return; }   // it was a look, or a hand held still: the train waits a little longer
      if (cancelled) return;
      if (e.clientX > window.innerWidth * 0.34) this.next(); else this.prev();
    };
    r.addEventListener('pointerup', (e) => up(e, false));
    r.addEventListener('pointercancel', (e) => up(e, true));
    r.addEventListener('wheel', (e) => {
      if (!this.active || this.overlay || e.target.closest('button')) return;
      e.preventDefault();
      this.turn(0, 0, clamp(e.deltaY, -80, 80) * 0.0024);
      this.hold = this.move ? RESUME : HOLD;
    }, { passive: false });
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose && this.cb.onClose();
      else if (a === 'tick') this.go(Number(b.dataset.i));
      else if (a === 'again') this.go(0);
      else if (a === 'line') {
        // The rail along the bottom is the whole ride: a tap on it goes to the stop at that point.
        const rr = b.getBoundingClientRect();
        this.go(Math.floor(((e.clientX - rr.left) / Math.max(1, rr.width)) * this.n));
      }
    });
    // Keys drive the train: W / ↑ / → / D (or space) forward, S / ↓ / ← / A back, a number straight to that stop, Esc out.
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.overlay || document.querySelector('.sheet-backdrop') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'Escape') this.cb.onClose && this.cb.onClose();
      else if (k === 'w' || k === 'd' || k === 'ArrowUp' || k === 'ArrowRight' || (k === ' ' && !e.target.closest('button'))) { e.preventDefault(); this.next(); }
      else if (k === 's' || k === 'a' || k === 'ArrowDown' || k === 'ArrowLeft') { e.preventDefault(); this.prev(); }
      else if (/^[1-9]$/.test(k) && Number(k) <= this.n) this.go(Number(k) - 1);
    });
  }

  attach(stage) {
    this.stage = stage;
    if (this.active) stage.go('rails', { stops: this.stops, at: this.pos, arrive: this.arrive });
  }

  open(Y, { arrive = false } = {}) {
    this.stops = stopsFor(Y);
    this.n = this.stops.length;
    this.active = true;
    this.pos = this.goal = START;
    this.down = null;
    this.hinted = false; this.hintT = 0;
    this.letGo();
    this.tweens = [];
    this.cap = { shown: -1, out: 0 };
    this.$.cap.classList.add('out');
    this.root.classList.remove('done', 'hint', 'grab', 'inside');
    this.inside = false;
    this.$.ticks.innerHTML = this.stops.map((s, i) =>
      `<button class="tick" data-act="tick" data-i="${i}" data-n="${i + 1}" role="tab" aria-label="${esc(s.kicker)}"><i><b></b></i></button>`).join('');
    this.fills = [...this.$.ticks.querySelectorAll('b')];
    this.done = false;
    // Coming in from the overview the lens takes its time to come down, and the train takes as long to roll in.
    this.go(0, arrive ? 7.6 : 6.4);
    this.arrive = arrive;
    this.root.classList.toggle('arriving', arrive);
    clearTimeout(this.arriveT);
    if (arrive) this.arriveT = setTimeout(() => this.root.classList.remove('arriving'), 4200);
    if (this.stage) this.stage.go('rails', { stops: this.stops, at: this.pos, arrive });
  }

  close() {
    this.active = false;
    this.move = null;
    this.down = null;
    this.tweens = [];
    this.letGo();
    this.root.classList.remove('hint', 'grab', 'inside');
  }

  /** A hand turns the lens: so much round, so much up, so much nearer. The stage says how far this shot allows. */
  turn(daz, del, dzoom) {
    const L = this.look, M = (this.stage && this.stage.shotName === 'rails' && this.stage.state.lookMax) || NOLOOK;
    L.az = clamp(L.az + daz, -M.az, M.az);
    L.el = clamp(L.el + del, M.el[0], M.el[1]);
    L.zoom = clamp(L.zoom + dzoom, M.zoom[0], M.zoom[1]);
    L.live = true;
    this.hinted = true; this.hintT = 0;
    // The words step back while someone is looking round, and the picture is theirs.
    this.root.classList.add('looking');
    this.root.classList.toggle('grab', !!this.down);
    this.root.classList.remove('hint');
  }
  /** The lens goes back to the shot (eased, by the stage). */
  letGo() {
    const L = this.look;
    L.az = L.el = L.zoom = 0; L.live = false;
    this.hold = 0;
    this.root.classList.remove('looking');
  }
  /** Whether the train is rolling right now (a held train is on the line but standing). */
  get rolling() { return !!this.move && this.move.rate > 0.3; }

  /** Send the train to stop `i`. Further is longer, but never a slog. */
  go(i, dur) {
    if (!this.n) return;
    i = clamp(i, 0, this.n - 1);
    this.at = i;
    this.dwell = 0;
    this.stay = 0;
    this.done = false;
    this.root.classList.remove('done');
    this.letGo();
    // One stop on is a leg with a travelling shot of its own (rails.js), so it is given the time to be one.
    // (`rate` is how fast its clock runs: 1, more when hurried, down to nothing while a hand holds the train.)
    this.move = { from: this.goal, to: i, t: 0, dur: dur || clamp(1.8 + Math.abs(i - this.goal) * 5.2, 1.2, 9), rate: 1, fast: 1 };
    this.mark();
  }
  /**
   * On by one stop, and never more: pressing again and again cannot skip a stop. While the train is already on its
   * way forward another press only hurries it. At a stop the first press lands the figure if it is still counting,
   * and a press sends the train on only once the stop has had a moment on screen.
   */
  next() {
    const m = this.move;
    if (m && m.to > m.from) { m.fast = Math.min(HURRY, m.fast * 1.5); return; }
    if (!m) {
      if (this.cap.shown !== this.at) return;
      if (this.tweens.length) { for (const tw of this.tweens) tw.t = tw.dur; return; }
      if (this.stay < STAY) return;
    }
    if (this.at < this.n - 1) this.go(this.at + 1);
  }

  /** What the slash in the corner offers on the ride (menu.js): every stop, the other ways through the year, out. */
  menuModel() {
    const cb = this.cb;
    return {
      actions: [
        ...(this.done ? [{ label: 'Ride again', gold: true, fn: () => this.go(0) }] : []),
        ...(cb.onShare ? [{ label: 'Share your year', gold: !this.done, fn: () => cb.onShare() }] : []),
        ...(cb.onAsk ? [{ label: 'Ask about your year', fn: () => cb.onAsk() }] : []),
      ],
      list: { kicker: 'Stops', items: this.stops.map((s, i) => ({ n: String(i + 1).padStart(2, '0'), label: s.kicker, value: s.fmt ? s.fmt(s.value) : '', on: i === this.at, fn: () => this.go(i) })) },
      links: [
        ...(cb.onReel ? [{ label: 'The reel', fn: () => cb.onReel() }] : []),
        ...(cb.onParty ? [{ label: 'Party', fn: () => cb.onParty() }] : []),
        ...(cb.onSpace ? [{ label: 'Spatial', fn: () => cb.onSpace() }] : []),
        { label: 'Overview', fn: () => cb.onClose() },
      ],
      pause: (on) => { this.overlay = on; },
    };
  }
  /** Back by one stop; pressing again while it rolls back only hurries it. */
  prev() {
    const m = this.move;
    if (m && m.to < m.from) { m.fast = Math.min(HURRY, m.fast * 1.5); return; }
    if (this.at > 0) this.go(this.at - 1);
  }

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

    // A hand on the picture (pressed for more than a moment, or turning it), and a few seconds after it has gone.
    const busy = !!this.down && (this.down.drag || performance.now() - this.down.t > 220);
    if (!this.down && this.hold > 0) { this.hold -= dt; if (this.hold <= 0) this.letGo(); }
    const held = busy || this.hold > 0;

    // Where the train is heading: the run in progress. It draws to a halt for a hand, and picks up again after.
    if (this.move) {
      const m = this.move;
      m.rate += ((held ? 0 : m.fast) - m.rate) * (1 - Math.exp(-(held ? 6 : 2.4) * dt));
      m.t += dt * m.rate;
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
      S.state.look = this.look;
      // The lens has gone in at this stop (rails.js, `close`): the words step back and the picture is all there is.
      this.inside = !!S.state.bow || (S.state.in || 0) > 0.3;
      this.root.classList.toggle('inside', this.inside);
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

    // How long this stop's words have been up (a press cannot leave before they have had a moment: `next`).
    if (!this.move && c.shown === this.at) this.stay += dt;
    // Once, at the first stop, as the lens goes in: that the picture can be taken hold of.
    if (!this.hinted && this.at === 0 && !this.move && (this.inside || (S && S.reduced && this.stay > 1.4))) { this.hinted = true; this.hintT = 4.5; this.root.classList.add('hint'); }
    if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0 || this.move) { this.hintT = 0; this.root.classList.remove('hint'); } }

    // Arrived and untouched, the stop holds, then the train moves on by itself.
    const settled = !this.move && !this.down && !held && !this.overlay && off < 0.012;   // (overlay: the menu or Ask is open)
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
      // The rail: the stops behind, and this one as it is held.
      this.$.rail.style.setProperty('--p', (this.done ? 1 : (Math.min(this.pos, this.n - 1) + this.dwell / DWELL) / this.n).toFixed(4));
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
