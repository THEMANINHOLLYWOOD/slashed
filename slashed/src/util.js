// Small shared helpers: formatting, easing, fonts, icons.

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
  if (a >= 1e6) return SIGN + (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e3) return SIGN + (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
  return SIGN + Math.round(n);
}

/** The headline money format: $4.8M, $186K, $940. One decimal for millions, none for thousands. */
export function usdShort(n) {
  const a = Math.abs(n);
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
export const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';

export function hourLabel(h) {
  const s = h % 12 === 0 ? 12 : h % 12;
  return `${s} ${h < 12 ? 'AM' : 'PM'}`;
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Type system, as Slash sets it: headlines and big figures in Ivy Presto (a licensed display serif), everything else
// in Inter: labels, figures, names, buttons. Ivy Presto is listed first so it takes over the moment a licensed copy
// is loaded on the page; until then Instrument Serif stands in. (`mono` was IBM Plex Mono for labels and figures; it
// read as generic, so it is Inter now, set plain. The name stays so nothing that uses it has to change.)
export const FONT = {
  display: '"ivypresto-display", "IvyPresto Display", "Ivy Presto Display", "Instrument Serif", ui-serif, "New York", "Iowan Old Style", Georgia, serif',
  sans: '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
  mono: '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
};

let fontsPromise = null;
/**
 * Resolves once the web fonts are usable (or after `timeout`, so nothing ever
 * hangs on a slow network). Canvas text — card faces, share images, spatial
 * captions — must wait for this, or it is drawn in a fallback face.
 */
export function fontsReady(timeout = 2500) {
  if (!fontsPromise) {
    const want = [
      '400 32px "Instrument Serif"', 'italic 400 32px "Instrument Serif"',
      '400 32px Inter', '500 32px Inter', '600 32px Inter',
      '400 32px "La Belle Aurore"',
    ];
    const load = document.fonts && document.fonts.load
      ? Promise.all(want.map((f) => document.fonts.load(f).catch(() => null)))
      : Promise.resolve();
    fontsPromise = Promise.race([load, new Promise((r) => setTimeout(r, timeout))]);
  }
  return fontsPromise;
}

/** Wrap digits so a counting number keeps a steady width in a proportional face. */
export const digitize = (text) =>
  [...String(text)].map((c) => (c >= '0' && c <= '9' ? `<span class="dg">${c}</span>` : esc(c))).join('');

/** Split text into letters that animate in one after another. */
export const letters = (text) =>
  [...String(text)].map((c, i) => `<span class="w" style="--i:${i}">${esc(c)}</span>`).join('');

export const ease = {
  outExpo: (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  outCubic: (p) => 1 - Math.pow(1 - p, 3),
  inOutCubic: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
};

const svg = (body, extra = '') =>
  `<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" ${extra}>${body}</svg>`;
const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

/**
 * On an iPhone, sound made by a page is silenced by the ring switch unless the page says it is playing something
 * (as a video would). Call this as the sound starts. It does nothing where the browser has no say.
 * Not yet tried on a phone.
 */
export function asPlayback() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not ours to set */ }
}

export const icon = {
  play: svg('<path d="M7 4.6v14.8a1 1 0 0 0 1.52.86l12.2-7.4a1 1 0 0 0 0-1.72L8.52 3.74A1 1 0 0 0 7 4.6z"/>', 'fill="currentColor"'),
  share: svg('<path d="M12 15.5V3.5"/><path d="M8 7.2l4-4 4 4"/><path d="M8.5 10.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5a2 2 0 0 0-2-2h-1.5"/>', stroke),
  back: svg('<path d="M15 4.5L7.5 12l7.5 7.5"/>', stroke),
  right: svg('<path d="M9 4.5l7.5 7.5L9 19.5"/>', stroke),
  down: svg('<path d="M5 9l7 7 7-7"/>', stroke),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', stroke),
  save: svg('<path d="M12 4v11"/><path d="M7.5 11l4.5 4.5 4.5-4.5"/><path d="M5 20h14"/>', stroke),
  space: svg('<path d="M3 10.6C3 8.6 4.6 7 6.6 7h10.8c2 0 3.6 1.6 3.6 3.6v2.8c0 2-1.6 3.6-3.6 3.6h-1.9c-.9 0-1.7-.4-2.2-1.2l-.5-.7a1 1 0 0 0-1.6 0l-.5.7c-.5.8-1.3 1.2-2.2 1.2H6.6C4.6 17 3 15.4 3 13.4z"/>', stroke),
  arrow: svg('<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>', stroke),
  replay: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4.5V9h4.5"/>', stroke),
};
