// Wrapped — Story: the year as a train ride.
//
// The stage plays one shot, `rails` (a paper line with a pop-up stop for each
// part of the year). This controller owns the one number that shot follows —
// where the train is, in stops — and the type that goes with it: a caption per
// stop whose figure counts up, a row of slashes for progress, and the way out.
//
// A stop is a small book. Its pages turn by themselves while the train stands
// there (and under a hand: a tap on the right, a flick up, → or space); each
// page has its own words and its own set. What glints on a page can be touched:
// the stage makes it answer (`poke`), and its own figure takes the caption's
// place for a few seconds (`facts`).
//
// Out of the train, a visitor can add a stop of their own after the one they stand at (ownstops.js): the ride
// they take (`line`) is then the year's stops (`stops`) with theirs among them. Only `stops` is ever read from
// outside (a shared ride, duo.js; a share, `shareOf`), so what is theirs stays on this device.
//
// It never imports the 3D code, so the page still loads (and the captions still
// step through the year) if the stage is unavailable.

import { account, MONTHS, MONTHS_LONG } from './data.js';
import { usd, usdCompact, usdShort, num, pct, hourShort, esc, digitize, setDigits, ease } from './util.js';
import { loadOwn, saveOwn, rideFor, suggest, draft, draftOf, newUid, MAX_OWN, WORDS } from './ownstops.js';
import { SKYLINE, skyRun } from './skyline.js';        // in from the sky: where the train is at each moment of it (the stage reads the same)
import { gapNow, startNow, paceNow } from './hillsize.js';   // the size of this company's mountain: how long a leg is (the stage reads the same)
import { rideBar } from './scrub.js';   // the line along the bottom as a timeline to drag the train along: remove this line and the `rideBar` one below for the plain line
import { ic } from './icons.js';
import { coach, coached } from './coach.js';   // the gondola's walk-through, without words
import { GOLD_RGB } from './gold.js';
import { fx as snd } from './sound.js';

const DWELL = 8.6;            // seconds a stop holds before the train moves on: its words, then the lens goes in and its act plays out
const HOLD = 4;               // …and how long it goes on waiting after a hand has been on the picture
const RESUME = 1.2;           // the same, out on the line: the train stops for a hand and soon rolls again
const STAY = 0.9;             // a press cannot send the train on before a stop has been there this long
const DWELL2 = 7.6;           // a page that has been turned to holds this long: one more figure, then its own act
const READ = 4.6;             // what a touched thing has to say stays up this long
const GLINT = 2.4;            // what can be touched glints once its page's own words have been up this long
const AFTER = 3.6;            // …and after it has been read the page holds at least this much longer
const HURRY = 2.2;            // pressing on again while it rolls only hurries it, this much at most
const NOLOOK = { az: 0, el: [0, 0], zoom: [0, 0] };
const FINE = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
const HINT = 'Tap what glints · Drag to look around';
// Out of the train it is the paper figure that walks (walker.js); driving, the throttle is a hand held down.
// (Nothing on the screen jumps or gets back in: on a phone a tap on the figure jumps (walker.js, `tap`), and the way
// back in is the slash's, with the way out.)
const HINT_OUT = FINE ? 'Click to walk · W A S D · Shift runs · Space jumps' : 'Tap to walk · Twice to run · Tap them to jump';
const HINT_DRIVE = FINE ? 'Hold ↑ to drive · Let go to stop' : 'Hold to drive · Let go to stop';
// Driving, in stops a second: how hard it pulls away and how fast it will go, the pace it keeps rolling at with the
// regulator shut (it never stalls between two stops), and how long it stands at one, untouched, before the ride
// takes itself back over.
const DACC = 0.075, DMAX = 0.3, CRUISE = 0.12, DRAG = 0.012, DRIVE_IDLE = 10;
// Where the link sent with a shared stop goes: the page of the reel's chapter on the same subject (share.js, `shareLink`).
const LINKS = { depart: 'issued', volume: 'volume', spike: 'spike', vendors: 'mix', map: 'map', agents: 'agents', clock: 'clock', terminus: 'returned' };
// A phone: a tap on the picture is a hand on the set, never a turn of the page (that is the one round arrow's at the
// foot, `.jy-flip`, or a flick up), so reaching for something on the set can never send the train on by mistake.
const COARSE = !FINE;
// What each page is for, once you are out of the train: the one thing on it made to be played with, and what the
// button at the foot calls it. A stop lists its pieces in the order they are preferred; the first that is on the open
// page is the page's activity (`activity`). A numbered piece ('m3', 'shop1') is matched by its stem.
const ACTIVITY = {
  depart: [['signal', 'Drop the signal'], ['board', 'Flip the departures'], ['belt', 'Run the belt'], ['press', 'Work the press'], ['shed', 'Open the shed'], ['m', 'Punch a ticket'], ['hall', 'Ring at the hall']],
  volume: [['balloon', 'Launch the balloon'], ['car', 'Ride the cable car'], ['vault', 'Crack the vault'], ['sun', 'Raise the sun'], ['m', 'Climb a tower'], ['bank', 'Knock at the bank'], ['last', 'Climb last year']],
  spike: [['striker', 'Ring the bell'], ['wheel', 'Spin the wheel'], ['stars', 'Light the stars'], ['cal', 'Ring the day'], ['lights', 'Hit the lights'], ['tent', 'Open the tent'], ['board', 'Shake the board']],
  vendors: [['lamps', 'Light the lamps'], ['shop', 'Knock at the shop'], ['s', 'Shop a stall'], ['houses', 'Wake the street'], ['hall', 'Open the market']],
  map: [['globe', 'Spin the globe'], ['radar', 'Turn the radar'], ['tower', 'Climb the tower'], ['hangar', 'Open the hangar'], ['g', 'Read the sign'], ['term', 'Check in'], ['city', 'Light the city'], ['post', 'Read the post'], ['lights', 'Run the lights']],
  agents: [['cogs', 'Throw the cogs'], ['arm', 'Run the robot arm'], ['crane', 'Work the crane'], ['reel', 'Spin the reels'], ['mast', 'Send a signal'], ['cog2', 'Turn the gears'], ['racks', 'Load the racks'], ['wire', 'Send a pulse'], ['stack', 'Stoke the stacks'], ['board', 'Patch the board']],
  clock: [['office', 'Light the office'], ['run', 'Tip the dominoes'], ['tower', 'Wind the clock'], ['glass', 'Turn the hourglass'], ['fountain', 'Toss a coin'], ['tally', 'Add a mark'], ['lamp', 'Light the lamp'], ['house', 'Wake a house']],
  terminus: [['mint', 'Run the mint'], ['coins', 'Stack the coins'], ['bank', 'Open the bank'], ['moon', 'Raise the moon'], ['t', 'Shake a tree'], ['dome', 'Open the glasshouse'], ['house', 'Knock at the house']],
};
const OUT_IDLE = 60;             // seconds a visitor off the train can stand untouched before they are brought back aboard
                                 // (riding alone; on a shared ride nobody is put back aboard by the clock, duo.js)
// (Where the ride opens, `startNow()`: the train rolls in along the summit, while the whole mountain is in view. On the base that
// is 0.4 of a stop up the line from the first; on a bigger mountain, the same stretch of track. rails.js has the same number.)
let skyAsked = false;         // whether the page's own link has been asked if it comes in from the sky (`open`)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sine = (p) => 0.5 - 0.5 * Math.cos(Math.PI * p);
const nm = (m) => m.short || m.name;
const one = (v) => (Math.abs(v) >= 100 ? num(v) : (Math.round(v * 10) / 10).toFixed(1));
const mi = (v) => `${num(v)} mi`;
const hrs = (v) => `${one(v)} h`;
const times = (v) => `${one(v)}×`;
const big = (v) => (v >= 1e12 ? `${one(v / 1e12)}T` : v >= 1e9 ? `${one(v / 1e9)}B` : v >= 1e6 ? `${one(v / 1e6)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : num(v));
const sum = (a) => a.reduce((x, y) => x + y, 0);
/** Where a figure falls across everyone ("Top 6%"), counting down to it. */
const topOf = (r, line) => ({ kicker: 'Overall', value: r[0], from: 100, fmt: (v) => `Top ${v < 10 ? one(v) : Math.round(v)}%`, line });

/**
 * The stops, in order, from this business's own year. The same rules as the
 * reel decide what is left out (chapters.js): no clock without a real peak, no
 * airfield without three countries, no works without fifty agent calls.
 */
export function stopsFor(Y) {
  const out = [];
  const first = Y.firstCardMonth || MONTHS_LONG[0];
  {
    const cm = Y.cardsM && Y.cardsM.length === 12 ? Y.cardsM : new Array(12).fill(Y.cards / 12);
    const most = Math.max(...cm, 1), peak = cm.indexOf(Math.max(...cm));
    const quiet = cm.reduce((b, v, m) => (v > 0 && (b < 0 || v < cm[b]) ? m : b), -1);
    const qs = [0, 1, 2, 3].map((q) => cm[q * 3] + cm[q * 3 + 1] + cm[q * 3 + 2]), bq = qs.indexOf(Math.max(...qs));
    const day = Y.cards / 365, yrs = Y.since ? Y.year - Y.since : 0, rank = Y.ranks && Y.ranks.issued;
    const week = { kicker: 'Every week', value: Y.cards / 52, fmt: one, line: 'new cards a week, on average.' };
    const months = {};
    cm.forEach((v, m) => { months['m' + m] = { kicker: MONTHS_LONG[m], value: v, fmt: num, line: `${v === 1 ? 'card' : 'cards'} issued. ${pct(v / Math.max(1, Y.cards))} of the year’s.` }; });
    out.push({
      id: 'depart', kicker: 'Departure', value: Y.cards, fmt: num,
      line: `${Y.cards === 1 ? 'card' : 'cards'} left the station. The first, in ${first}.`,
      sign: account.business, sub: `First card · ${first} ${Y.year}`,
      facts: {
        hall: Y.since
          ? { kicker: 'Here since', value: Y.since, from: Y.since - 24, fmt: (v) => String(Math.round(v)), line: yrs > 0 ? `${yrs} ${yrs === 1 ? 'year' : 'years'} on the line.` : 'Your first year on the line.' }
          : { kicker: 'Every month', value: Y.cards / 12, fmt: one, line: 'new cards a month, on average.' },
        board: week,
        signal: quiet >= 0 && quiet !== peak
          ? { kicker: 'Quietest month', value: cm[quiet], fmt: num, line: `cards in ${MONTHS_LONG[quiet]}. As slow as it got.` }
          : week,
      },
      more: [
        {
          kicker: 'Busiest month', value: cm[peak], fmt: num, line: `cards issued in ${MONTHS_LONG[peak]}. No month sent out more.`,
          months: cm.map((v) => v / most), counts: cm, peak,
          facts: {
            ...months,
            board: { kicker: 'Best quarter', value: qs[bq], fmt: num, line: `cards in Q${bq + 1}. The busiest three months.` },
            shed: { kicker: 'After June', value: (qs[2] + qs[3]) / Math.max(1, Y.cards), fmt: (v) => pct(v), line: 'of the year’s cards left in its second half.' },
          },
        },
        {
          kicker: 'Every day', value: day >= 1 ? day : Y.cards / 12, fmt: one,
          line: day >= 1 ? 'new cards a day, all year round.' : 'new cards a month, all year round.',
          facts: {
            belt: day >= 0.5
              ? { kicker: 'One more card', value: 24 / day, fmt: (v) => `${one(v)} h`, line: 'That often, around the clock, a new one came off the press.' }
              : { kicker: 'One more card', value: 1 / Math.max(day, 1e-3), fmt: (v) => `${one(v)} d`, line: 'That often, a new one came off the press.' },
            press: rank
              ? { kicker: 'Overall', value: rank[0], from: 100, fmt: (v) => `Top ${v < 10 ? one(v) : Math.round(v)}%`, line: 'by cards issued this year.' }
              : week,
            stack: { kicker: 'At full steam', value: cm[peak] / 30, fmt: one, line: `cards a day in ${MONTHS_LONG[peak]}.` },
            works: { kicker: 'Every month', value: Y.cards / 12, fmt: num, line: 'cards a month, on average.' },
          },
        },
      ],
    });
  }
  const top = Math.max(...Y.spendM, 1);
  const avg = Y.avgMonth || Y.spend / 12, daily = Y.spend / 365;
  {
    const sm = Y.spendM, h1 = sum(sm.slice(0, 6)), h2 = sum(sm.slice(6)), last = Y.yoy != null ? Y.spend / (1 + Y.yoy) : null;
    const qs = [0, 1, 2, 3].map((q) => sm[q * 3] + sm[q * 3 + 1] + sm[q * 3 + 2]), bq = qs.indexOf(Math.max(...qs));
    const low = sm.indexOf(Math.min(...sm));
    const facts = { sun: { kicker: 'An average month', value: avg, fmt: usdCompact, line: 'is what most months moved.' } };
    sm.forEach((v, m) => { facts['m' + m] = { kicker: MONTHS_LONG[m], value: v, fmt: usdCompact, line: `moved down the line. ${pct(v / Math.max(1, Y.spend))} of the year.` }; });
    const each = { kicker: 'Every day', value: daily, fmt: usdCompact, line: 'moved on an ordinary day.' };
    const peakOver = { kicker: 'Peak over average', value: sm[Y.peakMonth] / Math.max(1, avg), fmt: times, line: `${MONTHS_LONG[Y.peakMonth]}, against an ordinary month.` };
    const week = { kicker: 'Every week', value: Y.spend / 52, fmt: usdCompact, line: 'moved in an ordinary week.' };
    out.push({
      id: 'volume', kicker: 'Volume', value: Y.spend, fmt: usdCompact,
      line: `moved down the line. ${MONTHS_LONG[Y.peakMonth]} carried the most.`,
      months: sm.map((v) => v / top), peak: Y.peakMonth, facts,
      more: [
        last != null
          ? {
            kicker: 'On last year', value: Y.yoy, fmt: (v) => `${v >= 0 ? '+' : '−'}${pct(Math.abs(v))}`, line: `From ${usdCompact(last)} to ${usdCompact(Y.spend)}.`,
            pair: [{ label: String(Y.year - 1), v: last }, { label: String(Y.year), v: Y.spend }],
            facts: { last: { kicker: String(Y.year - 1), value: last, fmt: usdCompact, line: 'moved the year before.' }, now: each, balloon: peakOver },
          }
          : {
            kicker: 'After June', value: h2 / Math.max(1, Y.spend), fmt: (v) => pct(v), line: `of the year moved in its second half. ${usdCompact(h2)} of it.`,
            pair: [{ label: 'JAN–JUN', v: h1 }, { label: 'JUL–DEC', v: h2 }],
            facts: { last: { kicker: 'January to June', value: h1, fmt: usdCompact, line: 'moved in the first half.' }, now: each, balloon: peakOver },
          },
        Y.wires
          ? {
            priv: true, kicker: 'By wire', value: Y.wires.in + Y.wires.out, fmt: usdCompact, line: `went by wire. ${usdCompact(Y.wires.in)} in, ${usdCompact(Y.wires.out)} out.`,
            facts: {
              car: { kicker: 'Wired in', value: Y.wires.in, fmt: usdCompact, line: 'arrived by wire.' },
              vault: { kicker: 'Wired out', value: Y.wires.out, fmt: usdCompact, line: 'left by wire.' },
              bank: week,
            },
          }
          : {
            kicker: 'Best quarter', value: qs[bq], fmt: usdCompact, line: `moved in Q${bq + 1}. The heaviest three months.`,
            facts: {
              car: { kicker: 'Quietest month', value: sm[low], fmt: usdCompact, line: `moved in ${MONTHS_LONG[low]}. As slow as it got.` },
              vault: { kicker: 'Lightest quarter', value: Math.min(...qs), fmt: usdCompact, line: `moved in Q${qs.indexOf(Math.min(...qs)) + 1}.` },
              bank: week,
            },
          },
      ],
    });
  }
  if (Y.spike) {
    const sp = Y.spike, d = Y.daily || [], doy = sp.doy ?? -1, amt = sp.amount;
    const dateOf = (i) => { const t = new Date(Y.year, 0, 1 + i); return `${MONTHS_LONG[t.getMonth()]} ${t.getDate()}`; };
    let ru = -1, low = -1, bigDays = 0;
    d.forEach((v, i) => { if (i !== doy && (ru < 0 || v > d[ru])) ru = i; if (v > 0 && (low < 0 || v < d[low])) low = i; if (v > 2 * daily) bigDays++; });
    const around = d.length ? sum(d.slice(Math.max(0, doy - 3), doy + 4)) : amt;
    const normal = { kicker: 'A normal day', value: daily, fmt: usdCompact, line: 'is what most days moved.' };
    // The week it fell in, Sunday to Saturday, and its month as a calendar.
    const wd = new Date(Y.year, sp.month, sp.day).getDay(), week = [], days = {};
    for (let k = 0; k < 7; k++) {
      const i = doy - wd + k, v = i === doy ? amt : d[i] || 0;
      week.push({ d: 'SMTWTFS'[k], v: v / Math.max(1, amt), hot: k === wd, n: v ? usdCompact(v) : '' });
      days['d' + k] = k === wd
        ? { kicker: sp.label, value: amt, fmt: usdCompact, line: 'The day itself.' }
        : d[i] != null ? { kicker: dateOf(i), value: v, fmt: usdCompact, line: k < wd ? 'moved that day. The big one was still to come.' : 'moved that day. Back to normal.' } : normal;
    }
    out.push({
      id: 'spike', kicker: 'Biggest day', value: amt, fmt: usdCompact,
      line: `${sp.label}. One day.`,
      date: `${MONTHS[sp.month].toUpperCase()} ${sp.day}`,
      facts: {
        board: { kicker: 'Of the whole year', value: amt / Math.max(1, Y.spend), fmt: (v) => pct(v, 1), line: 'moved in that one day.' },
        lights: ru >= 0 ? { kicker: 'Runner-up', value: d[ru], fmt: usdCompact, line: `on ${dateOf(ru)}. The second-biggest day.` } : normal,
        wheel: { kicker: MONTHS_LONG[sp.month], value: Y.spendM[sp.month], fmt: usdCompact, line: 'moved in its month, all told.' },
      },
      more: [
        {
          kicker: 'Against a normal day', value: amt / Math.max(1, daily), fmt: times, line: 'an ordinary day’s spend, in one.',
          facts: {
            striker: normal,
            tent: Y.charge ? { kicker: 'Biggest charge', value: Y.charge, fmt: usd, line: 'on one swipe of a card, all year.' } : normal,
            wheel: { kicker: 'The week around it', value: around, fmt: usdCompact, line: 'moved in the seven days around it.' },
          },
        },
        {
          kicker: 'Of its month', value: amt / Math.max(1, Y.spendM[sp.month]), fmt: (v) => pct(v), line: `of ${MONTHS_LONG[sp.month]}, in a single day.`,
          cal: { title: MONTHS_LONG[sp.month].toUpperCase(), first: new Date(Y.year, sp.month, 1).getDay(), days: new Date(Y.year, sp.month + 1, 0).getDate(), day: sp.day },
          week,
          facts: {
            ...days,
            cal: low >= 0 ? { kicker: 'Quietest day', value: d[low], fmt: usdCompact, line: `on ${dateOf(low)}. As still as it got.` } : normal,
            stars: { kicker: 'Big days', value: bigDays, fmt: num, line: 'days moved more than twice the usual.' },
          },
        },
      ],
    });
  }
  if (Y.top5 && Y.top5.length) {
    const shops = {}, five = sum(Y.top5.map((m) => m.share || 0));
    Y.top5.forEach((m, k) => { shops['shop' + k] = { kicker: nm(m), value: m.amount, fmt: usdCompact, line: `paid over ${m.months} ${m.months === 1 ? 'month' : 'months'}. ${pct(m.share)} of all spend.` }; });
    const mix = [...(Y.mix || [])].sort((a, b) => b.share - a.share).slice(0, 5), stalls = {};
    // (a kind of spend with nothing in it says so, not a big "$0")
    mix.forEach((m, k) => { stalls['s' + k] = m.amount > 0 ? { kicker: m.label, value: m.amount, fmt: usdCompact, line: `${pct(m.share)} of everything spent.` } : { kicker: m.label, value: 0, fmt: () => 'None', line: 'Not a dollar went here this year.' }; });
    const perMonth = { kicker: 'Every month', value: Y.uniqueMerchants / 12, fmt: one, line: 'vendors a month, on average.' };
    const soft = Y.software ? { kicker: 'Software', value: Y.software, fmt: num, line: 'of your vendors sell software.' } : perMonth;
    const topFive = { kicker: 'The top five', value: five, fmt: (v) => pct(v), line: 'of all spend went to five vendors.' };
    const reg = Y.loyal || Y.top5[0];
    out.push({
      id: 'vendors', kicker: 'Main street', value: Y.uniqueMerchants, fmt: num, priv: true,   // (it names vendors: not for posting, see `shareOf`)
      line: `vendors paid. ${nm(Y.top5[0])} took the most.`,
      shops: Y.top5.map(nm), facts: shops,
      more: [
        mix.length
          ? {
            kicker: 'Where it went', value: mix[0].share, fmt: (v) => pct(v), line: `went on ${mix[0].label}. The biggest of ${mix.length} kinds of spend.`,
            mix: mix.map((m) => ({ label: m.label, share: m.share })),
            facts: { ...stalls, hall: soft },
          }
          : { priv: true, kicker: 'The top five', value: five, fmt: (v) => pct(v), line: 'of all spend went to five vendors.', mix: Y.top5.map((m) => ({ label: nm(m), share: m.share })), facts: { ...Object.fromEntries(Y.top5.map((m, k) => ['s' + k, shops['shop' + k]])), hall: soft } },
        {
          priv: true, kicker: 'The regular', value: reg.months, fmt: (v) => `${Math.round(v)}/12`,
          line: `months, ${nm(reg)} was paid. ${reg.months >= 12 ? 'Never missed one.' : 'More often than anyone.'}`,
          name: nm(reg), lit: reg.months,
          facts: {
            shop: { kicker: nm(reg), value: reg.amount, fmt: usdCompact, line: 'paid over the year.' },
            lamps: topFive,
            houses: Y.fastest ? { kicker: 'Fastest growing', value: Y.fastest.growth, fmt: (v) => `+${pct(v)}`, line: `${Y.fastest.label}, on last year.` } : perMonth,
          },
        },
      ],
    });
  }
  if (Y.hq && Y.countries.length >= 3) {
    const far = Y.countries[0];
    const cs = Y.countries, ab = Y.abroad || {}, city = (c) => c.city || c.name;
    const byAmt = [...cs].sort((a, b) => b.amount - a.amount), near = [...cs].sort((a, b) => a.miles - b.miles)[0], best = ab.top || byAmt[0];
    const abroadAmt = ab.amount ?? sum(cs.map((c) => c.amount)), abroadN = ab.payments ?? sum(cs.map((c) => c.payments));
    const gates = {};
    byAmt.slice(0, 3).forEach((c, k) => { gates['g' + k] = { kicker: c.name, value: c.amount, fmt: usdCompact, line: `in ${num(c.payments)} payments, ${num(c.miles)} mi away.` }; });
    out.push({
      id: 'map', kicker: 'Airfield', value: far.miles, fmt: mi,
      line: `to ${far.city || far.name}. The farthest of ${Y.countries.length} countries.`,
      places: Y.countries.slice(0, 3).map((c) => ({ name: c.city || c.name, miles: c.miles })),
      facts: {
        post: { kicker: 'Countries', value: cs.length, fmt: num, line: 'paid from one desk.' },
        term: { kicker: 'Payments abroad', value: abroadN, fmt: num, line: 'went over a border.' },
        tower: ab.zones ? { kicker: 'Time zones', value: ab.zones, fmt: num, line: 'crossed along the way.' } : { kicker: 'Nearest', value: near.miles, fmt: mi, line: `to ${city(near)}.` },
        hangar: cs[1] ? { kicker: 'Second farthest', value: cs[1].miles, fmt: mi, line: `to ${city(cs[1])}.` } : { kicker: 'Nearest', value: near.miles, fmt: mi, line: `to ${city(near)}.` },
      },
      more: [
        {
          kicker: 'Abroad', value: abroadAmt, fmt: usdCompact, line: `left the country.${Y.crossBorder ? ` ${pct(Y.crossBorder)} of the year’s spend.` : ''}`,
          gates: byAmt.slice(0, 3).map((c) => ({ name: city(c), sub: usdCompact(c.amount) })),
          facts: {
            ...gates,
            globe: ab.paymentMiles
              ? { kicker: 'Payment miles', value: ab.paymentMiles, fmt: (v) => `${big(v)} mi`, line: ab.laps >= 1 ? `${one(ab.laps)} times round the Earth, payment by payment.` : 'added up, payment by payment.' }
              : { kicker: 'Countries', value: cs.length, fmt: num, line: 'paid from one desk.' },
          },
        },
        {
          kicker: 'Top destination', value: best.amount, fmt: usdCompact, line: `went to ${city(best)}. More than anywhere else abroad.`,
          city: city(best), sub: `${num(best.miles)} MI · ${num(best.payments)} PAYMENTS`,
          facts: {
            city: { kicker: 'Payments there', value: best.payments, fmt: num, line: `to ${city(best)}${best.months ? `, over ${best.months} ${best.months === 1 ? 'month' : 'months'}` : ''}.` },
            radar: { kicker: 'An average one', value: abroadAmt / Math.max(1, abroadN), fmt: usd, line: 'a payment, once it crossed a border.' },
            lights: { kicker: 'Nearest', value: near.miles, fmt: mi, line: `to ${city(near)}. The closest abroad.` },
          },
        },
      ],
    });
  }
  if (Y.agents.total >= 50) {
    const ag = Y.agents, api = ag.api ?? ag.total, mcp = ag.mcp ?? 0, auto = Y.automation;
    const perDay = { kicker: 'Every day', value: ag.total / 365, fmt: one, line: 'agent calls a day.' };
    const perWeek = { kicker: 'Every week', value: ag.total / 52, fmt: num, line: 'calls a week, unattended.' };
    const perCard = { kicker: 'For every card', value: ag.total / Math.max(1, Y.cards), fmt: one, line: 'agent calls per card issued.' };
    out.push({
      id: 'agents', kicker: 'The works', value: ag.total, fmt: num, line: 'calls run by your agents. You didn’t.',
      facts: { cogs: perDay, cog2: perWeek, stack: Y.ranks && Y.ranks.agents ? topOf(Y.ranks.agents, 'by agent calls this year.') : perCard, wire: perCard },
      more: [
        {
          kicker: 'Through the API', value: api, fmt: num, line: mcp ? `calls came straight from code. ${num(mcp)} more through MCP.` : 'calls came straight from code.',
          facts: {
            board: mcp ? { kicker: 'Through MCP', value: mcp, fmt: num, line: 'calls came from an AI agent.' } : perWeek,
            reel: { kicker: 'API share', value: api / Math.max(1, ag.total), fmt: (v) => pct(v), line: 'of every agent call.' },
            mast: { kicker: 'Every day', value: api / 365, fmt: one, line: 'API calls a day.' },
          },
        },
        auto != null
          ? {
            kicker: 'Ran itself', value: auto, fmt: (v) => pct(v), line: 'of the work went through without a hand on it.',
            facts: {
              arm: { kicker: 'By hand', value: 1 - auto, fmt: (v) => pct(v), line: 'still wanted a person.' },
              crane: { kicker: 'Every hour', value: ag.total / 8760, fmt: (v) => v.toFixed(2), line: 'an agent call, day and night.' },
              racks: { kicker: 'MCP share', value: mcp / Math.max(1, ag.total), fmt: (v) => pct(v), line: 'of the calls came from AI agents.' },
            },
          }
          : { kicker: 'Every week', value: ag.total / 52, fmt: num, line: 'calls a week, with nobody at the desk.', facts: { arm: perDay, crane: { kicker: 'Every hour', value: ag.total / 8760, fmt: (v) => v.toFixed(2), line: 'an agent call, day and night.' }, racks: perCard } },
      ],
    });
  }
  if (Y.peakShare >= 1.5 / 24) {
    const hh = Y.hours || [], hour = (v) => hourShort(Math.round(v));
    let qh = 0, h2 = -1;
    hh.forEach((v, h) => { if (v < hh[qh]) qh = h; if (h !== Y.peakHour && (h2 < 0 || v > hh[h2])) h2 = h; });
    const wk = Y.weeks || [], pw = Y.peakWeek ?? 0, lw = wk.length ? wk.indexOf(Math.min(...wk)) : 0, label = (i) => (Y.weekLabels ? Y.weekLabels[i] : '');
    const inSlash = { kicker: 'Signed in', value: Y.hoursIn || 0, fmt: (v) => `${num(v)} h`, line: 'signed in, over the year.' };
    const late = { kicker: 'After hours', value: Y.lateShare || 0, fmt: (v) => pct(v), line: 'of spend came between ten at night and five.' };
    const sitting = Y.longestSession ? { kicker: 'Longest sitting', value: Y.longestSession, fmt: hrs, line: 'in one go.' } : inSlash;
    out.push({
      id: 'clock', kicker: 'Peak hour', value: Y.peakHour, fmt: hour,
      line: `Your busiest hour. ${pct(Y.peakShare)} of the year’s spend.`,
      hour: Y.peakHour,
      facts: {
        tower: late,
        house1: { kicker: 'Quietest hour', value: qh, fmt: hour, line: `Only ${pct(hh[qh] || 0, 1)} of the year’s spend.` },
        house2: h2 >= 0 ? { kicker: 'Runner-up', value: h2, fmt: hour, line: `${pct(hh[h2])} of the year’s spend.` } : late,
        fountain: inSlash,
      },
      more: [
        Y.streak >= 2
          ? {
            kicker: 'Longest streak', value: Y.streak, fmt: num, line: 'days in a row with a swipe.', days: String(Y.streak),
            facts: {
              run: { kicker: 'Of the year', value: Y.streak / 365, fmt: (v) => pct(v), line: 'without a day’s break.' },
              tally: { kicker: 'Hardest quarter', value: Y.hardestQuarter || 1, from: 1, fmt: (v) => `Q${Math.round(v)}`, line: 'Your busiest three months.' },
              glass: { kicker: 'Weeks on end', value: Y.streak / 7, fmt: one, line: 'without a day off.' },
            },
          }
          : { kicker: 'Hardest quarter', value: Y.hardestQuarter || 1, from: 1, fmt: (v) => `Q${Math.round(v)}`, line: 'Your busiest three months.', days: `Q${Y.hardestQuarter || 1}`, facts: { run: late, tally: inSlash, glass: sitting } },
        wk.length
          ? {
            kicker: 'Busiest week', value: wk[pw], fmt: hrs, line: `signed in, the week of ${label(pw)}.`,
            facts: {
              office: { kicker: 'An average week', value: (Y.hoursIn || sum(wk)) / 52, fmt: hrs, line: 'is what most weeks took.' },
              lamp: sitting,
              tower: { kicker: 'Quietest week', value: wk[lw], fmt: hrs, line: `the week of ${label(lw)}.` },
            },
          }
          : { ...inSlash, facts: { office: late, lamp: sitting, tower: late } },
      ],
    });
  }
  {
    const back = Y.returned || 0, cash = Y.cashback ?? back, rank = Y.ranks && Y.ranks.returned;
    const onDollar = { kicker: 'On every dollar', value: back / Math.max(1, Y.spend), fmt: (v) => pct(v, 2), line: 'came back to you.' };
    const cashMonth = { kicker: 'Every month', value: cash / 12, fmt: usd, line: 'in cashback, on average.' };
    // (a figure a day or a card that would come out under $10 is given a week at a time instead: never "$7 a day")
    const weekly = (total, line) => ({ kicker: 'Every week', value: total / 52, fmt: usd, line });
    const perDay = (total, line, slow) => (total / 365 >= 10 ? { kicker: 'Every day', value: total / 365, fmt: usd, line } : weekly(total, slow));
    const perCard = cash / Math.max(1, Y.cards) >= 10 ? { kicker: 'For every card', value: cash / Math.max(1, Y.cards), fmt: usd, line: 'in cashback per card issued.' } : perDay(cash, 'in cashback, day after day.', 'in cashback, week after week.');
    const ranked = rank ? topOf(rank, 'by money returned this year.') : onDollar;
    out.push({
      id: 'terminus', kicker: 'Terminus', value: back, fmt: usd,
      line: Y.yield ? 'came back to you. Cashback and yield.' : 'came back to you. Cashback.',
      facts: {
        bank: { kicker: 'Every month', value: back / 12, fmt: usd, line: 'came back, on average.' },
        coins: perDay(back, 'came back, day after day.', 'came back, week after week.'),
        moon: onDollar,
      },
      more: [
        {
          kicker: 'Cashback', value: cash, fmt: usd, line: `on ${usdShort(Y.spend)} of card spend.`,
          facts: { coins: cashMonth, mint: { kicker: 'The rate', value: cash / Math.max(1, Y.spend), fmt: (v) => pct(v, 2), line: 'back on what the cards spent.' }, dome: perCard },
        },
        Y.yield
          ? {
            kicker: 'Treasury yield', value: Y.yield, fmt: usd, line: 'earned just for sitting there.',
            facts: {
              t0: { kicker: 'Every month', value: Y.yield / 12, fmt: usd, line: 'in yield, on average.' },
              t1: { kicker: 'Of what came back', value: Y.yield / Math.max(1, back), fmt: (v) => pct(v), line: 'was yield. The rest, cashback.' },
              t2: perDay(Y.yield, 'earned while you slept.', 'earned while you slept.'),
              house: ranked,
            },
          }
          : {
            kicker: 'On every dollar', value: back / Math.max(1, Y.spend), fmt: (v) => pct(v, 2), line: `came back, on ${usdShort(Y.spend)} moved.`,
            facts: { t0: cashMonth, t1: perCard, t2: { kicker: 'Every week', value: back / 52, fmt: usd, line: 'came back, week after week.' }, house: ranked },
          },
      ],
    });
  }
  // Every stop is a book: its own words are the first page, and what it adds are the pages that are turned to.
  for (const s of out) s.pages = [{ kicker: s.kicker, value: s.value, fmt: s.fmt, line: s.line, facts: s.facts || {}, priv: !!s.priv }, ...(s.more || [])];
  return out;
}

/** The ride this visit will take through this year: its stops with the visitor's own among them (ownstops.js), or
 *  the year's stops alone when it came in to a shared ride (a room in the address). The world made ahead for Story
 *  (main.js, `warm`) is kept only for the very stops it is opened with. */
export const rideOf = (Y) => {
  const stops = stopsFor(Y);
  return new URLSearchParams(location.search).has('room') ? stops : rideFor(stops, Y, loadOwn(Y.year));
};

/** What a stop is called: its kicker, or for one of the visitor's own words, the name on its board. */
const named = (s) => (s.kind === 'words' && s.sign ? s.sign : s.kicker);

export class Journey {
  constructor(root, cb = {}) {
    this.root = root;
    this.cb = cb;
    this.stage = null;
    this.active = false;
    this.stops = [];                // the year's stops, as everything outside reads them
    this.line = this.stops;         // …and the ride: the same, with the visitor's own among them when riding alone
    this.Y = null;
    this.n = 0;
    this.pos = this.goal = startNow();   // where the train is / is heading, in stops
    this.move = null;               // the run in progress: { from, to, t, dur }
    this.at = 0;                    // the stop it is at, or on its way to
    this.dwell = 0;
    this.down = null;               // a finger on the screen
    // Looking round: how far a hand has turned the lens from the shot (degrees round, degrees up) and brought it
    // nearer (a log of the frame's size). The stage reads it and eases to it (`st.look` in rails.js).
    this.look = { az: 0, el: 0, zoom: 0, live: false };
    this.hold = 0;                  // seconds the train still waits after a hand has left the picture
    this.stay = 0;                  // seconds this page's words have been up
    this.pg = 0;                    // the page wanted at this stop (the stage turns to it, a leaf at a time)
    this.fact = null;               // what a touched thing is saying: { key, t }
    this.said = new Set();          // pages whose figure has counted already (it does not count twice)
    this.glint = false;             // whether what can be touched is marked right now
    this.hot = null;                // …and which of them the pointer is over
    this.cap = { shown: '', stop: -1, pg: 0, out: 0 };   // the words up: '<stop>:<page>' or '<stop>:<page>:<touched>'
    this.out = false;               // off the train at this stop: the lens is the visitor's and the train waits (rails.js, `foot`)
    this.gond = false;              // riding the gondola over the mountain instead (gondola.js): the lens is the cabin's
    this.amph = false;              // in a seat at the amphitheater past the end of the line (amphi.js, a test: `?amp=1`)
    this.chute = null;              // out of its door under a parachute, on the way down to the stop (gondola.js `jump`)
    this.idle = 0;                  // …and how long they have stood there without touching anything
    this.tweens = [];
    // A stop of one's own, being made: what the surface is showing ('pick', 'busy', 'answer', 'away', 'none', 'mine',
    // 'full'), the draft it shows, what it offers, the question in flight, and what was typed, read as nothing the
    // year records by that name (`read`: ownstops.js `draft`, placed by hand from here).
    this.own = { on: false, mode: '', at: -1, draft: null, offers: [], ac: null, read: null, back: null };
    root.innerHTML = `
      <div class="jy">
        <div class="ticks jy-ticks" role="tablist" aria-label="Stops"></div>
        <button class="pline" data-act="line" aria-label="How far along the ride"><i></i></button>
        <div class="jy-cap out" aria-live="polite">
          <p class="eyebrow jy-k"></p>
          <p class="jy-fig"></p>
          <p class="jy-line"></p>
        </div>
        <div class="jy-spots" aria-hidden="true"></div>
        <div class="jy-gtags" role="group" aria-label="Gondolas"></div>
        <div class="jy-cues" aria-hidden="true"></div>
        <p class="jy-hint" aria-hidden="true">${HINT}</p>
        <button class="link quiet jy-again" data-act="again">Ride again</button>
        <div class="jy-bar" role="group" aria-label="At this stop">
          <button class="jy-b jy-b-out" data-act="out" tabindex="-1">${ic('person-simple-walk', { cls: 'jy-ico' })}<span>Get out</span></button>
          <button class="jy-b jy-b-play" data-act="play" tabindex="-1">${ic('play', { w: 'fill', cls: 'jy-ico' })}<span class="jy-b-v">Go to the activity</span></button>
          <button class="jy-b jy-b-in" data-act="in" tabindex="-1">${ic('train-simple', { cls: 'jy-ico' })}<span>Get back on</span></button>
          <button class="jy-b jy-b-gd" data-act="gview" tabindex="-1" aria-label="Stand inside the cabin">${ic('person-simple-walk', { cls: 'jy-ico jy-gd-in' })}${ic('cable-car', { cls: 'jy-ico jy-gd-out' })}</button>
        </div>
        <button class="jy-flip" data-act="flip" tabindex="-1" aria-label="Next page"><span class="jy-flip-hole" aria-hidden="true"></span></button>
        <div class="jy-own" role="group" aria-label="A stop of your own">
          <button type="button" class="jo-close" data-act="own-close" aria-label="Close">Done</button>
          <div class="jo-body" aria-live="polite"></div>
          <form class="jo-form lg" autocomplete="off">
            <input class="jo-in" name="q" type="text" maxlength="${WORDS}" enterkeyhint="go" autocomplete="off" autocapitalize="sentences" spellcheck="true" aria-label="Add a stop of your own">
            <button class="jo-send" type="submit" aria-label="Find it" disabled>${ic('arrow-up', { w: 'regular' })}</button>
          </form>
        </div>
      </div>`;
    const q = (s) => root.querySelector(s);
    this.$ = { ticks: q('.jy-ticks'), cap: q('.jy-cap'), k: q('.jy-k'), fig: q('.jy-fig'), line: q('.jy-line'), rail: q('.pline'), spots: q('.jy-spots'), hint: q('.jy-hint'),
      own: q('.jy-own'), ownBody: q('.jo-body'), ownForm: q('.jo-form'), ownIn: q('.jo-in'), ownSend: q('.jo-send'),
      bar: q('.jy-bar'), gd: q('.jy-b-gd'), gtags: q('.jy-gtags'), cues: q('.jy-cues'), playV: q('.jy-b-v'), inB: q('.jy-b-in'), inW: q('.jy-b-in span'), flip: q('.jy-flip') };
    this.ownWant = false;           // a stop of one's own was asked for, from the menu (the surface opens for it at this stop)
    this.shown = { act: '', flip: '' };   // what the foot's buttons say right now (written only when it changes)
    this.keys = { up: false, down: false, left: false, right: false, run: false };
    this.drive = null;              // driving: { v (stops a second), press, hold, stopAt, b, halt, idle, auto }
    this.scrubbing = false;         // a hand on the line along the bottom: the train goes where it is taken (scrub.js)
    this.bind();
    this.bar = typeof rideBar === 'function' ? rideBar(this) : null;
  }

  bind() {
    const r = this.root;
    window.addEventListener('resize', () => { this.capY = null; });
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { this.capY = null; });
    // The train runs itself, stop to stop, and the pages turn themselves: there is no dragging the line. A hand on
    // the picture does four things. A tap on something that glints asks it what it is. A tap on the right turns the
    // page (and after the last, goes on to the next stop), on the left turns back; a quick flick up or down turns it
    // too. A drag turns the lens about what it is looking at; two fingers, or the wheel, bring it nearer. And while a
    // hand is on the picture, and for a few seconds after, the train waits. Off the train (`getOut`) a tap that is
    // not on something walks over to where it landed, and the pages are turned with a flick or the space bar.
    const pts = new Map();
    const spread = () => { const [p, q] = [...pts.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
    // (The surface for a stop of one's own is a hand on that, never on the picture.)
    const mine = (e) => !!e.target.closest('button, .jy-own');
    r.addEventListener('pointerdown', (e) => {
      if (!this.active || mine(e)) return;
      if (this.drive) { this.drive.press = true; this.drive.idle = 0; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { r.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      if (pts.size === 1) this.down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), drag: false, pinch: null };
      else if (this.down && pts.size === 2) { this.down.drag = true; this.down.pinch = { d: Math.max(1, spread()), z: this.look.zoom }; }
    });
    r.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId), d = this.down;
      // A pointer over something that can be touched says so.
      if (!d && e.pointerType === 'mouse') { this.hot = this.active && !mine(e) ? this.spotAt(e.clientX, e.clientY, 'mouse') : null; r.classList.toggle('point', !!this.hot); }
      if (!p || !d) return;
      p.x = e.clientX; p.y = e.clientY;
      if (d.pinch && pts.size >= 2) { this.turn(0, 0, d.pinch.z - Math.log(Math.max(1, spread()) / d.pinch.d) - this.look.zoom); return; }
      if (!d.drag) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 10) return;
        d.drag = true; d.lx = e.clientX; d.ly = e.clientY;
      }
      // The picture follows the hand, as if it had been taken hold of: the full width of a phone is a third of a turn.
      const k = clamp(120 / Math.max(1, window.innerWidth), 0.09, 0.3);
      this.turn(-(e.clientX - d.lx) * k, (e.clientY - d.ly) * k * 0.7, 0);
      d.lx = e.clientX; d.ly = e.clientY;
    });
    const up = (e, cancelled) => {
      if (!pts.delete(e.pointerId)) return;
      if (this.drive && !pts.size) this.drive.press = false;
      const d = this.down;
      if (!d) return;
      // One of two fingers lifted: the one still down goes on turning from where it is.
      if (pts.size) { const q = [...pts.values()][0]; d.lx = q.x; d.ly = q.y; d.pinch = null; return; }
      this.down = null;
      this.root.classList.remove('grab');
      const ms = performance.now() - d.t, long = ms > 450;
      // At the amphitheater a hand turns the head (that was the drag) and a tap is for the paper on its floor.
      if (this.amph) { if (!d.drag && !long && !cancelled) { const A = this.amphi(); if (A) A.tap(this.stage, e.clientX, e.clientY); } return; }
      // A flick: short, fast and upright. Up turns the page on, down turns it back, as a leaf is turned over its top.
      const fx = e.clientX - d.x, fy = e.clientY - d.y;
      if (d.drag && !cancelled && !this.move && ms < 340 && Math.abs(fy) > 64 && Math.abs(fy) > 1.7 * Math.abs(fx)) { this.letGo(); if (fy < 0) this.next(false, true); else this.prev(false, true); return; }
      if (d.drag || long) { this.hold = this.move ? RESUME : HOLD; return; }   // it was a look, or a hand held still: the train waits a little longer
      if (cancelled) return;
      if (this.drive && !this.out) { this.hold = 0; return; }        // driving, a press is the throttle and nothing else
      if (this.gondTap(e.clientX, e.clientY)) return;               // a gondola cabin (in, or across to it), or the floor inside one
      const hit = this.spotAt(e.clientX, e.clientY, e.pointerType);
      if (hit) this.touch(hit);
      else if (this.out) this.walk(e.clientX, e.clientY);
      // On a phone a tap on the picture is a hand reaching for the set: whatever is nearest answers it (or what can be
      // touched is marked, and the train waits). It never turns the page or sends the train on: the tab does that.
      else if (COARSE || e.pointerType === 'touch') { if (!this.move) this.answer(e.clientX, e.clientY); }
      else if (!this.move && this.onSet(e.clientX, e.clientY)) this.answer(e.clientX, e.clientY);
      else if (e.clientX > window.innerWidth * 0.34) this.next(); else this.prev();
    };
    r.addEventListener('pointerup', (e) => up(e, false));
    r.addEventListener('pointercancel', (e) => up(e, true));
    r.addEventListener('wheel', (e) => {
      if (!this.active || this.overlay || mine(e)) return;
      e.preventDefault();
      this.turn(0, 0, clamp(e.deltaY, -80, 80) * 0.0024);
      this.hold = this.move ? RESUME : HOLD;
    }, { passive: false });
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.cb.onClose && this.cb.onClose();
      else if (a === 'tick') this.go(Number(b.dataset.i));
      else if (a === 'again') this.go(0);
      else if (a === 'out') this.getOut();
      else if (a === 'in') { const R = this.riding(); if (R) R.G.getOff(); else this.getIn(); }
      else if (a === 'ground') this.leaveGondola();
      else if (a === 'gview') this.gondolaView();
      else if (a === 'gtag') this.takeGondola(Number(b.dataset.slot));
      else if (a === 'play') this.play();
      else if (a === 'flip') this.flip();
      else if (a === 'own-close') { this.ownWant = false; this.ownClose(); }
      else if (a.startsWith('own-')) this.ownAct(a.slice(4), Number(b.dataset.i));
      else if (a === 'line' && !this.bar) {
        // The rail along the bottom is the whole ride: a tap on it goes to the stop at that point. (As a timeline,
        // scrub.js, it takes its own presses.)
        const rr = b.getBoundingClientRect();
        this.go(Math.floor(((e.clientX - rr.left) / Math.max(1, rr.width)) * this.n));
      }
    });
    // Keys: → / D (or space) turn the page on and ← / A turn it back (past the last page, or the first, the train
    // moves); W / ↑ go straight on to the next stop and S / ↓ back to the last; a number goes to that stop; Esc out.
    // G gets out of the train and back in. Out of it, ← → walk along the stop, ↑ ↓ go nearer and further off, the
    // space bar still turns the page, and Esc gets back in.
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.overlay || document.querySelector('.sheet-backdrop') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (this.amph) { if (k === 'Escape') this.theater(false); return; }   // (at the amphitheater the keys leave the ride alone)
      if (k === 'Escape') { if (this.out) this.getIn(); else this.cb.onClose && this.cb.onClose(); }
      else if (k === 'g') { if (this.out) this.getIn(); else this.getOut(); }
      // Out of the train the keys move the figure (walker.js): W A S D or the arrows, Shift to run, the space bar to
      // jump, E to go to whatever is nearest. Driving, ↑ (or W, or the space bar) held is the throttle, ↓ draws up.
      else if ((this.out || (this.drive && !this.out)) && this.held(k, true, e)) e.preventDefault();
      else if (k === 'd' || k === 'ArrowRight' || (k === ' ' && !e.target.closest('button'))) { e.preventDefault(); this.next(); }
      else if (k === 'w' || k === 'ArrowUp') { e.preventDefault(); this.next(true); }
      else if (k === 'a' || k === 'ArrowLeft') { e.preventDefault(); this.prev(); }
      else if (k === 's' || k === 'ArrowDown') { e.preventDefault(); this.prev(true); }
      else if (/^[1-9]$/.test(k) && Number(k) <= this.n) this.go(Number(k) - 1);
    });
    window.addEventListener('keyup', (e) => { this.held(e.key.length === 1 ? e.key.toLowerCase() : e.key, false, e); });
    window.addEventListener('blur', () => { for (const k in this.keys) this.keys[k] = false; });

    // A stop of one's own: typed into the glass at the foot of the screen, and sent with the arrow or Enter.
    const $ = this.$, inp = $.ownIn;
    inp.addEventListener('input', () => { $.ownSend.disabled = !inp.value.trim() || inp.disabled; this.idle = 0; });
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') inp.blur(); else this.idle = 0; });
    $.ownForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = inp.value.trim();
      if (text && !inp.disabled) this.ownAsk(text);
    });
    // With a phone's keyboard up, the surface rides on top of it.
    const vv = window.visualViewport;
    const rise = () => {
      const on = document.activeElement === inp, kb = vv && on ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0;
      $.own.style.setProperty('--okb', `${kb > 60 ? kb : 0}px`);
      $.own.classList.toggle('typing', on);
      this.root.classList.toggle('owntyping', on);
    };
    if (vv) { vv.addEventListener('resize', rise); vv.addEventListener('scroll', rise); }
    inp.addEventListener('focus', () => { this.idle = 0; requestAnimationFrame(rise); });
    inp.addEventListener('blur', () => setTimeout(rise, 0));
    // Riding together, the ride is the year's own stops on both screens: the moment it is shared, any of this
    // device's own leave the line (before anything has been sent: the room is not open yet).
    if (typeof MutationObserver === 'function') {
      new MutationObserver(() => { if (this.root.classList.contains('duo') && this.line !== this.stops) this.dropOwn(); })
        .observe(this.root, { attributes: true, attributeFilter: ['class'] });
    }
  }

  attach(stage) {
    this.stage = stage;
    if (this.active) stage.go('rails', { stops: this.line, at: this.pos, arrive: this.arrive, from: this.from, type: this.type });
  }

  /**
   * `arrive`: in from the overview, the lens coming down onto the line. `from: 'sky'`: in from the sky (the flight's
   * portal, flight.js; or a link to Story that says so, `?view=story&from=sky`, read the first time only): the figure
   * comes down onto the train under a paper canopy as it rolls in, and climbs into the cab (rails.js `sky`).
   */
  open(Y, { arrive = false, type = null, from = null } = {}) {
    if (!skyAsked) {
      skyAsked = true;
      const q = new URLSearchParams(location.search);
      if (!from && q.get('view') === 'story' && q.get('from') === 'sky' && !q.has('room')) from = 'sky';
    }
    const sky = from === 'sky';
    this.from = sky ? 'sky' : null;
    if (sky) arrive = true;
    this.Y = Y;
    this.stops = stopsFor(Y);
    // (Riding alone, the visitor's own stops are on the line; a shared ride is the year's stops only.)
    this.line = this.solo() ? rideFor(this.stops, Y, loadOwn(Y.year)) : this.stops;
    this.type = type || Y.type || null;           // who climbs out at the stops (cast.js)
    this.n = this.line.length;
    this.active = true;
    // (In from the sky the train is not on the line yet: it is out on the track it lays itself in the air, and comes
    // down onto the line's start with the rider aboard. With reduced motion it is the plain roll in.)
    const fly = sky && !(this.stage && this.stage.reduced);
    this.pos = this.goal = fly ? skyRun(0) / gapNow() : startNow();
    this.down = null;
    this.hinted = false; this.hintT = 0;
    this.letGo();
    this.tweens = [];
    this.cap = { shown: '', stop: -1, pg: 0, out: 0 };
    this.pg = 0; this.fact = null; this.glint = false; this.hot = null;
    this.out = false; this.idle = 0; this.gondola(false); this.theater(false);
    this.$.hint.textContent = HINT;
    this.said.clear();
    this.$.cap.classList.add('out');
    this.$.cap.classList.remove('fact');
    this.root.classList.remove('done', 'hint', 'grab', 'inside', 'point', 'canout', 'isout', 'barin', 'barout', 'canflip');
    this.ownWant = false;
    this.inside = false;
    this.ownClose();
    this.drawTicks();
    this.done = false;
    // Coming in from the overview the lens takes its time to come down, and the train takes as long to roll in.
    // (From the sky it runs to a timetable, skyline.js, which the rider flying down onto it keeps too: up the track
    // in the air, slow where they meet, round and down onto the line and in.)
    this.move = null;                             // (opened again while still coming in from the sky: that arrival is over, and `go` is not to wait for it)
    this.go(0, fly ? SKYLINE.dur : sky ? 4.4 : arrive ? 7.6 : 6.4);
    this.move.first = true; this.move.rate = 1;   // (rolling in: the figure comes down onto the train as it does)
    if (fly) { const gap = gapNow(); this.move.run = (t) => skyRun(t) / gap; }
    this.arrive = arrive;
    this.root.classList.toggle('arriving', arrive);
    this.root.classList.toggle('sky', fly);
    clearTimeout(this.arriveT);
    if (arrive) this.arriveT = setTimeout(() => this.root.classList.remove('arriving', 'sky'), fly ? SKYLINE.dur * 1000 + 1200 : sky ? 9000 : 4200);
    if (this.stage) this.stage.go('rails', { stops: this.line, at: this.pos, arrive, from: this.from, type: this.type });
    if (this.cb.onOpen) this.cb.onOpen(this);     // (a shared ride, duo.js)
  }

  /** The row of slashes: one a stop. (A stop of one's own has a shorter one.) */
  drawTicks() {
    this.$.ticks.innerHTML = this.line.map((s, i) =>
      `<button class="tick${s.own ? ' own' : ''}" data-act="tick" data-i="${i}" data-n="${i + 1}" role="tab" aria-label="${esc(s.own ? `Your stop: ${named(s)}` : s.kicker)}"><i><b></b></i></button>`).join('');
    this.fills = [...this.$.ticks.querySelectorAll('b')];
    this.mark();
  }

  close() {
    this.active = false;
    this.move = null;
    this.down = null;
    this.tweens = [];
    this.letGo();
    this.fact = null; this.glint = false; this.hot = null;
    this.out = false; this.gondola(false);
    this.ownWant = false;
    this.ownClose();
    for (const el of this.$.spots.children) el.className = 'jy-spot';
    this.root.classList.remove('hint', 'grab', 'inside', 'point', 'canout', 'isout', 'barin', 'barout', 'canflip');
  }

  /** Whether this is a ride alone (a shared ride, duo.js, is the year's stops and nothing else). */
  solo() { return !this.root.classList.contains('duo') && !new URLSearchParams(location.search).has('room'); }
  /** The stops of one's own on the line now, as what they are about. */
  ownHave() { return this.line.filter((s) => s.own).map((s) => ({ kind: s.kind, ref: s.ref })); }

  /**
   * The surface for a stop of one's own, at the foot of the screen while the visitor is out at a stop (riding
   * alone): what this stop suggests, and the glass to type into. It changes in place: a question goes in, the stop
   * it would make comes up there (its name, its figure, its line) with Add, two others like it and Not this. What
   * the year does not record is said to be so, and placed by hand: on a month, beside what it is nearest to, or as
   * the visitor's words alone. At a stop of one's own it offers to take it off the line.
   */
  ownOpen() {
    const O = this.own;
    O.on = true; O.at = this.at; O.draft = null; O.read = null;
    this.$.ownIn.value = ''; this.$.ownSend.disabled = true;
    this.root.classList.add('own');
    this.ownDraw(this.line[this.at] && this.line[this.at].own ? 'mine' : 'pick');
  }
  ownClose() {
    const O = this.own;
    if (O.ac) { O.ac.abort(); O.ac = null; }
    if (!O.on && !O.mode) return;
    O.on = false; O.draft = null; O.read = null; O.mode = '';
    this.root.classList.remove('own', 'owntyping', 'ownask');
    if (document.activeElement === this.$.ownIn) this.$.ownIn.blur();
  }
  ownDraw(mode) {
    const O = this.own, $ = this.$, Y = this.Y, here = this.line[this.at];
    if (!here || !Y) return;
    const have = this.ownHave(), full = have.length >= MAX_OWN, R = O.read;
    if (full && (mode === 'pick' || mode === 'none' || mode === 'away')) mode = 'full';
    O.mode = mode;
    if (mode === 'pick' || mode === 'mine') O.offers = full ? [] : suggest(here, Y, have).slice(0, mode === 'mine' ? 2 : 3);
    const opt = (o, i) => `<button type="button" class="jo-o" data-act="own-pick" data-i="${i}"><small>${esc(o.tag)}</small><span>${esc(o.label)}</span></button>`;
    const offers = () => O.offers.map(opt).join('');
    const not = '<button type="button" class="jo-o jo-not" data-act="own-not"><span>Not this</span></button>';
    // (What was typed, kept as it is with no figure: offered wherever the year has nothing by its name.)
    const alone = () => (R && R.mine ? '<button type="button" class="jo-o" data-act="own-words"><small>No figure</small><span>Just your words</span></button>' : '');
    // (With all of one's own on the line, what is offered is a way to each of the others.)
    const others = () => this.line.map((s, i) => (s.own && i !== this.at ? `<button type="button" class="jo-o" data-act="own-go" data-i="${i}"><small>Go to</small><span>${esc(named(s))}</span></button>` : '')).join('');
    let h = '';
    if (mode === 'pick') h = `<p class="eyebrow jo-k">A stop of your own</p><div class="jo-opts">${offers()}</div>`;
    else if (mode === 'mine') {
      h = `<p class="eyebrow jo-k">Your stop</p><div class="jo-opts"><button type="button" class="jo-o jo-x" data-act="own-remove"><small>Yours</small><span>Take it off</span></button>${full ? others() : offers()}</div>`;
    } else if (mode === 'busy') h = `<p class="eyebrow jo-k">Looking through ${Y.year}</p><p class="jo-dots" role="status" aria-label="Looking"><i></i><i></i><i></i></p>`;
    else if (mode === 'none') {
      h = `<p class="eyebrow jo-k">Nothing in ${Y.year} by that name</p><p class="jo-line">${R && R.near ? 'Nearest in your year:' : 'Try a vendor, a place, a month or a day of the week.'}</p>`
        + `<div class="jo-opts">${offers()}${alone()}</div>`;
    } else if (mode === 'away') {
      // Not something the year records: nothing is made of it here. They put it on a month (that month's own
      // figure, under their words), beside what it is nearest to, or keep their words alone.
      const label = R.away && R.away.label;
      h = `<p class="eyebrow jo-k">${label ? `Your year doesn’t record ${esc(label)}` : `Nothing in ${Y.year} by that name`}</p><p class="jo-line">Put it on a month:</p>`
        + `<div class="jo-months">${MONTHS.map((m, k) => `<button type="button" class="jo-mo" data-act="own-month" data-i="${k}" aria-label="${MONTHS_LONG[k]}">${esc(m)}</button>`).join('')}</div>`
        + `<div class="jo-opts">${offers()}${alone()}${not}</div>`;
    } else if (mode === 'full') h = `<p class="eyebrow jo-k">${MAX_OWN} stops of your own</p><p class="jo-line">All on the line. Take one off to add another.</p><div class="jo-opts">${others()}</div>`;
    else if (mode === 'answer') {
      const st = O.draft.stop;
      h = `<p class="eyebrow jo-k">${esc(st.kicker)}<i class="jo-after">After ${esc(named(here))}</i></p><p class="jo-fig">${esc(st.fmt(st.value))}</p><p class="jo-line">${esc(st.line)}</p>`
        + `<div class="jo-opts"><button type="button" class="jo-add lg lg-pill" data-act="own-add">Add this stop</button>${offers()}${not}</div>`;
    }
    $.ownBody.innerHTML = h;
    $.ownBody.dataset.mode = mode;
    this.root.classList.toggle('ownask', mode !== 'pick' && mode !== 'mine');
    $.ownIn.disabled = full;
    $.ownIn.placeholder = full ? 'Take one off to add more' : mode === 'mine' ? 'Or type another' : 'Or type one of your own';
    $.ownSend.disabled = full || !$.ownIn.value.trim();
    // (The hint at the foot stands clear of it.)
    this.root.style.setProperty('--own-h', `${$.own.offsetHeight}px`);
  }
  /**
   * A press on the surface: one of what it offers, a month to put something on, Just your words, Add, Not this, Take
   * it off, or Go to one of one's own. (Placed by hand, what was typed goes with it: their words, as its line.)
   */
  ownAct(a, i) {
    const O = this.own, R = O.read, Y = this.Y;
    this.idle = 0;
    if (!O.on) return;
    const placing = (O.mode === 'away' || O.mode === 'none') && R;
    let rec = null;
    if (a === 'pick' && O.offers[i]) rec = { ...O.offers[i].rec, words: placing ? R.words : '' };
    else if (a === 'month' && placing && i >= 0 && i < 12) rec = { kind: 'month', ref: i, words: R.words };
    else if (a === 'words' && placing && R.mine) rec = { kind: 'words', ref: (R.away && R.away.id) || '', words: R.mine };
    if (rec) {
      const d = draftOf(rec, Y, this.ownHave());
      if (!d) return;
      if (O.ac) { O.ac.abort(); O.ac = null; }
      this.$.ownIn.value = '';
      // (Not this, from here, goes back to the choices it was made from.)
      O.back = placing ? O.mode : null;
      O.draft = d; O.offers = d.ways;
      this.ownDraw('answer');
    } else if (a === 'add') this.ownAdd();
    else if (a === 'not') {
      O.draft = null; this.$.ownIn.value = '';
      if (O.mode === 'answer' && O.back && R) { O.offers = R.ways; this.ownDraw(O.back); O.back = null; return; }
      O.read = null; O.back = null;
      this.ownDraw(this.line[this.at].own ? 'mine' : 'pick');
    } else if (a === 'remove') this.ownRemove();
    else if (a === 'go' && this.line[i]) this.go(i);
  }
  /** Something typed: read as a stop (ownstops.js, `draft`; through Ask's own reading of a question). */
  async ownAsk(text) {
    const O = this.own, Y = this.Y;
    if (!O.on) return;
    if (O.ac) O.ac.abort();
    const ac = (O.ac = new AbortController());
    if (matchMedia('(pointer: coarse)').matches) this.$.ownIn.blur();    // (the keyboard goes down: the answer is read over the picture)
    this.ownDraw('busy');
    let ask = null;
    try {
      const [A, L] = await Promise.all([import('./ask.js'), import('./asklocal.js')]);
      ask = { askServer: A.askServer, contextOf: A.contextOf, answerLocal: L.answerLocal };
    } catch (_) { /* read on the device, from the names alone */ }
    const d = await draft(text, Y, { have: this.ownHave(), signal: ac.signal, ask });
    if (ac.signal.aborted || O.ac !== ac || !O.on) return;
    O.ac = null; O.back = null;
    if (!d) { O.read = null; O.offers = []; this.ownDraw('none'); return; }
    if (d.away || d.none) { O.read = d; O.offers = d.ways; this.ownDraw(d.away ? 'away' : 'none'); return; }
    O.read = null; O.draft = d; O.offers = d.ways;
    this.ownDraw('answer');
  }
  /**
   * Put the stop on the line, after this one (after one's own, right behind it; at the last stop, just before it),
   * and keep it. The world is laid again with it (the picture dips to dark and comes up where the train stands),
   * and the train takes the visitor to it: its page opens as it draws in, like any other stop's.
   */
  ownAdd() {
    const O = this.own, d = O.draft, Y = this.Y, here = this.line[this.at];
    if (!d || !here || !this.solo()) return;
    const recs = loadOwn(Y.year);
    if (recs.length >= MAX_OWN) { this.ownDraw('full'); return; }
    const last = this.stops[this.stops.length - 1];
    const rec = { uid: newUid(), after: here.own ? here.after : here.id, ...d.rec };
    let k = here.own ? recs.findIndex((r) => r.uid === here.uid) + 1 : here === last ? recs.length : recs.findIndex((r) => r.after === rec.after);
    if (k < 0) k = recs.length;
    recs.splice(k, 0, rec);
    saveOwn(Y.year, recs);
    this.getIn();
    this.relay(here);
    const to = this.line.findIndex((s) => s.uid === rec.uid);
    if (to >= 0) this.go(to);
  }
  /** Take the stop of one's own the train stands at off the line; the ride stands at the stop before it. */
  ownRemove() {
    const here = this.line[this.at], Y = this.Y;
    if (!here || !here.own) return;
    saveOwn(Y.year, loadOwn(Y.year).filter((r) => r.uid !== here.uid));
    const back = this.line[this.at - 1] || this.line[this.at + 1];
    this.getIn();
    this.relay(back);
  }
  /**
   * Lay the line again, the visitor's own stops as they now are (none, riding together), with the train standing
   * at `keep`. The stage dips to dark, makes the world again and comes up on it; the words come again with it.
   */
  relay(keep) {
    this.line = this.solo() && this.Y ? rideFor(this.stops, this.Y, loadOwn(this.Y.year)) : this.stops;
    this.n = this.line.length;
    const i = Math.max(0, this.line.findIndex((s) => s === keep || (!!keep && keep.own && s.uid === keep.uid)));
    this.ownClose();
    this.drawTicks();
    if (!this.active) { this.at = Math.min(this.at, this.n - 1); return; }
    this.at = i; this.pos = this.goal = i;
    this.move = null; this.drive = null; this.out = false;
    this.pg = 0; this.fact = null; this.dwell = 0; this.stay = 0;
    this.done = false; this.root.classList.remove('done');
    this.letGo();
    this.tweens = []; this.said.clear();
    this.cap = { shown: '', stop: -1, pg: 0, out: 0 };
    this.$.cap.classList.add('out');
    this.mark();
    if (this.stage) this.stage.go('rails', { stops: this.line, at: i, type: this.type });
  }
  /** Riding together from now on: the line is the year's stops (a stop of one's own the train stood at gives way to
   *  the stop it was made at). */
  dropOwn() {
    const s = this.line[this.at];
    const keep = s && s.own ? this.stops.find((x) => x.id === s.after) || this.stops[this.stops.length - 1] : s;
    this.relay(keep);
  }

  /**
   * Out of the train, at the stop it stands at. The lens comes down beside the line and is the visitor's: it turns
   * further, a tap walks over to a place, and the train waits for them. Nothing is missed for it: the page they left
   * is still open when they get back in, and it turns when it would have.
   */
  getOut() {
    if (this.out || !this.active || this.move || this.done || this.cap.stop !== this.at) return;
    if (this.gond) this.gondola(false);
    if (this.amph) this.theater(false);
    this.out = true;
    this.idle = 0;
    this.fact = null;
    this.drive = null;
    this.letGo();
    // Said once: what a hand does out here.
    if (!this.told) { this.told = true; this.hinted = true; this.$.hint.textContent = HINT_OUT; this.hintT = 5; this.root.classList.add('hint'); }
    this.cb.onOut && this.cb.onOut(true);
  }
  /** A key down or up. Returns whether it was one of the figure's (or the throttle's). */
  held(k, down, e) {
    const K = this.keys;
    K.run = !!e.shiftKey;
    const dir = { w: 'up', ArrowUp: 'up', s: 'down', ArrowDown: 'down', a: 'left', ArrowLeft: 'left', d: 'right', ArrowRight: 'right' }[k];
    if (dir) { K[dir] = down; if (down) this.idle = 0; if (this.drive) this.drive.idle = 0; return true; }
    if (k === ' ') {
      if (this.drive && !this.out) { K.up = down; this.drive.idle = 0; return true; }
      if (down && this.out && !e.repeat) this.hop();
      return this.out;
    }
    if ((k === 'e' || k === 'Enter') && down && this.out && !e.target.closest('button')) {
      const S = this.stage;
      if (S && S.shotName === 'rails') S.state.useNear = true;
      this.idle = 0;
      return true;
    }
    return false;
  }
  /** Out of the train: the figure jumps. */
  hop() {
    const S = this.stage;
    if (!this.out || !S || S.shotName !== 'rails') return;
    S.state.jump = true;
    this.idle = 0;
  }
  /**
   * The one control. At a stop: out of the train. Out: back in, and the figure takes the controls (it walks back,
   * climbs up and the throttle is the visitor's; left alone, the ride has the train again).
   */
  swap() {
    if (!this.out) { this.getOut(); return; }
    this.getIn();
    if (!this.drive) this.toggleDrive();
  }
  /**
   * Drive: the figure at the controls, and the throttle the visitor's (a hand held on the picture, or ↑). Let go and
   * the train rolls on to the next stop and draws up there. Out of the train it climbs back in first. Pressed again
   * (or left at a stop, untouched, for a while) the ride takes itself back over.
   */
  toggleDrive() {
    if (!this.active || this.done) return;
    if (this.drive) {
      if (this.drive.v > 0 || !this.standing()) { this.drive.auto = true; return; }      // it draws up at the next stop first
      this.drive = null;
      snd('off');
      this.dwell = Math.min(this.dwell, (this.pg ? DWELL2 : DWELL) - AFTER);
      return;
    }
    if (this.move) return;
    if (this.gond) this.gondola(false);
    if (this.amph) this.theater(false);
    this.drive = { v: 0, press: false, hold: false, stopAt: null, b: 0, halt: -4, idle: 0, auto: false };
    snd('on');
    this.letGo();
    if (this.out) this.getIn();
    if (!this.toldDrive) { this.toldDrive = true; this.hinted = true; this.tellDrive = true; }
  }
  /** Whether the train stands at a stop (driving, it can stand only at one). */
  standing() { return Math.abs(this.goal - Math.round(this.goal)) < 1e-4; }
  /** The train under the visitor's hand, each frame. */
  driveOn(dt, S, live) {
    const D = this.drive, K = this.keys;
    const aboard = !(live && S.state.fig && S.state.fig.away);
    D.hold = aboard && !D.auto && !this.out && (D.press || K.up) && this.goal < this.n - 1 - 1e-3;
    const brake = aboard && !D.auto && !this.out && K.down;
    if (D.hold || brake) D.idle = 0;
    if (!aboard) { D.idle = 0; D.halt = -4; }                       // (on its way back to the cab: nothing has started yet)
    else if (this.tellDrive) { this.tellDrive = false; this.$.hint.textContent = HINT_DRIVE; this.hintT = 5.5; this.root.classList.add('hint'); }
    if (D.hold) {
      D.stopAt = null; D.b = 0;
      D.v = Math.min(DMAX, D.v + DACC * (1 - D.v / DMAX) * dt);
    } else if (D.v > 0 || !this.standing()) {
      // Let go: it rolls on to the next stop and draws up there, braking only as hard as it must (and at once if
      // asked to, ↓).
      const ahead = Math.min(this.n - 1, Math.floor(this.goal + 1e-4) + 1), d = Math.max(0, ahead - this.goal);
      if (D.stopAt == null && (brake || (D.v * D.v) / (2 * Math.max(d, 1e-5)) >= 0.05 || d < 2e-4)) { D.stopAt = ahead; D.b = Math.max(0.03, (D.v * D.v) / (2 * Math.max(d, 1e-5))); }
      if (D.stopAt != null) D.v = Math.sqrt(2 * D.b * Math.max(0, D.stopAt - this.goal));
      else D.v = D.v < CRUISE ? Math.min(CRUISE, D.v + 0.05 * dt) : D.v - DRAG * dt;
    }
    let np = this.goal + (D.v * dt) / paceNow(), end = -1;     // (on a bigger mountain, hillsize.js, a stop is further: the same pace takes longer)
    if (D.stopAt != null && np >= D.stopAt - 2e-4) { np = D.stopAt; end = D.stopAt; }
    if (np >= this.n - 1) { np = this.n - 1; end = this.n - 1; }
    this.goal = np;
    if (end >= 0) {
      D.v = 0; D.stopAt = null; D.b = 0; D.halt = 0;
      if (end !== this.at) { this.at = end; this.pg = 0; this.dwell = 0; this.stay = 0; this.fact = null; this.said.clear(); this.mark(); }
      // At the end of the line, or asked to hand back: the ride has it again.
      if (D.auto || end >= this.n - 1) { this.drive = null; return; }
    }
    if (D.v === 0 && this.standing()) {
      D.halt += dt;
      if (!this.out && !D.hold && (D.idle += dt) > DRIVE_IDLE) { this.drive = null; this.dwell = Math.min(this.dwell, (this.pg ? DWELL2 : DWELL) - AFTER); }
    } else D.halt = 0;
  }
  /** Back aboard (asked for, or because nobody has touched anything for a while: nothing here waits on a tap). */
  /** What the visitor is riding out at the stop (vehicles.js), while it can still be got off. */
  riding() {
    const S = this.stage, st = S && S.shotName === 'rails' ? S.state : null, F = st && st.fig;
    return this.out && F && F.ride && F.ride.phase !== 'out' && F.ride.phase !== 'done' && F.ride.G ? F.ride : null;
  }
  getIn() {
    if (!this.out) return;
    this.out = false;
    this.letGo();
    this.dwell = Math.min(this.dwell, (this.pg ? DWELL2 : DWELL) - AFTER);
    this.cb.onOut && this.cb.onOut(false);
  }
  /**
   * The gondola (gondola.js): up into the cabin over the mountain, and the ride goes on below exactly as it was, seen
   * from above; its words still come at every stop. One button stands on the screen while it rides: back on the train.
   */
  takeGondola(slot) {
    const S = this.stage, st = S && S.shotName === 'rails' ? S.state : null, G = st && st.ropeway;
    if (!this.active || !G || st.arrive != null || this.sharing) return;
    // (Already up there: a tap on another cabin hops across to it.)
    if (this.gond) { if (slot >= 0 && slot !== G.slot) { G.board(slot); snd('hop'); } return; }
    if (this.out) this.getIn();
    if (this.amph) this.theater(false);
    this.drive = null;
    G.board(slot >= 0 ? slot : G.pickFor());
    snd('door');
    this.gondola(true);
    this.gdT = 0;
    this.gdView(G);
  }
  /** Inside the cabin, or the whole ride: the one button while it rides turns between the two. */
  gondolaView() {
    const S = this.stage, G = S && S.shotName === 'rails' && S.state ? S.state.ropeway : null;
    if (!this.gond || !G) return;
    G.setView(G.view === 'in' ? 'out' : 'in');
    this.letGo();
    this.gdT = 0;
    this.gdView(G);
  }
  gdView(G) {
    const inside = G.view === 'in';
    this.root.classList.toggle('gdin', inside);
    this.$.gd.setAttribute('aria-label', inside ? 'See the whole ride' : 'Stand inside the cabin');
  }
  /** A tap on the picture that is the gondola's: a cabin (get in, or hop across to it), or inside, a spot on the floor. */
  gondTap(x, y) {
    const S = this.stage, st = S && S.shotName === 'rails' ? S.state : null, G = st && st.ropeway;
    if (!G || !G.root.visible || this.sharing || !this.active) return false;
    const o = this.root.getBoundingClientRect(), px = x - o.left, py = y - o.top;
    // (Inside, a doorway: open it, and once it is open, out of it and down to the stop under a parachute.)
    const d = this.gond && !this.chute ? G.doorTap(S, px, py) : null;
    if (d) {
      if (d.act === 'jump' && G.jump(this.at, d.side)) { this.chute = { i: this.at }; this.letGo(); snd('hop'); }
      else if (d.act !== 'jump') snd('door');
      this.gdT = Math.max(this.gdT || 0, 30);
      return true;
    }
    if (this.chute) return true;
    const k = G.pick(S, px, py, this.gond ? G.slot : -1);
    if (k >= 0) { this.takeGondola(k); return true; }
    const t = !!(this.gond && G.tap(S, px, py));
    if (t) snd('tap');
    return t;
  }
  /**
   * The gondola on the screen, every frame: a name over each cabin someone in the party rides (a tap gets you in with
   * them), and the walk-through, without words: the view button glows, then (inside) a dot slides to show the picture
   * turns, a ring on the floor where a tap walks, and a ring on the next cabin along, which a tap hops across to.
   */
  gondolaUI(S, dt) {
    const st = S && S.shotName === 'rails' ? S.state : null, G = st && st.ropeway;
    const tags = G && this.active && !this.sharing && !this.out ? G.tags(S) : [];
    const pool = this.$.gtags;
    while (pool.children.length < tags.length) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'jy-gtag'; b.tabIndex = -1; b.dataset.act = 'gtag';
      b.innerHTML = '<i class="jy-gtag-d"></i><span class="jy-gtag-n"></span>';
      pool.appendChild(b);
    }
    for (let i = 0; i < pool.children.length; i++) {
      const el = pool.children[i], tg = tags[i];
      if (!tg) { if (el.classList.contains('on')) el.classList.remove('on'); continue; }
      const key = tg.ids.join();
      if (el.dataset.k !== key) {
        el.dataset.k = key;
        const who = tg.ids.filter((id) => id !== G.me.id).map((id) => G.riders.find((q) => q.id === id)).filter(Boolean);
        const first = (who[0] && who[0].name ? String(who[0].name) : '').split(/\s+/)[0];
        el.querySelector('.jy-gtag-n').textContent = who.length > 1 ? `${first} +${who.length - 1}` : first;
        const c = (who[0] && who[0].ink) || GOLD_RGB;
        el.style.setProperty('--c', `rgb(${c[0]}, ${c[1]}, ${c[2]})`);
        el.setAttribute('aria-label', `Ride with ${who.map((q) => q.name).join(', ')}`);
      }
      el.dataset.slot = tg.slot;
      el.style.transform = `translate3d(${tg.x.toFixed(1)}px, ${tg.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (!el.classList.contains('on')) el.classList.add('on');
      el.classList.toggle('mine', tg.mine);
      // (seen from the train for the first time: the name glows once)
      if (!this.gond && !tg.mine && i === 0) coach(el, 'gondola-friend', 6000);
    }
    this.cueing(S, G, dt);
  }
  /** The walk-through's marks: one at a time, each shown once on this device, and gone after a few seconds. */
  cueing(S, G, dt) {
    const C = this.cue;
    if (C && !S) { C.el.remove(); this.cue = null; return; }
    if (C) {
      C.t += dt;
      let at = null;
      if (C.kind === 'walk') at = this.gond && G && G.view === 'in' ? G.floorAhead(S) : null;
      else if (C.kind === 'hop') at = this.gond && G ? G.spot(S, C.slot) : null;
      else if (C.kind === 'door') at = this.gond && G && G.view === 'in' ? G.doorSpot(S) : null;
      else if (C.kind === 'look') at = { x: (S.w_ || 0) / 2, y: (S.h_ || 0) * 0.58 };
      const gone = C.t > C.life || !at || (C.kind === 'look' && this.look.live && C.t > 0.6);
      if (gone) { C.el.classList.add('out'); setTimeout(() => C.el.remove(), 500); this.cue = null; }
      else C.el.style.transform = `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0)`;
      return;
    }
    if (!this.gond || !G || this.move || this.sharing || this.chute) return;
    this.gdT = (this.gdT || 0) + dt;
    if (this.gdT < 2.2 || G.show < 0.9) return;
    const make = (kind, key, life, slot = -1) => {
      if (coached(key)) return false;
      const el = document.createElement('i');
      el.className = 'jy-cue jy-cue-' + kind;
      el.appendChild(document.createElement('b'));
      this.$.cues.appendChild(el);
      coach(el, key, life * 1000);
      this.cue = { el, kind, t: 0, life, slot };
      return true;
    };
    if (G.view !== 'in') { if (!coached('gondola-view')) coach(this.$.gd, 'gondola-view', 9000); else if (this.gdT > 6) this.hopCue(G, S, make); return; }
    if (make('look', 'gondola-look', 3.4)) return;
    if (this.gdT > 6 && G.floorAhead(S) && make('walk', 'gondola-walk', 4)) return;
    if (this.gdT > 10 && G.doorSpot(S) && make('door', 'gondola-door', 4.5)) return;
    if (this.gdT > 14) this.hopCue(G, S, make);
  }
  hopCue(G, S, make) {
    if (coached('gondola-hop')) return;
    for (let k = 0; k < G.count; k++) if (k !== G.slot && G.spot(S, k)) { make('hop', 'gondola-hop', 4.5, k); return; }
  }
  chuteTick(S) {
    const G = S && S.state && S.state.ropeway, ch = G && G.chute;
    if (!this.gond || !ch) { this.chute = null; return; }
    // (The train goes on to wherever it was going, and the parachute comes down at that stop.)
    if (ch.i !== this.at && ch.ph === 'walk') ch.i = this.at;
    this.chute.i = ch.i;
    ch.ready = !this.move && this.cap.stop === this.at && this.at === ch.i && Math.abs(this.pos - this.at) < 0.02;
    if (ch.landed && !ch.taken) {
      ch.taken = true;
      const L = ch.landed, fig = S.state.fig;
      this.chute = null;
      if (fig && fig.dropIn) fig.dropIn(L.i, L.x, L.z, L.yaw);
      this.getOut();
      if (!this.out && this.gond) this.gondola(false);
    }
  }
  leaveGondola() { if (this.gond) this.gondola(false); }
  gondola(on) {
    this.gond = !!on;
    this.root.classList.toggle('gondola', this.gond);
    const S = this.stage;
    if (S && S.shotName === 'rails' && S.state) S.state.gondola = this.gond;
  }
  /** The amphitheater (amphi.js), if this ride has one: only with the test's flag, and once it has been made. */
  amphi() { const S = this.stage, st = S && S.shotName === 'rails' ? S.state : null; return (st && st.amphi) || null; }
  canTheater() { const S = this.stage, st = S && S.shotName === 'rails' ? S.state : null; return !!(this.active && !this.sharing && st && st.amphi && st.arrive == null); }
  /**
   * In a seat at the amphitheater (`on`), or back on the train. The ride holds where it is while they sit: the
   * screen plays the reel, and every stat of the year is on its row of chips (amphi.js draws its own words).
   */
  theater(on) {
    on = !!on;
    const A = this.amphi();
    if (on && (!A || !this.canTheater())) return;
    if (on === this.amph) return;
    if (on) {
      if (this.out) this.getIn();
      if (this.gond) this.gondola(false);
      this.drive = null;
      this.fact = null;
      this.letGo();
    }
    this.amph = on;
    this.root.classList.toggle('amphi', on);
    const S = this.stage;
    if (S && S.shotName === 'rails' && S.state) S.state.theater = on;
    if (!A) return;
    if (on) {
      snd('door');
      A.open(this.root, this.Y, this.type, {
        leave: () => this.theater(false),
        reel: (id) => { this.theater(false); if (this.cb.onReel) this.cb.onReel(id ? { at: id } : undefined); },
        tap: () => this.cb.onTouch && this.cb.onTouch(),
        page: () => this.cb.onPage && this.cb.onPage(),
      });
    } else { A.close(); this.letGo(); this.dwell = 0; }
  }
  canGondola() { const S = this.stage, st = S && S.shotName === 'rails' ? S.state : null; return !!(this.active && !this.sharing && st && st.ropeway && st.arrive == null); }
  /** The open page's activity: `{ key, verb }`, the piece on it made to be played with (`ACTIVITY`), or null. */
  activity() {
    const s = this.line[this.at], P = s && s.pages && s.pages[this.pg];
    if (!P || !P.facts) return null;
    const keys = Object.keys(P.facts), S = this.stage, K = S && S.state && S.state.K, B = S && S.state && S.state.books && S.state.books[this.at];
    // (Only a piece that is really standing on this page: the stage built it.)
    const built = (k) => !K || !B || K.touches.some((q) => q.si === B.i && q.pg === B.page && q.key === k);
    for (const [stem, verb] of ACTIVITY[s.id] || []) {
      const k = keys.find((x) => (x === stem || (x.startsWith(stem) && /^\d+$/.test(x.slice(stem.length)))) && built(x));
      if (k) return { key: k, verb };
    }
    const k = keys.find(built);
    return k ? { key: k, verb: 'Have a go' } : null;
  }
  /** The activity, asked for at the foot: the figure goes over and plays with it, and it says what it is. */
  play() {
    const a = this.out && this.activity(), S = this.stage;
    if (!a || !S || S.shotName !== 'rails') return;
    S.state.play = a.key; S.state.pgAt = this.at;
    this.cb.onTouch && this.cb.onTouch(a.key);
    this.hinted = true;
    this.idle = 0;
    const s = this.line[this.at], P = s && s.pages[this.pg];
    if (P && P.facts && P.facts[a.key]) { this.letGo(); this.fact = { key: a.key, t: 0 }; }
  }
  /** The arrow at the foot of a phone's screen: the next page, and after the last, the next stop (back aboard first). One press, one page. */
  flip() {
    if (this.move || this.done || this.cap.stop !== this.at || this.cap.pg !== this.pg) return;
    this.idle = 0;
    if (this.pg < this.pages - 1) { this.page(this.pg + 1); return; }
    if (this.at < this.n - 1) { if (this.out) this.getIn(); this.go(this.at + 1); }
  }
  /**
   * The foot's buttons change (aboard, out, between stops) without a jolt: a button that stays glides to its new
   * place instead of jumping there as the row re-centres, and one that goes fades down where it stood instead of
   * vanishing. Called before the change; the function it returns plays it after. (Translate only: nothing is laid
   * out again, and the glass keeps its size.)
   */
  barFlip() {
    const bar = this.$.bar;
    if (!bar || (this.stage && this.stage.reduced)) return null;
    const was = new Map();
    for (const b of bar.children) if (b.offsetWidth) was.set(b, b.getBoundingClientRect());
    if (!was.size) return null;
    return () => {
      const ease = 'cubic-bezier(.22, 1, .36, 1)';
      for (const [b, r0] of was) {
        if (b.offsetWidth) {
          const dx = r0.left - b.getBoundingClientRect().left;
          if (Math.abs(dx) > 0.5 && b.animate) b.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 620, easing: ease });
          continue;
        }
        // Gone: a stand-in where it stood, fading down, then away.
        const g = b.cloneNode(true);
        const host = bar.offsetParent || this.root, hr = host.getBoundingClientRect(), hx = hr.left + host.clientLeft, hy = hr.top + host.clientTop;
        g.removeAttribute('data-act'); g.setAttribute('aria-hidden', 'true'); g.tabIndex = -1;
        Object.assign(g.style, { position: 'absolute', left: `${r0.left - hx}px`, top: `${r0.top - hy}px`, width: `${r0.width}px`, height: `${r0.height}px`,
          margin: '0', display: 'inline-flex', opacity: '1', pointerEvents: 'none', zIndex: '4', animation: 'none' });
        host.appendChild(g);
        const end = () => g.remove();
        if (g.animate) g.animate([{ opacity: 1, translate: '0 0', scale: '1' }, { opacity: 0, translate: '0 10px', scale: '.96' }], { duration: 380, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' }).onfinish = end;
        else end();
        setTimeout(end, 600);
      }
    };
  }
  /**
   * The foot of the screen at a stop: "Get out" while aboard; out, the page's activity and "Get back on". The
   * cardboard tab at the right edge turns the page. Nothing stands there between stops, while a stop of one's own is
   * being made, or while driving.
   */
  foot(at, landed) {
    const R = this.root, out = this.out && at, own = this.own.on;
    const a = out ? this.activity() : null;
    const bi = !!at && !this.out && !own && !this.drive && !this.gond, bo = !!out && !own, hp = !!a;
    const sig = `${bi}${bo}${hp}`, swap = this.barSig !== undefined && sig !== this.barSig ? this.barFlip() : null;
    this.barSig = sig;
    R.classList.toggle('barin', bi);
    R.classList.toggle('barout', bo);
    R.classList.toggle('hasplay', hp);
    if (swap) swap();
    const verb = a ? a.verb : '';
    if (verb !== this.shown.act) { this.shown.act = verb; if (verb) this.$.playV.textContent = verb; }
    // (On something it rides, vehicles.js, the same button gets off it first: one way down, where the thumb already is.)
    const inW = bo && this.riding() ? 'Get off' : 'Get back on';
    if (inW !== this.shown.inW) { this.shown.inW = inW; this.$.inW.textContent = inW; this.$.inB.classList.toggle('jy-b-off', inW !== 'Get back on'); }
    const more = this.pg < this.pages - 1, on = at && landed && !own && !this.drive && (more || this.at < this.n - 1);
    R.classList.toggle('canflip', on);
    const f = on ? (more ? `p${this.pg + 2}` : 'next') : this.shown.flip;
    if (f !== this.shown.flip) {
      this.shown.flip = f;
      this.$.flip.setAttribute('aria-label', more ? 'Next page' : 'Next stop');
      this.$.flip.classList.remove('flipped'); void this.$.flip.offsetWidth; this.$.flip.classList.add('flipped');
    }
    // (The featured piece is marked on the set, and the hint stands clear of the buttons.)
    this.playKey = a ? a.key : null;
  }
  /** Out of the train: walk over to what is under a point of the screen (the stage works out where that is). */
  walk(x, y) {
    const S = this.stage, o = this.root.getBoundingClientRect();
    if (!this.out || !S || S.shotName !== 'rails') return;
    S.state.tapAt = { x: x - o.left, y: y - o.top };
    this.idle = 0;
    this.cb.onWalk && this.cb.onWalk();
  }
  /** …or so far along the stop. */
  walkBy(dx) {
    const S = this.stage;
    if (!this.out || !S || S.shotName !== 'rails') return;
    S.state.walkBy = (S.state.walkBy || 0) + dx;
    this.idle = 0;
    this.cb.onWalk && this.cb.onWalk();
  }

  /** A hand turns the lens: so much round, so much up, so much nearer. The stage says how far this shot allows. */
  turn(daz, del, dzoom) {
    const L = this.look, M = (this.stage && this.stage.shotName === 'rails' && this.stage.state.lookMax) || NOLOOK;
    L.az = clamp(L.az + daz, -M.az, M.az);
    L.el = clamp(L.el + del, M.el[0], M.el[1]);
    L.zoom = clamp(L.zoom + dzoom, M.zoom[0], M.zoom[1]);
    L.live = true;
    this.idle = 0;
    this.hinted = true; this.hintT = 0;
    // The words step back while someone is looking round, and the picture is theirs.
    this.root.classList.add('looking');
    this.root.classList.toggle('grab', !!this.down);
    this.root.classList.remove('hint');
  }
  /** The lens goes back to the shot (eased, by the stage). */
  letGo() {
    const L = this.look;
    L.az = L.el = L.zoom = 0; L.live = false;
    this.hold = 0;
    this.root.classList.remove('looking');
  }
  /** Whether the train is rolling right now (a held train is on the line but standing). */
  get rolling() { return !!this.move && this.move.rate > 0.3; }

  /** Send the train to stop `i`. Further is longer, but never a slog. */
  go(i, dur) {
    if (!this.n) return;
    if (this.amph) this.theater(false);
    i = clamp(i, 0, this.n - 1);
    // (In from the sky, the ride is not taken on anywhere until the rider is aboard and the train is down on the line
    // and in: asked before that, it goes on from the first stop the moment it is. Nothing of the arrival is cut short.)
    if (this.landing) { this.move.then = i; return; }
    // (A shared ride with someone off the train: it whistles and gives them a few seconds first, duo.js `depart`.)
    if (i !== this.at && this.cb.depart && this.cb.depart(i, dur)) return;
    this.at = i;
    this.dwell = 0;
    this.stay = 0;
    this.pg = 0;                    // a stop is always come to at its first page
    this.out = false;               // …and aboard
    this.drive = null;              // …and the ride's own again
    this.fact = null;
    this.said.clear();
    this.done = false;
    this.root.classList.remove('done');
    this.letGo();
    // One stop on is a leg with a travelling shot of its own (rails.js), so it is given the time to be one.
    // (`rate` is how fast its clock runs: 1, more when hurried, down to nothing while a hand holds the train. With the
    // visitor out of the train it starts at nothing: the train waits while it walks back and climbs in, `tick`.)
    const fig = this.stage && this.stage.state && this.stage.state.fig;
    // (On a bigger mountain a leg is longer, and takes a little longer: `paceNow`, 1 on the base.)
    this.move = { from: this.goal, to: i, t: 0, dur: dur || clamp(1.8 + Math.abs(i - this.goal) * 5.2, 1.2, 9) * paceNow(), rate: fig && fig.afoot ? 0 : 1, fast: 1 };
    this.mark();
    if (this.cb.onGo) this.cb.onGo(i);            // (a shared ride, duo.js: the other train goes too)
  }
  /** In from the sky, and not down and in yet (the train on its timetable: `open`, `tick`). */
  get landing() { return !!(this.move && this.move.run); }
  /** How many pages the stop the train is at has. */
  get pages() { const s = this.line[this.at]; return s && s.pages ? s.pages.length : 1; }
  /** Turn to page `p` of this stop. The stage does the turning; the words leave now and come back when it has landed. */
  page(p) {
    p = clamp(p, 0, this.pages - 1);
    if (p === this.pg || this.move) return false;
    this.pg = p;
    this.dwell = 0;
    this.stay = 0;
    this.fact = null;
    this.done = false;
    this.idle = 0;
    this.root.classList.remove('done');
    this.letGo();
    this.cb.onPage && this.cb.onPage(this.at, p);
    return true;
  }
  /**
   * On by one page, and never more: pressing again and again cannot skip one. After a stop's last page (or at once,
   * with `stop`) the train goes on to the next stop. While it is already on its way forward another press only
   * hurries it. At a stop the first press lands the figure if it is still counting, and a press turns the page or
   * sends the train on only once the words have had a moment on screen. (`only`: a flick turns pages, never the train.)
   */
  next(stop = false, only = false) {
    const m = this.move, c = this.cap;
    if (m && m.to > m.from) { m.fast = Math.min(HURRY, m.fast * 1.5); return; }
    if (!m) {
      if (c.stop !== this.at || c.pg !== this.pg) return;       // (a page is being turned: it lands first)
      if (this.tweens.length) { for (const tw of this.tweens) tw.t = tw.dur; return; }
      if (this.stay < STAY) return;
      if (!stop && this.pg < this.pages - 1) { this.page(this.pg + 1); return; }
    }
    if (only) return;
    if (this.at < this.n - 1) this.go(this.at + 1);
  }
  /** A hand has touched something on the open page: it answers on the stage, and says what it is. */
  touch(key) {
    const s = this.line[this.at], P = s && s.pages[this.pg], f = P && P.facts && P.facts[key], S = this.stage;
    if (S && S.shotName === 'rails') { S.state.poke = key; S.state.pgAt = this.at; }
    this.cb.onTouch && this.cb.onTouch(key);
    this.hinted = true;
    this.idle = 0;
    if (!f) return;
    this.letGo();
    this.fact = { key, t: 0 };
  }
  /** Whether a point of the screen is on the pop-up set of the stop the train stands at (not the sky, the mountain
   *  or the line). A tap there is a hand on the design: it never turns the page or moves the train. */
  onSet(x, y) {
    const S = this.stage;
    return !!(S && S.shotName === 'rails' && S.shot && S.shot.onSet && S.shot.onSet(S, x, y));
  }
  /**
   * A tap on the set that is not on anything marked: the nearest thing that has something to say answers it, if
   * there is one within a thumb's reach of the tap; if not, what can be touched is marked now (it may not have been
   * yet), and the train waits.
   */
  answer(x, y) {
    const S = this.stage, st = S.state, o = this.root.getBoundingClientRect(), R = COARSE ? 150 : 130;
    let best = null, bd = R * R;
    for (let i = 0; i < (st.spotN || 0); i++) {
      const sp = st.spots[i], d = (sp.x + o.left - x) ** 2 + (sp.y + o.top - y) ** 2;
      if (d < bd) { bd = d; best = sp.key; }
    }
    if (best) { this.touch(best); return; }
    this.stay = Math.max(this.stay, GLINT);
    this.hold = HOLD;
  }
  /** Which touchable thing is under a point of the screen, if they are marked right now. */
  spotAt(x, y, type) {
    const S = this.stage;
    if (!this.glint || !S || S.shotName !== 'rails') return null;
    const st = S.state, o = this.root.getBoundingClientRect(), R = type === 'mouse' ? 26 : 48;
    let best = null, bd = R * R;
    for (let i = 0; i < (st.spotN || 0); i++) {
      const sp = st.spots[i], d = (sp.x + o.left - x) ** 2 + (sp.y + o.top - y) ** 2;
      if (d < bd) { bd = d; best = sp.key; }
    }
    return best;
  }

  /**
   * What the share piece for the stop the train stands at needs (chapterloop.js draws it, as it does a chapter of
   * the reel): the open page's words, how its figure counts, and the stop itself as the picture: the ride, posed at
   * this stop with its book open at this page (rails.js, `posed`). A page that names a vendor or a wire is not for
   * posting (`priv`): the stop's first page that is stands in for it. Null between stops and at the end of the line,
   * where the year's own poster is the thing to share, and at a stop of the visitor's own, which is never posted.
   * (The picture is the year's own line, posed at this stop: none of the visitor's own stops stand in it.)
   */
  shareOf() {
    const s = this.line[this.at], at = this.stops.indexOf(s);
    if (!s || s.own || at < 0 || !s.pages || this.move || this.done || this.cap.stop !== this.at) return null;
    let p = clamp(this.pg, 0, s.pages.length - 1);
    if (s.pages[p].priv) p = s.pages.findIndex((q) => !q.priv);
    if (p < 0) return null;
    const P = s.pages[p], from = P.from || 0, big = P.fmt(P.value);
    return {
      id: `ride-${s.id}${p ? `-${p + 1}` : ''}`, link: LINKS[s.id] || null, what: 'Share this stop',
      kicker: P.kicker, big, unit: null, line: P.line.charAt(0).toUpperCase() + P.line.slice(1), chip: null,
      // (A figure that is hardly a number, "11pm", is set as a word: counted, its digits would stand in cells, apart.)
      count: /\d.*\d.*\d|[$%×]/.test(big) ? (k) => P.fmt(from + (P.value - from) * k) : null,
      shot: ['rails', { stops: this.stops, at, page: p, share: true }],
      again: (S) => !!(S.shot && S.shot.again && S.shot.again(S)),
    };
  }
  /**
   * The mountain has been given another size while the ride is on it (hillsize.js; main.js's test panel): the ride is
   * put back where it was, this stop and this page, on a mountain built at the new one. False if there is no ride.
   */
  resize() {
    if (!this.active || !this.stage || this.sharing) return false;
    this.out = false; this.gondola(false); this.letGo(); this.drive = null;
    if (this.move && !this.move.run) { this.pos = this.goal = this.move.to; this.move = null; }   // (between stops: it is at the one it was bound for)
    this.stage.go('rails', { stops: this.line, at: this.pos, page: this.pg, type: this.type });
    return true;
  }
  /**
   * The share sheet is up (`on`): the ride waits under it. If the sheet had the stage for a stop's piece (`back`), the
   * ride is put back when it closes, where it was: this stop, this page.
   */
  lend(on, back = true) {
    if (on) { this.sharing = true; this.out = false; this.gondola(false); this.theater(false); this.letGo(); return; }
    if (!this.sharing) return;
    this.sharing = false;
    if (back && this.active && this.stage) this.stage.go('rails', { stops: this.line, at: this.pos, page: this.pg, type: this.type });
  }

  /** What the menu's Explore row depends on, as a word (main.js draws an open menu again when it changes). */
  waysKey() { return `${+this.active}${+this.out}${+!!this.drive}${+this.gond}${+!!this.move}${+this.done}${this.cap.stop === this.at ? 1 : 0}${+this.canGondola()}${+this.amph}${+this.canTheater()}`; }
  /** What the slash in the corner offers on the ride (menu.js): getting out and back in, every stop, the other ways
   *  through the year, out. It is the ride's only control: nothing else stands on the screen. */
  menuModel() {
    const cb = this.cb, piece = cb.onShare ? this.shareOf() : null;
    const canOut = !this.out && this.active && !this.move && !this.done && this.cap.stop === this.at;
    const riding = this.riding(), afoot = this.out || canOut, drive = !!this.drive && !this.out && !this.gond;
    // Every way to get about is one row, Explore (menu.js `ways`): on the train, at its controls, on foot, up in the
    // gondola. What there is to ride out at a stop joins them (vehicles.js, by way of main.js). The one in use is lit;
    // walking waits for the train to stand at a stop, and says so.
    const ways = {
      label: 'Explore', gold: !this.done,
      now: this.amph ? 'At the theater' : this.gond ? 'By gondola' : this.out ? 'On foot' : drive ? 'Driving' : 'By train',
      note: afoot || this.done || !this.active ? '' : this.drive ? 'Switch to Train to walk or ride.' : 'The others open at the next stop.',
      items: [
        { id: 'train', label: 'Train', name: 'Ride the train', glyph: ic('train-simple'), on: !this.out && !this.gond && !drive && !this.amph,
          fn: () => { if (this.amph) this.theater(false); else if (this.gond) this.leaveGondola(); else if (this.out) this.getIn(); else if (this.drive) this.toggleDrive(); } },
        { id: 'drive', label: 'Drive', name: 'Drive the train', glyph: ic('steering-wheel'), on: drive, off: !drive && (!this.active || this.done || !!this.move),
          fn: () => { if (!this.drive) this.toggleDrive(); } },
        { id: 'walk', label: 'Walk', name: 'Get out and walk', glyph: ic('person-simple-walk'), on: this.out && !riding, off: !afoot,
          fn: () => { if (!this.out) this.getOut(); } },
        ...(this.gond || this.canGondola() ? [{ id: 'gondola', label: 'Gondola', name: 'Take the gondola', glyph: ic('cable-car'), on: this.gond, fn: () => this.takeGondola() }] : []),
        ...(this.amph || this.canTheater() ? [{ id: 'theater', label: 'Theater', name: 'Go to the amphitheater', glyph: ic('film-strip'), on: this.amph, fn: () => this.theater(true) }] : []),
      ],
    };
    return {
      ways, afoot,
      actions: [
        ...(this.done && this.canTheater() && !this.amph ? [{ label: 'Everything at the theater', gold: true, fn: () => this.theater(true) }] : []),
        ...(this.done ? [{ label: 'Ride again', gold: !this.canTheater(), fn: () => this.go(0) }] : []),
        ...(piece ? [{ label: 'Share this stop', fn: () => cb.onShare(this.shareOf()) }] : cb.onShare ? [{ label: 'Share your year', fn: () => cb.onShare() }] : []),
        ...(cb.onAsk ? [{ label: 'Ask about your year', stay: true, fn: () => cb.onAsk() }] : []),
      ],
      // What is seldom wanted (menu.js `more`). Making the ride your own lives here, not at the foot of the screen:
      // out at the stop, the surface opens.
      more: [
        ...(piece && cb.onShare ? [{ label: 'Share your year', fn: () => cb.onShare() }] : []),
        ...(afoot && this.solo() ? [{ label: 'Make your own stop', hint: 'After this one', fn: () => { if (!this.out) this.getOut(); this.ownWant = true; } }] : []),
      ],
      list: { kicker: 'Stops', items: this.line.map((s, i) => ({ n: String(i + 1).padStart(2, '0'), label: s.kicker, value: s.fmt ? s.fmt(s.value) : '', on: i === this.at, fn: () => this.go(i) })) },
      links: [
        ...(cb.onReel ? [{ label: 'The reel', fn: () => cb.onReel() }] : []),
        ...(cb.onParty ? [{ label: 'Party', fn: () => cb.onParty() }] : []),
        ...(cb.onSpace ? [{ label: 'Spatial', fn: () => cb.onSpace() }] : []),
        { label: 'Overview', fn: () => cb.onClose() },
      ],
      pause: (on) => { this.overlay = on; },
    };
  }
  /** Back by one page, and from a stop's first page (or at once, with `stop`) back by one stop; pressing again while
   *  the train rolls back only hurries it. */
  prev(stop = false, only = false) {
    const m = this.move;
    if (m && m.to < m.from) { m.fast = Math.min(HURRY, m.fast * 1.5); return; }
    if (!m && !stop && this.pg > 0) { this.page(this.pg - 1); return; }
    if (only) return;
    if (this.at > 0) this.go(this.at - 1);
  }

  mark() {
    [...this.$.ticks.children].forEach((el, i) => {
      el.classList.toggle('now', i === this.at);
      el.setAttribute('aria-selected', i === this.at ? 'true' : 'false');
    });
  }

  /**
   * Put a page into words ('<stop>:<page>'), or what something touched on it has to say ('<stop>:<page>:<touched>').
   * The figure counts up from nothing (or from `from`), once: a page come back to after a fact stands as it landed.
   */
  say(key) {
    const [a, b, f] = key.split(':'), i = Number(a), p = Number(b), $ = this.$;
    const s = this.line[i], P = s.pages[p] || s.pages[0], F = f ? P.facts[f] : null, w = F || P;
    const from = w.from || 0, at = (e) => w.fmt(from + (w.value - from) * e), again = !F && this.said.has(key);
    $.k.innerHTML = esc(w.kicker) + (!F && s.pages.length > 1 ? `<i class="jy-folio">${p + 1}/${s.pages.length}</i>` : '');
    $.line.textContent = w.line;
    // Size the figure for the widest it gets on the way up ("$98.7K" is wider than "$132K").
    let n = 4;
    for (let k = 0; k <= 24; k++) n = Math.max(n, [...at(ease.outCubic(k / 24))].length);
    $.fig.style.setProperty('--n', n);
    $.fig.setAttribute('aria-label', at(1));
    $.fig.innerHTML = digitize(at(again ? 1 : 0));
    this.tweens = again ? [] : [{ el: $.fig, at, t: 0, dur: F ? 1.1 : 1.7, k: 0 }];
    if (!F) {
      if (!again) { this.stay = 0; if (!p) this.cb.onStop && this.cb.onStop(i); }
      this.said.add(key);
    }
    $.cap.classList.remove('out');
    $.cap.classList.toggle('fact', !!F);
    Object.assign(this.cap, { shown: key, stop: i, pg: p });
    this.capY = null;                             // new words: measure where they end again
  }

  /** Where the caption ends, as a share of the screen's height (0 on wide screens, where it stands beside the set). */
  measure() {
    if (matchMedia('(min-aspect-ratio: 9/10)').matches) return 0;
    return this.$.cap.getBoundingClientRect().bottom / Math.max(1, window.innerHeight);
  }

  tick(dt) {
    if (!this.active || this.sharing) return;     // (sharing: the share sheet has the stage, and the ride waits)
    const S = this.stage;
    const live = !!S && S.shotName === 'rails' && !S.pending;
    if (S && !live) return;                       // the ride waits for the stage to cut to it

    // A hand on the picture (pressed for more than a moment, or turning it), and a few seconds after it has gone. (Or
    // on the line along the bottom, scrub.js: the train goes where the knob takes it, and nothing else moves it.)
    const busy = (!!this.down && (this.down.drag || performance.now() - this.down.t > 220)) || this.scrubbing;
    if (this.scrubbing && !this.landing) this.move = null;
    // (Out of the train the lens stays where a hand has left it: that is where they are standing.)
    if (!this.down && this.hold > 0) { this.hold -= dt; if (this.hold <= 0 && !this.out) this.letGo(); }
    const held = busy || this.hold > 0;

    // Driving: the visitor's hand on the throttle.
    if (this.drive) this.driveOn(dt, S, live);
    // Where the train is heading: the run in progress. It draws to a halt for a hand, and picks up again after. (It
    // waits for the visitor too: out at a stop on its feet, or swinging in through the doorway off its wing, it is
    // back at the controls before the train moves, and is seen to get there: it runs back and climbs in, walker.js
    // `board`. Not while it is still in the air: the train rolls in under that.)
    let then = null;
    if (this.move && this.move.run) {
      // In from the sky: the train keeps its timetable, to the moment (a hand does not hold it: the rider is in the
      // air, flying down to where it will be), and it is where the timetable says, with no rolling up to it.
      const m = this.move;
      m.t += dt;
      this.goal = this.pos = m.t >= m.dur ? m.to : m.run(m.t);
      if (m.t >= m.dur) { this.move = null; then = m.then; }
    } else if (this.move) {
      const m = this.move, fig = live && S.state.fig, stand = held || (!!fig && fig.afoot && !m.first);
      m.rate += ((stand ? 0 : m.fast) - m.rate) * (1 - Math.exp(-(stand ? 6 : 2.4) * dt));
      m.t += dt * m.rate;
      const p = Math.min(1, m.t / m.dur);
      this.goal = m.from + (m.to - m.from) * sine(p);
      if (p >= 1) this.move = null;
    }
    // …and where it is: it never jumps to its goal, it rolls there. Behind a knob being dragged it rides a spring
    // (critically damped: it sets off and draws up softly, however far the finger jumps, and never overshoots).
    {
      const was = this.pos;
      if (this.scrubbing) {
        const w = 8, v = this.pv || 0;
        this.pv = v + (-w * w * (this.pos - this.goal) - 2 * w * v) * dt;
        this.pos += this.pv * dt;
      } else this.pos += (this.goal - this.pos) * (1 - Math.exp(-7 * dt));
      this.pv = dt > 0 ? (this.pos - was) / dt : 0;
    }
    // (Asked to go on while it was still coming in from the sky: now.)
    if (then != null && then !== this.at) this.go(then);
    // Out of the gondola's door under a parachute (gondola.js `jump`): the ride holds for it, it comes down once the
    // train stands at the stop, and once it is down it is out at the stop on its feet (walker.js `dropIn`).
    if (this.chute) this.chuteTick(live ? S : null);
    if (live) {
      S.state.pos = this.pos;
      // The set keeps clear of the words above it (see `st.cap` in rails.js).
      if (this.capY == null) this.capY = this.measure();
      S.state.cap = this.capY;
      // What the camera needs to know: where the train is bound, how far this run goes, and whether the ride is over.
      S.state.to = this.at;
      S.state.span = this.move && !this.move.run ? Math.abs(this.move.to - this.move.from) : 0;      // (in from the sky is not a run between stops)
      S.state.done = this.done;
      S.state.look = this.look;
      // The book: which page of this stop is wanted, and whether something touched is being read (the lens comes
      // back out to the composed shot for that: it is the shot the words have their room in).
      S.state.pg = this.pg;
      S.state.pgAt = this.at;
      S.state.read = !!this.fact;
      S.state.out = this.out;
      S.state.gondola = this.gond;
      S.state.theater = this.amph;
      // The figure (walker.js): the keys held while it is out; back aboard when the train is tapped; Drive.
      const K = this.keys;
      S.state.keys = this.out ? { x: (K.right ? 1 : 0) - (K.left ? 1 : 0), y: (K.up ? 1 : 0) - (K.down ? 1 : 0), run: K.run } : null;
      if (S.state.wantIn) { S.state.wantIn = false; this.getIn(); }
      const D = this.drive;
      S.state.drive = D ? { v: D.v, hold: D.hold, halt: D.halt } : null;
      // The lens has gone in at this stop (rails.js, `close`): the words step back and the picture is all there is.
      // (From where a visitor stands it has further to come back, so the words wait until it nearly has.)
      this.inside = !!S.state.bow || (S.state.in || 0) > ((S.state.foot || 0) > 0.05 ? 0.06 : 0.3);
      this.root.classList.toggle('inside', this.inside);
    }

    const near = clamp(Math.round(this.pos), 0, this.n - 1);
    const off = Math.abs(this.pos - near);

    // The caption belongs to a stop: it leaves as the train pulls out and the next one arrives with it.
    const c = this.cap;
    // (Stops the train only runs through on a longer trip keep quiet.)
    const passing = (!!this.move && near !== this.at) || (!!this.drive && this.drive.v > 0) || this.scrubbing;
    // The words come and go on the cut: the stage says which stop its shot belongs to (`zone`, rails.js).
    const zone = live ? S.state.zone ?? -1 : off < 0.2 ? near : -1;
    const want = !passing ? zone : -1;
    // …and to a page of it: while a leaf is going over there are no words, and what a touched thing has to say
    // takes the page's place for as long as it is read.
    const B = live && S.state.books ? S.state.books[this.at] : null;
    const landed = !B || (B.page === this.pg && !B.turn);
    if (this.fact) {
      if (!this.down) this.fact.t += dt;
      if (this.fact.t >= READ || this.move || !landed) {
        this.fact = null;
        this.dwell = Math.min(this.dwell, (this.pg ? DWELL2 : DWELL) - AFTER);
      }
    }
    const key = want === -1 ? '' : want !== this.at ? `${want}:0` : !landed ? '' : this.fact ? `${want}:${this.pg}:${this.fact.key}` : `${want}:${this.pg}`;
    if (c.out > 0) {
      c.out -= dt;
      if (c.out <= 0) { c.shown = ''; c.stop = -1; if (key) this.say(key); }
    } else if (key !== c.shown) {
      if (!c.shown) this.say(key);
      else { c.out = 0.3; this.tweens = []; this.$.cap.classList.add('out'); }
    }
    const here = c.stop === this.at && c.pg === this.pg;

    // How long this page's words have been up (a press cannot leave before they have had a moment: `next`).
    if (!this.move && here && !this.fact) this.stay += dt;
    // What can be touched on the open page is marked once its words have been read, wherever the lens is.
    this.glint = live && here && !this.move && c.out <= 0 && (this.stay > GLINT || !!this.fact) && (S.state.spotN || 0) > 0;
    {
      const pool = this.$.spots, n = this.glint ? S.state.spotN : 0;
      while (pool.children.length < n) { const el = document.createElement('i'); el.className = 'jy-spot'; el.style.setProperty('--i', pool.children.length); el.appendChild(document.createElement('b')); pool.appendChild(el); }
      for (let i = 0; i < pool.children.length; i++) {
        const el = pool.children[i];
        if (i < n) {
          const sp = S.state.spots[i];
          el.style.transform = `translate3d(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px, 0)`;
          const act = this.out && this.playKey === sp.key;
          const cls = 'jy-spot on' + (this.fact && this.fact.key === sp.key ? ' lit' : '') + (this.hot === sp.key ? ' hot' : '') + (act ? ' act' : '');
          if (el.className !== cls) el.className = cls;      // (written when it changes, not on every frame)
          if (act && el.dataset.v !== this.shown.act) el.dataset.v = this.shown.act;
        } else if (el.className !== 'jy-spot') el.className = 'jy-spot';
      }
      if (!this.glint && this.hot) { this.hot = null; this.root.classList.remove('point'); }
    }
    this.gondolaUI(S, dt);
    // Once, at the first stop, as the lens goes in: that the picture can be taken hold of.
    if (!this.hinted && this.at === 0 && !this.move && (this.inside || (S && S.reduced && this.stay > 1.4))) { this.hinted = true; this.hintT = 4.5; this.root.classList.add('hint'); }
    if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0 || this.move) { this.hintT = 0; this.root.classList.remove('hint'); } }

    // Getting out is offered wherever the train stands and its words are up, and taken back when it moves.
    if (this.out && (this.move || this.done || want !== this.at)) this.out = false;
    this.root.classList.toggle('canout', !this.move && !this.done && want === this.at && c.stop === this.at && off < 0.02);
    this.root.classList.toggle('isout', this.out);
    this.root.classList.toggle('driving', !!this.drive);
    this.foot(want === this.at && !this.move && !this.done && c.stop === this.at && off < 0.02, landed);
    // Out at a stop, riding alone, and asked for from the menu: the surface for a stop of one's own (and it goes as
    // they get back in).
    if (!this.out) this.ownWant = false;
    const ownOn = this.ownWant && this.out && this.cap.stop === this.at && this.solo();
    if (ownOn !== this.own.on) { if (ownOn) this.ownOpen(); else this.ownClose(); }
    // (While the figure is still on its way back to the cab the train waits for it.)
    const away = live && S.state.fig && S.state.fig.away;
    // Nobody out of the train is left there: untouched for long enough, they are brought back aboard and the ride goes on.
    if (this.out) {
      if (this.down || this.fact || !landed || this.overlay || held || (S && S.state.keys && (S.state.keys.x || S.state.keys.y)) || (S && S.state.fig && S.state.fig.busy)) this.idle = 0;
      // (Typing a stop of their own, or waiting for it to be read, is not standing idle.)
      else if (this.own.mode === 'busy' || document.activeElement === this.$.ownIn) this.idle = 0;
      else if ((this.idle += dt) > OUT_IDLE && !this.root.classList.contains('duo')) this.getIn();
    }

    // Arrived and untouched, a page holds, then turns by itself; after the last, the train moves on.
    const settled = !this.move && !this.down && !held && !this.out && !away && !this.drive && !this.overlay && !this.waitFor && off < 0.012 && landed && !this.fact && !this.chute && !this.amph;   // (overlay: the menu or Ask is open; waitFor: the other rider, duo.js)
    const D = this.pg ? DWELL2 : DWELL, np = this.pages;
    if (settled && this.dwell < D && !(S && S.reduced)) {
      this.dwell = Math.min(D, this.dwell + dt);
      if (this.dwell >= D) {
        if (this.pg < np - 1) this.page(this.pg + 1);
        else if (near < this.n - 1) this.go(near + 1);
        else { this.done = true; this.root.classList.add('done'); }
      }
    }
    if (this.fills) {
      // A stop's slash fills page by page.
      const part = (this.pg + Math.min(1, this.dwell / (this.pg ? DWELL2 : DWELL))) / this.pages;
      for (let i = 0; i < this.fills.length; i++) {
        const p = i < this.at ? 1 : i === this.at ? part : 0;
        this.fills[i].style.transform = `scaleY(${p.toFixed(3)})`;
      }
      // The rail: the stops behind, and this one as it is held. (As a timeline, scrub.js: a segment a stop.)
      if (this.bar) this.bar.paint(this.done ? this.n : this.at, part);
      else this.$.rail.style.setProperty('--p', (this.done ? 1 : (Math.min(this.pos, this.n - 1) + part) / this.n).toFixed(4));
    }

    for (const tw of this.tweens) {
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur), e = ease.outCubic(p);
      setDigits(tw.el, tw.at(e));
      // Heard as well as seen: a tick for each step it climbs, a note where it lands.
      const k = Math.floor(e * 15);
      if (k > tw.k) { tw.k = k; if (p < 1) this.cb.onStep && this.cb.onStep(e); }
      if (p >= 1) { tw.done = true; this.cb.onLand && this.cb.onLand(); }
    }
    if (this.tweens.length) this.tweens = this.tweens.filter((tw) => !tw.done);
  }
}
