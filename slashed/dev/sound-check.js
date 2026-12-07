// Measuring the app's own sound (src/sound.js) without listening to it.
// It plays a short visit through an OfflineAudioContext and reports how loud
// each part came out. In the console, on any page of the app:
//
//   const k = await import('/dev/sound-check.js?v=' + Date.now());
//   await k.check();          // a table of levels, part by part
//   k.wav();                  // the same visit as a WAV Blob (after check)
//
// The visit: sound on at the pack (pedal and clock), the cut at 4 s, the name
// at 6.1 s, the reel from 10 s (a count-up, a chapter with an opening line, the
// type), then out to the overview at 34 s, where it should fall silent.

import { Sound } from '/src/sound.js';
import { toWav } from '/src/score.js';

const outExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
let last = null;

// `made: true` plays the same visit with the made-to-order sounds that have been rendered (assets/sfx), so the
// two can be compared part by part: check() and then check({ made: true }).
export async function check({ sampleRate = 48000, seconds = 38, made = false } = {}) {
  const ctx = new OfflineAudioContext(2, sampleRate * seconds, sampleRate);
  let kit = null;
  if (made) { kit = new (await import('/src/sfx.js')).Samples(); await kit.load(); }
  const s = new Sound({ ctx, store: false, kit });
  const at = (t, fn) => ctx.suspend(t).then(() => { fn(); ctx.resume(); });
  const plan = [];
  const on = (t, fn) => plan.push([t, fn]);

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

  // Two things at the same instant would ask to suspend twice at one time: run them together instead.
  const byTime = new Map();
  for (const [t, fn] of plan) {
    const q = Math.round(t * sampleRate / 128) * 128 / sampleRate;
    if (!byTime.has(q)) byTime.set(q, []);
    byTime.get(q).push(fn);
  }
  for (const [t, fns] of byTime) at(t, () => fns.forEach((fn) => fn()));

  s.set(true);
  const buf = (last = await ctx.startRendering());

  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -Infinity);
  const part = (a, b) => {
    let sum = 0, peak = 0, jump = 0;
    const i0 = Math.round(a * sampleRate), i1 = Math.round(b * sampleRate);
    for (let i = i0; i < i1; i++) {
      const m = (L[i] + R[i]) / 2;
      sum += m * m;
      const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (p > peak) peak = p;
      if (i > i0) { const j = Math.abs(L[i] - L[i - 1]); if (j > jump) jump = j; }
    }
    return { rms: db(Math.sqrt(sum / (i1 - i0))), peak: db(peak), jump: +jump.toFixed(4) };
  };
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

/** The visit `check()` last rendered, as a WAV file. */
export function wav() {
  if (!last) throw new Error('run check() first');
  return toWav(last);
}
