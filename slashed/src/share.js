// The share poster, drawn on a 2D canvas at native resolution:
//   Story 1080×1920 (9:16) · Square 1080×1080 (1:1)
//
// One image, the one people post: the business type, set huge, over a clean
// dark background, with the real card beside it. The public version shows the
// type, the rank (only when it is worth showing), cards issued, top category
// and cashback. Merchant names and wire amounts never appear here — the facts
// come from `posterFacts()` in chapters.js, which is the only source.
//
// The image is pre-rendered when the sheet opens so the Share tap can hand a
// ready file to the native share sheet inside the user gesture.
//
// The same sheet sends a picture from an answer (Ask's, the overview's): `pic`, from sharepic.js, which draws it
// as a white one-pager-style graphic (Post 4:5, Story, Square) and decides what may go out.

import { FONT, fontsReady, asPlayback, esc } from './util.js';
import { posterFacts } from './chapters.js';
import { Dunes } from './dunes.js';
import { renderPicPoster, posterReady, PIC_FORMATS } from './sharepic.js';

const SANS = FONT.sans;
export const SERIF = FONT.display;
const MONO = FONT.mono;
export const BG = '#060504';
const INK = '#f5efe2';
const INK2 = 'rgba(245,239,226,.6)';
const INK3 = 'rgba(245,239,226,.38)';
import { GOLD } from './gold.js';
import { dock } from './dock.js';
import { fx } from './sound.js';
export { GOLD };                    // the highlight: the brand's gold, for the word or figure that matters and for you
export const SILVER = '#dde2ea'; // the world: labels and the room, the metal the gold stands against

// The shared links that have a page of their own (written by dev/pages.py, pictures by dev/og.js): what such a
// link shows when it is pasted is that page's picture, the party's, the type's or the chapter's. Anything not
// listed here goes out as the site itself, so a new chapter never sends anyone to a page that is not there.
// What a party says when it is shared: the night it was, then how you did. (The poster's headline and the words
// that go with it.)
const SLASHED = 'That’s a wrap on last night.';

const PAGES = {
  t: ['globetrotter', 'admachine', 'saas', 'nightshift', 'rocket', 'operator'],
  c: ['volume', 'spike', 'issued', 'vendors', 'mix', 'clock', 'map', 'agents', 'hours', 'field', 'twin', 'thanks', 'returned'],
};
/** The address to send with a share: `party` for a finished party, else a chapter id, else a type id. */
export function shareLink({ party = false, chapter = null, type = null } = {}) {
  const page = party ? 'party/' : PAGES.c.includes(chapter) ? `c/${chapter}/` : PAGES.t.includes(type) ? `t/${type}/` : '';
  return new URL(page, new URL('.', location.href)).href;
}

export const FORMATS = {
  story: { w: 1080, h: 1920, label: 'Story' },
  square: { w: 1080, h: 1080, label: 'Square' },
};

// ------------------------------------------------------------------ drawing

// Near-black, dim silver dunes lit from the side the card sits on, heavy vignette.
const bgCache = new Map();
export function background(w, h, seed, focus) {
  const key = `${w}x${h}:${seed}`;
  if (bgCache.has(key)) return bgCache.get(key);
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const g = out.getContext('2d');
  g.fillStyle = BG;
  g.fillRect(0, 0, w, h);

  const gl = document.createElement('canvas');
  const dunes = new Dunes(gl, { auto: false, preserve: true, grain: 0.01, seed });
  if (dunes.dead) {
    const cx = w * (0.5 + focus[0]), cy = h * (0.5 - focus[1]);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.5);
    gr.addColorStop(0, 'rgba(92,100,116,.34)'); gr.addColorStop(0.5, 'rgba(44,48,58,.14)'); gr.addColorStop(1, 'rgba(6,5,4,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  } else {
    dunes.resize(w, h);
    dunes.mood({ horizon: 0.72, swell: 1.05, sun: focus[0] < 0 ? -0.6 : 0.6, gain: 0.54 }, true);
    dunes.render(30 + seed * 9, 0);
    g.drawImage(gl, 0, 0);
    dunes.destroy();
  }

  // Vignette: the frame falls off to black well before its edges.
  const cx = w * (0.5 + focus[0] * 0.5), cy = h * (0.5 - focus[1]);
  const v = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.12, cx, cy, Math.max(w, h) * 0.74);
  v.addColorStop(0, 'rgba(6,5,4,0)');
  v.addColorStop(0.5, 'rgba(6,5,4,.6)');
  v.addColorStop(1, 'rgba(6,5,4,.97)');
  g.fillStyle = v; g.fillRect(0, 0, w, h);

  bgCache.set(key, out);
  return out;
}

export function font(g, weight, size, fam = SANS, style = '') {
  g.font = `${style ? style + ' ' : ''}${weight} ${Math.round(size)}px ${fam}`;
}

/** The largest size (≤ `size`) at which `text` fits in `maxW`. Leaves the font set. */
function fit(g, text, maxW, size, weight, fam = SANS, style = '') {
  let s = size;
  for (;;) {
    font(g, weight, s, fam, style);
    if (g.measureText(text).width <= maxW || s <= 14) return s;
    s -= 2;
  }
}

export function tracked(g, text, x, y, sp) {
  let cx = x;
  for (const ch of text) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + sp; }
  return cx - x - sp;
}

export function trackedWidth(g, text, sp) {
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width + sp;
  return w - sp;
}

/** "Wrapped ’26": the product wordmark, the year in silver. */
export function wordmark(g, x, y, size, year) {
  g.save();
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  font(g, 400, size, SERIF);
  g.fillStyle = INK;
  g.fillText('Wrapped', x, y);
  const w = g.measureText('Wrapped').width;
  font(g, 400, size * 0.62, SERIF, 'italic');
  g.fillStyle = SILVER;
  g.fillText(`’${String(year).slice(2)}`, x + w + size * 0.2, y);
  g.restore();
}

/** The real card (a render from the 3D stage), or a plain silver stand-in. */
function drawCard(g, env, type, cx, cy, w, h) {
  let snap = null;
  try { snap = env.card ? env.card(Math.round(w), Math.round(h), type) : null; } catch (_) { snap = null; }
  g.save();
  // a faint pool of light under the card, so it sits in the dark rather than on it
  const gr = g.createRadialGradient(cx, cy + h * 0.08, 0, cx, cy + h * 0.08, w * 0.6);
  gr.addColorStop(0, 'rgba(214,222,234,.10)'); gr.addColorStop(1, 'rgba(214,222,234,0)');
  g.fillStyle = gr; g.fillRect(cx - w, cy - h, w * 2, h * 2);
  if (snap) {
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = w * 0.06; g.shadowOffsetY = w * 0.035;
    g.drawImage(snap, cx - w / 2, cy - h / 2, w, h);
  } else {
    const cw = Math.min(w * 0.62, h * 0.9 * 1.586), ch = cw / 1.586;
    g.translate(cx, cy); g.rotate(-0.16);
    g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = cw * 0.09; g.shadowOffsetY = cw * 0.045;
    const cg = g.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
    cg.addColorStop(0, '#b9bbc0'); cg.addColorStop(0.45, '#7d8086'); cg.addColorStop(1, '#a3a6ab');
    g.fillStyle = cg;
    g.beginPath();
    if (g.roundRect) g.roundRect(-cw / 2, -ch / 2, cw, ch, ch * 0.059); else g.rect(-cw / 2, -ch / 2, cw, ch);
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = 'rgba(40,42,46,.3)';
    g.fillRect(-cw * 0.365, -ch * 0.13, cw * 0.12, ch * 0.15);   // the chip
  }
  g.restore();
}

/** A small mono label with a leading slash: the house eyebrow. */
export function kicker(g, text, x, y, size) {
  font(g, 500, size, MONO);
  g.fillStyle = SILVER;
  tracked(g, `/ ${text.toUpperCase()}`, x, y, size * 0.14);
}

/** Supporting facts: mono label over a serif value. No rules, no boxes. */
function rows(g, x, y, w, list, cols, { labelSize, valueSize }) {
  const cw = w / cols;
  g.textBaseline = 'top'; g.textAlign = 'left';
  list.forEach((r, i) => {
    const cx = x + (i % cols) * cw;
    font(g, 500, labelSize, MONO);
    g.fillStyle = INK2;
    tracked(g, r.k.toUpperCase(), cx, y, labelSize * 0.12);
    const s = fit(g, r.v, cw - labelSize, valueSize, 400, SERIF);
    g.fillStyle = INK;
    g.fillText(r.v, cx, y + labelSize * 1.75 + (valueSize - s) * 0.4);
  });
}

/**
 * Work out how the type name is set: on one line, or (for two-word names) one
 * word per line when that lets the type be meaningfully bigger.
 */
function setName(g, name, maxW, maxOne, maxTwo) {
  const one = fit(g, name, maxW, maxOne, 400, SERIF, 'italic');
  const words = name.split(' ');
  if (words.length === 2) {
    const two = Math.min(
      fit(g, words[0], maxW, maxTwo, 400, SERIF, 'italic'),
      fit(g, words[1], maxW, maxTwo, 400, SERIF, 'italic'),
    );
    if (two > one * 1.15) return { lines: words, size: two, lh: two * 0.9 };
  }
  return { lines: [name], size: one, lh: one * 0.9 };
}

/**
 * The text block (eyebrow, type name, rank), bottom-aligned to `bottom`.
 * Returns the y of its top edge so the card can take the space above.
 */
export function typeBlock(g, f, x, bottom, maxW, o, out = null) {
  const name = setName(g, f.name, maxW, o.maxOne, o.maxTwo);
  const nameH = (name.lines.length - 1) * name.lh + name.size;
  const chipH = f.chip ? o.chipGap + o.chip : 0;
  const top = bottom - (o.kicker + o.kickerGap + nameH + chipH);

  g.textAlign = 'left'; g.textBaseline = 'top';
  kicker(g, `My ${f.year} type`, x, top, o.kicker);

  const ny = top + o.kicker + o.kickerGap;
  if (out) Object.assign(out, { x: x - name.size * 0.02, y: ny, h: nameH, lines: name.lines, size: name.size, lh: name.lh });
  g.save();
  font(g, 400, name.size, SERIF, 'italic');
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = name.size * 0.16; g.shadowOffsetY = name.size * 0.03;
  g.fillStyle = GOLD;
  name.lines.forEach((l, i) => g.fillText(l, x - name.size * 0.02, ny + i * name.lh));
  g.restore();

  if (f.chip) {
    font(g, 500, o.chip, MONO);
    g.fillStyle = INK;
    tracked(g, f.chip.toUpperCase(), x, ny + nameH + o.chipGap, o.chip * 0.14);
  }
  return top;
}

export function footer(g, W, H, M, f, size, y) {
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  font(g, 500, size, MONO);
  g.fillStyle = INK3;
  tracked(g, `#WRAPPED${f.year}`, M, y, size * 0.14);
  const site = '';
  tracked(g, site, W - M - trackedWidth(g, site, size * 0.14), y, size * 0.14);
}

/**
 * The 9:16 layout in two halves, so the loop (loop.js) can set the same type
 * over a moving picture. `storyType` draws the wordmark and the type, and
 * returns where the card goes and where the name was set.
 */
export function storyType(g, W, H, f, o = {}) {
  const M = 84;
  const wordY = o.wordY ?? 180;                      // the wordmark's baseline
  wordmark(g, M, wordY, 92, f.year);
  const rowsY = H - 310;
  const name = {};
  const top = typeBlock(g, f, M, o.bottom ?? rowsY - 84, W - M - (o.right ?? M), {
    maxOne: 300, maxTwo: 214, kicker: 25, kickerGap: 28, chip: 26, chipGap: 30,
  }, name);
  const room = top - 70 - (wordY + 70);              // between the wordmark and the eyebrow
  const ch = Math.max(240, Math.min(790, room));
  const cw = Math.min(W - 60, ch * 1.3);
  return { M, rowsY, name, card: { cx: W / 2, cy: wordY + 70 + room / 2, w: cw, h: ch } };
}

export function storyFacts(g, W, H, f, L, o = {}) {
  if (o.rows !== false) rows(g, L.M, L.rowsY, W - 2 * L.M, f.rows, 3, { labelSize: 21, valueSize: 62 });
  footer(g, W, H, L.M, f, 22, H - 84);
}

const LAYOUT = {
  // 9:16 — wordmark, the card, then the type set as large as the line allows.
  story(g, W, H, f, env) {
    const L = storyType(g, W, H, f);
    drawCard(g, env, f.type, L.card.cx, L.card.cy, L.card.w, L.card.h);
    storyFacts(g, W, H, f, L);
  },

  // 1:1 — the card moves to the top right; the type still owns the frame.
  square(g, W, H, f, env) {
    const M = 72;
    wordmark(g, M, 148, 78, f.year);
    const rowsY = H - 216;
    const top = typeBlock(g, f, M, rowsY - 56, W - 2 * M, {
      maxOne: 216, maxTwo: 150, kicker: 21, kickerGap: 22, chip: 21, chipGap: 22,
    });
    const room = top - 40 - 96;
    const ch = Math.max(200, Math.min(430, room));
    const cw = Math.min(560, ch * 1.3);
    drawCard(g, env, f.type, W - M - cw / 2 + 30, 96 + room / 2, cw, ch);
    rows(g, M, rowsY, W - 2 * M, f.rows, 3, { labelSize: 17, valueSize: 46 });
    footer(g, W, H, M, f, 18, H - 48);
  },
};

/**
 * Draw the poster.
 * @param facts  from posterFacts(): { year, type, name, chip, rows }
 * @param fmt    'story' | 'square'
 * @param env    { card?: (w, h, type) => HTMLCanvasElement | null }
 */
export function renderPoster(facts, fmt, env = {}) {
  const F = FORMATS[fmt] || FORMATS.story;
  const layout = LAYOUT[fmt] || LAYOUT.story;
  const c = document.createElement('canvas');
  c.width = F.w; c.height = F.h;
  const g = c.getContext('2d');
  const tall = F.h > F.w;
  g.drawImage(background(F.w, F.h, (facts.year % 7) + 0.3, tall ? [0.04, 0.2] : [0.22, 0.26]), 0, 0);
  // The lower half carries the type: take it all the way down to black.
  const wash = g.createLinearGradient(0, 0, 0, F.h);
  wash.addColorStop(0, 'rgba(6,5,4,.35)');
  wash.addColorStop(0.32, 'rgba(6,5,4,0)');
  wash.addColorStop(0.6, 'rgba(6,5,4,.55)');
  wash.addColorStop(1, 'rgba(6,5,4,.94)');
  g.fillStyle = wash; g.fillRect(0, 0, F.w, F.h);
  layout(g, F.w, F.h, facts, env);
  return c;
}

// ------------------------------------------------------------------ party

// How much of the box a card is rendered into the card itself fills (see `partyCard` in main.js).
const SEEN = 0.3;

/** Every player's card in a row, each raised by the rounds they won, with that count and their name under it. */
function podium(g, env, rows, x, y, w, h, tall) {
  const n = rows.length, cwid = w / n;
  const bw = Math.min(cwid * 1.24, tall ? 400 : 380), bh = bw / 1.3;        // the box a card is rendered into
  const vs = Math.min(tall ? 50 : 40, cwid * 0.2);                           // "2 rounds"
  const under = vs * 1.25 + 34;                                              // the figure and the name
  // Whoever won fewest stands at the foot and whoever won most at the top; the group sits in the middle of its space.
  const lo = Math.min(...rows.map((r) => r.won)), hi = Math.max(...rows.map((r) => r.won));
  const free = Math.max(0, h - under - 2 * SEEN * bh);
  const room = hi > lo ? Math.min(free, bh * 0.8) : 0;
  const foot = y + h - (free - room) / 2;
  rows.forEach((r, i) => {
    const cx = x + (i + 0.5) * cwid;
    const cy = foot - under - SEEN * bh - (hi > lo ? room * (r.won - lo) / (hi - lo) : 0);
    drawCard(g, env, r.type, cx, cy, bw, bh);
    const ly = cy + SEEN * bh + 18;
    g.textAlign = 'center'; g.textBaseline = 'top';
    font(g, 400, vs, SERIF, r.you ? 'italic' : '');
    g.fillStyle = r.you ? GOLD : INK;
    g.fillText(r.won === 1 ? '1 round' : `${r.won} rounds`, cx, ly);
    // The name is set as wide as its column allows, and no wider.
    const name = r.name.toUpperCase();
    const ns = Math.max(11, Math.min(tall ? 20 : 17, (cwid - 14) / (name.length * 0.7)));
    font(g, 500, ns, MONO);
    g.textAlign = 'left';
    g.fillStyle = r.you ? GOLD : INK2;
    tracked(g, name, cx - trackedWidth(g, name, ns * 0.1) / 2, ly + vs * 1.25, ns * 0.1);
  });
}

/** The titles as a list, bottom-aligned to `bottom`: name, then the title with its reason at the end of the line. Returns its top. */
function partyList(g, rows, x, bottom, w) {
  const n = rows.length, rh = Math.max(92, Math.min(150, 560 / n));
  // A name belongs to the title under it: the gap between them stays well under the gap to the row above.
  const label = rh < 110 ? 19 : 21, lead = label * 1.45, size = Math.min(64, rh - lead - 26);
  const top = bottom - n * rh;
  rows.forEach((r, i) => {
    const y = top + i * rh, base = y + lead + size * 0.84;
    g.textAlign = 'left'; g.textBaseline = 'top';
    font(g, 500, label, MONO);
    g.fillStyle = r.you ? GOLD : INK2;
    tracked(g, r.name.toUpperCase(), x, y, label * 0.12);
    g.textBaseline = 'alphabetic';
    font(g, 400, label * 1.15, SANS);
    const ww = g.measureText(r.why).width;
    g.textAlign = 'right'; g.fillStyle = INK2;
    g.fillText(r.why, x + w, base);
    g.textAlign = 'left';
    fit(g, r.title, w - ww - 36, size, 400, SERIF, r.you ? 'italic' : '');
    g.fillStyle = r.you ? GOLD : INK;
    g.fillText(r.title, x, base);
  });
  return top;
}

/** The titles as a grid, for the square: name, title, reason in each cell. Returns its top. */
function partyGrid(g, rows, x, bottom, w) {
  const n = rows.length, cols = n <= 3 ? n : n === 4 ? 2 : 3, lines = Math.ceil(n / cols);
  const cw = w / cols, rh = 122, top = bottom - lines * rh;
  rows.forEach((r, i) => {
    const cx = x + (i % cols) * cw, y = top + Math.floor(i / cols) * rh;
    g.textAlign = 'left'; g.textBaseline = 'top';
    font(g, 500, 17, MONO);
    g.fillStyle = r.you ? GOLD : INK2;
    tracked(g, r.name.toUpperCase(), cx, y, 17 * 0.12);
    g.textBaseline = 'alphabetic';
    fit(g, r.title, cw - 24, 44, 400, SERIF, r.you ? 'italic' : '');
    g.fillStyle = r.you ? GOLD : INK;
    g.fillText(r.title, cx, y + 17 * 1.75 + 37);
    font(g, 400, 19, SANS);
    g.fillStyle = INK2;
    g.fillText(r.why, cx, y + 17 * 1.75 + 37 + 28);
  });
  return top;
}

/**
 * A finished party, as a poster: every player's card (their type cut into it) raised by the rounds they won,
 * how many you called, and the title each left with.
 * @param f    from partyFacts() in party.js: { year, day, head, rows: [{ name, you, type, title, why, won }] }
 * @param fmt  'story' | 'square'
 * @param env  { card?: (w, h, type) => HTMLCanvasElement | null }
 */
export function renderPartyPoster(f, fmt, env = {}) {
  const F = FORMATS[fmt] || FORMATS.story;
  const W = F.w, H = F.h, tall = H > W;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(background(W, H, (f.year % 7) + 0.9, [0, tall ? 0.2 : 0.16]), 0, 0);
  const wash = g.createLinearGradient(0, 0, 0, H);
  wash.addColorStop(0, 'rgba(6,5,4,.35)');
  wash.addColorStop(0.3, 'rgba(6,5,4,0)');
  wash.addColorStop(0.56, 'rgba(6,5,4,.5)');
  wash.addColorStop(1, 'rgba(6,5,4,.94)');
  g.fillStyle = wash; g.fillRect(0, 0, W, H);

  const M = tall ? 84 : 72, inner = W - 2 * M, wordY = tall ? 180 : 148;
  wordmark(g, M, wordY, tall ? 92 : 78, f.year);
  const foot = tall ? H - 84 : H - 48;
  footer(g, W, H, M, f, tall ? 22 : 18, foot);

  // From the bottom up: the titles, how you did over them, the night it was over that, and the cards take what is
  // left. "Yeah, we slashed / last night." takes two lines on the tall poster and one across the square.
  const top = tall ? partyList(g, f.rows, M, foot - 86, inner) : partyGrid(g, f.rows, M, foot - 58, inner);
  const ss = tall ? 34 : 26, subTop = top - (tall ? 56 : 34) - ss;
  g.textAlign = 'left'; g.textBaseline = 'top';
  font(g, 400, ss, SANS);
  g.fillStyle = INK2;
  g.fillText(f.head, M, subTop);
  const lines = tall ? ['That’s a wrap', 'on last night.'] : [SLASHED];
  const hs = Math.min(...lines.map((l) => fit(g, l, inner, tall ? 132 : 84, 400, SERIF, 'italic'))), lh = hs * 1.02;
  const headTop = subTop - (tall ? 26 : 18) - lh * lines.length;
  g.save();
  g.textAlign = 'left'; g.textBaseline = 'top';
  font(g, 400, hs, SERIF, 'italic');
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = hs * 0.16; g.shadowOffsetY = hs * 0.03;
  g.fillStyle = GOLD;
  lines.forEach((l, i) => g.fillText(l, M - hs * 0.02, headTop + i * lh));
  g.restore();
  const ks = tall ? 25 : 21, kTop = headTop - (tall ? 28 : 20) - ks;
  g.textAlign = 'left'; g.textBaseline = 'top';
  kicker(g, `Wrapped Party · ${f.day}`, M, kTop, ks);

  const py = wordY + (tall ? 84 : 46);
  podium(g, env, f.rows, M, py, inner, kTop - (tall ? 56 : 30) - py, tall);
  return c;
}

const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, 'image/png'));

// ------------------------------------------------------------------ sheet

// The score is the same for everyone, so it is composed once and kept.
let scoreMade = null;
const getScore = () => (scoreMade = scoreMade || import('./score.js').then((m) => m.renderScore()).catch((err) => { scoreMade = null; throw err; }));

/**
 * Open the share sheet for the type poster.
 * @param {object} o
 *   Y      the year's data
 *   type   optional type id (defaults to the year's own)
 *   card   optional (w, h, type) => canvas | null: the real card, for the stills
 *   loop   optional { stage, dress?: (type) => (rig) => undo }: with it the sheet offers the ten-second video
 *   chapter optional { spec, stage, onRelease }: share one chapter of the reel instead of the type. Its image and
 *          its video are drawn by chapterloop.js from the live stage, which is borrowed until the sheet closes.
 *   party  optional, from partyFacts(): share a finished party instead (stills only; `card` then draws each player's card).
 *   pic    optional, from posterOf() (sharepic.js): share a picture from an answer instead, as a one-pager-style
 *          graphic (stills only: Post, Story and Square).
 */
export function openShare({ Y, type = null, card = null, loop = null, ring = null, chapter = null, party = null, pic = null, onClose = null, root = null }) {
  const facts = posterFacts(Y, type);
  // It opens on the loop wherever there is one (the picture moving, silent until a tap), unless less motion was asked for.
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { fmt: pic ? 'post' : (loop || chapter || (ring && ring.stage)) && !party && !calm ? 'loop' : 'story', blob: null, url: null, file: null };
  const ch = chapter ? { spec: chapter.spec, L: null } : null;
  // The year itself, with the stage to hand: the card in its wreath of the year's cards (ringloop.js), as the
  // pictures and the video alike. Without a stage it is the poster (renderPoster) and its card (loop.js).
  const rg = !ch && !party && !pic && ring && ring.stage ? { L: null } : null;
  const formats = pic ? PIC_FORMATS : loop || ch || rg ? { ...FORMATS, loop: { w: 1080, h: 1920, label: 'Loop' } } : FORMATS;
  const stem = `wrapped-${facts.year}-${pic ? pic.id : party ? 'party' : ch ? ch.spec.id : facts.type}`;
    const whose = `My ${facts.year}, wrapped`;
  const caption = pic ? pic.caption : party ? `${SLASHED} ${party.head} #Wrapped${facts.year}` : ch
    ? ch.spec.caption || `${ch.spec.kicker}: ${ch.spec.big}. ${whose}. #Wrapped${facts.year}`
    : `${whose}: ${facts.name}. #Wrapped${facts.year}`;
  const site = shareLink({ party: !!party, chapter: pic ? pic.chapter : ch ? ch.spec.link || ch.spec.id : null, type: pic ? null : facts.type });
  const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  // The chapter's piece: one player for its stills and its loop.
  const chapterLoop = async (scale) => {
    if (!ch.L) {
      const { ChapterLoop } = await import('./chapterloop.js');
      if (!ch.L) ch.L = new ChapterLoop({ spec: ch.spec, year: facts.year, stage: chapter.stage, scale, onRelease: chapter.onRelease });
    }
    return ch.L;
  };
  const ringLoop = async (scale) => {
    if (!rg.L) {
      const { RingLoop } = await import('./ringloop.js');
      if (!rg.L) rg.L = new RingLoop({ facts, stage: ring.stage, dress: ring.dress ? ring.dress(facts.type) : null, scale, onRelease: ring.onRelease });
    }
    return rg.L;
  };
  // The loop: its player, its clock, and the film once it has been made.
  const live = { L: null, T: 10, scale: 0.5, raf: 0, t0: 0, a0: 0, ac: null, src: null, gain: null, on: false, still: false, busy: false, ctl: null, blob: null, url: null, file: null };

  const wrapEl = document.createElement('div');
  wrapEl.className = 'sheet-backdrop';
  wrapEl.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${pic ? `Share ${esc(pic.title)}` : party ? 'Share this party' : ch ? (ch.spec.what || 'Share this chapter') : 'Share your type'}">
      <div class="sheet-head">
        <h3>Share</h3>
        <button class="link quiet" data-act="close">Done</button>
      </div>
      <div class="preview"><img alt="Preview of your share image"><div class="spin"></div><button class="sound" data-act="sound" aria-pressed="false" hidden>Play</button></div>
      <div class="seg" role="tablist">${Object.entries(formats).map(([k, f]) => `<button role="tab" data-fmt="${k}" class="${k === state.fmt ? 'on' : ''}" aria-selected="${k === state.fmt}">${f.label}</button>`).join('')}</div>
      <div class="sheet-actions">
        <button class="cta gold" data-act="send"><span>Share</span></button>
        <button class="cta" data-act="save"><span>Save</span></button>
      </div>
      <div class="sheet-social">
        <button class="link quiet" data-act="x">Post on X</button>
        <button class="link quiet" data-act="ig">Instagram</button>
      </div>
      <p class="sheet-note" aria-live="polite"></p>
    </div>`;
  // In the slash menu's panel, as one of its pages (the menu's Back is its Done); without a menu, over the screen.
  let D = null, closed = false;
  if (!root) {
    D = dock({ kicker: 'Share', label: wrapEl.firstElementChild.getAttribute('aria-label'), onBack: () => close() });
    root = D ? D.root : document.getElementById('sheet-root');
  }
  if (D) wrapEl.classList.add('docked');
  root.appendChild(wrapEl);
  const img = wrapEl.querySelector('img');
  const preview = wrapEl.querySelector('.preview');
  const note = wrapEl.querySelector('.sheet-note');
  const sendB = wrapEl.querySelector('[data-act="send"]');
  const saveB = wrapEl.querySelector('[data-act="save"]');
  const soundB = wrapEl.querySelector('[data-act="sound"]');
  requestAnimationFrame(() => wrapEl.classList.add('on'));

  const isLoop = () => state.fmt === 'loop';
  const mine = () => (isLoop() ? live : state);              // whichever file the buttons act on
  const canShareFiles = () => {
    const f = mine().file;
    try { return !!(f && navigator.canShare && navigator.canShare({ files: [f] })); } catch (_) { return false; }
  };

  function buttons() {
    const label = sendB.querySelector('span');
    if (!isLoop()) { label.textContent = canShareFiles() ? 'Share' : 'Copy'; saveB.hidden = false; return; }
    if (live.busy) { label.textContent = 'Stop'; saveB.hidden = true; }
    else if (live.file) { label.textContent = canShareFiles() ? 'Share' : 'Save'; saveB.hidden = !canShareFiles(); }
    else { label.textContent = 'Make video'; saveB.hidden = true; }
  }

  let job = 0;
  async function draw() {
    const mineJob = job + 1;
    try { await drawNow(); } catch (err) {
      // (A phone short of memory can refuse the picture: say so, rather than a spinner that never stops.)
      if (mineJob !== job) return;
      console.warn('[slashed] the picture could not be made:', err);
      preview.classList.remove('busy');
      note.textContent = 'The picture could not be made. Try again.';
      buttons();
    }
  }
  async function drawNow() {
    const mineJob = ++job;
    preview.classList.add('busy');
    preview.dataset.fmt = state.fmt;
    await fontsReady();
    await new Promise((r) => setTimeout(r, 0));
    if (mineJob !== job) return;
    let canvas;
    if (ch) {
      const L = await chapterLoop(live.scale);
      if (mineJob !== job) return;
      canvas = L.still(state.fmt);
    } else if (rg) {
      const L = await ringLoop(live.scale);
      if (mineJob !== job) return;
      canvas = L.still(state.fmt);
    } else if (pic) {
      await posterReady();
      if (mineJob !== job) return;
      canvas = renderPicPoster(pic, state.fmt);
    } else if (party) canvas = renderPartyPoster(party, state.fmt, { card });
    else canvas = renderPoster(facts, state.fmt, { card });
    const blob = canvas ? await toBlob(canvas) : null;
    if (mineJob !== job) return;
    if (!blob) throw new Error('no picture');
    if (state.url) URL.revokeObjectURL(state.url);
    state.blob = blob;
    state.url = URL.createObjectURL(blob);
    state.file = new File([blob], `${stem}-${state.fmt}.png`, { type: 'image/png' });
    img.src = state.url;
    preview.classList.remove('busy');
    buttons();
  }

  // ---- the loop

  // Where the loop is, in seconds. With the sound on, the sound's clock leads and the picture follows it.
  const clock = () => (live.on && live.ac ? live.ac.currentTime - live.a0 : performance.now() / 1000 - live.t0);

  function run() {
    cancelAnimationFrame(live.raf);
    const step = () => {
      if (!isLoop() || !live.L) return;
      if (!live.busy) live.L.draw(live.still ? 0 : clock());
      live.raf = requestAnimationFrame(step);
    };
    live.raf = requestAnimationFrame(step);
  }

  async function showLoop() {
    const mineJob = ++job;
    preview.dataset.fmt = 'loop';
    soundB.hidden = !calm;                                    // only someone who asked for less motion gets a Play control
    buttons();
    if (!live.L) {
      preview.classList.add('busy');
      await fontsReady();
      const { Loop, LOOP } = await import('./loop.js');
      if (ch) await chapterLoop(0.5);
      if (rg) await ringLoop(0.5);
      if (mineJob !== job || live.L) return;
      const h = preview.clientHeight || 480;
      live.T = LOOP.T;
      live.scale = Math.max(0.35, Math.min(1, (h * Math.min(2, window.devicePixelRatio || 1)) / LOOP.h));
      try {
        if (ch) { live.L = ch.L; live.L.format('story', live.scale); }
        else if (rg) { live.L = rg.L; live.L.format('story', live.scale); }
        else live.L = new Loop({ facts, stage: loop.stage, dress: loop.dress ? loop.dress(facts.type) : null, scale: live.scale });
      } catch (err) {
        console.warn('[slashed] the loop could not start:', err);
        preview.classList.remove('busy');
        note.textContent = 'The video is not available on this device.';
        return;
      }
      live.L.canvas.setAttribute('role', 'img');
      live.L.canvas.setAttribute('aria-label', ch
        ? `Preview of your ten-second share video: ${ch.spec.kicker}, ${ch.spec.big}`
        : rg ? `Preview of your ten-second share video: your ${facts.name} card in a ring of the year's cards`
        : `Preview of your ten-second share video: the ${facts.name} card over silver dunes`);
      preview.insertBefore(live.L.canvas, img);
      // Someone who has asked for less motion gets the first frame, and the loop when they ask for it.
      live.still = calm;
      if (calm) soundB.textContent = 'Play';
    }
    preview.classList.remove('busy');
    live.t0 = performance.now() / 1000;
    run();
  }

  async function sound(on) {
    const ac = live.ac;
    if (!on) {
      if (!live.on) return;
      live.t0 = performance.now() / 1000 - clock();          // the picture carries on from where the sound was
      live.on = false;
      if (calm) live.still = true;                            // back to the first frame for someone who asked for less motion
      try { live.gain.gain.setTargetAtTime(0, ac.currentTime, 0.03); live.src.stop(ac.currentTime + 0.25); } catch (_) { /* already stopped */ }
      soundB.textContent = 'Play'; soundB.setAttribute('aria-pressed', 'false');
      return;
    }
    soundB.textContent = 'Composing';
    let buf;
    try { buf = await getScore(); } catch (err) { console.warn('[slashed] no score:', err); soundB.textContent = 'No sound here'; return; }
    if (!isLoop() || !live.L || live.busy || live.on) { if (!live.on) soundB.textContent = 'Play'; return; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = ac.createGain(); g.gain.value = 0;
    src.connect(g); g.connect(ac.destination);
    live.still = false;
    const at = ((clock() % live.T) + live.T) % live.T;       // start the sound where the picture is
    src.start(0, at);
    live.a0 = ac.currentTime - at;
    g.gain.setTargetAtTime(0.9, ac.currentTime, 0.04);
    live.src = src; live.gain = g; live.on = true;
    soundB.textContent = 'Stop'; soundB.setAttribute('aria-pressed', 'true');
  }

  /** Make and wake the audio. Only works inside a tap. */
  function wake() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!live.ac) { asPlayback(); live.ac = new AC(); }
    live.ac.resume();
    return true;
  }

  function toggleSound() {
    if (live.busy) return;
    if (live.on) return sound(false);
    if (!wake()) { soundB.textContent = 'No sound here'; return; }
    if (live.still) { live.still = false; live.t0 = performance.now() / 1000; }   // from the first frame
    sound(true);
  }

  async function makeFilm() {
    if (live.busy || !live.L) return;
    live.busy = true;
    live.ctl = new AbortController();
    let heard = false;
    buttons();
    try {
      const { film, canFilm } = await import('./film.js');
      if (!(await canFilm())) { note.textContent = 'This browser cannot make the video. Story and Square save as images.'; return; }
      heard = live.on;
      if (live.on) await sound(false);
      note.textContent = 'Composing the score';
      let score = null;
      try { score = await getScore(); } catch (_) { score = null; }
      live.L.resize(1);
      const out = await film({
        loop: live.L, score, signal: live.ctl.signal,
        onProgress: (p) => { note.textContent = `Rendering ${Math.round(p * 100)}%`; },
      });
      if (live.url) URL.revokeObjectURL(live.url);
      live.blob = out.blob;
      live.url = URL.createObjectURL(out.blob);
      live.file = new File([out.blob], `${stem}-loop.mp4`, { type: 'video/mp4' });
      note.textContent = out.sound ? 'Your video is ready.' : 'Your video is ready. This browser could not add the sound.';
    } catch (err) {
      if (!err || err.name !== 'AbortError') { console.warn('[slashed] the video could not be made:', err); note.textContent = 'The video could not be made on this device.'; }
      else note.textContent = '';
    } finally {
      live.busy = false; live.ctl = null;
      if (live.L) { live.L.resize(live.scale); live.t0 = performance.now() / 1000; }
      buttons();
      if (heard && isLoop() && live.L) sound(true);           // the preview's score was stopped for the render
    }
  }

  function leaveLoop() {
    cancelAnimationFrame(live.raf);
    if (live.ctl) live.ctl.abort();
    if (live.on) sound(false);
    soundB.hidden = true;
  }

  // ---- what the buttons do

  function save() {
    const m = mine();
    if (!m.url) return;
    const a = document.createElement('a');
    a.href = m.url; a.download = m.file.name;
    document.body.appendChild(a); a.click(); a.remove();
    note.textContent = 'Saved to your downloads.';
    fx('saved');
  }

  async function send() {
    if (isLoop()) {
      if (live.busy) { if (live.ctl) live.ctl.abort(); return; }
      if (!live.file) return makeFilm();
    }
    const m = mine();
    if (!m.file) return;
    if (canShareFiles()) {
      try {
        await navigator.share({ files: [m.file], title: `Wrapped ${facts.year}`, text: caption });
      } catch (err) {
        // (After the wait the tap is spent, and a phone would ignore a download now: on a desk it still saves.)
        if (err && err.name !== 'AbortError') {
          if (matchMedia('(pointer: coarse)').matches) note.textContent = 'The share sheet did not open. Tap again.';
          else save();
        }
      }
      return;
    }
    if (isLoop()) return save();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': state.blob })]);
      note.textContent = 'Image copied. Paste it anywhere.';
      fx('saved');
    } catch (_) {
      save();
    }
  }

  /**
   * Straight to X or Instagram. A phone hands the file to the system's share sheet, the only door a web page has
   * into another app. A computer has no such door: the image is copied (or the file saved) and the site opened,
   * with the words already written where the site takes them.
   */
  async function social(where) {
    const name = where === 'x' ? 'X' : 'Instagram';
    if (isLoop()) {
      if (live.busy) return;
      if (!live.file) {
        await makeFilm();
        if (live.file) note.textContent = `Your video is ready. Tap ${name} again to post it.`;   // a new tap: the first is long spent
        return;
      }
    }
    const m = mine();
    if (!m.file) return;
    if (touch && canShareFiles()) {
      try { await navigator.share(where === 'x' ? { files: [m.file], text: caption } : { files: [m.file] }); }
      catch (err) { if (err && err.name !== 'AbortError') save(); }
      return;
    }
    let how = null;
    if (!isLoop() && where === 'x' && navigator.clipboard && window.ClipboardItem) {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': state.blob })]); how = 'Image copied. Paste it into your post.'; fx('saved'); } catch (_) { how = null; }
    }
    if (!how) { save(); how = where === 'x' ? 'Saved. Attach it to your post.' : 'Saved. Add it to a post or a story from your downloads.'; }
    const url = where === 'x' ? `https://x.com/intent/post?text=${encodeURIComponent(`${caption} ${site}`)}` : 'https://www.instagram.com/';
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch (_) { /* not ours to touch */ } note.textContent = how; }
    else {
      // The browser kept the new tab shut: leave the door in reach.
      note.textContent = `${how} `;
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = `Open ${name}`;
      note.appendChild(a);
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    job++;
    leaveLoop();
    if (onClose) { onClose(); onClose = null; }
    // A chapter's piece has the stage: give it back now, not when the sheet has finished leaving.
    if (ch && ch.L) { ch.L.destroy(); ch.L = null; live.L = null; }
    if (rg && rg.L) { rg.L.destroy(); rg.L = null; live.L = null; }
    else if (rg && ring.onRelease) ring.onRelease();       // (closed before it had borrowed the stage: give it back all the same)
    wrapEl.classList.remove('on');
    window.removeEventListener('keydown', onKey);
    if (D) D.leave();
    setTimeout(() => {
      wrapEl.remove();
      if (state.url) URL.revokeObjectURL(state.url);
      if (live.url) URL.revokeObjectURL(live.url);
      if (live.L) { live.L.destroy(); live.L = null; }
      if (live.ac) { live.ac.close().catch(() => {}); live.ac = null; }
    }, 320);
  }
  const onKey = (e) => { if (e.key === 'Escape' && !D) close(); };   // (docked, the menu's own Escape is its Back)
  window.addEventListener('keydown', onKey);

  wrapEl.addEventListener('click', (e) => {
    if (e.target === wrapEl && !D) return close();
    const f = e.target.closest('[role="tab"]');              // not '[data-fmt]': the preview carries one too
    const a = e.target.closest('[data-act]');
    if (f) {
      if (f.dataset.fmt === state.fmt) return;
      if (isLoop()) leaveLoop();
      state.fmt = f.dataset.fmt;
      note.textContent = '';
      wrapEl.querySelectorAll('[role="tab"]').forEach((b) => { b.classList.toggle('on', b === f); b.setAttribute('aria-selected', String(b === f)); });
      if (isLoop()) {
        // The loop plays with its score. This tap is what lets it: the audio has to be woken here, not later.
        const heard = !calm && wake();
        showLoop().then(() => { if (heard && isLoop() && !live.on) sound(true); });
      } else draw();
    } else if (a) {
      if (a.dataset.act === 'close') close();
      else if (a.dataset.act === 'save') save();
      else if (a.dataset.act === 'send') send();
      else if (a.dataset.act === 'sound') toggleSound();
      else if (a.dataset.act === 'x' || a.dataset.act === 'ig') social(a.dataset.act);
    } else if (isLoop() && live.L && preview.contains(e.target)) {
      toggleSound();                                          // a tap on the picture quiets it, and brings it back (the spinner's layer lies over the canvas, so ask the preview)
    }
  });

  if (isLoop()) showLoop(); else draw();
  return { close, live };
}
