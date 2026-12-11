// Wrapped — the first time anyone steps off the train in Story (once per device), shown rather than told. No words:
// a soft spotlight and a ghost fingertip take them through what they can do out there, one thing after another.
//   1. The ball. Your figure walks to your own ball (a tap where it lies) and shoots it: the court's own first shot
//      (court.js `startDemo`), with the fingertip on the Shoot button as it aims.
//   2. The page. It goes on (a tap on the page's tab at the foot of a phone; a flick up on a computer), and back
//      again (a flick down).
//   3. The menu. The slash opens it, Explore unfolds, and everything there is to ride lights up in turn.
//   4. Back aboard. The fingertip rests on "Get back on", which glows: how to get back on the train. It is left to
//      them to press.
// Any touch or key ends it at once (a touch on a button still does what that button does). In a party it is each
// player's own: their own ball, and on a shared ride (duo.js), where a page turns for everyone, the page is only
// shown, not turned.

import { eatClick } from './util.js';
import { coach } from './coach.js';

const KEY = 'slashed.tour';
/** Whether this device has had the walk through already. */
export const toured = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const mark = () => { try { localStorage.setItem(KEY, '1'); } catch { /* private mode: it may show again */ } };

/**
 * The walk through, if this device hasn't had it: `J` the journey (journey.js), `menu` the slash menu (menu.js),
 * `court()` the games at the stops (court.js, once loaded). `done()` when it is over. False when it was had already.
 */
export function tour({ J, menu, court, reduced = false, done = () => {} }) {
  if (toured()) return false;
  mark();
  let over = false, raf = 0, opened = false, shine = null;
  const timers = new Set();
  const el = document.createElement('div');
  el.className = 'tour' + (reduced ? ' tr-still' : '');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<i class="tr-spot"></i><i class="tr-tip"></i><i class="tr-ring"></i>';
  document.body.appendChild(el);
  const [spotEl, tipEl, ringEl] = el.children;

  // Where the light and the fingertip are going (each frame they ease there): a box on the screen, a point, or none.
  let spot = null, tip = null;
  const S = { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0, o: 0 }, F = { x: innerWidth / 2, y: innerHeight * 0.72, o: 0 };
  const boxOf = (e, pad = 8) => {
    const r = e && e.getBoundingClientRect && e.getBoundingClientRect();
    return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width + pad * 2, h: r.height + pad * 2 } : null;
  };
  const middle = (e) => { const b = boxOf(e, 0); return b ? { x: b.x, y: b.y } : null; };

  const frame = () => {
    if (over) return;
    if (!J.out || !J.active) { end(true); return; }
    J.idle = 0;                                             // (being shown round is not standing idle)
    let s = null, t = null;
    try { s = typeof spot === 'function' ? spot() : spot; t = typeof tip === 'function' ? tip() : tip; } catch { end(true); return; }
    const k = reduced ? 1 : 0.16;
    if (s) { S.x += (s.x - S.x) * k; S.y += (s.y - S.y) * k; S.w += (s.w - S.w) * k; S.h += (s.h - S.h) * k; }
    S.o += ((s ? 1 : 0) - S.o) * (reduced ? 1 : 0.12);
    if (t) { F.x += (t.x - F.x) * (reduced ? 1 : 0.14); F.y += (t.y - F.y) * (reduced ? 1 : 0.14); }
    F.o += ((t ? 1 : 0) - F.o) * (reduced ? 1 : 0.18);
    spotEl.style.transform = `translate3d(${(S.x - S.w / 2).toFixed(1)}px, ${(S.y - S.h / 2).toFixed(1)}px, 0)`;
    spotEl.style.width = `${Math.max(0, S.w).toFixed(1)}px`; spotEl.style.height = `${Math.max(0, S.h).toFixed(1)}px`;
    spotEl.style.borderRadius = `${(Math.min(S.w, S.h) / 2).toFixed(1)}px`;
    spotEl.style.opacity = S.o.toFixed(3);
    tipEl.style.transform = `translate3d(${F.x.toFixed(1)}px, ${F.y.toFixed(1)}px, 0)`;
    tipEl.style.opacity = F.o.toFixed(3);
    raf = requestAnimationFrame(frame);
  };

  const wait = (ms) => new Promise((ok) => { const t = setTimeout(() => { timers.delete(t); ok(); }, reduced ? Math.min(ms, 900) : ms); timers.add(t); });
  const until = async (fn, ms) => { const t0 = performance.now(); while (!over && !fn() && performance.now() - t0 < ms) await wait(80); return !over && !!fn(); };
  /** The fingertip goes to `p`, and once it is there, taps. */
  const tap = async (p, then) => {
    if (over || !p) return;
    tip = p;
    await until(() => Math.hypot(F.x - p.x, F.y - p.y) < 4 && F.o > 0.9, 1400);
    if (over) return;
    ringEl.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    el.classList.remove('tr-press'); void el.offsetWidth; el.classList.add('tr-press');
    await wait(160);
    if (!over && then) then();
    await wait(240);
    el.classList.remove('tr-press');
  };
  /** A quick flick of the fingertip from `p`, up (dy < 0) or down. */
  const flick = async (p, dy, then) => {
    if (over) return;
    tip = p;
    await until(() => Math.hypot(F.x - p.x, F.y - p.y) < 4 && F.o > 0.9, 1400);
    if (over) return;
    el.classList.add('tr-down');
    await wait(220);
    tip = { x: p.x, y: p.y + dy };
    await wait(260);
    if (!over && then) then();
    el.classList.remove('tr-down');
    tip = null;
    await wait(500);
  };
  const shared = () => J.root.classList.contains('duo');
  const turn = (d) => { if (!shared()) J.page(J.pg + d); };

  async function run() {
    await wait(700);
    // 1. The ball: the court's first shot, with the fingertip showing where it goes and on the button as it aims.
    await until(() => { const c = court(); return c && c.demo; }, 1800);
    let c = court(), walked = false;
    while (!over && c && c.demo) {
      const D = c.demo;
      if (D.stage === 'walk') {
        spot = null;
        if (!walked) { walked = true; const at = c.screenOf(); if (at) { await tap(at); tip = null; } }
      } else if (D.stage === 'aim') {
        spot = () => boxOf(c.$.go, 6);
        tip = () => middle(c.$.knob) || middle(c.$.go);
      } else { spot = null; tip = null; }
      await wait(60);
      c = court();
    }
    spot = null; tip = null;
    if (over) return;
    await wait(1300);
    // 2. The page: on, and back.
    if (J.pages > 1 && J.pg < J.pages - 1) {
      const tab = J.$.flip, phone = matchMedia('(pointer: coarse)').matches && J.root.classList.contains('canflip') && tab && tab.offsetWidth;
      const mid = { x: innerWidth / 2, y: innerHeight * 0.52 };
      if (phone) { spot = boxOf(tab, 6); await tap(middle(tab), () => turn(1)); await wait(300); spot = null; tip = null; }
      else await flick(mid, -110, () => turn(1));
      await wait(1500);
      await flick({ x: mid.x, y: mid.y - 60 }, 110, () => turn(-1));
      await wait(700);
    }
    if (over) return;
    // 3. The menu: the slash, Explore, and everything there is to ride, lit in turn.
    if (menu.provider && menu.btn && menu.btn.offsetWidth) {
      spot = boxOf(menu.btn, 4);
      await tap(middle(menu.btn), () => { if (!menu.open) { menu.show(); opened = menu.open; } });
      await wait(650);
      const set = menu.open && menu.body.querySelector('.mn-ways');
      const head = set && set.querySelector('.mn-fold-h');
      if (!over && head) {
        spot = () => boxOf(head, 4);
        await tap(middle(head), () => { if (!set.classList.contains('open')) menu.unfold(set); });
        await wait(620);
        const row = set.querySelector('.mn-wy'), icons = row ? [...row.querySelectorAll('.mn-go-b')] : [];
        if (!over && icons.length) {
          spot = () => boxOf(row, 6);
          icons.forEach((b, j) => b.style.setProperty('--j', String(j)));
          shine = row; row.classList.add('tr-shine');
          // The fingertip runs along the row as they light.
          for (const b of icons.slice(0, 10)) { if (over) break; tip = middle(b); await wait(Math.max(110, 1300 / icons.length)); }
          await wait(700);
        }
      }
      if (!over && menu.open) { spot = boxOf(menu.btn, 4); await tap(middle(menu.btn), () => { menu.hide(); opened = false; }); }
      spot = null; tip = null;
      await wait(700);
    }
    if (over) return;
    // 4. Back aboard: the fingertip rests on "Get back on", which glows. Theirs to press, whenever they like.
    const inB = J.$.inB;
    if (inB && inB.offsetWidth) {
      spot = boxOf(inB, 6);
      tip = middle(inB);
      coach(inB, 'tour-in', 7000);
      await wait(1900);
    }
    end(false);
  }

  const onDown = (e) => {
    const t = e.target;
    const meant = t && t.closest && (t.closest('button, a, input, [role="button"]') || (opened && t.closest('.slash-menu .mn')));
    // A touch on something to press does what it does; anywhere else it only ends the walk through.
    if (!meant) { e.stopPropagation(); e.preventDefault(); eatClick(); }
    end(true, !!meant);
  };
  const onKey = () => end(true);

  /** Over: the light comes back up. `fast` when cut short; `keepMenu` when a touch was meant for the menu it opened. */
  function end(fast, keepMenu = false) {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    for (const t of timers) clearTimeout(t);
    timers.clear();
    removeEventListener('pointerdown', onDown, true);
    removeEventListener('keydown', onKey, true);
    if (shine) shine.classList.remove('tr-shine');
    if (opened && menu.open && !keepMenu) menu.hide();
    el.classList.add('tr-out');
    setTimeout(() => el.remove(), fast ? 400 : 750);
    done();
  }

  addEventListener('pointerdown', onDown, true);
  addEventListener('keydown', onKey, true);
  raf = requestAnimationFrame(frame);
  run().catch(() => end(true));
  return true;
}
