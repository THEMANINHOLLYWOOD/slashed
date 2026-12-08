// What a frame costs, view by view. For a browser that is not on screen (its own clock runs at about a frame a second,
// so its frame rate says nothing): the stage is stepped by hand and each frame is timed to the end of the GPU's work
// (a one-pixel read waits for it). Open the app with ?debug=1 at the size to judge (375×812 for a phone), then
//
//   const k = await import('/dev/perf-probe.js?v=' + Date.now());
//   await k.probe('hub', 120)      // 120 frames of whatever the stage is showing now, with a label
//
// Returns { label, shot, px: canvas size in device pixels, dpr, ms: { avg, p95, max }, update, draw, calls, tris,
// programs, geometries, textures, alloc } — `update` and `draw` split the average, `calls` and `tris` are the most any
// one frame drew over all its passes (shadow maps and post included), `alloc` is how far the JS heap grew
// over the run in KB (Chrome only; a frame that makes garbage every time shows as a steady climb).
// The view's own tick (story, party, journey, hub) runs too, so what it moves each frame is counted.

export async function probe(label = '', frames = 120, w = window) {
  const S = w.slashed, st = S.stage, R = st.renderer, gl = R.getContext();
  const SP = Object.getPrototypeOf(st);
  const views = { story: S.story, party: S.party, journey: S.journey, hub: S.hub };
  const view = S.state.view, V = views[view];
  const px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const ring = view === 'hub' && S.hub && S.hub.ring;
  // The page's own loop is held while this runs, so frames are not drawn twice.
  const keep = { u: st.update, t: V && V.tick, r: ring && ring.tick };
  st.update = () => {};
  if (V && V.tick) V.tick = () => {};
  if (ring) ring.tick = () => {};
  const times = [], ups = [], draws = [];
  const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
  // Every pass of a frame is counted (three.js otherwise starts the count again at each render, so the last pass,
  // the full-screen post one, is all that would show).
  const info = R.info, auto = info.autoReset;
  info.autoReset = false;
  let calls = 0, tris = 0;
  try {
    for (let i = 0; i < frames + 10; i++) {
      info.reset();
      const t0 = performance.now();
      // The stage's update paints at its end unless it is `blind`; held blind here so the frame is painted once, by
      // the draw below, and the two halves can be timed apart.
      if (ring) Object.getPrototypeOf(ring).tick.call(ring, 1 / 60);
      else { const b = st.blind; st.blind = true; try { SP.update.call(st, 1 / 60); } finally { st.blind = b; } }
      if (V && keep.t && !ring) Object.getPrototypeOf(V).tick.call(V, 1 / 60, 1 / 60);
      const t1 = performance.now();
      if (!ring && !st.blind) st.draw();
      sync();
      const t2 = performance.now();
      if (i >= 10) { times.push(t2 - t0); ups.push(t1 - t0); draws.push(t2 - t1); calls = Math.max(calls, info.render.calls); tris = Math.max(tris, info.render.triangles); }   // (the first few warm up)
      if (i % 30 === 29) await new Promise((r) => setTimeout(r, 0));                     // let the page breathe
    }
  } finally {
    info.autoReset = auto;
    delete st.update;
    if (V && keep.t) delete V.tick;
    if (ring) delete ring.tick;
  }
  const heap1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
  const s = [...times].sort((a, b) => a - b), avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, r2 = (v) => +v.toFixed(2);
  return {
    label, view, shot: st.shotName, px: [st.canvas.width, st.canvas.height], dpr: st.dpr,
    ms: { avg: r2(avg(times)), p95: r2(s[Math.floor(s.length * 0.95)]), max: r2(s[s.length - 1]) },
    update: r2(avg(ups)), draw: r2(avg(draws)),
    calls, tris, programs: info.programs ? info.programs.length : null,
    geometries: info.memory.geometries, textures: info.memory.textures,
    alloc: heap0 ? Math.round((heap1 - heap0) / 1024) : null,
  };
}
