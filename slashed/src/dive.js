// Wrapped — the deep dive: every figure behind the chapter on screen.
//
// The reel says one thing at a time. Under it, for anyone who wants more, "Your stats" in the slash menu (menu.js)
// opens the chapter's books ("All 11 countries", "Every month"): a few headline figures, then one row per country, month, vendor, hour or week. A row
// opens into its own facts, and picking it points the stage at it (the globe turns to the country, the month's
// cards come forward) while the reel's words say what it is. Phones get a sheet from the bottom with the stage lifted
// into the space above; wide screens get a panel down the right with the stage moved over to the left.
//
// Removable: delete the two lines in story.js that make a Dive (`new Dive(...)`, marked) and it is gone; this
// file loads its own stylesheet, dive.css.

import { dock } from './dock.js';
import { MONTHS_LONG, DAYS_LONG } from './data.js';
import { usd, usdShort, num, pct, hourShort, esc, icon } from './util.js';
import { logo } from './logos.js';   // each vendor's mark beside its name: remove this line and the `logo(` call below
import { fx } from './sound.js';

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../dive.css', import.meta.url).href;
document.head.appendChild(link);
// Until its sheet has arrived what it builds stays out of the page: shown unstyled, it would flash up and then
// slide away as the styles came in.
const styled = new Promise((r) => { link.onload = link.onerror = r; });

// ------------------------------------------------------------------ formats

// The window's width, kept as it changes: read in a frame, `innerWidth` has the page lay itself out again first.
let VW = innerWidth;
addEventListener('resize', () => { VW = innerWidth; });
// (Under an hour, in minutes: a light year's busiest week is "12 min", never "0.2 h" or "0 h". From an hour, as given.)
const hm = (h, asHours) => (h < 0.95 ? `${Math.max(1, Math.round(h * 60))} min` : asHours);
const signed = (x) => `${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`;
const times = (a, b) => { const r = a / Math.max(1e-9, b); return `${r >= 10 ? Math.round(r) : r.toFixed(1).replace(/\.0$/, '')}×`; };
const big = (n) => (n >= 1e12 ? `${(n / 1e12).toFixed(1)}T` : n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : num(n));
const local = (p) => `${p.sym}${big(p.local)}`;
const tzFmt = (h) => (h === 0 ? 'Same as HQ' : `${h > 0 ? '+' : '−'}${Math.floor(Math.abs(h))}${Math.abs(h) % 1 ? '½' : ''} h`);
const dayLabel = (Y, i) => { let m = 11; while (m > 0 && Y.monthStart[m] > i) m--; return `${MONTHS_LONG[m]} ${i - Y.monthStart[m] + 1}`; };
const weekday = (Y, i) => DAYS_LONG[new Date(Y.year, 0, 1 + i).getDay()];
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

// ------------------------------------------------------------------ the books, chapter by chapter
//
// Each returns { pill, kicker, title, sum: [{ k, v, s }], rows: [{ id, name, sub, value, bar, tag, facts, spark,
// focus, cue }] }. A `spark` is a row's bars: { values, label, tip(i, value) (what bar i is, said when it is
// touched), tick(i) ({ t, major }: its letter or number under it, shown always when major) }. `focus` is what the chapter's own words are told (as a hand on the stage would tell them);
// `cue` is what the stage is told to point at (the same values the reel's beats use).

const BOOKS = {
  volume(c, Y) {
    const max = Math.max(...Y.spendM);
    return {
      pill: 'Every month', kicker: `Volume · ${Y.year}`, title: 'Every month',
      sum: [
        { k: 'This year', v: usdShort(Y.spend) },
        { k: 'Average month', v: usdShort(Y.avgMonth) },
        { k: 'Biggest month', v: MONTHS_LONG[Y.peakMonth], s: usdShort(Y.spendM[Y.peakMonth]) },
        ...(Y.yoy != null ? [{ k: 'On last year', v: signed(Y.yoy) }] : []),
        ...(Y.wires ? [{ k: 'Wires in', v: usdShort(Y.wires.in) }, { k: 'Wires out', v: usdShort(Y.wires.out) }] : []),
      ],
      rows: Y.spendM.map((v, m) => {
        const M = Y.month(m), top = M.merchants[0];
        return {
          id: m, name: MONTHS_LONG[m], value: usdShort(v), bar: v / max,
          sub: M.delta != null ? `${signed(M.delta)} on ${MONTHS_LONG[(m + 11) % 12]}` : null,
          tag: m === Y.peakMonth ? 'Peak' : null,
          // (Someone's own file can have a month with nothing in it, and no cards at all.)
          facts: [
            ...(v > 0 ? [{ k: 'Biggest day', v: usdShort(M.biggestDay.amount), s: M.biggestDay.label }] : []),
            ...(top ? [{ k: 'Top vendor', v: top.short || top.name, s: usdShort(top.amount) }] : []),
            ...(M.cards != null ? [{ k: 'Cards issued', v: num(M.cards) }] : []),
            { k: 'Share of the year', v: pct(v / Y.spend, 1) },
          ],
          spark: {
            values: M.daily, label: `Day by day, ${M.days} days`,
            tip: (i, x) => `${MONTHS_LONG[m].slice(0, 3)} ${i + 1} · ${weekday(Y, Y.monthStart[m] + i)} · ${x > 0 ? usdShort(x) : 'Nothing'}`,
            tick: (i) => ({ t: String(i + 1), major: i % 7 === 0 }),
          },
          focus: { month: m }, cue: m,
        };
      }),
    };
  },

  spike(c, Y) {
    const d = Y.daily, days = d.map((_, i) => i).filter((i) => d[i] > 0);
    const sorted = days.map((i) => d[i]).sort((a, b) => a - b), median = sorted[Math.floor(sorted.length / 2)];
    const top = [...days].sort((a, b) => d[b] - d[a]).slice(0, 10);
    return {
      pill: 'Top ten days', kicker: `Biggest day · ${Y.year}`, title: 'Top ten days',
      sum: [
        { k: 'Biggest day', v: usdShort(Y.spike.amount), s: Y.spike.label },
        { k: 'Ordinary day', v: usdShort(median) },
        ...(Y.charge ? [{ k: 'Biggest charge', v: usd(Y.charge) }] : []),
        { k: 'Days with spend', v: num(days.length) },
      ],
      rows: top.map((i, k) => ({
        id: i, name: dayLabel(Y, i), value: usdShort(d[i]), bar: d[i] / d[top[0]],
        sub: `${weekday(Y, i)} · ${times(d[i], median)} an ordinary day`, tag: k === 0 ? 'Spike' : null,
        focus: { day: i, label: dayLabel(Y, i), amount: d[i] }, cue: i,
      })),
    };
  },

  issued(c, Y) {
    const max = Math.max(...Y.cardsM);
    let below = 0;
    const busiest = Y.cardsM.indexOf(max);
    return {
      pill: 'Cards by month', kicker: `Cards · ${Y.year}`, title: 'Cards by month',
      sum: [
        { k: 'Cards issued', v: num(Y.cards) },
        { k: 'Busiest month', v: MONTHS_LONG[busiest], s: plural(max, 'card', 'cards') },
        { k: 'First card', v: Y.firstCardMonth },
        ...(Y.since ? [{ k: 'Here since', v: String(Y.since) }] : []),
      ],
      rows: Y.cardsM.map((n, m) => {
        const mid = below + Math.max(1, Math.ceil(n / 2)) - 1, row = {
          id: m, name: MONTHS_LONG[m], value: num(n), bar: n / Math.max(1, max), tag: m === busiest ? 'Busiest' : null,
          sub: n ? `${pct(n / Y.cards, 1)} of the year’s cards` : 'None issued',
          focus: n ? { card: mid, of: Y.cards } : null, cue: n ? (below + n / 2) / Y.cards : null,
        };
        below += n;
        return row;
      }),
    };
  },

  vendors(c, Y) {
    const max = Y.merchants[0].amount;
    const five = Y.top5.reduce((a, m) => a + m.share, 0);
    // (A small shop may name fewer than five: "Top two", and one vendor is "Biggest vendor", never "1 biggest vendors".)
    const n = Y.merchants.length, few = ['', 'Top vendor', 'Top two', 'Top three', 'Top four'][Y.top5.length] || 'Top five';
    return {
      pill: n === 1 ? '1 vendor' : `All ${n} vendors`, kicker: `Top vendors · ${Y.year}`, title: n === 1 ? 'Biggest vendor' : `${n} biggest vendors`,
      sum: [
        { k: 'Vendors paid', v: num(Y.uniqueMerchants) },
        { k: 'Software', v: plural(Y.software, 'subscription', 'subscriptions') },
        { k: 'Most loyal', v: Y.loyal.short || Y.loyal.name, s: `Paid in ${Y.loyal.months} of 12 months` },
        { k: few, v: pct(five), s: Y.own ? 'Of all spend' : 'Of all card spend' },
      ],
      rows: Y.merchants.map((m) => ({
        id: m.id, name: m.name, mark: m, value: usdShort(m.amount), bar: m.amount / max,
        sub: `${(CAT[m.cat] || m.cat)} · paid in ${m.months} of 12 months`, tag: m.id === Y.loyal.id ? 'Most loyal' : null,
        facts: [
          { k: 'Rank', v: `#${m.rank}` },
          { k: 'Share of spend', v: pct(m.share, 1) },
          { k: 'A month, on average', v: usdShort(m.amount / Math.max(1, m.months)) },
        ],
      })),
    };
  },

  mix(c, Y) {
    const max = Math.max(...Y.mix.map((x) => x.amount));
    return {
      pill: 'Every category', kicker: `Spend mix · ${Y.year}`, title: 'Where it went',
      sum: [
        { k: 'Top category', v: Y.topCat.label, s: pct(Y.topCat.share) },
        ...(Y.fastest ? [{ k: 'Fastest growing', v: Y.fastest.label, s: `${signed(Y.fastest.growth)} on last year` }] : []),
      ],
      rows: Y.mix.map((x, k) => ({
        id: x.id, name: x.label, value: x.amount > 0 ? usdShort(x.amount) : 'None', bar: x.amount / max, sub: x.amount > 0 ? `${pct(x.share)} of spend` : 'Not a dollar this year',
        focus: { part: k }, cue: k,
      })),
    };
  },

  clock(c, Y) {
    const max = Math.max(...Y.hours);
    let quiet = 0;
    Y.hours.forEach((v, h) => { if (v < Y.hours[quiet]) quiet = h; });
    return {
      pill: 'Every hour', kicker: `Peak hour · ${Y.year}`, title: 'Every hour',
      sum: [
        { k: 'Busiest hour', v: hourShort(Y.peakHour), s: `${pct(Y.peakShare, 1)} of payments` },
        { k: 'Quietest hour', v: hourShort(quiet) },
        { k: 'After 10 pm', v: pct(Y.lateShare) },
        { k: 'Longest streak', v: plural(Y.streak, 'day', 'days') },
        { k: 'Hardest quarter', v: `Q${Y.hardestQuarter}` },
      ],
      rows: Y.hours.map((v, h) => ({
        id: h, name: hourShort(h), value: pct(v, 1), bar: v / max, tag: h === Y.peakHour ? 'Peak' : h === quiet ? 'Quietest' : null,
        focus: { idx: h, value: v }, cue: h,
      })),
    };
  },

  map(c, Y) {
    const A = Y.abroad, list = [...Y.countries].sort((a, b) => b.amount - a.amount);
    const n = list.length, max = list[0].amount;
    return {
      pill: n === 1 ? 'The country' : n === 2 ? 'Both countries' : `All ${n} countries`,
      kicker: `Countries · ${Y.year}`, title: plural(n, 'country', 'countries'),
      sum: [
        { k: 'Paid abroad', v: usdShort(A.amount), s: `${pct(Y.crossBorder)} of all spend` },
        { k: 'Payments', v: num(A.payments) },
        { k: 'Miles flown', v: big(A.paymentMiles), s: `${num(Math.round(A.laps))}× round the Earth` },
        { k: 'Time zones', v: String(A.zones) },
      ],
      rows: list.map((p) => ({
        id: p.id, name: p.name, value: usdShort(p.amount), bar: p.amount / max, tag: p.isNew ? 'New' : null,
        sub: `${p.city} · ${plural(p.payments, 'payment', 'payments')}`,
        facts: [
          ...(p.local != null ? [{ k: `Paid in ${p.cur}`, v: local(p) }] : []),
          { k: 'Biggest payment', v: usd(p.biggest.amount), s: p.biggest.label },
          { k: 'First payment', v: p.first.label },
          { k: 'Average payment', v: usd(p.ticket) },
          { k: 'Time difference', v: tzFmt(p.tz) },
          ...(p.asleep > 0 ? [{ k: Y.own ? 'Paid while you slept' : `Paid while ${Y.hq.city} slept`, v: pct(p.asleep) }] : []),
          { k: Y.own ? 'From home' : 'From HQ', v: `${num(p.miles)} mi`, s: `About ${p.flight} h by air` },
          { k: 'Mostly', v: p.catLabel },
          { k: 'Vendors there', v: num(p.vendors) },
          { k: 'Of the money abroad', v: pct(p.share) },
        ],
        spark: {
          values: p.monthly, label: `Paid in ${p.months} of 12 months`,
          tip: (m, x) => (x > 0 ? `${MONTHS_LONG[m]} · ${usdShort(x)} · ${pct(x / Math.max(1, p.amount))} of the year` : `${MONTHS_LONG[m]} · Nothing paid`),
          tick: (m) => ({ t: MONTHS_LONG[m][0], major: true }),
        },
        focus: { place: p, dive: true }, cue: p.id,
        pin: { k: p.city, v: usdShort(p.amount) },
      })),
    };
  },

  agents(c, Y) {
    const A = Y.agents;
    return {
      pill: 'Agents in full', kicker: `Agents · ${Y.year}`, title: 'Your agents',
      sum: [
        { k: 'Actions', v: num(A.total) },
        { k: 'Automated', v: pct(Y.automation), s: 'Of all the work' },
      ],
      rows: [
        { id: 'api', name: 'Through the API', value: num(A.api), bar: A.api / Math.max(1, A.api, A.mcp), sub: pct(A.api / Math.max(1, A.total)) + ' of actions' },
        { id: 'mcp', name: 'Through MCP', value: num(A.mcp), bar: A.mcp / Math.max(1, A.api, A.mcp), sub: pct(A.mcp / Math.max(1, A.total)) + ' of actions' },
      ],
    };
  },

  hours(c, Y) {
    const max = Math.max(...Y.weeks), avg = Y.hoursIn / Y.weeks.length;
    return {
      pill: 'Every week', kicker: `Time signed in · ${Y.year}`, title: 'Every week',
      sum: [
        { k: 'Hours signed in', v: num(Y.hoursIn) },
        { k: 'Busiest week', v: hm(Y.weeks[Y.peakWeek], `${Y.weeks[Y.peakWeek]} h`), s: `Week of ${Y.weekLabels[Y.peakWeek]}` },
        { k: 'Average week', v: hm(avg, `${avg.toFixed(1)} h`) },
        { k: 'Longest session', v: hm(Y.longestSession, `${Y.longestSession} h`) },
      ],
      rows: Y.weeks.map((v, w) => ({
        id: w, name: `Week of ${Y.weekLabels[w]}`, value: `${v} h`, bar: v / max, tag: w === Y.peakWeek ? 'Busiest' : null,
        focus: { idx: w, value: v }, cue: w,
      })),
    };
  },

  standing(c, Y) {
    if (!Y.rank) return null;                                  // (someone's own file: no ranking to show)
    const NAMES = { volume: 'Volume', spike: 'Biggest day', issued: 'Cards issued', map: 'Countries', agents: 'Agents', hours: 'Time signed in', streak: 'Streak', returned: 'Cashback' };
    const rows = Object.keys(NAMES).filter((k) => Y.ranks[k]).map((k) => {
      const [all, mine] = Y.ranks[k];
      return { id: k, name: NAMES[k], value: `Top ${all}%`, bar: 1 - all / 100, sub: `Top ${mine}% in ${Y.vertical}` };
    }).sort((a, b) => b.bar - a.bar);
    return {
      pill: 'Every ranking', kicker: `Standing · ${Y.year}`, title: 'Where you stand',
      sum: [
        { k: 'Overall', v: `#${num(Y.rank.overall)}`, s: `Top ${Y.rank.pct}%` },
        { k: `In ${Y.vertical}`, v: `Top ${Y.rank.vPct}%`, s: `Of ${num(Y.rank.vSize)} businesses` },
      ],
      rows,
    };
  },

  returned(c, Y) {
    const max = Math.max(...Y.spendM);
    return {
      pill: 'Month by month', kicker: `${c.kicker} · ${Y.year}`, title: 'Month by month',
      sum: [
        { k: 'Cashback', v: usd(Y.cashback) },
        ...(Y.yield ? [{ k: 'Treasury yield', v: usd(Y.yield) }] : []),
        { k: 'Back to you', v: usd(Y.returned) },
        { k: 'On every dollar', v: `${((Y.returned / Y.spend) * 100).toFixed(2)}¢` },
      ],
      // Cashback follows the spend, so each month earned its share of it.
      rows: Y.spendM.map((v, m) => ({ id: m, name: MONTHS_LONG[m], value: usd(Math.round((Y.cashback * v) / Y.spend)), bar: v / max, sub: `On ${usdShort(v)} of spend` })),
    };
  },
};
const CAT = { ads: 'Ads', saas: 'SaaS', travel: 'Travel', inventory: 'Inventory', other: 'Other' };

/** The books for a chapter, or null where there are none to open. */
export function booksOf(c, Y) {
  const f = c && BOOKS[c.id];
  if (!f) return null;
  try { return f(c, Y); } catch (err) { console.info('[slashed] no deep dive for', c.id, err.message); return null; }
}

// ------------------------------------------------------------------ the panel

export class Dive {
  constructor(story) {
    this.story = story;
    this.open = false;
    this.books = null;
    this.k = -1;                                             // the row that is open

    const el = this.el = document.createElement('div');
    el.className = 'dive';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <p class="dive-pin" aria-hidden="true"><span class="eyebrow"></span><b></b></p>
      <section class="dive-panel" role="dialog" aria-modal="false" aria-label="The detail">
        <div class="dive-scroll">
          <header class="dive-head">
            <div><p class="eyebrow dive-k"></p><h3 class="dive-title"></h3></div>
            <button class="bare dive-x" data-act="dive-close" aria-label="Close the detail">${icon.close}</button>
          </header>
          <dl class="dive-sum"></dl>
          <ol class="dive-rows"></ol>
        </div>
      </section>`;
    el.style.display = 'none';
    styled.then(() => el.style.removeProperty('display'));
    (document.getElementById('app') || document.body).appendChild(el);
    this.$ = {
      panel: el.querySelector('.dive-panel'), scroll: el.querySelector('.dive-scroll'), k: el.querySelector('.dive-k'),
      title: el.querySelector('.dive-title'), sum: el.querySelector('.dive-sum'), rows: el.querySelector('.dive-rows'),
      pin: el.querySelector('.dive-pin'),
    };
    this.$.panel.addEventListener('click', (e) => {   // (on the panel: it travels into the menu)
      // The tap that opened the books (a landing on the globe, on lifting) is followed by its own click, and on a phone
      // the books now fill the screen where the finger was: that click is not a pick.
      if (performance.now() - (this.shownAt || 0) < 500) return;
      if (e.target.closest('[data-act="dive-close"]')) return this.hide();
      const r = e.target.closest('.dr-main');
      if (r) this.pick(Number(r.parentElement.dataset.k), { toggle: true });
    });
    window.addEventListener('keydown', (e) => {
      if (!this.open || e.metaKey || e.ctrlKey || e.altKey) return;
      const rows = this.books ? this.books.rows : [];
      if (e.key === 'Escape') { if (!this.D) { e.preventDefault(); this.hide(); } }   // (docked, the menu's Escape is its Back)
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
        e.preventDefault();
        const k = this.k < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, this.k + (e.key === 'ArrowDown' ? 1 : -1)));
        this.pick(k, { scroll: true });
      }
    });
    window.addEventListener('resize', () => { if (this.open) this.makeRoom(); }, { passive: true });
    this.bindSparks();
  }

  /**
   * A row's bars, to look through: a cursor over them or a finger drawn across lights the bar under it (the others
   * dim) and the line above says what it is ("March · $9.4K · 9% of the year"); let go and it goes back to the
   * whole. A tap (or a click) holds a bar; a tap on the one held, or anywhere else, lets go. With the bars focused
   * the arrow keys walk them (Home, End; Esc lets go). Up and down stay the page's: a finger moving up the sheet
   * still scrolls it (touch-action in dive.css), and only a sideways one scrubs.
   */
  bindSparks() {
    const R = this.$.rows;
    const at = (sp, x) => {
      const b = sp.getBoundingClientRect(), n = sp.children.length;
      return Math.max(0, Math.min(n - 1, Math.floor(((x - b.left) / Math.max(1, b.width)) * n)));
    };
    const rest = (sp) => this.lit(sp, sp._pin != null ? sp._pin : -1);
    let drag = null;
    R.addEventListener('pointerdown', (e) => {
      const sp = e.target.closest('.spark');
      if (!sp || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag = { sp, id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      this.lit(sp, at(sp, e.clientX));
    });
    R.addEventListener('pointermove', (e) => {
      if (drag && e.pointerId === drag.id) {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
        this.lit(drag.sp, at(drag.sp, e.clientX));
        return;
      }
      const sp = e.pointerType === 'mouse' && e.target.closest('.spark');
      if (sp) this.lit(sp, at(sp, e.clientX));
    }, { passive: true });
    const up = (e, cancel) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { sp, moved, t } = drag;
      drag = null;
      if (!cancel && !moved && performance.now() - t < 500) {
        const i = at(sp, e.clientX);
        this.hold(sp, sp._pin === i ? null : i);
        // A cursor still over the bars keeps showing the one under it once the hold is let go.
        if (sp._pin == null && e.pointerType === 'mouse') this.lit(sp, i);
      } else if (e.pointerType !== 'mouse' || cancel) rest(sp);
    };
    R.addEventListener('pointerup', (e) => up(e, false));
    R.addEventListener('pointercancel', (e) => up(e, true));
    R.addEventListener('pointerout', (e) => {
      const sp = e.pointerType === 'mouse' && e.target.closest('.spark');
      if (sp && !sp.contains(e.relatedTarget) && !(drag && drag.sp === sp)) rest(sp);
    });
    // A tap anywhere else lets go of a held bar.
    document.addEventListener('pointerdown', (e) => {
      if (!this.open) return;
      R.querySelectorAll('.dr-spark.held .spark').forEach((sp) => { if (!sp.contains(e.target)) this.hold(sp, null); });
    }, true);
    R.addEventListener('keydown', (e) => {
      const sp = e.target.closest && e.target.closest('.spark');
      if (!sp || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = sp.children.length, cur = sp._i >= 0 ? sp._i : -1;
      let i = null;
      if (e.key === 'ArrowRight') i = cur < 0 ? 0 : Math.min(n - 1, cur + 1);
      else if (e.key === 'ArrowLeft') i = cur < 0 ? n - 1 : Math.max(0, cur - 1);
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = n - 1;
      else if (e.key === 'Escape' && sp._pin != null) { e.preventDefault(); e.stopPropagation(); this.hold(sp, null); return; }
      if (i == null) return;
      e.preventDefault();
      e.stopPropagation();
      this.hold(sp, i);
    });
    R.addEventListener('focusout', (e) => {
      const sp = e.target.closest && e.target.closest('.spark');
      if (sp && sp._pin != null && !sp.contains(e.relatedTarget)) this.hold(sp, null);
    });
  }

  /** Hold bar `i` of a row's bars lit (null: let go, back to the whole). */
  hold(sp, i) {
    sp._pin = i;
    sp.parentElement.classList.toggle('held', i != null);
    this.lit(sp, i != null ? i : -1);
  }

  /** Light bar `i` (-1: none) and say what it is in the line above the bars, in place of what they are of. */
  lit(sp, i) {
    const was = sp._i != null ? sp._i : -1;
    if (was === i) return;
    const box = sp.parentElement, bars = sp.children, ticks = box.querySelector('.spark-x').children;
    if (was >= 0) { bars[was].classList.remove('on'); ticks[was].classList.remove('on'); }
    sp._i = i;
    box.classList.toggle('live', i >= 0);
    if (i < 0) { sp.removeAttribute('aria-valuenow'); sp.removeAttribute('aria-valuetext'); return; }   // (the words stay as they fade)
    bars[i].classList.add('on');
    ticks[i].classList.add('on');
    const s = this.sparkOf(sp), text = s && s.tip ? s.tip(i, s.values[i]) : '';
    box.querySelector('.sk-m').textContent = text;
    sp.setAttribute('aria-valuenow', String(i + 1));
    sp.setAttribute('aria-valuetext', text);
  }

  sparkOf(sp) {
    const li = sp.closest('.dive-row'), r = this.books && li && this.books.rows[Number(li.dataset.k)];
    return r ? r.spark : null;
  }

  /** A new chapter is up (or the index, `c` null): find its books (the menu names them), and shut what was open. */
  chapter(c, Y) {
    if (this.open) this.hide();
    this.books = booksOf(c, Y);
  }

  /** Open the books, at a row if one is named (a tap on a country on the globe, say). */
  show(id = null) {
    const S = this.story;
    if (!this.books || !S.chapter) return;
    const B = this.books;
    if (!this.open) {
      this.$.k.textContent = B.kicker;
      this.$.title.textContent = B.title;
      this.$.sum.innerHTML = B.sum.map((x, i) => `<div style="--i:${i}"><dt>${esc(x.k)}</dt><dd>${esc(x.v)}${x.s ? `<small>${esc(x.s)}</small>` : ''}</dd></div>`).join('');
      this.$.rows.innerHTML = B.rows.map((r, k) => this.row(r, k)).join('');
      this.$.scroll.scrollTop = 0;
      this.k = -1;
      this.shownAt = performance.now();
      // Inside the menu's panel, as a page of its own (its Back closes it), the way every menu item opens.
      const D = dock({ kicker: B.kicker || 'Your stats', label: B.title, onBack: () => this.hide() });
      if (D) {
        this.D = D;
        this.$.panel.classList.add('docked');
        D.root.appendChild(this.$.panel);
        document.body.classList.add('dive-docked');
      }
      this.open = true;
      S.diving = true;
      S.root.classList.add('diving');
      document.body.classList.add('diving');
      this.el.classList.add('on');
      this.el.setAttribute('aria-hidden', 'false');
      if (S.stage) { S.stage.ptr.on = false; S.stage.ptr.down = false; }
      this.makeRoom();
    }
    if (id != null) {
      const k = B.rows.findIndex((r) => String(r.id) === String(id));
      if (k >= 0) this.pick(k, { scroll: true });
    }
  }

  hide() {
    if (!this.open) return;
    const S = this.story, st = S.stage;
    this.open = false;
    S.diving = false;
    S.root.classList.remove('diving');
    document.body.classList.remove('diving');
    this.el.classList.remove('on');
    this.el.setAttribute('aria-hidden', 'true');
    this.$.pin.classList.remove('on'); this.pinOn = false; this.pinBox = null;
    if (this.D) {
      const D = this.D;
      this.D = null;
      this.$.panel.classList.remove('docked');
      this.el.appendChild(this.$.panel);
      document.body.classList.remove('dive-docked');
      D.leave();
    }
    if (st) st.room();
    // The stage goes back to whatever the reel was pointing at, and the words to the reel's own.
    if (this.k >= 0) {
      const b = S.beats && S.beats[S.beatK];
      this.cue(b && 'cue' in b ? b.cue : null);
      S.focus(null);
    }
    this.k = -1;
  }

  row(r, k) {
    const facts = r.facts && r.facts.length
      ? `<dl class="dr-facts">${r.facts.map((f) => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v)}${f.s ? `<small>${esc(f.s)}</small>` : ''}</dd></div>`).join('')}</dl>` : '';
    let spark = '';
    if (r.spark) {
      // The bars answer a finger, a cursor and the arrow keys (bindSparks); under them, what each one is.
      const V = r.spark.values, mx = Math.max(...V) || 1, n = V.length, tick = r.spark.tick || (() => ({ t: '', major: false }));
      spark = `<div class="dr-spark${n > 16 ? ' dense' : ''}" style="--n:${n};--st:${n > 16 ? 12 : 32}ms;--gap:${n > 16 ? 2 : 4}px">
        <p class="dr-spark-k"><span class="sk-y">${esc(r.spark.label)}</span><span class="sk-m" aria-hidden="true"></span></p>
        <div class="spark" tabindex="-1" role="slider" aria-label="${esc(r.spark.label)}" aria-valuemin="1" aria-valuemax="${n}">${V.map((v, i) => `<i style="--h:${(v / mx).toFixed(3)};--j:${i}"></i>`).join('')}</div>
        <div class="spark-x" aria-hidden="true">${V.map((_, i) => { const t = tick(i); return `<span${t.major ? ' class="mj"' : ''}>${esc(t.t)}</span>`; }).join('')}</div>
      </div>`;
    }
    const more = facts || spark ? `<div class="dr-more"><div>${spark}${facts}</div></div>` : '';
    return `<li class="dive-row${more ? ' has-more' : ''}" data-k="${k}" style="--i:${Math.min(k, 14)}">
      <button class="dr-main" aria-expanded="false">
        <span class="dr-name">${r.mark ? logo(r.mark) : ''}${esc(r.name)}${r.tag ? `<em class="dr-tag">${esc(r.tag)}</em>` : ''}</span>
        <span class="dr-v">${esc(r.value)}</span>
        ${r.sub ? `<span class="dr-sub">${esc(r.sub)}</span>` : ''}
        <i class="dr-bar" style="--w:${Math.max(0.015, Math.min(1, r.bar || 0)).toFixed(3)}"></i>
      </button>${more}
    </li>`;
  }

  /** Open a row: its facts unfold, the stage points at it, and the reel's words say what it is. */
  pick(k, { toggle = false, scroll = false } = {}) {
    const S = this.story, B = this.books;
    if (!B || !B.rows[k]) return;
    const was = this.k;
    const off = toggle && was === k;
    this.k = off ? -1 : k;
    if (toggle) fx(off ? 'back' : 'pick');
    this.$.rows.querySelectorAll('.dive-row').forEach((li, i) => {
      li.classList.toggle('on', i === this.k);
      li.firstElementChild.setAttribute('aria-expanded', String(i === this.k));
      const sp = li.querySelector('.spark');
      if (!sp) return;
      sp.tabIndex = i === this.k ? 0 : -1;
      if (i !== this.k) this.hold(sp, null);
    });
    if (off) {
      const b = S.beats && S.beats[S.beatK];
      this.cue(b && 'cue' in b ? b.cue : null);
      S.focus(null);
      return;
    }
    const r = B.rows[k];
    if (r.focus) S.focus({ ...r.focus, dive: true });
    else if (was >= 0) S.focus(null);
    if ('cue' in r) this.cue(r.cue);
    if (scroll) {
      const li = this.$.rows.children[k];
      if (li) li.scrollIntoView({ block: 'nearest', behavior: S.reduced ? 'auto' : 'smooth' });
    }
  }

  cue(v) {
    const S = this.story.stage;
    if (S && !S.pending && S.shot && S.shot.cue && this.story.want && S.shotName === this.story.want[0]) S.shot.cue(S, v, true);
  }

  /** Lift the stage clear of the sheet (phone) or slide it left of the panel (wide), so what it points at is seen. */
  makeRoom() {
    const st = this.story.stage;
    if (!st || !st.room || !this.open) return;
    // Where the panel rests once it is in (its layout box: the slide-in transform is not counted).
    const p = this.$.panel, W = innerWidth, H = innerHeight;
    if (this.D) {
      // In the menu: on a wide screen the stage slides left of the panel; on a phone the menu is the screen.
      const mn = p.closest('.mn');
      if (W > 640 && mn) st.room(-(W - mn.offsetLeft) / 2, 0, 1);
      return;
    }
    if (p.offsetLeft > 1) st.room(-(W - p.offsetLeft) / 2, 0, 1);   // a panel on the right
    else {
      const free = Math.max(120, H - p.offsetHeight);       // what is left above the sheet
      // Every chapter frames its subject in the top two thirds (its words take the bottom third): fit that band
      // into the space above the sheet, a little below the slashes at the top.
      const s = Math.max(0.5, Math.min(1, free / (H * 0.66)));
      const y0 = H / 2 + (H * 0.33 - H / 2) * s;
      st.room(0, y0 - (free / 2 + 14), s);
    }
  }

  /** Each frame, from the reel's clock: the label beside the place on the globe. */
  tick() {
    const pin = this.$.pin;
    if (!this.open) return;
    const r = this.books && this.books.rows[this.k], S = this.story.stage, at = S && S.state && S.state.pin;
    const on = !!(r && r.pin && at && at.front && at.c && at.c.id === r.id);
    if (on !== this.pinOn) { this.pinOn = on; pin.classList.toggle('on', on); }
    if (!on) return;
    // Its size is read once for each thing it says (and again if the window changes): read every frame, it made the
    // page lay itself out again each time, and the globe stuttered while the books were open.
    if (pin.dataset.id !== String(r.id) || !this.pinBox || this.pinBox.W !== VW) {
      if (pin.dataset.id !== String(r.id)) {
        pin.dataset.id = String(r.id);
        pin.firstChild.textContent = r.pin.k;
        pin.lastChild.textContent = r.pin.v;
      }
      this.pinBox = { w: pin.offsetWidth, h: pin.offsetHeight, W: VW };
    }
    const { w, h } = this.pinBox;
    const right = at.x + 18 + w < VW - 12;                  // beside the landing, on whichever side has room
    const x = right ? at.x + 18 : at.x - 18 - w, y = Math.max(8, at.y - h / 2);
    pin.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }
}
