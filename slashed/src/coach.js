// Wrapped — the walk-through without words: the next thing to tap glows once, softly, and is left alone after.
// `coach(el, key)` rings `el` with a slow gold pulse until it is tapped or a few seconds pass, and never again for
// that key on this device. Nothing is written on screen: the glow is the whole of it.

const SEEN = 'slashed.coach';
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
const keep = (s) => { try { localStorage.setItem(SEEN, JSON.stringify([...s].slice(-40))); } catch { /* private mode: it shows again */ } };

let live = null;
/** Glow `el` once (per `key`). `ms`: how long it waits to be tapped before it fades by itself. */
export function coach(el, key, ms = 7000) {
  if (!el || !key) return false;
  const s = seen();
  if (s.has(key)) return false;
  if (live) live();                                  // one glow at a time: the newest is the next step
  s.add(key); keep(s);
  el.classList.add('coach');
  let t = 0;
  const done = () => {
    clearTimeout(t); el.removeEventListener('pointerdown', done);
    el.classList.add('coach-out');
    setTimeout(() => el.classList.remove('coach', 'coach-out'), 600);
    if (live === done) live = null;
  };
  el.addEventListener('pointerdown', done, { once: true });
  t = setTimeout(done, ms);
  live = done;
  return true;
}
/** Whether `key` has been shown already (so the step after it can come). */
export const coached = (key) => seen().has(key);
