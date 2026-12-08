// Slashed — talking to an agent in the air, and the controls for the flyers.
//
// In Spatial's Fly mode the flyers beside the plane are the person's agents (agents.js). Tapped, one opens a small
// panel beside it: its name, its opening line, three things to ask it, and a box to type into. It answers in the
// first person from the year, through the page's own Ask (POST /api/ask with `surface: 'agent'`, api/ask.py), its
// words written in as they come, and three questions to ask next under every answer. Over the flight sits a quiet
// pair of controls: the agents (each one can be put away, and brought back) and "+ Agent", which asks what a new one
// should know about and puts it up at once.
//
//   mountAgentBar(root, { Y, onOpen?, inline? })        the controls, in `root` (the flight layer); returns unmount()
//       onOpen(agent)   what tapping an agent's name does (open its chat by its flyer, say); without it, the chat
//                       opens with no anchor. A new agent of their own is opened the same way once it is up.
//       inline: true    the root places the controls (a slot of its own); otherwise they sit top left, under the count.
//   openAgentChat(agent, { Y, root, anchor, onClose? })  the chat for one agent; anchor = { x, y } in CSS px where its
//       flyer is, or null; returns close(). One chat is open at a time (opening another closes this one).
//       close.move(anchor) moves the panel to a flyer that has moved (only if it has to change side or height).
//       Its head has "Put away" (or "Remove", for one of their own): the chat goes with it.
//   openAgentAdd({ Y, root, onAdded? })                 the add prompt by itself (the flight's slash menu opens it);
//       onAdded(agent) once a new one is up (open its chat, say); returns close().
//
// While a chat or the add prompt is open, `root` has the class `ag-talking` and hears `agentchat:open` and
// `agentchat:close` (detail: { agent }), so the flight can hold the plane steady. Pointers and the keys typed into
// these controls stay with them (a tap on them never fires or steers the plane); Esc closes the topmost one first.
//
// Where it sits: never over the middle of the screen, where the plane's sight is. On a wide screen the panel stands at
// the side its flyer is on; on a narrow one it sits at the foot of the screen and rides up on the keyboard. It comes
// up with a short eased rise out of a blur and goes the same way; with reduced motion it only fades.
//
// The conversation with each agent is kept on this device (localStorage, per year, the last few messages). Where
// there is no model to reach (no key, offline, a local preview) an agent answers on the device from the year
// (asklocal.js) and its own lines, so it never goes quiet. This file's stylesheet is agentchat.css (index.html).

import { contextOf } from './ask.js';
import { answerLocal } from './asklocal.js';
import { agentsFor, addAgent, removeAgent, restoreAgent, onAgents, canAdd, MAX_UP, MAX_TOPIC, topicWords } from './agents.js';
import { esc, icon, num, pct } from './util.js';

const ENDPOINT = '/api/ask';
const FRAME = '\u001e';                  // what the server puts round a note that is not words
const MAX_CONTEXT = 39000;              // the server takes 40,000 characters of the year
const MAX_QUESTION = 400;
const MAX_TURN = 2000;
const HISTORY = 11;                     // the server takes 12 messages; an odd count always starts with a question
const KEEP = 12;                        // messages kept per agent (even: a kept conversation starts with a question)
const CHATS = 'slashed.agentchat';      // { [year]: { [agent id]: [{ role, content, paths? }] } }
const SUGGEST = ['Travel', 'Software spend', 'Taxes', 'Ad spend'];
const M = 20;                           // the panel's margin from the edge of the screen
const GAP = 30;                         // between a flyer and its panel, so the point and its name show
const TOP = 72;                         // the panel's highest top on a wide screen: under the slash in the corner
const ROOM = 300;                       // the least height worth putting the panel above or below its flyer
const TALL = 460;                       // under this, its three questions go in one row, to leave the answer room

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => matchMedia('(pointer: fine)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const one = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const send = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.5V5"/><path d="M6.5 10.5L12 5l5.5 5.5"/></svg>';
const plus = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

// ---------------------------------------------------------------- kept conversations

const kept = () => { try { return JSON.parse(localStorage.getItem(CHATS)) || {}; } catch (_) { return {}; } };
function keepChat(year, id, msgs) {
  try {
    const all = kept(), Y = all[year] || (all[year] = {});
    if (msgs.length) Y[id] = msgs.slice(-KEEP); else delete Y[id];
    if (!Object.keys(Y).length) delete all[year];
    localStorage.setItem(CHATS, JSON.stringify(all));
  } catch (_) { /* private mode or full: kept for this visit only */ }
}
/** A kept conversation, if it is still one the server would take: turns alternating, starting with a question. */
function recall(year, id) {
  const m = (kept()[year] || {})[id];
  if (!Array.isArray(m) || m.length % 2) return [];
  return m.every((x, i) => x && typeof x.content === 'string' && x.content && x.role === (i % 2 ? 'assistant' : 'user')) ? m : [];
}
// An agent of their own that is let go takes its conversation with it.
onAgents((list, Y) => {
  const mine = (kept()[Y.year]) || {};
  for (const id of Object.keys(mine)) if (id.startsWith('own-') && !list.some((a) => a.id === id)) keepChat(Y.year, id, []);
});

// ---------------------------------------------------------------- the year, as the agents see it

const contexts = new Map();
/**
 * The year in words (ask.js contextOf, as the Ask panel sends it), and after it the agents flying beside them with
 * the lines each one shows, and the year's figures on agents even where the year has no Agents chapter to say them.
 */
export function contextFor(Y) {
  if (contexts.has(Y.year)) return contexts.get(Y.year);
  const A = Y.agents;
  const L = ['', '## The agents flying beside them',
    `They are lenses on parts of the year, with the lines the page shows beside each. The year credits agents with ${A.total ? `${num(A.total)} calls (${num(A.api)} through the API, ${num(A.mcp)} through MCP)` : 'no calls'} and with ${pct(Y.automation)} of the work running without a hand on it. It has no breakdown by agent.`];
  for (const a of agentsFor(Y)) if (a.kind === 'year') L.push(`- ${a.name} (${a.role}): ${a.facts.join(' ')}`);
  const tail = L.join('\n');
  let base = contextOf(Y);
  const room = MAX_CONTEXT - tail.length;
  if (base.length > room) base = base.slice(0, base.lastIndexOf('\n', room));
  const out = base + '\n' + tail;
  contexts.set(Y.year, out);
  return out;
}

/** What /api/ask is sent for one question to one agent. */
export function bodyFor(Y, agent, messages) {
  return {
    context: contextFor(Y),
    messages: messages.slice(-HISTORY).map(({ role, content }) => ({ role, content })),
    surface: 'agent',
    agent: { name: agent.name, role: agent.role, kind: agent.kind, topic: agent.kind === 'own' ? agent.topic : '', facts: agent.facts.slice(0, 6) },
  };
}

/** The opening line: the first thing the agent shows, or, for one of their own the year says nothing about, that. */
function firstLine(agent, Y) {
  if (agent.facts.length) return agent.facts[0];
  return `Your ${Y.year} on Slash records nothing on ${topicWords(agent.topic)} directly. Ask me about it, and I’ll tie it to what your year does show.`;
}

/** Three questions to start with, that the year (or the topic) can answer. */
function starters(agent, Y) {
  const has = (key) => !!(Y.ranks && Y.ranks[key] && Math.min(...Y.ranks[key].filter((x) => x != null)) <= 25);
  switch (agent.id) {
    case 'api': return ['How many calls went to the API?', Y.agents.mcp ? 'API or MCP: which did more?' : 'What did the calls add up to?', 'How much ran without a hand on it?'];
    case 'mcp': return ['How many calls came through MCP?', 'What share of calls was MCP?', has('agents') ? 'How do we rank for agent calls?' : 'How much ran without a hand on it?'];
    case 'payments': return ['Who did we pay the most?', 'What was our biggest day?', 'Which vendor stayed all year?'];
    case 'cards': return ['Which month issued the most cards?', 'When did the first card go live?', has('issued') ? 'How do we rank for cards?' : 'How many cards did we issue?'];
    case 'books': return ['How much came back to us?', 'How much ran without a hand on it?', Y.wires ? 'What was the biggest wire?' : 'What was our top category?'];
    default: {
      const t = topicWords(agent.topic);
      return [`What should I know about ${t}?`, agent.facts.length ? `Where does my year show ${t}?` : `What in my year bears on ${t}?`, `What do people get wrong about ${t}?`]
        .map((q) => (q.length > 70 ? q.slice(0, 69).replace(/\s+\S*$/, '') + '…?' : q));
    }
  }
}

// ---------------------------------------------------------------- asking

/** What a note from the server may carry here: only the three ways on. */
function vetPaths(f) {
  if (!f || f.t !== 'paths' || !Array.isArray(f.items)) return null;
  const items = f.items.map((x) => ({ label: one(x && x.label, 40), ask: one(x && x.ask, 160) })).filter((x) => x.ask).slice(0, 3);
  return items.length ? items : null;
}

/**
 * Ask the model on the server, as one agent. `say(words)` is called with all the words so far as they arrive.
 * Resolves { text, paths }; throws with `final` (a question the server would not take: say so) or `gone` (no model
 * here: answer on the device from now on).
 */
async function askAgent({ Y, agent, messages, signal, say }) {
  const res = await fetch(ENDPOINT, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyFor(Y, agent, messages)), signal,
  });
  if (!res.ok) {
    const said = res.status === 404 || res.status === 405 ? '' : (await res.text()).trim();
    const err = new Error(said.length && said.length < 200 ? said : 'I couldn’t reach the answer just now. Try again.');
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
  const parts = raw.split(FRAME);
  let paths = null;
  for (let i = 1; i < parts.length; i += 2) { try { paths = vetPaths(JSON.parse(parts[i])) || paths; } catch (_) { /* a note cut short */ } }
  return { text: words().trim(), paths };
}

/** No model to reach: the year's own answer (asklocal.js) where it has a plain one, else the agent's next line. */
function answerHere(q, Y, agent, mem) {
  let text = '';
  try {
    const a = answerLocal(q, Y, mem.local);
    if (a && a.text && !a.act && !a.quiz) text = a.text;
  } catch (_) { /* nothing to say from here */ }
  if (!text) {
    const next = agent.facts.find((f) => !mem.said.has(f));
    text = next || (agent.kind === 'own'
      ? `That’s all your year shows on ${topicWords(agent.topic)}. Ask me what else it records.`
      : 'That’s everything my part of the year records. Ask me about the rest of it.');
  }
  mem.said.add(text);
  const asked = new Set(mem.asked);
  const paths = starters(agent, Y).filter((s) => !asked.has(s)).map((s) => ({ label: s, ask: s }));
  return { text, paths: paths.length ? paths : null };
}

// ---------------------------------------------------------------- panels: shared parts

let chat = null;                         // the chat open now
let adder = null;                        // the add prompt open now
const bars = new Set();                  // mounted controls

// Esc closes the topmost panel (before the flight hears it and lands).
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const top = adder || chat;
  if (!top) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  top.close();
}, true);

/** Taps, drags and the keys typed into these controls stay with them: the flight under them never hears them. */
function shield(el) {
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'dblclick', 'wheel']) el.addEventListener(t, (e) => e.stopPropagation());
  el.addEventListener('contextmenu', (e) => { e.stopPropagation(); if (!e.target.closest('input')) e.preventDefault(); });
  for (const t of ['keydown', 'keyup']) {
    el.addEventListener(t, (e) => {
      if (e.key === 'Escape') return;
      if (e.target.closest && e.target.closest('input, textarea')) { e.stopPropagation(); return; }
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
    });
  }
  // A button clicked with a mouse lets go of the focus, so the keys go back to the plane.
  el.addEventListener('click', (e) => { const b = e.detail > 0 && e.target.closest && e.target.closest('button'); if (b) requestAnimationFrame(() => b.blur()); });
}

/** On a phone the keyboard covers the foot of the screen: the panels ride up on it. */
const vv = window.visualViewport;
function keyboard() {
  const h = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
  for (const p of [chat, adder]) if (p) p.el.style.setProperty('--kb', `${h}px`);
}
if (vv) { vv.addEventListener('resize', keyboard); vv.addEventListener('scroll', keyboard); }
window.addEventListener('resize', () => { for (const p of [chat, adder]) if (p) p.place(); });

function talking(root, on, agent, kind) {
  root.classList.toggle('ag-talking', !!(chat || adder));
  root.dispatchEvent(new CustomEvent(on ? 'agentchat:open' : 'agentchat:close', { detail: { agent, kind } }));
}

/**
 * Where a panel goes. Wide: beside the middle third of the screen (where the sight is), on the side `anchor` is on,
 * at its height; with no anchor, on the right, clear of the controls at top left. Narrow: a sheet at the foot of the
 * screen (agentchat.css keeps it under the middle).
 */
function place(el, anchor) {
  const W = innerWidth, H = innerHeight;
  const room = Math.floor(W / 3 - 2 * M);
  const side = room >= 280;
  el.classList.toggle('ag-side', side);
  el.classList.toggle('ag-sheet', !side);
  if (!side) return;
  const w = Math.min(360, room);
  const right = anchor ? anchor.x > W / 2 : true;
  const x0 = right ? W - M - w : M;
  el.style.setProperty('--ag-w', `${w}px`);
  el.style.setProperty('--ag-x', `${x0}px`);
  el.dataset.side = right ? 'right' : 'left';
  // A flyer that would be under the panel gets it below it, or above it, so the flyer and its name stay in sight:
  // whichever has the room (and where it already is, while that still has room, so a flyer drifting up and down
  // does not flip it). Otherwise, or when neither has room, its top third level with the flyer. agentchat.css keeps
  // it under the count and Land either way.
  const under = anchor && anchor.x > x0 - 16 && anchor.x < x0 + w + 16;     // otherwise it is beside it already
  const below = anchor ? H - M - (anchor.y + GAP) : 0;
  const above = anchor ? anchor.y - GAP - TOP : 0;
  const was = el.dataset.v;
  const v = !under ? 'level'
    : was === 'below' && below >= ROOM ? 'below'
      : was === 'above' && above >= ROOM ? 'above'
        : below >= ROOM && below >= above ? 'below'
          : above >= ROOM ? 'above' : 'level';
  el.dataset.v = v;
  el.classList.toggle('ag-above', v === 'above');
  el.classList.toggle('ag-tight', (v === 'below' && below < TALL) || (v === 'above' && above < TALL));
  if (v === 'below') el.style.setProperty('--ag-y', `${Math.round(anchor.y + GAP)}px`);
  else if (v === 'above') el.style.setProperty('--ag-b', `${Math.round(H - anchor.y + GAP)}px`);
  else {
    const h = el.offsetHeight;
    el.style.setProperty('--ag-y', `${Math.round(anchor ? clamp(anchor.y - h * 0.3, 0, H - M - h) : 0)}px`);
  }
}

function rise(el) {
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
}
function sink(el) {
  el.classList.remove('on');
  el.classList.add('off');
  setTimeout(() => el.remove(), reduced() ? 220 : 460);
}

// ---------------------------------------------------------------- the chat

class Chat {
  constructor(agent, { Y, root, anchor = null, onClose = null }) {
    this.Y = Y; this.root = root; this.anchor = anchor; this.onClose = onClose;
    this.agent = agentsFor(Y).find((a) => a.id === agent.id) || agent;
    this.msgs = recall(Y.year, this.agent.id);
    this.busy = false; this.offline = false; this.follow = true;
    this.mem = { local: { seen: new Set(), last: null, quizzed: null, quizCount: 0 }, said: new Set([firstLine(this.agent, Y)]), asked: new Set() };
    const A = this.agent;
    const el = this.el = document.createElement('section');
    el.className = 'ag-panel agc';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', `Talk to the ${A.name}`);
    el.innerHTML = `
      <header class="ag-head">
        <div class="ag-id"><p class="ag-k">${esc(A.kind === 'own' ? `Your own agent · ${Y.year}` : `${A.role} · ${Y.year}`)}</p><h2 class="ag-name">${esc(A.name)}</h2></div>
        <button class="ag-away" type="button" aria-label="${esc(`${A.kind === 'own' ? 'Remove' : 'Put away'}: ${A.name}`)}">${A.kind === 'own' ? 'Remove' : 'Put away'}</button>
        <button class="ag-x" type="button" aria-label="Close">${icon.close}</button>
      </header>
      <div class="agc-log" aria-live="polite"><p class="agc-first"></p></div>
      <div class="agc-paths" role="group" aria-label="Ask next"></div>
      <form class="ag-form" autocomplete="off">
        <input class="ag-in" name="q" type="text" maxlength="${MAX_QUESTION}" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" spellcheck="true" aria-label="Your question" placeholder="Ask the ${esc(A.name)}">
        <button class="ag-send" type="submit" aria-label="Ask" disabled>${send}</button>
      </form>`;
    this.log = el.querySelector('.agc-log');
    this.pathsEl = el.querySelector('.agc-paths');
    this.form = el.querySelector('.ag-form');
    this.input = el.querySelector('.ag-in');
    this.sendBtn = el.querySelector('.ag-send');
    this.log.querySelector('.agc-first').textContent = firstLine(A, Y);
    shield(el);
    el.querySelector('.ag-x').addEventListener('click', () => this.close());
    // Put away (or let go): the flyer folds away, and the chat goes with it (see `off` below).
    el.querySelector('.ag-away').addEventListener('click', () => { if (!removeAgent(Y, A.id)) this.close(); });
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.send(this.input.value); });
    this.input.addEventListener('input', () => { this.sendBtn.disabled = this.busy || !this.input.value.trim(); });
    this.pathsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) this.send(b.dataset.q); });
    this.log.addEventListener('scroll', () => { this.follow = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 32; }, { passive: true });

    // What was said before, and the ways on from the last answer (or three to start with).
    for (let i = 0; i + 1 < this.msgs.length; i += 2) {
      const t = this.turn(this.msgs[i].content);
      t.classList.add('kept');
      t.querySelector('.agc-a').textContent = this.msgs[i + 1].content;
      this.mem.asked.add(this.msgs[i].content);
    }
    const last = this.msgs[this.msgs.length - 1];
    this.paths(last && Array.isArray(last.paths) ? last.paths : starters(A, Y).map((s) => ({ label: s, ask: s })), false);

    root.appendChild(el);
    keyboard();
    this.place();
    this.log.scrollTop = this.log.scrollHeight;
    rise(el);
    // A keyboard comes up by itself only where it does not cover the screen.
    if (fine()) setTimeout(() => { if (chat === this) this.input.focus({ preventScroll: true }); }, 260);
    this.off = onAgents((list, Y2) => {
      if (Y2.year !== this.Y.year) return;
      const now = list.find((a) => a.id === this.agent.id);
      if (!now || now.hidden) this.close();             // put away, or let go: the chat goes with it
    });
  }

  place() { place(this.el, this.anchor); this.placedAt = this.anchor; }

  /**
   * The flyer has moved: the panel follows only if it has to (the flyer changed side, came under the panel, or has
   * drifted well away from where the panel was put), so it is not always on the move while it is being read.
   */
  move(anchor) {
    if (!anchor) return;
    this.anchor = anchor;
    const at = this.placedAt, W = innerWidth, H = innerHeight;
    if (!at || (anchor.x > W / 2) !== (at.x > W / 2) || Math.abs(anchor.y - at.y) > H * 0.18) return this.place();
    if (!this.el.classList.contains('ag-side')) return;
    const r = this.el.getBoundingClientRect();
    if (anchor.x > r.left - 16 && anchor.x < r.right + 16 && anchor.y > r.top - 16 && anchor.y < r.bottom + 16) this.place();
  }

  turn(q) {
    const t = document.createElement('div');
    t.className = 'agc-turn';
    t.innerHTML = '<p class="agc-q"></p><p class="agc-a"></p>';
    t.querySelector('.agc-q').textContent = q;
    this.log.appendChild(t);
    return t;
  }

  /** Three questions to ask next, as quiet buttons: the old ones go, the new ones rise one after another. */
  paths(items, fresh = true) {
    const box = this.pathsEl;
    box.classList.remove('used');
    box.innerHTML = (items || []).slice(0, 3).map((p, i) => `<button type="button" class="agc-path${fresh ? ' fresh' : ''}" style="--i:${i}" data-q="${esc(p.ask)}"><span>${esc(p.ask)}</span><i aria-hidden="true"></i></button>`).join('');
  }

  async send(raw) {
    const q = one(raw, MAX_QUESTION);
    if (!q || this.busy) return;
    const Y = this.Y, A = this.agent;
    this.busy = true;
    this.input.value = '';
    this.sendBtn.disabled = true;
    this.form.classList.add('busy');
    this.pathsEl.classList.add('used');
    this.mem.asked.add(q);
    if (matchMedia('(pointer: coarse)').matches) this.input.blur();      // a phone's keyboard goes, so the answer can be read

    const turn = this.turn(q);
    const a = turn.querySelector('.agc-a');
    a.classList.add('wait');
    a.innerHTML = '<span class="agc-dots" aria-label="Thinking"><i></i><i></i><i></i></span>';
    this.follow = true;
    // The log follows the answer down until the question reaches its top, and stays there: in a short panel the
    // question and the start of the answer are read first, not the end of it.
    let held = false;
    const keep = () => {
      if (!this.follow || held) return;
      const top = turn.getBoundingClientRect().top - this.log.getBoundingClientRect().top + this.log.scrollTop - 6;
      const end = this.log.scrollHeight - this.log.clientHeight;
      if (end >= top) { held = true; this.log.scrollTop = top; } else this.log.scrollTop = end;
    };
    keep();
    this.msgs.push({ role: 'user', content: q });
    const ctrl = this.ctrl = new AbortController();

    // The words come in bursts; they are let out at an even pace, a little faster the further behind they are (by
    // the clock, not by the frame).
    let text = '', shown = 0, raf = 0, at = 0;
    const type = (now) => {
      raf = 0;
      if (shown >= text.length) { at = 0; return; }
      const frames = at ? Math.min(40, Math.max(1, (now - at) / 16.7)) : 1;
      at = now;
      shown = Math.min(text.length, shown + frames * (1 + (text.length - shown) / 10));
      a.textContent = text.slice(0, Math.floor(shown));
      const caret = document.createElement('span');
      caret.className = 'agc-caret';
      a.appendChild(caret);
      keep();
      raf = requestAnimationFrame(type);
    };
    const say = (t) => {
      if (!t.trim() || ctrl.signal.aborted) return;
      if (a.classList.contains('wait')) { a.classList.remove('wait'); a.textContent = ''; }
      text = t.trimStart();
      if (!raf) raf = requestAnimationFrame(type);
    };
    const typed = () => new Promise((r) => { const wait = () => (shown >= text.length || ctrl.signal.aborted ? r() : requestAnimationFrame(wait)); wait(); });

    try {
      let out = null;
      if (!this.offline) {
        try {
          out = await askAgent({ Y, agent: A, messages: this.msgs, signal: ctrl.signal, say });
          if (!out.text) throw new Error('I couldn’t reach the answer just now. Try again.');
        } catch (err) {
          if (err.name === 'AbortError' || err.final) throw err;
          if (err.gone) this.offline = true;
          out = null;
        }
      }
      // No model to reach: answered here, after a beat (an answer that is instant reads as canned).
      if (!out) {
        out = answerHere(q, Y, A, this.mem);
        await new Promise((r) => setTimeout(r, 420));
        if (ctrl.signal.aborted) throw Object.assign(new Error('gone'), { name: 'AbortError' });
      }
      if (!out.paths) out.paths = starters(A, Y).filter((s) => !this.mem.asked.has(s)).map((s) => ({ label: s, ask: s }));
      say(out.text); text = out.text;
      await typed();
      if (ctrl.signal.aborted) return;
      a.classList.remove('wait');
      a.textContent = out.text;
      this.paths(out.paths);
      this.msgs.push({ role: 'assistant', content: out.text.slice(0, MAX_TURN), ...(out.paths && out.paths.length ? { paths: out.paths } : {}) });
      keepChat(Y.year, A.id, this.msgs);
      keep();
    } catch (err) {
      if (raf) cancelAnimationFrame(raf);
      // A question with no answer is taken back, so the next one still follows an answer.
      if (this.msgs.length && this.msgs[this.msgs.length - 1].role === 'user') this.msgs.pop();
      if (err.name !== 'AbortError') {
        a.classList.remove('wait');
        a.classList.add('err');
        a.textContent = err instanceof TypeError ? 'I couldn’t reach the answer just now. Try again.' : err.message;
        this.pathsEl.classList.remove('used');
      }
    } finally {
      if (this.ctrl === ctrl) this.ctrl = null;
      this.busy = false;
      this.form.classList.remove('busy');
      this.sendBtn.disabled = !this.input.value.trim();
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.ctrl) this.ctrl.abort();                    // they closed it: the server stops writing (and paying)
    this.off();
    this.input.blur();
    sink(this.el);
    if (chat === this) chat = null;
    talking(this.root, false, this.agent, 'chat');
    if (this.onClose) { try { this.onClose(); } catch (err) { console.error(err); } }
  }
}

export function openAgentChat(agent, { Y, root, anchor = null, onClose = null } = {}) {
  if (!agent || !Y || !root) return () => {};
  if (chat && !chat.closed && chat.agent.id === agent.id && chat.root === root) {
    chat.move(anchor);
    return chat.handle;
  }
  if (chat) chat.close();
  if (adder) adder.close();
  for (const b of bars) b.fold();
  const c = chat = new Chat(agent, { Y, root, anchor, onClose });
  const handle = c.handle = () => c.close();
  handle.move = (a) => c.move(a);
  talking(root, true, c.agent, 'chat');
  return handle;
}

// ---------------------------------------------------------------- adding one of their own

class Adder {
  /** `bar`: the controls that opened it (or null: opened by itself, openAgentAdd). `onAdded(agent)`: once one is up. */
  constructor({ Y, root, bar = null, onAdded = null }) {
    this.bar = bar; this.Y = Y; this.root = root; this.onAdded = onAdded;
    const el = this.el = document.createElement('section');
    el.className = 'ag-panel aga';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Add an agent');
    el.innerHTML = `
      <header class="ag-head">
        <div class="ag-id"><p class="ag-k">New agent · ${this.Y.year}</p><h2 class="ag-name">What should it know about?</h2></div>
        <button class="ag-x" type="button" aria-label="Close">${icon.close}</button>
      </header>
      <div class="aga-sugs" role="group" aria-label="Suggestions"></div>
      <p class="aga-note" aria-live="polite"></p>
      <form class="ag-form" autocomplete="off">
        <input class="ag-in" name="topic" type="text" maxlength="${MAX_TOPIC}" enterkeyhint="done" autocomplete="off" autocapitalize="sentences" spellcheck="true" aria-label="What it should know about" placeholder="Any topic">
        <button class="ag-send" type="submit" aria-label="Add the agent" disabled>${plus}</button>
      </form>`;
    this.sugs = el.querySelector('.aga-sugs');
    this.note = el.querySelector('.aga-note');
    this.form = el.querySelector('.ag-form');
    this.input = el.querySelector('.ag-in');
    this.sendBtn = el.querySelector('.ag-send');
    shield(el);
    el.querySelector('.ag-x').addEventListener('click', () => this.close());
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.add(this.input.value); });
    this.input.addEventListener('input', () => this.state());
    this.sugs.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) this.add(b.dataset.t); });
    this.off = onAgents((list, Y) => { if (Y.year === this.Y.year) this.state(); });
    this.state();
    this.root.appendChild(el);
    keyboard();
    this.place();
    rise(el);
    if (fine()) setTimeout(() => { if (adder === this) this.input.focus({ preventScroll: true }); }, 260);
  }

  /**
   * Under the "+ Agent" that opened it, when that is on the left and the list is folded; with the list open (as it
   * is when six are up, to put one away) it keeps to the other side, clear of it.
   */
  place() {
    place(this.el, null);
    if (!this.bar || !this.el.classList.contains('ag-side') || this.bar.el.classList.contains('open') || !canAdd(this.Y)) return;
    const r = this.bar.el.querySelector('.agb-row').getBoundingClientRect();
    if (!r.width || r.left > innerWidth / 3) return;
    this.el.style.setProperty('--ag-x', `${Math.round(Math.max(M, r.left))}px`);
    this.el.dataset.side = 'left';
  }

  /** The suggestions not already flying, and whether there is room for one more. */
  state() {
    const list = agentsFor(this.Y), flying = new Set(list.filter((a) => a.kind === 'own').map((a) => a.topic.toLowerCase()));
    const room = canAdd(this.Y);
    const want = SUGGEST.filter((s) => !flying.has(s.toLowerCase()));
    const key = want.join('|') + room;
    if (key !== this.key) {
      this.key = key;
      this.sugs.innerHTML = want.map((s, i) => `<button type="button" class="aga-sug" style="--i:${i}" data-t="${esc(s)}"${room ? '' : ' disabled'}>${esc(s)}</button>`).join('');
    }
    this.note.textContent = room ? '' : `${MAX_UP} are flying. Put one away${this.bar ? '' : ' (from its talk)'} to make room.`;
    this.el.classList.toggle('full', !room);
    this.input.disabled = !room;
    this.sendBtn.disabled = !room || !this.input.value.trim();
  }

  add(topic) {
    if (!canAdd(this.Y)) { this.state(); if (this.bar) this.bar.unfold(); return; }
    const a = addAgent(this.Y, topic);
    if (!a) { this.input.focus({ preventScroll: true }); return; }
    this.close();
    // The new one is in the list already; its chat comes up as the prompt goes.
    setTimeout(() => (this.bar ? this.bar.open(a) : this.onAdded && this.onAdded(a)), reduced() ? 0 : 240);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.off();
    this.input.blur();
    sink(this.el);
    if (adder === this) adder = null;
    talking(this.root, false, null, 'add');
  }
}

// ---------------------------------------------------------------- the controls

class Bar {
  constructor(root, { Y, onOpen = null, inline = false }) {
    this.root = root; this.Y = Y; this.onOpen = onOpen;
    this.known = null;
    const el = this.el = document.createElement('div');
    el.className = `agb${inline ? ' agb-inline' : ''}`;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Your agents');
    el.innerHTML = `
      <div class="agb-row">
        <button class="agb-all" type="button" aria-expanded="false"><b></b><span></span><i aria-hidden="true"></i></button>
        <button class="agb-add lg" type="button" aria-label="Add an agent of your own"><span aria-hidden="true">+</span> Agent</button>
      </div>
      <div class="agb-list" role="list"></div>`;
    this.all = el.querySelector('.agb-all');
    this.list = el.querySelector('.agb-list');
    this.list.id = `agb-list-${Math.random().toString(36).slice(2, 7)}`;
    this.all.setAttribute('aria-controls', this.list.id);
    shield(el);
    this.all.addEventListener('click', () => (el.classList.contains('open') ? this.fold() : this.unfold()));
    el.querySelector('.agb-add').addEventListener('click', () => {
      if (adder) { adder.close(); return; }
      if (chat) chat.close();
      this.fold();
      adder = new Adder({ Y: this.Y, root, bar: this });
      talking(root, true, null, 'add');
      if (!canAdd(this.Y)) this.unfold();
    });
    this.list.addEventListener('click', (e) => {
      const row = e.target.closest('[data-id]');
      if (!row) return;
      const id = row.dataset.id, a = agentsFor(this.Y).find((x) => x.id === id);
      if (!a) return;
      const act = e.target.closest('[data-do]');
      if (!act) { if (!a.hidden) this.open(a); return; }
      if (act.dataset.do === 'away') removeAgent(this.Y, id);
      else if (!restoreAgent(this.Y, id)) this.say(`${MAX_UP} are flying. Put one away first.`);
    });
    this.off = onAgents((list, Y) => { if (Y.year === this.Y.year) this.draw(list); });
    // A tap anywhere else (the sky, the plane) folds the list away.
    this.away = (e) => { if (!el.contains(e.target)) this.fold(); };
    root.addEventListener('pointerdown', this.away, true);
    this.draw(agentsFor(Y));
    root.appendChild(el);
    bars.add(this);
  }

  /** The count, and a row for each agent: those up first (each can be put away), then those away (each can come back). */
  draw(list) {
    const up = list.filter((a) => !a.hidden), away = list.filter((a) => a.hidden);
    this.all.querySelector('b').textContent = String(up.length);
    this.all.querySelector('span').textContent = `${up.length === 1 ? 'agent' : 'agents'}${away.length ? ` · ${away.length} away` : ''}`;
    const was = this.known;
    this.known = new Set(list.map((a) => `${a.id}:${a.hidden ? 0 : 1}`));
    const row = (a, k) => {
      const isNew = was && !was.has(`${a.id}:${a.hidden ? 0 : 1}`);
      const act = a.hidden ? ['back', 'Bring back'] : a.kind === 'own' ? ['away', 'Remove'] : ['away', 'Put away'];
      return `<div class="agb-it${a.hidden ? ' away' : ''}${a.kind === 'own' ? ' own' : ''}${isNew ? ' new' : ''}" role="listitem" data-id="${esc(a.id)}" style="--k:${k}">
        <button class="agb-name" type="button"${a.hidden ? ' tabindex="-1" aria-disabled="true"' : ''} title="${esc(a.role)}"><i aria-hidden="true"></i><span>${esc(a.name)}</span></button>
        <button class="agb-act" type="button" data-do="${act[0]}" aria-label="${esc(`${act[1]}: ${a.name}`)}">${act[1]}</button>
      </div>`;
    };
    this.list.innerHTML = up.map(row).join('')
      + (away.length ? `<p class="agb-sub" style="--k:${up.length}">Away</p>${away.map((a, i) => row(a, up.length + 1 + i)).join('')}` : '')
      + '<p class="agb-note" aria-live="polite"></p>';
  }

  say(text) {
    const n = this.list.querySelector('.agb-note');
    if (!n) return;
    n.textContent = text;
    n.classList.add('on');
    clearTimeout(this.sayT);
    this.sayT = setTimeout(() => n.classList.remove('on'), 2600);
  }

  unfold() {
    this.el.classList.add('open');
    this.all.setAttribute('aria-expanded', 'true');
    // A chat standing where the list opens gives way to it.
    if (chat) {
      const r = this.list.getBoundingClientRect(), q = chat.el.getBoundingClientRect();
      if (q.left < r.right + 12 && q.right > r.left && q.top < r.bottom + 12 && q.bottom > r.top) chat.close();
    }
    if (adder) adder.place();                           // the add prompt moves aside for the list, and back after
  }

  fold() {
    this.el.classList.remove('open');
    this.all.setAttribute('aria-expanded', 'false');
    if (adder && adder.bar === this) adder.place();
  }

  /** What tapping an agent does: the flight's own (by its flyer), or its chat with no anchor. */
  open(a) {
    this.fold();
    if (this.onOpen) this.onOpen(a);
    else openAgentChat(a, { Y: this.Y, root: this.root, anchor: null });
  }

  unmount() {
    this.off();
    this.root.removeEventListener('pointerdown', this.away, true);
    bars.delete(this);
    if (adder && adder.bar === this) adder.close();
    if (chat && chat.root === this.root) chat.close();
    this.el.remove();
  }
}

/** The add prompt by itself, with no controls of its own over the flight (the flight's slash menu opens it). */
export function openAgentAdd({ Y, root, onAdded = null } = {}) {
  if (!Y || !root) return () => {};
  if (adder && !adder.closed && adder.root === root) { const a = adder; return () => a.close(); }
  if (adder) adder.close();
  if (chat) chat.close();
  for (const b of bars) b.fold();
  const a = adder = new Adder({ Y, root, onAdded });
  talking(root, true, null, 'add');
  return () => a.close();
}

export function mountAgentBar(root, { Y, onOpen = null, inline = false } = {}) {
  if (!root || !Y) return () => {};
  const b = new Bar(root, { Y, onOpen, inline });
  return () => b.unmount();
}
