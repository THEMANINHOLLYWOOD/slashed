// Slashed — the way into flight (flight.js) from the flat Spatial preview: the Fly button, and handing the stage over
// and back. This file is small and loads with the page (it brings flight.css, which styles the button); flight.js and
// everything it makes are only fetched the first time someone takes off, behind the dark.
//
// Removable with flight.js and flight.css: the lines marked "flight" in main.js and story.js are all that call it.

import { ic } from './icons.js';
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('../flight.css', import.meta.url).href;
document.head.appendChild(sheet);

// The portals out of the sky (portals.js): which of the reel's chapters have one, and the look of each passage. None
// stand now (PORTALS): the ways out of the sky are the menu's, "Travel to Story" and "Leave Spatial".
const CHAPTER_PORTALS = { volume: 'bars', map: 'globe', standing: 'slash' };                       // portals
const PORTALS = false;

/**
 * `dim(on)` and `frames(n)` are the page's own dark and its wait for drawn frames (main.js), so taking off and
 * landing are the same one breath of dark as going into Spatial. `year()` and `type()` say whose year it is and who
 * flies (the figure from Story). `go`: the ways out of Spatial, { journey(), hub(), leave() } (main.js; each leaves
 * Spatial in its own dark and lands the plane on the way): Story, for the pilot who has jumped; the overview; and
 * back to wherever Spatial was opened from, which is what Esc and the menu's "Leave Spatial" do. `mood(o)`: the dunes
 * behind the reel told where the flight over it is looking (aloft.js, its `sky`).
 * Returns { enter, land, on, aloft }.
 */
export function wireFlight({ stage, story, dim, frames, sfx = null, year, type, go = null, mood = null }) {
  let F = null, on = false, busy = false, was = null;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fly-go lg';
  btn.setAttribute('aria-label', 'Fly the plane');
  btn.innerHTML = ic('airplane-tilt');
  document.body.appendChild(btn);
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());     // a press on it is not a tap on the stage
  btn.addEventListener('click', (e) => { e.stopPropagation(); enter(); });

  // aloft: on the regular reel, a small plane: a tap and the lens goes out into the plane's (two taps in the air, back).
  const plane = document.createElement('button');
  plane.type = 'button';
  plane.className = 'aloft-go lg';
  plane.setAttribute('aria-label', 'Fly over the reel');
  plane.innerHTML = ic('airplane-tilt');
  document.body.appendChild(plane);
  plane.addEventListener('pointerdown', (e) => e.stopPropagation());
  plane.addEventListener('click', (e) => { e.stopPropagation(); if (go && go.space) go.space(); });

  // Both planes sit beside the slash in the top-right corner and rest out of sight (flight.css): one comes back for a
  // few seconds whenever a hand moves, a key is pressed or the view changes, then fades again unless it is under the
  // pointer. The reel is never covered by a button nobody is reaching for.
  let nap = 0, seen = '';
  const wake = () => {
    btn.classList.add('awake'); plane.classList.add('awake');
    clearTimeout(nap);
    nap = setTimeout(() => {
      if (btn.matches(':hover') || plane.matches(':hover')) { wake(); return; }
      btn.classList.remove('awake'); plane.classList.remove('awake');
    }, 3200);
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(ev, wake, { passive: true });
  new MutationObserver(() => {
    const b = document.body, now = (b.dataset.view || '') + (b.classList.contains('spatial') ? '+s' : '') + (b.classList.contains('aloft') ? '+a' : '');
    if (now !== seen) { seen = now; wake(); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-view'] });

  const can = () => (document.body.classList.contains('spatial') || (A && A.on)) && !document.body.classList.contains('in-xr');

  function release() {
    if (was) { story.frozen = was.frozen; story.overlay = was.overlay; was = null; }
  }

  async function enter() {
    if (on || busy || !can()) return;
    busy = true;
    if (A && A.on) await mountain();                // aloft: from over the reel to the mountain sky, in the dark
    await dim(true);
    try {
      if (!F) { const { Flight } = await import('./flight.js'); F = new Flight({ onLand: () => (go && go.leave ? go.leave() : land()), onPortal: (d) => through(d), onBail: go && go.journey ? () => bailOut() : null, sfx }); }
      // The reel holds where it is while the plane is out (and its keys and taps are not its own).
      was = { frozen: story.frozen, overlay: story.overlay };
      story.frozen = true; story.overlay = true;
      stage.go('flight', { type: type(), input: F.input, hud: F.hud, portals: dests() });
      on = true;
      F.show(year());
      try { await stage.renderer.compileAsync(stage.scene, stage.camera); } catch (_) { /* it compiles as it draws instead */ }
      if (F.warm) F.warm(stage);                  // (and what is hidden for now sent to the GPU too, in the dark)
      await frames(3);
    } catch (err) {
      console.warn('[slashed] could not take off:', err);
      if (F) F.hide();
      on = false;
      release();
      if (story.active && story.i >= 0) story.replay();
    }
    busy = false;
    dim(false);
  }

  /** Down, and the map put back. `quiet`: Spatial is being left as well, in its own dark, and replays the reel itself. */
  async function land(quiet = false) {
    if (!on) return;
    if (busy && !quiet) return;
    busy = true;
    if (!quiet) await dim(true);
    F.hide();
    on = false;
    release();
    // Cutting away from the plane (while the stage is still Spatial's) is what puts the stage back as it was lent.
    if (story.active && story.i >= 0) story.replay(); else stage.go('wreath', {});
    if (!quiet) { await frames(3); dim(false); }
    busy = false;
  }

  // ---- the portals (portals.js)                                                                       (portals)

  /** Where they lead this flight: Story and the overview (when there is a way there), and the chapters in this reel. */
  function dests() {
    const out = [];
    if (!PORTALS) return out;
    if (go && go.journey) out.push({ id: 'journey', kind: 'rails', name: 'Story' });
    for (const c of story.list || []) if (CHAPTER_PORTALS[c.id]) out.push({ id: c.id, kind: CHAPTER_PORTALS[c.id], name: c.kicker, chapter: true });
    if (go && go.hub) out.push({ id: 'hub', kind: 'grid', name: 'Overview' });
    return out;
  }

  /** Through one, its passage all but dark: a chapter opens in Spatial's reel; Story and the overview leave Spatial. */
  async function through(d) {
    if (!on) return;
    if (busy) { F.resume(); return; }
    if (d.chapter) {
      busy = true;
      await dim(true);
      F.hide();
      on = false;
      release();
      const i = (story.list || []).findIndex((c) => c.id === d.id);
      if (story.active && i >= 0) story.go(i); else if (story.active && story.i >= 0) story.replay(); else stage.go('wreath', {});
      await frames(3);
      dim(false);
      busy = false;
      return;
    }
    // (Story takes them from the sky, as a bail out does: the descent onto the train, not the plain arrival. main.js
    // journey.open(Y, { arrive: true, type, from: 'sky' }).)
    const way = d.id === 'journey' ? go && go.journey : go && go.hub;
    if (way) await (d.id === 'journey' ? way({ from: 'sky' }) : way());   // (it lands the plane on its way out: land(true))
    if (on && F) F.resume();                      // (Spatial could not be left just then: back to the stick)
  }

  // ---- bailing out                                                                                      (chute)

  /**
   * The pilot has jumped, dived, and flown on a moment under the wing: down into Story, which takes them from the sky
   * still under it (main.js: journey.open(Y, { arrive: true, type, from: 'sky' })). Should Spatial not let go just
   * then, they are back in the seat and the plane flies on.
   */
  async function bailOut() {
    if (!on || busy) return;
    await go.journey({ from: 'sky' });
    if (on && F) { F.endPass(); F.input.home = true; }
  }

  // ---- a party in the air: a link with ?sky= takes off into the sky of whoever sent it, once Spatial is up (sky party)
  const sky = new URLSearchParams(location.search).get('sky');
  if (sky && /^[a-z0-9]{6,12}$/.test(sky)) {
    let tries = 0;
    const join = async () => {
      if (!can() || busy) { if (++tries < 60) setTimeout(join, 500); return; }
      await enter();
      if (on && F && F.party) F.party(sky);
    };
    setTimeout(join, 600);
  }

  // ---- a race against bots: ?race=1 takes off by itself once Spatial is up (flight.js then starts it: race.js)  (race)
  if (new URLSearchParams(location.search).get('race') === '1') {
    let tries = 0;
    const up = async () => { if (!can() || busy) { if (++tries < 60) setTimeout(up, 500); return; } if (!on) await enter(); };
    setTimeout(up, 600);
  }

  // ---- Spatial on a flat screen: the flight over the reel (aloft.js). The mountain sky above is now only where
  //      Travel to Story jumps from (and a sky party, and a race).                                       (aloft)
  let A = null;
  async function aloftEnter() {
    if (!A) {
      const { Aloft } = await import('./aloft.js');
      A = new Aloft({ stage, story, sfx, type, sky: mood, onLeave: () => (go && go.leave ? go.leave() : A.leave()), onStory: go && go.journey ? () => toStory() : null });
    }
    await A.enter();
  }

  /** Off the reel and into the mountain sky (the page dark meanwhile): the stage becomes Spatial's, for flight.js. */
  async function mountain() {
    await dim(true);
    if (A) A.drop();
    document.body.classList.remove('aloft');
    await stage.enterSpatial(null);
    document.body.classList.add('spatial');
  }

  /** Travel to Story from over the reel: up into the mountain sky, and the pilot jumps (the chute, then Story). */
  async function toStory() {
    if (on || busy) return;
    await enter();
    if (on && F) setTimeout(() => { if (on && F) F.bail(); }, 900);
  }

  const aloft = {
    enter: aloftEnter,
    leave: () => (A ? A.leave() : Promise.resolve()),
    drop: () => { if (A) A.drop(); },
    menu: () => (A ? A.menu() : { actions: [], links: [] }),
    get on() { return !!A && A.on; },
    get ctl() { return A; },
  };

  const api = { enter, land, aloft, get on() { return on; }, get ctl() { return F; } };
  if (new URLSearchParams(location.search).has('debug')) window.__flight = api;
  return api;
}
