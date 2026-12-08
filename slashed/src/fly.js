// Slashed — the way into flight (flight.js) from the flat Spatial preview: the Fly button, and handing the stage over
// and back. This file is small and loads with the page (it brings flight.css, which styles the button); flight.js and
// everything it makes are only fetched the first time someone takes off, behind the dark.
//
// Removable with flight.js and flight.css: the lines marked "flight" in main.js and story.js are all that call it.

const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('../flight.css', import.meta.url).href;
document.head.appendChild(sheet);

/**
 * `dim(on)` and `frames(n)` are the page's own dark and its wait for drawn frames (main.js), so taking off and
 * landing are the same one breath of dark as going into Spatial. `year()` and `type()` say whose year it is and who
 * flies (the figure from Story). Returns { enter, land, on }.
 */
export function wireFlight({ stage, story, dim, frames, sfx = null, year, type }) {
  let F = null, on = false, busy = false, was = null;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fly-go lg';
  btn.setAttribute('aria-label', 'Fly the plane');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13.2 21 6l-5.4 13.4-3.4-4.6L3 13.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="m12.2 14.8 3.2-5.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>Fly</span>';
  document.body.appendChild(btn);
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());     // a press on it is not a tap on the stage
  btn.addEventListener('click', (e) => { e.stopPropagation(); enter(); });

  const can = () => document.body.classList.contains('spatial') && !document.body.classList.contains('in-xr');

  function release() {
    if (was) { story.frozen = was.frozen; story.overlay = was.overlay; was = null; }
  }

  async function enter() {
    if (on || busy || !can()) return;
    busy = true;
    await dim(true);
    try {
      if (!F) { const { Flight } = await import('./flight.js'); F = new Flight({ onLand: () => land(), sfx }); }
      // The reel holds where it is while the plane is out (and its keys and taps are not its own).
      was = { frozen: story.frozen, overlay: story.overlay };
      story.frozen = true; story.overlay = true;
      stage.go('flight', { type: type(), input: F.input, hud: F.hud });
      on = true;
      F.show(year());
      try { await stage.renderer.compileAsync(stage.scene, stage.camera); } catch (_) { /* it compiles as it draws instead */ }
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

  const api = { enter, land, get on() { return on; }, get ctl() { return F; } };
  if (new URLSearchParams(location.search).has('debug')) window.__flight = api;
  return api;
}
