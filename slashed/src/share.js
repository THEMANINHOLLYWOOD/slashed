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

import { FONT, fontsReady } from './util.js';
import { posterFacts } from './chapters.js';
import { Dunes } from './dunes.js';

const SANS = FONT.sans;
const SERIF = FONT.display;
const MONO = FONT.mono;
const BG = '#060504';
const INK = '#f5efe2';
const INK2 = 'rgba(245,239,226,.6)';
const INK3 = 'rgba(245,239,226,.38)';
const GOLD = '#f0bf52';

export const FORMATS = {
  story: { w: 1080, h: 1920, label: 'Story' },
  square: { w: 1080, h: 1080, label: 'Square' },
};

// ------------------------------------------------------------------ drawing

// Near-black, dim gold dunes lit from the side the card sits on, heavy vignette.
const bgCache = new Map();
function background(w, h, seed, focus) {
  const key = `${w}x${h}:${seed}`;
  if (bgCache.has(key)) return bgCache.get(key);
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const g = out.getContext('2d');
  g.fillStyle = BG;
  g.fillRect(0, 0, w, h);

  const gl = document.createElement('canvas');
  const dunes = new Dunes(gl, { auto: false, preserve: true, grain: 0.02, seed });
  if (dunes.dead) {
    const cx = w * (0.5 + focus[0]), cy = h * (0.5 - focus[1]);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.5);
    gr.addColorStop(0, 'rgba(120,86,16,.34)'); gr.addColorStop(0.5, 'rgba(60,42,9,.14)'); gr.addColorStop(1, 'rgba(6,5,4,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  } else {
    dunes.resize(w, h);
    dunes.mood({ horizon: 0.72, swell: 1.05, sun: focus[0] < 0 ? -0.6 : 0.6, gain: 0.34 }, true);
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

function font(g, weight, size, fam = SANS, style = '') {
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

function tracked(g, text, x, y, sp) {
  let cx = x;
  for (const ch of text) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + sp; }
  return cx - x - sp;
}

function trackedWidth(g, text, sp) {
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width + sp;
  return w - sp;
}

/** "Slashed ’26": the product wordmark, cut by a gold slash. */
function wordmark(g, x, y, size, year) {
  g.save();
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  font(g, 400, size, SERIF);
  g.fillStyle = INK;
  g.fillText('Slashed', x, y);
  const w = g.measureText('Slashed').width;
  g.strokeStyle = GOLD; g.lineCap = 'round'; g.lineWidth = Math.max(2, size * 0.035);
  g.beginPath(); g.moveTo(x - size * 0.1, y - size * 0.1); g.lineTo(x + w + size * 0.1, y - size * 0.44); g.stroke();
  font(g, 400, size * 0.62, SERIF, 'italic');
  g.fillStyle = GOLD;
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
  gr.addColorStop(0, 'rgba(255,206,120,.10)'); gr.addColorStop(1, 'rgba(255,206,120,0)');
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
function kicker(g, text, x, y, size) {
  font(g, 500, size, MONO);
  g.fillStyle = GOLD;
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
function typeBlock(g, f, x, bottom, maxW, o) {
  const name = setName(g, f.name, maxW, o.maxOne, o.maxTwo);
  const nameH = (name.lines.length - 1) * name.lh + name.size;
  const chipH = f.chip ? o.chipGap + o.chip : 0;
  const top = bottom - (o.kicker + o.kickerGap + nameH + chipH);

  g.textAlign = 'left'; g.textBaseline = 'top';
  kicker(g, `My ${f.year} type`, x, top, o.kicker);

  const ny = top + o.kicker + o.kickerGap;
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

function footer(g, W, H, M, f, size, y) {
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  font(g, 500, size, MONO);
  g.fillStyle = INK3;
  tracked(g, `#SLASHED${f.year}`, M, y, size * 0.14);
  const site = 'SLASH.COM';
  tracked(g, site, W - M - trackedWidth(g, site, size * 0.14), y, size * 0.14);
}

const LAYOUT = {
  // 9:16 — wordmark, the card, then the type set as large as the line allows.
  story(g, W, H, f, env) {
    const M = 84;
    wordmark(g, M, 180, 92, f.year);
    const rowsY = H - 310;
    const top = typeBlock(g, f, M, rowsY - 84, W - 2 * M, {
      maxOne: 300, maxTwo: 214, kicker: 25, kickerGap: 28, chip: 26, chipGap: 30,
    });
    const room = top - 70 - 250;                       // between the wordmark and the eyebrow
    const ch = Math.max(240, Math.min(790, room));
    const cw = Math.min(W - 60, ch * 1.3);
    drawCard(g, env, f.type, W / 2, 250 + room / 2, cw, ch);
    rows(g, M, rowsY, W - 2 * M, f.rows, 3, { labelSize: 21, valueSize: 62 });
    footer(g, W, H, M, f, 22, H - 84);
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

const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, 'image/png'));

// ------------------------------------------------------------------ sheet

/**
 * Open the share sheet for the type poster.
 * @param {object} o  { Y, type?: string, card?: (w, h, type) => canvas | null, root?: HTMLElement }
 */
export function openShare({ Y, type = null, card = null, root = document.getElementById('sheet-root') }) {
  const facts = posterFacts(Y, type);
  const state = { fmt: 'story', blob: null, url: null, file: null };

  const wrapEl = document.createElement('div');
  wrapEl.className = 'sheet-backdrop';
  wrapEl.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Share your type">
      <div class="sheet-head">
        <h3>Share</h3>
        <button class="link quiet" data-act="close">Done</button>
      </div>
      <div class="preview"><img alt="Preview of your share image"><div class="spin"></div></div>
      <div class="seg" role="tablist">${Object.entries(FORMATS).map(([k, f]) => `<button role="tab" data-fmt="${k}" class="${k === state.fmt ? 'on' : ''}" aria-selected="${k === state.fmt}">${f.label}</button>`).join('')}</div>
      <div class="sheet-actions">
        <button class="cta gold" data-act="send"><span>Share</span></button>
        <button class="cta" data-act="save"><span>Save</span></button>
      </div>
      <p class="sheet-note" aria-live="polite"></p>
    </div>`;
  root.appendChild(wrapEl);
  const img = wrapEl.querySelector('img');
  const preview = wrapEl.querySelector('.preview');
  const note = wrapEl.querySelector('.sheet-note');
  requestAnimationFrame(() => wrapEl.classList.add('on'));

  const canShareFiles = () => {
    try { return !!(state.file && navigator.canShare && navigator.canShare({ files: [state.file] })); } catch (_) { return false; }
  };

  let job = 0;
  async function draw() {
    const mine = ++job;
    preview.classList.add('busy');
    preview.dataset.fmt = state.fmt;
    await fontsReady();
    await new Promise((r) => setTimeout(r, 0));
    if (mine !== job) return;
    const canvas = renderPoster(facts, state.fmt, { card });
    const blob = await toBlob(canvas);
    if (mine !== job || !blob) return;
    if (state.url) URL.revokeObjectURL(state.url);
    state.blob = blob;
    state.url = URL.createObjectURL(blob);
    state.file = new File([blob], `slashed-${facts.year}-${facts.type}-${state.fmt}.png`, { type: 'image/png' });
    img.src = state.url;
    preview.classList.remove('busy');
    wrapEl.querySelector('[data-act="send"] span').textContent = canShareFiles() ? 'Share' : 'Copy';
  }

  function save() {
    if (!state.url) return;
    const a = document.createElement('a');
    a.href = state.url; a.download = state.file.name;
    document.body.appendChild(a); a.click(); a.remove();
    note.textContent = 'Saved to your downloads.';
  }

  async function send() {
    if (!state.file) return;
    if (canShareFiles()) {
      try {
        await navigator.share({ files: [state.file], title: `Slashed ${facts.year}`, text: `My ${facts.year} on Slash: ${facts.name}. #Slashed${facts.year}` });
      } catch (err) {
        if (err && err.name !== 'AbortError') save();
      }
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': state.blob })]);
      note.textContent = 'Image copied. Paste it anywhere.';
    } catch (_) {
      save();
    }
  }

  function close() {
    job++;
    wrapEl.classList.remove('on');
    window.removeEventListener('keydown', onKey);
    setTimeout(() => { wrapEl.remove(); if (state.url) URL.revokeObjectURL(state.url); }, 320);
  }
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);

  wrapEl.addEventListener('click', (e) => {
    if (e.target === wrapEl) return close();
    const f = e.target.closest('[data-fmt]');
    const a = e.target.closest('[data-act]');
    if (f) {
      state.fmt = f.dataset.fmt;
      wrapEl.querySelectorAll('[data-fmt]').forEach((b) => { b.classList.toggle('on', b === f); b.setAttribute('aria-selected', String(b === f)); });
      draw();
    } else if (a) {
      if (a.dataset.act === 'close') close();
      else if (a.dataset.act === 'save') save();
      else if (a.dataset.act === 'send') send();
    }
  });

  draw();
  return { close };
}
