// The sound of the app itself. It is on. Browsers will not let a page make a
// sound before someone has touched it, so it starts with the first tap or key
// of a visit; whatever that tap sets off (the cut, usually) is heard with it.
// Its one switch is at the foot of every menu (main.js `placed`); M does the same
// from the keys. On or off is remembered (`sound.on`, and `set` / `toggle`), and
// everything heard goes through this file, so off is silence everywhere.
//
// One palette, in D: felt (an upright piano played very quietly, a soft drum),
// wood (one small woodblock), metal (a vibraphone, struck and bowed) and air.
// What the story says is a file cut from a recording of one of those (src/sfx.js
// plays them; tools/sfx.py makes them; assets/sfx/SOURCES.md says what each is).
// What a hand does is answered by an instrument made on the spot in the same key
// and the same room (src/touch.js): every button, detent, door and footfall.
// The notes are D and A, so any of them sits over any chord the bed is on.
//
//   the bed    wind, a low D that never stops and one slow chord over it, held
//              on bowed bars. The chord changes with the chapter, so the bed
//              follows the story. A chapter that opens on a line of its own gets
//              a question first (a chord with no third) and its answer when the
//              figure arrives.
//   the piano  one note as a chapter arrives, one when a number lands. Nothing else,
//              but for the type, which gets its chord a note at a time.
//   the clock  the woodblock and its answer while the pack waits to be cut
//   the cut    a stroke of air as the blade lands, the drum as the pack lets go
//   counting   the woodblock each time a number climbs a step, rising from D to
//              the A above as it goes
//   the type   the one chapter in D major: a bow gathering through its opening
//              line, the soft drum, and the third arriving on the piano
//   chimes     the vibraphone, two notes at a time: A then D is a name, D then A
//              an invitation, the name's two higher and quicker is being right.
//              One A and its echo is a payment landing a long way off.
//   controls   the touch instrument (src/touch.js): small struck things, lighter the
//              more often they are heard. `touch(kind)` here, or `fx(kind)` from anywhere
//
// Everything here is a cue from somewhere else. This file knows nothing about
// the page; main.js tells it where the story is.
//
// A chapter says itself with its chord and one piano note. Three have a sound of
// their own because the picture is of that thing: cards being dealt (a real card),
// payments landing on the globe (one note and its echo), the type (the drum).
//
// `?sfx=0` in the address plays a visit on the synthesiser in score.js instead
// (what plays, too, if the files cannot be fetched). `?mute=1` is a visit with no
// sound at all, whatever is pressed: for a browser driven by a script.

import { rig, place, tick, piano, rise, blade, hit, hz, BEAT } from './score.js';
import { kit as files } from './sfx.js';
import { touch as strike, wind as airstream, KINDS } from './touch.js';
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
// The room's compressors add about ten decibels of their own to anything quiet, so the whole of it is turned
// down here. Measured with dev/sound-check.js.
const OUT = 0.55;
const TOCK = 0.9, TURN = 0.8;
// How loud each file is played: a gain, before its bus. The files are all made to one loudness (tools/sfx.py),
// so this table is the mix, and it is a ladder: the cut and the type at the top, once each; what a chapter says;
// a verdict; and at the bottom the things heard most, the clock and the controls. Measured with
// dev/sound-check.js against the levels the app has always had, not set by ear.
const LVL = {
  blade: 0.8, hit: 1.0, reveal: 0.6, rise: 0.5,
  named: 0.5, ping: 0.75, riffle: 0.4, whoosh: 0.38,
  right: 0.75, wrong: 0.28, win: 0.8, invite: 0.55,
  count: 0.45, tick: 0.24, tock: 0.18,
  tap: 0.2, open: 0.3, close: 0.2, page: 0.36,
  train: 0.4, wind: 0.42, pedal: 4,
};
// The same piano note and the same chord, asked of a file instead of an oscillator: what one level is in the other.
const KEYS = 5.8, PAD = 8.5;
// A control by another name: the views ask for a 'riffle' when a page of the ride's story goes over.
const UI = { riffle: 'page' };
// The touch instrument's bus (src/touch.js), and the air past a flyer's ears at full speed. Set by measuring
// (tools/sounds/measure.mjs) so that a tap is as loud as the woodblock it replaced, the menu as loud as its
// old breath, and nothing a hand does is louder than what the story says.
const HAND = 0.32, SKY = 0.4;
// What `ui` still plays from a file: the few things that are an occasion, not a touch.
const OCCASION = new Set(['invite', 'win', 'page', 'right', 'wrong']);
// A sound that follows from a touch (a panel opening behind a tap) is played under it, not beside it.
const FOLLOWS = new Set(['open', 'close', 'enter', 'leave', 'swipe', 'flip']);
// A run of rings or points climbs the scale; left alone this long, the next one starts again from the bottom.
const RUN = 4;

// The one that is playing the app. Anything can make a touch sound through it without being handed it.
let main = null;
/** Any view: the sound of a touch, by name (src/touch.js lists them). Nothing while the sound is off. */
export function fx(kind, o) { if (main) try { main.touch(kind, o); } catch { /* nor is this */ } }
/** The sound itself, for a view that was not handed it (whether it is on, and its switch). */
export function sound() { return main; }
// The mix, for the page that plays every sound on its own (dev/sounds.html).
export const LEVELS = { ...LVL, keys: KEYS, pad: PAD, out: OUT, hand: HAND };

export class Sound {
  /**
   * `ctx` lets a test hand in an OfflineAudioContext and measure what comes out
   * (dev/sound-check.js). `store: false` keeps it away from localStorage.
   */
  constructor({ ctx = null, store = true, kit } = {}) {
    this.ctx = ctx;
    this.fixed = !!ctx;
    this.store = store;
    // The files. A test hands in its own (already loaded) or none; `?sfx=0` is none.
    this.kit = kit !== undefined ? kit : this.fixed || /[?&]sfx=0\b/.test(location.search) ? null : files();
    this.mute = !this.fixed && /[?&]mute=1\b/.test(location.search);
    this.said = [];                   // the sounds a chapter set going, let go when it is
    this.rolling = false;             // the train is between stops
    this.lastTap = -1;
    this.struck = {};                 // when each kind of touch was last heard
    this.spoke = 0;                   // how many touches and controls have sounded (src/hands.js)
    this.lastHand = -9;               // and when the last one did
    this.runs = {};                   // a run of rings, of points: how far up the scale it is
    this.want = true;                 // on, unless M has muted it
    this.live = false;                // whether anything is sounding
    this.where = 'intro';
    this.at = null;                   // the chapter the story is on
    this.pads = [];
    this.bare = false;                // a chord was asked for before the pad's files were in
    this.clock = null;
    this.lastTick = -1; this.lastLand = -1; this.ticks = 0;
    this.late = null;
    this.pending = 0;                 // until when a chapter still has notes waiting
    this.cutDone = false;             // the pack is open: no more clock
    this.ducked = false;
    if (store) { try { this.want = localStorage.getItem(KEY) !== '0'; } catch { /* private mode: nothing kept */ } }
    if (this.mute) this.want = false;
    if (!this.fixed && !main) main = this;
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
      // After a call, Siri or an alarm an iPhone can leave the sound stopped ('interrupted'), and only a tap may start
      // it again: every later tap tries, at no cost while it is running.
      const revive = () => {
        const c = this.ctx;
        if (this.live && this.want && c && c.state !== 'running' && !document.hidden) c.resume().catch(() => {});
      };
      ['pointerup', 'touchend', 'keydown'].forEach((n) => window.addEventListener(n, revive, { capture: true, passive: true }));
    }
  }

  get on() { return this.want; }

  /** The files, when they are what plays. Null sends every cue to the synthesiser. */
  get made() { return this.kit && !this.kit.dead ? this.kit : null; }

  toggle() { return this.set(!this.want); }

  /** Turn the sound on or off. Turning it on only works from inside a tap or a key press. */
  set(on, { quiet = false } = {}) {
    if (this.mute) return false;                                // this visit makes no sound, and remembers nothing
    on = !!on;
    this.want = on;
    if (this.store) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* nothing kept */ } }
    if (on) {
      try { if (!this.A) this.build(); } catch (err) { console.warn('[slashed] no sound here.', err); this.want = false; return false; }
      if (this.kit && !this.fixed) this.kit.load();
      const { ctx } = this;
      if (ctx.resume && ctx.state !== 'running' && ctx.state !== 'closed' && !this.fixed) ctx.resume().catch(() => {});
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
        else if (!quiet) this.note(this.turn, t + 0.04, D5, 0.11, 0);       // the key is answered at once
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
    this.bed = this.bus(0);           // the wind, the pedal and the chords
    this.tock = this.bus(TOCK);       // the clock of the opening
    this.turn = this.bus(TURN);       // what a chapter says as it arrives
    this.cue = this.bus(0.8);         // counting
    this.loud = this.bus(0.68);       // the cut
    this.soft = this.bus(0.15);       // the synthesiser's hit, for the type
    this.air = this.bus(0.22);        // and its rise before it
    this.fx = this.bus(0.8);          // the party's verdicts, an invitation, a page of the ride
    this.hand = this.bus(HAND);       // everything a hand does (src/touch.js)
    this.sky = this.bus(0);           // the air, flying
    this.rail = this.bus(0);          // the train, on the ride

    // The pedal: a low D under everything. It breathes: a sixth of its level, every eleven seconds or so.
    const g = ctx.createGain(); g.gain.value = 0.105;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 430; lp.Q.value = 0.7;
    lp.connect(g); place(ctx, this.bed, g, 0, 0.12);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const depth = ctx.createGain(); depth.gain.value = 0.017;
    lfo.connect(depth); depth.connect(g.gain); lfo.start();
    if (this.kit) {
      // Played on the pad's own held D, two and one octaves down (`rooms`). If the files never come, the oscillators below.
      this.low = { out: lp };
      lp.frequency.value = 620;
      this.kit.onReady = () => this.rooms();
      this.rooms();
      const coming = this.kit.loading || (this.fixed ? null : this.kit.load());
      if (coming) coming.then(() => { if (this.kit.dead && !this.drone) this.hum(lp); });
    } else this.hum(lp);
  }

  /** The synthesiser's pedal. Unlike the loop's, it has nowhere to be at any given second, so it need not be tuned to one. */
  hum(into) {
    const { ctx } = this;
    this.drone = true;
    into.frequency.value = 430;
    [['sine', hz(D1), 0.36], ['sine', hz(D2), 0.42], ['sawtooth', hz(D2) + 0.21, 0.24], ['sawtooth', hz(D3) - 0.29, 0.17]].forEach(([type, f, lvl]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = lvl;
      o.connect(og); og.connect(into); o.start();
    });
  }

  /**
   * The things that never stop, started as their files arrive: wind over the dunes and the pedal, which live in
   * the bed and so come and go with it (none in the overview), and the train's rails, which have a bus of their
   * own (`apply`, `ride`). The wind is one file played twice, half a turn apart, one to each side.
   */
  rooms() {
    const { ctx } = this, k = this.made;
    if (!k || !this.A) return;
    k.loop(ctx, this.bed, 'wind', LVL.wind, 0.6, { pan: -0.6, key: 'wind' });
    k.loop(ctx, this.bed, 'wind', LVL.wind, 0.6, { pan: 0.6, turn: 0.5, key: 'wind, again' });
    k.loop(ctx, this.rail, 'train', LVL.train);
    k.loop(ctx, this.low, 'pad-d4', LVL.pedal, 1.5, { rate: 0.25, key: 'pedal' });
    k.loop(ctx, this.low, 'pad-d4', LVL.pedal * 0.45, 1.5, { rate: 0.5, turn: 0.37, key: 'pedal, above' });
    // A chord asked for before the pad had arrived is given now.
    if (this.bare && this.live && k.has('pad-d4') && k.has('pad-a4')) {
      const { name, o } = this.bare;
      this.bare = false;
      this.chord(name, ctx.currentTime + 0.05, { ...o, rise: 2 });
    }
  }

  /** A cue: its file where there are files, and the synthesiser's voice for it (if it has one) where there are none. */
  play(bus, id, o = {}, voice = null) {
    if (!this.live) return null;
    const k = this.made;
    if (k) return k.play(this.ctx, bus, id, { level: LVL[id], ...o });
    if (voice) voice();
    return null;
  }

  /** The same, for a sound that belongs to a chapter: it is let go when the chapter is. */
  tell(id, o, voice) {
    const v = this.play(this.turn, id, o, voice);
    if (v) this.said.push(v);
    return v;
  }

  /** One note of the piano. */
  note(bus, t, m, level, pan = 0.1) {
    const k = this.made;
    if (k) k.note(this.ctx, bus, m, { t, level: level * KEYS, pan, send: 0.4, echo: 0.5 });
    else piano(this.ctx, bus, t, m, level, pan);
  }

  /** The pack lets go. */
  boom(t) {
    this.play(this.loud, 'hit', { t, send: 0.15 }, () => hit(this.ctx, this.loud, t));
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

  /**
   * One chord of the pad, coming up slowly from nothing at `t`: four held notes of the bowed bars, spread left
   * to right (on the synthesiser, two saws a note, a few cents apart).
   */
  chord(name, t, { level = 0.05, bright = 1150, rise: up = 1.2 } = {}) {
    const { ctx } = this, k = this.made;
    if (name !== 'ask') this.now = name;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.setTargetAtTime(1, t, up / 3);
    const pad = { name, g, oscs: [], voices: [] };
    if (k) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
      lp.frequency.setValueAtTime(bright * 1.4, ctx.currentTime);
      lp.frequency.setTargetAtTime(bright * 2.4, t, 1.4);                 // it opens as it arrives
      lp.connect(g);
      CHORDS[name].notes.forEach((m, i) => {
        const v = k.hold(ctx, lp, m, { t, level: level * PAD * (i === 0 ? 0.8 : 1), rise: 0.03, pan: PAN[i % PAN.length] });
        if (v) pad.voices.push(v);
      });
      if (!pad.voices.length && name !== 'ask') this.bare = { name, o: { level, bright } };
    } else {
      CHORDS[name].notes.forEach((m, i) => {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
        lp.frequency.setValueAtTime(bright * 0.6, ctx.currentTime);
        lp.frequency.setTargetAtTime(bright, t, 1.4);
        for (const det of [-8, 7]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
          o.connect(lp); o.start(t); pad.oscs.push(o);
        }
        const ng = ctx.createGain(); ng.gain.value = level * (i === 0 ? 0.8 : 1);
        lp.connect(ng);
        if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = PAN[i % PAN.length]; ng.connect(p); p.connect(g); } else ng.connect(g);
      });
    }
    place(ctx, this.bed, g, 0, 0.45);
    this.pads.push(pad);
    return pad;
  }

  /** Let a chord go from `t`, over about three times `fall` seconds. */
  release(pad, t, fall = 0.55) {
    pad.g.gain.cancelScheduledValues(t);
    pad.g.gain.setTargetAtTime(0, t, fall);
    for (const o of pad.oscs) { try { o.stop(t + fall * 7); } catch { /* already gone */ } }
    for (const v of pad.voices) { try { v.src.stop(t + fall * 7); } catch { /* already gone */ } }
    pad.gone = t;
  }

  /** Every chord sounding or waiting, let go. Anything a chapter had still to say is dropped. */
  hush(t, fall = 0.55) {
    for (const p of this.pads) this.release(p, t, fall);
    this.pads = [];
    this.bare = false;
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
    const own = !quiet && !waking;                              // the chapter's own sounds are due
    // One chapter gives way to the next.
    if (own && this.where === 'story' && id !== 'index') this.tell('whoosh', { t, send: 0.3 });
    if (lead > 0.6) {
      const ask = this.chord('ask', t, { level: 0.04, bright: 850, rise: 0.9 });
      this.release(ask, t + lead - 0.3, 0.3);
      // The type's opening line is a breath in: it stops dead where the figure arrives.
      if (type) this.tell('rise', { endAt: t + lead - 0.05, send: 0.4 }, () => rise(ctx, this.air, t + Math.max(0.2, lead - 1.9), t + lead - 0.05));
      at = t + lead;
      this.pending = at + 1.2;
    }
    this.chord(name, at, type ? { level: 0.055, bright: 1600, rise: 0.6 } : {});
    if (own) {
      if (id === 'issued') this.tell('riffle', { t: at + 0.2, pan: -0.1, send: 0.2 });                       // the stack builds
      else if (id === 'map') {                                                                               // a payment lands, and another, further off
        this.tell('ping', { t: at + 0.5, pan: -0.25, send: 0.5 });
        this.tell('ping', { t: at + 2.1, level: LVL.ping * 0.5, pan: 0.3, send: 0.6 });
      }
    }
    if (type) {
      // The soft drum, and the chord said on the piano from the bottom up: the third is the one note in the app that is major.
      this.tell('reveal', { t: at, send: 0.35 }, () => hit(ctx, this.soft, at));
      this.note(this.turn, at + 0.02, D5, 0.13, -0.1);
      this.note(this.turn, at + BEAT * 0.75, Fs5, 0.13, 0.12);
      this.note(this.turn, at + BEAT * 1.5, A5, 0.12, 0.2);
    } else if (C.say && !quiet) {
      this.note(this.turn, at + 0.02, C.say, i === 0 || id === 'index' ? 0.1 : 0.13, i % 2 ? 0.12 : -0.1);
    }
  }

  /** The pack has been cut: the blade now, the hit once the held instant is over. */
  cut(hold = 0.11) {
    this.cutDone = true;
    if (!this.live) { if (this.want) this.late = performance.now(); return; }
    const { ctx } = this, t = ctx.currentTime + 0.005;
    this.setClock(false);
    this.fade(this.tock, 0, t, 0.008);
    this.play(this.loud, 'blade', { t, send: 0.3 }, () => blade(ctx, this.loud, t));
    this.boom(t + hold);
    // The room after it: home, coming up under the drum.
    this.hush(t);
    this.chord('home', t + hold + 0.25, { level: 0.045, rise: 2.4 });
  }

  /** The card has turned to face them and their name is up. */
  named() {
    if (!this.live) return;
    const { ctx } = this, t = ctx.currentTime + 0.02;
    this.play(this.turn, 'named', { t, send: 0.4 }, () => {
      piano(ctx, this.turn, t, A4, 0.12, -0.1);
      piano(ctx, this.turn, t + BEAT, D5, 0.1, 0.14);
    });
  }

  /** A number being counted has climbed a step. `p` is how far it has come, 0 to 1. */
  step(p = 0) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    if (t - this.lastTick < 0.052) return;                    // a clock, not a buzz
    this.lastTick = t;
    const i = this.ticks++;
    // The one woodblock, played higher as the number climbs: it starts on D and is on the A above by the top.
    this.play(this.cue, 'count', { t: t + 0.004, level: LVL.count * (0.6 + 0.4 * p), rate: Math.pow(1.5, Math.max(0, Math.min(1, p))), pan: i % 2 ? 0.18 : -0.18, send: 0.15 },
      () => tick(this.ctx, this.cue, t + 0.004, i % 2 === 1, 0.3 + 0.2 * p, i, 1700 + 1700 * p + (i % 2 ? 240 : 0)));
  }

  /** The number has landed: one piano note of the chord it is in. */
  land() {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    if (t - this.lastLand < 0.5) return;
    this.lastLand = t;
    this.note(this.cue, t + 0.01, (CHORDS[this.now] || CHORDS.home).land, 0.13, 0.1);
  }

  /**
   * A control was used. Nearly all of them are the touch instrument's (`touch`, below). A few are an occasion and
   * keep their recording: 'riffle' (a page of the ride's story goes over), 'invite' (someone asks you into a
   * party), 'win' (a final). Without the files those few fall back on the instrument too.
   */
  ui(kind, o) {
    if (!this.live) return;
    const id = UI[kind] || kind;
    if (!OCCASION.has(id)) return this.touch(kind, o);
    const t = this.ctx.currentTime;
    if (t - (this.struck[id] ?? -9) < 0.4) return;                 // asked for twice by two parts of the page: once
    this.struck[id] = t;
    this.spoke++;
    if (this.made) this.play(this.fx, id, { t: t + 0.003, send: id === 'invite' || id === 'win' ? 0.35 : 0.08 });
    else strike(this.ctx, this.hand, t + 0.003, { invite: 'get', win: 'saved', page: 'flip', right: 'coin', wrong: 'no' }[id], {}, 1);
  }

  /**
   * Something was touched, or something small happened: `kind` is one of the touch instrument's (src/touch.js,
   * `KINDS`). `o.p` is a position along something (0 to 1), `o.force` how hard, `o.pan` where, `o.dir` which
   * way, `o.n` how far into a run (a run of rings or points counts itself if it is not given), `o.level` a
   * gain. The same thing again at once is dropped; again very soon, it is quieter, as a key is when typed fast.
   */
  touch(kind, o = {}) {
    if (!this.live) return;
    const K = KINDS[kind];
    if (!K) return;
    const t = this.ctx.currentTime;
    const since = t - (this.struck[kind] ?? -9);
    if (since < K.gap) return;
    if (kind === 'join' && t - (this.struck.invite ?? -9) < 1.2) return;   // the invitation has just said so
    this.struck[kind] = t;
    let level = (o.level ?? 1) * (since < 0.13 ? 0.62 : since < 0.3 ? 0.82 : 1);
    if (FOLLOWS.has(kind) && t - this.lastHand < 0.26) level *= 0.7;
    if ((kind === 'ring' || kind === 'coin') && o.n == null) {
      const r = this.runs[kind];
      const n = r && t - r.at < RUN ? r.n + 1 : 0;
      this.runs[kind] = { n, at: t };
      o = { ...o, n };
    }
    this.spoke++;
    this.lastHand = t;
    try { strike(this.ctx, this.hand, t + 0.003, kind, o, level); } catch { /* a sound is never worth a frame, or a press */ }
  }

  /**
   * Flying: how fast, 0 (standing in the air, or not flying at all) to 1. The air is heard past the ears, more
   * of it and higher the faster it goes. Nothing is made until the first time anyone flies.
   */
  fly(speed) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    const s = speed > 0 ? Math.min(1, speed) : 0;
    if (!this.stream) {
      if (!s) return;
      this.stream = airstream(this.ctx, this.sky);
      this.fade(this.sky, SKY, t, 0.2);
    }
    if (s && t - (this.flownAt ?? -9) < 0.12) return;            // told every frame: it listens eight times a second
    this.flownAt = s ? t : -9;
    this.stream.set(s, t);
  }

  /** The party: you called it (on the synthesiser, the two notes of a name), or you did not. */
  verdict(called) {
    if (!this.live) return;
    const t = this.ctx.currentTime + 0.02;
    if (!called) this.play(this.fx, 'wrong', { t, send: 0.1 });
    else this.play(this.fx, 'right', { t, send: 0.3 }, () => this.named());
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
    while (k.next < now + 0.4) {
      const i = k.i++, at = k.next;
      // It comes up from nothing over the first bar. The block on A, and its answer a fifth lower.
      const up = Math.min(1, i / 8);
      if (up > 0) this.play(this.tock, i % 2 ? 'tock' : 'tick', { t: at, level: (i % 2 ? LVL.tock : LVL.tick) * up, pan: i % 2 ? -0.18 : 0.18, send: 0.2 },
        () => tick(this.ctx, this.tock, at, i % 2 === 1, (i % 2 === 0 ? 0.42 : 0.26) * up, i));
      k.next += BEAT / 2;
    }
  }
}
