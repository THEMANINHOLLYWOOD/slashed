// Wrapped — the line along the bottom as a timeline: the reel's (story.js) and Story's ride's (journey.js).
//
// One segment for each chapter (or stop), parted by a hairline: those behind are full, the one playing fills with its
// own time, those ahead are empty. At rest that is all there is. A cursor over it, a finger on it or the keyboard's
// focus thickens it a little and brings up a small glass knob at the playhead, with the chapter's name and its time
// over it. Drag it and the year scrubs under the finger, as a timeline in an editor does: the reel stands at the frame
// the knob is on (the words as they would be by then, the counts at their value, the lens at that point of its move,
// the set as it would stand), crossing into another segment cuts to that chapter, and letting go plays on from there.
// On the ride the train rolls along the line with the knob, and draws up at the stop it is let go over.
//
// On the reel, a cursor over another place on the bar, or a finger set down on it, brings up a faint ghost of the knob
// there, with its own label (the chapter it would go to and the second in it), coming in as the knob does. The knob
// stays where the reel is until the finger lifts (it then glides to the ghost, and the reel goes there) or moves (it
// is a drag then, and the ghost gives way to the knob under the finger).
//
// As a chapter runs out, a line over the bar says what comes next ("Next · Agents") and the last of its segment drains
// away; while a hand holds the reel it says so ("Held"). A tap on that line goes on at once.
//
// The segments are all as wide as each other. A chapter's length is only known once it is playing (its figure lands,
// then its beats are counted from there; a clip says how long it is once it has loaded), so segments sized by length
// would shift under the eye; and equal ones are the slashes along the top again, one for one, and each wide enough to
// take hold of on a phone.
//
// Remove the `reelBar` line in story.js and the `rideBar` line in journey.js (and this file) for the plain line again.

const GAP = 3;          // px between two segments (menu.css, .pl-track)
const END = 0.08;       // s short of a chapter's end the scrub stops (at its end the reel would move on)
const STEP = 1 / 30;    // s: the finest step a chapter is run on by…
const STEPS = 30;       // …and the most steps one move takes (longer runs take longer steps)…
const COARSE = 0.25;    // …up to this long each
const BUDGET = 3.2;     // ms a frame of scrubbing may spend putting the set where it should be (more waits for the next frame)
const REST = 120;       // ms a finger rests before the set is put back exactly where going back left only the lens
const CUT = 0.42;       // s after a chapter starts that its set does (story.js CUT): the words and the set keep their timing
const BUSY = '.sheet-backdrop, .dive.on, .slash-menu.open, .ask.on';   // something is open over the page: the bar is not for now

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clock = (s) => `${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60}`;

import { fx } from './sound.js';

/**
 * The bar itself: the segments, the knob and the label, and the hand on them. What it is a timeline of is `side`:
 * count() → segments; len(i) → seconds in segment i (0: a stop, not a stretch of time); label(i, s), text(i, s, of) →
 * what the label and a screen reader say; blocked() → whether it is not for now; off() → the stage lets go of the
 * cursor; begin(), seek(i, f, live), idle(ms), busy(), end() → a hand takes it, moves it (f: 0…1 through segment i;
 * live: still moving), rests on it, lets go; key(k) → a key while it has the focus; skip() → the line over it tapped.
 */
export class Bar {
  constructor(el, side) {
    this.el = el; this.side = side;
    this.n = 0; this.segs = []; this.fills = []; this.qs = [];
    this.cur = -1; this.p = 0;               // where the playhead is: which segment, and how far through it
    this.W = 0; this.ch = 6.6;               // the bar's width, and the label's width a letter (measured, never per frame)
    this.held = false;                       // a hand has it: the view stands where it is taken to
    this.hover = false; this.focus = false; this.shown = false;
    this.press = null;                       // { id, x, moved }
    this.ti = -1; this.tf = 0; this.dirty = false; this.movedAt = 0;
    this.said = { i: -1, s: -1, of: -1, now: -1 };
    this.raf = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cueState = null; this.cueName = null; this.cueAt = -1; this.cueW = 0; this.cueQ = -1; this.draining = false;
    this.ghosts = !!side.ghost;              // (the reel's bar: a faint knob where a cursor or a finger would take it)
    this.gx = -1; this.gKey = ''; this.gUp = false; this.glideT = 0;
    el.classList.add('seg');
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    el.setAttribute('aria-valuenow', '0');
    el.insertAdjacentHTML('beforeend', '<span class="pl-track" aria-hidden="true"></span>'
      + '<span class="pl-head" aria-hidden="true"><b></b></span><span class="pl-tip" aria-hidden="true"><span> </span></span>'
      + '<span class="pl-next" aria-hidden="true"><span> </span></span>'
      + (this.ghosts ? '<span class="pl-head pl-ghost" aria-hidden="true"><b></b></span><span class="pl-tip pl-gtip" aria-hidden="true"><span> </span></span>' : ''));
    this.track = el.querySelector('.pl-track');
    this.head = el.querySelector('.pl-head');
    this.tip = el.querySelector('.pl-tip');
    this.word = this.tip.firstChild.firstChild;             // the label's text (changed in place: no new nodes)
    this.next = el.querySelector('.pl-next');
    if (this.ghosts) {
      this.ghost = el.querySelector('.pl-ghost');
      this.gtip = el.querySelector('.pl-gtip');
      this.gword = this.gtip.firstChild.firstChild;
    }
    this.nextWord = this.next.firstChild.firstChild;
    this.run = document.createElement('b');                 // the last of the playing segment, draining as it runs out
    this.run.className = 'pl-run';
    this.frame = this.frame.bind(this);
    this.bind();
    if ('ResizeObserver' in window) new ResizeObserver(() => this.measure()).observe(el);
    else addEventListener('resize', () => this.measure(), { passive: true });
  }

  /** One segment for each chapter: made once for each list, not each frame. */
  build(n) {
    this.n = n;
    this.track.innerHTML = '<span class="pl-seg"><i></i></span>'.repeat(n);
    this.segs = [...this.track.children];
    this.fills = this.segs.map((s) => s.firstChild);
    this.qs = new Array(n).fill(-1);
    this.cur = -1;
    this.said.i = -1;
    this.measure();
  }

  measure() {
    const w = this.el.clientWidth;
    if (w && w !== this.W) this.cueAt = -1;
    if (w) this.W = w;
    const t = this.tip.firstChild;
    if (t.offsetWidth && this.word.nodeValue.length > 2) this.ch = t.offsetWidth / this.word.nodeValue.length;
  }

  /** How wide a segment is, in px. */
  get sw() { return this.n ? Math.max(1, (this.W - (this.n - 1) * GAP) / this.n) : 0; }

  /** The view says where it is, every frame. While a hand has the bar it says that itself. */
  paint(i, p) { if (!this.held) this.show(i, p); }

  show(i, p) {
    const n = this.side.count();
    if (n !== this.n) this.build(n);
    if (!n) return;
    if (i >= n) { i = n - 1; p = 1; }                         // past the last (the reel's index): the whole year behind
    if (i < 0) { i = 0; p = 0; }
    p = clamp(p, 0, 1);
    if (i !== this.cur) {
      for (let k = 0; k < n; k++) if (k !== i) this.fill(k, k < i ? 1 : 0);
      if (this.segs[this.cur]) this.segs[this.cur].classList.remove('now');
      this.segs[i].classList.add('now');
      this.cur = i;
    }
    this.fill(i, p);
    this.p = p;
    if (this.shown) this.place();
    this.say();
  }

  /**
   * The line over the bar (the reel says, every frame): 'next' as its chapter runs out, with the next one's `name`,
   * and the playing segment draining (`q`: how much of the run-out is left, 1…0); 'held' while a hand holds the reel
   * (a drain under way stands still); null, nothing. Written only when it changes.
   */
  cue(state, q, name, say = null) {
    if (state !== this.cueState || ((state === 'next' || state === 'go') && (name !== this.cueName || say !== this.cueSay))) {
      const up = !!this.cueState;
      this.cueState = state; this.cueName = name; this.cueSay = say;
      if (state) {
        const w = this.next.firstChild;
        // (`say`: the reel's own words for it: how to scroll on, or where a scroll under way goes. state 'go'.)
        this.nextWord.nodeValue = say || (state === 'next' ? `Next · ${name}` : 'Held');
        this.cueW = w.offsetWidth;                           // (once a change of words, never a frame)
        this.cueAt = -1;
        // Words that change while the line is up come in softly, never with a pop.
        if (up && !this.reduced && w.animate) w.animate([{ opacity: 0, transform: 'translate3d(0,3px,0)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.16,.84,.24,1)' });
      }
      this.draining = state === 'next' || (state === 'held' && this.draining);
      this.el.classList.toggle('cueing', !!state);
      this.el.classList.toggle('ending', this.draining);
    }
    if (!state) return;
    if (this.cueAt !== this.cur && this.cur >= 0) {
      // Over the end of the playing segment, where the next begins (kept on the bar at either end).
      this.cueAt = this.cur;
      if (!this.W) this.measure();
      const x = (this.cur + 1) * (this.sw + GAP) - GAP;
      this.next.style.transform = `translate3d(${clamp(x - this.cueW, 0, Math.max(0, this.W - this.cueW)).toFixed(1)}px,0,0)`;
      if (this.segs[this.cur] && this.run.parentNode !== this.segs[this.cur]) { this.segs[this.cur].appendChild(this.run); this.cueQ = -1; }
    }
    if (state === 'next') {
      const r = this.W ? Math.round(this.sw * 3) : 600, k = Math.round(clamp(q, 0, 1) * r);
      if (k !== this.cueQ) { this.cueQ = k; this.run.style.transform = `scaleX(${(k / r).toFixed(4)})`; }
    }
  }

  /** A segment filled to `v` (only written when it has moved by a third of a pixel). */
  fill(k, v) {
    const r = this.W ? Math.round(this.sw * 3) : 600, q = Math.round(v * r);
    if (this.qs[k] === q) return;
    this.qs[k] = q;
    this.fills[k].style.transform = `scaleX(${(q / r).toFixed(4)})`;
  }

  /** The knob at the playhead, and the label over it (kept on the bar at either end). */
  place() {
    if (!this.W) this.measure();
    const x = this.cur * (this.sw + GAP) + this.p * this.sw;
    this.head.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    const half = (this.word.nodeValue.length * this.ch) / 2 + 2;
    const tx = clamp(x, half, Math.max(half, this.W - half));
    this.tip.style.transform = `translate3d(${tx.toFixed(1)}px,0,0)`;
    this.tipX = tx; this.tipH = half;
    if (this.gUp) this.clash();
  }

  // ---------------------------------------------------------------- the ghost (the reel's bar)

  /** The ghost at x px along the bar: the knob, faint, and over it where it would go ("Biggest day  0:08"). */
  ghostAt(x) {
    if (!this.ghosts || !this.n) return;
    if (!this.W) this.measure();
    x = clamp(x, 0, this.W);
    const sw = this.sw, i = clamp(Math.floor(x / (sw + GAP)), 0, this.n - 1);
    const f = clamp((x - i * (sw + GAP)) / sw, 0, 1);
    const knob = this.cur * (sw + GAP) + this.p * sw;
    // (right over the knob it is the knob itself, not somewhere to go)
    if (Math.abs(x - knob) < 12 || this.side.blocked()) { this.unghost(); return; }
    const len = this.side.len(i), s = len ? Math.min(Math.floor(f * len), Math.max(0, Math.floor(len) - 1)) : 0;
    const key = `${i}:${s}`;
    if (key !== this.gKey) { this.gKey = key; this.gword.nodeValue = this.side.label(i, s); }
    this.gx = x;
    this.ghost.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    const half = (this.gword.nodeValue.length * this.ch) / 2 + 2;
    this.gtx = clamp(x, half, Math.max(half, this.W - half)); this.gth = half;
    this.gtip.style.transform = `translate3d(${this.gtx.toFixed(1)}px,0,0)`;
    if (!this.gUp) { void this.ghost.offsetWidth; this.gUp = true; this.el.classList.add('ghosting'); }   // (in where it is, not slid there)
    this.clash();
  }

  unghost() {
    if (!this.gUp) return;
    this.gUp = false; this.gx = -1;
    this.el.classList.remove('ghosting', 'crowded');
  }

  /** Where the two labels would run into each other, the knob's steps back for the ghost's. */
  clash() {
    const c = this.gUp && this.tipX != null && Math.abs(this.tipX - this.gtx) < this.tipH + this.gth + 8;
    this.el.classList.toggle('crowded', !!c);
  }

  /** A tap let go: the knob glides over to where the ghost was, and the ghost goes into it. */
  glide() {
    this.el.classList.add('gliding');
    clearTimeout(this.glideT);
    this.glideT = setTimeout(() => this.el.classList.remove('gliding'), this.reduced ? 0 : 460);
  }

  /** What the label and a screen reader say, changed only when it would read differently. */
  say() {
    const i = this.cur, len = this.side.len(i), d = this.said;
    const s = len ? Math.min(Math.floor(this.p * len), Math.floor(len)) : 0, of = len ? Math.round(len) : 0;
    const now = Math.round(((i + this.p) / this.n) * 100);
    if (now !== d.now) { d.now = now; this.el.setAttribute('aria-valuenow', String(now)); }
    if (i === d.i && s === d.s && of === d.of) return;
    d.i = i; d.s = s; d.of = of;
    this.word.nodeValue = this.side.label(i, s);
    this.el.setAttribute('aria-valuetext', this.side.text(i, s, of));
    if (this.shown) this.place();
  }

  bind() {
    const el = this.el;
    // (Nothing on the bar reaches the stage, the view's own swipes and holds, or the page: a hand on it is on the bar.)
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.hover = true;
      this.side.off();
      this.look();
    });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.hover = false; if (!this.press) this.unghost(); this.look(); } });
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e, false));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('lostpointercapture', (e) => this.up(e, true));
    el.addEventListener('keydown', (e) => this.key(e));
    el.addEventListener('focus', () => { this.focus = el.matches(':focus-visible'); this.look(); });
    el.addEventListener('blur', () => { this.focus = false; this.look(); });
  }

  down(e) {
    this.handed = null;
    e.stopPropagation();
    if (this.press || (e.pointerType === 'mouse' && e.button !== 0) || this.side.blocked()) return;
    // The line over the bar, tapped: on at once.
    if (this.cueState && e.target.closest && e.target.closest('.pl-next')) { e.preventDefault(); this.side.skip(); return; }
    e.preventDefault();
    try { this.el.setPointerCapture(e.pointerId); } catch { /* a pointer already gone */ }
    const r = this.el.getBoundingClientRect();
    this.left = r.left;
    if (r.width) this.W = r.width;
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, wait: false };
    this.held = true;
    this.side.off();
    this.side.begin();
    this.look();
    if (this.ghosts) {
      // Away from the knob: the ghost shows where it would go, and the knob stays where the reel is until the finger
      // lifts (a tap: it glides there) or moves (a drag: it comes to the finger).
      this.ghostAt(e.clientX - this.left);
      if (this.gUp) { this.press.wait = true; return; }
    }
    this.drag(e.clientX - this.left);
  }

  move(e) {
    if (e.pointerId === this.handed) return;                 // (a scroll that began here: the view's now, see below)
    e.stopPropagation();
    const P = this.press;
    if (!P) {
      // A cursor over the bar: the ghost where a click would take the reel.
      if (this.ghosts && e.pointerType === 'mouse' && this.hover) this.ghostAt(e.clientX - this.el.getBoundingClientRect().left);
      return;
    }
    if (e.pointerId !== P.id) return;
    // Up or down off the bar, not along it: a thumb scrolling the view that happened to start here. The press is let go
    // as though taken away (the view stays where it was), and the view takes the finger as its own scroll (handoff).
    const ax = Math.abs(e.clientX - P.x), ay = Math.abs(e.clientY - P.y);
    if (this.side.handoff && ay > 12 && ay > ax * 1.5 && ax < 18) {
      const { x, y } = P;
      this.up({ pointerId: P.id }, true);
      this.handed = e.pointerId;
      this.side.handoff(e, x, y);
      return;
    }
    if (!P.moved && Math.abs(e.clientX - P.x) > 3) {
      P.moved = true;
      if (P.wait) { P.wait = false; this.unghost(); }        // a drag after all: the knob comes to the finger
    }
    if (P.wait) { this.ghostAt(e.clientX - this.left); return; }
    this.drag(e.clientX - this.left);
  }

  up(e, cancelled) {
    if (e.pointerId === this.handed) { if (e.type !== 'lostpointercapture') this.handed = null; return; }   // (the view's: it reaches the view)
    if (e.stopPropagation) e.stopPropagation();
    const P = this.press;
    if (!P || e.pointerId !== P.id) return;
    this.press = null;
    try { this.el.releasePointerCapture(P.id); } catch { /* already let go */ }
    const tap = !!P.wait;
    if (!cancelled) this.at(e.clientX - this.left);
    else if (tap) { this.at(this.cur * (this.sw + GAP) + this.p * this.sw); }   // (taken away: the reel stays where it is)
    if (tap) {
      if (!cancelled) { this.glide(); this.show(this.ti, this.tf); }
      this.unghost();
    }
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    this.dirty = false;
    this.side.seek(this.ti, this.tf, false, P.moved);        // exactly there, set and all
    this.held = false;
    this.side.end(P.moved, cancelled);                       // (moved: dragged; not: a tap. cancelled: the phone took the touch)
    this.look();
  }

  /** Where a point along the bar falls: which segment, and how far through it. */
  at(x) {
    const sw = this.sw, n = this.n;
    if (!n) { this.ti = -1; return; }
    x = clamp(x, 0, this.W);
    const i = clamp(Math.floor(x / (sw + GAP)), 0, n - 1);
    this.ti = i;
    this.tf = clamp((x - i * (sw + GAP)) / sw, 0, 1);
  }

  /** The knob goes with the finger at once; the view follows on the next frame, with the latest place only. */
  drag(x) {
    this.at(x);
    if (this.ti < 0) return;
    if (this.ti !== this.tiWas) { if (this.tiWas != null) fx('tick', { p: 0.5 }); this.tiWas = this.ti; }   // a chapter goes by under the finger
    this.show(this.ti, this.tf);
    this.dirty = true;
    this.movedAt = performance.now();
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  frame() {
    this.raf = 0;
    if (!this.held) return;
    if (this.dirty) { this.dirty = false; this.side.seek(this.ti, this.tf, true, !!(this.press && this.press.moved)); }
    else this.side.idle(performance.now() - this.movedAt);
    if (this.side.busy()) this.raf = requestAnimationFrame(this.frame);   // the set has more to do: it does it while the finger rests
  }

  key(e) {
    const k = e.key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'Home' && k !== 'End' && k !== 'PageUp' && k !== 'PageDown') return;
    // (The view's own keys move whole chapters with the arrows: here, with the bar in hand, they are the bar's.)
    e.preventDefault();
    e.stopPropagation();
    if (this.press || this.side.blocked()) return;
    this.side.key(k);
  }

  /** Thick, with its knob and label, while a cursor is over it, a hand has it or the keyboard is on it. */
  look() {
    const on = this.held || this.hover || this.focus;
    this.el.classList.toggle('live', on);
    if (on && !this.shown) { this.shown = true; this.measure(); this.place(); }
    else if (!on) { this.shown = false; this.unghost(); }
  }
}

// ------------------------------------------------------------------ the reel

/**
 * The reel's chapters, scrubbed. The chapter is run on from where it is with its own clock (its waits, counts and
 * beats: story.js `run`) and the stage's (`run` in scene.js), blind, in coarse steps, to the moment the knob is on.
 * Going back, it starts again from its own beginning and is run on to there. Every word on it that comes in by a CSS
 * animation is then set to where that animation would be by then.
 */
class ReelSeek {
  constructor(st) {
    this.st = st;
    this.on = false;
    this.i = -1; this.T = 0;                   // the chapter, and the time on its clock, that the words are at
    this.stir = 0;                             // the last time on that clock anything on the words happened (as far as is known)
    this.off = null;                           // the chapter's clock less the set's (null: the set is not this chapter's)
    this.need = null;                          // what the set still needs: 'ahead' (running on) or 'back' (starting again)
    this.cam = null;                           // { c, at }: the lens's move, and when on the set's clock it began
    this.born = new Map();                     // each CSS animation on the chapter's words → when, on its clock, it started
    this.slide = null;
    this.mo = new MutationObserver(() => {});
    this.cost = {};                            // ms a step of each shot takes, and its setting up (measured as it goes)
  }

  get stage() { return this.st.stage; }

  begin() {
    const st = this.st, S = this.stage;
    this.from = st.i;
    st.hold = 0; st.touch = 0; st.handOn = false; st.focused = false;
    st.root.classList.remove('touching', 'held');
    st.ghost = null; st.ghostEl.style.opacity = '0';
    st.probe(null);
    if (S) { S.ptr.on = false; S.ptr.down = false; S.ptr.t = 0; S.still = true; }
    this.on = true;
    this.adopt();
  }

  /** The reel as it stands becomes where the scrub starts from. */
  adopt() {
    const st = this.st, S = this.stage;
    this.i = st.i; this.T = st.elapsed; this.need = null; this.cam = null;
    this.stir = this.T;                        // (what happened before now is not known: going back starts the chapter again)
    // The set has been running since about when this chapter's clock started; anything else (a cut still on its way,
    // the last screen) is put right on the first move.
    this.off = S && st.chapter && !S.pending && S.shot && st.want && S.shotName === st.want[0] ? st.elapsed - S.el : null;
    this.watch(st.slidesEl.children[st.i], true);
  }

  /** Follow a chapter's words: what is changing on them now is settled, and each animation on them is timed. */
  watch(el, now) {
    this.mo.disconnect();
    this.born.clear();
    this.slide = el || null;
    if (!el) return;
    if (now) {
      for (const n of el.querySelectorAll('*')) {
        if (!n._out) continue;
        n._out.onfinish = null; n._out.cancel(); n._out = null;
        if (n._next != null) n.innerHTML = n._next;
      }
    }
    for (const a of el.getAnimations({ subtree: true })) {
      if (now && !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) { try { a.finish(); } catch { /* endless */ } }
      // (As it stands, an animation is where it has got to on the page's clock, which ran on while the reel's waited.)
      this.born.set(a, now ? this.T - (a.currentTime || 0) / 1000 : 0);
    }
    this.mo.observe(el, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  /** Start chapter `i` again (`all`: its set too, cut to at once). */
  restart(i, all) {
    const st = this.st, S = this.stage;
    this.mo.disconnect();
    const t0 = performance.now();
    st.seeking = all ? 'all' : 'words';
    try { st.go(i, { quick: true, keep: !all }); } finally { st.seeking = false; }
    if (all && S) {
      S.fade = 1; S.look.fade = 1; S.push = 0; S.arriveT = null;   // a cut, straight to the light
      S.ptr.on = false;
      this.off = CUT; this.need = null; this.cam = null;
      this.note(`cut:${S.shotName}`, performance.now() - t0);
    }
    this.i = i; this.T = 0; this.stir = 0;
    this.watch(st.slidesEl.children[i], false);
  }

  note(k, ms, n = 1) { const c = this.cost[k]; this.cost[k] = c == null ? ms / n : c * 0.7 + (ms / n) * 0.3; }

  /** Take the reel to `f` of the way through chapter `i`. `live`: a finger is still moving it. */
  seek(i, f, live) {
    const st = this.st, S = this.stage;
    if (!this.on || !st.active || i < 0 || i >= st.list.length) return;
    const t0 = performance.now();
    st.scrubT = t0;                                          // a hand has moved the reel (together.js: theirs for a while)
    const len = st.lengthOf(i);
    const T = clamp(f * len, 0, Math.max(0, len - END));
    if (i !== st.i || !st.chapter || (S && this.off == null)) this.restart(i, true);
    else if (T < this.T - 1e-4 && T >= this.stir - 1e-6) {
      // Back over a stretch where nothing on the words happened (most of a chapter: the time it is read in): its clock
      // is simply put back. The lens goes back with it, and the set is put back exactly once the finger rests.
      st.rewind(this.T - T);
      this.T = T;
      if (S && this.off != null && S.el > T - this.off + 1e-3) {
        if (this.need !== 'back' && S.cam) this.cam = { c: S.cam, at: S.el - S.cam.t };
        this.need = 'back';
      }
      if (this.need === 'back') this.lens();
      this.place();
      return;
    }
    else if (T < this.T - 1e-4 && !S) this.restart(i, true);
    else if (T < this.T - 1e-4) {
      // Back: the words start again from the chapter's beginning. The set does too, if that fits in the frame; if it
      // does not (a set that is slow to run on), the lens goes back along its move for now, and the set is put back
      // once the finger rests.
      const name = S.shotName, need = this.cost[`cut:${name}`] ?? 0.3, per = this.cost[name] ?? 0.05;
      const steps = Math.min(STEPS * 2, Math.ceil(Math.max(0, T - CUT) / STEP));
      if (!live || need + steps * per < BUDGET * 0.6) this.restart(i, true);
      else {
        if (this.need !== 'back' && S.cam) this.cam = { c: S.cam, at: S.el - S.cam.t };
        this.restart(i, false);
        this.need = 'back';
      }
    }
    this.ahead(T, t0, live);
    this.place();
  }

  /** Run the words (and the set with them, for as long as the frame allows) on from where they are to `T`. */
  ahead(T, t0, live) {
    const st = this.st, S = this.stage, D = T - this.T;
    const n = Math.max(1, Math.min(Math.ceil(D / STEP), STEPS)), h = D > 0 ? Math.min(COARSE, D / n) : 0;
    const slow = () => live && performance.now() - t0 > BUDGET;
    const words = this.need === 'back', alone = words || !S || this.off == null;
    st.seeking = words ? 'words' : 'all';
    let setMs = 0, setN = 0;
    try {
      while (this.T < T - 1e-6) {
        let dt = Math.min(h, T - this.T);
        // (With no set to keep in step, the words take one step over a stretch where nothing on them happens.)
        if (alone) { const q = st.calm(); if (q > dt) dt = Math.min(q, T - this.T); }
        const k = st.beatK, fires = st.fires;
        st.run(dt);
        this.T += dt;
        if (st.beatK !== k || st.fires !== fires || st.moving) this.stir = this.T;
        if (!words && S && this.off != null) {
          const want = this.T - this.off;
          if (S.el < want - 1e-6 && !slow()) {
            const a = performance.now();
            S.run(Math.min(want - S.el, Math.max(dt, COARSE)));
            setMs += performance.now() - a; setN++;
          }
        }
        if (this.mo.takeRecords().length) { this.mark(); this.stir = this.T; }
      }
    } finally { st.seeking = false; }
    if (setN) this.note(S.shotName, setMs, setN);
    if (!words && S && this.off != null) {
      const want = this.T - this.off;
      // Caught up, or not yet (the frame's time ran out): the rest is done in the frames after, finger moving or not.
      this.need = S.el < want - 1e-3 ? 'ahead' : null;
      if (this.need) this.catchUp(t0, live);
    }
    if (this.need === 'back') this.lens();
    // Nothing the reel did on the way is left half-done: a touch it showed, a chapter's clock it handed back to a hand.
    st.ghost = null; st.ghostEl.style.opacity = '0';
    st.hold = 0; st.touch = 0; st.handOn = false;
  }

  /** Every animation that has started on the words since they were last looked at starts now, on their clock. */
  mark() {
    if (!this.slide) return;
    for (const a of this.slide.getAnimations({ subtree: true })) if (!this.born.has(a)) this.born.set(a, this.T);
  }

  /** The set run on toward where the words are, as far as the frame allows (all the way, `live` false). */
  catchUp(t0, live) {
    const S = this.stage;
    if (!S || this.off == null || this.need !== 'ahead') return;
    const want = this.T - this.off;
    const a = performance.now();
    let k = 0;
    while (S.el < want - 1e-3 && !(live && performance.now() - t0 > BUDGET)) { S.run(Math.min(COARSE, want - S.el)); k++; }
    if (k) this.note(S.shotName, performance.now() - a, k);
    if (S.el >= want - 1e-3) this.need = null;
  }

  /** Going back while the set waits: the lens alone goes back along its move. */
  lens() {
    const S = this.stage, C = this.cam;
    if (!S || !C || S.cam !== C.c || this.off == null) return;
    C.c.t = clamp(this.T - this.off - C.at, 0, C.c.dur);
  }

  /** Each animation on the words set to where it would be by now on the chapter's clock (and held there while a hand is). */
  place() {
    const T = this.T, rate = this.on ? 0 : 1;
    for (const [a, b] of this.born) {
      if (a.playState === 'idle') { this.born.delete(a); continue; }
      try {
        a.currentTime = Math.max(0, (T - b) * 1000);
        if (a.playbackRate !== rate) a.playbackRate = rate;
      } catch { this.born.delete(a); }
    }
    // A clip plays from where the chapter's clock has it.
    if (this.slide) for (const v of this.slide.querySelectorAll('video')) {
      if (v.readyState < 1) continue;
      v.currentTime = clamp(T - this.st.lead, 0, v.duration || 0);
      if (this.on) v.pause();
    }
  }

  /** A finger resting on the bar: the set catches up, and after a moment's rest is put back exactly. */
  idle(ms) {
    const t0 = performance.now();
    if (this.need === 'ahead') this.catchUp(t0, true);
    else if (this.need === 'back' && ms >= REST) {
      const T = this.T;
      this.restart(this.i, true);
      this.ahead(T, t0, true);
      this.place();
    }
  }

  busy() { return !!this.need; }

  /** Let go: the set is put exactly where the words are, and the chapter plays on from there. */
  end() {
    const st = this.st, S = this.stage;
    if (!this.on) return;
    if (this.need === 'back') { const T = this.T; this.restart(this.i, true); this.ahead(T, performance.now(), false); }
    else if (this.need === 'ahead') this.catchUp(0, false);
    this.on = false;
    this.place();
    this.mo.disconnect();
    this.born.clear();
    this.slide = null;
    if (S) S.still = false;
    st.elapsed = this.T;
    st.scrubT = performance.now();
    st.band();
    const c = st.chapter;
    if (st.i !== this.from && c) st.cb.onChapter && st.cb.onChapter({ i: st.i, id: c.id, lead: 0, quiet: true });
  }

  /** The keys, with the bar in hand: a second either way, a chapter either way, the year's start or end. */
  key(k) {
    const st = this.st, n = st.list.length;
    if (!n) return;
    let i = clamp(st.i, 0, n - 1), t = st.i >= n ? st.lengthOf(n - 1) : st.elapsed;
    if (k === 'Home') { i = 0; t = 0; }
    else if (k === 'End') { i = n - 1; t = st.lengthOf(i); }
    else if (k === 'PageDown') { if (i < n - 1) { i++; t = 0; } else t = st.lengthOf(i); }
    else if (k === 'PageUp') { if (t < 1.5 && i > 0) i--; t = 0; }
    else {
      t += k === 'ArrowRight' || k === 'ArrowUp' ? 1 : -1;
      while (t < 0 && i > 0) { i--; t += st.lengthOf(i); }
      while (t > st.lengthOf(i) - END && i < n - 1) { t -= st.lengthOf(i); i++; }
    }
    t = clamp(t, 0, st.lengthOf(i));
    this.begin();
    this.seek(i, t / Math.max(1e-6, st.lengthOf(i)), false);
    this.end();
  }
}

/** The reel's line (story.js): its chapters, a stretch of time each. */
export function reelBar(st) {
  const seek = new ReelSeek(st);
  // A tap on the reel that brings in the rest of what is coming (story.js onward): the chapter run on to `T` on its
  // own clock, words, counts and set, as a let-go scrub would leave it.
  st.jumpTo = (T) => {
    if (!st.active || !st.chapter || st.i >= st.list.length) return;
    seek.begin();
    seek.seek(st.i, T / Math.max(1e-6, st.lengthOf(st.i)), false);
    seek.end();
  };
  return new Bar(st.lineEl, {
    ghost: true,
    count: () => st.list.length,
    len: (i) => st.lengthOf(i),
    label: (i, s) => `${st.list[i] ? st.list[i].kicker : ''}\u2002${clock(s)}`,   // (its name, then a little air, then its time)
    text: (i, s, of) => `${st.list[i] ? st.list[i].kicker : 'Chapter'}, ${s} of ${of} seconds`,
    blocked: () => !st.active || st.diving || st.overlay || st.frozen || document.body.classList.contains('spatial') || !!document.querySelector(BUSY),
    off: () => { const S = st.stage; if (S) S.ptr.on = false; st.reading = false; },   // (the cursor is on the bar, not the words)
    begin: () => seek.begin(),
    seek: (i, f, live) => seek.seek(i, f, live),
    idle: (ms) => seek.idle(ms),
    busy: () => seek.busy(),
    end: () => seek.end(),
    key: (k) => seek.key(k),
    skip: () => { if (!st.atIndex && !st.frozen) st.next(); },
    handoff: (e, x, y) => st.adoptSwipe && st.adoptSwipe(e, x, y),   // a thumb scrolling the reel from the bar (story.js)
  });
}

// ------------------------------------------------------------------ the ride

/**
 * Story's ride (journey.js): a segment a stop. Dragging rolls the train along the line under the knob (a stop is in
 * the middle of its segment), and it draws up at the stop it is let go over. The keys go a stop either way.
 */
export function rideBar(J) {
  const name = (s) => (s ? (s.kind === 'words' && s.sign ? s.sign : s.kicker) : '');
  const to = (i) => { if (J.n) J.go(clamp(i, 0, J.n - 1)); };
  return new Bar(J.$.rail, {
    count: () => J.n,
    len: () => 0,
    label: (i) => name(J.line[i]),
    text: (i) => `${name(J.line[i])}, stop ${i + 1} of ${J.n}`,
    blocked: () => !J.active || J.overlay || J.sharing || J.landing || !!document.querySelector(BUSY),      // (landing: in from the sky, not down yet)
    off: () => { const S = J.stage; if (S) S.ptr.on = false; },
    begin() {
      if (J.out) J.getIn();
      J.drive = null; J.fact = null;
      J.letGo();
      J.scrubbing = true;
    },
    seek(i, f, live, moved) {
      if (!J.n) return;
      if (!moved) { this.tap = i; return; }  // a tap is not a drag: the train waits for the finger to lift (end)
      J.move = null;
      J.goal = clamp(i + f - 0.5, 0, J.n - 1);
      const at = clamp(Math.round(J.goal), 0, J.n - 1);
      if (at !== J.at) { J.at = at; J.pg = 0; J.dwell = 0; J.mark(); }
    },
    idle() {},
    busy: () => false,
    end(moved, cancelled) {
      J.scrubbing = false;
      if (!J.n) return;
      // The phone took the touch away (the home bar, a notification) before it was a tap: the train stays put.
      if (cancelled && !moved) { J.goal = J.pos; return; }
      // A tap on a stop's segment: the ride there, eased out and in (a glide, not a whip across the mountain).
      if (!moved) {
        const k = clamp(this.tap, 0, J.n - 1);
        J.goal = J.pos;
        J.go(k, clamp(1.4 + Math.abs(k - J.pos) * 0.8, 1.4, 4.2));
        return;
      }
      const i = clamp(Math.round(J.goal), 0, J.n - 1);
      J.go(i, clamp(0.6 + Math.abs(i - J.pos) * 2.2, 0.6, 2.4));
    },
    skip() {},
    key(k) {
      const i = J.at;
      if (k === 'Home') to(0);
      else if (k === 'End') to(J.n - 1);
      else to(i + (k === 'ArrowRight' || k === 'ArrowUp' || k === 'PageDown' ? 1 : -1));
    },
  });
}
