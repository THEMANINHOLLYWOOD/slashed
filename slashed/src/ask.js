// Slashed — Ask about your year.
//
// "Ask about your year" in the slash menu (menu.js) opens a small glass panel: a question in, and the answer
// written in as it comes. It knows only what the page knows: the year on screen, written out as plain text (every
// chapter, every row of the deep dive, last year's headline figures), sent with each question to /api/ask, which
// asks Claude on the server (api/ask.py). The key never reaches the page.
//
// Phones get a sheet from the bottom that rides up on the keyboard; wide screens get a panel down the right.
// The conversation stays while the page is open, one per year.
//
// Removable: delete the `new Ask(...)` line and the `onAsk` callbacks in main.js and the menu stops offering it.
// This file loads its own stylesheet, ask.css.

import { YEARS, getYear, account } from './data.js';
import { chapters } from './chapters.js';
import { booksOf } from './dive.js';
import { esc, icon } from './util.js';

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

const up = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.5V5"/><path d="M6.5 10.5L12 5l5.5 5.5"/></svg>';

// ------------------------------------------------------------------ the year, as text

const plain = (v) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const fact = (f) => (f && typeof f === 'object' ? `${plain(f.k)} ${plain(f.v)}${f.s ? ` (${plain(f.s)})` : ''}` : plain(f));

/** Everything the page says about one year, in words, for the model to answer from. */
export function contextOf(Y) {
  const L = [];
  const hq = Y.hq || account.hq;
  L.push(`Business: ${plain(account.business)}, ${plain(Y.vertical || account.vertical)}${hq ? `, headquartered in ${plain(hq.city)}, ${plain(hq.country)}` : ''}.`);
  L.push(`Year: ${Y.year}.${Y.since ? ` On Slash since ${Y.since}.` : ''}`);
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

/** A few questions the year can answer, to start from. */
function starters(Y) {
  return [
    'What was my biggest month?',
    'Where did most of the money go?',
    YEARS.includes(Y.year - 1) ? `How does ${Y.year} compare to ${Y.year - 1}?` : 'Which vendor did we pay the most?',
    'How much came back to us?',
  ];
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

    const el = this.el = document.createElement('div');
    el.className = 'ask';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="ask-scrim" aria-hidden="true"></div>
      <section class="ask-panel" role="dialog" aria-modal="true" aria-label="Ask about your year">
        <header class="ask-head"><p class="eyebrow ask-k"></p><button class="ask-x" aria-label="Close">${icon.close}</button></header>
        <div class="ask-log" aria-live="polite"></div>
        <form class="ask-form" autocomplete="off">
          <input class="ask-in" name="q" type="text" maxlength="${MAX_QUESTION}" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" spellcheck="true" aria-label="Your question">
          <button class="ask-send" type="submit" aria-label="Ask" disabled>${up}</button>
        </form>
      </section>`;
    el.style.display = 'none';
    styled.then(() => el.style.removeProperty('display'));
    host.appendChild(el);
    this.panel = el.querySelector('.ask-panel');
    this.kicker = el.querySelector('.ask-k');
    this.log = el.querySelector('.ask-log');
    this.form = el.querySelector('.ask-form');
    this.input = el.querySelector('.ask-in');
    this.sendBtn = el.querySelector('.ask-send');

    el.querySelector('.ask-scrim').addEventListener('pointerdown', (e) => { e.preventDefault(); this.hide(); });
    el.querySelector('.ask-x').addEventListener('click', () => this.hide());
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.send(this.input.value); });
    this.input.addEventListener('input', () => { this.sendBtn.disabled = this.busy || !this.input.value.trim(); });
    this.log.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) this.send(b.dataset.q); });
    // Following the answer down as it is written, unless they have scrolled up to read something.
    this.follow = true;
    this.log.addEventListener('scroll', () => { this.follow = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40; }, { passive: true });

    // While it is open the keys are its own: Esc closes it, and nothing reaches the view underneath (typing still types).
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); }
      e.stopImmediatePropagation();
    }, true);

    // On a phone the keyboard covers the bottom of the screen: the sheet rides up on it.
    const vv = window.visualViewport;
    if (vv) {
      const kb = () => {
        const h = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
        el.style.setProperty('--kb', `${h}px`);
        if (this.follow) this.log.scrollTop = this.log.scrollHeight;
      };
      vv.addEventListener('resize', kb);
      vv.addEventListener('scroll', kb);
    }
  }

  /** Open on a year: `{ Y, pause }`, where pause(on) holds the view underneath while it is open. */
  show({ Y, pause = null } = {}) {
    if (!Y) return;
    if (this.year !== Y.year) {                      // another year: another conversation
      this.Y = Y;
      this.year = Y.year;
      this.context = contextOf(Y);
      this.msgs = [];
      this.ctrl && this.ctrl.abort();
      this.render();
    }
    this.kicker.textContent = `Ask · ${Y.year}`;
    this.input.placeholder = `Ask about ${Y.year}`;
    this.pause = pause;
    this.open = true;
    this.el.classList.add('on');
    this.el.setAttribute('aria-hidden', 'false');
    pause && pause(true);
    // A keyboard comes up by itself only where it doesn't cover the screen.
    if (matchMedia('(pointer: fine)').matches) setTimeout(() => this.open && this.input.focus({ preventScroll: true }), 120);
    this.log.scrollTop = this.log.scrollHeight;
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove('on');
    this.el.setAttribute('aria-hidden', 'true');
    this.input.blur();
    this.pause && this.pause(false);
    this.pause = null;
  }

  /** The empty state: one line and a few questions to start from. */
  render() {
    this.log.innerHTML = `
      <div class="ask-hello">
        <h2>What do you want to know about <em>${this.Y.year}</em>?</h2>
        <p>Answers come from your year on Slash.</p>
        <ul class="ask-sugs">${starters(this.Y).map((q, i) => `<li style="--i:${i}"><button type="button" data-q="${esc(q)}">${esc(q)}</button></li>`).join('')}</ul>
      </div>`;
  }

  async send(raw) {
    const q = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);
    if (!q || this.busy) return;
    this.input.value = '';
    this.busy = true;
    this.sendBtn.disabled = true;
    this.form.classList.add('busy');
    const hello = this.log.querySelector('.ask-hello');
    if (hello) hello.remove();

    const turn = document.createElement('div');
    turn.className = 'ask-turn';
    turn.innerHTML = `<p class="ask-q"></p><p class="ask-a wait"><span class="ask-dots" aria-label="Thinking"><i></i><i></i><i></i></span></p>`;
    turn.querySelector('.ask-q').textContent = q;
    this.log.appendChild(turn);
    this.follow = true;
    this.log.scrollTop = this.log.scrollHeight;
    const a = turn.querySelector('.ask-a');

    this.msgs.push({ role: 'user', content: q });
    const ctrl = this.ctrl = new AbortController();
    const year = this.year;
    let text = '';
    let shown = 0, raf = 0;
    // The words come in bursts; they are let out at an even pace, a little faster the further behind they are.
    const type = () => {
      raf = 0;
      if (shown >= text.length) return;
      shown = Math.min(text.length, shown + 1 + Math.floor((text.length - shown) / 10));
      a.textContent = text.slice(0, shown);
      const caret = document.createElement('span');
      caret.className = 'ask-caret';
      a.appendChild(caret);
      if (this.follow) this.log.scrollTop = this.log.scrollHeight;
      raf = requestAnimationFrame(type);
    };
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: this.context, messages: this.msgs.slice(-HISTORY) }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const said = res.status === 404 || res.status === 405 ? '' : (await res.text()).trim();
        throw new Error(said.length && said.length < 200 ? said : 'The chat isn’t set up yet.');
      }
      const rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        text += dec.decode(value, { stream: true });
        if (!text.trim()) continue;
        // The points breathe until the first words arrive.
        if (a.classList.contains('wait')) { a.classList.remove('wait'); a.textContent = ''; text = text.trimStart(); }
        if (!raf) raf = requestAnimationFrame(type);
      }
      text += dec.decode();
      text = text.trim();
      if (!text) throw new Error('I couldn’t reach the answer just now. Try again.');
      if (!raf) raf = requestAnimationFrame(type);
      await new Promise((r) => { const wait = () => (shown >= text.length ? r() : requestAnimationFrame(wait)); wait(); });
      a.textContent = text;
      if (this.year === year) this.msgs.push({ role: 'assistant', content: text.slice(0, MAX_TURN) });
    } catch (err) {
      if (raf) cancelAnimationFrame(raf);
      // A question with no answer is taken back, so the next one still follows an answer.
      if (this.year === year && this.msgs.length && this.msgs[this.msgs.length - 1].role === 'user') this.msgs.pop();
      if (err.name !== 'AbortError') {
        a.classList.remove('wait');
        a.classList.add('err');
        a.textContent = err instanceof TypeError ? 'I couldn’t reach the answer just now. Try again.' : err.message;
      }
    } finally {
      if (this.ctrl === ctrl) this.ctrl = null;
      this.busy = false;
      this.form.classList.remove('busy');
      this.sendBtn.disabled = !this.input.value.trim();
      if (this.follow) this.log.scrollTop = this.log.scrollHeight;
    }
  }
}
