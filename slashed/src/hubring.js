// The overview's stage: the wreath in the head of the hero (wreath.js), and the two shelves of cases further down
// the page, the chapters and the six types (cases.js, the reel's last screen in a box of its own).
//
// It is the live stage itself, not a copy of it, and there is one of it. While the overview is showing, its canvas
// is set into whichever of those boxes is most in sight (the hero's `.ring-art`, a shelf's `.shelf-art`), drawn at
// that box's size and stepped from here. The box it leaves keeps a picture of its last frame, taken the moment it
// leaves, so no box on the page is ever empty or flickers as the canvas moves on. Coming back to a box, the stage
// picks up exactly where that picture left off (the wreath at the same moment of its round, a shelf on the same
// case): the live frame and the picture are the same, and the box simply comes alive again. A shelf seen for the
// first time arrives instead, its arc turning into place out of the dark, and keeps the stage until it has.
//
// Nothing half made is ever seen in a box. The wreath is never brought up out of the dark there (its first frames
// were a grey ghost of itself, an outline, while the light came up): it is lit from its very first frame, and it
// makes its own entrance. It comes in at the end of its round (ENTRY), with its two halves gone up into the top and
// the card alone: the card is knocked round, the halves race out from the top both ways and meet under it, and a
// ring of light goes out; from there it goes round as ever. And a box the canvas goes into fresh shows it only once two frames have been drawn at the
// box's own size (the first, where the cinematic pass is made again at a new size, can stall): then the canvas comes
// up over the box on the page's own clock (`lit`, hub.css), so a slow frame can never be what is seen. A box it comes
// back to shows it at once: the picture it left there is that very frame.
//
// A shelf answers a hand the way the reel's last screen does: drag or swipe runs along it, a tap on a case to one
// side brings it to the middle, a tap on the middle one opens it (what that does is the page's: hub.js `shelves`).
// The arrow keys and Enter do the same. It never stands still: it goes round for ever, slowing as each case passes
// the middle (cases.js caseDrift), and a hand only hurries it or holds it for a moment. A shelf whose cases are held
// out when opened (the types: `hold`) keeps the one opened in the hand until the page closes it (`close`), and it
// turns over on a tap (`flip`).
//
// Anywhere else the canvas goes back where it lives, full-window behind every other view, and the view it goes to
// cuts to its own shot from black. Light the stage adds is composited by the page as it is everywhere else, over the
// dunes. It is still while its box is out of sight, and holds the first frame of its round for anyone who has asked
// for less motion. When the share sheet borrows the stage (ringloop.js) it lets go of it (`hold`, leaving a picture)
// and takes it back after (`again`).
//
// Remove this file, its lines in main.js (`HubRing`, `ring`), the `.ring-art` and `.shelf` boxes in hub.js and their
// CSS, and the hero is words over the dunes again, the chapters flat cards, the types a list.

import { OUT } from './finale.js';
import { openCase, closeCase, flipCase, caseTo, caseStep, caseAt, caseDrift } from './cases.js';

// The wreath closed and struck (its widest while it is whole), in the stage's units: it fills 84 % of the box's
// shorter side, and opening as it lets go it runs a little into the box's feathered edge.
const SPAN = 2 * (OUT + 0.26) + 0.15;
const FILL = 0.84;
const RING = { box: [SPAN / FILL, SPAN / FILL], shift: [0, 0], az: -6, el: 2 };
// A shelf: the case in the middle nearly the box's height, label and all; on a wide box the arc either side of it.
const SHELF = { at: [0, 1.25, 0], az: 0, el: 2, box: [2.3, 2.62], shift: [0, 0] };
const SPIN = 0.5;      // a shelf left alone turns this many cases a second at its quickest (about one every 3.3 s)
const IDLE = 2.4;      // …and starts again this long after a hand was last on it
const ARRIVE = 2.8;    // a shelf seen for the first time keeps the stage this long while its arc turns into place
const STAY = 0.6;      // any box keeps it at least this long: scrolling past does not make the canvas jump about
const ENTRY = 7.2;     // where in its round the wreath comes in: the card alone, just before the hit (wreath.js)

export class HubRing {
  /** `shelves()`: what the page says its shelves are now (hub.js), [{ el, items, year, at, onCentre, onOpen }]. */
  constructor(stage, { reduced = false, shelves = () => [] } = {}) {
    this.S = stage;
    this.reduced = reduced;
    this.shelves = shelves;
    this.boxes = [];                 // the ring's box first, then the shelves', in page order
    this.cur = null;                 // the box the canvas is in
    this.on = false;                 // the stage is ours
    this.held = false;               // …but lent on to the share sheet for now
    this.want = null;                // a box a hand has asked for (a cursor over it, a finger on it, a key)
    this.hover = null;               // the shelf under the cursor
    this.press = null;               // the shelf a finger or button went down on
    this.touchT = -1e9;              // when a hand was last on a shelf
    this.home = stage.canvas.parentNode;
    this.next = stage.canvas.nextSibling;
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.fit()) : null;
    this.io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => {
        for (const e of es) {
          const b = this.boxes.find((x) => x.el === e.target);
          if (b) { b.seen = e.isIntersecting; b.vis = e.isIntersecting ? e.intersectionRect.height : 0; b.h = e.boundingClientRect.height || 1; }
        }
      }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) })
      : null;
    stage.on('focus', (d) => this.focus(d));
    const lift = () => { this.press = null; };
    window.addEventListener('pointerup', lift, { passive: true });
    window.addEventListener('pointercancel', lift, { passive: true });
  }

  /** The overview is showing, or has drawn itself afresh: stand in its boxes. `el` is the hero's `.ring-art`. */
  show(el) {
    if (!el) return;
    const was = this.on;
    this.place(el);
    this.on = true;
    if (!was || !this.cur || !this.cur.el.isConnected) { this.cur = null; this.wake(this.boxes[0]); }
    else this.fit();
  }

  /** Note the page's boxes. The same boxes keep what they had; a page drawn afresh starts them afresh. */
  place(ring) {
    const specs = (this.shelves() || []).filter((s) => s && s.el);
    const els = [ring, ...specs.map((s) => s.el)];
    if (this.boxes.length === els.length && this.boxes.every((b, i) => b.el === els[i])) {
      specs.forEach((s, i) => { this.boxes[i + 1].spec = s; });
      return;
    }
    for (const b of this.boxes) this.drop(b);
    this.boxes = els.map((el, i) => this.box(el, i ? specs[i - 1] : null));
    if (this.cur && !this.boxes.includes(this.cur)) this.cur = null;
    if (this.want && !this.boxes.includes(this.want)) this.want = null;
  }

  box(el, spec) {
    const still = document.createElement('canvas');
    still.className = 'stage-still';
    still.setAttribute('aria-hidden', 'true');
    still.style.visibility = 'hidden';
    el.prepend(still);
    const b = {
      el, spec, kind: spec ? 'shelf' : 'ring', still,
      seen: !this.io, vis: this.io ? 0 : 1e4, h: 1,
      mem: null,                     // where it was left: { el } for the wreath, { at, pos } for a shelf
      fresh: true,                   // never shown yet
      arriving: false, at: 0, clock: 0, dir: 1, off: [],
    };
    if (this.ro) this.ro.observe(el);
    if (this.io) this.io.observe(el);
    if (spec) this.handle(b);
    return b;
  }

  drop(b) {
    if (this.ro) this.ro.unobserve(b.el);
    if (this.io) this.io.unobserve(b.el);
    for (const off of b.off) off();
    b.off = [];
    b.still.remove();
  }

  /** A shelf's box takes the hand: the stage listens to the pointer while it is over the shelf that is awake. */
  handle(b) {
    const el = b.el, S = this.S;
    const on = (type, fn, opt = { passive: true }) => { el.addEventListener(type, fn, opt); b.off.push(() => el.removeEventListener(type, fn, opt)); };
    // (These run before the stage's own listeners on the window, so the stage hears the same event.)
    on('pointerenter', (e) => {
      if (e.pointerType === 'mouse') { this.hover = b; if (b !== this.cur) this.want = b; }
      if (b === this.cur) S.inputOn = true;
    });
    on('pointermove', () => { this.touchT = performance.now(); if (b === this.cur) S.inputOn = true; });
    on('pointerleave', () => {
      if (this.hover === b) this.hover = null;
      if (b === this.cur && !S.ptr.down) S.ptr.on = false;   // nothing to lean toward
    });
    on('pointerdown', () => {
      this.press = b;
      this.touchT = performance.now();
      if (b === this.cur) { S.inputOn = true; return; }
      // A finger (or a button) down on a shelf that is asleep wakes it inside the press itself, so that this very
      // gesture drags it. (Left to the next frame, the stage was not yet listening when the press arrived, and the
      // first swipe on every shelf but the one awake did nothing.)
      if (this.on && !this.held && S.lent && this.cur && b.el.isConnected) {
        if (this.cur.el.isConnected) S.update(0);            // the box it leaves keeps a picture of a frame drawn now
        this.wake(b);
        S.inputOn = true;
      } else this.want = b;
    });
    on('focus', () => { if (b !== this.cur) this.want = b; });     // reached with the keyboard: it comes alive
    on('click', (e) => this.tap(b, e));
    on('keydown', (e) => this.key(b, e), false);
  }

  /** Whether the stage should listen to the pointer now: it is over the shelf that is awake, or holding it. */
  input() {
    const b = this.cur;
    return !!(this.on && !this.held && b && b.kind === 'shelf' && (this.hover === b || this.press === b || this.S.ptr.down));
  }

  tap(b, e) {
    const S = this.S;
    if (b !== this.cur || S.shotName !== 'cases') return;
    if (S.state.moved > 0.02) return;                     // the end of a drag, not a tap
    this.touchT = performance.now();
    S.tapAt(e.clientX, e.clientY);
  }

  key(b, e) {
    const k = e.key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Enter' && k !== ' ') return;
    e.preventDefault();
    this.touchT = performance.now();
    if (b !== this.cur) { this.want = b; return; }
    if (k === 'Enter' || k === ' ') { this.open(b); return; }
    caseStep(this.S, k === 'ArrowRight' ? 1 : -1);
  }

  /** Open the case in the middle of shelf `el` (the words under it are a button too). */
  open(el) {
    const b = el && el.el ? el : this.boxes.find((x) => x.el === el);
    if (!b || b.kind !== 'shelf') return false;
    if (b !== this.cur) { this.want = b; return false; }
    const at = caseAt(this.S);
    if (!at) return false;
    this.touchT = performance.now();
    openCase(this.S, at.i);
    return true;
  }

  /** The case held out on shelf `el` goes back into the arc. */
  close(el) {
    const b = this.boxes.find((x) => x.el === el);
    if (!b || b !== this.cur) return false;
    this.touchT = performance.now();
    closeCase(this.S);
    return true;
  }

  /** The case held out on shelf `el` turns over (or back). */
  flip(el) {
    const b = this.boxes.find((x) => x.el === el);
    if (!b || b !== this.cur) return false;
    this.touchT = performance.now();
    flipCase(this.S);
    return true;
  }

  /** Bring case `k` of shelf `el` to the middle. */
  turn(el, k) {
    const b = this.boxes.find((x) => x.el === el);
    if (!b || b.kind !== 'shelf') return;
    this.touchT = performance.now();
    if (b !== this.cur) { b.mem = { at: k, pos: null }; this.want = b; return; }
    caseTo(this.S, k);
  }

  focus(d) {
    const b = this.cur;
    if (!d || !this.on || this.held || !b || b.kind !== 'shelf' || this.S.shotName !== 'cases') return;
    if (d.centre != null) {
      b.mem = { at: d.centre };
      b.clock = 0;
      if (b.spec.onCentre) b.spec.onCentre(d.centre);
    }
    if (d.open != null && b.spec.onOpen) b.spec.onOpen(d.open);
    if (d.closed != null && b.spec.onClose) b.spec.onClose(d.closed);
    if (d.flip != null && b.spec.onFlip) b.spec.onFlip(d.flip);
  }

  /**
   * Put the canvas in box `to`. The box it leaves keeps a picture of the frame just drawn (whoever calls this has
   * drawn one in this same task: a canvas's picture is only there to be copied until the page is next painted).
   */
  wake(to) {
    const S = this.S, from = this.cur;
    if (!to) return;
    if (from && from !== to && from.el.isConnected) this.freeze(from);
    this.cur = to;
    this.want = null;
    to.at = performance.now();
    to.clock = 0;
    const back = to.mem != null;
    this.drawn = 0;
    S.canvas.classList.toggle('lit', back);
    S.canvas.classList.toggle('snap', back);                 // (no fade: it is the picture that was there)
    to.el.appendChild(S.canvas);
    S.canvas.classList.add('in-hub');
    this.fit(false);
    to.arriving = !back && to.kind === 'shelf' && !this.reduced;
    S.pending = to.kind === 'ring'
      ? { name: 'wreath', params: { frame: RING } }
      : { name: 'cases', params: { year: to.spec.year, items: to.spec.items, at: back ? to.mem.at : to.spec.at || 0, pos: back ? to.mem.pos : null, frame: SHELF, back: back || this.reduced, loop: true, hold: !!to.spec.hold } };
    S.cut();
    S.arriveT = null; S.push = 0;
    if (to.kind === 'ring') { if (this.reduced) S.state.tau = 0; else S.el = back ? to.mem.el : ENTRY; }
    // The picture it left is this very frame; the wreath is lit from its first frame; a shelf seen for the first time
    // comes up out of the dark as its arc turns in.
    if (back || to.kind === 'ring') { S.fade = 1; S.look.fade = 1; }
    else { S.fade = 0; S.look.fade = 0; }
    to.fresh = false;
    S.inputOn = this.input();
    // Its first frame now, in the same task, so the box never shows a frame of the box before it (or a blank one).
    S.update(0);
    to.still.style.visibility = 'hidden';
  }

  /** Keep a picture of box `b` as it is now, and where it was. */
  freeze(b) {
    const S = this.S, c = S.canvas, p = b.still;
    if (b.arriving) {
      // Left before it had arrived: it arrives again next time, and until then the box holds nothing half made.
      b.mem = null; b.fresh = true; b.arriving = false;
      p.style.visibility = 'hidden';
      return;
    }
    if (p.width !== c.width || p.height !== c.height) { p.width = c.width; p.height = c.height; }
    const g = p.getContext('2d');
    g.clearRect(0, 0, p.width, p.height);
    try { g.drawImage(c, 0, 0); } catch (_) { /* a lost context gives nothing: the box is empty until it wakes */ }
    p.style.visibility = 'visible';
    const at = caseAt(S);
    b.mem = b.kind === 'ring' ? { el: S.el } : { at: at ? at.k : 0, pos: at ? Math.round(at.pos * 1000) / 1000 : null };
    // A case held out is put back when its shelf is left (the picture keeps it out; the shelf comes back with it in).
    if (b.kind === 'shelf' && at && at.open != null && b.spec.onClose) { b.mem.pos = Math.round(at.pos); b.spec.onClose(at.open); }
  }

  /** Draw at the box's own size (and, unless told not to, draw the frame again at it). */
  fit(redraw = true) {
    const b = this.cur, S = this.S;
    if (!this.on || this.held || !b || !b.el.isConnected) return;
    const r = b.el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const d = S.ratio(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));   // within the stage's pixel budget
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    S.canvas.style.visibility = '';
    if (S.lent && S.w_ === w && S.h_ === h && S.canvas.width === w) return;   // (a canvas told its size again is wiped)
    S.lend(w, h);
    S.canvas.style.visibility = '';
    if (redraw && S.shot && b.seen && !S.pending) S.update(0);               // …so draw it again before it is seen
  }

  /**
   * Which box should have the stage: one a hand has asked for; a shelf coming into sight for the first time (it
   * arrives); otherwise the box most in sight, by a clear margin over the one that has it.
   */
  choose(now) {
    const cur = this.cur, need = (b) => Math.min(150, b.h * 0.3);
    if (this.want && this.want.el.isConnected && this.want !== cur) return this.want;
    if (this.press === cur || this.S.ptr.down) return null;             // a hand is on it
    const gone = !cur.seen || cur.vis < 2;
    if (!gone && now - cur.at < (cur.arriving ? ARRIVE : STAY) * 1000) return null;
    let best = null;
    for (const b of this.boxes) {
      if (!b.seen || b.vis < need(b)) continue;
      if (b.fresh && b.kind === 'shelf' && b !== cur) return b;
      if (!best || b.vis > best.vis) best = b;
    }
    if (!best || best === cur) return null;
    if (!gone && cur.vis >= need(cur) && best.vis < cur.vis * 1.2) return null;
    return best;
  }

  /** Left alone, a shelf keeps turning, round and round; under the cursor it slows, but it does not stop. */
  auto(b, dt) {
    if (b.kind !== 'shelf' || this.reduced || b.arriving || this.S.shotName !== 'cases') return;
    if (performance.now() - this.touchT < IDLE * 1000) return;
    caseDrift(this.S, dt, SPIN * (this.hover === b ? 0.4 : 1));
  }

  /** The share sheet is borrowing the stage: its box keeps a picture until it is given back. */
  hold() {
    if (!this.on || this.held) return;
    const b = this.cur;
    if (b && b.el.isConnected && this.S.lent && !this.S.pending) { this.S.update(0); this.freeze(b); }
    // The box keeps the picture it was left on; the canvas itself, drawing the share's frames at the share's size
    // now, is not to be seen in the page behind the sheet. (Waking a box shows it again: fit.)
    this.S.canvas.style.visibility = 'hidden';
    this.held = true;
  }

  /** …and has given it back. */
  again() {
    if (!this.on) return;
    this.held = false;
    const b = this.cur && this.cur.el.isConnected ? this.cur : this.boxes[0];
    this.cur = null;
    if (b) this.wake(b);
  }

  tick(dt) {
    const S = this.S, cur = this.cur;
    if (!this.on || this.held || !cur || !cur.el.isConnected || !S.lent) return;
    let drew = false;
    if (cur.seen) {
      this.auto(cur, dt);
      S.update(dt);
      drew = true;
      if (++this.drawn === 2) S.canvas.classList.add('lit');   // drawn at its size, and running: it comes up
      if (cur.arriving && performance.now() - cur.at > ARRIVE * 1000) cur.arriving = false;
    }
    const next = this.choose(performance.now());
    if (!next || next === cur) return;
    if (!drew) S.update(0);                                  // its picture is taken from a frame drawn now
    this.wake(next);
  }

  /** Put the stage back where it lives, dark, for whatever view comes next. */
  hide() {
    if (!this.on) return;
    const S = this.S;
    this.on = false; this.held = false;
    this.want = this.hover = this.press = null;
    this.cur = null;
    S.canvas.classList.remove('in-hub', 'lit', 'snap');
    this.home.insertBefore(S.canvas, this.next);
    S.giveBack();
    S.dark();
  }
}
