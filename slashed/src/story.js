// The reel: up to ten chapters over the 3D stage, then an index of them.
//
// What each chapter says comes from chapters.js; this file decides where the
// words sit. No two chapters share a layout, and none carries more than the
// spec gives it: a label, one figure, one line, and at most one line of detail.
// Several chapters pin their type to something in the 3D shot (the number that
// lands on the tallest bar, the labels beside each run of cards), so the words
// are part of the picture rather than laid over it.
//
// Hands: tap the right to go on, the left to go back. Tap or drag anything on
// stage to play with it. Hold to pause. A slash at the top jumps to its
// chapter. Flick down (or Esc) to leave.

import { usd, usdShort, num, pct, hourShort, esc, icon, ease, digitize, clamp, FONT } from './util.js';
import { chapters, chapterCards, tiltCards, typeFacts } from './chapters.js';
import { MONTHS_LONG } from './data.js';

// How long the setup sentence holds the screen before a chapter's figure arrives.
const LEAD = 2.5;

const kicker = (c) => `<p class="eyebrow r" style="--d:120">${esc(c.kicker)}</p>`;
const small = (c, d = 1500, cls = 'r') =>
  (c.small.length ? `<p class="note ${cls}" style="--d:${d}">${c.small.map((s) => `<span>${esc(s)}</span>`).join(' ')}</p>` : '');
const noteHtml = (list) => list.map((s) => `<span>${esc(s)}</span>`).join(' ');
// Where the figure ranks, when it ranks at all: one short gold line under the rest.
const rankTag = (c, d = 1900, cls = 'r') => (c.rank ? `<p class="chip rank ${cls}" style="--d:${d}">${esc(c.rank.text)}</p>` : '');
const topFmt = (v) => `Top ${Math.max(1, Math.round(v))}%`;
/** What a chapter says when nothing on stage is being touched. */
const base = (c) => ({
  kicker: c.kicker, line: c.line, note: noteHtml(c.small),
  ...(c.value != null ? { count: { to: c.value, fmt: c.fmt } } : { big: c.big }),
});
// How wide a word is in the display face, in ems. Measured once per word.
const widths = new Map();
let ruler = null;
function emWidth(text) {
  if (!widths.has(text)) {
    ruler = ruler || document.createElement('canvas').getContext('2d');
    ruler.font = `400 100px ${FONT.display}`;
    widths.set(text, ruler.measureText(text).width / 100);
  }
  return widths.get(text);
}

/** The figure that sits in the middle of a dial follows its centre on screen. */
function trackCentre(el, S, st) {
  if (!st.anchor) return;
  const pin = el.querySelector('.pin');
  const p = S.project(st.anchor[0], st.anchor[1], st.anchor[2]);
  const off = el.getBoundingClientRect();
  pin.style.transform = `translate3d(${(p.x - off.left - pin.offsetWidth / 2).toFixed(1)}px, ${(p.y - off.top - pin.offsetHeight / 2).toFixed(1)}px, 0)`;
  pin.style.opacity = (st.fig ?? (S.el > 2.6 ? 1 : 0)) ? 1 : 0;   // once the hand has been round
}

// Vendors: the whole block is rebuilt when a month is picked.
const ranks = (rows) => `<ol class="ranks">${rows.map((r, i) =>
  `<li class="${r.lit ? 'lit' : ''}" style="--i:${i};--k:${r.k.toFixed(3)}"><span class="nm">${esc(r.name)}</span><i></i><span class="amt">${usdShort(r.amount)}</span></li>`).join('')}</ol>`;
const vendorsYear = (c) => `
  ${kicker(c)}${figure(c, 'data-fit data-max="27"')}
  <p class="line r" style="--d:700">${esc(c.line)}</p>
  ${ranks(c.rows)}
  ${small(c, 2300)}`;
function vendorsMonth(Y, M, c) {
  const top = M.merchants.slice(0, 5);
  const lead = c.rows.find((r) => r.lit);
  const nm = (m) => m.short || m.name;
  const big = usdShort(M.spend);
  return `
    <p class="eyebrow">${esc(M.name)}</p>
    <div class="fitbox"><span class="mega" data-fit data-max="27" data-final="${esc(big)}">${digitize(big)}</span></div>
    <p class="line">${esc(nm(top[0]))} led ${esc(M.name)}. ${usdShort(top[0].amount)}.</p>
    ${ranks(top.map((m) => ({ name: nm(m), amount: m.amount, k: m.amount / top[0].amount, lit: !!lead && nm(m) === lead.name })))}
    <p class="note"><span>Biggest day: ${esc(M.biggestDay.label)}, ${usdShort(M.biggestDay.amount)}.</span> <span>${num(M.cards)} cards issued.</span></p>`;
}

/** One line of a letter: the words (which the ink sweeps across) and the point of the pen. */
const penLine = (text, cls = '') => `<span class="ln${cls}"><span class="ink">${esc(text)}</span><i class="nib"></i></span>`;

/**
 * Set a letter up to be written by hand. Every line is one stroke of thought: the ink runs across
 * it left to right at about the pace of a pen (`.ink`, `.nib` in styles.css), then the hand lifts,
 * a little longer between paragraphs, and the name is signed last. Lines are never broken: if the
 * widest does not fit this screen the whole letter is set smaller. Returns how long the writing
 * takes, in milliseconds.
 */
function writeLetter(root) {
  root.style.fontSize = '';
  const lines = [...root.querySelectorAll('.ln')];
  const room = root.parentElement.clientWidth - 2 * (parseFloat(getComputedStyle(root).getPropertyValue('--pad')) || 24);
  const widest = Math.max(...lines.map((l) => l.offsetWidth));
  if (widest > room) root.style.fontSize = `${(parseFloat(getComputedStyle(root).fontSize) * room / widest).toFixed(2)}px`;
  let t = 0;
  lines.forEach((l, i) => {
    const sign = l.classList.contains('hand');
    if (sign) t += 300;                                        // the hand moves down to sign
    const dur = sign ? 1150 : Math.min(1300, Math.max(320, l.textContent.length * 42));
    l.style.setProperty('--at', `${Math.round(t)}ms`);
    l.style.setProperty('--dur', `${Math.round(dur)}ms`);
    l.style.setProperty('--w', `${l.offsetWidth}px`);
    const last = l === l.parentElement.lastElementChild || sign;   // the end of a paragraph: a longer breath
    t += dur + (i === 0 ? 520 : last ? 460 : 130);
  });
  const stroke = root.querySelector('.stroke');
  if (stroke) stroke.style.setProperty('--at', `${Math.round(t - 560)}ms`);
  return 700 + t + 500;                                        // 700: the page settles before the first word (see .ink)
}

const figure = (c, attrs = 'data-fit') =>
  `<div class="fitbox r" style="--d:300"><span class="mega" ${c.value != null ? 'data-count' : ''} ${attrs} data-final="${esc(c.big)}">${c.value != null ? esc(c.fmt(0)) : esc(c.big)}</span></div>`;

// The twin's facts come up one after another: the first with the rest of the words, then one every 2.1 seconds.
const twinAt = (i) => (i === 0 ? 1500 : 4400 + (i - 1) * 2100);
/** The two figures under the twin's stacks, for one fact (a fact without figures leaves only the names). */
function twinTags(el, f, swap) {
  el.querySelectorAll('.twl').forEach((t, i) => {
    const b = t.firstElementChild, v = esc((i ? f.b : f.a) || '');
    t.classList.add('on');
    t.classList.toggle('bare', !v);
    if (b.dataset.now === v) return;
    if (b.dataset.now == null || !v) b.innerHTML = v; else swap(b, v);
    b.dataset.now = v;
  });
}

// One entry per chapter id: the shot behind it, how long it holds, its layout,
// and anything that has to follow the camera.
const VIEW = {
  // 01 — bottom-left, under the current of cards.
  volume: {
    shot: () => ['stream', {}], dur: 8.5, mood: 0.2,
    html: (c) => `<div class="bl">${kicker(c)}${figure(c)}<p class="line r" style="--d:800">${esc(c.line)}</p>${small(c)}${rankTag(c, 2100)}</div>`,
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 2000, delay: 450 }),
    // Touch a card: it is a month, and the figure becomes that month's.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, base(c));
      const v = Y.spendM[d.month], diff = v / Y.avgMonth - 1, name = MONTHS_LONG[d.month];
      ui.say(el, {
        kicker: `Volume · ${name}`, count: { to: v, fmt: usdShort }, line: `${name} moved ${usdShort(v)}.`,
        note: `<span>${pct(Math.abs(diff))} ${diff >= 0 ? 'over' : 'under'} your average month.</span>`,
      });
    },
  },

  // 02 — the figure is pinned to the top of the tallest day.
  spike: {
    shot: (c, Y) => ['calendar', { daily: Y.daily, monthStart: Y.monthStart, spike: Y.spike }], dur: 9, mood: 0.07,
    html: (c) => `
      <div class="tl">${kicker(c)}</div>
      <div class="pin"><span class="mega" data-count data-final="${esc(c.big)}">${esc(c.fmt(0))}</span></div>
      <div class="bl"><p class="line late">${esc(c.line)}</p>${small(c, 500, 'late')}${rankTag(c, 900, 'late')}</div>`,
    enter: (el, ctx, c) => ctx.follow(el.querySelector('[data-count]'), c.value, c.fmt, { dur: 2600, delay: 1500 }),
    track(el, S, st) {
      if (!st.anchor) return;
      const pin = el.querySelector('.pin');
      const a = st.pinAt || [st.anchor[0], st.anchor[1] * Math.max(0.2, S.meter), st.anchor[2]];   // on the day being touched, else the spike
      const p = S.project(a[0], a[1], a[2]);
      const half = pin.offsetWidth / 2, w = el.clientWidth;
      const off = el.getBoundingClientRect();
      const x = Math.min(w - half - 16, Math.max(half + 16, p.x - off.left));
      pin.style.transform = `translate3d(${(x - half).toFixed(1)}px, ${Math.max(58, p.y - off.top - pin.offsetHeight - 6).toFixed(1)}px, 0)`;
      pin.style.opacity = S.meter > 0.02 ? 1 : 0;
    },
    // Touch any day: the figure leaves the spike and lands on it.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, base(c));
      ui.say(el, {
        count: { to: d.amount, fmt: usdShort }, line: `${d.label}. ${usdShort(d.amount)}.`,
        note: `<span>${d.day === Y.spike.doy ? 'Your biggest day of the year.' : `${pct(d.amount / Y.spike.amount)} of your biggest day.`}</span>`,
      });
    },
  },

  // 03 — figure top-left, counting each card as it lands; the line waits for the last one.
  issued: {
    shot: (c, Y) => ['tower', { count: Y.cards }],
    dur: (c, Y, S) => 5.3 + (S && S.state.build ? S.state.build : 4.5), mood: 0.07,
    html: (c) => `
      <div class="tl">${kicker(c)}${figure(c, 'data-fit data-max="46"')}</div>
      <div class="bl narrow"><p class="line late">${esc(c.line)}</p>${small(c, 500, 'late')}${rankTag(c, 900, 'late')}</div>`,
    enter: (el, ctx, c) => ctx.follow(el.querySelector('[data-count]'), c.value, c.fmt, { dur: 5200, delay: 1900 }),
    // Run a hand up the tower: the figure is the card under it.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, base(c));
      const nth = Math.max(1, Math.round(((d.card + 1) / d.of) * Y.cards));
      let m = 0, run = Y.cardsM[0];
      while (run < nth && m < 11) run += Y.cardsM[++m];
      ui.say(el, {
        kicker: 'Card', big: num(nth), line: `Issued in ${MONTHS_LONG[m]}.`,
        note: `<span>${num(Y.cardsM[m])} cards went live that month.</span>`,
      }, { quiet: true });
    },
  },

  // 04 — a ranked column under a row of months. Pick a month and the column becomes that month.
  vendors: {
    shot: (c, Y) => ['months', { months: Y.loyal.months >= 6 ? Y.loyal.months : Y.top5[0].months }], dur: 11, mood: 0.07,
    html: (c) => `
      <p class="cue"><span class="r" style="--d:2600">Pick a month</span></p>
      <div class="bl">${vendorsYear(c)}</div>`,
    track(el, S, st) {
      const cue = el.querySelector('.cue');
      if (!cue || !st.anchor) return;
      const p = S.project(st.anchor[0], st.anchor[1], st.anchor[2]);
      const off = el.getBoundingClientRect();
      cue.style.transform = `translate3d(${(p.x - off.left - cue.offsetWidth / 2).toFixed(1)}px, ${(p.y - off.top + 10).toFixed(1)}px, 0)`;
    },
    focus(el, d, c, Y, ui) {
      const box = el.querySelector('.bl');
      el.classList.toggle('picked', !!d);
      box.classList.add('swap');
      ui.after(150, () => {
        const was = Number(el.dataset.spend || 0);
        box.innerHTML = d ? vendorsMonth(Y, Y.month(d.month), c) : vendorsYear(c);
        box.classList.add('quick');
        box.classList.remove('swap');
        ui.fit(el);
        if (d) {
          const to = Y.month(d.month).spend;
          ui.say(el, { count: { to, fmt: usdShort, from: was || to * 0.6 } });
          el.dataset.spend = to;
        } else el.dataset.spend = '';
      });
    },
  },

  // 05 — each label hangs beside its run of cards; the biggest one is the headline.
  mix: {
    shot: (c) => ['ribbon', { parts: c.parts }], dur: 9.5, mood: 0.14,
    html: (c) => `
      <div class="tl">${kicker(c)}</div>
      <div class="tags">
        ${c.parts.map((p, i) => `<div class="tag${p.top ? ' top' : ''}" data-tag="${i}" style="--i:${i}"><b>${pct(p.share)}</b><span>${esc(p.label)}</span></div>`).join('')}
      </div>
      <div class="bl"><p class="line r" style="--d:2400">${esc(c.line)}</p></div>`,
    track(el, S, st) {
      if (!st.anchors) return;
      const off = el.getBoundingClientRect();
      el.querySelectorAll('.tag').forEach((t, i) => {
        const a = st.anchors[i];
        const p = S.project(a[0], a[1], a[2]);
        const x = p.x - off.left;
        t.style.transform = `translate3d(${x.toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateY(-50%)`;
        // The headline label is as large as the room to its right allows, and no larger.
        const label = t.lastElementChild;
        if (t.classList.contains('top')) {
          const room = off.width - x - 22;
          const size = Math.max(20, Math.min(off.width * 0.25, room / emWidth(label.textContent)));
          const px = `${size.toFixed(1)}px`;
          if (label.style.fontSize !== px) label.style.fontSize = px;
        } else if (label.style.fontSize) label.style.fontSize = '';
      });
    },
    // Touch a run of cards: its label becomes the headline.
    focus(el, d, c, Y, ui) {
      const k = d ? d.part : c.parts.findIndex((p) => p.top);
      el.querySelectorAll('.tag').forEach((t, i) => t.classList.toggle('top', i === k));
      const part = c.parts[k];
      ui.say(el, { line: d ? `${part.label}: ${pct(part.share)} of spend, ${usdShort(Y.mix[k].amount)}.` : c.line });
    },
  },

  // 06 — the hour sits in the middle of the dial.
  clock: {
    shot: (c, Y) => ['dial', { values: Y.hours, peak: Y.peakHour, lead: c.setup ? LEAD : 0 }], dur: 9.5, mood: 0.14,
    html: (c, Y) => `
      <div class="tl">${kicker(c)}</div>
      <div class="pin centre"><span class="mega" data-value="${Y.peakHour}">${esc(c.big.replace(/[ap]m$/, ''))}</span><span class="unit">${esc(c.big.slice(-2))}</span></div>
      <div class="bl"><p class="line r" style="--d:3000">${esc(c.line)}</p>${small(c, 3400)}</div>`,
    track: trackCentre,
    // Point at an hour: its card steps out and the middle of the dial counts round to it.
    focus(el, d, c, Y, ui) {
      const h = d ? d.idx : Y.peakHour, at = hourShort(h);
      const unit = el.querySelector('.unit');
      ui.say(el, {
        count: { to: h, fmt: (v) => { const r = ((Math.round(v) % 24) + 24) % 24; unit.textContent = r < 12 ? 'am' : 'pm'; return String(r % 12 === 0 ? 12 : r % 12); } },
        line: d && h !== Y.peakHour ? `${pct(d.value, 1)} of the year’s swipes landed at ${at}.` : c.line,
      });
    },
  },

  // 07 — the count bottom-left, the three furthest places set against it.
  map: {
    shot: (c, Y) => ['globe', { hq: Y.hq, countries: Y.countries }], dur: 10.5, mood: 0.1,
    html: (c) => `
      <div class="tl">${kicker(c)}</div>
      <div class="bl">
        <div class="split">
          ${figure(c, 'data-fit data-max="34"')}
          <ol class="far">${c.far.map((f, i) => `<li class="r" data-name="${esc(f.name)}" style="--d:${3000 + i * 140}"><span>${esc(f.name)}</span><b>${num(f.miles)} mi</b></li>`).join('')}</ol>
        </div>
        <p class="line r" style="--d:2400">${esc(c.line)}</p>
        ${rankTag(c, 3300)}
      </div>`,
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 1900, delay: 1900, easing: ease.outCubic }),
    // Point at a landing: the figure becomes the distance.
    focus(el, d, c, Y, ui) {
      if (d && !d.place) return;
      el.querySelectorAll('.far li').forEach((li) => li.classList.toggle('on', !!d && li.dataset.name === (d.place.short || d.place.name)));
      if (!d) return ui.say(el, base(c));
      ui.say(el, { kicker: `${d.place.city}, ${d.place.short || d.place.name}`, count: { to: d.place.miles, fmt: num }, line: `${num(d.place.miles)} miles from HQ in ${Y.hq.city}.` });
    },
  },

  // 08 — set in the middle of the wall, like one more line of it.
  agents: {
    shot: () => ['agents', {}], dur: 8.5, mood: 0.04,
    html: (c, Y) => `<div class="mid">${kicker(c)}${figure(c, 'data-fit data-max="38"')}<p class="line r" style="--d:900">${esc(c.line)}</p>
      <p class="segs r" style="--d:1500">
        ${Y.agents.api ? `<button data-act="seg" data-seg="1">${num(Y.agents.api)} API</button>` : ''}
        ${Y.agents.mcp ? `<button data-act="seg" data-seg="2">${num(Y.agents.mcp)} MCP</button>` : ''}
      </p>${rankTag(c, 2100)}</div>`,
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 2600, delay: 400, easing: ease.outCubic }),
    // Press a count: the wall shows only those calls and the figure follows.
    seg(el, kind, c, Y, ui, S) {
      el.querySelectorAll('[data-seg]').forEach((b) => b.classList.toggle('on', Number(b.dataset.seg) === kind));
      if (S && S.shotName === 'agents') S.shot.filter(S, kind);
      ui.say(el, {
        kicker: kind === 1 ? 'API calls' : kind === 2 ? 'MCP calls' : c.kicker,
        count: { to: kind === 1 ? Y.agents.api : kind === 2 ? Y.agents.mcp : Y.agents.total, fmt: num },
        line: kind === 1 ? 'Straight to the API. No dashboard involved.' : kind === 2 ? 'Through MCP. An agent asked; Slash answered.' : c.line,
      });
    },
  },

  // Hours — the same dial, turned into a year: a card for every week.
  hours: {
    shot: (c, Y) => ['dial', { values: Y.weeks, peak: Y.peakWeek, lead: c.setup ? LEAD : 0 }], dur: 9.5, mood: 0.14,
    html: (c) => `
      <div class="tl">${kicker(c)}</div>
      <div class="pin centre"><span class="mega" data-count data-final="${esc(c.big)}">0</span><span class="unit">hrs</span></div>
      <div class="bl"><p class="line r" style="--d:3000">${esc(c.line)}</p>${small(c, 3400)}${rankTag(c, 3800)}</div>`,
    enter: (el, ctx, c) => ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 2000, delay: 2250, easing: ease.outCubic }),
    track: trackCentre,
    // Point at a week: the figure counts to the hours spent in it.
    focus(el, d, c, Y, ui) {
      if (!d) return ui.say(el, base(c));
      ui.say(el, { count: { to: d.value, fmt: num }, line: `Week of ${Y.weekLabels[d.idx]}: ${num(d.value)} hours.` });
    },
  },

  // 09 — a poster: the type, a word to a line, under the little scene on the card.
  standing: {
    shot: (c) => ['type', { type: c.type }], dur: 12, mood: 0.12, share: true,
    html: (c) => `
      <div class="bl">
        ${kicker(c)}
        <h2 class="poster">${c.big.split(' ').map((w, i) => `<span style="--i:${i}"><b>${esc(w)}</b></span>`).join('')}</h2>
        <p class="line r" style="--d:1300">${esc(c.line)}</p>
        ${c.chip ? `<p class="chip r" style="--d:1700">${esc(c.chip)}</p>` : ''}
      </div>`,
    // Every tap on the card sets its scene off, and says one more thing.
    focus(el, d, c, Y, ui) {
      if (!d || !d.poke) return;
      const lines = [...typeFacts(Y, c.type), c.line];
      ui.say(el, { line: lines[(d.poke - 1) % lines.length] });
    },
  },

  // Field — where they stand. A sealed pouch on stage; each time what is inside it
  // changes, the label, the figure and the line change with it.
  field: {
    shot: (c) => ['sealed', { symbols: c.feats.map((f) => f.symbol) }],
    dur: (c) => 3.5 + (c.feats.length - 1) * 3.4 + 3.2, mood: 0.12,
    html: (c) => `<div class="bc">${kicker(c)}
      <div class="fitbox r" style="--d:300"><span class="mega" data-fit data-max="27" data-final="Top 50%">Top 50%</span></div>
      <p class="line r" style="--d:800">${esc(c.line)}</p></div>`,
    enter(el, ctx, c) {
      // Back to the first one (the reel may be passing through a second time), counting down into place.
      const m = el.querySelector('.mega');
      ctx.say(el, { kicker: c.kicker, line: c.line });
      ctx.count(m, 1, { fmt: (p) => topFmt(50 - (50 - c.pct) * p), dur: 1900, delay: 350, onDone: () => { m.dataset.value = c.pct; } });
    },
    focus(el, d, c, Y, ui) {
      if (!d || d.feat == null) return;
      const f = c.feats[d.feat % c.feats.length];
      ui.say(el, { kicker: f.kicker, count: { to: f.pct, fmt: topFmt }, line: f.line });
    },
  },

  // Twin — two cards moving as one, each on a stack of cards. A fact at a time: what you share (the stacks stand
  // level), then where you part (they part); under each stack, its own figure. A tap on a card moves to the next.
  twin: {
    shot: (c) => ['twins', { h: c.facts.map((f) => f.h), auto: false }],
    dur: (c) => twinAt(c.facts.length - 1) / 1000 + 2.6, mood: 0.14,
    html: (c) => `${[['You', 0], [c.big, 1]].map(([who, i]) => `<div class="twl" data-twl="${i}"><b></b><span>${esc(who)}</span></div>`).join('')}
      <div class="bc">${kicker(c)}${figure(c, 'data-fit data-max="34"')}<p class="line r" style="--d:800">${esc(c.line)}</p>
      <p class="note r" style="--d:1500"><span>${esc(c.facts[0].text)}</span></p>${c.chip ? `<p class="chip rank r" style="--d:2100">${esc(c.chip)}</p>` : ''}</div>`,
    enter(el, ctx, c) {
      c.facts.forEach((f, i) => ctx.after(twinAt(i), () => {
        if (i) ctx.say(el, { note: `<span>${esc(f.text)}</span>` });
        twinTags(el, f, ctx.swap);
        ctx.shot('twins', (shot, S) => shot.fact(S, i));
      }));
    },
    // Each figure hangs under its own stack.
    track(el, S, st) {
      if (!st.under) return;
      const off = el.getBoundingClientRect();
      el.querySelectorAll('.twl').forEach((t, i) => {
        const a = st.under[i], p = S.project(a[0], a[1], a[2]);
        t.style.transform = `translate3d(${(p.x - off.left).toFixed(1)}px, ${(p.y - off.top).toFixed(1)}px, 0) translateX(-50%)`;
      });
    },
    focus(el, d, c, Y, ui) {
      if (!d || !d.poke) return;
      const f = c.facts[(d.poke - 1) % c.facts.length];
      ui.say(el, { note: `<span>${esc(f.text)}</span>` });
      twinTags(el, f, ui.swap);
    },
  },

  // Thanks — a letter from a person: it writes itself, line by line, and is signed. Nothing else is on
  // stage. (Given a clip instead, the clip plays and the reel stays for its length.)
  thanks: {
    shot: (c) => ['returned', { still: true, bare: !c.video }], dur: 9, mood: 0.05,
    html: (c) => (c.video ? `
      <div class="clip">
        <video playsinline preload="metadata" src="${esc(c.video)}"></video>
      </div>
      <div class="bc"><p class="eyebrow r" style="--d:120">${esc(c.kicker)}</p><p class="line r" style="--d:400">${esc(c.line)}</p></div>` : `
      <div class="tl">${kicker(c)}</div>
      <div class="letter">
        <p>${penLine(c.to ? `${c.to},` : 'Hello,')}</p>
        ${c.letter.map((para) => `<p>${[].concat(para).map((line) => penLine(line)).join('')}</p>`).join('')}
        <p class="sign">${penLine(c.big, ' hand')}<svg class="stroke" viewBox="0 0 200 20" aria-hidden="true"><path pathLength="1" d="M5 13 C 52 5, 126 3, 195 9"/></svg></p>
      </div>`),
    enter(el, ctx, c) {
      if (!c.video) { ctx.holdFor(writeLetter(el.querySelector('.letter')) / 1000 + 2.6); return; }
      const v = el.querySelector('video');
      el.classList.remove('has-clip');
      v.onloadeddata = () => {
        el.classList.add('has-clip');
        ctx.holdFor(v.duration + 0.6);                       // stay for the length of the clip
        v.currentTime = 0;
        v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
      };
      v.onerror = () => el.classList.remove('has-clip');
      v.load();
    },
  },

  // 10 — centred under the card; the words leave before the last frame.
  returned: {
    shot: () => ['returned', {}], dur: 10.4, mood: 0.2,
    html: (c) => `<div class="bc">${kicker(c)}${figure(c, 'data-fit data-max="30"')}<p class="line r" style="--d:800">${esc(c.line)}</p>${small(c, 1300)}${rankTag(c, 1800)}</div>`,
    enter(el, ctx, c) {
      ctx.count(el.querySelector('[data-count]'), c.value, { fmt: c.fmt, dur: 2600, delay: 600 });
      ctx.after(5900, () => el.classList.add('held'));
    },
    // Turn the card over: the total splits into what it is made of.
    focus(el, d, c, Y, ui) {
      if (!d || d.face == null) return;
      const faces = [
        { kicker: c.kicker, to: Y.returned, line: c.line },
        { kicker: 'Cashback', to: Y.cashback, line: `${usd(Y.cashback)} in cashback, on ${usdShort(Y.spend)} of card spend.` },
        ...(Y.yield ? [{ kicker: 'Treasury yield', to: Y.yield, line: `${usd(Y.yield)} in yield, just for sitting there.` }] : []),
      ];
      const f = faces[d.face % faces.length];
      ui.say(el, { kicker: f.kicker, count: { to: f.to, fmt: usd }, line: f.line });
    },
  },
};

export class Story {
  constructor(root, cb) {
    this.root = root;
    this.cb = cb;
    this.i = -1;
    this.list = [];
    this.active = false;
    this.paused = false;
    this.elapsed = 0;
    this.waits = [];
    this.tweens = [];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.hold = 0; this.seg = 0; this.lead = 0; this.durOverride = 0;
    this.stage = null;
    this.want = null;

    // The only chrome: a row of slashes (each one a way back to its chapter).
    root.classList.add('no3d');
    root.innerHTML = `
      <div class="reel-chrome">
        <nav class="ticks" aria-label="Chapters"></nav>
        <div class="reel-actions">
          <button class="bare exit-btn" data-act="close">Exit</button>
          <button class="bare share-btn" data-act="share" aria-label="Share this">${icon.share}</button>
        </div>
      </div>
      <div class="slides"></div>
      <div class="probe" aria-hidden="true"></div>`;
    this.ticksEl = root.querySelector('.ticks');
    this.slidesEl = root.querySelector('.slides');
    this.probeEl = root.querySelector('.probe');
    tiltCards(this.slidesEl);
    this.bind();
  }

  get count() { return this.list.length; }
  get chapter() { return this.list[this.i] || null; }
  get view() { return this.chapter ? VIEW[this.chapter.id] : null; }
  get atIndex() { return this.i === this.list.length; }

  bind() {
    const r = this.root;
    let down = null;
    let holdTimer = 0;
    const release = () => { clearTimeout(holdTimer); this.paused = false; r.classList.remove('held'); };

    r.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      holdTimer = setTimeout(() => { this.paused = true; r.classList.add('held'); }, 260);
    });
    r.addEventListener('pointermove', (e) => {
      if (this.probeEl.textContent) this.placeProbe(e.clientX, e.clientY);
      if (!down || down.moved) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) {
        // A drag is for the things on stage: keep the chapter where it is meanwhile.
        down.moved = true;
        clearTimeout(holdTimer);
        this.paused = true;
      }
    });
    r.addEventListener('pointerup', (e) => {
      if (!down) return;
      const held = this.paused && !down.moved;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      const dtm = performance.now() - down.t;
      const moved = down.moved;
      down = null;
      release();
      if (moved) {
        // A quick flick straight down leaves the reel.
        if (dy > 90 && Math.abs(dx) < 70 && dtm < 380 && !document.body.classList.contains('spatial')) this.cb.onClose();
        return;
      }
      if (held || dtm > 420) return;
      if (this.stage && this.stage.tapAt(e.clientX, e.clientY)) return;   // something on stage took it
      if (this.atIndex) { if (e.clientX < r.clientWidth * 0.28) this.go(this.list.length - 1); return; }
      if (e.clientX < r.clientWidth * 0.28) this.prev(); else this.next();
    });
    r.addEventListener('pointercancel', () => { down = null; release(); });

    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose();
      else if (a === 'share') this.cb.onShare(this.type, this.shareOf());
      else if (a === 'explore') this.cb.onExplore();
      else if (a === 'party') this.cb.onParty && this.cb.onParty();
      else if (a === 'journey') this.cb.onStory && this.cb.onStory();
      else if (a === 'tick') this.go(Number(b.dataset.i));
      else if (a === 'seg') {
        const c = this.chapter, kind = Number(b.dataset.seg);
        this.seg = this.seg === kind ? 0 : kind;                    // the same word again shows everything
        if (c && VIEW[c.id].seg) VIEW[c.id].seg(this.slidesEl.children[this.i], this.seg, c, this.Y, this.ui(), this.stage);
      }
      else if (a === 'chapter') this.goId(b.dataset.id);
    });

    // Keys: → / ↓ / D / S (or space) on, ← / ↑ / A / W back; a number goes straight to that chapter (two digits typed
    // quickly make one number, so 1 then 2 is chapter 12); Esc leaves.
    const digits = { v: 0, t: 0 };
    window.addEventListener('keydown', (e) => {
      if (!this.active || document.querySelector('.sheet-backdrop') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'd' || k === 's' || (k === ' ' && !e.target.closest('button'))) { e.preventDefault(); this.next(); }
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'a' || k === 'w') { e.preventDefault(); this.prev(); }
      else if (k === 'Escape') this.cb.onClose();
      else if (/^[0-9]$/.test(k)) {
        const now = performance.now(), d = Number(k);
        const two = now - digits.t < 600 && digits.v * 10 + d <= this.list.length ? digits.v * 10 + d : null;
        digits.v = two ?? d; digits.t = now;
        const n = two ?? (d === 0 ? 10 : d);
        if (n >= 1 && n <= this.list.length) this.go(n - 1);
      }
    });
    window.addEventListener('resize', () => { if (this.active) this.fit(); }, { passive: true });
  }

  /** The 3D stage loads lazily; hook it up whenever it arrives. */
  attach(stage) {
    this.stage = stage;
    this.root.classList.remove('no3d');
    stage.on('probe', (text) => this.probe(text));
    stage.on('focus', (d) => this.focus(d));
    if (!this.active) return;
    if (this.want) stage.go(...this.want);
    if (this.caption) stage.setCaption(this.caption);
  }

  /**
   * Something on stage is being touched (or has been let go: `null`). The
   * chapter decides what its words do about it. While a hand is on something
   * the chapter waits, so nobody is moved on mid-look.
   */
  focus(d) {
    if (this.frozen) return;                                // the share sheet has the stage: what it does there is not ours
    const c = this.chapter;
    if (this.active && this.atIndex && d) {
      // On the last screen the stage says which case is in the middle, and which one was opened.
      if (d.centre != null) this.showPick(d.centre);
      else if (d.open != null) this.go(d.open);
      return;
    }
    if (!this.active || !c) return;
    // Between chapters the stage is still showing the last one for a moment. What a hand
    // touches there belongs to that chapter, not this one: these words are not about it.
    if (d && this.stage && this.stage.pending) return;
    if (!d && !this.focused) return;                        // nothing was being touched: nothing to put back
    this.focused = !!d;
    if (d && d.feat != null) this.feat = d.feat;            // which thing the pouch holds now (shareOf posts that one)
    // The reel always moves on by itself. A finger on something holds it a moment (a picked month a little longer);
    // a cursor that only passes over things changes the words but never stops the clock.
    const pressed = !!(this.stage && this.stage.ptr && this.stage.ptr.down);
    this.hold = d && d.sticky ? 7 : d && pressed && d.poke == null && d.face == null && d.feat == null ? 4 : 0;
    // A rank line is about the year's figure: it steps back while the figure is something else.
    this.slidesEl.children[this.i].classList.toggle('probing', !!d && d.feat == null && d.poke == null && d.face == null);
    const v = VIEW[c.id];
    if (v.focus) v.focus(this.slidesEl.children[this.i], d, c, this.Y, this.ui());
  }

  /** What a chapter can do to its own words. */
  ui() {
    return {
      say: (el, w, opts) => this.say(el, w, opts),
      after: (ms, fn) => { this.waits.push({ t: ms / 1000, fn, fired: false }); },
      fit: (el) => this.fit(el),
      swap: (n, html) => this.swap(n, html),
    };
  }

  /**
   * Change the words of a chapter: any of kicker, big, unit, line, note. Each
   * piece that actually changes flips in; `quiet` skips the flip on the figure
   * (for values that follow the hand). `count` runs the figure to a number.
   */
  say(el, w, { quiet = false } = {}) {
    let beat = 0;
    const set = (sel, html, flip = true) => {
      const n = el.querySelector(sel);
      if (!n || html == null || n.dataset.now === html) return null;
      if (n.dataset.now == null && n.innerHTML === html) { n.dataset.now = html; return null; }   // already says so
      n.dataset.now = html;
      if (flip) this.swap(n, html, 45 * beat++); else n.innerHTML = html;
      return n;
    };
    set('.eyebrow', w.kicker == null ? null : esc(w.kicker));
    if (w.big != null && !w.count) beat++;                          // the figure goes second
    set('.line', w.line == null ? null : esc(w.line));
    set('.note', w.note);
    set('.unit', w.unit == null ? null : esc(w.unit), false);
    const m = el.querySelector('.mega');
    if (m && (w.big != null || w.count)) {
      this.tweens = this.tweens.filter((t) => t.el !== m);          // whatever was counting stops
      const text = w.count ? w.count.fmt(w.count.to) : w.big;
      if (m.dataset.final !== text) { m.dataset.final = text; this.fit(el); }
      if (w.count) {
        const from = w.count.from ?? Number(m.dataset.value || 0), to = w.count.to, fmt = w.count.fmt;
        this.tweens.push({ el: m, to: 1, fmt: (p) => fmt(from + (to - from) * p), dur: 0.7, wait: 0, easing: ease.inOutCubic, t: 0, done: false, last: null });
        m.dataset.value = to;
        m.dataset.now = '';
      } else if (m.dataset.now !== digitize(text)) {
        m.dataset.now = digitize(text);
        if (quiet) m.innerHTML = digitize(text); else this.swap(m, digitize(text), 45);
        m.dataset.value = '';
      }
    }
  }

  /**
   * Replace a piece of type without a pop: what is there slips up and out, and
   * only then do the new words settle in. If more words arrive while it is on
   * its way out, it comes back with the latest.
   */
  swap(n, html, delay = 0) {
    if (this.reduced || !n.animate) { n.innerHTML = html; return; }
    n._next = html;
    if (n._out) return;
    n._out = n.animate(
      [{ opacity: 1, transform: 'none', filter: 'none' }, { opacity: 0, transform: 'translate3d(0,-7px,0)', filter: 'blur(5px)' }],
      { duration: 150, delay, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'both' });
    n._out.onfinish = () => {
      n.innerHTML = n._next;
      const out = n._out;
      n._out = null;
      n.animate(
        [{ opacity: 0, transform: 'translate3d(0,10px,0)', filter: 'blur(7px)' }, { opacity: 1, transform: 'none', filter: 'none' }],
        { duration: 520, easing: 'cubic-bezier(.16,.84,.24,1)', fill: 'forwards' });
      out.cancel();
    };
  }

  /** The last screen: the words under the case in the middle. */
  showPick(k) {
    const el = this.slidesEl.lastElementChild, c = this.list[k];
    if (!el || !c) return;
    if (this.pickAt != null && this.pickAt !== k) el.classList.add('touched');   // they have found the swipe: drop the hint
    this.pickAt = k;
    const rank = c.rank ? c.rank.text : c.chip || '';
    let beat = 0;
    const put = (n, html) => {
      if (n.dataset.now === html) return;
      const first = n.dataset.now == null;
      n.dataset.now = html;
      if (first) n.innerHTML = html; else this.swap(n, html, 45 * beat++);
    };
    put(el.querySelector('.pk-k'), `${String(k + 1).padStart(2, '0')} · ${esc(c.kicker)}`);
    const m = el.querySelector('.pk-open .mega');
    m.dataset.final = c.big;
    put(m, digitize(c.big));
    const r = el.querySelector('.pk-r');
    r.classList.toggle('none', !rank);
    put(r, esc(rank));
    const b = el.querySelector('.pk-open');
    b.dataset.id = c.id;
    b.setAttribute('aria-label', `Open ${c.kicker}`);
    this.fit(el);
  }

  /** A word about whatever the pointer is over, beside the pointer. */
  probe(text) {
    const p = this.probeEl;
    if (!text) { p.classList.remove('on'); p.textContent = ''; return; }
    p.textContent = text;
    p.classList.add('on');
    if (this.stage) this.placeProbe(this.stage.ptr.px, this.stage.ptr.py);
  }

  placeProbe(x, y) {
    const p = this.probeEl, r = this.root.getBoundingClientRect();
    const w = p.offsetWidth;
    const left = Math.min(r.width - w - 12, Math.max(12, x - r.left + 16));
    p.style.transform = `translate3d(${left.toFixed(0)}px, ${Math.max(12, y - r.top - 34).toFixed(0)}px, 0)`;
  }

  /**
   * Size headline type to its line. `data-fit` shrinks type that would
   * overflow; `data-max` caps it (a percentage of the column). Counting
   * numbers are measured at their final value so they don't resize as they run.
   */
  fit(el = this.slidesEl.children[this.i]) {
    if (!el) return;
    const column = this.slidesEl.clientWidth;
    el.querySelectorAll('[data-fit]').forEach((t) => {
      const box = t.closest('.fitbox');
      const avail = box ? box.clientWidth : 0;
      if (!avail) return;
      t.style.fontSize = '';
      const keep = t.dataset.final != null ? t.innerHTML : null;
      if (keep != null) t.innerHTML = digitize(t.dataset.final);
      const width = t.offsetWidth;
      const base = parseFloat(getComputedStyle(t).fontSize);
      let size = base;
      if (width > avail) size = (base * avail) / width;
      if (t.dataset.max) size = Math.min(size, (column * Number(t.dataset.max)) / 100);
      t.style.fontSize = `${Math.floor(size * 10) / 10}px`;
      if (keep != null) t.innerHTML = keep;
    });
    // The index: tell the grid how many rows it has, so it can share out the height.
    const grid = el.classList.contains('s-index') ? el.querySelector('.cc-grid') : null;
    if (grid) {
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 2;
      grid.style.setProperty('--rows', Math.ceil(grid.children.length / cols));
    }
    // The type poster: as big as its longest word allows.
    el.querySelectorAll('.poster').forEach((p) => {
      p.style.fontSize = '';
      const words = [...p.querySelectorAll('b')];
      words.forEach((b) => { b.style.display = 'inline-block'; });
      const widest = Math.max(1, ...words.map((b) => b.offsetWidth));
      words.forEach((b) => { b.style.display = ''; });
      const avail = p.clientWidth * 0.9;                       // leave room for the italic's overhang
      if (widest > avail) p.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(p).fontSize) * (avail / widest) * 10) / 10}px`;
    });
  }

  /** Start the reel. `at` opens on a chapter id; `type` previews another business type. */
  open(Y, { at = null, type = null } = {}) {
    this.Y = Y;
    this.type = type;
    this.active = true;
    this.list = chapters(Y, { type }).filter((c) => VIEW[c.id]);
    this.ticksEl.innerHTML = this.list.map((c, i) =>
      `<button class="tick" data-act="tick" data-i="${i}" data-n="${i + 1}" aria-label="${esc(c.kicker)}"><i><b></b></i></button>`).join('');
    const setup = (c) => (c.setup ? `<div class="setup"><p class="setup-line">${esc(c.setup[0])}</p>${c.setup[1] ? `<p class="setup-sub">${esc(c.setup[1])}</p>` : ''}</div>` : '');
    this.slidesEl.innerHTML = this.list.map((c, i) =>
      `<article class="slide s-${c.id}${c.setup ? ' has-setup' : ''}" data-i="${i}" aria-hidden="true">${setup(c)}${VIEW[c.id].html(c, Y)}</article>`).join('') + `
      <article class="slide s-index" aria-hidden="true">
        <div class="idx">
          <p class="eyebrow">Slashed ${Y.year}</p>
          ${chapterCards(this.list)}
          <div class="pick">
            <p class="eyebrow pk-k"></p>
            <div class="fitbox"><button class="pk-open" data-act="chapter" data-id=""><span class="mega" data-fit data-max="24"></span></button></div>
            <p class="chip pk-r"></p>
            <p class="pk-cue">Swipe. Tap a card to open it.</p>
          </div>
          <div class="actions">
            <button class="link gold" data-act="party">Party</button>
            <button class="link" data-act="journey">Story</button>
            <button class="link" data-act="share">Share</button>
            <button class="link" data-act="explore">Overview</button>
          </div>
        </div>
      </article>`;
    this.i = -1;
    this.pickAt = null;
    const start = at ? this.list.findIndex((c) => c.id === at) : 0;
    this.go(Math.max(0, start));
  }

  close() {
    this.active = false;
    if (this.leaving) { this.leaving.el.classList.remove('out'); this.leaving = null; }
    this.clear();
    this.want = null;
    this.probe(null);
  }

  clear() {
    this.waits = [];
    this.tweens = [];
  }

  /**
   * Advance delayed callbacks and count-ups. These run off the frame loop, not
   * window timers, so they keep working inside an immersive session where the
   * page's own requestAnimationFrame is paused.
   */
  advance(dt) {
    for (let k = 0; k < this.waits.length; k++) {
      const w = this.waits[k];
      if (w.fired) continue;
      w.t -= dt;
      if (w.t <= 0) { w.fired = true; w.fn(); }
    }
    for (let k = 0; k < this.tweens.length; k++) {
      const tw = this.tweens[k];
      if (tw.done) continue;
      let p;
      if (tw.meter && this.stage && !this.stage.spatial && this.stage.shot) {
        p = this.stage.pending ? 0 : this.stage.meter;       // the stage is counting; follow it
      } else {
        if (tw.wait > 0) { tw.wait -= dt; continue; }
        tw.t += dt;
        p = tw.easing(Math.min(1, tw.t / tw.dur));
      }
      const text = tw.fmt(tw.to * p);
      if (text !== tw.last) { tw.el.innerHTML = digitize(text); tw.last = text; }
      if (tw.live) this.stage.captionBig(text);
      // The count is heard as well as seen: a tick for each step it climbs, a note where it lands.
      // The note comes when the figure stops changing, which with a long ease is well before the tween ends.
      const step = Math.floor(p * tw.steps);
      if (step > tw.k) { tw.k = step; if (!tw.landed) this.cb.onStep && this.cb.onStep(p); }
      if (!tw.landed && p > 0.5 && text === (tw.end ?? (tw.end = tw.fmt(tw.to)))) { tw.landed = true; this.cb.onLand && this.cb.onLand(); }
      if (p >= 1) { tw.done = true; tw.onDone && tw.onDone(); }
    }
  }

  ctx() {
    const add = (el, to, fmt, opts, meter) => {
      const dur = (opts.dur ?? 1600) / 1000;
      el.innerHTML = digitize(fmt(0));
      el.dataset.value = to;
      this.tweens.push({
        el, to, fmt, meter,
        // In spatial mode the floating caption counts along with the DOM.
        live: !!(this.stage && this.stage.spatial && this.caption && this.caption.big === fmt(to)),
        dur: this.reduced ? Math.min(dur, 0.4) : dur,
        wait: (opts.delay ?? 0) / 1000 + this.lead,
        easing: opts.easing || ease.outExpo,
        onDone: opts.onDone, t: 0, done: false, last: null,
        steps: Math.round(clamp(dur * 9, 8, 30)), k: 0,
      });
    };
    return {
      Y: this.Y,
      after: (ms, fn) => { this.waits.push({ t: ms / 1000 + this.lead, fn, fired: false }); },
      say: (el, w, o) => this.say(el, w, o),
      swap: (n, html) => this.swap(n, html),
      /** Reach this chapter's shot, if it is the one on stage (it is not while the stage is still cutting to it). */
      shot: (name, fn) => { const S = this.stage; if (S && !S.pending && S.shot && S.shotName === name) fn(S.shot, S); },
      /** Keep the chapter up for this many seconds (a clip's length, say). */
      holdFor: (sec) => { this.durOverride = this.lead + sec; },
      /** Count up over time. */
      count: (el, to, opts = {}) => add(el, to, opts.fmt || num, opts, false),
      /** Count with whatever the stage is doing (cards landing, a bar rising). */
      follow: (el, to, fmt, opts = {}) => {
        const slide = el.closest('.slide');
        add(el, to, fmt, { ...opts, easing: ease.inOutCubic, onDone: () => { slide.classList.add('landed'); this.buzz(16); } }, true);
      },
    };
  }

  buzz(ms) {
    // Haptics need a real tap first; skip quietly otherwise.
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms);
  }

  goId(id) {
    const i = this.list.findIndex((c) => c.id === id);
    if (i >= 0) this.go(i);
  }

  /**
   * What the share piece for the chapter on screen needs (chapterloop.js): its words, how its figure counts, and
   * its shot, told to play straight through. Null where the type poster is the thing to share instead: the type
   * itself, and the chapters that name a merchant or a person, which are not for posting.
   */
  shareOf(c = this.chapter) {
    if (!c || c.private || c.id === 'standing' || c.id === 'thanks') return null;
    const [name, params] = VIEW[c.id].shot(c, this.Y);
    const p = { ...params };
    if ('lead' in p) p.lead = 0;
    if ('auto' in p) p.auto = true;                        // nobody is there to say which fact is up: it steps through them
    if (c.id === 'field') {
      // The pouch shows one thing at a time: post the one that is in it now, with its own words.
      const f = c.feats[(c === this.chapter ? this.feat || 0 : 0) % c.feats.length];
      p.symbols = [f.symbol];
      return {
        id: f.id === 'field' ? 'field' : `field-${f.id}`, kicker: f.kicker, big: topFmt(f.pct), unit: null, line: f.line,
        count: (k) => topFmt(50 - (50 - f.pct) * k), chip: null, shot: [name, p],
      };
    }
    return {
      id: c.id, kicker: c.kicker, big: c.big, unit: c.unit || null, line: c.line,
      count: c.value != null && c.fmt ? (k) => c.fmt(c.value * k) : null,
      chip: c.rank ? c.rank.text : c.chip || null,         // (the twin's match)
      shot: [name, p],
    };
  }

  /** Play the chapter on screen again from its start (the stage was lent out and has come back empty-handed). */
  replay() {
    if (this.active && this.i >= 0) this.go(this.i);
  }

  go(i) {
    if (i < 0 || i > this.list.length || this.frozen) return;
    this.clear();
    this.probe(null);
    const els = this.slidesEl.children;
    if (this.i >= 0 && els[this.i] && this.i !== i) {
      const old = els[this.i];
      old.classList.remove('on', 'landed', 'held', 'probing');
      old.setAttribute('aria-hidden', 'true');
      // It leaves in the time the stage takes to dip, rather than being switched off.
      if (!this.reduced) {
        if (this.leaving) this.leaving.el.classList.remove('out');
        old.classList.add('out');
        this.leaving = { el: old, t: 0.46 };                 // cleared by the reel's own clock (see tick)
      }
    }
    this.i = i;
    this.elapsed = 0;
    this.hold = 0; this.seg = 0; this.feat = 0; this.focused = false; this.durOverride = 0;
    if (this.i >= 0 && els[this.i]) els[this.i].querySelectorAll('video').forEach((v) => v.pause());
    const next = this.list[i];
    this.lead = next && next.setup ? LEAD : 0;
    const el = els[i];
    if (this.leaving && this.leaving.el === el) this.leaving = null;
    el.classList.remove('landed', 'held', 'out', 'probing');
    el.classList.toggle('pre', this.lead > 0);
    el.style.setProperty('--lead', `${this.lead * 1000}ms`);
    if (this.lead) this.waits.push({ t: this.lead, fn: () => el.classList.remove('pre'), fired: false });
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
    const c = this.chapter;
    this.root.dataset.slide = c ? c.id : 'index';
    this.root.classList.toggle('can-share', !!c);            // every chapter can be posted (see shareOf)
    this.root.classList.toggle('at-index', !c);
    this.paintTicks();
    this.cb.onChapter && this.cb.onChapter({ i, id: c ? c.id : 'index', lead: this.lead });

    if (!c) {
      // The index: every chapter as a card in a case, on an arc. It opens on the type, which is who they are.
      const at = this.pickAt ?? Math.max(0, this.list.findIndex((x) => x.id === 'standing'));
      this.setShot(['cases', {
        year: this.Y.year, at,
        items: this.list.map((x) => ({ id: x.id, kicker: x.kicker, big: x.big, rank: x.rank ? x.rank.text : x.chip || null })),
      }]);
      this.showPick(at);
      this.fit(el);                                          // tells the grid how many rows it has
      this.cb.onMood && this.cb.onMood(0.05);
      this.caption = null;
      return;
    }
    const v = VIEW[c.id];
    this.caption = { kicker: c.kicker, big: c.big, bigLabel: '', quote: c.line, bigSerif: c.id === 'standing' };
    this.setShot(v.shot(c, this.Y));
    this.fit(el);
    v.enter && v.enter(el, this.ctx(), c);
    this.cb.onMood && this.cb.onMood(v.mood ?? 0.14);
    this.stage && this.stage.setCaption(this.caption);
  }

  setShot(shot) {
    this.want = shot;
    this.stage && this.stage.go(...shot);
  }

  next() {
    if (this.i >= this.list.length) return;
    this.go(this.i + 1);
  }

  prev() {
    this.go(Math.max(0, this.i - 1));
  }

  /** Each slash fills from the bottom as its chapter plays. */
  paintTicks(p = 0) {
    const ticks = this.ticksEl.children;
    for (let k = 0; k < ticks.length; k++) {
      const v = k < this.i ? 1 : k === this.i ? p : 0;
      ticks[k].firstChild.firstChild.style.transform = `scaleY(${v})`;
      ticks[k].classList.toggle('now', k === this.i);
    }
  }

  tick(dt) {
    if (!this.active || this.frozen) return;                 // frozen: the share sheet is open over it
    if (this.leaving && (this.leaving.t -= dt) <= 0) { this.leaving.el.classList.remove('out'); this.leaving = null; }
    this.advance(dt);
    const c = this.chapter;
    if (!c) return;
    const v = VIEW[c.id];
    // Type that is pinned to the shot follows the camera every frame.
    const S = this.stage;
    if (v.track && S && !S.spatial && !S.pending && S.shot && S.shotName === this.want[0]) {
      v.track(this.slidesEl.children[this.i], S, S.state);
    }
    if (this.paused) return;
    if (this.hold > 0) { this.hold -= dt; return; }          // a hand is on something: wait (but not for ever)
    const dur = this.durOverride || this.lead + (typeof v.dur === 'function' ? v.dur(c, this.Y, S && !S.pending ? S : null) : v.dur);
    this.elapsed += dt;
    const p = Math.min(1, this.elapsed / dur);
    this.ticksEl.children[this.i].firstChild.firstChild.style.transform = `scaleY(${p})`;
    if (p >= 1) this.next();
  }
}
