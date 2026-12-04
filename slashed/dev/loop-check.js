// Looking at the share loop (src/loop.js) without waiting for it to play.
// Open the app with ?debug=1, then in the console:
//
//   const k = await import('/dev/loop-check.js?v=' + Date.now());
//   await k.setup();                       // builds a Loop and lays it over the page
//   k.show(7.6);                           // one frame, at 7.6 s
//   k.sheet([0, 2.5, 5, 7.5, 7.6, 8, 9]);  // a contact sheet of those times
//   k.seam();                              // how the last frame meets the first, grain off
//
// `window.L` is the Loop.

export async function setup({ scale = 1, type = null } = {}) {
  const S = window.slashed;
  if (!S) throw new Error('open the app with ?debug=1 first');
  const [{ Loop, LOOP }, { posterFacts }, { dressType }, { fontsReady }] = await Promise.all([
    import('/src/loop.js'), import('/src/chapters.js'), import('/src/types.js'), import('/src/util.js'),
  ]);
  await fontsReady();
  if (window.L) window.L.destroy();
  document.getElementById('loopdbg')?.remove();
  const facts = posterFacts(S.year(), type);
  const L = (window.L = new Loop({ facts, stage: S.stage, dress: dressType(S.stage, facts.type), scale }));
  window.LOOP = LOOP;
  const wrap = document.createElement('div');
  wrap.id = 'loopdbg';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;display:flex;align-items:center;justify-content:center';
  L.canvas.style.cssText = 'max-height:100vh;max-width:100vw;display:block';
  wrap.appendChild(L.canvas);
  document.body.appendChild(wrap);
  L.draw(0);
  return facts;
}

export function show(t) {
  const wrap = document.getElementById('loopdbg');
  wrap.querySelector('#loopsheet')?.remove();
  window.L.canvas.style.display = 'block';
  window.L.draw(t);
  return t;
}

/** A grid of frames at the given times, drawn into one canvas that fills the window. */
export function sheet(times, cols = 4) {
  const L = window.L, wrap = document.getElementById('loopdbg');
  wrap.querySelector('#loopsheet')?.remove();
  const rows = Math.ceil(times.length / cols);
  const dpr = window.devicePixelRatio || 1;
  const W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
  const tw = Math.floor(Math.min(W / cols, (H / rows) * (9 / 16))), th = Math.round(tw * 16 / 9);
  const c = document.createElement('canvas');
  c.id = 'loopsheet';
  c.width = tw * cols; c.height = th * rows;
  c.style.cssText = `width:${(tw * cols) / dpr}px;height:${(th * rows) / dpr}px;display:block`;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  times.forEach((t, i) => {
    L.draw(t);
    const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
    g.drawImage(L.canvas, x, y, tw, th);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y, 58 * dpr, 20 * dpr);
    g.fillStyle = '#fff'; g.font = `${12 * dpr}px monospace`; g.fillText(t.toFixed(2), x + 6 * dpr, y + 14 * dpr);
  });
  L.canvas.style.display = 'none';
  wrap.appendChild(c);
  return times.length;
}

/** Mean and largest per-pixel change between neighbouring frames, and across the loop point. Grain off. */
export function seam() {
  const L = window.L, { T, fps } = window.LOOP;
  const was = L.plain;
  L.plain = true;
  const sm = document.createElement('canvas');
  sm.width = 270; sm.height = 480;
  const g = sm.getContext('2d', { willReadFrequently: true });
  const grab = (t) => { L.draw(t); g.drawImage(L.canvas, 0, 0, 270, 480); return g.getImageData(0, 0, 270, 480).data; };
  const diff = (a, b) => {
    let s = 0, mx = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      s += d; if (d > mx) mx = d;
    }
    return [+(s / (a.length / 4)).toFixed(3), mx];
  };
  const f = 1 / fps;
  const out = {
    'frame 0 → 1': diff(grab(0), grab(f)),
    'last → 0 (the loop point)': diff(grab(T - f), grab(0)),
    'last-1 → last': diff(grab(T - 2 * f), grab(T - f)),
    'mid, 5.00 → 5.03': diff(grab(5), grab(5 + f)),
    'at the cut, 7.60 → 7.63': diff(grab(7.6), grab(7.6 + f)),
  };
  L.plain = was;
  return out;
}
