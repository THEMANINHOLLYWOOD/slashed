// Does any type on the reel lie over what is on stage?
//
// Open the app with ?debug=1&view=reel, then in the console:
//     const { fit } = await import('/dev/fit-check.js'); const r = await fit(); console.table(r.chapters); r.hits
// Run it at each window size you care about (it measures the window it is in).
//
// audit.js already walks the reel for type that leaves the screen or touches other type. What it cannot tell is
// where the subject is: it reads the stage's picture, and the floor is in that picture from edge to edge. This pass
// takes the picture again with the floor, the haze and the dust put away, so what is left is the subject itself
// (the cards, the globe, the pouch, the bars), and counts the pixels of it under each piece of type, by the ink
// (a box per digit, a box per line), in CSS pixels. Every chapter is walked the way audit.js walks it (its figure
// landed, late, each beat, each thing a hand can do to it), and sampled on the way there as the lens moves.
//
// Type that belongs to the subject (a figure riding a bar, a label beside a stack) is left out: see RIDES.

const RIDES = '.pin, .tag, .twl, .cue, .probe, .dive, .dive-pin, .pl, .pt-strip, .setup';
const BLOCK = '.mega, [data-count], .line, .note, .eyebrow, .chip, .poster, .unit, li, p, button, h1, h2, h3';

/**
 * `min`: the least area (CSS px²) of subject under a piece of type that counts; `air`: clear space asked for
 * round the ink; `alpha`: how solid a pixel of the picture has to be to be the subject, and `lum` how bright (a
 * black sheet with nothing written on it is not there to see); `every`: seconds between two looks at a chapter
 * as it plays. Returns { size, states, worst, hits: [{ where, text, cls, px, part }],
 * chapters: { id: { px: the worst, from, to: the first and last second it was seen, n: in how many looks } } }.
 * Something that crosses the type on its way somewhere (cards still falling) shows up as a short early span;
 * something that rests under it lasts to the end of the chapter.
 */
export async function fit({ years = null, only = null, every = 0.4, min = 30, air = 2, alpha = 110, lum = 12, scale = 2 } = {}) {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const S = window.slashed, { stage, story, hub } = S;
  const draw = stage.draw;
  stage.draw = () => {};
  const quiet = document.createElement('style');
  quiet.textContent = '*,*::before,*::after{animation-delay:0s!important;animation-duration:.001s!important;transition:none!important}';
  document.head.appendChild(quiet);
  const run = (n) => { for (let i = 0; i < n; i++) { stage.frames = -1e9; stage.update(1 / 30); story.tick(1 / 30); } };
  const beat = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const settle = async () => {
    await beat();
    for (const a of document.getAnimations()) { try { a.finish(); } catch (_) { /* an endless one */ } }
    await beat();
  };
  const reduced = story.reduced;
  story.reduced = true;

  // The ink of a run of text, a box per line (as audit.js measures it).
  const pen = document.createElement('canvas').getContext('2d');
  function ink(el) {
    const cs = getComputedStyle(el), boxes = [];
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const text = n.textContent.trim().replace(/\s+/g, ' ');
      const m = pen.measureText(cs.textTransform === 'uppercase' ? text.toUpperCase() : text);
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        const k = r.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
        const base = r.top + m.fontBoundingBoxAscent * k;
        boxes.push({ l: r.left, r: r.right, t: base - m.actualBoundingBoxAscent * k, b: base + m.actualBoundingBoxDescent * k });
      }
    }
    return boxes;
  }

  // The subject: the stage's picture without its floor, haze and dust. Clear wherever nothing stands.
  const small = document.createElement('canvas'), g = small.getContext('2d', { willReadFrequently: true });
  function subject() {
    const cv = stage.renderer.domElement, r = cv.getBoundingClientRect();
    if (r.width < 2 || !cv.classList.contains('on') || stage.pending) return null;
    const away = [stage.floor, stage.beam, stage.dust].filter((o) => o && o.visible);
    away.forEach((o) => { o.visible = false; });
    draw.call(stage);
    const w = Math.round(r.width / scale), h = Math.round(r.height / scale);
    small.width = w; small.height = h;
    g.drawImage(cv, 0, 0, w, h);
    away.forEach((o) => { o.visible = true; });
    return { a: g.getImageData(0, 0, w, h).data, w, h, r };
  }
  /** CSS px² of subject under a box (grown by `air`). */
  function under(M, b) {
    const x0 = Math.max(0, Math.floor((b.l - air - M.r.left) / scale)), x1 = Math.min(M.w, Math.ceil((b.r + air - M.r.left) / scale));
    const y0 = Math.max(0, Math.floor((b.t - air - M.r.top) / scale)), y1 = Math.min(M.h, Math.ceil((b.b + air - M.r.top) / scale));
    let on = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * M.w + x) * 4; if (M.a[i + 3] > alpha && Math.max(M.a[i], M.a[i + 1], M.a[i + 2]) >= lum) on++; }
    return on * scale * scale;
  }

  const hits = [];
  let states = 0;
  const root = document.getElementById('story');
  /** Measure what is on screen now. Returns the worst piece. */
  function check(where, into = hits) {
    const M = subject();
    if (!M) return 0;
    states++;
    const blocks = new Map();
    for (const el of root.querySelectorAll('.slide.on *')) {
      let text = false;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { text = true; break; }
      if (!text || el.closest(RIDES)) continue;
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      let px = 0, all = 0;
      for (const b of ink(el)) { px += under(M, b); all += (b.r - b.l) * (b.b - b.t); }
      if (!all) continue;
      const blk = el.closest(BLOCK) || el;
      const k = blocks.get(blk) || { px: 0, all: 0 };
      k.px += px; k.all += all;
      blocks.set(blk, k);
    }
    let worst = 0;
    for (const [blk, k] of blocks) {
      if (k.px < min) continue;
      worst = Math.max(worst, k.px);
      into.push({ where, text: blk.textContent.trim().replace(/\s+/g, ' ').slice(0, 24), cls: String(blk.className).split(' ')[0] || blk.tagName.toLowerCase(), px: Math.round(k.px), part: +(k.px / k.all).toFixed(2) });
    }
    return worst;
  }
  async function look(where, into) { run(24); await settle(); return check(where, into); }

  const touches = {
    volume: () => [0, 5, 11].map((m) => ({ month: m })),
    spike: (Y) => [{ day: 250, label: 'September 30', amount: 98765 }, { day: Y.spike.doy, label: Y.spike.label, amount: Y.spike.amount }],
    issued: () => [{ card: 0, of: 300 }, { card: 299, of: 300 }],
    vendors: () => [0, 6, 11].map((m) => ({ month: m, sticky: true })),
    mix: (Y) => Y.mix.map((_, k) => ({ part: k })),
    clock: (Y) => [0, 12, 23].map((h) => ({ idx: h, value: Y.hours[h] })),
    hours: (Y) => [0, 25, 51].map((w) => ({ idx: w, value: Y.weeks[w] })),
    map: (Y) => Y.countries.slice(0, 4).map((c) => ({ place: c })),
    standing: () => [1, 3, 5].map((n) => ({ poke: n })),
    field: () => [1, 2, 3, 0].map((k) => ({ feat: k })),
    twin: () => [1, 2, 3].map((n) => ({ poke: n })),
    returned: () => [{ face: 1 }, { face: 2 }],
  };

  // The reel plays itself, as it does for someone watching: each chapter from its first frame to the moment it gives
  // way to the next, sampled every `every` seconds. (Stopped on a chapter, the stage would run on alone and do its
  // last move with the words still up, which nobody ever sees.) Then, from where its figure has landed, what a hand
  // does to its words.
  async function reel(tag) {
    for (let i = 0; i < story.list.length; i++) {
      const id = story.list[i].id;
      if (only && !only.includes(id)) continue;
      story.paused = false;
      story.go(i);
      const where = `${tag} ${id}`;
      for (let k = 1; k <= 60 / every && story.i === i; k++) {
        run(Math.round(every * 30)); await settle();
        if (story.i !== i) break;
        if (!document.querySelector('.slide.on.pre')) check(`${where} @${(k * every).toFixed(1)}s`);
      }
      if (touches[id]) {
        story.paused = true;
        story.go(i);
        run(Math.round((story.lead + 7) * 30)); await settle();
        for (const d of touches[id](story.Y)) { stage.emit('focus', d); await look(`${where} touched ${JSON.stringify(d).slice(0, 32)}`); }
        stage.emit('focus', null);
      }
    }
    if (!only || only.includes('index')) {
      story.paused = true;
      story.go(story.list.length);
      run(120); await look(`${tag} index`);
      // (The arc is turned to the case, as a hand would turn it: the words follow the stage, and the stage the words.)
      for (const k of [0, 9, Math.floor(story.list.length / 2), story.list.length - 1]) {
        if (k >= story.list.length) continue;
        stage.state.target = k; run(45);
        await look(`${tag} index, case ${story.list[k].id}`);
      }
    }
  }

  const year0 = S.state.year;
  for (const y of years || [year0]) {
    hub.cb.onYear(y);
    hub.cb.onPlay();
    await reel(String(y));
  }
  if (years) { hub.cb.onYear(year0); hub.cb.onPlay(); }

  quiet.remove();
  story.reduced = reduced;
  story.paused = false;
  stage.draw = draw;

  const chapters = {};
  for (const h of hits) {
    const [, id, at] = h.where.split(' ');
    const t = at && at[0] === '@' ? parseFloat(at.slice(1)) : null;
    const c = chapters[id] || (chapters[id] = { px: 0, from: null, to: null, n: 0, touched: 0 });
    c.px = Math.max(c.px, h.px);
    if (t == null) { c.touched = Math.max(c.touched, h.px); continue; }
    if (c.last !== t) { c.n++; c.last = t; }
    c.from = c.from == null ? t : Math.min(c.from, t);
    c.to = c.to == null ? t : Math.max(c.to, t);
  }
  for (const id of Object.keys(chapters)) delete chapters[id].last;
  hits.sort((a, b) => b.px - a.px);
  return fit.last = { size: [innerWidth, innerHeight], states, worst: hits.length ? hits[0].px : 0, chapters, hits };
}

/** The subject and the type on screen now, drawn small in characters: `#` subject, `T` type, `X` both. */
export function picture({ step = 16, alpha = 110, lum = 12 } = {}) {
  const { stage } = window.slashed;
  const cv = stage.renderer.domElement, r = cv.getBoundingClientRect();
  const away = [stage.floor, stage.beam, stage.dust].filter((o) => o && o.visible);
  away.forEach((o) => { o.visible = false; });
  (Object.getPrototypeOf(stage).draw).call(stage);
  const w = Math.round(r.width / 4), h = Math.round(r.height / 4);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(cv, 0, 0, w, h);
  away.forEach((o) => { o.visible = true; });
  const a = g.getImageData(0, 0, w, h).data;
  const boxes = [];
  for (const el of document.querySelectorAll('#story .slide.on *')) {
    let text = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { text = true; break; }
    if (!text || (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) continue;
    const rg = document.createRange();
    rg.selectNodeContents(el);
    for (const b of rg.getClientRects()) boxes.push(b);
  }
  const lines = [];
  for (let y = step / 2; y < r.height; y += step * 1.6) {
    let s = '';
    for (let x = step / 2; x < r.width; x += step * 0.8) {
      const i = (Math.min(h - 1, Math.round(y / 4)) * w + Math.min(w - 1, Math.round(x / 4))) * 4;
      const on = a[i + 3] > alpha && Math.max(a[i], a[i + 1], a[i + 2]) >= lum;
      const t = boxes.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
      s += on && t ? 'X' : on ? '#' : t ? 'T' : '·';
    }
    lines.push(s);
  }
  return lines.join('\n');
}
