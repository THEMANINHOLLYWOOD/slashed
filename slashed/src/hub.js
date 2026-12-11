// The hub: the overview you land on after the reel. A title, a year picker, a
// row of months, a way back into the Highlight Reel, your friends (met.js), the chapters, the year
// month by month, and the six business types.
//
// The chapters, the parties played and the types are shelves: each a card
// sealed in a clear case, on an arc, the reel's last screen in a box on the page
// (cases.js, set in the page by hubring.js), with the words for the case in the
// middle under it. Without a 3D stage they are the flat cards and the list they were.
//
// It is one page, and it stays one page. Picking a month opens that month where
// it was picked: under the row of months the hero turns into it, and under the
// year's chart it unfolds beneath it. Nothing is swapped for another screen and
// nothing has to be gone back from: the same tap, or the year, folds it away.
//
// The year's chart (yearchart.js) can be changed where it stands: another figure,
// by the day, the week, the month or the quarter, against the year before.
//
// It follows the house rules: type is the graphic, nothing gets a box, one
// gold accent. The page is dark; the only light is the dunes behind the hero.

import { usd, usdShort, esc, icon, fontsReady } from './util.js';
import { logo } from './logos.js';   // each vendor's mark beside its name: remove this line and the `logo(` call below
import { YEARS, MONTHS, MONTHS_LONG, TYPES, TYPE_IDS, account } from './data.js';
import { chapters, chapterCards, tiltCards, typeLine, typeCard, caseItems } from './chapters.js';
import { savedGames, partyCard, partySpec } from './party.js';
import { CHAPTER_MARK, TYPE_MARK } from './marks.js';
import { Dunes } from './dunes.js';
import { YearChart, yearChartHtml, reach } from './yearchart.js';
import { fx } from './sound.js';

// Games played on this device: on a 3D stage they are a shelf of cased cards like the chapters (every game kept, 12
// at most: party.js); without one, the latest few stand on the page as cards and the rest come up when asked for.
const PARTY_ROW = 4;
// Where the lamp is over a card nobody is touching (the mint's own: mint.js).
const REST = { x: -0.3, y: 0.45 };
const CARD_W = 85.6 / 53.98;

// Motion, in the reel's own manner (story.js, "one chapter gives way to the next"): what is leaving goes first, a
// piece at a time; what arrives waits for it; whatever has to move, travels. Milliseconds.
const IO = 'cubic-bezier(.66, 0, .2, 1)', EASE = 'cubic-bezier(.16, .84, .24, 1)';
const OUT = 440, STEP = 42;          // a piece leaving, and the gap before the next one follows it
const HAND = 460, IN = 900, IN_STEP = 55;   // what arrives waits this long, then comes up a piece at a time
const SHIFT = 760;                   // the page making room, or closing up
const GONE = { opacity: 0, translate: '0 -10px', filter: 'blur(8px)' };
const COMING = { opacity: 0, translate: '0 14px', filter: 'blur(8px)' };
const HERE = { opacity: 1, translate: '0 0', filter: 'blur(0px)' };
const DAYS = 31, ROWS = 5;

// `rv`: it waits below the fold and comes up once, the first time it is scrolled to (Hub.watch).
const sec = (title, aside = '', attr = ' data-rv') =>
  `<h3 class="sec"${attr}><span>${title}</span>${aside ? `<i>${aside}</i>` : ''}</h3>`;

// The six types on their shelf, by what each one is (a case's label is short; the words under it say the rest).
const TYPE_TAG = { globetrotter: 'Cross-border', admachine: 'Ad spend', saas: 'Software', nightshift: 'After 10pm', rocket: 'Growth', operator: 'Automation' };
// …and who each of the others is for, in a line.
const TYPE_FOR = {
  globetrotter: 'For a business that pays its way round the world.',
  admachine: 'For a business that buys its growth by the click.',
  saas: 'For a business that runs on a shelf of software.',
  nightshift: 'For a business that does its best work after dark.',
  rocket: 'For a business on the steepest curve of the year.',
  operator: 'For a business that built the machine and lets it run.',
};

/** Who else was at a game, in a line, and where you came. */
function partyLine(g) {
  const s = partySpec(g), who = g.players.filter((p) => !p.you).map((p) => p.name);
  return `With ${who.length > 2 ? `${who.slice(0, 2).join(', ')} and ${who.length - 2} more` : who.join(' and ')}${s.right ? `. You came ${s.right}.` : '.'}`;
}

/**
 * The parties played on this device, newest first, as a shelf: each game a case, its label the day, how many you
 * called and where you placed among how many (the case's grade, where a chapter has its rank). Opening one lands on
 * that game's final (party.js), as its card always did.
 */
function partyShelf(games) {
  return {
    at: 0,
    items: games.map((g) => {
      const s = partySpec(g);
      return { id: g.id, kicker: `${s.n} · Party`, big: s.big, grade: s.right ? { v: s.right, pre: 'Placed', over: `${g.players.length} players` } : null };
    }),
    ids: games.map((g) => g.id),
    caps: games.map((g, i) => {
      const s = partySpec(g);
      return { k: `Party · ${s.n}`, big: `${s.big} called`, line: partyLine(g), label: `Open the party on ${s.n}` };
    }),
    cue: games.length > 1 ? 'It never stops turning. Tap a card to open that game.' : 'Tap the card to open that game.',
  };
}

/**
 * What the shelves hold: for each case, what its label says (cases.js) and the words under it while it is in the
 * middle. The chapters in their order; the games played, newest first (only if there are any); the types with this
 * business's own in the middle, the others either side.
 */
export function shelfData(Y, games = []) {
  const list = chapters(Y);
  const own = Y.type, others = TYPE_IDS.filter((id) => id !== own);
  const order = [...others.slice(0, 2), own, ...others.slice(2)];
  const standing = list.find((c) => c.id === 'standing');
  return {
    chapters: {
      at: 0,
      items: caseItems(list),
      ids: list.map((c) => c.id),
      caps: list.map((c, i) => ({
        k: c.kicker,
        big: c.big,
        line: c.line || '',
        label: `Watch ${c.kicker}`,
      })),
      cue: 'Swipe. Tap the card to watch it.',
    },
    types: {
      at: order.indexOf(own),
      items: order.map((id) => ({
        id, tag: id === own ? 'Your type' : TYPE_TAG[id], kicker: TYPES[id].name, big: TYPES[id].name,
        rank: id === own && standing ? (standing.rank ? standing.rank.text : standing.chip || null) : null,
        mark: TYPE_MARK[id],
        // Each case holds that type's own collector card (typecards.js), and its back says how the year measured up.
        holo: typeCard(Y, id),
      })),
      ids: order,
      caps: order.map((id) => ({
        k: id === own ? 'Your type' : TYPES[id].rule,
        big: TYPES[id].name,
        line: id === own ? typeLine(Y, own) : TYPE_FOR[id],
        label: id === own ? `Hold your card, ${TYPES[id].name}` : `Hold the ${TYPES[id].name} card`,
      })),
      // Held out (hub.js inspect): what it says while the card is in the hand, face up and turned over.
      held: order.map((id) => {
        const score = Math.round((Y.scores[id] || 0) * 100);
        return {
          k: id === own ? 'Your type' : TYPE_TAG[id],
          line: typeLine(Y, id),
          back: `Your year scored ${score}% of the bar: ${TYPES[id].rule.toLowerCase()}.`,
          go: id === own ? 'Watch your type' : `Watch as ${TYPES[id].name}`,
        };
      }),
      cue: 'It never stops turning. Tap a card to hold it.',
    },
    ...(games.length ? { parties: partyShelf(games) } : {}),
  };
}

/**
 * A type as a piece to post (share.js → chapterloop.js, drawn from the live stage): its collector card standing on
 * end and turning, the lens going in on its mosaic (the reel's type shot, types.js), its name, and what it says about
 * this year. Your own type with its rank; any other with how far your year got toward its bar.
 */
export function typePiece(Y, id) {
  // (a year that fell scores nothing toward Rocket's bar: never "-7% of the bar")
  const own = id === Y.type, T = TYPES[id], score = Math.max(0, Math.round(((Y.scores && Y.scores[id]) || 0) * 100));
  const standing = own ? chapters(Y).find((c) => c.id === 'standing') : null;
  return {
    id, kicker: own ? 'My Wrapped type' : `Wrapped type · ${TYPE_TAG[id]}`, big: T.name, unit: null,
    line: typeLine(Y, id), count: null,
    chip: own ? (standing && (standing.rank ? standing.rank.text : standing.chip)) || null : `${score}% of the bar`,
    shot: ['type', { type: id, holo: typeCard(Y, id) }],
    // The card stands taller than a chapter's subject: its picture gets a box that keeps all of it above the words.
    frames: { story: { pic: { x: 0, y: 20, w: 1080, h: 1100 } }, square: { pic: { x: -10, y: -40, w: 1100, h: 760 } } },
    what: `Share ${T.name}`,
    caption: own ? `My ${Y.year}, wrapped: ${T.name}. #Wrapped${Y.year}` : `${T.name}: my ${Y.year} scored ${score}% of its bar. #Wrapped${Y.year}`,
  };
}

/** A shelf: the box the stage stands in, the words for the case in the middle, and a slash for each case. */
function shelfHtml(key, label, d) {
  const c = d.caps[d.at];
  return `
    <div class="shelf" data-shelf="${key}" data-rv>
      <div class="shelf-art" tabindex="0" role="group" aria-roledescription="carousel" aria-label="${esc(label)}. Arrow keys turn it, Enter opens the card in the middle."></div>
      <div class="shelf-cap">
        <p class="shelf-k">${esc(c.k)}</p>
        <button class="shelf-big" data-act="shelf-open" data-shelf="${key}" aria-label="${esc(c.label)}"><span>${esc(c.big)}</span></button>
        <p class="shelf-line">${esc(c.line)}</p>
        <div class="shelf-foot">
          <div class="shelf-nav">
            ${d.caps.length > 1 ? `<nav class="shelf-ticks" aria-label="${esc(label)}">${d.caps.map((x, i) =>
              `<button data-act="shelf-to" data-shelf="${key}" data-k="${i}" class="${i === d.at ? 'on' : ''}" aria-label="${esc(x.k)}: ${esc(x.big)}"${i === d.at ? ' aria-current="true"' : ''}></button>`).join('')}</nav>` : ''}
            <p class="shelf-cue">${esc(d.cue)}</p>
          </div>
          ${d.held ? `
          <div class="shelf-acts" inert>
            <button class="shelf-act" data-act="shelf-flip" data-shelf="${key}"><span>Turn it over</span></button>
            <button class="shelf-act" data-act="shelf-go" data-shelf="${key}"><span></span></button>
            <button class="shelf-act shelf-x" data-act="shelf-close" data-shelf="${key}" aria-label="Put it back">${icon.close}</button>
          </div>` : ''}
        </div>
      </div>
    </div>`;
}

/** The year view. Pure: returns HTML, touches no DOM. */
export function yearBody(Y, space, parties = [], shelves = shelfData(Y)) {
  const list = chapters(Y);
  const own = Y.type;
  const others = TYPE_IDS.filter((id) => id !== own);
  // Each group is a part (`data-part`): the page's ask (lens.js) moves them about as one, and without it they are
  // simply the page in its own order.
  return `
    <section class="stage" data-part="hero">
      <div class="stage-art"><div class="hero-art"></div></div>
      <div class="shift" data-home="top">
        <div class="hero lay" data-act="play" role="button" tabindex="0" aria-label="Play the ${Y.year} Highlight Reel">
          <div class="hero-copy">
            <div class="ring-art" data-p style="--i:0" aria-hidden="true"></div>
            <span class="hero-k" data-p style="--i:1">${Y.own ? 'Highlight Reel · Your data' : 'Highlight Reel'}</span>
            <h2 data-p style="--i:2">Your ${Y.year}, <b>Wrapped.</b></h2>
            <span class="hero-play" data-p style="--i:3">${icon.play}<span>Play</span></span>
          </div>
        </div>
      </div>
    </section>

    ${Y.own ? '' : '<div class="part fr-part" data-part="friends" data-friends hidden></div>'}
    <div class="part" data-part="chapters">
    ${sec('Chapters', String(list.length))}
    ${shelfHtml('chapters', 'Chapters', shelves.chapters)}
    <div class="hub-cards flat-3d">${chapterCards(list, { holder: Y.own ? Y.holder : account.owner, year: Y.year })}</div>
    </div>
    <div class="part alb" data-part="shots" data-shots hidden></div>
    ${parties.length ? `<div class="part" data-part="parties">
    ${sec('Parties', String(parties.length))}
    ${shelves.parties ? shelfHtml('parties', 'Parties played', shelves.parties) : ''}
    <div class="hub-cards hub-parties flat-3d">
      <div class="cc-grid">${parties.slice(0, PARTY_ROW).map(partyCard).join('')}</div>
      ${parties.length > PARTY_ROW ? `<button class="more" data-act="parties-all"><span>All ${parties.length}</span></button>` : ''}
    </div></div>` : ''}

    <div class="part" data-part="months">
    ${sec('Month by month')}
    ${yearChartHtml(Y)}
    <div class="shift" data-home="chart" data-rv>
      <p class="caption lay" data-p>${MONTHS_LONG[Y.peakMonth]} ran hottest: ${usdShort(Y.spendM[Y.peakMonth])}.</p>
    </div>
    </div>

    <div class="part" data-part="types">
    ${sec('Your type', '1 of 6')}
    ${shelfHtml('types', 'The six types', shelves.types)}
    <div class="types flat-3d">
      <button class="type own" data-act="type" data-id="${own}" data-rv>
        <b>${esc(TYPES[own].name)}</b>
        <span>${esc(typeLine(Y, own))}</span>
      </button>
      ${others.map((id, i) => `<button class="type" data-act="type" data-id="${id}" data-rv style="--i:${i + 1}" aria-label="Preview ${esc(TYPES[id].name)}"><b>${esc(TYPES[id].name)}</b></button>`).join('')}
    </div>
    </div>

    <div class="part" data-part="actions">
    <div class="hub-actions">
      ${Y.own ? `
      <button class="cta gold" data-act="share" data-rv><span>Share your type</span></button>
      <button class="cta" data-act="space" data-rv style="--i:1" title="${esc(space.sub)}"><span>${esc(space.title)}</span></button>` : `
      <button class="cta" data-act="story" data-rv><span>Story</span></button>
      <button class="cta gold" data-act="party" data-rv style="--i:1"><span>Play Wrapped Party</span></button>
      <button class="cta" data-act="share" data-rv style="--i:2"><span>Share your type</span></button>
      <button class="cta" data-act="space" data-rv style="--i:3" title="${esc(space.sub)}"><span>${esc(space.title)}</span></button>`}
    </div>

    ${Y.own
    ? `<p class="fine" data-rv>Your own data, read in this browser and kept on this device only. ${esc(Y.year)}, ${esc(Y.span)}. Party, Story and Ask stay off while it is open: they would send it off this device.</p>`
    : `<p class="fine" data-rv>Demo data for ${esc(account.business)}. Calendar year ${Y.year}.</p>`}
    </div>`;
}

/**
 * One month, as it opens in place. Pure: returns HTML, touches no DOM. It is an empty form (Hub.write fills it in,
 * and fills it in again when another month is picked): the same lines and the same thirty-one days whatever the
 * month, so going from one month to the next is the words changing and the bars moving, not one page for another.
 */
export function monthPanel() {
  return `
    <div class="mo lay" role="region">
      <div class="mo-head">
        <span class="hero-k mo-k" data-p></span>
        <h2 class="month-fig" data-p></h2>
        <p class="delta" data-p></p>
      </div>
      <div class="mo-a">
        ${sec('Day by day', '', ' data-p')}
        <div class="chart days" role="img" data-p>${Array.from({ length: DAYS }, (_, d) => `<i style="--d:${d}"></i>`).join('')}</div>
        <p class="caption mo-cap" data-p></p>
      </div>
      <div class="mo-b">
        ${sec('Top merchants', '', ' data-p')}
        <div class="rows">${'<div class="row" data-p><span></span><b></b></div>'.repeat(ROWS)}</div>
      </div>
      <button class="more mo-close" data-act="fold" data-p><span>Close</span></button>
    </div>`;
}

export class Hub {
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    this.Y = null;
    this.menuOpen = false;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The two places a month opens, each its own: `month` is the one it shows (none: the year), `el` the box whose
    // contents change, `rest` what stands in it for the year, `panel` the month while it is on the page, `run` a
    // change of one for the other that is still under way.
    const home = (key) => ({ key, month: null, el: null, rest: null, panel: null, run: null, out: null, next: null });
    this.homes = { top: home('top'), chart: home('chart') };
    this.chart = new YearChart(this);   // the year's chart, and what it shows (kept from one drawing of the page to the next)
    this.counts = new Map();         // figures on their way to a value

    root.innerHTML = `
      <div class="hub-scroll">
        <div class="hub-inner">
          <header class="hub-nav">
            <button class="orb gold" data-act="share" aria-label="Share your type">${icon.share}</button>
          </header>
          <div class="hub-title">
            <h1>Wrapped</h1>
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
        <div class="dock-bar">
          <button class="dock-main" data-act="ask" aria-label="Play Highlight Reel">
            <span class="dock-text"><b>Highlight Reel</b><span></span></span>
          </button>
          <button class="dock-btn" data-act="play" aria-label="Play">${icon.play}</button>
          <button class="dock-btn" data-act="share" aria-label="Share your type">${icon.share}</button>
        </div>
      </div>`;

    this.scroll = root.querySelector('.hub-scroll');
    this.dockBar = root.querySelector('.dock-bar');
    this.dk = { y: null, v: 0, s: 0, sv: 0, over: false, live: false, put: '' };
    this.dockBar.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.dk.over = true; }, { passive: true });
    this.dockBar.addEventListener('pointerleave', () => { this.dk.over = false; }, { passive: true });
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
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.hero[data-act]')) { e.preventDefault(); e.target.click(); }
      if (e.key === 'Escape') {
        if (this.menuOpen) { this.toggleMenu(false); return; }
        const held = this.shelf && Object.keys(this.shelf).find((k) => this.shelf[k].inspect != null);
        if (held) {
          const art = this.body.querySelector(`.shelf[data-shelf="${held}"] .shelf-art`);
          if (!(this.ring && art && this.ring.close(art))) this.uninspect(held);
          return;
        }
        // Out of the month the keys are in, or else whichever is open.
        const at = e.target.closest ? e.target.closest('[data-home]') : null;
        const H = (at && this.homes[at.dataset.home].month !== null && this.homes[at.dataset.home])
          || Object.values(this.homes).find((h) => h.month !== null);
        if (H) this.pick(H.key, null);
      }
    });
  }

  onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) { this.toggleMenu(false); return; }
    const a = b.dataset.act;
    if (a !== 'year-menu') this.toggleMenu(false);
    if (a === 'play') this.cb.onPlay();
    else if (a === 'ask') { if (this.cb.onAsk) this.cb.onAsk(); else this.cb.onPlay(); }
    else if (a === 'chapter') this.cb.onChapter(b.dataset.id, b);
    else if (a === 'type') this.cb.onType(b.dataset.id);
    else if (a === 'share') this.cb.onShare(this.sharePiece());
    else if (a === 'intro') this.cb.onIntro();
    else if (a === 'space') this.cb.onSpace();
    else if (a === 'party') this.cb.onParty && this.cb.onParty();
    else if (a === 'replay') { this.keepPlace(); this.cb.onReplay && this.cb.onReplay(b.dataset.id, b); }
    else if (a === 'parties-all') this.allParties(b);
    else if (a === 'story') this.cb.onStory && this.cb.onStory();
    else if (a === 'year-menu') this.toggleMenu(!this.menuOpen);
    else if (a === 'year-set') this.cb.onYear(Number(b.dataset.y));
    else if (a === 'own') this.cb.onOwn && this.cb.onOwn(b.dataset.id);
    else if (a === 'month') this.pick(b.closest('.months') ? 'top' : 'chart', Number(b.dataset.m));
    else if (a === 'year') this.pick('top', null);
    else if (a === 'fold') { const at = b.closest('[data-home]'); if (at) this.pick(at.dataset.home, null); }
    else if (a === 'shelf-open') this.openShelf(b.dataset.shelf);
    else if (a === 'shelf-to') this.turnShelf(b.dataset.shelf, Number(b.dataset.k));
    else if (a === 'shelf-flip' || a === 'shelf-close') {
      const art = this.body.querySelector(`.shelf[data-shelf="${b.dataset.shelf}"] .shelf-art`);
      if (this.ring && art && (a === 'shelf-flip' ? this.ring.flip(art) : this.ring.close(art))) return;
      if (a === 'shelf-close') this.uninspect(b.dataset.shelf);
    } else if (a === 'shelf-go') {
      const d = this.shelf && this.shelf[b.dataset.shelf];
      if (d && d.inspect != null) this.goShelf(b.dataset.shelf, d.inspect, true);
    }
  }

  // ------------------------------------------------------------ the shelves (hubring.js draws them)

  /** The shelves on the page now, for the stage to stand in. */
  shelves() {
    if (!this.Y || !this.shelf) return [];
    return ['chapters', 'parties', 'types'].map((key) => {
      const el = this.body.querySelector(`.shelf[data-shelf="${key}"] .shelf-art`), d = this.shelf[key];
      if (!el || !d) return null;
      return {
        el, year: this.Y.year, items: d.items, at: d.at, hold: !!d.held,
        onCentre: (k) => this.capShelf(key, k),
        onOpen: (k) => (d.held ? this.inspect(key, k) : this.goShelf(key, k)),
        onClose: () => this.uninspect(key),
        onFlip: (side) => this.flipped(key, side),
      };
    }).filter(Boolean);
  }

  /**
   * What the share button shares: whatever is in front of them. The shelf taking up most of the screen shares the
   * case in its middle (or the card in the hand): that chapter, that game, that type. Over the hero, the months or
   * anything else, the year. Returns { kind, id } or null (the year).
   */
  sharePiece() {
    if (!this.Y || !this.shelf || document.body.classList.contains('no-3d')) return null;
    const vh = innerHeight;
    let best = null, most = 0;
    const seen = (el) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top)); };
    const hero = this.body.querySelector('.hero');
    if (hero) most = seen(hero);
    for (const key of ['chapters', 'parties', 'types']) {
      const el = this.body.querySelector(`.shelf[data-shelf="${key}"]`), d = this.shelf[key];
      if (!el || !d) continue;
      const v = seen(el);
      if (v > most) { most = v; best = key; }
    }
    // A shelf only counts once most of it is on screen: one just coming up from the bottom is not "this".
    const el = best && this.body.querySelector(`.shelf[data-shelf="${best}"]`);
    if (!el || most < Math.min(el.getBoundingClientRect().height, vh) * 0.5) return null;
    const d = this.shelf[best], k = d.inspect ?? d.now ?? d.at, id = d.ids[k];
    return id ? { kind: best === 'chapters' ? 'chapter' : best === 'parties' ? 'party' : 'type', id } : null;
  }

  /** The case in the middle of a shelf has changed: its words come up under it, and its slash lights. */
  capShelf(key, k) {
    const d = this.shelf && this.shelf[key], box = this.body.querySelector(`.shelf[data-shelf="${key}"]`);
    if (!d || !box || !d.caps[k]) return;
    // One case along: a detent, higher the further along the shelf it is.
    if (d.now != null && d.now !== k) fx('tick', { p: d.caps.length > 1 ? k / (d.caps.length - 1) : 0.5 });
    d.now = k;
    const c = d.caps[k];
    if (d.inspect != null) return;                 // a card is in the hand: its words stand until it is put back
    let beat = 0;
    const put = (n, text) => {
      if (!n || n.dataset.now === text) return;
      const first = n.dataset.now == null;
      n.dataset.now = text;
      if (first) n.textContent = text; else this.swapText(n, text, 45 * beat++);
    };
    put(box.querySelector('.shelf-k'), c.k);
    put(box.querySelector('.shelf-big span'), c.big);
    put(box.querySelector('.shelf-line'), c.line);
    box.querySelector('.shelf-big').setAttribute('aria-label', c.label);
    box.querySelectorAll('.shelf-ticks button').forEach((t, i) => {
      t.classList.toggle('on', i === k);
      if (i === k) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
    });
  }

  /** Words giving way to others: the old ones lift and blur away, the new ones come up after them (story.js swap). */
  swapText(n, text, delay = 0) {
    if (this.reduced || !n.animate) { n.textContent = text; return; }
    n._next = text;
    if (n._out) return;
    n._out = n.animate(
      [{ opacity: 1, transform: 'none', filter: 'none' }, { opacity: 0, transform: 'translate3d(0,-6px,0)', filter: 'blur(5px)' }],
      { duration: 280, delay, easing: IO, fill: 'both' });
    n._out.onfinish = () => {
      const out = n._out;
      if (!out) return;
      n.textContent = n._next;
      n._out = null;
      n.animate(
        [{ opacity: 0, transform: 'translate3d(0,9px,0)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'none' }],
        { duration: 620, easing: EASE, fill: 'forwards' });
      out.cancel();
    };
  }

  /**
   * A type's card is in the hand (the case has come out of the arc and stays): the words under it become that
   * card's, what it says about this year, and what can be done with it (turn it over, watch the reel as that type,
   * put it back). The slashes and the cue step aside for those.
   */
  inspect(key, k) {
    const d = this.shelf && this.shelf[key], box = this.body.querySelector(`.shelf[data-shelf="${key}"]`);
    if (!d || !d.held || !box) return;
    d.inspect = k; d.side = 0;
    fx('pick');
    const h = d.held[k];
    box.classList.add('inspect');
    const acts = box.querySelector('.shelf-acts'), nav = box.querySelector('.shelf-nav');
    if (acts) acts.inert = false;
    if (nav) nav.inert = true;
    const go = box.querySelector('[data-act="shelf-go"] span');
    if (go) go.textContent = h.go;
    const flip = box.querySelector('[data-act="shelf-flip"] span');
    if (flip && flip.dataset.now !== 'Turn it over') { flip.dataset.now = 'Turn it over'; flip.textContent = 'Turn it over'; }
    this.swapText(box.querySelector('.shelf-k'), h.k);
    this.swapText(box.querySelector('.shelf-line'), h.line, 45);
    box.querySelector('.shelf-k').dataset.now = h.k;
    box.querySelector('.shelf-line').dataset.now = h.line;
  }

  /** …and is back in the arc: the words go back to the shelf's. */
  uninspect(key) {
    const d = this.shelf && this.shelf[key], box = this.body.querySelector(`.shelf[data-shelf="${key}"]`);
    if (!d || d.inspect == null || !box) return;
    d.inspect = null;
    fx('back');
    box.classList.remove('inspect');
    const acts = box.querySelector('.shelf-acts'), nav = box.querySelector('.shelf-nav');
    if (acts) acts.inert = true;
    if (nav) nav.inert = false;
    const c = d.caps[d.now ?? d.at];
    if (!c) return;
    for (const [sel, text, delay] of [['.shelf-k', c.k, 0], ['.shelf-line', c.line, 45]]) {
      const n = box.querySelector(sel);
      if (n && n.dataset.now !== text) { n.dataset.now = text; this.swapText(n, text, delay); }
    }
  }

  /** The card in the hand has turned over (1) or back (0): the line under it says what that side says. */
  flipped(key, side) {
    const d = this.shelf && this.shelf[key], box = this.body.querySelector(`.shelf[data-shelf="${key}"]`);
    if (!d || d.inspect == null || !box) return;
    if (d.side !== side) fx('flip');
    d.side = side;
    const h = d.held[d.inspect], line = side ? h.back : h.line, n = box.querySelector('.shelf-line');
    if (n && n.dataset.now !== line) { n.dataset.now = line; this.swapText(n, line); }
    const f = box.querySelector('[data-act="shelf-flip"] span'), t = side ? 'Turn it back' : 'Turn it over';
    if (f && f.dataset.now !== t) { f.dataset.now = t; this.swapText(f, t, 60); }
  }

  /** The words under a shelf are its middle case too: they open it (the case comes forward first, where it can). */
  openShelf(key) {
    const d = this.shelf && this.shelf[key];
    if (!d) return;
    const art = this.body.querySelector(`.shelf[data-shelf="${key}"] .shelf-art`);
    if (d.inspect != null) { if (this.ring && art) this.ring.flip(art); return; }   // a card in the hand: its name turns it
    if (this.ring && art && this.ring.open(art)) return;             // it will say so when it has (goShelf)
    this.goShelf(key, d.now ?? d.at, true);
  }

  /** A slash under a shelf: that case to the middle. */
  turnShelf(key, k) {
    const art = this.body.querySelector(`.shelf[data-shelf="${key}"] .shelf-art`);
    if (this.ring && art && !document.body.classList.contains('no-3d')) this.ring.turn(art, k);
    else this.capShelf(key, k);
  }

  /** A case has been opened: once it has come forward, into what it is (the chapter, that game's final, or the reel told as that type). */
  goShelf(key, k, now = false) {
    const d = this.shelf && this.shelf[key], id = d && d.ids[k];
    if (!id || this.opening) return;
    this.opening = id;
    const go = () => {
      if (this.opening !== id) return;
      this.opening = null;
      if (key === 'chapters') this.cb.onChapter(id, null);
      else if (key === 'parties') { this.keepPlace(); this.cb.onReplay && this.cb.onReplay(id, null); }
      else this.cb.onType(id);
    };
    if (now || this.reduced) go(); else setTimeout(go, 820);
  }

  /**
   * A game opened from the page is a visit: Done on its final comes back to the page where it was (the parties in
   * sight), not to the top. Kept once, for the next time this year's page is drawn.
   */
  keepPlace() {
    this.back = this.Y ? { year: this.Y.year, top: this.scroll.scrollTop } : null;
  }

  /** The year picker comes down, and goes back up: it is never simply there or not. */
  toggleMenu(open) {
    if (open === this.menuOpen) return;
    this.menuOpen = open;
    fx(open ? 'open' : 'close');
    this.pill.setAttribute('aria-expanded', String(open));
    const m = this.menu;
    if (m._out) { m._out.onfinish = null; m._out.cancel(); m._out = null; }
    if (open) { m.hidden = false; return; }                    // its own keyframes bring it down (hub.css)
    if (this.reduced || !m.animate) { m.hidden = true; return; }
    const out = m._out = m.animate({ opacity: 0, translate: '0 -6px', filter: 'blur(5px)' }, { duration: 260, easing: IO, fill: 'forwards' });
    out.onfinish = () => { if (m._out !== out) return; m.hidden = true; m._out = null; out.cancel(); };
  }

  /** The month under the row of months (null: the year). Kept for anything that still asks by this name. */
  setMonth(m) { this.pick('top', m); }

  // ------------------------------------------------------------ a month, in place

  /**
   * A month was picked at one of the two places (`m` null: fold it away). The month already open there, picked
   * again, folds away too. Everything happens where it was picked: the box's contents change and the page makes
   * room or closes up; nothing is redrawn and the page is not sent anywhere. The page is never scrolled for it,
   * opening or closing: what was under the finger stays under the finger, and the month opens right there.
   */
  pick(key, m) {
    const H = this.homes[key];
    if (!H || !H.el || !this.Y) return;
    this.body.classList.remove('fresh');
    if (m !== null && m === H.month) m = null;
    if (m === H.month) return;
    const was = H.month;
    H.month = m;
    fx(m === null ? 'back' : 'pick');
    this.mark(key);
    const live = !this.reduced && !!H.el.animate;
    if (!live) {
      const had = H.panel && H.panel.contains(document.activeElement);
      if (m === null) { if (H.panel) H.panel.remove(); H.panel = null; H.el.appendChild(H.rest); } else this.place(H, m);
      if (had && m === null) this.focusBack(H, was);
      return;
    }
    if (m === null) {
      const had = H.panel && H.panel.contains(document.activeElement);
      if (H.run) this.turn(H);                                  // it was still arriving: it goes back the way it came
      else this.hand(H, H.panel, H.rest);
      if (had) this.focusBack(H, was);
    } else if (was === null) {
      if (H.run) {                                              // still folding away: it comes back, as the month now asked for
        this.turn(H);
        if (H.panel && H.panel._m !== m) this.rewrite(H, this.Y.month(m));
      } else {
        H.panel = this.panel(this.Y.month(m), true);
        this.hand(H, H.rest, H.panel);
      }
    } else this.rewrite(H, this.Y.month(m));
  }

  /** Which month each place shows: the row of months, and the year's chart. */
  mark(moved = null) {
    const top = this.homes.top.month, ch = this.homes.chart.month;
    let on = null;
    for (const b of this.monthsEl.children) {
      const is = b.dataset.act === 'year' ? top === null : Number(b.dataset.m) === top;
      b.classList.toggle('on', is);
      b.setAttribute('aria-pressed', String(is));
      if (is) on = b;
    }
    // The row scrolls on a phone: the month picked is kept clear of its edges, and no further (the year stays in reach).
    if (on && moved === 'top') {
      const row = this.monthsEl, l = on.offsetLeft - row.scrollLeft, r = l + on.offsetWidth;
      let to = null;
      if (r > row.clientWidth - 64) to = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
      else if (l < 22) to = on.offsetLeft - 22;
      if (to !== null) row.scrollTo({ left: Math.max(0, to), behavior: this.reduced ? 'auto' : 'smooth' });
    }
    this.chart.opened(ch, moved !== null);
  }

  /** A month's panel, filled in. `live`: it is about to arrive (its figure counts up and its days grow as it does). */
  panel(M, live) {
    const t = document.createElement('template');
    t.innerHTML = monthPanel().trim();
    const P = t.content.firstElementChild;
    P._ = {
      k: P.querySelector('.mo-k'), fig: P.querySelector('.month-fig'), delta: P.querySelector('.delta'),
      days: [...P.querySelectorAll('.days i')], chart: P.querySelector('.days'), cap: P.querySelector('.mo-cap'),
      rows: [...P.querySelectorAll('.row')],
    };
    P._.words = [P._.k, P._.delta, P._.cap, ...P._.rows];
    this.write(P, M);
    this.bars(P, M);
    if (live) {
      P.classList.add('grow');
      P._.fig.textContent = usd(0);
      P._.fig._v = 0;
      this.count(P._.fig, M.spend, { delay: (HAND + IN_STEP) / 1000, dur: 1.15 });
    } else { P._.fig.textContent = usd(M.spend); P._.fig._v = M.spend; }
    return P;
  }

  /** The words of a month: its name, how it moved, its biggest day, where the money went. */
  write(P, M) {
    const Y = this.Y, _ = P._;
    P._m = M.index;
    P.setAttribute('aria-label', `${M.name} ${Y.year}: ${usd(M.spend)}`);
    _.k.textContent = `${M.name} ${Y.year}`;
    _.delta.textContent = M.delta === null ? '' : `${M.delta >= 0 ? 'Up' : 'Down'} ${Math.abs(M.delta * 100).toFixed(0)}% on ${MONTHS_LONG[(M.index + 11) % 12]}`;
    _.chart.setAttribute('aria-label', `Daily spend in ${M.name}`);
    _.cap.textContent = M.spend > 0
      ? `Biggest day: ${M.biggestDay.label}, ${usdShort(M.biggestDay.amount)}.${M.isPeak ? ' Your biggest month of the year.' : ''}`
      : 'Nothing paid this month.';
    _.rows.forEach((row, i) => {
      const m = M.merchants[i];
      row.hidden = !m;
      row.firstElementChild.innerHTML = m ? `${logo(m)}${esc(m.short || m.name)}` : '';
      row.lastElementChild.textContent = m ? usdShort(m.amount) : '';
    });
  }

  /**
   * Its days. All thirty-one stand there always: a shorter month closes the last ones up, a longer one opens them. A
   * day far over all the rest runs off the top, as on the year's chart, so it does not flatten the month.
   */
  bars(P, M) {
    const top = Math.max(1, reach(M.daily, M.daily.length));
    P._.days.forEach((el, d) => {
      const has = d < M.daily.length;
      el.classList.toggle('off', !has);
      el.classList.toggle('pk', has && d + 1 === M.biggestDay.day);
      el.classList.toggle('over', has && M.daily[d] > top);
      el.style.setProperty('--h', has ? Math.min(1, M.daily[d] / top).toFixed(3) : '0');
    });
  }

  /** Put a month in a place with nothing moving (the page was redrawn under it, or motion is reduced). */
  place(H, m) {
    const M = this.Y.month(m);
    if (H.panel && H.panel.isConnected) { this.write(H.panel, M); this.bars(H.panel, M); this.counts.delete(H.panel._.fig); H.panel._.fig.textContent = usd(M.spend); H.panel._.fig._v = M.spend; return; }
    H.rest.remove();
    H.panel = this.panel(M, false);
    H.el.appendChild(H.panel);
    H.month = m;
  }

  /** The pieces of a layer, in reading order: they leave and arrive one after another. */
  pieces(layer) { return layer.hasAttribute('data-p') ? [layer] : [...layer.querySelectorAll('[data-p]')].filter((n) => !n.hidden); }

  /**
   * One thing in a box gives way to another. What is leaving is pinned where it stands and goes, a piece at a
   * time; what arrives is already in the flow underneath, unseen until its turn; and the box's height travels from
   * the one to the other, so everything below it on the page glides instead of jumping. While that lasts the box
   * cuts along its lower edge (hub.css: .shifting), so nothing on its way out can lie over what comes after it.
   */
  hand(H, from, to) {
    const box = H.el, h0 = box.offsetHeight;
    from.classList.add('pinned');
    to.classList.remove('pinned');
    box.appendChild(to);
    const h1 = box.offsetHeight, anims = [], going = this.pieces(from);
    // What arrives waits until the last of what is leaving has all but gone (the more there is to leave, the longer).
    const wait = Math.max(HAND, OUT + Math.min(going.length - 1, 4) * STEP - 60);
    going.forEach((n, k) => anims.push(n.animate(GONE, { duration: OUT, delay: Math.min(k, 4) * STEP, easing: IO, fill: 'forwards' })));
    this.pieces(to).forEach((n, k) => anims.push(n.animate([COMING, HERE], { duration: IN, delay: wait + Math.min(k, 9) * IN_STEP, easing: EASE, fill: 'backwards' })));
    const grow = h0 !== h1 ? box.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { duration: SHIFT, delay: 60, easing: IO, fill: 'backwards' }) : null;
    if (grow) anims.push(grow);
    box.classList.add('shifting');
    const run = H.run = { from, to, anims, grow, dir: 1, pos: 0, at: performance.now(), h0, h1 };
    const check = () => { if (H.run === run && anims.every((a) => a.playState === 'finished')) this.land(H); };
    anims.forEach((a) => { a.onfinish = check; });
  }

  /**
   * Changed their mind half-way: the same change runs backwards from wherever it had got to (every piece back
   * along its own path, at the moment it would have been there), and can be turned again.
   */
  turn(H) {
    const run = H.run, now = performance.now();
    const len = Math.max(...run.anims.map((a) => a.effect.getComputedTiming().endTime));
    run.pos = Math.min(len, Math.max(0, run.pos + run.dir * (now - run.at)));
    run.at = now;
    run.dir = -run.dir;
    for (const a of run.anims) { a.currentTime = run.pos; a.playbackRate = run.dir; }
  }

  /** The month's words changed while its panel was on the move: the box now travels to, or from, its new height. */
  fit(H) {
    const run = H.run, P = H.panel;
    if (!run || !run.grow || !P) return;
    const h = P.offsetHeight;
    if (run.to === P) run.h1 = h; else run.h0 = h;
    run.grow.effect.setKeyframes([{ height: `${run.h0}px` }, { height: `${run.h1}px` }]);
  }

  /** The change is over: what left is taken off the page, and nothing is held any more. */
  land(H) {
    const run = H.run;
    if (!run) return;
    H.run = null;
    const gone = run.dir > 0 ? run.from : run.to, stays = run.dir > 0 ? run.to : run.from;
    gone.remove();
    gone.classList.remove('pinned');
    stays.classList.remove('pinned');
    if (!stays.isConnected) H.el.appendChild(stays);
    run.anims.forEach((a) => { a.onfinish = null; a.cancel(); });
    H.el.classList.remove('shifting');
    if (gone === H.panel) H.panel = null;
  }

  /** Whatever is under way at a place ends now, where it was going. */
  settle(H) {
    if (H.out) { H.out.forEach((a) => { a.onfinish = null; a.cancel(); }); H.out = null; if (H.panel && H.next) this.write(H.panel, H.next); }
    H.next = null;
    this.land(H);
  }

  /**
   * Another month in the panel that is already open: the figure counts across and the bars move (they travel),
   * the words go and come back as the new month's (they are swapped). If the words are already on their way out,
   * they simply come back as whichever month was asked for last.
   */
  rewrite(H, M) {
    const P = H.panel, box = H.el;
    if (!P) return;
    P.classList.remove('grow');
    H.next = M;
    P._m = M.index;
    this.count(P._.fig, M.spend, { dur: 0.85 });
    this.bars(P, M);
    if (H.out) return;
    // Nothing of it can be read yet (it has only just begun to arrive): the words are simply the new month's.
    if (H.run && Number(getComputedStyle(P._.k).opacity) < 0.05) { this.write(P, M); this.fit(H); return; }
    const words = P._.words.filter((n) => !n.hidden);
    const outs = H.out = words.map((n) => n.animate({ opacity: 0, translate: '0 -6px', filter: 'blur(5px)' }, { duration: 280, easing: IO, fill: 'forwards' }));
    outs[outs.length - 1].onfinish = () => {
      if (H.out !== outs) return;
      H.out = null;
      const h0 = box.offsetHeight;
      this.write(P, H.next);
      const h1 = box.offsetHeight;
      // To wherever each word stands by then (it may itself still be arriving): one keyframe, the rest is its own.
      P._.words.forEach((n, k) => n.animate([{ opacity: 0, translate: '0 9px', filter: 'blur(6px)', offset: 0 }], { duration: 620, delay: Math.min(k, 4) * 30, easing: EASE, fill: 'backwards' }));
      outs.forEach((a) => a.cancel());
      if (H.run) this.fit(H);
      else if (h0 !== h1) box.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { duration: 520, easing: IO });
    };
  }

  /** A figure counts to a value from wherever it stands. Seconds. */
  count(el, to, { delay = 0, dur = 0.9 } = {}) {
    const was = this.counts.get(el);
    if (was && was.t < 0) delay = Math.max(delay, -was.t);      // it had not begun: it still waits its turn
    this.counts.set(el, { from: el._v || 0, to, t: -delay, dur });
  }

  countTick(dt) {
    for (const [el, c] of this.counts) {
      if (!el.isConnected) { this.counts.delete(el); continue; }
      c.t += dt;
      if (c.t <= 0) continue;
      const k = Math.min(1, c.t / c.dur), e = 1 - Math.pow(1 - k, 4);
      el._v = k >= 1 ? c.to : c.from + (c.to - c.from) * e;
      el.textContent = usd(Math.round(el._v));
      if (k >= 1) this.counts.delete(el);
    }
  }

  /** The keys were on something that has just left the page: they go to what opened it. */
  focusBack(H, m) {
    if (H.key === 'chart') { this.chart.focus(m); return; }
    const b = this.monthsEl.querySelector(`[data-m="${m}"]`);
    if (b) b.focus({ preventScroll: true });
  }

  /** Words that change where they stand: the old go, the new come (the reel's own swap). */
  swap(n, text) {
    if (!n || n.textContent === String(text) && !n._out) return;
    if (this.reduced || !n.animate) { n.textContent = text; return; }
    n._next = String(text);
    if (n._out) return;
    const out = n._out = n.animate({ opacity: 0, translate: '0 -6px', filter: 'blur(5px)' }, { duration: 280, easing: IO, fill: 'forwards' });
    out.onfinish = () => {
      if (n._out !== out) return;
      n.textContent = n._next;
      n._out = null;
      n.animate([{ opacity: 0, translate: '0 9px', filter: 'blur(6px)', offset: 0 }], { duration: 620, easing: EASE });
      out.cancel();
    };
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
    fx('go');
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

  /**
   * Show a year. Coming to the page it is drawn afresh, from the top. Changing year while on the page, the year
   * that is there leaves first and the new one comes up in its place: the page is not cut from one to the other.
   */
  show(Y, month = null) {
    this.root.classList.remove('leaving');
    // (Another year, or the same year from someone's own file: a different year all the same.)
    const live = this.Y && this.Y !== Y && this.root.classList.contains('on') && !this.reduced && !!this.body.animate;
    this.Y = Y;
    if (!live) {
      if (this.yearOut) { this.yearOut.onfinish = null; this.yearOut.cancel(); this.yearOut = null; }
      this.homes.top.month = month;
      this.homes.chart.month = null;
      this.chrome();
      this.fill(false);
      const back = this.back && this.back.year === Y.year && month === null ? this.back.top : 0;
      this.back = null;
      this.scroll.scrollTop = back;
      this.root.classList.toggle('scrolled', back > 60);
      return;
    }
    // The year's name changes where it stands, in the three places it is written.
    this.swap(this.pill.querySelector('span'), Y.year);
    this.swap(this.monthsEl.querySelector('[data-act="year"]'), Y.year);
    this.swap(this.root.querySelector('.dock-text span'), Y.year);
    if (this.yearOut) return;                                  // already leaving: it comes back as the latest year asked for
    const out = this.yearOut = this.body.animate({ opacity: 0, translate: '0 -10px' }, { duration: 380, easing: IO, fill: 'forwards' });
    out.onfinish = () => {
      if (this.yearOut !== out) return;
      this.yearOut = null;
      this.homes.top.month = this.homes.chart.month = null;
      this.monthRow();
      this.fill(false);
      this.scroll.scrollTop = 0;
      this.root.classList.remove('scrolled');
      this.body.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 900, easing: EASE });
      out.cancel();
    };
  }

  /** The year's name, the row of months and the dock: what stands around the page. */
  chrome() {
    const Y = this.Y;
    for (const n of [this.pill.querySelector('span'), this.root.querySelector('.dock-text span')]) { n._next = String(Y.year); n.textContent = Y.year; }
    this.monthsEl.innerHTML = `<button data-act="year" class="on" aria-pressed="true">${Y.year}</button>` + this.monthButtons();
  }

  /** The months in the row: all twelve, or (someone's own file) only those with something in them. */
  monthsOf(Y = this.Y) { return Y.spendM.map((_, m) => m).filter((m) => !Y.own || Y.spendM[m] > 0); }
  monthButtons() {
    return this.monthsOf().map((m) => `<button data-act="month" data-m="${m}" aria-pressed="false" aria-label="${MONTHS_LONG[m]}">${MONTHS[m]}</button>`).join('');
  }

  /** The row of months after the year has changed under it: rewritten only when it has other months in it. */
  monthRow() {
    const have = [...this.monthsEl.querySelectorAll('[data-act="month"]')].map((b) => b.dataset.m).join();
    if (have === this.monthsOf().join()) return;
    this.monthsEl.querySelectorAll('[data-act="month"]').forEach((b) => b.remove());
    this.monthsEl.insertAdjacentHTML('beforeend', this.monthButtons());
  }

  /**
   * Draw the page. `still`: it is being redrawn under someone who is already looking at it (something outside
   * changed), so nothing makes an entrance again and any month that was open is simply open.
   */
  fill(still = false) {
    const Y = this.Y;
    for (const H of Object.values(this.homes)) {               // whatever was moving belongs to the page being replaced
      if (H.run) { H.run.anims.forEach((a) => { a.onfinish = null; a.cancel(); }); H.run = null; }
      if (H.out) { H.out.forEach((a) => { a.onfinish = null; a.cancel(); }); H.out = null; }
      H.next = null;
    }
    this.counts.clear();
    // (Before the new page is written: drawn while the old one's reveals were still armed, its parts would start hidden.)
    if (this.rv) { this.rv.disconnect(); this.rv = null; }
    this.body.classList.remove('rv-on');
    // The demo's years, then someone's own data (main.js says what to offer: "Use your own data", or the year they
    // brought, "Back to the demo" and "Forget my data").
    const mine = this.cb.ownMenu ? this.cb.ownMenu() : [];
    this.menu.innerHTML = [
      ...(Y.own ? [] : YEARS.map((y) => ({ y, on: y === Y.year }))),
      ...mine,
    ].map((o, i) => o.y != null
      ? `<button role="option" data-act="year-set" data-y="${o.y}" style="--i:${i}" aria-selected="${o.on}">${o.y}${o.on ? `<i>${icon.check}</i>` : ''}</button>`
      : `<button role="option" data-act="own" data-id="${esc(o.id)}" class="own-opt${o.sep ? ' sep' : ''}" style="--i:${i}" aria-selected="${!!o.on}">${esc(o.label)}${o.on ? `<i>${icon.check}</i>` : ''}</button>`).join('');

    this.body.classList.toggle('still', still);
    this.body.classList.toggle('fresh', !still);
    const games = Y.own ? [] : savedGames();                   // (someone's own year has no parties: Party is off for it)
    this.shelf = shelfData(Y, games);
    this.opening = null;
    this.body.innerHTML = yearBody(Y, this.cb.space(), games, this.shelf);   // games played on this device sit with the chapters
    const art = this.body.querySelector('.hero-art');
    if (art) {
      art.appendChild(this.heroCanvas);
      if (this.io) { this.io.disconnect(); this.io.observe(art); }
      this.heroDunes.resize();
    }
    // The wreath (hubring.js) stands in the hero's head: tell whoever holds the stage where that is now.
    if (this.cb.ring) this.cb.ring(this.body.querySelector('.ring-art'));
    // The photos and loops made with the camera, and in a party everyone's (album.js, through main.js).
    if (this.cb.shots) this.cb.shots(this.body.querySelector('[data-shots]'));
    // Friends: everyone you have been at a party with, a row of their cards (met.js, through main.js).
    if (this.cb.friends) this.cb.friends(this.body.querySelector('[data-friends]'));
    for (const H of Object.values(this.homes)) {
      const m = H.month;
      H.el = this.body.querySelector(`[data-home="${H.key}"]`);
      H.rest = H.el.firstElementChild;
      H.panel = null;
      H.month = null;
      if (m !== null) this.place(H, m);
    }
    this.chart.mount(this.body.querySelector('[data-part="months"]'), this.homes.chart.rest, still);
    this.mark();
    this.watch();
    this.dress();
    if (this.cb.onFill) this.cb.onFill(still);
  }

  /**
   * What is further down the page comes up once, the first time it is scrolled to. Nothing is hidden until the
   * browser has said what is in sight (and nothing at all if it cannot say, or motion is reduced), so the page can
   * never be left with a part of it waiting for a signal that does not come.
   */
  watch() {
    if (this.rv) { this.rv.disconnect(); this.rv = null; }
    this.body.classList.remove('rv-on');
    if (this.reduced || !('IntersectionObserver' in window)) return;
    let first = true;
    const waiting = new Set(this.body.querySelectorAll('[data-rv]'));
    const up = (el, was) => { el.classList.add('in'); if (was) el.classList.add('was'); waiting.delete(el); rv.unobserve(el); };
    const rv = this.rv = new IntersectionObserver((es) => {
      for (const e of es) {
        const past = e.rootBounds && e.boundingClientRect.top < e.rootBounds.bottom;   // in sight, or already scrolled by
        if (e.isIntersecting || past) up(e.target, first);     // (there when the page was drawn: no entrance)
      }
      // Passed in one bound (a jump to the end of the page): it was never seen arriving and need not arrive now.
      if (!first && waiting.size) { const top = this.scroll.getBoundingClientRect().top; for (const el of [...waiting]) if (el.getBoundingClientRect().bottom < top) up(el, true); }
      if (first) { first = false; this.body.classList.add('rv-on'); }
    }, { root: this.scroll, rootMargin: '0px 0px -7% 0px', threshold: 0.01 });
    waiting.forEach((el) => rv.observe(el));
  }

  // ------------------------------------------------------------ the cards, in metal

  /** Start the mint (once; the loader waits on it a little, main.js). Resolves when it is ready, or has failed. */
  loadMint() {
    if (this.minting) return this.minting;
    this.minting = import('./mint.js').then(({ Mint }) => {
      this.mint = new Mint();
      this.mint.onRestore = () => this.restrike();
      return Promise.all([this.mint.ready, fontsReady()]);
    }).then(() => {
      this.mintOk = true;
      this.restrike();
    }).catch(() => { this.mint = null; this.minting = null; });   // no WebGL, or it would not load: the CSS cards stand
    return this.minting;
  }

  /** Note what every card on the page says, and line them up to be struck. */
  dress() {
    const Y = this.Y, list = chapters(Y), games = Y.own ? [] : savedGames();
    this.todo = [];
    this.lit.clear();
    this.hot = null;
    this.body.querySelectorAll('.cc').forEach((el) => {
      let spec = this.specs.get(el) || null;
      if (!spec && el.dataset.act === 'chapter') {
        const i = list.findIndex((c) => c.id === el.dataset.id), c = list[i];
        if (c) spec = { n: String(i + 1).padStart(2, '0'), kicker: c.kicker, big: c.big, left: Y.own ? Y.holder : account.owner, right: String(Y.year).slice(-2), rightSmall: 'FY', mark: (c.type && TYPE_MARK[c.type]) || CHAPTER_MARK[c.id] };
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

  /** Re-render if something outside changed (e.g. XR support was detected): the same page, where it was. */
  refresh() {
    if (!this.Y || this.yearOut) return;                       // (a year on its way in is drawn with what changed anyway)
    const top = this.scroll.scrollTop;
    this.fill(true);
    this.scroll.scrollTop = top;
  }

  /**
   * The dock is glass the page runs under, and it answers the page moving: a fast scroll squashes it a hair, as if
   * the drop were pressed flat by the speed, and it springs back with a small wobble when the page stops; its light
   * slides the way the page is going. Under the cursor the light is the cursor's (glass.js) instead.
   */
  dockTick(dt) {
    const D = this.dk, bar = this.dockBar;
    if (!bar || this.reduced || !(dt > 0)) return;
    const y = this.scroll.scrollTop;
    const v = D.y === null ? 0 : (y - D.y) / dt;
    D.y = y;
    const want = Math.max(-1, Math.min(1, v / 2400));
    D.v += (want - D.v) * (1 - Math.exp(-12 * dt));
    // A spring a little under critical, so a stop leaves a wobble rather than a jolt.
    const k = 210, c = 17, step = Math.min(dt, 1 / 30);
    D.sv += ((Math.abs(D.v) - D.s) * k - D.sv * c) * step;
    D.s += D.sv * step;
    const moving = Math.abs(D.s) > 0.002 || Math.abs(D.sv) > 0.01 || Math.abs(D.v) > 0.002;
    if (moving !== D.live) { D.live = moving; bar.classList.toggle('lg-live', moving); }
    if (!moving && D.put === 'rest') return;
    const s = moving ? D.s : 0;
    const put = moving ? `${(1 + 0.016 * s).toFixed(4)} ${(1 - 0.075 * s).toFixed(4)} ${(2.6 * s).toFixed(2)} ${D.v.toFixed(3)}` : 'rest';
    if (put === D.put) return;
    D.put = put;
    bar.style.setProperty('--dk-x', (1 + 0.016 * s).toFixed(4));
    bar.style.setProperty('--dk-y', (1 - 0.075 * s).toFixed(4));
    bar.style.setProperty('--dk-t', `${(2.6 * s).toFixed(2)}px`);
    if (!D.over) {
      bar.style.setProperty('--lg-x', `${(50 + 34 * Math.tanh(D.v * 2.2)).toFixed(1)}%`);
      bar.style.setProperty('--lg-y', `${(8 + 30 * Math.min(1, Math.abs(D.v) * 1.5)).toFixed(1)}%`);
    }
  }

  tick(t, dt) {
    if (this.heroVisible) this.heroDunes.render(t * 1.5 + 40, dt);
    this.dockTick(dt);
    this.strikeTick();
    if (this.counts.size) this.countTick(dt);
  }
}
