// Wrapped Party — what a live show lays over the table: bright slashes in the air when an answer lands, the
// reactions people send drifting up the side, a vote flying from a player to the card they picked, and the few
// words the host says. All of it is light over the stage; nothing here knows the rules of the game (party.js).

// The slashes are the page's one accent (styles.css: --gold, --gold-hi, --glow), bright ones and a few dimmer.
function accent() {
  const css = getComputedStyle(document.documentElement), v = (k, d) => css.getPropertyValue(k).trim() || d;
  const glow = v('--glow', '214, 222, 234');
  return [v('--gold', '#d3d8e0'), v('--gold-hi', '#ffffff'), v('--gold-hi', '#ffffff'), `rgba(${glow}, .6)`];
}

export class Fx {
  constructor(root, { reduced = false } = {}) {
    this.root = root;
    this.reduced = reduced;
    this.bits = [];
    this.tones = accent();
    this.dirty = false;
    this.shown = true;      // whether the confetti's layer is showing (hidden while nothing is in the air)
    const mk = (cls, tag = 'div') => { const el = document.createElement(tag); el.className = cls; el.setAttribute('aria-hidden', 'true'); root.appendChild(el); return el; };
    this.canvas = mk('pt-confetti', 'canvas');
    this.g = this.canvas.getContext('2d');
    this.float = mk('pt-float');
    this.call = mk('pt-call');
    this.size();
    addEventListener('resize', () => this.size(), { passive: true });
  }

  size() {
    const r = this.root.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
    this.w = r.width || innerWidth; this.h = r.height || innerHeight; this.k = k;
    this.canvas.width = Math.round(this.w * k); this.canvas.height = Math.round(this.h * k);
  }

  /** Slashes of light thrown from a point (CSS pixels in the party's own box). */
  burst(x, y, n = 36, power = 1) {
    if (this.reduced) return;
    if (!this.w) this.size();
    for (let i = 0; i < n && this.bits.length < 220; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.3, v = (260 + Math.random() * 520) * power;
      this.bits.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * power, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 9,
        spin: Math.random() * 6.28, vs: 6 + Math.random() * 10, len: 7 + Math.random() * 13, wide: 1.6 + Math.random() * 1.6,
        t: 0, life: 1.3 + Math.random() * 1.2, c: this.tones[(Math.random() * this.tones.length) | 0],
      });
    }
  }

  /** A whole-room shower, for the end of a game someone won. */
  rain(n = 70) {
    if (this.reduced) return;
    if (!this.w) this.size();
    for (let i = 0; i < n && this.bits.length < 220; i++) {
      this.bits.push({
        x: Math.random() * this.w, y: -20 - Math.random() * this.h * 0.4, vx: (Math.random() - 0.5) * 60, vy: 120 + Math.random() * 200, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 6,
        spin: Math.random() * 6.28, vs: 5 + Math.random() * 8, len: 8 + Math.random() * 14, wide: 1.6 + Math.random() * 1.8,
        t: 0, life: 2.6 + Math.random() * 1.6, c: this.tones[(Math.random() * this.tones.length) | 0], soft: true,
      });
    }
  }

  tick(dt) {
    const B = this.bits, g = this.g;
    // Hidden while there is nothing in the air, so a whole screen of empty canvas is not blended over the room every frame.
    if (!B.length) {
      if (this.dirty) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height); this.dirty = false; }
      if (this.shown) { this.canvas.style.visibility = 'hidden'; this.shown = false; }
      return;
    }
    if (!this.shown) { this.canvas.style.visibility = ''; this.shown = true; }
    g.setTransform(this.k, 0, 0, this.k, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.lineCap = 'round';
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i];
      b.t += dt;
      if (b.t >= b.life || b.y > this.h + 40) { B.splice(i, 1); continue; }
      const drag = Math.exp(-(b.soft ? 0.4 : 1.7) * dt);
      b.vx *= drag; b.vy = b.vy * drag + (b.soft ? 160 : 980) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt; b.spin += b.vs * dt;
      // A slash turning in the air: seen edge-on it thins to a hair, and it catches the light as it comes round.
      const face = Math.abs(Math.cos(b.spin)), a = Math.min(1, (b.life - b.t) / 0.5) * (0.35 + 0.65 * face);
      const dx = Math.cos(b.rot) * b.len * 0.5, dy = Math.sin(b.rot) * b.len * 0.5;
      g.globalAlpha = a; g.strokeStyle = b.c; g.lineWidth = Math.max(0.6, b.wide * face);
      g.beginPath(); g.moveTo(b.x - dx, b.y - dy); g.lineTo(b.x + dx, b.y + dy); g.stroke();
    }
    g.globalAlpha = 1;
    this.dirty = true;
  }

  /**
   * A reaction in the air, as on a live stream: it pops out at the foot of the column at the right edge (`x`, `y`,
   * in the party's own box; someone else's with their name under it), overshooting a little, then floats up on a
   * narrow wave, tilting back to upright, and fades in the last part of its rise. A few at most are in the air at
   * once: the oldest makes room.
   */
  react(emoji, { name = '', x = null, y = null, top = null, mine = false } = {}) {
    while (this.float.childElementCount >= 14) this.float.firstElementChild.remove();
    const el = document.createElement('span');
    el.className = `pt-r${mine ? ' mine' : ''}`;
    el.innerHTML = `<b></b>${name ? '<i></i>' : ''}`;
    el.firstChild.textContent = emoji;
    if (name) el.lastChild.textContent = name;
    const w = this.w || innerWidth, h = this.h || innerHeight;
    // Centred on its point, and kept clear of the edges so the name under it is never cut.
    const x0 = Math.max(38, Math.min(w - (name ? 40 : 28), x != null ? x : w - 44));
    const y0 = y != null ? y : h - 150;
    el.style.left = `${x0}px`; el.style.top = `${y0}px`;
    this.float.appendChild(el);
    if (this.reduced) {
      el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1400, fill: 'both' }).onfinish = () => el.remove();
      return;
    }
    // A narrow wave, so the column stays a column; one after another they weave because each starts at its own phase.
    // `top`: it is gone before it reaches this (the lowest word above the column).
    const rise = Math.max(70, Math.min(165 + Math.random() * 55, top != null ? y0 - top - 16 : Infinity)), sway = (6 + Math.random() * 5) * (Math.random() < 0.5 ? -1 : 1);
    const ph = Math.random() * Math.PI * 2, tilt = (Math.random() - 0.5) * 24, dur = 2000 * (0.85 + Math.random() * 0.3);
    const at = (k, sc, op) => {
      const up = 1 - Math.pow(1 - k, 2.2);                               // quick off the mark, slowing as it goes
      const dx = sway * Math.sin(ph + k * Math.PI * 2.4) * Math.min(1, k * 3);
      return { offset: k, opacity: op, transform: `translate(-50%, -50%) translate3d(${dx.toFixed(1)}px, ${(-rise * up).toFixed(1)}px, 0) rotate(${(tilt * (1 - k) * 0.6).toFixed(1)}deg) scale(${sc.toFixed(3)})` };
    };
    const frames = [
      { offset: 0, opacity: 0, transform: `translate(-50%, -50%) translate3d(0, 6px, 0) rotate(${tilt.toFixed(1)}deg) scale(.4)`, easing: 'cubic-bezier(.2, 1.7, .45, 1)' },
      { ...at(0.1, 1.22, 1), easing: 'ease-out' },
      at(0.18, 1, 1),
    ];
    for (let k = 0.3; k < 1.001; k += 0.1) frames.push(at(Math.min(1, k), k <= 0.55 ? 1 : 1 - 0.18 * (k - 0.55) / 0.45, k <= 0.55 ? 1 : Math.max(0, 1 - (k - 0.55) / 0.45)));
    el.animate(frames, { duration: dur, fill: 'both' }).onfinish = () => el.remove();
  }

  /**
   * Someone at the table sent a reaction: it pops out of the top right of their disc (`at`, the disc's box in the
   * party's own coordinates), where it covers the ring and never the initials, bobs there a moment, and sinks back
   * into the disc as it goes.
   */
  badge(emoji, at) {
    const el = document.createElement('span');
    el.className = 'pt-b';
    el.textContent = emoji;
    el.style.left = `${at.x + at.w - 2}px`; el.style.top = `${at.y + 2}px`;
    this.float.appendChild(el);
    while (this.float.childElementCount > 18) this.float.firstElementChild.remove();
    const T = 'translate(-50%, -50%)';
    const frames = this.reduced
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
        { offset: 0, opacity: 0, transform: `${T} scale(.2) rotate(-24deg)`, easing: 'cubic-bezier(.2, 1.8, .4, 1)' },
        { offset: 0.14, opacity: 1, transform: `${T} scale(1.15) rotate(6deg)`, easing: 'ease-in-out' },
        { offset: 0.24, opacity: 1, transform: `${T} scale(1) rotate(0deg)`, easing: 'ease-in-out' },
        { offset: 0.42, opacity: 1, transform: `${T} translate3d(0, -3px, 0) rotate(-4deg)`, easing: 'ease-in-out' },
        { offset: 0.6, opacity: 1, transform: `${T} translate3d(0, 0, 0) rotate(3deg)`, easing: 'cubic-bezier(.5, 0, .2, 1)' },
        { offset: 1, opacity: 0, transform: `${T} translate3d(-5px, 5px, 0) scale(.45) rotate(0deg)` },
      ];
    el.animate(frames, { duration: 1900, fill: 'both' }).onfinish = () => el.remove();
  }

  /**
   * The same reaction sent again and again: one count at the foot of the column (`x` its right edge, `y` its
   * middle) that keeps climbing, a bump on every tap, a little bigger with each (up to half again its size); it
   * lets go a moment after the last one.
   */
  combo(emoji, n, x, y) {
    let c = this.comboEl;
    if (!c || !c.isConnected) {
      c = this.comboEl = document.createElement('span');
      c.className = 'pt-combo';
      c.innerHTML = '<b></b><i></i>';
      this.float.appendChild(c);
    }
    if (c.out) { c.out.cancel(); c.out = null; }
    c.firstChild.textContent = emoji;
    c.lastChild.textContent = `×${n}`;
    const w = this.w || innerWidth;
    c.style.left = `${Math.min(w - 8, x)}px`; c.style.top = `${y}px`;
    const big = Math.min(1.5, 1 + (n - 3) * 0.07);
    c.style.setProperty('--s', big.toFixed(3));
    if (!this.reduced) c.animate([{ transform: `translate(-100%, -50%) scale(${(big * 1.22).toFixed(3)})` }, { transform: `translate(-100%, -50%) scale(${big.toFixed(3)})` }], { duration: 320, easing: 'cubic-bezier(.2, 1.6, .4, 1)' });
    c.style.opacity = '1';
    clearTimeout(c.t);
    c.t = setTimeout(() => {
      c.out = c.animate([{ opacity: 1, transform: `translate(-100%, -50%) scale(${big.toFixed(3)})` }, { opacity: 0, transform: `translate(-100%, -50%) scale(${(big * 0.8).toFixed(3)})` }], { duration: 480, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
      c.out.onfinish = () => { c.remove(); if (this.comboEl === c) this.comboEl = null; };
    }, 900);
  }

  /** The host says something: a word or two across the middle (`num`: one of the last three seconds). */
  say(text, kind = 'say') {
    const c = this.call;
    c.className = 'pt-call';
    c.textContent = text;
    if (!text) return;
    void c.offsetWidth;
    c.classList.add(kind, 'on');
  }

  /** Something small flies from one place on the page to another (a vote, to the card it was cast for). */
  fly(html, from, to, { delay = 0, dur = 560 } = {}) {
    return new Promise((done) => {
      if (this.reduced || !from || !to || !from.width || !to.width) return done();
      const el = document.createElement('i');
      el.className = 'pt-fly';
      el.innerHTML = html;
      const s0 = from.width, s1 = to.width;
      el.style.cssText = `left:${from.left}px;top:${from.top}px;width:${s0}px;height:${s0}px;`;
      document.body.appendChild(el);
      const dx = to.left + s1 / 2 - (from.left + s0 / 2), dy = to.top + s1 / 2 - (from.top + s0 / 2);
      const a = el.animate([
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        { transform: `translate3d(${dx * 0.5}px, ${dy * 0.5 - 26}px, 0) scale(${(1 + s1 / s0) / 2 + 0.18})`, opacity: 1, offset: 0.5 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${s1 / s0})`, opacity: 1 },
      ], { duration: dur, delay, easing: 'cubic-bezier(.66, 0, .2, 1)', fill: 'both' });
      const end = () => { el.remove(); done(); };
      a.onfinish = end; a.oncancel = end;
    });
  }

  clear() {
    this.bits.length = 0;
    this.float.textContent = '';
    this.comboEl = null;
    this.say('');
    document.querySelectorAll('.pt-fly').forEach((el) => el.remove());
  }
}
