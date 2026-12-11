// Wrapped — the mountain panel: a private test bench for how big a company's mountain stands (hillsize.js).
//
// Not part of the site as visitors see it. main.js fetches this file only on a device that has been given the key
// (`hillLab`), and everything it changes is that device's alone: the choices are kept in its own storage and go
// nowhere. With the panel switched off, or never opened, every mountain is the base, exactly as before.
//
// What it does: shows what the company on screen earns under the choices made, lets every choice be changed, and
// rebuilds Story's mountain on the spot at the stop the ride is at, so each can be seen and ridden.

import { DEFAULTS, DRIVERS, SHAPES, CURVES, TOP, sizeFor } from './hillsize.js';

const CSS = `
.hl-pill { position: fixed; z-index: 2147483000; left: 50%; top: max(8px, env(safe-area-inset-top)); transform: translateX(-50%);
  font: 600 12px/1 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing: .02em; color: #e9edf5;
  background: rgba(14,16,22,.82); border: 1px solid rgba(255,255,255,.22); border-radius: 999px; padding: 9px 14px; cursor: pointer;
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); display: flex; gap: 8px; align-items: center; min-height: 34px; }
.hl-pill b { color: #fff; font-variant-numeric: tabular-nums; }
.hl-pill i { width: 7px; height: 7px; border-radius: 50%; background: #6b7280; }
.hl-pill.on i { background: #7ee0a1; }
.hl { position: fixed; z-index: 2147483001; right: 12px; top: 12px; bottom: 12px; width: 340px; max-width: calc(100vw - 24px); box-sizing: border-box;
  color: #e9edf5; background: rgba(12,14,19,.93); border: 1px solid rgba(255,255,255,.16); border-radius: 16px; overflow: auto; overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch; font: 13px/1.4 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; padding: 14px 14px 18px;
  -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); touch-action: pan-y; }
.hl[hidden], .hl-pill[hidden] { display: none; }
@media (max-width: 640px) { .hl { left: 8px; right: 8px; top: auto; bottom: 8px; width: auto; max-width: none; max-height: 62vh; padding-bottom: max(18px, env(safe-area-inset-bottom)); } }
.hl h3 { margin: 0; font-size: 15px; font-weight: 700; color: #fff; }
.hl-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; position: sticky; top: -14px; background: rgba(12,14,19,.96); margin: -14px -14px 8px; padding: 12px 14px 8px; z-index: 1; }
.hl-head small { display: block; font-weight: 500; color: #98a2b3; font-size: 11px; margin-top: 2px; }
.hl button { font: inherit; color: inherit; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); border-radius: 10px; padding: 8px 10px; min-height: 38px; cursor: pointer; }
.hl button:active { background: rgba(255,255,255,.16); }
.hl button.on { background: #e9edf5; color: #0c0e13; border-color: #e9edf5; font-weight: 600; }
.hl button.go { background: #7ee0a1; color: #06140b; border-color: #7ee0a1; font-weight: 700; width: 100%; }
.hl button:disabled { opacity: .45; cursor: default; }
.hl-x { min-width: 38px; }
.hl-big { display: flex; align-items: baseline; gap: 10px; margin: 6px 0 2px; }
.hl-big b { font-size: 34px; line-height: 1; color: #fff; font-variant-numeric: tabular-nums; }
.hl-big span { color: #98a2b3; font-size: 12px; }
.hl-bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,.12); overflow: hidden; margin: 6px 0 4px; }
.hl-bar i { display: block; height: 100%; background: #7ee0a1; border-radius: 3px; }
.hl-co { color: #c5ccd8; font-size: 12px; }
.hl-row { margin-top: 12px; }
.hl-row > label, .hl-lab { display: flex; justify-content: space-between; color: #98a2b3; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 5px; }
.hl-row > label b, .hl-lab b { color: #fff; font-variant-numeric: tabular-nums; letter-spacing: 0; text-transform: none; font-size: 12px; }
.hl-seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 5px; }
.hl-seg button { padding: 8px 4px; text-transform: capitalize; }
.hl input[type=range] { width: 100%; height: 30px; margin: 0; accent-color: #7ee0a1; touch-action: pan-x; }
.hl-note { color: #98a2b3; font-size: 11.5px; margin-top: 4px; }
.hl-warn { color: #ffd27a; font-size: 12px; margin-top: 8px; }
.hl table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
.hl td { padding: 3px 0; color: #c5ccd8; } .hl td:last-child { text-align: right; color: #fff; font-weight: 600; }
.hl-stats { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 6px; }
.hl-stats div { background: rgba(255,255,255,.05); border-radius: 10px; padding: 7px 8px; }
.hl-stats b { display: block; color: #fff; font-size: 14px; font-variant-numeric: tabular-nums; } .hl-stats span { color: #98a2b3; font-size: 10.5px; text-transform: uppercase; letter-spacing: .05em; }
.hl-two { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.hl select { font: inherit; color: #e9edf5; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); border-radius: 10px; padding: 8px; min-height: 38px; width: 100%; }
.hl hr { border: 0; border-top: 1px solid rgba(255,255,255,.1); margin: 14px 0 0; }
`;

const money = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(v >= 1e10 ? 0 : 1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`);
const count = (v) => Math.round(v).toLocaleString('en-US');
const x = (v) => `${v.toFixed(2)}×`;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const LO = [1e5, 1e6, 1e7], HI = [1e8, 1e9, 2e9, 9e9];
// Five businesses up the field, to read the choices against without loading each: what they spend, where they rank, the cards they issue.
const LADDER = [
  ['A corner shop', 2e4, 9000, 6], ['A small team', 4e5, 4200, 30], ['A mid-size company', 6e6, 900, 180],
  ['A big spender', 9e7, 60, 1100], ['The #1 account', 6e9, 1, 9000],
];
const WHAT = {
  spend: 'By the year’s card spend, on a log scale between the two amounts below.',
  rank: 'By overall rank among all businesses: #1 gets the top size.',
  cards: 'By cards issued in the year.',
  blend: 'Half spend, a third rank, the rest cards issued.',
  whole: 'Everything in proportion: longer track, wider turns, more height, a bigger summit.',
  taller: 'Full size in height, half in footprint: a steeper, sharper mountain.',
  wider: 'A broader mountain and longer, gentler legs at the base’s height per stop.',
  gentle: 'Most companies see some growth.', even: 'Growth in step with standing.', steep: 'Only the top accounts stand out.',
};

export class HillLab {
  constructor(api) {
    this.api = api;
    this.openNow = false;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.pill = el('button', 'hl-pill'); this.pill.type = 'button';
    this.root = el('div', 'hl'); this.root.hidden = true;
    this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-label', 'Mountain size test panel');
    document.body.append(this.pill, this.root);
    this.pill.addEventListener('click', () => this.toggle(true));
    // (Nothing under the panel hears what happens on it: the ride's own taps, drags and keys stay the ride's.)
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu']) {
      this.root.addEventListener(t, (e) => e.stopPropagation());
      this.pill.addEventListener(t, (e) => e.stopPropagation());
    }
    this.build();
    this.fps = 0; this.frames = 0; this.t0 = performance.now();
    const tick = (t) => {
      this.frames++;
      if (t - this.t0 >= 1000) { this.fps = Math.round((this.frames * 1000) / (t - this.t0)); this.frames = 0; this.t0 = t; this.live(); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    this.render();
  }

  toggle(on) { this.openNow = on; this.root.hidden = !on; this.pill.hidden = on; if (on) this.render(); }

  build() {
    const r = this.root, seg = (key, list) => {
      const row = el('div', 'hl-seg');
      for (const v of list) { const b = el('button', '', v); b.type = 'button'; b.dataset.k = key; b.dataset.v = v; row.append(b); }
      return row;
    };
    const row = (label, ...kids) => { const d = el('div', 'hl-row'); const l = el('div', 'hl-lab', label); d.append(l, ...kids); return d; };
    const head = el('div', 'hl-head', '<div><h3>Mountain size · test panel</h3><small>Private to this device. Visitors always get the base mountain.</small></div>');
    const shut = el('button', 'hl-x', '✕'); shut.type = 'button'; shut.setAttribute('aria-label', 'Hide the panel'); shut.addEventListener('click', () => this.toggle(false)); head.append(shut);
    this.$co = el('div', 'hl-co');
    this.$big = el('div', 'hl-big'); this.$bar = el('div', 'hl-bar', '<i></i>'); this.$why = el('div', 'hl-note');
    this.$warn = el('div', 'hl-warn');
    this.$on = seg('on', ['off', 'on']);
    this.$driver = seg('driver', DRIVERS); this.$driverNote = el('div', 'hl-note');
    this.$shape = seg('shape', SHAPES); this.$shapeNote = el('div', 'hl-note');
    this.$curve = seg('curve', Object.keys(CURVES)); this.$curveNote = el('div', 'hl-note');
    this.$top = el('input'); Object.assign(this.$top, { type: 'range', min: TOP.min, max: TOP.max, step: TOP.step }); this.$top.dataset.k = 'top';
    this.$lo = el('select'); this.$lo.dataset.k = 'lo'; for (const v of LO) this.$lo.append(new Option(`Grows from ${money(v)}`, v));
    this.$hi = el('select'); this.$hi.dataset.k = 'hi'; for (const v of HI) this.$hi.append(new Option(`Top size at ${money(v)}`, v));
    const range = el('div', 'hl-two'); range.append(this.$lo, this.$hi); this.$range = row('Spend range', range);
    this.$crown = seg('crown', ['plain', 'own summit']);
    this.$force = el('input'); Object.assign(this.$force, { type: 'range', min: 1, max: TOP.max, step: 0.05 }); this.$force.dataset.k = 'force';
    this.$own = el('button', '', 'Back to this company’s own size'); this.$own.type = 'button'; this.$own.dataset.k = 'force'; this.$own.dataset.v = 'own';
    this.$ladder = el('table');
    this.$stats = el('div', 'hl-stats');
    this.$go = el('button', 'go', 'Open Story to see it'); this.$go.type = 'button';
    this.$go.addEventListener('click', () => { if (!this.api.story()) { this.api.open(); if (matchMedia('(max-width: 640px)').matches) this.toggle(false); } else this.apply(true); });
    const visit = el('div', 'hl-seg');
    for (const s of ['tiny', 'small', 'mid', 'big', 'huge']) { const b = el('button', '', s); b.type = 'button'; b.addEventListener('click', () => this.visit(s)); visit.append(b); }
    const reset = el('button', '', 'Reset every choice'); reset.type = 'button'; reset.addEventListener('click', () => { this.change({ ...DEFAULTS }); });
    const lock = el('button', '', 'Lock this device'); lock.type = 'button'; lock.addEventListener('click', () => this.api.lock());
    const foot = el('div', 'hl-two'); foot.append(reset, lock);
    r.append(
      head, this.$co, this.$big, this.$bar, this.$why, this.$warn,
      row('Sized mountains', this.$on),
      row('Size comes from', this.$driver, this.$driverNote),
      this.$range,
      row('What grows', this.$shape, this.$shapeNote),
      row('<span>Biggest mountain</span><b data-o="top"></b>', this.$top),
      row('Who grows', this.$curve, this.$curveNote),
      row('Summit', this.$crown, el('div', 'hl-note', 'Own summit: extra spires dealt from the company’s name, so no two skylines match.')),
      row('<span>Preview any size</span><b data-o="force"></b>', this.$force, this.$own),
      row('Who gets what, with these choices', this.$ladder),
      row('This build', this.$stats),
      row('', this.$go),
      row('Visit another company (reloads)', visit, el('div', 'hl-note', 'A new demo company of that size, straight into Story.')),
      el('hr'), row('', foot),
    );
    r.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]'); if (!b) return;
      const c = { ...this.api.cfg() }, k = b.dataset.k, v = b.dataset.v;
      if (k === 'on') c.on = v === 'on'; else if (k === 'crown') c.crown = v !== 'plain'; else if (k === 'force') c.force = null; else c[k] = v;
      this.change(c);
    });
    const slide = (e) => {
      const k = e.target.dataset.k, c = { ...this.api.cfg() };
      if (k === 'top') c.top = Number(e.target.value); else if (k === 'force') c.force = Number(e.target.value); else if (k === 'lo' || k === 'hi') c[k] = Number(e.target.value); else return;
      this.change(c, e.type === 'input');
    };
    r.addEventListener('input', slide); r.addEventListener('change', slide);
  }

  /** A choice was made: keep it, work the size out again, and (once the hand is off a slider) rebuild the mountain. */
  change(c, dragging = false) {
    this.api.set(c);
    this.render();
    clearTimeout(this.t);
    if (!dragging) this.t = setTimeout(() => this.apply(false), 350);
  }

  /** Put the ride on a mountain of the size now chosen (only if that is not the one it is on). */
  apply(always) {
    const J = this.api.story(); if (!J) return;
    const st = J.stage && J.stage.state, r = this.api.set(this.api.cfg());
    if (!always && st && st.size && st.size.key === r.dims.key) return;
    this.building = true; this.render();
    if (!J.resize()) { this.building = false; this.render(); }
  }

  visit(scale) {
    const p = new URLSearchParams(location.search);
    p.set('scale', scale); p.set('seed', Math.random().toString(36).slice(2, 9)); p.set('view', 'story');
    location.search = `?${p}`;
  }

  /** The numbers that move by themselves: the mountain as built, and how fast it draws. */
  live() {
    if (!this.openNow) { this.pillText(); return; }
    const J = this.api.story(), st = J && J.stage ? J.stage.state : null, hillSt = st && st.hill ? st : null;
    if (this.building && hillSt && hillSt.size && hillSt.size.key === this.api.now().dims.key) this.building = false;
    const shown = hillSt && hillSt.size ? hillSt.size.size : null;
    this.$stats.innerHTML = hillSt
      ? `<div><b>${count(hillSt.hill.count)}</b><span>stacks</span></div><div><b>${hillSt.buildMs ? Math.round(hillSt.buildMs) + ' ms' : 'kept'}</b><span>build</span></div><div><b>${this.fps}</b><span>frames/s</span></div>`
      : `<div><b>–</b><span>stacks</span></div><div><b>–</b><span>build</span></div><div><b>${this.fps}</b><span>frames/s</span></div>`;
    this.$go.textContent = !J ? 'Open Story to see it' : this.building ? 'Building…' : shown != null && hillSt.size.key !== this.api.now().dims.key ? 'Rebuild the mountain' : 'Rebuild (on screen now)';
    this.$go.disabled = !!this.building;
  }

  pillText() {
    const c = this.api.cfg(), r = this.api.now();
    this.pill.classList.toggle('on', !!c.on && !this.api.party());
    this.pill.innerHTML = `<i></i>Mountain <b>${x(r.size)}</b>`;
  }

  render() {
    const c = this.api.cfg(), r = this.api.set(c), Y = this.api.year() || {}, party = this.api.party();
    this.pillText();
    const rank = Y.rank && Number.isFinite(Y.rank.overall) ? `#${count(Y.rank.overall)}` : 'unranked';
    this.$co.innerHTML = `<b>${this.api.name() || 'This company'}</b> · ${Y.year || ''} · ${Number.isFinite(Y.spend) ? money(Y.spend) : '–'} spend · ${rank} · ${Number.isFinite(Y.cards) ? count(Y.cards) : '–'} cards`;
    this.$big.innerHTML = `<b>${x(r.size)}</b><span>${r.size <= 1 ? 'the base mountain' : `the base, ${Math.round((r.size - 1) * 100)}% bigger`}</span>`;
    this.$bar.firstChild.style.width = `${Math.round(((r.size - 1) / (TOP.max - 1)) * 100)}%`;
    this.$why.textContent = !c.on ? 'Off: this is what every visitor gets today.' : c.force != null ? 'Previewing a size by hand, whatever the figures say.' : `Stands ${Math.round(r.k * 100)}% of the way up the field on ${c.driver}; the top size is ${x(c.top)}.`;
    this.$warn.textContent = party ? 'In a party every screen shows the base mountain, so this is off until the party ends.' : '';
    const mark = (box, v) => box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    mark(this.$on, c.on ? 'on' : 'off'); mark(this.$driver, c.driver); mark(this.$shape, c.shape); mark(this.$curve, c.curve); mark(this.$crown, c.crown ? 'own summit' : 'plain');
    this.$driverNote.textContent = WHAT[c.driver]; this.$shapeNote.textContent = WHAT[c.shape]; this.$curveNote.textContent = WHAT[c.curve];
    this.$range.hidden = !(c.driver === 'spend' || c.driver === 'blend');
    this.$top.value = c.top; this.root.querySelector('[data-o=top]').textContent = x(c.top);
    this.$lo.value = String(c.lo); this.$hi.value = String(c.hi);
    this.$force.value = c.force ?? r.size; this.root.querySelector('[data-o=force]').textContent = c.force != null ? x(c.force) : 'off';
    this.$own.hidden = c.force == null;
    const auto = { ...c, force: null, on: true };
    this.$ladder.innerHTML = LADDER.map(([name, spend, overall, cards]) => {
      const q = sizeFor({ spend, cards, rank: { overall } }, auto, name);
      return `<tr><td>${name}</td><td>${money(spend)} · #${count(overall)}</td><td>${x(q.size)}</td></tr>`;
    }).join('');
    for (const n of this.root.querySelectorAll('.hl-row')) if (n !== this.$on.parentNode && !n.contains(this.$go) && !n.querySelector('.hl-two') && !n.contains(this.$stats)) n.style.opacity = c.on ? 1 : 0.45;
    this.live();
  }
}
