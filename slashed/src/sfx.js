// Slashed — the sounds, played from files.
//
// Every sound of the app is a file made by tools/sfx.py from recordings of real things: a woodblock, a
// vibraphone, an upright piano played very quietly, a bass drum, a playing card (assets/sfx/SOURCES.md says where
// each comes from). assets/sfx/index.json lists them: `sounds` are the cues, `music` the notes the score is played
// on (four of a felt piano, two held ones for the pad). This is the player for those files. sound.js asks it for
// a sound by name at each cue.
//
// The files are fetched and decoded before anyone has touched the page (decoding needs no speakers, only an
// offline context), so the first tap of a visit, which is usually the cut, already has its blade.
//
// The files arrive finished: in the key (D), starting on their attack, ending in a fade, and all at one loudness,
// so the levels sound.js asks for are plain gains. Three things are still worked out here, because they depend
// on the browser and not on the file:
//   where it starts   some decoders leave a few hundredths of a second of nothing in front of an AAC file, and a
//                     cue that is late is wrong: that silence is stepped over
//   where it joins    a file that goes round (wind, rails, a held note) is written with a little of its end in
//                     front of it and a little of its beginning behind (`lead`), so whatever the decoder did at
//                     the edges, `loop` seconds anywhere inside it come round without a seam
//   what note it is   the piano has four notes and the pad two; any other is the nearest one played a little
//                     faster or slower (the piano never by more than three semitones)
//
// With no files (`?sfx=0`, or none could be fetched: `dead`) sound.js plays the synthesiser in score.js instead.

const BASE = new URL('../assets/sfx/', import.meta.url);
// The ones the first minute needs come first; the rest follow behind them.
const FIRST = ['tick', 'tock', 'blade', 'hit', 'pad-d4', 'pad-a4', 'piano-a4', 'piano-d5', 'named', 'tap', 'whoosh', 'count',
  'piano-f5', 'piano-a5', 'open', 'close', 'wind'];

/** Where the sound begins and ends in its buffer. Null for a file with nothing in it. */
function measure(buffer, entry) {
  const sr = buffer.sampleRate, n = buffer.length;
  let peak = 0;
  const chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    chans.push(d);
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
  }
  if (peak < 1e-4) return null;
  // A loop has no silence of its own, so any there is in front came from the decoder: step over it.
  const floor = entry.loop ? 1e-4 : Math.max(0.002, peak * 0.015);
  let a = n, b = 0;
  for (const d of chans) {
    for (let i = 0; i < a; i++) { if (Math.abs(d[i]) > floor) { a = i; break; } }
    for (let i = n - 1; i > b; i--) { if (Math.abs(d[i]) > floor) { b = i; break; } }
  }
  if (b <= a) return null;
  if (entry.loop) {
    const lead = entry.lead || 0;
    let start = a / sr + lead / 2;
    if (start + entry.loop > n / sr) start = Math.max(0, n / sr - entry.loop);
    if (entry.loop > n / sr) return null;
    return { buffer, start, end: start + entry.loop, loop: entry.loop, midi: entry.midi || 0 };
  }
  // A file that starts within a fiftieth of a second starts where it was made to, on its own attack. Later than
  // that is a decoder's padding, or a swell's long quiet beginning: begin just before it, and come up into it.
  const late = a / sr >= 0.02;
  return { buffer, start: late ? a / sr - 0.003 : 0, late, end: Math.min(n, b + 1) / sr, midi: entry.midi || 0 };
}

export class Samples {
  constructor() {
    this.got = new Map();          // id → { buffer, start, end, loop?, midi? }
    this.loops = new Map();        // key → { src, gain }
    this.loading = null;
    this.all = {};                 // every sound's entry in the index: what it is for, how it was made
    this.dead = false;             // asked for, and nothing came: the synthesiser plays instead
    this.onReady = null;           // (id) => … as each one arrives
  }

  /** Fetch every file, in the background. Safe to call again; resolves when all of it is in. */
  load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      let list = null, dec = null;
      try {
        dec = new Off(2, 128, 44100);
        const r = await fetch(new URL('index.json', BASE), { cache: 'no-cache' });
        if (r.ok) list = await r.json();
      } catch { /* no index: nothing to play */ }
      if (!list || !dec) { this.dead = true; return; }
      this.all = { ...(list.sounds || {}), ...(list.music || {}) };
      const decode = (bytes) => new Promise((ok, no) => { const p = dec.decodeAudioData(bytes, ok, no); if (p && p.catch) p.catch(no); });
      // All of them are asked for at once (one after another, the last arrived seconds after the first), and
      // decoded in order of need as they land.
      const have = Object.keys(this.all);
      const ids = [...FIRST.filter((x) => have.includes(x)), ...have.filter((x) => !FIRST.includes(x))];
      const files = ids.map((id) => fetch(new URL(`${this.all[id].file}?v=${list.v || 0}`, BASE)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k];
        try {
          const bytes = await files[k];
          if (!bytes) continue;
          const m = measure(await decode(bytes), this.all[id]);
          if (!m) continue;
          this.got.set(id, m);
          if (this.onReady) this.onReady(id);
        } catch { /* that one is not heard */ }
      }
      // None, or too few to be the set (a browser that cannot decode AAC gets only the three short WAVs):
      // better the synthesiser throughout than a visit with holes in it.
      if (this.got.size < ids.length * 0.7) this.dead = true;
    })();
    return this.loading;
  }

  has(id) { return this.got.has(id); }

  /** The file nearest in pitch to `midi` among those whose name starts with `family` ('piano-', 'pad-'). */
  near(family, midi) {
    let best = null;
    for (const [id, m] of this.got) {
      if (!id.startsWith(family) || !m.midi) continue;
      if (!best || Math.abs(m.midi - midi) < Math.abs(best.midi - midi)) best = m;
    }
    return best;
  }

  /** A voice wired to a bus (sound.js, score.js: a dry gain, a send to the room, an echo). */
  wire(ctx, bus, node, pan, send, echo) {
    let last = node;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); last = p; }
    last.connect(bus.out);
    if (send) { const s = ctx.createGain(); s.gain.value = send; last.connect(s); s.connect(bus.send); }
    if (echo && bus.echo) { const e = ctx.createGain(); e.gain.value = echo; last.connect(e); e.connect(bus.echo); }
  }

  /**
   * Play `id` into `bus`. Null when there is no such file, else the voice, which `drop` lets go early.
   *   t       when (the context's clock); now if that has passed
   *   endAt   instead of `t`: when it should finish. A rise that has to stop on a beat is timed from its end
   *   level   a gain: 1 is the file as it was made
   *   rate    faster and higher, slower and lower
   *   pan, send, echo   where it sits, how much of it the room hears, how much of it comes back a beat later
   */
  play(ctx, bus, id, { t = 0, endAt = null, level = 1, rate = 1, pan = 0, send = 0, echo = 0 } = {}) {
    const m = typeof id === 'string' ? this.got.get(id) : id;
    if (!m || !(level > 0)) return null;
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
    const g = ctx.createGain();
    // The files begin and end at silence, so a whole one is played as it is. One that is entered anywhere else
    // never is from a standing start: it comes up over three thousandths of a second.
    if (m.late || from !== m.start) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 0.003); } else g.gain.value = level;
    src.connect(g);
    this.wire(ctx, bus, g, pan, send, echo);
    src.start(at, from);
    return { src, g, at };
  }

  /** One note of the felt piano. Null until its files are in. */
  note(ctx, bus, midi, o = {}) {
    const m = this.near('piano-', midi);
    return m ? this.play(ctx, bus, m, { ...o, rate: Math.pow(2, (midi - m.midi) / 12) }) : null;
  }

  /**
   * One held note of the pad, coming up from nothing at `t` over about `rise` seconds and staying until it is
   * dropped. `into` is where it goes (the chord's own gain); the caller places that.
   */
  hold(ctx, into, midi, { t = 0, level = 1, rise = 1.2, pan = 0 } = {}) {
    const m = this.near('pad-', midi);
    if (!m) return null;
    const rate = Math.pow(2, (midi - m.midi) / 12), at = Math.max(t, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = m.buffer; src.loop = true; src.loopStart = m.start; src.loopEnd = m.end;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.setTargetAtTime(level, at, rise / 3);
    src.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(into); } else g.connect(into);
    // Each note starts somewhere else in the file, so two notes cut from one recording do not swell together.
    src.start(at, m.start + ((midi * 0.6180339887) % 1) * m.loop);
    return { src, g, at };
  }

  /** Let a voice go from `t`: gone in a fifth of a second if it is sounding, never heard if it had yet to start. */
  drop(voice, t, fall = 0.05) {
    try {
      voice.g.gain.cancelScheduledValues(t);
      if (voice.at > t) { voice.g.gain.setValueAtTime(0, t); voice.src.stop(t); return; }
      voice.g.gain.setTargetAtTime(0, t, fall);
      voice.src.stop(t + fall * 7);
    } catch { /* it had already finished */ }
  }

  /**
   * Keep `id` going round at `level` (a gain; 0 lets it go), reaching it over about three times `tc` seconds.
   * False while the file has not arrived; ask again when it has (`onReady`). `turn` starts it that far round
   * (0 to 1), `rate` plays it slower and lower, and `key` names this copy of it: the wind is two, half a turn
   * apart and one to each side.
   */
  loop(ctx, bus, id, level, tc = 0.6, { pan = 0, turn = 0, rate = 1, key = id } = {}) {
    const t = ctx.currentTime;
    let L = this.loops.get(key);
    if (L && L.ctx !== ctx) { this.loops.delete(key); L = null; }
    if (!L) {
      const m = this.got.get(id);
      if (!m || !m.loop || !(level > 0)) return false;
      const src = ctx.createBufferSource();
      src.buffer = m.buffer; src.loop = true;
      src.loopStart = m.start; src.loopEnd = m.end;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; gain.connect(p); p.connect(bus.out); } else gain.connect(bus.out);
      src.start(t, m.start + (turn % 1) * m.loop);
      L = { src, gain, ctx };
      this.loops.set(key, L);
    }
    L.gain.gain.cancelScheduledValues(t);
    L.gain.gain.setTargetAtTime(level > 0 ? level : 0, t, tc);
    if (!(level > 0)) {
      this.loops.delete(key);
      try { L.src.stop(t + tc * 6); } catch { /* already stopped */ }
    }
    return true;
  }
}

// One set of files for the page: the app's own sound and the share loop's score play the same ones.
let one = null;
export const kit = () => one || (one = new Samples());
