// The hub: the overview you land on after the reel. A title, a year picker, a
// row of months, a way back into the Highlight Reel, the chapter index, the
// year month by month, and the six business types. Picking a month swaps the
// body for that month.
//
// It follows the house rules: type is the graphic, nothing gets a box, one
// gold accent. The page is dark; the only light is the dunes behind the hero.

import { usd, usdShort, esc, icon, fontsReady } from './util.js';
import { YEARS, MONTHS, MONTHS_LONG, TYPES, TYPE_IDS, account } from './data.js';
import { chapters, chapterCards, tiltCards, typeLine } from './chapters.js';
import { savedGames, partyCard, partySpec } from './party.js';
import { CHAPTER_MARK, TYPE_MARK } from './marks.js';
import { Dunes } from './dunes.js';

// Games played on this device: the latest few stand on the page as cards, the rest come up when asked for.
const PARTY_ROW = 4;
// Where the lamp is over a card nobody is touching (the mint's own: mint.js).
const REST = { x: -0.3, y: 0.45 };
const CARD_W = 85.6 / 53.98;

const sec = (title, aside = '') =>
  `<h3 class="sec"><span>${title}</span>${aside ? `<i>${aside}</i>` : ''}</h3>`;

/** The year view. Pure: returns HTML, touches no DOM. */
export function yearBody(Y, space, parties = []) {
  const list = chapters(Y);
  const peak = Math.max(1, Y.spendM[Y.peakMonth]);
  const own = Y.type;
  const others = TYPE_IDS.filter((id) => id !== own);
  return `
    <section class="hero" data-act="play" role="button" tabindex="0" aria-label="Play the ${Y.year} Highlight Reel">
      <div class="hero-art"></div>
      <div class="hero-copy">
        <span class="hero-k">Highlight Reel</span>
        <h2>Your ${Y.year}, <b>Slashed.</b></h2>
        <span class="hero-play">${icon.play}<span>Play</span></span>
      </div>
    </section>

    ${sec('Chapters', String(list.length).padStart(2, '0'))}
    <div class="hub-cards">${chapterCards(list, { holder: account.owner, year: Y.year })}</div>
    ${parties.length ? `
    ${sec('Parties', String(parties.length).padStart(2, '0'))}
    <div class="hub-cards hub-parties">
      <div class="cc-grid">${parties.slice(0, PARTY_ROW).map(partyCard).join('')}</div>
      ${parties.length > PARTY_ROW ? `<button class="more" data-act="parties-all"><span>All ${parties.length}</span></button>` : ''}
    </div>` : ''}

    ${sec('Month by month')}
    <div class="chart" role="group" aria-label="Monthly spend">
      ${Y.spendM.map((v, m) => `
        <button data-act="month" data-m="${m}" class="${m === Y.peakMonth ? 'pk' : ''}" aria-label="${MONTHS_LONG[m]}: ${usd(v)}">
          <i style="--h:${(v / peak).toFixed(3)}"></i><span>${MONTHS[m][0]}</span>
        </button>`).join('')}
    </div>
    <p class="caption">${MONTHS_LONG[Y.peakMonth]} ran hottest: ${usdShort(Y.spendM[Y.peakMonth])}.</p>

    ${sec('Your type', '1 of 6')}
    <div class="types">
      <button class="type own" data-act="type" data-id="${own}">
        <b>${esc(TYPES[own].name)}</b>
        <span>${esc(typeLine(Y, own))}</span>
      </button>
      ${others.map((id) => `<button class="type" data-act="type" data-id="${id}" aria-label="Preview ${esc(TYPES[id].name)}"><b>${esc(TYPES[id].name)}</b></button>`).join('')}
    </div>

    <div class="hub-actions">
      <button class="cta" data-act="story"><span>Story</span></button>
      <button class="cta gold" data-act="party"><span>Play Slashed Party</span></button>
      <button class="cta" data-act="share"><span>Share your type</span></button>
      <button class="space-link" data-act="space"><b>${esc(space.title)}</b><span>${esc(space.sub)}</span></button>
    </div>

    <p class="fine">Demo data for ${esc(account.business)}. Calendar year ${Y.year}. <a href="classic/">Previous version</a></p>`;
}

/** One month. Pure: returns HTML, touches no DOM. */
export function monthBody(Y, M) {
  const max = Math.max(1, ...M.daily);
  const prev = MONTHS_LONG[(M.index + 11) % 12];
  const move = M.delta === null ? '' :
    `<p class="delta">${M.delta >= 0 ? 'Up' : 'Down'} ${Math.abs(M.delta * 100).toFixed(0)}% on ${prev}</p>`;
  return `
    <section class="month-head">
      <div class="hero-art"></div>
      <span class="hero-k">${esc(M.name)} ${Y.year}</span>
      <h2 class="month-fig">${usd(M.spend)}</h2>
      ${move}
    </section>

    ${sec('Day by day')}
    <div class="chart days" role="img" aria-label="Daily spend in ${esc(M.name)}">
      ${M.daily.map((v, d) => `<i class="${d + 1 === M.biggestDay.day ? 'pk' : ''}" style="--h:${(v / max).toFixed(3)}"></i>`).join('')}
    </div>
    <p class="caption">Biggest day: ${esc(M.biggestDay.label)}, ${usdShort(M.biggestDay.amount)}.${M.isPeak ? ' Your biggest month of the year.' : ''}</p>

    ${sec('Top merchants')}
    <div class="rows">
      ${M.merchants.slice(0, 5).map((m) => `<div class="row"><span>${esc(m.short || m.name)}</span><b>${usdShort(m.amount)}</b></div>`).join('')}
    </div>

    <div class="hub-actions">
      <button class="cta" data-act="year"><span>Back to ${Y.year}</span></button>
    </div>`;
}

export class Hub {
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    this.Y = null;
    this.month = null;
    this.menuOpen = false;

    root.innerHTML = `
      <div class="hub-scroll">
        <div class="hub-inner">
          <header class="hub-nav">
            <button class="orb" data-act="intro" aria-label="Back to start">${icon.back}</button>
            <button class="orb gold" data-act="share" aria-label="Share your type">${icon.share}</button>
          </header>
          <div class="hub-title">
            <h1>Slashed</h1>
            <div class="year-wrap">
              <button class="year-pill" data-act="year-menu" aria-haspopup="listbox" aria-expanded="false"><span></span>${icon.down}</button>
              <div class="menu" role="listbox" hidden></div>
            </div>
          </div>
          <nav class="months" aria-label="Months"></nav>
          <div class="hub-body"></div>
        </div>
      </div>
      <div class="dock">
        <button class="dock-main" data-act="play" aria-label="Play Highlight Reel">
          <span class="dock-text"><b>Highlight Reel</b><span></span></span>
        </button>
        <button class="dock-btn" data-act="play" aria-label="Play">${icon.play}</button>
        <button class="dock-btn" data-act="share" aria-label="Share your type">${icon.share}</button>
      </div>`;

    this.scroll = root.querySelector('.hub-scroll');
    this.body = root.querySelector('.hub-body');
    this.monthsEl = root.querySelector('.months');
    this.menu = root.querySelector('.menu');
    this.pill = root.querySelector('.year-pill');

    // One persistent canvas for the dunes behind the hero; it is re-parented on
    // each render so we never leak WebGL contexts.
    this.heroCanvas = document.createElement('canvas');
    this.heroCanvas.setAttribute('aria-hidden', 'true');
    this.heroDunes = new Dunes(this.heroCanvas, { maxPx: 360, grain: 0.015, seed: 3.7 });
    this.heroDunes.mood({ horizon: 0.74, swell: 1.15, sun: 0.65, gain: 0.72 }, true);
    this.heroVisible = true;
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((es) => { this.heroVisible = es[0].isIntersecting; }, { root: this.scroll });
    }

    // Chapter cards lean toward the pointer (handles cards rendered later too).
    tiltCards(this.body);

    // The cards are struck in metal (mint.js) once that has loaded; until then, and without WebGL, they are
    // the CSS cards. It loads after the page has settled: nothing on first paint waits for it.
    this.mint = null;
    this.specs = new WeakMap();      // what each card on the page says
    this.lights = new WeakMap();     // where the lamp was the last time each was struck
    this.todo = [];                  // cards waiting to be struck
    this.faces = new Map();          // pictures already taken, by what the card says: coming back to the page costs nothing
    this.drawnAt = 0;
    this.lit = new Set();            // cards whose light is moving (under the cursor, or settling back)
    this.hot = null;
    const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 3000 }) : (fn) => setTimeout(fn, 400);
    setTimeout(() => idle(() => this.loadMint()), 900);
    this.body.addEventListener('pointermove', (e) => {
      const el = e.pointerType !== 'touch' && e.target.closest ? e.target.closest('.cc.struck') : null;
      this.hot = el;
      if (el) this.lit.add(el);
    }, { passive: true });
    this.body.addEventListener('pointerleave', () => { this.hot = null; }, { passive: true });
    let sizeT = 0;
    addEventListener('resize', () => { clearTimeout(sizeT); sizeT = setTimeout(() => this.restrike(true), 180); }, { passive: true });

    this.scroll.addEventListener('scroll', () => root.classList.toggle('scrolled', this.scroll.scrollTop > 60), { passive: true });
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.hero[data-act]')) { e.preventDefault(); this.cb.onPlay(); }
      if (e.key === 'Escape') this.toggleMenu(false);
    });
  }

  onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) { this.toggleMenu(false); return; }
    const a = b.dataset.act;
    if (a !== 'year-menu') this.toggleMenu(false);
    if (a === 'play') this.cb.onPlay();
    else if (a === 'chapter') this.cb.onChapter(b.dataset.id, b);
    else if (a === 'type') this.cb.onType(b.dataset.id);
    else if (a === 'share') this.cb.onShare();
    else if (a === 'intro') this.cb.onIntro();
    else if (a === 'space') this.cb.onSpace();
    else if (a === 'party') this.cb.onParty && this.cb.onParty();
    else if (a === 'replay') this.cb.onReplay && this.cb.onReplay(b.dataset.id, b);
    else if (a === 'parties-all') this.allParties(b);
    else if (a === 'story') this.cb.onStory && this.cb.onStory();
    else if (a === 'year-menu') this.toggleMenu(!this.menuOpen);
    else if (a === 'year-set') this.cb.onYear(Number(b.dataset.y));
    else if (a === 'month') this.setMonth(Number(b.dataset.m));
    else if (a === 'year') this.setMonth(null);
  }

  toggleMenu(open) {
    this.menuOpen = open;
    this.menu.hidden = !open;
    this.pill.setAttribute('aria-expanded', String(open));
  }

  setMonth(m) {
    this.month = m;
    this.render();
    this.scroll.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** The page falls away (out of focus, back and down to nothing) for whatever is coming in front of it. */
  recede() { this.root.classList.add('leaving'); }

  /**
   * Into a chapter: its card lifts off the page and comes forward to the middle of the screen while the page
   * falls away behind it. `go` opens the reel underneath part-way through; then the card dissolves into it.
   * Resolves once the card has gone.
   */
  launch(el, go) {
    if (this.launching) return Promise.resolve();
    this.launching = true;
    const r = el.getBoundingClientRect();
    const v = (k, d) => Number(el.style.getPropertyValue(k)) || d;
    const rx = v('--rx', 0), ry = v('--ry', 0), lift = v('--lift', 0);
    const ghost = el.cloneNode(true);
    ghost.classList.add('cc-ghost');
    ghost.removeAttribute('data-act');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.tabIndex = -1;
    // Its own size (the box on screen is enlarged by the lean), and its padding in pixels: out of the grid a
    // percentage would be measured against the window and crush the etching into the middle.
    const w = el.offsetWidth, h = el.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    ghost.style.cssText += `;position:fixed;left:${cx - w / 2}px;top:${cy - h / 2}px;width:${w}px;height:${h}px;margin:0;padding:${getComputedStyle(el).padding};animation:none`;
    document.body.appendChild(ghost);
    el.style.visibility = 'hidden';
    this.recede();
    // A struck card's face is a picture, and a copy of a canvas comes out blank: give the copy the picture.
    const face = el.querySelector(':scope > .cc-face'), gface = ghost.querySelector(':scope > .cc-face');
    if (face && gface) { gface.width = face.width; gface.height = face.height; gface.getContext('2d').drawImage(face, 0, 0); }

    // To the middle, a card's width that reads across the room: most of a phone, a generous card on a desk.
    const W = Math.min(innerWidth * 0.82, 540, innerHeight * 0.9 * 1.586), s = W / w;
    const dx = innerWidth / 2 - cx, dy = innerHeight / 2 - cy;
    const at = (x, y, sc, a, b, z) => `translate3d(${x}px, ${y}px, 0) perspective(900px) rotateX(${a}deg) rotateY(${b}deg) translateZ(${z}px) scale(${sc})`;
    const travel = ghost.animate([
      { transform: at(0, 0, 1, rx, ry, lift * 10), '--lift': lift, '--mx': v('--mx', 50) },
      // On the way it tips back through the light, so the etching catches it once, then faces you.
      { transform: at(dx * 0.42, dy * 0.42, 1 + (s - 1) * 0.36, -9, 7, 26), '--lift': 1, '--mx': 18, offset: 0.4 },
      { transform: at(dx, dy, s, 0, 0, 0), '--lift': 0.7, '--mx': 96 },
    ], { duration: 780, easing: 'cubic-bezier(.66, 0, .2, 1)', fill: 'forwards' });
    setTimeout(go, 520);
    // It arrives several times the size it left at, so it is struck again at that size, and on the way the
    // lamp really does cross it: the light the keyframes above describe is the light the metal is given.
    const spec = this.specs.get(el);
    if (gface && spec && this.mint && this.mintOk) {
      const gw = Math.min(1400, Math.round(W * Math.min(devicePixelRatio || 1, 2))), gh = Math.round(gw / CARD_W);
      let flying = true;
      const relight = () => {
        if (!flying || !ghost.isConnected) return;
        const mx = parseFloat(getComputedStyle(ghost).getPropertyValue('--mx'));
        this.mint.strike(spec, gw, gh, { x: Number.isFinite(mx) ? (mx - 50) / 50 : REST.x, y: REST.y }, gface);
        requestAnimationFrame(relight);
      };
      relight();
      travel.finished.catch(() => {}).then(() => { flying = false; });
    }
    return travel.finished.then(() => {
      const end = at(dx, dy, s, 0, 0, 0);
      return ghost.animate([
        { transform: end, opacity: 1, filter: 'blur(0px)' },
        { transform: at(dx, dy, s * 1.07, 0, 0, 0), opacity: 0, filter: 'blur(14px)' },
      ], { duration: 640, easing: 'cubic-bezier(.16, .84, .24, 1)', fill: 'forwards' }).finished;
    }).catch(() => {}).then(() => {
      ghost.remove();
      el.style.visibility = '';
      this.launching = false;
    });
  }

  show(Y, month = null) {
    this.root.classList.remove('leaving');
    this.Y = Y;
    this.month = month;
    this.render();
    this.scroll.scrollTop = 0;
    this.root.classList.remove('scrolled');
  }

  render() {
    const Y = this.Y;
    this.pill.querySelector('span').textContent = Y.year;
    this.menu.innerHTML = YEARS.map((y) =>
      `<button role="option" data-act="year-set" data-y="${y}" aria-selected="${y === Y.year}">${y}${y === Y.year ? '<i>✓</i>' : ''}</button>`).join('');
    this.monthsEl.innerHTML =
      `<button data-act="year" class="${this.month === null ? 'on' : ''}">${Y.year}</button>` +
      Y.spendM.map((_, m) => `<button data-act="month" data-m="${m}" class="${this.month === m ? 'on' : ''}">${MONTHS[m]}</button>`).join('');
    this.root.querySelector('.dock-text span').textContent = `${Y.year}`;

    const M = this.month === null ? null : Y.month(this.month);
    this.body.innerHTML = M ? monthBody(Y, M) : yearBody(Y, this.cb.space(), savedGames());   // games played on this device sit with the chapters
    const art = this.body.querySelector('.hero-art');
    if (art) {
      art.appendChild(this.heroCanvas);
      if (this.io) { this.io.disconnect(); this.io.observe(art); }
      this.heroDunes.resize();
    }

    const on = this.monthsEl.querySelector('.on');
    if (on) this.monthsEl.scrollTo({ left: Math.max(0, on.offsetLeft - 22), behavior: 'smooth' });
    this.dress();
  }

  // ------------------------------------------------------------ the cards, in metal

  loadMint() {
    if (this.mint) return;
    import('./mint.js').then(({ Mint }) => {
      this.mint = new Mint();
      this.mint.onRestore = () => this.restrike();
      return Promise.all([this.mint.ready, fontsReady()]);
    }).then(() => {
      this.mintOk = true;
      this.restrike();
    }).catch(() => { this.mint = null; });                    // no WebGL, or it would not load: the CSS cards stand
  }

  /** Note what every card on the page says, and line them up to be struck. */
  dress() {
    const Y = this.Y, list = chapters(Y), games = savedGames();
    this.todo = [];
    this.lit.clear();
    this.hot = null;
    this.body.querySelectorAll('.cc').forEach((el) => {
      let spec = this.specs.get(el) || null;
      if (!spec && el.dataset.act === 'chapter') {
        const i = list.findIndex((c) => c.id === el.dataset.id), c = list[i];
        if (c) spec = { n: String(i + 1).padStart(2, '0'), kicker: c.kicker, big: c.big, left: account.owner, right: String(Y.year).slice(-2), rightSmall: 'FY', mark: (c.type && TYPE_MARK[c.type]) || CHAPTER_MARK[c.id] };
      } else if (!spec && el.dataset.act === 'replay') {
        const g = games.find((x) => x.id === el.dataset.id);
        if (g) spec = partySpec(g);
      }
      if (!spec) return;
      this.specs.set(el, spec);
      if (el.classList.contains('struck')) return;
      // Struck before (the page is drawn afresh each time it is shown): the same picture goes straight back on.
      const had = this.faces.get(JSON.stringify(spec));
      if (had && !had.isConnected && Math.abs(had.width - this.faceWidth(el)) <= 2) {
        had.style.animation = 'none';
        el.prepend(had);
        el.classList.add('struck');
        this.lights.set(el, { x: REST.x, y: REST.y, still: 0 });
        if (had.dataset.rest !== '1') this.todo.push(el);       // it was left with the lamp over a cursor: set it down
      } else this.todo.push(el);
    });
    this.drawnAt = performance.now();
  }

  /** Strike them all again (the mint has just come up, or come back); `sized`: only those whose size has changed. */
  restrike(sized = false) {
    if (!this.mintOk) return;
    this.todo = [...this.body.querySelectorAll('.cc')].filter((el) => {
      if (!this.specs.has(el)) return false;
      const face = sized ? el.querySelector(':scope > .cc-face') : null;
      return !face || Math.abs(face.width - this.faceWidth(el)) > 2;
    });
  }

  /** A card's picture is as many pixels as the screen puts under it (to a limit: more is not sharper, only slower). */
  faceWidth(el) { return Math.min(900, Math.round(el.clientWidth * Math.min(devicePixelRatio || 1, 3))); }

  /** Where the lamp is over a card: at rest high and to the left; as the card lifts under a cursor, over the cursor. */
  lightOf(el) {
    const st = el.style, mx = parseFloat(st.getPropertyValue('--mx')), my = parseFloat(st.getPropertyValue('--my'));
    const k = Math.min(1, Math.max(0, parseFloat(st.getPropertyValue('--lift')) || 0));
    if (!k || !Number.isFinite(mx) || !Number.isFinite(my)) return REST;
    return { x: REST.x + ((mx - 50) / 50 - REST.x) * k, y: REST.y + ((50 - my) / 50 - REST.y) * k };
  }

  strikeCard(el, light) {
    const spec = this.specs.get(el), w = this.faceWidth(el);
    if (!spec || w < 8) return false;
    let face = el.querySelector(':scope > .cc-face');
    const fresh = !face;
    if (fresh) { face = document.createElement('canvas'); face.className = 'cc-face'; face.setAttribute('aria-hidden', 'true'); }
    if (!this.mint.strike(spec, w, Math.round(w / CARD_W), light, face)) return false;
    if (fresh) {
      // A card still on its way in arrives already struck; one that was standing there in CSS is faded over.
      if (performance.now() - this.drawnAt < 1600) face.style.animation = 'none';
      el.prepend(face);
      if (this.faces.size > 80) this.faces.clear();
      this.faces.set(JSON.stringify(spec), face);
    }
    face.dataset.rest = Math.abs(light.x - REST.x) + Math.abs(light.y - REST.y) < 0.01 ? '1' : '0';
    el.classList.add('struck');
    this.lights.set(el, { x: light.x, y: light.y, still: 0 });
    return true;
  }

  /**
   * Each frame: strike one card that is waiting (drawing a card's maps takes a few milliseconds, so they go one
   * a frame, in the order they come up the page), and relight the card under the cursor and the one it just
   * left. A third card with its light still moving would mean redrawing maps every frame, so the oldest is
   * simply set down under the resting lamp.
   */
  strikeTick() {
    if (!this.mintOk) return;
    if (this.todo.length) {
      const el = this.todo.shift();
      if (el.isConnected) this.strikeCard(el, REST);
      return;
    }
    for (const el of this.lit) {
      if (!el.isConnected) { this.lit.delete(el); continue; }
      const L = this.lightOf(el), was = this.lights.get(el);
      if (was && Math.abs(was.x - L.x) < 0.003 && Math.abs(was.y - L.y) < 0.003) {
        if (el !== this.hot && ++was.still > 20) this.lit.delete(el);
        continue;
      }
      if (el !== this.hot && !this.mint.has(this.specs.get(el))) { this.lit.delete(el); this.todo.push(el); continue; }
      this.strikeCard(el, L);
    }
  }

  /** The rest of the games come up under the first few. */
  allParties(btn) {
    const grid = btn.parentNode.querySelector('.cc-grid');
    if (!grid) return;
    const rest = savedGames().slice(PARTY_ROW);
    grid.insertAdjacentHTML('beforeend', rest.map((g, i) => partyCard(g, i)).join(''));
    btn.remove();
    this.dress();
  }

  /** Re-render if something outside changed (e.g. XR support was detected). */
  refresh() {
    if (this.Y) { const top = this.scroll.scrollTop; this.render(); this.scroll.scrollTop = top; }
  }

  tick(t, dt) {
    if (this.heroVisible) this.heroDunes.render(t * 1.5 + 40, dt);
    this.strikeTick();
  }
}
