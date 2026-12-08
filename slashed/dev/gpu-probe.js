// What the stage's picture costs the GPU, in milliseconds a frame, from the GPU's own clock (a timer query around
// each draw, so the page's other work and the browser's compositing are not in it). For a browser that is not on
// screen: the stage is drawn by hand. Open the app with ?debug=1 at the size to judge, then
//
//   const g = await import('/dev/gpu-probe.js?v=' + Date.now());
//   await g.gpu()                 // the frame on stage now, drawn 50 times (nothing moves: the cost of its pixels)
//   await g.gpu({ moving: true }) // the shot run on a sixtieth of a second each time (what it costs as it plays)
//   await g.compare()             // the same frame at the full ratio of 2 and at what the stage draws at now
//
// Needs EXT_disjoint_timer_query_webgl2 (Chrome and Edge on a Mac have it). Returns the median and the 90th percentile.

export async function gpu({ frames = 50, moving = false } = {}, w = window) {
  const st = w.slashed.stage, gl = st.renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return { error: 'no timer queries here' };
  const SP = Object.getPrototypeOf(st);
  st.update = () => {};                         // the page's own loop is held while this runs
  const qs = [];
  try {
    for (let i = 0; i < frames + 5; i++) {
      if (moving) { const b = st.blind; st.blind = true; try { SP.update.call(st, 1 / 60); } finally { st.blind = b; } }
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q); st.draw(); gl.endQuery(ext.TIME_ELAPSED_EXT);
      if (i >= 5) qs.push(q); else gl.deleteQuery(q);                                   // (the first few warm up)
      if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0));
    }
  } finally { delete st.update; }
  const ms = [];
  for (const q of qs) {
    let t = 0;
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && t++ < 100) await new Promise((r) => setTimeout(r, 10));
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(q);
  }
  ms.sort((a, b) => a - b);
  const r2 = (v) => +v.toFixed(2);
  return { shot: st.shotName, px: `${st.canvas.width}x${st.canvas.height}`, ratio: r2(st.px || st.dpr), med: r2(ms[ms.length >> 1]), p90: r2(ms[Math.floor(ms.length * 0.9)]) };
}

/** The frame on stage at a ratio of 2 (as it was drawn before the pixel budget) and as the stage draws it now. */
export async function compare(opts = {}, w = window) {
  const st = w.slashed.stage, W = st.w_, H = st.h_;
  if (st.lent) return { error: 'the stage is lent (the overview draws it at its box\'s size)' };
  st.renderer.setPixelRatio(2); st.renderer.setSize(W, H, false); if (st.post) st.post.setSize(W * 2, H * 2);
  const keep = st.px; st.px = 2;
  const full = await gpu(opts, w);
  st.px = keep; st.resize();
  const now = await gpu(opts, w);
  return { full, now, saved: full.med ? `${Math.round((1 - now.med / full.med) * 100)}%` : null };
}
