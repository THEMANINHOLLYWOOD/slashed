// Wrapped — the album: every photo and loop made with the camera (camera.js), on the overview (hub.js leaves it a
// place, `[data-shots]`), and in a party everyone else's too, as they take them.
//
// KEPT on this device, in IndexedDB (the files are too big for local storage): a small picture for the row, and the
// file itself. Your own photos and loops are kept whole (the last few loops at full size; older ones keep the small
// copy the party was sent). What the others in a party take arrives as a photo 720 wide or a loop 288 × 512, silent.
//
// SENT to the others in a party (together.js), to each person by name over the reel's channel, as a header with the
// small picture and then the file in pieces a few dozen kilobytes each, paced, so a phone hosting twenty is not
// flooded. Whoever a person has said they do not see (together.js `sees`) is not heard. Everything received is
// checked: its size, its kind, and that the bytes start as a JPEG or an MP4 does.
//
// ON SCREEN it is one quiet row under the chapters: the newest first, loops playing only while they are in sight,
// anyone else's with their name. A tap opens it over the page: share it, save it, or let it go.

import { esc } from './util.js';
import { ic } from './icons.js';

const DB = 'slashed-album', STORE = 'shots';
const KEEP_MINE = 60, KEEP_THEIRS = 80, FULL_LOOPS = 8;
const PIECE = 24000;                  // characters of base64 in one message
const MOST_IN = 1_500_000;            // the most a received file may be (characters of base64)
const THUMB = 300;                    // the small picture's width
const SEND_W = 720;                   // a photo as the party gets it
const ID = /^[a-z0-9]{8,24}$/;
const B64 = /^[A-Za-z0-9+/=]*$/;

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../album.css', import.meta.url).href;
document.head.appendChild(link);

// ------------------------------------------------------------------ storage

let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no IndexedDB'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  dbP.catch(() => { dbP = null; });
  return dbP;
}
function tx(mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  }));
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// ------------------------------------------------------------------ pictures and bytes

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);

function scaled(src, w) {
  const sw = src.width || src.videoWidth, sh = src.height || src.videoHeight;
  const k = Math.min(1, w / sw), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d', { alpha: false });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
const jpeg = (c, q) => new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', q));
function toB64(blob) {
  return blob.arrayBuffer().then((buf) => {
    const a = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  });
}
function fromB64(s, type) {
  const bin = atob(s), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  // A JPEG starts FF D8 FF; an MP4 has `ftyp` four bytes in.
  const ok = type === 'image/jpeg' ? a[0] === 0xff && a[1] === 0xd8 && a[2] === 0xff
    : a.length > 8 && a[4] === 0x66 && a[5] === 0x74 && a[6] === 0x79 && a[7] === 0x70;
  return ok ? new Blob([a], { type }) : null;
}

function ago(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ------------------------------------------------------------------ the album

class Album {
  constructor() {
    this.list = null;            // newest first, once read
    this.urls = new Map();       // id → { thumb, media } object URLs for what is on screen
    this.subs = new Set();
    this.inbox = new Map();      // id → a file arriving in pieces
    this.out = [];               // pieces waiting to go
  }

  load() {
    if (this.loading) return this.loading;
    this.loading = tx('readonly', (s) => req(s.getAll()))
      .then((all) => { this.list = (all || []).sort((a, b) => b.at - a.at); return this.list; })
      .catch(() => { this.list = []; return this.list; });
    return this.loading;
  }

  changed() { for (const f of this.subs) try { f(); } catch (err) { console.warn('[slashed]', err); } }

  async put(rec) {
    await this.load();
    this.list = [rec, ...this.list.filter((r) => r.id !== rec.id)].sort((a, b) => b.at - a.at);
    // Keep what is worth keeping: the newest few loops whole, the rest at the size the party gets.
    const mine = this.list.filter((r) => r.mine), theirs = this.list.filter((r) => !r.mine);
    const drop = [...mine.slice(KEEP_MINE), ...theirs.slice(KEEP_THEIRS)];
    const slim = mine.filter((r) => r.kind === 'video' && r.small && r.media !== r.small).slice(FULL_LOOPS);
    for (const r of slim) r.media = r.small;
    this.list = this.list.filter((r) => !drop.includes(r));
    try {
      await tx('readwrite', (s) => { s.put(rec); for (const r of slim) s.put(r); for (const r of drop) s.delete(r.id); });
    } catch (err) { console.warn('[slashed] the album could not keep that:', err); }
    for (const r of drop) this.forget(r.id);
    this.changed();
  }

  async remove(id) {
    await this.load();
    this.list = this.list.filter((r) => r.id !== id);
    try { await tx('readwrite', (s) => { s.delete(id); }); } catch (_) { /* gone already */ }
    this.forget(id);
    this.changed();
  }

  forget(id) {
    const u = this.urls.get(id);
    if (!u) return;
    if (u.thumb) URL.revokeObjectURL(u.thumb);
    if (u.media) URL.revokeObjectURL(u.media);
    this.urls.delete(id);
  }
  url(r, which) {
    let u = this.urls.get(r.id);
    if (!u) this.urls.set(r.id, (u = {}));
    if (!u[which] && r[which]) u[which] = URL.createObjectURL(r[which]);
    return u[which] || '';
  }

  /** A photo or loop just made with the camera: into the album, and to the party. */
  async keep({ kind, blob, still, small = null, w, h }, T = null) {
    const thumb = await jpeg(scaled(still, THUMB), 0.76);
    const rec = { id: uid(), at: Date.now(), kind, mine: true, by: '', from: '', w, h, thumb, media: blob, small: kind === 'video' ? small : null };
    await this.put(rec);
    if (T) this.send(T, rec, still).catch((err) => console.warn('[slashed] the shot did not reach the party:', err));
    return rec;
  }

  // ---------------------------------------------------------------- the party

  async send(T, rec, still) {
    if (!T || !T.on || !T.s) return;
    const to = T.s.people.filter((p) => !p.bot && p.id !== T.id).map((p) => p.id);
    if (!to.length) return;
    let file, type;
    if (rec.kind === 'video') { if (!rec.small) return; file = rec.small; type = 'video/mp4'; }
    else { file = await jpeg(scaled(still, SEND_W), 0.82); type = 'image/jpeg'; }
    const [thumb, body] = await Promise.all([toB64(rec.thumb), toB64(file)]);
    if (body.length > MOST_IN) return;
    const n = Math.ceil(body.length / PIECE);
    const head = { t: 'sh', k: 'h', id: rec.id, kind: rec.kind, type, n, w: rec.w, h: rec.h, th: thumb };
    for (const id of to) this.out.push([T, head, id]);
    for (let i = 0; i < n; i++) {
      const piece = { t: 'sh', k: 'c', id: rec.id, i, d: body.slice(i * PIECE, (i + 1) * PIECE) };
      for (const id of to) this.out.push([T, piece, id]);
    }
    this.pump();
  }

  /** One piece every few dozen milliseconds: the line stays free for everything else a party says. */
  pump() {
    if (this.pumping) return;
    this.pumping = true;
    const go = () => {
      const x = this.out.shift();
      if (!x) { this.pumping = false; return; }
      const [T, m, to] = x;
      if (T.on && T.person && T.person(to)) try { T.send('reel', m, to); } catch (_) { /* gone */ }
      setTimeout(go, 45);
    };
    go();
  }

  /** A party's message on the reel's channel that is a shot (or a piece of one). */
  heard(m, from, T) {
    if (!m || typeof m !== 'object' || m.t !== 'sh' || typeof from !== 'string' || !from) return;
    if (T && T.sees && !T.sees(from)) return;
    const now = Date.now();
    for (const [k, v] of this.inbox) if (now - v.t > 120000) this.inbox.delete(k);
    const id = typeof m.id === 'string' && ID.test(m.id) ? m.id : null;
    if (!id) return;
    const key = `${from}|${id}`;
    if (m.k === 'h') {
      const n = Number(m.n) | 0, kind = m.kind === 'video' ? 'video' : m.kind === 'photo' ? 'photo' : null;
      const type = kind === 'video' ? 'video/mp4' : 'image/jpeg';
      if (!kind || n < 1 || n * PIECE > MOST_IN + PIECE || typeof m.th !== 'string' || m.th.length > 80000 || !B64.test(m.th)) return;
      if (this.inbox.size > 12) return;
      const w = Math.max(1, Math.min(4096, Number(m.w) | 0)), h = Math.max(1, Math.min(4096, Number(m.h) | 0));
      this.inbox.set(key, { t: now, n, kind, type, w, h, th: m.th, got: 0, parts: new Array(n) });
      return;
    }
    if (m.k !== 'c') return;
    const box = this.inbox.get(key), i = Number(m.i) | 0;
    if (!box || i < 0 || i >= box.n || box.parts[i] != null || typeof m.d !== 'string' || m.d.length > PIECE || !B64.test(m.d)) return;
    box.parts[i] = m.d; box.got++; box.t = now;
    if (box.got < box.n) return;
    this.inbox.delete(key);
    const media = fromB64(box.parts.join(''), box.type), thumb = fromB64(box.th, 'image/jpeg');
    if (!media || !thumb) return;
    const p = T && T.person ? T.person(from) : null;
    this.put({ id: `${id}~${from}`.slice(0, 64), at: now, kind: box.kind, mine: false, by: p ? p.name : 'Someone', from, ink: p ? p.ink : 0, w: box.w, h: box.h, thumb, media, small: null });
  }

  // ---------------------------------------------------------------- on the overview

  /** Draw the row into `el` (the overview's `[data-shots]`), and keep it current while it is on the page. */
  mount(el, { inkCss = null } = {}) {
    if (this.el === el) return;
    this.unmount();
    this.el = el;
    this.inkCss = inkCss;
    const draw = () => this.draw();
    this.subs.add(draw);
    this.unsub = () => this.subs.delete(draw);
    el.addEventListener('click', (this.onClick = (e) => {
      const b = e.target.closest('[data-shot]');
      if (b) this.view(b.dataset.shot);
    }));
    this.load().then(draw);
  }

  unmount() {
    if (this.unsub) this.unsub();
    this.unsub = null;
    if (this.io) { this.io.disconnect(); this.io = null; }
    if (this.el && this.onClick) this.el.removeEventListener('click', this.onClick);
    this.el = null;
  }

  draw() {
    const el = this.el;
    if (!el || !el.isConnected) { this.unmount(); return; }
    const L = this.list || [];
    el.hidden = !L.length;
    if (!L.length) { el.innerHTML = ''; return; }
    const keep = new Set(L.map((r) => r.id));
    for (const id of [...this.urls.keys()]) if (!keep.has(id)) this.forget(id);
    const party = L.some((r) => !r.mine);
    el.innerHTML = `
      <h3 class="sec"><span>${party ? 'Shots, with the party' : 'Your shots'}</span><i>${L.length}</i></h3>
      <div class="alb-row" role="list">${L.map((r) => this.tile(r)).join('')}</div>`;
    if (this.io) this.io.disconnect();
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((es) => {
        for (const e of es) {
          const v = e.target;
          if (e.isIntersecting) { if (!v.src) v.src = v.dataset.src; v.play && v.play().catch(() => {}); } else v.pause && v.pause();
        }
      }, { root: null, threshold: 0.4 });
      el.querySelectorAll('video').forEach((v) => this.io.observe(v));
    }
  }

  tile(r) {
    const wide = r.w > r.h, who = r.mine ? '' : `<b style="${this.inkCss ? `--alb-ink:${this.inkCss(r.ink || 0)}` : ''}">${esc(r.by || 'Someone')}</b>`;
    const art = r.kind === 'video'
      ? `<video muted loop playsinline preload="none" poster="${this.url(r, 'thumb')}" data-src="${this.url(r, 'media')}"></video><i class="alb-loop">${ic('play')}</i>`
      : `<img src="${this.url(r, 'thumb')}" alt="" loading="lazy" decoding="async">`;
    return `<button class="alb-tile${wide ? ' wide' : ''}" role="listitem" data-shot="${esc(r.id)}" aria-label="${r.kind === 'video' ? 'Loop' : 'Photo'}${r.mine ? '' : ` by ${esc(r.by || 'someone')}`}, ${ago(r.at)}">${art}${who}</button>`;
  }

  // ---------------------------------------------------------------- one, over the page

  view(id) {
    const r = (this.list || []).find((x) => x.id === id);
    if (!r) return;
    this.close();
    const v = document.createElement('div');
    v.className = 'alb-view';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', r.kind === 'video' ? 'Loop' : 'Photo');
    const src = this.url(r, 'media');
    v.innerHTML = `
      <div class="alb-media${r.w > r.h ? ' wide' : ''}">${r.kind === 'video'
        ? `<video src="${src}" poster="${this.url(r, 'thumb')}" muted loop playsinline autoplay></video>`
        : `<img src="${src}" alt="">`}</div>
      <div class="alb-bar">
        <span class="alb-who">${r.mine ? 'You' : esc(r.by || 'Someone')} · ${ago(r.at)}</span>
        <button class="alb-b" data-a="share" aria-label="Share">${ic('export')}</button>
        <button class="alb-b" data-a="save" aria-label="Save">${ic('download-simple')}</button>
        <button class="alb-b alb-del" data-a="drop" aria-label="Remove from the album">Remove</button>
      </div>
      <button class="alb-x" data-a="close" aria-label="Close">${ic('x')}</button>`;
    document.body.appendChild(v);
    this.open = { v, r };
    const vid = v.querySelector('video');
    if (vid) vid.play().catch(() => {});
    v.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) { if (e.target === v) this.close(); return; }
      if (a.dataset.a === 'close') this.close();
      else if (a.dataset.a === 'share') this.share(r);
      else if (a.dataset.a === 'save') this.save(r);
      else if (a.dataset.a === 'drop') { if (a.dataset.sure) { this.close(); this.remove(r.id); } else { a.dataset.sure = '1'; a.textContent = 'Remove it'; } }
    });
    this.onKey = (e) => { if (e.key === 'Escape') this.close(); };
    addEventListener('keydown', this.onKey);
    requestAnimationFrame(() => v.classList.add('on'));
  }

  close() {
    const o = this.open;
    if (!o) return;
    this.open = null;
    removeEventListener('keydown', this.onKey);
    o.v.classList.remove('on');
    const vid = o.v.querySelector('video');
    if (vid) vid.pause();
    setTimeout(() => o.v.remove(), 320);
  }

  file(r) {
    const stamp = new Date(r.at).toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const ext = r.kind === 'video' ? 'mp4' : 'jpg';
    return new File([r.media], `wrapped-${r.kind === 'video' ? 'loop' : 'shot'}-${stamp}.${ext}`, { type: r.media.type || (r.kind === 'video' ? 'video/mp4' : 'image/jpeg') });
  }

  async share(r) {
    const f = this.file(r);
    try {
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
    } catch (err) { if (err && err.name === 'AbortError') return; }
    this.save(r);
  }

  save(r) {
    const f = this.file(r), a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
}

export const album = new Album();
