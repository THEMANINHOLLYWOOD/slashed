// Are the measurements the frame keeps (src/boxes.js) the page's own? Open any view with boxes=check in the address,
// say /?debug=1&mute=1&boxes=check&view=reel, and use it for a while: every answer boxes.js gives is then also asked
// of the page and the two compared. Then
//
//   const b = await import('/dev/boxes-check.js?v=' + Date.now());
//   b.check()      // { ok, kept, asked, share, bad: [...], why: {...} }
//
// `kept` answers came from memory and `asked` ones from the page (`share`: how much of the asking was saved; near 0
// means something writes to the page on every frame, and `why` says what: the attribute or kind of change that threw
// the memory away, and how often). `bad` lists any kept answer that was not what the page said (the element, what was
// kept and what was true): there should be none, in any view, at any size, through any resize.

export function check(w = window) {
  const t = w.__boxes;
  if (!t) return { ok: false, error: 'open the page with boxes=check in the address' };
  const all = t.kept + t.asked;
  return { ok: t.bad.length === 0, kept: t.kept, asked: t.asked, share: all ? +(t.kept / all).toFixed(3) : 0, bad: t.bad.slice(0, 20), why: t.why };
}
