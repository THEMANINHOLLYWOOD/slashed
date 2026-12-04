// The sound of the app itself. It is off until someone asks for it, and the
// asking has to be a tap: browsers will not start audio any other way, and
// nobody wants a tab that speaks first. The choice is remembered.
//
// It plays the instruments of the share loop's score (src/score.js), live:
//
//   the bed    a low D that never stops and one slow chord over it. The chord
//              changes with the chapter, so the bed follows the story. A chapter
//              that opens on a line of its own gets a question first (a chord
//              with no third) and its answer when the figure arrives.
//   the clock  a tick and a tock while the pack waits to be cut
//   the cut    the blade as the stroke lands, the hit as the pack lets go
//   counting   a tick each time a number climbs a step, higher as it goes, and
//              a piano note when it lands
//   the type   the one chapter in D major: a rise through its opening line, a
//              soft hit, and the third arriving on the piano
//
// Everything here is a cue from somewhere else. This file knows nothing about
// the page; main.js tells it where the story is.

import { rig, place, tick, piano, rise, blade, hit, hz, BEAT } from './score.js';
import { asPlayback } from './util.js';

const KEY = 'slashed.sound';

// MIDI numbers
const D1 = 26, D2 = 38, D3 = 50, E3 = 52, G3 = 55, A3 = 57, Bb3 = 58, C4 = 60, E4 = 64, F4 = 65, Fs4 = 66,
  G4 = 67, A4 = 69, Bb4 = 70, C5 = 72, D5 = 74, F5 = 77, Fs5 = 78, A5 = 81;

// Every chord sits on the pedal's D. `say` is the piano note that opens it, `land` the one a count comes to rest on.
const CHORDS = {
  home: { notes: [D3, A3, F4, A4], say: A4, land: D5 },       // D minor
  flat: { notes: [D3, Bb3, F4, Bb4], say: Bb4, land: D5 },    // B flat
  seven: { notes: [D3, A3, C4, F4], say: C5, land: F5 },      // D minor seventh
  four: { notes: [D3, G3, Bb3, G4], say: D5, land: G4 },      // G minor
  ask: { notes: [E3, A3, E4, A4], say: 0, land: A4 },         // A with no third: a question
  major: { notes: [D3, A3, Fs4, A4], say: D5, land: A5 },     // D major, once
};
// The top line climbs a step a chapter (A, B flat, C, D) and starts again.
const ROUND = ['home', 'flat', 'seven', 'four'];
const PAN = [-0.45, 0.35, -0.15, 0.5, 0];
// How loud the bed is in each part of the app. The overview is silent: it has no film playing, and no switch on show.
const BED = { intro: 0.34, story: 0.42, party: 0.36, journey: 0.36, hub: 0 };
// The score's compressors add about ten decibels of their own to anything quiet. The loop is levelled after
// the fact; this cannot be, so it is turned down here instead. Measured with dev/sound-check.js.
const OUT = 0.55;
const TOCK = 0.9, TURN = 0.8;

export class Sound {
  /**
   * `ctx` lets a test hand in an OfflineAudioContext and measure what comes out
   * (dev/sound-check.js). `store: false` keeps it away from localStorage.
   */
  constructor({ ctx = null, store = true } = {}) {
    this.ctx = ctx;
    this.fixed = !!ctx;
    this.store = store;
    this.want = false;                // what the person chose
    this.live = false;                // whether anything is sounding
    this.where = 'intro';
    this.at = null;                   // the chapter the story is on
    this.pads = [];
    this.clock = null;
    this.lastTick = -1; this.lastLand = -1; this.ticks = 0;
    this.late = null;
    this.pending = 0;                 // until when a chapter still has notes waiting
    this.cutDone = false;             // the pack is open: no more clock
    this.ducked = false;
    this.subs = new Set();
    if (store) { try { this.want = localStorage.getItem(KEY) === '1'; } catch { /* private mode: nothing kept */ } }
    if (!this.fixed) {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else if (this.live) this.ctx.resume().catch(() => {});
      });
      // Someone who chose sound on an earlier visit gets it back with their first tap or key of this one.
      if (this.want) {
        const wake = () => {
          if (!this.want) return done();
          this.set(true, { quiet: true });
          if (this.ctx && this.ctx.state === 'running') done();
        };
        const done = () => ['pointerdown', 'pointerup', 'keydown'].forEach((n) => window.removeEventListener(n, wake, true));
        ['pointerdown', 'pointerup', 'keydown'].forEach((n) => window.addEventListener(n, wake, true));
      }
    }
  }

  get on() { return this.want; }

  /** Call `fn(on)` whenever the switch changes (and once now). Returns a way to stop. */
  watch(fn) { this.subs.add(fn); fn(this.want); return () => this.subs.delete(fn); }

  toggle() { return this.set(!this.want); }

  /** Turn the sound on or off. Turning it on only works from inside a tap or a key press. */
  set(on, { quiet = false } = {}) {
    on = !!on;
    const changed = on !== this.want;
    this.want = on;
    if (this.store) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* nothing kept */ } }
    if (on) {
      try { if (!this.A) this.build(); } catch (err) { console.warn('[slashed] no sound here.', err); this.want = false; this.tell(); return false; }
      const { ctx } = this;
      if (ctx.resume && ctx.state === 'suspended' && !this.fixed) ctx.resume().catch(() => {});
      clearTimeout(this.sleep);
      const t = ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.ducked ? 0 : OUT, t, 0.15);
      if (!this.live) {
        this.live = true;
        this.apply(true);
        // A stroke that landed a moment before the sound woke still gets its hit.
        if (this.late && performance.now() - this.late < 260) hit(ctx, this.loud, t + 0.02);
        else if (!quiet) piano(ctx, this.turn, t + 0.04, D5, 0.11, 0);      // the tap is answered at once
        this.late = null;
      }
    } else if (this.A) {
      const { ctx } = this, t = ctx.currentTime;
      this.live = false;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(0, t, 0.04);
      this.setClock(false);
      if (!this.fixed) {
        clearTimeout(this.sleep);
        this.sleep = setTimeout(() => { this.hush(ctx.currentTime, 0.05); ctx.suspend().catch(() => {}); }, 450);
      }
    }
    if (changed) this.tell();
    return this.want;
  }

  tell() { this.subs.forEach((fn) => fn(this.want)); }

  // ------------------------------------------------------------ the engine

  build() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error('This browser has no Web Audio.');
      asPlayback();
      this.ctx = new Ctx({ latencyHint: 'interactive' });
    }
    const { ctx } = this;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.A = rig(ctx, this.master);
    this.bed = this.bus(0);           // the pedal and the chords
    this.tock = this.bus(TOCK);       // the clock of the opening
    this.turn = this.bus(TURN);       // what a chapter says as it arrives
    this.cue = this.bus(0.8);         // counting
    this.loud = this.bus(0.68);       // the cut
    this.soft = this.bus(0.15);       // the same hit, for the type
    this.air = this.bus(0.22);        // and the rise before it

    // The pedal. Unlike the loop's, it has nowhere to be at any given second, so it need not be tuned to one.
    const g = ctx.createGain(); g.gain.value = 0.105;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 430; lp.Q.value = 0.7;
    [['sine', hz(D1), 0.36], ['sine', hz(D2), 0.42], ['sawtooth', hz(D2) + 0.21, 0.24], ['sawtooth', hz(D3) - 0.29, 0.17]].forEach(([type, f, lvl]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = lvl;
      o.connect(og); og.connect(lp); o.start();
    });
    lp.connect(g); place(ctx, this.bed, g, 0, 0.12);
    // It breathes: a sixth of its level, every eleven seconds or so.
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const depth = ctx.createGain(); depth.gain.value = 0.017;
    lfo.connect(depth); depth.connect(g.gain); lfo.start();
  }

  /** A pair of gains in front of the dry bus and the room, moved together. */
  bus(level) {
    const { ctx, A } = this;
    const out = ctx.createGain(), send = ctx.createGain();
    out.gain.value = level; send.gain.value = level;
    out.connect(A.out); send.connect(A.send);
    return { ...A, out, send, level };
  }

  fade(bus, to, t, tc) {
    bus.level = to;
    for (const g of [bus.out.gain, bus.send.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(to, t, tc); }
  }

  /** One chord of the pad: two saws a note, a few cents apart, coming up slowly from nothing at `t`. */
  chord(name, t, { level = 0.05, bright = 1150, rise: up = 1.2 } = {}) {
    const { ctx } = this;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.setTargetAtTime(1, t, up / 3);
    const oscs = [];
    CHORDS[name].notes.forEach((m, i) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
      lp.frequency.setValueAtTime(bright * 0.6, ctx.currentTime);
      lp.frequency.setTargetAtTime(bright, t, 1.4);                     // it opens as it arrives
      for (const det of [-8, 7]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
        o.connect(lp); o.start(t); oscs.push(o);
      }
      const ng = ctx.createGain(); ng.gain.value = level * (i === 0 ? 0.8 : 1);
      lp.connect(ng);
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = PAN[i % PAN.length]; ng.connect(p); p.connect(g); } else ng.connect(g);
    });
    place(ctx, this.bed, g, 0, 0.45);
    const pad = { name, g, oscs };
    this.pads.push(pad);
    return pad;
  }

  /** Let a chord go from `t`, over about three times `fall` seconds. */
  release(pad, t, fall = 0.55) {
    pad.g.gain.cancelScheduledValues(t);
    pad.g.gain.setTargetAtTime(0, t, fall);
    for (const o of pad.oscs) { try { o.stop(t + fall * 7); } catch { /* already gone */ } }
    pad.gone = t;
  }

  /** Every chord sounding or waiting, let go. Anything a chapter had still to say is dropped. */
  hush(t, fall = 0.55) {
    for (const p of this.pads) this.release(p, t, fall);
    this.pads = [];
    if (this.pending > t) {
      // Notes are waiting on a clock that no longer applies: close their bus and start another.
      const old = this.turn;
      this.fade(old, 0, t, 0.03);
      if (!this.fixed) setTimeout(() => { old.out.disconnect(); old.send.disconnect(); }, 1500);
      this.turn = this.bus(TURN);
    }
    this.pending = 0;
  }

  // ------------------------------------------------------------ the cues

  /** Which part of the app is on screen. */
  scene(name) {
    this.where = name;
    if (name === 'intro') this.cutDone = false;               // a new pack
    this.apply(false);
  }

  /** Set the bed for where the app is. `waking` is the sound coming on part-way through something. */
  apply(waking) {
    if (!this.live) return;
    const name = this.where, t = this.ctx.currentTime;
    const level = BED[name] ?? 0;
    this.fade(this.bed, level, t, level ? 0.4 : 0.3);
    this.setClock(name === 'intro' && !this.cutDone);
    if (!level) this.hush(t);                                 // nothing in the overview
    else if (name === 'intro') { if (!waking) this.hush(t); if (waking && this.cutDone) this.chord('home', t, { level: 0.045 }); }
    else if (name === 'story') { if (waking && this.at) this.chapter(this.at); }   // the story announces its own chapters
    else this.chapter({ i: name === 'party' ? 1 : 0, id: name, quiet: true });   // the chord only: its first stop or round says the rest
  }

  /**
   * A chapter has arrived. `i` picks its chord, `lead` is how long its opening
   * line stands before the figure does, and `id` is its name ('standing' is the type).
   * `quiet` changes the chord without the piano saying so.
   */
  chapter({ i = 0, id = '', lead = 0, quiet = false } = {}) {
    this.at = { i, id, lead: 0 };     // if the sound comes on mid-chapter, there is no opening left to play
    if (!this.live) return;
    const { ctx } = this;
    const t = ctx.currentTime + 0.03;
    this.hush(t);
    const type = id === 'standing';
    const name = type ? 'major' : id === 'index' ? 'home' : ROUND[((i % ROUND.length) + ROUND.length) % ROUND.length];
    const C = CHORDS[name];
    this.now = name;
    let at = t;
    if (lead > 0.6) {
      const ask = this.chord('ask', t, { level: 0.04, bright: 850, rise: 0.9 });
      this.release(ask, t + lead - 0.3, 0.3);
      if (type) rise(ctx, this.air, t + Math.max(0.2, lead - 1.9), t + lead - 0.05);
      at = t + lead;
      this.pending = at + 1.2;
    }
    this.chord(name, at, type ? { level: 0.055, bright: 1600, rise: 0.6 } : {});
    if (type) {
      hit(ctx, this.soft, at);
      piano(ctx, this.turn, at + 0.02, D5, 0.13, -0.1);
      piano(ctx, this.turn, at + BEAT * 0.75, Fs5, 0.13, 0.12);
      piano(ctx, this.turn, at + BEAT * 1.5, A5, 0.12, 0.2);
    } else if (C.say && !quiet) {
      piano(ctx, this.turn, at + 0.02, C.say, i === 0 || id === 'index' ? 0.1 : 0.13, i % 2 ? 0.12 : -0.1);
    }
  }

  /** The pack has been cut: the blade now, the hit once the held instant is over. */
  cut(hold = 0.11) {
    this.cutDone = true;
    if (!this.live) { if (this.want) this.late = performance.now(); return; }
    const { ctx } = this, t = ctx.currentTime + 0.005;
    this.setClock(false);
    this.fade(this.tock, 0, t, 0.008);
    blade(ctx, this.loud, t);
    hit(ctx, this.loud, t + hold);
    // The room after it: home, coming up under the brass.
    this.hush(t);
    this.chord('home', t + hold + 0.25, { level: 0.045, rise: 2.4 });
  }

  /** The card has turned to face them and their name is up. */
  named() {
    if (!this.live) return;
    const { ctx } = this, t = ctx.currentTime + 0.02;
    piano(ctx, this.turn, t, A4, 0.12, -0.1);
    piano(ctx, this.turn, t + BEAT, D5, 0.1, 0.14);
  }

  /** A number being counted has climbed a step. `p` is how far it has come, 0 to 1. */
  step(p = 0) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    if (t - this.lastTick < 0.052) return;                    // a clock, not a buzz
    this.lastTick = t;
    const i = this.ticks++;
    tick(this.ctx, this.cue, t + 0.004, i % 2 === 1, 0.3 + 0.2 * p, i, 1700 + 1700 * p + (i % 2 ? 240 : 0));
  }

  /** The number has landed. */
  land() {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    if (t - this.lastLand < 0.5) return;
    this.lastLand = t;
    piano(this.ctx, this.cue, t + 0.01, (CHORDS[this.now] || CHORDS.home).land, 0.13, 0.1);
  }

  /** Something else has the floor (the share sheet plays the loop's own score). */
  duck(on) {
    this.ducked = !!on;
    if (!this.live) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? 0 : OUT, t, on ? 0.08 : 0.3);
    if (!on) this.pump();
  }

  // The clock is scheduled a little ahead of time, a few ticks at a go.
  setClock(on) {
    if (on && !this.clock) {
      const t = this.ctx.currentTime;
      this.fade(this.tock, TOCK, t, 0.05);
      this.clock = { next: t + 0.35, i: 0 };
      if (!this.fixed) this.clock.id = setInterval(() => this.pump(), 110);
      this.pump();
    } else if (!on && this.clock) {
      clearInterval(this.clock.id);
      this.clock = null;
    }
  }

  pump() {
    const k = this.clock;
    if (!k || !this.live) return;
    const now = this.ctx.currentTime;
    if (k.next < now) k.next = now + 0.05;                    // the page was asleep
    while (k.next < now + 0.4) {
      const i = k.i++;
      // It comes up from nothing over the first bar.
      const up = Math.min(1, i / 8);
      tick(this.ctx, this.tock, k.next, i % 2 === 1, (i % 2 === 0 ? 0.42 : 0.26) * up, i);
      k.next += BEAT / 2;
    }
  }
}
