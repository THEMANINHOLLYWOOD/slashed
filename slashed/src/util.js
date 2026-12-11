// Small shared helpers: formatting, easing, fonts, icons.

import { ic } from './icons.js';
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// The money sign. Dollars, unless someone's own file is in another currency (main.js sets it while that file is
// open, and puts it back after): "€4.8M", "£186K".
let SIGN = '$';
export const setMoney = (sign) => { SIGN = sign || '$'; };
export const moneySign = () => SIGN;

export const usd = (n, { cents = false } = {}) =>
  SIGN + Number(n).toLocaleString('en-US', {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });

export function usdCompact(n) {
  const a = Math.abs(n);
  if (a >= 999.5e9) return SIGN + (n / 1e12).toFixed(a >= 1e13 ? 1 : 2) + 'T';
  if (a >= 999.5e6) return SIGN + (n / 1e9).toFixed(a >= 1e10 ? 1 : 2) + 'B';
  if (a >= 999.5e3) return SIGN + (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';   // (from $999,500: "$1.00M", never "$1000K")
  if (a >= 1e3) return SIGN + (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
  return SIGN + Math.round(n);
}

/** The headline money format: $4.8M, $186K, $940 (and $3.7B, $1.2T). One decimal for millions and up, none for thousands. */
export function usdShort(n) {
  const a = Math.abs(n);
  if (a >= 999.95e9) return SIGN + (n / 1e12).toFixed(1) + 'T';
  if (a >= 999.95e6) return SIGN + (n / 1e9).toFixed(1) + 'B';
  if (a >= 999500) return SIGN + (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return SIGN + Math.round(n / 1e3) + 'K';
  return SIGN + Math.round(n);
}

/** 23 → "11pm", 0 → "12am". */
export function hourShort(h) {
  const s = h % 12 === 0 ? 12 : h % 12;
  return `${s}${h < 12 ? 'am' : 'pm'}`;
}

export const num = (n) => Math.round(n).toLocaleString('en-US');
/** "1 hour", "12 hours": a count and its noun, the noun plural unless the count shows as 1. */
export const plural = (n, one, many = `${one}s`, fmt = num) => { const t = fmt(n); return `${t} ${t === '1' ? one : many}`; };
export const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Type system, as the brand sets it: headlines and big figures in Ivy Presto (a licensed display serif), everything else
// in Inter: labels, figures, names, buttons. Ivy Presto is listed first so it takes over the moment a licensed copy
// is loaded on the page; until then Instrument Serif stands in. (`mono` was IBM Plex Mono for labels and figures; it
// read as generic, so it is Inter now, set plain. The name stays so nothing that uses it has to change.)
export const FONT = {
  display: '"ivypresto-display", "IvyPresto Display", "Ivy Presto Display", "Instrument Serif", ui-serif, "New York", "Iowan Old Style", Georgia, serif',
  sans: '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
  mono: '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
};

let fontsPromise = null, fontsLoad = null;
/**
 * Resolves once the web fonts are usable (or after `timeout`, so nothing ever
 * hangs on a slow network). Canvas text — card faces, share images, spatial
 * captions — must wait for this, or it is drawn in a fallback face.
 */
export function fontsReady(timeout = 2500) {
  if (!fontsPromise) fontsPromise = Promise.race([fontsIn(), new Promise((r) => setTimeout(r, timeout))]);
  return fontsPromise;
}

/** The web fonts themselves, however long they take (no timeout: `fontsReady` is the wait that gives up). */
export function fontsIn() {
  if (!fontsLoad) {
    const want = [
      '400 32px "Instrument Serif"', 'italic 400 32px "Instrument Serif"',
      '400 32px Inter', '500 32px Inter', '600 32px Inter',
      '400 32px "La Belle Aurore"',
    ];
    fontsLoad = document.fonts && document.fonts.load
      ? Promise.all(want.map((f) => document.fonts.load(f).catch(() => null)))
      : Promise.resolve();
  }
  return fontsLoad;
}

let probe = null;
/**
 * Whether a canvas would really draw in `face` now, and not in whatever stands in for it: a word set in it measures
 * differently from the same word in the stand-in alone. (`document.fonts.check` says yes to a face it has never heard
 * of, so it cannot be asked.)
 */
export function faceIn(face = '"Instrument Serif"') {
  try {
    probe = probe || document.createElement('canvas').getContext('2d');
    const word = 'Wrapped 2026';
    probe.font = `400 72px ${face}, monospace`; const a = probe.measureText(word).width;
    probe.font = '400 72px monospace'; const b = probe.measureText(word).width;
    return Math.abs(a - b) > 0.5;
  } catch { return true; }                                   // nothing to measure with: take it as in, and print once
}

/**
 * Calls `fn` once, when `face` can be drawn with (at once if it already can). For canvas text that had to be printed
 * before the web fonts arrived (a slow connection outlasting `fontsReady`): it prints itself again when they do,
 * instead of keeping the system's serif for the rest of the visit. It gives up looking after a minute.
 */
export function whenFace(fn, face = '"Instrument Serif"') {
  if (faceIn(face)) { fn(); return; }
  let done = false, n = 0, timer = 0;
  const F = document.fonts;
  const look = () => {
    if (done) return;
    const yes = faceIn(face);
    if (!yes && ++n <= 120) return;
    done = true; clearInterval(timer);
    if (F && F.removeEventListener) F.removeEventListener('loadingdone', look);
    if (yes) fn();
  };
  timer = setInterval(look, 500);
  if (F && F.addEventListener) F.addEventListener('loadingdone', look);
  fontsIn().then(look);
}

/** Wrap digits so a counting number keeps a steady width in a proportional face. */
export const digitize = (text) =>
  [...String(text)].map((c) => (c >= '0' && c <= '9' ? `<span class="dg">${c}</span>` : esc(c))).join('');

/**
 * Write a counting figure into `el`, as `el.innerHTML = digitize(text)` does. From one frame of a count to the next a
 * figure keeps its shape (digits and marks in the same places), and then only the characters that changed are written,
 * into the nodes already there: nothing is made or thrown away, so the page is not styled and laid out again for a
 * number going up (and a frame on which it did not move writes nothing at all). Any other shape is set whole.
 */
export function setDigits(el, text) {
  const s = String(text), kids = el.childNodes;
  const digit = (c) => c >= '0' && c <= '9';
  // First see that what is there is this shape: a <span class="dg"> for each digit, one text node for each run between.
  let k = 0, i = 0, same = true;
  while (i < s.length && same) {
    const n = kids[k++];
    if (digit(s[i])) {
      same = !!n && n.nodeType === 1 && n.className === 'dg' && n.childNodes.length === 1 && n.firstChild.nodeType === 3;
      i++;
    } else {
      while (i < s.length && !digit(s[i])) i++;
      same = !!n && n.nodeType === 3;
    }
  }
  if (!same || k !== kids.length) { el.innerHTML = digitize(s); return; }
  for (k = 0, i = 0; i < s.length; k++) {
    const n = kids[k];
    if (digit(s[i])) {
      if (n.firstChild.data !== s[i]) n.firstChild.data = s[i];
      i++;
    } else {
      let j = i;
      while (j < s.length && !digit(s[j])) j++;
      const run = s.slice(i, j);
      if (n.data !== run) n.data = run;
      i = j;
    }
  }
}

/** Split text into letters that animate in one after another. */
export const letters = (text) =>
  [...String(text)].map((c, i) => `<span class="w" style="--i:${i}">${esc(c)}</span>`).join('');

export const ease = {
  outExpo: (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  outCubic: (p) => 1 - Math.pow(1 - p, 3),
  inOutCubic: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
};


/**
 * A finger-down that closed something (a dim behind a menu, a first-visit intro) is still followed by a click when the
 * finger lifts, and that click lands on whatever is under it now. Call this from the finger-down to eat that one click.
 */
export function eatClick(ms = 450) {
  const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
  window.addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', eat, true), ms);
}

/**
 * How much of the screen the phone's keyboard covers now, in CSS px: 0 unless a text field has the focus and the
 * visible area really is short by a keyboard's worth (a pinch-zoom or Safari's own bars moving is not a keyboard).
 */
export function keyboardHeight() {
  const vv = window.visualViewport, a = document.activeElement;
  if (!vv || !a || !a.matches || !a.matches('input:not([type=button]):not([type=checkbox]):not([type=radio]), textarea, [contenteditable]')) return 0;
  const h = Math.round(innerHeight - vv.height - vv.offsetTop);
  return h > 60 ? h : 0;
}

/**
 * A press on something small that floats over a scene (a name over a person): it is that thing's from the moment the
 * finger lands (nothing underneath steers or turns), but it acts only if the same finger lifts on it without having
 * wandered, as a button does. A drag that happens to start on it does nothing.
 */
export function onTap(el, fn) {
  let d = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    d = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  });
  el.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    const q = d; d = null;
    if (q && q.id === e.pointerId && Math.hypot(e.clientX - q.x, e.clientY - q.y) < 12) fn(e);
  });
  el.addEventListener('pointercancel', () => { d = null; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } });
}

/**
 * On an iPhone, sound made by a page is silenced by the ring switch unless the page says it is playing something
 * (as a video would). Call this as the sound starts. It does nothing where the browser has no say.
 * Not yet tried on a phone.
 */
export function asPlayback() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not ours to set */ }
}

export const icon = {
  // Tabler Icons (src/icons.js): the light line, play filled.
  play: ic('play', { w: 'fill' }),
  share: ic('export'),
  back: ic('caret-left'),
  right: ic('caret-right'),
  down: ic('caret-down'),
  close: ic('x'),
  save: ic('download-simple'),
  space: ic('virtual-reality'),
  arrow: ic('arrow-right'),
  replay: ic('arrow-counter-clockwise'),
  check: ic('check', { w: 'regular' }),
};

/**
 * A card turning round when asked (a tap): one whole turn, smooth from rest to rest. `st.flipTo` is where it is headed
 * (`turnOnce` adds a turn); `st.flipMid` follows it and `st.flip` follows that, each critically damped, so the turn
 * starts gently, never overshoots and never swings back. Asked again on the way, it simply turns once more.
 */
export function turnOnce(st) { st.flipTo = (st.flipTo || 0) + Math.PI * 2; }
export function turnStep(st, dt, w = 5.2) {
  st.flipTo = st.flipTo || 0; st.flipMid = st.flipMid || 0; st.flipMidV = st.flipMidV || 0; st.flip = st.flip || 0; st.flipV = st.flipV || 0;
  const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;     // (small steps: steady at any frame rate)
  for (let k = 0; k < n; k++) {
    st.flipMidV += (w * w * (st.flipTo - st.flipMid) - 2 * w * st.flipMidV) * h; st.flipMid += st.flipMidV * h;
    st.flipV += (w * w * (st.flipMid - st.flip) - 2 * w * st.flipV) * h; st.flip += st.flipV * h;
  }
  // At rest a whole number of turns round is no turn at all: start counting again from there.
  if (Math.abs(st.flipTo - st.flip) < 1e-3 && Math.abs(st.flipV) < 1e-3 && st.flipTo !== 0) { st.flipTo = st.flipMid = st.flip = 0; st.flipV = st.flipMidV = 0; }
}
