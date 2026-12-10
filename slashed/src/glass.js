// Wrapped — liquid glass on the controls.
//
// One import in main.js switches it on; remove that line and nothing else changes (this file loads its own
// stylesheet, glass.css, and only ever adds classes). It picks the controls by selector, so markup elsewhere
// never has to know about it, and it keeps up as views render new ones.
//
// Where the browser allows an SVG filter on what lies behind an element (Chromium), each control also bends
// the page at its rim: a displacement map is drawn for its exact size and shape, so the stage, the dunes and
// the type behind it curve into the edge the way they would under a drop of glass. Elsewhere the glass is
// frosted and lit, without the bend.

// Which controls, and what shape of glass each gets.
const ROUND = '.hub-nav .orb, .dock-btn, .slash-btn, .dive-x, .ask-x, .shelf-x, .mn-cam, .camx-x';
const PILL = [
  '.jy-again', '.jy-b', '.year-pill', '.sheet-head .link', '#intro .skip',
  '.s-index .actions .link', '#party .link[data-act="share"]', '#party .link[data-act="close"]', '.shelf-act:not(.shelf-x)', '.dock-way',
].join(', ');
const BIG = '.sheet-actions .cta, .hub-actions .cta';
// A bar: a wide capsule that other glass sits in (the overview's dock), frosted more, so what is written on it reads.
const BAR = '.dock-bar';
const GOLD = '.sheet-actions .cta.gold';
// A tall capsule: Story's page tab, which stands by the right edge with an arrow over its words.
const TALL = '.jy-flip';

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../glass.css', import.meta.url).href;
document.head.appendChild(link);

const bend = !!window.chrome && typeof CSS !== 'undefined' && CSS.supports && CSS.supports('backdrop-filter', 'url(#a) blur(1px)');
const NS = 'http://www.w3.org/2000/svg';
let defs = null;
const filters = new Map();

/**
 * The map for one size of glass. Red and green carry how far, left-right and up-down, each pixel looks for what
 * it shows (128 is straight through). Only a band inside the rim bends; its profile is a squircle's shoulder,
 * so the bend comes on steeply at the very edge and dies away smoothly toward the flat middle. It always looks
 * inward, toward the middle, as light through the curved edge of a lens does, and so never asks for a pixel
 * from outside the control.
 */
function map(w, h, r) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const im = g.createImageData(w, h);
  const band = Math.min(r, h * 0.5, 16);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Signed distance to the rounded rectangle's edge (negative inside), and which way is outward.
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      const out = Math.hypot(ox, oy);
      const sd = out + Math.min(Math.max(qx, qy), 0) - r;
      let nx = 0, ny = 0;
      if (out > 0) { nx = (ox / out) * Math.sign(px); ny = (oy / out) * Math.sign(py); } else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const d = -sd;                                 // how far in from the edge
      let m = 0;
      if (d > 0 && d < band) {
        const u = d / band;
        // Slope of the squircle shoulder h(u) = (1 - (1-u)^4)^(1/4), eased to nothing at the inner edge of the band.
        const k = Math.pow(1 - u, 3) / Math.pow(Math.max(1e-3, 1 - Math.pow(1 - u, 4)), 0.75);
        m = Math.min(1, k * 0.32) * (1 - u * u);
      }
      const i = (y * w + x) * 4;
      im.data[i] = 128 - nx * m * 127;               // inward: against the outward normal
      im.data[i + 1] = 128 - ny * m * 127;
      im.data[i + 2] = 128;
      im.data[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

function filterFor(w, h, r, blur = 1.4) {
  const key = `${w}x${h}x${r}x${blur}`;
  if (filters.has(key)) return filters.get(key);
  if (!defs) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    defs = document.createElementNS(NS, 'defs');
    svg.appendChild(defs);
    document.body.appendChild(svg);
  }
  const id = `lg-${key.replace(/\./g, '_')}`;
  const f = document.createElementNS(NS, 'filter');
  f.setAttribute('id', id);
  f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', String(w)); f.setAttribute('height', String(h));
  f.setAttribute('filterUnits', 'userSpaceOnUse');
  f.setAttribute('color-interpolation-filters', 'sRGB');
  const img = document.createElementNS(NS, 'feImage');
  img.setAttribute('href', map(w, h, r));
  img.setAttribute('x', '0'); img.setAttribute('y', '0'); img.setAttribute('width', String(w)); img.setAttribute('height', String(h));
  img.setAttribute('preserveAspectRatio', 'none');
  img.setAttribute('result', 'map');
  const dm = document.createElementNS(NS, 'feDisplacementMap');
  dm.setAttribute('in', 'SourceGraphic');
  dm.setAttribute('in2', 'map');
  dm.setAttribute('scale', String(Math.round(Math.min(26, h * 0.5))));   // the most a rim pixel looks inward, ×2
  dm.setAttribute('xChannelSelector', 'R');
  dm.setAttribute('yChannelSelector', 'G');
  f.append(img, dm);
  defs.appendChild(f);
  const value = `url(#${id}) blur(${blur}px) saturate(1.7) brightness(1.1)`;
  filters.set(key, value);
  return value;
}

const sized = bend && 'ResizeObserver' in window ? new ResizeObserver((entries) => {
  for (const e of entries) {
    const el = e.target, w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (w < 8 || h < 8) continue;
    const r = Math.min(h / 2, w / 2);
    el.style.setProperty('--lg-filter', filterFor(w, h, Math.round(r), el.classList.contains('lg-bar') ? 7 : 1.4));
  }
}) : null;

function dress(root = document) {
  const mark = (sel, cls) => root.querySelectorAll(sel).forEach((el) => {
    if (el.classList.contains(cls)) return;
    el.classList.add('lg', cls);
    if (sized) sized.observe(el);
  });
  mark(ROUND, 'lg-round');
  mark(PILL, 'lg-pill');
  mark(BIG, 'lg-big');
  mark(BAR, 'lg-bar');
  mark(TALL, 'lg-tall');
  root.querySelectorAll(GOLD).forEach((el) => el.classList.add('lg-gold'));
}

dress();
// Views render their controls as they open: dress new ones once a frame at most.
// A figure counting up is written again every frame (util.js `digitize`: text, and a span.dg for each digit). That
// makes no control, and looking through the whole page six times for one, every frame a number moved, was a good
// part of what the reel's script cost: a change that is only digits and text asks for nothing.
const digits = (list) => { for (const n of list) if (n.nodeType === 1 && !(n.localName === 'span' && n.className === 'dg')) return false; return true; };
const churn = (m) => digits(m.addedNodes) && digits(m.removedNodes);
let queued = 0;
new MutationObserver((list) => { if (!queued && !list.every(churn)) queued = requestAnimationFrame(() => { queued = 0; dress(); }); })
  .observe(document.body, { childList: true, subtree: true });

// The light on the face follows the cursor; a press swells the glass, and letting go springs it back.
addEventListener('pointermove', (e) => {
  const el = e.target.closest && e.target.closest('.lg');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--lg-x', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
  el.style.setProperty('--lg-y', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
}, { passive: true });
addEventListener('pointerdown', (e) => {
  const el = e.target.closest && e.target.closest('.lg');
  if (!el) return;
  el.classList.add('lg-on');
  const off = () => { el.classList.remove('lg-on'); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); };
  addEventListener('pointerup', off, { passive: true });
  addEventListener('pointercancel', off, { passive: true });
}, { passive: true });
