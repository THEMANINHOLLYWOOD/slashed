// Slashed — small pictures of the year, for Ask (ask.js).
//
// An answer in Ask is a sentence and, under it, a picture of the figures it is about: a row of columns for
// anything that runs through the year, bars for anything ranked, one split bar for a whole and its parts, pairs
// for this year against the last, one big figure when one figure is the answer. Each is made of plain elements
// (no canvas, nothing to load), comes in piece by piece, and can be played with:
//   · touch or point at a column or a bar and the line above it says what it is;
//   · a row of small buttons under it changes the picture in place (biggest first, the top five, shares instead
//     of amounts, last year laid behind this one, bars turned into one split bar);
//   · in a quiz the amounts are hidden until one is picked.
//
// Nobody types figures into these. A picture is asked for by name (`view`), and the numbers are read here from the
// year the page already has; the one free-form kind (`chart`, figures an answer quotes from the page's own text)
// is checked and clipped before it is drawn.
//
//   const v = mountViz(el, Y, { view: 'months', focus: 'November', guess: false });   // or { chart: {...} }
//   v.title    what it is called (for the conversation kept on the device)
//
// Removable with Ask: nothing else uses this file.

import { YEARS, getYear, MONTHS, MONTHS_LONG, DAYS_LONG } from './data.js';
import { usd, usdShort, num, pct, hourShort, esc } from './util.js';
import { logo } from './logos.js';   // each vendor's mark beside its name: remove this line and the `logo(` call below

const prevYear = (Y) => (!Y.own && YEARS.includes(Y.year - 1) ? getYear(Y.year - 1) : null);   // (never the demo against someone's own year)
const sum = (a) => a.reduce((s, v) => s + v, 0);

const FMT = {
  usd: (v) => usdShort(v),
  count: (v) => num(v),
  share: (v) => pct(v, v < 0.1 ? 1 : 0),
  hours: (v) => `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10}h`,
  miles: (v) => `${num(v)} mi`,
};
const FULL = { usd: (v) => usd(v), count: (v) => num(v), share: FMT.share, hours: FMT.hours, miles: FMT.miles };

/** Spend by day of the week, from the year's days. */
function weekdays(Y) {
  const t = new Array(7).fill(0), first = new Date(Y.year, 0, 1).getDay();
  Y.daily.forEach((v, i) => { t[(first + i) % 7] += v; });
  return [1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: DAYS_LONG[d].slice(0, 3), long: DAYS_LONG[d], value: t[d] }));
}

/** Which calendar a picture along the year covers: all of it. */
const whole = (Y) => `${Y.year} · Jan 1 – Dec 31`;

/**
 * The pictures there are, by name. Each gives { kind, title, unit, items: [{ label, long, value, note }], prev }
 * (`prev`: the same figures the year before, where there was one), and which chapter of the reel it is about.
 */
export const VIEWS = {
  months: (Y) => ({ kind: 'columns', title: 'Spend by month', unit: 'usd', chapter: 'volume', span: whole(Y),
    items: Y.spendM.map((v, i) => ({ label: MONTHS[i], long: `${MONTHS_LONG[i]} ${Y.year}`, value: v })), prev: prevYear(Y) && prevYear(Y).spendM }),
  weekdays: (Y) => ({ kind: 'columns', title: 'Spend by day of the week', unit: 'usd', chapter: 'spike', items: weekdays(Y) }),
  spike: (Y) => {
    const a = Math.max(0, Y.spike.doy - 10), b = Math.min(Y.daily.length, Y.spike.doy + 11);
    return { kind: 'columns', title: `The days round ${Y.spike.label}`, unit: 'usd', chapter: 'spike', every: 5, span: String(Y.year),
      items: Y.daily.slice(a, b).map((v, i) => { const d = new Date(Y.year, 0, a + i + 1); return { label: String(d.getDate()), long: `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}, ${Y.year}`, value: v }; }) };
  },
  cards: (Y) => ({ kind: 'columns', title: 'Cards issued by month', unit: 'count', chapter: 'issued', span: whole(Y),
    items: Y.cardsM.map((v, i) => ({ label: MONTHS[i], long: `${MONTHS_LONG[i]} ${Y.year}`, value: v })), prev: prevYear(Y) && prevYear(Y).cardsM }),
  hours: (Y) => ({ kind: 'columns', title: 'When the cards were used', unit: 'share', chapter: 'clock', every: 6,
    items: Y.hours.map((v, h) => ({ label: hourShort(h), long: hourShort(h), value: v })) }),
  weeks: (Y) => ({ kind: 'columns', title: 'Hours in Slash, week by week', unit: 'hours', chapter: 'hours', every: 13, span: whole(Y),
    items: Y.weeks.map((v, i) => ({ label: (Y.weekLabels[i] || '').split(' ')[0].slice(0, 3), long: `Week of ${Y.weekLabels[i]}, ${Y.year}`, value: v })) }),
  vendors: (Y) => ({ kind: 'bars', title: 'Top vendors', unit: 'usd', chapter: 'vendors',
    // (a share here is of all card spend, as the page says it, not of the twelve listed)
    total: Y.merchants[0] && Y.merchants[0].share ? Y.merchants[0].amount / Y.merchants[0].share : 0,
    items: Y.merchants.map((m) => ({ label: m.short || m.name, long: m.name, value: m.amount, note: `${m.months} of 12 months`, mark: m })) }),
  mix: (Y) => ({ kind: 'bars', title: 'Where the spend went', unit: 'usd', chapter: 'mix', whole: true,
    items: Y.mix.map((m) => ({ label: m.label, long: m.label, value: m.amount })) }),
  countries: (Y) => ({ kind: 'bars', title: 'Spend abroad, by country', unit: 'usd', chapter: 'map',
    items: [...Y.countries].sort((a, b) => b.amount - a.amount).map((c) => ({ label: c.short || c.name, long: `${c.city}, ${c.name}`, value: c.amount, note: `${num(c.payments)} payments · ${num(c.miles)} miles from HQ` })) }),
  returned: (Y) => ({ kind: 'split', title: 'What came back', unit: 'usd', chapter: 'returned', whole: true,
    items: [{ label: 'Cashback', long: 'Cashback', value: Y.cashback }, { label: 'Treasury yield', long: 'Treasury yield', value: Y.yield }] }),
  agents: (Y) => ({ kind: 'split', title: 'Payments made by agents', unit: 'count', chapter: 'agents', whole: true,
    items: [{ label: 'API', long: 'Through the API', value: Y.agents.api }, { label: 'MCP', long: 'Through MCP', value: Y.agents.mcp }] }),
  compare: (Y) => {
    const P = prevYear(Y);
    const rows = [
      ['Spend', 'usd', Y.spend, P && P.spend], ['Cards issued', 'count', Y.cards, P && P.cards],
      ['Came back', 'usd', Y.returned, P && P.returned], ['Countries', 'count', Y.countries.length, P && P.countries.length],
      ['Agents', 'count', Y.agents.total, P && P.agents.total, 'Payments made by agents'], ['Hours in Slash', 'hours', Y.hoursIn, P && P.hoursIn],
    ];
    return { kind: 'pairs', title: P ? `${Y.year} against ${P.year}` : `${Y.year} at a glance`, unit: 'usd', chapter: 'volume', years: [Y.year, P && P.year],
      items: rows.map(([label, unit, value, prev, long]) => ({ label, long: long || label, unit, value, prev: prev == null ? null : prev })) };
  },
};
export const VIEW_IDS = Object.keys(VIEWS);

/** One figure, when one figure is the answer: `focus` names it. */
export const FIGURES = {
  spend: (Y) => ({ value: usdShort(Y.spend), label: `moved through Slash in ${Y.year}`, spark: Y.spendM }),
  cards: (Y) => ({ value: num(Y.cards), label: 'cards issued', spark: Y.cardsM }),
  returned: (Y) => ({ value: usd(Y.returned), label: 'came back, in cashback and yield' }),
  countries: (Y) => ({ value: num(Y.countries.length), label: 'countries paid' }),
  streak: (Y) => ({ value: num(Y.streak), label: 'days in a row with a swipe' }),
  spike: (Y) => ({ value: usdShort(Y.spike.amount), label: `on ${Y.spike.label}, the biggest day`, spark: Y.daily.slice(Math.max(0, Y.spike.doy - 20), Y.spike.doy + 21) }),
  agents: (Y) => ({ value: num(Y.agents.total), label: 'payments made by agents' }),
  hours: (Y) => ({ value: num(Y.hoursIn), label: 'hours in Slash', spark: Y.weeks }),
};
export const FIGURE_IDS = Object.keys(FIGURES);

/** A free-form chart from an answer: kept to what can be drawn, and to a sensible size. */
export function tidy(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.items)) return null;
  const items = c.items.slice(0, 12)
    .map((x) => ({ label: String(x && x.label != null ? x.label : '').slice(0, 22), long: String(x && x.label != null ? x.label : '').slice(0, 40), value: Number(x && x.value), note: x && x.note ? String(x.note).slice(0, 60) : '' }))
    .filter((x) => x.label && Number.isFinite(x.value) && x.value >= 0);
  if (items.length < 2) return null;
  const kind = ['bars', 'columns', 'split'].includes(c.kind) ? c.kind : 'bars';
  const unit = c.unit === 'percent' ? 'share' : FMT[c.unit] ? c.unit : 'count';
  if (unit === 'share') items.forEach((x) => { if (x.value > 1) x.value /= 100; });
  return { kind, title: String(c.title || '').slice(0, 60), unit, items, whole: kind === 'split' };
}

const spark = (vals) => {
  const max = Math.max(...vals, 1), n = vals.length;
  const pts = vals.map((v, i) => `${((i / (n - 1)) * 100).toFixed(1)},${(30 - (v / max) * 28).toFixed(1)}`).join(' ');
  return `<svg class="vz-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
};

/**
 * Draw a picture into `el`. `spec` is { view, focus, guess } or { chart } or { figure }.
 * Returns { title } or null when there is nothing to draw.
 */
export function mountViz(el, Y, spec = {}) {
  el.classList.add('vz');
  // ---- one figure
  if (spec.figure && FIGURES[spec.figure]) {
    const f = FIGURES[spec.figure](Y);
    el.classList.add('vz-stat');
    el.innerHTML = `<p class="vz-big">${esc(f.value)}</p><p class="vz-sub">${esc(f.label)}</p>${f.spark && f.spark.length > 2 ? spark(f.spark) : ''}`;
    return { title: f.label };
  }
  const D = spec.chart ? tidy(spec.chart) : VIEWS[spec.view] ? VIEWS[spec.view](Y) : null;
  if (!D || !D.items.length) { el.remove(); return null; }

  const st = {
    sorted: false, top: false, share: false, prev: false,
    kind: D.kind, pick: -1,
    quiz: !!spec.guess && D.kind !== 'pairs' && D.items.length > 2, guessed: -1,
  };
  const fmt = (v, unit = D.unit) => (st.share && D.kind !== 'pairs' ? FMT.share(v / total) : (FMT[unit] || FMT.count)(v));
  const total = D.total || sum(D.items.map((x) => x.value)) || 1;
  const best = D.items.reduce((b, x, i) => (x.value > D.items[b].value ? i : b), 0);
  // What was asked about is picked out to begin with.
  if (spec.focus && !st.quiz) {
    const f = String(spec.focus).toLowerCase();
    st.pick = D.items.findIndex((x) => x.long.toLowerCase().includes(f) || x.label.toLowerCase() === f || f.includes(x.long.toLowerCase()));
  }

  // A long ranking opens on its first five (the chip under it brings the rest), unless what was asked about is further down.
  if (D.kind === 'bars' && D.items.length > 6) st.top = st.pick < 0 || D.items.filter((x) => x.value > D.items[st.pick].value).length < 5;

  const head = document.createElement('div'); head.className = 'vz-head';
  const body = document.createElement('div'); body.className = 'vz-body';
  const chips = document.createElement('div'); chips.className = 'vz-chips';
  el.append(head, body, chips);

  /** The line above the picture: its name, or whatever is picked. */
  const say = () => {
    const x = st.pick >= 0 ? D.items[st.pick] : null;
    if (st.quiz && st.guessed < 0) { head.innerHTML = `<span class="vz-t">${esc(spec.prompt || 'Which was the biggest? Pick one.')}</span>`; return; }
    if (!x) { head.innerHTML = `<span class="vz-t">${esc(D.title)}</span>${D.span ? `<span class="vz-n">${esc(D.span)}</span>` : ''}`; return; }
    const v = D.kind === 'pairs'
      ? `${(FULL[x.unit] || FULL.count)(x.value)}${x.prev != null ? ` · ${(FMT[x.unit] || FMT.count)(x.prev)} in ${D.years[1]}` : ''}`
      : `${st.share ? FMT.share(x.value / total) : (FULL[D.unit] || FULL.count)(x.value)}${!st.share && D.unit !== 'share' && D.items.length > 2 ? ` · ${FMT.share(x.value / total)}` : ''}`;
    head.innerHTML = `<span class="vz-t on">${esc(x.long)}</span><span class="vz-v">${esc(v)}</span>${x.note ? `<span class="vz-n">${esc(x.note)}</span>` : ''}`;
  };

  const order = () => {
    let ix = D.items.map((_, i) => i);
    const byValue = (a, b) => D.items[b].value - D.items[a].value;
    // A quiz gives nothing away: for things that are ranked, five of them in the order of their names.
    if (st.quiz && st.guessed < 0 && D.kind !== 'columns') return [...ix].sort(byValue).slice(0, 5).sort((a, b) => D.items[a].label.localeCompare(D.items[b].label));
    if (st.top) ix = [...ix].sort(byValue).slice(0, 5).sort((a, b) => a - b);
    // Bars and a split bar are always biggest first; columns run in their own order unless asked.
    if ((D.kind !== 'columns' && D.kind !== 'pairs') || st.sorted) ix.sort(byValue);
    return ix;
  };

  const draw = () => {
    const ix = order();
    const hidden = st.quiz && st.guessed < 0;
    const max = Math.max(...ix.map((i) => Math.max(D.items[i].value, st.prev && D.prev ? D.prev[i] || 0 : 0)), 1e-9);
    body.className = `vz-body vz-${st.kind}${hidden ? ' hidden' : ''}${st.quiz && st.guessed >= 0 ? ' revealed' : ''}`;
    if (st.kind === 'columns') {
      const every = ix.length > 14 ? (D.every || Math.ceil(ix.length / 5)) : 1;
      body.style.setProperty('--n', ix.length);
      body.innerHTML = ix.map((i, k) => {
        const x = D.items[i], h = hidden ? 0.42 + 0.1 * Math.sin(k * 1.7) : x.value / max;
        const ghost = st.prev && D.prev && !hidden ? `<i class="vz-ghost" style="--h:${((D.prev[i] || 0) / max).toFixed(4)}"></i>` : '';
        const cls = `${i === st.pick ? ' on' : ''}${!hidden && i === best ? ' best' : ''}${st.guessed === i ? (i === best ? ' right' : ' wrong') : ''}`;
        return `<button type="button" class="vz-col${cls}" data-i="${i}" style="--h:${h.toFixed(4)};--k:${k}" aria-label="${esc(x.long)}${hidden ? '' : `, ${esc(fmt(x.value))}`}">${ghost}<i class="vz-bar"></i><span class="vz-l">${k % every === 0 || ix.length <= 14 ? esc(x.label) : ''}</span></button>`;
      }).join('');
    } else if (st.kind === 'split') {
      const t = sum(ix.map((i) => D.items[i].value)) || 1;
      body.innerHTML = `<div class="vz-track">${ix.map((i, k) => `<button type="button" class="vz-seg${i === st.pick ? ' on' : ''}" data-i="${i}" style="--w:${(D.items[i].value / t).toFixed(4)};--k:${k};--tone:${k}" aria-label="${esc(D.items[i].long)}"></button>`).join('')}</div>
        <div class="vz-legend">${ix.map((i, k) => `<button type="button" class="vz-key${i === st.pick ? ' on' : ''}" data-i="${i}" style="--k:${k};--tone:${k}"><i></i><span>${esc(D.items[i].label)}</span><b>${hidden ? '?' : esc(st.share ? FMT.share(D.items[i].value / t) : fmt(D.items[i].value))}</b></button>`).join('')}</div>`;
    } else if (st.kind === 'pairs') {
      body.innerHTML = ix.map((i, k) => {
        const x = D.items[i], m = Math.max(x.value, x.prev || 0, 1e-9), d = x.prev ? x.value / x.prev - 1 : null;
        return `<button type="button" class="vz-pair${i === st.pick ? ' on' : ''}" data-i="${i}" style="--k:${k}">
          <span class="vz-pl">${esc(x.label)}</span>
          <span class="vz-pb"><i class="vz-now" style="--w:${(x.value / m).toFixed(4)}"></i>${x.prev != null ? `<i class="vz-was" style="--w:${(x.prev / m).toFixed(4)}"></i>` : ''}</span>
          <span class="vz-pv">${esc((FMT[x.unit] || FMT.count)(x.value))}${d != null ? `<em class="${d >= 0 ? 'up' : 'down'}">${d >= 1 ? `${(d + 1).toFixed(1)}×` : `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}%`}</em>` : ''}</span></button>`;
      }).join('');
    } else {
      body.innerHTML = ix.map((i, k) => {
        const x = D.items[i], w = hidden ? 0.5 + 0.12 * Math.sin(k * 2.1) : x.value / max;
        const cls = `${i === st.pick ? ' on' : ''}${!hidden && i === best ? ' best' : ''}${st.guessed === i ? (i === best ? ' right' : ' wrong') : ''}`;
        return `<button type="button" class="vz-row${cls}" data-i="${i}" style="--w:${w.toFixed(4)};--k:${k}"><span class="vz-rl">${x.mark ? logo(x.mark) : ''}${esc(x.label)}</span><span class="vz-rb"><i></i></span><span class="vz-rv">${hidden ? '?' : esc(fmt(x.value))}</span></button>`;
      }).join('');
    }
    say();
    drawChips();
  };

  /** The buttons under it: each changes the picture in place. */
  const drawChips = () => {
    const c = [];
    if (st.quiz && st.guessed < 0) { chips.innerHTML = ''; return; }
    if (D.kind === 'columns' && st.kind === 'columns') c.push(['sorted', st.sorted ? 'In order' : 'Biggest first']);
    if (D.items.length > 6 && st.kind !== 'split') c.push(['top', st.top ? `All ${D.items.length}` : 'Top 5']);
    if (D.unit !== 'share' && D.kind !== 'pairs' && D.items.length > 1) c.push(['share', st.share ? (D.unit === 'usd' ? 'Dollars' : 'Amounts') : 'Shares']);
    if (D.prev && st.kind === 'columns') c.push(['prev', st.prev ? `Only ${Y.year}` : `Against ${Y.year - 1}`]);
    if (D.whole && D.items.length <= 6) c.push(['kind', st.kind === 'split' ? 'As bars' : 'As one bar']);
    chips.innerHTML = c.map(([k, label]) => `<button type="button" class="vz-chip" data-c="${k}">${esc(label)}</button>`).join('');
  };

  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]');
    if (c) {
      const k = c.dataset.c;
      if (k === 'kind') st.kind = st.kind === 'split' ? 'bars' : 'split'; else st[k] = !st[k];
      el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh');
      draw();
      return;
    }
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (st.quiz && st.guessed < 0) {
      // The quiz: one pick, and everything is shown.
      st.guessed = i; st.pick = best;
      el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh');
      draw();
      const right = i === best, x = D.items[best];
      head.innerHTML = `<span class="vz-t on">${right ? 'Yes.' : 'Not quite.'} ${esc(x.long)}</span><span class="vz-v">${esc((FULL[D.unit] || FULL.count)(x.value))}</span>`;
      el.dispatchEvent(new CustomEvent('vz-guess', { bubbles: true, detail: { right, answer: x.long, picked: D.items[i].long } }));
      return;
    }
    st.pick = st.pick === i ? -1 : i;
    body.querySelectorAll('[data-i]').forEach((n) => n.classList.toggle('on', Number(n.dataset.i) === st.pick));
    say();
  });
  // A cursor passing over says what each one is, without picking it.
  el.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || (st.quiz && st.guessed < 0)) return;
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const keep = st.pick; st.pick = Number(b.dataset.i); say(); st.pick = keep;
  });
  el.addEventListener('pointerleave', () => say());

  el.classList.add('fresh');
  draw();
  return { title: D.title, chapter: D.chapter || null };
}
