// Slashed — Story: the further pages of every stop's book.
//
// A stop on the ride is a book of pop-up pages (rails.js, "The book"). Its first page is the stop's own set, built in
// rails.js; the pages that are turned to are built here, with that file's paper and scissors (handed in as `T`), so
// this file can be taken out again: without it a stop simply has the one page.
//
// A page builder is `fn(K, X, s, B)`: the kit, the stop's place on the line, the stop, and the page's own measures.
//   B.zc    where its back row is hinged (just behind the spine; it lies on the underside of the leaf before it)
//   B.hb    how tall a card in row b may stand (it folds back, and must stop short of the spine)
//   B.deep  how tall a card in the back row may stand (it must lie wholly on its leaf)
//   B.page  the page's own data (journey.js, `stopsFor`)
// Row a holds cards up to 1.25 tall, and everything keeps within 2.9 of the stop's middle. It returns the point the
// lens keeps sharp, like the builders in rails.js, and says what a hand can touch with `K.touch`.

export function spreads(T) {
  const {
    THREE, C, ROW, DEG, TAU, FONT, rnd, lerp, clamp, smooth, ease, span,
    rect, poly, disc, dome, gable, arch, blob, tree, pine, cog, star, pinwheel, awning, sawtooth, arm, slung, punch,
    write, course, flow, lamp, FA,
  } = T;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /** The record of the hinge made last (its `kick` tips it back and lets it spring up again). */
  const last = (K) => K.pops[K.pops.length - 1];
  /** A touch that runs down a row of hinges like a hand along railings: each tips a moment after its neighbour. */
  const ripple = (row, from) => (u) => {
    row.forEach((q, j) => {
      const d = Math.abs(j - from), tj = u - d * 0.06;
      if (d) q.kick = tj > 0 ? (0.3 / (1 + 0.25 * d)) * Math.exp(-3 * tj) * Math.abs(Math.sin(7 * tj)) : 0;
    });
  };
  /** Small lights hung over a hinge that go up from `from` when asked (`go(u)`, seconds since): they are hung where
   *  they end and only ever fly between there and where they start, so the hinge's strip as built holds all of them. */
  const puffs = (K, g, n, from, rise, fan, layer = 0) => {
    const list = [];
    for (let k = 0; k < n; k++) {
      const dx = (rnd(k + n * 7, 81) - 0.5) * fan, top = rise * (0.7 + 0.3 * rnd(k + n * 7, 82));
      const m = K.dot(g, 0.05, from[0] + dx, from[1] + top, layer, 'lit', 2.8);
      m.visible = false;
      list.push({ m, dx, top, lag: k * 0.11 });
    }
    return (u) => {
      for (const q of list) {
        const v = clamp((u - q.lag) / 1.1, 0, 1), e = ease.out(v);
        q.m.visible = !K.reduced && v > 0 && v < 1;
        q.m.position.x = from[0] + q.dx * e;
        q.m.position.y = from[1] + q.top * e;
        q.m.scale.setScalar(1.2 * (1 - v * v) + 0.01);
      }
    };
  };

  /** A wall with a round roof: `w` wide, `h` to the eaves, `rise` more to the crown. */
  const vault = (w, h, rise) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h); sh.absellipse(0, h, w / 2, rise, 0, Math.PI, false, 0); sh.closePath(); return sh; };
  /** A wheel with `n` spokes, cut out between them. */
  const spoked = (r, n, rim = 0.1, hub = 0.22, bar = 0.07) => {
    const sh = disc(r), da = TAU / n, ri = r - rim, mh = bar / (2 * hub), mr = bar / (2 * ri);
    for (let i = 0; i < n; i++) {
      const a0 = i * da, a1 = a0 + da, h = new THREE.Path();
      h.moveTo(Math.cos(a0 + mh) * hub, Math.sin(a0 + mh) * hub);
      h.lineTo(Math.cos(a0 + mr) * ri, Math.sin(a0 + mr) * ri);
      h.absarc(0, 0, ri, a0 + mr, a1 - mr, false);
      h.lineTo(Math.cos(a1 - mh) * hub, Math.sin(a1 - mh) * hub);
      h.absarc(0, 0, hub, a1 - mh, a0 + mh, true);
      sh.holes.push(h);
    }
    return sh;
  };
  /** A sign with lines of type on it: [text, how far down (0…1), size, colour, face, weight]. */
  const plate = (K, w, h, base, lines, more) => K.sign(w, h, base, (c, W, H, px) => {
    if (more) more(c, W, H, px);
    for (const [str, y, size, col = 'coal', face = 'mono', weight = 500] of lines) { c.fillStyle = C[col]; write(c, String(str), W / 2, H * y, W * 0.88, px * size, weight, FONT[face]); }
  });
  /** Lamps that run: of a row of lights, the ones a wave `u` (seconds) has reached; `hold` keeps them lit after it. */
  const run = (list, u, gap = 0.09, hold = true) => list.forEach((m, i) => { const v = u - i * gap; m.visible = hold ? v > 0 : v > 0 && v < 0.35; });
  /** A stream of notes down a course and away, the way every stop sends its own. */
  const stream = (K, X, name, keys, o = {}) => {
    const T1 = keys[keys.length - 1][0], n = o.n || 44, every = o.every || 0.12;
    const way = K.airway(name, course(keys), 0, T1, o.room || 0.22, 0.2);
    K.flock(n, o.cut || 'bill', (a, t, put) => flow(put, a, { n, path: way, T: T1, X, from: o.from ?? 0.8, every, spread: o.spread ?? 0.18, gather: 0, tumble: o.tumble ?? 1, loop: n * every }));
  };
  /** A fountain of notes: from `at` on, every `period`, a hand of them goes up from a point, fans out and turns over
   *  on the way down in front of it, gone before it lands. */
  const fountain = (K, X, name, from, o = {}) => {
    const { n = 42, at = 1, period = 3.1, rise = 1.5, fan = 1.2, fwd = 0.9, life = 2.5 } = o;
    const shot = (k, g, out) => {
      const r1 = rnd(k, 51) * 2 - 1, r2 = rnd(k, 52), r3 = rnd(k, 53);
      out[0] = from[0] + r1 * fan * (1 - Math.exp(-2.2 * g));
      out[1] = from[1] + (rise + 0.5 * r3) * (1 - Math.exp(-3.4 * g)) - 0.4 * Math.pow(Math.max(0, g - 0.6), 1.6);
      out[2] = from[2] + fwd * (0.6 + 0.6 * r2) * smooth(0.4, 1.8, g);
      return out;
    };
    K.airway(name, (t, out) => shot(7, t, out), 0, life, 0.18, 0.25);
    K.flock(n, 'bill', (a, t, put) => {
      for (let k = 0; k < n; k++) {
        const tt = a - at - rnd(k, 54) * 0.22;
        if (tt <= 0) continue;
        const g = tt % period;
        if (g >= life) continue;
        shot(k + 97 * Math.floor(tt / period), g, FA);
        const r1 = rnd(k, 55) - 0.5, r2 = rnd(k, 56);
        put(k, X + FA[0], FA[1] + Math.sin(g * (5 + 4 * r2) + k) * 0.04, FA[2], r1 * 6 + g * (2 + 3 * r2), g * (4 + 4 * r2), r1 * 4 + g * 3, smooth(0, 0.1, g) * (1 - smooth(life * 0.7, life, g)));
      }
    });
  };
  /** A block with rows of windows cut in it and light behind that climbs from the street (`at` seconds in). */
  const block = (K, g, w, h, spec, at, o = {}) => {
    const cols = o.cols || Math.max(1, Math.round(w / 0.36)), holes = [], dx = w / cols;
    for (let y = o.y0 ?? 0.3; y < h - 0.3; y += o.dy || 0.36) for (let c = 0; c < cols; c++) holes.push(rect(dx * 0.5, o.wh || 0.2, (c - (cols - 1) / 2) * dx + (o.x || 0), y));
    const light = K.climb(K.lit(g, w - 0.12, h - 0.2, o.x || 0, 0.08, 0, 'lit', o.k || 1.5), at, o.dur || 0.6);
    K.put(g, K.card(punch(rect(w, h, o.x || 0), holes), spec));
    return light;
  };

  // ---------------------------------------------------------------- departure

  // Page 2, the ticket hall: a ticket for every month, as tall as the cards it issued; the departures board behind
  // them turns up the four busiest; the shed stands at the back, and the cards come out of its middle bay.
  // Clearance: twelve tickets share row a, 0.44 apart and 0.34 wide, 1.14 at the tallest. The board (row b) is 3.5
  // wide between two lamps hinged 2.55 out, and stands 1.67. The shed (back row) is 5.3 wide and 2.55 to its finial.
  function departMonths(K, X, s, B) {
    const P = B.page, v = P.months || new Array(12).fill(0.5), peak = P.peak ?? 0;
    const row = [];
    v.forEach((k, m) => {
      const h = 0.42 + 0.72 * clamp(k), x = (m - 5.5) * 0.44, g = K.pop(X + x, ROW.a, 'ticket');
      row.push(last(K));
      K.put(g, K.printed(punch(rect(0.34, h), [disc(0.045, 0, h - 0.1)]), [-0.17, 0, 0.34, h], m === peak ? 'gold' : m % 2 ? 'cream' : 'bone', (c, W, H, px) => {
        c.strokeStyle = C.slate; c.lineWidth = px * 0.012; c.strokeRect(px * 0.03, px * 0.03, W - px * 0.06, H - px * 0.06);
        c.setLineDash([px * 0.02, px * 0.02]); c.beginPath(); c.moveTo(px * 0.03, H - px * 0.2); c.lineTo(W - px * 0.03, H - px * 0.2); c.stroke(); c.setLineDash([]);
        c.fillStyle = C.coal; write(c, MON[m].toUpperCase(), W / 2, H - px * 0.11, W * 0.76, px * 0.1, 600, FONT.mono);
        if (h > 0.62) { c.fillStyle = C.slate; write(c, String(P.counts ? P.counts[m] : ''), W / 2, H - px * 0.33, W * 0.8, px * 0.13, 400, FONT.display); }
      }));
      K.touch('m' + m, [x, h + 0.06, ROW.a], { pop: g, fn: ripple(row, m) });
    });

    const b = K.pop(X, ROW.b, 'departures board');
    K.put(b, K.card(rect(0.08, 0.56, -1.5), 'coal'));
    K.put(b, K.card(rect(0.08, 0.56, 1.5), 'coal'));
    K.put(b, K.sign(3.5, 1.15, 'coal', (c, W, H, px) => {
      c.fillStyle = C.rust; write(c, 'DEPARTURES', W / 2, H * 0.12, W * 0.5, px * 0.1, 600, FONT.mono);
      c.fillStyle = C.slate; c.fillRect(W * 0.04, H * 0.21, W * 0.92, px * 0.008);
    }), 0, 0.52, 1);
    // The four busiest months, a flap each: they turn up one after another (a flap is hung by its foot and only ever
    // stands shorter than it was cut).
    const best = v.map((k, m) => [k, m]).sort((p, q) => q[0] - p[0]).slice(0, 4);
    const flaps = best.map(([, m], i) => K.put(b, K.sign(3.1, 0.19, i ? 'night' : 'slate', (c, W, H, px) => {
      c.fillStyle = i ? C.cream : C.bone; c.textAlign = 'left'; write(c, MON[m].toUpperCase(), W * 0.03, H * 0.54, W * 0.3, px * 0.12, 600, FONT.mono);
      c.textAlign = 'right'; write(c, P.counts ? `${P.counts[m]} CARDS` : '', W * 0.97, H * 0.54, W * 0.5, px * 0.12, 500, FONT.mono);
      c.fillStyle = C.rust; for (let x = 0.2; x < 0.62; x += 0.035) c.fillRect(W * x, H * 0.5, px * 0.012, px * 0.012);
    }), 0, 0.52 + 0.92 - (i + 1) * 0.215, 2));
    const turnUp = (u) => flaps.forEach((m, i) => { m.scale.y = K.reduced ? 1 : Math.max(0.02, ease.out(span(u, i * 0.2, 0.34))); });
    K.act((a) => turnUp(a - 0.55));
    K.touch('board', [0, 1.72, ROW.b], { pop: b, fn: (u) => { if (u < 1.6) turnUp(u - 0.12); } });
    lamp(K, X - 2.55, ROW.b, 1.25); lamp(K, X + 2.55, ROW.b, 1.25);

    const shed = K.pop(X, B.zc, 'train shed');
    const bays = [-1.75, 0, 1.75], lights = bays.map((x, i) => K.climb(K.lit(shed, 1.3, 1.5, x, 0.04), 0.5 + i * 0.25, 0.7));
    K.put(shed, K.card(punch(poly([[-2.65, 0], [2.65, 0], [2.65, 1.75], [1.75, 2.3], [0.9, 1.9], [0, 2.4], [-0.9, 1.9], [-1.75, 2.3], [-2.65, 1.75]]), bays.map((x) => arch(1.2, 1.5, x, 0))), 'slate/grid/night/3'));
    K.put(shed, K.card(rect(5.3, 0.08, 0, 1.62), 'coal'), 0, 0, 1);
    K.put(shed, K.card(rect(0.03, 0.26, 0, 2.3), 'bone'), 0, 0, 1);
    K.put(shed, K.card(disc(0.2, 0, 1.98), 'gold'), 0, 0, 1);
    // (Touched, the bays' lights run along the shed and back.)
    K.touch('shed', [0, 2.5, B.zc], { pop: shed, fn: (u) => lights.forEach((m, i) => { m.visible = u > 1.5 || Math.sin((u * 2.2 - i * 0.33) * TAU) > -0.2; }) });

    // …and the cards come out of the middle bay: up over the board (2.5 where it stands 1.67), across the line high
    // over the train, and away down it.
    const out = K.airway('cards from the shed', course([[0, 0, 0.75, B.zc + 0.55], [0.6, 0.1, 2.0, -3.6], [1.2, 0.5, 2.55, -2.5], [2.0, 2.3, 2.3, -0.9], [2.9, 5.0, 2.5, 0.1], [3.8, 9.4, 3.4, 0.6]]), 0, 3.8, 0.28, 0.3);
    K.flock(40, 'slip', (a, t, put) => flow(put, a, { n: 40, path: out, T: 3.8, X, from: 1.3, every: 0.15, spread: 0.3, gather: 0, tumble: 0.42, loop: 40 * 0.15 }));
    return [0, 0.95, ROW.b];
  }

  // Page 3, the card works: a press with its flywheel stamps them out, the belt carries them along the front, the
  // stack behind lets go a round of light with every stroke, and at the belt's end they take to the air.
  // Clearance: the belt (row a) is 4.7 long and 0.5 to the tops of its cards. The press (row b, 1.2 up the line) is
  // 1.9 wide and 1.54 tall with its wheel; the stack (1.75 down it) is 0.5 wide, 1.5 tall, and its lights go no
  // higher than 1.85. The works at the back are 5.2 wide under a saw-tooth roof, 2.35 at the teeth.
  function departWorks(K, X, s, B) {
    const belt = K.pop(X + 0.1, ROW.a, 'belt');
    for (const x of [-2.1, -0.7, 0.7, 2.1]) K.put(belt, K.card(rect(0.07, 0.2, x), 'coal'));
    K.put(belt, K.card(rect(4.7, 0.11, 0, 0.2), 'coal/stripes/slate/9'), 0, 0, 1);
    const rollers = [-2.28, 2.28].map((x) => K.spin(K.put(belt, K.card(cog(0.1, 8, 0.22), 'gold'), x, 0.255, 2), -3));
    // The cards ride the belt down the line, eight of them, each grown from nothing at the press's mouth and gone
    // again at the far roller (where the loose ones take off).
    const riders = [];
    for (let k = 0; k < 8; k++) riders.push(K.put(belt, K.card(rect(0.26, 0.17, 0, 0), 'gold'), -2.05 + k * 0.58, 0.32, 2));
    let run = 0, boost = 0;
    K.act((a, t) => {
      run = K.reduced ? 0 : t * 0.5 + boost;
      riders.forEach((m, k) => {
        const u = ((k / 8 + run * 0.25) % 1 + 1) % 1;
        m.position.x = lerp(-2.05, 2.05, u);
        m.scale.setScalar(Math.max(0.02, smooth(0, 0.07, u) * (1 - smooth(0.93, 1, u))));
      });
    });
    K.touch('belt', [0.1, 0.62, ROW.a], { pop: belt, fn: (u, dt) => { boost += 2.6 * Math.exp(-1.4 * u) * dt; for (const r of rollers) r.rotation.z -= 14 * Math.exp(-1.4 * u) * dt; } });

    const press = K.pop(X - 1.2, ROW.b, 'press');
    K.on(K.lit(press, 0.74, 0.5, -0.3, 0.2), 0.3);
    K.put(press, K.card(punch(poly([[-0.95, 0], [0.95, 0], [0.95, 0.95], [0.3, 0.95], [0.3, 1.38], [-0.95, 1.38]]), [rect(0.66, 0.42, -0.3, 0.24)]), 'cream/brick/slate/4'));
    K.put(press, K.card(rect(1.0, 0.09, -0.45, 1.38), 'coal'), 0, 0, 1);
    const wheel = K.spin(K.put(press, K.card(cog(0.44, 12, 0.16), 'gold'), 0.46, 1.1, 1), 1.1, (a) => 1 + 6 * smooth(0.2, 0.7, a) * Math.exp(-Math.max(0, a - 0.7) * 0.8));
    K.put(press, K.card(disc(0.09), 'coal'), 0.46, 1.1, 2);
    // The head: it comes down on every stroke and goes back up to where it was cut, never higher.
    const head = K.put(press, K.card(poly([[-0.24, 0], [0.24, 0], [0.24, 0.16], [0.06, 0.16], [0.06, 0.5], [-0.06, 0.5], [-0.06, 0.16], [-0.24, 0.16]]), 'coal'), -0.3, 0.52, 2);
    const stroke = (u) => 0.26 * Math.pow(Math.abs(Math.sin(Math.PI * u)), 6);
    let hits = 9;
    K.act((a, t) => { head.position.y = 0.52 - (K.reduced ? 0 : Math.min(0.3, stroke(a * 0.8 + 0.5) + (hits < 2.2 ? stroke(hits * 2.4) : 0))); });
    K.touch('press', [-1.45, 1.52, ROW.b], { pop: press, fn: (u, dt) => { hits = u; wheel.rotation.z += 9 * Math.exp(-1.3 * u) * dt; } });

    const stack = K.pop(X + 1.75, ROW.b, 'stack');
    K.put(stack, K.card(poly([[-0.25, 0], [0.25, 0], [0.17, 1.5], [-0.17, 1.5]]), 'slate/bars/night/3'));
    K.put(stack, K.card(rect(0.42, 0.08, 0, 1.42), 'coal'), 0, 0, 1);
    const smoke = puffs(K, stack, 6, [0, 1.5], 0.3, 0.5);
    K.act((a) => smoke(a > 0 ? (a + 0.35) % 2.5 : 9));
    const more = puffs(K, stack, 6, [0, 1.5], 0.3, 0.5, 1);
    K.touch('stack', [1.75, 1.62, ROW.b], { pop: stack, fn: (u) => more(u * 1.4) });

    const hall = K.pop(X, B.zc, 'works');
    const win = [-2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1];
    win.forEach((x, i) => K.climb(K.lit(hall, 0.42, 0.95, x, 0.42, 0, 'lit', 1.4), 0.6 + i * 0.1, 0.5));
    K.put(hall, K.card(punch(sawtooth(5.2, 1.85, 5, 0.5), win.map((x) => rect(0.34, 0.85, x, 0.5))), 'cream/pin/slate/4'));
    K.put(hall, K.card(rect(5.2, 0.1, 0, 1.6), 'coal'), 0, 0, 1);
    K.put(K.pop(X - 2.75, ROW.b, 'tree'), K.card(tree(0.3, 0.5), 'night/scales/cobalt/3'));
    K.touch('works', [-1.4, 2.42, B.zc], { pop: hall });

    // …and off the belt's end they go: up from the far roller, out over the line ahead of the engine, and away.
    const off = K.airway('cards off the belt', course([[0, 2.45, 0.78, -0.95], [0.5, 2.95, 1.25, -0.9], [1.1, 3.9, 1.9, -0.5], [1.9, 5.8, 2.3, 0.2], [2.9, 9.6, 3.2, 0.7]]), 0, 2.9, 0.2, 0.3);
    K.flock(30, 'slip', (a, t, put) => flow(put, a, { n: 30, path: off, T: 2.9, X, from: 0.9, every: 0.26, spread: 0.2, gather: 0, tumble: 0.5, loop: 30 * 0.26 }));
    return [-0.6, 0.9, ROW.b];
  }

  // ---------------------------------------------------------------- volume

  // Page 2, the two years (or the year's two halves) as towers side by side, the taller with its pennant up; steps
  // rise along the front; and behind, a balloon goes up on its rope.
  // Clearance: the towers (row b) are 1.3 wide, 2.2 apart, 1.95 at most and the pennant 0.3 more: short of the spine.
  // The five steps (row a) are 0.6 wide, 1.0 apart, 1.0 at most. The balloon (back row) is 2.2 across and 3.3 tall
  // where it is cut; it only ever rides lower on its rope.
  function volumePair(K, X, s, B) {
    const P = B.page, pair = P.pair || [{ label: 'BEFORE', v: 0.6 }, { label: 'NOW', v: 1 }], top = Math.max(pair[0].v, pair[1].v, 1e-6);
    const lights = [];
    let flag = null, lift = 9;
    pair.forEach((q, i) => {
      const h = 0.6 + 1.35 * clamp(q.v / top), x = i ? 1.1 : -1.1, g = K.pop(X + x, ROW.b, i ? 'this year' : 'last year');
      lights.push(block(K, g, 1.3, h, i ? 'gold' : 'slate/pin/night/5', 0.5 + i * 0.5, { cols: 4, k: i ? 2.4 : 1.2, dur: 0.9 }));
      K.put(g, plate(K, 1.1, 0.24, i ? 'coal' : 'night', [[q.label, 0.54, 0.12, i ? 'bone' : 'cream', 'mono', 600]]), 0, 0.03, 1);
      if (i) {
        K.put(g, K.card(rect(0.03, 0.32, 0, h), 'bone'), 0, 0, 1);
        flag = K.put(g, K.card(poly([[0.015, h + 0.15], [0.26, h + 0.225], [0.015, h + 0.3]]), 'orange'), 0, 0, 2);
        K.act((a) => { flag.position.y = K.reduced ? 0 : -0.16 * (1 - ease.out(span(a, 1.7, 0.6))) - (lift < 1.2 ? 0.16 * (1 - ease.out(span(lift, 0.25, 0.6))) : 0); });
        K.touch('now', [x, h + 0.36, ROW.b], { pop: g, fn: (u) => { lift = u; const m = lights[1]; m.scale.y = Math.max(0.02, ease.out(span(u, 0.1, 0.8))); m.position.y = 0.08 + (m.geometry.parameters.height * m.scale.y) / 2; } });
      } else {
        K.touch('last', [x, h + 0.08, ROW.b], { pop: g, fn: (u) => { lights[0].visible = u > 1.3 || Math.sin(u * 34) > -0.3; } });
      }
    });
    [0.3, 0.45, 0.62, 0.8, 1.0].forEach((h, k) => {
      const g = K.pop(X + (k - 2) * 1.0, ROW.a, 'step', -1, 0.25 + k * 0.16);
      K.put(g, K.card(rect(0.6, h), ['night/bars/slate/6', 'slate/bars/night/6', 'cobalt/bars/slate/6', 'sky/bars/cobalt/6', 'gold'][k]));
      if (k === 4) K.on(K.dot(g, 0.05, 0, h - 0.12, 0, 'lit', 2.6), 1.4);
    });
    const bal = K.pop(X + 0.1, B.zc, 'balloon', -1, 0.9);
    K.put(bal, K.card(rect(0.025, 0.5), 'bone'));
    const parts = [
      K.put(bal, K.card(disc(1.1, 0, 2.2), 'orange/stripes/rust/1.6'), 0, 0, 1),
      K.put(bal, K.card(poly([[-0.62, 1.3], [0.62, 1.3], [0.2, 0.74], [-0.2, 0.74]]), 'gold'), 0, 0, 0),
      K.put(bal, K.card(rect(0.44, 0.3, 0, 0.44), 'coal/check/slate/9'), 0, 0, 1),
    ];
    let bob = 9;
    K.act((a, t) => {
      const y = K.reduced ? 0 : -0.38 * (1 - ease.out(span(a, 1.2, 2.4))) + 0.03 * (Math.sin(t * 0.9) - 1) - (bob < 3 ? 0.2 * Math.exp(-1.2 * bob) * Math.abs(Math.sin(3.2 * bob)) : 0);
      for (const m of parts) m.position.y = y;
    });
    K.touch('balloon', [0.1, 3.36, B.zc], { pop: bal, fn: (u) => { bob = u; } });
    // …and notes go up the face of the taller tower, over its pennant, and away down the line.
    stream(K, X, 'notes up the tower', [[0, 1.1, 0.35, -1.95], [0.9, 1.1, 2.75, -1.95], [1.6, 2.4, 2.9, -1.3], [2.5, 5.2, 2.6, 0.1], [3.5, 9.4, 3.3, 0.6]], { n: 40, every: 0.13, from: 1.1 });
    return [0, 1.2, ROW.b];
  }

  // Page 3, by wire: a cableway across the front of the bank, its car riding the cable; a vault and its strongboxes
  // stand before it.
  // Clearance: the cableway (row b) is 4.6 between its pylons and 1.78 tall; the car hangs from the cable and keeps
  // between the pylons. The vault (row a, 1.55 up the line) is 1.1 wide and 1.0 tall; the strongboxes (1.55 down it)
  // 0.9 wide, 0.9 tall. The bank (back row) is 4.7 wide and 2.95 to its ridge.
  function volumeWires(K, X, s, B) {
    const way = K.pop(X, ROW.b, 'cableway');
    for (const x of [-2.1, 2.1]) K.put(way, K.card(poly([[x - 0.24, 0], [x - 0.05, 1.78], [x + 0.05, 1.78], [x + 0.24, 0], [x + 0.13, 0], [x, 1.2], [x - 0.13, 0]]), 'coal'));
    K.put(way, K.card(slung(-2.1, 2.1, 1.74, 0.3, 0.025), 'bone'), 0, 0, 1);
    const car = [
      K.put(way, K.card(rect(0.03, 0.26, 0, 0.3), 'bone'), -1.7, 0.9, 2),
      K.put(way, K.card(punch(rect(0.56, 0.34), [rect(0.13, 0.13, -0.15, 0.13), rect(0.13, 0.13, 0.15, 0.13)]), 'gold'), -1.7, 0.9, 2),
    ];
    const glow = K.dot(way, 0.04, -1.7, 0.9, 2, 'lit', 2.6);
    let dash = 9;
    K.act((a, t) => {
      const ride = K.reduced ? 0.5 : 0.5 - 0.5 * Math.cos(a * 0.75 + (dash < 2.4 ? Math.PI * 2 * ease.inOut(dash / 2.4) : 0));
      const x = lerp(-1.7, 1.7, ride), w = (x + 2.1) / 4.2, y = 1.74 - 0.3 * 4 * w * (1 - w) - 0.59;
      for (const m of car) m.position.set(x, y, m.position.z);
      glow.position.set(x, y + 0.2, glow.position.z);
    });
    K.touch('car', [0, 1.05, ROW.b], { pop: way, fn: (u) => { dash = u; } });

    const vault0 = K.pop(X - 1.55, ROW.a, 'vault');
    K.put(vault0, K.card(rect(1.1, 1.0), 'slate/grid/night/5'));
    K.put(vault0, K.card(disc(0.4, 0, 0.5), 'gold'), 0, 0, 1);
    const wheel = K.spin(K.put(vault0, K.card(cog(0.2, 6, 0.34), 'coal'), 0, 0.5, 2), 0.5, (a) => 1 + 9 * smooth(0.3, 0.8, a) * Math.exp(-Math.max(0, a - 0.8) * 1.1));
    K.touch('vault', [-1.55, 1.08, ROW.a], { pop: vault0, fn: (u, dt) => { wheel.rotation.z += 12 * Math.exp(-1.4 * u) * dt; } });
    const boxes = K.pop(X + 1.55, ROW.a, 'strongboxes');
    [[0.9, 0.32, 0], [0.7, 0.3, 0.32], [0.5, 0.28, 0.62]].forEach(([w, h, y], i) => {
      K.put(boxes, K.card(rect(w, h, 0, y), i % 2 ? 'cobalt/bars/slate/7' : 'slate/bars/night/7'));
      K.on(K.dot(boxes, 0.035, 0, y + h / 2, 0, 'lit', 2.4), 0.5 + i * 0.25);
    });

    const bank = K.pop(X, B.zc, 'bank');
    const cols = [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75], lights = cols.map((x, i) => K.climb(K.lit(bank, 0.44, 1.56, x, 0.26), 0.7 + i * 0.12, 0.6));
    K.put(bank, K.card(punch(gable(4.4, 2.2, 0.75, 0.15), cols.map((x) => arch(0.36, 1.5, x, 0.3))), 'cream/pin/slate/4'));
    K.put(bank, K.card(rect(4.7, 0.12, 0, 2.2), 'coal'), 0, 0, 1);
    K.put(bank, K.card(disc(0.2, 0, 2.55), 'gold'), 0, 0, 1);
    K.touch('bank', [0, 3.0, B.zc], { pop: bank, fn: (u) => lights.forEach((m, i) => { m.visible = u > 1.6 || Math.sin((u * 2 - i * 0.16) * TAU) > -0.25; }) });
    // …and the money rides the wire: along the cable in front of it, and off down the line.
    stream(K, X, 'notes along the wire', [[0, -2.1, 1.95, -2.0], [1.3, 0, 1.75, -2.0], [2.5, 2.2, 2.0, -1.9], [3.3, 4.6, 2.3, -0.5], [4.4, 9.2, 3.2, 0.5]], { n: 40, every: 0.13, from: 0.9 });
    return [0, 1.1, ROW.b];
  }

  // ---------------------------------------------------------------- the biggest day

  // Page 2, the fairground: a high striker whose puck goes all the way to the bell, a mallet beside it, a striped
  // tent, and the big wheel turning behind.
  // Clearance: the striker (row b, 0.9 up the line) is 0.9 at its foot and 2.73 to the top of its bell. The mallet
  // (row a, 2.05 up) is 0.7 across its pad and 1.1 at the top of its swing. The tent (row b, 1.5 down) is 2.1 across its eaves
  // and 2.35 to its flag. The footlights (row a) are 2.7 long. The wheel (back row) is 3.2 across on a 2.2 frame, 3.62 tall.
  function spikeStriker(K, X, s, B) {
    const st = K.pop(X - 0.9, ROW.b, 'high striker');
    K.put(st, K.card(rect(0.9, 0.22), 'coal'));
    K.put(st, K.card(rect(0.34, 2.12, 0, 0.22), 'cream/bars/slate/7'));
    K.put(st, K.card(disc(0.19, 0, 2.54), 'gold'), 0, 0, 1);
    const ring = K.dot(st, 0.07, 0, 2.54, 1, 'lit', 3);
    const puck = K.put(st, K.card(rect(0.3, 0.09), 'gold'), 0, 2.2, 1);
    // The puck: sent up by the mallet every three seconds, it rings the bell and drops back. (It is cut at the top.)
    const fly = (g) => (g < 0 ? 0 : g < 0.32 ? ease.out(g / 0.32) : g < 0.55 ? 1 : Math.max(0, 1 - Math.pow((g - 0.55) / 0.7, 2)));
    let again = 9;
    const hit = (a) => Math.max(fly(((a - 0.9) % 3 + 3) % 3 - (a < 0.9 ? 9 : 0)), again < 2 ? fly(again - 0.1) : 0);
    K.act((a) => { const k = K.reduced ? 1 : hit(a); puck.position.y = 0.3 + 1.9 * k; ring.visible = !K.reduced && k > 0.985; });
    K.touch('striker', [-0.9, 2.82, ROW.b], { pop: st, fn: (u) => { again = u; } });
    // The mallet stands on the striker's pad, raised; it comes down on the pad as the puck leaves and is lifted again
    // (it is cut at the top of its swing, and only ever sits lower).
    const mal = K.pop(X - 2.05, ROW.a, 'mallet');
    K.put(mal, K.card(rect(0.7, 0.1), 'coal'));
    const hammer = K.put(mal, K.card(poly([[-0.03, 0], [0.03, 0], [0.03, 0.5], [0.2, 0.5], [0.2, 0.74], [-0.2, 0.74], [-0.2, 0.5], [-0.03, 0.5]]), 'bone'), 0, 0.36, 1);
    K.act((a) => { const g = ((a - 0.9) % 3 + 3) % 3; hammer.position.y = 0.36 - (K.reduced || a < 0.5 ? 0 : 0.26 * (g > 2.86 ? smooth(2.86, 3, g) : 1 - smooth(0.02, 0.7, g)) + (again < 1 ? 0.26 * (1 - smooth(0.05, 0.7, again)) : 0)); });

    const tent = K.pop(X + 1.5, ROW.b, 'tent');
    K.on(K.lit(tent, 0.5, 0.74, 0, 0.02), 0.5);
    K.put(tent, K.card(punch(gable(1.9, 0.95, 0.95, 0.1), [arch(0.44, 0.72, 0, 0)]), 'cream/stripes/slate/4'));
    const hem = K.put(tent, K.card(awning(2.1, 0.12, 9), 'gold'), 0, 0.99, 1);
    K.put(tent, K.card(rect(0.03, 0.45, 0, 1.9), 'bone'), 0, 0, 1);
    K.put(tent, K.card(poly([[0.015, 2.14], [0.26, 2.245], [0.015, 2.35]]), 'orange'), 0, 0, 2);
    K.touch('tent', [1.5, 2.42, ROW.b], { pop: tent, fn: (u) => { hem.scale.y = 1 - 0.55 * Math.exp(-2.4 * u) * Math.abs(Math.sin(9 * u)); } });
    const foot = K.pop(X + 1.35, ROW.a, 'footlights');
    K.put(foot, K.card(rect(2.7, 0.14), 'coal'));
    const lamps = [];
    for (let k = 0; k < 9; k++) lamps.push(K.dot(foot, 0.04, (k - 4) * 0.3, 0.07, 0, 'cream', 2.4));
    K.act((a) => lamps.forEach((m, k) => { m.visible = K.reduced || (a > 0.3 + k * 0.08 && Math.sin(a * 5 - k * 0.8) > -0.6); }));

    const big = K.pop(X + 0.2, B.zc, 'big wheel', -1, 0.5);
    K.put(big, K.card(poly([[-1.1, 0], [-0.92, 0], [0, 1.9], [0.92, 0], [1.1, 0], [0.07, 2.1], [-0.07, 2.1]]), 'coal'));
    const wheel = K.spin(K.put(big, K.card(spoked(1.6, 8, 0.11, 0.26, 0.08), 'bone'), 0, 2.02, 1), 0.3, (a) => 1 + 3 * Math.exp(-Math.max(0, a - 0.8) * 0.7));
    for (let k = 0; k < 8; k++) { const m = K.dot(big, 0.085, 0, 0, 0, k % 2 ? 'lit' : 'cream', 2.2), a = (k + 0.5) * TAU / 8; wheel.add(m); m.position.set(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0.04); }
    K.put(big, K.card(disc(0.16), 'gold'), 0, 2.02, 2);
    K.touch('wheel', [0.2, 3.7, B.zc], { pop: big, fn: (u, dt) => { wheel.rotation.z += 3.2 * Math.exp(-0.9 * u) * dt; } });
    // …and every time the bell rings a hand of notes goes up from it.
    fountain(K, X, 'notes off the bell', [-0.9, 2.95, -2.1], { at: 1.25, period: 3, rise: 0.9, fan: 1.0, fwd: 1.0, life: 2.3, n: 36 });
    return [-0.3, 1.5, ROW.b];
  }

  // Page 3, the month on the wall: its calendar with the day ringed, the week around it as seven blocks along the
  // front (each as tall as its day), and three stars turning on their sticks behind.
  // Clearance: the calendar (row b) is 3.0 wide on its easel and 2.47 tall, between two lamps hinged 2.4 out. The
  // seven days (row a) are 0.46 wide, 0.62 apart, 1.12 at most. The stars (back row) turn inside 0.55 of their
  // sticks' tops: 1.9 apart, the tallest 3.75.
  function spikeCalendar(K, X, s, B) {
    const P = B.page, cal = P.cal || { title: 'THE MONTH', first: 0, days: 30, day: 15 }, week = P.week || [];
    const calendar = K.pop(X, ROW.b, 'calendar');
    K.put(calendar, K.card(rect(0.07, 0.5, -1.2), 'coal'));
    K.put(calendar, K.card(rect(0.07, 0.5, 1.2), 'coal'));
    const cw = 3.0, ch = 2.0, rows = Math.ceil((cal.first + cal.days) / 7), gy = (r) => 0.36 + (r + 0.5) * (0.6 / rows), gx = (c) => (c + 0.5) / 7;
    K.put(calendar, K.sign(cw, ch, 'cream', (c, W, H, px) => {
      c.fillStyle = C.coal; c.fillRect(0, 0, W, H * 0.2);
      c.fillStyle = C.bone; write(c, cal.title, W / 2, H * 0.105, W * 0.8, px * 0.2, 600, FONT.mono);
      'SMTWTFS'.split('').forEach((ch2, k) => { c.fillStyle = C.rust; write(c, ch2, W * gx(k), H * 0.29, W * 0.1, px * 0.1, 600, FONT.mono); });
      for (let d = 1; d <= cal.days; d++) {
        const i = cal.first + d - 1, x = W * gx(i % 7), y = H * gy(Math.floor(i / 7));
        if (d === cal.day) { c.fillStyle = C.coal; c.beginPath(); c.arc(x, y, px * 0.15, 0, TAU); c.fill(); }
        c.fillStyle = d === cal.day ? C.bone : C.slate; write(c, String(d), x, y + px * 0.008, W * 0.1, px * (d === cal.day ? 0.15 : 0.11), d === cal.day ? 600 : 400, FONT.mono);
      }
    }), 0, 0.47, 1);
    const i0 = cal.first + cal.day - 1, mark = K.dot(calendar, 0.2, cw * (gx(i0 % 7) - 0.5), 0.47 + ch * (1 - gy(Math.floor(i0 / 7))), 1, 'lit', 0.7);
    let flash = 9;
    K.act((a, t) => { mark.visible = !K.reduced && a > 1.1 && (flash < 1.6 ? Math.sin(flash * 30) > 0 : Math.sin(t * 3.2) > -0.2); });
    K.touch('cal', [0, 2.55, ROW.b], { pop: calendar, fn: (u) => { flash = u; } });
    lamp(K, X - 2.4, ROW.b, 1.3); lamp(K, X + 2.4, ROW.b, 1.3);

    const row = [];
    for (let k = 0; k < 7; k++) {
      const d = week[k] || { d: '', v: 0.4, hot: false, n: '' }, h = 0.3 + 0.82 * clamp(d.v), x = (k - 3) * 0.62, g = K.pop(X + x, ROW.a, 'day');
      row.push(last(K));
      K.put(g, K.printed(rect(0.46, h), [-0.23, 0, 0.46, h], d.hot ? 'gold' : k % 2 ? 'slate' : 'night', (c, W, H, px) => {
        c.fillStyle = d.hot ? C.coal : C.cream; write(c, d.d, W / 2, H - px * 0.12, W * 0.8, px * 0.13, 600, FONT.mono);
        if (h > 0.6) { c.fillStyle = d.hot ? C.coal : C.sky; write(c, d.n, W / 2, H - px * 0.34, W * 0.84, px * 0.13, 400, FONT.display); }
      }));
      if (d.hot) K.on(K.dot(g, 0.045, 0, h - 0.1, 0, 'lit', 2.8), 1.2);
      K.touch('d' + k, [x, h + 0.06, ROW.a], { pop: g, fn: ripple(row, k) });
    }
    const stars = [];
    [[-1.9, 2.0, 'orange'], [0.1, 3.2, 'gold'], [1.95, 2.6, 'cream']].forEach(([x, h, ink], i) => {
      const g = K.pop(X + x, B.zc, 'star', -1, 0.7 + i * 0.2);
      K.put(g, K.card(rect(0.04, h), 'bone'));
      stars.push(K.spin(K.put(g, K.card(star(0.55, 0.26, 8), ink), 0, h, 1), (i % 2 ? -1 : 1) * 0.7, (a) => 1 + 6 * Math.exp(-Math.max(0, a - 1.2) * 0.9)));
      if (i === 1) K.touch('stars', [x, h + 0.6, B.zc], { pop: g, fn: (u, dt) => stars.forEach((m, j) => { m.rotation.z += (j % 2 ? -1 : 1) * 10 * Math.exp(-1.2 * u) * dt; }) });
    });
    // …and the day itself throws its takings in the air, from behind the calendar.
    fountain(K, X, 'the day in the air', [0, 2.72, -2.1], { at: 1.3, period: 3.4, rise: 0.8, fan: 1.6, fwd: 0.95, life: 2.4, n: 44 });
    return [0, 1.3, ROW.b];
  }

  // ---------------------------------------------------------------- main street

  // Page 2, the market: a stall for each kind of spend, as tall as its share, crates stacked before it; the market
  // hall behind.
  // Clearance: five stalls share row b, 1.12 apart and 1.0 across their awnings, 1.86 at most with their boards.
  // Their crates (row a) are 0.4 wide and 0.84 at most; a lamp stands either end, 2.86 out. The hall (back row) is
  // 5.2 wide and 2.75 to its finial.
  function vendorsMarket(K, X, s, B) {
    const P = B.page, mix = (P.mix || []).slice(0, 5), top = Math.max(...mix.map((m) => m.share), 1e-6);
    const row = [], hems = [];
    mix.forEach((m, k) => {
      const v = clamp(m.share / top), h = 0.8 + 0.62 * v, x = (k - (mix.length - 1) / 2) * 1.12, g = K.pop(X + x, ROW.b, 'stall');
      row.push(last(K));
      K.put(g, K.card(rect(0.05, h + 0.2, -0.42), 'coal'));
      K.put(g, K.card(rect(0.05, h + 0.2, 0.42), 'coal'));
      K.put(g, K.card(rect(0.92, 0.36), k % 2 ? 'slate/check/night/7' : 'cream/check/slate/7'), 0, 0, 1);
      for (let j = 0; j < 3; j++) K.put(g, K.card(disc(0.07, (j - 1) * 0.22, 0.43), j % 2 ? 'gold' : 'orange'), 0, 0, 1);
      hems.push(K.put(g, K.card(awning(1.0, 0.2, 5), ['orange/stripes/cream/5', 'cobalt/stripes/cream/5', 'gold', 'slate/stripes/cream/5', 'cream/stripes/rust/5'][k]), 0, h, 2));
      K.put(g, plate(K, 0.92, 0.22, 'coal', [[m.label.toUpperCase(), 0.55, 0.1, 'bone', 'mono', 600]]), 0, h + 0.2, 1);
      K.on(K.dot(g, 0.035, 0, h - 0.34, 1, 'lit', 2.4), 0.5 + k * 0.18);
      K.touch('s' + k, [x, h + 0.5, ROW.b], { pop: g, fn: (u) => { ripple(row, k)(u); hems[k].scale.y = 1 - 0.6 * Math.exp(-2.2 * u) * Math.abs(Math.sin(8 * u)); } });
      const n = 1 + Math.round(v * 3), cr = K.pop(X + x, ROW.a, 'crates', -1, 0.3 + k * 0.1);
      for (let j = 0; j < n; j++) K.put(cr, K.card(rect(0.4 - (j % 2) * 0.06, 0.2, 0, j * 0.21), j % 2 ? 'slate/grid/night/9' : 'cobalt/grid/night/9'));
    });
    lamp(K, X - 2.86, ROW.a, 1.0); lamp(K, X + 2.86, ROW.a, 1.0);
    const hall = K.pop(X, B.zc, 'market hall');
    const fan = [-1.7, -0.85, 0, 0.85, 1.7], lights = fan.map((x, i) => K.climb(K.lit(hall, 0.62, 1.2, x, 0.2), 0.7 + i * 0.12, 0.6));
    K.put(hall, K.card(punch(vault(5.2, 1.5, 1.0), fan.map((x) => arch(0.54, 1.12, x, 0.24))), 'cream/pin/slate/4'));
    K.put(hall, K.card(rect(5.2, 0.09, 0, 1.5), 'coal'), 0, 0, 1);
    K.put(hall, K.card(disc(0.24, 0, 2.0), 'gold'), 0, 0, 1);
    K.put(hall, K.card(rect(0.03, 0.25, 0, 2.5), 'bone'), 0, 0, 1);
    K.touch('hall', [0, 2.82, B.zc], { pop: hall, fn: (u) => lights.forEach((m, i) => { m.visible = u > 1.5 || Math.sin((u * 2.2 - i * 0.2) * TAU) > -0.2; }) });
    // …and the takings go from stall to stall along their boards, and off down the line.
    const ride = [[0, -3.0, 0.5, -1.95]];
    mix.forEach((m, k) => ride.push([0.5 + k * 0.42, (k - (mix.length - 1) / 2) * 1.12, 0.8 + 0.62 * clamp(m.share / top) + 0.85, -1.95]));
    ride.push([0.5 + mix.length * 0.42 + 0.35, 3.3, 1.5, -1.8], [0.5 + mix.length * 0.42 + 1.3, 5.6, 2.2, -0.5], [0.5 + mix.length * 0.42 + 2.3, 9.2, 3.2, 0.5]);
    stream(K, X, 'takings along the stalls', ride, { n: 46, every: 0.115, from: 0.7 });
    return [0, 1.0, ROW.b];
  }

  // Page 3, the regular: one shopfront with the vendor's name over it, a lamp along the kerb for every month of the
  // year, lit for each month it was paid; four houses behind.
  // Clearance: the shop (row b) is 2.6 wide and 1.62 tall, with a tree 2.25 out either side. Twelve lamps share row
  // a, 0.46 apart, 0.82 tall. The houses (back row) are 1.25 wide, 1.4 apart, 2.85 at most.
  function vendorsRegular(K, X, s, B) {
    const P = B.page, lit = P.lit ?? 12;
    const shop = K.pop(X, ROW.b, 'the regular');
    const panes = [K.on(K.lit(shop, 1.3, 0.66, -0.5, 0.27), 0.4), K.on(K.lit(shop, 0.56, 0.9, 0.78, 0.02), 0.6)];
    K.put(shop, K.card(punch(rect(2.6, 1.26), [rect(1.2, 0.58, -0.5, 0.3), arch(0.48, 0.86, 0.78, 0)]), 'cream/brick/slate/4'));
    K.put(shop, plate(K, 2.6, 0.36, 'coal', [[P.name || 'The regular', 0.54, 0.2, 'bone', 'display', 400]]), 0, 1.26, 1);
    const hem = K.put(shop, K.card(awning(1.44, 0.2, 7), 'orange/stripes/cream/5'), -0.5, 1.2, 2);
    K.touch('shop', [0, 1.7, ROW.b], { pop: shop, fn: (u) => { hem.scale.y = 1 - 0.6 * Math.exp(-2.2 * u) * Math.abs(Math.sin(8 * u)); for (const m of panes) m.visible = u > 0.9 || Math.sin(u * 40) > 0; } });
    K.put(K.pop(X - 2.25, ROW.b, 'tree'), K.card(tree(0.36, 0.5), 'night/scales/cobalt/3'));
    K.put(K.pop(X + 2.25, ROW.b, 'tree'), K.card(tree(0.4, 0.42), 'slate/scales/night/3'));
    const lamps = [], row = [];
    for (let m = 0; m < 12; m++) {
      const x = (m - 5.5) * 0.46, g = K.pop(X + x, ROW.a, 'month lamp');
      row.push(last(K));
      K.put(g, K.card(poly([[-0.03, 0], [0.03, 0], [0.03, 0.69], [0.13, 0.69], [0.13, 0.82], [-0.13, 0.82], [-0.13, 0.69], [-0.03, 0.69]]), m < lit ? 'coal' : 'night'));
      const d = K.dot(g, 0.05, 0, 0.755, 0, 'lit', 2.7);
      d.visible = false;
      if (m < lit) lamps.push(d);
      if (m === 6) K.touch('lamps', [x, 0.9, ROW.a], { pop: g, fn: (u) => { ripple(row, 6)(u); if (u < 2) run(lamps, (u - 0.1) * 1.4, 0.09); } });
    }
    // One a month comes on, in order: as many as it was paid.
    K.act((a) => { if (K.reduced) lamps.forEach((m) => { m.visible = true; }); else run(lamps, a - 0.7, 0.17); });
    const wins = [];
    [[-2.1, 2.1, 0.5, 'slate/pin/night/5'], [-0.7, 1.75, 0.75, 'cream/pin/slate/5'], [0.7, 2.25, 0.55, 'cobalt/pin/night/5'], [2.1, 1.9, 0.7, 'night/pin/cobalt/5']].forEach(([x, h, roof, spec], i) => {
      const g = K.pop(X + x, B.zc, 'house');
      wins.push(K.climb(K.lit(g, 0.9, h - 0.4, 0, 0.2, 0, 'lit', 1.3), 0.8 + i * 0.2, 0.7));
      const holes = [];
      for (let y = 0.3; y < h - 0.34; y += 0.44) for (const wx of [-0.3, 0.3]) holes.push(rect(0.22, 0.26, wx, y));
      K.put(g, K.card(punch(gable(1.25, h, roof, 0.06), holes), spec));
      if (i === 2) K.touch('houses', [x, h + roof + 0.06, B.zc], { pop: g, fn: (u) => wins.forEach((m, j) => { m.visible = u > 1.7 || u > 0.25 + j * 0.3 || Math.sin(u * 30 + j) > 0.4; }) });
    });
    // …and its receipts leave by the door, along the lamps, and away.
    stream(K, X, 'receipts from the door', [[0, 0.78, 0.45, -1.95], [0.5, 1.2, 1.25, -1.7], [1.2, 2.4, 1.6, -1.1], [2.0, 4.4, 2.1, -0.2], [3.0, 9.0, 3.1, 0.6]], { n: 34, every: 0.16, from: 1.0 });
    return [0, 0.9, ROW.b];
  }

  // ---------------------------------------------------------------- the airfield

  // Page 2, abroad: a finger-post for each of the three places the most went, approach lights along the front, and
  // a globe on its stand behind with paper darts looping round it.
  // Clearance: three posts share row b, 1.9 apart; each is 1.72 tall and its arms reach 1.2 down the line. The
  // approach lights (row a) are 5.2 long and 0.2 tall. The globe (back row) is 2.0 across on a 0.72 stand; its ring
  // turns inside 1.36 of its middle, 3.1 at the highest. The darts loop 1.6 out from the globe's middle, half a unit
  // in front of it, never under 0.2.
  function mapAbroad(K, X, s, B) {
    const P = B.page, gates = (P.gates || []).slice(0, 3);
    gates.forEach((q, k) => {
      const x = (k - 1) * 1.9 - 0.5, g = K.pop(X + x, ROW.b, 'finger-post');
      K.put(g, K.card(rect(0.07, 1.72), 'coal'));
      const a1 = K.put(g, K.printed(arm(1.2, 0.34, 1), [-0.6, 0, 1.2, 0.34], k ? 'cream' : 'gold', (c, W, H, px) => { c.fillStyle = C.coal; write(c, q.name.toUpperCase(), W * 0.46, H * 0.54, W * 0.76, px * 0.15, 600, FONT.mono); }), 0.62, 1.28, 1);
      const a2 = K.put(g, K.printed(arm(1.0, 0.28, 1), [-0.5, 0, 1.0, 0.28], 'coal', (c, W, H, px) => { c.fillStyle = C.bone; write(c, q.sub, W * 0.46, H * 0.54, W * 0.76, px * 0.13, 500, FONT.mono); }), 0.52, 0.9, 1);
      const d = K.on(K.dot(g, 0.05, 0, 1.66, 0, 'lit', 2.8), 0.5 + k * 0.3);
      // (Touched, its arms draw in and point again; they are cut at their full reach.)
      K.touch('g' + k, [x + 0.5, 1.78, ROW.b], { pop: g, fn: (u) => { const v = 0.14 * Math.exp(-2.6 * u) * Math.abs(Math.sin(7 * u)); a1.position.x = 0.62 - v; a2.position.x = 0.52 - v * 0.6; d.visible = u > 1 || Math.sin(u * 36) > 0; } });
    });
    const strip = K.pop(X, ROW.a, 'approach lights');
    K.put(strip, K.card(rect(5.2, 0.12), 'coal'));
    const lamps = [];
    for (let k = 0; k < 13; k++) lamps.push(K.dot(strip, 0.04, (k - 6) * 0.4, 0.15, 0, 'lit', 2.6));
    K.act((a, t) => lamps.forEach((m, k) => { m.visible = K.reduced || (a > 0.3 && ((t * 5 - k) % 13 + 13) % 13 < 4); }));

    const globe = K.pop(X + 0.1, B.zc, 'globe', -1, 0.6);
    K.put(globe, K.card(poly([[-0.5, 0], [0.5, 0], [0.12, 0.3], [0.06, 0.74], [-0.06, 0.74], [-0.12, 0.3]]), 'coal'));
    K.put(globe, K.printed(disc(1.0, 0, 1.74), [-1, 0.74, 2, 2], 'slate', (c, W, H, px) => {
      c.strokeStyle = C.sky; c.lineWidth = px * 0.012;
      for (const k of [0.25, 0.5, 0.75, 1]) { c.beginPath(); c.ellipse(W / 2, H / 2, W * 0.5 * k, H * 0.5, 0, 0, TAU); c.stroke(); }
      for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) { const y = H / 2 + k * H * 0.5, hw = Math.sqrt(1 - k * k) * W * 0.5; c.beginPath(); c.moveTo(W / 2 - hw, y); c.lineTo(W / 2 + hw, y); c.stroke(); }
      c.fillStyle = C.bone;
      for (const [x, y, r] of [[0.3, 0.36, 0.11], [0.4, 0.5, 0.07], [0.62, 0.4, 0.13], [0.7, 0.62, 0.08], [0.34, 0.7, 0.06]]) { c.beginPath(); c.ellipse(W * x, H * y, W * r, H * r * 0.7, 0.5, 0, TAU); c.fill(); }
    }), 0, 0, 1);
    const orbit = new THREE.Shape(); orbit.absellipse(0, 0, 1.36, 0.42, 0, TAU, false, 0);
    const inner = new THREE.Path(); inner.absellipse(0, 0, 1.3, 0.36, 0, TAU, false, 0); orbit.holes.push(inner);
    const ring = K.spin(K.put(globe, K.card(orbit, 'gold'), 0, 1.74, 2), 0.35, (a) => 1 + 4 * Math.exp(-Math.max(0, a - 1) * 0.8));
    K.touch('globe', [0.1, 2.85, B.zc], { pop: globe, fn: (u, dt) => { ring.rotation.z += 4.5 * Math.exp(-1.0 * u) * dt; } });
    // The darts: five of them, round and round the globe in the upright, nose first.
    const loop = (t, o) => { const a = t * 1.05; o[0] = 0.1 + Math.cos(a) * 1.6; o[1] = 1.84 + Math.sin(a) * 1.6; o[2] = B.zc + 0.5; return o; };
    K.airway('darts round the globe', loop, 0, 6, 0.3, 0.2);
    K.flock(5, 'dart', (a, t, put) => {
      for (let k = 0; k < 5; k++) { const tt = a * 1.0 + k * (TAU / 5 / 1.05); loop(tt, FA); put(k, X + FA[0], FA[1], FA[2], 0, tt * 1.05 + Math.PI / 2, 0, 0.62 * smooth(0.6 + k * 0.25, 1.4 + k * 0.25, a)); }
    });
    return [0, 1.1, ROW.b];
  }

  // Page 3, the place most of it went: its name on the arrivals board, a radar dish sweeping beside it, runway
  // lights running along the front, and that city's skyline behind.
  // Clearance: the board (row b, 0.75 down the line) is 2.8 wide and 1.6 tall. The radar (row b, 2.05 up) sweeps
  // inside a circle 0.55 round the top of its 1.15 mast. The runway lights (row a) are 5.0 long, 0.42 tall. Six
  // blocks share the back row, 0.94 apart and 0.8 wide, 3.05 at most.
  function mapTop(K, X, s, B) {
    const P = B.page;
    const board = K.pop(X + 0.75, ROW.b, 'arrivals board');
    K.put(board, K.card(rect(0.08, 0.5, -1.15), 'coal'));
    K.put(board, K.card(rect(0.08, 0.5, 1.15), 'coal'));
    K.put(board, plate(K, 2.8, 1.1, 'coal', [['MOST WENT TO', 0.17, 0.1, 'rust', 'mono', 600], [P.city || '', 0.55, 0.42, 'bone', 'display', 400], [P.sub || '', 0.87, 0.1, 'sky', 'mono', 500]]), 0, 0.5, 1);
    const dots = [];
    for (let k = 0; k < 9; k++) dots.push(K.dot(board, 0.03, (k - 4) * 0.3, 0.56, 1, 'lit', 2.4));
    K.act((a) => run(dots, a - 0.6, 0.08));
    K.touch('city', [0.75, 1.68, ROW.b], { pop: board, fn: (u) => { if (u < 1.8) run(dots, (u - 0.1) * 1.5, 0.08, false); } });
    const radar = K.pop(X - 2.05, ROW.b, 'radar');
    K.put(radar, K.card(poly([[-0.3, 0], [0.3, 0], [0.05, 0.4], [0.05, 1.15], [-0.05, 1.15], [-0.05, 0.4]]), 'coal'));
    const dish = K.sway(K.put(radar, K.card(punch(dome(0.96, 0.4), [dome(0.6, 0.2)]), 'bone'), 0, 1.15, 1), 0.55, 1.3);
    K.on(K.dot(radar, 0.04, 0, 1.15, 2, 'lit', 2.8), 0.6);
    K.touch('radar', [-2.05, 1.75, ROW.b], { pop: radar, fn: (u) => { dish.rotation.z += 0.9 * Math.exp(-1.3 * u) * Math.sin(11 * u); } });
    const strip = K.pop(X, ROW.a, 'runway lights');
    K.put(strip, K.card(rect(5.0, 0.1), 'coal'));
    const lamps = [];
    for (let k = 0; k < 11; k++) { K.put(strip, K.card(rect(0.04, 0.3, (k - 5) * 0.46, 0.1), 'slate')); lamps.push(K.dot(strip, 0.045, (k - 5) * 0.46, 0.42, 0, 'lit', 2.7)); }
    let quick = 9;
    K.act((a, t) => lamps.forEach((m, k) => { m.visible = K.reduced || (a > 0.3 && ((t * (quick < 2 ? 16 : 5) - k) % 11 + 11) % 11 < 3); }));
    K.touch('lights', [0, 0.56, ROW.a], { pop: strip, fn: (u) => { quick = u; } });
    const sky = [];
    [1.7, 2.5, 3.05, 2.1, 2.75, 1.5].forEach((h, i) => {
      const g = K.pop(X + (i - 2.5) * 0.94, B.zc, 'city block');
      sky.push(block(K, g, 0.8, h, ['slate/pin/night/6', 'night/pin/cobalt/6', 'cream/pin/slate/6', 'cobalt/pin/night/6', 'slate', 'night/pin/slate/6'][i], 0.7 + i * 0.14, { cols: 2, k: i === 2 ? 2 : 1.3 }));
      if (i === 2) K.on(K.dot(g, 0.04, 0, h - 0.08, 0, 'lit', 3), 1.6);
    });
    // …and what went there goes: up from behind the board, over the lights, and off down the line.
    stream(K, X, 'payments leaving', [[0, 0.75, 1.9, -2.0], [0.7, 1.4, 2.3, -1.6], [1.5, 2.8, 2.2, -0.8], [2.4, 5.0, 2.5, 0.1], [3.4, 9.3, 3.3, 0.6]], { n: 38, every: 0.14, from: 0.9 });
    return [0.4, 1.0, ROW.b];
  }

  // ---------------------------------------------------------------- the works

  // Page 2, the exchange: a switchboard with every lamp answering, two desks with their reels turning, and the mast
  // behind sending.
  // Clearance: the board (row b) is 3.7 wide and 1.7 tall. The desks (row a, 1.5 either side) are 0.95 wide and
  // 0.95 to the tops of their reels. The mast (back row) is 1.0 at its foot and 2.45 tall, its lights going no higher
  // than 2.75; a dish stands 1.95 either side of it, 1.35 tall.
  function worksBoard(K, X, s, B) {
    const board = K.pop(X, ROW.b, 'switchboard');
    K.put(board, K.card(rect(0.1, 0.32, -1.5), 'coal'));
    K.put(board, K.card(rect(0.1, 0.32, 1.5), 'coal'));
    K.put(board, K.card(rect(3.6, 1.3, 0, 0.3), 'coal/grid/slate/5'), 0, 0, 1);
    K.put(board, K.card(rect(3.7, 0.09, 0, 1.6), 'gold'), 0, 0, 2);
    const lamps = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) lamps.push({ m: K.dot(board, 0.036, (c - 5.5) * 0.27, 0.52 + r * 0.27, 1, (r + c) % 3 ? 'lit' : 'cream', 2.4), r, c, ph: rnd(r * 12 + c, 91) });
    let sweep = 9;
    K.act((a, t) => { for (const q of lamps) q.m.visible = K.reduced || (sweep < 1.6 ? Math.abs((sweep * 12 - q.c - q.r * 1.5 + 30) % 8) < 2.4 : a > 0.3 + q.ph * 0.9 && Math.sin(t * (1.3 + 2.6 * q.ph) + q.ph * 40) > -0.15); });
    K.touch('board', [0, 1.78, ROW.b], { pop: board, fn: (u) => { sweep = u; } });
    const reels = [];
    for (const side of [-1, 1]) {
      const g = K.pop(X + side * 1.5, ROW.a, 'desk');
      K.on(K.lit(g, 0.4, 0.2, -0.16 * side, 0.2), 0.4);
      K.put(g, K.card(punch(poly([[-0.47, 0], [0.47, 0], [0.47, 0.5 - 0.1 * (side > 0)], [-0.47, 0.5 - 0.1 * (side < 0)]]), [rect(0.34, 0.16, -0.16 * side, 0.22)]), 'slate/pin/night/6'));
      K.put(g, K.card(rect(0.04, 0.3, 0.2 * side, 0.4), 'bone'));
      reels.push(K.spin(K.put(g, K.card(spoked(0.19, 3, 0.05, 0.06, 0.05), 'gold'), 0.2 * side, 0.76, 1), side * 2.4));
      if (side < 0) K.touch('reel', [-1.5 - 0.2, 1.0, ROW.a], { pop: g, fn: (u, dt) => reels.forEach((m, i) => { m.rotation.z += (i ? 1 : -1) * 16 * Math.exp(-1.3 * u) * dt; }) });
    }
    const mast = K.pop(X + 0.1, B.zc, 'mast');
    K.put(mast, K.card(poly([[-0.5, 0], [-0.38, 0], [0, 2.1], [0.38, 0], [0.5, 0], [0.05, 2.45], [-0.05, 2.45]]), 'bone'));
    for (const [y, w] of [[0.5, 0.72], [1.0, 0.54], [1.5, 0.36], [1.95, 0.2]]) K.put(mast, K.card(rect(w, 0.035, 0, y), 'bone'), 0, 0, 1);
    K.on(K.dot(mast, 0.05, 0, 2.42, 1, 'lit', 3), 0.6);
    const send = puffs(K, mast, 7, [0, 2.45], 0.24, 2.0, 1), more = puffs(K, mast, 7, [0, 2.45], 0.24, 2.0, 2);
    K.act((a) => send(a > 0 ? (a + 0.2) % 2.2 : 9));
    K.touch('mast', [0.1, 2.56, B.zc], { pop: mast, fn: (u) => more(u * 1.3) });
    for (const side of [-1, 1]) {
      const g = K.pop(X + 0.1 + side * 1.95, B.zc, 'dish');
      K.put(g, K.card(poly([[-0.24, 0], [0.24, 0], [0.04, 0.34], [0.04, 0.9], [-0.04, 0.9], [-0.04, 0.34]]), 'coal'));
      const d = K.put(g, K.card(dome(0.9, 0.38), side < 0 ? 'cream' : 'sky'), 0, 0.92, 1);
      d.rotation.z = -side * 0.5;
    }
    // …and every call goes out: from behind the board, up over it and off down the line, one after another.
    stream(K, X, 'calls going out', [[0, 0, 0.6, -2.95], [0.5, 0.1, 1.9, -2.9], [1.0, 0.6, 2.25, -2.2], [1.8, 2.4, 2.1, -0.9], [2.7, 5.0, 2.4, 0.1], [3.6, 9.3, 3.3, 0.6]], { n: 40, every: 0.12, from: 0.9, cut: 'slip', tumble: 0.5, room: 0.26 });
    return [0, 1.0, ROW.b];
  }

  // Page 3, the floor that runs itself: two arms picking and placing, the pallets between them filling, and the
  // racks behind with a crane running along their top.
  // Clearance: the arms (row b, 1.45 either side) stand on a 0.56 foot and swing inside a circle 0.8 round a pivot
  // 0.86 up: 1.66 at the highest. Three pallets share row a, 2.1 apart, 0.7 wide and 0.82 at most. The racks (back
  // row) are 5.0 wide and 2.45 tall under a beam; the crane's trolley keeps to the beam, 2.68 at the top.
  function worksRobots(K, X, s, B) {
    const arms = [];
    let hurry = 0;
    for (const side of [-1, 1]) {
      const g = K.pop(X + side * 1.45, ROW.b, 'arm');
      K.put(g, K.card(poly([[-0.28, 0], [0.28, 0], [0.2, 0.26], [0.08, 0.26], [0.08, 0.86], [-0.08, 0.86], [-0.08, 0.26], [-0.2, 0.26]]), 'coal'));
      const arm0 = K.put(g, K.card(poly([[-0.07, -0.07], [0.6, -0.045], [0.6, -0.1], [0.72, -0.1], [0.72, 0.1], [0.6, 0.1], [0.6, 0.045], [-0.07, 0.07]]), 'bone'), 0, 0.86, 1);
      arm0.userData.turns = true;
      const held = K.card(rect(0.2, 0.13, 0, -0.065), 'gold');
      held.position.set(0.72, 0, 0.04); arm0.add(held);
      K.put(g, K.card(disc(0.1), 'gold'), 0, 0.86, 2);
      arms.push({ m: arm0, held, side });
      if (side < 0) K.touch('arm', [-1.45, 1.72, ROW.b], { pop: g, fn: (u, dt) => { hurry += 5 * Math.exp(-1.1 * u) * dt; } });
    }
    // Each swings from its pallet (down, towards the middle) up and over to the belt of light behind, and back; the
    // card it holds is let go at the top.
    K.act((a) => {
      for (const q of arms) {
        const ph = (a * 1.5 + hurry + (q.side > 0 ? Math.PI : 0)), k = K.reduced ? 0.5 : 0.5 - 0.5 * Math.cos(ph);
        const ang = lerp(-0.5, 1.25, k);
        q.m.rotation.z = q.side < 0 ? ang : Math.PI - ang;
        q.held.scale.setScalar(Math.max(0.02, Math.sin(ph) > 0 ? 1 - smooth(0.75, 1, k) : 0.02));
      }
    });
    const stacks = [];
    [-2.1, 0, 2.1].forEach((x, i) => {
      const g = K.pop(X + x, ROW.a, 'pallet');
      K.put(g, K.card(rect(0.7, 0.07), 'coal'));
      stacks.push(K.put(g, K.card(rect(0.58, 0.72), 'gold/bars/rust/9'), 0, 0.07, 1));
      K.on(K.dot(g, 0.035, 0.22, 0.2, 1, 'lit', 2.4), 0.5 + i * 0.2);
    });
    K.act((a) => stacks.forEach((m, i) => { m.scale.y = K.reduced ? 1 : 0.25 + 0.75 * ((a * 0.24 + i * 0.37 + hurry * 0.16) % 1); }));
    const racks = K.pop(X, B.zc, 'racks');
    const bays = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) { const m = K.lit(racks, 0.66, 0.56, (c - 2.5) * 0.8, 0.22 + r * 0.74, 0, 'lit', 1.2 + rnd(r * 6 + c, 93)); bays.push({ m, r, c, ph: rnd(r * 6 + c, 94) }); }
    const holes = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) holes.push(rect(0.66, 0.56, (c - 2.5) * 0.8, 0.22 + r * 0.74));
    K.put(racks, K.card(punch(rect(5.0, 2.45), holes), 'slate'));
    K.put(racks, K.card(rect(5.2, 0.1, 0, 2.45), 'coal'), 0, 0, 1);
    const trolley = K.put(racks, K.card(poly([[-0.22, 0], [0.22, 0], [0.22, 0.13], [0.05, 0.13], [0.05, 0.23], [-0.05, 0.23], [-0.05, 0.13], [-0.22, 0.13]]), 'gold'), 0, 2.45, 2);
    let dash = 9, chase = 9;
    K.act((a) => {
      trolley.position.x = K.reduced ? 0 : 2.2 * Math.sin(a * 0.55 + (dash < 2.6 ? TAU * ease.inOut(dash / 2.6) : 0));
      for (const q of bays) q.m.visible = K.reduced || (chase < 1.8 ? Math.abs((chase * 9 - q.c - q.r * 2 + 40) % 10) < 3 : a > 0.5 + q.ph * 1.2 && q.ph > 0.3 + 0.2 * Math.sin(a * 0.5 + q.c));
    });
    K.touch('crane', [0, 2.76, B.zc], { pop: racks, fn: (u) => { dash = u; } });
    K.touch('racks', [-1.6, 1.3, B.zc], { fn: (u) => { chase = u; } });
    // …and what they finish leaves: up from between the arms, over the line and away.
    stream(K, X, 'finished work leaving', [[0, 0, 1.75, -2.45], [0.6, 0.5, 2.25, -2.0], [1.4, 2.2, 2.2, -0.9], [2.3, 5.0, 2.5, 0.1], [3.3, 9.4, 3.3, 0.6]], { n: 36, every: 0.14, from: 1.0, cut: 'slip', tumble: 0.5 });
    return [0, 1.0, ROW.b];
  }

  // ---------------------------------------------------------------- the clock

  // Page 2, the streak: a run of dominoes along the front that a wave keeps running down without one of them
  // falling; the tally of days behind it, a sundial beside that, and an hourglass at the back.
  // Clearance: fifteen dominoes share row a, 0.34 apart and 0.2 wide, 0.62 tall. The tally (row b, 0.75 down the
  // line) is 2.5 wide and 1.67 tall; the sundial (1.95 up) is 1.1 wide and 0.95 tall. The hourglass (back row) is
  // 1.5 wide and 2.7 tall, between two pines hinged 1.9 out.
  function clockStreak(K, X, s, B) {
    const P = B.page, row = [];
    for (let k = 0; k < 15; k++) {
      const g = K.pop(X + (k - 7) * 0.34, ROW.a, 'domino');
      row.push(last(K));
      K.put(g, K.card(rect(0.2, 0.62), k % 5 === 4 ? 'gold' : k % 2 ? 'bone/dots/coal/7' : 'cream/dots/slate/7'));
    }
    // The wave: every 2.4 s one goes down the row, each domino tipping back a moment after the one before.
    let own = 9;
    K.act((a) => { if (own < 2.5) return; row.forEach((q, k) => { const v = ((a - 1.0) % 2.4) - k * 0.07; q.kick = K.reduced || a < 1 || v < 0 ? 0 : 0.34 * Math.exp(-4 * v) * Math.abs(Math.sin(6 * v)); }); });
    K.touch('run', [0, 0.7, ROW.a], { fn: (u) => { own = u; row.forEach((q, k) => { const v = u - Math.abs(k - 7) * 0.07; q.kick = v < 0 ? 0 : 0.55 * Math.exp(-2.6 * v) * Math.abs(Math.sin(6.5 * v)); }); } });

    const tally = K.pop(X + 0.75, ROW.b, 'tally');
    K.put(tally, K.card(rect(0.08, 0.5, -1.0), 'coal'));
    K.put(tally, K.card(rect(0.08, 0.5, 1.0), 'coal'));
    K.put(tally, plate(K, 2.5, 1.2, 'cream', [['DAYS IN A ROW', 0.14, 0.1, 'rust', 'mono', 600], [P.days || '', 0.5, 0.5, 'coal', 'display', 400]], (c, W, H, px) => {
      c.strokeStyle = C.slate; c.lineWidth = px * 0.014; c.lineCap = 'round';
      for (let g5 = 0; g5 < 9; g5++) { const x0 = W * 0.08 + g5 * W * 0.097; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(x0 + i * px * 0.04, H * 0.8); c.lineTo(x0 + i * px * 0.04, H * 0.93); c.stroke(); } c.beginPath(); c.moveTo(x0 - px * 0.02, H * 0.92); c.lineTo(x0 + px * 0.14, H * 0.81); c.stroke(); }
    }), 0, 0.47, 1);
    const marks = [];
    for (let k = 0; k < 8; k++) marks.push(K.dot(tally, 0.03, (k - 3.5) * 0.28, 0.55, 1, 'lit', 2.5));
    K.act((a) => run(marks, a - 0.7, 0.1));
    K.touch('tally', [0.75, 1.75, ROW.b], { pop: tally, fn: (u) => { if (u < 1.8) run(marks, (u - 0.1) * 1.6, 0.1, false); } });
    const dial = K.pop(X - 1.95, ROW.b, 'sundial');
    K.put(dial, K.card(dome(1.1, 0.5), 'cream/pin/slate/7'));
    K.put(dial, K.card(poly([[-0.04, 0], [0.34, 0], [-0.04, 0.95]]), 'coal'), 0, 0, 1);
    const hours = [];
    for (let k = 0; k < 7; k++) { const a = (k + 0.5) * Math.PI / 7; hours.push(K.dot(dial, 0.03, Math.cos(a) * 0.44, Math.sin(a) * 0.4, 0, 'lit', 2.6)); }
    K.act((a, t) => hours.forEach((m, k) => { m.visible = K.reduced || (a > 0.5 && Math.floor(t * 1.6) % 7 >= k); }));

    const glass = K.pop(X, B.zc, 'hourglass', -1, 0.7);
    K.put(glass, K.card(poly([[-0.75, 0], [0.75, 0], [0.75, 0.14], [0.6, 0.14], [0.09, 1.35], [0.6, 2.56], [0.75, 2.56], [0.75, 2.7], [-0.75, 2.7], [-0.75, 2.56], [-0.6, 2.56], [-0.09, 1.35], [-0.6, 0.14], [-0.75, 0.14]]), 'cream'));
    K.put(glass, K.card(poly([[-0.42, 2.5], [0.42, 2.5], [0.05, 1.6], [-0.05, 1.6]]), 'gold'), 0, 0, 1);
    const pile = K.put(glass, K.card(dome(0.9, 0.42), 'gold'), 0, 0.17, 1);
    const sand = [];
    for (let k = 0; k < 6; k++) sand.push(K.dot(glass, 0.03, 0, 1.5, 1, 'lit', 2.8));
    let rush = 9;
    K.act((a, t) => {
      pile.scale.y = K.reduced ? 1 : 0.3 + 0.7 * smooth(0.5, 7, a);
      sand.forEach((m, k) => { const v = ((t * (rush < 2 ? 3.4 : 1.1) + k / 6) % 1); m.visible = !K.reduced && a > 0.8; m.position.y = lerp(1.5, 0.62, v * v); m.position.x = (rnd(k, 95) - 0.5) * 0.1 * v; });
    });
    K.touch('glass', [0, 2.78, B.zc], { pop: glass, fn: (u) => { rush = u; } });
    K.put(K.pop(X - 1.9, B.zc, 'pine'), K.card(pine(0.95, 2.3, 3), 'night/pin/cobalt/4'));
    K.put(K.pop(X + 1.9, B.zc, 'pine'), K.card(pine(1.0, 2.6, 4), 'slate/pin/night/4'));
    // …and a line of notes runs the length of the dominoes, a hand above them, and away.
    stream(K, X, 'notes down the run', [[0, -3.1, 1.0, -0.95], [0.5, -2.2, 1.12, -0.95], [2.3, 2.3, 1.12, -0.95], [3.0, 3.6, 1.5, -0.8], [3.9, 6.0, 2.3, 0.1], [4.8, 9.4, 3.2, 0.6]], { n: 44, every: 0.11, from: 1.1, spread: 0.12 });
    return [0, 0.8, ROW.b];
  }

  // Page 3, the week nobody went home: an office with its windows coming on one by one, lamps along the kerb, and
  // two towers and the moon behind.
  // Clearance: the office (row b) is 3.6 wide and 1.8 tall. Three lamps (row a) stand 2.2 apart, 1.0 tall, with a
  // hedge between each pair. The towers (back row) are 1.5 wide, 1.9 up the line and 1.75 down it, 2.8 and 2.4
  // tall; the moon stands between them on its stick, 0.9 across and 2.7 at the top.
  function clockOffice(K, X, s, B) {
    const office = K.pop(X, ROW.b, 'office');
    const wins = [], holes = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) {
      if (r === 0 && (c === 3 || c === 4)) continue;
      const x = (c - 3.5) * 0.42, y = 0.2 + r * 0.38;
      holes.push(rect(0.26, 0.24, x, y));
      const m = K.lit(office, 0.34, 0.3, x, y - 0.03, 0, 'lit', 1.3 + rnd(r * 8 + c, 96));
      m.visible = false;
      wins.push({ m, at: 0.5 + rnd(r * 8 + c, 97) * 3.2, c, r, ph: rnd(r * 8 + c, 98) });
    }
    holes.push(arch(0.5, 0.5, 0, 0));
    K.on(K.lit(office, 0.6, 0.52, 0, 0.0, 0, 'cream', 1.6), 0.3);
    K.put(office, K.card(punch(rect(3.6, 1.72), holes), 'slate/pin/night/6'));
    K.put(office, K.card(rect(3.7, 0.08, 0, 1.72), 'coal'), 0, 0, 1);
    let dark = 9;
    K.act((a, t) => { for (const q of wins) q.m.visible = K.reduced || (dark < 2.4 ? dark > 0.35 + q.c * 0.12 + q.r * 0.2 : a > q.at && !(q.ph > 0.8 && Math.sin(t * 0.7 + q.ph * 30) > 0.6)); });
    K.touch('office', [0, 1.88, ROW.b], { pop: office, fn: (u) => { dark = u; } });
    const heads = [];
    [-2.2, 0, 2.2].forEach((x, i) => {
      const g = K.pop(X + x, ROW.a, 'street lamp');
      K.put(g, K.card(poly([[-0.03, 0], [0.03, 0], [0.03, 0.87], [0.14, 0.87], [0.14, 1.0], [-0.14, 1.0], [-0.14, 0.87], [-0.03, 0.87]]), 'coal'));
      heads.push(K.on(K.dot(g, 0.05, 0, 0.935, 0, 'lit', 2.7), 0.2 + i * 0.25));
      if (i === 1) K.touch('lamp', [x, 1.08, ROW.a], { pop: g, fn: (u) => heads.forEach((m, j) => { m.visible = u > 1.4 || Math.sin(u * 22 - j * 2) > -0.2; }) });
    });
    for (const x of [-1.1, 1.1]) K.put(K.pop(X + x, ROW.a, 'hedge'), K.card(dome(0.9, 0.3), 'night/dots/cobalt/5'));
    const tall = [];
    [[-1.9, 2.8, 'night/pin/cobalt/5'], [1.75, 2.4, 'cobalt/pin/night/5']].forEach(([x, h, spec], i) => {
      const g = K.pop(X + x, B.zc, 'tower');
      tall.push(block(K, g, 1.5, h, spec, 0.8 + i * 0.3, { cols: 4, dur: 1.0, k: 1.2 }));
      K.on(K.dot(g, 0.04, 0, h - 0.07, 0, 'lit', 3), 1.8 + i * 0.2);
      if (!i) K.touch('tower', [x, h + 0.08, B.zc], { pop: g, fn: (u) => tall.forEach((m) => { m.scale.y = Math.max(0.02, ease.out(span(u, 0.1, 1.0))); m.position.y = 0.08 + (m.geometry.parameters.height * m.scale.y) / 2; }) });
    });
    const moon = K.pop(X - 0.08, B.zc, 'moon', -1, 1.2);
    K.put(moon, K.card(rect(0.03, 1.85), 'slate'));
    K.put(moon, K.card(disc(0.45, 0, 2.25), 'orange'), 0, 0, 1);
    // …and the work goes home at last: out of a top window, over the lamps and away down the line.
    stream(K, X, 'work going home', [[0, 0.63, 1.6, -2.0], [0.6, 1.3, 2.0, -1.6], [1.4, 2.8, 2.1, -0.8], [2.3, 5.2, 2.5, 0.1], [3.3, 9.4, 3.3, 0.6]], { n: 36, every: 0.15, from: 1.4, cut: 'slip', tumble: 0.5 });
    return [0, 1.0, ROW.b];
  }

  // ---------------------------------------------------------------- the terminus

  // Page 2, the mint: coins roll down a rail along the front, the press that strikes them turns behind, a pile of
  // them either side, and the mint itself at the back under its dome.
  // Clearance: the rail (row a) is 4.6 long and its coins ride 0.8 at the highest. The press (row b) is 2.2 wide
  // and 1.76 to the top of its wheel; the piles (2.2 either side) are 0.5 wide, 1.4 and 1.1 tall. The mint (back
  // row) is 4.6 wide and 3.0 to its lantern.
  function terminusMint(K, X, s, B) {
    const rail = K.pop(X, ROW.a, 'coin rail');
    K.put(rail, K.card(poly([[-2.3, 0], [2.3, 0], [2.3, 0.1], [-2.3, 0.46]]), 'coal/stripes/slate/9'));
    const coins = [];
    for (let k = 0; k < 7; k++) { const m = K.put(rail, K.card(punch(disc(0.15), [rect(0.05, 0.16, 0, -0.08)]), 'gold'), -2.05 + k * 0.6, 0.62, 1); m.userData.turns = true; coins.push(m); }
    let boost = 0;
    K.act((a, t) => {
      const go = K.reduced ? 0 : t * 0.16 + boost;
      coins.forEach((m, k) => {
        const u = ((k / 7 + go) % 1 + 1) % 1, x = lerp(-2.1, 2.1, u * u * 0.4 + u * 0.6);
        m.position.x = x; m.position.y = 0.1 + 0.36 * (2.3 - x) / 4.6 + 0.16;
        m.rotation.z = -x / 0.15;
        m.scale.setScalar(Math.max(0.02, smooth(0, 0.06, u) * (1 - smooth(0.94, 1, u))));
      });
    });
    K.touch('coins', [0, 0.72, ROW.a], { pop: rail, fn: (u, dt) => { boost += 0.9 * Math.exp(-1.2 * u) * dt; } });

    const press = K.pop(X - 0.1, ROW.b, 'coin press');
    const eye = K.on(K.lit(press, 0.86, 0.86, -0.5, 0.2), 0.4);
    K.put(press, K.card(punch(rect(2.2, 1.2), [disc(0.38, -0.5, 0.63)]), 'slate/brick/night/4'));
    K.put(press, K.card(poly([[-1.0, 1.2], [-0.1, 1.2], [-0.3, 1.56], [-0.8, 1.56]]), 'coal'), 0, 0, 1);
    const wheel = K.spin(K.put(press, K.card(cog(0.55, 14, 0.14), 'gold'), 0.52, 1.2, 1), 0.9, (a) => 1 + 5 * smooth(0.2, 0.7, a) * Math.exp(-Math.max(0, a - 0.7) * 0.8));
    K.put(press, K.card(disc(0.11), 'coal'), 0.52, 1.2, 2);
    K.touch('mint', [-0.1, 1.84, ROW.b], { pop: press, fn: (u, dt) => { wheel.rotation.z += 10 * Math.exp(-1.3 * u) * dt; eye.visible = u > 1 || Math.sin(u * 32) > -0.2; } });
    [[-2.2, 1.4], [2.2, 1.1]].forEach(([x, h], i) => {
      const g = K.pop(X + x, ROW.b, 'coin pile');
      const m = K.put(g, K.card(rect(0.5, h), 'gold/bars/rust/9'));
      K.act((a) => { m.scale.y = K.reduced ? 1 : 0.15 + 0.85 * ease.out(span(a, 0.6 + i * 0.5, 2.6)); });
    });
    const hall = K.pop(X, B.zc, 'the mint');
    const cols = [-1.8, -1.08, -0.36, 0.36, 1.08, 1.8], lights = cols.map((x, i) => K.climb(K.lit(hall, 0.42, 1.3, x, 0.2), 0.7 + i * 0.12, 0.6));
    K.put(hall, K.card(punch(rect(4.6, 1.75), cols.map((x) => arch(0.34, 1.24, x, 0.24))), 'cream/pin/slate/4'));
    K.put(hall, K.card(rect(4.8, 0.1, 0, 1.75), 'coal'), 0, 0, 1);
    K.put(hall, K.card(dome(1.9, 0.95), 'gold'), 0, 1.85, 0);
    K.put(hall, K.card(rect(0.2, 0.2, 0, 2.8), 'coal'), 0, 0, 0);
    K.touch('dome', [0, 3.06, B.zc], { pop: hall, fn: (u) => lights.forEach((m, i) => { m.visible = u > 1.6 || Math.sin((u * 2 - i * 0.16) * TAU) > -0.25; }) });
    // …and with every turn of the wheel a hand of notes goes up from the hopper.
    fountain(K, X, 'notes off the press', [-0.65, 1.86, -2.1], { at: 1.1, period: 3.2, rise: 1.3, fan: 1.3, fwd: 0.9, life: 2.5, n: 40 });
    return [0, 0.9, ROW.b];
  }

  // Page 3, what it earned sitting still: three trees in fruit behind a fence, the glasshouse at the back, and the
  // leaves coming down as notes.
  // Clearance: the trees (row b) are 1.75 apart and 1.3 across, 1.56 tall. The fence (row a) is 5.0 long, 0.42
  // tall. The glasshouse (back row) is 4.4 wide and 2.9 to its finial. The notes fall half a unit in front of the
  // trees, between 2.7 and 0.3 up.
  function terminusOrchard(K, X, s, B) {
    const fruit = [];
    [-1.75, 0, 1.75].forEach((x, i) => {
      const g = K.pop(X + x, ROW.b, 'money tree');
      K.put(g, K.card(tree(0.5, 0.56), ['night/scales/cobalt/3', 'slate/scales/night/3', 'cobalt/scales/night/3'][i]));
      const own = [];
      [[-0.26, 0.9], [0.2, 0.82], [-0.05, 1.12], [0.3, 1.16], [-0.3, 1.25], [0.05, 1.36]].forEach(([fx, fy], j) => {
        const m = K.put(g, K.card(disc(0.075), 'gold'), fx, fy, 1);
        own.push({ m, at: 0.6 + i * 0.3 + j * 0.22 });
      });
      fruit.push(own);
      let shake = 9;
      K.act((a) => own.forEach((q, j) => q.m.scale.setScalar(K.reduced ? 1 : Math.max(0.02, ease.out(span(a, q.at, 0.5)) * (1 + (shake < 1.6 ? 0.5 * Math.exp(-2.5 * shake) * Math.sin(16 * shake + j) : 0))))));
      K.touch('t' + i, [x, 1.64, ROW.b], { pop: g, fn: (u) => { shake = u; } });
    });
    const fence = K.pop(X, ROW.a, 'fence');
    K.put(fence, K.card(sawtooth(5.0, 0.32, 24, 0.1), 'bone'));
    K.put(fence, K.card(rect(5.0, 0.05, 0, 0.14), 'cream'), 0, 0, 1);
    const house = K.pop(X, B.zc, 'glasshouse');
    const panes = [-1.6, -0.8, 0, 0.8, 1.6], lights = panes.map((x, i) => K.climb(K.lit(house, 0.66, 1.35, x, 0.16), 0.7 + i * 0.12, 0.7));
    K.put(house, K.card(punch(vault(4.4, 1.5, 1.15), panes.map((x) => arch(0.6, 1.3, x, 0.18))), 'slate/grid/night/3'));
    K.put(house, K.card(rect(4.4, 0.07, 0, 1.5), 'bone'), 0, 0, 1);
    K.put(house, K.card(rect(0.03, 0.25, 0, 2.65), 'bone'), 0, 0, 1);
    K.touch('house', [0, 2.96, B.zc], { pop: house, fn: (u) => lights.forEach((m, i) => { m.visible = u > 1.5 || Math.sin((u * 2.2 - i * 0.2) * TAU) > -0.2; }) });
    // …and the notes come down like leaves, in front of the trees: each from a place of its own, swaying, gone
    // before it reaches the ground.
    const fall = (k, g, o) => { const r1 = rnd(k, 57) * 2 - 1, r2 = rnd(k, 58); o[0] = r1 * 2.5 + Math.sin(g * (1.3 + r2) + k) * 0.22; o[1] = 2.7 - 2.4 * (g / 4.2); o[2] = -1.95 + (r2 - 0.5) * 0.24; return o; };
    K.airway('notes falling', (t, o) => fall(3, t, o), 0, 4.2, 0.18, 0.25);
    K.flock(40, 'bill', (a, t, put) => {
      for (let k = 0; k < 40; k++) {
        const tt = a - 0.9 - k * 0.19;
        if (tt <= 0) continue;
        const g = tt % 4.2;
        fall(k, g, FA);
        const r2 = rnd(k, 59);
        put(k, X + FA[0], FA[1], FA[2], g * (1 + r2) + k, Math.sin(g * 2.2 + k) * 0.7, g * (1.6 + r2), smooth(0, 0.3, g) * (1 - smooth(3.4, 4.2, g)));
      }
    });
    return [0, 1.0, ROW.b];
  }

  const pages = {
    depart: [departMonths, departWorks],
    volume: [volumePair, volumeWires],
    spike: [spikeStriker, spikeCalendar],
    vendors: [vendorsMarket, vendorsRegular],
    map: [mapAbroad, mapTop],
    agents: [worksBoard, worksRobots],
    clock: [clockStreak, clockOffice],
    terminus: [terminusMint, terminusOrchard],
  };
  // Where the lens stands once it has gone in on a further page (rails.js, `CLOSE`); a page without one of its own
  // takes its stop's.
  const close = {};
  return { pages, close };
}
