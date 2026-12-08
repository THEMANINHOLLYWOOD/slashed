// Slashed — the overview's parties, as a deck that deals itself.
//
// The games played on this device are a pile of their minted cards (party.js partyCard, struck in metal by the mint
// like every other card on the page), squared up, each one behind showing a strip above the one in front, a shade
// darker and a little smaller, the way a deck on a table looks from where you sit. Every few seconds the deck deals:
// the card on top comes off toward you, catching the light as it lifts, and dissolves; the ones behind step forward
// in turn, one after another, and the dealt card comes back in at the back of the pile. A swipe deals it at once
// (the way the finger goes), a tap on the top card opens that game, a tap on one showing behind brings it forward.
//
// Why toward you and not off to one side: a card dealt sideways would have to leave the deck completely before it
// could go under it, and on a phone there is not a card's width of room beside a card. Coming off toward the lens
// it never leaves the box, and it is gone (faded and blurred out) before it goes behind anything, so no card ever
// passes through another and nothing runs off the screen.
//
// Every card is on a spring of its own (position, size, lean, how dark, how clear), so a deal is a ripple through
// the pile rather than a cut, and a hand can catch the top card at any moment. Words under the deck say which game
// is on top (hub.js, through `onTop`). Remove this file and its lines in hub.js and the parties are a grid again.

const DEAL = 3.6;       // seconds the top card stays while the deck is left alone
const IDLE = 4.5;       // …and how long after a hand was on it before it deals by itself again
const SHOW = 4;         // cards that show in the pile (the rest wait at the back, unseen)
const PEEK = 13;        // pixels each card behind shows above the one in front of it (hub.css keeps room for three)
const ORIGIN = 0.85;    // where on a card it scales about, from its top (hub.css transform-origin)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class Deck {
  /** `root`: the `.deck` element; `onTop(i)`: card i is now on top; `onOpen(el)`: the top card was tapped. */
  constructor(root, { reduced = false, onTop = () => {} } = {}) {
    this.root = root;
    this.stage = root.querySelector('.deck-stage');
    this.cards = [...root.querySelectorAll('.deck-card')].map((el, i) => ({
      el, i, x: 0, y: 0, s: 1, r: 0, v: 0, b: 1, vx: 0, vy: 0, vs: 0, vr: 0, vv: 0, vb: 0,
      out: 0, put: '',
    }));
    this.order = this.cards.map((_, i) => i);   // top first
    this.reduced = reduced;
    this.onTop = onTop;
    this.clock = 0;
    this.touchT = -1e9;
    this.seen = false;
    this.hover = false;
    this.drag = null;
    this.blockClick = false;
    this.n = this.cards.length;
    // A card's height, for keeping each strip behind exactly PEEK tall however small that card is drawn.
    this.h = this.cards.length ? this.cards[0].el.offsetHeight : 0;
    if (this.n > 1 && 'ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => { this.h = this.cards[0].el.offsetHeight; });
      this.ro.observe(this.cards[0].el);
    }
    this.place(true);
    if (this.n < 2) return;
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((es) => { this.seen = es[0].isIntersecting; }, { threshold: 0.35 });
      this.io.observe(this.stage);
    } else this.seen = true;
    const on = (t, fn, o = { passive: true }) => this.stage.addEventListener(t, fn, o);
    on('pointerenter', (e) => { if (e.pointerType === 'mouse') this.hover = true; });
    on('pointerleave', () => { this.hover = false; });
    on('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', this.mv = (e) => this.move(e), { passive: true });
    window.addEventListener('pointerup', this.upH = (e) => this.up(e), { passive: true });
    window.addEventListener('pointercancel', this.upH, { passive: true });
    // A card showing behind the top one is brought forward by a tap; the end of a drag is not a tap at all.
    on('click', (e) => {
      if (this.blockClick) { this.blockClick = false; e.preventDefault(); e.stopPropagation(); return; }
      const c = e.target.closest('.deck-card');
      const k = c ? this.order.indexOf(Number(c.dataset.i)) : -1;
      if (k > 0) { e.preventDefault(); e.stopPropagation(); this.touchT = performance.now(); this.dealTo(k); }
    }, { capture: true, passive: false });
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      this.touchT = performance.now();
      this.deal(e.key === 'ArrowRight' ? 1 : -1);
    });
  }

  /** Let go of the window (the page is being redrawn). */
  drop() {
    if (this.io) this.io.disconnect();
    if (this.ro) this.ro.disconnect();
    if (this.mv) { removeEventListener('pointermove', this.mv); removeEventListener('pointerup', this.upH); removeEventListener('pointercancel', this.upH); }
  }

  /** Where each card wants to be for its place in the pile (the top card's own hand-held lean aside). */
  want(c, k) {
    if (c.out > 0) {
      // Dealt: toward the lens and a little down, leaning the way it was sent, clearing to nothing.
      // (Never wider than the screen on a phone: 1.17 of a 76vw card, a little to one side, is still inside it.)
      return { x: c.dir * 14, y: 22, s: 1.17, r: c.dir * 4, v: 0, b: 1 };
    }
    const d = Math.min(k, SHOW), s = 1 - d * 0.045;
    return {
      // Smaller further back, so lifted by what the scale takes off its top as well: every strip shows PEEK.
      x: 0, y: -d * PEEK - (1 - s) * ORIGIN * this.h, s, r: d === 0 ? 0 : (d % 2 ? -1 : 1) * 0.7 * d,
      v: k >= SHOW ? 0 : 1,                     // past the fourth, waiting unseen at the back
      b: 1 - d * 0.17,
    };
  }

  /** Stand every card where it belongs at once (the page has just been drawn, or motion is reduced). */
  place(now = false) {
    this.order.forEach((i, k) => {
      const c = this.cards[i], w = this.want(c, k);
      if (now) Object.assign(c, { x: w.x, y: w.y, s: w.s, r: w.r, v: w.v, b: w.b });
      c.el.style.zIndex = String(c.out > 0 ? this.n + 2 : this.n - k);
      // Only the top card is a button to keys and screen readers; the ones behind still take a tap (to come forward),
      // so they are not inert (an inert card lets the tap fall through to the stage).
      const btn = c.el.firstElementChild;
      if (k === 0) { c.el.removeAttribute('aria-hidden'); btn?.removeAttribute('tabindex'); }
      else { c.el.setAttribute('aria-hidden', 'true'); if (btn) btn.tabIndex = -1; }
    });
    this.paint();
    this.onTop(this.order[0], true);
  }

  /** Deal the top card (dir 1: off to the right of the lens, -1: to the left). */
  deal(dir = 1) {
    if (this.n < 2) return;
    const top = this.cards[this.order[0]];
    if (top.out > 0) return;
    top.out = 1; top.dir = dir; top.vs += 0.5;          // a little kick as it comes off
    this.order.push(this.order.shift());
    this.clock = 0;
    // The ones behind step up one after another: each starts its move a beat after the one in front of it.
    // The one coming up to the top waits a breath more, so it is still in shade while the dealt one leaves focus.
    this.order.forEach((i, k) => { this.cards[i].delay = k < SHOW ? 0.09 + k * 0.06 : 0; });
    this.place();
  }

  /** Deal until the card at place k is on top. */
  dealTo(k) {
    for (let j = 0; j < k; j++) {
      const top = this.cards[this.order[0]];
      if (j === 0) { this.deal(1); continue; }
      // The rest of the way it simply goes to the back with the others: only one card is ever dealt at a time.
      this.order.push(this.order.shift());
      top.delay = 0;
    }
    this.place();
  }

  down(e) {
    const c = e.target.closest('.deck-card');
    if (!c || this.order.indexOf(Number(c.dataset.i)) !== 0) return;
    this.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, t: performance.now(), vx: 0, lx: e.clientX, lt: performance.now() };
    this.touchT = performance.now();
  }

  move(e) {
    const D = this.drag;
    if (!D || e.pointerId !== D.id) return;
    const now = performance.now(), dx = e.clientX - D.x0;
    if (Math.abs(dx) < 6 && Math.abs(D.dx) < 6) return;       // not a drag yet: let a tap be a tap
    D.vx = ((e.clientX - D.lx) / Math.max(1, now - D.lt)) * 1000;
    D.lx = e.clientX; D.lt = now;
    D.dx = dx;
    this.touchT = now;
  }

  up(e) {
    const D = this.drag;
    if (!D || e.pointerId !== D.id) return;
    this.drag = null;
    if (Math.abs(D.dx) >= 6) {
      this.blockClick = true;
      setTimeout(() => { this.blockClick = false; }, 0);
      const w = this.stage.clientWidth;
      if (Math.abs(D.dx) > w * 0.16 || Math.abs(D.vx) > 520) this.deal(Math.sign(D.dx || D.vx) || 1);
    }
  }

  tick(dt) {
    if (!this.n || !(dt > 0)) return;
    dt = Math.min(dt, 1 / 20);
    const now = performance.now();
    // Left alone (and not under the cursor, and on the page), it deals every few seconds.
    if (this.n > 1 && !this.reduced && this.seen && !this.hover && !this.drag && now - this.touchT > IDLE * 1000) {
      if ((this.clock += dt) > DEAL) this.deal(1);
    } else this.clock = 0;
    const top = this.order[0];
    this.order.forEach((i, k) => {
      const c = this.cards[i];
      if (c.delay > 0) { c.delay -= dt; return this.springs(c, null, dt, k); }
      this.springs(c, this.want(c, k), dt, k, i === top ? this.drag : null);
    });
    this.paint();
  }

  /** One card's springs toward where it wants to be; `D`, a finger dragging it. */
  springs(c, w, dt, k, D) {
    if (c.out > 0) {
      c.out -= dt / 0.5;
      if (c.out <= 0) {
        // Gone: it comes back in at the back of the pile, from a little above where it will rest, out of focus.
        c.out = 0;
        const back = this.want(c, this.order.indexOf(c.i));
        Object.assign(c, { x: 0, y: back.y - 16, s: back.s * 0.97, r: back.r, b: back.b * 0.6, v: 0, vx: 0, vy: 0, vs: 0, vr: 0, vv: 0, vb: 0 });
        this.place();
      }
    }
    if (!w) return;
    if (D) w = { ...w, x: D.dx * 0.55, r: D.dx * 0.035 };
    if (this.reduced) { Object.assign(c, w); return; }
    // Springs a little under critical: they arrive with a soft settle, never a bounce.
    const K = c.out > 0 ? 90 : 150, C = c.out > 0 ? 15 : 21;
    for (const [p, q] of [['x', 'vx'], ['y', 'vy'], ['s', 'vs'], ['r', 'vr'], ['b', 'vb']]) {
      c[q] += ((w[p] - c[p]) * K - c[q] * C) * dt;
      c[p] += c[q] * dt;
    }
    // Clearing (dealt, or waiting unseen at the back) eases on its own clock, so it never flickers. A dealt card
    // clears on a square, quickly at first, so it is never a second set of words over the card coming up under it.
    const vt = c.out > 0 ? c.out ** 2.4 : w.v;
    c.v += (vt - c.v) * (1 - Math.exp(-(c.out > 0 ? 9 : 6) * dt));
  }

  paint() {
    for (const c of this.cards) {
      const blur = c.out > 0 ? Math.sqrt(1 - c.out) * 11 : (1 - clamp(c.v)) * 5;
      const put = `${c.x.toFixed(2)}|${c.y.toFixed(2)}|${c.s.toFixed(4)}|${c.r.toFixed(2)}|${c.v.toFixed(3)}|${c.b.toFixed(3)}|${blur.toFixed(2)}`;
      if (put === c.put) continue;
      c.put = put;
      const st = c.el.style;
      st.transform = `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) rotate(${c.r.toFixed(2)}deg) scale(${c.s.toFixed(4)})`;
      st.opacity = clamp(c.v).toFixed(3);
      st.setProperty('--veil', (1 - clamp(c.b, 0, 1)).toFixed(3));
      st.filter = blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : '';
    }
  }
}
