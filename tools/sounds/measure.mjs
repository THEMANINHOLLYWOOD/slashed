// Wrapped: how loud every touch sound is, next to the recordings it sits beside.   node tools/sounds/measure.mjs
//
// Each kind of touch (src/touch.js) is played dry into the stand-in (webaudio.mjs) and read: its peak, the rms of
// its loudest 50 ms, its length, and the largest step between two samples (a click that should not be there).
// The recordings are decoded with ffmpeg and read the same way, at the level the app plays them. The touch
// sounds' levels were set from these numbers so that a tap is as loud as the woodblock it replaced and the
// ladder (tick, tap, pick, go) climbs. It throws if any kind fails to run or puts out something that is not a number.
import { Ctx, meter, SR } from './webaudio.mjs';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { KINDS, touch, wind } = await import(new URL('../../slashed/src/touch.js', import.meta.url));
const dir = fileURLToPath(new URL('../../slashed/assets/sfx/', import.meta.url));
const LVL = { tap: 0.2, open: 0.3, close: 0.2, count: 0.45, tick: 0.24, invite: 0.55, win: 0.8, page: 0.36, right: 0.75, wrong: 0.28, named: 0.5 };
const ext = { tap: 'wav', count: 'wav', tick: 'wav' };
console.log('--- the recordings, as the app plays them (file x its level x the bus, 0.8)');
for (const id of Object.keys(LVL)) {
  const raw = execSync(`ffmpeg -v error -i ${dir}${id}.${ext[id] || 'm4a'} -ac 1 -ar 48000 -f f32le -`, { maxBuffer: 1 << 28 });
  const b = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).map((x) => x * LVL[id] * 0.8);
  console.log(('old ' + id).padEnd(12), JSON.stringify(meter(b)));
}
console.log('--- the touch instrument, dry, at its bus level (src/sound.js HAND; another as the first argument)');
const HAND = +(process.argv[2] || 0.32);
for (const k of Object.keys(KINDS)) {
  const rows = [];
  for (const o of k === 'land' || k === 'bounce' ? [{ force: 0.1 }, { force: 1 }] : k === 'ring' || k === 'coin' ? [{ n: 0 }, { n: 8 }] : k === 'tick' ? [{ p: 0 }, { p: 1 }] : k === 'swipe' ? [{ dir: 1 }, { dir: -1 }] : [{}]) {
    const ctx = new Ctx(1.6), out = ctx.sink(), send = ctx.sink(), echo = ctx.sink();
    const A = { out, send, echo, noise: ctx.noise() };
    touch(ctx, A, 0.05, k, o, 1);
    const dry = out.render(ctx.n).map((x) => x * HAND), wet = send.render(ctx.n);
    for (const x of dry) if (!Number.isFinite(x)) throw new Error(k + ': not a number in the output');
    const m = meter(dry); m.send = meter(wet).rms50; m.nodes = ctx.nodes.length;
    rows.push(JSON.stringify(m) + (Object.keys(o).length ? ' ' + JSON.stringify(o) : ''));
  }
  for (const r of rows) console.log(k.padEnd(12), r);
}
{ const ctx = new Ctx(4), out = ctx.sink(), send = ctx.sink(); const A = { out, send, echo: ctx.sink(), noise: ctx.noise() };
  const w = wind(ctx, A); for (let t = 0.1; t < 3; t += 0.12) w.set(1, t); const b = out.render(ctx.n).map((x) => x * 0.4); console.log('the air, flat out, at its bus level (0.4)', JSON.stringify(meter(b, SR * 2, SR * 3)), 'and a second after it is last told', JSON.stringify(meter(b, SR * 3.9, SR * 4))); }
