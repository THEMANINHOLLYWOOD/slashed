// Slashed — the screen while a phone's keyboard is up, and after it has gone.
//
// On an iPhone a text field (the party chat, Ask, a name) brings the keyboard up over the page. Since iOS 26 Safari
// also shrinks the page itself to what is left above the keyboard, and does not always give the height back when the
// keyboard goes: everything sized to the screen (the stage, the dunes, the party) then ends where the keyboard was,
// and the rest of the screen is black. While it is short, the page is also wider than it is tall, so a test for "the
// phone is on its side" said yes, and "Turn your phone upright." covered everything the moment the chat bar was
// touched.
//
// So:
// - Which way the phone is held is read from the phone (`screen.orientation`), never from the page's shape.
//   `html.sideways` (styles.css) asks for it upright.
// - The full height of the screen is remembered from a moment when nothing was being typed, and a fall of more than a
//   keyboard's worth with nothing being typed is not believed (that is Safari keeping the short height).
// - The pictures behind everything (`html.vp-bg`: the dunes, the stage, the blade) always keep that full height, so
//   no keyboard ever leaves black under them.
// - What you read and press (`html.vp-fix`: the page, the menu, sheets) keeps it too, but only when nothing is being
//   typed: while a field is in use it rides on top of the keyboard as Safari intends.
// `onSize` is told each time something changes, for the canvases to take their new size.
//
//   keepViewport({ onSize })

const typing = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
};

const KEYBOARD = 100;   // px: a fall smaller than this is the browser's bars, larger is a keyboard

/** True for a phone held on its side, from the phone itself rather than from the page's shape. */
function sideways() {
  const t = screen.orientation && screen.orientation.type;
  const land = t ? t.startsWith('landscape')
    : typeof window.orientation === 'number' ? Math.abs(window.orientation) === 90
      : innerWidth > innerHeight;
  return land && Math.min(screen.width, screen.height) <= 480;
}

export function keepViewport({ onSize = null } = {}) {
  const vv = window.visualViewport, root = document.documentElement;
  const touch = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;
  // What the browser says is the dynamic height of the screen, which a keyboard does not change.
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:100dvh;visibility:hidden;pointer-events:none;z-index:-1';
  document.body.appendChild(probe);

  let t = 0, last = '', full = 0, fullW = 0;
  const apply = () => {
    root.classList.toggle('sideways', sideways());
    if (!vv || !touch) { root.classList.remove('vp-bg', 'vp-fix'); return; }
    const now = typing();
    if (!now) {
      // Scrolled home: Safari can leave the page panned to where the field was.
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
      if (root.scrollTop) root.scrollTop = 0;
      if (document.body.scrollTop) document.body.scrollTop = 0;
    }
    const seen = Math.max(innerHeight, Math.round(vv.height + vv.offsetTop), probe.offsetHeight || 0);
    if (innerWidth !== fullW) { fullW = innerWidth; full = 0; }          // turned, or a new width: start again
    if (!full || (!now && seen >= full - KEYBOARD)) full = seen;
    const shortBy = full - innerHeight;
    root.classList.toggle('vp-bg', shortBy > 2);
    root.classList.toggle('vp-fix', shortBy > 2 && !now);
    if (shortBy > 2) root.style.setProperty('--app-h', `${full}px`); else root.style.removeProperty('--app-h');
    const sig = `${innerWidth}x${innerHeight}|${full}|${root.className}`;
    if (sig !== last) { last = sig; if (onSize) onSize(); }
  };
  const soon = () => { clearTimeout(t); t = setTimeout(apply, 120); };
  if (vv) { vv.addEventListener('resize', soon); vv.addEventListener('scroll', soon); }
  window.addEventListener('resize', soon);
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', soon);
  window.addEventListener('orientationchange', soon);
  // A field taken: the page lets go of the full height at once, so the field's bar can sit on the keyboard.
  document.addEventListener('focusin', () => requestAnimationFrame(apply));
  // A field let go of: the keyboard takes a moment to leave, so the page is set right as it goes and again after.
  document.addEventListener('focusout', () => { [60, 300, 700, 1400].forEach((ms) => setTimeout(apply, ms)); });
  window.addEventListener('pageshow', soon);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); });
  // And once a second anyway: a field can be let go of with no event to say so (the keyboard swiped away, the page
  // put in the background), and Safari does not always say when it gives the height back. Cheap: nothing is redrawn
  // unless something changed.
  setInterval(() => { if (!document.hidden) apply(); }, 1000);
  apply();
}
