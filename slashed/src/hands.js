// Wrapped: every control on the page answers a hand, and no view has to say so.
//
// One listener, here, hears every press on anything that is a control (a button, a link, a tab, a switch, a
// slider) and plays the touch instrument's sound for what that control is (src/touch.js): a tap for a plain
// button, two notes down for one that goes back or closes, a rising three for one that sets something going,
// on and off for a switch, a detent for each step of a slider. What a control is, is read from the control: its
// role, its state, its class, its label.
//
// A view that knows better says so, and is heard instead. Either it plays its own sound while the press is being
// handled (anything played through the sound in that moment replaces the one from here), or the control carries
// `data-sfx`: the name of a kind, or `none` for a control that should be silent.
//
// Nothing here can stop a press from working: a control that cannot be read is a tap, and an error is nothing.

// Words a control goes back with, or away; sets something going with; sends something with.
const BACK = /^(back|close|cancel|done|not now|no thanks|no, thanks|skip|put away|put it back|dismiss|leave|never mind|×|✕|✖|‹|←)/;
const GO = /^(start|begin|next|continue|play|go\b|let[’']s|join|open the party|unwrap|ride\b|take off|fly|try again|again|ready|deal|spin|roll)/;
const SEND = /^(send|say it|post|invite|bring)/;
const BACK_CLASS = /(^|[\s_-])(back|close|cancel|prev|dismiss)([\s_-]|$)/;
const GO_CLASS = /(^|[\s_-])(cta|primary|next|go|start)([\s_-]|$)/;
const CONTROL = '[data-sfx], button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], a[href], summary, input[type="checkbox"], input[type="radio"], label';

const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().toLowerCase().slice(0, 48);
const state = (el) => el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked');

/** What kind of touch a control is. `toggles` says its state is to be read again once the press has been handled. */
function read(el) {
  const named = el.dataset && el.dataset.sfx;
  if (named) return { kind: named === 'none' ? null : named };
  if (el.getAttribute('aria-disabled') === 'true') return { kind: 'no' };
  const role = el.getAttribute('role') || '';
  if (el.matches('input[type="radio"]') || role === 'tab' || role === 'radio' || role === 'option' || role === 'menuitemradio') return { kind: 'pick' };
  // (A checkbox has already changed by the time its press is heard.)
  if (el.matches('input[type="checkbox"]')) return { kind: el.checked ? 'on' : 'off' };
  if (role === 'switch' || role === 'checkbox' || role === 'menuitemcheckbox' || el.hasAttribute('aria-pressed')) return { kind: 'tap', toggles: true, was: state(el) };
  const cls = typeof el.className === 'string' ? el.className : '';
  const say = label(el);
  if (BACK_CLASS.test(cls) || BACK.test(say)) return { kind: 'back' };
  if (SEND.test(say)) return { kind: 'send' };
  if (GO_CLASS.test(cls) || GO.test(say)) return { kind: 'go' };
  return { kind: 'tap' };
}

/**
 * Hear the page's controls. `sfx` is the sound (src/sound.js). `skip` is a selector for controls that have a
 * sound of their own from somewhere else (the slash in the corner: the menu's breath).
 */
export function wireHands(sfx, { skip = '.slash-btn' } = {}) {
  const play = (kind, o) => { try { sfx.touch(kind, o); } catch (_) { /* a sound is never worth a press */ } };

  document.addEventListener('click', (e) => {
    try {
      const el = e.target && e.target.closest && e.target.closest(CONTROL);
      if (!el || (skip && el.closest(skip))) return;
      // A label passes its press on to its input, which is heard for itself.
      if (el.matches('label') && (el.control || el.querySelector('input, select, textarea'))) return;
      const r = read(el);
      if (!r.kind) return;
      const heard = sfx.spoke;
      // Once whatever the press does has been done: if nothing answered it in the meantime, this does.
      setTimeout(() => {
        if (sfx.spoke !== heard) return;
        if (r.toggles) {
          const now = state(el);
          if (now !== r.was && now != null) return play(now === 'true' ? 'on' : 'off');
        }
        play(r.kind);
      }, 0);
    } catch (_) { /* nothing */ }
  }, true);

  // A slider is a row of detents: each step it moves is one, higher the further along it is.
  document.addEventListener('input', (e) => {
    try {
      const el = e.target;
      if (!el || !el.matches || !el.matches('input[type="range"]') || el.dataset.sfx === 'none') return;
      const min = +el.min || 0, max = el.max === '' ? 100 : +el.max;
      play('tick', { p: max > min ? (+el.value - min) / (max - min) : 0.5 });
    } catch (_) { /* nothing */ }
  }, true);

  // A choice made from a list the browser draws.
  document.addEventListener('change', (e) => {
    try { if (e.target && e.target.matches && e.target.matches('select') && e.target.dataset.sfx !== 'none') play('pick'); } catch (_) { /* nothing */ }
  }, true);
}
