// Looking at the chapter share pieces (src/chapterloop.js) without opening the
// sheet for each one. In the console, on the reel with ?debug=1:
//
//   const k = await import('/dev/share-check.js?v=' + Date.now());
//   const c = k.sheet('story');           // every chapter's still side by side, as a canvas
//   const f = k.frames('field', [0, 6.9, 7.3, 7.6, 8, 8.6, 9.4]);   // one chapter's loop at those times
//
// Both borrow the stage and hand it back; the reel then plays its chapter again.

import { ChapterLoop, FRAMES } from '/src/chapterloop.js';

const S = () => window.slashed;

export function sheet(fmt = 'story', scale = 0.25, only = null) {
  const { story, stage } = S();
  const specs = story.list.map((c) => story.shareOf(c)).filter((x) => x && (!only || only.includes(x.id)));
  const F = FRAMES[fmt], w = Math.round(F.w * scale), h = Math.round(F.h * scale);
  const out = document.createElement('canvas');
  out.width = w * specs.length; out.height = h;
  const g = out.getContext('2d');
  specs.forEach((spec, i) => {
    const L = new ChapterLoop({ spec, year: story.Y.year, stage, fmt, scale });
    L.draw(0);
    g.drawImage(L.canvas, i * w, 0);
    L.destroy();
  });
  story.replay();
  return out;
}

export function frames(id, times, scale = 0.25, fmt = 'story') {
  const { story, stage } = S();
  const spec = story.shareOf(story.list.find((c) => c.id === id));
  const F = FRAMES[fmt], w = Math.round(F.w * scale), h = Math.round(F.h * scale);
  const out = document.createElement('canvas');
  out.width = w * times.length; out.height = h;
  const g = out.getContext('2d');
  const L = new ChapterLoop({ spec, year: story.Y.year, stage, fmt, scale });
  // In order of how long the stage has been running, so it is only started once: the loop's own clock
  // has the entrance at 7.5 s.
  const order = times.map((t, i) => [t, i]).sort((a, b) => ((a[0] + 2.5) % 10) - ((b[0] + 2.5) % 10));
  for (const [t, i] of order) { L.draw(t); g.drawImage(L.canvas, i * w, 0); }
  L.destroy();
  story.replay();
  return out;
}

/** Send a canvas to the local receiver (dev only) so it can be looked at as a file. */
export async function post(canvas, name, type = 'image/jpeg') {
  const blob = await new Promise((res) => canvas.toBlob(res, type, 0.9));
  const r = await fetch(`http://127.0.0.1:4174/${name}`, { method: 'POST', body: blob });
  return { status: r.status, bytes: blob.size, size: [canvas.width, canvas.height] };
}
