// Trying the agents in the air (src/agents.js, src/agentchat.js) without flying. On any page opened with ?debug=1,
// in the console:
//
//   const k = await import('/dev/agentchat-check.js?v=' + Date.now());
//   k.install();                  // a stand-in flight layer over the page: the controls top left, a sight in the
//                                 // middle, and a silver point for each agent up, in a loose formation; tap one to talk
//   k.open('payments');           // an agent's chat, beside its point (an id, or its place in the list)
//   k.ask('Who did we pay the most?')   // typed into the open chat and sent: a real model call, keep them few
//   k.replay(text, paths)         // a recorded answer streamed through the open chat, without calling the model
//   k.add('Travel'); k.away('mcp'); k.back('mcp'); k.list();
//   k.drift(60)                   // the open chat's point moves down 60px, as a flyer drifts; the chat is told
//   k.adder()                     // the "+ Agent" prompt, as a tap on it opens it
//   k.measure()                   // where the panel and the controls sit, and whether any of it covers the sight
//   k.reset();                    // every agent back up, none of their own, no conversations kept for the year
//   k.uninstall();
//
// The page's sound is held silent while it is installed (the app's own `sfx`, without touching what it keeps).
// install({ year: 2024 }) tries another year; install({ sky: false }) leaves the page under it uncovered.

import { getYear } from '/src/data.js';
import { agentsFor, addAgent, removeAgent, restoreAgent, onAgents, resetAgents } from '/src/agents.js';
import { mountAgentBar, openAgentChat } from '/src/agentchat.js';

const FRAME = '\u001e';
let K = null;

const css = `
.agx { background: none; }
.agx-sky { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 90% at 50% 30%, rgba(26, 29, 36, .72), rgba(8, 9, 12, .9)); }
.agx-sight { position: absolute; left: 50%; top: 50%; width: 24px; height: 24px; margin: -12px 0 0 -12px; border-radius: 50%; border: 1px solid rgba(236, 241, 252, .5); pointer-events: none; }
.agx-sight::after { content: ""; position: absolute; left: 50%; top: 50%; width: 3px; height: 3px; margin: -1.5px 0 0 -1.5px; border-radius: 50%; background: rgba(240, 244, 255, .9); }
.agx-zone { position: absolute; left: 33.333%; right: 33.333%; top: 30%; bottom: 30%; border: 1px dashed rgba(236, 241, 252, .12); border-radius: 18px; pointer-events: none; }
.agx-fly { position: absolute; width: 0; height: 0; pointer-events: auto; cursor: pointer; transition: left .8s cubic-bezier(.16,.84,.24,1), top .8s cubic-bezier(.16,.84,.24,1); }
.agx-fly i { position: absolute; left: -6px; top: -6px; width: 12px; height: 12px; border-radius: 50%; background: #d3d8e0; box-shadow: 0 0 14px rgba(214, 222, 234, .8); }
.agx-fly.own i { background: none; box-shadow: inset 0 0 0 1.5px #d3d8e0, 0 0 14px rgba(214, 222, 234, .6); }
.agx-fly b { position: absolute; left: 12px; top: -7px; white-space: nowrap; font: 500 9.5px/1 var(--mono); letter-spacing: .14em; text-transform: uppercase; color: rgba(245, 239, 226, .62); }
.agx-fly::before { content: ""; position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; }
`;

/** Where each agent's point stands: either side of the sight, a row further out for each pair. */
function formation(list) {
  const W = innerWidth, H = innerHeight;
  return list.map((a, i) => {
    const right = i % 2 === 1, row = Math.floor(i / 2);
    const dx = Math.min(W * 0.26, 340) + row * Math.min(W * 0.05, 60);
    return { a, x: Math.round(W / 2 + (right ? dx : -dx)), y: Math.round(H * (0.36 + row * 0.12) + (right ? 18 : 0)) };
  });
}

export function install({ year = null, sky = true } = {}) {
  if (K) uninstall();
  const S = window.slashed || {};
  const Y = year ? getYear(year) : S.year ? S.year() : getYear(2026);
  // Silence: the app's sound stays off for the length of the check (nothing is written to what it keeps).
  const sfx = S.sfx;
  const quiet = sfx ? { want: sfx.want } : null;
  if (sfx) { sfx.want = false; if (sfx.master) sfx.master.gain.value = 0; }

  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'flight on agx';
  root.setAttribute('aria-hidden', 'false');
  root.innerHTML = `${sky ? '<div class="agx-sky"></div>' : ''}<div class="agx-zone"></div><div class="agx-sight"></div><div class="agx-flyers"></div>`;
  document.body.appendChild(root);
  const flyers = root.querySelector('.agx-flyers');
  const spots = new Map();
  const draw = (list) => {
    const up = list.filter((a) => !a.hidden);
    spots.clear();
    flyers.innerHTML = formation(up).map(({ a, x, y }) => {
      spots.set(a.id, { x, y });
      return `<div class="agx-fly${a.kind === 'own' ? ' own' : ''}" data-id="${a.id}" style="left:${x}px;top:${y}px"><i></i><b>${a.name.replace(/</g, '&lt;')}</b></div>`;
    }).join('');
    // The formation closed up or opened out: the open chat is told where its flyer went, as the flight tells it.
    if (K && K.close && K.close.move && spots.has(K.openId)) K.close.move({ ...spots.get(K.openId) });
  };
  draw(agentsFor(Y));
  const off = onAgents((list, Y2) => { if (Y2.year === Y.year) draw(list); });
  const openAt = (a) => { K.openId = a.id; const s = spots.get(a.id); return openAgentChat(a, { Y, root, anchor: s ? { ...s } : null }); };
  flyers.addEventListener('pointerdown', (e) => e.stopPropagation());
  flyers.addEventListener('click', (e) => {
    const f = e.target.closest('[data-id]');
    const a = f && agentsFor(Y).find((x) => x.id === f.dataset.id);
    if (a) K.close = openAt(a);
  });
  const unmount = mountAgentBar(root, { Y, onOpen: (a) => { K.close = openAt(a); } });
  const heard = [];
  for (const t of ['agentchat:open', 'agentchat:close']) root.addEventListener(t, (e) => heard.push([t, e.detail.kind, e.detail.agent ? e.detail.agent.id : null]));
  K = { Y, root, style, off, unmount, spots, openAt, close: null, sfx, quiet, heard, onResize: () => draw(agentsFor(Y)) };
  addEventListener('resize', K.onResize);
  return { year: Y.year, agents: agentsFor(Y).map((a) => `${a.id}${a.hidden ? ' (away)' : ''}`) };
}

export function uninstall() {
  if (!K) return;
  if (K.close) K.close();
  K.unmount();
  K.off();
  removeEventListener('resize', K.onResize);
  K.root.remove();
  K.style.remove();
  if (K.sfx && K.quiet) K.sfx.want = K.quiet.want;
  K = null;
}

const need = () => { if (!K) throw new Error('install() first'); return K; };
const find = (idOrIndex) => {
  const list = agentsFor(need().Y);
  return typeof idOrIndex === 'number' ? list.filter((a) => !a.hidden)[idOrIndex] : list.find((a) => a.id === idOrIndex || a.name === idOrIndex);
};

export function open(idOrIndex = 0) {
  const a = find(idOrIndex);
  if (!a) return null;
  K.close = K.openAt(a);
  return { id: a.id, name: a.name, anchor: K.spots.get(a.id) || null };
}

/** Type into the open chat and send it, as a person would. */
export function ask(q) {
  const input = document.querySelector('.agc .ag-in');
  if (!input) return 'no chat open';
  input.value = q;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.form.requestSubmit();
  return 'sent';
}

/**
 * A recorded answer, streamed through the open chat as the server would send it (the words in small pieces, then the
 * three ways on as a framed note), so the chat's own reading of the stream is what is tried. The model is not called.
 */
export function replay(text, paths = [], { q = 'Tell me more', every = 70, size = 7 } = {}) {
  const real = window.fetch;
  window.fetch = async (url, init) => {
    if (!String(url).endsWith('/api/ask')) return real(url, init);
    window.fetch = real;
    K.lastBody = init && init.body ? JSON.parse(init.body) : null;
    const enc = new TextEncoder();
    const pieces = [];
    for (let i = 0; i < text.length; i += size) pieces.push(text.slice(i, i + size));
    pieces.push(`${FRAME}${JSON.stringify({ t: 'paths', items: paths.map((p) => (typeof p === 'string' ? { kind: 'Deeper', label: p, ask: p } : p)) })}${FRAME}`);
    const body = new ReadableStream({
      async start(c) {
        await new Promise((r) => setTimeout(r, 900));              // the model thinking before its first words
        for (const p of pieces) { c.enqueue(enc.encode(p)); await new Promise((r) => setTimeout(r, every)); }
        c.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  };
  return ask(q);
}

/** What the last request to the server carried (after a replay, or from a real ask: see `watch`). */
export function body() { return K && K.lastBody; }

/** Keep a copy of what the next real request to the server carries, without changing it. */
export function watch() {
  const real = window.fetch;
  window.fetch = (url, init) => {
    if (String(url).endsWith('/api/ask')) { window.fetch = real; K.lastBody = init && init.body ? JSON.parse(init.body) : null; }
    return real(url, init);
  };
}

export function adder() {
  const b = document.querySelector('.agx .agb-add');
  if (b) b.click();
  return !!document.querySelector('.agx .aga');
}

/** The open chat's flyer moves by dy (as it would in flight), and the chat is told, as the flight layer tells it. */
export function drift(dy = 40) {
  const { spots, openId } = need();
  const s = openId && spots.get(openId);
  if (!s || !K.close || !K.close.move) return null;
  s.y = Math.round(s.y + dy);
  const f = K.root.querySelector(`.agx-fly[data-id="${openId}"]`);
  if (f) f.style.top = `${s.y}px`;
  K.close.move({ x: s.x, y: s.y });
  return { ...s };
}

export function add(topic) { return addAgent(need().Y, topic); }
export function away(id) { return removeAgent(need().Y, id); }
export function back(id) { return restoreAgent(need().Y, id); }
export function list() { return agentsFor(need().Y).map((a) => ({ id: a.id, name: a.name, kind: a.kind, hidden: a.hidden, facts: a.facts })); }

export function reset() {
  const { Y } = need();
  if (K.close) K.close();
  resetAgents(Y);
  try {
    const all = JSON.parse(localStorage.getItem('slashed.agentchat')) || {};
    delete all[Y.year];
    localStorage.setItem('slashed.agentchat', JSON.stringify(all));
  } catch (_) { /* nothing kept */ }
}

/**
 * Where everything sits on this screen, and the checks: the panel inside the screen and off the middle (the sight,
 * and the middle third across a band round it), the box at 16px or more, the controls clear of the panel.
 */
export function measure() {
  const W = innerWidth, H = innerHeight;
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const hit = (a, b) => !!a && !!b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  const panel = document.querySelector('.agx .ag-panel.on'), bar = document.querySelector('.agx .agb-row'), listEl = document.querySelector('.agx .agb.open .agb-list');
  const P = box(panel), B = box(bar), L = box(listEl);
  const sight = { l: W / 2 - 40, r: W / 2 + 40, t: H / 2 - 40, b: H / 2 + 40 };
  const middle = { l: W / 3, r: (2 * W) / 3, t: H * 0.3, b: H * 0.7 };
  const input = panel && panel.querySelector('.ag-in');
  const f = K && K.openId && K.spots.get(K.openId);
  return {
    screen: `${W}x${H}`, mode: panel ? (panel.classList.contains('ag-side') ? `side ${panel.dataset.side} ${panel.dataset.v}` : 'sheet') : null,
    panel: P, bar: B, list: L, flyer: f ? { ...f } : null,
    panelInside: P ? P.l >= 0 && P.t >= 0 && P.r <= W && P.b <= H : null,
    coversSight: hit(P, sight), coversMiddle: P && panel.classList.contains('ag-side') ? hit(P, middle) : null,
    coversFlyer: P && f ? hit(P, { l: f.x - 10, r: f.x + 10, t: f.y - 10, b: f.y + 10 }) : null,
    sheetTop: P && panel.classList.contains('ag-sheet') ? `${Math.round((P.t / H) * 100)}% down` : null,
    barOverPanel: hit(B, P) || hit(L, P),
    inputPx: input ? parseFloat(getComputedStyle(input).fontSize) : null,
    events: K ? K.heard.slice(-6) : [],
  };
}
