// Step Story (the ride) by hand. For a browser that is not on screen (it runs at about a frame a second, so nothing
// can be judged on its own clock): open /?debug=1&view=story, wait for the stage, then
//
//   const k = await import('/dev/ride-step.js'); k.install();
//   __ride(6);              // run the ride for 6 s and draw
//   __stop(4, 7.5);         // go to stop 5 (they count from 0), run until its act has been on 7.5 s, and draw
//   __audit();              // every way two things could meet, paper, metal or what flies (empty when clean)
//   __under();              // how much of the picture under each line of type is paper (it should be next to none)
//   __sweep();              // every stop from its shot coming on until the lens goes in: the worst of `__under`
//
// Each returns where things stand: the stop, its act's clock, how far the lens has gone in, which shot is on.

export function install(w = window) {
  const S = w.slashed, SP = Object.getPrototypeOf(S.stage), JP = Object.getPrototypeOf(S.journey);
  S.stage.update = () => {};
  S.journey.tick = () => {};
  const step = (dt) => { JP.tick.call(S.journey, dt); SP.update.call(S.stage, dt); };
  const where = () => {
    const st = S.stage.state, j = S.journey, i = Math.max(0, Math.round(st.pos ?? 0));
    return { shot: S.stage.shotName, key: st.key, at: j.at, pos: +(st.pos ?? 0).toFixed(3), act: st.act ? +st.act[i].toFixed(2) : 0, in: +(st.in || 0).toFixed(2), dwell: +j.dwell.toFixed(2), cap: j.cap.shown, cls: j.root.className, cam: S.stage.camPos.toArray().map((v) => +v.toFixed(2)) };
  };
  w.__thaw = () => { delete S.stage.update; delete S.journey.tick; };
  w.__ride = (sec = 1) => { for (let i = 0, n = Math.round(sec * 60); i < n; i++) step(1 / 60); S.stage.draw(); return where(); };
  w.__stop = (i, act = 0, hold = true) => {
    const j = S.journey;
    j.go(i, 0.6);
    let guard = 0;
    while ((Math.abs(j.pos - i) > 0.004 || j.move) && guard++ < 3000) step(1 / 60);
    const st = S.stage.state;
    guard = 0;
    while (st.act[i] < act && guard++ < 6000) { if (hold) j.dwell = 0; step(1 / 60); }
    S.stage.draw();
    return where();
  };
  w.__audit = () => { const sh = S.stage.shot; return sh && sh.audit ? sh.audit(S.stage) : ['no audit']; };
  // What the picture is doing under the words: for each line of type showing, the share of the picture inside its
  // box that is brighter than `lum` (of 255). Paper is bright and the room is dark, so more than a few hundredths
  // means a card, or something in the air, is behind the type. (Read off the drawn frame, so it needs no knowledge
  // of what is in the scene.)
  w.__under = (lum = 96) => {
    const R = S.stage.renderer, cv = R.domElement, gl = R.getContext(), cb = cv.getBoundingClientRect();
    const kx = cv.width / cb.width, ky = cv.height / cb.height, out = [];
    S.stage.draw();
    for (const n of S.journey.root.querySelectorAll('.jy-cap > *')) {
      if (!n.textContent.trim()) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      let bright = 0, all = 0;
      for (const r of rg.getClientRects()) {
        const x = Math.max(0, Math.round((r.left - cb.left) * kx)), y = Math.max(0, Math.round((cb.bottom - r.bottom) * ky));
        const wd = Math.min(cv.width - x, Math.round(r.width * kx)), ht = Math.min(cv.height - y, Math.round(r.height * ky));
        if (wd < 2 || ht < 2) continue;
        const px = new Uint8Array(wd * ht * 4);
        gl.readPixels(x, y, wd, ht, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let i = 0; i < px.length; i += 16) { all++; if (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] > lum) bright++; }
      }
      if (all) out.push(`${n.className.split(' ')[0]}:${(bright / all).toFixed(3)}`);
    }
    return out;
  };
  w.__sweep = (to = 5.4, by = 0.3) => {
    const res = [];
    for (let i = 0; i < S.stage.state.n; i++) {
      w.__stop(i, 0.4);
      const worst = {};
      for (let a = 0.4; a <= to; a += by) {
        S.journey.dwell = 0;
        w.__ride(by);
        if (S.journey.root.classList.contains('inside')) break;        // the words have stepped back
        for (const row of w.__under()) { const [k, v] = row.split(':'); worst[k] = Math.max(worst[k] || 0, +v); }
      }
      res.push(`${i}: ` + Object.entries(worst).map(([k, v]) => `${k} ${v}`).join(', '));
    }
    return res;
  };
  return w;
}
