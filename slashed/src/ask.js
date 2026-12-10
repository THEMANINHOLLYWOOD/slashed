// Wrapped — Ask about your year.
//
// "Ask about your year" in the slash menu (menu.js) opens a small glass panel: a question in, and the answer
// written in as it comes. It knows only what the page knows: the year on screen, written out as plain text (every
// chapter, every row of the deep dive, last year's headline figures), sent with each question to /api/ask, which
// asks Claude on the server (api/ask.py). The key never reaches the page.
//
// An answer is a sentence and, most of the time, a small picture of the figures it is about (viz.js): columns,
// bars, a split bar, this year against the last. The picture can be touched, and a row of small buttons under it
// changes it in place. Under every answer are three ways on (further into it, somewhere else in the year, something
// to play or do), so the whole conversation can be had without typing: tap, look, tap. "Quiz me" hides the figures
// until one is picked. And it can do things, not only say them: open a chapter, start a party, Story or Spatial,
// change the camera, send a line to someone here.
//
// Where there is no model to reach (no key set, offline, a local preview) the same questions are answered on the
// device from the year itself (asklocal.js), pictures, ways on and all. With the model, what it wants drawn or done
// arrives after its words as small framed notes in the same stream (see `FRAME`, and api/ask.py).
//
// It opens inside the slash menu (menu.js `enter`): what the menu held fades out, the conversation and its box take
// the panel, and Back brings the menu's rows back. Where there is no slash menu (the overview's own ask handing a
// quiz over before there was one) it is a panel of its own: a sheet from the bottom on a phone, down the right on a
// wide screen.
// The conversation is kept on this device (localStorage, one per year, the last 40 messages) and comes back when
// the panel opens again; "Clear" in its corner forgets it.
//
// Removable: delete the `new Ask(...)` line and the `onAsk` callbacks in main.js and the menu stops offering it.
// This file loads its own stylesheet, ask.css.

import { YEARS, getYear, account } from './data.js';
import { chapters } from './chapters.js';
import { booksOf } from './dive.js';
import { esc, icon, eatClick, keyboardHeight } from './util.js';
import { mountViz, VIEW_IDS, FIGURE_IDS } from './viz.js';
import { posterOf, fromShow } from './sharepic.js';
import { openShare } from './share.js';
import { answerLocal, CHAPTERS, ANGLES } from './asklocal.js';
import { ic } from './icons.js';
import { fx } from './sound.js';

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../ask.css', import.meta.url).href;
document.head.appendChild(link);
// Until its sheet has arrived what it builds stays out of the page (unstyled, it would flash up).
const styled = new Promise((r) => { link.onload = link.onerror = r; });

const ENDPOINT = '/api/ask';
const MAX_CONTEXT = 38000;       // the server takes 40,000 characters of the year
const MAX_QUESTION = 400;
const MAX_TURN = 2000;
const HISTORY = 11;              // the server takes 12 messages; an odd count always starts with a question
const KEY = 'slashed.ask';       // this device's conversations, by year
const KEEP = 40;                 // messages kept per year (even: a kept conversation starts with a question)
const FRAME = '\u001e';          // what the server puts round a note that is not words: {"t":"show"|"paths"|"act", …}

const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
function keep(year, msgs) {
  try {
    const all = saved();
    if (msgs.length) all[year] = msgs.slice(-KEEP); else delete all[year];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (_) { /* private mode or full: it is kept for this visit only */ }
}
/** A kept conversation, if it is still one the server would take: turns alternating, starting with a question. */
function recall(year) {
  const m = saved()[year];
  if (!Array.isArray(m)) return [];
  const ok = m.every((x, i) => x && typeof x.content === 'string' && x.content && x.role === (i % 2 ? 'assistant' : 'user'));
  return ok && m.length % 2 === 0 ? m : [];
}

const up = ic('arrow-up', { w: 'regular' });

// ------------------------------------------------------------------ the year, as text

const plain = (v) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const fact = (f) => (f && typeof f === 'object' ? `${plain(f.k)} ${plain(f.v)}${f.s ? ` (${plain(f.s)})` : ''}` : plain(f));

/** Everything the page says about one year, in words, for the model to answer from. */
export function contextOf(Y) {
  // Someone's own year (own.js) never leaves the device: there is no context of it to send.
  if (Y && Y.own) throw new Error('own data stays on this device');
  const L = [];
  const hq = Y.hq || account.hq;
  L.push(`Business: ${plain(account.business)}, ${plain(Y.vertical || account.vertical)}${hq ? `, headquartered in ${plain(hq.city)}, ${plain(hq.country)}` : ''}.`);
  L.push(`Year: ${Y.year}.${Y.since ? ` Here since ${Y.since}.` : ''}`);
  for (const c of chapters(Y)) {
    if (c.id === 'thanks') continue;
    L.push('', `## ${plain(c.kicker)}: ${plain(c.big)}${c.unit ? ` ${c.unit}` : ''}`, plain(c.line));
    for (const s of c.small || []) L.push(plain(s));
    if (c.chip) L.push(plain(c.chip));
    if (c.parts) L.push('Mix: ' + c.parts.map((p) => `${plain(p.label)} ${Math.round(p.share * 100)}%`).join(', '));
    if (c.feats) for (const f of c.feats) L.push(`${plain(f.kicker)}: top ${f.pct}%. ${plain(f.line)}`);
    const B = booksOf(c, Y);
    if (!B) continue;
    L.push(`${plain(B.title)}: ${(B.sum || []).map(fact).join('; ')}.`);
    for (const r of B.rows || []) {
      const fs = (r.facts || []).map(fact).filter(Boolean);
      L.push(`- ${plain(r.name)}${r.sub ? ` (${plain(r.sub)})` : ''}: ${plain(r.value)}${r.tag ? ` [${plain(r.tag)}]` : ''}${fs.length ? `. ${fs.join('; ')}` : ''}`);
    }
  }
  // Last year's headline figures, so "how does this compare" has an answer.
  if (YEARS.includes(Y.year - 1)) {
    const P = getYear(Y.year - 1);
    L.push('', `## The year before (${P.year}), headline figures only`);
    for (const c of chapters(P)) if (c.id !== 'thanks' && c.big) L.push(`${plain(c.kicker)}: ${plain(c.big)}${c.unit ? ` ${c.unit}` : ''}. ${plain(c.line)}`);
  }
  let out = L.join('\n');
  if (out.length > MAX_CONTEXT) out = out.slice(0, out.lastIndexOf('\n', MAX_CONTEXT));
  return out;
}

/** Three ways in, so the first move needs no typing either: look, play, dig. */
function ways(Y) {
  return [
    { kind: 'See', label: 'The year in one picture', ask: YEARS.includes(Y.year - 1) ? `How does ${Y.year} compare to ${Y.year - 1}?` : `How did ${Y.year} go?` },
    { kind: 'Play', label: 'Guess your own numbers', ask: 'Quiz me on my year' },
    { kind: 'Dig', label: 'Where the money went', ask: 'Where did most of the money go?' },
  ];
}

/** A few questions the year can answer, to start from. */
function starters() {
  return ['What was my biggest month?', 'Which vendor did we pay the most?', 'How much came back to us?'];
}

/** What is kept as the answer when something was done and nothing said. */
const ACTED = { online: 'Here is who is on Wrapped right now.', message: 'Said.', invite: 'Bringing them into a party.' };

/** What a note from the server may ask for, checked before anything is drawn or done with it. */
function vet(f) {
  if (!f || typeof f !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  if (f.t === 'show') {
    if (VIEW_IDS.includes(f.view)) return { t: 'show', show: { view: f.view, focus: str(f.focus, 40), guess: f.guess === true, prompt: str(f.prompt, 80) } };
    if (FIGURE_IDS.includes(f.figure)) return { t: 'show', show: { figure: f.figure } };
    if (f.chart && Array.isArray(f.chart.items)) return { t: 'show', show: { chart: f.chart } };
    return null;
  }
  if (f.t === 'paths' && Array.isArray(f.items)) {
    const items = f.items.map((x) => ({ kind: str(x && x.kind, 12) || 'Next', label: str(x && x.label, 34), ask: str(x && x.ask, 160) })).filter((x) => x.label && x.ask).slice(0, 3);
    return items.length ? { t: 'paths', items } : null;
  }
  if (f.t === 'act') {
    const d = f.do;
    if (d === 'chapter') return CHAPTERS[f.chapter] ? { t: 'act', act: { do: d, chapter: f.chapter } } : null;
    if (d === 'angle') return ANGLES.includes(f.angle) ? { t: 'act', act: { do: d, angle: f.angle } } : null;
    if (d === 'message') return str(f.to, 40) && str(f.text, 200) ? { t: 'act', act: { do: d, to: str(f.to, 40), text: str(f.text, 200) } } : null;
    if (d === 'invite') return str(f.to, 40) ? { t: 'act', act: { do: d, to: str(f.to, 40) } } : null;
    if (['party', 'story', 'share', 'spatial', 'overview', 'online'].includes(d)) return { t: 'act', act: { do: d } };
  }
  // Asked from the overview (lens.js): a figure followed through the year, and the page arranged.
  if (f.t === 'track' && typeof f.series === 'string') return { t: 'track', track: { series: str(f.series, 20), name: str(f.name, 40), against: f.against === true, scale: ['day', 'week', 'month', 'quarter'].includes(f.scale) ? f.scale : 'month' } };
  if (f.t === 'lay') {
    const parts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => str(x, 20)).slice(0, 6) : []);
    return { t: 'lay', lay: { first: str(f.first, 20), hide: parts(f.hide), show: parts(f.show), reset: f.reset === true } };
  }
  return null;
}

let passing = null;
/**
 * POST a question to /api/ask. The server answers only a browser holding its pass (a cookie it sets on GET
 * /api/ask): the first question of a visit, or one after the pass ran out, comes back 401, so the page gets a pass
 * and asks again, once. agentchat.js asks through this too.
 */
export async function post(body, signal) {
  const send = () => fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal, credentials: 'same-origin' });
  const res = await send();
  if (res.status !== 401) return res;
  passing = passing || fetch(ENDPOINT, { credentials: 'same-origin', cache: 'no-store' }).finally(() => { passing = null; });
  await passing;
  return send();
}

/**
 * Ask the model on the server about a year: `context` (contextOf), the conversation so far (`messages`, ending with
 * the question), and where it is being asked from (`surface`: '' for this panel, 'overview' for the page's own box,
 * which may also have the page arranged). `say(words)` is called with all the words so far as they arrive.
 * Resolves { text, notes } (each note vetted); throws if it can't, with `final` (a question the server would not
 * take: say so) or `gone` (no model here: answer on the device from now on).
 */
export async function askServer({ context, messages, surface = '', signal, say = () => {} }) {
  const res = await post(JSON.stringify({ context, messages: messages.slice(-HISTORY).map(({ role, content }) => ({ role, content })), ...(surface ? { surface } : {}) }), signal);
  if (!res.ok) {
    const said = res.status === 404 || res.status === 405 ? '' : (await res.text()).trim();
    const err = new Error(said.length && said.length < 200 ? said : 'The chat isn’t set up yet.');
    // A question the server would not take is said back; anything else (no model, no room, no network) is
    // answered on the device instead.
    err.final = res.status === 400 || res.status === 403 || res.status === 413;
    err.gone = res.status === 404 || res.status === 405 || res.status === 503;
    throw err;
  }
  const rd = res.body.getReader(), dec = new TextDecoder();
  let raw = '';
  const words = () => raw.split(FRAME).filter((_, i) => i % 2 === 0).join('');
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    raw += dec.decode(value, { stream: true });
    say(words());
  }
  raw += dec.decode();
  const parts = raw.split(FRAME), notes = [];
  for (let i = 1; i < parts.length; i += 2) { try { const n = vet(JSON.parse(parts[i])); if (n) notes.push(n); } catch (_) { /* a note cut short: left out */ } }
  return { text: words().trim(), notes };
}

// ------------------------------------------------------------------ the panel

export class Ask {
  constructor(host) {
    this.open = false;
    this.Y = null;
    this.year = null;
    this.context = '';
    this.msgs = [];
    this.busy = false;
    this.pause = null;
    this.acts = null;                 // what it may do in the app (main.js hands these over with each show)
    this.offline = false;             // the server said there is no model here: answer on the device from now on
    this.mem = { seen: new Set(), last: null, quizzed: null, quizCount: 0 };   // what this conversation has covered

    const el = this.el = document.createElement('div');
    el.className = 'ask';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="ask-scrim" aria-hidden="true"></div>
      <section class="ask-panel" role="dialog" aria-modal="true" aria-label="Ask about your year">
        <header class="ask-head"><p class="eyebrow ask-k"></p><span class="ask-tools"><button class="ask-clear" type="button" hidden>Clear</button><button class="ask-x" aria-label="Close">${icon.close}</button></span></header>
        <div class="ask-body">
          <p class="ask-warn">Answers are AI-generated and may not be accurate. Don't take them as fact.</p>
          <div class="ask-log" aria-live="polite"></div>
          <form class="ask-form" autocomplete="off">
            <input class="ask-in" name="q" type="text" maxlength="${MAX_QUESTION}" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" spellcheck="true" aria-label="Your question">
            <button class="ask-send" type="submit" aria-label="Ask" disabled>${up}</button>
          </form>
        </div>
      </section>`;
    el.style.display = 'none';
    styled.then(() => el.style.removeProperty('display'));
    host.appendChild(el);
    this.panel = el.querySelector('.ask-panel');
    this.bodyEl = el.querySelector('.ask-body');     // the conversation and its box: in this panel, or in the menu's
    this.tools = el.querySelector('.ask-tools');
    this.host = null;                                // the slash menu, while it is open inside it
    this.kicker = el.querySelector('.ask-k');
    this.log = el.querySelector('.ask-log');
    this.form = el.querySelector('.ask-form');
    this.input = el.querySelector('.ask-in');
    this.sendBtn = el.querySelector('.ask-send');
    this.clearBtn = el.querySelector('.ask-clear');
    this.clearBtn.addEventListener('click', () => {
      if (this.busy) return;
      this.msgs = [];
      this.mem = { seen: new Set(), last: null, quizzed: null, quizCount: 0 };
      keep(this.year, []);
      this.render();
      this.input.focus({ preventScroll: true });
    });

    el.querySelector('.ask-scrim').addEventListener('pointerdown', (e) => { e.preventDefault(); this.hide(); eatClick(); });
    el.querySelector('.ask-x').addEventListener('click', () => this.hide());
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.send(this.input.value); });
    this.input.addEventListener('input', () => { this.sendBtn.disabled = this.busy || !this.input.value.trim(); });
    this.log.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) this.send(b.dataset.q); });
    // A quiz answered: what it was, and the score so far, said under it.
    this.log.addEventListener('vz-guess', (e) => {
      const t = e.target.closest('.ask-turn');
      if (!t || !e.detail) return;
      const s = this.mem.score = this.mem.score || { right: 0, of: 0 };
      s.of++;
      if (e.detail.right) s.right++;
      this.did(t, `${e.detail.right ? 'Got it' : `It was ${e.detail.answer}`}. ${s.right} of ${s.of} so far.`, e.detail.right ? 'said' : '');
    });
    // Following the answer down as it is written, unless they have scrolled up to read something.
    this.follow = true;
    this.log.addEventListener('scroll', () => { this.follow = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40; }, { passive: true });

    // While it is open the keys are its own: Esc closes it, and nothing reaches the view underneath (typing still types).
    window.addEventListener('keydown', (e) => {
      if (!this.open || this.host) return;           // (inside the menu the keys are the menu's: Esc is Back)
      // A share sheet over it has the keys while it is up: its Esc closes the sheet, not this.
      if (document.querySelector('#sheet-root .sheet-backdrop')) return;
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); }
      e.stopImmediatePropagation();
    }, true);

    // On a phone the keyboard covers the bottom of the screen: the sheet rides up on it.
    const vv = window.visualViewport;
    if (vv) {
      const kb = () => {
        const h = keyboardHeight();
        el.style.setProperty('--kb', `${h}px`);
        this.bodyEl.style.setProperty('--kb', `${h}px`);
        if (this.follow) this.log.scrollTop = this.log.scrollHeight;
      };
      vv.addEventListener('resize', kb);
      vv.addEventListener('scroll', kb);
    }
  }

  /**
   * Open on a year: `{ Y, pause, acts, menu }`. With `menu` (the slash menu) it opens inside it; without, as a panel of
   * its own, where pause(on) holds the view underneath while it is open (the menu does its own holding).
   */
  show({ Y, pause = null, acts = null, menu = null } = {}) {
    if (!Y || Y.own) return;                         // (someone's own year: Ask is off, main.js)
    this.acts = acts;
    if (this.year !== Y.year) {                      // another year: another conversation
      this.Y = Y;
      this.year = Y.year;
      this.context = contextOf(Y);
      this.msgs = recall(Y.year);
      this.mem = { seen: new Set(), last: null, quizzed: null, quizCount: 0 };
      this.ctrl && this.ctrl.abort();
      this.render();
    }
    this.kicker.textContent = `Ask · ${Y.year}`;
    this.input.placeholder = `Ask about ${Y.year}`;
    if (this.open && this.host === menu) return;
    if (this.open) this.hide();
    // Into the menu's panel (the Clear word with it, beside Back), or back in its own.
    const inside = !!menu && menu.enter({
      el: this.bodyEl, tools: this.clearBtn, kicker: `Ask · ${Y.year}`, label: 'Ask about your year', wide: true, fill: true,
      onLeave: () => this.left(),
    });
    this.host = inside ? menu : null;
    if (!inside) {
      if (this.bodyEl.parentNode !== this.panel) this.panel.appendChild(this.bodyEl);
      if (this.clearBtn.parentNode !== this.tools) this.tools.insertBefore(this.clearBtn, this.tools.firstChild);
      this.el.classList.add('on');
      this.el.setAttribute('aria-hidden', 'false');
      this.pause = pause;
      pause && pause(true);
    }
    this.open = true;
    this.bodyEl.classList.add('on');
    // A keyboard comes up by itself only where it doesn't cover the screen.
    if (matchMedia('(pointer: fine)').matches) setTimeout(() => this.open && this.input.focus({ preventScroll: true }), inside ? 320 : 120);
    this.log.scrollTop = this.msgs.length ? this.log.scrollHeight : 0;
  }

  hide() {
    if (!this.open) return;
    if (this.host) { this.host.hide(); return; }     // (the menu goes, and tells this it has been left)
    this.open = false;
    this.bodyEl.classList.remove('on');
    this.el.classList.remove('on');
    this.el.setAttribute('aria-hidden', 'true');
    this.input.blur();
    this.pause && this.pause(false);
    this.pause = null;
  }

  /** The menu went back to its own rows, or closed: the conversation is kept, and is here when it is opened again. */
  left() {
    this.open = false;
    this.host = null;
    this.input.blur();
    setTimeout(() => { if (!this.open) this.bodyEl.classList.remove('on'); }, 400);
  }

  /** What has been asked on this device, or (nothing yet) one line and three ways in. */
  render() {
    this.clearBtn.hidden = !this.msgs.length;
    if (this.msgs.length) {
      this.log.innerHTML = '';
      for (let i = 0; i + 1 < this.msgs.length; i += 2) {
        const t = this.turn(this.msgs[i].content), m = this.msgs[i + 1], last = i + 2 >= this.msgs.length;
        t.querySelector('.ask-a').textContent = m.content;
        t.classList.add('kept');
        if (m.show) this.draw(t, { ...m.show, guess: false });
        for (const d of Array.isArray(m.did) ? m.did : []) if (Array.isArray(d)) this.did(t, String(d[0]), String(d[1] || ''), false);
        if (last && Array.isArray(m.paths)) this.paths(t, m.paths);
      }
      this.log.scrollTop = this.log.scrollHeight;
      return;
    }
    this.log.innerHTML = `
      <div class="ask-hello">
        <h2>What do you want to know about <em>${this.Y.year}</em>?</h2>
        <p>Ask, or just tap. Every answer comes from your year in review.</p>
        <div class="ask-ways">${ways(this.Y).map((w, i) => `<button type="button" class="ask-way" style="--i:${i}" data-q="${esc(w.ask)}"><small>${esc(w.kind)}</small><span>${esc(w.label)}</span></button>`).join('')}</div>
        <ul class="ask-sugs">${starters(this.Y).map((q, i) => `<li style="--i:${i + 3}"><button type="button" data-q="${esc(q)}">${esc(q)}</button></li>`).join('')}</ul>
      </div>`;
  }

  /** One question and the place for its answer, at the end of the log. */
  turn(q) {
    const t = document.createElement('div');
    t.className = 'ask-turn';
    t.innerHTML = '<p class="ask-q"></p><p class="ask-a"></p>';
    t.querySelector('.ask-q').textContent = q;
    this.log.appendChild(t);
    return t;
  }

  /** The picture under an answer, with a way to share it. */
  draw(turn, show) {
    const el = document.createElement('div');
    turn.appendChild(el);
    let v = null;
    try { v = mountViz(el, this.Y, show); } catch (_) { el.remove(); return null; }
    if (v) this.shareable(el, show);
    return v;
  }

  /**
   * A small Share at the end of a picture's name line, where the picture may go out (sharepic.js decides: never
   * merchant names or wire amounts): it opens the share sheet with the picture as a graphic in the manner of
   * The brand's one-pagers. In a quiz it waits until the guess is in.
   */
  shareable(el, show) {
    const Y = this.Y, P = posterOf(Y, fromShow(Y, show));
    if (!P) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vz-share';
    b.innerHTML = `${icon.share}<span>Share</span>`;
    b.setAttribute('aria-label', `Share “${P.title}” as an image`);
    if (el.querySelector('.vz-body.hidden')) { b.hidden = true; el.addEventListener('vz-guess', () => { b.hidden = false; }, { once: true }); }
    b.addEventListener('click', (e) => { e.stopPropagation(); openShare({ Y, pic: P }); });
    el.classList.add('vz-sharing');
    el.appendChild(b);
  }

  /** Three ways on, under the newest answer only. */
  paths(turn, items) {
    this.log.querySelectorAll('.ask-paths').forEach((n) => n.remove());
    if (!items || !items.length) return;
    const el = document.createElement('div');
    el.className = 'ask-paths';
    el.innerHTML = items.slice(0, 3).map((p, i) => `<button type="button" class="ask-path" style="--i:${i}" data-q="${esc(p.ask)}"><small>${esc(p.kind || 'Next')}</small><span>${esc(p.label)}</span><i aria-hidden="true"></i></button>`).join('');
    turn.appendChild(el);
  }

  /** Other ways on, once something done has changed what comes next; kept with the conversation. */
  repath(turn, items) {
    this.paths(turn, items);
    const m = this.msgs[this.msgs.length - 1];
    if (m && m.role === 'assistant' && turn === this.log.querySelector('.ask-turn:last-child')) { m.paths = items; keep(this.year, this.msgs); }
  }

  /** A line saying what was done (or could not be), under an answer. */
  did(turn, text, cls = '', fresh = true) {
    const p = document.createElement('p');
    p.className = `ask-did${cls ? ` ${cls}` : ''}`;
    p.textContent = text;
    turn.insertBefore(p, turn.querySelector('.ask-paths'));
    if (!fresh) return p;
    if (this.follow) this.log.scrollTop = this.log.scrollHeight;
    // Kept with its answer, so the conversation reads the same when it is opened again.
    const m = this.msgs[[...this.log.querySelectorAll('.ask-turn')].indexOf(turn) * 2 + 1];
    if (m && m.role === 'assistant') { (m.did = m.did || []).push([text, cls]); if (m.did.length > 6) m.did.shift(); keep(this.year, this.msgs); }
    return p;
  }

  /** Do something in the app: the panel says what, and for a move elsewhere gets out of the way first. */
  async run(act, turn) {
    const A = this.acts || {};
    const leave = (fn) => setTimeout(() => { this.hide(); fn(); }, 950);
    const d = act.do;
    if (d === 'chapter' && A.chapter) leave(() => A.chapter(act.chapter));
    else if ((d === 'party' || d === 'story' || d === 'share' || d === 'spatial' || d === 'overview') && A[d]) leave(() => A[d]());
    else if (d === 'angle' && A.angle) A.angle(act.angle);
    else if (d === 'online' || d === 'message' || d === 'invite') {
      // The people are the ones on Wrapped now (presence.js, through main.js): nobody is made up, nobody answers by
      // script. Someone is brought into a party; words reach them there.
      const list = A.people ? A.people() : [];
      const back = { kind: 'Back', label: 'Back to my year', ask: ways(this.Y)[0].ask };
      const start = { kind: 'Go', label: 'Start a party', ask: 'Start a party' };
      if (d === 'online') {
        this.did(turn, list.length ? `On Wrapped now: ${list.slice(0, 5).map((p) => p.name).join(', ')}.` : 'Nobody else is on Wrapped right now.');
        this.repath(turn, list.length ? [{ kind: 'Play', label: `Bring ${list[0].name} into a party`, ask: `Invite ${list[0].name}` }, start, back] : [start, back]);
        return;
      }
      const want = String(act.to || '').trim().toLowerCase();
      const p = list.find((x) => String(x.name).toLowerCase() === want) || list.find((x) => want && String(x.name).toLowerCase().startsWith(want));
      if (!p) { this.did(turn, `“${act.to}” is not on Wrapped right now. Ask who’s on.`); return; }
      if (d === 'message') {
        const said = !!(A.say && A.say(p.id, act.text));
        this.did(turn, said ? `Said in the party: “${act.text}”` : `Words reach people in a party. Bring ${p.name} in, then say it there.`, said ? 'sent' : '');
        this.repath(turn, said ? [start, back] : [{ kind: 'Play', label: `Bring ${p.name} into a party`, ask: `Invite ${p.name}` }, back]);
      } else if (A.bring) {
        A.bring(p.id);
        this.did(turn, `Bringing ${p.name} into your party…`, 'sent');
        this.repath(turn, [{ kind: 'Go', label: 'Open the party', ask: 'Start a party' }, back]);
      }
    }
  }

  /** Ask the model on the server. Resolves { text, notes } as the words are typed out by `say`; throws if it can't. */
  remote(ctrl, say) {
    return askServer({ context: this.context, messages: this.msgs, signal: ctrl.signal, say });
  }

  async send(raw) {
    const q = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);
    if (!q || this.busy) return;
    this.input.value = '';
    this.busy = true;
    fx('send');
    this.sendBtn.disabled = true;
    this.form.classList.add('busy');
    const hello = this.log.querySelector('.ask-hello');
    if (hello) hello.remove();
    this.log.querySelectorAll('.ask-paths').forEach((n) => n.classList.add('used'));

    const turn = this.turn(q);
    const a = turn.querySelector('.ask-a');
    a.classList.add('wait');
    a.innerHTML = '<span class="ask-dots" aria-label="Thinking"><i></i><i></i><i></i></span>';
    this.follow = true;
    this.log.scrollTop = this.log.scrollHeight;

    this.msgs.push({ role: 'user', content: q });
    const ctrl = this.ctrl = new AbortController();
    const year = this.year;
    let text = '';
    let shown = 0, raf = 0, at = 0;
    // The words come in bursts; they are let out at an even pace, a little faster the further behind they are
    // (by the clock, not by the frame: a slow screen writes at the same speed as a fast one).
    const type = (now) => {
      raf = 0;
      if (shown >= text.length) { at = 0; return; }
      const frames = at ? Math.min(40, Math.max(1, (now - at) / 16.7)) : 1;
      at = now;
      shown = Math.min(text.length, shown + frames * (1 + (text.length - shown) / 10));
      a.textContent = text.slice(0, Math.floor(shown));
      const caret = document.createElement('span');
      caret.className = 'ask-caret';
      a.appendChild(caret);
      if (this.follow) this.log.scrollTop = this.log.scrollHeight;
      raf = requestAnimationFrame(type);
    };
    const say = (t) => {
      if (!t.trim()) return;
      // The points breathe until the first words arrive.
      if (a.classList.contains('wait')) { a.classList.remove('wait'); a.textContent = ''; fx('get'); }
      text = t.trimStart();
      if (!raf) raf = requestAnimationFrame(type);
    };
    const typed = () => new Promise((r) => { const wait = () => (shown >= text.length ? r() : requestAnimationFrame(wait)); wait(); });
    try {
      let out = null;
      if (!this.offline) {
        try {
          const got = await this.remote(ctrl, say);
          out = { text: got.text, show: null, paths: null, act: null };
          for (const n of got.notes) { if (n.t === 'show' && !out.show) out.show = n.show; else if (n.t === 'paths') out.paths = n.items; else if (n.t === 'act' && !out.act) out.act = n.act; }
          if (!out.text && (out.show || out.act)) out.text = out.act ? 'On it.' : 'Here it is.';
          if (!out.text) throw new Error('I couldn’t reach the answer just now. Try again.');
        } catch (err) {
          if (err.name === 'AbortError' || err.final) throw err;
          if (err.gone) this.offline = true;
          out = null;
        }
      }
      // No model to reach: answered here, from the year itself, after a beat (an answer that is instant reads as canned).
      if (!out) {
        out = answerLocal(q, this.Y, this.mem);
        await new Promise((r) => setTimeout(r, 420));
        if (ctrl.signal.aborted) throw Object.assign(new Error('gone'), { name: 'AbortError' });
        if (out.topic) { this.mem.seen.add(out.topic); this.mem.last = out.topic; }
        if (out.quiz) {
          const had = this.mem.quizSeen = this.mem.quizSeen || new Set();
          if (out.again) had.clear();              // they have had every one: round again
          had.add(out.topic);
          this.mem.quizzed = out.topic; this.mem.quizCount++;
        }
        if (!out.paths || !out.paths.length) out.paths = null;
      }
      if (!out.paths && !out.act) out.paths = answerLocal(q, this.Y, this.mem).paths;   // there are always ways on
      if (out.text) { say(out.text); text = out.text; await typed(); }
      a.classList.remove('wait');
      a.textContent = out.text;
      if (!out.text) a.remove();
      if (this.year !== year) return;
      if (out.show) this.draw(turn, out.show);
      if (out.paths) this.paths(turn, out.paths);
      if (out.act) this.run(out.act, turn);
      const kept = out.text || (out.act ? ACTED[out.act.do] || 'Done.' : '…');
      this.msgs.push({ role: 'assistant', content: kept.slice(0, MAX_TURN), ...(out.show && !out.show.chart ? { show: out.show } : {}), ...(out.paths ? { paths: out.paths } : {}) });
      keep(year, this.msgs);
      this.clearBtn.hidden = false;
      this.follow = true;
      requestAnimationFrame(() => turn.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    } catch (err) {
      if (raf) cancelAnimationFrame(raf);
      // A question with no answer is taken back, so the next one still follows an answer.
      if (this.year === year && this.msgs.length && this.msgs[this.msgs.length - 1].role === 'user') this.msgs.pop();
      if (err.name !== 'AbortError') {
        fx('no');
        a.classList.remove('wait');
        a.classList.add('err');
        a.textContent = err instanceof TypeError ? 'I couldn’t reach the answer just now. Try again.' : err.message;
      }
    } finally {
      if (this.ctrl === ctrl) this.ctrl = null;
      this.busy = false;
      this.form.classList.remove('busy');
      this.sendBtn.disabled = !this.input.value.trim();
    }
  }
}
