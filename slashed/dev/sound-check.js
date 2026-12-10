// Measuring the app's own sound (src/sound.js) without listening to it.
// It plays a short visit through an OfflineAudioContext and reports how loud
// each part came out. In the console, on any page of the app:
//
//   const k = await import('/dev/sound-check.js?v=' + Date.now());
//   await k.check();                 // a table of levels, part by part, played on the files
//   await k.check({ made: false });  // the same visit on the synthesiser (what `?sfx=0` plays)
//   await k.cues();                  // every cue on its own: does it resolve to a file, and how loud is it in the mix
//   k.wav();                         // the visit check() last rendered, as a WAV Blob
//
// The visit: sound on at the pack (pedal and clock), the cut at 4 s, the name
// at 6.1 s, the reel from 10 s (a count-up, a chapter with an opening line, the
// type), then out to the overview at 34 s, where it should fall silent.
//
// Each part is given as rms, peak, and `phone`: its rms above 150 Hz, which is about all a phone's speaker plays.
// Nothing here makes a sound: it all renders offline.

import { toWav } from '/src/score.js';

const outExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -Infinity);
let last = null;

/** `from` is where the sound's modules are: another build of them can be measured the same way. */
async function rigged({ sampleRate, seconds, made, from }) {
  const { Sound } = await import(from + '/sound.js');
  const ctx = new OfflineAudioContext(2, sampleRate * seconds, sampleRate);
  let kit = null;
  if (made) { kit = new (await import(from + '/sfx.js')).Samples(); await kit.load(); }
  const s = new Sound({ ctx, store: false, kit });
  const plan = [];
  const on = (t, fn) => plan.push([t, fn]);
  const run = async () => {
    // Two things at the same instant would ask to suspend twice at one time: run them together instead.
    const byTime = new Map();
    for (const [t, fn] of plan) {
      const q = Math.round(t * sampleRate / 128) * 128 / sampleRate;
      if (!byTime.has(q)) byTime.set(q, []);
      byTime.get(q).push(fn);
    }
    for (const [t, fns] of byTime) ctx.suspend(t).then(() => { fns.forEach((fn) => fn()); ctx.resume(); });
    s.set(true);
    return ctx.startRendering();
  };
  return { s, kit, on, run };
}

/** rms, peak and the rms above 150 Hz of a stretch of a rendered buffer. */
function meter(buf) {
  const L = buf.getChannelData(0), R = buf.getChannelData(1), sr = buf.sampleRate;
  // Above 150 Hz: two one-pole high-passes, one after the other.
  const hi = new Float32Array(L.length);
  { const a = Math.exp(-2 * Math.PI * 150 / sr); let l1 = 0, l2 = 0;
    for (let i = 0; i < L.length; i++) { const m = (L[i] + R[i]) / 2; l1 = a * l1 + (1 - a) * m; const h = m - l1; l2 = a * l2 + (1 - a) * h; hi[i] = h - l2; } }
  const part = (a, b) => {
    let sum = 0, peak = 0, jump = 0, ph = 0;
    const i0 = Math.round(a * sr), i1 = Math.min(L.length, Math.round(b * sr));
    for (let i = i0; i < i1; i++) {
      const m = (L[i] + R[i]) / 2;
      sum += m * m; ph += hi[i] * hi[i];
      const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (p > peak) peak = p;
      if (i > i0) { const j = Math.abs(L[i] - L[i - 1]); if (j > jump) jump = j; }
    }
    return { rms: db(Math.sqrt(sum / (i1 - i0))), peak: db(peak), phone: db(Math.sqrt(ph / (i1 - i0))), jump: +jump.toFixed(4) };
  };
  return { L, R, part };
}

export async function check({ sampleRate = 48000, seconds = 38, made = true, from = '/src' } = {}) {
  const { s, on, run } = await rigged({ sampleRate, seconds, made, from });

  // The clock is pumped by hand here: an offline context has no timers to wait on.
  for (let t = 0.25; t < seconds; t += 0.25) on(t, () => s.pump());
  on(4, () => s.cut(0.11));
  on(6.17, () => s.named());
  on(10, () => { s.scene('story'); s.chapter({ i: 0, id: 'volume', lead: 0 }); });
  // A two-second count-up starting 0.45 s in, stepped at sixty frames a second like the page does it.
  { let k = 0; const steps = 18;
    for (let f = 0; f <= 120; f++) on(10.45 + f / 60, () => {
      const p = outExpo(f / 120), n = Math.floor(p * steps);
      if (n > k) { k = n; if (p < 1) s.step(p); }
      if (f === 120) s.land();
    }); }
  on(16, () => s.chapter({ i: 1, id: 'day', lead: 2.5 }));
  on(22, () => s.chapter({ i: 2, id: 'cards', lead: 0 }));
  on(25, () => s.chapter({ i: 9, id: 'standing', lead: 2.5 }));
  on(34, () => s.scene('hub'));

  const buf = (last = await run());
  const { L, R, part } = meter(buf);
  // The same, above about 1.5 kHz only: where the ticks live, and where a phone's speaker does its work.
  const hp = new Float32Array(L.length);
  { const a = Math.exp(-2 * Math.PI * 1500 / sampleRate); let lp = 0;
    for (let i = 0; i < L.length; i++) { const m = (L[i] + R[i]) / 2; lp = a * lp + (1 - a) * m; hp[i] = m - lp; } }
  const top = (a, b) => { let pk = 0; for (let i = Math.round(a * sampleRate); i < Math.round(b * sampleRate); i++) { const m = Math.abs(hp[i]); if (m > pk) pk = m; } return db(pk); };
  const ticks = [];
  for (let t = 10.4; t < 12.6; t += 0.05) ticks.push(top(t, t + 0.05));
  return {
    'top of the bed alone, peak (14–16)': top(14, 16),
    'top while counting, peak per 50 ms (10.4–12.6)': ticks.join(' '),
    'top of the clock, peak (1.5–4)': top(1.5, 4),
    'switching on (0–0.5)': part(0, 0.5),
    'pack: pedal and clock (1.5–4)': part(1.5, 4),
    'the cut (4–5)': part(4, 5),
    'after the cut (5–6)': part(5, 6),
    'the name (6.1–8)': part(6.1, 8),
    'reel, chapter 1 arriving (10–10.45)': part(10, 10.45),
    'counting (10.45–11.6)': part(10.45, 11.6),
    'the count lands (12.4–13.4)': part(12.4, 13.4),
    'bed alone (14–16)': part(14, 16),
    'a question (16.5–18.4)': part(16.5, 18.4),
    'its answer (18.5–20.5)': part(18.5, 20.5),
    'next chapter (22–24)': part(22, 24),
    'before the type (25.5–27.5)': part(25.5, 27.5),
    'the type (27.5–29.5)': part(27.5, 29.5),
    'type, held (31–33.5)': part(31, 33.5),
    'overview, a second on (35–36)': part(35, 36),
    'overview, later (37–38)': part(37, 38),
    whole: part(0, seconds),
  };
}

// Every cue the views can call, in the order a visit hears them, each given three seconds to itself in the part
// of the app it belongs to. `file` is the file it resolved to (or 'synth', or 'silent').
const CUES = [
  ['the clock (tick, tock)', 'intro', () => {}, ['tick', 'tock']],
  ['cut', 'intro', (s) => s.cut(0.11), ['blade', 'hit']],
  ['named', 'intro', (s) => s.named(), ['named']],
  ['chapter (a piano note; a whoosh in the reel)', 'story', (s) => s.chapter({ i: 1, id: 'day' }), ['whoosh', 'piano-a4']],
  ['step (start of a count)', 'story', (s) => s.step(0), ['count']],
  ['step (top of a count)', 'story', (s) => s.step(1), ['count']],
  ['land', 'story', (s) => s.land(), ['piano-d5']],
  ['chapter issued (cards dealt)', 'story', (s) => s.chapter({ i: 2, id: 'issued' }), ['riffle']],
  ['chapter map (payments land)', 'story', (s) => s.chapter({ i: 3, id: 'map' }), ['ping']],
  ['chapter standing (the type)', 'story', (s) => s.chapter({ i: 9, id: 'standing', lead: 2.2 }), ['rise', 'reveal', 'piano-f5', 'piano-a5']],
  // (What a hand does is no file: the touch instrument, src/touch.js, makes it on the spot. Three of its 35 here;
  // tools/sounds/measure.mjs reads every one.)
  ["ui('tap') (the touch instrument)", 'hub', (s) => s.ui('tap'), []],
  ["ui('open') (the touch instrument)", 'hub', (s) => s.ui('open'), []],
  ["touch('go') (the touch instrument)", 'hub', (s) => s.touch('go'), []],
  ["ui('invite')", 'hub', (s) => s.ui('invite'), ['invite']],
  ['verdict(true)', 'party', (s) => s.verdict(true), ['right']],
  ['verdict(false)', 'party', (s) => s.verdict(false), ['wrong']],
  ["ui('win')", 'party', (s) => s.ui('win'), ['win']],
  ["ui('riffle') (a page of the ride)", 'journey', (s) => s.ui('riffle'), ['page']],
  ['ride(true) (the rails)', 'journey', (s) => s.ride(true), ['train']],
];

/**
 * Every cue on its own. For each: the files it should play and whether they are in, and its level in the mix
 * over the two seconds after it (over the bed of its part of the app, which is given first as `bed`).
 */
export async function cues({ sampleRate = 48000, made = true, from = '/src' } = {}) {
  const gap = 4, seconds = CUES.length * gap + 6;
  const { s, kit, on, run } = await rigged({ sampleRate, seconds, made, from });
  for (let t = 0.25; t < seconds; t += 0.25) on(t, () => s.pump());        // the clock, by hand: there are no timers offline
  CUES.forEach(([, where, fn], k) => {
    const t = 3 + k * gap;
    on(t - 2.5, () => { if (s.where !== where) s.scene(where); });
    on(t, () => fn(s));
  });
  const buf = (last = await run());
  const { part } = meter(buf);
  const rows = {};
  CUES.forEach(([name, where, , ids], k) => {
    const t = 3 + k * gap, bed = part(t - 1, t - 0.05), it = part(t, t + 2);
    const loud = (() => { let best = -Infinity; for (let a = t; a < t + 2; a += 0.025) best = Math.max(best, part(a, a + 0.05).phone); return best; })();
    rows[name] = {
      where, files: made ? ids.map((id) => `${id}${kit.has(id) ? '' : ' MISSING'}`).join(' ') : 'synth',
      bed: bed.phone, rms: it.rms, peak: it.peak, phone: it.phone, loudest50ms: loud,
    };
  });
  rows.files = made ? { have: [...kit.got.keys()].join(' '), missing: Object.keys(kit.all).filter((id) => !kit.has(id)).join(' ') || 'none' } : 'none asked for';
  return rows;
}

/** The visit `check()` or `cues()` last rendered, as a WAV file. */
export function wav() {
  if (!last) throw new Error('run check() first');
  return toWav(last);
}
