// The hub: the overview you land on after the reel. A title, a year picker, a
// row of months, a way back into the Highlight Reel, the chapter index, the
// year month by month, and the six business types. Picking a month swaps the
// body for that month.
//
// It follows the house rules: type is the graphic, nothing gets a box, one
// gold accent. The page is dark; the only light is the dunes behind the hero.

import { usd, usdShort, esc, icon } from './util.js';
import { YEARS, MONTHS, MONTHS_LONG, TYPES, TYPE_IDS, account } from './data.js';
import { chapters, chapterCards, tiltCards, typeLine } from './chapters.js';
import { savedGames, partyCards } from './party.js';
import { Dunes } from './dunes.js';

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
    <div class="hub-cards">${partyCards(parties)}</div>` : ''}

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
    else if (a === 'replay') this.cb.onReplay && this.cb.onReplay(b.dataset.id);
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
  }

  /** Re-render if something outside changed (e.g. XR support was detected). */
  refresh() {
    if (this.Y) { const top = this.scroll.scrollTop; this.render(); this.scroll.scrollTop = top; }
  }

  tick(t, dt) {
    if (this.heroVisible) this.heroDunes.render(t * 1.5 + 40, dt);
  }
}
