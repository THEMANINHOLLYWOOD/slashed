// Step Story (the ride) by hand. For a browser that is not on screen (it runs at about a frame a second, so nothing
// can be judged on its own clock): open /?debug=1&view=story, wait for the stage, then
//
//   const k = await import('/dev/ride-step.js'); k.install();
//   __ride(6);              // run the ride for 6 s and draw
//   __stop(4, 7.5);         // go to stop 5 (they count from 0), run until its act has been on 7.5 s, and draw
//   __page(1, 3);           // turn that stop's book to its second page, run until that page's act has been on 3 s
//   __poke('board');        // touch something on the open page (its key: see __spots()), then __ride() to watch it answer
//   __spots();              // what can be touched on the open page, and where each is on the screen
//   __audit();              // every way two things could meet, paper, metal or what flies (empty when clean)
//   __under();              // how much of the picture under each line of type is paper (it should be next to none)
//   __sweep();              // every page of every stop from its words coming on until the lens goes in: the worst of `__under`
//                           // (`__sweep(5.4, 0.3, 0, 4)`: stops 0 to 3 only, for a big window)
//   __facts();              // every fact of every page, touched and measured the same way (`__facts(96, 0, 4)`: stops
//                           // 0 to 3 only; on a small or slow window the whole ride can outlast one call's patience)
//   __out(true, 4);         // get out of the train at this stop (false: back in); __walk(x, y) taps the set, __turn(az, el, zoom) looks round
//
// Each returns where things stand: the stop, its act's clock, how far the lens has gone in, which shot is on.

export function install(w = window) {
  const S = w.slashed, SP = Object.getPrototypeOf(S.stage), JP = Object.getPrototypeOf(S.journey);
  S.stage.update = () => {};
  S.journey.tick = () => {};
  const step = (dt) => { JP.tick.call(S.journey, dt); SP.update.call(S.stage, dt); };
  const where = () => {
    const st = S.stage.state, j = S.journey, i = Math.max(0, Math.round(st.pos ?? 0));
    const B = st.books ? st.books[Math.min(i, st.books.length - 1)] : null;
    return { shot: S.stage.shotName, key: st.key, at: j.at, pos: +(st.pos ?? 0).toFixed(3), page: B ? B.page : 0, turn: B && B.turn ? +B.turn.t.toFixed(2) : null, act: st.act ? +st.act[i].toFixed(2) : 0, in: +(st.in || 0).toFixed(2), out: j.out, foot: +(st.foot || 0).toFixed(2), walk: st.walk ? [+st.walk.x.toFixed(2), +st.walk.z.toFixed(2)] : null, dwell: +j.dwell.toFixed(2), cap: j.cap.shown, fig: j.$.fig.textContent, spots: st.spotN || 0, cls: j.root.className, cam: S.stage.camPos.toArray().map((v) => +v.toFixed(2)) };
  };
  w.__thaw = () => { delete S.stage.update; delete S.journey.tick; };
  w.__ride = (sec = 1) => { for (let i = 0, n = Math.round(sec * 60); i < n; i++) step(1 / 60); S.stage.draw(); return where(); };
  w.__stop = (i, act = 0, hold = true) => {
    const j = S.journey;
    let guard = 0;
    // (The opening is let finish first: asked to go somewhere while the lens is still coming down onto the mountain,
    // the ride obeys, and what is then measured is that hurry, not the stop.)
    while (S.stage.state.key === 'open' && guard++ < 1800) step(1 / 60);
    j.go(i, 0.6);
    guard = 0;
    while ((Math.abs(j.pos - i) > 0.004 || j.move) && guard++ < 3000) step(1 / 60);
    const st = S.stage.state;
    guard = 0;
    while (st.act[i] < act && guard++ < 6000) { if (hold) j.dwell = 0; step(1 / 60); }
    S.stage.draw();
    return where();
  };
  // Turn the book at the stop the train stands at to page `p` (0 is the first), and run until its act has been on `act` s.
  w.__page = (p, act = 0, hold = true) => {
    const j = S.journey, st = S.stage.state, i = j.at;
    let guard = 0;
    while (guard++ < 4000) {
      const B = st.books[i];
      if (B.page === p && !B.turn && j.pg === p) break;
      if (j.pg !== p && !B.turn) j.page(j.pg + Math.sign(p - j.pg));
      j.dwell = 0;
      step(1 / 60);
    }
    guard = 0;
    while (st.act[i] < act && guard++ < 6000) { if (hold) j.dwell = 0; step(1 / 60); }
    S.stage.draw();
    return where();
  };
  w.__poke = (key) => { S.journey.touch(key); return where(); };
  // Get out of the train at the stop it stands at (or back in), and run `sec` seconds; `__walk(x, y)` taps the set
  // at a point of the screen while out, `__turn(az, el, zoom)` turns the lens as a hand would.
  w.__out = (on = true, sec = 4) => { const j = S.journey; if (on) j.getOut(); else j.getIn(); for (let i = 0, n = Math.round(sec * 60); i < n; i++) { j.idle = 0; step(1 / 60); } S.stage.draw(); return where(); };
  w.__walk = (x, y, sec = 3) => { const j = S.journey, o = j.root.getBoundingClientRect(); j.walk(x + o.left, y + o.top); for (let i = 0, n = Math.round(sec * 60); i < n; i++) { j.idle = 0; step(1 / 60); } S.stage.draw(); return where(); };
  w.__turn = (az = 0, el = 0, zoom = 0, sec = 1.5) => { const j = S.journey; j.turn(az, el, zoom); j.hold = 4; for (let i = 0, n = Math.round(sec * 60); i < n; i++) { j.idle = 0; j.hold = 4; step(1 / 60); } S.stage.draw(); return where(); };
  // Every fact of every page: touch each thing that has one and read `__under` while its words are up. Returns how
  // many were asked and what was wrong: a fact with nothing to touch, words that never came, or paper under them.
  w.__facts = (lum = 96, from = 0, to = 99) => {
    const j = S.journey, bad = [];
    let n = 0;
    for (let i = from; i < Math.min(j.n, to); i++) {
      w.__stop(i, 0.5);
      for (let p = 0; p < j.stops[i].pages.length; p++) {
        if (p) w.__page(p, 0.5);
        w.__ride(3);
        const keys = Object.keys(j.stops[i].pages[p].facts || {}), on = w.__spots().map((q) => q.split(' ')[0]);
        for (const key of keys) {
          n++;
          if (!on.includes(key)) { bad.push(`${i}.${p + 1} ${key}: nothing to touch`); continue; }
          j.dwell = 0; j.touch(key); w.__ride(2.8);
          const u = w.__under(lum), worst = Math.max(...u.map((q) => +q.split(':')[1]));
          if (worst > 0.02 || !j.cap.shown.endsWith(':' + key)) bad.push(`${i}.${p + 1} ${key} [${j.cap.shown}] ${u.join(' ')}`);
          j.fact = null; j.dwell = 0; w.__ride(0.8);
        }
        const extra = on.filter((k) => !keys.includes(k));
        if (extra.length) bad.push(`${i}.${p + 1} touchable but silent: ${extra.join(', ')}`);
      }
    }
    return { n, bad };
  };
  w.__spots = () => { const st = S.stage.state; return st.spots.slice(0, st.spotN).map((q) => `${q.key} ${Math.round(q.x)},${Math.round(q.y)}`); };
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
      // Where the line rests, not where it is on its way in: the page's own transitions run on the real clock, which
      // stands still inside one stepped call, so a line caught mid-entrance would be measured a few pixels low.
      const m = new DOMMatrixReadOnly(getComputedStyle(n).transform), ox = m.m41 || 0, oy = m.m42 || 0;
      let bright = 0, all = 0;
      for (const r of rg.getClientRects()) {
        const x = Math.max(0, Math.round((r.left - ox - cb.left) * kx)), y = Math.max(0, Math.round((cb.bottom - (r.bottom - oy)) * ky));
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
  w.__sweep = (to = 5.4, by = 0.3, from = 0, upto = 99) => {
    const res = [];
    for (let i = from; i < Math.min(S.stage.state.n, upto); i++) {
      w.__stop(i, 0.4);
      for (let p = 0; p < S.stage.state.books[i].n; p++) {
        if (p) w.__page(p, 0.4);
        const worst = {};
        for (let a = 0.4; a <= to; a += by) {
          S.journey.dwell = 0;
          w.__ride(by);
          if (S.journey.root.classList.contains('inside')) break;        // the words have stepped back
          for (const row of w.__under()) { const [k, v] = row.split(':'); worst[k] = Math.max(worst[k] || 0, +v); }
        }
        res.push(`${i}.${p + 1}: ` + Object.entries(worst).map(([k, v]) => `${k} ${v}`).join(', '));
      }
    }
    return res;
  };
  return w;
}
