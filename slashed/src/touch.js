// Wrapped: the sound of touching it.
//
// Every control, detent and small event in the app is answered from here, and none of it is a file. Each sound
// is a small struck thing made at the moment it is needed: a grain of noise for the mallet, a bar that rings
// (a sine and two partials that die faster than it does), sometimes a low thump under it for weight, sometimes
// a breath of air for movement. Made live, a sound is heard with the touch that caused it, costs nothing to
// fetch, and is never the same twice: the pitch and the mallet move a little each time, the way a real thing
// does when it is hit again. A file played twenty times is one sound heard twenty times.
//
// It is one instrument in the app's key (D), heard in the app's own room (score.js, `rig`), so it sits with the
// recorded felt, wood and metal of the story (sfx.js) without being them. The rules it is built on:
//
//   weight    what is done most is smallest. A detent is a grain; a tap, a grain and a short bar; choosing
//             something, two notes; setting something going, three and a thump. If everything were big,
//             nothing would be.
//   direction up is open, forward, on, sent, joined. Down is closed, back, off, received, left. Where a pair
//             belongs together it is the same two notes turned round.
//   interval  D is home. A fifth (D, A) is the plain answer to nearly everything; the octave finishes; the
//             fourth is something saved; the one tritone in the app says no.
//   material  wood for the controls, glass for what arrives or is won, felt for what should hardly be noticed.
//   quiet     a sound that repeats quickly gets softer as it repeats (sound.js, `touch`), and anything with
//             nothing to say stays silent.
//
// `touch(ctx, A, t, kind, o)` plays one. `KINDS` lists them, each with what it is for, for the page that plays
// every sound on its own (tools/sounds/, kept off the site).

import { place, hz } from './score.js';

// MIDI numbers, all of D minor's five plain notes (D F G A C) and the tritone.
const A3 = 57, D4 = 62, Ab4 = 68, G4 = 67, A4 = 69, C5 = 72, D5 = 74, F5 = 77, G5 = 79, A5 = 81, C6 = 84, D6 = 86, F6 = 89, G6 = 91, A6 = 93;
// What a streak climbs, and what a position along something is played on.
const LADDER = [D5, F5, G5, A5, C6, D6, F6, G6, A6];

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// How a bar of each material rings: its partials (ratio, level, how much sooner it dies than the fundamental),
// and how quickly the mallet lets go of it.
const BARS = {
  wood: { parts: [[1, 1, 1], [3.93, 0.2, 0.3], [9.6, 0.05, 0.12]], attack: 0.0015 },
  glass: { parts: [[1, 1, 1], [2.756, 0.3, 0.55], [5.404, 0.09, 0.3]], attack: 0.001 },
  felt: { parts: [[1, 1, 1], [2, 0.16, 0.6], [3, 0.035, 0.4]], attack: 0.007 },
};

/** The mallet: a grain of noise through a narrow band, gone in a hundredth of a second. */
function click(ctx, A, t, { f = 2600, q = 2.2, dur = 0.009, level = 0.2, pan = 0, send = 0.04 } = {}) {
  const src = ctx.createBufferSource(); src.buffer = A.noise;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.0008);
  g.gain.setTargetAtTime(0, t + 0.0008, dur / 4);
  src.connect(bp); bp.connect(g);
  place(ctx, A, g, pan, send);
  src.start(t, Math.random() * 2.8, dur * 2.5 + 0.01);
}

/**
 * A bar struck at `t`. `ring` is how long it takes to fall to about a third (seconds); `cents` moves it off its
 * note; `glide` is how far (in semitones) it bends on the way, up or down, over its first `ring`.
 */
function bar(ctx, A, t, midi, { kind = 'wood', level = 0.2, ring = 0.05, cents = 0, glide = 0, pan = 0, send = 0.08, echo = 0 } = {}) {
  const B = BARS[kind] || BARS.wood;
  const f = hz(midi) * Math.pow(2, cents / 1200);
  const g = ctx.createGain(); g.gain.value = level;
  for (const [ratio, lvl, life] of B.parts) {
    if (f * ratio > 15000) continue;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f * ratio, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(f * ratio * Math.pow(2, glide / 12), t + ring * 1.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0, t);
    og.gain.linearRampToValueAtTime(lvl, t + B.attack);
    og.gain.setTargetAtTime(0, t + B.attack, ring * life);
    o.connect(og); og.connect(g);
    o.start(t); o.stop(t + B.attack + ring * life * 8 + 0.02);
  }
  const last = place(ctx, A, g, pan, send);
  if (echo && A.echo) { const e = ctx.createGain(); e.gain.value = echo; last.connect(e); e.connect(A.echo); }
}

/** Weight: a low tone that falls as it dies. It sits where a phone can still play it (above 110 Hz or so). */
function thump(ctx, A, t, { from = 240, to = 115, dur = 0.09, level = 0.3, pan = 0, send = 0.03 } = {}) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.003);
  g.gain.setTargetAtTime(0, t + 0.003, dur / 3);
  for (const [type, k, lvl] of [['sine', 1, 1], ['triangle', 2, 0.22]]) {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(from * k, t);
    o.frequency.exponentialRampToValueAtTime(to * k, t + dur);
    const og = ctx.createGain(); og.gain.value = lvl;
    o.connect(og); og.connect(g);
    o.start(t); o.stop(t + dur * 3 + 0.03);
  }
  place(ctx, A, g, pan, send);
}

/** Movement: a band of noise that travels from one pitch to another, in and out like something passing. */
function air(ctx, A, t, { from = 600, to = 1800, dur = 0.14, level = 0.1, q = 1.1, peak = 0.4, pan = 0, send = 0.12 } = {}) {
  const src = ctx.createBufferSource(); src.buffer = A.noise;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t);
  bp.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + dur * peak);
  g.gain.linearRampToValueAtTime(0, t + dur);
  src.connect(bp); bp.connect(g);
  place(ctx, A, g, pan, send);
  src.start(t, Math.random() * 2.5, dur + 0.03);
}

// Never the same note twice running, where there is a choice of them.
const lastPick = {};
function pick(key, notes) {
  let m = notes[Math.floor(Math.random() * notes.length)];
  if (notes.length > 1 && m === lastPick[key]) m = notes[(notes.indexOf(m) + 1) % notes.length];
  lastPick[key] = m;
  return m;
}

/** Where along a line something is (0 to 1), as a note of the ladder. */
const rung = (p) => LADDER[Math.round(clamp(p, 0, 1) * (LADDER.length - 1))];

/**
 * Every kind of touch. `say` is what it is for, `gap` the least time between two of them (seconds). `make(ctx,
 * A, t, o, L)` plays it at `t` with `L` as its level (1 is as designed): `o.p` is a position 0 to 1, `o.n` a
 * count, `o.force` how hard 0 to 1, `o.pan` where. `gain` is the kind's place in the mix, set by measuring it
 * (tools/sounds/measure.mjs) against the others: a tap as loud as the woodblock it replaced, and the ladder
 * above it a few decibels a rung.
 */
export const KINDS = {
  // ---- the smallest: heard many times a minute
  tick: {
    say: 'A detent: a dial, a slider, a shelf going past, a bar under the finger', gap: 0.028, gain: 1.5,
    make(ctx, A, t, o, L) {
      const p = o.p == null ? Math.random() : o.p;
      click(ctx, A, t, { f: 2300 + 1500 * p + rnd(-150, 150), q: 3, dur: 0.006, level: 0.1 * L, pan: o.pan || 0 });
      bar(ctx, A, t, rung(p), { level: 0.028 * L, ring: 0.018, pan: o.pan || 0, send: 0.03 });
    },
  },
  tap: {
    say: 'Any button', gap: 0.06,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: rnd(2100, 2700), dur: 0.008, level: 0.14 * L, pan: o.pan || 0 });
      bar(ctx, A, t, pick('tap', [A4, D5, C5]), { level: 0.085 * L, ring: 0.03, cents: rnd(-12, 12), pan: o.pan || 0, send: 0.05 });
    },
  },
  key: {
    say: 'A letter typed where the app has its own keys', gap: 0.03, gain: 1.3,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: rnd(1700, 2300), q: 1.8, dur: 0.007, level: 0.1 * L });
      thump(ctx, A, t, { from: 330, to: 250, dur: 0.02, level: 0.04 * L });
    },
  },
  step: {
    say: 'A footfall', gap: 0.12,
    make(ctx, A, t, o, L) {
      const pan = o.pan != null ? o.pan : (o.n || 0) % 2 ? 0.12 : -0.12;
      click(ctx, A, t, { f: rnd(650, 1100), q: 1.1, dur: 0.022, level: 0.055 * L, pan, send: 0.08 });
      thump(ctx, A, t, { from: rnd(170, 200), to: 115, dur: 0.04, level: 0.07 * L, pan });
    },
  },

  // ---- choosing
  pick: {
    say: 'Something chosen: an option, a row, a bar of the chart, a card', gap: 0.05,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: rnd(2300, 2800), level: 0.14 * L, pan: o.pan || 0 });
      bar(ctx, A, t, D5, { level: 0.11 * L, ring: 0.04, cents: rnd(-8, 8), pan: o.pan || 0 });
      bar(ctx, A, t + 0.045, A5, { level: 0.07 * L, ring: 0.045, pan: o.pan || 0 });
    },
  },
  lock: {
    say: 'An answer locked in, a stake put down: it will not move again', gap: 0.08, gain: 0.8,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 1900, q: 1.6, dur: 0.012, level: 0.18 * L });
      thump(ctx, A, t, { from: 250, to: 130, dur: 0.07, level: 0.16 * L });
      bar(ctx, A, t, D5, { level: 0.12 * L, ring: 0.06 });
    },
  },
  go: {
    say: 'Something set going: start, next, confirm', gap: 0.1,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 2400, level: 0.15 * L });
      thump(ctx, A, t, { from: 230, to: 120, dur: 0.08, level: 0.14 * L });
      bar(ctx, A, t, D5, { level: 0.11 * L, ring: 0.05 });
      bar(ctx, A, t + 0.055, A5, { level: 0.095 * L, ring: 0.06 });
      bar(ctx, A, t + 0.11, D6, { kind: 'glass', level: 0.075 * L, ring: 0.16, send: 0.2 });
    },
  },
  back: {
    say: 'Back, cancel, never mind', gap: 0.08,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 1900, dur: 0.008, level: 0.11 * L });
      bar(ctx, A, t, A4, { level: 0.09 * L, ring: 0.035 });
      bar(ctx, A, t + 0.05, D4, { kind: 'felt', level: 0.085 * L, ring: 0.05 });
    },
  },
  no: {
    say: 'That cannot be done', gap: 0.2,
    make(ctx, A, t, o, L) {
      // Low, short, and it stops: the one tritone in the app.
      bar(ctx, A, t, A3, { kind: 'felt', level: 0.13 * L, ring: 0.035, send: 0.02 });
      bar(ctx, A, t, 63, { kind: 'felt', level: 0.09 * L, ring: 0.035, send: 0.02 });
      bar(ctx, A, t + 0.085, A3, { kind: 'felt', level: 0.1 * L, ring: 0.03, send: 0.02 });
      bar(ctx, A, t + 0.085, 63, { kind: 'felt', level: 0.07 * L, ring: 0.03, send: 0.02 });
    },
  },

  // ---- things that open and shut, come on and go off
  open: {
    say: 'A menu, a sheet or a panel opens', gap: 0.1,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 500, to: 2300, dur: 0.15, level: 0.075 * L });
      bar(ctx, A, t + 0.01, D5, { level: 0.1 * L, ring: 0.045 });
      bar(ctx, A, t + 0.08, A5, { level: 0.085 * L, ring: 0.07, send: 0.14 });
    },
  },
  close: {
    say: '…and closes', gap: 0.1,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 2000, to: 450, dur: 0.13, level: 0.06 * L });
      bar(ctx, A, t + 0.01, A5, { level: 0.08 * L, ring: 0.04 });
      bar(ctx, A, t + 0.075, D5, { level: 0.085 * L, ring: 0.05 });
    },
  },
  on: {
    say: 'A switch turned on', gap: 0.08,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 2500, level: 0.15 * L });
      bar(ctx, A, t, A4, { level: 0.09 * L, ring: 0.03 });
      bar(ctx, A, t + 0.04, D5, { level: 0.1 * L, ring: 0.06 });
    },
  },
  off: {
    say: '…and off', gap: 0.08,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 2000, level: 0.13 * L });
      bar(ctx, A, t, D5, { level: 0.09 * L, ring: 0.03 });
      bar(ctx, A, t + 0.04, A4, { kind: 'felt', level: 0.09 * L, ring: 0.04 });
    },
  },
  swipe: {
    say: 'A page or a view slides: forward goes up, back goes down', gap: 0.09, gain: 1.4,
    make(ctx, A, t, o, L) {
      const up = (o.dir == null ? 1 : o.dir) >= 0;
      air(ctx, A, t, up ? { from: 700, to: 2100, dur: 0.12, level: 0.075 * L } : { from: 1900, to: 600, dur: 0.12, level: 0.07 * L });
      bar(ctx, A, t + 0.07, up ? A5 : D5, { kind: 'felt', level: 0.05 * L, ring: 0.04 });
    },
  },
  flip: {
    say: 'A card or a case turns over', gap: 0.09, gain: 1.2,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 1400, to: 3400, dur: 0.07, level: 0.085 * L, q: 1.6 });
      click(ctx, A, t + 0.06, { f: 1700, q: 1.4, dur: 0.012, level: 0.13 * L });
      bar(ctx, A, t + 0.06, G4, { level: 0.06 * L, ring: 0.03 });
    },
  },
  enter: {
    say: 'Into another part of the app', gap: 0.3,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 320, to: 1700, dur: 0.34, level: 0.09 * L, q: 0.9, peak: 0.6, send: 0.3 });
      bar(ctx, A, t + 0.2, D4, { kind: 'felt', level: 0.1 * L, ring: 0.16, send: 0.25 });
      bar(ctx, A, t + 0.2, A4, { kind: 'felt', level: 0.08 * L, ring: 0.2, send: 0.25 });
    },
  },
  leave: {
    say: '…and back out of it', gap: 0.3,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 1500, to: 300, dur: 0.3, level: 0.075 * L, q: 0.9, peak: 0.25, send: 0.3 });
      bar(ctx, A, t + 0.04, A4, { kind: 'felt', level: 0.075 * L, ring: 0.12, send: 0.25 });
      bar(ctx, A, t + 0.16, D4, { kind: 'felt', level: 0.09 * L, ring: 0.18, send: 0.25 });
    },
  },

  // ---- between people
  send: {
    say: 'Something sent: a message, a question, an invitation', gap: 0.15,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 900, to: 3200, dur: 0.11, level: 0.07 * L, q: 1.4 });
      bar(ctx, A, t + 0.02, A5, { kind: 'glass', level: 0.08 * L, ring: 0.06, send: 0.18 });
      bar(ctx, A, t + 0.085, D6, { kind: 'glass', level: 0.075 * L, ring: 0.12, send: 0.22 });
    },
  },
  get: {
    say: '…and something received: the same two notes, coming down', gap: 0.15,
    make(ctx, A, t, o, L) {
      bar(ctx, A, t, D6, { kind: 'glass', level: 0.085 * L, ring: 0.07, pan: o.pan || 0, send: 0.2 });
      bar(ctx, A, t + 0.09, A5, { kind: 'glass', level: 0.085 * L, ring: 0.14, pan: o.pan || 0, send: 0.24 });
    },
  },
  join: {
    say: 'Someone has arrived', gap: 0.3,
    make(ctx, A, t, o, L) {
      bar(ctx, A, t, F5, { kind: 'glass', level: 0.07 * L, ring: 0.09, pan: o.pan || 0, send: 0.25 });
      bar(ctx, A, t + 0.11, A5, { kind: 'glass', level: 0.075 * L, ring: 0.18, pan: o.pan || 0, send: 0.3 });
    },
  },
  part: {
    say: '…and someone has gone', gap: 0.3,
    make(ctx, A, t, o, L) {
      bar(ctx, A, t, A5, { kind: 'glass', level: 0.06 * L, ring: 0.08, pan: o.pan || 0, send: 0.25 });
      bar(ctx, A, t + 0.12, F5, { kind: 'felt', level: 0.07 * L, ring: 0.16, pan: o.pan || 0, send: 0.3 });
    },
  },
  pop: {
    say: 'A reaction, an emote, a bubble', gap: 0.05,
    make(ctx, A, t, o, L) {
      const m = pick('pop', [D5, F5, G5, A5]);
      bar(ctx, A, t, m - 7, { kind: 'felt', level: 0.15 * L, ring: 0.03, glide: 9, pan: o.pan || 0, send: 0.1 });
      click(ctx, A, t + 0.022, { f: 3000, q: 1.5, dur: 0.006, level: 0.07 * L, pan: o.pan || 0 });
    },
  },

  // ---- the world: things with weight
  land: {
    say: 'Something comes down: a figure lands, a piece is set, a file is dropped in. Harder is louder and lower', gap: 0.09, gain: 0.8,
    make(ctx, A, t, o, L) {
      const f = o.force == null ? 0.5 : clamp(o.force, 0, 1);
      click(ctx, A, t, { f: 1100 - 300 * f, q: 1, dur: 0.016, level: (0.07 + 0.09 * f) * L, pan: o.pan || 0, send: 0.1 });
      thump(ctx, A, t, { from: 270 - 60 * f, to: 120, dur: 0.06 + 0.06 * f, level: (0.12 + 0.2 * f) * L, pan: o.pan || 0, send: 0.06 });
    },
  },
  hop: {
    say: 'A jump, a hop from one thing to the next', gap: 0.12,
    make(ctx, A, t, o, L) {
      bar(ctx, A, t, D4, { kind: 'felt', level: 0.12 * L, ring: 0.05, glide: 7, pan: o.pan || 0 });
      air(ctx, A, t, { from: 500, to: 1500, dur: 0.1, level: 0.04 * L, pan: o.pan || 0 });
    },
  },
  bounce: {
    say: 'A ball off the floor or the rim. Harder is louder', gap: 0.05,
    make(ctx, A, t, o, L) {
      const f = o.force == null ? 0.6 : clamp(o.force, 0, 1);
      thump(ctx, A, t, { from: 330, to: 170, dur: 0.05, level: (0.08 + 0.16 * f) * L, pan: o.pan || 0, send: 0.08 });
      click(ctx, A, t, { f: rnd(1200, 1600), q: 1.2, dur: 0.01, level: (0.04 + 0.07 * f) * L, pan: o.pan || 0 });
    },
  },
  throw: {
    say: 'Something thrown, shot or let fly', gap: 0.1, gain: 2.5,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 700, to: 2600, dur: 0.16, level: 0.1 * L, q: 1.5, peak: 0.3, pan: o.pan || 0 });
    },
  },
  splash: {
    say: 'Into the water', gap: 0.2,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 3600, to: 700, dur: 0.32, level: 0.12 * L, q: 0.7, peak: 0.08, pan: o.pan || 0, send: 0.25 });
      thump(ctx, A, t, { from: 210, to: 110, dur: 0.1, level: 0.14 * L, pan: o.pan || 0 });
    },
  },
  crash: {
    say: 'A hard knock: flown into something', gap: 0.3, gain: 0.7,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 1800, to: 350, dur: 0.3, level: 0.16 * L, q: 0.6, peak: 0.04, send: 0.3 });
      thump(ctx, A, t, { from: 220, to: 110, dur: 0.2, level: 0.32 * L, send: 0.1 });
      click(ctx, A, t, { f: 900, q: 0.8, dur: 0.03, level: 0.16 * L });
    },
  },
  door: {
    say: 'A door, a latch, a canopy: two parts of a mechanism', gap: 0.2,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 1500, q: 1.4, dur: 0.012, level: 0.14 * L });
      click(ctx, A, t + 0.07, { f: 1000, q: 1.2, dur: 0.018, level: 0.15 * L });
      thump(ctx, A, t + 0.07, { from: 210, to: 125, dur: 0.07, level: 0.16 * L });
    },
  },
  chute: {
    say: 'A canopy fills with air', gap: 0.4,
    make(ctx, A, t, o, L) {
      air(ctx, A, t, { from: 2200, to: 420, dur: 0.38, level: 0.14 * L, q: 0.7, peak: 0.12, send: 0.3 });
      thump(ctx, A, t + 0.03, { from: 200, to: 115, dur: 0.14, level: 0.2 * L });
    },
  },
  shutter: {
    say: 'A photograph taken', gap: 0.2, gain: 1.5,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 2000, q: 1.5, dur: 0.008, level: 0.2 * L });
      click(ctx, A, t + 0.03, { f: 2900, q: 1.8, dur: 0.01, level: 0.17 * L });
      thump(ctx, A, t, { from: 260, to: 160, dur: 0.035, level: 0.1 * L });
    },
  },

  // ---- games
  ring: {
    say: 'Through a ring, a gate, a checkpoint. A run of them climbs the scale', gap: 0.08,
    make(ctx, A, t, o, L) {
      const m = LADDER[clamp(o.n || 0, 0, LADDER.length - 1)];
      air(ctx, A, t, { from: 1200, to: 3000, dur: 0.1, level: 0.05 * L, q: 1.6 });
      bar(ctx, A, t, m, { kind: 'glass', level: 0.14 * L, ring: 0.16, pan: o.pan || 0, send: 0.3, echo: 0.2 });
      bar(ctx, A, t, m + 12, { kind: 'glass', level: 0.04 * L, ring: 0.09, pan: o.pan || 0, send: 0.3 });
    },
  },
  beep: {
    say: 'A count before a start: three, two, one', gap: 0.2,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 2200, level: 0.1 * L });
      bar(ctx, A, t, A4, { level: 0.14 * L, ring: 0.07 });
    },
  },
  coin: {
    say: 'A point scored, a thing collected. A run of them climbs', gap: 0.05,
    make(ctx, A, t, o, L) {
      const m = LADDER[clamp(o.n || 0, 0, LADDER.length - 2)];
      bar(ctx, A, t, m, { kind: 'glass', level: 0.1 * L, ring: 0.05, pan: o.pan || 0, send: 0.15 });
      bar(ctx, A, t + 0.05, m + 7, { kind: 'glass', level: 0.09 * L, ring: 0.1, pan: o.pan || 0, send: 0.2 });
    },
  },
  saved: {
    say: 'Kept: saved, copied, done and put away', gap: 0.3,
    make(ctx, A, t, o, L) {
      click(ctx, A, t, { f: 2300, level: 0.1 * L });
      bar(ctx, A, t, D5, { level: 0.1 * L, ring: 0.05 });
      bar(ctx, A, t + 0.07, G5, { kind: 'glass', level: 0.08 * L, ring: 0.09, send: 0.2 });
      bar(ctx, A, t + 0.14, D6, { kind: 'glass', level: 0.075 * L, ring: 0.22, send: 0.28 });
    },
  },
};

/** Play one kind of touch into `A` (a bus) at `t`. False if there is no such kind. */
export function touch(ctx, A, t, kind, o = {}, level = 1) {
  const K = KINDS[kind];
  if (!K) return false;
  K.make(ctx, A, t, o, level * (K.gain || 1));
  return true;
}

/**
 * Air moving past, for flying: one loop of noise through a band that opens and rises with speed. It makes no
 * sound standing still. Returns `set(speed 0..1, t)` and `stop(t)`.
 */
export function wind(ctx, A) {
  const src = ctx.createBufferSource(); src.buffer = A.noise; src.loop = true;
  const low = ctx.createBiquadFilter(); low.type = 'bandpass'; low.Q.value = 0.55; low.frequency.value = 260;
  const high = ctx.createBiquadFilter(); high.type = 'bandpass'; high.Q.value = 0.9; high.frequency.value = 1400;
  const gl = ctx.createGain(), gh = ctx.createGain();
  gl.gain.value = 0; gh.gain.value = 0;
  src.connect(low); low.connect(gl); src.connect(high); high.connect(gh);
  place(ctx, A, gl, -0.25, 0.1); place(ctx, A, gh, 0.25, 0.15);
  src.start();
  return {
    set(speed, t = ctx.currentTime) {
      const s = clamp(speed, 0, 1);
      for (const p of [gl.gain, gh.gain, low.frequency, high.frequency]) p.cancelScheduledValues(t);
      gl.gain.setTargetAtTime(0.12 * s, t, 0.25);
      gh.gain.setTargetAtTime(0.08 * s * s, t, 0.25);
      low.frequency.setTargetAtTime(220 + 380 * s, t, 0.3);
      high.frequency.setTargetAtTime(900 + 1700 * s, t, 0.3);
      // Not told again, it dies away by itself: a flight that was paused, left or put in the background
      // never leaves the air running.
      gl.gain.setTargetAtTime(0, t + 0.7, 0.35);
      gh.gain.setTargetAtTime(0, t + 0.7, 0.35);
    },
    stop(t = ctx.currentTime) {
      gl.gain.setTargetAtTime(0, t, 0.1); gh.gain.setTargetAtTime(0, t, 0.1);
      try { src.stop(t + 1); } catch { /* already stopped */ }
    },
  };
}
