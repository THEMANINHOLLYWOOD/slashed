// The score for the share loop: ten seconds, sixteen beats at 96, D minor.
// It is played on the app's own sounds (src/sfx.js: files cut from recordings of
// a woodblock, a bowed vibraphone, a quiet upright piano and a bass drum), and
// there is very little of it: a clock, one held chord to the bar, a pair of
// piano notes over each, a breath in, and one hit where the picture is cut.
//
//   bar 1  0.0 s   Dm      the hit of the last pass is still ringing; the clock, the chord, A then D on the piano
//   bar 2  2.5 s   B♭/D    the top voice steps up a semitone; B flat then F
//   bar 3  5.0 s   A       the bass goes to the dominant, the third arrives late, the bow gathers
//   bar 4  7.5 s   D       the cut: the blade, the drum, the piano's D. Everything else stands back
//
// It loops: the piece is rendered twice end to end and the second pass is the
// one kept, so whatever is still sounding at the end of a pass (the drum, the
// room, the echoes) is already under the start of it.
//
// This file is also the room everything in the app is heard in (`rig`), and a
// synthesiser: the same piece and the same cues made from oscillators and noise.
// That is what plays where the files cannot (`?sfx=0`, or no network for them).

import { kit } from './sfx.js';

export const SCORE = { bpm: 96, beats: 16, T: 10, hit: 7.5 };

export const BEAT = 60 / SCORE.bpm;
export const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
// MIDI numbers
const D1 = 26, D2 = 38, A2 = 45, D3 = 50, E3 = 52, F3 = 53, A3 = 57, Bb3 = 58,
  Cs4 = 61, D4 = 62, E4 = 64, F4 = 65, A4 = 69, Bb4 = 70, Cs5 = 73, D5 = 74, E5 = 76, F5 = 77, A5 = 81, D6 = 86;

function noiseBuffer(ctx, seconds) {
  const b = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 22222;
  for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
  return b;
}

/**
 * A room: noise that dies away over about two and a half seconds and loses its top as it goes. It has no bottom
 * (nothing under about 200 Hz comes back), so a low drum stays one stroke and the bed stays clear under it.
 */
function impulse(ctx, seconds = 2.8) {
  const sr = ctx.sampleRate, n = Math.round(sr * seconds);
  const b = ctx.createBuffer(2, n, sr);
  const pre = Math.round(sr * 0.022);
  const thin = 1 - Math.exp(-2 * Math.PI * 200 / sr), rate = 48000 / sr;
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let s = 9001 + ch * 7919, lp = 0, low = 0;
    for (let i = pre; i < n; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const t = (i - pre) / sr;
      const k = Math.min(1, (0.5 * Math.exp(-t * 1.5) + 0.05) * rate);   // the filter closes as the tail goes on
      lp += k * ((s / 2147483648 - 1) - lp);
      low += thin * (lp - low);
      d[i] = (lp - low) * Math.exp(-t * 2.7) * Math.min(1, t / 0.012);
    }
  }
  return b;
}

function drive(amount) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); }
  return c;
}

/** The buses everything plays into. `dest` is where the finished mix goes (the speakers, unless told otherwise). */
export function rig(ctx, dest = ctx.destination) {
  const out = ctx.createGain();
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 28;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -17; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.012; comp.release.value = 0.3;
  // A second, hard one holds the hit down, so the bars around it can sit closer to it: a phone at arm's length
  // plays the quiet half of a wide mix as silence.
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -5.5; limit.knee.value = 4; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.14;
  out.connect(hp); hp.connect(comp); comp.connect(limit); limit.connect(dest);

  const room = ctx.createConvolver(); room.buffer = impulse(ctx);
  const wet = ctx.createGain(); wet.gain.value = 0.5;
  const send = ctx.createGain();
  send.connect(room); room.connect(wet); wet.connect(hp);

  // An echo a dotted eighth behind, for the piano.
  const echo = ctx.createDelay(1); echo.delayTime.value = BEAT * 0.75;
  const dark = ctx.createBiquadFilter(); dark.type = 'lowpass'; dark.frequency.value = 2200;
  const back = ctx.createGain(); back.gain.value = 0.36;
  const echoOut = ctx.createGain(); echoOut.gain.value = 0.5;
  echo.connect(dark); dark.connect(back); back.connect(echo);
  dark.connect(echoOut); echoOut.connect(out); echoOut.connect(send);

  return { out, send, echo, noise: noiseBuffer(ctx, 3) };
}

/** Wire a source to the dry bus through a panner, with some of it sent to the room. */
export function place(ctx, A, node, pan = 0, send = 0) {
  let last = node;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); last = p; }
  last.connect(A.out);
  if (send) { const s = ctx.createGain(); s.gain.value = send; last.connect(s); s.connect(A.send); }
  return last;
}

// ---------------------------------------------------------------- the synthesiser

/**
 * The pedal: a low D that never stops, with enough above it to be heard on a
 * phone. It is the one voice with no beginning or end, so each of its tones
 * is tuned to a whole number of cycles per loop (a fraction of a cent away
 * from true) and arrives at the loop point exactly where it started.
 */
function pedal(ctx, A, T, passes) {
  const whole = (f) => Math.round(f * T) / T;
  const g = ctx.createGain(); g.gain.value = 0.11;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.7;
  [['sine', whole(hz(D1)), 0.36], ['sine', whole(hz(D2)), 0.42], ['sawtooth', whole(hz(D2)) + 2 / T, 0.24], ['sawtooth', whole(hz(D3)) - 3 / T, 0.17]].forEach(([type, f, lvl]) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const og = ctx.createGain(); og.gain.value = lvl;
    o.connect(og); og.connect(lp); o.start(0); o.stop(T * passes);
  });
  lp.connect(g); place(ctx, A, g, 0, 0.12);
  for (let p = 0; p < passes; p++) {
    const t = p * T;
    // Steady, gathering through bar 3, standing back for the hit, and home by the loop point.
    g.gain.setValueAtTime(0.11, t);
    g.gain.linearRampToValueAtTime(0.12, t + 2.5);
    g.gain.linearRampToValueAtTime(0.15, t + 5);
    g.gain.linearRampToValueAtTime(0.22, t + 7.4);
    g.gain.linearRampToValueAtTime(0.07, t + 7.5);
    g.gain.linearRampToValueAtTime(0.07, t + 8.2);
    g.gain.linearRampToValueAtTime(0.11, t + 9.7);
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.linearRampToValueAtTime(420, t + 5);
    lp.frequency.linearRampToValueAtTime(950, t + 7.4);
    lp.frequency.linearRampToValueAtTime(420, t + 8.4);
  }
}

/** The clock: a tick and a tock on every eighth. `tone` moves it off its two usual pitches. */
export function tick(ctx, A, t, high, level, i, tone = 0) {
  const src = ctx.createBufferSource(); src.buffer = A.noise;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = tone || (high ? 2900 : 1900); bp.Q.value = 7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
  g.gain.linearRampToValueAtTime(0, t + 0.08);
  src.connect(bp); bp.connect(g);
  place(ctx, A, g, high ? 0.18 : -0.18, 0.2);
  src.start(t, (i * 0.173) % 2, 0.1);      // the same grain of noise every pass, so the room rings the same
}

/** One short bowed note: two saws, a filter that shuts quickly. */
export function bow(ctx, A, t, m, level, pan = -0.2) {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(2600, t);
  lp.frequency.exponentialRampToValueAtTime(520, t + 0.11);
  for (const det of [-6, 7]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + 0.2);
  }
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
  g.gain.linearRampToValueAtTime(0, t + 0.19);
  lp.connect(g);
  place(ctx, A, g, pan, 0.22);
}

/** One held note of the pad: three saws a few cents apart, slow in, slow out. */
export function hold(ctx, A, t, dur, m, level, pan, bright = 1100) {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
  lp.frequency.setValueAtTime(bright * 0.7, t);
  lp.frequency.linearRampToValueAtTime(bright, t + dur * 0.6);
  for (const det of [-9, 0, 8]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + dur + 1.7);
  }
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.9);
  g.gain.setValueAtTime(level, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + 1.6);
  lp.connect(g);
  place(ctx, A, g, pan, 0.45);
}

/** A felt piano note: a sine with two quiet partials, into the echo. */
export function piano(ctx, A, t, m, level, pan = 0.1) {
  const g = ctx.createGain();
  [[1, 1], [2, 0.28], [3, 0.09], [4.02, 0.03]].forEach(([k, lvl]) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = hz(m) * k;
    const og = ctx.createGain(); og.gain.value = lvl;
    o.connect(og); og.connect(g); o.start(t); o.stop(t + 2.6);
  });
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.007);
  g.gain.exponentialRampToValueAtTime(level * 0.35, t + 0.25);
  g.gain.exponentialRampToValueAtTime(0.0006, t + 2.4);
  g.gain.linearRampToValueAtTime(0, t + 2.5);
  const last = place(ctx, A, g, pan, 0.4);
  const e = ctx.createGain(); e.gain.value = 0.5;
  last.connect(e); e.connect(A.echo);
}

/** The rise into the cut: air sweeping upward and a note climbing an octave. It stops dead just before. */
export function rise(ctx, A, t0, t1) {
  const src = ctx.createBufferSource(); src.buffer = A.noise; src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
  bp.frequency.setValueAtTime(350, t0);
  bp.frequency.exponentialRampToValueAtTime(6500, t1);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.02, t0 + (t1 - t0) * 0.45);
  g.gain.exponentialRampToValueAtTime(0.32, t1 - 0.02);
  g.gain.linearRampToValueAtTime(0, t1);
  src.connect(bp); bp.connect(g);
  place(ctx, A, g, 0, 0.5);
  src.start(t0); src.stop(t1 + 0.05);

  const o = ctx.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(hz(A3), t0);
  o.frequency.exponentialRampToValueAtTime(hz(A4), t1);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0, t0);
  og.gain.linearRampToValueAtTime(0.012, t0 + (t1 - t0) * 0.5);
  og.gain.exponentialRampToValueAtTime(0.1, t1 - 0.02);
  og.gain.linearRampToValueAtTime(0, t1);
  o.connect(og);
  place(ctx, A, og, 0, 0.6);
  o.start(t0); o.stop(t1 + 0.05);
}

/** The blade: a stroke of bright air that crosses from left to right, and a little ring of metal after it. */
export function blade(ctx, A, t) {
  const src = ctx.createBufferSource(); src.buffer = A.noise;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.6;
  bp.frequency.setValueAtTime(2600, t);
  bp.frequency.exponentialRampToValueAtTime(9500, t + 0.13);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.3, t + 0.075);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
  g.gain.linearRampToValueAtTime(0, t + 0.28);
  src.connect(bp); bp.connect(g);
  let last = g;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(-0.7, t); p.pan.linearRampToValueAtTime(0.7, t + 0.16);
    g.connect(p); last = p;
  }
  last.connect(A.out);
  const s = ctx.createGain(); s.gain.value = 0.7; last.connect(s); s.connect(A.send);
  src.start(t, 0.4, 0.3);

  [[2637, 0.022], [3951, 0.016], [5290, 0.01]].forEach(([f, lvl], i) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0, t + 0.07);
    og.gain.linearRampToValueAtTime(lvl, t + 0.085);
    og.gain.exponentialRampToValueAtTime(0.0004, t + 1.1);
    og.gain.linearRampToValueAtTime(0, t + 1.2);
    o.connect(og);
    place(ctx, A, og, [0.3, -0.25, 0.1][i], 0.8);
    o.start(t + 0.07); o.stop(t + 1.25);
  });
}

/** The hit: a boom that falls to the low D, a thud, and brass that scoops up into the note and takes its time leaving. */
export function hit(ctx, A, t) {
  // boom
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(118, t);
  o.frequency.exponentialRampToValueAtTime(hz(D1), t + 0.3);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0, t);
  og.gain.linearRampToValueAtTime(0.95, t + 0.008);
  og.gain.exponentialRampToValueAtTime(0.3, t + 0.5);
  og.gain.exponentialRampToValueAtTime(0.0008, t + 2.2);
  og.gain.linearRampToValueAtTime(0, t + 2.3);
  o.connect(og); og.connect(A.out);
  o.start(t); o.stop(t + 2.35);
  // the same fall an octave up, quieter: a phone's speaker has nothing below about 150 Hz
  const o2 = ctx.createOscillator(); o2.type = 'sine';
  o2.frequency.setValueAtTime(236, t);
  o2.frequency.exponentialRampToValueAtTime(hz(D2), t + 0.3);
  const og2 = ctx.createGain();
  og2.gain.setValueAtTime(0, t);
  og2.gain.linearRampToValueAtTime(0.34, t + 0.008);
  og2.gain.exponentialRampToValueAtTime(0.0008, t + 1.3);
  og2.gain.linearRampToValueAtTime(0, t + 1.4);
  o2.connect(og2); og2.connect(A.out);
  o2.start(t); o2.stop(t + 1.45);

  // thud
  const n = ctx.createBufferSource(); n.buffer = A.noise;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.7, t);
  ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  ng.gain.linearRampToValueAtTime(0, t + 0.32);
  n.connect(lp); lp.connect(ng);
  place(ctx, A, ng, 0, 0.35);
  n.start(t, 1.1, 0.35);

  // brass
  const pre = ctx.createGain(); pre.gain.value = 0.42;
  const sh = ctx.createWaveShaper(); sh.curve = drive(2.6); sh.oversample = '2x';
  const bl = ctx.createBiquadFilter(); bl.type = 'lowpass'; bl.Q.value = 1.4;
  bl.frequency.setValueAtTime(240, t);
  bl.frequency.exponentialRampToValueAtTime(2300, t + 0.08);
  bl.frequency.exponentialRampToValueAtTime(340, t + 2.4);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0, t);
  bg.gain.linearRampToValueAtTime(0.34, t + 0.045);
  bg.gain.exponentialRampToValueAtTime(0.22, t + 0.5);
  bg.gain.exponentialRampToValueAtTime(0.0008, t + 3.5);
  bg.gain.linearRampToValueAtTime(0, t + 3.6);
  [[D2, 'sawtooth', -7, 1], [D2, 'sawtooth', 6, 1], [D1, 'sawtooth', 0, 0.8], [A2, 'sawtooth', 3, 0.5], [D3, 'square', -4, 0.26]].forEach(([m, type, det, lvl]) => {
    const b = ctx.createOscillator(); b.type = type; b.frequency.value = hz(m);
    b.detune.setValueAtTime(det - 80, t);
    b.detune.linearRampToValueAtTime(det, t + 0.11);
    const g = ctx.createGain(); g.gain.value = lvl;
    b.connect(g); g.connect(pre); b.start(t); b.stop(t + 3.65);
  });
  // a growl in the first second
  const lfo = ctx.createOscillator(); lfo.frequency.value = 29;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0.07, t);
  depth.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
  lfo.connect(depth); depth.connect(bg.gain); lfo.start(t); lfo.stop(t + 1.3);
  pre.connect(sh); sh.connect(bl); bl.connect(bg);
  place(ctx, A, bg, 0, 0.5);
}

// ---------------------------------------------------------------- the piece

/** The piece, played on the files. Fewer things than the synthesiser's: no strings, no pedal of its own, no brass. */
function played(ctx, A, k, t0) {
  const at = (beats) => t0 + beats * BEAT;
  const hitAt = t0 + SCORE.hit;

  // The clock, all the way through: the woodblock and its answer. It gathers into the cut and is quieter after it.
  for (let i = 0; i < 32; i++) {
    const b = i / 2;
    const build = b < 4 ? 0.5 : b < 8 ? 0.6 : b < 12 ? 0.6 + 0.55 * ((b - 8) / 4) : 0.4;
    k.play(ctx, A, i % 2 ? 'tock' : 'tick', { t: at(b), level: (i % 2 ? 0.2 : 0.3) * build, pan: i % 2 ? -0.18 : 0.18, send: 0.2 });
  }

  // The pad: one chord to the bar on the bowed bars, a low D under each. The top voice is the line: A, B♭, A, and home.
  const chord = (bar, notes, level, bars = 1) => {
    const t = at(bar * 4), end = t + BEAT * 4 * bars - 0.5;
    const g = ctx.createGain();
    place(ctx, A, g, 0, 0.45);
    notes.forEach((m, i) => {
      const v = k.hold(ctx, g, m, { t, level, rise: 0.9, pan: [0, -0.5, 0.35, -0.15, 0.5, 0.2][i % 6] });
      if (v) k.drop(v, end, 0.5);
    });
  };
  chord(0, [D2, D3, A3, F4, A4], 0.62);
  chord(1, [D2, D3, Bb3, F4, Bb4], 0.7);
  chord(2, [D2, E3, A3, E4, A4], 0.78);
  chord(2.5, [Cs4], 0.62, 0.5);                                           // the third, late
  chord(3, [D2, D3, A3, D4, F4, A4], 0.6);

  // Piano: two notes to the bar, the second answering the first.
  const say = (b, m, level, pan) => k.note(ctx, A, m, { t: at(b), level, pan, send: 0.4, echo: 0.5 });
  say(1, A4, 0.8, -0.1);
  say(3, D5, 0.7, 0.15);
  say(5, Bb4, 0.8, -0.1);
  say(7, F5, 0.7, 0.15);
  say(9, E5, 0.8, -0.1);
  say(10.5, Cs5, 0.7, 0.15);
  k.note(ctx, A, D5, { t: hitAt + 0.01, level: 0.8, send: 0.4, echo: 0.5 });

  // The breath in, the blade a hair before the beat, and the drum on it.
  k.play(ctx, A, 'rise', { endAt: hitAt - 0.07, level: 0.8, send: 0.5 });
  k.play(ctx, A, 'blade', { t: hitAt - 0.1, level: 1.3, send: 0.3 });
  k.play(ctx, A, 'hit', { t: hitAt, level: 2.6, send: 0.15 });
}

/** The same piece on the synthesiser. */
function piece(ctx, A, t0) {
  const at = (beats) => t0 + beats * BEAT;
  const hitAt = t0 + SCORE.hit;

  // The clock, all the way through. It gathers with the build and is half as loud after the hit.
  for (let i = 0; i < 32; i++) {
    const b = i / 2;
    const build = b < 4 ? 0.5 : b < 8 ? 0.62 : b < 12 ? 0.62 + 0.7 * ((b - 8) / 4) : 0.42;
    tick(ctx, A, at(b), i % 2 === 1, (i % 2 === 0 ? 0.36 : 0.22) * build, i);
  }

  // Low strings. Bar 1: the pedal note alone, on the eighths, very quiet. Bars 2 and 3: sixteenths, gathering.
  for (let i = 0; i < 8; i++) bow(ctx, A, at(i / 2), D3, 0.05 + (i % 2 ? 0 : 0.018));
  const bar2 = [D3, F3, Bb3, F3], bar3 = [E3, A3, Cs4, A3], last = [E3, A3, Cs4, E4];
  for (let i = 0; i < 32; i++) {
    const b = 4 + i / 4;
    const cells = i < 16 ? bar2 : i < 28 ? bar3 : last;
    const grow = 0.07 + 0.3 * Math.pow(i / 31, 1.6);
    bow(ctx, A, at(b), cells[i % 4], grow * (i % 4 === 0 ? 1.25 : 1), i % 2 ? -0.28 : -0.12);
  }

  // The pad: one chord to the bar. The top voice is the line: A, B♭, A, and home.
  const chord = (bar, notes, level, bright) => notes.forEach((m, i) => hold(ctx, A, at(bar * 4), BEAT * 4 - 0.5, m, level, [-0.5, 0.35, -0.15, 0.5, 0][i % 5], bright));
  chord(0, [D3, A3, F4, A4], 0.046, 1000);
  chord(1, [D3, Bb3, F4, Bb4], 0.06, 1300);
  chord(2, [E3, A3, E4, A4], 0.08, 1900);
  hold(ctx, A, at(8), BEAT * 4 - 0.5, A5, 0.03, 0.3, 3400);              // violins, high, through the build
  hold(ctx, A, at(10), BEAT * 2 - 0.4, Cs4, 0.085, 0.1, 2100);           // the third, late
  chord(3, [D3, A3, D4, F4, A4], 0.055, 1400);
  hold(ctx, A, at(12), BEAT * 3, D6, 0.02, -0.3, 3800);                   // and the octave above, over the hit

  // Piano: two notes to the bar, the second answering the first.
  piano(ctx, A, at(1), A4, 0.17, -0.1);
  piano(ctx, A, at(3), D5, 0.14, 0.15);
  piano(ctx, A, at(5), Bb4, 0.17, -0.1);
  piano(ctx, A, at(7), F5, 0.14, 0.15);
  piano(ctx, A, at(9), E5, 0.17, -0.1);
  piano(ctx, A, at(10.5), Cs5, 0.14, 0.15);
  piano(ctx, A, hitAt, D5, 0.16, 0);

  // The rise, the blade a hair before the beat, and the hit on it.
  rise(ctx, A, at(8.5), hitAt - 0.07);
  blade(ctx, A, hitAt - 0.1);
  hit(ctx, A, hitAt);
}

/**
 * Render the score. Returns an AudioBuffer exactly SCORE.T long that can be
 * played end to end on repeat. `made: false` (and `?sfx=0`) renders the synthesiser's.
 */
export async function renderScore({ sampleRate = 48000, made = !/[?&]sfx=0\b/.test(location.search) } = {}) {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctx) throw new Error('This browser cannot render audio offline.');
  const T = SCORE.T, N = Math.round(sampleRate * T), passes = 2;
  // The files, if they can be had: every one the piece is played on, or none of them.
  let files = null;
  if (made) {
    files = kit();
    await files.load();
    if (['tick', 'tock', 'blade', 'hit', 'rise', 'piano-a4', 'piano-d5', 'piano-f5', 'pad-d4', 'pad-a4'].some((id) => !files.has(id))) files = null;
  }
  const ctx = new Ctx(2, N * passes, sampleRate);
  const A = rig(ctx);
  if (!files) pedal(ctx, A, T, passes);
  for (let p = 0; p < passes; p++) { if (files) played(ctx, A, files, p * T); else piece(ctx, A, p * T); }
  const full = await ctx.startRendering();

  // Keep the last pass, and set its loudest moment just under full scale.
  const out = ctx.createBuffer(2, N, sampleRate);
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) {
    const d = full.getChannelData(ch);
    for (let i = N * (passes - 1); i < N * passes; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  }
  const k = peak > 0 ? 0.89 / peak : 1;
  for (let ch = 0; ch < 2; ch++) {
    const d = full.getChannelData(ch), o = out.getChannelData(ch);
    for (let i = 0; i < N; i++) o[i] = d[N * (passes - 1) + i] * k;
  }
  return out;
}

/** The score as a 16-bit WAV file (for saving it on its own, or handing it to another encoder). */
export function toWav(buffer) {
  const ch = buffer.numberOfChannels, n = buffer.length, sr = buffer.sampleRate;
  const bytes = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) bytes.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); bytes.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, ch, true);
  bytes.setUint32(24, sr, true); bytes.setUint32(28, sr * ch * 2, true); bytes.setUint16(32, ch * 2, true); bytes.setUint16(34, 16, true);
  str(36, 'data'); bytes.setUint32(40, n * ch * 2, true);
  const data = [];
  for (let c = 0; c < ch; c++) data.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { bytes.setInt16(o, Math.round(Math.max(-1, Math.min(1, data[c][i])) * 32767), true); o += 2; }
  return new Blob([bytes], { type: 'audio/wav' });
}
