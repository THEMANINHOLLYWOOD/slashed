// A sweep for text that leaves the screen or is cut off.
//
// Open the app with ?debug=1, then in the console:
//     const { audit } = await import('/dev/audit.js'); console.table(await audit());
//
// It walks every chapter of the reel (each year, each type), every state a
// touch can put a chapter in, the index, the party (three players and six), Story, the
// overview and the opening, and checks every piece of visible text against the
// edges of the screen and against any box that clips it. Nothing is drawn while
// it runs (the stage is stepped, not rendered), so it takes a few seconds.
// Run it at each screen size you care about.

export async function audit() {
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
  const reduced = story.reduced;
  story.reduced = true;

  function check(where, root, { vertical = true, skip = '' } = {}) {
    const W = innerWidth, H = innerHeight;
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
      const r = rg.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const why = [];
      if (r.left < -1) why.push(`${Math.round(-r.left)}px off the left`);
      if (r.right > W + 1) why.push(`${Math.round(r.right - W)}px off the right`);
      if (vertical && r.top < -1) why.push(`${Math.round(-r.top)}px off the top`);
      if (vertical && r.bottom > H + 1) why.push(`${Math.round(r.bottom - H)}px off the bottom`);
      for (const k of corners) {
        if (k.b.contains(el)) continue;
        if (r.left < k.r.right - 2 && r.right > k.r.left + 2 && r.top < k.r.bottom - 2 && r.bottom > k.r.top + 2) why.push(`under the ${k.b.classList.contains('pline') ? 'rail' : 'slash'}`);
      }
      for (let a = el; a && a !== root; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(hidden|clip)/.test(cs.overflowX)) {
          const b = a.getBoundingClientRect();
          if (r.right > b.right + 1.5 || r.left < b.left - 1.5) { why.push(`cut by .${String(a.className).split(' ')[0]}`); break; }
        }
      }
      if (why.length) {
        const path = [];
        for (let a = el; a && a !== root && path.length < 3; a = a.parentElement) path.unshift(a.tagName.toLowerCase() + (a.className ? '.' + String(a.className).trim().split(/\s+/).join('.') : ''));
        out.add(`${where} · “${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 26)}” ${why.join(', ')} [${path.join(' > ')} @ ${Math.round(parseFloat(getComputedStyle(el).fontSize))}px]`);
      }
    }
  }

  const slide = () => document.querySelector('.slide.on');
  async function look(where) { run(24); await settle(); check(where, document.getElementById('story')); }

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
  for (const y of [2026, 2025, 2024]) {
    hub.cb.onYear(y);
    hub.cb.onPlay();
    await reel(String(y));
  }
  hub.cb.onYear(year0);
  hub.cb.onPlay();
  for (const t of ['globetrotter', 'admachine', 'saas', 'nightshift', 'rocket', 'operator']) {
    story.open(story.Y, { at: 'standing', type: t });
    story.paused = true;
    run(180); await settle();
    check(`type ${t}`, document.getElementById('story'));
  }

  // The party: three players, then six with long names.
  const P = document.getElementById('party');
  const play = async (tag) => {
    story.cb.onParty();
    run(40); await settle(); check(`${tag} lobby`, P);
    P.querySelector('[data-act="start"]').click();
    for (let r = 0; r < 5; r++) {
      run(50); await settle(); check(`${tag} round ${r + 1}`, P);
      P.querySelector('[data-act="next"]').click();
      run(70); await settle(); check(`${tag} round ${r + 1} revealed`, P);
      P.querySelector('[data-act="next"]').click();
    }
    run(30); await settle(); check(`${tag} awards`, P);
  };
  await play('party of 3');
  const key = 'slashed.party', kept = localStorage.getItem(key);
  localStorage.setItem(key, JSON.stringify(['Wolverhampton Outdoor Supply Co', 'Fig & Thistle', 'Quartermaster Logistics Group', 'Bo', 'São Miguel Importações'].map((name, i) => (
    { id: `t${i}`, name, type: 'rocket', joined: true, spend: 9876543 * (i + 1), cards: 12345, miles: 12450, hours: 1890, returned: 987654 }))));
  await play('party of 6');
  if (kept === null) localStorage.removeItem(key); else localStorage.setItem(key, kept);

  // Story: ride to every stop in each year and read its caption once the figure has counted.
  const J = S.journey, JR = document.getElementById('journey');
  if (J && hub.cb.onStory) {
    for (const y of [2026, 2025, 2024]) {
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
  await settle(); check('overview', document.getElementById('hub'), { vertical: false, skip: '.months, .menu' });
  const bar = document.querySelector('#hub .chart button');
  if (bar) { bar.click(); await settle(); check('overview month', document.getElementById('hub'), { vertical: false, skip: '.months, .menu' }); }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.add(`page · scrolls sideways by ${document.documentElement.scrollWidth - innerWidth}px`);

  // The opening.
  hub.cb.onIntro();
  run(60); await settle(); check('opening', document.getElementById('intro'));
  document.getElementById('intro').classList.add('cut', 'named');
  await settle(); check('opening, name shown', document.getElementById('intro'));
  document.getElementById('intro').classList.remove('cut', 'named');

  quiet.remove();
  story.reduced = reduced;
  stage.draw = draw;
  return [...out];
}
