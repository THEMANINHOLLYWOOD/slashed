// Hold the overview's clock and put it at a moment of your choosing. For a browser that is not on screen (it runs
// at about a frame a second, so a month opening in place cannot be judged on its own clock): open /?debug=1&view=hub,
//
//   const k = (await import('/dev/hub-step.js')).install();
//   slashed.hub.pick('top', 2);          // March, under the row of months ('chart': under the year's bars)
//   k.at(300);                           // everything that moves is now where it would be 300 ms in
//   k.probe('top')                       // how much of the old shows, how much of the new, and the box's height
//   k.end();                             // let it all land
//
// Animations are paused as they start and moved by hand; one that reaches its end is finished and its handler run
// at once (the browser would only get round to that on its next frame), so changes that follow from it (the
// words of a month being swapped, a change landing) happen at the right moment on this clock too.

export function install(w = window) {
  const hub = w.slashed.hub;
  const held = new Map();                  // animation -> { t0, T0, rate }: where it stood, when, and which way it runs
  const counts = new Map();                // a figure's count -> { t0, T0 }
  const told = new WeakSet();              // animations that ended by themselves and have had their handler run
  const tick = hub.countTick.bind(hub);
  hub.countTick = () => {};                // the app's own loop must not move the figures while this holds the clock
  hub.glideTick = () => { hub.gl = null; };
  // Whatever the page is asked to do is asked at the moment this clock shows: a change already under way is told
  // how far along it is (it would otherwise go by the real clock), and what it starts is held from that moment.
  for (const name of ['pick', 'show', 'toggleMenu']) {
    const real = hub[name].bind(hub);
    hub[name] = (...args) => {
      for (const H of Object.values(hub.homes)) {
        const m = H.run && H.run.anims.map((a) => held.get(a)).find(Boolean);
        if (m) { H.run.pos = Math.max(0, m.t0 + m.rate * (k.T - m.T0)); H.run.at = performance.now(); }
      }
      const out = real(...args);
      k.grab();
      k.again();
      return out;
    };
  }
  const k = {
    T: 0,
    grab() {
      for (const a of document.getAnimations()) {
        if (a.animationName === 'grain' || held.has(a) || a.playState === 'idle' || a.playState === 'finished') continue;
        told.delete(a);
        try { a.pause(); held.set(a, { t0: Number(a.currentTime) || 0, T0: k.T, rate: a.playbackRate || 1 }); } catch (_) { /* gone */ }
      }
      for (const [el, c] of hub.counts) if (!counts.has(c)) counts.set(c, { t0: c.t, T0: k.T, el });
    },
    /** After the app has turned a change round (hub.turn): the same animations, now running the other way. */
    again() { for (const [a, m] of held) { m.t0 = Number(a.currentTime) || 0; m.T0 = k.T; m.rate = a.playbackRate || 1; } },
    at(T) {
      k.T = T;
      for (let pass = 0; pass < 6; pass++) {
        k.grab();
        let fired = false;
        // One that ended by itself (turned round at its very start, say) is owed its handler too; they are safe to run twice.
        for (const a of document.getAnimations()) if (a.playState === 'finished' && a.onfinish && !held.has(a) && !told.has(a)) { told.add(a); a.onfinish({ target: a }); fired = true; }
        for (const [a, m] of [...held]) {
          if (a.playState === 'idle') { held.delete(a); continue; }
          const t = m.t0 + m.rate * (T - m.T0), end = a.effect.getComputedTiming().endTime;
          if ((m.rate > 0 && t >= end) || (m.rate < 0 && t <= 0)) {
            held.delete(a);
            told.add(a);
            try { a.finish(); } catch (_) { /* endless */ }
            if (a.onfinish) { a.onfinish({ target: a }); fired = true; }
          } else { try { a.currentTime = t; } catch (_) { held.delete(a); } }
        }
        if (!fired) break;
      }
      for (const [c, m] of [...counts]) {
        if (hub.counts.get(m.el) !== c) { counts.delete(c); continue; }
        c.t = m.t0 + (T - m.T0) / 1000;
      }
      tick(0);                               // each figure shows what it would at that moment
      return k;
    },
    /** Let everything land where it was going. */
    end() { k.at(k.T + 60000); held.clear(); counts.clear(); return k; },
    /** Start a fresh timeline at 0 for the next thing to be tried. */
    zero() { k.end(); k.T = 0; return k; },
    op(n) { return +(+getComputedStyle(n).opacity).toFixed(2); },
    probe(key) {
      const H = hub.homes[key], run = H.run, h = Math.round(H.el.getBoundingClientRect().height);
      if (!run) return { run: false, h, kids: [...H.el.children].map((n) => n.className).join(' | ') };
      const o = Math.max(0, ...hub.pieces(run.from).map(k.op)), n = Math.max(0, ...hub.pieces(run.to).map(k.op));
      return { old: o, neu: n, clash: Math.min(o, n), h, fig: H.panel ? H.panel._.fig.textContent : '' };
    },
  };
  w.__k = k;
  return k;
}
