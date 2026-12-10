// Wrapped: a small stand-in for Web Audio, in plain Node, for measuring the touch instrument without a browser.
// Mono, offline, and only what src/touch.js uses: gains, oscillators, looped and one-shot buffers, biquads, and
// parameter automation (set, ramp, target, cancel). A panner passes sound straight through. It is for levels,
// lengths and "does it run", not for judging a timbre: that still takes ears (sounds.html).
// A very small offline stand-in for Web Audio: just the nodes src/touch.js uses, rendered in mono.
export const SR = 48000;
class Param {
  constructor(v) { this.value = v; this.ev = []; }
  setValueAtTime(v, t) { this.ev.push({ k: 'set', v, t }); return this; }
  linearRampToValueAtTime(v, t) { this.ev.push({ k: 'lin', v, t }); return this; }
  exponentialRampToValueAtTime(v, t) { if (!(v > 0)) throw new Error('exp ramp to ' + v); this.ev.push({ k: 'exp', v, t }); return this; }
  setTargetAtTime(v, t, tc) { if (!(tc > 0)) throw new Error('bad time constant ' + tc); this.ev.push({ k: 'tgt', v, t, tc }); return this; }
  cancelScheduledValues(t = 0) { this.ev = this.ev.filter((e) => e.t < t); return this; }   // (as the real one: what was to start at or after t)
  values(n) {
    const out = new Float32Array(n), ev = [...this.ev].sort((a, b) => a.t - b.t);
    for (const e of ev) if (!Number.isFinite(e.v) || !Number.isFinite(e.t)) throw new Error('non-finite automation');
    let v = this.value, i = 0, anchorV = v, anchorT = 0, tgt = null;
    for (let s = 0; s < n; s++) {
      const t = s / SR;
      while (i < ev.length && ev[i].t <= t) {
        const e = ev[i++];
        if (e.k === 'tgt') { tgt = { v0: v, t0: e.t, to: e.v, tc: e.tc }; }
        else { v = e.v; tgt = null; }
        anchorV = v; anchorT = e.t;
      }
      const nx = ev[i];
      if (nx && (nx.k === 'lin' || nx.k === 'exp')) {
        if (tgt) { anchorV = tgt.to + (tgt.v0 - tgt.to) * Math.exp(-(anchorT - tgt.t0) / tgt.tc); }
        const u = (t - anchorT) / Math.max(1e-9, nx.t - anchorT);
        v = nx.k === 'lin' ? anchorV + (nx.v - anchorV) * u : (anchorV > 0 ? anchorV * Math.pow(nx.v / anchorV, u) : anchorV);
      } else if (tgt) v = tgt.to + (tgt.v0 - tgt.to) * Math.exp(-(t - tgt.t0) / tgt.tc);
      out[s] = v;
    }
    return out;
  }
}
class Node {
  constructor(ctx) { this.ctx = ctx; this.ins = []; ctx.nodes.push(this); }
  connect(d) { if (!d || !d.ins) throw new Error('connect to a non-node'); d.ins.push(this); return d; }
  disconnect() {}
  sum(n) { const o = new Float32Array(n); for (const i of this.ins) { const b = i.render(n); for (let s = 0; s < n; s++) o[s] += b[s]; } return o; }
  render(n) { return this.cache || (this.cache = this.make(n)); }
  make(n) { return this.sum(n); }
}
class Gain extends Node { constructor(c) { super(c); this.gain = new Param(1); } make(n) { const o = this.sum(n), g = this.gain.values(n); for (let s = 0; s < n; s++) o[s] *= g[s]; return o; } }
class Pan extends Node { constructor(c) { super(c); this.pan = new Param(0); } }
class Osc extends Node {
  constructor(c) { super(c); this.frequency = new Param(440); this.detune = new Param(0); this.type = 'sine'; this.t0 = null; this.t1 = Infinity; }
  start(t = 0) { if (this.t0 != null) throw new Error('started twice'); this.t0 = t; } stop(t = 0) { if (this.t0 == null) throw new Error('stop before start'); if (t < this.t0) throw new Error('stop before start time'); this.t1 = t; }
  make(n) {
    const o = new Float32Array(n), f = this.frequency.values(n); let ph = 0;
    if (this.t0 == null) return o;
    for (let s = 0; s < n; s++) { const t = s / SR; if (t < this.t0 || t >= this.t1) continue; ph += f[s] / SR; const x = ph % 1;
      o[s] = this.type === 'sine' ? Math.sin(2 * Math.PI * x) : this.type === 'triangle' ? 4 * Math.abs(x - 0.5) - 1 : 2 * x - 1; }
    return o;
  }
}
class Src extends Node {
  constructor(c) { super(c); this.buffer = null; this.loop = false; this.t0 = null; this.playbackRate = new Param(1); }
  start(t = 0, off = 0, dur = Infinity) { if (this.t0 != null) throw new Error('started twice'); if (off < 0 || !Number.isFinite(off)) throw new Error('bad offset'); this.t0 = t; this.off = off; this.dur = dur; }
  stop(t) { this.dur = Math.min(this.dur, t - this.t0); }
  make(n) {
    const o = new Float32Array(n); if (this.t0 == null || !this.buffer) return o; const d = this.buffer.data;
    for (let s = 0; s < n; s++) { const t = s / SR - this.t0; if (t < 0 || t >= this.dur) continue; let i = Math.floor((this.off + t) * SR); if (i >= d.length) { if (!this.loop) continue; i %= d.length; } o[s] = d[i]; }
    return o;
  }
}
class Biquad extends Node {
  constructor(c) { super(c); this.type = 'lowpass'; this.frequency = new Param(350); this.Q = new Param(1); this.gain = new Param(0); }
  make(n) {
    const x = this.sum(n), o = new Float32Array(n), f = this.frequency.values(n), q = this.Q.values(n);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
    for (let s = 0; s < n; s++) {
      if (s % 16 === 0) { const w = 2 * Math.PI * Math.min(f[s], SR * 0.49) / SR, al = Math.sin(w) / (2 * Math.max(0.01, q[s])), c = Math.cos(w); let a0;
        if (this.type === 'bandpass') { b0 = al; b1 = 0; b2 = -al; } else if (this.type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; } else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
        a0 = 1 + al; a1 = -2 * c / a0; a2 = (1 - al) / a0; b0 /= a0; b1 /= a0; b2 /= a0; }
      const y = b0 * x[s] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[s]; y2 = y1; y1 = y; o[s] = y;
    }
    return o;
  }
}
export class Ctx {
  constructor(seconds) { this.sampleRate = SR; this.currentTime = 0; this.n = Math.round(seconds * SR); this.nodes = []; this.destination = new Node(this); this.state = 'running'; }
  createGain() { return new Gain(this); } createOscillator() { return new Osc(this); } createBufferSource() { return new Src(this); }
  createBiquadFilter() { return new Biquad(this); } createStereoPanner() { return new Pan(this); }
  sink() { return new Node(this); }
  noise() { const d = new Float32Array(SR * 3); let seed = 12345; for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; } return { data: d, duration: 3 }; }
}
export function meter(b, a = 0, z = b.length) {
  let peak = 0, best = 0, acc = 0, last = a, e = 0, jump = 0; const w = Math.round(0.05 * SR);
  for (let j = a; j < z; j++) { const m = b[j], ab = Math.abs(m); if (ab > peak) peak = ab; if (ab > 0.001) last = j; if (j > a) jump = Math.max(jump, Math.abs(m - b[j - 1]));
    acc += m * m; if (j - a >= w) acc -= b[j - w] * b[j - w]; if (acc > best) best = acc; e += m * m; }
  const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -99);
  return { peak: db(peak), rms50: db(Math.sqrt(best / w)), energy: db(Math.sqrt(e / SR)), len: +((last - a) / SR).toFixed(3), jump: +jump.toFixed(3) };
}
