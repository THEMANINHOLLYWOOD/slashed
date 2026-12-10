// Wrapped — what is open over the page: the slash menu, a sheet, Ask, the deep dive, the camera.
//
// The stylesheets and the frame both need to know when one of them is up. They used to ask on their own. The
// stylesheets asked with body:has(…), which Chrome can only answer by styling every element of the page again each
// time a node goes into it or comes out (a figure counting up rewrote its digits on every frame, so the whole page was
// styled again on every frame: a sixth of a slow phone's time in the reel). The frame asked with a querySelector on
// each of its turns. Here it is found out once, when a class changes or a node comes or goes, and said on <body>:
//
//   ov-menu · ov-sheet · ov-dive · ov-ask   each of the four, and   ov   for any of them   (flight.css, together.css)
//
// over() is the frame's answer: whether any of them, or the camera, is up now.

const WHAT = [['menu', '.slash-menu.open'], ['sheet', '.sheet-backdrop'], ['dive', '.dive.on'], ['ask', '.ask.on'], ['cam', '.camx.on']];
let any = false, rest = false;

function look() {
  const list = document.body.classList;
  let page = false;
  any = rest = false;
  for (const [name, sel] of WHAT) {
    const up = !!document.querySelector(sel);
    any = any || up;
    if (name !== 'dive') rest = rest || up;
    if (name === 'cam') continue;                      // (the camera is the frame's to know; nothing is styled by it)
    page = page || up;
    list.toggle(`ov-${name}`, up);
  }
  list.toggle('ov', page);
  watch.takeRecords();                                 // (the classes just set are not news)
}

const watch = new MutationObserver(look);
watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
look();

/** Whether the menu, a sheet, Ask, the deep dive or the camera is open over the page, as of this very moment
 *  (`butDive`: the deep dive does not count). */
export function over(butDive = false) {
  if (watch.takeRecords().length) look();
  return butDive ? rest : any;
}
