// Wrapped — a party's hands, seen live (together.js). While two or more of a group look at the same thing (the reel's
// same chapter, the same stop of Story, the party table, the overview and its charts), each sees the others' pointers
// move, in their ink with their first name, and a ring wherever one of them taps or clicks. It is meant to feel like
// a screen shared: on a chart (the year's bars, a lens's line) a hand on it is shown on everyone's chart too, so when
// one of you picks a bar, the others see that bar picked.
//
// Where: a point is sent as the element under it (its place in the page, which every phone has the same) and where in
// that element, so it lands on the same thing on a phone and on a laptop. Failing that, where on the screen.
// What goes out: those two, ten a second at most while the pointer moves, and taps. Nothing of what is under it.

import { inkCss } from './together.js';

const RATE = 0.1;                 // seconds between two moves sent
const GONE = 4;                   // a pointer not heard from for this long fades
const SHOWN = 8;                  // at most this many other hands at once (the leader's always one of them)
const SKIP = '.tg, .tg-fx, .cu, .cr-pill, .slash-menu, .mn, .sheet-backdrop, input, textarea';
const CHART = '.yc-plot, .lz-plot';
// Only where it is a screen watched together: the highlight reel, and the party's table (where the slashes show).
// Anywhere you are in it yourself (Story, Spatial, the overview) nobody else's pointer is drawn over it.
const SHARED = new Set(['reel', 'table']);
const first = (n) => String(n || '').split(' ')[0];
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** Where an element is in the page: its index among its parent's children, from the body down ('' : not to be sent). */
function pathOf(el) {
  if (!el || !el.closest || el.closest(SKIP)) return '';
  const out = [];
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const P = e.parentElement;
    if (!P) return '';
    out.push(Array.prototype.indexOf.call(P.children, e));
    if (out.length > 40) return '';
  }
  return out.reverse().join('.');
}
function atPath(p, tag) {
  if (!p || !/^[\d.]{1,160}$/.test(p)) return null;
  let e = document.body;
  for (const k of p.split('.')) { e = e && e.children[Number(k)]; if (!e) return null; }
  return e && (!tag || e.tagName === tag) ? e : null;
}

// Off the train on foot, or flying: the world is 3D and everyone is in it as themselves, so no pointers are shown
// or sent (a pointer there is only a finger steering the camera, and drawn over the figures it reads as lag).
const in3d = () => !!document.querySelector('#journey.isout') || document.body.classList.contains('aloft') || document.body.classList.contains('flying');

export class Cursors {
  constructor(T) {
    this.T = T;
    this.them = new Map();          // id → { el, x, y, tx, ty, seen }
    this.sendT = 0;
    this.last = null;
    this.dirty = false;
    this.mirroring = false;
    const L = this.el = document.createElement('div');
    L.className = 'cu';
    L.setAttribute('aria-hidden', 'true');
    document.body.appendChild(L);
    addEventListener('pointermove', (e) => this.moved(e), { passive: true, capture: true });
    addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true, capture: true });
    addEventListener('pointerup', (e) => this.up(e), { passive: true, capture: true });
    T.cursors = this;
    T.onSee(() => { for (const id of [...this.them.keys()]) if (!T.sees(id)) this.drop(id); });
  }

  /** Whether hands are shared here now: in a party, with someone of your group looking at the same thing. */
  live() {
    const T = this.T;
    if (!T.on || !T.s || T.off || T.see === 'none' || in3d()) return false;
    const me = T.person(T.id);
    if (!me || !SHARED.has(me.w)) return false;
    let n = 0;
    for (const p of T.s.people) if (!p.bot && p.id !== T.id && T.mate(p.id) && p.w === me.w && (p.at ? p.at.i : -1) === (me.at ? me.at.i : -1)) n++;
    this.crowd = n;
    return !!me && n > 0;
  }

  /** A point, as it goes out: the element under it and where in it, and where on the screen. */
  point(x, y) {
    const el = document.elementFromPoint(x, y), p = pathOf(el);
    const r = p ? el.getBoundingClientRect() : null;
    return { x: Math.round((x / innerWidth) * 1000) / 1000, y: Math.round((y / innerHeight) * 1000) / 1000, p: p || undefined, g: p ? el.tagName : undefined, rx: r ? Math.round(((x - r.left) / Math.max(1, r.width)) * 1000) / 1000 : undefined, ry: r ? Math.round(((y - r.top) / Math.max(1, r.height)) * 1000) / 1000 : undefined, c: el && el.closest && el.closest(CHART) ? 1 : undefined };
  }

  moved(e) {
    if (this.mirroring || !e.isPrimary) return;
    this.last = { x: e.clientX, y: e.clientY };
    this.dirty = true;
  }

  up(e) {
    if (this.mirroring || !e.isPrimary || !this.live()) return;
    const d = this.down;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return;
    const m = { t: 'ck', ...this.point(e.clientX, e.clientY) };
    this.T.sendHand(m);
  }

  /** What a hand of someone else's did (together.js passes it on). */
  hear(m, from) {
    const T = this.T;
    if (!m || typeof m !== 'object' || !T.mate(from) || !T.sees(from)) return;
    const p = T.person(from), me = T.person(T.id);
    if (!p || !me || !SHARED.has(me.w) || p.w !== me.w || (p.at ? p.at.i : -1) !== (me.at ? me.at.i : -1)) return;
    // Where it lands here: on the same element if this page has it, else at the same place on the screen.
    const el = m.p ? atPath(String(m.p), typeof m.g === 'string' ? m.g : '') : null;
    let x = clamp01(m.x) * innerWidth, y = clamp01(m.y) * innerHeight;
    if (el) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) { x = r.left + clamp01(m.rx) * r.width; y = r.top + clamp01(m.ry) * r.height; } }
    // The leader leads: their hand on a chart picks for everyone; anyone else's shows, and picks only on their own screen.
    const lead = T.driver ? T.driver(p.w) === from : T.s && T.s.lead === from;
    let H = this.them.get(from);
    if (!H && !lead && this.them.size >= SHOWN) {
      // (A crowd: only so many hands at once, the ones heard from last; a tap still rings.)
      let old = null;
      for (const [id, h] of this.them) if (!h.lead && (!old || h.seen < old[1].seen)) old = [id, h];
      if (!old || performance.now() - old[1].seen < 1500) { if (m.t === 'ck') this.ring(x, y, p.ink); return; }
      this.drop(old[0]);
    }
    if (!H) {
      const e = document.createElement('div');
      e.className = 'cu-h';
      e.innerHTML = '<i></i><b></b>';
      this.el.appendChild(e);
      H = { el: e, x, y, tx: x, ty: y, seen: 0, b: e.querySelector('b') };
      this.them.set(from, H);
    }
    H.tx = x; H.ty = y; H.seen = performance.now(); H.lead = lead;
    H.el.classList.toggle('lead', lead);
    H.el.style.setProperty('--c', inkCss(p.ink));
    const nm = first(p.name);
    if (H.b.textContent !== nm) H.b.textContent = nm;
    H.el.classList.add('on');
    // On a chart, the hand is everyone's: the bar it is over is shown here too, and a tap picks it here too.
    const chart = el && el.closest ? el.closest(CHART) : null;
    if (chart && lead && (m.t === 'cur' || m.t === 'ck')) this.mirror(chart, x, y, m.t === 'ck');
    if (m.t === 'ck') this.ring(x, y, p.ink);
  }

  mirror(box, x, y, tap) {
    this.mirroring = true;
    try {
      const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'mouse', isPrimary: false, button: 0, pointerId: 9 };
      box.dispatchEvent(new PointerEvent('pointermove', o));
      if (tap) box.dispatchEvent(new PointerEvent('pointerup', o));
    } catch (_) { /* an old browser: the ring is enough */ }
    this.mirroring = false;
  }

  ring(x, y, ink) {
    const r = document.createElement('i');
    r.className = 'cu-r';
    r.style.setProperty('--c', inkCss(ink));
    r.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    r.addEventListener('animationend', () => r.remove());
    this.el.appendChild(r);
    setTimeout(() => r.remove(), 1200);
  }

  drop(id) { const H = this.them.get(id); if (H) { H.el.remove(); this.them.delete(id); } }

  tick(dt) {
    const T = this.T;
    // Out: your pointer, ten times a second at most, while it moves and someone looks with you.
    this.sendT -= dt;
    if (this.dirty && this.sendT <= 0 && this.last) {
      this.sendT = RATE;
      this.dirty = false;
      // (A crowd sends less often, so twenty hands never swamp whoever passes them on.)
      const n = this.crowd || 0;
      this.sendT = RATE * (1 + Math.max(0, n - 4) / 4);
      if (this.live()) this.T.sendHand({ t: 'cur', ...this.point(this.last.x, this.last.y) });
    }
    // In: each pointer eases to where it was said to be, and fades once not heard from. (None in 3D: `in3d`.)
    const mine = T.on && T.s ? T.person(T.id) : null;
    const hide = in3d() || !mine || !SHARED.has(mine.w);
    if (hide !== this.hid) { this.hid = hide; this.el.style.visibility = hide ? 'hidden' : ''; }
    const now = performance.now(), k = 1 - Math.exp(-14 * dt);
    for (const [id, H] of this.them) {
      if (!T.on || !T.person(id) || now - H.seen > GONE * 1000) { if (now - H.seen > (GONE + 1) * 1000 || !T.on || !T.person(id)) this.drop(id); else H.el.classList.remove('on'); continue; }
      H.x += (H.tx - H.x) * k; H.y += (H.ty - H.y) * k;
      H.el.style.transform = `translate3d(${H.x.toFixed(1)}px, ${H.y.toFixed(1)}px, 0)`;
    }
  }
}
