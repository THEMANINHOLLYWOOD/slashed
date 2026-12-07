// Slashed Party — what a live show lays over the table: bright slashes in the air when an answer lands, the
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
    if (!B.length) { if (this.dirty) { g.clearRect(0, 0, this.canvas.width, this.canvas.height); this.dirty = false; } return; }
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

  /** A reaction drifting up the side; `from` (CSS x in the party's box) is where it starts, else the right edge. */
  react(emoji, name = '', from = null) {
    if (this.float.childElementCount > 26) this.float.firstElementChild.remove();
    const el = document.createElement('span');
    el.className = 'pt-r';
    el.innerHTML = `<b></b>${name ? '<i></i>' : ''}`;
    el.firstChild.textContent = emoji;
    if (name) el.lastChild.textContent = name;
    const w = this.w || innerWidth;
    // It is centred on `x`, and kept clear of the edges so the name under it is never cut.
    const x = from != null ? from : w - 46 - Math.random() * 52;
    el.style.left = `${Math.max(38, Math.min(w - 38, x))}px`;
    el.style.setProperty('--sway', `${(Math.random() - 0.5) * 60}px`);
    el.style.setProperty('--rise', `${-(this.h || innerHeight) * (0.36 + Math.random() * 0.2)}px`);
    el.style.setProperty('--tilt', `${(Math.random() - 0.5) * 24}deg`);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    this.float.appendChild(el);
    if (this.reduced) setTimeout(() => el.remove(), 1600);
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
    this.say('');
    document.querySelectorAll('.pt-fly').forEach((el) => el.remove());
  }
}
