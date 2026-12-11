// Wrapped — app shell. Three views share one screen:
//   intro  → a sealed pack: slash it open
//   story  → the reel (3D stage + chapters), ending on an index of them
//   hub    → the overview, with years and months
//
// Gold dunes roll in behind everything, kept dim. The 3D stage (three.js) is
// loaded lazily so first paint never waits on it, and the reel still works as
// plain type if WebGL or the network is unavailable.

import { YEARS, getYear, account, TYPES } from './data.js';
import { Dunes } from './dunes.js';
import { Blade } from './blade.js';
import { Story } from './story.js';
import { Hub, shelfData, typePiece } from './hub.js';
import { Party, myName, setMyName, NAME_MAX, savedGames, partyFacts } from './party.js';
import { chapters } from './chapters.js';
import { Journey, rideOf, stopsFor } from './journey.js';
import { BASE, DEFAULTS as HILL_DEFAULTS, sizeFor, setHill } from './hillsize.js';   // how big this company's mountain is (Story)
// One party across every world (together.js): who is here and where, the one chat, going places together, the tour.
// Story ridden together (duo.js, duorail.js, duo.css) and the sky party (skyparty.js) are fetched only when a party
// goes there.
import { Together, PREFIX, OLD_PREFIX, WORLDS, WORLD, myId, seedOfId, inkCss } from './together.js';
import { Presence } from './presence.js';
import { Met } from './met.js';   // friends: everyone you have been at a party with (remove with its lines below)
import { Crew } from './crew.js';
import { Cursors } from './cursors.js';
import { openShare, shareLink } from './share.js';
import { fontsReady, fontsIn, setMoney, esc } from './util.js';
import { Sound } from './sound.js';
import { wireHands } from './hands.js';
import { Menu } from './menu.js';
import { setDock } from './dock.js';
import { Ask } from './ask.js';
// Flight: the plane in the flat Spatial preview (fly.js, flight.js, flight.css). Remove the lines marked "flight".
import { wireFlight } from './fly.js';
import { Lens } from './lens.js';
import { keepViewport } from './viewport.js';
import { over } from './over.js';
// Liquid glass on the controls. Delete this one line to go back to plain type (see glass.css).
import './glass.js';
import './dragscroll.js';                         // rows that slide sideways drag with a mouse too
import { ic } from './icons.js';
import { coach } from './coach.js';
import { menuIntro } from './menuintro.js';

const $ = (s, r = document) => r.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);

const state = {
  year: YEARS.includes(Number(params.get('year'))) ? Number(params.get('year')) : YEARS[0],
  type: TYPES[params.get('type')] ? params.get('type') : null,   // ?type=rocket previews another type
  view: 'intro',
};

// Someone's own data (own.js reads it, ownsheet.js is where they bring it): their year, read on this device and
// played in the demo's place. `Y` is theirs once they have brought it; `showing` says whether it is the year on screen
// (they can go back to the demo and keep it to hand). Nothing of it is ever sent anywhere: while it is on screen Ask,
// Party and Story are not offered, since each of those would carry it off this device (ownMode below).
const O = { S: null, Y: null, showing: false, sign: '$', mod: null };
let presence = null;                               // who else is on Wrapped now (presence.js), made further down
let met = null;                                    // friends, and where they are now (met.js), made with it
const ownMod = () => O.mod || (O.mod = import('./own.js').catch((err) => { O.mod = null; throw err; }));
/** The year on screen: theirs while it is showing, the demo's otherwise. */
const cur = () => (O.showing && O.Y ? O.Y : getYear(state.year));

// ---- the mountain's size (hillsize.js)
// Story's mountain can stand bigger for a bigger company, never smaller than the base. That is not switched on for
// anyone yet: `hill.cfg` is null, every mountain is the base, and nothing below changes a thing. It is being tried
// from a test panel (hilllab.js) that only opens on a device that has been given the key: `?lab=<key>` once (the
// key is not in this file, only its hash; it is kept on the device and taken out of the address), `?lab=off` to
// give it up. The panel is fetched only then. In a party every screen has to show the same mountain, so a party's
// is the base whatever the panel says.
const LAB_HASH = 'dd055b2fe77973aa786a7527399859c01ea6ea83304e013af73d72b2ee43461c', LAB_KEY = 'wrapped.hilllab', LAB_CFG = 'wrapped.hilllab.cfg';
const hill = { cfg: null, last: { dims: BASE, k: 0, size: 1 }, panel: null };
/** Work out this year's mountain and set it for the next world Story builds. (No panel: the base, always.) */
function sizeHill() {
  let partying = false;
  try { partying = !!together.on; } catch { /* (before the party is set up) */ }
  const Y = getYear(state.year), on = !!hill.cfg && hill.cfg.on && !partying && !!Y && stopsFor(Y).length > 2;
  hill.last = on ? sizeFor(Y, hill.cfg, account.business) : { dims: BASE, k: 0, size: 1 };
  setHill(hill.last.dims);
  return hill.last;
}
async function hillLab() {
  let key = null;
  try {
    const p = new URLSearchParams(location.search), asked = p.get('lab');
    if (asked != null) {
      p.delete('lab');
      history.replaceState(history.state, '', location.pathname + (p.toString() ? `?${p}` : '') + location.hash);
      if (asked === 'off') { localStorage.removeItem(LAB_KEY); localStorage.removeItem(LAB_CFG); return; }
    }
    key = asked || localStorage.getItem(LAB_KEY);
    if (!key || !window.crypto || !crypto.subtle) return;
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`wrapped-hill-lab:${key}`));
    if ([...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('') !== LAB_HASH) { if (!asked) localStorage.removeItem(LAB_KEY); return; }
    localStorage.setItem(LAB_KEY, key);
  } catch { return; }
  try { hill.cfg = { ...HILL_DEFAULTS, ...JSON.parse(localStorage.getItem(LAB_CFG) || '{}') }; } catch { hill.cfg = { ...HILL_DEFAULTS }; }
  sizeHill();
  try {
    const { HillLab } = await import('./hilllab.js');
    hill.panel = new HillLab({
      cfg: () => hill.cfg,
      set: (c) => { hill.cfg = c; try { localStorage.setItem(LAB_CFG, JSON.stringify(c)); } catch { /* (private mode) */ } return sizeHill(); },
      now: () => hill.last,
      year: () => getYear(state.year),
      name: () => account.business,
      party: () => { try { return !!together.on; } catch { return false; } },
      story: () => (state.view === 'journey' ? journey : null),
      open: () => showJourney(),
      lock: () => { try { localStorage.removeItem(LAB_KEY); localStorage.removeItem(LAB_CFG); } catch { /* */ } location.reload(); },
    });
    // (A link straight into Story can open the ride before the key has been checked: it is put on its own mountain now.)
    if (state.view === 'journey' && journey.active) hill.panel.apply(false);
  } catch (err) { console.warn('[slashed] the mountain panel did not load:', err); }
}
hillLab();
// A link from the Wrapped MCP server (mcp/slashed_mcp.py): `#src=http://127.0.0.1:PORT/TOKEN` (a summary handed over
// once from this machine) or `#mine=…` (the summary in the link itself). Taken out of the address before anything
// else runs, so it is not left in the bar to be copied on or shared; it is read once the page is up (the foot of this file).
const handoff = (() => {
  const h = location.hash, mine = /^#mine=([A-Za-z0-9_-]{8,})$/.exec(h), src = /^#src=(.{10,200})$/.exec(h);
  if (!mine && !src) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  return mine ? { mine: mine[1] } : { src: decodeURIComponent(src[1]) };
})();

// The room behind everything: silver dunes at night, rolling in from the horizon
// (src/dunes.js). Each view sets where the horizon sits, how tall the dunes
// stand, which side the light is on, and how much of it the room lets through.
const MOODS = {
  intro: { horizon: 0.8, swell: 1.0, sun: 0.55, gain: 0.7 },
  story: { horizon: 0.84, swell: 0.95, sun: 0.5, gain: 0.5 },
  hub: { horizon: 0.86, swell: 1.1, sun: -0.45, gain: 0.6 },
  party: { horizon: 0.8, swell: 0.9, sun: -0.5, gain: 0.5 },
  journey: { horizon: 0.9, swell: 0.7, sun: 0.6, gain: 0.45 },
};

const dunes = new Dunes($('#dunes'), { maxPx: 560, grain: 0.035 });
dunes.mood(MOODS.intro, true);
// The dunes answer a hand: the light leans toward it, and the swell under it stands up.
{
  const at = (e) => {
    dunes.lean = (e.clientX / innerWidth - 0.5) * 2;
    // A finger only counts while it is down; a cursor counts wherever it is.
    dunes.pointer(e.clientX / innerWidth, e.clientY / innerHeight, e.pointerType !== 'touch' || e.type !== 'pointerup');
  };
  addEventListener('pointermove', at, { passive: true });
  addEventListener('pointerdown', at, { passive: true });
  const off = (e) => { if (!e.pointerType || e.pointerType === 'touch') dunes.pointer(0, 0, false); };
  addEventListener('pointerup', off, { passive: true });
  addEventListener('pointercancel', off, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => dunes.pointer(0, 0, false), { passive: true });
}

// While the pack is sealed the pointer is a blade (src/blade.js).
const blade = new Blade($('#blade'), { reduced });

// Film grain over the whole page: one small tile of light and dark specks,
// shifted a few times a second (see #grain in styles.css).
{
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const im = g.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = Math.random(), a = Math.random();
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v < 0.42 ? 0 : 255;
    im.data[i + 3] = a * a * 235;
  }
  g.putImageData(im, 0, 0);
  const el = $('#grain');
  if (el) el.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

const stageEl = $('#stage');
const intro = $('#intro');
let stage = null;
let dressType = null;
let hubRing = null;                                // the overview's wreath (hubring.js), once there is a stage

// Spatial: a real immersive session where WebXR offers one (Apple Vision Pro,
// Quest), otherwise a flat look-around preview of the same scene.
const xr = { mode: null, session: null, last: 0 };

// The loader (index.html): up from the first paint until everything the visit will use has arrived and been made,
// so that nothing is fetched or built while someone is watching. Until then no view runs its clock and no key
// reaches one; the dunes alone move behind it.
const loader = window.__ld || { to() {}, done: () => Promise.resolve() };
let booting = true;
loader.to(0.16);
window.addEventListener('keydown', (e) => { if (booting) e.stopImmediatePropagation(); }, true);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Sound: on, from the first tap (src/sound.js). The views only say what is happening; it decides what that sounds like.
const sfx = new Sound();
// Its files come down beside everything else, from the start (muted, they are not fetched at all).
const sounds = sfx.kit && sfx.on ? sfx.kit.load() : Promise.resolve();
const counting = { onStep: (p) => sfx.step(p), onLand: () => sfx.land() };

const story = new Story($('#story'), {
  onClose: () => (state.spatial ? leaveSpace() : showHub()),
  onExplore: () => showHub(),
  onShare: (type, spec) => share(type, spec),
  onMood: (gain) => dunes.mood({ ...MOODS.story, gain: 0.3 + gain * 1.9 }),
  onParty: () => showParty(),
  onStory: () => showJourney(),
  onChapter: (c) => sfx.chapter(c),
  ...counting,
});

const party = new Party($('#party'), {
  onClose: () => showHub(), onRound: (i) => sfx.chapter({ i: i + 1, id: 'party' }), ...counting,
  // The show's own sounds: a tick for each of the last three seconds, a soft one when anyone locks in, and whether you called it.
  onTick: (s) => sfx.step(1 - s / 4), onLock: (j, you) => sfx.touch('lock', { level: you === false ? 0.55 : 1 }), onVerdict: (called) => sfx.verdict(called),
  // The slash that opens the row: the pack's own blade and its sound, and a wave out through the dunes.
  blade,
  onCut: (d) => { sfx.cut(0.1); if (!reduced) dunes.pulse(d.x0 / innerWidth, d.y0 / innerHeight, d.x1 / innerWidth, d.y1 / innerHeight); },
  onShare: (facts) => shareParty(facts),
});

// Story: the year as a ride down a paper line (src/journey.js, shot `rails`).
const journey = new Journey($('#journey'), {
  onClose: () => showHub(), onStop: (i) => sfx.chapter({ i, id: 'journey' }), ...counting,
  // A stop's page going over, and something on it answering a hand.
  onPage: () => sfx.ui('riffle'), onTouch: () => sfx.ui('tap'),
  // Getting out of the train at a stop, and back in.
  onOut: (out) => { sfx.ui(out ? 'open' : 'close'); if (out) firstOut(); },
  // (With a stop's piece: that stop, drawn from the stage. Without: the year's poster.)
  onReel: (o) => startReel(o), onParty: () => showParty(), onShare: (piece) => share(null, piece || null),
});
// Ride together: everyone in the party on the ride has a coach on a second line laid beside yours (src/duo.js),
// fetched the first time a party is on the ride.                                                          (duo)
let duo = null, duoP = null;
const needDuo = () => duoP || (duoP = import('./duo.js').then(({ Duo }) => {
  duo = new Duo(journey, { stage: () => stage, sfx, year: () => getYear(state.year), together, meet: (id) => !!court && court.meet(id) });
  return duo;
}).catch((err) => { duoP = null; console.warn('[slashed] no ride together:', err); return null; }));
// Out of the train, each stop's page is a court (src/court.js): hoops, soccer, mini golf or bowling, with everyone out
// there. Fetched the first time Story is open.                                                            (court)
let court = null, courtP = null;
const needCourt = () => courtP || (courtP = import('./court.js').then(({ Court }) => {
  court = new Court(journey, { stage: () => stage, sfx, year: () => getYear(state.year), together });
  return court;
}).catch((err) => { console.warn('[slashed] no games at the stops:', err); setTimeout(() => { courtP = null; }, 10000); return null; }));   // (tried again in ten seconds, not every frame)
// …and things to ride there (src/vehicles.js): a balloon, a plane, a buggy, a scooter, a skateboard.       (vehicles)
let garage = null, garageP = null;
const needGarage = () => garageP || (garageP = import('./vehicles.js').then(({ Garage }) => {
  garage = new Garage(journey, { stage: () => stage, sfx, together });
  return garage;
}).catch((err) => { console.warn('[slashed] nothing to ride:', err); setTimeout(() => { garageP = null; }, 10000); return null; }));   // (likewise)
// The first time anyone gets out of the train on this device: shown round, without words (src/tour.js): their own
// ball and a shot, the page on and back, the menu's Explore with everything there is to ride, and the way back aboard.
let touring = false;
function firstOut() {
  if (touring) return;
  try { if (localStorage.getItem('slashed.tour') === '1') return; } catch { return; }
  touring = true;
  import('./tour.js').then(({ tour }) => {
    const on = journey.out && tour({ J: journey, menu, court: () => court, reduced, done: () => { touring = false; } });
    if (!on) { touring = false; return; }
    // (Shown, so not told: the line about walking and running goes.)
    journey.root.classList.remove('hint'); journey.hintT = 0;
  }).catch(() => { touring = false; });
}
// Party and Story reach the rest of the year from the slash menu too.
party.cb.onReel = () => startReel();
party.cb.onStory = () => showJourney();

// After a phone's keyboard (the party chat, Ask, a name) the page is put back where it belongs, and the canvases take
// the size of the screen again (src/viewport.js): otherwise Safari can leave the bottom of the screen black.
keepViewport({ onSize: () => { if (stage) stage.resize(); blade.resize(); party.fx.size(); } });
// iOS draws a button's pressed look (:active) only where the page listens for touches: everywhere, then.
document.addEventListener('touchstart', () => {}, { passive: true });

// The one control on the reel, Story and the party: a slash in the top-right corner (src/menu.js).
const menu = new Menu($('#app'));
setDock((o) => menu.dock(o));                    // sheets open inside the menu's panel, as its pages
// Each world's menu begins with the party (together.js), while one is on. While the plane is up the menu is the
// flight's own (flight.menuModel(), once the flight has one) with the party at its head.
// Story's Explore row (journey.js `ways`: the train, its controls, on foot, the gondola) takes in everything there is
// to ride at a stop (vehicles.js, loaded when it is first wanted), each a small icon. A ride asked for from the train
// gets out first; whatever is being ridden is landed before the next way is taken.
const RIDE_TILES = [['balloon', 'Balloon', 'hot-air-balloon'], ['plane', 'Plane', 'airplane-tilt'], ['buggy', 'Buggy', 'jeep'], ['scooter', 'Scooter', 'scooter'], ['skate', 'Skate', 'skateboard']];
const withRide = (m) => {
  const W = m.ways;
  if (!W) return m;
  const R = journey.riding();                      // (what you are on, until it has landed)
  for (const w of W.items) { const fn = w.fn; w.fn = () => { if (garage && garage.ride) garage.want(fn); else fn(); }; }
  for (const [k, label, icon] of RIDE_TILES) W.items.push({
    id: k, label, name: `Ride the ${k === 'skate' ? 'skateboard' : k}`, glyph: ic(icon), on: !!R && R.kind === k, off: !m.afoot,
    fn: () => { journey.getOut(); needGarage().then((g) => { if (g && journey.out) g.want(k); }); },
  });
  if (R) W.now = `By ${R.kind === 'skate' ? 'skateboard' : R.kind}`;
  menu.waysKey = waysKey();
  return m;
};
/** What Explore shows, in a word: when it changes while the menu is open (the train draws up, a ride lands), the menu is drawn again in place. */
const waysKey = () => journey.waysKey() + (garage && garage.ride ? garage.ride.kind + garage.ride.phase : '');
const MENUS = {
  story: () => placed(together.wrap(withOwn(story.menuModel()))),
  journey: () => placed(together.wrap(withRide(journey.menuModel()))),
  party: () => placed(together.wrap(party.menuModel())),
  flight: () => placed(together.wrap(flightMenu())),
  aloft: () => placed(together.wrap(flight.aloft.menu())),     // aloft: the flight over the reel
  hub: () => placed(together.wrap(hubMenu())),
  intro: () => placed(together.wrap(introMenu())),   // the opening too: the slash is in the corner on every screen
};

// ---- where you are, and the way to everywhere else
//
// Every menu ends the same way: one row of the five places the year can be seen from (the one you are in is lit),
// and under it the sound switch and the way out of whatever you are in (Spatial, a party). There is no other set of names: a party's
// worlds are these same places (together.js WORLD), and in a party the owner's row takes everyone, the overview too
// ("Go together"; anyone else's row is "Go to", for themselves, and they follow the owner's next move: each place
// says how many of the party are there, and anyone can stay).
const PLACES = [
  { id: 'hub', label: 'Overview', glyph: ic('home') },
  ...['reel', 'ride', 'sky', 'table'].map((w) => ({ id: w, w, label: WORLD[w].label, glyph: WORLD[w].glyph })),
];
/** The place on screen: 'hub' | 'reel' | 'ride' | 'sky' | 'table' ('' on the opening). */
function placeNow() {
  if (state.spatial || (flight && flight.on)) return 'sky';
  return { hub: 'hub', story: 'reel', journey: 'ride', party: 'table' }[state.view] || '';
}
/**
 * To a place, from wherever this is. In a party the owner's move takes everyone (together.js: the line, the ring,
 * Stay); anyone else's is their own, until the owner's next.
 */
function goPlace(id) {
  const at = placeNow();
  if (id === at) return;
  // (In a party, a move of one's own still goes the party's way, into the party's sky and beside the others.)
  if (together.on) { if (together.host && together.company) together.together(id); else together.goPlace(id); return; }
  const aloft = flight && flight.aloft && flight.aloft.on;
  // Out of the flight over the reel and back into the reel it is over: the lens glides home, the chapter stays.
  if (id === 'reel' && aloft) { state.spaceFrom = 'story'; leaveSpace(); return; }
  if (id === 'hub') { if (state.spatial) leaveSpace(false, showHub); else showHub(); return; }
  if (id === 'sky') { enterSpace(); return; }
  if (state.spatial) { travel(id); return; }       // out of Spatial in its own dark, and into the next place
  if (id === 'reel') startReel(); else if (id === 'ride') showJourney(); else if (id === 'table') showParty();
}
const WAYS = new Set(['The reel', 'Story', 'Party', 'Spatial', 'Overview']);
/** A view's menu with the row of places at its foot, and under it the ways out (its own, then the party's). */
function placed(m) {
  if (!m) return m;
  const at = placeNow(), T = together.on && together.s ? together : null;
  const own = O.showing;                           // (their own year: the reel and the overview are all there is of it)
  // Spatial has its own way down to Story (the jump, and the glide to the train). It was a line of its own at the head
  // of the menu, beside a Story in the row of places that went there another way: two doors to one room. Now the row's
  // Story is that way down, and the line is gone. (In a party the trip is proposed to everyone, as from anywhere.)
  const jump = (m.actions || []).find((a) => a.label === 'Travel to Story');
  let actions = jump ? m.actions.filter((a) => a !== jump) : m.actions;
  if (jump && actions.length && !actions.some((a) => a.gold)) actions = [{ ...actions[0], gold: true }, ...actions.slice(1)];
  const items = PLACES.filter((p) => !own || p.id === 'hub' || p.id === 'reel' || (p.id === 'sky' && state.view !== 'hub')).map((p) => ({
    label: p.label, glyph: p.glyph, on: p.id === at, n: T && T.s.people.length > 1 ? T.count(p.w || '') : 0,   // (who is where, once there is more than you)
    // (the owner's row takes everyone, as its kicker says; anyone else's only them)
    fn: () => { if (p.id === 'ride' && jump && !together.on) jump.fn(); else goPlace(p.id); },
  }));
  const exits = (m.links || []).filter((l) => !WAYS.has(l.label)).map((l) => ({ ...l, out: /^Leave/.test(l.label) }));
  // Sound, on or off: the one switch there is, at the foot of every menu (M does the same from the keys). It is flipped
  // inside the tap itself (`sync`: a browser only lets sound start from one), and the menu stays.
  if (!sfx.mute) exits.unshift({ label: 'Sound', value: sfx.on ? 'On' : 'Off', sync: true, fn: () => sfx.toggle() });
  if (T) exits.push({ label: 'Leave the party', out: true, fn: () => together.leave() });
  const { links, ...rest } = m;
  void links;
  // A menu shows what is wanted first and keeps the rest one tap in (menu.js `more`, `list.fold`):
  // the invitation (together.js calls it Party, which is also a place in the row below: here it says what it does, and
  //   only at the party's own table is it a row of its own), a file of your own, a bot;
  // a list of more than a handful (the chapters, the stops) as one line naming where you are;
  // and nobody else on Wrapped is not a section saying so.
  const more = [...(m.more || [])];
  const keepers = [];
  for (const a of actions || []) {
    if (a.label === 'Party' && a.sync) { const inv = { ...a, label: 'Invite people', hint: 'Share a link' }; if (at === 'table') keepers.unshift({ ...inv, gold: true }); else more.push(inv); }
    else if (OWN_ROWS.has(a.label)) more.push(a);
    else keepers.push(a);
  }
  if (keepers.length && !keepers.some((a) => a.gold) && !(m.ways && m.ways.gold)) keepers[0] = { ...keepers[0], gold: true };
  let people = m.people;
  if (people && !(people.items || []).length) { if (people.add) more.push(people.add); people = null; }
  const list = m.list && m.list.items.length > 5 ? { ...m.list, fold: true } : m.list;
  // (Spatial's ways to look are a line of the same kind, "View  Auto", opened when asked for.)
  const chips = m.chips ? { ...m.chips, open: false } : m.chips;
  return { ...rest, ...(actions ? { actions: keepers } : {}), ...(list ? { list } : {}), ...(chips ? { chips } : {}), people, more, places: { kicker: T && T.company && T.host ? 'Go together' : 'Go to', items }, exits };
}
const OWN_ROWS = new Set(['Use your own data', 'Back to the demo', 'Forget my data', 'Use another file', 'Your data']);
/** The overview's menu: what its dock does, said as words, and (as everywhere) the people and the places. */
function hubMenu() {
  const own = O.showing;
  return {
    actions: [
      { label: 'Play the reel', gold: true, fn: () => startReel() },
      { label: 'Share your year', fn: () => shareFrom(hub.sharePiece ? hub.sharePiece() : null) },
      ...(own ? [] : [{ label: 'Ask about your year', stay: true, fn: () => askHere() }]),
    ],
  };
}
/** The opening's menu: past the pack, straight to the year. */
function introMenu() {
  return { actions: [{ label: 'Play the reel', gold: true, fn: () => startReel() }] };     // (the overview is in the row of places under it)
}
function flightMenu() {
  const F = flight && flight.ctl;
  if (F && typeof F.menuModel === 'function') return F.menuModel();
  return { actions: [], links: [{ label: 'Leave Spatial', fn: () => leaveSpace() }] };
}
// The camera (camera.js): beside the slash while the menu is open, wherever the stage is the whole screen. The view
// under it holds still (its menu's `pause`) for as long as it is open. Removable: this block, its import line in
// glass.js's ROUND, `.camx.on` in the frame loop's inputOn, and the `camera` lines in menu.js.
let cam = null;
menu.camera = {
  ok: () => !!stage && ['story', 'journey', 'party'].includes(state.view) && !state.spatial && !xr.session && !(flight && (flight.on || (flight.aloft && flight.aloft.on))),
  fn: () => import('./camera.js').then(({ CamMode }) => {
    if (!stage) return;
    if (!cam) {
      cam = new CamMode({
        stage, dunes, year: state.year, site: () => shareLink(), hold: (on) => { const m = MENUS[state.view] ? MENUS[state.view]() : null; if (m && m.pause) m.pause(on); },
        // Each photo or loop goes into the album on the overview, and to everyone in the party (src/album.js).
        onShot: (shot) => import('./album.js').then(({ album }) => album.keep(shot, together.on ? together : null)).catch((err) => console.warn('[slashed] the album could not keep that:', err)),
      });
    }
    cam.year = state.year;
    cam.open();
  }).catch((err) => console.warn('[slashed] the camera could not open:', err)),
};
// The name you go by heads the menu everywhere, and can be changed there.
menu.you = { get: myName, set: (v) => { setMyName(v); party.renamed(); together.renamed(); if (duo) duo.renamed(); }, max: NAME_MAX };
// A control pressed with a finger or the cursor does not keep a focus ring afterwards (the keys that move the reel on
// would light it up as if it had been reached by Tab): only keyboard focus shows.
document.addEventListener('click', (e) => {
  if (!e.detail) return;                                              // (Enter or Space on it: keyboard focus stays)
  const b = e.target.closest && e.target.closest('.tick, .slash-btn, .mn-cam');
  if (b) b.blur();
}, true);
// The menu lies over the screen and nothing under it moves: the picture stays exactly where it was, open or shut.
menu.onToggle = (open) => {
  sfx.ui(open ? 'open' : 'close');
  // In a party, the first time the menu opens: a name glows (a tap takes you to them); out of one, the first person
  // on Wrapped now glows (a tap brings them in). Once each, never said.
  if (open) requestAnimationFrame(() => requestAnimationFrame(() => {
    const m = document.querySelector('#app > .slash-menu');
    if (!m) return;
    // One step a time, in the order a newcomer needs them: who is here, going somewhere together, a game, bringing more.
    const steps = together.on
      ? [['.mn-pty .mn-pp:not(.you) .mn-pp-b:not([disabled])', 'party-goto'], ['.mn-pl .mn-go-b:not(.on)', 'party-places'],
         ['.mn-pty-acts .mn-pty-a:nth-child(n+4)', 'party-play'], ['.mn-pp-a', 'menu-bring']]
      : [['.mn-pp-a', 'menu-bring']];
    for (const [sel, key] of steps) { const el = m.querySelector(sel); if (el && coach(el, key)) break; }
  }));
};

// Ask about your year (src/ask.js): a question about the year on screen, answered from it. The view waits underneath.
const ask = new Ask($('#app'));
// What Ask may do in the app when it is asked to (ask.js `run`): go to a chapter, the other views, the camera.
const ASK_ACTS = {
  chapter: (id) => startReel({ at: id }),
  party: () => showParty(),
  story: () => showJourney(),
  share: () => share(),
  spatial: () => enterSpace(),
  overview: () => showHub(),
  angle: (name) => stage && stage.setAngle(name),
  // The people online now (presence.js), to name, to bring into a party, and to say something to in one.
  people: () => (presence ? presence.people : []),
  bring: (id) => together.bringPerson(id),
  say: (id, text) => { if (!together.on || !together.person(id)) return false; together.say(text); return true; },
};
// It opens inside the slash menu (menu.js `enter`): everything the menu held fades out, Ask takes its place, and Back
// brings the menu's own rows back. Where there is no slash menu to open into, it is a panel of its own, as it was.
const askHere = () => {
  if (O.showing) return;                           // (their own year is never put to the model: ownMode)
  const m = menu.provider ? null : MENUS[state.view] ? MENUS[state.view]() : null;
  ask.show({ Y: getYear(state.year), pause: m && m.pause ? m.pause : null, acts: ASK_ACTS, menu: menu.provider ? menu : null });
};
story.cb.onAsk = journey.cb.onAsk = party.cb.onAsk = askHere;
story.cb.onSpace = journey.cb.onSpace = party.cb.onSpace = () => enterSpace();   // "Spatial", beside Overview in every menu

// The sound switch is in the menu (`placed`, above). M mutes it and brings it back too.
window.addEventListener('keydown', (e) => {
  if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target.closest && e.target.closest('input, textarea, [contenteditable]'))) sfx.toggle();
});

// The controls have sounds of their own (src/touch.js makes them, on the spot). They are heard from here so that
// no view has to know (src/hands.js): any button, link, switch or slider answers a press with the sound of what
// it is (the slash in the corner has the menu's own breath instead), being joined or brought into a party is the two notes of an invitation (presence, below), and the
// party's final gets its flourish as the screen turns to it.
wireHands(sfx);
document.addEventListener('animationstart', (e) => { if (e.animationName === 'mn-new') sfx.ui('invite'); });
{
  const el = $('#party');
  let was = el.dataset.phase || '';
  new MutationObserver(() => {
    const now = el.dataset.phase || '';
    if (now !== was && now === 'awards' && state.view === 'party') sfx.ui('win');
    was = now;
  }).observe(el, { attributes: true, attributeFilter: ['data-phase'] });
}

const hub = new Hub($('#hub'), {
  onPlay: () => startReel(),
  onChapter: (id, el) => enterChapter(id, el),
  onType: (id) => startReel({ at: 'standing', type: id }),
  onShare: (what) => shareFrom(what),
  onParty: () => showParty(),
  onReplay: (id, el) => enterParty(id, el),
  onStory: () => showJourney(),
  onIntro: () => show('intro'),
  onSpace: () => enterSpace(),
  space: () => (xr.mode
    ? { title: 'View in space', sub: 'Step inside your year. Pinch to move through it.' }
    : { title: 'Spatial', sub: matchMedia('(pointer: coarse)').matches
      ? 'Move your phone to look around your year. Fully immersive on Apple Vision Pro.'
      : 'Look around your year in 360°. Fully immersive on Apple Vision Pro.' }),
  onYear: (y) => { if (O.showing) ownMode(false); setYear(y); hub.show(getYear(y)); },
  // Someone's own data, under the demo's years in the year menu (hub.js fill), and what each of those does.
  ownMenu: () => ownMenu(),
  onOwn: (id) => ownAct(id),
  // The page has drawn its hero (again): the wreath stands in it while the overview is what is showing.
  ring: (el) => { if (hubRing && state.view === 'hub') hubRing.show(el); },
  // The album: every photo and loop made with the camera, and in a party everyone's (src/album.js).
  friends: (el) => { if (met) met.mount(el, inkCss); },
  shots: (el) => { if (el) import('./album.js').then(({ album }) => album.mount(el, { inkCss })).catch((err) => console.warn('[slashed] no album:', err)); },
});
// The overview's own ask (src/lens.js): the dock's name opens it, and the page reshapes round each answer. A quiz or a
// line to someone goes to the Ask panel, which has the means for those. Removable: this line, its import and
// `lens.leave()` in show(); the dock's name then plays the reel again.
const lens = new Lens(hub, { acts: ASK_ACTS, panel: (q) => { if (O.showing) return; askHere(); ask.send(q); } });
const lensAsk = hub.cb.onAsk;                      // (the dock's ask: off while someone's own year is showing)

// ---- someone's own data
//
// Brought with "Use your own data" (the reel's slash menu, the overview's year menu), from a link the Wrapped MCP
// server made (#src=… once, from this machine; #mine=… carries it in the link), or kept on this device because they
// asked. Each becomes a Wrapped summary (own.js), and the summary becomes the year the reel plays.

/** Their year on screen (`on`), or the demo's with theirs still to hand. */
function ownMode(on) {
  O.showing = !!on && !!O.Y;
  const own = O.showing;
  document.body.classList.toggle('own-on', own);
  setMoney(own ? O.sign : '$');
  // What would carry it off this device is not offered while it is on screen.
  story.cb.onAsk = own ? null : askHere;
  story.cb.onParty = own ? null : () => showParty();
  story.cb.onStory = own ? null : () => showJourney();
  hub.cb.onAsk = own ? null : lensAsk;
  const dockMain = hub.dockBar && hub.dockBar.querySelector('.dock-main');
  if (dockMain) dockMain.setAttribute('aria-label', own ? 'Play the Highlight Reel' : 'Ask about your year');
  if (own) {
    ask.hide();
    if (lens.on) lens.close();
    if (together.on) together.leave(true);
  }
  together.off = own;                              // no Party row in any menu, and no room opens or is joined
  if (presence) presence.hide(own);                // …and this page is not among the people online now
  if (met) met.hide(own);                          // …nor answers a friend's page asking where it is
  introLine();
}

/** The pack's line: "Ana, this was your 2025." (or without a name), for whichever year is on screen. */
function introLine() {
  const Y = cur(), first = O.showing ? Y.first : account.first;
  const p = $('#intro .intro-line');
  if (p) p.innerHTML = first ? `<span id="intro-name">${esc(first)}</span>, this was your <em id="intro-year">${Y.year}</em>.` : `This was your <em id="intro-year">${Y.year}</em>.`;
}

/** A summary in hand: their year is made from it and goes on screen. `keep`: on this device, because they asked. */
async function useOwn(S, { keep = null, go = true } = {}) {
  const own = await ownMod();
  await own.loadRules();
  const Y = own.yearOf(S);
  O.S = S; O.Y = Y; O.sign = own.moneyOf(S.currency);
  if (keep === true) own.keep(S);
  else if (keep === false) own.forget();
  if (!go) return;                                 // (to hand in the menus, not on screen)
  ownMode(true);
  if (state.view === 'hub') hub.show(Y);
  else if (state.view === 'intro') { if (stage) stage.go('pack', { year: Y.year }); }
  else startReel();
}

/** Back to the demo, with their data still here (the menus offer it again). */
function leaveOwn() {
  if (!O.showing) return;
  ownMode(false);
  if (state.view === 'hub') hub.show(getYear(state.year));
}

/** Gone: from the page, and from this device if it was kept there. */
async function forgetOwn() {
  const wasOn = O.showing;
  O.S = O.Y = null;
  ownMode(false);
  try { (await ownMod()).forget(); } catch (_) { try { localStorage.removeItem('slashed.own.v1'); } catch (__) { /* nothing kept */ } }
  if (state.view === 'hub' || (wasOn && state.view === 'story')) showHub();
  if (story.Y && story.Y.own && !story.active) story.Y = null;   // (the reel's hold on it goes too)
}

let ownSheet = null;
/** The sheet where they bring a file (ownsheet.js), fetched the first time it is asked for. */
function openOwn(note = '') {
  if (ownSheet) return;
  ownSheet = import('./ownsheet.js').then(({ openOwnSheet }) => {
    let keepOn = false;
    try { keepOn = !!localStorage.getItem('slashed.own.v1'); } catch (_) { /* storage is off */ }
    openOwnSheet({
      keepOn, note,
      onMake: (S, { keep }) => { useOwn(S, { keep }).then(() => { if (state.view !== 'story') startReel(); }).catch((err) => console.warn('[slashed] could not play that file:', err)); },
    });
  }).catch((err) => console.warn('[slashed] the upload sheet did not load:', err)).finally(() => { ownSheet = null; });
}

/** The rows the reel's slash menu adds for it: bring a file, or (with one brought) back to the demo, or forget it. */
function withOwn(m) {
  const rows = !O.Y
    ? [{ label: 'Use your own data', hint: 'Upload a CSV', stay: true, fn: () => openOwn() }]
    : O.showing
      ? [{ label: 'Back to the demo', fn: () => { leaveOwn(); startReel(); } }, { label: 'Forget my data', hint: 'Gone from this device', fn: () => forgetOwn() }, { label: 'Use another file', stay: true, fn: () => openOwn() }]
      : [{ label: 'Your data', hint: `${O.Y.year}, on this device`, fn: () => { ownMode(true); startReel(); } }, { label: 'Forget my data', hint: 'Gone from this device', fn: () => forgetOwn() }];
  return { ...m, actions: [...(m.actions || []), ...rows] };
}

/** The same in the overview's year menu (hub.js fill): `{ id, label, on, sep }`. */
function ownMenu() {
  if (!O.Y) return [{ id: 'open', label: 'Use your own data', sep: true }];
  if (O.showing) return [{ id: 'mine', label: `${O.Y.year}, your data`, on: true }, { id: 'open', label: 'Use another file', sep: true }, { id: 'demo', label: 'Back to the demo' }, { id: 'forget', label: 'Forget my data' }];
  return [{ id: 'mine', label: `${O.Y.year}, your data`, sep: true }, { id: 'forget', label: 'Forget my data' }];
}
function ownAct(id) {
  if (id === 'open') openOwn();
  else if (id === 'mine') { if (!O.showing) { ownMode(true); hub.show(O.Y); } }
  else if (id === 'demo') leaveOwn();
  else if (id === 'forget') forgetOwn();
}

function setYear(y) {
  state.year = y;
  $('#intro-year').textContent = y;
  const url = new URL(location.href);
  url.searchParams.set('year', y);
  history.replaceState(history.state, '', url);
}

function show(view) {
  // Spatial is a mode of its own, over the reel: anywhere else (the party's table above all) the plane is gone at
  // once and the lens is the place's own again, so nothing there follows the plane and every tap lands.
  if (view !== 'story' && flight && flight.aloft && (flight.aloft.on || flight.aloft.attached)) {
    flight.aloft.drop();
    state.spatial = false;
    document.body.classList.remove('aloft');
  }
  // Out of the overview the stage goes back where it lives (it stood in the hero, hubring.js), and starts from black.
  if (hubRing && view !== 'hub') hubRing.hide();
  if (stage && state.view === 'hub' && view !== 'hub') stage.dark();
  const from = state.view;
  state.view = view;
  document.body.dataset.view = view;
  menu.use(MENUS[view] || null);
  ask.hide();
  if (view !== 'hub') lens.leave();
  for (const v of ['intro', 'story', 'hub', 'party', 'journey']) {
    const el = $('#' + v), on = v === view;
    el.classList.toggle('on', on);
    // A view that has faded out rests: the endless lights on it stop where they are until it is back (.view.rest in
    // styles.css and journey.css). They were being styled on every frame behind whichever view was showing.
    clearTimeout(el._rest);
    if (on) el.classList.remove('rest');
    else if (!el.classList.contains('rest')) el._rest = setTimeout(() => el.classList.add('rest'), 700);
  }
  dunes.mood(MOODS[view]);
  sfx.scene(view);
  // Going somewhere is heard: into the party or the ride, and back out to the overview. (The reel says its own first chapter.)
  if (from && from !== view) { if (view === 'hub') sfx.touch('leave'); else if (view === 'party' || view === 'journey') sfx.touch('enter'); }
  stageEl.classList.toggle('on', !!stage && view !== 'hub');
  if (view !== 'story') story.close();
  if (view !== 'party') party.close();
  if (view !== 'journey') { if (duo) duo.close(); journey.close(); }
  if (view === 'intro') {
    intro.classList.remove('cut', 'named');
    if (stage) stage.go('pack', { year: cur().year });
  }
  blade.arm(view === 'intro' && !!stage);
  if (hubRing && view === 'hub') hubRing.show($('#hub .ring-art'));
}

function startReel(opts = {}) {
  show('story');
  story.open(cur(), { type: state.type, ...opts });
  // The very first reel on this device: before it begins, a look at the slash in the corner (src/menuintro.js).
  let inParty = false;
  try { inParty = !!together.on; } catch { /* (before the party is set up) */ }
  if (!opts.at && !inParty && !state.spatial) {
    story.waiting = true;
    const look = () => {
      if (state.view !== 'story') { story.waiting = false; return; }
      const shown = menuIntro(() => document.querySelector('#app > .slash-menu.on .slash-btn'), () => { story.waiting = false; }, { reduced });
      if (!shown) story.waiting = false;
    };
    // A link straight to the reel opens it under the loader: the look waits until the page is up, or nobody sees it.
    if (booting) lifted().then(look); else look();
  }
}

/** Once the loader has lifted off the page (its own half-minute fallback included). */
function lifted() {
  return new Promise((ok) => {
    const t = setInterval(() => { if (!document.body.classList.contains('loading')) { clearInterval(t); ok(); } }, 100);
  });
}

// Party and Story are the demo's: shared with other people (and Story's own stops drafted by the model on the
// server), they are never given someone's own year. Asked for while it is on screen (an invitation answered), the
// demo comes back first; their data stays to hand in the menus.
function showParty(opts = {}) {
  if (O.showing) ownMode(false);
  show('party');
  party.open(getYear(state.year), opts);
}

// From the overview, Story is an arrival: the page falls away into the dark, and out of it the mountain
// comes up with the lens coming down onto it (rails.js, `arrive`). From anywhere else it simply opens.
let leavingT = 0;
function showJourney() {
  const open = () => { show('journey'); openRide(); };
  clearTimeout(leavingT);
  if (state.view === 'hub' && !reduced) { hub.recede(); leavingT = setTimeout(open, 460); } else open();
}

/** Story opens. In a party the ride is the year's stops and nothing else, the same line on every screen: the `duo`
 *  class says so before the line is laid (journey.js `solo`), so a visitor's own stops never come and go.  (duo) */
function openRide(o = {}) {
  if (O.showing) ownMode(false);
  journey.root.classList.toggle('duo', together.on);
  sizeHill();                                      // (the base, unless the test panel is on: see `hill`)
  journey.open(getYear(state.year), { arrive: true, type: state.type, ...o });
}

// From the overview into one chapter: its card lifts off the page and the reel opens behind it (hub.launch).
function enterChapter(id, el) {
  if (reduced || !el || state.view !== 'hub') { startReel({ at: id }); return; }
  hub.launch(el, () => startReel({ at: id }));
}

// From the overview into a game that was played: its card lifts off the page the same way, onto that game's final.
function enterParty(id, el) {
  const go = () => showParty({ watch: id, final: true });
  if (reduced || !el || state.view !== 'hub') go(); else hub.launch(el, go);
}

function showHub() {
  hub.show(cur());
  show('hub');
}

/**
 * The overview's share: what is in front of them (hub.js sharePiece). The chapter in the middle of the chapters'
 * shelf as that chapter's own piece (the type chapter as the type's), the game in the middle of the parties' as that
 * game's, the type in the middle of the types' as that type's card turning; anywhere else, the year.
 */
function shareFrom(what) {
  const Y = cur();
  if (what && what.kind === 'party') {
    const g = savedGames().find((x) => x.id === what.id);
    if (g) return shareParty(partyFacts(g, Y.year));
  }
  if (what && what.kind === 'chapter') {
    if (what.id === 'standing') return share(Y.type, typePiece(Y, Y.type));
    const c = chapters(Y).find((x) => x.id === what.id);
    let spec = null;
    try { spec = c ? story.shareOf(c, Y) : null; } catch (_) { spec = null; }
    if (spec) return share(null, spec);
  }
  if (what && what.kind === 'type') return share(what.id, typePiece(Y, what.id));
  return share();
}

/** The overview lends its stage to the sheet, and takes it back once, whichever way the sheet lets it go. */
function lendHub() {
  if (!(stage && hubRing && state.view === 'hub')) return null;
  hubRing.hold();
  let lent = true;
  return () => { if (lent) { lent = false; hubRing.again(); } };
}

/** A finished game as a picture: each player's card, with their type cut in, leaning back far enough to catch the lamp and read as silver. */
function shareParty(facts) {
  const back = lendHub();
  return openShare({
    Y: getYear(state.year), party: facts,
    card: stage && dressType ? (w, h, t) => stage.snapshot(w, h, { rx: -0.5, ry: 0.2, rz: 0, scale: 1.22, dress: dressType(stage, t) }) : null,
    onClose: back ? () => setTimeout(back, 0) : null,
  });
}

function share(type = null, spec = null) {
  const Y = cur();                                 // (someone's own year: the poster is its type and nothing named, chapters.js posterFacts)
  const ride = state.view === 'journey';
  sfx.duck(true);                                  // the sheet's loop has a score of its own
  story.frozen = true;                             // the reel waits under the sheet
  if (ride) journey.lend(true);                    // …and so does the ride
  // The year itself is shared as the card in its wreath, drawn by the stage (ringloop.js): the overview's wreath
  // lends it on, and every view takes it back when the sheet is done with it. A piece from the overview (a chapter,
  // a type) borrows it the same way.
  const ringOn = !spec && !!stage;
  const back = stage && (spec || ringOn) ? lendHub() : null;
  return openShare({
    Y, type: type || state.type,
    onClose: () => {
      sfx.duck(false); story.frozen = false;
      if (ride && !(stage && (spec || ringOn))) journey.lend(false, false);
      if (back) setTimeout(back, 0);               // (closed before the piece had borrowed the stage: give it back all the same)
    },
    // From a chapter of the reel: that chapter, drawn from the stage itself, which then plays it again. From a stop
    // of Story: that stop, the same way, and the ride picks up where it was. From the overview: the shelf it was on.
    chapter: spec && stage ? { spec, stage, onRelease: () => (ride ? journey.lend(false) : back ? back() : story.replay()) } : null,
    // The poster's card has the type cut into it, shown nearly face-on so the word reads.
    card: stage && dressType ? (w, h, t) => stage.snapshot(w, h, { rx: -0.3, ry: 0.42, rz: 0.08, scale: 1.2, dress: dressType(stage, t || Y.type) }) : null,
    // The ten-second video borrows the stage's card. Without a stage there is no video to offer.
    loop: stage && dressType ? { stage, dress: (t) => dressType(stage, t || Y.type) } : null,
    ring: ringOn ? {
      stage, dress: dressType ? (t) => dressType(stage, t || Y.type) : null,
      onRelease: () => (ride ? journey.lend(false) : back ? back() : story.replay()),
    } : null,
  });
}

// ---- spatial
async function detectXR() {
  if (!navigator.xr || !navigator.xr.isSessionSupported) return;
  // Prefer fully immersive: the sky dome is the environment. Fall back to
  // passthrough where that is all a device offers.
  for (const mode of ['immersive-vr', 'immersive-ar']) {
    try {
      if (await navigator.xr.isSessionSupported(mode)) {
        xr.mode = mode;
        document.body.classList.add('can-xr');
        hub.refresh();
        return;
      }
    } catch (_) { /* treated as unsupported */ }
  }
}

// iPhone asks before a page may read how the phone is held, and only from inside a tap: so this is asked first
// thing, still inside the tap, and the preview starts following the phone once the answer is yes.
function askMotion() {
  const D = window.DeviceOrientationEvent;
  if (!D || !matchMedia('(pointer: coarse)').matches) return Promise.resolve(false);
  if (typeof D.requestPermission !== 'function') return Promise.resolve(true);
  try { return D.requestPermission().then((s) => s === 'granted', () => false); } catch (_) { return Promise.resolve(false); }
}

// Going into Spatial and coming out are one breath of dark each way: the page dims to black, the room is swapped
// behind it (the stage's scale, lens and sky, the dunes, the chrome), and the new one comes up. The reel stays on the
// chapter it was on, and leaving goes back to wherever Spatial was entered from (the reel, or the overview).
const veil = document.createElement('div');
veil.className = 'veil';
document.body.appendChild(veil);
const frames = (n = 2) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const dim = (on) => new Promise((r) => {
  const was = veil.classList.contains('on');
  veil.classList.toggle('on', on);
  // (Already dark, as when one move hands over to the next inside the same breath: no second wait.)
  setTimeout(r, on && !was && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 480 : 0);
});
let swapping = false;
let flight = null;                                   // flight (fly.js)

function enterSpace() {
  if (!stage || state.spatial || swapping) return;
  state.spaceFrom = state.view === 'story' ? 'story' : 'hub';
  if (!xr.mode) {
    if (flight && flight.aloft) { enterPreview(); return; }   // aloft: the plane takes the lens over the reel
    const motion = askMotion(); enterPreview().then(() => motion.then((ok) => ok && state.spatial && stage.followMotion(true))); return;
  }
  // Must be called directly from the tap: no awaits before requestSession.
  navigator.xr.requestSession(xr.mode, { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] })
    .then(async (session) => {
      xr.session = session;
      xr.last = 0;
      if (hubRing) hubRing.hide();
      await stage.enterSpatial(session, { passthrough: xr.mode === 'immersive-ar' });
      state.spatial = true;
      document.body.classList.add('spatial', 'in-xr');
      // A pinch (or controller trigger) moves to the next chapter.
      session.addEventListener('select', () => (story.i >= story.count - 1 ? story.go(0) : story.next()));
      session.addEventListener('end', () => leaveSpace(true), { once: true });
      stage.renderer.setAnimationLoop(xrFrame);
      if (state.spaceFrom === 'story' && state.view === 'story') story.replay(); else startReel();
    })
    .catch((err) => {
      console.warn('[slashed] immersive session unavailable — using the preview instead.', err);
      enterPreview();
    });
}

// Spatial on a flat screen is the reel flown over: the reel plays on, words and all, and the lens glides out of its
// frame into the plane's as the plane goes out round the set (aloft.js, through fly.js). Nothing goes dark from the
// reel; from anywhere else the reel comes up first, in the page's dark. (A headset keeps its seat; and should the
// flight not come up, it is the reel from Spatial's seat, as it was.)
async function enterPreview() {
  if (flight && flight.aloft) {                    // aloft
    swapping = true;
    const inReel = state.view === 'story' && story.active && story.i >= 0;
    let up = false;
    try {
      if (!inReel) { await dim(true); if (hubRing) hubRing.hide(); startReel(); await frames(3); }
      state.spatial = true;
      document.body.classList.add('aloft');
      const flying = flight.aloft.enter();
      if (!inReel) dim(false);
      await flying;
      up = true;
    } catch (err) {
      console.warn('[slashed] could not fly over the reel:', err);
      state.spatial = false;
      document.body.classList.remove('aloft');
      dim(false);
    }
    swapping = false;
    return;                                        // (up, or it could not come up: either way, never the mountain sky)
  }
  swapping = true;
  await dim(true);
  if (hubRing) hubRing.hide();                     // the stage stood in the overview's hero: back to the window first
  await stage.enterSpatial(null);
  state.spatial = true;
  document.body.classList.add('spatial');
  if (state.spaceFrom === 'story' && state.view === 'story') story.replay(); else startReel();
  await frames(3);
  swapping = false;
  dim(false);
}

async function leaveSpace(ended = false, to = null) {   // flight: `to`, where a portal out of the sky leads instead
  if (!state.spatial || swapping) return;
  if (flight && flight.aloft && flight.aloft.on) {    // aloft: the lens glides back into the reel's frame
    swapping = true;
    state.spatial = false;
    // (Wherever it was opened from, it is over the reel now: out of it is the reel, from where the lens is, in place.
    // Only a way to somewhere else goes through the dark.)
    state.spaceFrom = 'story';
    if (to) {
      await dim(true);
      flight.aloft.drop();
      document.body.classList.remove('aloft');
      if (to) to(); else showHub();
      await frames(3);
      swapping = false;
      dim(false);
      return;
    }
    await flight.aloft.leave();
    document.body.classList.remove('aloft');
    swapping = false;
    return;
  }
  swapping = true;
  state.spatial = false;
  const session = xr.session;
  xr.session = null;
  if (session) {
    stage.renderer.setAnimationLoop(null);
    if (!ended) session.end().catch(() => {});
  }
  await dim(true);
  if (flight) flight.land(true);                     // flight: down first, while the stage is still Spatial's
  stage.exitSpatial();
  document.body.classList.remove('spatial', 'in-xr');
  if (to) to();                                      // flight: through a portal (fly.js)
  else if (state.spaceFrom === 'story' && state.view === 'story') story.replay(); else showHub();
  await frames(3);
  swapping = false;
  dim(false);
}

// ---- the party's worlds (together.js): where this device is, and going to another as one breath of dark
/** The world on screen: the table, the ride, the sky, the reel; '' anywhere else (the overview, a game being watched). */
function where() {
  if (flight && flight.on) return 'sky';
  if (state.view === 'party') return party.replay ? '' : 'table';
  if (state.view === 'journey') return 'ride';
  if (state.view === 'story') return 'reel';
  return '';
}
let travelling = false;
let stageUp = null;
const stageReady = new Promise((r) => { stageUp = r; });
/**
 * To world `w`: the page dims, the world it was in lets go behind the dark, the next one is made and the dark lifts
 * (quick out, slower in). Into the sky it is the same one breath: Spatial and take-off happen inside it.
 */
async function travel(w, opts = {}) {
  if (travelling || !WORLDS.includes(w)) return;
  travelling = true;
  try {
    if (w === 'sky') await stageReady;
    if (where() === w || swapping) return;
    const Y = getYear(state.year);
    // (`ch`, `stop`: back to the chapter or the stop this device was at, on leaving a party: together.js `goBack`)
    const open = () => {
      if (w === 'table') showParty();
      else if (w === 'ride') { show('journey'); openRide(flight && flight.on ? { from: 'sky' } : {}); if (opts.stop > 0) journey.go(opts.stop); }
      else if (w === 'reel') startReel(opts.ch ? { at: opts.ch } : {});
    };
    // Out of Spatial (and the plane down) in its own dark, into the next world.
    if (state.spatial && w !== 'sky') { await leaveSpace(false, open); return; }
    if (w === 'sky') {
      // Spatial is the flight over the reel (aloft). The empty mountain sky it used to take off into is not a place
      // anyone is sent any more: there was nothing in it but the plane and the rings.
      // (The party still counts whoever is over the reel as at the reel: together.js keeps the reel in step for them.)
      if (!stage || !flight || xr.session || state.spatial) return;
      if (state.view !== 'story') state.spaceFrom = 'hub';
      await enterPreview();
      return;
    }
    await dim(true);
    open();
    await frames(3);
    dim(false);
  } finally {
    travelling = false;
  }
}
/** Where this device is, to come back to on leaving a party: the place, and the chapter or the stop in it. */
function spotNow() {
  const place = placeNow();
  return { place, ch: place === 'reel' && story.chapter ? story.chapter.id : null, stop: place === 'ride' && Number.isFinite(journey.at) ? journey.at : -1 };
}
/**
 * To a place as a move of this device's own, never proposed to anyone (together.js: following the party's owner, or
 * back to where it was on leaving): the overview, or a world through travel's one breath of dark. Already there: on to
 * the chapter or the stop (`ch`, `stop`).
 */
async function followTo(id, o = {}) {
  if (!id) return;
  // (A move already under way, a world opening or Spatial changing over: wait for it, so following the owner is never
  // dropped by arriving mid-change and left behind for good.)
  for (const t0 = performance.now(); (travelling || swapping) && performance.now() - t0 < 8000;) await new Promise((r) => setTimeout(r, 80));
  if (id === placeNow()) {
    if (id === 'reel' && o.ch) { const i = story.list.findIndex((c) => c.id === o.ch); if (i >= 0 && i !== story.i) story.go(i); }
    else if (id === 'ride' && o.stop >= 0 && o.stop !== journey.at) journey.go(o.stop);
    return;
  }
  const aloft = flight && flight.aloft && flight.aloft.on;
  if (id === 'reel' && aloft) { state.spaceFrom = 'story'; await leaveSpace(); if (o.ch) followTo('reel', o); return; }
  if (id === 'hub') { if (state.spatial) await leaveSpace(false, showHub); else showHub(); return; }
  await travel(id, o);
}
const together = new Together({
  year: () => getYear(state.year), where, travel, menu, story, sfx,
  // The party's owner leads (together.js): where this device is, and going after the owner (or back) as its own move.
  place: placeNow, spot: spotNow, follow: followTo,
  // To the overview, where the person you joined is (together.js, on arriving in a party).
  home: () => { if (state.spatial) leaveSpace(false, showHub); else if (state.view !== 'hub') showHub(); },
  // The wordless walk-through (src/coach.js): what to tap next glows once.
  coach: (what) => { if (what === 'slash') coach(document.querySelector('#app > .slash-menu.on .slash-btn'), 'party-slash'); },
  at: (w) => (w === 'ride' ? (Number.isFinite(journey.at) ? journey.at : -1) : w === 'reel' ? story.i : -1),
  flight: () => flight, stage: () => stage,
  // The leader's controls (together.js): everyone watching the reel into Spatial over it, or out of it, in place.
  spatial: (on) => { if (on) { if (!state.spatial) enterSpace(); } else if (state.spatial) leaveSpace(); },
  // Into a party (started or joined): out of Spatial, the lens home and the plane flying off. Flying is chosen again.
  began: () => { if (state.spatial && !xr.session) leaveSpace(); },
  spatialOn: () => !!state.spatial,
  // A world's party code, fetched when a party is in it.
  need: (w) => {
    if (w === 'ride') { if (!duo) needDuo(); return; }
    if (w === 'sky') {
      const F = flight && flight.on && flight.ctl;
      if (!F || F.partyBusy) return;
      const P = F.hud.party;
      if (!P) F.party(); else if (!P.on) P.open(null);
    }
  },
});
party.together(together);
// Photos and loops from the others in the party arrive in pieces on the reel's channel, into the album (src/album.js).
together.listen('reel', (m, from) => { if (m && m.t === 'sh') import('./album.js').then(({ album }) => album.heard(m, from, together)).catch(() => {}); });
// The party's own page (groups, friends, invite, leave, who you see) and everyone's pointer on shared screens.
new Crew(together, menu);
new Cursors(together);

// Who else has Wrapped open right now (presence.js): they are listed in every slash menu, each with Join (go into
// their party) and Bring (their page comes into yours). For trying parties out: it asks nobody first. Removable: this
// statement, its import, the `let presence` at the head of this file and the line in ownMode.
presence = new Presence({
  me: () => ({ name: myName(), at: placeNow(), room: together.on && together.s ? together.s.name : '', n: together.on && together.s ? together.s.people.length : 0 }),
  bring: (o) => { sfx.ui('invite'); together.brought({ ...o, w: o.w === 'hub' ? '' : o.w }); },
  open: (o) => { sfx.ui('invite'); together.hostFor(o); },
}, myId());
together.presence = presence;
// Friends: whoever has been a person in a party with you, kept on this device, each a tap from going to them.
met = new Met({
  seed: () => seedOfId(myId()), id: () => myId(),
  me: () => ({ name: myName(), at: placeNow(), room: together.on && together.s ? together.s.name : '', n: together.on && together.s ? together.s.people.length : 0 }),
  open: (o) => { sfx.ui('invite'); together.hostFor(o); },
  join: (room, o) => together.join(room, o),
  line: (text) => together.line(text),
});
together.met = met;
if (together.off) met.hide(true);
met.mount(document.querySelector('#hub [data-friends]'), inkCss);   // (the overview was drawn before there were friends to show)
// (`?debug=1`: the parts that need no 3D stage are there to poke at at once; the rest join them once the stage is up)
if (params.has('debug')) window.slashed = { together, party, menu, hub, state, met };
met.on(() => { if (menu.open && !menu.pane) menu.refresh(); });
presence.on(() => { met.saw(presence.people); if (menu.open) menu.refresh(); party.peopleChanged(); });
setInterval(() => { presence.tell(); met.note(together.on && together.s ? together.s.people : null); }, 1500);

// While a headset is presenting, it drives the frame loop instead of the window.
function xrFrame(time) {
  const dt = xr.last ? Math.min(0.05, (time - xr.last) / 1000) : 0.016;
  xr.last = time;
  stage.update(dt);
  story.tick(dt);
}

// ---- intro: the pack
$('#intro-name').textContent = account.first;
setYear(state.year);
// The opening is on screen before any view is asked for (`show`), so its slash is put in the corner here.
if (state.view === 'intro') { document.body.dataset.view = 'intro'; menu.use(MENUS.intro); }
{
  // The slash itself is read by the stage (it watches the pointer). Here we
  // only tell a tap from a stroke, and keep the keyboard working.
  let down = null;
  intro.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  intro.addEventListener('pointerup', (e) => {
    if (!down) return;
    const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && performance.now() - down.t < 450;
    down = null;
    if (!tap) return;
    if (!stage) startReel();                       // no 3D: a tap is all there is
    else stage.tapAt(e.clientX, e.clientY);
  });
  intro.addEventListener('click', (e) => { if (e.target.closest('[data-act="skip"]')) showHub(); });
  window.addEventListener('keydown', (e) => {
    if (state.view !== 'intro' || e.target.closest('button')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (stage && stage.shotName === 'pack') stage.shot.auto(stage); else startReel();
    }
  });
}

// ---- 3D stage
// The pack's print is drawn to a canvas, so the stage waits for the fonts (briefly). Then, behind the loader: the
// card's maps (most of what the visit downloads), and every shot the visit can show, each made once in the dark
// (scene.js `warm`: its set built, its programs compiled, its pictures sent to the GPU), so that none of them has
// anything left to make when it first comes up.
Promise.all([import('./scene.js'), import('./types.js'), import('./hubring.js'), fontsReady()])
  .then(async ([{ CardScene }, types, { HubRing }]) => {
    loader.to(0.24);
    // ?fx=0 turns the cinematic pass off (useful for comparing, or on slow devices).
    const S = new CardScene(stageEl, { reduced, fx: params.get('fx') !== '0' });
    let got = 0;
    S.maps.forEach((m) => m.then(() => loader.to(0.24 + 0.2 * (++got / S.maps.length))));
    await Promise.race([Promise.all(S.maps), wait(20000)]);
    // Every label of the visit is printed in the pass below, the pack's title first. On a connection slow enough that
    // the fonts outlasted `fontsReady`, they get a few seconds more behind the loader before anything is printed in
    // the system's serif instead. (With the fonts in, as on nearly every visit, this waits for nothing.)
    await Promise.race([fontsIn(), wait(4000)]);
    const Y = getYear(state.year);
    await S.warm([
      ['pack', { year: state.year }],
      ...story.shots(Y, state.type),
      ['podium', { count: 6 }],
      ['wreath', {}],
      // The overview's shelves (and the games played, if there are any): their labels are printed now, not when one
      // first comes into sight.
      // (Dealt round as hubring.js deals them, `loop`, so the sheet printed now is the very one they ask for.)
      ...Object.values(shelfData(Y, savedGames())).map((d) => ['cases', { year: Y.year, items: d.items, at: 0, frame: {}, loop: true }]),
      ['rails', { stops: rideOf(Y), at: 0, type: state.type || Y.type }],
    ], (k) => loader.to(0.44 + 0.5 * k));
    stage = S;
    dressType = types.dressType;
    stageUp(S);
    // The stage speaks in its own units (-1 … 1, up is up); the page is in pixels from the top left.
    const px = (x) => (x * 0.5 + 0.5) * innerWidth, py = (y) => (0.5 - y * 0.5) * innerHeight;
    stage.on('slashed', (d) => {
      intro.classList.add('cut');
      if (d) {
        const r = d.rect;
        blade.cut(px(d.x0), py(d.y0), px(d.x1), py(d.y1), px((r.x0 + r.x1) / 2), py((r.y0 + r.y1) / 2),
          Math.hypot(px(r.x1) - px(r.x0), py(r.y1) - py(r.y0)) * 0.5 + Math.min(innerWidth, innerHeight) * 0.2, d.hold);
        if (!reduced) dunes.pulse(d.x0 * 0.5 + 0.5, 0.5 - d.y0 * 0.5, d.x1 * 0.5 + 0.5, 0.5 - d.y1 * 0.5);
      }
      sfx.cut(d ? d.hold : 0.11);
      blade.arm(false);
    });
    stage.on('hint', (d) => blade.hint(px(d.x0), py(d.y0), px(d.x1), py(d.y1)));
    stage.on('named', () => { intro.classList.add('named'); sfx.named(); });
    stage.on('opened', () => { if (state.view === 'intro') startReel(); });
    story.attach(stage);
    party.attach(stage);
    journey.attach(stage);
    // flight: the Fly button in Spatial, and "Fly the plane" among the seats in the reel's menu.
    // Its portals lead to Story (the train comes in, the lens coming down onto the line) and back to the overview.
    flight = wireFlight({ stage, story, dim, frames, sfx, year: () => state.year, type: () => state.type || cur().type, go: {
      journey: (o = {}) => leaveSpace(false, () => {
        show('journey');
        openRide(o);
      }),
      hub: () => leaveSpace(false, showHub),
      leave: () => leaveSpace(),
      space: () => enterSpace(),                     // aloft: the reel's small plane
    },
    // aloft: the dunes behind the reel follow the flight's lens (the horizon where its tilt puts it, the light leaning
    // the way it has turned), and go back to the reel's own after.
    mood: (o) => {
      if (o) { dunes.mood({ horizon: Math.min(0.97, Math.max(0.35, MOODS.story.horizon + o.lift)) }); dunes.lean = o.lean; }
      else { dunes.mood({ horizon: MOODS.story.horizon }); dunes.lean = 0; }
    } });
    story.cb.onFly = () => enterSpace();          // (over the reel, never the empty mountain sky)
    stageEl.classList.toggle('on', state.view !== 'hub');
    hubRing = new HubRing(stage, { reduced, shelves: () => hub.shelves() });
    hub.ring = hubRing;                               // the overview's shelves are turned and opened through it
    if (state.view === 'hub') hubRing.show($('#hub .ring-art'));
    if (state.view === 'intro') { stage.go('pack', { year: cur().year }); blade.arm(true); }
    if (params.has('debug')) window.slashed = { met, stage, story, hub, party, journey, get duo() { return duo; }, get court() { return court; }, get garage() { return garage; }, together, travel, flight, menu, frame, pacer, dunes, blade, state, xr, share, sfx, year: () => cur(), own: { O, useOwn, leaveOwn, forgetOwn, openOwn, mod: ownMod } };
    if (params.get('view') === 'space') enterPreview();
  })
  .catch((err) => {
    console.warn('[slashed] 3D stage unavailable — continuing in 2D.', err);
    document.body.classList.add('no-3d');
    stageUp(null);
  })
  // The sounds and the overview's mint get a little longer than the rest, not for ever: a slow sound is the
  // synthesiser's until it lands, and a card the mint has not struck yet stands in CSS.
  .then(() => Promise.race([Promise.all([sounds, hub.loadMint()]), wait(2500)]))
  .then(() => loader.to(1))
  .finally(() => { booting = false; last = performance.now(); loader.done(); });

// Headline type is sized to its line; re-measure once the real fonts arrive.
fontsReady().then(() => story.fit());
// …and again whenever a face arrives late (a slow network can beat the wait above).
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => story.fit());

// ---- one loop for everything
// It draws about 60 times a second, whatever the screen offers. A 120 Hz screen (a MacBook Pro's, most gaming
// monitors) asks twice as often, and drawing every one of those doubles the GPU's work for motion nobody can tell
// apart, so whole frames are let go, evenly: every other one at 120 Hz (and at 144, which leaves 72), three in four at
// 240, none at 60 or 90. While the window is not the one in front (another app over it, or the page left on a second
// screen) it draws half as often again; `stage.slack` tells the stage's governor (scene.js) that those slower frames
// are by choice, not the device falling behind.
//
// A device that is falling behind misses some of the screen's frames, so the steps it sees are one screen frame, then
// two, then one. Two things keep that from undoing the above (it did: a 120 Hz phone that could not keep up read as a
// slower screen, stopped letting frames go, and drew 78 a second flat out where it was meant to draw 60 with room to
// spare). The screen's own rate is read from the short steps only (a step half as long again as the estimate is a
// missed frame, not a slower screen). And a frame is drawn by the clock, not by count: once the time its turn was
// due has come. On a screen that is keeping up the two are the same frames exactly.
const pacer = () => {
  let prev = 0, gap = 1000 / 60, each = 1, drawn = -1e9;
  return (now, away) => {
    const step = now - (prev || now);
    prev = now;
    // How often the screen asks: quickly down to a clearly shorter step, gently around the one it has.
    if (step > 2 && step < gap * 0.8) gap += (step - gap) * 0.2;
    else if (step >= gap * 0.8 && step < gap * 1.5) gap += (step - gap) * 0.05;
    // Screen frames to one of ours. Close to the line between two counts (a 165 Hz screen is) it keeps the one it
    // has, so the frames it draws stay evenly spaced instead of going every second one, then every third.
    const r = 1000 / 60 / gap, lo = Math.floor(r + 0.22), hi = Math.floor(r + 0.38);
    if (lo === hi) each = Math.max(1, lo);
    const every = each * (away ? 2 : 1);
    if (now - drawn < (every - 0.5) * gap) return false;
    drawn = now;
    return true;
  };
};
const pace = pacer();
let last = performance.now();
let flying = '';
function frame(now) {
  const away = !document.hasFocus();
  if (!pace(now, away)) { requestAnimationFrame(frame); return; }
  if (stage) stage.slack = away;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  // One bad frame must never be the last one: whatever goes wrong in it, the next is still asked for.
  try {
    if (booting) { if (!document.hidden) dunes.render(t, dt); }
    else if (!document.hidden && !xr.session) {
      if (!state.spatial || document.body.classList.contains('aloft')) dunes.render(t, dt); // spatial mode draws its own sky (aloft: the reel's dunes)
      blade.render(dt);
      if (stage) {
        // The stage only listens to the pointer while it is the thing on screen (on the overview: while it is over the
        // shelf the stage is standing in, hubring.js).
        stage.inputOn = (state.view === 'hub' ? !!hubRing && hubRing.input() : true)
          && !over(stage.shotName === 'globe');   // (the menu, a sheet, Ask, the deep dive or the camera: over.js; the globe still turns beside its countries' books)
        if (state.view !== 'hub' && !stage.lent) stage.update(dt);   // lent: the share sheet is stepping it
      }
      if (state.view === 'story') story.tick(dt);
      else if (state.view === 'party') party.tick(dt);
      else if (state.view === 'journey') { journey.tick(dt); if (menu.open && !menu.pane && menu.waysKey !== waysKey()) { menu.waysKey = waysKey(); menu.refresh(); } if (duo) duo.tick(dt); if (court) { court.tick(dt); if (garage) { garage.court = court; garage.tick(dt); } else needGarage(); } else needCourt(); sfx.ride(journey.rolling); }
      else if (state.view === 'hub') { hub.tick(t, dt); if (hubRing) hubRing.tick(dt); }
      if (court && state.view !== 'journey') court.off();
      if (garage && state.view !== 'journey') garage.off();
      // While the plane is up the slash is the flight's (and stands over it); down, it is the view's again.
      const up = flight && flight.on ? 'flight' : flight && flight.aloft.on ? 'aloft' : '';     // aloft: the flight over the reel
      if (up !== flying) { flying = up; menu.over(up === 'flight'); menu.use(up ? MENUS[up] : MENUS[state.view] || null); }
    }
    if (!booting) together.tick(dt);
  } catch (err) {
    if (!frame.warned) { frame.warned = true; console.error('[slashed] a frame failed:', err); }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

detectXR();

// ---- the phone's Back (and the browser's): one step out, the step Esc takes
//
// Every layer already answers Esc with its own way out (a sheet closes, the menu shuts, out of the train you get back
// on, a world goes back to the overview), so Back is Esc and no way out is written twice. For Back to reach the page
// at all there has to be an entry of ours behind the screen: one is added for each layer that is open (`deep` counts
// them), a moment after the tap that opened it. A layer closed some other way leaves its entry behind; a Back that
// finds nothing left to close goes past those and leaves the site, as Back on the overview does. A Back that closed
// nothing (`tried`: the depth it found, until something has closed) is not asked for twice: the next one leaves.
const deep = () => (state.view === 'hub' || state.view === 'intro' ? 0 : 1) + (state.spatial || (flight && flight.on) ? 1 : 0)
  + (state.view === 'journey' ? (journey.out ? 1 : 0) + (garage && garage.ride ? 1 : 0) : 0)
  + (menu.open ? (menu.pane && !menu.pane.direct ? 2 : 1) : 0)
  + document.querySelectorAll('.sheet-backdrop:not(.docked), .ask.on, .camx.on').length;   // (a sheet docked in the menu is the menu's page, counted there)
{
  let behind = (history.state && history.state.back) || 0, tried = Infinity, triedAt = 0;
  const keep = () => {
    const d = booting ? 0 : deep();
    if (d < tried) tried = Infinity;
    while (tried === Infinity && behind < d) history.pushState({ back: ++behind }, '');
  };
  setInterval(keep, 250);
  addEventListener('popstate', (e) => {
    const was = behind, d = deep();
    behind = (e.state && e.state.back) || 0;
    if (behind > was) return;                      // (Forward: nothing to step out of)
    if (d && d >= tried && performance.now() - triedAt < 1500) return;   // (still on its way out from the last one)
    if (!d || d >= tried) { history.go(-behind - 1); return; }
    tried = d; triedAt = performance.now();
    const el = document.activeElement, typing = el && el.matches && el.matches('input, textarea, [contenteditable]');
    (typing ? el : $('#' + state.view) || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    keep();
  });
}

// Deep links: ?view=hub | reel | space | party | story, ?at=<chapter id>, ?type=<type id>, ?room=<a live party>
// A party link (party/?room=X&w=<world>) joins the party in the world it was sent from (the table without one).
// Yesterday's links still reach a party: ?view=story&room=X (a shared ride, from ride/) knocks on the ride's old name
// first and lands on the ride; ?sky=X (fly.js takes off with it, and skyparty.js joins) lands in the sky.
if (params.get('view') === 'story' && /^[a-z0-9]{6,12}$/.test(params.get('room') || '')) {
  const ride = params.get('room');
  const url = new URL(location.href);
  url.searchParams.delete('room'); url.searchParams.delete('seed');
  history.replaceState(history.state, '', url);
  showJourney();
  together.join(ride, { prefixes: [OLD_PREFIX.ride, PREFIX], w: 'ride' });
} else if (params.get('room') || params.get('join')) {
  // (`join` is the oldest kind of link, which carried a player rather than a room: it opens the party.)
  const room = /^[a-z0-9]{6,12}$/.test(params.get('room') || '') ? params.get('room') : null;
  // (A link sent from the overview names no world: it lands on the overview, and the party then takes you on to
  // wherever the host is by the time you are in, beside them: together.js, on arriving.)
  const w = WORLDS.includes(params.get('w')) ? params.get('w') : room ? '' : 'table';
  const url = new URL(location.href);
  const by = (params.get('by') || '').slice(0, 40);
  // (`seed` too: the party's company is dealt for this page; a refresh after it deals a new one, as everywhere.)
  url.searchParams.delete('room'); url.searchParams.delete('join'); url.searchParams.delete('w'); url.searchParams.delete('by'); url.searchParams.delete('seed');
  if (url.searchParams.get('view') === 'party' && w !== 'table') url.searchParams.delete('view');
  history.replaceState(history.state, '', url);
  // (`patient`: a link's party is waited for, two minutes, if its owner's page is asleep when it is opened.)
  if (room) together.join(room, { w, by, patient: true });
  if (w === 'ride') showJourney(); else if (w === 'reel' || w === 'sky') startReel(); else if (w === 'table') showParty(); else showHub();
} else if (params.get('view') === 'party') showParty();
else if (params.get('view') === 'story') showJourney();
else if (params.get('view') === 'hub') showHub();
else if (params.get('view') === 'reel' || params.get('at')) startReel({ at: params.get('at') });

// Someone's own data, at the start: from the link the page was opened with (read above, already out of the
// address), or kept on this device because they asked. A party link opens the demo's party instead; theirs waits in
// the menus.
{
  const partyLink = !!(params.get('room') || params.get('join')) || ['party', 'story'].includes(params.get('view'));
  let kept = false;
  try { kept = !!localStorage.getItem('slashed.own.v1'); } catch (_) { /* storage is off */ }
  if (handoff || kept) {
    ownMod().then(async (own) => {
      await own.loadRules();
      const S = handoff ? (handoff.mine ? await own.unpackMine(handoff.mine) : await own.fetchHandoff(handoff.src)) : own.kept();
      if (S) await useOwn(S, { go: !partyLink });
    }).catch((err) => {
      console.warn('[slashed] your data could not be opened:', err && err.message);
      // A link from the agent that did not open says so, where a file can be picked instead.
      if (handoff && !partyLink) {
        openOwn(handoff.src
          ? 'That link was used already, or ran out. Ask for a new one, or pick the saved summary here.'
          : 'That link couldn’t be read. Pick the saved summary here instead.');
      }
    });
  }
}
