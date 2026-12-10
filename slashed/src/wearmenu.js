// Slashed — "Your card", in the menu's Party section: choosing what your card wears at the party table.
//
// One quiet block under "Your slash": three small glass tiles in a row, Hat, Paint and Sticker, each showing what is
// on now. A tap on a tile opens one strip under the row with that slot's choices (None first, the one in use ringed);
// a tap on a choice puts it on at once and the menu stays; the open tile tapped again shuts the strip. That is all of
// it: no page of its own, no buttons, no descriptions.
//
// menu.js draws it and routes its taps, and knows nothing else about it: `wearHtml(model)` in `drawParty`, and
// `wearPick(button, model)` in `partyPick` for anything with `data-k="w"`. The model is together.js's
// (`section().wear`): { kicker, ink: 'r,g,b', wear: { h, p, s }, set(wear) → the wear kept }. What there is to wear is
// wearlist.js; the styles are wear.css, which this file brings in itself.
//
// THE PICTURES. A hat's is its thumbnail. A paint's and a sticker's are made here from the very PNG the stage puts on
// the card, whose channels are shares and not a colour (R: how much of your ink, G: white, B: chrome, what is left
// black; A: how much of the card is covered): each is laid in YOUR ink over a small silver card, so a tile shows it as
// your card will wear it, and changes with your slash's colour. A sticker is small on a card, so its picture closes in
// on it. A picture that has not come yet, or is not there, is the thing's name in words, never a broken image; one
// that would not come is asked for again a little later.
//
// A pick changes the block where it stands instead of having the menu drawn again, so the strip keeps its place and
// whatever was pressed keeps the keyboard. When the menu does draw itself again (the party changed, your ink did),
// the strip that was open is still open and scrolled to where it was: `open`, `left` and `had` are that memory.

import { SLOTS, WEAR, thumbUrl, decalUrl } from './wearlist.js';
import { esc } from './util.js';

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../wear.css', import.meta.url).href;
document.head.appendChild(link);

const HAT = 132;                 // a hat's picture, in device pixels (a square)
const TW = 192, TH = 121;        // a paint's or a sticker's: the card's own shape (1024 : 646)
const AGAIN = 8000;              // ms before a picture that would not come is asked for again

let open = '';                   // the slot whose strip is open ('h', 'p' or 's'), or none
let ink = '242,246,255';         // the ink the pictures are made in: yours, as the model last said
const left = {};                 // how far along each slot's strip was scrolled

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const curve = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease-out';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const slotOf = (k) => SLOTS.find((s) => s.k === k) || null;
const item = (S, id) => WEAR[S.slot].find((it) => it.id === id) || null;
// (The list gives its files from the site's root; this module's own address finds them from any page.)
const at = (u) => new URL(`../${u}`, import.meta.url).href;

// ---------------------------------------------------------------- the pictures

const files = new Map();         // address → { state: 'wait' | 'ok' | 'bad', at, pic }: a hat drawn small, or a decal's shares
const cards = new Map();         // `slot:id:ink` → a decal on its silver card, in that ink

/** A piece of a picture drawn smaller, by halves first, so that a thin line is averaged in and not stepped over. */
function small(src, x, y, w, h, tw, th) {
  while (w > tw * 2 && h > th * 2) {
    const c = sheet(Math.round(w / 2), Math.round(h / 2));
    c.getContext('2d').drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
    src = c; x = 0; y = 0; w = c.width; h = c.height;
  }
  const out = sheet(tw, th), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, x, y, w, h, 0, 0, tw, th);
  return out;
}

/** A hat's thumbnail, whole, in its square. */
function hatPic(img) {
  const W = img.naturalWidth, H = img.naturalHeight, k = HAT / Math.max(W, H);
  const c = small(img, 0, 0, W, H, Math.round(W * k), Math.round(H * k)), out = sheet(HAT, HAT);
  out.getContext('2d').drawImage(c, (HAT - c.width) >> 1, (HAT - c.height) >> 1);
  return out;
}

/** A decal's shares at a picture's size. `close`: a sticker, so only the part of the card it is on. */
function shares(img, close) {
  const W = img.naturalWidth, H = img.naturalHeight;
  let x = 0, y = 0, w = W, h = H;
  if (close) {
    // Where it is: the box round everything it covers, looked for on a small copy.
    const s = small(img, 0, 0, W, H, 128, Math.round((128 * H) / W)), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data;
    let x0 = s.width, x1 = -1, y0 = s.height, y1 = -1;
    for (let j = 0, p = 3; j < s.height; j++) for (let i = 0; i < s.width; i++, p += 4) if (d[p] > 24) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
    if (x1 >= x0) {
      const k = W / s.width, bw = (x1 - x0 + 1) * k, bh = (y1 - y0 + 1) * k;
      h = Math.min(H, Math.max(bh * 1.2, (bw * 1.2 * TH) / TW));
      w = (h * TW) / TH;
      x = clamp(((x0 + x1 + 1) / 2) * k - w / 2, 0, W - w);
      y = clamp(((y0 + y1 + 1) / 2) * k - h / 2, 0, H - h);
    }
  }
  return small(img, x, y, w, h, TW, TH).getContext('2d').getImageData(0, 0, TW, TH);
}

function round(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) { g.roundRect(x, y, w, h, r); return; }
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/**
 * A decal on a small silver card, in an ink. Every pixel is its shares of the ink, of white and of chrome, and black
 * for the rest; it lies over the card by how much it covers. Chrome is a mirror, so it shows what the card's own
 * metal shows on stage: a bright sky over a darker ground.
 */
function onCard(sh, rgb) {
  const c = sheet(TW, TH), g = c.getContext('2d'), r = TH * 0.11;
  const metal = g.createLinearGradient(0, 0, TW, TH);
  metal.addColorStop(0, '#c7ccd4'); metal.addColorStop(0.52, '#8b919b'); metal.addColorStop(1, '#adb2bb');
  round(g, 0, 0, TW, TH, r);
  g.fillStyle = metal;
  g.fill();
  const over = sheet(TW, TH), im = over.getContext('2d').createImageData(TW, TH), s = sh.data, o = im.data;
  for (let j = 0, p = 0; j < TH; j++) {
    const t = j / TH, m = t < 0.56 ? 250 - t * 210 : 96 + (t - 0.56) * 300;
    for (let i = 0; i < TW; i++, p += 4) {
      const a = s[p + 3];
      if (!a) continue;
      const k = s[p] / 255, w = s[p + 1] / 255, ch = s[p + 2] / 255;
      o[p] = rgb[0] * k + 250 * w + m * ch;
      o[p + 1] = rgb[1] * k + 250 * w + (m + 4) * ch;
      o[p + 2] = rgb[2] * k + 246 * w + (m + 10) * ch;
      o[p + 3] = a;
    }
  }
  over.getContext('2d').putImageData(im, 0, 0);
  g.save();
  g.clip();
  g.drawImage(over, 0, 0);
  g.restore();
  // The card's edge catches the light, as a control's rim does.
  round(g, 0.75, 0.75, TW - 1.5, TH - 1.5, r - 0.75);
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255, 255, 255, .3)';
  g.stroke();
  return c;
}

/** A file's picture, asked for once: `make(img)` is what is kept of it. */
function file(url, make) {
  let e = files.get(url);
  if (e && (e.state !== 'bad' || performance.now() - e.at < AGAIN)) return e;
  e = { state: 'wait', at: 0, pic: null };
  files.set(url, e);
  const img = new Image();
  img.onload = () => {
    try { e.pic = make(img); e.state = 'ok'; } catch (_) { e.state = 'bad'; e.at = performance.now(); }
    paint();
  };
  img.onerror = () => { e.state = 'bad'; e.at = performance.now(); };
  img.src = url;
  return e;
}

/** One thing's picture, as a canvas to copy from; null until it has come (`paint` runs again when it does). */
function source(slot, id) {
  const hat = slot === 'hat';
  const e = file(at(hat ? thumbUrl(id) : decalUrl(slot, id).map), hat ? hatPic : (img) => shares(img, slot === 'stick'));
  if (e.state !== 'ok') return null;
  if (hat) return e.pic;
  const key = `${slot}:${id}:${ink}`;
  let c = cards.get(key);
  if (!c) {
    if (cards.size > 80) cards.clear();                      // (ten inks of ten decals at the very most; let go of old ones)
    cards.set(key, (c = onCard(e.pic, ink.split(',').map(Number))));
  }
  return c;
}

/** Every picture that has come is drawn where it belongs; the rest stay as words until theirs comes. */
function paint() {
  for (const el of document.querySelectorAll('.wr-pic[data-id]:not(.has)')) {
    const src = source(el.dataset.s, el.dataset.id);
    if (!src) continue;
    const c = sheet(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    c.setAttribute('aria-hidden', 'true');
    el.appendChild(c);
    el.classList.add('has');
  }
}

// ---------------------------------------------------------------- the block

/** One thing's place: its name in words now, its picture over them once it has come. None is a quiet mark. */
const pic = (S, id) => {
  const it = item(S, id);
  return it ? `<span class="wr-pic" data-s="${S.slot}" data-id="${it.id}"><em>${esc(it.label)}</em></span>` : '<span class="wr-pic none"><i></i></span>';
};
const worn = (S, id) => { const it = item(S, id); return `${S.label}: ${it ? it.label : 'none'}`; };

/** A slot's choices, None first, the one in use marked. */
const choices = (S, w) => [{ id: '', label: S.none }, ...WEAR[S.slot]].map((it) => {
  const on = (w[S.k] || '') === it.id;
  return `<button class="wr-opt${on ? ' on' : ''}" data-k="w" data-pick="${it.id}" aria-pressed="${on}" aria-label="${esc(it.id ? `${S.label}: ${it.label}` : S.none)}">${pic(S, it.id)}</button>`;
}).join('');

/**
 * The block, for the Party section (menu.js `drawParty`): its heading, the row of three, and the strip under it.
 * A menu opening afresh shows the row alone; one drawn again in place keeps the strip that was open, where it was
 * scrolled to, and the keyboard's focus if it was in here.
 */
export function wearHtml(P) {
  if (!P || !P.wear) return '';
  const was = document.querySelector('.slash-menu.open .wr-opts');
  if (!was) open = ''; else if (open) left[open] = was.scrollLeft;
  ink = P.ink || ink;
  const S = slotOf(open), f = document.activeElement;
  const had = f && f.closest && f.closest('.wr-slots, .wr-strip') ? (f.dataset.wr ? `[data-wr="${f.dataset.wr}"]` : `[data-pick="${f.dataset.pick}"]`) : '';
  // (Once the menu has put this in the page: the pictures, the strip's place, the focus.)
  queueMicrotask(() => {
    paint();
    const list = document.querySelector('.slash-menu .wr-opts');
    if (!list) return;
    if (open) list.scrollLeft = left[open] || 0;
    const b = had && document.activeElement === document.body && list.closest('.wr-strip').parentNode.querySelector(`.wr-slot${had}, .wr-opt${had}`);
    if (b) b.focus({ preventScroll: true });
  });
  return `<p class="mn-pty-k">${esc(P.kicker)}</p>
    <div class="wr-slots" role="group" aria-label="${esc(P.kicker)}">${SLOTS.map((s) => `
      <button class="wr-slot${s.k === open ? ' open' : ''}" data-k="w" data-wr="${s.k}" aria-expanded="${s.k === open}" aria-controls="wr-strip" aria-label="${esc(worn(s, P.wear[s.k]))}">${pic(s, P.wear[s.k])}<span class="wr-n">${esc(s.label)}</span></button>`).join('')}
    </div>
    <div class="wr-strip${S ? ' open' : ''}" id="wr-strip"><div class="wr-strip-in"><div class="wr-opts" role="group" aria-label="${S ? esc(S.label) : ''}">${S ? choices(S, P.wear) : ''}</div></div></div>`;
}

/** A tap in the block (menu.js `partyPick`): a tile opens or shuts its strip, a choice goes on at once. */
export function wearPick(b, P) {
  const box = b.closest('section') || document, row = box.querySelector('.wr-slots'), strip = box.querySelector('.wr-strip');
  if (!P || !P.wear || !row || !strip) return;
  const list = strip.querySelector('.wr-opts');
  if (b.dataset.wr) {
    // A tile: its strip opens under the row. The open one, tapped again, shuts it; another's takes its place.
    if (open) left[open] = list.scrollLeft;
    open = open === b.dataset.wr ? '' : b.dataset.wr;
    for (const t of row.children) { const on = t.dataset.wr === open; t.classList.toggle('open', on); t.setAttribute('aria-expanded', String(on)); }
    strip.classList.toggle('open', !!open);
    const S = slotOf(open);
    if (!S) return;                                           // (shut: what it held goes with it, and is replaced next time)
    list.innerHTML = choices(S, P.wear);
    list.setAttribute('aria-label', S.label);
    paint();
    // The one in use is in sight, and the choices come in one after another, as the menu's own rows do.
    const on = list.querySelector('.on'), pad = parseFloat(getComputedStyle(list).paddingLeft) || 0;
    list.scrollLeft = on ? clamp(0, on.offsetLeft + on.offsetWidth + pad - list.clientWidth, on.offsetLeft - pad) : 0;
    if (!reduced()) [...list.children].forEach((o, i) => {
      try { o.animate([{ opacity: 0, transform: 'translate3d(0, 7px, 0)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 480, delay: 60 + i * 32, easing: curve('--ease'), fill: 'backwards' }); } catch (_) { /* an old browser: they are simply there */ }
    });
    reveal(strip);
    return;
  }
  // A choice: on at once, here and (through the model) on the card and in the party.
  const S = slotOf(open), id = b.dataset.pick;
  if (!S || id == null || (P.wear[S.k] || '') === id) return;
  const next = { ...P.wear, [S.k]: id };
  P.wear = (P.set && P.set(next)) || next;
  for (const o of list.children) { const on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-pressed', String(on)); }
  const tile = row.querySelector(`[data-wr="${S.k}"]`);
  tile.setAttribute('aria-label', worn(S, P.wear[S.k]));
  tile.querySelector('.wr-pic').outerHTML = pic(S, P.wear[S.k]);
  paint();
  // What is now on lands in its tile with one small overshoot.
  const now = tile.querySelector('.wr-pic');
  if (!reduced()) try { now.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 560, easing: curve('--spring') }); } catch (_) { /* an old browser: it is simply there */ }
}

/** While the strip grows, the menu scrolls just enough to keep its foot above the fold, and no more. */
function reveal(strip) {
  const B = strip.closest('.mn-in'), t0 = performance.now(), once = reduced();
  if (!B) return;
  const step = () => {
    if (!strip.isConnected || !strip.classList.contains('open')) return;
    const over = strip.getBoundingClientRect().bottom + 6 - (B.getBoundingClientRect().bottom - 22);   // (22: the menu's own fade at its foot)
    if (over > 0.5) B.scrollTop += over;
    if (!once && performance.now() - t0 < 700) requestAnimationFrame(step);
  };
  step();
}
