// Step the overview's shelves by hand. For a browser that is not on screen (it runs at about a frame a second): open
// /?debug=1&view=hub, then
//
//   const k = await import('/dev/shelf-step.js'); await k.install();   // waits for the stage, mutes, holds the clock
//   await __shelf('types')               // scroll a shelf (chapters | parties | types) into the middle of the window
//   __hstep(1.5)                         // run the shelves 1.5 s, a 60th at a time (their clock goes with it)
//   __hstep(0.4, true)                   // …and keep the shelf's state of each step: [{ t, pos, target, open, … }]
//
// The page's own clock (performance.now) is moved on with each step, so what the shelves time by the wall (a shelf
// arriving, the pause before it turns by itself) keeps step with what they draw. `__thaw()` gives the loop back.

export async function install(w = window) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!w.__muted) {
    const d = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination');
    Object.defineProperty(BaseAudioContext.prototype, 'destination', {
      get() { if (!this.__z) { const g = d.get.call(this); this.__z = this.createGain(); this.__z.gain.value = 0; this.__z.connect(g); } return this.__z; },
    });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
    w.__muted = 1;
  }
  for (let k = 0; k < 60 && !(w.slashed && w.slashed.hub && w.slashed.hub.ring); k++) await wait(1000);
  await wait(1000);
  const ring = w.slashed.hub.ring, S = w.slashed.stage, RP = Object.getPrototypeOf(ring);
  if (!w.__skew) {
    const real = performance.now.bind(performance);
    w.__skew = { v: 0, real };
    performance.now = () => real() + w.__skew.v;
  }
  ring.tick = () => {};
  const look = () => {
    const st = S.state, b = ring.cur;
    return {
      box: b ? (b.kind === 'ring' ? 'wreath' : b.el.dataset.shelf || b.el.parentElement.dataset.shelf) : null,
      shot: S.shotName, arriving: b ? b.arriving : null,
      pos: +(st.pos ?? NaN).toFixed(3), target: +(st.target ?? NaN).toFixed(3),
      open: st.open ?? null, openT: +(st.openT || 0).toFixed(3), flip: +(st.flip || 0).toFixed(3), closing: !!st.closing,
    };
  };
  w.__hstep = (sec, trace = false) => {
    const out = [];
    for (let i = 0, n = Math.max(1, Math.round(sec * 60)); i < n; i++) {
      w.__skew.v += 1000 / 60;
      RP.tick.call(ring, 1 / 60);
      if (trace) out.push({ i, ...look() });
    }
    return trace ? out : look();
  };
  w.__shelf = async (key) => {
    const el = document.querySelector(`.shelf[data-shelf="${key}"] .shelf-art`) || document.querySelector(`.shelf[data-shelf="${key}"]`);
    if (!el) return null;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });   // (the overview scrolls in a box of its own)
    await wait(1500);
    return w.__hstep(0.05);
  };
  w.__thaw = () => { delete ring.tick; };
  return w;
}
