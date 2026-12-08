// How smooth Story's opening is: the lens coming down from the overview onto the mountain, the opening shot while the
// train rolls in, and the hand-over to the first stop. For a browser that is not on screen: open
// /?debug=1&mute=1&view=story at the size to judge, wait for the stage, then
//
//   const o = await import('/dev/open-check.js?v=' + Date.now());
//   await o.check()          // { frames, worst: {...}, cuts: [...], hitches: [...] }
//   await o.check(13, window, { from: 'sky' })     // the way in from the sky (journey.js `open`)
//
// To time the way in as a visitor takes it (the world made ahead by the loader, then opened from the overview), open
// /?debug=1&mute=1 instead, wait for the overview, and run the same: the ride opens over the overview's shot.
//
// The ride is opened as the overview opens it (`arrive`) and stepped by hand at 60 a second for `secs`; every frame
// the lens's position and the point it looks at are read back, and from them their speed and how much that speed
// changes from one frame to the next. A smooth move has no step in its speed: `worst.jerk` is the largest change of
// speed between two frames as a share of the speed then (a cut is reported apart, under `cuts`). Each frame's update
// and draw are timed too (to the end of the GPU's work): `hitches` lists any frame over 3× the median.

export async function check(secs = 11, w = window, o = {}) {
  const S = w.slashed, st = S.stage, J = S.journey, SP = Object.getPrototypeOf(st), JP = Object.getPrototypeOf(J);
  const gl = st.renderer.getContext(), px = new Uint8Array(4);
  const dt = 1 / 60, rows = [];
  st.update = () => {}; J.tick = () => {};
  try {
    J.open(S.year(), { arrive: true, type: S.state.type, ...o });
    for (let i = 0; i < secs * 60; i++) {
      const t0 = performance.now();
      JP.tick.call(J, dt, dt);
      SP.update.call(st, dt);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ms = performance.now() - t0, s = st.state || {};
      const c = st.camera.position, l = st.camLook;
      rows.push({ i, ms, shot: st.shotName, key: s.key || null, pos: J.pos, p: [c.x, c.y, c.z], l: [l.x, l.y, l.z], fov: st.camera.fov, fade: st.fade ?? null });
      if (i % 20 === 19) await new Promise((r) => setTimeout(r, 0));
    }
  } finally { delete st.update; delete J.tick; }
  return analyse(rows);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);

export function analyse(rows) {
  const out = { frames: rows.length, cuts: [], hitches: [], worst: { jerk: 0, at: -1, lookJerk: 0, lookAt: -1 }, speed: [] };
  const on = rows.filter((r) => r.shot === 'rails' && r.key);
  for (let k = 2; k < on.length; k++) {
    const a = on[k - 2], b = on[k - 1], c = on[k];
    if (c.i - a.i !== 2) continue;
    const v1 = len(sub(b.p, a.p)) * 60, v2 = len(sub(c.p, b.p)) * 60;
    const u1 = len(sub(b.l, a.l)) * 60, u2 = len(sub(c.l, b.l)) * 60;
    // A change of more than its own size in one frame is a cut, not a move.
    if (len(sub(c.p, b.p)) > 0.5 * Math.max(0.05, len(sub(b.p, a.p))) * 8 && Math.abs(v2 - v1) > 3) { out.cuts.push({ i: c.i, from: b.key, to: c.key, jump: +len(sub(c.p, b.p)).toFixed(2) }); continue; }
    // (Speeds are in units a second; the change is held against the speed itself, with a floor for a lens at rest.)
    const j = Math.abs(v2 - v1) / Math.max(v1, v2, 0.5), jl = Math.abs(u2 - u1) / Math.max(u1, u2, 0.5);
    if (j > out.worst.jerk) out.worst = { ...out.worst, jerk: +j.toFixed(3), at: c.i, key: c.key, v: [+v1.toFixed(2), +v2.toFixed(2)] };
    if (jl > out.worst.lookJerk) { out.worst.lookJerk = +jl.toFixed(3); out.worst.lookAt = c.i; out.worst.lookKey = c.key; out.worst.u = [+u1.toFixed(2), +u2.toFixed(2)]; }
    if (c.i % 30 === 0) out.speed.push([c.i, c.key, +v2.toFixed(2), +u2.toFixed(2)]);
  }
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b), med = ms[Math.floor(ms.length / 2)];
  out.ms = { median: +med.toFixed(2), p95: +ms[Math.floor(ms.length * 0.95)].toFixed(2), max: +ms[ms.length - 1].toFixed(2) };
  out.hitches = rows.filter((r) => r.ms > Math.max(3 * med, 8)).map((r) => ({ i: r.i, ms: +r.ms.toFixed(1), shot: r.shot, key: r.key }));
  out.keys = [];
  for (const r of rows) if (!out.keys.length || out.keys[out.keys.length - 1][1] !== (r.key || r.shot)) out.keys.push([r.i, r.key || r.shot]);
  out.rows = rows;
  return out;
}

// To step through an opening by hand and look at it (`from: 'sky'`, say): the stage and the Journey are held, and
// each `step(secs)` runs them on at 60 a second and draws the last frame, so a screenshot is of that moment.
//
//   const o = await import('/dev/open-check.js?v=' + Date.now()), s = o.stepper();
//   s.start({ from: 'sky' }); s.step(2)          // …then look; s.thaw() gives the clock back
export function stepper(w = window) {
  const S = w.slashed, st = S.stage, J = S.journey, SP = Object.getPrototypeOf(st), JP = Object.getPrototypeOf(J);
  const gl = st.renderer.getContext(), px = new Uint8Array(4);
  const s = {
    T: 0,
    start(o = {}) { st.update = () => {}; J.tick = () => {}; s.T = 0; J.open(S.year(), { arrive: true, type: S.state.type, ...o }); return s.info(); },
    step(secs) {
      const dt = 1 / 60;
      for (let i = 0, n = Math.round(secs * 60); i < n; i++) { JP.tick.call(J, dt, dt); SP.update.call(st, dt); s.T += dt; }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return s.info();
    },
    info() {
      const q = st.state || {}, F = q.fig, r = (v) => +(+v).toFixed(3);
      return { T: r(s.T), shot: st.shotName, key: q.key, x: r(q.x || 0), fig: F && { mode: F.mode, ph: F.sky && F.sky.ph, h: F.sky && r(F.sky.h), at: [r(F.x), r(F.y), r(F.z)], yaw: r(F.yaw), fold: F.chute && r(F.chute.fold) } };
    },
    thaw() { delete st.update; delete J.tick; },
  };
  return s;
}
