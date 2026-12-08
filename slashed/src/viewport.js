// Slashed — the screen after a phone's keyboard has been and gone.
//
// On an iPhone a text field (the party chat, Ask, a name) brings the keyboard up over the page, and Safari moves the
// page to keep the field in sight. When the keyboard goes, Safari does not always put the page back: it can stay
// panned, or keep the short height it had while the keyboard was up, and then everything fixed to the screen (the
// stage, the dunes, the chat bar) ends where the keyboard was and the rest of the screen is black.
//
// So, once nothing is being typed and the visible area has stopped changing, the page is scrolled home, and if the
// layout is still shorter than what can be seen, the layers are given the visible height by hand (`vp-fix` in
// styles.css) until the two agree again. `onSize` is told each time, for the canvases to take their new size.
//
//   keepViewport({ onSize })

const typing = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
};

export function keepViewport({ onSize = null } = {}) {
  const vv = window.visualViewport, root = document.documentElement;
  if (!vv) return;
  let t = 0, last = '';
  const settle = () => {
    if (typing()) return;
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    if (root.scrollTop) root.scrollTop = 0;
    if (document.body.scrollTop) document.body.scrollTop = 0;
    const seen = Math.round(vv.height + vv.offsetTop), short = window.innerHeight < seen - 2;
    root.classList.toggle('vp-fix', short);
    if (short) root.style.setProperty('--app-h', `${seen}px`); else root.style.removeProperty('--app-h');
    const sig = `${innerWidth}x${innerHeight}|${seen}|${short}`;
    if (sig !== last) { last = sig; if (onSize) onSize(); }
  };
  const soon = () => { clearTimeout(t); t = setTimeout(settle, 140); };
  vv.addEventListener('resize', soon);
  vv.addEventListener('scroll', soon);
  window.addEventListener('resize', soon);
  // A field let go of: the keyboard takes a moment to leave, so the page is set right as it goes and again after.
  document.addEventListener('focusout', () => { [80, 360, 800].forEach((ms) => setTimeout(settle, ms)); });
  window.addEventListener('pageshow', soon);
}
