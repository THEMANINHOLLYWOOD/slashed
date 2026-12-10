// Wrapped — a box measured when it can have changed, not on every frame.
//
// Words pinned to the picture follow it on every frame (story.js track, party.js, court.js): each asked the page where
// its column was and how big its pin was, then wrote a transform. The asking was the cost. To answer, the page must
// first finish all the styling and layout the frame has caused so far, so every such frame styled the page twice (and
// laid it out twice while a figure counted). The answers hardly ever change: with the window; with a class, an
// attribute or a node anywhere on the page (which is how a stylesheet moves a box); with the inline style of the box or
// of something it stands in; with what is written in it; and while a transition or an animation is moving it. So an
// answer is kept, and asked for again only when one of those has happened.
//
//   measure(el)         → { left, top, right, bottom, width, height, cw, ch, ow, oh }   getBoundingClientRect, and the
//                         client and offset sizes. For a box whose size does not come from what is in it (a column,
//                         a layer, the canvas).
//   measure(el, true)   → the sizes (cw, ch, ow, oh) of a box sized by what is in it (a pin, a hint): its words are
//                         watched as well. Its own inline style is not: whoever pins it writes its transform there on
//                         every frame, and where that puts it is theirs to know.
//   pageStamp()         → a number that changes whenever a class, an attribute or a node on the page has (or the
//                         window): what was read from a computed style is good for as long as it stays the same.
//
// ?boxes=check          → every answer is also asked of the page and the two compared (window.__boxes: how many were
//                         kept, how many asked, and any that differed). dev/boxes-check.js reads it.

const CHECK = typeof location !== 'undefined' && /[?&]boxes=check\b/.test(location.search);
const tally = CHECK ? (window.__boxes = { kept: 0, asked: 0, bad: [], why: {} }) : null;

// ---- the window, and the page: one count for anything that can move a box from outside it
let stamp = 0;
const bump = () => { stamp++; };
addEventListener('resize', bump, { capture: true, passive: true });
addEventListener('orientationchange', bump, { capture: true, passive: true });
document.addEventListener('scroll', bump, { capture: true, passive: true });
document.addEventListener('fullscreenchange', bump, true);
document.addEventListener('load', (e) => { if (e.target && e.target.tagName === 'LINK') bump(); }, true);   // a stylesheet that came late
if (window.visualViewport) { visualViewport.addEventListener('resize', bump); visualViewport.addEventListener('scroll', bump); }
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', bump);

// A class, an attribute, a node: any of them can restyle anything. Inline styles are written by the dozen on every
// frame (that is what pinning is), so one of those counts only on a box that is kept, or on something it stands in.
const styled = new WeakSet();
function sift(records) {
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.type !== 'attributes' || r.attributeName !== 'style' || styled.has(r.target)) {
      stamp++;
      if (CHECK) { const w = r.type === 'attributes' ? `${r.attributeName} on ${r.target.tagName.toLowerCase()}.${String(r.target.className && r.target.className.baseVal != null ? r.target.className.baseVal : r.target.className).split(' ')[0]}` : `nodes in ${r.target.nodeName.toLowerCase()}.${String(r.target.className || '').split(' ')[0]}`; tally.why[w] = (tally.why[w] || 0) + 1; }
      return;
    }
  }
}
const page = new MutationObserver(sift);
page.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
const now = () => { const r = page.takeRecords(); if (r.length) sift(r); return stamp; };

// ---- what is being moved by a transition or an animation, which changes no attribute as it goes
const PAINT = new Set(['opacity', 'visibility', 'color', 'background-color', 'border-color', 'outline-color', 'box-shadow', 'text-shadow', 'filter', 'backdrop-filter', '-webkit-backdrop-filter', 'fill', 'stroke']);
const moving = new Map();                       // element → Map(what is moving it → when it began)
const what = (e) => (e.animationName != null ? `a ${e.animationName}` : `t ${e.propertyName}`);
function began(target, key) {
  let m = moving.get(target);
  if (!m) moving.set(target, (m = new Map()));
  m.set(key, performance.now());
}
function ended(target, key) {
  const m = moving.get(target);
  if (m && m.delete(key) && !m.size) moving.delete(target);
}
const go = (e) => { if (!e.pseudoElement && !(e.propertyName && PAINT.has(e.propertyName))) began(e.target, what(e)); };
const stop = (e) => { if (!e.pseudoElement) ended(e.target, what(e)); };
for (const type of ['transitionrun', 'animationstart']) document.addEventListener(type, go, true);
for (const type of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel']) document.addEventListener(type, stop, true);
// (Whatever was already running when this file loaded.)
try {
  for (const a of document.getAnimations ? document.getAnimations() : []) {
    const fx = a.effect, t = fx && fx.target;
    if (!t || fx.pseudoElement || a.playState === 'finished' || a.playState === 'idle') continue;
    if (a.animationName != null) began(t, `a ${a.animationName}`);
    else if (a.transitionProperty != null && !PAINT.has(a.transitionProperty)) began(t, `t ${a.transitionProperty}`);
  }
} catch (_) { /* an old browser: nothing is known to be moving */ }
/** Whether `el` is being moved. (One said to have been moving for seconds is asked whether it still is, now and then:
 *  an ending that was never told must not keep a box from being kept for good.) */
function inMotion(el) {
  const m = moving.get(el);
  if (!m) return false;
  const t = performance.now();
  for (const at of m.values()) if (t - at < 3000) return true;
  const going = el.getAnimations ? el.getAnimations().filter((a) => !(a.effect && a.effect.pseudoElement) && a.playState !== 'finished' && a.playState !== 'idle') : [];
  if (!going.length) { moving.delete(el); return false; }
  for (const k of m.keys()) m.set(k, t);
  return true;
}

// ---- the boxes kept
const kept = new WeakMap();                     // element → { at, box, inner, chain, watch, dirty }
const live = new Set();                         // the same, to let go of the ones whose element has left the page

function read(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cw: el.clientWidth, ch: el.clientHeight, ow: el.offsetWidth, oh: el.offsetHeight };
}

function keep(el, inner) {
  for (const k of live) if (!k.el.isConnected || k.el === el) { if (k.watch) k.watch.disconnect(); live.delete(k); kept.delete(k.el); }
  const k = { el, at: -1, box: null, inner, chain: [], parent: el.parentElement, watch: null, dirty: false };
  for (let a = inner ? el.parentElement : el; a; a = a.parentElement) { k.chain.push(a); styled.add(a); }
  if (inner) {
    // What is written in it, and how: its words, and the inline style of anything in it (its own is its place).
    k.watch = new MutationObserver((records) => { if (ours(records, el)) k.dirty = true; });
    k.watch.observe(el, { subtree: true, characterData: true, attributes: true, attributeFilter: ['style'] });
  }
  kept.set(el, k);
  live.add(k);
  return k;
}
const ours = (records, el) => { for (let i = 0; i < records.length; i++) if (records[i].target !== el || records[i].type !== 'attributes') return true; return false; };

/** The box of `el` (see the top of this file). `inner`: it is sized by what is in it. */
export function measure(el, inner = false) {
  let k = kept.get(el);
  if (!k || k.inner !== inner) k = keep(el, inner);
  const t = now();
  let good = k.at === t && !k.dirty;
  if (good && k.watch) { const r = k.watch.takeRecords(); if (r.length && ours(r, el)) good = false; }
  if (good && moving.size) {
    if (inMotion(el)) good = false;
    else for (let i = 0; i < k.chain.length; i++) if (inMotion(k.chain[i])) { good = false; break; }
  }
  if (good) {
    if (CHECK) check(el, k);
    return k.box;
  }
  if (k.parent !== el.parentElement) k = keep(el, inner);   // (it stands somewhere else now: other things hold it)
  if (k.watch) k.watch.takeRecords();
  k.box = read(el);
  k.at = now();                                  // (as of after the reading: nothing it did is news)
  k.dirty = false;
  if (CHECK) tally.asked++;
  return k.box;
}

/** A count that moves on whenever the page or the window can have restyled something (see the top of this file). */
export function pageStamp() { return now(); }

function check(el, k) {
  tally.kept++;
  const real = read(el);
  for (const key of k.inner ? ['cw', 'ch', 'ow', 'oh'] : Object.keys(real)) {
    if (Math.abs(real[key] - k.box[key]) > 0.01) {
      if (tally.bad.length < 40) tally.bad.push({ el: `${el.tagName.toLowerCase()}.${String(el.className).replace(/\s+/g, '.')}`, key, kept: k.box[key], real: real[key], view: document.body.dataset.view });
      k.box = real;
      return;
    }
  }
}
