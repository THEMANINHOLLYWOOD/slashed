// Wrapped — the one control: a slash in the top-right corner.
//
// Everything that used to sit in the corners (Share, the way out, the deep dive's pill) lives behind it, so the
// screen shows the year and nothing else. Tap it and it opens into a small glass panel: what can be done here
// (share, your stats, ask about your year), every chapter or stop to go straight to, the other ways through the
// year, and the way out. The slash turns into a ✕ to close it.
//
// The view on screen says what is in it: `use(() => model)`, where a model is
//   { actions: [{ label, hint, gold, fn }], chips: { kicker, open, items: [{ label, on, to, sep, fn }] },
//     list: { kicker, items: [{ n, label, value, on, fn }] }, links: [{ label, fn }], pause(on) }
// It is read again each time the menu opens, so it always says where you are.
//
// A menu shows only what is needed first; the rest is one tap in, and opens where it stands (a `.mn-fold`):
//   ways: { label, now, note, items: [{ label, name, glyph, on, off, fn }] }   one row ("Explore", and at its right the way in
//     use) that opens into every way to get about, as small icons: the one in use is lit, one that cannot be taken yet
//     (`off`) is dim, and `note` says why;
//   list.fold   the chapters or stops as one line naming the one you are at, opening into all of them;
//   more: [{ label, hint, fn, stay, sync }]   a last quiet line, "More", for what is seldom wanted.
//
// On a phone it is not a panel but the whole screen: the year dims and blurs behind it and the words come up one
// after another; closing, they leave the same way before the year comes back (`closing`, see hide). Every row
// answers a cursor and a press in its own way (menu.css), and the one chosen lights for a breath before it acts.
// `onToggle(open)` tells whoever owns the stage, so the picture can step back while the menu has the screen.
//
// Above all of it sits the name you go by (`menu.you = { get, set, max }`): tap it and it becomes a field in place;
// Enter keeps the new name, Esc leaves it as it was.
//
// What other people send you (nudge.js: someone asking you into a party) never pops up over the year. `inbox(items)`
// keeps it here: the slash wears a small +1 (the count) until it is answered, and the panel opens with it at its
// head, one line each, with the one thing to do about it (Join) and a way to put it away.
//
// A row may open a page of its own inside the panel instead of leaving it (`enter`): everything in the panel fades
// out, the page takes its place (the panel growing to hold it on a wide screen), and Back brings it all back. Ask
// about your year is one (ask.js), a bot's controls another (together.js). An action marked `stay` keeps the menu
// open for it.
//
// Where you can go is the same row in every menu, at its foot (`places` in the model: Overview, Reel, Story, Spatial,
// Party; the one you are in is lit, and in a party each says how many are there), and under it the ways out of
// whatever you are in (`exits`: Sound on or off, Leave Spatial, Leave the party). Who else is here now is a section of its own
// (`people`: a name, where they are, and Join / Bring).
//
// In a party (together.js) every world's menu begins with the party: `party` in the model,
//   { kicker, note, people: [{ name, ink, where, you, bot, lead, pts, fn, x }], go: { kicker, items: [{ label, glyph,
//     on, n, fn }] }, acts: [{ label, sync, fn }] }
// who is here (each in their ink, with where they are; a tap goes to them, ✕ sends a bot away), the worlds to go to
// together, and a row of small words (Invite, Chat, …), always on one line (`fit`). A `sync` one acts inside the tap itself, so a phone's
// keyboard or share sheet may come up for it. While a party is on, the slash wears a thin ring in your ink (`party`).
// `party.wear` is what your card wears there: wearmenu.js draws that block and takes its taps (`data-k="w"`).

import { esc, eatClick } from './util.js';
import { ic } from './icons.js';
import { wearHtml, wearPick } from './wearmenu.js';
import { fx } from './sound.js';
import { friendCard } from './met.js';   // a friend's card (the Friends row)

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../menu.css', import.meta.url).href;
document.head.appendChild(link);
// Until its sheet has arrived what it builds stays out of the page: shown unstyled, it would flash up and then
// slide away as the styles came in.
const styled = new Promise((r) => { link.onload = link.onerror = r; });

export class Menu {
  constructor(host) {
    this.provider = null;
    this.model = null;
    this.open = false;
    const el = this.el = document.createElement('div');
    el.className = 'slash-menu';
    el.innerHTML = `
      <div class="mn-scrim" aria-hidden="true"></div>
      <button class="slash-btn" aria-label="Menu" aria-expanded="false" aria-haspopup="menu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path class="s1" d="M12 5.2v13.6"/><path class="s2" d="M12 5.2v13.6"/></svg>
        <span class="mn-badge" aria-hidden="true" hidden></span><i class="mn-ring" aria-hidden="true"></i>
      </button>
      <button class="mn-cam" type="button" aria-label="Camera" hidden>${ic('camera')}</button>
      <nav class="mn" aria-label="Menu"><div class="mn-you" hidden></div><div class="mn-box" hidden></div><div class="mn-in"></div><div class="mn-foot"></div>
        <section class="mn-sub" hidden>
          <header class="mn-sub-h"><button class="mn-back" type="button" data-back aria-label="Back to the menu"><span class="eyebrow mn-sub-k"></span></button><span class="mn-sub-t"></span></header>
          <div class="mn-sub-b"></div>
        </section></nav>`;
    el.style.display = 'none';
    styled.then(() => el.style.removeProperty('display'));
    host.appendChild(el);
    this.btn = el.querySelector('.slash-btn');
    this.panel = el.querySelector('.mn');
    this.body = el.querySelector('.mn-in');
    this.foot = el.querySelector('.mn-foot');
    this.youEl = el.querySelector('.mn-you');
    this.subEl = el.querySelector('.mn-sub');
    this.pane = null;                                // the page open inside the panel (enter), if one is
    addEventListener('resize', () => { if (this.open) { this.fitRows(); this.fit(); } }, { passive: true });
    this.folds = new Set();                          // which folds stand open (kept while the menu is drawn again in place)
    this.you = null;
    this.boxEl = el.querySelector('.mn-box');
    this.badge = el.querySelector('.mn-badge');
    this.box = [];
    this.badge.addEventListener('animationend', () => this.badge.classList.remove('new'));
    this.boxEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-b]');
      if (!b) return;
      const it = this.box.find((x) => String(x.id) === b.dataset.id);
      if (!it) return;
      if (b.dataset.b === 'x') {
        // Put away: the line folds up in place (the last one takes its hairline with it), and the menu stays.
        (this.box.length === 1 ? this.boxEl : b.closest('.mn-msg')).classList.add('gone');
        setTimeout(() => it.drop && it.drop(), this.reduced ? 0 : 300);
        return;
      }
      b.classList.add('picked');
      setTimeout(() => { this.hide(); it.fn && it.fn(); }, this.reduced ? 0 : 130);
    });
    this.youEl.addEventListener('click', (e) => { if (e.target.closest('[data-you]')) this.rename(); });
    this.youEl.addEventListener('submit', (e) => { e.preventDefault(); this.renamed(true); });
    this.btn.addEventListener('click', () => (this.open ? this.hide() : this.show()));
    // The camera (camera.js), beside the slash while the menu is open, where the stage is the screen:
    // `menu.camera = { ok: () => boolean, fn }`.
    this.camera = null;
    this.camBtn = el.querySelector('.mn-cam');
    this.camBtn.addEventListener('click', () => { const C = this.camera; this.hide(); if (C) setTimeout(() => C.fn(), this.reduced ? 0 : 160); });
    el.querySelector('.mn-scrim').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.hide();
      // The menu goes at once, so the click that follows the finger's lifting would land on whatever was under the
      // dim (a button on the overview, a mark on the reel): that one click is eaten.
      eatClick();
    });
    this.panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-back]')) { this.back(); return; }
      const b = e.target.closest('[data-k]');
      if (!b || !this.model || this.picking || this.pane) return;
      const k = b.dataset.k, i = Number(k.slice(1)), m = this.model;
      fx('pick');                                                    // a row chosen (src/touch.js)
      if ('qgbxiw'.includes(k[0])) return this.partyPick(b, k[0], i);
      if (k[0] === 'o' || k[0] === 'n') return this.peoplePick(b, k);
      // A friend: on now, the menu goes and you go to them; not known to be on, their page is asked first, here.
      if (k[0] === 'y') {
        const f = m.friends && m.friends.items[i];
        if (!f || !f.fn) return;
        if (!f.on) { b.classList.add('busy'); f.fn(); return; }
        b.classList.add('picked'); this.picking = true;
        setTimeout(() => { this.picking = false; this.go(f.fn); }, this.reduced ? 0 : 130);
        return;
      }
      // The ways to look are one quiet line until it is asked for: then the choices unfold in place, and the menu stays.
      if (k[0] === 't') {
        const set = b.closest('.mn-chipset'), open = !set.classList.contains('open');
        set.classList.toggle('open', open);
        b.setAttribute('aria-expanded', String(open));
        if (open) this.folds.add('chips'); else this.folds.delete('chips');
        return;
      }
      // A fold (Explore, the chapters, More) opens where it stands, and the menu stays.
      if (k[0] === 'f') return this.unfold(b.closest('.mn-fold'));
      const it = k[0] === 'a' ? m.actions[i] : k[0] === 'l' ? m.list.items[i] : k[0] === 'c' ? m.chips.items[i] : k[0] === 'p' ? m.places.items[i]
        : k[0] === 'v' ? m.ways && m.ways.items[i] : k[0] === 'm' ? m.more && m.more[i] : (m.exits || m.links)[i];
      if (!it) return;
      // A way that cannot be taken yet: the line under them says why, and nothing else happens.
      if (it.off) { const n = b.closest('.mn-fold').querySelector('.mn-ways-note'); if (n) { n.classList.remove('say'); void n.offsetWidth; n.classList.add('say'); } return; }
      const fn = it.fn;
      if (it.sync && it.value != null) { fn && fn(); this.refresh(); return; }   // (a switch, flipped in place inside the tap: Sound)
      // The one chosen lights for a breath, then the menu leaves and it happens.
      b.classList.add('picked');
      // (One that opens a page inside the panel keeps the menu: `stay`.)
      if (it.stay) { this.picking = true; setTimeout(() => { this.picking = false; b.classList.remove('picked'); fn && fn(); if (k[0] === 'm') this.refresh(); }, this.reduced ? 0 : 110); return; }
      if (it.sync) { this.go(fn); return; }                          // inside the tap: a share sheet
      if (k[0] === 'c') {
        // Among the chips, the one that will be lit afterwards: the one tapped, or the one a tap puts it back to.
        const to = m.chips.items[i].to, lit = (to != null && b.parentNode.querySelector(`[data-k="c${to}"]`)) || b;
        b.parentNode.querySelectorAll('.mn-chip').forEach((x) => { x.classList.toggle('on', x === lit); x.toggleAttribute('aria-pressed', false); });
        lit.setAttribute('aria-pressed', 'true');
      }
      this.picking = true;
      setTimeout(() => { this.picking = false; this.go(fn); }, this.reduced ? 0 : 130);
    });
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // iOS shows :active only where something listens for touches.
    el.addEventListener('touchstart', () => {}, { passive: true });
    // While it is open the keys are its own: Esc closes it, and nothing reaches the view underneath.
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (this.pane) {
        // A share sheet over it has the keys while it is up: its Esc closes the sheet, not this.
        if (document.querySelector('#sheet-root .sheet-backdrop')) return;
        if (e.key === 'Escape') { e.preventDefault(); this.back(); }
        e.stopImmediatePropagation();
        return;
      }
      if (e.key === 'Escape' && this.editing) { e.preventDefault(); e.stopImmediatePropagation(); this.renamed(false); return; }
      if (e.key === 'Enter' && this.editing) return;                 // the field's own form keeps it
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); this.btn.focus({ preventScroll: true }); }
      if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopImmediatePropagation();
      else if (e.key === ' ' && !e.target.closest('button')) e.stopImmediatePropagation();
    }, true);
  }

  /**
   * Open or close a fold. Opening, the panel follows it down as it grows, so what it holds is never left under the
   * edge (and never so far that its own line goes off the top).
   */
  unfold(set) {
    if (!set) return;
    const open = !set.classList.contains('open'), name = set.dataset.f;
    set.classList.toggle('open', open);
    set.querySelector('.mn-fold-h').setAttribute('aria-expanded', String(open));
    if (open) this.folds.add(name); else this.folds.delete(name);
    if (!open) return;
    // Where the panel will rest once the fold is open is known now (what it holds is laid out, only clipped), so the
    // panel eases there in one smooth move, setting off and settling gently, over the time the fold takes to grow:
    // following the fold's edge frame by frame instead set the whole menu racing up from a standstill and stopping dead.
    const B = this.body, inner = set.querySelector('.mn-fold-in'), box = set.querySelector('.mn-fold-b');
    if (!B || !inner || !box) return;
    const top = (el) => { let y = 0; for (let e = el; e && e !== B; e = e.offsetParent) y += e.offsetTop; return y; };
    const y = top(set), h = set.offsetHeight - box.offsetHeight + inner.scrollHeight;
    const from = B.scrollTop, to = Math.min(y + 1, y + h - B.clientHeight + 26, B.scrollHeight - B.clientHeight + inner.scrollHeight - box.offsetHeight);
    if (!(to > from + 0.5)) return;
    if (this.reduced) { B.scrollTop = to; return; }
    const t0 = performance.now(), dur = 560;
    let last = from;
    const step = () => {
      if (!set.isConnected || !set.classList.contains('open')) return;
      if (Math.abs(B.scrollTop - last) > 2) return;                    // a finger took the panel: it is theirs now
      const k = Math.min(1, (performance.now() - t0) / dur), e = k * k * k * (k * (k * 6 - 15) + 10);
      B.scrollTop = last = from + (to - from) * e;
      last = B.scrollTop;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /**
   * A row's act: it happens, and the menu leaves, unless what it opened is a page of the menu itself (a sheet docked in
   * the panel, dock.js): then the menu stays and the rows fade into that page, with nothing closing and reopening.
   */
  go(fn) {
    const was = this.pane;
    if (fn) fn();
    if (this.open && this.pane && this.pane !== was) return;
    this.hide();
  }

  /** A pick in the Party section. A bot sent away leaves the menu open (the section is drawn again); the rest act as any row. */
  partyPick(b, kind, i) {
    const P = this.model && this.model.party;
    if (!P) return;
    if (kind === 'w') return wearPick(b, P.wear);                     // (what your card wears: in place, wearmenu.js)
    const it = kind === 'q' ? P.people[i] : kind === 'x' ? P.people[i] : kind === 'g' ? P.go.items[i] : kind === 'i' ? P.inks && P.inks.items[i] : P.acts[i];
    if (!it) return;
    if (kind === 'i') { it.fn(); setTimeout(() => this.refresh(), 60); return; }     // (your slash's colour: in place)
    // (A bot's row opens its controls, a page inside the panel.)
    if (kind === 'q' && it.open) { b.classList.add('picked'); setTimeout(() => { b.classList.remove('picked'); it.open(); }, this.reduced ? 0 : 110); return; }
    const fn = kind === 'x' ? it.x : it.fn;
    if (!fn) return;
    if (it.stay) { fn(); setTimeout(() => this.refresh(), 60); return; }      // (acts in place: Add a bot)
    if (kind === 'x') { b.closest('.mn-pp').classList.add('gone'); fn(); setTimeout(() => this.refresh(), 360); return; }
    b.classList.add('picked');
    if (it.sync) { this.go(fn); return; }                             // inside the tap: a keyboard, a share sheet
    this.picking = true;
    setTimeout(() => { this.picking = false; this.go(fn); }, this.reduced ? 0 : 130);
  }

  /**
   * Something the menu shows has changed while it is open (the party, who is here): it is drawn again in place,
   * without its entrance, and stays where it was scrolled to. A page open inside it hears of it instead (`refresh`).
   */
  refresh() {
    if (!this.open || !this.provider) return;
    if (this.pane) { if (this.pane.refresh) this.pane.refresh(); return; }
    if (this.picking || this.editing) return;
    const m = this.provider();
    if (!m) return;
    const top = this.body.scrollTop;
    // (Drawn again, the row that had the keys' focus is a new one: the focus goes back to it, not to the page.)
    const a = document.activeElement, fk = a && this.body.contains(a) && a.dataset ? a.dataset.k : null;
    this.model = m;
    this.el.classList.add('still');
    this.body.innerHTML = this.render(m);
    this.drawFoot(m);
    this.fitRows();
    this.body.scrollTop = top;
    if (fk) { const n = this.body.querySelector(`[data-k="${fk}"]`); if (n) n.focus({ preventScroll: true }); }
    if (top < 2) this.keep();
  }

  /** A pick among the people here now: `o<i>_<j>` one of a person's acts, `n0` the line under them (Add a bot). */
  peoplePick(b, k) {
    const P = this.model && this.model.people;
    if (!P) return;
    const [i, j] = k.slice(1).split('_').map(Number);
    const it = k[0] === 'n' ? P.add : P.items[i] && P.items[i].acts[j];
    if (!it || !it.fn) return;
    b.classList.add('picked');
    if (it.stay) { setTimeout(() => { it.fn(); this.refresh(); }, this.reduced ? 0 : 110); return; }
    this.picking = true;
    setTimeout(() => { this.picking = false; this.go(it.fn); }, this.reduced ? 0 : 130);
  }

  // ---------------------------------------------------------------- a page inside the panel

  /**
   * Open a page inside the panel: `{ el, kicker, tools, wide, fill, onLeave(), refresh() }`. What the menu held fades
   * out and `el` comes up in its place under a line of its own (Back, the page's name, its `tools`). On a wide screen
   * the panel glides to the height the page needs (`fill`: all there is) and, `wide`, a little wider. Closed, the menu
   * opens straight onto it.
   */
  enter(pane) {
    if (!this.provider || !pane || !pane.el) return false;
    const fresh = !this.open;
    if (fresh) this.show();
    if (!this.open) return false;
    if (!fresh) fx('swipe', { dir: 1 });                             // a page of the menu slides in
    if (this.editing) this.renamed(true);
    const was = this.pane;
    this.pane = pane;
    if (was && was !== pane && was.onLeave) was.onLeave();
    const S = this.subEl, P = this.panel;
    clearTimeout(this.subT); clearTimeout(this.sizeT);
    S.querySelector('.mn-sub-k').textContent = pane.kicker || '';
    const T = S.querySelector('.mn-sub-t');
    T.textContent = '';
    if (pane.tools) T.appendChild(pane.tools);
    const B = S.querySelector('.mn-sub-b');
    B.textContent = '';
    B.appendChild(pane.el);
    B.classList.toggle('fill', !!pane.fill);
    B.scrollTop = 0;
    S.hidden = false;
    S.setAttribute('aria-label', pane.label || pane.kicker || 'Menu');
    const from = P.offsetHeight;
    this.el.classList.add('sub');
    this.el.classList.toggle('wide', !!pane.wide);
    if (innerWidth > 640) {
      // (a phone's menu is the whole screen: there is nothing to size)
      P.style.height = '9999px';
      const most = P.offsetHeight;                          // (the panel's own max-height has the last word)
      const cs = getComputedStyle(B);
      const need = pane.fill ? most : Math.min(most, S.querySelector('.mn-sub-h').offsetHeight + pane.el.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 2);
      if (fresh || this.reduced) P.style.height = `${need}px`;
      else { P.style.height = `${from}px`; void P.offsetHeight; P.style.height = `${need}px`; }
      // Once there, a page that fills keeps filling if the window changes.
      if (pane.fill) this.sizeT = setTimeout(() => { if (this.pane === pane) P.style.height = '100vh'; }, 720);
    }
    this.body.scrollTop = 0;
    return true;
  }

  /**
   * A sheet (share, your own data) inside the panel, as a page: `{ root, leave() }`. The sheet draws into `root`;
   * `leave()` (its Done) brings the menu's rows back, and `onBack` tells the sheet when the menu leaves it first.
   */
  dock({ kicker = '', label = '', wide = true, onBack = null } = {}) {
    const el = document.createElement('div');
    el.className = 'mn-pg mn-dock';
    // (`direct`: opened straight from the screen, the menu shut, as a tap on a country on the globe opens its books.
    // Leaving such a page goes back to the screen it came from, not to a menu nobody asked for.)
    const pane = { el, kicker, label, wide, direct: !this.open, onLeave: () => { if (onBack) onBack(); } };
    if (!this.enter(pane)) return null;
    // The sheet is drawn after the panel has sized itself to the empty page, and it changes as it goes (a step, a
    // note): on a wide screen the panel follows it, gliding to each new height.
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (this.pane !== pane) { ro.disconnect(); return; } this.fit(); });
      ro.observe(el);
    }
    return {
      root: el,
      leave: (hide = false) => {
        if (this.pane !== pane) return;
        pane.onLeave = null;
        if (hide || pane.direct) this.hide(); else this.back();
      },
    };
  }

  /** The panel glides to the height the open page needs now (a wide screen; on a phone the menu is the screen). */
  fit() {
    const pane = this.pane, S = this.subEl, P = this.panel;
    if (!pane || !this.open || pane.fill || innerWidth <= 640) return;
    const B = S.querySelector('.mn-sub-b'), cs = getComputedStyle(B), was = P.style.height;
    P.style.height = '9999px';
    const most = P.offsetHeight;                          // (the panel's own max-height has the last word)
    const need = Math.min(most, S.querySelector('.mn-sub-h').offsetHeight + pane.el.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 2);
    P.style.height = was;
    if (Math.abs(parseFloat(was) - need) < 2) return;
    void P.offsetHeight;
    P.style.height = `${need}px`;
  }

  /** Back from a page inside the panel: it leaves, and the menu's own rows come back as they are now. */
  back() {
    const p = this.pane;
    if (!p) return;
    if (p.direct) { this.hide(); return; }
    fx('back');
    this.pane = null;
    const m = this.provider ? this.provider() : null, P = this.panel;
    clearTimeout(this.sizeT);
    const from = P.offsetHeight;
    P.style.height = '';
    this.el.classList.remove('sub', 'wide', 'still');
    if (m) { this.model = m; this.body.innerHTML = this.render(m); this.drawYou(); this.drawFoot(m); this.fitRows(); }
    this.body.scrollTop = 0;
    this.keep();
    const to = P.offsetHeight;
    if (innerWidth > 640 && !this.reduced && Math.abs(to - from) > 2) {
      P.style.height = `${from}px`;
      void P.offsetHeight;
      P.style.height = `${to}px`;
      this.sizeT = setTimeout(() => { if (!this.pane) P.style.height = ''; }, 720);
    }
    this.unpane(340);
    if (p.onLeave) p.onLeave();
  }

  /** The page's box is emptied once it has faded (what it held is its owner's, and is only let go of). */
  unpane(after) {
    clearTimeout(this.subT);
    this.subT = setTimeout(() => {
      if (this.pane) return;
      this.subEl.hidden = true;
      this.subEl.querySelector('.mn-sub-b').textContent = '';
      this.subEl.querySelector('.mn-sub-t').textContent = '';
      if (!this.open) { this.el.classList.remove('sub', 'wide'); this.panel.style.height = ''; }
    }, this.reduced ? 0 : after);
  }

  /**
   * A heading never stands alone at the foot of the panel with its rows under the fold, where it reads as a heading
   * over nothing: if less than half its first row would show above the fade, it goes down under the fold with them
   * (the panel scrolls to it). Measured in layout (offsetTop), so the opening's movement does not count.
   */
  keep() {
    const B = this.body, H = B.clientHeight, FADE = 20;
    const heads = B.querySelectorAll('.mn-k, .mn-pty-k');
    for (const h of heads) h.style.marginTop = '';
    if (B.scrollHeight <= H + 1) return;
    const top = (el) => { let y = 0; for (let e = el; e && e !== B; e = e.offsetParent) y += e.offsetTop; return y; };
    for (const h of heads) {
      if (h.closest('.mn-fold:not(.open)')) continue;                // (folded away: it takes no room)
      const next = h.nextElementSibling, row = next && (next.tagName === 'OL' ? next.firstElementChild : next);
      if (!row) continue;
      const y = top(h);
      if (y < H && top(row) + row.offsetHeight / 2 > H - FADE) h.style.marginTop = `${parseFloat(getComputedStyle(h).marginTop) + H - y + 2}px`;
    }
  }

  /**
   * Every row of words in the panel stays on one line, at any width: a row that would run past the panel closes up
   * (menu.css) and then its words come down a little in size, never below 78% (a phone of 320 points holds every
   * row at that). Measured each time the panel is drawn, and when the window changes size. (Not `fit`, which is the
   * panel gliding to the height of a page opened in it: under one name the later one stood in for both, and a page
   * opened in the panel, as a country's books are, stayed the height of its empty box.)
   */
  fitRows() {
    for (const row of this.el.querySelectorAll('.mn-pty-acts, .mn-exits, .mn-pp-acts')) {
      const kids = [...row.children];
      for (const k of kids) k.style.fontSize = '';
      if (!row.clientWidth || row.scrollWidth <= row.clientWidth + 1) continue;
      const base = kids.map((k) => parseFloat(getComputedStyle(k).fontSize) || 15);
      for (let s = 0.95; s >= 0.78; s -= 0.035) {
        kids.forEach((k, j) => { k.style.fontSize = `${(base[j] * s).toFixed(2)}px`; });
        if (row.scrollWidth <= row.clientWidth + 1) break;
      }
    }
  }

  /** While a party is on, a thin ring in your ink round the slash ({ ink: 'r,g,b', n }); null: none. */
  party(on) {
    this.el.classList.toggle('pty', !!on);
    if (on) this.btn.style.setProperty('--pty', on.ink);
    this.btn.setAttribute('aria-label', on ? `Menu, party of ${on.n}` : this.box.length ? `Menu, ${this.box.length} new` : 'Menu');
  }

  /** Over the flight (its layer stands above the views): the slash stays on top while the plane is up. */
  over(on) { this.el.classList.toggle('fly', !!on); }

  /** Which view's menu this is (null: none on screen, as on the overview and the opening). */
  use(provider) {
    if (this.open) this.hide();
    this.provider = provider;
    this.el.classList.toggle('on', !!provider);
  }

  show() {
    if (!this.provider || this.open) return;
    const m = this.model = this.provider();
    if (!m) return;
    clearTimeout(this.subT); clearTimeout(this.sizeT);
    this.pane = null;
    this.el.classList.remove('sub', 'wide', 'still');
    this.subEl.hidden = true;
    this.panel.style.height = '';
    this.folds = new Set(m.ways && m.ways.open ? ['ways'] : []);
    this.body.innerHTML = this.render(m);
    this.camBtn.hidden = !(this.camera && this.camera.ok());
    this.editing = false;
    this.drawYou();
    this.drawn = null;
    this.drawBox();
    this.drawFoot(m);
    this.fitRows();
    this.open = true;
    clearTimeout(this.closingT);
    this.el.classList.remove('closing');
    this.el.classList.add('open');
    document.documentElement.classList.add('mn-up');           // (layers set on the page itself, above this one, step out: duo.css)
    this.onToggle && this.onToggle(true);
    this.btn.setAttribute('aria-expanded', 'true');
    m.pause && m.pause(true);
    // The place you are is in view.
    const on = this.body.querySelector('.mn-it.on');
    this.body.scrollTop = 0;
    this.keep();
    if (on && innerWidth > 640 && !on.closest('.mn-fold:not(.open)')) on.scrollIntoView({ block: 'nearest' });   // (on a phone the menu opens at its head: what can be done here comes first)
  }

  /**
   * What other people have sent: `items` [{ id, name, text, act, fn, drop }], newest first. The slash wears the count
   * (a new one lands on it with a breath of light, and is heard: main.js listens for `mn-new`), and an open panel
   * redraws its head in place.
   */
  inbox(items) {
    const had = this.box.length, ids = new Set(this.box.map((x) => x.id));
    this.box = items || [];
    const n = this.box.length, B = this.badge;
    B.hidden = !n;
    B.textContent = n ? String(n) : '';
    if (n > had && this.box.some((x) => !ids.has(x.id))) { B.classList.remove('new'); void B.offsetWidth; B.classList.add('new'); }
    this.btn.setAttribute('aria-label', n ? `Menu, ${n} new` : 'Menu');
    if (this.open) this.drawBox();
  }

  drawBox() {
    // A line that arrives while the panel is open comes in on its own; the rest stay where they were.
    const L = this.box, was = this.drawn;
    this.drawn = new Set(L.map((x) => x.id));
    this.boxEl.classList.remove('gone');
    this.boxEl.hidden = !L.length;
    this.boxEl.innerHTML = L.length ? L.map((x, i) => `
      <div class="mn-msg${was && !was.has(x.id) ? ' fresh' : ''}" style="--i:${i}">
        <p class="mn-msg-t"><b>${esc(x.name)}</b> <span>${esc(x.text)}</span></p>
        ${x.act ? `<button class="mn-msg-go" data-b="go" data-id="${x.id}">${esc(x.act)}</button>` : ''}
        <button class="mn-msg-x" data-b="x" data-id="${x.id}" aria-label="Put away">${ic('x', { w: 'regular' })}</button>
      </div>`).join('') : '';
  }

  /** The name row: the name, and a word saying it can be changed. */
  drawYou() {
    const Y = this.you;
    this.youEl.hidden = !Y;
    if (!Y) return;
    const n = Y.get();
    this.youEl.innerHTML = `<button class="mn-you-b" data-you aria-label="${n ? `Your name, ${esc(n)}. Change it` : 'Choose your name'}">
      <span class="mn-you-k">You</span><span class="mn-you-n${n ? '' : ' none'}">${esc(n || 'Choose a name')}</span><span class="mn-you-e">${n ? 'Change' : 'Set'}</span></button>`;
  }

  rename() {
    if (!this.you || this.editing) return;
    this.editing = true;
    const n = this.you.get();
    this.youEl.innerHTML = `<form class="mn-you-f" autocomplete="off"><span class="mn-you-k">You</span>
      <input class="mn-you-in" type="text" maxlength="${this.you.max || 18}" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Your name" aria-label="Your name" value="${esc(n)}">
      <button class="mn-you-e" type="submit">Save</button></form>`;
    const input = this.youEl.querySelector('input');
    input.focus({ preventScroll: true });
    input.select();
    input.addEventListener('blur', () => setTimeout(() => this.editing && this.renamed(true), 120));
  }

  /** Done with the field: keep what was typed (`save`), or leave the name as it was. */
  renamed(save) {
    if (!this.editing) return;
    const input = this.youEl.querySelector('input');
    this.editing = false;
    if (save && input && input.value.trim()) { this.you.set(input.value); fx('saved'); }
    this.drawYou();
    this.youEl.classList.remove('saved'); void this.youEl.offsetWidth; if (save) this.youEl.classList.add('saved');
  }

  hide() {
    if (!this.open) return;
    if (this.editing) this.renamed(true);
    this.open = false;
    this.el.classList.remove('open');
    document.documentElement.classList.remove('mn-up');
    // The words leave first, each a little after the last, and then the screen comes back.
    this.el.classList.add('closing');
    clearTimeout(this.closingT);
    this.closingT = setTimeout(() => this.el.classList.remove('closing'), 520);
    this.onToggle && this.onToggle(false);
    this.btn.setAttribute('aria-expanded', 'false');
    if (this.model && this.model.pause) this.model.pause(false);
    // A page inside goes with the panel (its owner hears it has been left).
    const p = this.pane;
    if (p) { this.pane = null; this.unpane(560); if (p.onLeave) p.onLeave(); }
  }

  /**
   * The foot of the panel, the same in every menu: where you can go (`places`, the one you are in lit), and under it
   * the ways out of whatever you are in (`exits`; a model without places gives its `links` here, as before).
   */
  drawFoot(m) {
    const P = m.places, X = m.exits || m.links || [];
    const places = P && P.items.length ? `<p class="mn-pl-k">${esc(P.kicker)}</p><div class="mn-go mn-pl" style="--n:${P.items.length}">${P.items.map((g, i) => `
      <button class="mn-go-b${g.on ? ' on' : ''}" data-k="p${i}" aria-label="${esc(P.kicker)}: ${esc(g.label)}${g.n ? `, ${g.n} there` : ''}${g.on ? ' (you are here)' : ''}"${g.on ? ' aria-current="page"' : ''}>${g.glyph}<span>${esc(g.label)}</span>${g.n ? `<b>${g.n}</b>` : ''}</button>`).join('')}</div>` : '';
    const exits = X.length ? `<div class="mn-exits">${X.map((l, i) => `<button class="mn-link${l.out ? ' out' : ''}" data-k="k${i}">${esc(l.label)}${l.value ? ` <b>${esc(l.value)}</b>` : ''}</button>`).join('')}</div>` : '';
    this.foot.innerHTML = places + exits;
    this.foot.classList.toggle('placed', !!places);
    this.foot.hidden = !(places || exits);
  }

  render(m) {
    const acts = (m.actions || []).map((a, i) => `
      <button class="mn-act${a.gold ? ' gold' : ''}" data-k="a${i}" style="--i:${i + (m.ways ? 1 : 0)}"><span>${esc(a.label)}</span>${a.hint ? `<small>${esc(a.hint)}</small>` : ''}</button>`).join('');
    const F = this.folds, caret = ic('caret-down', { w: 'regular' });
    const L = m.list;
    const rows = L && L.items.length ? `
      <ol class="mn-list">${L.items.map((it, i) => `
        <li style="--i:${Math.min(i, 16)}"><button class="mn-it${it.on ? ' on' : ''}" data-k="l${i}"${it.on ? ' aria-current="true"' : ''}>
          <span class="mn-l">${esc(it.label)}</span>${it.value ? `<span class="mn-v">${esc(it.value)}</span>` : ''}
        </button></li>`).join('')}
      </ol>` : '';
    // A long list (the chapters, the stops) is one line saying which you are at; asked for, all of them open under it.
    const at = L && L.fold ? L.items.find((x) => x.on) : null;
    const list = !rows ? '' : L.fold ? `
      <div class="mn-fold quiet${F.has('list') ? ' open' : ''}" data-f="list">
        <button class="mn-fold-h" data-k="f0" aria-expanded="${F.has('list')}"><span class="eyebrow">${esc(L.kicker)}</span><span class="mn-fold-v">${esc(at ? at.label : '')}</span>${caret}</button>
        <div class="mn-fold-b"><div class="mn-fold-in">${rows}</div></div>
      </div>` : `<p class="eyebrow mn-k">${esc(L.kicker)}</p>${rows}`;
    // The ways to get about (Story: the train, on foot, the gondola, everything there is to ride): one row, and in it
    // each as a small icon.
    const W = m.ways;
    const ways = W && W.items.length ? `
      <div class="mn-fold mn-ways${F.has('ways') ? ' open' : ''}" data-f="ways">
        <button class="mn-act mn-fold-h${W.gold ? ' gold' : ''}" data-k="f0" style="--i:0" aria-expanded="${F.has('ways')}"><span>${esc(W.label)}</span><small>${esc(W.now || '')}${caret}</small></button>
        <div class="mn-fold-b"><div class="mn-fold-in">
          <div class="mn-go mn-wy">${W.items.map((g, i) => `
            <button class="mn-go-b${g.on ? ' on' : ''}${g.off ? ' off' : ''}" data-k="v${i}" aria-label="${esc(g.name || g.label)}${g.on ? ' (now)' : ''}"${g.on ? ' aria-current="true"' : ''}${g.off ? ' aria-disabled="true"' : ''}>${g.glyph}<span>${esc(g.label)}</span></button>`).join('')}</div>
          ${W.note ? `<p class="mn-ways-note" aria-live="polite">${esc(W.note)}</p>` : ''}
        </div></div>
      </div>` : '';
    // What is seldom wanted: one quiet line at the end.
    const M = m.more || [];
    const more = M.length ? `
      <div class="mn-fold quiet${F.has('more') ? ' open' : ''}" data-f="more">
        <button class="mn-fold-h" data-k="f0" aria-expanded="${F.has('more')}"><span class="eyebrow">More</span>${caret}</button>
        <div class="mn-fold-b"><div class="mn-fold-in">${M.map((a, i) => `
          <button class="mn-mr" data-k="m${i}"><span>${esc(a.label)}</span>${a.hint ? `<small>${esc(a.hint)}</small>` : ''}</button>`).join('')}</div></div>
      </div>` : '';
    // The ways to look: one line saying which is in use, that opens into the choices (a `sep` one, such as Spatial,
    // stands apart after a slash).
    const C = m.chips;
    const cur = C ? C.items.find((c) => c.on) : null, copen = C && (C.open || F.has('chips'));
    const chips = C && C.items.length ? `
      <div class="mn-chipset${copen ? ' open' : ''}">
        <button class="mn-view" data-k="t0" aria-expanded="${copen ? 'true' : 'false'}"><span class="eyebrow">${esc(C.kicker)}</span><span class="mn-view-v">${esc(cur ? cur.label : '')}</span>${ic('caret-down', { w: 'regular' })}</button>
        <div class="mn-chips"><div class="mn-chips-in">${C.items.map((c, i) => `${c.sep ? '<span class="mn-sep" aria-hidden="true">/</span>' : ''}<button class="mn-chip${c.on ? ' on' : ''}${c.sep ? ' far' : ''}" data-k="c${i}" style="--i:${i}"${c.on ? ' aria-pressed="true"' : ''}>${esc(c.label)}</button>`).join('')}</div></div>
      </div>` : '';
    return `${m.party ? this.drawParty(m.party) : ''}${ways || acts ? `<div class="mn-acts">${ways}${acts}</div>` : ''}${chips}${m.friends ? this.drawFriends(m.friends) : ''}${m.people ? this.drawPeople(m.people) : ''}${list}${more}`;
  }

  /** Your friends (together.js `friendsModel`): a row of their cards, each a tap from going to them. */
  drawFriends(F) {
    return `<section class="mn-on mn-fr" aria-label="${esc(F.kicker)}">
      <p class="eyebrow mn-k mn-on-h"><span>${esc(F.kicker)}</span>${F.note ? `<span class="mn-pty-note">${esc(F.note)}</span>` : ''}</p>
      <div class="fcs" role="list">${F.items.map((f, i) => friendCard(f, i, `data-k="y${i}" role="listitem"`)).join('')}</div>
    </section>`;
  }

  /** Who else is here now: a name and where they are, and what can be done about each (Join, Bring). */
  drawPeople(P) {
    const rows = (P.items || []).map((p, i) => `
      <li class="mn-pp" style="--c:${p.ink || '242,246,255'};--i:${i}">
        <span class="mn-pp-b"><i class="mn-pp-d" aria-hidden="true"></i><span class="mn-pp-n">${esc(p.name)}</span><span class="mn-pp-w">${esc(p.where || '')}</span></span>
        <span class="mn-pp-acts">${(p.acts || []).map((a, j) => `<button class="mn-pp-a" data-k="o${i}_${j}" aria-label="${esc(a.label)} ${esc(p.name)}">${esc(a.label)}</button>`).join('')}</span>
      </li>`).join('');
    return `<section class="mn-on" aria-label="${esc(P.kicker)}">
      <p class="eyebrow mn-k mn-on-h"><span>${esc(P.kicker)}</span>${P.note ? `<span class="mn-pty-note">${esc(P.note)}</span>` : ''}</p>
      ${rows ? `<ol class="mn-ppl">${rows}</ol>` : `<p class="mn-on-none">${esc(P.empty || '')}</p>`}
      ${P.add ? `<button class="mn-on-add" data-k="n0">${esc(P.add.label)}${P.add.hint ? `<small>${esc(P.add.hint)}</small>` : ''}</button>` : ''}
    </section>`;
  }

  drawParty(P, still = false) {
    if (P.start) return '';
    const ppl = (P.people || []).map((p, i) => `
      <li class="mn-pp${p.you ? ' you' : ''}" style="--c:${p.ink};--i:${i}">
        <button class="mn-pp-b" data-k="q${i}"${p.fn || p.open ? '' : ' disabled'} aria-label="${esc(p.name)}, ${esc(p.where)}${p.open ? '. Tell it what to do' : p.fn ? '. Go to them' : ''}">
          <i class="mn-pp-d" aria-hidden="true"></i><span class="mn-pp-n">${esc(p.name)}${p.bot ? '<em>bot</em>' : ''}</span><span class="mn-pp-w">${esc(p.where)}</span>${p.pts ? `<b class="mn-pp-p">${esc(p.pts)}</b>` : ''}
        </button>${p.x ? `<button class="mn-pp-x" data-k="x${i}" aria-label="${p.bot ? `Send ${esc(p.name)} away` : `Take ${esc(p.name)} out of the party`}">${ic('x', { w: 'regular' })}</button>` : ''}
      </li>`).join('');
    const G = P.go;
    const go = G ? `<p class="mn-pty-k">${esc(G.kicker)}</p><div class="mn-go">${G.items.map((g, i) => `
      <button class="mn-go-b${g.on ? ' on' : ''}" data-k="g${i}" aria-label="${esc(G.kicker)}: ${esc(g.label)}${g.n ? `, ${g.n} there` : ''}"${g.on ? ' aria-current="true"' : ''}>${g.glyph}<span>${esc(g.label)}</span>${g.n ? `<b>${g.n}</b>` : ''}</button>`).join('')}</div>` : '';
    const btn = (a, i) => `<button class="mn-pty-a" data-k="b${i}">${esc(a.label)}</button>`;
    const acts = (P.acts || []).map((a, i) => (a.row === 2 ? '' : btn(a, i))).join('');
    const acts2 = (P.acts || []).map((a, i) => (a.row === 2 ? btn(a, i) : '')).join('');
    const I = P.inks;
    const inks = I ? `<p class="mn-pty-k">${esc(I.kicker)}</p><div class="mn-inks">${I.items.map((c, i) => `<button class="mn-ink${c.on ? ' on' : ''}" data-k="i${i}" style="--c:${c.ink}" aria-label="Colour ${i + 1}"${c.on ? ' aria-pressed="true"' : ''}><i></i></button>`).join('')}</div>` : '';
    // How you look to the party (your slash's colour, what your card wears) is one line until it is wanted.
    const wear = wearHtml(P.wear), open = this.folds.has('look');
    const look = inks || wear ? `
      <div class="mn-fold quiet mn-look${open ? ' open' : ''}" data-f="look">
        <button class="mn-fold-h" data-k="f0" aria-expanded="${open}"><span class="eyebrow">Your look</span><span class="mn-fold-v">${inks && wear ? 'Slash and card' : inks ? 'Slash' : 'Card'}</span>${ic('caret-down', { w: 'regular' })}</button>
        <div class="mn-fold-b"><div class="mn-fold-in">${inks}${wear}</div></div>
      </div>` : '';
    return `<section class="mn-pty${still ? ' still' : ''}" aria-label="Party">
      <p class="eyebrow mn-pty-h"><span>${esc(P.kicker)}</span>${P.note ? `<span class="mn-pty-note">${esc(P.note)}</span>` : ''}</p>
      <ol class="mn-ppl">${ppl}</ol>${go}${look}
      ${acts ? `<div class="mn-pty-acts">${acts}</div>` : ''}${acts2 ? `<div class="mn-pty-acts two">${acts2}</div>` : ''}
    </section>`;
  }
}
