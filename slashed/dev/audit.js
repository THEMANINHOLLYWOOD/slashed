// A sweep for text that leaves the screen or is cut off.
//
// Open the app with ?debug=1, then in the console:
//     const { audit } = await import('/dev/audit.js'); console.table(await audit());
// or a part of it:  await audit({ only: ['reel'], years: [2026] })
//
// It walks every chapter of the reel (each year, each type), every state a
// touch can put a chapter in, the index, the party (three players and six), Story, the
// overview and the opening, and checks every piece of visible text against the
// edges of the screen, against any box that clips it, and against every other piece
// of text: no two may touch. That last check goes by the ink, not the boxes: big
// figures are set on a tight line, so the tail of a "p" hangs well below its box
// and can land on the words under it while the boxes sit clear. Nothing is drawn while
// it runs (the stage is stepped, not rendered), so it takes a few seconds.
// Run it at each screen size you care about.

export async function audit({ only = null, years = [2026, 2025, 2024] } = {}) {
  const want = (part) => !only || only.includes(part);   // 'reel' | 'types' | 'party' | 'story' | 'overview' | 'opening'
  if (document.fonts && document.fonts.ready) await document.fonts.ready;   // measure in the real faces
  const S = window.slashed;
  const { stage, story, party, hub } = S;
  const out = new Set();
  const draw = stage.draw;
  stage.draw = () => {};
  const quiet = document.createElement('style');
  // Reveals finish at once, and nothing eases: a 1 ms transition on everything would leave
  // freshly fitted type showing its old size until the browser's next real frame.
  quiet.textContent = '*,*::before,*::after{animation-delay:0s!important;animation-duration:.001s!important;transition:none!important}';
  document.head.appendChild(quiet);
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      stage.frames = -1e9;
      stage.update(1 / 30);
      if (S.state.view === 'story') story.tick(1 / 30);
      else if (S.state.view === 'party') party.tick(1 / 30);
      else if (S.state.view === 'journey') S.journey.tick(1 / 30);
    }
  };
  // Reveals are CSS animations on the browser's own clock, which we are not
  // waiting for: jump every one of them to its end state before measuring.
  // (A message, not a timer: timers are throttled to one a second when the tab is not in front.)
  const beat = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const settle = async () => {
    await beat();
    for (const a of document.getAnimations()) { try { a.finish(); } catch (_) { /* an endless one: leave it */ } }
    await beat();
  };
  // Words that change are swapped at once here, not eased out and in.
  const reduced = story.reduced, hubReduced = hub.reduced;
  story.reduced = true;
  hub.reduced = true;                       // (and a month on the overview is simply open, not handed over)

  // Where the letters of `el` really are, a box per line. A run of text is as tall as its face's ascent and
  // descent whatever the line-height, which gives the baseline; these letters' own reach is measured from there.
  const pen = document.createElement('canvas').getContext('2d');
  function ink(el) {
    const cs = getComputedStyle(el), boxes = [];
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const text = n.textContent.trim().replace(/\s+/g, ' ');
      const m = pen.measureText(cs.textTransform === 'uppercase' ? text.toUpperCase() : text);
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        const k = r.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);   // 1, unless something scales it
        const base = r.top + m.fontBoundingBoxAscent * k;
        boxes.push({ l: r.left, r: r.right, t: base - m.actualBoundingBoxAscent * k, b: base + m.actualBoundingBoxDescent * k });
      }
    }
    return boxes;
  }
  const said = (el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 22);
  // Where the subject is: the stage's own picture, read small, taken with the floor, the beam and the dust put
  // away (the floor is in the picture from edge to edge, and would make everything the subject). What is left is
  // clear wherever nothing stands, so any words on solid, lit pixels are on the cards (or the globe, the pouch, the
  // coins). `dev/fit-check.js` measures the same thing in full, all the way through every chapter.
  const small = document.createElement('canvas'), smallG = small.getContext('2d', { willReadFrequently: true });
  function subject() {
    const cv = stage.renderer.domElement, r = cv.getBoundingClientRect();
    if (r.width < 2 || !cv.classList.contains('on')) return null;
    const w = Math.round(r.width / 4), h = Math.round(r.height / 4);
    small.width = w; small.height = h;
    const away = [stage.floor, stage.beam, stage.dust].filter((o) => o && o.visible);
    away.forEach((o) => { o.visible = false; });
    draw.call(stage);                                          // the picture is only there in the task that drew it
    smallG.drawImage(cv, 0, 0, w, h);
    away.forEach((o) => { o.visible = true; });
    return { a: smallG.getImageData(0, 0, w, h).data, w, h, r };
  }
  /** How much of a box (CSS pixels) is over the subject, 0…1. */
  function over(M, b) {
    const x0 = Math.max(0, Math.floor((b.l - M.r.left) / 4)), x1 = Math.min(M.w, Math.ceil((b.r - M.r.left) / 4));
    const y0 = Math.max(0, Math.floor((b.t - M.r.top) / 4)), y1 = Math.min(M.h, Math.ceil((b.b - M.r.top) / 4));
    let on = 0, all = 0;
    // (Solid and lit: a black sheet with nothing on it is not there to see.)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * M.w + x) * 4; all++; if (M.a[i + 3] > 140 && Math.max(M.a[i], M.a[i + 1], M.a[i + 2]) >= 12) on++; }
    return all ? on / all : 0;
  }
  // Type that belongs to the subject (a figure riding a bar, a label under a stack) is meant to be on or beside it.
  const RIDES = '.pin, .tag, .twl, .cue, .probe, .dive, .dive-pin, .pl, .pt-strip, .setup';
  const AIR = 3;                                               // the least clear space between two pieces of type, in pixels

  const seen = audit.seen = [];                                // every state that was measured, in order
  function check(where, root, { vertical = true, skip = '', onSubject = false, cover = '' } = {}) {
    const W = innerWidth, H = innerHeight;
    seen.push(where);
    const inked = [];
    // A bar along the bottom with a solid backing (below its fade, which is its top padding): what scrolls under
    // it is not on screen there.
    const lids = cover ? [...root.querySelectorAll(cover)].map((c) => ({ c, top: c.getBoundingClientRect().top + parseFloat(getComputedStyle(c).paddingTop) })) : [];
    const M = onSubject ? subject() : null;
    // The controls on screen (the slash in the corner, the rail along the bottom): no words may run under them.
    const corners = [...document.querySelectorAll('.slash-menu.on:not(.open) .slash-btn, .view.on .pline')]
      .filter((b) => b.checkVisibility && b.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
      .map((b) => ({ b, r: b.getBoundingClientRect(), name: b.classList[1] || b.className }));
    for (const el of root.querySelectorAll('*')) {
      let text = false;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { text = true; break; }
      if (!text || (skip && el.closest(skip))) continue;
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const rg = document.createRange();
      rg.selectNodeContents(el);
      const r0 = rg.getBoundingClientRect();
      if (r0.width < 1 || r0.height < 1) continue;
      // Only the ink that shows: whatever a folded-up or scrolled box hides is not on screen to touch anything.
      // (Hand-written lines are meant to run close, and a row that scrolls sideways is not cut off.)
      let boxes = el.closest('.letter') ? [] : ink(el);
      for (let a = el; a && a !== document.body && boxes.length; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const c = a.getBoundingClientRect();
        boxes = boxes.map((k) => ({ l: Math.max(k.l, c.left), r: Math.min(k.r, c.right), t: Math.max(k.t, c.top), b: Math.min(k.b, c.bottom) })).filter((k) => k.r - k.l > 1 && k.b - k.t > 1);
      }
      for (const k of lids) if (!k.c.contains(el)) boxes = boxes.map((x) => ({ ...x, b: Math.min(x.b, k.top) })).filter((x) => x.b - x.t > 1);
      if (boxes.length) inked.push({ el, boxes });
      if (M && boxes.length && !el.closest(RIDES)) {
        const k = Math.max(...boxes.map((b) => over(M, b)));
        if (k >= 0.12) out.add(`${where} · “${said(el)}” sits on the subject (${Math.round(k * 100)}% of it) [.${String(el.className).split(' ')[0]} @ ${Math.round(parseFloat(getComputedStyle(el).fontSize))}px]`);
      }
      const why = [];
      // What a box that hides its overflow cuts away is not on screen to run off it (a name shortened with "…").
      let r = r0;
      for (let a = el; a && a !== root; a = a.parentElement) {
        if (!/(hidden|clip)/.test(getComputedStyle(a).overflowX)) continue;
        const c = a.getBoundingClientRect();
        r = { left: Math.max(r.left, c.left), right: Math.min(r.right, c.right), top: r.top, bottom: r.bottom };
      }
      let pans = false;                                       // inside a row that scrolls sideways (and is meant to)
      for (let a = el.parentElement; a && a !== root && !pans; a = a.parentElement) pans = /(auto|scroll)/.test(getComputedStyle(a).overflowX) && a.scrollWidth > a.clientWidth + 1;
      if (!pans && r.left < -1) why.push(`${Math.round(-r.left)}px off the left`);
      if (!pans && r.right > W + 1) why.push(`${Math.round(r.right - W)}px off the right`);
      if (vertical && r.top < -1) why.push(`${Math.round(-r.top)}px off the top`);
      if (vertical && r.bottom > H + 1) why.push(`${Math.round(r.bottom - H)}px off the bottom`);
      for (const k of corners) {
        if (k.b.contains(el)) continue;
        if (r.left < k.r.right - 2 && r.right > k.r.left + 2 && r.top < k.r.bottom - 2 && r.bottom > k.r.top + 2) why.push(`under the ${k.b.classList.contains('pline') ? 'rail' : 'slash'}`);
      }
      for (let a = el; a && a !== root; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(hidden|clip)/.test(cs.overflowX)) {
          if (cs.textOverflow === 'ellipsis') break;           // shortened on purpose, and it says so with its "…"
          const b = a.getBoundingClientRect();
          if (r0.right > b.right + 1.5 || r0.left < b.left - 1.5) { why.push(`cut by .${String(a.className).split(' ')[0]}`); break; }
        }
      }
      if (why.length) {
        const path = [];
        for (let a = el; a && a !== root && path.length < 3; a = a.parentElement) path.unshift(a.tagName.toLowerCase() + (a.className ? '.' + String(a.className).trim().split(/\s+/).join('.') : ''));
        out.add(`${where} · “${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 26)}” ${why.join(', ')} [${path.join(' > ')} @ ${Math.round(parseFloat(getComputedStyle(el).fontSize))}px]`);
      }
    }
    // No two pieces of type may touch.
    for (let i = 0; i < inked.length; i++) for (let j = i + 1; j < inked.length; j++) {
      const A = inked[i], B = inked[j];
      if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
      let deep = 0;
      for (const a of A.boxes) for (const b of B.boxes) {
        const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t) + AIR;
        if (x > 2 && y > 0) deep = Math.max(deep, y);
      }
      if (deep) out.add(`${where} · “${said(A.el)}” and “${said(B.el)}” ${deep > AIR ? `overlap by ${Math.round(deep - AIR)}px` : `are ${Math.round(AIR - deep)}px apart`} [.${String(A.el.className).split(' ')[0]} @ ${Math.round(parseFloat(getComputedStyle(A.el).fontSize))}px / .${String(B.el.className).split(' ')[0]}]`);
    }
  }

  const slide = () => document.querySelector('.slide.on');
  async function look(where) { run(24); await settle(); check(where, document.getElementById('story'), { onSubject: true }); }

  // What a hand can do to each chapter, as the events the stage would send.
  const touches = {
    volume: (Y) => Array.from({ length: 12 }, (_, m) => ({ month: m })),
    spike: (Y) => [{ day: 250, label: 'September 30', amount: 98765 }, { day: Y.spike.doy, label: Y.spike.label, amount: Y.spike.amount }],
    issued: (Y) => [{ card: 0, of: 300 }, { card: 299, of: 300 }],
    vendors: (Y) => Array.from({ length: 12 }, (_, m) => ({ month: m, sticky: true })),
    mix: (Y) => Y.mix.map((_, k) => ({ part: k })),
    clock: (Y) => [0, 5, 12, 17, 23].map((h) => ({ idx: h, value: Y.hours[h] })),
    hours: (Y) => [0, 25, 51].map((w) => ({ idx: w, value: Y.weeks[w] })),
    map: (Y) => Y.countries.map((c) => ({ place: c })),
    standing: () => [1, 2, 3, 4, 5].map((n) => ({ poke: n })),
    field: () => [1, 2, 3, 0].map((k) => ({ feat: k })),
    twin: () => [1, 2, 3].map((n) => ({ poke: n })),
    returned: () => [{ face: 1 }, { face: 2 }],
  };

  async function reel(tag, opts = {}) {
    story.open(story.Y, opts);
    story.paused = true;                                   // stay on each chapter until we move on
    for (let i = 0; i < story.list.length; i++) {
      story.go(i);
      const c = story.chapter, where = `${tag} ${c.id}`;
      run(20); run(40); await settle(); check(`${where} (setup)`, document.getElementById('story'));
      run(110); await look(where);
      run(150); await look(`${where} (late)`);
      for (const d of (touches[c.id] ? touches[c.id](story.Y) : [])) {
        stage.emit('focus', d);
        await look(`${where} touched ${JSON.stringify(d).slice(0, 40)}`);
      }
      stage.emit('focus', null);
      // What the chapter says by itself after its figure lands, one beat at a time (story.js).
      while (story.beats && story.beatK < story.beats.length - 1) { story.playBeat(); await look(`${where} beat ${story.beatK}`); }
      if (c.id === 'agents') for (const b of slide().querySelectorAll('[data-seg]')) { b.click(); await look(`${where} ${b.textContent}`); }
      // The deep dive (dive.js): its panel, then rows picked in turn (every country; elsewhere the first, middle and
      // last), with the reel's words saying what each one is. The panel scrolls, so only sideways overflow counts in it.
      const D = story.dive;
      if (D && D.books) {
        D.show(); run(30); await settle();
        check(`${where} dive`, D.el, { vertical: false });
        const rows = D.books.rows;
        const ks = c.id === 'map' ? rows.map((_, k) => k) : [...new Set([0, Math.floor(rows.length / 2), rows.length - 1])].filter((k) => rows[k]);
        for (const k of ks) {
          D.pick(k); run(14); await settle();
          check(`${where} dive · ${rows[k].name}`, D.el, { vertical: false });
          check(`${where} dive · ${rows[k].name} (words)`, document.getElementById('story'));
        }
        D.hide(); run(10); await settle();
      }
    }
    story.go(story.list.length);
    await look(`${tag} index`);
    // Each case in turn, as the stage would report it.
    for (let k = 0; k < story.list.length; k++) { stage.emit('focus', { centre: k }); await look(`${tag} index, case ${story.list[k].id}`); }
  }

  const year0 = S.state.year;
  if (want('reel')) for (const y of years) {
    hub.cb.onYear(y);
    hub.cb.onPlay();
    await reel(String(y));
  }
  hub.cb.onYear(year0);
  hub.cb.onPlay();
  if (want('types')) for (const t of ['globetrotter', 'admachine', 'saas', 'nightshift', 'rocket', 'operator']) {
    story.open(story.Y, { at: 'standing', type: t });
    story.paused = true;
    run(180); await settle();
    check(`type ${t}`, document.getElementById('story'));
  }

  // The party: the lobby, then the game sampled as it plays itself (it runs on its own clock: ten seconds to vote,
  // the count, the verdict), with you voting in every other round; then the final and the chat. Once with the
  // stand-ins, once with long names at the table.
  const P = document.getElementById('party');
  const press = (act) => { const b = P.querySelector(`[data-act="${act}"]`); if (b && b.checkVisibility && b.checkVisibility()) { b.click(); return true; } return false; };
  const play = async (tag) => {
    story.cb.onParty();
    run(40); await settle();
    // Someone who has not said who they are is asked first.
    if (party.phase === 'name') {
      check(`${tag} name`, P);
      party.el.input.value = party.el.input.value || 'Sam';
      party.join();
      run(30); await settle();
    }
    check(`${tag} lobby`, P);
    if (!press('start')) { out.add(`${tag} · the sweep could not start the game (no Start on screen in "${party.phase}")`); return; }
    for (let n = 0, voted = -1; n < 420 && party.phase !== 'awards'; n++) {
      run(12); await settle();
      const r = party.at ?? party.i ?? 0;
      // (While a question is being asked the cards are still on their way down, and the names under them are
      // not shown until they arrive: nothing to measure yet.)
      if (party.clock && party.clock.stage === 'ask' && party.clock.t < 1.2) continue;
      check(`${tag} round ${r + 1} ${party.clock ? party.clock.stage : party.phase}`, P);
      if (r % 2 === 0 && voted !== r && party.clock && party.clock.stage === 'vote') { voted = r; const g = P.querySelector('[data-act="guess"], .pl'); if (g) g.click(); else stage.emit('tap', { card: 0 }); }
    }
    if (party.phase !== 'awards') out.add(`${tag} · the sweep never reached the final (stopped in "${party.phase}", round ${(party.i ?? 0) + 1})`);
    run(60); await settle(); check(`${tag} final`, P);
    if (press('log')) { run(10); await settle(); check(`${tag} chat`, P.querySelector('.pt-log') || P, { vertical: false }); press('log-close'); }
    press('close');
    run(20); await settle();
  };
  if (want('party')) try {
    const who = localStorage.getItem('slashed.me');
    const games = localStorage.getItem('slashed.parties');   // (the games it plays are not kept)
    // Its screens change on real timers, which this sweep does not wait for: with motion reduced they change at once.
    const calm = party.reduced;
    party.reduced = true;
    await play('party');
    const key = 'slashed.party', kept = localStorage.getItem(key);
    localStorage.setItem(key, JSON.stringify(['Wolverhampton Outdoor Supply Co', 'Fig & Thistle', 'Quartermaster Logistics Group', 'Bo', 'São Miguel Importações'].map((name, i) => (
      { id: `t${i}`, name, type: 'rocket', joined: true, spend: 9876543 * (i + 1), cards: 12345, miles: 12450, hours: 1890, returned: 987654 }))));
    await play('party, long names');
    if (kept === null) localStorage.removeItem(key); else localStorage.setItem(key, kept);
    if (who === null) localStorage.removeItem('slashed.me');
    if (games === null) localStorage.removeItem('slashed.parties'); else localStorage.setItem('slashed.parties', games);
    party.reduced = calm;
  } catch (e) { out.add(`party · the sweep could not play it: ${e.message}`); }

  // Story: ride to every stop in each year and read its caption once the figure has counted.
  const J = S.journey, JR = document.getElementById('journey');
  if (J && hub.cb.onStory && want('story')) {
    for (const y of years) {
      hub.cb.onYear(y);
      hub.cb.onStory();
      run(40);
      for (let i = 0; i < J.n; i++) {
        J.go(i, 0.2);
        run(90); await settle(); check(`story ${y} ${J.stops[i].id}`, JR);
      }
      run(200); await settle(); check(`story ${y} end of the line`, JR);
    }
    hub.cb.onYear(year0);
  }

  // The overview scrolls, so only sideways overflow counts there.
  story.cb.onExplore();
  if (want('overview')) {
  await settle(); check('overview', document.getElementById('hub'), { vertical: false, skip: '.months, .menu', cover: '.dock' });
  // …and all the way down it, a screen at a time.
  const roll = document.querySelector('#hub .hub-scroll');
  if (roll) {
    for (let y = roll.clientHeight * 0.7, n = 1; y < roll.scrollHeight - roll.clientHeight + roll.clientHeight * 0.7 && n < 24; y += roll.clientHeight * 0.7, n++) {
      roll.scrollTop = y; await settle();
      check(`overview, screen ${n + 1}`, document.getElementById('hub'), { vertical: false, skip: '.months, .menu', cover: '.dock' });
    }
    roll.scrollTop = 0; await settle();
  }
  // A month opens in place, in two places: under the row of months (the longest month name, and the biggest
  // figure), and under the year's bars. Each is checked where it opens, and all the way down it.
  const opened = async (what, box) => {
    await settle();
    for (let n = 0, y = roll.scrollTop + box.getBoundingClientRect().top - roll.getBoundingClientRect().top - 120; n < 4; n++, y += roll.clientHeight * 0.7) {
      roll.scrollTop = Math.max(0, y); await settle();
      check(`overview, ${what}${n ? `, screen ${n + 1}` : ''}`, document.getElementById('hub'), { vertical: false, skip: '.months, .menu', cover: '.dock' });
      if (box.getBoundingClientRect().bottom < roll.getBoundingClientRect().bottom) break;
    }
  };
  if (roll && hub.pick) {
    const Y = S.year(), big = Y.peakMonth;
    for (const m of [8, big]) { hub.pick('top', m); await opened(`${m === big ? 'the biggest month' : 'September'} under the months`, hub.homes.top.el); }
    hub.pick('top', null); await settle();
    hub.pick('chart', big); await opened('a month under the bars', hub.homes.chart.el);
    hub.pick('chart', null); await settle();
    roll.scrollTop = 0; await settle();
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.add(`page · scrolls sideways by ${document.documentElement.scrollWidth - innerWidth}px`);
  }

  // The opening.
  if (want('opening')) {
    hub.cb.onIntro();
    run(60); await settle(); check('opening', document.getElementById('intro'));
    document.getElementById('intro').classList.add('cut', 'named');
    await settle(); check('opening, name shown', document.getElementById('intro'));
    document.getElementById('intro').classList.remove('cut', 'named');
  }

  quiet.remove();
  story.reduced = reduced;
  hub.reduced = hubReduced;
  stage.draw = draw;
  return [...out];
}
