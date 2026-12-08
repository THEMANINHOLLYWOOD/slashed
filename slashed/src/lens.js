// Slashed — the overview's ask.
//
// The glass dock at the foot of the overview says "Highlight Reel 2026". Tap the words and they evaporate, a letter
// at a time; the dock becomes a box to type into, its play glyph turns up into send and its share glyph becomes a
// close. Whatever is typed reshapes the overview itself, in place: there is no chat log and no second screen.
//
//   · The hero becomes the answer: what was asked (in their words, where "Highlight Reel" was), one figure set large
//     with what it is under it, a sentence, and a way to watch the chapter it is about.
//   · The month chart moves up under it and turns into whatever was asked for: anything in the year by the day, the
//     week, the month or the quarter (track.js: spend, cards, spend abroad, one country, hours in Slash, the biggest
//     or the average day, against the year before), stroke by stroke from where it stood (timechart.js); or, for
//     anything that is not along the year, the page's own pictures of it (viz.js: by weekday, by hour, the vendors,
//     the mix, the countries, what came back, this year against the last) drawn large in the page's manner.
//   · A figure followed through the year can be changed where it stands: the section's line over the chart becomes
//     the figures to pick from (spend, cards, hours, the biggest and the average day, abroad, each country), and
//     under the chart are its timescales (day, week, month, quarter: those the figure is not kept at stay dim) and
//     the year before. A pick is answered as an ask would be, without the words.
//   · The shelf it belongs to comes up after it and turns to its case. The rest follows in the page's own order.
//   · It can be asked to arrange the page as well: "hide parties", "types first", "just the numbers", "start over".
//
// Questions are understood in this order: the words for arranging the page; following something through the year;
// then the model on the server (ask.js askServer, `surface: 'overview'`, which can also ask for a series or an
// arrangement); and where there is no model, answered on the device from the year (asklocal.js). A quiz, or a line
// to someone on Slash, opens the Ask panel instead, which has the means for those.
//
// What has been asked is kept as a record (`rec`), and the page is always drawn from it: every ask is numbered, and
// anything that waits checks the number when it wakes. The parts move FLIP-fashion (measured, moved, then eased
// from where they stood), never by view transitions: a named part would draw over the glass dock and cut what its
// glass bends to just the dock itself. What leaves goes first; what stays glides; what arrives rises into place.
//
// Close (the × or Escape) and the words condense back, and the page goes back to its own arrangement.
//
// Over it all while it is open, the overview's menu: the other ways through the year as words in a row (Highlight
// Reel / Story / Party / Spatial). One tap and the dock closes behind you on the way there.
//
// Removable: delete the `new Lens(...)` line in main.js. The dock's name then plays the reel as it did, and the
// page is the page (the `data-part` wrappers in hub.js are plain blocks). This file loads its own stylesheet, lens.css.

import { YEARS, getYear, MONTHS, MONTHS_LONG, TYPES } from './data.js';
import { usd, usdShort, num, pct, esc, icon } from './util.js';
import { contextOf, askServer } from './ask.js';
import { answerLocal, CHAPTERS } from './asklocal.js';
import { VIEWS, FIGURES, tidy } from './viz.js';
import { series, seriesFor, SERIES_ASKS, SCALES, BY } from './track.js';
import { TimeChart } from './timechart.js';

const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('../lens.css', import.meta.url).href;
document.head.appendChild(sheet);

// The hub's own curves (hub.js): what leaves goes first and fast, what arrives settles slowly.
const IO = 'cubic-bezier(.66, 0, .2, 1)', EASE = 'cubic-bezier(.16, .84, .24, 1)';
const GONE = { opacity: 0, translate: '0 -8px', filter: 'blur(8px)' };
const COMING = { opacity: 0, translate: '0 12px', filter: 'blur(10px)' };
const HERE = { opacity: 1, translate: '0 0', filter: 'blur(0px)' };
const OUT = 300, IN = 760, GLIDE = 780;
// The overview's menu, over the dock while it is open: where else to go (hub.js callbacks).
const PLACES = [
  { go: 'reel', label: 'Highlight Reel', fn: 'onPlay' },
  { go: 'story', label: 'Story', fn: 'onStory' },
  { go: 'party', label: 'Party', fn: 'onParty' },
  { go: 'space', label: 'Spatial', fn: 'onSpace' },
];

// The page's parts, in its own order (hub.js yearBody), and what each is called when someone names it.
const PARTS = ['hero', 'chapters', 'parties', 'months', 'types', 'actions'];
const NAMES = { chapters: 'Chapters', parties: 'Parties', months: 'The month chart', types: 'Your type', actions: 'The buttons' };
const PART_WORDS = {
  chapters: /\bchapters?\b|\bthe reel\b/,
  parties: /\bpart(y|ies)\b|\bgames?\b/,
  months: /\bcharts?\b|\bgraphs?\b|\bbars\b|month by month|\bmonths\b/,
  types: /\btypes?\b/,
  actions: /\bbuttons?\b|\bactions?\b/,
};
const HIDE = /\b(hide|remove|without|get rid of|drop|lose|take (away|out|off)|don'?t (want|need)|no more|stash|put away)\b/;
const BACK = /\b(bring back|bring in|unhide|put back|add back|restore|show .* again)\b/;
const FIRST = /\b(first|on top|at the top|to the top|up top|lead with|start with|higher|up front)\b/;
const LAST = /\b(last|at the bottom|to the bottom|at the end|to the end|lower)\b/;
const RESET = /^(please )?(start over|start again|reset|clear( it| everything)?|undo( all)?|as it was)\b|\b(put|set) (it|everything|the page) back\b|\b(original|default|normal) (order|layout|page|overview)\b|\bback to (normal|how it was|the start)\b|\bstart over\b/;
const SPARE = /\b(just|only) (the )?(numbers|figures|chart|data|stats)\b|\bminimal\b|\bdeclutter\b|\bclean it up\b|\bless clutter\b/;
const PANEL = /\bquiz\b|\bguess\b|\btrivia\b|\btest me\b|\bmessage\b|\binvite\b|\bwho('?s| is) (online|on slash|around)\b/;
const AGAINST = /\bagainst\b|\bcompar|\bvs\.?\b|\bversus\b|\blast year\b|\bthe year before\b|\bprevious year\b/;
const TYPEQ = /\b(my|our|your) type\b|\bwhat type\b|\bpersonality\b|\barchetype\b|\bwho (am i|are we)\b/;

// Figures as the page writes them.
const FIG = {
  usd: (v) => usdShort(v),
  count: (v) => num(v),
  hours: (v) => `${v >= 10 ? num(v) : Math.round(v * 10) / 10}h`,
  share: (v) => pct(v, v < 0.1 ? 1 : 0),
  miles: (v) => `${num(v)} mi`,
};
const fig = (unit, v) => (FIG[unit] || FIG.count)(v);
const full = (unit, v) => (unit === 'usd' ? usd(Math.round(v)) : unit === 'hours' ? `${num(v)} hours` : fig(unit, v));
/** A figure in a sentence, with what it counts: "155 cards", "$1.1M abroad", "312 hours in Slash". */
const phrase = (S, v) => `${S.unit === 'hours' ? `${num(v)} hours` : fig(S.unit, v)}${S.noun ? ` ${S.noun}` : ''}`;
const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);
const sum = (a) => a.reduce((s, v) => s + v, 0);
const prevYear = (Y) => (YEARS.includes(Y.year - 1) ? getYear(Y.year - 1) : null);
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const quiet = () => {};
/** How far an element is moved by what is animating it now (its place in the layout is this much above). */
const ty = (el) => { const t = String(getComputedStyle(el).translate || ''); return t === 'none' ? 0 : parseFloat(t.split(' ')[1]) || 0; };

const fresh = (year = null) => ({
  year, n: 0,
  q: '', text: '', phase: 'idle',      // the last ask, its sentence, and whether it is still being read ('reading')
  own: false,                          // the ask is the page's words for a pick on the chart, not theirs
  pic: null,                           // what the chart shows: { kind: 'series' | 'view' | 'figure', … }
  chapter: null,                       // the chapter the answer is about (the shelf turns to it)
  typeFirst: false,                    // the answer is about their type (that shelf comes first)
  first: [], last: [], hidden: new Set(),   // what they asked of the page itself; kept until "start over"
  paths: null,                         // the ways on, after an answer
  msgs: [],                            // the conversation, for the model
  mem: { seen: new Set(), last: null, quizzed: null, quizCount: 0 },   // …and for the answers on the device
  asked: false,
});

/** "Hide parties", "types first", "just the numbers", "start over": what to do to the page, or null. */
export function layoutOf(question) {
  const q = ` ${String(question).toLowerCase().replace(/[?!.]+$/g, '')} `.replace(/\s+/g, ' ').trim();
  if (RESET.test(q)) return { reset: true };
  if (SPARE.test(q)) return { spare: true };
  const named = Object.keys(PART_WORDS).filter((p) => PART_WORDS[p].test(q));
  if (!named.length) return null;
  // "Track cards by month" names the chart but asks for a figure: only the words for moving things count here.
  if (HIDE.test(q)) return { hide: named };
  if (BACK.test(q)) return { show: named, first: named[0] };
  if (FIRST.test(q) && /\b(put|move|show|bring|set|make|have|lead|start|want|first|top)\b/.test(q)) return { first: named[0] };
  if (LAST.test(q) && /\b(put|move|send|set|make|have|last|bottom|end)\b/.test(q)) return { last: named[0] };
  return null;
}

export class Lens {
  /**
   * `hub`: the overview (hub.js). `acts`: what an answer may do in the app (main.js ASK_ACTS: chapter, party,
   * story, share, spatial, angle). `panel(q)`: open the Ask panel on a question it is better placed to answer.
   */
  constructor(hub, { acts = {}, panel = null } = {}) {
    this.hub = hub;
    this.acts = acts;
    this.panel = panel;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.on = false;                   // the dock is an ask
    this.n = 0;                        // the number of the latest ask: anything that waits checks it when it wakes
    this.rec = fresh();
    this.offline = false;              // the server has said there is no model here: answered on the device from now on
    this.ctx = null;                   // the year in words, for the model ({ year, text })
    this.orig = null;                  // the hero as the page draws it, to go back to
    this.waysKey = '';

    const bar = this.bar = hub.dockBar, dock = this.dock = bar.parentNode;
    this.word = bar.querySelector('.dock-text b');
    this.yearEl = bar.querySelector('.dock-text span');
    this.send = bar.querySelector('.dock-btn[data-act="play"]');
    this.x = bar.querySelector('.dock-btn[data-act="share"]');
    bar.querySelector('.dock-main').setAttribute('aria-label', 'Ask about your year');
    // The share disc holds the close glyph too, under its own: one gives way to the other.
    this.x.insertAdjacentHTML('beforeend', `<span class="dk-x" aria-hidden="true">${icon.close}</span>`);
    const form = this.form = document.createElement('form');
    form.className = 'dock-ask';
    form.setAttribute('autocomplete', 'off');
    form.innerHTML = '<input class="dock-in" name="q" type="text" maxlength="400" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" spellcheck="true" aria-label="Ask about your year" tabindex="-1">';
    bar.appendChild(form);
    this.input = form.querySelector('input');
    const ways = this.ways = document.createElement('div');
    ways.className = 'dock-ways';
    ways.setAttribute('role', 'group');
    ways.setAttribute('aria-label', 'Things to ask');
    dock.insertBefore(ways, bar);
    // Behind it all while it is open, the page goes soft toward the foot of the screen (lens.css .dock-veil).
    const veil = document.createElement('div');
    veil.className = 'dock-veil';
    veil.setAttribute('aria-hidden', 'true');
    veil.innerHTML = '<i></i>'.repeat(6);
    dock.insertBefore(veil, dock.firstChild);
    const places = this.places = document.createElement('nav');
    places.className = 'dock-places';
    places.setAttribute('aria-label', 'Go to');
    places.innerHTML = PLACES.map((p, k) => `${k ? `<i aria-hidden="true" style="--k:${k}">/</i>` : ''}<button type="button" class="dock-place" data-go="${p.go}" style="--k:${k}" tabindex="-1">${esc(p.label)}</button>`).join('');
    dock.insertBefore(places, ways);

    form.addEventListener('submit', (e) => { e.preventDefault(); this.ask(this.input.value); });
    this.input.addEventListener('input', () => { this.idle(); this.suggest(); });
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } });
    // While it is open the two discs are its own: send and close (the page never sees those taps).
    bar.addEventListener('click', (e) => {
      if (!this.on) return;
      const b = e.target.closest && e.target.closest('.dock-btn');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      if (b === this.send) { if (this.input.value.trim()) this.ask(this.input.value); else this.input.focus({ preventScroll: true }); } else this.close();
    }, true);
    // A place: it lights for a breath, the dock closes, and the view changes.
    places.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.dock-place'), P = b && PLACES.find((x) => x.go === b.dataset.go);
      const fn = P && hub.cb[P.fn];
      if (!fn || !this.on || this.going) return;
      this.going = true;
      b.classList.add('picked');
      setTimeout(() => { this.going = false; b.classList.remove('picked'); this.close(); fn(); }, this.reduced ? 0 : 140);
    });
    ways.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.dock-way');
      if (!b || b.classList.contains('gone')) return;
      if (b.dataset.reset) this.ask('Start over'); else this.ask(b.dataset.q);
    });
    // The hero's "Watch …", once it is about a chapter.
    hub.body.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-act="lens-watch"]')) this.watch(); });

    // On a phone the keyboard comes up over the foot of the screen: the dock rides up on it.
    const vv = window.visualViewport;
    if (vv) {
      const kb = () => dock.style.setProperty('--kb', `${Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))}px`);
      vv.addEventListener('resize', kb);
      vv.addEventListener('scroll', kb);
    }

    hub.cb.onAsk = () => this.open();
    hub.cb.onFill = (still) => this.filled(still);
    if (hub.Y) this.filled(false);
    if (/[?&]debug\b/.test(location.search)) window.lens = this;   // for the page's own checks (?debug=1)
  }

  // ------------------------------------------------------------------ the dock

  /** The dock's words become an ask: they evaporate a letter at a time, and the box comes up where they were. */
  open() {
    const Y = this.hub.Y;
    if (!Y) return;
    // The keyboard comes up in the same tap (a phone only raises it for a focus made in the tap itself).
    this.input.tabIndex = 0;
    this.input.focus({ preventScroll: true });
    if (this.on) return;
    this.on = true;
    if (this.rec.year !== Y.year) this.rec = fresh(Y.year);
    this.letters();
    this.input.placeholder = `Ask your ${Y.year} anything`;
    this.send.setAttribute('aria-label', 'Ask');
    this.x.setAttribute('aria-label', 'Close');
    this.bar.classList.add('asking');
    this.dock.classList.add('asking');
    this.places.querySelectorAll('button').forEach((b) => { b.tabIndex = 0; });
    this.idle();
    this.suggest();
  }

  /** Back to the dock's words (they condense back in), and the page back to its own arrangement. */
  close() {
    if (!this.on) return;
    this.on = false;
    this.n++;
    if (this.ctrl) { this.ctrl.abort(); this.ctrl = null; }
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    // A keyboard that was in the box lands on the dock's own button, where it opened from (not on the page's top).
    const typing = document.activeElement === this.input;
    this.input.blur();
    if (typing && !matchMedia('(pointer: coarse)').matches) { const main = this.bar.querySelector('.dock-main'); if (main) main.focus({ preventScroll: true }); }
    this.input.value = '';
    this.input.tabIndex = -1;
    this.letters();
    this.bar.classList.remove('asking', 'lz-idle');
    this.dock.classList.remove('asking');
    this.places.querySelectorAll('button').forEach((b) => { b.tabIndex = -1; });
    this.send.setAttribute('aria-label', 'Play');
    this.x.setAttribute('aria-label', 'Share your type');
    this.drawWays([], 'none');
    const was = this.arranged() || this.rec.phase === 'reading' || this.rec.asked;
    this.rec = fresh(this.hub.Y ? this.hub.Y.year : null);
    if (was) { this.arrange(true); this.drawHero(true); }
  }

  /** Leaving the overview for another view: the keyboard goes; the ask and the page stay as they are. */
  leave() { this.input.blur(); }

  /** The dock's name and year as letters that can go one at a time (the year is rewritten by the page; split again). */
  letters() {
    let k = 0;
    for (const el of [this.word, this.yearEl]) {
      if (!el) continue;
      const t = el.textContent;
      if (el._split !== t) {
        const mid = (t.length - 1) / 2;
        el.innerHTML = [...t].map((c, i) => `<i style="--dx:${((i - mid) * 0.45).toFixed(2)}">${c === ' ' ? '&nbsp;' : esc(c)}</i>`).join('');
        el._split = t;
      }
      for (const i of el.children) i.style.setProperty('--k', k++);
      k += 2;                                                       // a breath between the name and the year
    }
  }

  /** Send is a dimmer disc until there is something to send. */
  idle() { this.bar.classList.toggle('lz-idle', !this.input.value.trim()); }

  /** What to try: ways in when the box is empty, asks matching what is being typed, and the ways on after an answer. */
  suggest() {
    if (!this.on) return;
    const Y = this.hub.Y, typed = this.input.value.trim().toLowerCase();
    if (!typed) {
      const R = this.rec;
      if (R.paths && R.paths.length) { this.drawWays([...R.paths.slice(0, 3), ...(this.arranged() ? [{ reset: true, label: 'Start over' }] : [])], `p:${R.n}`); return; }
      this.drawWays(this.starters(Y).map((q) => ({ label: q, ask: q })), `s:${Y.year}`);
      return;
    }
    const words = typed.split(/\s+/).filter((w) => w.length > 1);
    const hits = this.catalogue(Y).filter((q) => { const l = q.toLowerCase(); return words.every((w) => l.includes(w)); }).slice(0, 3);
    this.drawWays(hits.map((q) => ({ label: q, ask: q })), `t:${hits.join('|')}`);
  }

  starters(Y) {
    const P = prevYear(Y);
    return ['Track cards issued by month', 'Spend abroad, month by month', P ? `How does ${Y.year} compare to ${P.year}?` : 'Where did most of the money go?', 'Put my type first'];
  }

  /** Everything this box is sure to understand, for the suggestions as they type. */
  catalogue(Y) {
    if (this.cat && this.cat.year === Y.year) return this.cat.list;
    const P = prevYear(Y);
    const list = [...new Set([
      ...this.starters(Y), ...SERIES_ASKS(Y),
      ...(P ? [`Track spend against ${P.year}`, `Track cards issued against ${P.year}`] : []),
      'What was my biggest month?', 'Which vendor did we pay the most?', 'Where did most of the money go?', 'Which countries did we pay into?',
      'What time of day do we spend?', 'Which day of the week is biggest?', 'What was the biggest day?', 'How much came back to us?',
      'How much did agents do?', 'How much time did we spend in Slash?', 'What type are we?',
      'Hide parties', 'Hide chapters', 'Put the chart first', 'Put chapters first', 'Just the numbers', 'Start over',
    ])];
    this.cat = { year: Y.year, list };
    return list;
  }

  /** The row of things to tap over the dock: the old ones leave, then the new ones rise one after another. */
  drawWays(items, key) {
    if (key === this.waysKey) return;
    this.waysKey = key;
    const box = this.ways, old = [...box.children].filter((c) => !c.classList.contains('gone'));
    const put = () => {
      if (this.waysKey !== key) return;
      box.querySelectorAll('.gone').forEach((c) => c.remove());
      box.insertAdjacentHTML('beforeend', items.map((w, k) => w.reset
        ? `<button type="button" class="dock-way lz-reset" data-reset="1" style="--k:${k}"><span>${esc(w.label)}</span></button>`
        : `<button type="button" class="dock-way" data-q="${esc(w.ask)}" style="--k:${k}"><span>${esc(w.label)}</span></button>`).join(''));
      box.scrollLeft = 0;
    };
    if (!old.length || this.reduced) { old.forEach((c) => c.remove()); put(); return; }
    old.forEach((c) => c.classList.add('gone'));
    setTimeout(put, 220);
  }

  // ------------------------------------------------------------------ asking

  /** One ask: the page shows it is reading at once, then turns into the answer. */
  async ask(raw) {
    const q = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    const Y = this.hub.Y;
    if (!q || !Y) return;
    if (!this.on) this.open();
    const n = ++this.n;
    if (this.ctrl) this.ctrl.abort();
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    const ctrl = this.ctrl = new AbortController();
    const R = this.rec;
    if (R.year !== Y.year) this.rec = fresh(Y.year);
    this.input.value = '';
    this.idle();
    // A phone's keyboard goes down, so the page can be seen changing.
    if (matchMedia('(pointer: coarse)').matches) this.input.blur();
    this.drawWays([], `busy:${n}`);
    this.rec.q = q;
    this.rec.own = false;
    this.rec.phase = 'reading';
    this.rec.n = n;
    // Whatever month was open gives way, so the hero and the chart are what they are.
    if (this.hub.homes.top.month !== null) this.hub.pick('top', null);
    this.drawHero(true);
    const top = this.toTop();
    let out;
    try {
      out = await this.understand(q, n, ctrl);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      out = { text: 'I couldn’t reach the answer just now. Try again.', missed: true };
    }
    await top;
    if (n !== this.n) return;
    if (this.ctrl === ctrl) this.ctrl = null;
    this.apply(q, out, n);
  }

  /** What was asked, as something to draw: { text, track, show, lay, act, paths, topic } (or { panel }). */
  async understand(q, n, ctrl) {
    const Y = this.hub.Y, low = q.toLowerCase();
    const lay = layoutOf(q);
    if (lay) return { lay };
    if (PANEL.test(low)) return { panel: true };
    const sf = seriesFor(q, Y);
    if (sf) { await new Promise((r) => setTimeout(r, 360)); return { track: { series: sf.id, name: sf.name, against: AGAINST.test(low), scale: sf.scale } }; }
    if (!this.offline) {
      try {
        if (!this.ctx || this.ctx.year !== Y.year) this.ctx = { year: Y.year, text: contextOf(Y) };
        const msgs = [...this.rec.msgs, { role: 'user', content: q }];
        const got = await askServer({ context: this.ctx.text, messages: msgs, surface: 'overview', signal: ctrl.signal, say: (w) => { if (n === this.n) this.typeLine(n, w.trim()); } });
        const out = { text: got.text, show: null, track: null, lay: null, act: null, paths: null, remote: true };
        for (const t of got.notes) {
          if (t.t === 'show' && !out.show) out.show = t.show;
          else if (t.t === 'track' && !out.track) out.track = t.track;
          else if (t.t === 'lay') out.lay = t.lay;
          else if (t.t === 'paths') out.paths = t.items;
          else if (t.t === 'act' && !out.act) out.act = t.act;
        }
        if (!out.text && !out.show && !out.track && !out.lay && !out.act) throw new Error('empty');
        return out;
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        if (err.final) return { text: err.message, missed: true };
        if (err.gone) this.offline = true;
      }
    }
    // No model to reach: answered here, from the year itself, after a beat (an answer that is instant reads as canned).
    const a = answerLocal(q, Y, this.rec.mem);
    await new Promise((r) => setTimeout(r, 380));
    if (ctrl.signal.aborted) throw Object.assign(new Error('gone'), { name: 'AbortError' });
    if (a.topic) { this.rec.mem.seen.add(a.topic); this.rec.mem.last = a.topic; }
    return { text: a.text, show: a.show || null, act: a.act || null, paths: a.paths && a.paths.length ? a.paths : null, topic: a.topic || null };
  }

  /** The answer, drawn: the record changes, then the page is drawn from it. */
  apply(q, out, n) {
    const Y = this.hub.Y, R = this.rec, low = q.toLowerCase();
    if (out.panel) {
      R.phase = R.asked ? 'answered' : 'idle';
      this.drawHero(true);
      this.suggest();
      if (this.panel) this.panel(q);
      return;
    }
    let text = out.text || '';
    // The page arranged as asked (by the words here, or by the model).
    if (out.lay) {
      const L = out.lay;
      if (L.reset) {
        const keep = { msgs: R.msgs, mem: R.mem };
        this.rec = Object.assign(fresh(Y.year), keep, { n });
        this.arrange(true);
        this.drawHero(true);
        this.drawWays([], `reset:${n}`);
        setTimeout(() => { if (this.n === n) { this.waysKey = ''; this.suggest(); } }, 520);
        return;
      }
      if (L.spare) { ['chapters', 'parties', 'types', 'actions'].forEach((p) => R.hidden.add(p)); R.first = ['months']; }
      for (const p of L.hide || []) if (NAMES[p]) { R.hidden.add(p); R.first = R.first.filter((x) => x !== p); }
      for (const p of L.show || []) R.hidden.delete(p);
      if (L.first && NAMES[L.first]) { R.hidden.delete(L.first); R.first = [L.first, ...R.first.filter((x) => x !== L.first)]; R.last = R.last.filter((x) => x !== L.first); }
      if (L.last && NAMES[L.last]) { R.last = [...R.last.filter((x) => x !== L.last), L.last]; R.first = R.first.filter((x) => x !== L.last); }
      if (!text) text = this.layText(L);
    }
    // What the chart shows.
    let pic = null;
    if (out.track) {
      const S = series(Y, out.track.series, out.track.name, SCALES.includes(out.track.scale) ? out.track.scale : 'month');
      if (S) pic = { kind: 'series', S, against: !!out.track.against && !!S.prev, focus: null, chapter: S.chapter };
    }
    if (!pic && out.show) pic = this.picOf(out.show, Y);
    if (pic) R.pic = pic;
    if (pic && !text) text = this.picText(pic, Y);
    // Which chapter it is about, and whether it is about their type.
    const ch = (out.act && out.act.do === 'chapter' && out.act.chapter) || (pic && pic.chapter) || null;
    if (pic || ch) R.chapter = CHAPTERS[ch] ? ch : null;
    if (!out.lay && (out.topic === 'type' || TYPEQ.test(low))) {
      R.typeFirst = true;
      R.chapter = 'standing';
      const T = TYPES[Y.type];
      if (T && (!pic || pic.kind === 'figure')) R.pic = { kind: 'figure', F: { value: T.name, label: Y.rank && Y.rank.pct ? `your type: top ${Y.rank.pct}% on Slash` : 'your type' }, chapter: 'standing' };
    } else if (pic || (out.lay && out.lay.first && out.lay.first !== 'types')) R.typeFirst = false;
    R.text = text || (out.lay ? '' : 'Here it is.');
    R.phase = 'answered';
    R.asked = R.asked || !!pic || !!out.remote || !!out.text;
    R.paths = out.paths || (pic && pic.kind === 'series' ? this.seriesPaths(pic, Y) : out.lay ? this.layPaths(Y) : null);
    if (!R.paths) R.paths = answerLocal(q, Y, { seen: new Set(R.mem.seen), last: R.mem.last }).paths || [];
    // Kept for the model's next turn (the conversation always ends with an answer).
    if (!out.missed) {
      R.msgs.push({ role: 'user', content: q }, { role: 'assistant', content: (R.text || 'Done.').slice(0, 2000) });
      if (R.msgs.length > 10) R.msgs = R.msgs.slice(-10);
    }
    const moved = this.arrange(true);
    this.drawHero(true);
    this.waysKey = '';
    setTimeout(() => { if (this.n === n) this.suggest(); }, 380);
    if (pic) moved.then(() => this.frame(n));
    if (out.act) this.act(out.act, n);
  }

  /** Something to do, as asked: after a beat, so the page has said it first. */
  act(a, n) {
    const A = this.acts, d = a.do;
    if (d === 'overview') return;
    if (d === 'angle') { if (A.angle) A.angle(a.angle); return; }
    if (d === 'online' || d === 'message' || d === 'invite') { if (this.panel) this.panel(this.rec.q); return; }
    const go = d === 'chapter' ? () => A.chapter && A.chapter(a.chapter) : A[d];
    if (!go) return;
    this.timer = setTimeout(() => { this.timer = 0; if (this.n === n) { this.input.blur(); go(); } }, 950);
  }

  /** The hero's "Watch …": the reel, from the chapter the answer is about. */
  watch() {
    const id = this.rec.chapter;
    if (id && this.acts.chapter) { this.input.blur(); this.acts.chapter(id); }
  }

  // ------------------------------------------------------------------ what the answer shows

  /** A picture from an answer ({ view, focus } | { figure } | { chart }) as something the page can draw. */
  picOf(show, Y) {
    if (show.figure && FIGURES[show.figure]) {
      // A figure that has a year behind it shows that year too.
      const along = { spend: 'spend', cards: 'cards', hours: 'hours' }[show.figure];
      if (along) { const S = series(Y, along); return { kind: 'series', S, against: false, focus: null, chapter: S.chapter, headline: FIGURES[show.figure](Y) }; }
      const F = FIGURES[show.figure](Y);
      return { kind: 'figure', F, chapter: { returned: 'returned', countries: 'map', streak: 'clock', spike: 'spike', agents: 'agents' }[show.figure] || null };
    }
    if (show.chart) { const D = tidy(show.chart); return D ? { kind: 'view', D, id: 'chart', focus: null } : null; }
    if (show.view === 'months' || show.view === 'cards') {
      const S = series(Y, show.view === 'months' ? 'spend' : 'cards');
      const f = String(show.focus || '').toLowerCase();
      const m = f ? MONTHS_LONG.findIndex((x) => x.toLowerCase() === f || f.includes(x.toLowerCase())) : -1;
      return { kind: 'series', S, against: false, focus: m >= 0 ? m : null, chapter: S.chapter };
    }
    if (!VIEWS[show.view]) return null;
    const D = VIEWS[show.view](Y);
    if (!D || !D.items || !D.items.length) return null;
    const f = String(show.focus || '').toLowerCase();
    const i = f ? D.items.findIndex((x) => x.long.toLowerCase().includes(f) || x.label.toLowerCase() === f || f.includes(x.long.toLowerCase())) : -1;
    return { kind: 'view', D, id: show.view, focus: i >= 0 ? i : null, chapter: D.chapter || null };
  }

  /** The figure set large in the hero, and what it is: { big, cap }. */
  headline(pic, Y) {
    if (!pic) return null;
    if (pic.headline) return { big: pic.headline.value, cap: pic.headline.label };
    if (pic.kind === 'figure') return { big: pic.F.value, cap: pic.F.label };
    if (pic.kind === 'series') {
      const S = pic.S, m = pic.focus != null ? pic.focus : argmax(S.values);
      if (pic.against && S.prev && S.sums) {
        const a = sum(S.values), b = sum(S.prev), d = a / Math.max(1e-9, b) - 1;
        return { big: d >= 1 ? `${(d + 1).toFixed(1)}×` : `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}%`, cap: `${S.title.toLowerCase()} against ${Y.year - 1}` };
      }
      return { big: fig(S.unit, S.values[m]), cap: S.cap(m) };
    }
    const D = pic.D;
    if (D.kind === 'pairs') {
      const x = D.items[0];
      if (x.prev) { const d = x.value / x.prev - 1; return { big: d >= 1 ? `${(d + 1).toFixed(1)}×` : `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}%`, cap: `spend against ${D.years[1]}` }; }
      return { big: fig(x.unit, x.value), cap: `moved in ${Y.year}` };
    }
    if (D.kind === 'split') return { big: fig(D.unit, sum(D.items.map((x) => x.value))), cap: D.title.toLowerCase() };
    const i = pic.focus != null ? pic.focus : argmax(D.items.map((x) => x.value)), x = D.items[i];
    const how = {
      weekdays: `spent on ${x.long}s`, hours: `of card use at ${x.label}`, weeks: `in Slash, ${x.long.toLowerCase()}`, spike: `on ${x.long}`,
      vendors: `to ${x.long}`, mix: `on ${x.long}`, countries: `paid into ${x.long}`,
    }[pic.id];
    return { big: fig(D.unit, x.value), cap: how || x.long };
  }

  /** A sentence for a picture asked for without words (following a figure through the year). */
  picText(pic, Y) {
    if (pic.kind !== 'series') return '';
    const S = pic.S, pk = argmax(S.values), M = cap1(S.periods[pk].long);
    if (pic.against && S.prev) {
      return S.sums
        ? `${cap1(phrase(S, S.total))} in ${Y.year}, against ${phrase(S, sum(S.prev))} in ${Y.year - 1}. ${M} ran highest.`
        : `${M} ran highest: ${phrase(S, S.values[pk])}. In ${Y.year - 1} the best ${S.scale} came to ${phrase(S, Math.max(...S.prev))}.`;
    }
    return `${M} ran highest: ${phrase(S, S.values[pk])}.${S.sums ? ` ${cap1(phrase(S, S.total))} across ${Y.year}.` : ''}`;
  }

  /** Under the chart: the other end of the year and its pace (the hero has already said the highest). */
  capOf(pic, Y) {
    const S = pic.S, vals = S.values, n = vals.length, per = S.scale, D = S.periods, pk = argmax(vals);
    const none = vals.filter((v) => !v).length;
    const lo = vals.reduce((b, v, i) => (v && (b < 0 || v < vals[b]) ? i : b), -1);
    return [
      lo >= 0 && lo !== pk ? `${cap1(D[lo].long)} was the quietest: ${phrase(S, vals[lo])}.` : '',
      none ? `Nothing ${per === 'day' ? 'on' : 'in'} ${none === 1 ? `one ${per}` : `${none} ${per}s`}.` : '',
      S.sums && !none ? `About ${phrase(S, S.unit === 'usd' ? S.total / n : Math.round(S.total / n))} a ${per}.` : '',
      pic.against && S.prev ? `${Y.year - 1} is fainter, behind.` : '',
    ].filter(Boolean).join(' ') || `${cap1(D[pk].long)} ran highest.`;
  }

  seriesPaths(pic, Y) {
    const S = pic.S, what = S.id === 'country' ? `spend in ${S.name}` : S.title.toLowerCase(), by = BY[S.scale];
    const out = [];
    if (S.prev && !pic.against) out.push({ kind: 'Deeper', label: `Against ${Y.year - 1}`, ask: `Track ${what} ${by} against ${Y.year - 1}` });
    else out.push({ kind: 'Deeper', label: `Just ${Y.year}`, ask: `Track ${what} ${by}` });
    // A step closer, where the figure is kept finer than it is shown.
    const finer = S.scales.filter((x) => SCALES.indexOf(x) < SCALES.indexOf(S.scale)).pop();
    if (finer) out.push({ kind: 'Closer', label: cap1(BY[finer]), ask: `Track ${what} ${BY[finer]}` });
    const other = SERIES_ASKS(Y).find((a) => !a.toLowerCase().includes(what));
    if (other) out.push({ kind: 'Elsewhere', label: other, ask: other });
    const ch = CHAPTERS[S.chapter];
    if (ch) out.push({ kind: 'Go', label: `Watch ${ch[0].replace(/^Your /, 'your ')}`, ask: `Take me to the ${ch[0]} chapter` });
    return out.slice(0, 4);
  }

  layText(L) {
    const name = (p) => NAMES[p] || p;
    if (L.spare) return 'Just the figures. Say “start over” for the rest of the page.';
    if (L.hide && L.hide.length) return `${L.hide.map(name).join(' and ')} put away. Say “bring back ${L.hide[0]}” to see ${L.hide.length > 1 || L.hide[0] !== 'months' ? 'them' : 'it'} again.`;
    if (L.show && L.show.length) return `${name(L.show[0])}, back and up top.`;
    if (L.first) return `${name(L.first)}, first.`;
    if (L.last) return `${name(L.last)}, last.`;
    return 'Done.';
  }

  layPaths(Y) {
    const R = this.rec, out = [];
    const hid = [...R.hidden][0];
    if (hid) out.push({ kind: 'Back', label: `Bring back ${hid}`, ask: `Bring back ${hid}` });
    out.push({ kind: 'See', label: 'Track cards issued by month', ask: 'Track cards issued by month' });
    if (!R.first.includes('types')) out.push({ kind: 'Go', label: 'Put my type first', ask: 'Put my type first' });
    else out.push({ kind: 'Go', label: 'Put the chart first', ask: 'Put the chart first' });
    return out.slice(0, 3);
  }

  // ------------------------------------------------------------------ the page, drawn from the record

  /** Has the page been changed from its own arrangement? */
  arranged() {
    const R = this.rec;
    return !!(R.asked || R.pic || R.first.length || R.last.length || R.hidden.size || R.typeFirst || R.chapter);
  }

  /** The parts in the order this record wants them. */
  orderFor(R) {
    const lead = [];
    if (R.typeFirst) lead.push('types');
    if (R.pic && R.pic.kind !== 'figure') lead.push('months');
    if (R.chapter && !R.typeFirst) lead.push('chapters');
    let order = ['hero', ...R.first, ...lead, ...PARTS.slice(1)];
    order = order.filter((p, i) => order.indexOf(p) === i && !R.last.includes(p));
    return [...order, ...R.last];
  }

  /** The page drawn again, for when it was redrawn underneath (coming back to it, another year). */
  filled() {
    const Y = this.hub.Y;
    if (!Y) return;
    const hero = this.hub.body.querySelector('.hero');
    this.orig = hero ? {
      k: hero.querySelector('.hero-k').innerHTML, h2: hero.querySelector('h2').innerHTML,
      play: hero.querySelector('.hero-play').innerHTML, act: hero.dataset.act, label: hero.getAttribute('aria-label'),
    } : null;
    if (this.rec.year !== null && this.rec.year !== Y.year) {
      this.n++;
      if (this.ctrl) { this.ctrl.abort(); this.ctrl = null; }
      this.rec = fresh(Y.year);
      this.cat = null;
      if (this.on) { this.letters(); this.input.placeholder = `Ask your ${Y.year} anything`; this.waysKey = ''; this.suggest(); }
      return;
    }
    if (this.on) this.letters();
    if (this.arranged()) { this.arrange(false); this.drawHero(false); }
  }

  /** Where the page stands with the answer in sight: the question just under the floating discs. */
  anchor() {
    const sc = this.hub.scroll, k = this.hub.body.querySelector('[data-part="hero"] .hero-k');
    return k ? Math.max(0, Math.round(sc.scrollTop + k.getBoundingClientRect().top - ty(k) - this.ceil())) : 0;
  }

  /** The highest line words can sit at, clear of the floating discs (and of their fade, 30px below them). */
  ceil() {
    const nav = this.hub.scroll.querySelector('.hub-nav');
    return (nav ? nav.getBoundingClientRect().bottom : 0) + 30;
  }

  /** The lowest line the page can be seen down to: above the menu and suggestions over the dock, and the fade behind. */
  floor() {
    // Open: the menu of places sits over the suggestions, so the highest of the two (and the fade behind them).
    const over = this.on ? [this.places, this.ways] : [this.hub.root && this.hub.root.querySelector('.dock')];
    const tops = over.filter(Boolean).map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top);
    return tops.length ? Math.min(...tops) - 24 : innerHeight;
  }

  /** Up to the answer, if they were further down than it: the question comes to just under the discs. */
  toTop() {
    const from = this.hub.scroll.scrollTop, to = this.anchor();
    return from > to + 4 ? this.glide(to) : Promise.resolve();
  }

  /**
   * The picture in sight, with the answer. On a short screen the chart can land under the dock: the page eases down
   * just enough to show it and its caption, never past the question; where even that is too tall (a wide, low
   * window), the chart gives up some of its height first (never below 140px). Measured where the parts are going,
   * not where they are gliding from.
   */
  async frame(n, again = false) {
    const body = this.hub.body, months = body.querySelector('[data-part="months"]'), k = body.querySelector('[data-part="hero"] .hero-k');
    if (!months || !k) return;
    // Measured once the old words have given way to the answer's (the figure is taller than "reading").
    const hero = body.querySelector('[data-part="hero"]');
    const going = [k, hero.querySelector('h2'), hero.querySelector('.hero-play'), months.querySelector('[data-home="chart"] .caption')].map((e) => e && e._go).filter(Boolean);
    if (going.length) await Promise.all(going.map((a) => a.finished.catch(quiet)));
    await new Promise((r) => requestAnimationFrame(r));
    if (n !== this.n || months.hidden || !this.rec.pic) return;
    const view = months.querySelector('.lens-pic:not([hidden])');
    const chart = months.querySelector('.lz-time:not([hidden]) .lz-plot') || months.querySelector('.chart.year');
    const end = view || months.querySelector('[data-home="chart"] .caption') || chart;
    if (!end) return;
    const sc = this.hub.scroll, from = sc.scrollTop, ceil = this.ceil(), floor = this.floor();
    // Where the question will stand once the sentence's room has finished easing open (or shut).
    const line = hero.querySelector('.hero-line');
    const easing = line ? (parseFloat(line.style.minHeight) || 0) - line.offsetHeight + (parseFloat(line.style.marginTop) || 0) - (parseFloat(getComputedStyle(line).marginTop) || 0) : 0;
    const top = k.getBoundingClientRect().top - ty(k) - Math.max(0, easing);
    let bottom = end.getBoundingClientRect().bottom - ty(months) - (end === view ? 0 : ty(end));
    const spare = bottom - top - (floor - ceil);
    if (spare > 0 && !view && chart) {
      const h = chart.getBoundingClientRect().height, cut = Math.min(spare, h - 140);
      if (cut > 4) { chart.style.height = `${Math.round(h - cut)}px`; bottom -= cut; }
    }
    // Down by as much as the picture needs, never past the question; back up if the question went under the discs.
    const up = top - ceil, by = up < 0 ? up : Math.min(up, Math.max(0, bottom - floor));
    if (Math.abs(by) <= 6) return;
    await this.glide(from + by);
    // Once more when it has landed, in case the hero was still settling when it was measured.
    if (!again && n === this.n) this.frame(n, true);
  }

  /** The page eased to a scroll position. A hand on it takes over at once. */
  glide(to) {
    const sc = this.hub.scroll, from = sc.scrollTop;
    if (this.reduced) { sc.scrollTop = to; return Promise.resolve(); }
    const dur = Math.min(950, 420 + Math.abs(to - from) * 0.16), t0 = performance.now(), my = this.glider = {};
    let last = from;
    return new Promise((res) => {
      const step = (now) => {
        if (this.glider !== my || Math.abs(sc.scrollTop - last) > 2) { res(); return; }
        const k = Math.min(1, Math.max(0, (now - t0) / dur)), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        sc.scrollTop = last = from + (to - from) * e;
        last = sc.scrollTop;
        if (k < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }

  /**
   * Put the parts where the record wants them. What is going leaves first; then everything is moved at once and
   * each part eases from where it stood to where it is now (FLIP); what had not been there rises into place.
   */
  async arrange(animate) {
    const n = this.n, body = this.hub.body, R = this.rec;
    const parts = new Map([...body.querySelectorAll('[data-part]')].map((p) => [p.dataset.part, p]));
    if (!parts.has('hero')) return;
    const order = this.orderFor(R).filter((k) => parts.has(k));
    const hidden = new Set([...R.hidden].filter((k) => parts.has(k) && k !== 'hero'));
    const live = animate && !this.reduced && !!body.animate;
    const months = parts.get('months');
    const nextPic = R.pic && R.pic.kind === 'view' ? `v:${R.pic.id}:${R.pic.D.title}` : 'chart';
    const wasPic = months ? (months.querySelector('.lens-pic:not([hidden])') ? months.querySelector('.lens-pic')._key : 'chart') : 'chart';
    // A month open under the chart folds away first if the chart is about to become something else (or another series).
    if ((nextPic !== 'chart' || (R.pic && R.pic.kind === 'series' && animate)) && this.hub.homes.chart.month !== null) this.hub.pick('chart', null);
    if (live) {
      const going = [...parts].filter(([k, p]) => hidden.has(k) && !p.hidden).map(([, p]) => p);
      if (months && !hidden.has('months') && nextPic !== wasPic) {
        const old = wasPic === 'chart'
          ? [months.querySelector('.chart.year:not([hidden])'), months.querySelector('.lz-time:not([hidden])'), months.querySelector('[data-home="chart"]')]
          : [months.querySelector('.lens-pic')];
        going.push(...old.filter(Boolean));
      }
      if (going.length) {
        const anims = going.map((el) => el.animate(GONE, { duration: OUT, easing: IO, fill: 'forwards' }));
        await Promise.all(anims.map((a) => a.finished.catch(quiet)));
        if (n !== this.n) { anims.forEach((a) => a.cancel()); return; }
        this.leaving = anims;
      }
    }
    const before = new Map();
    for (const p of parts.values()) before.set(p, p.hidden ? null : p.getBoundingClientRect().top);
    // Moved, all at once, and only what is out of place: a part taken out and put back starts its entrances over
    // (the hero's words would rise again, the bars grow again), so what it had shown is left as shown where it lands.
    const host = parts.get('hero').parentNode;
    const want = [...order, ...[...parts.keys()].filter((k) => !order.includes(k))].map((k) => parts.get(k));
    const placed = () => [...host.children].filter((c) => c.dataset && c.dataset.part);
    let now = placed();
    want.forEach((p, i) => {
      if (now[i] === p) return;
      host.insertBefore(p, now[i] || null);
      now = placed();
      for (const a of p.getAnimations({ subtree: true })) if (a instanceof CSSAnimation && !(a.currentTime > 0)) try { a.finish(); } catch { /* one that never ends */ }
    });
    for (const [k, p] of parts) p.hidden = hidden.has(k);
    // The chart that answers sits close under the answer (the glide below carries it there).
    if (months) months.classList.toggle('lz-near', !!R.pic && order[1] === 'months');
    this.drawPic(live);
    if (this.leaving) { this.leaving.forEach((a) => a.cancel()); this.leaving = null; }
    // What the answer is about comes into sight at once (it does not wait to be scrolled to).
    for (const k of order.slice(1, 3)) parts.get(k).querySelectorAll('[data-rv]:not(.in)').forEach((el) => el.classList.add('in'));
    if (R.chapter && !R.typeFirst) this.turn('chapters', R.chapter);
    if (R.typeFirst && this.hub.Y) this.turn('types', this.hub.Y.type);
    if (!live) return;
    const vh = innerHeight;
    for (const p of parts.values()) {
      if (p.hidden) continue;
      const a = before.get(p), b = p.getBoundingClientRect().top;
      if (a == null) { p.animate([COMING, HERE], { duration: IN + 140, delay: 140, easing: EASE, fill: 'backwards' }); continue; }
      const d = a - b;
      if (Math.abs(d) < 0.5) continue;
      // A long way to come: it travels the last stretch of it and comes clear as it does.
      const far = Math.abs(d) > vh * 0.75, from = far ? Math.sign(d) * vh * 0.75 : d;
      p.animate(far
        ? [{ translate: `0 ${from}px`, opacity: 0, filter: 'blur(8px)' }, { translate: '0 0', opacity: 1, filter: 'blur(0px)' }]
        : [{ translate: `0 ${from}px` }, { translate: '0 0' }], { duration: GLIDE, easing: IO });
    }
  }

  /** A shelf to one of its cases, by id (the stage turns it there; without one, its words change). */
  turn(key, id) {
    const d = this.hub.shelf && this.hub.shelf[key];
    if (!d) return;
    const k = d.ids.indexOf(id);
    if (k >= 0 && (d.now ?? d.at) !== k) this.hub.turnShelf(key, k);
  }

  /**
   * The chart: a figure followed through the year (the answer's own strokes, timechart.js), the picture asked for in
   * its place, or the page's own bars. The page's bars turn into the answer's where they stand, and back.
   */
  drawPic(live) {
    const months = this.hub.body.querySelector('[data-part="months"]'), Y = this.hub.Y;
    if (!months || !Y) return;
    live = live && !this.reduced;
    const P = this.rec.pic, chart = months.querySelector('.chart.year'), home = months.querySelector('[data-home="chart"]');
    const sec = months.querySelector('.sec'), title = sec.querySelector('span');
    let aside = sec.querySelector('i');
    if (!aside) { aside = document.createElement('i'); sec.appendChild(aside); }
    const T = this.timeOf(months, chart), cap = home && home.querySelector('.caption');
    let pic = months.querySelector('.lens-pic');
    if (P && P.kind === 'view') {
      chart.hidden = true;
      T.wrap.hidden = true;
      T.plot.done = null;
      T.when.classList.remove('on');
      if (home) home.hidden = true;
      if (!pic) { pic = document.createElement('div'); pic.className = 'lens-pic'; T.wrap.after(pic); }
      const key = `v:${P.id}:${P.D.title}`;
      if (pic._key !== key || pic.hidden) {
        pic._key = key;
        pic.hidden = false;
        pic.innerHTML = this.viewHtml(P);
        pic.classList.remove('lz-in');
        if (live) { void pic.offsetWidth; pic.classList.add('lz-in'); }
        this.bindPic(pic, P);
      }
      this.secLine(T, 'title', live);
      this.say(title, esc(P.D.title), live);
      this.say(aside, P.D.items.length > 6 && P.D.kind === 'bars' ? `Top 6 of ${P.D.items.length}` : '', live, 60);
      return;
    }
    if (pic) pic.hidden = true;
    if (home) home.hidden = false;
    const S = P && P.kind === 'series' ? P.S : null;
    if (S) {
      const st = this.plotState(P, Y);
      if (T.wrap.hidden) {
        // The page's bars, in sight, turn into the answer's; from a picture, the strokes grow from nothing.
        const fromBars = !chart.hidden;
        chart.hidden = true;
        T.wrap.hidden = false;
        T.plot.measure();
        T.plot.show(fromBars ? this.domState(Y) : { ...st, h: st.h.map(() => 0), g: st.g && st.g.map(() => 0), pk: -1, focus: -1 }, { live: false });
        if (live && !fromBars) T.wrap.animate([COMING, HERE], { duration: IN, delay: 80, easing: EASE, fill: 'backwards' });
      }
      T.plot.show(st, { live });
      this.tools(T, P, Y, live);
      this.secLine(T, 'nav', live);
      this.say(aside, '', live, 60);
      if (cap) this.say(cap, esc(this.capOf(P, Y)), live, 120);
      return;
    }
    // The page's own bars: the answer's strokes go back to being them, and then they are.
    this.secLine(T, 'title', live);
    T.when.classList.remove('on');
    if (!T.wrap.hidden) {
      T.box.style.height = '';
      const back = () => {
        const p = this.rec.pic;
        if (p && p.kind !== 'figure') return;
        T.wrap.hidden = true;
        chart.hidden = false;
      };
      if (live) T.plot.show(this.domState(Y), { live: true, done: back }); else { T.plot.done = null; back(); }
    } else {
      const back = chart.hidden;
      chart.hidden = false;
      if (back && live) [chart, home].filter(Boolean).forEach((el, k) => el.animate([COMING, HERE], { duration: IN, delay: 80 + k * 60, easing: EASE, fill: 'backwards' }));
    }
    chart.style.height = '';
    this.say(title, 'Month by month', live);
    this.say(aside, '', live, 60);
    if (cap) this.say(cap, esc(`${MONTHS_LONG[Y.peakMonth]} ran hottest: ${usdShort(Y.spendM[Y.peakMonth])}.`), live, 120);
  }

  /** The answer's chart, made once per page: the strokes, the timescales under them, the figures to pick from over them. */
  timeOf(months, chart) {
    let wrap = months.querySelector('.lz-time');
    if (wrap && wrap._T) return wrap._T;
    wrap = document.createElement('div');
    wrap.className = 'lz-time';
    wrap.hidden = true;
    wrap.innerHTML = `<div class="lz-plot" tabindex="0" role="slider"></div>
      <div class="lz-when-box"><div class="lz-when" role="group" aria-label="Timescale">${SCALES.map((s) => `<button type="button" data-scale="${s}" aria-pressed="false">${cap1(s)}</button>`).join('')}<i class="lz-line" aria-hidden="true"></i><button type="button" class="lz-vs" aria-pressed="false"></button></div></div>`;
    chart.after(wrap);
    const sec = months.querySelector('.sec'), nav = document.createElement('nav');
    nav.className = 'lz-what';
    nav.hidden = true;
    nav.setAttribute('aria-label', 'What the chart shows');
    sec.querySelector('span').after(nav);
    const T = wrap._T = { wrap, sec, nav, box: wrap.querySelector('.lz-plot'), when: wrap.querySelector('.lz-when-box'), year: null, line: 'title' };
    T.plot = new TimeChart(T.box);
    T.when.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('lz-vs')) this.choose({ against: b.getAttribute('aria-pressed') !== 'true' });
      else if (b.getAttribute('aria-disabled') === 'true') this.cannot(b.dataset.scale);
      else this.choose({ scale: b.dataset.scale });
    });
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (b) this.choose({ id: b.dataset.id, name: b.dataset.name || '' });
    });
    // Its edges fade deeper the more of the line is under them.
    T.edges = () => {
      const pad = parseFloat(getComputedStyle(nav).paddingRight) || 24, L = nav.scrollLeft, R = nav.scrollWidth - nav.clientWidth - L;
      nav.style.setProperty('--fl', `${(pad - 6 + Math.min(1, L / 40) * (62 - pad)).toFixed(1)}px`);
      nav.style.setProperty('--fr', `${(Math.min(1, Math.max(0, R) / 40) * 48).toFixed(1)}px`);
    };
    nav.addEventListener('scroll', T.edges, { passive: true });
    return T;
  }

  /** The figures to pick from and the timescales, as the figure on the chart has them. */
  tools(T, P, Y, live) {
    const S = P.S;
    if (T.year !== Y.year) {
      T.year = Y.year;
      const kinds = [['spend', 'Spend'], ['cards', 'Cards'], ['hours', 'Hours'], ['bigday', 'Biggest day'], ['avgday', 'Average day'], ['abroad', 'Abroad']];
      const cs = [...Y.countries].sort((a, b) => b.amount - a.amount);
      T.nav.innerHTML = `<b class="lz-slash" aria-hidden="true">/</b>${kinds.map(([id, l]) => `<button type="button" data-id="${id}" aria-pressed="false">${l}</button>`).join('')}${
        cs.map((c) => `<button type="button" data-id="country" data-name="${esc(c.name)}" aria-pressed="false" aria-label="Spend in ${esc(c.name)}">${esc(c.short || c.name)}</button>`).join('')}`;
    }
    T.nav.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.id === S.id && (S.id !== 'country' || b.dataset.name === S.name);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    T.when.querySelectorAll('[data-scale]').forEach((b) => {
      const s = b.dataset.scale, on = s === S.scale;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-disabled', String(!S.scales.includes(s)));
    });
    const vs = T.when.querySelector('.lz-vs'), against = !!(P.against && S.prev);
    vs.hidden = !S.prev;
    vs.textContent = `Against ${Y.year - 1}`;
    vs.classList.toggle('on', against);
    vs.setAttribute('aria-pressed', String(against));
    T.when.classList.add('on');
    this.mark(T, live);
  }

  /** The slash before the figure picked and the line under the timescale glide to where they now belong. */
  mark(T, live) {
    const put = (el, x, w = null) => {
      const at = el._x == null || !live;
      if (at) el.style.transition = 'none';
      el.style.translate = `${x}px 0`;
      if (w != null) el.style.width = `${w}px`;
      if (at) { void el.offsetWidth; el.style.transition = ''; }
      el._x = x;
    };
    const on = T.nav.querySelector('button.on'), sl = T.nav.querySelector('.lz-slash');
    if (on && sl && !T.nav.hidden) {
      put(sl, on.offsetLeft - sl.offsetWidth - 7);
      // The one picked comes into sight, if the line had run it under the edge.
      const L = T.nav.scrollLeft, V = T.nav.clientWidth;
      if (on.offsetLeft - 48 < L || on.offsetLeft + on.offsetWidth + 56 > L + V) {
        T.nav.scrollTo({ left: Math.max(0, on.offsetLeft - (V - on.offsetWidth) / 2), behavior: live ? 'smooth' : 'auto' });
      }
    }
    if (!T.nav.hidden) T.edges();
    const s = T.when.querySelector('[data-scale].on'), ln = T.when.querySelector('.lz-line');
    if (s && ln) put(ln, s.offsetLeft, s.offsetWidth);
  }

  /** The section's line: its title, or (for a figure followed through the year) the figures to pick from. */
  secLine(T, want, live) {
    if (T.line === want) return;
    T.line = want;
    const span = T.sec.querySelector('span'), show = want === 'nav' ? T.nav : span, hide = want === 'nav' ? span : T.nav;
    const swap = () => {
      if (T.line !== want) return;
      hide.hidden = true;
      show.hidden = false;
      if (want === 'nav') { const sl = T.nav.querySelector('.lz-slash'); if (sl) sl._x = null; this.mark(T, false); }
      if (live && show.animate) show.animate([COMING, HERE], { duration: 720, easing: EASE });
    };
    if (!live || hide.hidden || !hide.animate) { swap(); return; }
    const go = hide.animate(GONE, { duration: 280, easing: IO, fill: 'forwards' });
    go.onfinish = () => { swap(); go.cancel(); };
  }

  /** A figure as the answer's chart draws it: its strokes, the year before, its labels and what each reads out. */
  plotState(P, Y) {
    const S = P.S, D = Y.daily.length, vals = S.values, prev = P.against && S.prev ? S.prev : null;
    const max = Math.max(1e-9, ...vals, ...(prev || []));
    const say = (v) => (S.unit === 'hours' ? `${Math.round(v * 10) / 10} hours` : full(S.unit, v));
    return {
      key: S.scale, spans: S.periods.map((p) => [p.t0 / D, p.t1 / D]),
      h: vals.map((v) => v / max), g: prev ? prev.map((v) => v / max) : null,
      pk: argmax(vals), focus: P.focus != null && S.scale === 'month' ? P.focus : -1,
      labels: this.axisOf(Y, S.scale), head: 30, name: `${S.title}, ${BY[S.scale]}`,
      read: (i) => ({ when: S.periods[i].short, value: say(vals[i]), was: prev ? `${Y.year - 1}: ${fig(S.unit, prev[i])}` : '' }),
    };
  }

  /** The page's own bars (hub.js), as the answer's chart would draw them: so the one can turn into the other. */
  domState(Y) {
    const D = Y.daily.length, ms = Y.monthStart, end = (m) => (m < 11 ? ms[m + 1] : D), peak = Math.max(1, Y.spendM[Y.peakMonth]);
    return {
      key: 'month', spans: MONTHS.map((_, m) => [ms[m] / D, end(m) / D]), h: Y.spendM.map((v) => v / peak), g: null,
      pk: Y.peakMonth, focus: -1, labels: this.axisOf(Y, 'month'), head: 0, name: 'Monthly spend',
      read: (m) => ({ when: MONTHS_LONG[m], value: usd(Y.spendM[m]), was: '' }),
    };
  }

  /** The labels along the year: each month's initial, or the quarters. */
  axisOf(Y, scale) {
    const D = Y.daily.length, ms = Y.monthStart, end = (m) => (m < 11 ? ms[m + 1] : D);
    const at = (a, b, text) => ({ a: a / D, b: b / D, c: (a + b) / 2 / D, text });
    if (scale === 'quarter') return [0, 1, 2, 3].map((q) => at(ms[q * 3], end(q * 3 + 2), `Q${q + 1}`));
    return MONTHS.map((M, m) => at(ms[m], end(m), M[0]));
  }

  /**
   * A pick on the chart (another figure, another timescale, the year before or not): answered as an ask would be,
   * the page's words for it standing where theirs would.
   */
  choose(want) {
    const Y = this.hub.Y, R = this.rec, P = R.pic;
    if (!Y || !P || P.kind !== 'series') return;
    const id = want.id || P.S.id, name = want.id ? want.name || '' : P.S.name;
    const S = series(Y, id, name, want.scale || P.S.scale);
    if (!S) return;
    const against = (want.against !== undefined ? want.against : P.against) && !!S.prev;
    if (S.id === P.S.id && S.name === P.S.name && S.scale === P.S.scale && against === !!(P.against && P.S.prev)) return;
    const n = ++this.n;
    if (this.ctrl) { this.ctrl.abort(); this.ctrl = null; }
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    R.n = n;
    R.pic = { kind: 'series', S, against, focus: null, chapter: S.chapter };
    R.q = `${S.title}, by ${S.scale}${against ? `, against ${Y.year - 1}` : ''}`;
    R.own = true;
    R.text = this.picText(R.pic, Y);
    R.chapter = CHAPTERS[S.chapter] ? S.chapter : null;
    R.typeFirst = false;
    R.phase = 'answered';
    R.asked = true;
    R.paths = this.seriesPaths(R.pic, Y);
    R.msgs.push({ role: 'user', content: `(Picked on the chart: ${R.q})` }, { role: 'assistant', content: R.text });
    if (R.msgs.length > 10) R.msgs = R.msgs.slice(-10);
    const moved = this.arrange(true);
    this.drawHero(true);
    this.waysKey = '';
    this.suggest();
    moved.then(() => this.frame(n));
  }

  /** A timescale the figure is not kept at: said under the chart, and nothing else changes. */
  cannot(scale) {
    const P = this.rec.pic, cap = this.hub.body.querySelector('[data-part="months"] [data-home="chart"] .caption');
    if (!P || P.kind !== 'series' || !cap) return;
    const S = P.S, fin = S.scales[0];
    this.say(cap, esc(`There are no ${scale}-by-${scale} figures for ${S.id === 'country' ? `spend in ${S.name}` : S.title.toLowerCase()}, only ${BY[fin]}.`), !this.reduced);
  }

  /** The picture for anything not by month, in the page's manner: strokes, names in the display face, figures in mono. */
  viewHtml(P) {
    const D = P.D, items = D.items, unit = D.unit;
    const best = argmax(items.map((x) => x.value)), on = P.focus != null ? P.focus : best;
    if (D.kind === 'columns') {
      const max = Math.max(1e-9, ...items.map((x) => x.value));
      const every = items.length > 14 ? (D.every || Math.ceil(items.length / 6)) : 1;
      return `<div class="lz-cols" style="--n:${items.length}" role="group" aria-label="${esc(D.title)}">${items.map((x, k) => `
        <button type="button" data-k="${k}" class="${k === best ? 'pk' : ''}${k === on && k !== best ? ' lit' : ''}" style="--h:${(x.value / max).toFixed(4)};--k:${k}" aria-label="${esc(x.long)}: ${esc(full(unit, x.value))}"><i></i><span>${k % every === 0 ? esc(x.label) : ''}</span></button>`).join('')}
      </div><p class="caption lz-cap">${esc(items[on].long)}: ${esc(full(unit, items[on].value))}.</p>`;
    }
    if (D.kind === 'pairs') {
      return `<div class="lz-pairs">${items.map((x, k) => {
        const m = Math.max(x.value, x.prev || 0, 1e-9), d = x.prev ? x.value / x.prev - 1 : null;
        return `<div class="lz-pair" style="--k:${k}"><span class="lz-l">${esc(x.label)}</span><b class="lz-v">${esc(fig(x.unit, x.value))}${d != null ? `<em class="${d >= 0 ? 'up' : 'down'}">${d >= 1 ? `${(d + 1).toFixed(1)}×` : `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}%`}</em>` : ''}</b>
          <i class="lz-now" style="--w:${(x.value / m).toFixed(4)}"></i>${x.prev != null ? `<i class="lz-then" style="--w:${(x.prev / m).toFixed(4)}"></i>` : ''}</div>`;
      }).join('')}</div><p class="caption lz-cap">${esc(D.years[1] ? `${D.years[0]}, and under it, fainter, ${D.years[1]}.` : `${D.years[0]} at a glance.`)}</p>`;
    }
    // Bars and a split: biggest first, six at most. A whole and its parts also stands as one bar across the top.
    const ix = items.map((_, i) => i).sort((a, b) => items[b].value - items[a].value).slice(0, 6);
    const total = D.total || sum(items.map((x) => x.value)) || 1, max = Math.max(1e-9, items[ix[0]].value);
    const track = D.kind === 'split' || D.whole
      ? `<div class="lz-track" aria-hidden="true">${ix.map((i, k) => `<i style="--w:${(items[i].value / total).toFixed(4)};--k:${k};--t:${k}"></i>`).join('')}</div>` : '';
    return `${track}<div class="lz-rows">${ix.map((i, k) => {
      const x = items[i];
      return `<button type="button" class="lz-row${i === on ? ' lit' : ''}" data-k="${i}" style="--w:${(x.value / max).toFixed(4)};--k:${k};--t:${k}">
        <span class="lz-l">${esc(x.label)}</span><b class="lz-v">${esc(fig(unit, x.value))}<em>${esc(pct(x.value / total, x.value / total < 0.1 ? 1 : 0))}</em></b><i></i></button>`;
    }).join('')}</div>${items[on].note ? `<p class="caption lz-cap">${esc(items[on].long)}: ${esc(items[on].note)}.</p>` : ''}`;
  }

  /** Touching a bar or a row says what it is, under the picture. */
  bindPic(pic, P) {
    const D = P.D;
    pic.onclick = (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      pic.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('lit', x === b && !x.classList.contains('pk')));
      const x = D.items[Number(b.dataset.k)];
      let cap = pic.querySelector('.lz-cap');
      if (!cap) { cap = document.createElement('p'); cap.className = 'caption lz-cap'; pic.appendChild(cap); }
      this.say(cap, esc(`${x.long}: ${full(D.unit, x.value)}${x.note ? `, ${x.note}` : ''}.`), true);
    };
  }

  // ------------------------------------------------------------------ the hero

  /** The hero as the record says: the page's own, reading the question, or the answer. */
  drawHero(live) {
    const hero = this.hub.body.querySelector('.hero');
    if (!hero || !this.orig) return;
    live = live && !this.reduced && !!hero.animate;
    const R = this.rec, Y = this.hub.Y, O = this.orig;
    const k = hero.querySelector('.hero-k'), h2 = hero.querySelector('h2'), play = hero.querySelector('.hero-play');
    let line = hero.querySelector('.hero-line');
    const page = !R.q || (!this.arranged() && R.phase !== 'reading');
    // What styles the new words is put on as they come in, not while the old ones are still leaving.
    const asked = () => hero.classList.toggle('lz-asked', !page);
    if (page) {
      this.say(k, O.k, live, 0, asked);
      h2.classList.remove('lz-wait');
      this.say(h2, O.h2, live, 60, () => h2.classList.remove('lz-fig', 'lz-sayit'));
      this.say(play, O.play, live, 120);
      if (line) this.drop(line, live);
      hero.dataset.act = O.act;
      if (O.label) hero.setAttribute('aria-label', O.label);
      return;
    }
    this.say(k, R.own ? esc(R.q) : `“${esc(R.q)}”`, live, 0, asked);
    if (!line) line = this.newLine(hero);
    if (R.phase === 'reading') {
      if (!(this.typing && this.typing.n === R.n)) this.hush(line, live);
      h2.classList.add('lz-wait');
      this.say(play, `<i class="lz-dot" aria-hidden="true"></i><span>Reading your ${Y.year}</span>`, live, 120);
      return;
    }
    h2.classList.remove('lz-wait');
    const H = this.headline(R.pic, Y);
    // Only an answer with a figure changes the headline; arranging the page leaves it as it was.
    if (H && (R.pic || R.text)) {
      const len = H.big.length > 9 ? 'l' : H.big.length > 6 ? 'm' : 's';
      this.say(h2, `${esc(H.big)}<b>${esc(H.cap)}.</b>`, live, 60, () => { h2.classList.add('lz-fig'); h2.classList.remove('lz-sayit'); h2.dataset.len = len; });
    }
    if (R.text) this.typeLine(R.n, R.text, true); else this.drop(line, live);
    const ch = R.chapter && CHAPTERS[R.chapter], what = ch ? ch[0].replace(/^Your /, 'your ') : '';
    this.say(play, ch ? `${icon.play}<span>Watch ${esc(what)}</span>` : O.play, live, 160);
    hero.dataset.act = ch ? 'lens-watch' : O.act;
    hero.setAttribute('aria-label', ch ? `Watch ${what}` : O.label || '');
  }

  /** The sentence under the figure, written in as it arrives (by the clock, so a slow screen writes it as fast). */
  typeLine(n, text, final = false) {
    const hero = this.hub.body.querySelector('.hero');
    if (!hero) return;
    const line = hero.querySelector('.hero-line') || this.newLine(hero);
    const T = this.typing && this.typing.line === line && this.typing.n === n ? this.typing : null;
    // A sentence still on its way out is gone at once: the new one is written into its place.
    if (line._out) { line._out.cancel(); line._out = null; if (!T) line.textContent = ''; }
    if (this.reduced) { line.textContent = text; line.style.minHeight = line.style.marginTop = ''; return; }
    if (T) { T.text = text; T.final = final; } else this.typing = { line, n, text, shown: 0, at: 0, final };
    // The whole sentence is known: its room opens to its full height at once, so nothing moves as it is written.
    if (final) {
      const was = line.textContent, mh = line.style.minHeight;
      line.style.transition = 'none';
      line.style.minHeight = '0px';
      line.textContent = text;
      const h = line.offsetHeight;
      line.textContent = was;
      line.style.minHeight = mh;
      void line.offsetHeight;
      line.style.transition = '';
      this.room(line, h);
    } else { line.style.minHeight = '0px'; line.style.marginTop = '0px'; }
    if (!this.typingRaf) this.typingRaf = requestAnimationFrame((t) => this.typeStep(t));
  }

  /**
   * The answer's sentence under the figure. The words of the hero stand on its foot, so any change in the sentence's
   * height would move them: it comes with no room (its gap taken back by a negative margin) and its room opens and
   * closes by easing (lens.css), so they settle instead of jumping.
   */
  newLine(hero) {
    const line = document.createElement('p');
    line.className = 'hero-line';
    line.setAttribute('aria-live', 'polite');
    line.style.transition = 'none';
    hero.querySelector('h2').after(line);
    this.room(line, 0);
    void line.offsetHeight;
    line.style.transition = '';
    return line;
  }

  /** Room for the sentence: `h` high, or none at all. */
  room(line, h) {
    const gap = parseFloat(getComputedStyle(line.parentNode).rowGap) || 0;
    line.style.minHeight = `${h}px`;
    line.style.marginTop = h ? '0px' : `${-gap}px`;
  }

  typeStep(now) {
    this.typingRaf = 0;
    const T = this.typing;
    if (!T || !T.line.isConnected) return;
    const dt = T.at ? Math.min(0.5, (now - T.at) / 1000) : 1 / 60;
    T.at = now;
    T.shown = Math.min(T.text.length, T.shown + dt * 60 * (1.2 + (T.text.length - T.shown) / 9));
    T.line.textContent = T.text.slice(0, Math.floor(T.shown));
    if (T.shown < T.text.length || !T.final) {
      const c = document.createElement('span');
      c.className = 'lz-caret';
      T.line.appendChild(c);
    }
    if (T.shown < T.text.length) this.typingRaf = requestAnimationFrame((t) => this.typeStep(t));
  }

  /**
   * Words giving way to others where they stand: the old lift and blur away, the new rise after them. `then` runs as
   * the new words go in (a class or a size that belongs to them). In the hero the words stand on their foot, so a
   * change of height would move the others at once: they glide from where they stood instead.
   */
  say(el, html, live, delay = 0, then = null) {
    if (!el) return;
    if (el._want === undefined) el._want = el.innerHTML;   // what it says now, as the page wrote it
    if (el._want === html) { if (el._go) el._then = then; else if (then) then(); return; }
    el._want = html;
    el._then = then;
    const swap = () => { const t = el._then; el._then = null; el.innerHTML = el._want; if (t) t(); };
    if (!live || !el.animate) { if (el._go) { el._go.cancel(); el._go = null; } swap(); return; }
    if (el._go) return;                                   // on its way out: it comes back as whatever was asked last
    const go = el._go = el.animate(GONE, { duration: 280, delay, easing: IO, fill: 'forwards' });
    go.onfinish = () => {
      if (el._go !== go) return;
      el._go = null;
      const box = el.parentNode, near = box && box.classList.contains('hero-copy') ? [...box.children].filter((c) => !c.classList.contains('ring-art')) : [];
      const was = near.map((c) => c.getBoundingClientRect().top);
      swap();
      const now = near.map((c) => c.getBoundingClientRect().top);
      el.animate([COMING, HERE], { duration: 720, easing: EASE });
      // Added on top of whatever else moves them (their own rise), so the two do not fight.
      near.forEach((c, i) => {
        const d = was[i] - now[i];
        if (Math.abs(d) > 0.5) c.animate([{ translate: `0 ${d}px` }, { translate: '0 0' }], { duration: 620, easing: IO, composite: 'add' });
      });
      go.cancel();
    };
  }

  /** The sentence of the last answer fades while the next is read, and keeps its room until that one is written in. */
  hush(el, live) {
    if (this.typing && this.typing.line === el) this.typing = null;
    const keep = () => { el.style.transition = 'none'; el.style.minHeight = `${el.offsetHeight}px`; el.textContent = ''; void el.offsetHeight; el.style.transition = ''; };
    if (!live || !el.animate) { keep(); return; }
    if (el._out) return;
    const out = el._out = el.animate(GONE, { duration: 280, easing: IO, fill: 'forwards' });
    out.onfinish = () => { if (el._out !== out) return; el._out = null; keep(); out.cancel(); };
  }

  /** A sentence no longer wanted fades, its room closes up after it, and then it is taken off the page. */
  drop(el, live) {
    if (this.typing && this.typing.line === el) this.typing = null;
    if (!live || !el.animate) { el.remove(); return; }
    if (el._out) return;
    const out = el._out = el.animate(GONE, { duration: 280, easing: IO, fill: 'forwards' });
    out.onfinish = () => {
      if (el._out !== out) return;
      el.style.transition = 'none';
      el.style.minHeight = `${el.offsetHeight}px`;
      el.textContent = '';
      void el.offsetHeight;
      el.style.transition = '';
      this.room(el, 0);
      setTimeout(() => { if (el._out === out) el.remove(); }, 640);
    };
  }
}
