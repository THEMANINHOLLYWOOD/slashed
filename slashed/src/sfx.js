// Slashed — the sounds that were made to order, played from files.
//
// Every sound of the app has a brief (api/sfx.py, SOUNDS) and, once it has been rendered, a file:
// assets/sfx/<id>.mp3, listed in assets/sfx/index.json (tools/sfx.py writes both). This is the player for those
// files. sound.js asks it for a sound by name at each cue; when the file is not there (not rendered yet, not
// loaded yet, no network) `play` says so and sound.js plays its own synthesised voice instead, so the app sounds
// whole with none, some or all of them.
//
// The files are fetched and decoded before anyone has touched the page (decoding needs no speakers, only an
// offline context), so the first tap of a visit, which is usually the cut, already has its blade.
//
// A file is used as it came, but for four things worked out here, because a generated sound arrives however it
// happened to be made:
//   where it starts   they often open on a few hundredths of a second of nothing, and a cue that is late is wrong
//   how loud it is    so every one can be asked for at a level (its peak; for a loop, its average)
//   what note it is   a chime rings on whatever pitch it was given, over a score that sits on a low D. Asked to
//                     (`tune`), a sound is played a little faster or slower so its strongest tone lands on the
//                     nearest D or A, never more than three and a half semitones away
//   where it joins    a loop is folded over itself for a twentieth of a second, so it comes round without a seam
//                     even when the file's own ends do not meet (an MP3's never quite do)
//
// Remove this file's import from sound.js and every cue is the synthesiser's again.

const BASE = new URL('../assets/sfx/', import.meta.url);
// The ones the first minute needs come first; the rest follow one at a time behind them.
const FIRST = ['blade', 'tear', 'hit', 'tick', 'tock', 'named', 'tap', 'whoosh', 'count', 'land', 'open', 'close'];
const FOLD = 0.05;
// The ones that are notes: these are brought into the key when they play (`tuning`).
export const NOTES = ['named', 'ping', 'reveal', 'bloom', 'right', 'invite', 'win', 'whistle'];

/** Where the sound begins and ends, and how loud it gets. Null for a file with nothing in it. */
function measure(buffer) {
  let peak = 0;
  const chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    chans.push(d);
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
  }
  if (peak < 1e-4) return null;
  const floor = Math.max(0.002, peak * 0.015), n = buffer.length;
  let a = n, b = 0;
  for (const d of chans) {
    for (let i = 0; i < a; i++) { if (Math.abs(d[i]) > floor) { a = i; break; } }
    for (let i = n - 1; i > b; i--) { if (Math.abs(d[i]) > floor) { b = i; break; } }
  }
  if (b <= a) return null;
  let sum = 0;
  for (const d of chans) { for (let i = a; i <= b; i++) sum += d[i] * d[i]; }
  const sr = buffer.sampleRate;
  return { buffer, start: Math.max(0, a / sr - 0.003), end: Math.min(n, b + 1) / sr, peak, rms: Math.sqrt(sum / ((b - a + 1) * chans.length)) };
}

/** The same sound as a buffer whose end runs into its beginning. */
function fold(make, m) {
  const src = m.buffer, sr = src.sampleRate;
  const a = Math.round(m.start * sr), b = Math.round(m.end * sr);
  const x = Math.min(Math.round(FOLD * sr), (b - a) >> 2), n = b - a - x;
  if (n < sr / 2) return m;                                       // too short to be a loop
  const out = make(src.numberOfChannels, n, sr);
  for (let c = 0; c < src.numberOfChannels; c++) {
    const s = src.getChannelData(c), d = out.getChannelData(c);
    d.set(s.subarray(a, a + n));
    // Over the first `x` samples the end of the file (leaving) is laid under its beginning (arriving).
    for (let i = 0; i < x; i++) { const k = (i / x) * Math.PI / 2; d[i] = s[a + i] * Math.sin(k) + s[b - x + i] * Math.cos(k); }
  }
  return { ...m, buffer: out, start: 0, end: n / sr };
}

/** In place, radix two. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0, h = len >> 1; k < h; k++) {
        const xr = re[i + k + h] * cr - im[i + k + h] * ci, xi = re[i + k + h] * ci + im[i + k + h] * cr;
        re[i + k + h] = re[i + k] - xr; im[i + k + h] = im[i + k] - xi;
        re[i + k] += xr; im[i + k] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/**
 * How much faster or slower to play it so that its strongest tone is a D or an A. 1 when it has no tone to
 * speak of (air, a thud), so a sound that is not a note is left alone.
 */
export function tuning(m) {
  const { buffer } = m, sr = buffer.sampleRate, N = 32768;
  const from = Math.round(m.start * sr), len = Math.min(N, Math.round(m.end * sr) - from);
  if (len < 2048) return { rate: 1, hz: 0 };
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < len; i++) re[i] += d[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1)));
  }
  fft(re, im);
  const lo = Math.ceil((160 * N) / sr), hi = Math.floor((4200 * N) / sr);
  let best = lo, top = 0, total = 0;
  const mag = new Float64Array(hi + 2);
  for (let k = lo - 1; k <= hi + 1; k++) mag[k] = Math.hypot(re[k], im[k]);
  for (let k = lo; k <= hi; k++) { total += mag[k]; if (mag[k] > top) { top = mag[k]; best = k; } }
  // A tone stands far above the rest of what is there; noise does not.
  if (top < 12 * (total / (hi - lo + 1))) return { rate: 1, hz: 0 };
  const y0 = mag[best - 1], y1 = mag[best], y2 = mag[best + 1], den = y0 - 2 * y1 + y2;
  const f = ((best + (den ? (0.5 * (y0 - y2)) / den : 0)) * sr) / N;
  const note = 69 + 12 * Math.log2(f / 440), pc = ((note % 12) + 12) % 12;
  let d = 99;
  for (const want of [2, 9]) { let x = want - pc; if (x > 6) x -= 12; if (x < -6) x += 12; if (Math.abs(x) < Math.abs(d)) d = x; }
  return { rate: Math.pow(2, d / 12), hz: f };
}

export class Samples {
  constructor() {
    this.got = new Map();          // id → { buffer, start, end, peak, rms, tune? }
    this.loops = new Map();        // id → { src, gain, rms }
    this.loading = null;
    this.all = null;               // every sound's brief, from the index
    this.onReady = null;           // (id) => … as each one arrives
  }

  /** Fetch whatever has been rendered, in the background. Safe to call again; resolves when all of it is in. */
  load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!Off) return;
      let list, dec;
      try {
        dec = new Off(2, 128, 44100);
        const r = await fetch(new URL('index.json', BASE), { cache: 'no-cache' });
        if (!r.ok) return;
        list = await r.json();
      } catch { return; }
      this.all = list.all || {};
      const have = list.have || [];
      const decode = (bytes) => new Promise((ok, no) => { const p = dec.decodeAudioData(bytes, ok, no); if (p && p.catch) p.catch(no); });
      // All of them are asked for at once (one after another, the last arrived seconds after the first), and
      // decoded in order of need as they land.
      const ids = [...FIRST.filter((x) => have.includes(x)), ...have.filter((x) => !FIRST.includes(x))];
      const files = ids.map((id) => fetch(new URL(`${id}.mp3?v=${list.v || 0}`, BASE)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k];
        try {
          const bytes = await files[k];
          if (!bytes) continue;
          let m = measure(await decode(bytes));
          if (!m) continue;
          if (this.all[id] && this.all[id].loop) m = fold((c, n, sr) => dec.createBuffer(c, n, sr), m);
          this.got.set(id, m);
          if (this.onReady) this.onReady(id);
        } catch { /* that one stays the synthesiser's */ }
      }
    })();
    return this.loading;
  }

  has(id) { return this.got.has(id); }

  /**
   * Play `id` into `bus` (sound.js: a dry gain and a send to the room). Null when there is no such file, else
   * the voice, which `drop` lets go early.
   *   t       when (the context's clock); now if that has passed
   *   endAt   instead of `t`: when it should finish. A rise that has to stop on a beat is timed from its end
   *   level   its peak
   *   rate    faster and higher, slower and lower
   *   tune    bring its strongest tone to the nearest D or A (on top of `rate`); on for the NOTES unless told otherwise
   *   pan, send   where it sits, and how much of it the room hears
   */
  play(ctx, bus, id, { t = 0, endAt = null, level = 1, rate = 1, tune = NOTES.includes(id), pan = 0, send = 0 } = {}) {
    const m = this.got.get(id);
    if (!m || !(level > 0)) return null;
    if (tune) { if (!m.tune) m.tune = tuning(m); rate *= m.tune.rate; }
    const now = ctx.currentTime;
    let at = Math.max(t, now), from = m.start;
    if (endAt != null) {
      at = endAt - (m.end - m.start) / rate;
      if (at < now) { from += (now - at) * rate; at = now; }          // no time for all of it: come in part-way
      if (from >= m.end - 0.02) return null;
    }
    const src = ctx.createBufferSource();
    src.buffer = m.buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain(), to = level / m.peak;
    // Never from a standing start: the first sample of a trimmed file is rarely zero.
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(to, at + 0.004);
    src.connect(g);
    let last = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); last = p; }
    last.connect(bus.out);
    if (send) { const s = ctx.createGain(); s.gain.value = send; last.connect(s); s.connect(bus.send); }
    src.start(at, from);
    return { src, g, at };
  }

  /** Let a voice go from `t`: gone in a fifth of a second if it is sounding, never heard if it had yet to start. */
  drop(voice, t) {
    try {
      voice.g.gain.cancelScheduledValues(t);
      if (voice.at > t) { voice.g.gain.setValueAtTime(0, t); voice.src.stop(t); return; }
      voice.g.gain.setTargetAtTime(0, t, 0.05);
      voice.src.stop(t + 0.3);
    } catch { /* it had already finished */ }
  }

  /**
   * Keep `id` going round at `level` (its average, not its peak; 0 lets it go), reaching it over about three
   * times `tc` seconds. False while the file has not arrived; ask again when it has (`onReady`).
   */
  loop(ctx, bus, id, level, tc = 0.6) {
    const t = ctx.currentTime;
    let L = this.loops.get(id);
    if (!L) {
      const m = this.got.get(id);
      if (!m || !(level > 0)) return false;
      const src = ctx.createBufferSource();
      src.buffer = m.buffer; src.loop = true;
      src.loopStart = m.start; src.loopEnd = m.end;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain); gain.connect(bus.out);
      src.start(t, m.start);
      L = { src, gain, rms: m.rms };
      this.loops.set(id, L);
    }
    L.gain.gain.cancelScheduledValues(t);
    L.gain.gain.setTargetAtTime(level > 0 ? level / L.rms : 0, t, tc);
    if (!(level > 0)) {
      this.loops.delete(id);
      try { L.src.stop(t + tc * 6); } catch { /* already stopped */ }
    }
    return true;
  }
}
