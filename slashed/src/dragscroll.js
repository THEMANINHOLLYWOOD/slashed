// Slashed — rows that slide sideways can be dragged with a mouse.
//
// A finger already swipes any row that scrolls sideways (the months along the top of the overview, the buttons under a
// picture, the people at the party table). A mouse could only turn its wheel. This gives every such row a hand: press
// and drag, let go and it carries on a little; a drag is not a click on whatever was under it.
//
// One listener for the whole page: the row is whichever ancestor of the press scrolls sideways and has more than it
// shows. Nothing to wire per row, and a row added later has it too. Touch is left to the browser.
//
// Removable: delete its import in main.js.

const SLOP = 5;            // px before a press is a drag
let drag = null;

function rowOf(el) {
  for (let n = el, k = 0; n && n !== document.body && k < 8; n = n.parentElement, k++) {
    if (n.scrollWidth <= n.clientWidth + 4) continue;
    const o = getComputedStyle(n).overflowX;
    if (o === 'auto' || o === 'scroll') return n;
  }
  return null;
}

addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || !e.target.closest) return;
  if (e.target.closest('input, textarea, select, [contenteditable="true"], canvas')) return;
  const row = rowOf(e.target);
  if (!row) return;
  if (drag) cancelAnimationFrame(drag.raf);
  drag = { row, x: e.clientX, left: row.scrollLeft, on: false, v: 0, t: performance.now(), lx: e.clientX, raf: 0 };
}, { passive: true });

addEventListener('pointermove', (e) => {
  const d = drag;
  if (!d || d.done) return;
  const dx = e.clientX - d.x;
  if (!d.on) {
    if (Math.abs(dx) < SLOP) return;
    d.on = true;
    d.row.style.scrollSnapType = 'none';
    document.documentElement.classList.add('dragging-x');
  }
  const now = performance.now(), dt = Math.max(1, now - d.t);
  d.v = d.v * 0.6 + ((d.lx - e.clientX) / dt) * 0.4;        // px per ms, the way the row is moving
  d.lx = e.clientX; d.t = now;
  d.row.scrollLeft = d.left - dx;
}, { passive: true });

function lift() {
  const d = drag;
  if (!d || d.done) return;
  d.done = true;
  document.documentElement.classList.remove('dragging-x');
  if (!d.on) { drag = null; return; }
  // What was under the hand is not clicked: the press was a drag.
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, true), 80);
  // It carries on a little, slowing.
  let v = performance.now() - d.t > 80 ? 0 : Math.max(-3, Math.min(3, d.v)), last = performance.now();
  const glide = (now) => {
    const dt = Math.min(40, now - last); last = now;
    d.row.scrollLeft += v * dt;
    v *= Math.pow(0.994, dt);
    if (Math.abs(v) > 0.02 && drag === d) d.raf = requestAnimationFrame(glide);
    else { d.row.style.scrollSnapType = ''; if (drag === d) drag = null; }
  };
  d.raf = requestAnimationFrame(glide);
}
addEventListener('pointerup', lift, { passive: true });
addEventListener('pointercancel', lift, { passive: true });
