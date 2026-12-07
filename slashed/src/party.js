// Slashed Party: your year against other people's, played as a short game.
//
// Modelled on how Spotify's Wrapped Party plays: you say who you are, a lobby
// shows whoever is in, then a handful of rounds, each a question ("who moved the
// most?") you answer by picking a player before the numbers count up and the
// cards answer in that round's own way, then a title for everyone at the end.
//
// Who the players are, for now. Nobody has a year of their own yet (the app
// runs on one demo account), so two people playing would bring the same numbers
// and tie every round. Until real data exists, everyone who sits down gets a
// made-up year instead (`spoof`): totals for the five rounds, a type, and two
// or three badges of the kind their own Slashed would give them, all drawn
// from a seed kept on their device so they are the same person every time.
// The only thing a player chooses is the name they go by. When accounts have
// data, `spoof` is the one function to replace.
//
// How people join. A real party needs a room on a server; this build has none,
// so joining is done with links. "Invite" copies a link that carries your name,
// numbers, type and badges; anyone who opens it gets you as a player in their
// party, and sends theirs back the same way. Until two real players have
// joined, two made-up businesses fill the other seats so the game can be played.
//
// What is kept. A finished game is saved on the device (the players, what you
// picked each round, how many you called). The overview lists them as cards;
// opening one plays the game back, round by round, on its own.
//
// What is shared is only what goes in a party: five totals, a type, badges and
// a name. No merchants, no wires, no vendors. A finished game can be posted as
// a picture (`partyFacts`, drawn by share.js): the names, each player's card
// and title, and how many you called.

import { friends, TYPES } from './data.js';
import { usd, usdShort, num, esc, digitize, ease } from './util.js';

// `move` is how the cards answer on stage (shot `podium` in shots.js).
const ROUNDS = [
  { key: 'spend', ask: 'Who moved the most?', fmt: usdShort, move: 'rise', award: 'The Heavyweight', why: (v) => `${usdShort(v)} moved` },
  { key: 'cards', ask: 'Who issued the most cards?', fmt: num, move: 'stack', award: 'The Card Minter', why: (v) => `${num(v)} cards issued` },
  { key: 'miles', ask: 'Whose money travelled furthest?', fmt: (v) => `${num(v)} mi`, move: 'glide', award: 'The Long Hauler', why: (v) => `${num(v)} miles from home` },
  { key: 'hours', ask: 'Who spent the longest in Slash?', fmt: (v) => `${num(v)} hrs`, move: 'wind', award: 'The Regular', why: (v) => `${num(v)} hours inside` },
  { key: 'returned', ask: 'Who got the most back?', fmt: usd, move: 'flip', award: 'The Collector', why: (v) => `${usd(v)} came back` },
];
const KEYS = ROUNDS.map((r) => r.key);
const ME = 'slashed.me';            // { name, seed }: who this device is in a party
const STORE = 'slashed.party';      // people who joined by link
const GAMES = 'slashed.parties';    // finished games, newest first
const NAME_MAX = 18;

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (_) { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* private mode: it just won't persist */ } };

// ------------------------------------------------------------------ emblems
// Beside a name: who this player is, the way their Slashed would put it. Each
// is a small plate of the same dark metal as the cards in the overview, with a
// mark cut into it in gold and one or two words. An emblem is [kind, value];
// the first is always the player's type, and every type has a mark of its own.
// Marks are drawn on a 12-unit square: lines by default, `class="f"` for solid.

const BADGE = {
  type: (v) => (TYPES[v] ? TYPES[v].name : TYPES.operator.name),
  rank: (v) => `Top ${v}%`,
  hour: (v) => ['Early bird', '9 to 5', 'Night owl'][v] || '9 to 5',
  reach: (v) => `${v} countries`,
  agents: () => 'Agent-run',
  since: (v) => `Since ${v}`,
};
const KIND = {
  globetrotter: '<circle cx="6" cy="6" r="4.4"/><path d="M1.6 6h8.8M6 1.6c-2.1 2.5-2.1 6.3 0 8.8M6 1.6c2.1 2.5 2.1 6.3 0 8.8"/>',   // a globe
  admachine: '<circle cx="6" cy="6" r="4.4"/><circle class="f" cx="6" cy="6" r="1.6"/>',                                        // a target
  saas: '<rect x="1.7" y="1.7" width="3.5" height="3.5" rx=".9"/><rect x="6.8" y="1.7" width="3.5" height="3.5" rx=".9"/><rect x="1.7" y="6.8" width="3.5" height="3.5" rx=".9"/><rect class="f" x="6.8" y="6.8" width="3.5" height="3.5" rx=".9"/>',   // a shelf of apps
  nightshift: '<path d="M10 7.4A4.5 4.5 0 0 1 4.6 2 4.5 4.5 0 1 0 10 7.4z"/>',                                                   // a moon
  rocket: '<path d="M3.9 8.1 9.6 2.4M5.5 2.4h4.1v4.1M2.2 9.8l.5-.5"/>',                                                          // up and to the right
  operator: '<path d="M6 1.5 9.9 3.75v4.5L6 10.5 2.1 8.25v-4.5z"/><circle class="f" cx="6" cy="6" r="1.3"/>',                    // a nut: the machine runs
};
const HOURS = [
  '<path d="M1.4 8.7h9.2M3.5 8.7a2.5 2.5 0 0 1 5 0M6 2.4v1.3M2.6 4.3l.9.9M9.4 4.3l-.9.9"/>',     // the sun coming up
  '<circle cx="6" cy="6" r="4.4"/><path d="M6 3.4V6l1.9 1.2"/>',                                 // a clock
  '<path d="M9 8.3A4.2 4.2 0 0 1 3.8 3.1 4.2 4.2 0 1 0 9 8.3z"/><circle class="f" cx="8.9" cy="2.9" r=".95"/>',   // a moon and a star
];
const GLYPH = {
  type: (v) => KIND[v] || KIND.operator,
  rank: () => '<path d="M2.6 6.2 6 2.8l3.4 3.4M2.6 9.6 6 6.2l3.4 3.4"/>',                                  // stripes
  hour: (v) => HOURS[v] || HOURS[1],
  reach: () => '<path d="M6 10.6C3.6 8 2.5 6.4 2.5 4.9a3.5 3.5 0 0 1 7 0C9.5 6.4 8.4 8 6 10.6z"/><circle class="f" cx="6" cy="4.9" r="1.15"/>',   // a pin on a map
  agents: () => '<path class="f" d="M6 1 7.3 4.7 11 6 7.3 7.3 6 11 4.7 7.3 1 6 4.7 4.7z"/>',               // a spark
  since: () => '<path class="f" d="M7.3 1.5h2.5L4.7 10.5H2.2z"/>',                                         // the slash
};
const cleanBadges = (list, type) => {
  const out = (Array.isArray(list) ? list : []).filter((b) => Array.isArray(b) && BADGE[b[0]] && b[0] !== 'type').slice(0, 2)
    .map(([k, v]) => [k, Math.max(0, Math.min(9999, Number(v) || 0))]);
  return [['type', type], ...out];
};
/** A player's emblems; `marks` leaves only the marks, on smaller plates (for under a card). */
const badges = (p, marks = false) => `<span class="bdgs${marks ? ' marks' : ''}">${(p.badges || [['type', p.type]]).map(([k, v], j) =>
  `<span class="bdg k-${k}" style="--j:${j}" title="${esc(BADGE[k](v))}"><svg viewBox="0 0 12 12" aria-hidden="true">${GLYPH[k](v)}</svg><em>${esc(BADGE[k](v))}</em></span>`).join('')}</span>`;

// ------------------------------------------------------------------ players

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

/**
 * A made-up year for one player: plausible figures around the demo account's,
 * a type, and badges. The same seed always gives the same year.
 */
export function spoof(Y, seed) {
  const r = rng(hash(seed));
  const far = Y.countries.length ? Y.countries[0].miles : 6000;
  const k = () => 0.42 + r() * 1.36;
  const ids = Object.keys(TYPES);
  const type = ids[Math.floor(r() * ids.length)];
  const more = [['rank', [1, 2, 3, 4, 5, 8, 10, 15, 20][Math.floor(r() * 9)]], ['hour', Math.floor(r() * 3)], ['reach', 3 + Math.floor(r() * 38)], ['agents', 1], ['since', Y.year - 1 - Math.floor(r() * 5)]];
  for (let i = more.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [more[i], more[j]] = [more[j], more[i]]; }
  return {
    type, badges: [['type', type], ...more.slice(0, 2)],
    spend: Math.round((Y.spend * k()) / 1000) * 1000, cards: Math.max(3, Math.round(Y.cards * k())), miles: Math.round(far * (0.25 + r() * 1.2)),
    hours: Math.max(4, Math.round(Y.hoursIn * k())), returned: Math.round(Y.returned * k()),
  };
}

const me = () => read(ME, null);
const setMe = (name) => { const m = me() || { seed: Math.random().toString(36).slice(2, 10) }; m.name = name; write(ME, m); return m; };
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/** A player, as text that fits in a link. */
export function encodePlayer(p) {
  const raw = JSON.stringify([p.name, p.type, ...KEYS.map((k) => Math.round(p[k] || 0)), (p.badges || []).filter((b) => b[0] !== 'type')]);
  return btoa(unescape(encodeURIComponent(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** …and back. Returns null for anything that is not a player. */
export function decodePlayer(code) {
  try {
    const raw = decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/'))));
    const a = JSON.parse(raw);
    if (!Array.isArray(a) || typeof a[0] !== 'string' || a.length < 2 + KEYS.length) return null;
    const type = TYPES[a[1]] ? a[1] : 'operator';
    const p = { id: `j-${code.slice(0, 10)}`, name: tidy(a[0]) || 'Guest', type, joined: true, badges: cleanBadges(a[2 + KEYS.length], type) };
    KEYS.forEach((k, i) => { p[k] = Math.max(0, Number(a[2 + i]) || 0); });
    return p;
  } catch (_) { return null; }
}

const saved = () => read(STORE, []);

/** Remember someone who joined by link. */
export function addJoined(p) {
  write(STORE, saved().filter((x) => x.id !== p.id).concat(p).slice(-5));
}

// ------------------------------------------------------------------ games played

/** Finished games on this device, newest first. */
export const savedGames = () => read(GAMES, []).filter((g) => g && Array.isArray(g.players) && g.players.length > 1);

const day = (at) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const others = (g) => g.players.filter((p) => !p.you).map((p) => p.name);

/** Games as cards for the overview (the same metal cards the chapters use). */
export function partyCards(list) {
  return `<div class="cc-grid">${list.map((g, i) => {
    const big = `${g.right} of ${ROUNDS.length}`, who = others(g);
    return `
    <button class="cc" data-act="replay" data-id="${esc(g.id)}" style="--i:${i};--len:${Math.max(5, big.length)}" aria-label="Party on ${esc(day(g.at))} with ${esc(who.join(', '))}: you called ${esc(big)}. Watch it again.">
      <span class="cc-k"><i class="eng-g">${esc(day(g.at))}</i><span class="eng">${esc(who[0] || 'Party')}${who.length > 1 ? ` +${who.length - 1}` : ''}</span></span>
      <b class="cc-v eng">${esc(big)}</b>
    </button>`;
  }).join('')}</div>`;
}

/** Who leaves with which title: the round each won, or came closest to winning; no title twice while others are left. */
function titles(players) {
  const taken = new Set();
  return players.map((p) => {
    let best = null;
    for (const R of ROUNDS) {
      const max = Math.max(...players.map((x) => x[R.key] || 0), 1);
      const score = (p[R.key] || 0) / max - (taken.has(R.key) ? 0.25 : 0);
      if (!best || score > best.score) best = { R, score };
    }
    taken.add(best.R.key);
    return { p, R: best.R };
  });
}

/**
 * A finished game as its share poster needs it (share.js draws it). Only this leaves the device: the names
 * people chose, their types, the title each left with and the one figure behind it, how many rounds each
 * won, and how many you called.
 */
export function partyFacts(game, year) {
  const P = game.players, won = P.map(() => 0);
  for (const R of ROUNDS) { const v = P.map((p) => p[R.key] || 0); won[v.indexOf(Math.max(...v))]++; }
  const said = game.right >= ROUNDS.length ? `all ${ROUNDS.length}` : game.right > 0 ? `${game.right} of ${ROUNDS.length}` : 'none';
  return {
    year, day: day(game.at), head: `I called ${said}.`, caption: `Slashed Party: I called ${said}. #Slashed${year}`,
    rows: titles(P).map(({ p, R }, k) => ({ name: p.name, you: !!p.you, type: TYPES[p.type] ? p.type : 'operator', title: R.award, why: R.why(p[R.key] || 0), won: won[k] })),
  };
}

// ------------------------------------------------------------------ the game

export class Party {
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    this.stage = null;
    this.active = false;
    this.tweens = [];
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.innerHTML = `
      <div class="party">
        <header class="party-top">
          <span class="party-step" aria-live="polite"></span>
        </header>

        <section class="party-name" data-phase="name">
          <p class="eyebrow">Slashed Party</p>
          <h2 class="party-h">What should we call you?</h2>
          <form class="party-form" novalidate>
            <input class="party-input" name="who" type="text" autocomplete="nickname" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="${NAME_MAX}" placeholder="Your name" aria-label="The name you go by in the party">
            <div class="actions"><button class="link gold" type="submit">Join</button></div>
          </form>
          <p class="party-note" aria-live="polite"></p>
        </section>

        <section class="party-lobby" data-phase="lobby">
          <p class="eyebrow">Slashed Party</p>
          <h2 class="party-h">See how your year compares.</h2>
          <ol class="party-roster"></ol>
          <div class="actions">
            <button class="link gold" data-act="start">Start</button>
            <button class="link" data-act="invite">Invite</button>
          </div>
          <p class="party-note" aria-live="polite"></p>
        </section>

        <section class="party-round" data-phase="round">
          <p class="eyebrow"></p>
          <h2 class="party-q"></h2>
          <p class="party-hint"></p>
          <div class="party-labels"></div>
          <div class="actions">
            <button class="link gold" data-act="next">Reveal</button>
          </div>
        </section>

        <section class="party-awards" data-phase="awards">
          <p class="eyebrow">Awards</p>
          <ol class="party-list"></ol>
          <p class="party-score"></p>
          <div class="actions">
            <button class="link gold" data-act="again">Again</button>
            <button class="link" data-act="share">Share</button>
            <button class="link" data-act="close">Done</button>
          </div>
        </section>
      </div>
`;
    const $ = (s) => root.querySelector(s);
    this.el = {
      step: $('.party-step'), form: $('.party-form'), input: $('.party-input'), hello: $('.party-name .party-note'),
      roster: $('.party-roster'), note: $('.party-lobby .party-note'),
      kicker: $('.party-round .eyebrow'), q: $('.party-q'), hint: $('.party-hint'),
      labels: $('.party-labels'), next: $('[data-act="next"]'),
      list: $('.party-list'), score: $('.party-score'), awardsK: $('.party-awards .eyebrow'),
    };
    this.bind();
  }

  bind() {
    const r = this.root;
    let down = null;
    r.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, input')) down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    r.addEventListener('pointerup', (e) => {
      if (!down) return;
      const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12 && performance.now() - down.t < 450;
      down = null;
      if (tap && this.stage && this.phase === 'round' && !this.replay) this.stage.tapAt(e.clientX, e.clientY);
    });
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose();
      else if (a === 'start') this.round(0, true);
      else if (a === 'again') (this.replay ? this.watch(this.replay) : this.round(0, true));
      else if (a === 'invite') this.invite();
      else if (a === 'share') { const game = this.replay || this.last; if (game && this.cb.onShare) this.cb.onShare(partyFacts(game, this.Y.year)); }
      else if (a === 'rename') this.askName();
      else if (a === 'next') this.advance(true);
      else if (a === 'guess' && !this.replay) this.guess(Number(b.dataset.i));
    });
    this.el.form.addEventListener('submit', (e) => { e.preventDefault(); this.join(); });
    window.addEventListener('keydown', (e) => {
      if (!this.active || document.querySelector('.sheet-backdrop')) return;
      if (e.key === 'Escape') return this.cb.onClose();
      if (e.target === this.el.input) return;                       // typing a name: Enter is the form's
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
        if (e.target.closest && e.target.closest('button') && e.key !== 'ArrowRight') return;   // a focused button answers for itself
        e.preventDefault();
        if (this.phase === 'lobby') this.round(0, true); else this.advance(true);
      }
    });
  }

  attach(stage) {
    this.stage = stage;
    stage.on('focus', (d) => { if (this.active && !this.replay && d && d.pick != null) this.guess(d.pick); });
    if (this.active) this.setStage();
  }

  /** Open the party; `watch` (a saved game's id) plays that game back instead. */
  open(Y, { watch = null } = {}) {
    this.Y = Y;
    this.active = true;
    this.replay = null;
    this.phase = null;
    this.root.classList.remove('leaving', 'turn', 'shown', 'replay');
    this.right = 0;
    const game = watch ? savedGames().find((g) => g.id === watch) : null;
    if (game) return this.watch(game);
    this.seat();
    const m = me();
    if (m && m.name) this.lobby(); else this.askName();
  }

  /** What the slash in the corner offers at the party (menu.js): Ask, and the other ways through the year. */
  menuModel() {
    const cb = this.cb;
    return {
      actions: cb.onAsk ? [{ label: 'Ask about your year', fn: () => cb.onAsk() }] : [],
      links: [
        ...(cb.onReel ? [{ label: 'The reel', fn: () => cb.onReel() }] : []),
        ...(cb.onStory ? [{ label: 'Story', fn: () => cb.onStory() }] : []),
        { label: 'Overview', fn: () => cb.onClose() },
      ],
    };
  }

  close() {
    this.active = false;
    this.tweens = [];
    this.replay = null;
    this.wait = null;
    clearTimeout(this.swapT); clearTimeout(this.turnT);
    this.el.input.blur();
  }

  /** Who is playing: you, anyone who joined by link, and stand-ins up to three. */
  seat() {
    const m = me() || { name: '', seed: 'nobody' };
    const you = { id: 'you', you: true, name: m.name || 'You', ...spoof(this.Y, `me:${m.seed}`) };
    const joined = saved().map((p) => ({ ...p, badges: cleanBadges(p.badges, p.type) }));
    const fill = friends(this.Y).slice(0, Math.max(0, 2 - joined.length))
      .map((f) => ({ ...f, badges: [['type', f.type], ...spoof(this.Y, f.id).badges.slice(1)] }));
    this.players = [you, ...joined, ...fill].slice(0, 6);
  }

  /** One screen at a time: the one that is up leaves first, then the next rises. */
  setPhase(p) {
    const was = this.phase;
    this.phase = p;
    clearTimeout(this.swapT);
    const swap = () => { this.root.dataset.phase = p; this.root.classList.remove('leaving'); };
    if (!was || was === p || this.reduced) return swap();
    this.root.classList.add('leaving');
    this.swapT = setTimeout(swap, 240);
  }

  /** The row of cards, back in line. It stands higher on the screens that have a list under it. */
  setStage() {
    const S = this.stage, parked = this.phase !== 'round';
    if (!S) return;
    if (S.shotName !== 'podium' || S.pending || S.state.n !== this.players.length) S.go('podium', { count: this.players.length, parked });
    else { S.shot.show(S, null); S.shot.park(S, parked); }
  }

  // ---------------------------------------------------------------- name

  askName() {
    const m = me();
    this.setPhase('name');
    this.el.step.textContent = '';
    this.el.input.value = (m && m.name) || '';
    const guest = saved().slice(-1)[0];
    this.el.hello.textContent = guest ? `${guest.name} is waiting. Everyone plays with a made-up year for now.` : 'Everyone plays with a made-up year for now.';
    this.setStage();
    // A pointer that can hover has a keyboard under it: take the name straight away. (On a phone the
    // keyboard would cover the page before it has been seen; there the field waits for a tap.)
    if (typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches) setTimeout(() => { if (this.active && this.phase === 'name') this.el.input.focus({ preventScroll: true }); }, 420);
  }

  join() {
    const name = tidy(this.el.input.value);
    if (!name) {
      this.el.hello.textContent = 'Any name will do.';
      this.el.input.focus({ preventScroll: true });
      return;
    }
    setMe(name);
    this.el.input.blur();
    this.seat();
    this.lobby();
  }

  // ---------------------------------------------------------------- lobby

  lobby() {
    this.setPhase('lobby');
    this.el.step.textContent = '';
    this.el.note.textContent = '';
    // A full table has a line each: the name, then the plates with their marks alone.
    const dense = this.players.length > 4;
    this.el.roster.classList.toggle('dense', dense);
    this.el.roster.innerHTML = this.players.map((p, i) => `
      <li style="--i:${i}">
        ${p.you ? `<button class="pr-n" data-act="rename" aria-label="${esc(p.name)}. Change your name">${esc(p.name)}</button>` : `<b class="pr-n">${esc(p.name)}</b>`}
        <span class="pr-r">${p.you ? 'You' : p.joined ? 'Joined' : 'Stand-in'}</span>
        ${badges(p, dense)}
      </li>`).join('');
    this.setStage();
  }

  async invite() {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('join', encodePlayer(this.players[0]));
    const link = url.toString();
    try {
      await navigator.clipboard.writeText(link);
      this.el.note.textContent = 'Link copied. Whoever opens it gets you in their party; ask for theirs back.';
    } catch (_) {
      this.el.note.innerHTML = `Send this link: <span class="party-link">${esc(link)}</span>`;
    }
  }

  // ---------------------------------------------------------------- rounds

  /** The names under the cards: built once for a table of players, then only their figures change. */
  labels() {
    const sig = this.players.map((p) => p.id + p.name).join('|');
    if (this.labelsFor !== sig) {
      this.labelsFor = sig;
      this.el.labels.style.setProperty('--n', this.players.length);
      this.el.labels.innerHTML = this.players.map((p, k) => `
        <button class="pl" data-act="guess" data-i="${k}" aria-label="${esc(p.name)}"><b class="pl-v">&nbsp;</b><span class="pl-n">${esc(p.name)}</span>${badges(p, true)}</button>`).join('');
    }
    this.el.labels.querySelectorAll('.pl').forEach((b) => { b.classList.remove('picked', 'won'); b.querySelector('.pl-v').innerHTML = '&nbsp;'; });
  }

  /** Ask round `i`. */
  round(i, fresh = false) {
    if (!this.players) return;                                 // nobody seated yet (the party has never opened)
    if (fresh) { this.right = 0; this.picks = []; }
    const turning = this.phase === 'round' && !fresh && !this.reduced;   // the next question, on the same screen
    this.i = i;
    this.picked = -1;
    this.revealed = false;
    this.after = null;
    this.tweens = [];
    const R = ROUNDS[i];
    this.cb.onRound && this.cb.onRound(i);
    this.root.classList.toggle('replay', !!this.replay);
    const fill = () => {
      this.root.classList.remove('shown', 'turn');
      this.el.step.textContent = `${this.replay ? 'Replay · ' : ''}${i + 1} / ${ROUNDS.length}`;
      this.el.kicker.textContent = this.replay ? `${day(this.replay.at)} · Round ${i + 1}` : `Round ${i + 1}`;
      this.el.q.textContent = R.ask;
      this.el.hint.textContent = this.replay ? '' : 'Pick who you think it is.';
      this.el.next.textContent = this.replay ? 'Next' : 'Reveal';
      this.labels();
      this.el.q.classList.remove('in'); void this.el.q.offsetWidth; this.el.q.classList.add('in');
    };
    clearTimeout(this.turnT);
    if (turning) { this.root.classList.add('turn'); this.turnT = setTimeout(fill, 260); } else fill();
    this.setPhase('round');
    this.setStage();
    if (this.replay) this.wait = 2.0;                              // a replay moves itself along (see tick)
  }

  guess(k, shown = false) {
    if (this.phase !== 'round' || this.revealed || !this.players[k]) return;
    this.picked = k;
    if (this.stage && this.stage.shotName === 'podium' && !this.stage.pending) this.stage.state.pick = k;
    this.el.labels.querySelectorAll('.pl').forEach((b, j) => b.classList.toggle('picked', j === k));
    this.el.hint.textContent = shown ? `You said ${this.players[k].name}.` : `You say ${this.players[k].name}.`;
  }

  /** Count every player's number up, let the cards answer, name the winner. */
  reveal() {
    const R = ROUNDS[this.i];
    const vals = this.players.map((p) => p[R.key] || 0);
    const max = Math.max(...vals, 1);
    const win = vals.indexOf(Math.max(...vals));
    this.revealed = true;
    if (!this.replay) this.picks[this.i] = this.picked;
    this.root.classList.add('shown');
    if (this.stage && this.stage.shotName === 'podium' && !this.stage.pending) this.stage.shot.show(this.stage, vals.map((v) => v / max), win, R.move);
    const out = this.el.labels.querySelectorAll('.pl-v');
    vals.forEach((v, k) => this.tweens.push({ el: out[k], to: v, fmt: R.fmt, t: 0, dur: 1.5, done: false }));
    this.el.next.textContent = this.i < ROUNDS.length - 1 ? 'Next' : 'Awards';
    this.after = () => {
      this.el.labels.querySelectorAll('.pl').forEach((b, j) => b.classList.toggle('won', j === win));
      const name = this.players[win].you ? 'It was you' : this.players[win].name;
      if (this.picked === win) { if (!this.replay) this.right++; this.el.hint.textContent = `${name}. You called it.`; }
      else this.el.hint.textContent = this.picked < 0 ? `${name}.` : `${name}. Not this time.`;
      if (!this.replay && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(this.picked === win ? [14, 40, 14] : 10);
    };
  }

  /** One step on. In a replay the steps are: show what was picked, reveal, move on. */
  advance(byHand = false) {
    if (this.phase !== 'round' || this.root.classList.contains('turn')) return;
    if (this.replay) {
      const pick = this.replay.picks[this.i];
      if (!this.revealed && this.picked < 0 && pick >= 0 && !byHand) { this.guess(pick, true); this.wait = 1.3; return; }
      if (!this.revealed) { if (pick >= 0 && this.picked < 0) this.guess(pick, true); this.reveal(); this.wait = 4.4; return; }
    } else if (!this.revealed) return this.reveal();
    if (this.tweens.some((t) => !t.done)) return;              // let the count finish
    if (this.i < ROUNDS.length - 1) this.round(this.i + 1);
    else this.awards();
  }

  /** Everyone leaves with a title: the round they won, or came closest to winning. */
  awards() {
    this.setPhase('awards');
    this.wait = null;
    this.el.step.textContent = this.replay ? 'Replay' : '';
    this.el.awardsK.textContent = this.replay ? `Awards · ${day(this.replay.at)}` : 'Awards';
    const rows = titles(this.players);
    this.el.list.innerHTML = rows.map(({ p, R }, i) => `
      <li class="${p.you ? 'you' : ''}" style="--i:${i}"><span class="aw-n">${esc(p.name)}${badges(p, true)}</span><b class="aw-t">${esc(R.award)}</b><span class="aw-w">${esc(R.why(p[R.key] || 0))}</span></li>`).join('');
    this.el.list.style.setProperty('--n', rows.length);
    this.el.list.classList.toggle('dense', rows.length > 4);   // a full table: the title says it, the figure behind it stays off
    const right = this.replay ? this.replay.right : this.right;
    this.el.score.textContent = `You called ${right} of ${ROUNDS.length}.`;
    if (!this.replay) this.keep();
    const S = this.stage;
    if (S && S.shotName === 'podium' && !S.pending) {
      S.shot.show(S, this.players.map((p) => (p.you ? 0.55 : 0.25)), this.players.findIndex((p) => p.you), 'rise');
      S.shot.park(S, true);
    }
  }

  /** Save the game that just ended, so it can be watched again from the overview. */
  keep() {
    const at = Date.now();
    const game = {
      id: at.toString(36), at, right: this.right, picks: ROUNDS.map((_, i) => (this.picks[i] ?? -1)),
      players: this.players.map((p) => ({ id: p.id, you: !!p.you, joined: !!p.joined, name: p.name, type: p.type, badges: p.badges, ...Object.fromEntries(KEYS.map((k) => [k, p[k] || 0])) })),
    };
    write(GAMES, [game, ...savedGames()].slice(0, 12));
    this.last = game;
  }

  /** Play a saved game back: the same table, the same picks, moving on by itself. Next skips ahead. */
  watch(game) {
    this.replay = game;
    this.players = game.players.map((p) => ({ ...p, badges: cleanBadges(p.badges, TYPES[p.type] ? p.type : 'operator') }));
    this.labelsFor = null;
    this.round(0, true);
  }

  tick(dt) {
    if (!this.active) return;
    // Numbers count up together; the verdict waits for them.
    let running = false, landed = false;
    for (const tw of this.tweens) {
      if (tw.done) continue;
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur), e = ease.outCubic(p);
      tw.el.innerHTML = digitize(tw.fmt(tw.to * e));
      // They count as one: one set of ticks between them, one note when they are all in.
      const k = Math.floor(e * 14);
      if (k > (tw.k || 0)) { tw.k = k; if (p < 1) this.cb.onStep && this.cb.onStep(e); }
      if (p >= 1) { tw.done = true; landed = true; } else running = true;
    }
    if (landed && !running) this.cb.onLand && this.cb.onLand();
    if (this.after && this.revealed && !running && this.tweens.length) { this.after(); this.after = null; }
    // A replay keeps its own time.
    if (this.replay && this.phase === 'round' && this.wait != null) {
      this.wait -= dt;
      if (this.wait <= 0) { this.wait = 0.4; this.advance(); }   // a step that could not be taken yet is tried again shortly
    }
    // Each player's name sits under their card.
    const S = this.stage;
    if (this.phase === 'round' && this.root.dataset.phase === 'round' && S && S.shotName === 'podium' && !S.pending && S.state.under) {
      const off = this.el.labels.getBoundingClientRect();
      this.el.labels.querySelectorAll('.pl').forEach((b, k) => {
        const a = S.state.under[k];
        if (!a) return;
        const p = S.project(a[0], a[1], a[2]);
        b.style.transform = `translate3d(${(p.x - off.left).toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateX(-50%)`;
        b.classList.add('placed');
      });
    }
  }
}
