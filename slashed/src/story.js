// The reel: up to ten chapters over the 3D stage, then an index of them.
//
// What each chapter says comes from chapters.js; this file decides where the
// words sit. No two chapters share a layout, and none carries more than the
// spec gives it: a label, one figure, one line, and at most one line of detail.
// Several chapters pin their type to something in the 3D shot (the number that
// lands on the tallest bar, the labels beside each run of cards), so the words
// are part of the picture rather than laid over it.
//
// Hands: swipe up (or scroll, or two fingers on a trackpad) for the next chapter,
// down for the one before; the words go with the finger until it lets go. Tap
// the right to go on, the left to go back. Tap or drag anything on stage to play
// with it. Hold to pause. A slash at the top, or a place on the line along the
// bottom, jumps to its chapter. Pull down on the first chapter (or Esc) to leave.

import { usd, usdShort, num, pct, hourShort, esc, icon, ease, digitize, setDigits, clamp, FONT } from './util.js';
import { measure, pageStamp } from './boxes.js';
import { chapters, chapterCards, tiltCards, typeFacts, typeCard, caseItems } from './chapters.js';
import { MONTHS, MONTHS_LONG } from './data.js';
import { Dive } from './dive.js';   // the deep dive: remove this line and the `new Dive` one below to take it out
import { reelBar } from './scrub.js';   // the line along the bottom as a timeline to scrub: remove this line and the `reelBar` one below for the plain line
import { logo } from './logos.js';  // each vendor's mark beside its name: remove this line and the `logo(` calls below
import { fx, sound } from './sound.js';

// Big type is set on a tight line (the figures at .86 of their size), so its box ends just under the baseline and
// the tail of a "p", a "y", a comma or a "$" hangs out of it, onto the words below. So the reach of the letters
// really on screen is measured, in whatever face the browser ended up with, and the type is given that much room:
// `reach(el, text)` → how far the ink goes past the top and the bottom of the element's own box, in pixels.
const PEN = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
function reach(el, text = el.textContent) {
  const cs = getComputedStyle(el), size = parseFloat(cs.fontSize);
  const lh = parseFloat(cs.lineHeight) || size * 1.2;
  PEN.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
  const m = PEN.measureText(cs.textTransform === 'uppercase' ? String(text).toUpperCase() : String(text));
  const A = m.fontBoundingBoxAscent, D = m.fontBoundingBoxDescent;
  if (!(A + D > 0)) return { over: 0, under: 0, up: 0, down: 0, size };
  const base = (lh - (A + D)) / 2 + A;                         // the baseline, measured from the top of the box
  return { over: m.actualBoundingBoxAscent - base, under: m.actualBoundingBoxDescent - (lh - base), up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent, size, pitch: lh };
}

// How long the setup sentence holds the screen before a chapter's figure arrives.
// (One sentence, with the picture already moving under it, but left long enough to be read: at least HOLD once in.)
const LEAD = 2.2;
// One chapter gives way to the next in three moves, each begun before the last has ended. The words on screen let
// go a piece at a time, top to bottom (OUT each, STEP apart, on the travelling curve: gentle at both ends). The
// picture follows them down into the dark. And the next chapter's first words wait HAND, until the old ones have
// gone. Nothing is switched off, nothing leaves as a block, and nothing arrives on top of anything.
const HAND = 0.46, OUT = 0.58, STEP = 0.045;
// (The stage used to reach black 0.42 s after a chapter began, and every chapter is timed against that.)
const CUT = 0.42;
// How long before a chapter ends the line over the bar says what is next (scrub.js cue).
const CUE = 3;

// Beats. A chapter does not land its figure and then sit there: once its words have been read the figure counts on
// to another number and the words around it change, and again once those have been, while whatever on stage the
// number is about steps forward (the shot's `cue`). The last beat brings the year's figure back, and only then
// its rank, so the chapter ends on its best line. (Where nothing counts, a chapter's own words are taken to be in
// AFTER seconds before its `beatAt`. GAP is the least a chapter's beats are apart. A chapter's own `tail` is measured
// against TAIL: what it has over TAIL is how long the picture has alone, after its last words have been read.)
const GAP = 0.9, AFTER = 0.35, TAIL = 2.2;
// Reading. However quickly things move, nobody is moved on mid-read. Once a chapter's own words are all in (RISE
// after the last of them starts in) they stay READ seconds, plus WORD for every word on screen, before the first
// beat; a beat turns its words over (LAND) and stays BEAT_READ plus WORD for each word it changed (the eye is
// already there); and the chapter's last words stay READ plus WORD for every word on screen, never less than DWELL.
// The words are counted, not guessed: see reads. Motion is not slowed by any of it, only the holds between.
// Pace (Dec 10, later): every set of words stays at least HOLD seconds once it is in, so it can be read and taken in
// (more for more words, up to MAX_READ / MAX_HOLD), and a hold always has something moving round the screen
// (styles.css .fx). Anyone who wants it faster taps (onward): the next thing comes at once, nothing skipped.
const HOLD = 2.0;
const READ = HOLD, WORD = 0.04, DWELL = 2.2, BEAT_READ = HOLD, LAND = 0.35, RISE = 0.7;
const MAX_READ = 3.0, MAX_HOLD = 3.0;
// The words come in quicker than they were first set (every --d in this file is scaled by PACE: styles.css --pace).
const PACE = 0.45;
// A chapter answers a hand this soon after its words start in, the first time it plays (it used to wait for its
// last beat). FREE_AFTER is counted from the end of its setup sentence.
const FREE_AFTER = 0.3;
// Skipping on: a finger held still SKIP seconds (anywhere but on something on stage) moves to the next chapter, with
// the reel's own change of chapter (go): never a jump. A small ring fills under the finger from RING seconds on, so a
// hold that only means "wait" (which pauses the reel) is let go long before anything happens. A plain tap never
// moves the reel on.
const SKIP = 2.0, RING = 0.35;
// Scrolling the reel (Dec 11, from a friend who wanted to scroll rather than tap): a swipe up goes to the next chapter
// and a swipe down to the one before, with the reel's own change of chapter (go). The words follow the finger, a
// little and softer the further it goes, so it reads as the page moving; let go short of SW_GO of the height (and
// not flicked) and they settle back. A drag that began on something on stage turns that thing, so there it takes
// further (SW_THING) or a harder flick. The wheel and a trackpad's two fingers do the same: WHEEL_GO px of it moves
// one chapter, and the next waits until the wheel has been still WHEEL_QUIET ms (a trackpad keeps sending as it
// coasts), or a fresh push after WHEEL_AGAIN ms.
const SW_GO = 0.12, SW_FLICK = 0.35, SW_MIN = 36, SW_THING = 0.3, SW_THING_FLICK = 0.75;
const WHEEL_GO = 46, WHEEL_QUIET = 170, WHEEL_AGAIN = 700;
// Words under a chapter's figure stay on one line (oneLine): set smaller to fit the column, never wrapped or cut, down
// to these sizes (px). The class first matched names the size.
const ONE = [['.line', 13], ['.note', 10.5], ['.hint .h-do', 10.5], ['.yr', 10.5], ['.eyebrow', 10.5], ['.chip', 10.5], ['.pk-r', 10.5]];
const ONE_SEL = ONE.map((o) => o[0]).join(', ');
/** How long `n` words that have just landed are left to be read, and the least the last words of a chapter are. */
const readFor = (n) => Math.min(MAX_READ, READ + WORD * n);
/** A beat's words, once turned over: at least HOLD, a little more for more of them. */
const beatRead = (n) => Math.min(MAX_HOLD, BEAT_READ + WORD * n);
const dwellFor = (n) => Math.max(DWELL, readFor(n));
/** The words a reader counts in a line of text (a figure is one; a dot or a dash is none). */
const wordsOf = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
/**
 * The words on a slide as a reader meets them: each figure is one word, and a rank line still to come (`.wait`, until
 * the slide is `ranked`) or the setup sentence (gone before the words) is none.
 */
function wordsIn(root) {
  const out = [], ranked = root.classList.contains('ranked');
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest('.mega, .setup, svg') || (!ranked && p.closest('.wait'))) continue;
    for (const w of wordsOf(n.nodeValue)) out.push(w.toLowerCase());
  }
  for (let k = root.querySelectorAll('.mega').length; k > 0; k--) out.push('#');
  return out;
}
/** How many of the words in `now` were not in `was` (each word counted as often as it is there). */
function changedWords(was, now) {
  const left = new Map();
  for (const w of was) left.set(w, (left.get(w) || 0) + 1);
  let n = 0;
  for (const w of now) { const k = left.get(w); if (k) left.set(w, k - 1); else n++; }
  return n;
}
/** How many times one amount is another, as people say it: 2×, 2.4×, 31×. */
const times = (a, b) => { const r = a / Math.max(1e-9, b); return `${r >= 10 ? Math.round(r) : r.toFixed(1).replace(/\.0$/, '')}×`; };
/** A day of the year by its index, as the calendar names it: "March 14". */
const dayLabel = (Y, i) => { let m = 11; while (m > 0 && Y.monthStart[m] > i) m--; return `${MONTHS_LONG[m]} ${i - Y.monthStart[m] + 1}`; };
/** ...and with its year, short, as the label beside a hand says it: "Mar 14, 2026". */
const dayShort = (Y, i) => { let m = 11; while (m > 0 && Y.monthStart[m] > i) m--; return `${MONTHS[m]} ${i - Y.monthStart[m] + 1}, ${Y.year}`; };

// Saying what a thing is, what a tap does, and how to go back. Every chapter a hand can play with does it the same way:
//   - the label beside the hand (`probe`, per chapter below): what is under it, then what a tap does ("March 2026 ·
//     tap to keep it", "Mar 14, 2026 · tap to keep it", "March · tap to see its vendors");
//   - one short hint line in the chapter's words (`hint`): how to play with it, before anyone has;
//   - after a tap that keeps something, that line becomes the way back ("Back to the year"), and so does a second tap
//     on the same thing (Story.pinTo, Story.back).
const KEEP = 'tap to keep it', AGAIN = 'tap again for the year';
const hint = (text, d = 3400) =>
  `<p class="hint"><span class="h-do r" style="--d:${d}">${esc(text)}</span><button class="h-back" data-act="back">Back to the year</button></p>`;
/** Which calendar the chapter's figures are from: the whole of it, January 1 to December 31. */
const yearLine = (Y, d = 260) => `<p class="yr r" style="--d:${d}">${Y.own ? ownLine(Y) : `${Y.year} · Jan 1 – Dec 31`}</p>`;
/** Someone's own year, as short as the demo's line: "Your data · 2025", or the months it covers ("· Mar – May"). */
const ownLine = (Y) => {
  const [a, b] = String(Y.span || '').replace(/ \d+/g, '').split(' – ');
  const months = !a || (a === 'Jan' && b === 'Dec') ? '' : a === b || !b ? ` · ${a}` : ` · ${a} – ${b}`;
  return esc(`Your data · ${Y.year}${months}`);
};
/** Whether two things a hand can touch are the same one (a month, a day, an hour, a part, a card). */
const sameThing = (a, b) => !!a && !!b && ['month', 'day', 'idx', 'part', 'card'].some((k) => a[k] != null && a[k] === b[k]);
/** The clock's figure as it counts round the dial: the hour, with am / pm written beside it as it goes. */
const clockFmt = (el) => (v) => {
  const r = ((Math.round(v) % 24) + 24) % 24, unit = el.querySelector('.unit');
  if (unit) unit.textContent = unit.dataset.now = r < 12 ? 'am' : 'pm';
  return String(r % 12 === 0 ? 12 : r % 12);
};
/** The card a hand is on up the tower, as which one of the year's it is, and the month it went live. */
function cardOf(Y, d) {
  const nth = Math.max(1, Math.round(((d.card + 1) / d.of) * Y.cards));
  let m = 0, run = Y.cardsM[0];
  while (run < nth && m < 11) run += Y.cardsM[++m];
  return { nth, m };
}
/** The year's figure again, for a chapter's last beat. */
const yearBeat = (c) => ({ kicker: c.kicker, count: { to: c.value, fmt: c.fmt }, line: c.line, rank: true, cue: null });

const kicker = (c) => `<p class="eyebrow r" style="--d:120">${esc(c.kicker)}</p>`;
const small = (c, d = 1500, cls = 'r') =>
  (c.small.length ? `<p class="note ${cls}" style="--d:${d}">${c.small.map((s) => `<span>${esc(s)}</span>`).join(' ')}</p>` : '');
const noteHtml = (list) => list.map((s) => `<span>${esc(s)}</span>`).join(' ');
// Where the figure ranks, when it ranks at all: one short gold line under the rest.
const rankTag = (c, d = 1900, cls = 'r') => (c.rank ? `<p class="chip rank ${cls}" style="--d:${d}">${esc(c.rank.text)}</p>` : '');
const topFmt = (v) => `Top ${Math.max(1, Math.round(v))}%`;
/** What a chapter says when nothing on stage is being touched. */
const base = (c) => ({
  kicker: c.kicker, line: c.line, note: noteHtml(c.small),
  ...(c.value != null ? { count: { to: c.value, fmt: c.fmt } } : { big: c.big }),
});
// How wide a word is in the display face, in ems. Measured once per word.
const widths = new Map();
let ruler = null;
function emWidth(text, el = null) {
  // Measured in the face the words are really drawn in (the element's own, when given: the labels are Inter now, and
  // measured in the display serif they came out a third too big and ran off the side), at 100px.
  // (Read from the element's computed style, which makes the page style itself there and then: so once for each state
  // of the page, boxes.js pageStamp, not on every frame a label is sized.)
  let face = `400 100px ${FONT.display}`;
  if (el) {
    const at = pageStamp();
    if (el._faceAt !== at) { const cs = getComputedStyle(el); el._face = `${cs.fontWeight} 100px ${cs.fontFamily}`; el._faceAt = at; }
    face = el._face;
  }
  const key = face + '|' + text;
  if (!widths.has(key)) {
    ruler = ruler || document.createElement('canvas').getContext('2d');
    ruler.font = face;
    widths.set(key, ruler.measureText(text).width / 100);
  }
  return widths.get(key);
}

/**
 * Where a word is on screen right now, and how large it reads: the left end of its middle line (`x`, `y`) and its
 * type size as drawn (`f`), with whatever a morph has done to it so far counted in. `ox`, `oy` are that same point
 * in the word's own box: what a morph scales it about. `o` is how much of it shows.
 */
function pose(n) {
  const r = n.getBoundingClientRect(), cs = getComputedStyle(n), h = n.offsetHeight || 1;
  const k = r.height > 0 ? r.height / h : 1;
  const pl = parseFloat(cs.paddingLeft) || 0, pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
  const ox = pl, oy = pt + (h - pt - pb) / 2;
  return { x: r.left + ox * k, y: r.top + oy * k, f: (parseFloat(cs.fontSize) || 1) * k, ox, oy, o: parseFloat(cs.opacity) };
}

/** A morph in flight is stopped where it is: its label is back in the plain layout its classes give it. */
function settle(t) {
  if (!t._morph) return;
  const m = t._morph;
  t._morph = null;
  m.anims.forEach((a) => { a.onfinish = null; try { a.cancel(); } catch { /* already gone */ } });
  if (m.held) t.lastElementChild.style.fontSize = '';
  t.lastElementChild.classList.remove('gilt');
  t.lastElementChild.style.webkitTextFillColor = '';
}

const MORPH = { dur: 560, ease: 'cubic-bezier(.16, .84, .24, 1)' };   // (--ease: it leaves at once and settles)

/**
 * The headline passes from one label to another (05 mix). `change` makes the change itself (the classes, and the
 * size the new headline is set at); this carries every label from where it was to where it now belongs.
 *
 * Nothing is laid out again on the way. A label used to snap to its new arrangement in one frame (the name jumping
 * left to where its share had been, still small) and then have its type size animated, which is a new layout and a
 * new set of glyphs on every frame: on a phone that read as a glitch. Now each word is set once, at the larger of
 * the two sizes it passes between (so its letters are only ever drawn smaller than they were set, and stay sharp),
 * and a transform alone takes it across: the name grows or shrinks from its own place, and the share dips out and
 * comes back where it sits next. A second pick before the first has landed starts from wherever the words are.
 */
function morphTags(el, change, calm = false) {
  const tags = [...el.querySelectorAll('.tag')];
  const can = !calm && tags.length && tags[0].animate && tags[0].offsetParent !== null;
  if (!can) { tags.forEach(settle); change(tags); return; }
  const parts = (t) => [t.firstElementChild, t.lastElementChild];             // its share, its name
  const from = tags.map((t) => parts(t).map(pose));
  const was = tags.map((t) => t.classList.contains('top'));
  const ink = tags.map((t) => getComputedStyle(t.lastElementChild).color);
  const moving = tags.map((t) => !!t._morph);
  tags.forEach(settle);
  tags.forEach((t) => { t.lastElementChild.style.transition = 'none'; });      // (the colour is carried below: read where it lands)
  change(tags);
  const to = tags.map((t) => parts(t).map(pose));
  const inkTo = tags.map((t) => getComputedStyle(t.lastElementChild).color);
  tags.forEach((t) => { t.lastElementChild.style.transition = ''; });
  // A name that is getting smaller keeps the size it had until it lands.
  const held = tags.map((t, i) => {
    const big = from[i][1].f, small = to[i][1].f;
    if (!(big > small * 1.08) || t.classList.contains('top')) return false;
    t.lastElementChild.style.fontSize = `${big.toFixed(2)}px`;
    return true;
  });
  const hold = tags.map((t, i) => (held[i] ? parts(t).map(pose) : to[i]));
  const at = (X, H) => `translate3d(${(X.x - H.x).toFixed(2)}px, ${(X.y - H.y).toFixed(2)}px, 0) scale(${(X.f / H.f).toFixed(4)})`;
  const same = (A, B) => Math.abs(A.x - B.x) < 0.5 && Math.abs(A.y - B.y) < 0.5 && Math.abs(A.f / B.f - 1) < 0.01;
  tags.forEach((t, i) => {
    const [pct, name] = parts(t), F = from[i], T = to[i], H = hold[i];
    if (!held[i] && same(F[0], T[0]) && same(F[1], T[1])) return;             // it stays where it is
    const opts = { duration: MORPH.dur, easing: MORPH.ease, fill: held[i] ? 'forwards' : 'none' };
    const o = (P) => `${P.ox.toFixed(2)}px ${P.oy.toFixed(2)}px`;
    // The gold is lit metal painted through the letters: it comes up through the white of a name that takes the
    // headline, and stays under the one that gives it up until its own colour has come back over it.
    const top = t.classList.contains('top'), gilt = was[i] && !top;
    if (gilt) name.classList.add('gilt');
    // (The fill follows the colour for the while: a browser animates colour, not the fill itself.)
    const clear = (c) => c.replace(/^rgba?\(([^,]+),([^,]+),([^,)]+).*$/, 'rgba($1,$2,$3, 0)');
    const fill = top && !was[i] ? [ink[i], clear(ink[i])] : gilt ? [clear(inkTo[i]), inkTo[i]] : null;
    if (fill) name.style.webkitTextFillColor = 'currentcolor';
    const anims = [name.animate([
      { transform: at(F[1], H[1]), transformOrigin: o(H[1]), ...(fill ? { color: fill[0] } : {}) },
      { transform: at(T[1], H[1]), transformOrigin: o(H[1]), ...(fill ? { color: fill[1] } : {}) },
    ], opts)];
    // The share changes sides of its name (beside it, or under it): it steps out on the way so it never crosses the
    // letters. (Only once it has arrived: before that its opacity is the arrival's.)
    const far = !same(F[0], T[0]), shown = moving[i] || F[0].o > 0.99;
    const o0 = moving[i] ? Math.min(1, F[0].o) : 1;
    anims.push(pct.animate(far && shown ? [
      { transform: at(F[0], H[0]), transformOrigin: o(H[0]), opacity: o0 },
      { opacity: 0, offset: 0.26 },
      { opacity: 0, offset: 0.5 },
      { transform: at(T[0], H[0]), transformOrigin: o(H[0]), opacity: 1 },
    ] : [
      { transform: at(F[0], H[0]), transformOrigin: o(H[0]) },
      { transform: at(T[0], H[0]), transformOrigin: o(H[0]) },
    ], opts));
    t._morph = { anims, held: held[i] };
    anims[0].onfinish = () => settle(t);                                       // (both end on the same frame)
  });
}

/** The figure that sits in the middle of a dial follows its centre on screen. */
function trackCentre(el, S, st) {
  if (!st.anchor) return;
  const pin = el.querySelector('.pin');
  const p = S.project(st.anchor[0], st.anchor[1], st.anchor[2]);
  // (Where the slide is and how big the pin is are kept from frame to frame, and measured when they can have changed: boxes.js.)
  const off = measure(el), size = measure(pin, true);
  pin.style.transform = `translate3d(${(p.x - off.left - size.ow / 2).toFixed(1)}px, ${(p.y - off.top - size.oh / 2).toFixed(1)}px, 0)`;
  pin.style.opacity = (st.fig ?? (S.el > 2.6 ? 1 : 0)) ? 1 : 0;   // once the hand has been round
}

// Vendors: the whole block is rebuilt when a month is picked. Each vendor's mark stands before its name (logos.js).
const ranks = (rows) => `<ol class="ranks">${rows.map((r, i) =>
  `<li class="${r.lit ? 'lit' : ''}" style="--i:${i};--k:${r.k.toFixed(3)}"><span class="nm">${r.rest ? '<span class="logo none" aria-hidden="true"></span>' : logo(r)}${esc(r.name)}</span><i></i><span class="amt">${usdShort(r.amount)}</span></li>`).join('')}</ol>`;
/**
 * Spend mix: who the money in category `k` (an index of Y.mix) went to. The named vendors in it, biggest first (up to
 * `n`), then everything else in it as one quiet line (when that is more than a sliver). Rows for `ranks`.
 */
function mixVendors(Y, k, n = 3) {
  const cat = Y.mix[k];
  if (!cat) return [];
  const top = Y.merchants.filter((m) => m.cat === cat.id).sort((a, b) => b.amount - a.amount).slice(0, n);
  const rows = top.map((m) => ({ name: m.short || m.name, logo: m.logo, amount: m.amount }));
  const rest = cat.amount - top.reduce((a, m) => a + m.amount, 0);
  if (rest > cat.amount * 0.03) rows.push({ name: top.length ? 'Smaller vendors' : 'Many smaller vendors', amount: rest, rest: true });
  const most = Math.max(1, ...rows.map((r) => r.amount));
  return rows.map((r, i) => ({ ...r, k: r.amount / most, lit: i === 0 && !r.rest }));
}
const vendorsYear = (c, Y) => `
  <p class="eyebrow r" style="--d:120">${esc(c.kicker)} · ${Y.year}</p>${figure(c, 'data-fit data-max="27"')}
  <p class="line r" style="--d:700">${esc(c.line)}</p>
  ${ranks(c.rows)}
  ${small(c, 2300)}`;
function vendorsMonth(Y, M, c) {
  const top = M.merchants.slice(0, 5);
  const lead = c.rows.find((r) => r.lit);
  const nm = (m) => m.short || m.name;
  const big = usdShort(M.spend);
  return `
    <p class="eyebrow">${esc(M.name)} ${Y.year} · top vendors</p>
    <div class="fitbox"><span class="mega" data-fit data-max="27" data-final="${esc(big)}">${digitize(big)}</span></div>
    <p class="line">${top.length ? `${esc(nm(top[0]))} led ${esc(M.name)}. ${usdShort(top[0].amount)}.` : `Nothing paid in ${esc(M.name)}.`}</p>
    ${top.length ? ranks(top.map((m) => ({ name: nm(m), logo: m.logo, amount: m.amount, k: m.amount / top[0].amount, lit: !!lead && nm(m) === lead.name }))) : ''}
    <p class="note">${M.spend > 0 ? `<span>Biggest day: ${esc(M.biggestDay.label)}, ${usdShort(M.biggestDay.amount)}.</span>` : ''}${M.cards != null ? ` <span>${num(M.cards)} cards issued.</span>` : ''}</p>`;
}

/** One line of a letter: the words (which the ink sweeps across) and the point of the pen. */
const penLine = (text, cls = '') => `<span class="ln${cls}"><span class="ink">${esc(text)}</span><i class="nib"></i></span>`;

/**
 * Set a letter up to be written by hand. Every line is one stroke of thought: the ink runs across
 * it left to right at about the pace of a pen (`.ink`, `.nib` in styles.css), then the hand lifts,
 * a little longer between paragraphs, and the name is signed last. Lines are never broken: if the
 * widest does not fit this screen the whole letter is set smaller. Returns how long the writing
 * takes, in milliseconds.
 */
function writeLetter(root) {
  root.style.fontSize = '';
  const lines = [...root.querySelectorAll('.ln')];
  const room = root.parentElement.clientWidth - 2 * (parseFloat(getComputedStyle(root).getPropertyValue('--pad')) || 24);
  const widest = Math.max(...lines.map((l) => l.offsetWidth));
  if (widest > room) root.style.fontSize = `${(parseFloat(getComputedStyle(root).fontSize) * room / widest).toFixed(2)}px`;
  let t = 0;
  lines.forEach((l, i) => {
    const sign = l.classList.contains('hand');
    if (sign) t += 300;                                        // the hand moves down to sign
    const dur = sign ? 900 : Math.min(950, Math.max(260, l.textContent.length * 27));
    l.style.setProperty('--at', `${Math.round(t)}ms`);
    l.style.setProperty('--dur', `${Math.round(dur)}ms`);
    l.style.setProperty('--w', `${l.offsetWidth}px`);
    const last = l === l.parentElement.lastElementChild || sign;   // the end of a paragraph: a longer breath
    t += dur + (i === 0 ? 300 : last ? 260 : 70);
  });
  const stroke = root.querySelector('.stroke');
  if (stroke) stroke.style.setProperty('--at', `${Math.round(t - 560)}ms`);
  return 420 + t + 300;                                        // 420: the page settles before the first word (see .ink)
}

const figure = (c, attrs = 'data-fit') =>
  `<div class="fitbox r" style="--d:300"><span class="mega" ${c.value != null ? 'data-count' : ''} ${attrs} data-final="${esc(c.big)}">${c.value != null ? esc(c.fmt(0)) : esc(c.big)}</span></div>`;

// When the sealed pouch first changes what is in it, and how often after that (FIRST and STEP in sealed.js).
const SEALED = { first: 3.0, step: 2.9 };

/** What came back, a part at a time, then the whole of it. The words leave a little after the last. */
function returnedBeats(c, Y) {
  // Someone's own file has what it has: cashback, interest, or both (own.js), and its spend is all spend, not card spend.
  const own = Y.own ? (Y.cashback && Y.yield ? [
    { kicker: 'Cashback', count: { to: Y.cashback, fmt: usd }, line: `On ${usdShort(Y.spend)} of spend.`, cue: 1 },
    { kicker: 'Interest', count: { to: Y.yield, fmt: usd }, line: 'Just for sitting there.', cue: 1 },
  ] : Y.cashback ? [
    { kicker: 'On every dollar', big: pct(Y.cashback / Math.max(1, Y.spend), 1), line: `Back on ${usdShort(Y.spend)} of spend.`, cue: 1 },
  ] : []) : null;
  return [
    ...(own || (Y.yield ? [
      { kicker: 'Cashback', count: { to: Y.cashback, fmt: usd }, line: `On ${usdShort(Y.spend)} of card spend.`, cue: 1 },
      { kicker: 'Treasury yield', count: { to: Y.yield, fmt: usd }, line: 'Just for sitting there.', cue: 1 },
    ] : [
      { kicker: 'On every dollar', big: pct(Y.cashback / Math.max(1, Y.spend), 1), line: `Back on ${usdShort(Y.spend)} of card spend.`, cue: 1 },
    ])),
    // (The words stay until they have been read, `dwell`, and leave then; the lens goes in on the wordmark a little
    // before, and not before: it is told from here, on the words' own clock, so a hand that holds the reel still
    // never has the card come up behind the figure.)
    { ...yearBeat(c), cue: 1, run: (el, ui, S) => {
      const t = (ui.dwell ? ui.dwell() : 2.2) * 1000;
      ui.after(t - 1200, () => { if (S && S.shotName === 'finale' && S.state && !S.state.hold) S.state.holdAt = S.el; });
      ui.after(t, () => el.classList.add('held'));
    } },
  ];
}

// The twin's facts come up one after another: the first with the rest of the words, the next once all of those have
// been read, and each after that once the one before it has been (READ, above). In milliseconds from the chapter's
// start; `twinEnd`, in seconds, is when its last words have been read.
const twinWords = (f) => wordsOf(f.text).length + (f.a ? 1 : 0) + (f.b ? 1 : 0);
const twinOpen = (c) => wordsOf(c.kicker).length + 1 + wordsOf(c.line).length + wordsOf(c.chip).length + 1 + wordsOf(c.big).length;
function twinAt(c, i) {
  if (i === 0) return Math.round(1500 * PACE);
  let t = (c.chip ? 2.1 : 1.5) * PACE + RISE + readFor(twinOpen(c) + twinWords(c.facts[0]));
  for (let k = 1; k < i; k++) t += LAND + beatRead(twinWords(c.facts[k]));
  return Math.round(t * 1000);
}
const twinEnd = (c) => { const n = c.facts.length - 1; return twinAt(c, n) / 1000 + LAND + dwellFor(twinOpen(c) + twinWords(c.facts[n])); };
/** The two figures under the twin's stacks, for one fact (a fact without figures leaves only the names). */
function twinTags(el, f, swap) {
  el.querySelectorAll('.twl').forEach((t, i) => {
    const b = t.firstElementChild, v = esc((i ? f.b : f.a) || '');
    t.classList.add('on');
    t.classList.toggle('bare', !v);
    if (b.dataset.now === v) return;
    if (b.dataset.now == null || !v) b.innerHTML = v; else swap(b, v);
    b.dataset.now = v;
  });
}

// One entry per chapter id: the shot behind it, how long it holds, its layout,
// and anything that has to follow the camera.
//
// `beats(c, Y, el)`, where a chapter has them, is what it says after its figure lands, in order: any of the
// words `say` takes (kicker, count, big, unit, line, note), `cue` (handed to the shot, which steps that thing
// forward; null lets it go), `rank` (the rank line lands), `seg` (the agents' filter), `run` (anything else).
// Beats start once the chapter's own words have been read (READ), counted from when its count lands, or from about
// `beatAt` seconds where nothing counts. The chapter's length follows from them; `landAt` is only the guess the
// progress slash uses before the landing.
const VIEW = {
  // 01 — bottom-left, under the current of cards.
  volume: {
    shot: (c, Y) => ['stream', { year: Y.year }], landAt: 1.6, mood: 0.2,
    html: (c, Y) => `<div class="bl">${kicker(c)}${yearLine(Y)}${figure(c)}<p class="line r" style="--d:800">${esc(c.line)}</p>${rankTag(c, 0, 'wait')}${hint('Each card is a month. Tap one to keep it.')}</div>`,
    probe: (d, c, Y, kept) => ({ label: `${MONTHS_LONG[d.month]} ${Y.year}`, hint: kept ? AGAIN : KEEP }),
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 1500, delay: 250 }),
    // A typical month, the biggest (its card turns to the lens), the biggest wire, and the year again.
    beats(c, Y) {
      const m = Y.peakMonth, top = Y.spendM[m];
      return [
        { kicker: 'Average month', count: { to: Y.avgMonth, fmt: usdShort }, line: 'Every month, on average.' },
        { kicker: 'Biggest month', count: { to: top, fmt: usdShort }, line: `${MONTHS_LONG[m]}. ${times(top, Y.avgMonth)} your average.`, cue: m },
        ...(Y.wires ? [{ kicker: 'Biggest wire in', count: { to: Y.wires.in, fmt: usdShort }, line: `The biggest out was ${usdShort(Y.wires.out)}.`, cue: null }] : []),
        yearBeat(c),
      ];
    },
    // Touch a card: it is a month, and the figure becomes that month's.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, ui.base(c));
      const v = Y.spendM[d.month], diff = v / Y.avgMonth - 1, name = MONTHS_LONG[d.month];
      ui.say(el, {
        kicker: `Volume · ${name} ${Y.year}`, count: { to: v, fmt: usdShort }, line: `${name} moved ${usdShort(v)}.`,
        note: `<span>${pct(Math.abs(diff))} ${diff >= 0 ? 'over' : 'under'} your average month.</span>`,
      });
    },
  },

  // 02 — the figure is pinned to the top of the tallest day.
  spike: {
    shot: (c, Y) => ['calendar', { daily: Y.daily, monthStart: Y.monthStart, spike: Y.spike, year: Y.year }], landAt: 2.4, mood: 0.07,
    html: (c, Y) => `
      <div class="tl">${kicker(c)}${yearLine(Y)}</div>
      <div class="pin"><span class="mega" data-count data-final="${esc(c.big)}">${esc(c.fmt(0))}</span></div>
      <div class="bl"><p class="line late">${esc(c.line)}</p>${rankTag(c, 0, 'wait')}${hint('Drag to move around the year. Tap a day to keep it.')}</div>`,
    probe: (d, c, Y, kept) => ({ label: dayShort(Y, d.day), hint: kept ? AGAIN : KEEP }),
    enter: (el, ctx, c) => ctx.follow(el.querySelector('[data-count]'), c.value, c.fmt, { dur: 2000, delay: 900 }),
    // The figure hops off the spike to an ordinary day, then to the runner-up, then home.
    beats(c, Y) {
      const d = Y.daily, s = Y.spike.doy;
      const days = d.map((_, i) => i).filter((i) => d[i] > 0).sort((a, b) => d[a] - d[b]);
      const away = days.filter((i) => Math.abs(i - s) > 45);          // somewhere else in the year, so the figure travels
      const typ = (away.length ? away : days)[Math.floor((away.length ? away : days).length / 2)];
      const run = days.filter((i) => i !== s && Math.abs(i - s) > 3).pop();
      return [
        ...(typ != null ? [{ kicker: 'An ordinary day', count: { to: d[typ], fmt: usdShort }, line: `${dayLabel(Y, typ)}. The spike was ${times(Y.spike.amount, d[typ])} that.`, cue: typ }] : []),
        ...(run != null ? [{ kicker: 'Runner-up', count: { to: d[run], fmt: usdShort }, line: `${dayLabel(Y, run)}. ${d[run] >= 0.7 * Y.spike.amount ? 'Close. Not quite.' : 'Not even close.'}`, cue: run }] : []),
        yearBeat(c),
      ];
    },
    track(el, S, st) {
      if (!st.anchor) return;
      const pin = el.querySelector('.pin');
      const a = st.pinAt || [st.anchor[0], st.anchor[1] * Math.max(0.2, S.meter), st.anchor[2]];   // on the day being touched, else the spike
      const p = S.project(a[0], a[1], a[2]);
      const off = measure(el), size = measure(pin, true);        // (kept from frame to frame: boxes.js)
      const half = size.ow / 2, w = off.cw;
      const x = Math.min(w - half - 16, Math.max(half + 16, p.x - off.left));
      const y = Math.max(58, p.y - off.top - size.oh - 6);
      // A long way (the reel moving it to another day, a kept day let go) it glides all the way there; a short way (a
      // finger, the spike rising) it keeps up. A spring on the stage's clock: it sets off from rest rather than leaping the
      // first frame, a new target mid-way bends the path instead of breaking it, and 120 Hz glides as 60 Hz does.
      const t = S.time || 0, dt = pin._t == null ? 0 : Math.min(0.1, Math.max(0, t - pin._t)), far = pin._x == null ? 0 : Math.hypot(x - pin._x, y - pin._y);
      pin._t = t;
      if (pin._x == null || !st.pinMoved) { pin._x = x; pin._y = y; pin._vx = pin._vy = 0; }
      else {
        if (far > 30) pin._glide = true; else if (far < 0.5) pin._glide = false;
        const w = pin._glide ? 11 : 34;
        for (let left = dt; left > 1e-6; left -= 1 / 240) {
          const h = Math.min(left, 1 / 240);
          pin._vx += (w * w * (x - pin._x) - 2 * w * pin._vx) * h; pin._x += pin._vx * h;
          pin._vy += (w * w * (y - pin._y) - 2 * w * pin._vy) * h; pin._y += pin._vy * h;
        }
      }
      st.pinMoved = true;
      pin.style.transform = `translate3d(${(pin._x - half).toFixed(1)}px, ${pin._y.toFixed(1)}px, 0)`;
      pin.style.opacity = S.meter > 0.02 ? 1 : 0;
    },
    // Touch any day: the figure leaves the spike and lands on it.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, ui.base(c));
      ui.say(el, {
        kicker: c.kicker, count: { to: d.amount, fmt: usdShort }, line: `${d.label}, ${Y.year}. ${usdShort(d.amount)}.`,
        note: `<span>${d.day === Y.spike.doy ? 'Your biggest day of the year.' : `${pct(d.amount / Y.spike.amount)} of your biggest day.`}</span>`,
      });
    },
  },

  // 03 — figure top-left, counting each card as it lands; the line waits for the last one.
  issued: {
    shot: (c, Y) => ['tower', { count: Y.cards, months: Y.cardsM, year: Y.year }],
    landAt: 4.0, mood: 0.07,
    html: (c, Y) => `
      <div class="tl">${kicker(c)}${yearLine(Y)}${figure(c, 'data-fit data-max="46"')}</div>
      <div class="bl narrow"><p class="line late">${esc(c.line)}</p>${rankTag(c, 0, 'wait')}${hint(Y.own ? 'Tap a card to keep it.' : 'Tap a card to keep it.', 600)}</div>`,
    probe(d, c, Y, kept) { const k = cardOf(Y, d); return { label: `Card ${num(k.nth)} · ${MONTHS[k.m]} ${Y.year}`, hint: kept ? AGAIN : KEEP }; },
    enter: (el, ctx, c) => ctx.follow(el.querySelector('[data-count]'), c.value, c.fmt, { dur: 3600, delay: 1500 }),
    // The tower opens at the month that issued the most, then at its foot, where the year's first card is.
    beats(c, Y) {
      const out = [];
      if (Y.cards >= 12) {
        let m = 0;
        Y.cardsM.forEach((v, i) => { if (v > Y.cardsM[m]) m = i; });
        const below = Y.cardsM.slice(0, m).reduce((a, v) => a + v, 0);
        out.push({ kicker: 'Busiest month', count: { to: Y.cardsM[m], fmt: num }, line: `New cards in ${MONTHS_LONG[m]} alone.`, cue: (below + Y.cardsM[m] / 2) / Y.cards });
      }
      if (Y.cards > 1) out.push({ kicker: 'First card', big: Y.firstCardMonth, line: Y.since ? `Here since ${Y.since}.` : 'Where the stack began.', cue: 0 });
      out.push(yearBeat(c));
      return out;
    },
    // Run a hand up the tower: the figure is the card under it.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, ui.base(c));
      const { nth, m } = cardOf(Y, d);
      ui.say(el, {
        kicker: 'Card', big: num(nth), line: `Issued in ${MONTHS_LONG[m]} ${Y.year}.`,
        note: `<span>${num(Y.cardsM[m])} cards went live that month.</span>`,
      }, { quiet: true });
    },
  },

  // 04 — a ranked column under a row of months. Pick a month and the column becomes that month.
  vendors: {
    shot: (c, Y) => ['months', { months: Y.loyal && Y.loyal.months >= 6 ? Y.loyal.months : Y.top5[0].months, year: Y.year }], beatAt: 2.4, gap: 1.0, mood: 0.07,
    // The reel picks the two biggest months itself (a column of five takes a little longer to read), then the year.
    beats(c, Y) {
      const by = Y.spendM.map((_, i) => i).sort((a, b) => Y.spendM[b] - Y.spendM[a]);
      const pick = (m) => ({ cue: m, run: (el, ui) => VIEW.vendors.focus(el, m < 0 ? null : { month: m }, c, Y, ui) });
      return [pick(by[0]), pick(by[1]), pick(-1)];
    },
    // The hint sits at the head of the words, on the line of the eyebrow, and becomes the way back once a month is
    // picked (see `hint`): never over the cards.
    html: (c, Y) => `
      <div class="bl"><div class="vb">${vendorsYear(c, Y)}</div><p class="hint vhint"><span class="h-do r" style="--d:2600">Tap a month</span><button class="h-back" data-act="back">Back to the year</button></p></div>`,
    probe: (d, c, Y, kept) => ({ label: MONTHS_LONG[d.month], hint: kept ? AGAIN : 'tap to see its vendors' }),
    focus(el, d, c, Y, ui) {
      const box = el.querySelector('.vb');
      el.classList.toggle('picked', !!d);
      box.classList.add('swap');
      ui.after(150, () => {
        const was = Number(el.dataset.spend || 0);
        box.innerHTML = d ? vendorsMonth(Y, Y.month(d.month), c) : vendorsYear(c, Y);
        box.classList.add('quick');
        box.classList.remove('swap');
        ui.fit(el);
        if (d) {
          const to = Y.month(d.month).spend;
          ui.say(el, { count: { to, fmt: usdShort, from: was || to * 0.6 } });
          el.dataset.spend = to;
        } else el.dataset.spend = '';
      });
    },
  },

  // 05 — each label hangs beside its run of cards; the biggest one is the headline.
  mix: {
    shot: (c, Y) => ['ribbon', { parts: c.parts.map((p, k) => ({ ...p, vend: mixVendors(Y, k).map((r) => r.amount) })) }], beatAt: 2.4, mood: 0.14,
    // The next two runs take the headline in turn (their cards fan out), then the biggest has it back.
    beats(c, Y) {
      const top = c.parts.findIndex((p) => p.top);
      const next = c.parts.map((_, i) => i).filter((i) => i !== top).sort((a, b) => c.parts[b].share - c.parts[a].share).slice(0, 2);
      return [
        ...next.map((k) => ({ part: k, line: `${c.parts[k].label}. ${usdShort(Y.mix[k].amount)} this year.`, cue: k, run: headline })),
        { part: top, line: c.line, cue: null, run: headline },
      ];
      function headline(el, ui) { VIEW.mix.focus(el, null, c, Y, ui); }
    },
    html: (c, Y) => `
      <div class="tl">${kicker(c)}</div>
      <div class="tags">
        ${c.parts.map((p, i) => `<div class="tag${p.top ? ' top' : ''}" data-tag="${i}" style="--i:${i}"><b>${pct(p.share)}</b><span>${esc(p.label)}</span></div>`).join('')}
      </div>
      <div class="bl"><p class="line r" style="--d:2400">${esc(c.line)}</p>
        <div class="mixv" data-k="${c.parts.findIndex((p) => p.top)}">${ranks(mixVendors(Y, c.parts.findIndex((p) => p.top)))}</div>
        ${hint('One run for each kind of spend. Tap one to keep it.', 3000)}</div>`,
    probe: (d, c, Y, kept) => ({ label: `${c.parts[d.part].label} · ${pct(c.parts[d.part].share)}`, hint: kept ? AGAIN : KEEP }),
    track(el, S, st) {
      if (!st.anchors) return;
      // In Spatial the labels stand in the set as solids (words3d.js): the page's own give way to them.   (words3d)
      const box = el.querySelector('.tags'), w = st.words3d ? st.words3d.show : 0, op = w > 0.01 ? (1 - w).toFixed(3) : '';
      if (box && box.style.opacity !== op) box.style.opacity = op;
      el._mix = { S, st };                                    // (focus sets the new headline's size there and then)
      const off = measure(el);
      const tags = [...el.querySelectorAll('.tag')];
      const at = tags.map((t, i) => S.project(st.anchors[i][0], st.anchors[i][1], st.anchors[i][2]));
      tags.forEach((t, i) => {
        const p = at[i];
        const x = p.x - off.left;
        t.style.transform = `translate3d(${x.toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateY(-50%)`;
        // The headline label is as large as the room to its right allows, and no larger; nor taller than the gap
        // to the labels above and below it leaves (it is centred on its run of cards, and a short run has close
        // neighbours), so it never lands on them.
        const label = t.lastElementChild;
        if (t.classList.contains('top')) {
          const room = off.width - x - 22;
          const up = i > 0 ? p.y - at[i - 1].y - 20 : Infinity, down = i < tags.length - 1 ? at[i + 1].y - p.y - 20 : Infinity;
          const tallest = 2 * Math.min(up, down);
          let size = Math.max(20, Math.min(off.width * 0.25, room / emWidth(label.textContent, label)));
          if (Number.isFinite(tallest)) size = Math.max(20, Math.min(size, (tallest - 22) / 0.95));
          // (It holds its size through the small drifts of the cards under it: a size that moves a tenth of a pixel
          // a frame is new lines of type every frame, which a phone draws as a shimmer.)
          const had = parseFloat(label.style.fontSize);
          if (had > 0 && Math.abs(size - had) < had * 0.03) size = had;
          const px = `${size.toFixed(1)}px`;
          if (label.style.fontSize !== px) {
            label.style.fontSize = px;
            // The tail of a "y" hangs out of this tight line, onto the share set under it: give it that much room.
            const k = reach(label);
            label.style.marginBottom = k.under > 0 ? `${Math.ceil(k.under * (size / k.size) + size * 0.03 - size * 0.24)}px` : '';   // (less the metal's pad)
          }
        } else if (label.style.fontSize && !(t._morph && t._morph.held)) { label.style.fontSize = ''; label.style.marginBottom = ''; }   // (held: on its way down from the headline, morphTags)
        else if (label.style.marginBottom) label.style.marginBottom = '';
      });
    },
    // Touch a run of cards: its label becomes the headline. Let go, and the one the reel is on has it again.
    focus(el, d, c, Y, ui) {
      const rest = ui.base(c);
      const k = d ? d.part : rest.part ?? c.parts.findIndex((p) => p.top);
      const now = el.querySelector('.tag.top');
      if (!now || now.dataset.tag !== String(k)) {
        morphTags(el, (tags) => {
          tags.forEach((t, i) => t.classList.toggle('top', i === k));
          // …set at its size at once (track would only get to it on the next frame, and the move is measured now).
          const m = el._mix;
          if (m && m.S.state === m.st && m.S.shotName === 'ribbon' && !m.S.pending && !m.S.spatial) VIEW.mix.track(el, m.S, m.st);
        }, ui.calm());
      }
      const part = c.parts[k];
      ui.say(el, { line: d ? `${part.label}: ${pct(part.share)} of spend, ${usdShort(Y.mix[k].amount)}.` : rest.line });
      // …and the vendors under it are that category's.
      const box = el.querySelector('.mixv');
      if (box && box.dataset.k !== String(k)) { box.dataset.k = k; box.classList.add('quick'); box.innerHTML = ranks(mixVendors(Y, k)); }
    },
  },

  // 06 — the hour sits in the middle of the dial.
  clock: {
    shot: (c, Y) => ['dial', { values: Y.hours, peak: Y.peakHour, lead: c.setup ? LEAD : 0 }], beatAt: 3.2, mood: 0.14,
    html: (c, Y) => `
      <div class="tl">${kicker(c)}${yearLine(Y)}</div>
      <div class="pin centre"><span class="mega hh" data-value="${Y.peakHour}">${esc(c.big.replace(/[ap]m$/, ''))}</span><span class="unit">${esc(c.big.slice(-2))}</span></div>
      <div class="bl"><p class="line r" style="--d:3000">${esc(c.line)}</p>${hint('A card for every hour. Tap one to keep it.')}</div>`,
    probe: (d, c, Y, kept) => ({ label: `${hourShort(d.idx)}, all of ${Y.year}`, hint: kept ? AGAIN : KEEP }),
    track: trackCentre,
    // The figure counts round to the quietest hour (its card steps out, a roll runs round from it), then the
    // longest streak, then the peak again.
    beats(c, Y, el) {
      let q = 0;
      Y.hours.forEach((v, i) => { if (v < Y.hours[q]) q = i; });
      const h = Y.peakHour;
      return [
        { kicker: 'Quietest hour', count: { to: q, fmt: clockFmt(el) }, line: 'Hardly a swipe.', cue: q },
        Y.streak >= 14
          ? { kicker: 'Longest streak', big: String(Y.streak), unit: 'days', line: 'In a row, with a swipe every day.', cue: null }
          : { kicker: 'Hardest quarter', big: `Q${Y.hardestQuarter}`, unit: '', line: 'Your busiest three months.', cue: null },
        { kicker: c.kicker, big: String(h % 12 === 0 ? 12 : h % 12), unit: h < 12 ? 'am' : 'pm', line: c.line, cue: null, value: h },
      ];
    },
    // Point at an hour: its card steps out and the middle of the dial counts round to it.
    focus(el, d, c, Y, ui) {
      if (!d && ui.beat()) return ui.say(el, ui.beat());
      const h = d ? d.idx : Y.peakHour, at = hourShort(h);
      ui.say(el, {
        kicker: c.kicker, count: { to: h, fmt: clockFmt(el) },
        line: d && h !== Y.peakHour ? `${pct(d.value, 1)} of the year’s swipes landed at ${at}.` : c.line,
      });
    },
  },

  // 07 — the count bottom-left, the three furthest places set against it.
  map: {
    shot: (c, Y) => ['globe', { hq: Y.hq, countries: Y.countries }], landAt: 2.4, gap: 1.0, mood: 0.1,
    // Each of the three furthest places in turn: its name, its distance, its landing lit on the globe.
    beats(c, Y) {
      const far = (name) => (el) => el.querySelectorAll('.far li').forEach((li) => li.classList.toggle('on', li.dataset.name === name));
      return [
        ...Y.countries.slice(0, 3).map((p) => ({
          kicker: p.city === (p.short || p.name) ? p.city : `${p.city}, ${p.short || p.name}`, count: { to: p.miles, fmt: num }, line: Y.own ? 'Miles from home.' : `Miles from HQ in ${Y.hq.city}.`, cue: p.short || p.name, place: p.short || p.name, run: far(p.short || p.name),
        })),
        { ...yearBeat(c), place: null, run: far(null) },
      ];
    },
    html: (c) => `
      <div class="tl">${kicker(c)}</div>
      <div class="bl">
        <div class="split">
          ${figure(c, 'data-fit data-max="34"')}
          <ol class="far">${c.far.map((f, i) => `<li class="r" data-name="${esc(f.name)}" style="--d:${3000 + i * 140}"><span>${esc(f.name)}</span><b>${num(f.miles)} mi</b></li>`).join('')}</ol>
        </div>
        <p class="line r" style="--d:2400">${esc(c.line)}</p>
        ${rankTag(c, 3300)}
        ${hint('Tap a landing to open its books.', 3600)}
      </div>`,
    probe: (d) => ({ label: d.place.city === (d.place.short || d.place.name) ? d.place.city : `${d.place.city}, ${d.place.short || d.place.name}`, hint: 'tap to open its books' }),
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 1500, delay: 900, easing: ease.outCubic }),
    // Point at a landing: the figure becomes the distance.
    focus(el, d, c, Y, ui) {
      if (d && !d.place) return;
      const on = d ? d.place.short || d.place.name : ui.base(c).place;
      el.querySelectorAll('.far li').forEach((li) => li.classList.toggle('on', !!on && li.dataset.name === on));
      if (!d) return ui.say(el, ui.base(c));
      const P = d.place, where = P.city === (P.short || P.name) ? P.city : `${P.city}, ${P.short || P.name}`;
      // From the deep dive the figure is what went there; from a hand on the globe, how far it is.
      if (d.dive && P.amount != null) return ui.say(el, { kicker: where, count: { to: P.amount, fmt: usdShort }, line: `${num(P.payments)} payments, ${num(P.miles)} miles from ${Y.own ? 'home' : 'HQ'}.` });
      ui.say(el, { kicker: where, count: { to: P.miles, fmt: num }, line: Y.own ? `${num(P.miles)} miles from home.` : `${num(P.miles)} miles from HQ in ${Y.hq.city}.` });
    },
  },

  // 08 — set in the middle of the wall, like one more line of it.
  agents: {
    shot: () => ['agents', {}], landAt: 1.3, gap: 1.0, mood: 0.04,
    // The wall shows only the API calls, then only MCP, then everything, with the rank.
    beats: (c, Y) => [...(Y.agents.api ? [{ seg: 1 }] : []), ...(Y.agents.mcp ? [{ seg: 2 }] : []), { seg: 0, rank: true }],
    html: (c, Y) => `<div class="mid">${kicker(c)}${figure(c, 'data-fit data-max="38"')}<p class="line r" style="--d:900">${esc(c.line)}</p>
      <p class="segs r" style="--d:1500">
        ${Y.agents.api ? `<button data-act="seg" data-seg="1">${num(Y.agents.api)} API</button>` : ''}
        ${Y.agents.mcp ? `<button data-act="seg" data-seg="2">${num(Y.agents.mcp)} MCP</button>` : ''}
      </p>${rankTag(c, 0, 'wait')}${Y.agents.api || Y.agents.mcp ? hint('Tap API or MCP to see only those calls.', 1900) : ''}</div>`,
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 1800, delay: 300, easing: ease.outCubic }),
    // Press a count: the wall shows only those calls and the figure follows.
    seg(el, kind, c, Y, ui, S) {
      el.querySelectorAll('[data-seg]').forEach((b) => b.classList.toggle('on', Number(b.dataset.seg) === kind));
      if (S && S.shotName === 'agents') S.shot.filter(S, kind);
      ui.say(el, {
        kicker: kind === 1 ? 'API calls' : kind === 2 ? 'MCP calls' : c.kicker,
        count: { to: kind === 1 ? Y.agents.api : kind === 2 ? Y.agents.mcp : Y.agents.total, fmt: num },
        line: kind === 1 ? 'Straight to the API. No dashboard involved.' : kind === 2 ? 'Through MCP. An agent asked; the API answered.' : c.line,
      });
    },
  },

  // Hours — the same dial, turned into a year: a card for every week.
  hours: {
    shot: (c, Y) => ['dial', { values: Y.weeks, peak: Y.peakWeek, lead: c.setup ? LEAD : 0 }], landAt: 3.6, mood: 0.14,
    html: (c, Y) => `
      <div class="tl">${kicker(c)}${yearLine(Y)}</div>
      <div class="pin centre"><span class="mega" data-count data-final="${esc(c.big)}">0</span><span class="unit">hrs</span></div>
      <div class="bl"><p class="line r" style="--d:3000">${esc(c.line)}</p>${rankTag(c, 0, 'wait')}${hint('A card for every week. Tap one to keep it.')}</div>`,
    probe: (d, c, Y, kept) => ({ label: `Week of ${Y.weekLabels[d.idx]}, ${Y.year}`, hint: kept ? AGAIN : KEEP }),
    // The busiest week (a roll runs round the year from it), an ordinary week, then the year with its rank.
    beats: (c, Y) => [
      { kicker: 'Busiest week', count: { to: Y.weeks[Y.peakWeek], fmt: num }, line: `The week of ${Y.weekLabels[Y.peakWeek]}.`, cue: Y.peakWeek },
      { kicker: 'Average week', count: { to: Math.max(1, Math.round(Y.hoursIn / 52)), fmt: num }, line: 'Every week, on average.', cue: null },
      yearBeat(c),
    ],
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 1500, delay: 1000, easing: ease.outCubic }),
    track: trackCentre,
    // Point at a week: the figure counts to the hours spent in it.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, ui.base(c));
      ui.say(el, { kicker: c.kicker, count: { to: d.value, fmt: num }, unit: 'hrs', line: `Week of ${Y.weekLabels[d.idx]}: ${num(d.value)} hours.` });
    },
  },

  // 09 — a poster: the type, a word to a line, under the little scene on the card.
  standing: {
    shot: (c, Y) => ['type', { type: c.type, holo: typeCard(Y, c.type) }], beatAt: 2.2, gap: 1.0, mood: 0.12, share: true,
    // One more thing about the type every two seconds, and the card turns over with each.
    beats: (c, Y) => [...typeFacts(Y, c.type).filter(Boolean).slice(0, 3).map((line) => ({ line, cue: 1 })), { line: c.line, cue: 1 }],
    html: (c) => `
      <div class="bl">
        ${kicker(c)}
        <h2 class="poster">${c.big.split(' ').map((w, i) => `<span style="--i:${i}"><b>${esc(w)}</b></span>`).join('')}</h2>
        <p class="line r" style="--d:1300">${esc(c.line)}</p>
        ${c.chip ? `<p class="chip r" style="--d:1700">${esc(c.chip)}</p>` : ''}
        ${hint('Tap the card for one more thing about your type.', 2200)}
      </div>`,
    over: 'hero', probe: () => ({ label: 'Your card', hint: 'tap for one more thing' }),
    // Every tap on the card sets its scene off, and says one more thing.
    focus(el, d, c, Y, ui) {
      if (!d || !d.poke) return;
      const lines = [...typeFacts(Y, c.type), c.line];
      ui.say(el, { line: lines[(d.poke - 1) % lines.length] });
    },
  },

  // Field — where they stand. A sealed pouch on stage; each time what is inside it
  // changes, the label, the figure and the line change with it.
  field: {
    shot: (c) => ['sealed', { symbols: c.feats.map((f) => f.symbol) }],
    dur: (c) => SEALED.first + (c.feats.length - 2) * SEALED.step + 0.72 + 2.6 - LEAD, mood: 0.12,
    html: (c) => `<div class="bc">${kicker(c)}
      <div class="fitbox r" style="--d:300"><span class="mega" data-fit data-max="27" data-final="Top 50%">Top 50%</span></div>
      <p class="line r" style="--d:800">${esc(c.line)}</p>${hint('Tap the pouch to see another field.', 1600)}</div>`,
    enter(el, ctx, c) {
      // Back to the first one (the reel may be passing through a second time), counting down into place.
      const m = el.querySelector('.mega');
      ctx.say(el, { kicker: c.kicker, line: c.line });
      ctx.count(m, 1, { fmt: (p) => topFmt(50 - (50 - c.pct) * p), dur: 1900, delay: 350, onDone: () => { m.dataset.value = c.pct; } });
    },
    focus(el, d, c, Y, ui) {
      if (!d || d.feat == null) return;
      const f = c.feats[d.feat % c.feats.length];
      ui.say(el, { kicker: f.kicker, count: { to: f.pct, fmt: topFmt }, line: f.line });
    },
  },

  // Twin — two cards moving as one, each on a stack of cards. A fact at a time: what you share (the stacks stand
  // level), then where you part (they part); under each stack, its own figure. A tap on a card moves to the next.
  twin: {
    shot: (c) => ['twins', { h: c.facts.map((f) => f.h), auto: false }],
    dur: (c) => twinEnd(c), mood: 0.14,
    html: (c) => `${[['You', 0], [c.big, 1]].map(([who, i]) => `<div class="twl" data-twl="${i}"><b></b><span>${esc(who)}</span></div>`).join('')}
      <div class="bc">${kicker(c)}${figure(c, 'data-fit data-max="34"')}<p class="line r" style="--d:800">${esc(c.line)}</p>
      <p class="note r" style="--d:1500"><span>${esc(c.facts[0].text)}</span></p>${c.chip ? `<p class="chip rank r" style="--d:2100">${esc(c.chip)}</p>` : ''}${hint('Tap a card for another fact.', 2600)}</div>`,
    over: 'card', probe: () => ({ label: 'You and your twin', hint: 'tap for another fact' }),
    enter(el, ctx, c) {
      c.facts.forEach((f, i) => ctx.after(twinAt(c, i), () => {
        if (i) ctx.say(el, { note: `<span>${esc(f.text)}</span>` });
        twinTags(el, f, ctx.swap);
        ctx.shot('twins', (shot, S) => shot.fact(S, i));
      }));
    },
    // Each figure hangs under its own stack.
    track(el, S, st) {
      if (!st.under) return;
      const off = measure(el);
      el.querySelectorAll('.twl').forEach((t, i) => {
        const a = st.under[i], p = S.project(a[0], a[1], a[2]);
        t.style.transform = `translate3d(${(p.x - off.left).toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateX(-50%)`;
      });
    },
    focus(el, d, c, Y, ui) {
      if (!d || !d.poke) return;
      const f = c.facts[(d.poke - 1) % c.facts.length];
      ui.say(el, { note: `<span>${esc(f.text)}</span>` });
      twinTags(el, f, ui.swap);
    },
  },

  // Thanks — a letter from a person: it writes itself, line by line, and is signed. Nothing else is on
  // stage. (Given a clip instead, the clip plays and the reel stays for its length.)
  thanks: {
    shot: (c) => ['returned', { still: true, bare: !c.video }], dur: 9, mood: 0.05,
    html: (c) => (c.video ? `
      <div class="clip">
        <video playsinline preload="metadata" src="${esc(c.video)}"></video>
      </div>
      <div class="bc"><p class="eyebrow r" style="--d:120">${esc(c.kicker)}</p><p class="line r" style="--d:400">${esc(c.line)}</p></div>` : `
      <div class="tl">${kicker(c)}</div>
      <div class="letter">
        <p>${penLine(c.to ? `${c.to},` : 'Hello,')}</p>
        ${c.letter.map((para) => `<p>${[].concat(para).map((line) => penLine(line)).join('')}</p>`).join('')}
        <p class="sign">${penLine(c.big, ' hand')}<svg class="stroke" viewBox="0 0 200 20" aria-hidden="true"><path pathLength="1" d="M5 13 C 52 5, 126 3, 195 9"/></svg></p>
      </div>`),
    enter(el, ctx, c) {
      if (!c.video) { ctx.holdFor(writeLetter(el.querySelector('.letter')) / 1000 + DWELL); return; }   // (read as it is written: then a while to sit with)
      const v = el.querySelector('video');
      el.classList.remove('has-clip');
      v.onloadeddata = () => {
        el.classList.add('has-clip');
        ctx.holdFor(v.duration + 0.6);                       // stay for the length of the clip
        v.currentTime = 0;
        // The clip has a voice of its own: it follows the app's sound switch like everything else (src/sound.js).
        const S = sound();
        if (S && !S.on) v.muted = true;
        v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
      };
      v.onerror = () => el.classList.remove('has-clip');
      v.load();
    },
  },

  // 10 — centred under the card; the words leave before the last frame.
  returned: {
    // The camera goes in close on the wordmark a second after the last beat (so the words have the room first): the
    // last beat says when (returnedBeats), so `holdAt` is open here and `holdBy` is only when to expect it.
    // The finale (finale.js): the wreath closes round the card on the frame the count lands (0.5 s in, 2.4 s long).
    shot: (c, Y, st) => ['finale', { lead: c.setup ? LEAD : 0, landAt: (c.setup ? LEAD : 0) + 2.9, holdAt: Infinity,
      holdBy: st ? st.lensAt(st.list.indexOf(c)) : (c.setup ? LEAD : 0) + 2.9 + AFTER + (returnedBeats(c, Y).length - 1) * GAP + 1.0 }], landAt: 2.9, tail: 3.4, mood: 0.2,
    html: (c) => `<div class="bc">${kicker(c)}${figure(c, 'data-fit data-max="30"')}<p class="line r" style="--d:800">${esc(c.line)}</p>${rankTag(c, 0, 'wait')}${hint('Tap the card to see what it is made of.', 1600)}</div>`,
    over: 'hero', probe: () => ({ label: 'Your card', hint: 'tap to turn it over' }),
    enter(el, ctx, c) {
      ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 1800, delay: 300 });
    },
    // What it is made of, the card turning with each, then the whole of it; the words leave before the last frame.
    beats: (c, Y) => returnedBeats(c, Y),
    // Turn the card over: the total splits into what it is made of.
    focus(el, d, c, Y, ui) {
      if (!d || d.face == null) return;
      const faces = [
        { kicker: c.kicker, to: Y.returned, line: c.line },
        ...(Y.cashback ? [{ kicker: 'Cashback', to: Y.cashback, line: `${usd(Y.cashback)} in cashback, on ${usdShort(Y.spend)} of ${Y.own ? '' : 'card '}spend.` }] : []),
        ...(Y.yield ? [{ kicker: Y.own ? 'Interest' : 'Treasury yield', to: Y.yield, line: `${usd(Y.yield)} in ${Y.own ? 'interest' : 'yield'}, just for sitting there.` }] : []),
      ];
      const f = faces[d.face % faces.length];
      ui.say(el, { kicker: f.kicker, count: { to: f.to, fmt: usd }, line: f.line });
    },
  },
};

export class Story {
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    this.i = -1;
    this.list = [];
    this.active = false;
    this.paused = false;
    this.elapsed = 0;
    this.waits = [];
    this.tweens = [];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.hold = 0; this.seg = 0; this.lead = 0; this.durOverride = 0;
    this.leavings = [];             // chapters on their way out: { el, t, anims }
    this.beats = null; this.beatK = -1; this.beatNext = Infinity; this.beatWords = null; this.beatWait = 0; this.handOn = false;
    // What a tap has kept on stage (pinTo), what is under the hand (for the label beside it), and what the words are on.
    this.pin = null; this.hover = null; this.handHover = null; this.said = null; this.overT = 0;
    this.stage = null;
    this.want = null;

    // The only chrome: a row of slashes (each one a way back to its chapter).
    root.classList.add('no3d');
    root.innerHTML = `
      <div class="reel-chrome">
        <nav class="ticks" aria-label="Chapters"></nav>
        <button class="pline" data-act="line" aria-label="How far through the year"><i></i></button>
      </div>
      <div class="slides"></div>
      <div class="fx" aria-hidden="true"><i class="fx-glow"></i><i class="fx-hit"></i><i class="fx-run fx-t"></i><i class="fx-run fx-r"></i><i class="fx-run fx-b"></i><i class="fx-run fx-l"></i></div>
      <div class="probe" aria-hidden="true"></div>
      <div class="skip" aria-hidden="true"><svg viewBox="0 0 40 40"><circle class="sk-bg" cx="20" cy="20" r="17"/><circle class="sk-fg" cx="20" cy="20" r="17" pathLength="1"/></svg><span>Hold to skip</span></div>
      <div class="ghost" aria-hidden="true"><i></i><b></b></div>`;
    this.ticksEl = root.querySelector('.ticks');
    this.lineEl = root.querySelector('.pline');
    this.slidesEl = root.querySelector('.slides');
    this.probeEl = root.querySelector('.probe');
    this.ghostEl = root.querySelector('.ghost');
    this.ghost = null;                                      // the reel's own touch, while it is showing (see ghostStep)
    this.touch = 0;                                         // seconds the clock still waits after a hand was last on the scene
    this.still = 0;                                         // seconds since anything last happened by itself (fxStep)
    // The first time a chapter plays it plays whole: nothing on stage answers a hand (and nothing a hand does holds
    // the clock) until its last beat has landed (`free`, tick). Then it is theirs to explore. A chapter seen before,
    // and one the scrub or the last screen opened, is free from the start. (The slashes, the keys, the line, the menu
    // and leaving always work.)
    this.seen = new Set(); this.free = true; this.lastBeatAt = 0;
    // Scrolling (swipeMove): the words being moved by a hand or the wheel, and what the line over the bar says of it.
    this.swipeEl = null; this.swiping = null; this.peeks = 0; this.peekI = -1; this.peekUntil = 0; this.peekAnim = null;
    this.coarse = matchMedia('(pointer: coarse)').matches;
    try { this.learned = localStorage.getItem('slashed.swiped') === '1'; } catch { this.learned = false; }
    tiltCards(this.slidesEl);
    this.bind();
    this.dive = typeof Dive === 'function' ? new Dive(this) : null;   // the deep dive (dive.js)
    this.fires = 0; this.moving = false;                    // (advance)
    this.mouse = { on: false, x: 0, y: 0 }; this.reading = false; this.wordsAt = 0; this.wordBoxes = []; this.boxesOf = null;
    this.lengths = []; this.plans = []; this.readsOf = [];  // how long each chapter turned out to run, or is planned to, past its lead (lengthOf)
    this.bar = typeof reelBar === 'function' ? reelBar(this) : null;  // the line as a timeline (scrub.js)
    if (document.fonts) document.fonts.addEventListener('loadingdone', () => { for (const n of this.slidesEl.children) { n._fitHtml = null; n._fits = null; } });
  }

  get count() { return this.list.length; }
  get chapter() { return this.list[this.i] || null; }
  get view() { return this.chapter ? VIEW[this.chapter.id] : null; }
  get atIndex() { return this.i === this.list.length; }

  bind() {
    const r = this.root;
    let down = null;
    let holdTimer = 0, ringTimer = 0, skipTimer = 0;
    const skipEl = r.querySelector('.skip');
    const ringOff = () => { clearTimeout(ringTimer); clearTimeout(skipTimer); skipEl.classList.remove('on', 'go'); };
    const release = () => { clearTimeout(holdTimer); ringOff(); this.paused = false; r.classList.remove('held'); };
    // The ring sits just over the finger (a thumb would hide it under), kept on the screen.
    const ringAt = (x, y) => {
      const W = r.clientWidth || innerWidth;
      skipEl.style.transform = `translate3d(${clamp(x, 44, W - 44).toFixed(1)}px, ${Math.max(60, y - 74).toFixed(1)}px, 0)`;
    };
    // A plain tap where a tap used to move the reel on: the ring's words alone, for a moment, say how (a few times).
    let told = 0, toldT = 0;
    const tell = (x, y) => {
      if (told >= 3 || this.reduced) return;
      told++;
      ringAt(x, y);
      skipEl.classList.remove('on', 'go'); skipEl.classList.add('tell');
      clearTimeout(toldT); toldT = setTimeout(() => skipEl.classList.remove('tell'), 1400);
    };

    r.addEventListener('pointerdown', (e) => {
      // Beside the deep dive the stage is still there to be handled: a drag turns it and the books stay open, and it
      // is a tap that shuts them (or, on another landing of the globe, opens that one's): see pointerup.
      if (this.diving) { if (e.isPrimary && !e.target.closest('button, a')) down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, dive: true }; return; }
      if (e.target.closest('button, a')) return;
      // (One finger, or the main button: a second finger or a right click is not a hold, and its lifting may never come.)
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, swipe: null, thing: false, trail: [[e.clientY, performance.now()]] };
      if (this.peekAnim) { this.peekAnim.cancel(); this.peekAnim = null; }
      // Holding still pauses the year, but on the last screen there is no clock to pause: a slow press on a case
      // there is a press on the case, and nothing dims under the finger.
      if (!this.atIndex && this.free) holdTimer = setTimeout(() => { this.paused = true; r.classList.add('held'); }, 260);
      // Held long enough, it skips on. (Not on the last screen, not in Spatial, not on the last chapter's way out, and
      // not with a hand on something on stage: that is a press on the thing. Not with a mouse either: on a desk the
      // right side, a click or the keys move it on, and no ring or words come up under the cursor.)
      if (e.pointerType !== 'mouse' && !this.atIndex && !this.frozen && this.i < this.list.length && !document.body.classList.contains('spatial')) {
        const d = down, x = e.clientX, y = e.clientY;
        ringTimer = setTimeout(() => {
          if (down !== d || d.moved || this.handOn) return;
          clearTimeout(toldT); skipEl.classList.remove('tell', 'go');
          ringAt(x, y);
          void skipEl.offsetWidth;                              // (so the ring fills from empty every time)
          skipEl.classList.add('on');
        }, RING * 1000);
        skipTimer = setTimeout(() => {
          if (down !== d || d.moved || this.handOn) return;
          down = null;                                         // the lifting finger after this is no tap
          clearTimeout(holdTimer); clearTimeout(ringTimer);
          this.paused = false; r.classList.remove('held');
          skipEl.classList.remove('on'); skipEl.classList.add('go');
          clearTimeout(toldT); toldT = setTimeout(() => skipEl.classList.remove('go'), 600);
          this.buzz(14);
          this.next();
        }, SKIP * 1000);
      }
    });
    r.addEventListener('pointermove', (e) => {
      if (this.probeEl.classList.contains('on')) this.placeProbe(e.clientX, e.clientY);
      // A cursor resting on the words holds the reel for as long as it is there (tick): reading is not hurried.
      if (e.pointerType === 'mouse') { const m = this.mouse; m.on = true; m.x = e.clientX; m.y = e.clientY; this.reading = this.free && this.onWords(m.x, m.y); }
      // (Only the finger that went down: a second one is neither a drag nor a tap.)
      if (!down || e.pointerId !== down.id) return;
      if (down.dive) { if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down.moved = true; return; }
      const tr = down.trail, now = performance.now();
      tr.push([e.clientY, now]);
      while (tr.length > 2 && now - tr[0][1] > 100) tr.shift();   // (the last tenth of a second: how fast it is going now)
      if (!down.moved) {
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 12) return;
        // A drag is for the things on stage, or (up or down, mostly) the reel itself: keep the chapter where it is meanwhile.
        down.moved = true;
        clearTimeout(holdTimer);
        ringOff();
        if (this.free) this.paused = true;
      }
      this.swipeMove(down, e);
    });
    r.addEventListener('pointerup', (e) => {
      if (!down || e.pointerId !== down.id) return;
      const held = this.paused && !down.moved;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      const dtm = performance.now() - down.t;
      const moved = down.moved, beside = down.dive, d0 = down;
      down = null;
      release();
      if (beside) {
        if (moved || !this.diving) return;
        const S = this.stage;
        if (S && !S.pending && S.shotName === 'globe' && S.shot.tap) { S.rayAt(e.clientX, e.clientY); if (S.shot.tap(S)) return; }
        this.dive.hide();                                      // a tap beside the deep dive shuts it
        return;
      }
      if (moved) {
        // Up or down, far or fast enough: the next chapter or the one before (on the first, down leaves the reel).
        // (Not when that drag was sliding the thing on stage itself, the year's calendar under a finger: shots.js PAN.)
        if (d0.swipe && !this.sliding()) {
          const tr = d0.trail, a = tr[0], b = tr[tr.length - 1];
          const v = b[1] - a[1] > 8 ? (b[0] - a[0]) / (b[1] - a[1]) : 0;        // px/ms, down positive
          const H = r.clientHeight || innerHeight;
          const far = Math.abs(dy) > Math.max(64, H * (d0.thing ? SW_THING : SW_GO));
          const fast = Math.abs(v) > (d0.thing ? SW_THING_FLICK : SW_FLICK) && Math.abs(dy) > SW_MIN && Math.sign(v) === Math.sign(dy);
          if (Math.abs(dy) > Math.abs(dx) && (far || fast)) { this.swipeGo(dy < 0 ? 1 : -1, true); return; }
        }
        this.settle();
        if (this.stage && this.stage.shot && (this.stage.shot.drag || this.stage.shot.down)) this.touched(2.6);   // they were turning something
        return;
      }
      // (A finger resting on something on stage is a press on that thing: let go within a second, it is still a tap,
      // however carefully it was put down. Anywhere else a slow press is a hold, which pauses.)
      if ((held && !this.handOn) || dtm > (this.atIndex || this.handOn ? 900 : 420)) return;
      // The chapter is still playing through (it has the stage): a tap brings on the next thing in it, all of it.
      if (!this.free) { if (!this.atIndex && e.clientX >= r.clientWidth * 0.28 && !document.body.classList.contains('spatial')) this.onward(); return; }
      if (performance.now() - (this.openedAt || 0) < 1200) return;   // the second click of a double click on a case: the chapter it opened stays
      // Something on stage took it. If what it did was open a chapter (a case on the last screen), that chapter starts
      // on its own clock: the hand was on the case, not on it.
      const was = this.i;
      if (this.stage && this.stage.tapAt(e.clientX, e.clientY)) { if (this.i === was) this.touched(3.2); return; }
      // In Spatial a hand on the room is someone looking about, not asking for the next chapter: nothing is skipped
      // (the year still goes on by itself, and the slashes along the top or the keys move it on).
      if (document.body.classList.contains('spatial')) { this.touched(1.6); return; }
      // On the last screen a tap beside the cases turns the arc one case that way (it goes round, so for ever).
      if (this.atIndex) { const x = e.clientX / r.clientWidth; if (x < 0.28) this.turnCases(-1); else if (x > 0.72) this.turnCases(1); return; }
      // A tap on the left goes back. Anywhere else it brings on the next thing: the rest of the words coming in, then
      // each beat, then the next chapter (a hold of SKIP seconds goes straight to the next chapter: above).
      if (e.clientX < r.clientWidth * 0.28) this.prev(); else this.onward();
    });
    r.addEventListener('pointercancel', (e) => { if (down && e.pointerId !== down.id) return; down = null; release(); this.settle(); });
    // A thumb that went down on the line along the bottom and then up or down: the bar lets go of it, and it is a
    // scroll of the reel from where it went down (scrub.js handoff).
    this.adoptSwipe = (e, x, y) => {
      if (!this.active || this.frozen || this.diving) return;
      const t = performance.now();
      down = { id: e.pointerId, x, y, t: t - 80, moved: true, swipe: null, thing: false, trail: [[y, t - 80], [e.clientY, t]] };
      if (this.free) this.paused = true;
      this.swipeMove(down, e);
    };

    // The wheel, and a trackpad's two fingers: down the page is on through the year, up is back (swipeGo). The words
    // lean the way it is going as it gathers. (Not over anything that scrolls on its own, nor with the pinch's ctrl.)
    const wh = { acc: 0, last: 0, at: 0, lock: false, peak: 0, settleT: 0 };
    r.addEventListener('wheel', (e) => {
      if (!this.active || this.frozen || this.diving || this.overlay || e.ctrlKey || document.body.classList.contains('spatial') || document.querySelector('.sheet-backdrop, .slash-menu.open, .ask.on')) return;
      for (let n = e.target; n && n !== r; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return;
      }
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? (r.clientHeight || innerHeight) : 1;
      const dy = e.deltaY * k, dx = e.deltaX * k;
      if (Math.abs(dy) < Math.abs(dx)) {
        // Sideways on the last screen turns the arc of cases, one push at a time.
        if (this.atIndex && Math.abs(dx) > 4) {
          e.preventDefault();
          const now = performance.now();
          if (now - wh.last > WHEEL_QUIET || now - wh.at > WHEEL_AGAIN * 1.4) { wh.at = now; this.turnCases(dx > 0 ? 1 : -1); }
          wh.last = now;
        }
        return;
      }
      e.preventDefault();
      const now = performance.now(), quiet = now - wh.last > WHEEL_QUIET;
      // Still coasting from the last chapter's push: nothing, unless it is a fresh push (harder than it was going).
      if (wh.lock && !quiet && !(now - wh.at > WHEEL_AGAIN && Math.abs(dy) > wh.peak * 1.6 && Math.abs(dy) > 12)) {
        wh.peak = Math.min(wh.peak, Math.abs(dy)) * 0.6 + Math.abs(dy) * 0.4;
        wh.last = now;
        return;
      }
      if (wh.lock || quiet || Math.sign(dy) !== Math.sign(wh.acc)) wh.acc = 0;
      wh.lock = false;
      wh.last = now;
      wh.acc += dy;
      const dir = wh.acc > 0 ? 1 : -1;
      const can = dir > 0 ? !this.atIndex : this.i > 0;
      if (can && Math.abs(wh.acc) >= WHEEL_GO) {
        wh.lock = true; wh.at = now; wh.peak = Math.abs(dy); wh.acc = 0;
        clearTimeout(wh.settleT);
        this.swipeGo(dir, false);
        return;
      }
      this.drift(-wh.acc * (can ? 1.4 : 0.5), false);
      clearTimeout(wh.settleT);
      wh.settleT = setTimeout(() => { wh.acc = 0; this.settle(); }, 220);
    }, { passive: false });
    r.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.mouse.on = false; this.reading = false; } });
    // A finger held down on a phone is a hold, not a press for the page's own menu.
    r.addEventListener('contextmenu', (e) => { if (down && e.pointerType !== 'mouse') e.preventDefault(); });

    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose();
      else if (a === 'share') this.cb.onShare(this.type, this.shareOf());
      else if (a === 'explore') this.cb.onExplore();
      else if (a === 'party') this.cb.onParty && this.cb.onParty();
      else if (a === 'journey') this.cb.onStory && this.cb.onStory();
      else if (a === 'tick') this.go(Number(b.dataset.i));
      else if (a === 'line' && !this.bar) {
        // The rail along the bottom is the whole year: a tap on it goes to the chapter at that point. (As a timeline,
        // scrub.js, it takes its own presses.)
        const rr = b.getBoundingClientRect();
        this.go(clamp(Math.floor(((e.clientX - rr.left) / Math.max(1, rr.width)) * this.list.length), 0, this.list.length - 1));
      }
      else if (a === 'seg') {
        const c = this.chapter, kind = Number(b.dataset.seg);
        this.seg = this.seg === kind ? 0 : kind;                    // the same word again shows everything
        if (c && VIEW[c.id].seg) VIEW[c.id].seg(this.slidesEl.children[this.i], this.seg, c, this.Y, this.ui(), this.stage);
        this.slidesEl.children[this.i].classList.toggle('pinned', this.seg !== 0);   // the hint line becomes the way back
      }
      else if (a === 'back') this.back();
      else if (a === 'chapter') this.goId(b.dataset.id);
    });

    // Keys: → / ↓ / D / S (or space) on, ← / ↑ / A / W back; a number goes straight to that chapter (two digits typed
    // quickly make one number, so 1 then 2 is chapter 12); Esc leaves.
    const digits = { v: 0, t: 0 };
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.diving || this.overlay || document.querySelector('.sheet-backdrop') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      // On the last screen, left and right turn the arc of cases (round and round); up goes back into the reel.
      if (this.atIndex && (k === 'ArrowRight' || k === 'd' || k === 'ArrowLeft' || k === 'a')) { e.preventDefault(); this.turnCases(k === 'ArrowRight' || k === 'd' ? 1 : -1); }
      else if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === 'd' || k === 's' || (k === ' ' && !e.target.closest('button'))) { e.preventDefault(); this.next(); }
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'a' || k === 'w') { e.preventDefault(); this.prev(); }
      else if (k === 'Escape') this.cb.onClose();
      else if (/^[0-9]$/.test(k)) {
        const now = performance.now(), d = Number(k);
        const two = now - digits.t < 600 && digits.v * 10 + d <= this.list.length ? digits.v * 10 + d : null;
        digits.v = two ?? d; digits.t = now;
        const n = two ?? (d === 0 ? 10 : d);
        if (n >= 1 && n <= this.list.length) this.go(n - 1);
      }
    });
    window.addEventListener('resize', () => { if (this.active) this.fit(); }, { passive: true });
  }

  /** The 3D stage loads lazily; hook it up whenever it arrives. */
  attach(stage) {
    this.stage = stage;
    this.root.classList.remove('no3d');
    stage.on('probe', (d) => this.hovered(d));               // only under the hand: the label beside it, the words stay
    stage.on('focus', (d) => this.focus(d));
    stage.on('pin', (d) => this.pinTo(d));                     // a tap kept something (null: let it go)
    stage.handsOff = !this.free;
    if (!this.active) return;
    if (this.want) { stage.words = this.wantWords || null; stage.go(...this.want); }
    if (this.caption) stage.setCaption(this.caption);
  }

  /**
   * Something on stage is being touched (or has been let go: `null`). The
   * chapter decides what its words do about it. While a hand is on something
   * the chapter waits, so nobody is moved on mid-look.
   */
  focus(d) {
    if (this.frozen) return;                                // the share sheet has the stage: what it does there is not ours
    if (d && d.explore != null) { if (this.dive && this.active && !this.atIndex) this.dive.show(d.explore); return; }   // open its books
    if (this.diving && !(d && d.dive)) return;              // the deep dive is saying what is picked
    const c = this.chapter;
    if (this.active && this.atIndex && d) {
      // On the last screen the stage says which case is in the middle, and which one was opened.
      if (d.centre != null) this.showPick(d.centre);
      else if (d.open != null) { this.openedAt = performance.now(); this.go(d.open); }
      return;
    }
    if (!this.active || !c) return;
    // Between chapters the stage is still showing the last one for a moment. What a hand
    // touches there belongs to that chapter, not this one: these words are not about it.
    if (d && this.stage && this.stage.pending) return;
    // The label beside the hand names what is under it (showProbe); a tap that has been and gone is not under it.
    if (!(d && d.dive)) this.hovered(d && ['month', 'day', 'idx', 'part', 'card', 'place'].some((k) => d[k] != null) ? (this.handHover = d) : (this.handHover = null));
    if (!d && !this.focused) return;                        // nothing was being touched: nothing to put back
    const shown = d || this.pin;                            // let go, the words go back to what a tap kept, if anything
    this.focused = !!shown;
    this.handOn = !!d && d.poke == null && d.face == null && d.feat == null;   // resting on something, not a tap that has been and gone
    if (d && d.feat != null) this.feat = d.feat;            // which thing the pouch holds now (shareOf posts that one)
    // The reel always moves on by itself. A finger on something holds it a moment (a picked month a little longer);
    // a cursor that only passes over things changes the words but never stops the clock.
    const pressed = !!(this.stage && this.stage.ptr && this.stage.ptr.down);
    // …and a cursor that is being moved from thing to thing is a hand at work: the clock waits while it explores.
    if (d && !pressed && this.stage && this.stage.ptr && !this.stage.ptr.touch && performance.now() - this.stage.ptr.t < 500) this.touched(2.2);
    const hold = d && d.sticky ? 4.5 : d && pressed && d.poke == null && d.face == null && d.feat == null ? 2.5 : 0;
    this.hold = this.pin ? Math.max(this.hold, hold) : hold;  // (what a tap kept holds the clock a while, whatever the hand does)
    // A rank line is about the year's figure: it steps back while the figure is something else.
    this.slidesEl.children[this.i].classList.toggle('probing', !!shown && shown.feat == null && shown.poke == null && shown.face == null);
    if (!d && this.pin && sameThing(this.said, this.pin)) return;   // the hand left the thing it kept: the words are on it
    this.said = shown;
    const v = VIEW[c.id];
    if (v.focus) v.focus(this.slidesEl.children[this.i], shown, c, this.Y, this.ui());
  }

  /**
   * A tap kept something on stage (`null`: it let it go). The words stay on it while the hand goes elsewhere, the
   * chapter's hint line becomes the way back (`.pinned`), and the year's clock waits on it a while. A beat that comes
   * after drops it (playBeat), as does the next chapter.
   */
  pinTo(d) {
    if (this.quiet || this.frozen || !this.active || this.atIndex || this.diving) return;
    if (this.stage && this.stage.pending) return;
    const c = this.chapter, el = this.slidesEl.children[this.i];
    if (!c || !el) return;
    // Kept under a tap, or let go by one: heard. (Let go by the reel moving on, with no hand near it: not.)
    const ptr = this.stage && this.stage.ptr, byHand = ptr && (ptr.down || performance.now() - ptr.t < 700);
    if (byHand && (!!d !== !!this.pin || (d && !sameThing(d, this.pin)))) fx(d ? 'pick' : 'back');
    this.pin = d || null;
    el.classList.toggle('pinned', !!d);
    this.hold = d ? 7 : 0;
    this.showProbe();                                          // "tap to keep it" turns to "tap again for the year"
    const shown = d || this.handHover;
    this.focused = !!shown;
    el.classList.toggle('probing', !!shown);
    if (sameThing(this.said, shown) || (!shown && !this.said)) return;
    this.said = shown;
    const v = VIEW[c.id];
    if (v.focus) v.focus(el, shown, c, this.Y, this.ui());
  }

  /** The way back ("Back to the year"): whatever a tap kept is let go, and the chapter is about the whole year again. */
  back() {
    const S = this.stage, c = this.chapter, el = this.slidesEl.children[this.i];
    if (!c || !el) return;
    const v = VIEW[c.id];
    if (this.seg && v.seg) { this.seg = 0; v.seg(el, 0, c, this.Y, this.ui(), S); el.classList.remove('pinned'); }
    else if (S && !S.pending && S.shot && S.shot.pin && this.want && S.shotName === this.want[0]) S.shot.pin(S, -1);   // the stage lets go, and says so
    else this.pinTo(null);
    this.touched(2.4);
  }

  /** Under the hand now (`null`: nothing): the label beside it says what it is, and what a tap does. */
  hovered(d) {
    this.hover = d && typeof d === 'object' ? d : null;
    this.showProbe();
  }

  showProbe() {
    const v = this.view, d = this.hover;
    this.probe(d && v && v.probe && this.active && !this.atIndex && !this.diving ? v.probe(d, this.chapter, this.Y, sameThing(d, this.pin)) : null);
  }

  /**
   * The chapters whose one thing to touch is the card itself (`over` in VIEW: 'hero', or 'card' for any card on
   * stage): the stage says nothing about a hand over it, so the label asks it, a few times a second.
   */
  feel(dt) {
    const v = this.view, S = this.stage;
    if (!v || !v.over || (this.overT -= dt) > 0) return;
    this.overT = 0.1;
    const live = S && !S.pending && !S.spatial && S.shot && this.want && S.shotName === this.want[0] && S.ptr.on && (!S.ptr.touch || S.ptr.down);
    const on = live && (v.over === 'hero' ? !!S.pickHero() : S.pickCard() >= 0);
    if (on !== !!(this.hover && this.hover.over)) this.hovered(on ? { over: true } : null);
  }

  /**
   * Whether a point is on the words of the chapter on screen: on its letters, give or take a little, not anywhere in
   * the column they are set in. (Where they are is looked at again at most four times a second.)
   */
  onWords(x, y) {
    const el = this.slidesEl.children[this.i];
    if (!el || !this.chapter || !this.active) return false;
    const now = performance.now();
    if (now - this.wordsAt > 250 || this.boxesOf !== el) {
      this.wordsAt = now; this.boxesOf = el; this.wordBoxes.length = 0;
      const range = document.createRange(), M = 10;
      for (const n of el.querySelectorAll('.eyebrow, .mega, .unit, .line, .note, .chip, .poster, .ranks, .far, .tag, .segs, .letter, .twl, .cue')) {
        range.selectNodeContents(n);
        const b = range.getBoundingClientRect();
        if (b.width && b.height && Number(getComputedStyle(n).opacity) > 0.1) this.wordBoxes.push(b.left - M, b.top - M, b.right + M, b.bottom + M);
      }
    }
    const B = this.wordBoxes;
    for (let k = 0; k < B.length; k += 4) if (x > B[k] && y > B[k + 1] && x < B[k + 2] && y < B[k + 3]) return true;
    return false;
  }

  /** Lock the stage to the hand while a chapter plays through for the first time (`on`), or let it go. */
  lock(on) {
    this.free = !on;
    this.root.classList.toggle('locked', on);
    if (this.stage) this.stage.handsOff = on;
  }

  /**
   * Whether the chapter on screen has played through: its last beat has come and had a breath to land (SETTLE), or,
   * with no beats, its own words and figure are in and have had that breath.
   */
  landed() {
    const SETTLE = 1.2;
    if (this.beats) return this.beatK >= this.beats.length - 1 && this.elapsed - this.lastBeatAt >= SETTLE;
    return this.elapsed >= this.lead + this.landGuess(this.i) + SETTLE;
  }

  /** A hand was on the scene: the clock waits `s` seconds from now (each touch renews it). */
  touched(s) {
    if (!this.active || this.atIndex || this.frozen || !this.free) return;
    this.touch = Math.max(this.touch, Math.min(1.9, s * 0.65));   // (short: the reel picks up again soon after a hand lets go)
    this.root.classList.add('touching');
  }

  /**
   * A beat, a figure landing: a quick flash and ring from under the words (styles.css .fx-hit), and a tap of the
   * phone's motor. It counts as something happening.
   */
  kick() {
    this.still = 0;
    if (this.seeking || this.reduced) return;
    const r = this.root;
    r.classList.remove('kick');
    void r.offsetWidth;                                       // (so the flash starts again, beat after beat)
    r.classList.add('kick');
    clearTimeout(this.kickT);
    this.kickT = setTimeout(() => r.classList.remove('kick'), 600);
    this.buzz(8);
  }

  /**
   * No dead air: once nothing has happened by itself for a breath (no count running, no beat, no words turning over),
   * light runs round the edge of the screen until something does (styles.css #story.quiet). Not while a hand holds
   * the reel, and not on the last screen, where nothing is waiting to happen.
   */
  fxStep(dt) {
    const busy = this.moving || !!this.ghost || this.paused || this.reading || this.atIndex || this.elapsed < this.lead;
    this.still = busy ? 0 : this.still + dt;
    const q = this.still > 0.45;
    if (q !== this.root.classList.contains('quiet')) this.root.classList.toggle('quiet', q);
  }

  /**
   * The reel's own touch. When a beat makes the stage do something a hand could do (pick a place on the globe, lift
   * a month, turn the card), a fingertip of light comes down where the finger would go, presses, and lets go: the
   * scene shows how it is played with by playing with itself first. The shot says where (`spot`), every frame, so
   * the touch rides on whatever it is touching; a place still on the far side of the globe is waited for.
   */
  ghostStep(dt) {
    const g = this.ghost;
    if (!g) return;
    const el = this.ghostEl, S = this.stage;
    const spot = S && !S.pending && !S.spatial && S.shot && S.shot.spot ? S.shot.spot(S) : null;
    if (spot) { g.at = S.project(spot.x, spot.y, spot.z, g.at || {}); if (g.at.behind) g.at = null; }
    // Not in reach yet (the far side of the globe, a card still on its way in, a point off the screen): wait for it, a little.
    // (The page's size comes from boxes.js, which keeps it from frame to frame: read from the page itself, on every
    // frame of the wait, it made the browser lay the page out in the middle of the frame.)
    const room = measure(this.root), W = room.cw, H = room.ch;
    const inReach = !!spot && !!g.at && g.at.x > 24 && g.at.x < W - 24 && g.at.y > 60 && g.at.y < H - 60;
    if (g.t === 0 && !inReach) { g.at = null; if ((g.wait += dt) > 2.6) this.ghost = null; return; }
    g.t += dt;
    if (g.t >= 1.2 || !g.at) { this.ghost = null; el.style.opacity = '0'; return; }
    const a = 1 - Math.pow(1 - Math.min(1, g.t / 0.34), 3);                 // it comes down…
    const press = Math.sin(Math.PI * clamp((g.t - 0.34) / 0.24, 0, 1));     // …presses…
    const r = clamp((g.t - 0.42) / 0.62, 0, 1);                             // …a ring goes out from under it…
    const out = clamp((g.t - 0.8) / 0.4, 0, 1);                             // …and it lifts away
    el.style.opacity = (Math.min(1, g.t / 0.18) * (1 - out)).toFixed(3);
    el.style.transform = `translate3d(${(g.at.x + (1 - a) * 16 + out * 6).toFixed(1)}px, ${(g.at.y + (1 - a) * 22 + out * 8).toFixed(1)}px, 0)`;
    el.firstChild.style.transform = `scale(${(1.3 - 0.3 * a - 0.2 * press + 0.12 * out).toFixed(3)})`;
    el.lastChild.style.transform = `scale(${(1 + 1.9 * (1 - Math.pow(1 - r, 3))).toFixed(3)})`;
    el.lastChild.style.opacity = (g.t > 0.42 ? (1 - r) * 0.85 : 0).toFixed(3);
  }

  /** What a chapter can do to its own words. */
  ui() {
    return {
      say: (el, w, opts) => this.say(el, w, opts),
      after: (ms, fn) => { this.waits.push({ t: ms / 1000, fn, fired: false }); },
      fit: (el) => this.fit(el),
      swap: (n, html) => this.swap(n, html),
      /** What the words go back to when a hand lets go: the beat the reel is on, else the year's own. */
      base: (c) => this.baseWords(c),
      /** The beat the reel is on (null before the first). */
      beat: () => this.beatWords,
      /** Seconds from the chapter's last beat until its words have been read (READ, above). */
      dwell: () => this.dwell(this.i),
      /** Nothing should travel: reduced motion is asked for, or the reel is being scrubbed through. */
      calm: () => !!(this.reduced || this.seeking),
    };
  }

  baseWords(c) {
    const bw = this.beatWords;
    if (!bw) return base(c);
    const w = { ...base(c), ...bw };
    if (bw.big != null) delete w.count;
    if (bw.count) delete w.big;
    return w;
  }

  /** A chapter with beats runs this long, until its figure has landed and the real length is known. */
  planned() {
    return this.plan(this.i, this.lead + this.landGuess(this.i)).end;
  }

  /**
   * What chapter `i` gives the reader to read, in words (READ, above): everything on screen once its own words are
   * in (`open`), what each beat changes (`beats`), everything on screen at the end (`fin`); and how long after its
   * lead the last of its own words is in (`lastIn`). Its beats are played on a copy of its slide to count them, so a
   * beat that rebuilds a block of words (a month's column) counts as well as one that says a line. Once a chapter.
   */
  reads(i) {
    if (this.readsOf[i]) return this.readsOf[i];
    const c = this.list[i], v = c && VIEW[c.id], el = this.slidesEl.children[i];
    const r = { open: 0, beats: [], fin: 0, lastIn: 0 };
    if (!v || !el) return r;
    const copy = el.cloneNode(false);
    copy.innerHTML = el._fresh ?? el.innerHTML;
    copy.classList.remove('ranked', 'picked', 'held', 'landed', 'probing');
    copy.querySelectorAll('[style*="--d"]').forEach((n) => { r.lastIn = Math.max(r.lastIn, (parseFloat(n.style.getPropertyValue('--d')) || 0) * PACE / 1000 + RISE); });
    let was = wordsIn(copy), fig = 0, bw = null;
    r.open = r.fin = was.length;
    // (What a beat says, said to the copy: only that the words change matters here, never how they get there.)
    const put = (n, w) => {
      const set = (sel, html) => { const m = html == null ? null : n.querySelector(sel); if (m) m.innerHTML = html; };
      set('.eyebrow', w.kicker == null ? null : esc(w.kicker));
      set('.line', w.line == null ? null : esc(w.line));
      set('.note', w.note);
      set('.unit', w.unit == null ? null : esc(w.unit));
      if (w.count || w.big != null) fig = 1;
    };
    const later = [];
    const ui = {
      say: (n, w) => put(n, w), after: (ms, fn) => { later.push(fn); }, fit() {}, swap: (n, html) => { n.innerHTML = html; },
      base: (cc) => (bw ? { ...base(cc), ...bw } : base(cc)), beat: () => bw, dwell: () => 0,
    };
    for (const b of v.beats ? v.beats(c, this.Y, el) : []) {
      fig = 0;
      bw = {};
      for (const key of Object.keys(b)) if (key !== 'cue' && key !== 'rank' && key !== 'seg' && key !== 'run') bw[key] = b[key];
      put(copy, b);
      copy.classList.toggle('ranked', !!b.rank);
      try {
        if (b.seg != null && v.seg) v.seg(copy, b.seg, c, this.Y, ui, null);
        if (b.run) b.run(copy, ui, null);
        for (let k = 0; k < later.length && k < 24; k++) later[k]();
      } catch (e) { /* what it says is still counted */ }
      later.length = 0;
      const now = wordsIn(copy);
      r.beats.push(changedWords(was, now) + fig);
      r.fin = now.length;
      was = now;
    }
    return (this.readsOf[i] = r);
  }

  /** When chapter `i`'s own words are all in, as far as can be told before its figure lands: seconds after its lead. */
  landGuess(i) {
    const v = VIEW[this.list[i].id];
    return Math.max(v.beatAt != null ? v.beatAt - AFTER : v.landAt ?? 2.5, this.reads(i).lastIn);
  }

  /** From one beat of chapter `i` to its next: the words turn over (LAND), then are read. */
  step(i, k) {
    const v = VIEW[this.list[i].id];
    return Math.max(v.gap || GAP, LAND + beatRead(this.reads(i).beats[k] || 0));
  }

  /** From the last beat of chapter `i` until its last words have been read. */
  dwell(i) { return LAND + dwellFor(this.reads(i).fin); }

  /**
   * Chapter `i`, with beats, whose own words are all in at `land` (seconds, on whatever clock `land` is on): when its
   * first beat comes, when its last does, and when it ends (its last words read, and then its `tail`, if it has one,
   * for the picture alone).
   */
  plan(i, land) {
    const v = VIEW[this.list[i].id], r = this.reads(i);
    const first = land + readFor(r.open);
    let last = first;
    for (let k = 0; k < r.beats.length - 1; k++) last += this.step(i, k);
    return { first, last, end: last + this.dwell(i) + (v.tail ? Math.max(0, v.tail - TAIL) : 0) };
  }

  /** When the finale's lens is to go in on the wordmark (a little before its last words leave: returnedBeats). */
  lensAt(i) {
    const c = this.list[i];
    if (!c) return 0;
    const lead = c.setup ? LEAD : 0;
    return this.plan(i, lead + this.landGuess(i)).last + this.dwell(i) - 1.2;
  }

  /** How long the chapter on screen runs, as far as is known now (its figure landing, or a clip's length, says). */
  length() {
    const v = this.view, c = this.chapter, S = this.stage;
    if (!v) return 1;
    return this.durOverride || (this.beats ? this.planned() : this.lead + (typeof v.dur === 'function' ? v.dur(c, this.Y, S && !S.pending ? S : null) : v.dur));
  }

  /**
   * How long chapter `i` runs from its start when nothing is waited for first (the scrub's way in, scrub.js): the
   * chapter on screen as it stands, one that has played as it ran, and any other as it is planned.
   */
  lengthOf(i) {
    if (i === this.i && this.chapter) return this.length();
    const c = this.list[i], v = c && VIEW[c.id];
    if (!v) return 1;
    const lead = c.setup ? LEAD : 0;
    if (this.lengths[i]) return lead + this.lengths[i];
    if (this.plans[i] == null) {
      this.plans[i] = this.reads(i).beats.length ? this.plan(i, this.landGuess(i)).end
        : typeof v.dur === 'function' ? v.dur(c, this.Y, null) : v.dur;
    }
    return lead + this.plans[i];
  }

  /** The chapter's own clock run on by `dt` with nobody watching (the scrub, scrub.js): its waits, counts and beats. */
  run(dt) {
    this.advance(dt);
    const v = this.view;
    if (!v) return;
    this.elapsed += dt;
    if (this.beats) {
      if (this.beatK < 0 && this.beatNext === Infinity && this.elapsed > this.lead + (v.landAt ?? 2.5) + 2.5) this.armBeats();
      // (Each beat on its own time, however long the step: the next is counted from when this one was due.)
      while (this.elapsed >= this.beatNext) {
        const due = this.beatNext, k = this.beatK;
        this.playBeat();
        if (this.beatK === k) break;
        if (this.beatNext !== Infinity) this.beatNext += due - this.elapsed;
      }
    }
  }

  /**
   * How long the chapter's clock can run on from here before anything on it changes by itself: its next beat, its
   * next wait, now if a figure is counting or its beats are still to be set. (The scrub, scrub.js, takes long steps
   * over the stretches between.)
   */
  calm() {
    if (this.beats && this.beatK < 0 && this.beatNext === Infinity) return 0;
    let t = this.beatNext - this.elapsed;
    for (let k = 0; k < this.tweens.length; k++) if (!this.tweens[k].done) return 0;
    for (let k = 0; k < this.waits.length; k++) { const w = this.waits[k]; if (!w.fired && w.t < t) t = w.t; }
    return t;
  }

  /** The chapter's clock put back `d` seconds over a stretch where nothing happened (the scrub: see `fires`). */
  rewind(d) {
    this.elapsed -= d;
    for (let k = 0; k < this.waits.length; k++) if (!this.waits[k].fired) this.waits[k].t += d;
  }

  /** The chapter's figure is in: its beats begin shortly, and now its length is known. */
  armBeats() {
    if (!this.beats || this.beatK >= 0 || this.beatNext !== Infinity) return;
    // (Read from when the last of its words is in, not before: a figure can land under the setup sentence.)
    const p = this.plan(this.i, Math.max(this.elapsed, this.lead + this.reads(this.i).lastIn));
    this.beatNext = p.first;
    this.durOverride = p.end;
  }

  /** The next beat: new words (the figure counting on to its next number), and the stage pointing at what it is about. */
  playBeat() {
    // A hand resting on the stage has the words: the beat waits for it to let go, but not for long.
    if (this.handOn && this.beatWait < 1.5) { this.beatWait += 0.3; this.beatNext += 0.3; if (this.durOverride) this.durOverride += 0.3; return; }
    const v = this.view, c = this.chapter, S = this.stage, el = this.slidesEl.children[this.i];
    // The reel moves on from whatever a tap kept: the stage lets go without a word (the beat has the words now).
    if (this.pin || el.classList.contains('pinned')) {
      this.quiet = true;
      if (this.pin && S && !S.pending && S.shot && S.shot.pin && S.shotName === this.want[0]) S.shot.pin(S, -1);
      this.quiet = false;
      this.pin = null; el.classList.remove('pinned'); this.showProbe();
    }
    this.said = null;
    const k = ++this.beatK, b = this.beats[k];
    this.lastBeatAt = this.elapsed;
    this.kick();
    this.beatNext = k + 1 < this.beats.length ? this.elapsed + this.step(this.i, k) : Infinity;   // (when these have been read)
    const words = {};
    for (const key of Object.keys(b)) if (key !== 'cue' && key !== 'rank' && key !== 'seg' && key !== 'run') words[key] = b[key];
    if (words.count) words.count = { to: words.count.to, fmt: words.count.fmt };   // put back from wherever the figure is then
    this.beatWords = words;
    el.dataset.beaten = '1';
    this.say(el, b);
    el.classList.toggle('ranked', !!b.rank);
    // (The scrub running the words on alone, scrub.js, leaves the set be: it is put back, cues and all, after.)
    const set = this.seeking === 'words' ? null : S;
    if ('cue' in b && set && !set.pending && set.shot && set.shotName === this.want[0] && set.shot.cue) {
      set.shot.cue(set, b.cue);
      // What the reel has just done, a hand can do: a touch shows where.
      if (b.cue != null && set.shot.spot && !this.reduced) this.ghost = { t: 0, wait: 0, at: null };
    }
    if (b.seg != null && v.seg) { this.seg = b.seg; v.seg(el, b.seg, c, this.Y, this.ui(), set); }
    if (b.run) b.run(el, this.ui(), set);
  }

  /**
   * Change the words of a chapter: any of kicker, big, unit, line, note. Each
   * piece that actually changes flips in; `quiet` skips the flip on the figure
   * (for values that follow the hand). `count` runs the figure to a number.
   */
  say(el, w, { quiet = false } = {}) {
    let beat = 0;
    const set = (sel, html, flip = true) => {
      const n = el.querySelector(sel);
      if (!n || html == null || n.dataset.now === html) return null;
      if (n.dataset.now == null && n.innerHTML === html) { n.dataset.now = html; return null; }   // already says so
      n.dataset.now = html;
      if (flip) this.swap(n, html, 45 * beat++); else { n.innerHTML = html; this.oneLine(n); }
      return n;
    };
    set('.eyebrow', w.kicker == null ? null : esc(w.kicker));
    if (w.big != null && !w.count) beat++;                          // the figure goes second
    set('.line', w.line == null ? null : esc(w.line));
    set('.note', w.note);
    set('.unit', w.unit == null ? null : esc(w.unit), !w.count && w.big != null);   // a new kind of figure: its unit turns with it
    const m = el.querySelector('.mega');
    if (m && (w.big != null || w.count)) {
      this.tweens = this.tweens.filter((t) => t.el !== m);          // whatever was counting stops
      const text = w.count ? w.count.fmt(w.count.to) : w.big;
      // (A figure that counts is sized for the widest number it shows on the way, not only the one it ends on: so
      // it never outgrows its line, or runs into what is set beside it, while it runs. See fit.)
      const start = w.count ? w.count.fmt(w.count.from ?? Number(m.dataset.value || 0)) : '';
      if (m.dataset.final !== text || (m.dataset.from || '') !== start) { m.dataset.final = text; m.dataset.from = start; this.fit(el); }
      if (w.count) {
        const from = w.count.from ?? Number(m.dataset.value || 0), to = w.count.to, fmt = w.count.fmt;
        this.tweens.push({ el: m, to: 1, fmt: (p) => fmt(from + (to - from) * p), dur: 0.7, wait: 0, easing: ease.inOutCubic, t: 0, done: false, last: null });
        m.dataset.value = to;
        m.dataset.now = '';
      } else if (m.dataset.now !== digitize(text)) {
        m.dataset.now = digitize(text);
        if (quiet) m.innerHTML = digitize(text); else this.swap(m, digitize(text), 45);
        m.dataset.value = w.value ?? '';                             // what a count from here starts at (the clock's hour)
      }
    }
    if (!quiet && !this.seeking && el === this.slidesEl.children[this.i]) this.band();   // the stage hears of the words to come now, not when they land
  }

  /**
   * Replace a piece of type without a pop: what is there slips up and out, and
   * only then do the new words settle in. If more words arrive while it is on
   * its way out, it comes back with the latest.
   */
  swap(n, html, delay = 0) {
    // (Run on by the scrub, scrub.js, the words are simply what they would be by then.)
    if (this.reduced || this.seeking || !n.animate) { n.innerHTML = html; this.oneLine(n); return; }
    n._next = html;
    this.still = 0;
    if (n._out) return;
    n._out = n.animate(
      [{ opacity: 1, transform: 'none', filter: 'none' }, { opacity: 0, transform: 'translate3d(0,-6px,0)', filter: 'blur(5px)' }],
      { duration: 280, delay, easing: 'cubic-bezier(.66,0,.2,1)', fill: 'both' });
    n._out.onfinish = () => {
      const out = n._out;
      if (!out) return;                                        // (told twice that it has finished: a stepped clock can do that)
      n.innerHTML = n._next;
      this.oneLine(n);
      this.band();                                             // the stage hears of the new words before they show
      n._out = null;
      n.animate(
        [{ opacity: 0, transform: 'translate3d(0,9px,0)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'none' }],
        { duration: 620, easing: 'cubic-bezier(.16,.84,.24,1)', fill: 'forwards' });
      out.cancel();
    };
  }

  /** The last screen: the words under the case in the middle. */
  showPick(k) {
    const el = this.slidesEl.lastElementChild, c = this.list[k];
    if (!el || !c) return;
    if (this.pickAt != null && this.pickAt !== k) { el.classList.add('touched'); fx('tick', { p: k / Math.max(1, this.list.length - 1) }); }   // they have found the swipe: drop the hint
    this.pickAt = k;
    const rank = c.rank ? c.rank.text : c.chip || '';
    let beat = 0;
    const put = (n, html) => {
      if (n.dataset.now === html) return;
      const first = n.dataset.now == null;
      n.dataset.now = html;
      if (first) n.innerHTML = html; else this.swap(n, html, 45 * beat++);
    };
    put(el.querySelector('.pk-k'), esc(c.kicker));
    const m = el.querySelector('.pk-open .mega');
    m.dataset.final = c.big;
    put(m, digitize(c.big));
    const r = el.querySelector('.pk-r');
    r.classList.toggle('none', !rank);
    put(r, esc(rank));
    const b = el.querySelector('.pk-open');
    b.dataset.id = c.id;
    b.setAttribute('aria-label', `Open ${c.kicker}`);
    this.fit(el);
    this.band();                                               // with or without a line under the figure: the cases keep clear of it
  }

  /** A word about whatever the pointer is over, beside the pointer: what it is, then what a tap does. It eases out. */
  probe(w) {
    const p = this.probeEl;
    if (!w) { p.classList.remove('on'); return; }
    const html = typeof w === 'string' ? esc(w) : `${esc(w.label)}${w.hint ? `<span>${esc(w.hint)}</span>` : ''}`;
    if (p._now !== html) {
      p.innerHTML = html; p._now = html;
      // A finger run along the picture: a detent for each thing it passes over. (A cursor only passing by is silent.)
      const ptr = this.stage && this.stage.ptr;
      if (ptr && ptr.down) fx('tick');
    }
    p.classList.add('on');
    if (this.stage) this.placeProbe(this.stage.ptr.px, this.stage.ptr.py);
  }

  placeProbe(x, y) {
    const p = this.probeEl, r = this.root.getBoundingClientRect();
    const w = p.offsetWidth;
    // Beside a cursor, up and to the right of it; over a finger, straight above it and clear of the fingertip.
    const touch = !!(this.stage && this.stage.ptr.touch);
    const left = Math.min(r.width - w - 12, Math.max(12, x - r.left + (touch ? -w / 2 : 16)));
    p.style.transform = `translate3d(${left.toFixed(0)}px, ${Math.max(12, y - r.top - (touch ? 66 : 34)).toFixed(0)}px, 0)`;
  }

  /**
   * Size headline type to its line. `data-fit` shrinks type that would
   * overflow; `data-max` caps it (a percentage of the column). Counting
   * numbers are measured at their final value so they don't resize as they run.
   */
  /**
   * One line of words under a figure, kept on one line: if it is wider than its column it is set smaller until it
   * fits (down to its size in ONE). It is never wrapped and never cut. Measured once for each thing it says at each
   * width (the scrub says the same words over and over).
   */
  oneLine(n) {
    if (!n || !n.matches || !n.matches(ONE_SEL)) return;
    const box = n.closest('.tl, .bl, .bc, .mid, .pk, .slide') || n.parentElement;
    const avail = box ? box.clientWidth : 0;
    if (!avail) return;
    const key = `${n.innerHTML}|${avail}`;
    if (n._one === key) return;
    n._one = key;
    n.style.fontSize = '';
    n.style.width = 'max-content';
    n.style.maxWidth = 'none';
    const width = n.offsetWidth;
    n.style.width = ''; n.style.maxWidth = '';
    if (!(width > avail)) return;
    const base = parseFloat(getComputedStyle(n).fontSize);
    const min = (ONE.find((o) => n.matches(o[0])) || [0, 10])[1];
    n.style.fontSize = `${Math.max(min, Math.floor(((base * avail) / width) * 0.98 * 10) / 10)}px`;
  }

  fit(el = this.slidesEl.children[this.i]) {
    if (!el) return;
    el.querySelectorAll(ONE_SEL).forEach((n) => this.oneLine(n));
    // (A figure is measured once for each thing it says at each size of window, and set from memory after: the scrub,
    // scrub.js, has a chapter's beats say their figures over and over.)
    const memo = el._fits || (el._fits = new Map()), win = `${innerWidth}x${innerHeight}`;
    let column = 0;
    el.querySelectorAll('[data-fit]').forEach((t, n) => {
      const key = `f${n}|${t.dataset.final}|${t.dataset.from || ''}|${win}`;
      if (memo.has(key)) { t.style.fontSize = memo.get(key); return; }
      const box = t.closest('.fitbox');
      const avail = box ? box.clientWidth : 0;
      if (!avail) return;
      if (!column) column = this.slidesEl.clientWidth;
      t.style.fontSize = '';
      const keep = t.dataset.final != null ? t.innerHTML : null;
      if (keep != null) t.innerHTML = digitize(t.dataset.final);
      const cs = getComputedStyle(t), padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);   // (the metal's pad, styles.css)
      let width = t.offsetWidth - padX;
      if (keep != null && t.dataset.from) { t.innerHTML = digitize(t.dataset.from); width = Math.max(width, t.offsetWidth - padX); }
      const base = parseFloat(getComputedStyle(t).fontSize);
      let size = base;
      if (width > avail) size = (base * avail) / width;
      if (t.dataset.max) size = Math.min(size, (column * Number(t.dataset.max)) / 100);
      t.style.fontSize = `${Math.floor(size * 10) / 10}px`;
      if (keep != null) t.innerHTML = keep;
      memo.set(key, t.style.fontSize);
    });
    // Room under (and over) each figure for the letters that hang out of its box: see reach(). A figure that counts
    // is measured at what it ends on, with every digit it passes through.
    el.querySelectorAll('.mega').forEach((t, n) => {
      if (t.closest('.pin')) return;                           // pinned to the stage, with nothing set under it
      const text = (t.dataset.final != null ? t.dataset.final : t.textContent) + (t.hasAttribute('data-count') ? '0123456789,' : '');
      const key = `m${n}|${text}|${t.style.fontSize}|${win}`, had = memo.get(key);
      if (had) { t.style.marginBottom = had[0]; t.style.marginTop = had[1]; return; }
      const k = reach(t, text), air = k.size * 0.035, cs = getComputedStyle(t);
      // (Less the metal's pad, which its own negative margin gives back when nothing is set here: styles.css .mega.)
      const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
      t.style.marginBottom = k.under > -air ? `${Math.ceil(k.under + air - pb)}px` : '';
      t.style.marginTop = k.over > 0 ? `${Math.ceil(k.over - pt)}px` : '';
      memo.set(key, [t.style.marginBottom, t.style.marginTop]);
    });
    // The index: tell the grid how many rows it has, so it can share out the height.
    const grid = el.classList.contains('s-index') ? el.querySelector('.cc-grid') : null;
    if (grid) {
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 2;
      grid.style.setProperty('--rows', Math.ceil(grid.children.length / cols));
    }
    // The type poster: as big as its longest word allows.
    el.querySelectorAll('.poster').forEach((p) => {
      p.style.fontSize = '';
      const words = [...p.querySelectorAll('b')];
      words.forEach((b) => { b.style.display = 'inline-block'; });
      const widest = Math.max(1, ...words.map((b) => b.offsetWidth));
      words.forEach((b) => { b.style.display = ''; });
      const avail = p.clientWidth * 0.9;                       // leave room for the italic's overhang
      if (widest > avail) p.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(p).fontSize) * (avail / widest) * 10) / 10}px`;
      // One word to a line, set tight: where a tail on one line would meet the tops of the next ("Night" over
      // "Shift"), that line is let down by what it takes, and no more.
      const spans = [...p.children];
      let below = 0;
      spans.forEach((sp, i) => {
        const k = reach(words[i]), air = k.size * 0.05;
        const need = i ? below + k.up + air - (k.pitch + k.size * 0.04) : 0;   // .04em: the pad over each word (styles.css)
        sp.style.marginTop = need > 0 ? `${Math.ceil(need)}px` : '';
        sp.style.paddingBottom = k.under > k.size * 0.1 ? `${Math.ceil(k.under + k.size * 0.03)}px` : '';   // the box clips: keep the tail in it
        sp.style.marginBottom = k.under > k.size * 0.1 ? `${-Math.ceil(k.under + k.size * 0.03)}px` : '';
        below = k.down;
      });
      const last = words.length ? reach(words[words.length - 1]) : null;
      p.style.marginBottom = last && last.under > 0 ? `${Math.ceil(last.under)}px` : '';
    });
  }

  /** Start the reel. `at` opens on a chapter id; `type` previews another business type. */
  /**
   * Every shot the reel will ask the stage for, with what it will ask it with (the loader builds each once behind
   * the curtain, main.js `warm`, so that no chapter has anything left to make the first time it comes up).
   */
  shots(Y, type = null) {
    const list = chapters(Y, { type }).filter((c) => VIEW[c.id]);
    return [...list.map((c) => VIEW[c.id].shot(c, Y)),
      ['cases', { year: Y.year, at: 0, items: caseItems(list), loop: true }]];
  }

  open(Y, { at = null, type = null } = {}) {
    this.Y = Y;
    this.type = type;
    this.active = true;
    this.waiting = false;
    this.list = chapters(Y, { type }).filter((c) => VIEW[c.id]);
    this.lengths = []; this.plans = []; this.readsOf = [];
    this.ticksEl.innerHTML = this.list.map((c, i) =>
      `<button class="tick" data-act="tick" data-i="${i}" data-n="${i + 1}" aria-label="${esc(c.kicker)}"><i><b></b></i></button>`).join('');
    const setup = (c) => (c.setup ? `<div class="setup"><p class="setup-line">${esc(c.setup[0])}</p>${c.setup[1] ? `<p class="setup-sub">${esc(c.setup[1])}</p>` : ''}</div>` : '');
    this.slidesEl.innerHTML = this.list.map((c, i) =>
      `<article class="slide s-${c.id}${c.setup ? ' has-setup' : ''}" data-i="${i}" aria-hidden="true">${setup(c)}${VIEW[c.id].html(c, Y)}</article>`).join('') + `
      <article class="slide s-index" aria-hidden="true">
        <div class="idx">
          <p class="eyebrow">${Y.own ? `Your data · ${Y.year}` : `Wrapped ${Y.year}`}</p>
          ${chapterCards(this.list)}
          <div class="pick">
            <p class="eyebrow pk-k"></p>
            <div class="fitbox"><button class="pk-open" data-act="chapter" data-id=""><span class="mega" data-fit data-max="24"></span></button></div>
            <p class="chip pk-r"></p>
            <p class="pk-cue">Swipe. Tap a card to open it.</p>
          </div>
          <div class="actions">
            ${this.cb.onParty ? '<button class="link gold" data-act="party">Party</button>' : ''}
            ${this.cb.onStory ? '<button class="link" data-act="journey">Story</button>' : ''}
            <button class="link${this.cb.onParty ? '' : ' gold'}" data-act="share">Share</button>
            <button class="link" data-act="explore">Overview</button>
          </div>
        </div>
      </article>`;
    this.i = -1;
    this.pickAt = null;
    const start = at ? this.list.findIndex((c) => c.id === at) : 0;
    this.go(Math.max(0, start));
  }

  close() {
    if (this.dive) this.dive.hide();
    // An angle is for this sitting: the reel opens on Default the next time. (One asked for from the overview is
    // not undone here: nothing was open to close.)
    if (this.active && this.stage && this.stage.setAngle) this.stage.setAngle('cinema');
    this.active = false;
    for (const l of this.leavings) this.gone(l.el, l.anims);
    this.leavings = [];
    this.clear();
    this.want = null;
    this.probe(null);
  }

  clear() {
    this.waits = [];
    this.tweens = [];
  }

  /**
   * Advance delayed callbacks and count-ups. These run off the frame loop, not
   * window timers, so they keep working inside an immersive session where the
   * page's own requestAnimationFrame is paused.
   */
  advance(dt) {
    // (`fires` and `moving` say whether anything happened on the way: the scrub, scrub.js, goes back over a stretch
    // where nothing did without starting the chapter again.)
    this.moving = false;
    for (let k = 0; k < this.waits.length; k++) {
      const w = this.waits[k];
      if (w.fired) continue;
      w.t -= dt;
      if (w.t <= 0) { w.fired = true; this.fires = (this.fires || 0) + 1; w.fn(); }
    }
    for (let k = 0; k < this.tweens.length; k++) {
      const tw = this.tweens[k];
      if (tw.done) continue;
      this.moving = true;
      let p;
      if (tw.meter && this.stage && !this.stage.spatial && this.stage.shot) {
        p = this.stage.pending ? 0 : this.stage.meter;       // the stage is counting; follow it
      } else {
        if (tw.wait > 0) { tw.wait -= dt; continue; }
        tw.t += dt;
        p = tw.easing(Math.min(1, tw.t / tw.dur));
      }
      const text = tw.fmt(tw.to * p);
      if (text !== tw.last) { setDigits(tw.el, text); tw.last = text; }
      if (tw.live) this.stage.captionBig(text);
      // The count is heard as well as seen: a tick for each step it climbs, a note where it lands.
      // The note comes when the figure stops changing, which with a long ease is well before the tween ends.
      // (Not while the scrub runs the clock on: scrub.js. A count it passes through is seen, not heard.)
      const step = Math.floor(p * tw.steps);
      if (step > tw.k) { tw.k = step; if (!tw.landed && !this.seeking) this.cb.onStep && this.cb.onStep(p); }
      if (!tw.landed && p > 0.5 && text === (tw.end ?? (tw.end = tw.fmt(tw.to)))) { tw.landed = true; if (!this.seeking) { this.cb.onLand && this.cb.onLand(); if (tw.main) this.kick(); } if (tw.main) this.armBeats(); }
      if (p >= 1) { tw.done = true; tw.onDone && tw.onDone(); }
    }
  }

  ctx() {
    const add = (el, to, fmt, opts, meter) => {
      const dur = (opts.dur ?? 1600) / 1000;
      el.innerHTML = digitize(fmt(0));
      el.dataset.value = to;
      this.tweens.push({
        el, to, fmt, meter, main: true,
        // In spatial mode the floating caption counts along with the DOM.
        live: !!(this.stage && this.stage.spatial && this.caption && this.caption.big === fmt(to)),
        dur: this.reduced ? Math.min(dur, 0.4) : dur,
        wait: (opts.delay ?? 0) / 1000 + this.lead,
        easing: opts.easing || ease.outExpo,
        onDone: opts.onDone, t: 0, done: false, last: null,
        steps: Math.round(clamp(dur * 9, 8, 30)), k: 0,
      });
    };
    return {
      Y: this.Y,
      after: (ms, fn) => { this.waits.push({ t: ms / 1000 + this.lead, fn, fired: false }); },
      say: (el, w, o) => this.say(el, w, o),
      swap: (n, html) => this.swap(n, html),
      /** Reach this chapter's shot, if it is the one on stage (it is not while the stage is still cutting to it). */
      shot: (name, fn) => { const S = this.stage; if (S && !S.pending && S.shot && S.shotName === name && this.seeking !== 'words') fn(S.shot, S); },
      /** Keep the chapter up for this many seconds (a clip's length, say). */
      holdFor: (sec) => { this.durOverride = this.lead + sec; },
      /** Count up over time. */
      count: (el, to, opts = {}) => add(el, to, opts.fmt || num, opts, false),
      /** Count with whatever the stage is doing (cards landing, a bar rising). */
      follow: (el, to, fmt, opts = {}) => {
        const slide = el.closest('.slide');
        add(el, to, fmt, { ...opts, easing: ease.inOutCubic, onDone: () => { slide.classList.add('landed'); this.buzz(16); } }, true);
      },
    };
  }

  buzz(ms) {
    // Haptics need a real tap first; skip quietly otherwise. (And none while the scrub runs the clock on.)
    if (this.seeking) return;
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms);
  }

  goId(id) {
    const i = this.list.findIndex((c) => c.id === id);
    if (i >= 0) this.go(i);
  }

  /**
   * What the share piece for the chapter on screen needs (chapterloop.js): its words, how its figure counts, and
   * its shot, told to play straight through. Null where the type poster is the thing to share instead: the type
   * itself, and the chapters that name a merchant or a person, which are not for posting. (The overview asks for
   * any chapter of any year it shows: `Y` then is that year.)
   */
  shareOf(c = this.chapter, Y = this.Y) {
    if (!c || c.private || c.id === 'standing' || c.id === 'thanks' || !VIEW[c.id]) return null;
    const [name, params] = VIEW[c.id].shot(c, Y);
    const p = { ...params };
    if ('lead' in p) p.lead = 0;
    if ('auto' in p) p.auto = true;                        // nobody is there to say which fact is up: it steps through them
    delete p.holdAt; delete p.holdBy;                      // the reel's beats set that; a share piece keeps its own
    if (c.id === 'field') {
      // The pouch shows one thing at a time: post the one that is in it now, with its own words.
      const f = c.feats[(c === this.chapter ? this.feat || 0 : 0) % c.feats.length];
      p.symbols = [f.symbol];
      return {
        id: f.id === 'field' ? 'field' : `field-${f.id}`, kicker: f.kicker, big: topFmt(f.pct), unit: null, line: f.line,
        count: (k) => topFmt(50 - (50 - f.pct) * k), chip: null, shot: [name, p],
      };
    }
    return {
      id: c.id, kicker: c.kicker, big: c.big, unit: c.unit || null, line: c.line,
      count: c.value != null && c.fmt ? (k) => c.fmt(c.value * k) : null,
      chip: c.rank ? c.rank.text : c.chip || null,         // (the twin's match)
      shot: [name, p],
    };
  }

  /** What the slash in the corner offers on this chapter (menu.js): share, its stats, Ask, every chapter, the ways on. */
  menuModel() {
    const c = this.chapter, Y = this.Y, books = this.dive && c ? this.dive.books : null;
    const cb = this.cb, S = this.stage, inSpace = document.body.classList.contains('spatial');
    return {
      actions: [
        { label: c ? 'Share this' : 'Share your year', gold: true, fn: () => cb.onShare(this.type, this.shareOf()) },
        ...(books ? [{ label: 'Your stats', hint: books.pill, fn: () => this.dive.show() }] : []),
        ...(cb.onAsk ? [{ label: 'Ask about your year', stay: true, fn: () => cb.onAsk() }] : []),
      ],
      list: {
        kicker: 'Chapters',
        items: [
          ...this.list.map((x, i) => ({ n: String(i + 1).padStart(2, '0'), label: x.kicker, value: x.big, on: i === this.i, fn: () => this.go(i) })),
          { n: '·', label: 'Every chapter', on: this.atIndex, fn: () => this.go(this.list.length) },
        ],
      },
      // The reel has one way to look, as it was cut. In Spatial the ways to look are where you sit (SEATS): the set
      // glides to you, or away; and, from the flat preview, the plane. They stand open, since that is what is there
      // to change.
      chips: !S || !inSpace ? null : {
        kicker: 'View', open: true,
        items: [
          ...S.seats.map(([id, label]) => ({ label, on: (S.seatName || 'front') === id, fn: () => S.setSeat(id) })),
          // flight (fly.js): the plane, from the flat preview (a headset stays in its seat).
          ...(cb.onFly && !document.body.classList.contains('in-xr') ? [{ label: 'Fly the plane', sep: true, fn: () => cb.onFly() }] : []),
        ],
      },
      links: [
        ...(cb.onStory && !inSpace ? [{ label: 'Story', fn: () => cb.onStory() }] : []),
        ...(cb.onParty && !inSpace ? [{ label: 'Party', fn: () => cb.onParty() }] : []),
        ...(cb.onSpace && !inSpace ? [{ label: 'Spatial', fn: () => cb.onSpace() }] : []),
        { label: inSpace ? 'Leave Spatial' : 'Overview', fn: () => cb.onClose() },
      ],
      pause: (on) => { this.overlay = on; },
    };
  }

  /**
   * A tap from the flight over the reel (aloft.js, which has the pointer there: a drag flies the plane). It is the
   * reel's own tap, seen through the plane's lens: on something on stage, that thing answers as it does in the reel
   * (its label, "tap to keep it", Back to the year); on the empty sky nothing is moved on. Returns whether the stage
   * took it.
   */
  tap(x, y) {
    if (!this.active || this.diving || !this.free) return false;
    if (performance.now() - (this.openedAt || 0) < 1200) return false;
    const was = this.i;
    if (this.stage && this.stage.tapAt(x, y)) { if (this.i === was) this.touched(3.2); return true; }
    this.touched(1.6);
    return false;
  }

  /** Play the chapter on screen again from its start (the stage was lent out and has come back empty-handed). */
  replay() {
    if (this.active && this.i >= 0) this.go(this.i);
  }

  /** The pieces of type a chapter has on screen, in reading order: each line of each block, and whatever is pinned to the stage. */
  pieces(el) {
    const out = [];
    for (const b of el.children) {
      for (const n of b.matches('.tl, .bl, .bc, .mid, .idx') ? b.children : [b]) {
        const r = n.getBoundingClientRect();
        if (r.width && r.height && Number(getComputedStyle(n).opacity) > 0.02) out.push([n, r.top]);
      }
    }
    return out.sort((a, b) => a[1] - b[1]).map((p) => p[0]);
  }

  /**
   * A chapter's words do not blink off, and they do not go as one block either: each piece lets go in turn, top to
   * bottom, lifting a little and going soft. Everything the chapter was doing is held where it was while they do
   * (styles.css `.slide.out`), so a line that was half-way in leaves from there instead of jumping to its last frame.
   */
  leave(old) {
    old.setAttribute('aria-hidden', 'true');
    if (this.reduced || !old.animate) { this.gone(old); return false; }
    // (Words that were half-way through changing finish going, and do not come back with the new ones: see swap.)
    old.querySelectorAll('*').forEach((n) => { if (n._out) n._out.onfinish = null; });
    const anims = this.pieces(old).map((n, k) => n.animate(
      { opacity: 0, translate: '0 -10px', filter: 'blur(8px)' },                 // from wherever it is now
      { duration: OUT * 1000, delay: Math.min(k, 4) * STEP * 1000, easing: 'cubic-bezier(.66,0,.2,1)', fill: 'forwards' }));
    old.classList.add('out');
    this.leavings.push({ el: old, t: OUT + Math.min(Math.max(0, anims.length - 1), 4) * STEP + 0.05, anims });   // cleared by the reel's own clock (tick)
    return true;
  }

  /** A chapter that has left: off, and as it was before it played. */
  gone(el, anims) {
    if (anims) for (const a of anims) a.cancel();
    clearTimeout(el._swT);
    for (const k of ['translate', 'opacity', 'transition']) el.style.removeProperty(k);   // (where a scroll left it: swipeGo)
    el.classList.remove('on', 'out', 'landed', 'held', 'probing', 'ranked');
    // A change of words it left in the middle of is settled, so the piece is whole the next time it plays.
    el.querySelectorAll('*').forEach((n) => {
      if (!n._out) return;
      n._out.onfinish = null; n._out.cancel(); n._out = null;
      if (n._next != null) n.innerHTML = n._next;
    });
  }

  /**
   * Go to chapter `i`. `quick` is the scrub's way in (scrub.js): a cut. The chapter on screen is simply gone, nothing
   * travels, the stage cuts at once, the chapter starts from its own words again even if it is the one on screen, and
   * nothing is heard (the scrub says where it has got to once the hand lets go). `keep` leaves the stage as it stands:
   * the same chapter from its start, its set to be put back by the scrub.
   */
  go(i, { quick = false, keep = false } = {}) {
    if (i < 0 || i > this.list.length || this.frozen) return;
    this.clear();
    this.probe(null);
    const els = this.slidesEl.children;
    if (quick) {
      for (const l of this.leavings) this.gone(l.el, l.anims);
      this.leavings = [];
      if (this.i >= 0 && els[this.i] && this.i !== i) { els[this.i].setAttribute('aria-hidden', 'true'); this.gone(els[this.i]); }
      clearTimeout(this.leapT);
      this.root.classList.remove('leap');
    }
    // (Wanted again while it is still on its way out, a chapter comes back from its start.)
    const back = this.leavings.findIndex((l) => l.el === els[i]);
    if (back >= 0) { const [l] = this.leavings.splice(back, 1); this.gone(l.el, l.anims); void l.el.offsetWidth; }
    // The chapter on screen lets go of its words, and this one waits for them (HAND, above).
    const hand = !quick && this.i >= 0 && els[this.i] && this.i !== i && this.leave(els[this.i]) ? HAND : 0;
    // Anything but going on by one (a case opened, a slash or the line tapped, going back) moves the slashes and the
    // line a long way at once: they travel there instead of snapping (styles.css #story.leap).
    if (!quick && this.i >= 0 && i !== this.i + 1) {
      this.root.classList.add('leap');
      clearTimeout(this.leapT);
      this.leapT = setTimeout(() => this.root.classList.remove('leap'), 1000);
    }
    if (this.i >= 0 && this.i < this.list.length && this.i !== i) this.seen.add(this.i);
    this.i = i;
    this.elapsed = 0;
    this.lock(!(quick || i >= this.list.length || this.seen.has(i)));
    this.hold = 0; this.seg = 0; this.feat = 0; this.focused = false; this.handOn = false; this.durOverride = 0;
    this.pin = null; this.hover = null; this.handHover = null; this.said = null;
    this.touch = 0; this.ghost = null; this.ghostEl.style.opacity = '0'; this.root.classList.remove('touching');
    this.still = 0; this.root.classList.remove('quiet');
    this.beats = null; this.beatK = -1; this.beatNext = Infinity; this.beatWords = null; this.beatWait = 0;
    this.reading = false; this.wordsAt = 0;                  // (a cursor resting where these words will be is looked at again: tick)
    if (this.i >= 0 && els[this.i]) els[this.i].querySelectorAll('video').forEach((v) => v.pause());
    const next = this.list[i];
    this.lead = (next && next.setup ? LEAD : 0) + hand;
    // The picture stays up while the words go and dips after them, so the stage reaches black as long after this
    // chapter's clock starts as it always has.
    const wait = hand && this.stage ? Math.max(0, hand + CUT - (this.stage.dip || CUT)) : 0;
    const el = els[i];
    el.classList.remove('landed', 'held', 'out', 'probing', 'ranked', 'picked', 'pinned');
    // Its beats left it saying something else last time: start from its own words again. (The scrub always does: it
    // may be taking the chapter back to its start from anywhere in it.)
    // (The scrub starts a chapter again as often as every frame: its words are set to their size once for this window,
    // kept, and put back as they were. See fit, below.)
    const fitted = quick && el._fitHtml != null && el._fitW === innerWidth && el._fitH === innerHeight;
    if (el._fresh == null) el._fresh = el.innerHTML;
    else if (el.dataset.beaten || quick) { el.innerHTML = fitted ? el._fitHtml : el._fresh; delete el.dataset.beaten; }
    el.classList.toggle('pre', this.lead > 0);
    el.style.setProperty('--lead', `${this.lead * 1000}ms`);
    el.style.setProperty('--in', `${hand * 1000}ms`);        // how much of that is waiting for the last chapter's words
    if (this.lead) this.waits.push({ t: this.lead, fn: () => el.classList.remove('pre'), fired: false });
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
    const c = this.chapter;
    this.root.dataset.slide = c ? c.id : 'index';
    this.root.classList.toggle('can-share', !!c);            // every chapter can be posted (see shareOf)
    this.root.classList.toggle('at-index', !c);
    if (this.dive && !(quick && keep)) this.dive.chapter(c, this.Y);
    this.paintTicks();
    if (!quick) this.cb.onChapter && this.cb.onChapter({ i, id: c ? c.id : 'index', lead: this.lead });
    if (quick && !keep && this.stage) this.stage.cutNext = true;   // the stage cuts at once (scene.js go)

    if (!c) {
      // The index: every chapter as a card in a case, on an arc. It opens on the type, which is who they are.
      const at = this.pickAt ?? Math.max(0, this.list.findIndex((x) => x.id === 'standing'));
      this.showPick(at);
      this.fit(el);                                          // tells the grid how many rows it has
      // It goes round: past the last chapter is the first again, either way, for as long as they keep swiping.
      this.setShot(['cases', {
        year: this.Y.year, at,
        items: caseItems(this.list),
        loop: true,
      }], el, wait);
      this.cb.onMood && this.cb.onMood(0.05);
      this.caption = null;
      return;
    }
    const v = VIEW[c.id];
    this.caption = { kicker: c.kicker, big: c.big, bigLabel: '', quote: c.line, bigSerif: c.id === 'standing' };
    if (!fitted) { this.fit(el); if (quick) { el._fitHtml = el.innerHTML; el._fitW = innerWidth; el._fitH = innerHeight; } }
    if (!keep) this.setShot(v.shot(c, this.Y, this), el, wait);
    this.beats = v.beats ? v.beats(c, this.Y, el) : null;
    if (this.beats && !this.beats.length) this.beats = null;
    if (this.beats && v.beatAt != null) { const p = this.plan(i, this.lead + this.landGuess(i)); this.beatNext = p.first; this.durOverride = p.end; }
    v.enter && v.enter(el, this.ctx(), c);
    this.cb.onMood && this.cb.onMood(v.mood ?? 0.14);
    this.stage && this.stage.setCaption(this.caption);
  }

  setShot(shot, el = null, wait = 0) {
    this.want = shot;
    this.wantWords = el ? this.wordsBand(el) : null;
    if (this.stage) this.stage.words = this.wantWords;
    this.stage && this.stage.go(shot[0], shot[1], wait);
  }

  /**
   * Keep the stage told where this chapter's words are (tick, and whenever they are changed). Words on their way
   * in are counted before they show: a line that is being swapped (swap) is measured as it will be as well as as it
   * is, and the stage is given the tighter of the two, so it has moved by the time they arrive.
   */
  band() {
    const el = this.slidesEl.children[this.i], S = this.stage;
    if (!el || !S || S.lent || !this.wantWords) return;
    let now = this.wordsBand(el);
    const coming = [...el.querySelectorAll('.line, .eyebrow, .note, .chip')].filter((n) => n._out && n._next != null && !n.firstElementChild && n.innerHTML !== n._next);
    if (coming.length) {
      const was = coming.map((n) => n.innerHTML);
      coming.forEach((n) => { n.innerHTML = n._next; });
      const then = this.wordsBand(el);
      coming.forEach((n, k) => { n.innerHTML = was[k]; });
      const a = now.ink, b = then.ink;
      now = {
        top: Math.max(now.top, then.top), bottom: Math.min(now.bottom, then.bottom),
        ink: a && b ? { l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) } : a || b,
      };
    }
    S.words = this.wantWords = now;
  }

  /**
   * The part of the screen this chapter's words leave free, as fractions of the height from the top: under the
   * slashes (and whatever is set in the top corner), over the block at the bottom. The stage composes in it on a
   * wide screen, where the subject would otherwise stand in the words (scene.js above()).
   */
  wordsBand(el) {
    const box = this.root.getBoundingClientRect(), H = box.height || innerHeight;
    let top = 58, bottom = H;
    el.querySelectorAll('.tl, .idx > .eyebrow, .bl, .bc, .pick').forEach((b) => {
      const r = b.getBoundingClientRect();
      if (!r.height) return;
      if (b.matches('.tl, .eyebrow')) top = Math.max(top, r.bottom - box.top); else bottom = Math.min(bottom, r.top - box.top);
    });
    // Words set in the middle of the frame have the picture all round them: there the stage is told where the
    // letters themselves are (`ink`, fractions of the frame), and keeps out of that (shots.js, agents).
    const mid = el.querySelector('.mid');
    let ink = null;
    if (mid) {
      const W = box.width || innerWidth, walk = document.createTreeWalker(mid, NodeFilter.SHOW_TEXT), range = document.createRange();
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.nodeValue.trim()) continue;
        range.selectNodeContents(n);
        for (const q of range.getClientRects()) {
          if (!q.width || !q.height) continue;
          l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
        }
      }
      if (r > l) ink = { l: (l - box.left) / W, t: (t - box.top) / H, r: (r - box.left) / W, b: (b - box.top) / H };
    }
    return { top: top / H, bottom: bottom / H, ink };
  }

  /**
   * The last screen's arc of cases turned `d` cases along. (cases.js comes with the stage, after the page: it is
   * asked for here rather than imported, so the reel's words never wait for the 3D to load.)
   */
  turnCases(d) {
    const S = this.stage;
    if (!S || S.shotName !== 'cases') return;
    fx('swipe', { dir: d });
    import('./cases.js').then(({ caseStep }) => { if (this.atIndex && this.stage === S) caseStep(S, d); });
  }

  next() {
    if (this.i >= this.list.length) return;
    this.go(this.i + 1);
  }

  /**
   * A tap: the next thing, and nothing missed on the way. Words still coming in (the setup sentence, then the
   * chapter's own words and figure) are brought in whole at once; with everything in, the next beat comes now; with
   * no beat left, the next chapter. As fast as the taps come, every line is still shown.
   */
  onward() {
    if (!this.active || this.atIndex || this.frozen || this.i >= this.list.length || !this.chapter) return;
    this.hold = 0; this.touch = 0; this.paused = false; this.reading = false;
    this.root.classList.remove('touching', 'held');
    fx('tap');                                                                      // the tap is answered, whatever it brings
    const len = this.length(), t = this.elapsed, M = [];
    if (this.lead > 0) M.push(this.lead - 0.45);                                   // the setup sentence, read
    let all = this.lead + this.landGuess(this.i) + 0.05;                            // the chapter's own words, in
    if (!this.beats && this.durOverride) all = Math.max(all, this.durOverride - DWELL);   // (a letter written out whole)
    M.push(all);
    const at = M.find((m) => m > t + 0.08 && m < len - 0.2);
    const counting = this.tweens.some((w) => !w.done);
    if (at != null && this.jumpTo) { this.jumpTo(at); this.kick(); return; }
    if (counting && this.jumpTo && this.beatK < 0 && this.beatNext === Infinity) {
      // The figure is still running up to its number: on to where it lands, in short steps so that its first beat,
      // set going as it lands, is not passed over.
      for (let k = 0, T = t; k < 24 && T < len - 0.2 && this.beatK < 0 && this.beatNext === Infinity && this.tweens.some((w) => !w.done); k++) {
        T = Math.min(len - 0.2, T + 0.25);
        this.jumpTo(T);
      }
      return;
    }
    if (this.beats && this.beatK < this.beats.length - 1) {
      if (this.beatK < 0 && this.beatNext === Infinity) this.armBeats();
      if (this.beatNext !== Infinity) {
        const early = Math.max(0, this.beatNext - this.elapsed);
        if (this.durOverride) this.durOverride -= early;                            // (the rest of the plan comes that much sooner)
        this.handOn = false;
        this.playBeat();
        this.lock(false);
        return;
      }
    }
    this.next();
  }

  prev() {
    this.go(Math.max(0, this.i - 1));
  }

  /** Whether a hand is sliding the thing on stage itself (the year's calendar under a finger: shots.js PAN). */
  sliding() {
    const S = this.stage;
    return !!(S && S.shot && S.shot.dragging && S.shot.dragging(S));
  }

  /**
   * A finger moving on the reel (bind). Up or down, the first time it moves: the reel's to scroll, and the words go
   * with it (drift). Any other way, or with the calendar under it, it is the stage's alone. Begun on something on
   * stage (a card, the pouch), the thing turns with it as it always has, and the words only lean.
   */
  swipeMove(d, e) {
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.swipe == null) {
      const S = this.stage;
      d.swipe = Math.abs(dy) > Math.abs(dx) * 1.25 && !this.diving && !this.frozen && !this.sliding() && !document.body.classList.contains('spatial');
      d.thing = d.swipe && !!(S && !S.handsOff && !S.pending && ((S.grab && S.grab.on) || this.handOn));
      if (d.swipe && this.peekAnim) { this.peekAnim.cancel(); this.peekAnim = null; }
    }
    if (!d.swipe) return;
    if (this.sliding()) { d.swipe = false; this.settle(); return; }
    const dir = dy < 0 ? 1 : -1;
    const can = dir > 0 ? !this.atIndex : true;               // (down from the first chapter leaves the reel)
    this.drift(dy * (can ? (d.thing ? 0.45 : 1) : 0.4), true);
    const next = this.list[this.i + 1];
    this.swiping = Math.abs(dy) < 24 || !can ? null : {
      dir,
      say: dir > 0 ? `Next · ${next ? next.kicker : 'All chapters'}` : this.i > 0 ? `Back · ${this.list[this.i - 1].kicker}` : 'Close',
    };
  }

  /**
   * The words on screen moved by `y` px of hand or wheel: they go with it, less and less the further it goes, and
   * fade a little, as a page pulled past where it can go does.
   */
  drift(y, hand) {
    const el = this.slidesEl.children[this.i];
    if (!el || this.reduced) return;
    if (this.swipeEl && this.swipeEl !== el) this.settle();
    const H = this.root.clientHeight || innerHeight, M = Math.min(140, H * 0.16);
    const v = Math.sign(y) * M * Math.tanh(Math.abs(y) / (M * 2.4));
    el.style.transition = hand ? 'none' : 'translate .18s cubic-bezier(.16,.84,.24,1), opacity .18s';
    el.style.translate = `0 ${v.toFixed(1)}px`;
    el.style.opacity = (1 - 0.45 * Math.min(1, Math.abs(v) / M)).toFixed(3);
    this.swipeEl = el;
    clearTimeout(el._swT);
  }

  /** Let go short of a chapter: the words settle back where they were. */
  settle() {
    const el = this.swipeEl;
    this.swipeEl = null; this.swiping = null;
    if (!el) return;
    el.style.transition = 'translate .5s cubic-bezier(.16,.84,.24,1), opacity .4s ease';
    el.style.translate = '0 0';
    el.style.opacity = '';
    clearTimeout(el._swT);
    el._swT = setTimeout(() => { el.style.removeProperty('transition'); el.style.removeProperty('translate'); }, 560);
  }

  /**
   * Scrolled a chapter's worth: on (`dir` 1) or back (-1). The words on screen carry on the way they were sent while
   * they let go (leave), and the next chapter's come in from the other side, so it reads as the year moving under the
   * hand; everything else is the reel's own change of chapter. `hand`: a finger (down from the first chapter leaves).
   */
  swipeGo(dir, hand) {
    if (dir > 0 && this.atIndex) { this.settle(); return; }
    if (dir < 0 && this.i <= 0) { this.settle(); if (hand) this.cb.onClose(); return; }
    this.learn();
    const old = this.slidesEl.children[this.i];
    this.swipeEl = null; this.swiping = null;
    if (old) {
      clearTimeout(old._swT);
      if (!this.reduced) {
        const from = parseFloat(String(old.style.translate || '0 0').split(' ')[1]) || 0;
        old.style.transition = 'translate .62s cubic-bezier(.2,.7,.25,1), opacity .62s ease';
        old.style.translate = `0 ${(from - dir * 46).toFixed(1)}px`;
        old.style.opacity = '0.5';
      }
    }
    fx('swipe', { dir });
    this.buzz(8);
    if (dir > 0) this.next(); else this.go(this.i - 1);
    const el = this.slidesEl.children[this.i];
    if (!el || el === old || this.reduced) return;
    clearTimeout(el._swT);
    el.style.transition = 'none';
    el.style.opacity = '';
    el.style.translate = `0 ${dir * 34}px`;
    void el.offsetWidth;
    el.style.transition = 'translate 1.1s cubic-bezier(.16,.84,.24,1)';
    el.style.translate = '0 0';
    el._swT = setTimeout(() => { el.style.removeProperty('transition'); el.style.removeProperty('translate'); }, 1150);
  }

  /** They have scrolled the reel once: the line over the bar says "Next" from now on, not how. */
  learn() {
    if (this.learned) return;
    this.learned = true;
    this.peekUntil = 0;
    try { localStorage.setItem('slashed.swiped', '1'); } catch { /* private mode */ }
  }

  /**
   * Until someone has scrolled the reel, the first chapters show them once that they can: the words lift a little and
   * settle (as if a finger had started to push them up), and the line over the bar says how ("Swipe up · Agents").
   */
  peek() {
    this.peeks++; this.peekI = this.i;
    this.peekUntil = performance.now() + 2800;
    const el = this.slidesEl.children[this.i];
    if (!el || this.reduced || !el.animate || this.swipeEl) return;
    this.peekAnim = el.animate([{ translate: '0 0' }, { translate: '0 -18px', offset: 0.36 }, { translate: '0 0' }], { duration: 1150, easing: 'cubic-bezier(.45,0,.25,1)' });
    this.peekAnim.onfinish = () => { this.peekAnim = null; };
  }

  /** The line along the bottom: the chapters behind, and this one as far as it has got (as a timeline: scrub.js). */
  line(p) {
    if (this.bar) this.bar.paint(this.i, p);
    else this.lineEl.style.setProperty('--p', (Math.min(this.list.length, this.i + p) / Math.max(1, this.list.length)).toFixed(4));
  }

  /** Each slash fills from the bottom as its chapter plays. */
  paintTicks(p = 0) {
    this.line(p);
    const ticks = this.ticksEl.children;
    for (let k = 0; k < ticks.length; k++) {
      const v = k < this.i ? 1 : k === this.i ? p : 0;
      ticks[k].firstChild.firstChild.style.transform = `scaleY(${v})`;
      ticks[k].classList.toggle('now', k === this.i);
    }
  }

  tick(dt) {
    if (!this.active || this.frozen) return;                 // frozen: the share sheet is open over it
    // A hand on the line along the bottom (scrub.js): the chapter stands where it has been taken to, as the stage
    // does, until it is let go.
    // (waiting: the first-visit look at the menu is on, and the reel has not begun.)
    const held = !!(this.bar && this.bar.held) || !!this.waiting;
    if (held) dt = 0;
    for (let k = this.leavings.length - 1; k >= 0; k--) {
      const l = this.leavings[k];
      if ((l.t -= dt) <= 0) { this.leavings.splice(k, 1); this.gone(l.el, l.anims); }
    }
    this.advance(dt);
    // Where the words are, for the stage to compose around (scene.js banded): they move with every beat and touch,
    // with a figure that grows, and with the window.
    if ((this.bandT = (this.bandT || 0) + dt) > 0.2 && !this.swipeEl) { this.bandT = 0; this.band(); }   // (not while a hand has the words up or down)
    const c = this.chapter;
    if (!c) { this.cue(null); return; }
    const v = VIEW[c.id];
    // Type that is pinned to the shot follows the camera every frame.
    const S = this.stage;
    if (v.track && S && !S.spatial && !S.pending && S.shot && S.shotName === this.want[0]) {
      v.track(this.slidesEl.children[this.i], S, S.state);
    }
    if (this.dive) this.dive.tick();
    this.ghostStep(dt);
    this.fxStep(dt);
    this.feel(dt);
    // (A cursor that rests where the words are changing, or have gone: whether it is still on them.)
    if (!this.free && (this.landed() || this.elapsed >= this.lead + FREE_AFTER)) this.lock(false);
    if (this.mouse.on && performance.now() - this.wordsAt > 250) this.reading = this.free && this.onWords(this.mouse.x, this.mouse.y);
    if (this.diving || this.overlay || held) { this.cue(null); return; }   // diving: the deep dive is open over it; overlay: the menu or Ask
    // A hand taking the reel up or down: the year waits, and the line over the bar says where letting go goes.
    if (this.swiping) { this.cue('go', 0, this.swiping.say); return; }
    // Nobody has scrolled the reel yet: once a chapter's words are in, it shows them they can (the first two times).
    if (!this.learned && this.peeks < 2 && this.peekI !== this.i && this.free && !this.paused && !this.swipeEl
      && this.elapsed > this.lead + Math.max(2.2, this.landGuess(this.i) + 0.6) && this.length() - this.elapsed > CUE + 1.5) this.peek();
    // A hand holds the reel, and the line over the bar says so: a finger held down (or turning something), a cursor
    // resting on the words (bind), something on stage being held (and a while after, not for ever).
    if (this.paused || this.reading) { this.cue('held'); return; }
    if (this.hold > 0) { this.hold -= dt; this.cue('held'); return; }
    // Someone has just touched the scene (a tap it answered, a drag, a cursor going from thing to thing): the year's
    // clock stops while they do, and for a breath after, so nobody is moved on mid-look.
    if (this.touch > 0) { this.touch -= dt; if (this.touch <= 0) this.root.classList.remove('touching'); this.cue('held'); return; }
    const dur = this.length();
    if (this.durOverride || !this.beats) this.lengths[this.i] = dur - this.lead;   // (what the scrub maps this chapter's stretch of the line to)
    this.elapsed += dt;
    if (this.beats) {
      // The count never said it landed (the stage was away, say): start the beats anyway.
      if (this.beatK < 0 && this.beatNext === Infinity && this.elapsed > this.lead + (v.landAt ?? 2.5) + 2.5) this.armBeats();
      if (this.elapsed >= this.beatNext) this.playBeat();
    }
    const p = Math.min(1, this.elapsed / dur);
    this.ticksEl.children[this.i].firstChild.firstChild.style.transform = `scaleY(${p})`;
    this.line(p);
    // The last CUE seconds: the line over the bar says what is next, and the last of this chapter drains away.
    const peeking = !this.learned && performance.now() < this.peekUntil;
    this.cue(dur - this.elapsed < CUE ? 'next' : peeking ? 'go' : null, (dur - this.elapsed) / CUE);
    if (p >= 1) this.next();
  }

  /**
   * The line over the bar (scrub.js): what comes next as a chapter runs out, that a hand holds the reel, or where a
   * scroll would go. Until they have scrolled once, "Next" says how: "Swipe up · Agents" ("Scroll" with a mouse).
   */
  cue(state, q = 0, say = null) {
    if (!this.bar || !this.bar.cue) return;
    const c = this.list[this.i + 1], name = c ? c.kicker : 'All chapters';
    if (!say && (state === 'go' || (state === 'next' && !this.learned))) say = `${this.coarse ? 'Swipe up' : 'Scroll'} · ${name}`;
    this.bar.cue(state, q, name, say);
  }
}
