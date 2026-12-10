// Wrapped: the sound's rules, checked without a browser.   node tools/sounds/check.mjs
//
// The sound's own rules (what is dropped, what is quieter, what a run does, the air dying away) and the page's
// listener (what each kind of control is heard as), run in plain Node against a stand-in for Web Audio.
import { Ctx, meter, SR } from './webaudio.mjs';
const src = new URL('../../slashed/src/', import.meta.url).href;
globalThis.location = { search: '' };
const handlers = {};
globalThis.document = { addEventListener: (n, f) => { handlers[n] = f; }, hidden: false };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const { Sound, fx } = await import(src + 'sound.js');
const { KINDS } = await import(src + 'touch.js');
const { wireHands } = await import(src + 'hands.js');
let bad = 0;
const ok = (what, cond) => { if (!cond) { bad++; console.log('FAIL', what); } else console.log('ok  ', what); };

const ctx = new Ctx(6);
const sink = ctx.sink(), wet = ctx.sink();
const A = { out: sink, send: wet, echo: ctx.sink(), noise: ctx.noise() };
const s = Object.create(Sound.prototype);
Object.assign(s, { ctx, A, live: true, struck: {}, runs: {}, spoke: 0, lastHand: -9, kit: null });
s.hand = s.bus(0.32); s.sky = s.bus(0);
const played = [];
const real = Sound.prototype.touch;
const count = () => ctx.nodes.length;

// every kind plays through the engine without an error
for (const k of Object.keys(KINDS)) { ctx.currentTime += 2; const n = count(); s.touch(k); if (count() === n) { bad++; console.log('FAIL silent kind', k); } }
ok('all ' + Object.keys(KINDS).length + ' kinds make sound through the engine', true);
// an unknown kind is nothing, not an error
ctx.currentTime += 2; { const n = count(), sp = s.spoke; s.touch('nonsense'); ok('unknown kind: silent, no error', count() === n && s.spoke === sp); }
// the same thing twice at once: once
ctx.currentTime += 2; { const sp = s.spoke; s.touch('tap'); s.touch('tap'); ok('same kind twice in one instant plays once', s.spoke === sp + 1); }
// ui() routes touch kinds to the instrument, and an occasion without files falls back to it
ctx.currentTime += 2; { const sp = s.spoke, n = count(); s.ui('tap'); ok('ui(tap) goes to the instrument', s.spoke === sp + 1 && count() > n); }
ctx.currentTime += 2; { const sp = s.spoke, n = count(); s.ui('invite'); s.ui('invite'); ok('ui(invite) twice plays once, with no files still sounds', s.spoke === sp + 1 && count() > n); }
{ const n = count(); ctx.currentTime += 0.3; s.touch('join'); ok('join right after an invitation is left out', count() === n); }
ctx.currentTime += 3; { const n = count(); s.touch('join'); ok('join later is heard', count() > n); }
// a run of rings counts itself, and starts again after a rest
ctx.currentTime += 5; s.touch('ring'); ctx.currentTime += 0.5; s.touch('ring'); ctx.currentTime += 0.5; s.touch('ring');
ok('a run of rings counts 0,1,2', s.runs.ring.n === 2);
ctx.currentTime += 6; s.touch('ring'); ok('and starts again after a rest', s.runs.ring.n === 0);
// fx() with no live sound is nothing
{ let threw = false; try { fx('tap'); } catch { threw = true; } ok('fx() before the sound exists does nothing', !threw); }

// the air: comes up while it is told, dies away by itself when it is not
{
  const c2 = new Ctx(5), out = c2.sink(), w2 = c2.sink();
  const s2 = Object.create(Sound.prototype);
  Object.assign(s2, { ctx: c2, A: { out, send: w2, echo: c2.sink(), noise: c2.noise() }, live: true, struck: {}, runs: {}, spoke: 0, lastHand: -9 });
  s2.sky = s2.bus(0);
  for (let t = 0; t < 1.5; t += 1 / 60) { c2.currentTime = t; s2.fly(0.7); }       // told every frame for a second and a half, then nothing
  const b = out.render(c2.n);
  for (const x of b) if (!Number.isFinite(x)) throw new Error('air: not a number');
  const up = meter(b, SR * 1.0, SR * 1.5).energy, gone = meter(b, SR * 4.0, SR * 5).energy;
  console.log('     air while flying', up, 'dB; three seconds after the last word', gone, 'dB');
  ok('the air is heard while flying', up > -60);
  ok('and dies away by itself once nothing says it is flying', gone < up - 30);
  ok('told every frame, it listened about eight times a second', c2.nodes.length < 40);
}

// the page's listener
const fake = (o = {}) => ({
  dataset: o.dataset || {}, className: o.cls || '', textContent: o.text || '', checked: !!o.checked, attrs: { ...(o.attrs || {}) }, tag: o.tag || 'button', type: o.type || '',
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }, hasAttribute(n) { return n in this.attrs; },
  matches(sel) { return sel.split(',').map((x) => x.trim()).some((q) => q === this.tag || q === `input[type="${this.type}"]` && this.tag === 'input' || q === 'input, select, textarea' && false); },
  closest(sel) { return sel === '.slash-btn' ? (this.className.includes('slash-btn') ? this : null) : this; },
  querySelector() { return null; },
});
const heard = [];
const stub = { spoke: 0, touch(k, o) { heard.push(k); this.spoke++; } };
wireHands(stub);
const press = async (el, during) => { heard.length = 0; handlers.click({ target: el }); if (during) during(); await new Promise((r) => setTimeout(r, 5)); return heard.join(','); };
ok('a plain button is a tap', await press(fake({ text: 'Details' })) === 'tap');
ok('Back is back', await press(fake({ text: 'Back' })) === 'back');
ok('a close class is back', await press(fake({ cls: 'sheet-close', attrs: { 'aria-label': 'Close' } })) === 'back');
ok('Next is go', await press(fake({ text: 'Next' })) === 'go');
ok('Send is send', await press(fake({ text: 'Send' })) === 'send');
ok('a tab is a pick', await press(fake({ attrs: { role: 'tab' }, text: 'Month' })) === 'pick');
ok('a disabled control says no', await press(fake({ attrs: { 'aria-disabled': 'true' }, text: 'Week' })) === 'no');
ok('data-sfx names its own', await press(fake({ dataset: { sfx: 'shutter' } })) === 'shutter');
ok('data-sfx none is silent', await press(fake({ dataset: { sfx: 'none' } })) === '');
ok('the slash in the corner is left to the menu', await press(fake({ cls: 'slash-btn' })) === '');
{ const el = fake({ attrs: { 'aria-pressed': 'false' }, text: 'Captions' }); ok('a switch turned on is on', await press(el, () => { el.attrs['aria-pressed'] = 'true'; }) === 'on'); ok('and off is off', await press(el, () => { el.attrs['aria-pressed'] = 'false'; }) === 'off'); }
ok('a checkbox reads its new state', await press(fake({ tag: 'input', type: 'checkbox', checked: true })) === 'on');
ok('a view that answers the press itself is not doubled', await press(fake({ text: 'Details' }), () => stub.touch('pick')) === 'pick');
{ heard.length = 0; handlers.input({ target: { matches: (q) => q === 'input[type="range"]', dataset: {}, min: '0', max: '10', value: '5' } }); ok('a slider step is a tick', heard.join() === 'tick'); }
{ let threw = false; try { handlers.click({ target: null }); handlers.click({ target: {} }); } catch { threw = true; } ok('a press it cannot read is nothing, not an error', !threw); }
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
