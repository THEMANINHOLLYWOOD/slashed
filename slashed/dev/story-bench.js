// Story, measured at the moments that matter: what a frame costs to draw (calls and triangles, shadow pass apart)
// and how long it takes, at each. For a browser that is not on screen: open /?debug=1&mute=1&view=story at the size
// to judge, wait for the stage, then
//
//   const b = await import('/dev/story-bench.js?v=' + Date.now());
//   await b.bench()            // every moment; or b.bench(['open', 'stop3'])
//
// Each moment is reached by stepping the ride by hand at 60 a second from a fresh opening (the clock is held for the
// whole run and given back at the end), then its frame is drawn `n` times and timed to the end of the GPU's work.

import { cost } from './story-cost.js';

const MOMENTS = {
  // The arrival from the overview, a second in: the lens coming down onto the whole mountain.
  open: (J, go) => { go.open(true); go.secs(1.0); },
  // The first stop, its page standing, the lens on the composed shot.
  stop0: (J, go) => { go.open(false); go.settle(); go.to(0, 1.5); },
  // …and gone in close.
  stop0in: (J, go) => { go.open(false); go.settle(); go.to(0, 7); },
  // Between the first two stops: a travelling shot.
  leg: (J, go) => { go.open(false); go.settle(); go.to(0, 0.5); J.go(1, 6); go.secs(3); },
  // The busiest stop (Main street).
  stop3: (J, go) => { go.open(false); go.settle(); go.to(3, 1.5); },
  // A long run, watched from far off.
  run: (J, go) => { go.open(false); go.settle(); go.to(0, 0.5); J.go(6, 8); go.secs(4); },
};

/** Stepping by hand: the ride's moves, for `bench` and `pose`. */
function driver(w) {
  const S = w.slashed, st = S.stage, J = S.journey, SP = Object.getPrototypeOf(st), JP = Object.getPrototypeOf(J);
  const step = (dt = 1 / 60) => { JP.tick.call(J, dt); SP.update.call(st, dt); };
  return {
    step,
    open(arrive) { J.open(S.year(), { arrive, type: S.state.type }); for (let i = 0; i < 400 && (st.pending || st.shotName !== 'rails'); i++) step(); },
    secs(s) { for (let i = 0, k = Math.round(s * 60); i < k; i++) step(); },
    settle() { for (let i = 0; i < 1800 && st.state.key === 'open'; i++) step(); },
    to(i, act) {
      J.go(i, 0.6);
      for (let k = 0; k < 3000 && (Math.abs(J.pos - i) > 0.004 || J.move); k++) step();
      for (let k = 0; k < 6000 && st.state.act[i] < act; k++) { J.dwell = 0; step(); }
    },
  };
}

/** Put the ride at one moment and leave the clock held there, drawn, for a picture (`thaw()` gives it back). */
export function pose(m, w = window) {
  const S = w.slashed, st = S.stage, J = S.journey;
  st.update = () => {}; J.tick = () => {};
  MOMENTS[m](J, driver(w));
  st.draw();
  return { key: st.state.key, pos: +J.pos.toFixed(3) };
}
export function thaw(w = window) { delete w.slashed.stage.update; delete w.slashed.journey.tick; }

export async function bench(which = Object.keys(MOMENTS), n = 30, w = window) {
  const S = w.slashed, st = S.stage, J = S.journey;
  const gl = st.renderer.getContext(), px = new Uint8Array(4);
  const go = driver(w);
  st.update = () => {}; J.tick = () => {};
  const out = {};
  try {
    for (const m of which) {
      MOMENTS[m](J, go);
      st.draw();
      const c = cost(w);
      const times = [];
      for (let i = 0; i < n + 4; i++) {
        const t0 = performance.now();
        st.draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i >= 4) times.push(performance.now() - t0);
        if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0));
      }
      times.sort((a, b) => a - b);
      out[m] = { key: st.state.key, calls: c.calls, main: c.main.calls, shadow: c.shadow.calls, ktris: Math.round(c.tris / 1000), ms: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2), p90: +times[Math.floor(times.length * 0.9)].toFixed(2) };
    }
  } finally { delete st.update; delete J.tick; }
  out.px = [st.canvas.width, st.canvas.height];
  return out;
}
