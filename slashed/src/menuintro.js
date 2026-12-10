// Wrapped — the first time the reel opens on this device, before it starts: the room dims to a soft spotlight on the
// slash in the corner, a ghost fingertip glides over and taps it, the slash answers, and the light comes back up as
// the reel begins. No words. Once per device; any touch ends it at once (a tap on the slash simply opens the menu).

import { eatClick } from './util.js';

const KEY = 'slashed.menuIntro';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const mark = () => { try { localStorage.setItem(KEY, '1'); } catch { /* private mode: it may show again */ } };

/**
 * Show the walk-to-the-menu once, then call `done()`. `btn()` finds the slash button (it may still be fading in).
 * Returns false (and calls nothing) when it has been seen already.
 */
export function menuIntro(btn, done, { reduced = false } = {}) {
  if (seen()) return false;
  mark();
  let over = false, timers = [], el = null, b = null;
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const end = (fast) => {
    if (over) return;
    over = true;
    timers.forEach(clearTimeout); timers = [];
    removeEventListener('pointerdown', onDown, true);
    removeEventListener('keydown', onKey, true);
    if (b) b.classList.remove('mi-on', 'mi-tap');
    if (el) { el.classList.add('mi-out'); setTimeout(() => el.remove(), fast ? 350 : 700); }
    done();
  };
  const onDown = (e) => {
    const onSlash = e.target && e.target.closest && e.target.closest('.slash-btn');
    // A touch anywhere else is theirs to end it with, and only that: it is not a press on the reel as well.
    if (!onSlash) { e.stopPropagation(); e.preventDefault(); eatClick(); }
    end(true);
  };
  const onKey = () => end(true);
  addEventListener('pointerdown', onDown, true);
  addEventListener('keydown', onKey, true);

  // The slash fades in a moment after the reel opens (menu.css): start when it is there.
  later(reduced ? 300 : 1150, () => {
    b = btn();
    const r = b && b.getBoundingClientRect();
    if (!r || !r.width) { end(true); return; }
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    el = document.createElement('div');
    el.className = 'mintro' + (reduced ? ' mi-still' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.setProperty('--x', `${x}px`);
    el.style.setProperty('--y', `${y}px`);
    // The fingertip starts low in the middle of the screen, where a thumb rests.
    el.style.setProperty('--fx', `${innerWidth / 2 - x}px`);
    el.style.setProperty('--fy', `${innerHeight * 0.62 - y}px`);
    el.innerHTML = '<i class="mi-tip"></i><i class="mi-ring"></i>';
    document.body.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('mi-in'); b.classList.add('mi-on'); }));
    if (reduced) { later(1800, () => end(false)); return; }
    later(500, () => el.classList.add('mi-go'));           // the fingertip appears and glides up to the slash
    later(1650, () => { el.classList.add('mi-press'); b.classList.add('mi-tap'); });   // …and taps it
    later(2050, () => b.classList.remove('mi-tap'));
    later(2350, () => el.classList.add('mi-lift'));        // it lifts away
    later(2900, () => end(false));                         // the light comes back up and the reel begins
  });
  return true;
}
