// Slashed Party: your year against other people's, played as a short game.
//
// Modelled on how Spotify's Wrapped Party plays: a lobby with whoever is in, a
// handful of rounds you can take in order, each a question ("who moved the
// most?") you answer by picking a player before the numbers count up and the
// cards rise, then a superlative for everyone at the end.
//
// How people join. A real party needs a room on a server; this build has none,
// so joining is done with links. "Invite" copies a link that carries your
// public numbers; anyone who opens it gets you as a player in their party, and
// sends theirs back the same way. Until two real players have joined, two
// made-up businesses fill the other seats so the game can be played.
//
// What is shared is only what a player chooses to put in a party: totals for
// the five rounds, a type and a name. No merchants, no wires, no vendors.

import { friends, asPlayer, TYPES } from './data.js';
import { usd, usdShort, num, esc, digitize, ease, soundSwitch } from './util.js';

const ROUNDS = [
  { key: 'spend', ask: 'Who moved the most?', fmt: usdShort, award: 'The Heavyweight', why: (v) => `${usdShort(v)} moved` },
  { key: 'cards', ask: 'Who issued the most cards?', fmt: num, award: 'The Card Minter', why: (v) => `${num(v)} cards issued` },
  { key: 'miles', ask: 'Whose money travelled furthest?', fmt: (v) => `${num(v)} mi`, award: 'The Long Hauler', why: (v) => `${num(v)} miles from home` },
  { key: 'hours', ask: 'Who spent the longest in Slash?', fmt: (v) => `${num(v)} hrs`, award: 'The Regular', why: (v) => `${num(v)} hours inside` },
  { key: 'returned', ask: 'Who got the most back?', fmt: usd, award: 'The Collector', why: (v) => `${usd(v)} came back` },
];
const KEYS = ROUNDS.map((r) => r.key);
const STORE = 'slashed.party';

/** A player, as text that fits in a link. */
export function encodePlayer(p) {
  const raw = JSON.stringify([p.name, p.type, ...KEYS.map((k) => Math.round(p[k] || 0))]);
  return btoa(unescape(encodeURIComponent(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** …and back. Returns null for anything that is not a player. */
export function decodePlayer(code) {
  try {
    const raw = decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/'))));
    const a = JSON.parse(raw);
    if (!Array.isArray(a) || typeof a[0] !== 'string' || a.length < 2 + KEYS.length) return null;
    const p = { id: `j-${code.slice(0, 10)}`, name: a[0].slice(0, 40), type: TYPES[a[1]] ? a[1] : 'operator', joined: true };
    KEYS.forEach((k, i) => { p[k] = Math.max(0, Number(a[2 + i]) || 0); });
    return p;
  } catch (_) { return null; }
}

const saved = () => { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (_) { return []; } };

/** Remember someone who joined by link. */
export function addJoined(p) {
  const list = saved().filter((x) => x.id !== p.id).concat(p).slice(-5);
  try { localStorage.setItem(STORE, JSON.stringify(list)); } catch (_) { /* private mode: the party just won't persist */ }
}

export class Party {
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    this.stage = null;
    this.active = false;
    this.tweens = [];
    root.innerHTML = `
      <div class="party">
        <header class="party-top">
          <button class="bare" data-act="close">Close</button>
          <span class="party-step" aria-live="polite"></span>
          ${soundSwitch()}
        </header>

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
            <button class="link" data-act="close">Done</button>
          </div>
        </section>
      </div>`;
    this.el = {
      step: root.querySelector('.party-step'), roster: root.querySelector('.party-roster'), note: root.querySelector('.party-note'),
      kicker: root.querySelector('.party-round .eyebrow'), q: root.querySelector('.party-q'), hint: root.querySelector('.party-hint'),
      labels: root.querySelector('.party-labels'), next: root.querySelector('[data-act="next"]'),
      list: root.querySelector('.party-list'), score: root.querySelector('.party-score'),
    };
    this.bind();
  }

  bind() {
    const r = this.root;
    let down = null;
    r.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    r.addEventListener('pointerup', (e) => {
      if (!down) return;
      const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12 && performance.now() - down.t < 450;
      down = null;
      if (tap && this.stage && this.phase === 'round') this.stage.tapAt(e.clientX, e.clientY);
    });
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose();
      else if (a === 'start' || a === 'again') this.round(0, true);
      else if (a === 'invite') this.invite();
      else if (a === 'next') this.advance();
      else if (a === 'guess') this.guess(Number(b.dataset.i));
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active || document.querySelector('.sheet-backdrop')) return;
      if (e.key === 'Escape') this.cb.onClose();
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.phase === 'lobby' ? this.round(0, true) : this.advance(); }
    });
  }

  attach(stage) {
    this.stage = stage;
    stage.on('focus', (d) => { if (this.active && d && d.pick != null) this.guess(d.pick); });
    if (this.active) this.setStage();
  }

  /** Who is playing: you, anyone who joined by link, and stand-ins up to three. */
  open(Y) {
    this.Y = Y;
    this.active = true;
    const you = asPlayer(Y);
    const joined = saved();
    const fill = friends(Y).slice(0, Math.max(0, 2 - joined.length));
    this.players = [you, ...joined, ...fill].slice(0, 6);
    this.right = 0;
    this.lobby();
  }

  close() {
    this.active = false;
    this.tweens = [];
  }

  setPhase(p) {
    this.phase = p;
    this.root.dataset.phase = p;
  }

  setStage() {
    if (!this.stage) return;
    if (this.stage.shotName !== 'podium' || this.stage.state.n !== this.players.length) this.stage.go('podium', { count: this.players.length });
    else this.stage.shot.show(this.stage, null);
  }

  lobby() {
    this.setPhase('lobby');
    this.el.step.textContent = '';
    this.el.note.textContent = '';
    this.el.roster.innerHTML = this.players.map((p, i) => `
      <li style="--i:${i}"><b>${esc(p.name)}</b><span>${p.you ? 'You' : p.joined ? 'Joined' : 'Stand-in'} · ${esc(TYPES[p.type].name)}</span></li>`).join('');
    this.setStage();
  }

  async invite() {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('join', encodePlayer(asPlayer(this.Y)));
    const link = url.toString();
    try {
      await navigator.clipboard.writeText(link);
      this.el.note.textContent = 'Link copied. Whoever opens it gets you in their party; ask for theirs back.';
    } catch (_) {
      this.el.note.innerHTML = `Send this link: <span class="party-link">${esc(link)}</span>`;
    }
  }

  /** Ask round `i`. */
  round(i, fresh = false) {
    if (fresh) this.right = 0;
    this.i = i;
    this.picked = -1;
    this.revealed = false;
    this.tweens = [];
    const R = ROUNDS[i];
    this.cb.onRound && this.cb.onRound(i);
    this.setPhase('round');
    this.root.classList.remove('shown');
    this.el.step.textContent = `${i + 1} / ${ROUNDS.length}`;
    this.el.kicker.textContent = `Round ${i + 1}`;
    this.el.q.textContent = R.ask;
    this.el.hint.textContent = 'Pick who you think it is.';
    this.el.next.textContent = 'Reveal';
    this.el.labels.innerHTML = this.players.map((p, k) => `
      <button class="pl" data-act="guess" data-i="${k}"><b class="pl-v">&nbsp;</b><span class="pl-n">${esc(p.name)}</span></button>`).join('');
    if (this.stage && this.stage.shot && this.stage.shotName === 'podium' && !this.stage.pending) this.stage.shot.show(this.stage, null);
    else this.setStage();
  }

  guess(k) {
    if (this.phase !== 'round' || this.revealed) return;
    this.picked = k;
    if (this.stage && this.stage.shotName === 'podium') this.stage.state.pick = k;
    this.el.labels.querySelectorAll('.pl').forEach((b, j) => b.classList.toggle('picked', j === k));
    this.el.hint.textContent = `You say ${this.players[k].name}.`;
  }

  /** Count every player's number up, raise the cards, name the winner. */
  reveal() {
    const R = ROUNDS[this.i];
    const vals = this.players.map((p) => p[R.key] || 0);
    const max = Math.max(...vals, 1);
    const win = vals.indexOf(Math.max(...vals));
    this.revealed = true;
    this.root.classList.add('shown');
    if (this.stage && this.stage.shotName === 'podium') this.stage.shot.show(this.stage, vals.map((v) => v / max), win);
    const out = this.el.labels.querySelectorAll('.pl-v');
    vals.forEach((v, k) => this.tweens.push({ el: out[k], to: v, fmt: R.fmt, t: 0, dur: 1.5, done: false }));
    this.el.next.textContent = this.i < ROUNDS.length - 1 ? 'Next' : 'Awards';
    this.after = () => {
      this.el.labels.querySelectorAll('.pl').forEach((b, j) => b.classList.toggle('won', j === win));
      const name = this.players[win].you ? 'You' : this.players[win].name;
      if (this.picked === win) { this.right++; this.el.hint.textContent = `${name}. You called it.`; }
      else this.el.hint.textContent = this.picked < 0 ? `${name}.` : `${name}. Not this time.`;
      if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(this.picked === win ? [14, 40, 14] : 10);
    };
  }

  advance() {
    if (this.phase !== 'round') return;
    if (!this.revealed) return this.reveal();
    if (this.tweens.some((t) => !t.done)) return;              // let the count finish
    if (this.i < ROUNDS.length - 1) this.round(this.i + 1);
    else this.awards();
  }

  /** Everyone leaves with a title: the round they won, or came closest to winning. */
  awards() {
    this.setPhase('awards');
    this.el.step.textContent = '';
    const taken = new Set();
    const rows = this.players.map((p) => {
      let best = null;
      for (const R of ROUNDS) {
        const max = Math.max(...this.players.map((x) => x[R.key] || 0), 1);
        const score = (p[R.key] || 0) / max - (taken.has(R.key) ? 0.25 : 0);
        if (!best || score > best.score) best = { R, score };
      }
      taken.add(best.R.key);
      return { p, R: best.R };
    });
    this.el.list.innerHTML = rows.map(({ p, R }, i) => `
      <li class="${p.you ? 'you' : ''}" style="--i:${i}"><span class="aw-n">${esc(p.name)}</span><b class="aw-t">${esc(R.award)}</b><span class="aw-w">${esc(R.why(p[R.key] || 0))}</span></li>`).join('');
    this.el.list.style.setProperty('--n', rows.length);
    this.el.score.textContent = `You called ${this.right} of ${ROUNDS.length}.`;
    if (this.stage && this.stage.shotName === 'podium') this.stage.shot.show(this.stage, this.players.map((p) => (p.you ? 0.55 : 0.25)), this.players.findIndex((p) => p.you));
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
      // The three count as one: one set of ticks between them, one note when they are all in.
      const k = Math.floor(e * 14);
      if (k > (tw.k || 0)) { tw.k = k; if (p < 1) this.cb.onStep && this.cb.onStep(e); }
      if (p >= 1) { tw.done = true; landed = true; } else running = true;
    }
    if (landed && !running) this.cb.onLand && this.cb.onLand();
    if (this.after && this.revealed && !running && this.tweens.length) { this.after(); this.after = null; }
    // Each player's name sits under their card.
    const S = this.stage;
    if (this.phase === 'round' && S && S.shotName === 'podium' && !S.pending && S.state.under) {
      const off = this.el.labels.getBoundingClientRect();
      this.el.labels.querySelectorAll('.pl').forEach((b, k) => {
        const a = S.state.under[k];
        if (!a) return;
        const p = S.project(a[0], a[1], a[2]);
        b.style.transform = `translate3d(${(p.x - off.left).toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateX(-50%)`;
      });
    }
  }
}
