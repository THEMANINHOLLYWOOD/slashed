// Slashed — any picture an answer draws, made into a graphic to post.
//
// The pictures under an answer (Ask's, viz.js; the overview's, lens.js: a figure along the year, columns, ranked
// bars, a whole and its parts, this year against the last, one figure set large) can each go out as an image, in the
// manner of Slash's one-pagers (the approved Affiliate World sheets): a white page; the Slash wordmark top left in
// liquid gold with a small label in spaced capitals across from it; one hairline weight; a lead label, the headline
// in the display face, and the big figures in liquid gold with a caption under each, halves parted by a hairline;
// the picture itself drawn as the page draws it, in warm neutrals with the highest in the gold, or as a ruled list
// opened by the one stronger gold rule; and the disclosure at the foot, word for word. The share sheet (share.js)
// draws it at three sizes, Post (4:5), Story (9:16) and Square, and hands it on as it does every other piece.
//
// Everything on it is read from the year the page already has; nothing is typed in by a model. The headline is the
// picture's own name, and every figure appears once.
//
// What never goes out: merchant names and wire amounts. The vendors picture is not offered, nor a free-form chart
// whose words name a merchant, a vendor or a wire. Nor, for now, anything that names Treasury yield: its disclosure
// (the Atomic text) is not in the site yet, and it is not ours to write.
//
//   const P = posterOf(Y, pic)       // pic: lens.js `rec.pic`, or fromShow(Y, show) for an answer in Ask. null: not to share
//   await posterReady()              // the wordmark, the gold and the type, once
//   const canvas = renderPicPoster(P, 'post' | 'story' | 'square')
//   P.caption                        // the words to post with it

import { FONT, usdShort, num, pct, fontsReady } from './util.js';
import { MONTHS } from './data.js';
import { VIEWS, FIGURES, tidy } from './viz.js';
import { BY } from './track.js';
import { reach } from './yearchart.js';

const SERIF = FONT.display, SANS = FONT.sans;

// The one-pager's colours (measured off the approved sheets: toolkit/kit/sheet.css in the slash-design skill).
const C = {
  paper: '#FFFFFF', ink: '#45290A', label: '#6B400F', body: '#635C54', legal: '#857C72',
  rule: '#D4C9BA', ruleGold: '#B89A68', goldSolid: '#8A5C14',
  // The bars that are not the highest: a warm body under a deeper top edge, as the overview's bars are drawn.
  bar: '#F0E9DE', edge: '#CDB792', dense: '#E2D6C3', split: ['#D9C7A6', '#E9DFCE', '#F2ECE2'],
};

// The disclosure, word for word (the Design Masterfile's base line, and the card line wherever cashback is named).
const DISCLOSE = 'Slash Financial, Inc. is a fintech company, not a bank. Banking services are provided by Column N.A., Member FDIC.';
const CARD = 'The Slash Platinum Card is a Visa® charge card issued by Column N.A., pursuant to a license from Visa.';

export const PIC_FORMATS = {
  post: { w: 1080, h: 1350, label: 'Post' },
  story: { w: 1080, h: 1920, label: 'Story' },
  square: { w: 1080, h: 1080, label: 'Square' },
};
// Sizes by format, in px. The sheet's sizes are scaled to a 1080 frame and the small type is raised, so the
// labels and the disclosure still read on a phone (never under 12.5px, the paid-ad floor). A story keeps clear of
// the bands a feed lays its own controls over, top and bottom.
const SIZE = {
  post: { M: 72, top: 72, bottom: 64, mark: 46, cap: 19, head: 84, fig: 150, sub: 25, row: 44, val: 28, legal: 16, k: 1 },
  story: { M: 72, top: 172, bottom: 156, mark: 52, cap: 21, head: 100, fig: 188, sub: 28, row: 50, val: 31, legal: 17, k: 1.25 },
  square: { M: 64, top: 58, bottom: 52, mark: 40, cap: 17, head: 66, fig: 116, sub: 22, row: 36, val: 24, legal: 14, k: 0.78 },
};

const FMT = {
  usd: (v) => usdShort(v), count: (v) => num(v), share: (v) => pct(v, v < 0.1 ? 1 : 0),
  hours: (v) => `${v >= 10 ? num(v) : Math.round(v * 10) / 10}h`, miles: (v) => `${num(v)} mi`,
};
const fmt = (unit, v) => (FMT[unit] || FMT.count)(v);
const change = (a, b) => { const d = a / b - 1; return d >= 1 ? `${(d + 1).toFixed(1)}×` : `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}%`; };
const cap1 = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const sum = (a) => a.reduce((s, v) => s + v, 0);
const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);

// ------------------------------------------------------------------ what goes on it

/** An answer in Ask ({ view, focus } | { figure } | { chart }) as a picture, as lens.js keeps one. */
export function fromShow(Y, show = {}) {
  if (show.figure && FIGURES[show.figure]) return { kind: 'figure', F: FIGURES[show.figure](Y), id: show.figure };
  if (show.chart) { const D = tidy(show.chart); return D ? { kind: 'view', D, id: 'chart', focus: null } : null; }
  if (!VIEWS[show.view]) return null;
  const D = VIEWS[show.view](Y);
  if (!D || !D.items || !D.items.length) return null;
  const f = String(show.focus || '').toLowerCase();
  const i = f ? D.items.findIndex((x) => x.long.toLowerCase().includes(f) || x.label.toLowerCase() === f || f.includes(x.long.toLowerCase())) : -1;
  return { kind: 'view', D, id: show.view, focus: i >= 0 ? i : null };
}

/**
 * The poster of a picture: { title, kicker, figs[{ v, c }], chart, cash, caption, year }, or null when it is not to
 * be shared (see the head of this file).
 */
export function posterOf(Y, pic) {
  if (!Y || !pic) return null;
  let P = null;
  try {
    if (pic.kind === 'series') P = ofSeries(Y, pic);
    else if (pic.kind === 'figure') P = ofFigure(Y, pic);
    else if (pic.kind === 'view') P = ofView(Y, pic);
  } catch (_) { P = null; }
  if (!P) return null;
  const words = [P.title, ...P.figs.map((f) => f.c), ...(P.chart && P.chart.items ? P.chart.items.map((x) => x.label || '') : [])];
  if (!clean(Y, words, P.values || [], pic.id === 'chart')) return null;
  P.year = Y.year;
  P.kicker = `My ${Y.year} on Slash`;
  P.cash = /cashback|came back/i.test(words.join(' '));
  P.caption = `${P.title}. My ${Y.year} on Slash. #Slashed${Y.year}`;
  P.chapter = pic.chapter || (pic.D && pic.D.chapter) || (pic.S && pic.S.chapter) || null;
  P.id = pic.id || (pic.S ? `${pic.S.id}-${pic.S.scale}` : pic.kind);
  return P;
}

/** No merchant, vendor or wire, and nothing on Treasury yield (its disclosure is not here). */
function clean(Y, words, values, free) {
  const text = words.join('\n').toLowerCase();
  if (/\bwires?\b|treasury|\byields?\b/.test(text)) return false;
  const wires = Y.wires ? [Y.wires.in, Y.wires.out] : [];
  if (values.some((v) => wires.includes(v))) return false;
  if (free) {
    if (/vendor|merchant|payee|paid to/.test(text)) return false;
    const names = (Y.merchants || []).flatMap((m) => [m.name, m.short]).filter((s) => s && s.length >= 3);
    const esc = (s) => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (names.some((n) => new RegExp(`(^|\\W)${esc(n)}(\\W|$)`).test(text))) return false;
  }
  return true;
}

/** A figure followed through the year (the overview's chart, lent to an answer). */
function ofSeries(Y, pic) {
  const S = pic.S, v = S.values, D = Y.daily.length;
  const m = pic.focus != null ? pic.focus : argmax(v), at = S.periods[m];
  const prev = pic.against && S.prev ? S.prev : null;
  const figs = [{ v: fmt(S.unit, v[m]), c: pic.focus != null ? cap1(at.long) : cap1(`the most ${at.at}`) }];
  if (prev && S.sums) figs.push({ v: change(sum(v), sum(prev)), c: `On ${Y.year - 1}` });
  else if (S.sums) figs.push({ v: fmt(S.unit, sum(v)), c: `Across ${Y.year}` });
  else figs.push({ v: fmt(S.unit, sum(v) / v.length), c: 'On average' });
  const top = reach(prev ? v.concat(prev) : v, v.length) || 1;
  const n = v.length, c = S.periods.map((p) => (p.t0 + p.t1) / 2 / D);
  let axis;
  if (n <= 12) axis = c.map((x, i) => ({ c: x, text: S.scale === 'quarter' ? `Q${i + 1}` : MONTHS[i] || '', lit: i === m }));
  else {
    const ms = Y.monthStart, end = (k) => (k < 11 ? ms[k + 1] : D), lit = S.periods[m].t0;
    axis = MONTHS.map((text, k) => ({ c: (ms[k] + end(k)) / 2 / D, text, lit: lit >= ms[k] && lit < end(k) }));
  }
  return {
    title: prev ? `${S.title}, ${Y.year} against ${Y.year - 1}` : `${S.title}, ${BY[S.scale]}`, figs, values: v,
    chart: { type: 'cols', items: v.map((x, i) => ({ c: c[i], h: x / top, pk: i === m })), prev: prev ? prev.map((x) => x / top) : null, was: String(Y.year - 1), axis },
  };
}

/** One figure, when one figure is the answer. */
function ofFigure(Y, pic) {
  const F = pic.F, sp = F.spark && F.spark.length > 2 ? F.spark : null;
  let chart = null;
  if (sp) {
    const top = reach(sp, sp.length) || 1, n = sp.length, pk = argmax(sp);
    chart = { type: 'cols', items: sp.map((x, i) => ({ c: (i + 0.5) / n, h: x / top, pk: i === pk })), prev: null,
      axis: n === 12 ? MONTHS.map((text, i) => ({ c: (i + 0.5) / 12, text, lit: i === pk })) : [] };
  }
  return { title: cap1(F.label), figs: [{ v: F.value, c: '' }], chart, values: sp || [] };
}

/** One of the page's pictures: columns, ranked bars, a split, or this year against the last. */
function ofView(Y, pic) {
  const D = pic.D, id = pic.id, items = D.items;
  if (id === 'vendors' || !items.length) return null;
  const values = items.map((x) => x.value);
  if (D.kind === 'pairs') {
    const x0 = items[0], figs = [{ v: fmt(x0.unit, x0.value), c: `${x0.label} in ${Y.year}` }];
    if (x0.prev) figs.push({ v: change(x0.value, x0.prev), c: `On ${fmt(x0.unit, x0.prev)} in ${D.years[1]}` });
    const rows = items.slice(1).map((x) => {
      const m = Math.max(x.value, x.prev || 0, 1e-9);
      return { label: x.label, value: fmt(x.unit, x.value), note: x.prev ? change(x.value, x.prev) : '', w: x.value / m, w0: x.prev != null ? x.prev / m : null };
    });
    return { title: D.title, figs, values, chart: { type: 'rows', items: rows } };
  }
  const total = D.total || sum(values);
  if (D.kind === 'columns') {
    const n = items.length, b = pic.focus != null ? pic.focus : argmax(values), x = items[b];
    const how = {
      weekdays: `Spent on ${x.long}s`, hours: `Of card use at ${x.label}`, weeks: cap1(`${x.long.toLowerCase()}`), spike: `On ${x.long}`,
      months: `In ${x.long}`, cards: `Issued in ${x.long}`,
    }[id] || x.long;
    const figs = [{ v: fmt(D.unit, x.value), c: how }];
    if (D.unit !== 'share') figs.push({ v: fmt(D.unit, sum(values)), c: id === 'spike' ? `Across these ${n} days` : `Across ${Y.year}` });
    const top = reach(values, n) || 1, every = n > 14 ? D.every || Math.ceil(n / 6) : 1;
    return {
      title: D.title, figs, values,
      chart: { type: 'cols', items: items.map((y, i) => ({ c: (i + 0.5) / n, h: y.value / top, pk: i === b })), prev: null,
        axis: items.map((y, i) => (i % every === 0 ? { c: (i + 0.5) / n, text: y.label, lit: i === b } : null)).filter(Boolean) },
    };
  }
  if (D.kind === 'split') {
    const t = total || 1;
    return {
      title: D.title, values,
      figs: items.slice(0, 2).map((y) => ({ v: fmt(D.unit, y.value), c: y.long })),
      chart: { type: 'split', items: items.map((y) => ({ label: y.long, w: y.value / t, value: pct(y.value / t) })) },
    };
  }
  // Ranked bars: biggest first, six at most.
  const ix = values.map((_, i) => i).sort((a, b) => values[b] - values[a]).slice(0, 6), max = values[ix[0]] || 1;
  return {
    title: D.title, values,
    figs: D.unit === 'share' ? [] : [{ v: fmt(D.unit, total), c: items.length > ix.length ? `In all, across ${items.length}` : 'In all' }],
    chart: { type: 'rows', items: ix.map((i) => ({ label: items[i].label, value: fmt(D.unit, values[i]), note: D.unit === 'share' ? '' : pct(values[i] / (total || 1)), w: values[i] / max, w0: null })) },
  };
}

// ------------------------------------------------------------------ the wordmark, the gold and the type

const ASSET = { mark: null, gold: null, ready: null };

/** The approved wordmark (assets/slash-wordmark.svg) as a path, with the box its ink fills. */
async function loadMark() {
  const svg = await (await fetch(new URL('../assets/slash-wordmark.svg', import.meta.url))).text();
  const d = (svg.match(/\sd="([^"]+)"/) || [])[1];
  if (!d) throw new Error('no wordmark');
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 64 22');
  el.style.cssText = 'position:absolute;left:-9999px;top:0;width:64px;height:22px;visibility:hidden';
  el.innerHTML = `<path d="${d}"/>`;
  document.body.appendChild(el);
  const b = el.firstChild.getBBox();
  el.remove();
  ASSET.mark = { path: new Path2D(d), x: b.x, y: b.y, w: b.width, h: b.height };
}
/** The wordmark's liquid sheen (assets/liquid-gold.png, measured off approved pieces), to fill gold with. */
function loadGold() {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { ASSET.gold = img; res(); };
    img.onerror = () => res();
    img.src = new URL('../assets/liquid-gold.png', import.meta.url).href;
  });
}
/** Everything a poster needs before it can be drawn. Safe to call again. */
export function posterReady() {
  if (!ASSET.ready) {
    const type = document.fonts && document.fonts.load
      ? Promise.all([`400 100px ${SERIF}`, `500 30px ${SANS}`, `600 30px ${SANS}`, `400 16px ${SANS}`].map((f) => document.fonts.load(f).catch(() => null)))
      : null;
    ASSET.ready = Promise.all([loadMark().catch(() => null), loadGold(), fontsReady(), type]);
  }
  return ASSET.ready;
}

// ------------------------------------------------------------------ drawing

function face(g, weight, size, fam, track = 0) {
  g.font = `${weight} ${Math.round(size * 10) / 10}px ${fam}`;
  g.textBaseline = 'alphabetic';
  if ('letterSpacing' in g) g.letterSpacing = `${(track * size).toFixed(2)}px`;
}
const ink = (g, text) => { const m = g.measureText(text); return { a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent, w: m.width }; };
/** Width as set: where the canvas spaces letters itself it counts a space after the last one too. */
const setWidth = (g, text, size, track) => g.measureText(text).width - ('letterSpacing' in g ? track * size : 0);

/** Small spaced capitals: the sheets' labels. */
function caps(g, text, x, y, size, color, align = 'left') {
  const T = 0.23, s = String(text).toUpperCase();
  face(g, 600, size, SANS, T);
  g.fillStyle = color;
  const w = setWidth(g, s, size, T);
  const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  g.textAlign = 'left';
  if ('letterSpacing' in g) { g.fillText(s, x0, y); return w; }
  let cx = x0;
  for (const ch of s) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + T * size; }
  return w;
}
const capH = (size) => size * 0.727;                        // Inter's capitals

function hair(g, x0, x1, y, color = C.rule) {
  g.fillStyle = color;
  g.fillRect(x0, Math.round(y), x1 - x0, 2);
}

/** Paint something in the liquid gold: drawn in any colour on a layer of its own, then the sheen laid into it. */
function gild(g, box, paint) {
  const m = Math.ceil(Math.max(box.h * 0.08, 2)) + 2, ox = Math.floor(box.x) - m, oy = Math.floor(box.y) - m;
  const tw = Math.ceil(box.x + box.w) + m - ox, th = Math.ceil(box.y + box.h) + m - oy;
  if (tw <= 0 || th <= 0) return;
  const t = document.createElement('canvas');
  t.width = tw; t.height = th;
  const tg = t.getContext('2d');
  tg.translate(-ox, -oy);
  paint(tg);
  tg.setTransform(1, 0, 0, 1, 0, 0);
  tg.globalCompositeOperation = 'source-in';
  if (ASSET.gold) {
    // Mapped onto the ink box exactly (the kit's way), on a tile a little bigger so no edge picks up the far side.
    tg.drawImage(ASSET.gold, 0, 0, tw, th);
    tg.drawImage(ASSET.gold, box.x - ox, box.y - oy, box.w, box.h);
  } else {
    const gr = tg.createLinearGradient(box.x - ox, box.y - oy, box.x - ox + box.w, box.y - oy + box.h * 0.5);
    gr.addColorStop(0, '#8B6C43'); gr.addColorStop(0.3, '#C39A62'); gr.addColorStop(0.55, '#A37F4F'); gr.addColorStop(1, '#9A784A');
    tg.fillStyle = gr; tg.fillRect(0, 0, tw, th);
  }
  g.drawImage(t, ox, oy);
}

/** Type in the gold, its ink box from the type itself. */
function goldText(g, text, x, y, align) {
  g.textAlign = align;
  const m = g.measureText(text);
  const box = { x: x - m.actualBoundingBoxLeft, y: y - m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent };
  const font = g.font, ls = g.letterSpacing;
  gild(g, box, (tg) => { tg.font = font; if (ls != null && 'letterSpacing' in tg) tg.letterSpacing = ls; tg.textAlign = align; tg.textBaseline = 'alphabetic'; tg.fillStyle = '#000'; tg.fillText(text, x, y); });
}

/** The wordmark, `h` tall by its ink, its top left at (x, y). Returns its width. */
function wordmark(g, x, y, h) {
  const K = ASSET.mark;
  if (!K) { face(g, 400, h * 1.25, SERIF, -0.01); g.textAlign = 'left'; goldText(g, 'Slash', x, y + h, 'left'); return g.measureText('Slash').width; }
  const s = h / K.h, w = K.w * s;
  gild(g, { x, y, w, h }, (tg) => { tg.translate(x - K.x * s, y - K.y * s); tg.scale(s, s); tg.fillStyle = '#000'; tg.fill(K.path, 'evenodd'); });
  return w;
}

/** Words in at most `lines` lines, as even as they can be (so no word is left alone on the last). */
function wrapEven(g, text, maxW, lines) {
  if (g.measureText(text).width <= maxW) return [text];
  if (lines < 2) return null;
  const words = text.split(/\s+/);
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const wa = g.measureText(a).width, wb = g.measureText(b).width;
    if (wa > maxW || wb > maxW || (words.length > 2 && (i === words.length - 1))) continue;
    const s = Math.abs(wa - wb);
    if (!best || s < best.s) best = { s, l: [a, b] };
  }
  return best ? best.l : null;
}
/** Words in as many lines as they take. */
function wrapAll(g, text, maxW) {
  const out = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (line && g.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/**
 * Draw the poster.
 * @param P    from posterOf()
 * @param fmt  'post' | 'story' | 'square'
 */
export function renderPicPoster(P, fmt = 'post') {
  const F = PIC_FORMATS[fmt] || PIC_FORMATS.post, S = SIZE[fmt] || SIZE.post, W = F.w, H = F.h, M = S.M, k = S.k;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = C.paper;
  g.fillRect(0, 0, W, H);

  // The top line: the wordmark, and across from it, centred on it, what this is.
  let y = S.top;
  wordmark(g, M, y, S.mark);
  caps(g, `Slashed ${P.year}`, W - M, y + S.mark / 2 + capH(S.cap) / 2, S.cap, C.label, 'right');
  y += S.mark + 26 * k;
  hair(g, M, W - M, y);
  y += 2;

  // The lead label and the headline (the picture's own name), in at most two even lines.
  y += 34 * k;
  caps(g, P.kicker, M, y + capH(S.cap), S.cap, C.label);
  y += capH(S.cap) + 40 * k;
  let hs = S.head, lines = null;
  for (; hs >= S.head * 0.6; hs -= 2) {
    face(g, 400, hs, SERIF, -0.01);
    lines = wrapEven(g, P.title, W - 2 * M, 2);
    if (lines) break;
  }
  if (!lines) lines = [P.title];
  face(g, 400, hs, SERIF, -0.01);
  g.fillStyle = C.ink;
  g.textAlign = 'left';
  const top0 = ink(g, lines[0]).a;
  let base = y + top0;
  lines.forEach((l, i) => g.fillText(l, M, base + i * hs));
  base += (lines.length - 1) * hs;
  y = base + Math.max(ink(g, lines[lines.length - 1]).d, hs * 0.06) + 30 * k;
  hair(g, M, W - M, y);
  y += 2;

  // The foot, measured first, so the picture can have all the room between: the tag and the site, then the disclosure.
  face(g, 400, S.legal, SANS, 0);
  const legal = wrapAll(g, P.cash ? `${DISCLOSE} ${CARD}` : DISCLOSE, W - 2 * M), lh = S.legal * 1.38;
  const legalA = capH(S.legal), footH = 24 * k + capH(S.cap) + 22 * k + legalA + (legal.length - 1) * lh + S.legal * 0.22;
  const footY = H - S.bottom - footH;

  // The big figures, each centred in its half, a hairline between; alone, one is centred on the page (and, with no
  // picture under it, grows into the room there is).
  const ch = P.chart;
  if (P.figs.length) {
    const two = P.figs.length > 1, half = two ? (W - 2 * M) / 2 : W - 2 * M;
    // A split is small under its figures: the two stand larger, and the pair of them and the bar are centred.
    const loose = !ch || ch.type === 'split';
    let fs = S.fig * (!ch ? 2.2 : ch.type === 'split' ? 1.2 : 1);
    const fit = () => P.figs.every((f) => { face(g, 400, fs, SERIF, 0); return g.measureText(f.v).width <= half - 48; });
    while (!fit() && fs > S.fig * 0.5) fs -= 4;
    face(g, 400, fs, SERIF, 0);
    const A = Math.max(...P.figs.map((f) => ink(g, f.v).a));
    const block = A + (P.figs.some((f) => f.c) ? S.sub * 2.4 : 0);
    const extra = ch && ch.type === 'split' ? 34 * k + 2 + 56 * k + Math.round(S.row * 0.5) + 30 * k + S.sub * 1.2 : 0;
    if (loose) y += Math.max(36 * k, (footY - 30 * k - y - block - extra) / 2);
    else y += 32 * k;
    const fb = y + A, cb = fb + Math.max(S.sub * 2.1, fs * 0.3);
    P.figs.forEach((f, i) => {
      const cx = two ? M + half * (i + 0.5) : W / 2;
      face(g, 400, fs, SERIF, 0);
      goldText(g, f.v, cx, fb, 'center');
      if (f.c) {
        face(g, 500, S.sub, SANS, 0);
        g.fillStyle = C.body;
        g.textAlign = 'center';
        g.fillText(f.c, cx, cb);
      }
    });
    if (two) { g.fillStyle = C.rule; g.fillRect(Math.round(W / 2) - 1, y + 4, 2, cb + S.sub * 0.35 - y); }
    y = (P.figs.some((f) => f.c) ? cb + S.sub * 0.25 : fb) + 34 * k;
    // (A ruled list opens with its own gold rule, which stands in for the hairline here.)
    if (ch && ch.type !== 'rows') { hair(g, M, W - M, y); y += 2; }
  }

  // The picture.
  if (ch && ch.type === 'cols') cols(g, ch, M, W - M, y + 44 * k, footY - 36 * k, S, P.year);
  else if (ch && ch.type === 'rows') rows(g, ch.items, M, W - M, y, footY, S, !P.figs.length);
  else if (ch && ch.type === 'split') split(g, ch.items, M, W - M, y + 56 * k, S);

  // The foot.
  hair(g, M, W - M, footY);
  const tb = footY + 2 + 24 * k + capH(S.cap);
  caps(g, `#Slashed${P.year}`, M, tb, S.cap, C.label);
  caps(g, 'slash.com', W - M, tb, S.cap, C.label, 'right');
  face(g, 400, S.legal, SANS, 0);
  g.fillStyle = C.legal;
  g.textAlign = 'left';
  legal.forEach((l, i) => g.fillText(l, M, tb + 22 * k + legalA + i * lh));
  return cv;
}

/** Columns along an axis: the highest in the gold, the rest warm; the year before as a line over them. */
function cols(g, ch, x0, x1, top, bottom, S, year) {
  const items = ch.items, n = items.length, iw = x1 - x0, sp = iw / n, k = S.k;
  const axisH = ch.axis && ch.axis.length ? S.sub * 0.86 + 22 * k : 0, base = bottom - axisH, full = base - top;
  const dense = n > 60, w = dense ? Math.max(1, sp * 0.82) : Math.min(n <= 4 ? 150 : n <= 12 ? 64 : 40, sp * (n <= 12 ? 0.62 : 0.7));
  const r = w >= 10 ? 3 : 0, cap = w >= 4 ? 3 : 0;
  const shape = (tg, x, yy, hp) => { tg.beginPath(); if (r && tg.roundRect) tg.roundRect(x, yy, w, hp, [r, r, 0, 0]); else tg.rect(x, yy, w, hp); tg.fill(); };
  items.forEach((it) => {
    const hp = Math.max(dense ? 2 : 3, Math.min(1, it.h) * full), x = x0 + it.c * iw - w / 2, yy = base - hp;
    if (it.pk) gild(g, { x, y: yy, w, h: hp }, (tg) => { tg.fillStyle = '#000'; shape(tg, x, yy, hp); });
    else {
      g.fillStyle = dense ? C.dense : C.bar;
      shape(g, x, yy, hp);
      if (cap) { g.fillStyle = C.edge; g.fillRect(x + (r ? 1 : 0), yy, w - (r ? 2 : 0), Math.min(cap, hp)); }
    }
    // Over the top of the scale: a break just under the top, in the paper's own white.
    if (it.h > 1) { g.fillStyle = C.paper; g.fillRect(x - 1, yy + 12, w + 2, 6); }
  });
  hair(g, x0, x1, base, C.rule);
  if (ch.prev) {
    const X = (i) => x0 + items[i].c * iw, Yp = (i) => base - Math.max(2, Math.min(1, ch.prev[i]) * full);
    g.strokeStyle = 'rgba(69, 41, 10, .62)';
    g.lineWidth = n > 60 ? 2 : 3;
    g.lineJoin = 'round';
    g.beginPath();
    ch.prev.forEach((_, i) => (i ? g.lineTo(X(i), Yp(i)) : g.moveTo(X(i), Yp(i))));
    g.stroke();
    if (n <= 60) {
      g.fillStyle = C.ink;
      const rr = n <= 12 ? 5 : 3;
      g.beginPath();
      ch.prev.forEach((_, i) => { g.moveTo(X(i) + rr, Yp(i)); g.arc(X(i), Yp(i), rr, 0, Math.PI * 2); });
      g.fill();
    }
    if (n <= 12) {
      face(g, 500, S.sub * 0.86, SANS, 0);
      g.fillStyle = C.body;
      g.textAlign = 'right';
      g.fillText(ch.was || String(year - 1), Math.min(x1, X(n - 1) + 6), Math.min(Yp(n - 1), Yp(Math.max(0, n - 2))) - 14);
    }
  }
  if (axisH) {
    ch.axis.forEach((a) => {
      face(g, a.lit ? 600 : 500, S.sub * 0.86, SANS, 0.04);
      g.fillStyle = a.lit ? C.label : C.body;
      g.textAlign = 'center';
      g.fillText(a.text, x0 + a.c * iw, bottom);
    });
  }
}

/**
 * A ruled list: the one stronger gold rule over it, a hairline under each row (the last is the foot's own), the
 * name in the display face, the figure and its change on the right, and between them a bar as long as its share
 * (with the year before, fainter, under it).
 */
function rows(g, items, x0, x1, top, bottom, S, roomy, withBars = true) {
  const k = S.k;
  let list = items, pitch = (bottom - top) / list.length;
  const least = S.row * 1.7;
  if (pitch < least) { list = items.slice(0, Math.max(1, Math.floor((bottom - top) / least))); pitch = (bottom - top) / list.length; }
  const rs = Math.min(S.row * (roomy ? 1.4 : 1.3), Math.max(S.row * 0.85, pitch / 2.3)), vs = S.val * (rs / S.row) ** 0.5;
  g.fillStyle = C.ruleGold;
  g.fillRect(x0, Math.round(top), x1 - x0, 2);
  face(g, 400, rs, SERIF, -0.005);
  const lw = Math.max(...list.map((x) => g.measureText(x.label).width));
  face(g, 500, vs, SANS, 0);
  const vw = Math.max(...list.map((x) => g.measureText(x.value).width));
  face(g, 600, vs, SANS, 0);
  const nw = Math.max(0, ...list.map((x) => (x.note ? g.measureText(x.note).width : 0)));
  const gap = 28 * k, noteX = x1, valX = x1 - (nw ? nw + 22 * k : 0);
  const b0 = x0 + lw + gap * 1.4, b1 = valX - vw - gap * 1.4, bars = withBars && b1 - b0 >= 90;
  list.forEach((x, i) => {
    const rt = top + 2 + i * pitch, mid = rt + (pitch - 2) / 2;
    face(g, 400, rs, SERIF, -0.005);
    g.fillStyle = C.ink;
    g.textAlign = 'left';
    g.fillText(x.label, x0, mid + ink(g, 'H').a / 2);
    face(g, 500, vs, SANS, 0);
    g.fillStyle = C.ink;
    g.textAlign = 'right';
    const vb = mid + capH(vs) / 2;
    g.fillText(x.value, valX, vb);
    if (x.note) { face(g, 600, vs, SANS, 0); g.fillStyle = C.goldSolid; g.fillText(x.note, noteX, vb); }
    if (bars) {
      const span = b1 - b0, t = Math.max(6, rs * 0.2), w = Math.max(t, x.w * span);
      const yb = x.w0 != null ? mid - t - 3 : mid - t / 2;
      gild(g, { x: b0, y: yb, w, h: t }, (tg) => { tg.fillStyle = '#000'; tg.beginPath(); if (tg.roundRect) tg.roundRect(b0, yb, w, t, t / 2); else tg.rect(b0, yb, w, t); tg.fill(); });
      if (x.w0 != null) {
        const t2 = Math.max(3, t * 0.42), w2 = Math.max(t2, x.w0 * span);
        g.fillStyle = C.rule;
        g.beginPath();
        if (g.roundRect) g.roundRect(b0, mid + 5, w2, t2, t2 / 2); else g.rect(b0, mid + 5, w2, t2);
        g.fill();
      }
    }
    if (i < list.length - 1) hair(g, x0, x1, rt + pitch - 2);
  });
}

/** A whole and its parts: one bar across, the biggest part in the gold, and under each part its share. */
function split(g, items, x0, x1, top, S) {
  const t = Math.round(S.row * 0.5), gapX = 6, iw = x1 - x0 - gapX * (items.length - 1);
  let x = x0;
  items.forEach((it, i) => {
    const w = Math.max(t, it.w * iw), at = x;
    if (i === 0) gild(g, { x, y: top, w, h: t }, (tg) => { tg.fillStyle = '#000'; tg.beginPath(); if (tg.roundRect) tg.roundRect(at, top, w, t, t / 2); else tg.rect(at, top, w, t); tg.fill(); });
    else { g.fillStyle = C.split[Math.min(i - 1, C.split.length - 1)]; g.beginPath(); if (g.roundRect) g.roundRect(x, top, w, t, t / 2); else g.rect(x, top, w, t); g.fill(); }
    // Its share under its start (the last one's under its end), when the part is wide enough to carry it.
    face(g, 600, S.sub, SANS, 0);
    const last = i === items.length - 1 && i > 0, tw = g.measureText(it.value).width;
    if (w >= tw + 12 || last) {
      g.fillStyle = i === 0 ? C.goldSolid : C.body;
      g.textAlign = last ? 'right' : 'left';
      g.fillText(it.value, last ? x + w : x, top + t + 30 * S.k + capH(S.sub));
    }
    x += w + gapX;
  });
}
