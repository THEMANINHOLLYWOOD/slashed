// Step the reel by hand and measure a chapter giving way to the next. For a browser that is not on screen (it runs
// at about a frame a second, so nothing can be judged on its own clock): open /?debug=1&view=reel, then
//
//   const k = await import('/dev/reel-step.js'); k.install();
//   __play(7); __settle();          // run the chapter on stage for 7 s and land everything that was animating
//   __hand();                       // go on by one chapter, and report the hand-over a tenth of a second at a time
//
// `__hand` returns, per step, "time: most the old words show / how much the new sentence shows / the stage's light",
// and `clash`: the most both showed at once (it should stay near nothing: words leave before the next arrive).

export function install(w = window) {
  const S = w.slashed, SP = Object.getPrototypeOf(S.stage), TP = Object.getPrototypeOf(S.story);
  const held = new Set();
  // The app's own loop stands still; the page's animations are paused as they start and moved by the same clock.
  S.stage.update = () => {};
  S.story.tick = () => {};
  const cap = () => { for (const a of document.getAnimations()) if (!held.has(a) && a.playState === 'running') { try { a.pause(); held.add(a); } catch { /* gone */ } } };
  const vis = (n) => +(+getComputedStyle(n).opacity).toFixed(2);
  w.__thaw = () => { delete S.stage.update; delete S.story.tick; held.forEach((a) => { try { a.play(); } catch { /* gone */ } }); held.clear(); };
  w.__play = (sec) => { for (let i = 0, n = Math.round(sec * 60); i < n; i++) { SP.update.call(S.stage, 1 / 60); TP.tick.call(S.story, 1 / 60); } S.stage.draw(); };
  w.__settle = () => { held.clear(); document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* endless */ } }); };
  w.__step = (sec) => {
    for (let i = 0, n = Math.max(1, Math.round(sec * 60)); i < n; i++) {
      SP.update.call(S.stage, 1 / 60); TP.tick.call(S.story, 1 / 60); cap();
      for (const a of [...held]) {
        try {
          if (a.playState === 'idle') { held.delete(a); continue; }   // cancelled by the app: moving it would bring it back
          const t = (a.currentTime || 0) + 1000 / 60, end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
          if (t >= end) { a.finish(); held.delete(a); } else a.currentTime = t;
        } catch { held.delete(a); }
      }
    }
    S.stage.draw();
    return { i: S.story.i, lead: +S.story.lead.toFixed(2), leaving: S.story.leavings.length, shot: S.stage.shotName, cutting: !!S.stage.pending, light: +S.stage.look.fade.toFixed(3) };
  };
  w.__hand = (steps = 12, how = 'next') => {
    const st = S.story, els = st.slidesEl.children, old = els[st.i];
    st.paused = true;                                        // its own clock must not move it on while this looks
    const before = st.pieces(old).map((n) => `${n.className.split(' ').slice(0, 2).join('.')}:${vis(n)}`).join(' ');
    if (typeof how === 'function') how(st); else st[how]();
    cap();
    const nu = els[st.i], first = nu.querySelector('.setup') || nu.querySelector('.idx > .eyebrow');
    const L = st.leavings.find((l) => l.el === old), track = L ? L.anims.map((a) => a.effect.target) : [];
    let clash = 0, offAt = null, newAt = null, black = null;
    const rows = [];
    for (let k = 1; k <= steps; k++) {
      const r = w.__step(0.1), t = k / 10, off = getComputedStyle(old).display === 'none';
      const o = off ? 0 : Math.max(0, ...track.map(vis)), nv = first ? vis(first) : 0;
      if (off && offAt == null) offAt = t;
      if (nv > 0.05 && newAt == null) newAt = t;
      if (!r.cutting && black == null) black = t;
      clash = Math.max(clash, Math.min(o, nv));
      rows.push(`${t}:${o}/${nv}/${r.light}`);
    }
    st.paused = false;
    return { from: old.className.split(' ')[1], to: nu.className.split(' ')[1], before, pieces: track.length, lead: +st.lead.toFixed(2), clash: +clash.toFixed(2), offAt, newAt, black, rows: rows.join(' ') };
  };
  cap();
  return w;
}
