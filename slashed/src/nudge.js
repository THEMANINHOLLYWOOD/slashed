// Slashed — nudges: the small things other people on Slash send you while you are anywhere on the site.
//
// Someone asks you into a party; someone answers a message. Each arrives as one line of glass that drops in at
// the top of the screen, says who and what, offers the one thing to do about it (Join), and leaves by itself.
// It never covers a control, never stacks (a new one replaces the one that is up) and never interrupts a party,
// the share sheet or the first seconds of anything.
//
// The people are the stand-ins from crowd.js: until there is a real room to join, every invite here is made up
// on this device. Nothing is sent anywhere.
//
//   nudges({ ok, join, open })     ok(): may one show right now?   join(from): they said yes to an invite
//                                  open(from): they tapped a message (optional)
//
// This file loads its own stylesheet. Remove the one line that imports it in main.js and nothing else changes.

import { crowd } from './crowd.js';

const STAY = 11;          // seconds a nudge waits for an answer
const ARM = 450;         // ms before a nudge that has just landed takes a tap
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mono = (name) => name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

let root = null, timer = 0, waiting = null;

function mount() {
  if (root) return root;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../nudge.css', import.meta.url).href;
  document.head.appendChild(link);
  root = document.createElement('div');
  root.id = 'nudge';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  document.body.appendChild(root);
  return root;
}

/** Take down whatever is up. It leaves upward, the way it came. */
export function dismiss() {
  clearTimeout(timer);
  const el = root && root.firstElementChild;
  if (!el || el.classList.contains('out')) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 520);
}

/**
 * Show one nudge. `who` is { id, name }; `text` what they did; `act` the word on its one button (or none) and
 * `fn` what it does. Tapping the line itself does `tap` if given.
 */
export function nudge({ who, text, act = '', fn = null, tap = null }) {
  mount();
  clearTimeout(timer);
  root.textContent = '';
  const el = document.createElement('div');
  el.className = 'nd';
  el.innerHTML = `
    <span class="nd-who" aria-hidden="true">${esc(mono(who.name))}</span>
    <span class="nd-say"><b>${esc(who.name)}</b><span>${esc(text)}</span></span>
    ${act ? `<button class="nd-go" type="button">${esc(act)}</button>` : ''}
    <button class="nd-x" type="button" aria-label="Not now">Later</button>
    <i class="nd-t" aria-hidden="true"></i>`;
  el.style.setProperty('--stay', `${STAY}s`);
  el.addEventListener('click', (e) => {
    const go = e.target.closest('.nd-go'), x = e.target.closest('.nd-x');
    if (x) return dismiss();
    if (go && fn) { dismiss(); return fn(); }
    if (tap) { dismiss(); tap(); }
  });
  // While it is still dropping in it takes no taps: a finger already on its way to whatever was there (on a phone, in
  // Story, the way out of the train) reaches that, not a "Join" that slid under it.
  el.classList.add('new');
  setTimeout(() => el.classList.remove('new'), ARM);
  root.appendChild(el);
  timer = setTimeout(dismiss, STAY * 1000);
  return el;
}

/**
 * Listen to the crowd for as long as the page is open. An invite that arrives at a bad moment (a party, the
 * share sheet) waits and is offered once the moment has passed, or lapses after a minute.
 */
export function nudges({ ok = () => true, join = null, open = null } = {}) {
  const offer = (from) => nudge({ who: from, text: 'wants you in a party', act: 'Join', fn: () => join && join(from) });
  crowd.on('invite', ({ from }) => {
    if (ok()) return offer(from);
    waiting = { from, until: Date.now() + 60000 };
  });
  crowd.on('message', ({ from, text }) => {
    if (!ok()) return;
    nudge({ who: from, text, tap: open ? () => open(from) : null });
  });
  crowd.on('change', () => {
    if (!waiting) return;
    if (Date.now() > waiting.until) { waiting = null; return; }
    if (ok()) { const { from } = waiting; waiting = null; offer(from); }
  });
}
