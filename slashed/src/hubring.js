// The overview's wreath: the reel's finale as a loop (wreath.js), standing in the head of the hero.
//
// It is the live stage itself, not a copy of it. While the overview is showing, the stage's canvas is set into the
// hero (its `.ring-art` box), drawn at that box's size, and stepped from here; anywhere else it goes back where it
// lives, full-window behind every other view, and the view it goes to cuts to its own shot from black. Light the
// stage adds (the glow, the ring that goes out from the card) is composited by the page as it is everywhere else,
// over the hero's own dunes.
//
// It is still while the hero is out of sight (scrolled away, or swapped for a month), and holds the first frame of
// its round for anyone who has asked for less motion. When the share sheet borrows the stage (ringloop.js) the
// wreath lets go of it (`hold`) and takes it back after (`again`).
//
// Remove this file, its lines in main.js (`HubRing`, `ring`) and the `.ring-art` box in hub.js and hub.css, and the
// hero is words over the dunes again.

import { OUT } from './finale.js';

// The wreath closed and struck (its widest while it is whole), in the stage's units: it fills 84 % of the box's
// shorter side, and opening as it lets go it runs a little into the box's feathered edge.
const SPAN = 2 * (OUT + 0.26) + 0.15;
const FILL = 0.84;

export class HubRing {
  constructor(stage, { reduced = false } = {}) {
    this.S = stage;
    this.reduced = reduced;
    this.el = null;                  // the box it stands in
    this.on = false;                 // the stage is ours
    this.held = false;               // …but lent on to the share sheet for now
    this.seen = true;
    this.home = stage.canvas.parentNode;
    this.next = stage.canvas.nextSibling;
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.fit()) : null;
    this.io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { this.seen = es[es.length - 1].isIntersecting; })
      : null;
  }

  /** Stand the wreath in `el` (the hero's `.ring-art`). A box drawn afresh takes it over where it is. */
  show(el) {
    if (!el) return;
    const S = this.S, was = this.on;
    if (this.el && this.el !== el) this.watch(this.el, false);
    if (this.el !== el) { this.el = el; this.watch(el, true); }
    el.appendChild(S.canvas);
    S.canvas.classList.add('in-hub');
    this.on = true;
    this.fit();
    if (!was) this.start();
  }

  watch(el, on) {
    if (this.ro) on ? this.ro.observe(el) : this.ro.unobserve(el);
    if (this.io) on ? this.io.observe(el) : this.io.unobserve(el);
  }

  /** Draw at the box's own size. */
  fit() {
    if (!this.on || this.held || !this.el) return;
    const r = this.el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    this.S.lend(Math.round(r.width * d), Math.round(r.height * d));
    this.S.canvas.style.visibility = '';
  }

  /** The wreath, coming up out of the dark. */
  start() {
    const S = this.S, b = SPAN / FILL;
    S.pending = { name: 'wreath', params: { frame: { box: [b, b], shift: [0, 0], az: -6, el: 2 } } };
    S.cut();
    S.fade = 0; S.look.fade = 0;
    if (this.reduced) S.state.tau = 0;
  }

  /** The share sheet is borrowing the stage. */
  hold() { if (this.on) this.held = true; }

  /** …and has given it back. */
  again() {
    if (!this.on) return;
    this.held = false;
    if (this.el) { this.el.appendChild(this.S.canvas); this.S.canvas.classList.add('in-hub'); }
    this.fit();
    this.start();
  }

  tick(dt) {
    const S = this.S;
    if (!this.on || this.held || !this.seen || !this.el || !this.el.isConnected || !S.lent) return;
    S.update(dt);
  }

  /** Put the stage back where it lives, dark, for whatever view comes next. */
  hide() {
    if (!this.on) return;
    const S = this.S;
    this.on = false; this.held = false;
    if (this.el) this.watch(this.el, false);
    this.el = null;
    S.canvas.classList.remove('in-hub');
    this.home.insertBefore(S.canvas, this.next);
    S.giveBack();
    S.dark();
  }
}
