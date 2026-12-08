// Slashed — the games two riders play at a stop (duo.js), each about that stop's number, head to head.
//
//   Hoops           pull back and let go: baskets in sixteen seconds. The bigger number shoots at a wider rim.
//   Dunk tank       throw at the target beside their tank and drop them in; they throw at yours. First to three,
//                   or the most in eighteen seconds. The bigger number throws at a bigger target.
//   Paper plane     three throws, the furthest counts, measured in miles against a flag at your own figure. The
//                   bigger number flies with a tailwind.
//   Stop the count  your own number counts up, faster and faster: stop it as near to your figure as you can, three
//                   tries, the nearest counts. The bigger number counts faster (it is harder to stop).
//
// Each device plays its own side and says what happened (a shot, a point, a dunk, the end); the other side is drawn
// from that: their ball in their colour going in or not, their plane to where it came down, their marks on the
// count. A bot plays its side here. Everything is on one canvas over the ride, which carries on, blurred, behind it.
//
//   play({ root, kind, id, seed, lead, stop, mine, theirs, fmt, me, them, reduced, sfx, send(msg), end(a, b) })
//     → { id, hear(msg), abort() }; `end(yours, theirs, off)` once it is over (`off`: left before the end, not scored)

const G = { hoops: 16, dunk: 18, plane: 20, count: 22 };          // seconds, at most
const SILVER = '#d3d8e0', HI = '#ffffff', INK = '#ece6da', DIM = 'rgba(236, 230, 218, .42)';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = { out: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), back: (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2) };
const rgb = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const first = (n) => String(n || '').split(' ')[0];
const times = (a, b) => { const r = a / Math.max(1e-9, b); return `${r >= 10 ? Math.round(r) : r.toFixed(1).replace(/\.0$/, '')}×`; };
/** A seeded random, so both sides of a game can agree on its luck. */
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const NAMES = { hoops: 'Hoops', dunk: 'Dunk tank', plane: 'Paper plane', count: 'Stop the count' };
// What the bigger number gets (said as `you` or by name).
const EDGE = {
  hoops: (you, n) => (you ? 'You shoot at a wider rim.' : `${n} shoots at a wider rim.`),
  dunk: (you, n) => (you ? 'You throw at a bigger target.' : `${n} throws at a bigger target.`),
  plane: (you, n) => (you ? 'Your plane flies with a tailwind.' : `${n}’s plane flies with a tailwind.`),
  count: (you, n) => (you ? 'Your count runs faster: harder to stop.' : `${n}’s count runs faster: harder to stop.`),
};

export function play(o) { return new Game(o); }

class Game {
  constructor(o) {
    Object.assign(this, o);
    this.rand = seeded(o.seed | 0);
    this.a = 0; this.b = 0;                     // points: yours, theirs
    this.t = 0; this.phase = 'intro'; this.pt = 0;
    this.theirEnd = null; this.sentEnd = false;
    this.balls = []; this.ghosts = []; this.bits = []; this.marks = [];
    this.bot = !!(o.them && o.them.bot);
    this.botT = 1.2 + Math.random();
    // Who has the edge: the bigger number, by more than a breath. (An hour is not bigger than another.)
    const m = Number(o.mine) || 0, th = Number(o.theirs) || 0;
    this.edge = o.stop.id === 'clock' || Math.abs(m - th) / Math.max(m, th, 1e-9) < 0.03 ? 0 : m > th ? 1 : -1;
    this.build();
    this.size();
    this.setup();
    this.last = performance.now();
    this.loop = (now) => {
      if (this.over) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      try { this.step(dt); this.draw(); } catch (err) { console.error('[slashed] game frame failed', err); }
      this.raf = requestAnimationFrame(this.loop);
    };
    this.raf = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------ the page

  build() {
    const el = this.el = document.createElement('div');
    el.className = 'jg';
    el.dataset.kind = this.kind;
    const s = this.stop, them = first(this.them.name);
    const bigger = this.edge > 0 ? `Your ${s.kicker.toLowerCase()} is ${times(this.mine, this.theirs)} ${them}’s.` : this.edge < 0 ? `${them}’s ${s.kicker.toLowerCase()} is ${times(this.theirs, this.mine)} yours.` : this.stop.id === 'clock' ? 'Stop on your own hour.' : 'Neck and neck. No edge either way.';
    const edge = this.edge ? `${bigger} ${EDGE[this.kind](this.edge > 0, them)}` : bigger;
    el.innerHTML = `
      <canvas class="jg-c"></canvas>
      <div class="jg-hud">
        <p class="eyebrow jg-k">${esc(NAMES[this.kind])} · ${esc(s.kicker)}</p>
        <div class="jg-score">
          <span class="me" style="--c:${rgb(this.me.ink)}"><b>You</b><i>0</i></span>
          <span class="them" style="--c:${rgb(this.them.ink)}"><i>0</i><b>${esc(them)}</b></span>
        </div>
        <i class="jg-time"><b></b></i>
        <p class="jg-edge">${esc(edge)}</p>
      </div>
      <p class="jg-call" aria-live="polite"></p>
      <p class="jg-tip"></p>
      <button class="jg-x lg lg-round" type="button" aria-label="Leave the game"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>`;
    this.root.appendChild(el);
    const q = (x) => el.querySelector(x);
    this.$ = { c: q('canvas'), a: q('.me i'), b: q('.them i'), time: q('.jg-time b'), call: q('.jg-call'), tip: q('.jg-tip'), hud: q('.jg-hud') };
    this.g = this.$.c.getContext('2d');
    requestAnimationFrame(() => el.classList.add('on'));
    // The game has the hand: nothing reaches the ride under it.
    const stop = (e) => e.stopPropagation();
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'click']) el.addEventListener(ev, stop);
    q('.jg-x').addEventListener('click', () => this.quit());
    const c = this.$.c;
    c.addEventListener('pointerdown', (e) => { try { c.setPointerCapture(e.pointerId); } catch (_) { /* gone */ } this.down(this.pt2(e)); });
    c.addEventListener('pointermove', (e) => this.move(this.pt2(e)));
    c.addEventListener('pointerup', (e) => this.up(this.pt2(e)));
    c.addEventListener('pointercancel', () => { this.aim = null; });
    this.keys = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); this.quit(); }
      else if ((e.key === ' ' || e.key === 'Enter') && this.kind === 'count') { e.preventDefault(); this.tapCount(); }
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', this.keys, true);
    this.resize = () => this.size();
    window.addEventListener('resize', this.resize);
  }

  size() {
    const r = this.el.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
    this.w = r.width || innerWidth; this.h = r.height || innerHeight; this.k = k;
    this.$.c.width = Math.round(this.w * k); this.$.c.height = Math.round(this.h * k);
    // The court: under the scores, ten units across and about as tall, in the middle of what is left. (Always the same
    // shape, so a throw that scores on a phone scores on a computer: a tall court would put the rim out of reach.)
    const top = (this.$.hud.getBoundingClientRect().bottom - r.top) + 12, bottom = 34;
    const cw = Math.min(this.w - 28, 560), ch = Math.max(240, Math.min(this.h - top - bottom, cw * 1.05));
    this.U = cw / 10;
    this.ox = (this.w - cw) / 2; this.oy = top + Math.max(0, (this.h - top - bottom - ch) * 0.5);
    this.H = ch / this.U;
  }

  pt2(e) { const r = this.$.c.getBoundingClientRect(); return { x: (e.clientX - r.left - this.ox) / this.U, y: (e.clientY - r.top - this.oy) / this.U }; }
  X(u) { return this.ox + u * this.U; }
  Y(u) { return this.oy + u * this.U; }

  call(text, cls = '') {
    const c = this.$.call;
    c.className = 'jg-call';
    c.textContent = text;
    void c.offsetWidth;
    c.className = `jg-call on ${cls}`;
    // (With motion reduced the words stand still: they are taken away again instead of fading.)
    clearTimeout(this.callT);
    if (this.reduced && cls !== 'win' && cls !== 'end') this.callT = setTimeout(() => { c.className = 'jg-call'; }, cls === 'num' ? 600 : 1100);
  }
  tip(text) { if (this.$.tip.textContent !== text) this.$.tip.textContent = text; this.$.tip.classList.toggle('on', !!text); }
  score() {
    this.$.a.textContent = String(this.kind === 'count' || this.kind === 'plane' ? this.fmtScore(this.a) : this.a);
    this.$.b.textContent = String(this.kind === 'count' || this.kind === 'plane' ? this.fmtScore(this.b) : this.b);
  }
  fmtScore(v) { return this.kind === 'count' ? (v ? `${v.toFixed(1)}%` : '—') : v ? this.miles(v) : '—'; }

  /** Something on their side, from their device. */
  hear(m) {
    if (this.over) return;
    if (m.k === 'pt') { this.b = Number(m.n) || 0; this.score(); this.bump('b'); }
    else if (m.k === 'shot') this.theirShot(m);
    else if (m.k === 'dunk') this.dunked();
    else if (m.k === 'end') { this.theirEnd = Number(m.n) || 0; this.b = this.theirEnd; this.score(); }
    else if (m.k === 'bye') { this.call(`${first(this.them.name)} left the game`); this.finish(true); }
  }

  bump(who) { const el = who === 'a' ? this.$.a : this.$.b; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

  // ------------------------------------------------------------ the clock

  step(dt) {
    this.t += dt; this.pt += dt;
    if (this.cues && this.cues.length) {
      const due = this.cues.filter((c) => c.at <= this.t);
      if (due.length) { this.cues = this.cues.filter((c) => c.at > this.t); for (const c of due) if (!this.over) c.fn(); }
    }
    if (this.phase === 'intro' && this.pt > 1.7) { this.phase = 'count3'; this.pt = 0; this.n3 = 4; }
    if (this.phase === 'count3') {
      const n = 3 - Math.floor(this.pt / 0.7);
      if (n !== this.n3 && n > 0) { this.n3 = n; this.call(String(n), 'num'); if (this.sfx) this.sfx.step(0.2 + (3 - n) * 0.2); }
      if (this.pt >= 2.1) { this.phase = 'play'; this.pt = 0; this.call('Go', 'go'); if (this.sfx) this.sfx.land(); this.begin(); }
    }
    if (this.phase === 'play') {
      const T = G[this.kind];
      this.$.time.style.transform = `scaleX(${(1 - clamp(this.pt / T)).toFixed(4)})`;
      this.playStep(dt);
      if (this.bot) this.botStep(dt);
      if (this.pt >= T || this.doneEarly()) this.stopPlay();
    }
    if (this.phase === 'wait') {
      if (this.theirEnd != null || this.bot || this.pt > 2.5) this.result();
      this.playStep(dt);
    }
    if (this.phase === 'result') { this.playStep(dt); if (this.pt > 3.1) this.finish(); }
    // Bits of light, flying.
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.t += dt; if (b.t > b.life) { this.bits.splice(i, 1); continue; }
      b.vx *= Math.exp(-1.6 * dt); b.vy = b.vy * Math.exp(-1.6 * dt) + 22 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    }
  }

  stopPlay() {
    this.phase = 'wait'; this.pt = 0; this.aim = null;
    this.$.time.style.transform = 'scaleX(0)';
    if (!this.sentEnd) { this.sentEnd = true; this.send({ k: 'end', n: this.a }); }
    if (this.bot) { this.b = this.botFinal(); this.score(); }
    this.call('Time', 'go');
  }

  result() {
    this.phase = 'result'; this.pt = 0;
    const a = this.a, b = this.b, them = first(this.them.name);
    const win = a > b ? 1 : b > a ? -1 : 0;
    this.call(win > 0 ? 'You win' : win < 0 ? `${them} wins` : 'A tie', win > 0 ? 'win' : 'end');
    if (win > 0) { this.burst(this.w / 2, this.h * 0.42, 60); if (this.sfx) this.sfx.ui('win'); }
    else if (this.sfx) this.sfx.verdict(false);
    this.el.classList.add('done');
  }

  finish(quiet = false) {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.keys, true);
    window.removeEventListener('resize', this.resize);
    this.el.classList.remove('on');
    this.el.classList.add('off');
    setTimeout(() => this.el.remove(), 700);
    // (`quiet`: left before the end, by either of you. Nobody won it.)
    this.end(this.a, this.b, quiet);
  }

  quit() { if (this.over) return; this.send({ k: 'bye' }); this.finish(true); }
  abort() { if (this.over) return; this.finish(true); }

  burst(x, y, n = 30, c = null) {
    if (this.reduced) return;
    for (let i = 0; i < n && this.bits.length < 200; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 120 + Math.random() * 380;
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: Math.random() * 6, vr: (Math.random() - 0.5) * 10, len: 6 + Math.random() * 10, t: 0, life: 0.9 + Math.random() * 0.9, c: c || (Math.random() < 0.5 ? SILVER : HI) });
    }
  }

  // ------------------------------------------------------------ input (pull back and let go)

  down(p) {
    if (this.phase !== 'play' || this.over) return;
    if (this.kind === 'count') { this.tapCount(); return; }
    if (!this.ready()) return;
    this.aim = { x0: p.x, y0: p.y, x: p.x, y: p.y };
  }
  move(p) { if (this.aim) { this.aim.x = p.x; this.aim.y = p.y; } }
  up(p) {
    const A = this.aim;
    this.aim = null;
    if (!A || this.phase !== 'play') return;
    A.x = p.x; A.y = p.y;
    const dx = A.x0 - A.x, dy = A.y0 - A.y, d = Math.hypot(dx, dy);
    if (d < 0.35) { this.tip(this.kind === 'plane' ? 'Pull back, then let go' : 'Pull back from the ball, then let go'); return; }
    this.launch(dx, dy, d);
  }
  /** The velocity a pull gives (units a second): the further back, the harder, to a limit. */
  pull(dx, dy, d, k = 4.6, max = 19) { const s = Math.min(max, d * k) / Math.max(d, 1e-6); return { vx: dx * s, vy: dy * s }; }

  // ------------------------------------------------------------ each game

  setup() {
    const H = this.H;
    if (this.kind === 'hoops') {
      this.rim = { x: 7.1, y: Math.min(3.6, H * 0.3), w: this.edge > 0 ? 0.88 : 0.76 };
      this.home = { x: 2.6, y: H - 1.5 };
      this.net = 0;
      this.tip('Pull back from the ball and let go');
    } else if (this.kind === 'dunk') {
      const top = Math.min(2.4, H * 0.18);
      this.tank = { x0: 4.0, x1: 9.4, y: top + 2.4, w0: top + 2.9, w1: top + 5.1 };
      this.seat = { drop: 0, sink: 0 };                    // theirs: how far it has fallen, how far they are in
      this.target = { x: 2.0, y: top + 1.4, r: this.edge > 0 ? 0.74 : 0.6, hit: 0 };
      this.mineTank = { drop: 0 };
      this.home = { x: 5.0, y: H - 1.4 };
      this.tip('Hit the target to dunk them');
    } else if (this.kind === 'plane') {
      // A mile is this much of the field, the same on both devices: the bigger of the two figures stands about as far
      // out as a strong throw goes, the other nearer, in proportion.
      this.perU = Math.max(1, Number(this.mine) || 0, Number(this.theirs) || 0) / 56;
      this.throws = 0; this.plane = null; this.cam = 0; this.best = 0; this.theirBest = 0; this.flights = [];
      this.home = { x: 1.4, y: this.H - 2.2 };
      this.tip('Pull back from the plane and let go. Three throws');
    } else if (this.kind === 'count') {
      this.tries = 0; this.run = null; this.best = 0; this.theirMarks = [];
      // The figure to stop on, and where it stands in the count: past half way, where the count is fast. (On the clock
      // the count is a day, from twelve hours before your hour: every hour is as hard to stop on as any other.)
      const clock = this.stop.id === 'clock';
      this.target = Number(this.mine) || 1;
      this.goal = clock ? 12 : this.target;
      this.base = clock ? this.target - 12 : 0;
      this.span = this.goal * 1.6;
      this.dur = this.edge > 0 ? 2.15 : 2.6;
      this.tip('Tap to stop it on your number');
    }
    this.score();
  }

  begin() {
    if (this.kind === 'count') this.nextRun(0.4);
    this.tip(this.kind === 'count' ? `Stop it on ${this.fmt(this.target)}` : this.$.tip.textContent);
    setTimeout(() => this.tip(''), 2600);
  }

  doneEarly() {
    if (this.kind === 'dunk') return this.a >= 3 || this.b >= 3;
    if (this.kind === 'plane') return this.throws >= 3 && !this.plane && (this.bot ? this.botThrows >= 3 : this.theirThrows >= 3 || this.pt > 15);
    if (this.kind === 'count') return this.tries >= 3 && !this.run && (this.bot ? this.botTries >= 3 : this.theirTries >= 3 || this.pt > 16);
    return false;
  }

  ready() {
    if (this.kind === 'hoops') return !this.balls.some((b) => b.mine && !b.gone && b.t < 0.5);
    if (this.kind === 'dunk') return !this.balls.some((b) => b.mine && !b.gone && b.t < 0.45);
    if (this.kind === 'plane') return !this.plane && this.throws < 3;
    return false;
  }

  launch(dx, dy, d) {
    if (this.kind === 'hoops' || this.kind === 'dunk') {
      const v = this.pull(dx, dy, d, 6.2, 21);
      this.balls.push({ x: this.home.x, y: this.home.y, vx: v.vx, vy: v.vy, t: 0, mine: true, r: 0.34, scored: false, spin: 0 });
      if (this.sfx) this.sfx.ui('tap');
    } else if (this.kind === 'plane') {
      const v = this.pull(dx, dy, d, 4.2, 17);
      this.throws++;
      this.plane = { x: this.home.x, y: this.home.y, vx: Math.max(2, v.vx), vy: v.vy, t: 0, mine: true };
      if (this.sfx) this.sfx.ui('tap');
    }
  }

  theirShot(m) {
    if (this.kind === 'hoops') this.ghostBall(!!m.made);
    else if (this.kind === 'plane') { this.theirThrows = (this.theirThrows || 0) + 1; this.flights.push({ d: (Number(m.d) || 0) / this.perU, t: 0 }); }   // (told in miles; drawn in the field's units)
    else if (this.kind === 'count') { this.theirTries = (this.theirTries || 0) + 1; this.theirMarks.push({ r: clamp(Number(m.r) || 0, 0, 1.6), p: clamp(Number(m.p) || 0, 0, 100), t: 0 }); }
  }

  /** Their ball, in their colour, from the corner to the rim: in, or off the iron. */
  ghostBall(made) {
    const R = this.rim, x0 = 0.9, y0 = this.H - 2.4, T = 0.95, g = 26;
    const tx = made ? R.x : R.x + (this.rand() < 0.5 ? -1 : 1) * R.w * 1.02, ty = R.y - (made ? 0.25 : 0.1);
    this.balls.push({ x: x0, y: y0, vx: (tx - x0) / T, vy: (ty - y0 - 0.5 * g * T * T) / T, t: 0, mine: false, r: 0.3, scored: true, spin: 0 });
  }

  playStep(dt) {
    if (this.kind === 'hoops' || this.kind === 'dunk') this.ballsStep(dt);
    if (this.kind === 'dunk') this.tankStep(dt);
    if (this.kind === 'plane') this.planeStep(dt);
    if (this.kind === 'count') this.countStep(dt);
    if (this.net > 0) this.net = Math.max(0, this.net - dt * 1.8);
  }

  ballsStep(dt) {
    const g = 26, n = 4, h = dt / n, H = this.H;
    for (const b of this.balls) {
      if (b.gone) continue;
      b.t += dt;
      for (let k = 0; k < n; k++) {
        const py = b.y;
        b.vy += g * h; b.x += b.vx * h; b.y += b.vy * h; b.spin += b.vx * h * 1.4;
        if (this.kind === 'hoops') {
          const R = this.rim;
          // The iron: a small ring either side; the board behind it.
          for (const sx of [-1, 1]) {
            const cx = R.x + sx * R.w, cy = R.y, dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy), m = b.r + 0.06;
            if (d < m && d > 1e-6) {
              const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
              if (vn < 0) { b.vx -= 1.55 * vn * nx; b.vy -= 1.55 * vn * ny; b.vx *= 0.92; b.vy *= 0.92; }
              b.x = cx + nx * m; b.y = cy + ny * m;
            }
          }
          const bx = R.x + R.w + 0.32;
          if (b.x + b.r > bx && b.x < bx + 0.2 && b.y > R.y - 1.9 && b.y < R.y + 0.3 && b.vx > 0) { b.x = bx - b.r; b.vx *= -0.55; }
          // In: down through the ring, between the irons.
          if (!b.scored && py < R.y && b.y >= R.y && b.vy > 0 && Math.abs(b.x - R.x) < R.w - 0.1) {
            b.scored = true; this.net = 1;
            if (b.mine) { this.a++; this.score(); this.bump('a'); this.send({ k: 'pt', n: this.a }); this.burst(this.X(R.x), this.Y(R.y + 0.6), 18); if (this.sfx) this.sfx.verdict(true); }
          }
        } else if (this.kind === 'dunk' && b.mine && !b.hit) {
          const T = this.target, d = Math.hypot(b.x - T.x, b.y - T.y);
          if (d < T.r + b.r * 0.6 && this.seat.drop < 0.05) {
            b.hit = true; b.vx = -b.vx * 0.35; b.vy = -Math.abs(b.vy) * 0.3;
            T.hit = 1; this.a++; this.score(); this.bump('a'); this.send({ k: 'pt', n: this.a }); this.send({ k: 'dunk' });
            this.seat.drop = 0.001; this.call('Dunk!', 'go');
            this.burst(this.X(T.x), this.Y(T.y), 22); if (this.sfx) this.sfx.land();
          }
        }
        if (b.y > H - b.r && b.vy > 0) { b.y = H - b.r; b.vy *= -0.45; b.vx *= 0.8; }
      }
      // The shot went out (what it did is said once it is over): in or not.
      if (b.mine && !b.told && (b.t > 1.6 || b.scored)) { b.told = true; this.send({ k: 'shot', made: b.scored }); }
      if (b.t > 2.4 || b.x < -2 || b.x > 12) b.gone = true;
    }
    this.balls = this.balls.filter((b) => !b.gone || b.t < 2.6);
  }

  /** The tank: theirs drops when the target is hit, and they climb back up; yours, when they hit yours. */
  tankStep(dt) {
    const S = this.seat, M = this.mineTank, T = this.target;
    if (S.drop > 0) { S.drop += dt; if (S.drop > 1.9) S.drop = 0; }
    if (M.drop > 0) { M.drop += dt; if (M.drop > 1.9) M.drop = 0; }
    T.hit = Math.max(0, T.hit - dt * 2);
  }
  /** They hit your target: you go in. */
  dunked() { this.mineTank.drop = 0.001; this.call(`${first(this.them.name)} dunked you`, 'end'); if (this.sfx) this.sfx.land(); }

  planeStep(dt) {
    const P = this.plane, wind = (mine) => (mine ? this.edge > 0 : this.edge < 0) ? 0.45 : 0;
    if (P) {
      const n = 3, h = dt / n;
      for (let k = 0; k < n; k++) {
        const sp = Math.hypot(P.vx, P.vy);
        // Lift with forward speed, drag with the square of it, a little tailwind for the bigger number.
        // (Near the top of the court the lift goes: a plane thrown up levels off instead of leaving the picture.)
        const lift = 0.05 * P.vx * P.vx * clamp((P.y - 0.2) / 1.6), drag = 0.0095 * sp * sp;
        P.vy += (9 - lift) * h - (drag * P.vy) / Math.max(sp, 1e-6) * h;
        P.vx += (-(drag * P.vx) / Math.max(sp, 1e-6) + wind(true)) * h;
        P.vx = Math.max(0.6, P.vx);
        P.x += P.vx * h; P.y += P.vy * h;
      }
      P.t += dt;
      if (P.y >= this.H - 0.9 || P.t > 9) {
        P.y = this.H - 0.9;
        const d = Math.max(0, P.x - this.home.x);
        this.flights.push({ d, t: 0, mine: true });
        if (d > this.best) { this.best = d; this.a = Math.round(d * this.perU); this.score(); this.bump('a'); this.send({ k: 'pt', n: this.a }); }
        this.send({ k: 'shot', d: Math.round(d * this.perU) });
        this.call(this.miles(Math.round(d * this.perU)), 'small');
        this.plane = null;
      }
    }
    // The lens follows your plane down the field, and comes back for the next throw.
    const want = P ? Math.max(0, P.x - 4) : 0;
    this.cam += (want - this.cam) * (1 - Math.exp(-(P ? 4 : 2.2) * dt));
    for (const f of this.flights) f.t += dt;
  }
  miles(v) { return this.stop.id === 'map' ? `${Math.round(v).toLocaleString('en-US')} mi` : this.fmt(v); }

  countStep(dt) {
    const R = this.run;
    if (R) {
      R.t += dt;
      const p = clamp(R.t / this.dur);
      R.v = this.span * Math.pow(p, 2.1);
      if (p >= 1) this.stopCount(true);
    } else if (this.nextAt != null && this.pt >= this.nextAt && this.tries < 3) { this.nextAt = null; this.run = { t: 0, v: 0 }; }
    for (const m of this.theirMarks) m.t += dt;
    for (const m of this.marks) m.t += dt;
  }
  nextRun(after) { this.nextAt = this.pt + after; }
  tapCount() { if (this.phase === 'play' && this.run) this.stopCount(false); }
  stopCount(late) {
    const R = this.run, T = this.goal;
    this.run = null; this.tries++;
    // (A try is told as how far along the count it stopped, against the figure: each device draws it on its own.)
    const off = this.stop.id === 'clock' ? Math.abs(R.v - T) * 8 : (Math.abs(R.v - T) / Math.max(T, 1e-9)) * 100;
    const p = late ? 0 : Math.max(0, 100 - off), r = R.v / T;
    this.marks.push({ r, p, t: 0 });
    this.send({ k: 'shot', r, p });
    if (p > this.best) { this.best = p; this.a = Math.round(p * 10) / 10; this.score(); this.bump('a'); this.send({ k: 'pt', n: this.a }); }
    this.call(late ? 'Too far' : `${p.toFixed(1)}%`, 'small');
    if (this.sfx) this.sfx.step(p / 100);
    if (this.tries < 3) this.nextRun(1.25);
  }

  // ------------------------------------------------------------ the bot's side

  botStep(dt) {
    const Q = this.them, skill = 0.42 + ((Q.id.length * 7) % 10) / 40 + (this.edge < 0 ? 0.08 : this.edge > 0 ? -0.04 : 0);
    if ((this.botT -= dt) > 0) return;
    if (this.kind === 'hoops') {
      this.botT = 1.05 + Math.random() * 0.9;
      const made = Math.random() < skill;
      this.ghostBall(made);
      if (made) { this.b++; this.later(0.95, () => { this.score(); this.bump('b'); }); }
    } else if (this.kind === 'dunk') {
      this.botT = 1.4 + Math.random() * 1.2;
      if (Math.random() < skill * 0.72) { this.b++; this.later(0.4, () => { this.score(); this.bump('b'); this.dunked(); }); }
    } else if (this.kind === 'plane') {
      this.botThrows = this.botThrows || 0;
      if (this.botThrows >= 3) return;
      this.botThrows++;
      this.botT = 3.2 + Math.random();
      const d = (34 + 22 * skill + (Math.random() - 0.5) * 16) * this.perU;
      this.flights.push({ d: d / this.perU, t: 0, theirs: true });
      this.b = Math.max(this.b, Math.round(d)); this.later(1.6, () => { this.score(); this.bump('b'); });
    } else if (this.kind === 'count') {
      this.botTries = this.botTries || 0;
      if (this.botTries >= 3) return;
      this.botTries++;
      this.botT = 3 + Math.random() * 1.4;
      const p = Math.max(0, 100 - Math.abs((Math.random() - 0.5) * 2) * (22 - skill * 14));
      const off = this.stop.id === 'clock' ? (100 - p) / 8 / 12 : (100 - p) / 100;
      this.theirMarks.push({ r: 1 + off * (Math.random() < 0.5 ? -1 : 1), p, t: 0 });
      if (p > this.b) { this.b = Math.round(p * 10) / 10; this.score(); this.bump('b'); }
    }
  }
  botFinal() { return this.b; }
  /** Something on the game's own clock, a little later. */
  later(sec, fn) { (this.cues || (this.cues = [])).push({ at: this.t + sec, fn }); }

  // ------------------------------------------------------------ drawing

  draw() {
    const g = this.g, k = this.k;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (this.kind === 'hoops') this.drawHoops(g);
    else if (this.kind === 'dunk') this.drawDunk(g);
    else if (this.kind === 'plane') this.drawPlane(g);
    else this.drawCount(g);
    if (this.aim) this.drawAim(g);
    for (const b of this.bits) {
      const a = Math.min(1, (b.life - b.t) / 0.4), dx = Math.cos(b.r) * b.len / 2, dy = Math.sin(b.r) * b.len / 2;
      g.globalAlpha = a; g.strokeStyle = b.c; g.lineWidth = 2;
      g.beginPath(); g.moveTo(b.x - dx, b.y - dy); g.lineTo(b.x + dx, b.y + dy); g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** The floor, a hairline, with the court's own light on it. */
  floor(g) {
    const y = this.Y(this.H), x0 = this.X(0), x1 = this.X(10);
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(211,216,224,0)'); gr.addColorStop(0.5, 'rgba(211,216,224,.38)'); gr.addColorStop(1, 'rgba(211,216,224,0)');
    g.strokeStyle = gr; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  }

  /** A ball: silver (or their colour), lit from the top left, its seams turning with it. */
  ball(g, b, alpha = 1) {
    const x = this.X(b.x), y = this.Y(b.y), r = b.r * this.U, c = b.mine ? [226, 231, 240] : this.them.ink;
    g.globalAlpha = alpha;
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    gr.addColorStop(0, rgb([Math.min(255, c[0] + 40), Math.min(255, c[1] + 40), Math.min(255, c[2] + 40)]));
    gr.addColorStop(0.6, rgb(c, 0.95)); gr.addColorStop(1, rgb([c[0] * 0.35, c[1] * 0.35, c[2] * 0.35]));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(10,10,12,.45)'; g.lineWidth = Math.max(1, r * 0.08);
    g.save(); g.translate(x, y); g.rotate(b.spin || 0);
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke();
    g.beginPath(); g.arc(0, -r * 1.4, r * 1.15, 0.85, Math.PI - 0.85); g.stroke();
    g.beginPath(); g.arc(0, r * 1.4, r * 1.15, -Math.PI + 0.85, -0.85); g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  drawAim(g) {
    const A = this.aim, from = this.kind === 'plane' ? this.home : this.home;
    const dx = A.x0 - A.x, dy = A.y0 - A.y, d = Math.hypot(dx, dy);
    if (d < 0.2) return;
    const v = this.kind === 'plane' ? this.pull(dx, dy, d, 4.2, 17) : this.pull(dx, dy, d, 6.2, 21), gg = this.kind === 'plane' ? 6 : 26;
    // The first part of the way it would go, as dots that thin out.
    for (let i = 1; i <= 9; i++) {
      const t = i * 0.045, x = from.x + v.vx * t, y = from.y + v.vy * t + 0.5 * gg * t * t;
      g.fillStyle = `rgba(236,230,218,${(0.75 - i * 0.07).toFixed(3)})`;
      g.beginPath(); g.arc(this.X(x), this.Y(y), Math.max(1.4, 3.2 - i * 0.2), 0, Math.PI * 2); g.fill();
    }
    // The pull itself: a thread from the hand back to the ball.
    g.strokeStyle = 'rgba(211,216,224,.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(this.X(from.x), this.Y(from.y)); g.lineTo(this.X(from.x - dx * 0.5), this.Y(from.y - dy * 0.5)); g.stroke();
  }

  drawHoops(g) {
    const R = this.rim, U = this.U, x = this.X(R.x), y = this.Y(R.y), w = R.w * U, e = w * 0.28;
    this.floor(g);
    // The board: glass, an inner square, on a post.
    const bx = this.X(R.x + R.w + 0.32);
    g.fillStyle = 'rgba(236,230,218,.05)'; g.strokeStyle = 'rgba(211,216,224,.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.rect(bx, this.Y(R.y - 1.9), 0.18 * U, 2.2 * U); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(211,216,224,.25)'; g.beginPath(); g.moveTo(bx + 0.18 * U, this.Y(R.y + 0.3)); g.lineTo(bx + 0.18 * U, this.Y(this.H)); g.stroke();
    // The back of the ring, then the balls, then its front and the net, so a ball goes through it.
    g.strokeStyle = SILVER; g.lineWidth = 2.2;
    g.beginPath(); g.ellipse(x, y, w, e, 0, Math.PI, Math.PI * 2); g.stroke();
    for (const b of this.balls) if (!b.gone || b.t < 2.6) this.ball(g, b, b.gone ? 0.3 : 1);
    const sw = this.net, drop = 0.95 * U * (1 + 0.35 * sw);
    g.strokeStyle = `rgba(236,230,218,${(0.45 + 0.3 * sw).toFixed(3)})`; g.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (i / 6), sx = x - Math.cos(a) * w, sy = y + Math.sin(a) * e;
      const ex = x - Math.cos(a) * w * 0.55 + Math.sin(this.t * 9) * 2 * sw, ey = y + drop;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + ex) / 2 + (i - 3) * 1.5 * sw, (sy + ey) / 2, ex, ey); g.stroke();
    }
    for (const f of [0.35, 0.7]) { g.beginPath(); g.ellipse(x, y + drop * f, w * (1 - 0.45 * f), e * (1 - 0.4 * f), 0, 0, Math.PI); g.stroke(); }
    g.strokeStyle = HI; g.lineWidth = 2.4;
    g.beginPath(); g.ellipse(x, y, w, e, 0, 0, Math.PI); g.stroke();
    // Your ball, waiting to be thrown.
    if (this.phase === 'play' && this.ready() && !this.aim) this.ball(g, { x: this.home.x, y: this.home.y + Math.sin(this.t * 3) * 0.04, r: 0.34, mine: true, spin: 0 }, 0.9);
    else if (this.aim) this.ball(g, { x: this.home.x, y: this.home.y, r: 0.34, mine: true, spin: 0 });
  }

  /** A paper figure on a plank: a head and a body, in a rider's colour. */
  figure(g, x, y, s, c, sink = 0, wave = 0) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = rgb(c, 0.92); g.strokeStyle = 'rgba(8,8,10,.5)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(-15, -26, 0, -28); g.quadraticCurveTo(15, -26, 14, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, -38, 10, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = rgb(c, 0.92); g.lineWidth = 4;
    g.beginPath(); g.moveTo(-12, -20); g.lineTo(-22, -34 - wave * 10); g.moveTo(12, -20); g.lineTo(22, -34 + wave * 6); g.stroke();
    g.restore();
  }

  drawDunk(g) {
    const T = this.tank, S = this.seat, U = this.U;
    this.floor(g);
    // Their tank: glass walls, the water's top a line that moves.
    const x0 = this.X(T.x0), x1 = this.X(T.x1), wy = this.Y(T.w0), by = this.Y(T.w1);
    g.fillStyle = 'rgba(160,180,210,.10)';
    g.beginPath(); g.moveTo(x0, wy);
    for (let i = 0; i <= 24; i++) { const xx = lerp(x0, x1, i / 24); g.lineTo(xx, wy + Math.sin(this.t * 3 + i * 0.7) * (2 + 6 * this.splash(S.drop))); }
    g.lineTo(x1, by); g.lineTo(x0, by); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(211,216,224,.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x0, wy - 0.9 * U); g.lineTo(x0, by); g.lineTo(x1, by); g.lineTo(x1, wy - 0.9 * U); g.stroke();
    // The plank they sit on: it swings down when the target is hit.
    const fall = S.drop > 0 ? ease.out(clamp(S.drop / 0.35)) : 0, back = S.drop > 1.3 ? ease.inOut(clamp((S.drop - 1.3) / 0.6)) : 0;
    const ang = (fall - back) * 1.25, px = this.X(T.x0 + 0.5), py = this.Y(T.y);
    g.save(); g.translate(px, py); g.rotate(ang);
    g.fillStyle = 'rgba(236,230,218,.75)'; g.fillRect(0, -3, 2.7 * U, 5); g.restore();
    // …and them: up on it, in, then climbing back.
    const inT = S.drop > 0 ? clamp(S.drop / 0.5) : 0, outT = back;
    const fy = lerp(py - 2, by - 0.9 * U, ease.inOut(inT) * (1 - outT)), fx = this.X(T.x0 + 1.9);
    g.save(); g.beginPath(); g.rect(0, 0, this.w, wy + (inT > 0.4 && outT < 0.6 ? 0 : this.h)); g.clip();
    this.figure(g, fx, fy, U / 34, this.them.ink, inT, Math.sin(this.t * 4) * (1 - inT));
    g.restore();
    if (inT > 0.4 && outT < 0.6) { g.globalAlpha = 0.45; this.figure(g, fx, fy, U / 34, this.them.ink); g.globalAlpha = 1; }
    g.fillStyle = INK; g.font = `500 ${Math.round(U * 0.24)}px "IBM Plex Mono", monospace`; g.textAlign = 'center';
    g.fillText(first(this.them.name).toUpperCase(), this.X((T.x0 + T.x1) / 2), by + 0.5 * U);
    // The target, on its arm to the plank's catch.
    const Tg = this.target, tx = this.X(Tg.x), ty = this.Y(Tg.y), tr = Tg.r * U * (1 + 0.18 * Tg.hit);
    g.strokeStyle = 'rgba(211,216,224,.4)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(tx + tr, ty); g.lineTo(px, py - 0.2 * U); g.stroke();
    for (let i = 3; i >= 1; i--) {
      g.fillStyle = i % 2 ? rgb(this.them.ink, 0.25 + 0.5 * Tg.hit) : 'rgba(236,230,218,.12)';
      g.beginPath(); g.arc(tx, ty, (tr * i) / 3, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = HI; g.lineWidth = 1.6; g.beginPath(); g.arc(tx, ty, tr, 0, Math.PI * 2); g.stroke();
    // You, in your own small tank in the corner: in when they hit yours.
    const M = this.mineTank, mx = this.X(0.3), my = this.Y(0.15), mw = 2.0 * U, mh = 1.5 * U;
    const mIn = M.drop > 0 ? clamp(M.drop / 0.4) * (1 - (M.drop > 1.3 ? clamp((M.drop - 1.3) / 0.6) : 0)) : 0;
    g.fillStyle = 'rgba(160,180,210,.09)'; g.fillRect(mx, my + mh * 0.55, mw, mh * 0.45);
    g.strokeStyle = 'rgba(211,216,224,.4)'; g.lineWidth = 1; g.strokeRect(mx, my + mh * 0.3, mw, mh * 0.7);
    this.figure(g, mx + mw * 0.5, my + mh * lerp(0.42, 0.98, ease.inOut(mIn)), U / 70, this.me.ink);
    g.fillStyle = DIM; g.font = `500 ${Math.round(U * 0.18)}px "IBM Plex Mono", monospace`; g.fillText('YOU', mx + mw * 0.5, my + mh + 0.32 * U);
    for (const b of this.balls) if (!b.gone || b.t < 2.6) this.ball(g, b, b.gone ? 0.3 : 1);
    if (this.phase === 'play' && this.ready() && !this.aim) this.ball(g, { x: this.home.x, y: this.home.y + Math.sin(this.t * 3) * 0.04, r: 0.34, mine: true, spin: 0 }, 0.9);
    else if (this.aim) this.ball(g, { x: this.home.x, y: this.home.y, r: 0.34, mine: true, spin: 0 });
  }
  splash(d) { return d > 0 && d < 1.2 ? Math.sin(Math.PI * clamp((d - 0.3) / 0.9)) : 0; }

  /** A paper plane, folded: two wings and a keel, nose along its heading. */
  dart(g, x, y, ang, s, c, a = 1) {
    g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s); g.globalAlpha = a;
    g.fillStyle = rgb(c, 0.95); g.strokeStyle = 'rgba(8,8,10,.4)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(14, 0); g.lineTo(-12, -7); g.lineTo(-7, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = rgb([c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], 0.95);
    g.beginPath(); g.moveTo(14, 0); g.lineTo(-12, 5); g.lineTo(-7, 0); g.closePath(); g.fill(); g.stroke();
    g.restore(); g.globalAlpha = 1;
  }

  drawPlane(g) {
    const U = this.U, cam = this.cam, gy = this.Y(this.H - 0.9);
    const X = (u) => this.X(u - cam);
    // The field: a line, and a mark every so many miles.
    g.strokeStyle = 'rgba(211,216,224,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(this.X(0), gy); g.lineTo(this.X(10), gy); g.stroke();
    const stepMi = niceStep(this.perU * 6), stepU = stepMi / this.perU;
    g.font = `500 ${Math.round(U * 0.2)}px "IBM Plex Mono", monospace`; g.textAlign = 'center'; g.fillStyle = DIM;
    for (let u = Math.ceil((cam - this.home.x) / stepU) * stepU; u < cam + 12; u += stepU) {
      const xx = X(this.home.x + u);
      if (xx < this.X(-0.2) || xx > this.X(10.2) || u < 0) continue;
      g.strokeStyle = 'rgba(211,216,224,.3)'; g.beginPath(); g.moveTo(xx, gy); g.lineTo(xx, gy + 6); g.stroke();
      g.fillText(`${Math.round(u * this.perU).toLocaleString('en-US')}`, xx, gy + 0.42 * U);
    }
    // A flag at your own figure: how far your money really flew.
    const flag = (u, c, label, hi) => {
      const xx = X(this.home.x + u);
      if (xx < this.X(-0.5) || xx > this.X(10.5)) return;
      g.strokeStyle = rgb(c, hi ? 0.95 : 0.7); g.lineWidth = 1.4; g.beginPath(); g.moveTo(xx, gy); g.lineTo(xx, gy - 1.3 * U); g.stroke();
      g.fillStyle = rgb(c, hi ? 0.9 : 0.6); g.beginPath(); g.moveTo(xx, gy - 1.3 * U); g.lineTo(xx + 0.42 * U, gy - 1.12 * U); g.lineTo(xx, gy - 0.94 * U); g.fill();
      g.fillStyle = INK; g.textAlign = 'left'; g.fillText(label, xx + 0.1 * U, gy - 1.42 * U); g.textAlign = 'center';
    };
    flag((Number(this.mine) || 0) / this.perU, [211, 216, 224], 'YOU', true);
    if (Number(this.theirs) > 0) flag(Number(this.theirs) / this.perU, this.them.ink, first(this.them.name).toUpperCase(), false);
    // Where each throw came down: yours in silver, theirs in their colour.
    for (const f of this.flights) {
      const c = f.mine ? [236, 230, 218] : this.them.ink, u = f.d, xx = X(this.home.x + u), k = ease.out(clamp(f.t / (f.mine ? 0.3 : 1.6)));
      if (!f.mine) {
        // Theirs flies in along a glide of its own before it lands.
        const p = k, px = this.home.x + u * p, py = this.home.y - 2.2 * Math.sin(Math.PI * p) * (1 - p * 0.4) + (this.H - 0.9 - this.home.y) * p * p;
        if (p < 1) this.dart(g, X(px), this.Y(py), 0.3 * p - 0.15, U / 30, c);
      }
      if (k >= 1 || f.mine) { g.fillStyle = rgb(c, 0.85); g.beginPath(); g.arc(xx, gy, 3, 0, Math.PI * 2); g.fill(); }
    }
    const P = this.plane;
    if (P) this.dart(g, X(P.x), this.Y(P.y), Math.atan2(P.vy, P.vx), U / 26, [236, 230, 218]);
    else if (this.phase === 'play' && this.throws < 3) {
      const A = this.aim, ang = A ? Math.atan2(A.y0 - A.y, A.x0 - A.x) : -0.35;
      this.dart(g, X(this.home.x), this.Y(this.home.y + (A ? 0 : Math.sin(this.t * 3) * 0.05)), ang, U / 26, [236, 230, 218]);
      g.fillStyle = DIM; g.textAlign = 'center'; g.fillText(`THROW ${this.throws + 1} OF 3`, X(this.home.x), this.Y(this.home.y + 0.9));
    }
  }

  drawCount(g) {
    const U = this.U, cx = this.X(5), T = this.goal, span = this.span;
    const R = this.run, v = R ? R.v : (this.marks.length ? this.marks[this.marks.length - 1].r * T : 0);
    const shown = (c) => (this.stop.id === 'clock' ? (((this.base + c) % 24) + 24) % 24 : Math.max(0, c));
    // The figure, as the ride sets its own: big, in the display face, counting.
    const size = Math.min(U * 2.1, this.w * 0.2);
    g.font = `400 ${Math.round(size)}px "Instrument Serif", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = R ? SILVER : DIM;
    g.fillText(this.fmt(shown(v)), cx, this.Y(this.H * 0.36));
    g.font = `500 ${Math.round(U * 0.24)}px "IBM Plex Mono", monospace`; g.fillStyle = DIM;
    g.fillText(`STOP IT ON ${this.fmt(this.target).toUpperCase()}`, cx, this.Y(this.H * 0.36) + U * 0.75);
    // The rail: the count running along it, and the mark it is to be stopped on.
    const y = this.Y(this.H * 0.62), x0 = this.X(0.8), x1 = this.X(9.2), at = (val) => x0 + (x1 - x0) * clamp(val / span);
    g.strokeStyle = 'rgba(211,216,224,.22)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    if (R) { g.strokeStyle = SILVER; g.beginPath(); g.moveTo(x0, y); g.lineTo(at(v), y); g.stroke(); }
    g.strokeStyle = HI; g.lineWidth = 1.5; g.beginPath(); g.moveTo(at(T), y - 14); g.lineTo(at(T), y + 14); g.stroke();
    // Every try: yours above the rail, theirs under it. (Tries that land close together stack their figures.)
    const dot = (m, c, up, lv) => {
      const k = ease.back(clamp(m.t / 0.45)), xx = at(m.r * T), yy = y + (up ? -1 : 1) * 22 * k;
      g.fillStyle = rgb(c, 0.9); g.beginPath(); g.arc(xx, yy, 4, 0, Math.PI * 2); g.fill();
      g.font = `500 ${Math.round(U * 0.18)}px "IBM Plex Mono", monospace`; g.fillStyle = rgb(c, 0.85 * k);
      g.fillText(m.p ? `${m.p.toFixed(1)}%` : '—', xx, yy + (up ? -10 - lv * 13 : 18 + lv * 13));
    };
    const row = (list, c, up) => list.forEach((m, i) => dot(m, c, up, list.slice(0, i).filter((q) => Math.abs(at(q.r * T) - at(m.r * T)) < 46).length));
    row(this.marks, [236, 230, 218], true);
    row(this.theirMarks, this.them.ink, false);
    g.font = `500 ${Math.round(U * 0.2)}px "IBM Plex Mono", monospace`; g.fillStyle = DIM;
    g.fillText(this.phase === 'play' ? `TRY ${Math.min(3, this.tries + (this.run ? 1 : 0)) || 1} OF 3 · TAP ANYWHERE` : '', cx, this.Y(this.H * 0.86));
  }
}

/** A round step for the field's marks: 1, 2 or 5 of a power of ten. */
function niceStep(v) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, v)))), m = v / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
