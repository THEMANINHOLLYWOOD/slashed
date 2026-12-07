// The sound of the app itself. It is on. Browsers will not let a page make a
// sound before someone has touched it, so it starts with the first tap or key
// of a visit; whatever that tap sets off (the cut, usually) is heard with it.
// There is no switch on screen. M mutes it and brings it back, and that is
// remembered.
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
//
// The music (the bed, the piano) is always played here. Every other sound has a brief and may have been made
// to order from it (api/sfx.py; the files are played by src/sfx.js). At each cue the made one plays if it has
// arrived, and the synthesised voice above if it has not, so the app sounds whole either way. The made sounds
// add what the synthesiser never had: the film tearing, a whoosh between chapters, the cards riffling, coins,
// the controls, the party's verdicts, the train, and wind over the dunes under all of it.
// `?sfx=0` in the address plays a visit on the synthesiser alone, to compare the two by ear.

import { rig, place, tick, piano, rise, blade, hit, hz, BEAT } from './score.js';
import { Samples } from './sfx.js';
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
// How loud each made-to-order sound is asked for: its peak, before its bus (the two loops: their average).
// Set to sit where the synthesised voice it stands in for sat; measured with dev/sound-check.js, not by ear.
const LVL = {
  blade: 0.3, tear: 0.15, hit: 0.9, named: 0.14, tick: 0.065, tock: 0.045,
  whoosh: 0.1, count: 0.13, land: 0.14, riffle: 0.18, ping: 0.12, rise: 0.12, reveal: 0.25, bloom: 0.1, coins: 0.15,
  tap: 0.07, open: 0.09, close: 0.08, invite: 0.12,
  round: 0.2, right: 0.16, wrong: 0.14, win: 0.2,
  whistle: 0.12, brake: 0.16, train: 0.022, wind: 0.03,
};

export class Sound {
  /**
   * `ctx` lets a test hand in an OfflineAudioContext and measure what comes out
   * (dev/sound-check.js). `store: false` keeps it away from localStorage.
   */
  constructor({ ctx = null, store = true, kit } = {}) {
    this.ctx = ctx;
    this.fixed = !!ctx;
    this.store = store;
    // The made-to-order sounds. A test hands in its own (already loaded) or none.
    this.kit = kit !== undefined ? kit : this.fixed || /[?&]sfx=0\b/.test(location.search) ? null : new Samples();
    this.said = [];                   // the made sounds a chapter set going, let go when it is
    this.rolling = false;             // the train is between stops
    this.lastTap = -1;
    this.want = true;                 // on, unless M has muted it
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
    if (store) { try { this.want = localStorage.getItem(KEY) !== '0'; } catch { /* private mode: nothing kept */ } }
    if (!this.fixed) {
      // The files come in behind the first paint, so the first tap has them. Muted, they are not fetched at all.
      if (this.kit && this.want) setTimeout(() => this.kit.load(), 700);
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else if (this.live) this.ctx.resume().catch(() => {});
      });
      // The first tap or key of the visit starts it. A finger only counts once it lifts, so on a phone a stroke
      // that cuts the pack is heard as it ends: the cut is queued on a clock that has not started yet.
      const wake = () => {
        if (!this.want) return;
        this.set(true, { quiet: true });
        if (this.ctx && this.ctx.state === 'running') done();
      };
      const done = () => ['pointerdown', 'pointerup', 'keydown'].forEach((n) => window.removeEventListener(n, wake, true));
      ['pointerdown', 'pointerup', 'keydown'].forEach((n) => window.addEventListener(n, wake, true));
    }
  }

  get on() { return this.want; }

  toggle() { return this.set(!this.want); }

  /** Turn the sound on or off. Turning it on only works from inside a tap or a key press. */
  set(on, { quiet = false } = {}) {
    on = !!on;
    this.want = on;
    if (this.store) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* nothing kept */ } }
    if (on) {
      try { if (!this.A) this.build(); } catch (err) { console.warn('[slashed] no sound here.', err); this.want = false; return false; }
      if (this.kit && !this.fixed) this.kit.load();
      const { ctx } = this;
      if (ctx.resume && ctx.state === 'suspended' && !this.fixed) ctx.resume().catch(() => {});
      clearTimeout(this.sleep);
      const t = ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      // Waking, nothing is sounding yet, so it can open quickly: a cut queued behind the first tap keeps its attack.
      this.master.gain.setTargetAtTime(this.ducked ? 0 : OUT, t, this.live ? 0.15 : 0.02);
      if (!this.live) {
        this.live = true;
        this.apply(true);
        // A stroke that landed a moment before the sound woke still gets its hit.
        if (this.late && performance.now() - this.late < 260) this.boom(t + 0.02);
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
    return this.want;
  }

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
    this.fx = this.bus(0.8);          // the controls, and the party's verdicts
    this.rail = this.bus(0);          // the train, on the ride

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

    if (this.kit) { this.kit.onReady = (id) => { if (id === 'wind' || id === 'train') this.rooms(); }; this.rooms(); }
  }

  /**
   * The two made sounds that never stop: wind over the dunes, which lives in the bed and so comes and goes with
   * it (none in the overview), and the train's rails, which have a bus of their own (`apply`, `ride`).
   */
  rooms() {
    const { kit, ctx } = this;
    if (!kit || !this.A) return;
    kit.loop(ctx, this.bed, 'wind', LVL.wind);
    kit.loop(ctx, this.rail, 'train', LVL.train);
  }

  /** One of the made sounds, if it has been made and has arrived. Null sends the cue to the synthesiser. */
  play(bus, id, o = {}) {
    return this.kit && this.live ? this.kit.play(this.ctx, bus, id, { level: LVL[id], ...o }) : null;
  }

  /** The same, for a sound that belongs to a chapter: it is let go when the chapter is. */
  tell(id, o) {
    const v = this.play(this.turn, id, o);
    if (v) this.said.push(v);
    return v;
  }

  /** The pack lets go. */
  boom(t) {
    if (!this.play(this.loud, 'hit', { t, send: 0.15 })) hit(this.ctx, this.loud, t);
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
    for (const v of this.said) this.kit.drop(v, t);
    this.said = [];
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
    this.fade(this.rail, name === 'journey' ? (this.rolling ? 1 : 0.3) : 0, t, 0.5);
    this.setClock(name === 'intro' && !this.cutDone);
    if (!level) this.hush(t);                                 // nothing in the overview
    else if (name === 'intro') { if (!waking) this.hush(t); if (waking && this.cutDone) this.chord('home', t, { level: 0.045 }); }
    else if (name === 'story') { if (waking && this.at) this.chapter({ ...this.at, waking: true }); }   // the story announces its own chapters
    else this.chapter({ i: name === 'party' ? 1 : 0, id: name, quiet: true });   // the chord only: its first stop or round says the rest
  }

  /**
   * A chapter has arrived. `i` picks its chord, `lead` is how long its opening
   * line stands before the figure does, and `id` is its name ('standing' is the type).
   * `quiet` changes the chord without the piano saying so. `waking` is the sound
   * coming on part-way through it: the chord and its note, none of the chapter's own sounds.
   */
  chapter({ i = 0, id = '', lead = 0, quiet = false, waking = false } = {}) {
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
    const own = !quiet && !waking;                              // the chapter's own made sounds are due
    // One chapter gives way to the next.
    if (own && this.where === 'story' && id !== 'index') this.tell('whoosh', { t, send: 0.3 });
    if (lead > 0.6) {
      const ask = this.chord('ask', t, { level: 0.04, bright: 850, rise: 0.9 });
      this.release(ask, t + lead - 0.3, 0.3);
      if (type && !this.tell('rise', { endAt: t + lead - 0.05, send: 0.4 })) rise(ctx, this.air, t + Math.max(0.2, lead - 1.9), t + lead - 0.05);
      at = t + lead;
      this.pending = at + 1.2;
    }
    this.chord(name, at, type ? { level: 0.055, bright: 1600, rise: 0.6 } : {});
    if (own) {
      if (id === 'issued') this.tell('riffle', { t: at + 0.2, pan: -0.1, send: 0.2 });                       // the stack builds
      else if (id === 'map') {                                                                               // a payment lands, and another, further off
        this.tell('ping', { t: at + 0.5, pan: -0.25, send: 0.5 });
        this.tell('ping', { t: at + 2.1, level: LVL.ping * 0.5, pan: 0.3, send: 0.6 });
      } else if (id === 'returned') this.tell('coins', { t: at + 0.35, send: 0.25 });                        // cashback comes back
      else if (id === 'party') this.tell('round', { t, send: 0.3 });
      else if (id === 'journey') this.tell(i === 0 ? 'whistle' : 'brake', { t: t + (i === 0 ? 0.25 : 0), pan: i === 0 ? 0.15 : -0.1, send: i === 0 ? 0.55 : 0.25 });
    }
    if (type) {
      // Two made sounds at once, because asked for both in one the model gives only one: the low hit, and the chime that opens above it.
      if (!this.tell('reveal', { t: at, send: 0.35 })) hit(ctx, this.soft, at);
      this.tell('bloom', { t: at + 0.04, pan: 0.08, send: 0.5 });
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
    if (!this.play(this.loud, 'blade', { t, send: 0.3 })) blade(ctx, this.loud, t);
    this.play(this.loud, 'tear', { t: t + 0.02, pan: 0.15 });           // the film giving way under it
    this.boom(t + hold);
    // The room after it: home, coming up under the brass.
    this.hush(t);
    this.chord('home', t + hold + 0.25, { level: 0.045, rise: 2.4 });
  }

  /** The card has turned to face them and their name is up. */
  named() {
    if (!this.live) return;
    const { ctx } = this, t = ctx.currentTime + 0.02;
    if (this.play(this.turn, 'named', { t, send: 0.4 })) return;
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
    // Made: the one tick, played higher as the number climbs (a fifth by the top) and a shade higher on the off-beat.
    if (this.play(this.cue, 'count', { t: t + 0.004, level: LVL.count * (0.6 + 0.4 * p), rate: 0.86 + 0.46 * p + (i % 2 ? 0.05 : 0), pan: i % 2 ? 0.18 : -0.18, send: 0.15 })) return;
    tick(this.ctx, this.cue, t + 0.004, i % 2 === 1, 0.3 + 0.2 * p, i, 1700 + 1700 * p + (i % 2 ? 240 : 0));
  }

  /** The number has landed. */
  land() {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    if (t - this.lastLand < 0.5) return;
    this.lastLand = t;
    // The note is the score's, so it always plays; the made thud goes under it.
    const under = this.play(this.cue, 'land', { t: t + 0.01, send: 0.2 });
    piano(this.ctx, this.cue, t + 0.01, (CHORDS[this.now] || CHORDS.home).land, under ? 0.11 : 0.13, 0.1);
  }

  /**
   * A control was used: 'tap' (any button), 'open' and 'close' (the menu), 'invite' (someone asks you into a
   * party), 'win' (the party's final). These have no synthesised voice: until they are made, the controls are silent.
   */
  ui(kind) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    if (kind === 'tap') { if (t - this.lastTap < 0.07) return; this.lastTap = t; }
    this.play(this.fx, kind, { t: t + 0.003, send: kind === 'invite' || kind === 'win' ? 0.35 : 0.08 });
  }

  /** The party: you called it (the two notes of a name, until its own sound is made), or you did not. */
  verdict(called) {
    if (!this.live) return;
    const t = this.ctx.currentTime + 0.02;
    if (!called) this.play(this.fx, 'wrong', { t });
    else if (!this.play(this.fx, 'right', { t, send: 0.3 })) this.named();
  }

  /** The ride: the train is between stops, or standing at one. Its rails are heard less while it stands. */
  ride(rolling) {
    rolling = !!rolling;
    if (rolling === this.rolling) return;
    this.rolling = rolling;
    if (this.live && this.where === 'journey') this.fade(this.rail, rolling ? 1 : 0.3, this.ctx.currentTime, rolling ? 0.5 : 0.9);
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
    // Made, the clock is a tick and its answer; with only one of the two in, it stays the synthesiser's.
    const made = !!this.kit && this.kit.has('tick') && this.kit.has('tock');
    while (k.next < now + 0.4) {
      const i = k.i++;
      // It comes up from nothing over the first bar.
      const up = Math.min(1, i / 8);
      if (made) this.play(this.tock, i % 2 ? 'tock' : 'tick', { t: k.next, level: (i % 2 ? LVL.tock : LVL.tick) * up, pan: i % 2 ? -0.18 : 0.18, send: 0.2 });
      else tick(this.ctx, this.tock, k.next, i % 2 === 1, (i % 2 === 0 ? 0.42 : 0.26) * up, i);
      k.next += BEAT / 2;
    }
  }
}
