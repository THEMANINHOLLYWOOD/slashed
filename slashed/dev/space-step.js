// Step Spatial by hand and check its words against its set. For a browser that is not on screen (it runs at about a
// frame a second): open /?debug=1&view=space, then
//
//   const k = await import('/dev/space-step.js'); await k.install();
//   __at(13, 'balcony', 6)     // chapter 13, from the balcony, 6 s in: where the words are, and what is in their way
//   __clash()                  // the same, for the frame as it stands
//
// `__at` and `__clash` return { shot, seat, words: [x0, y0, x1, y1] (CSS px), inView, px (how tall the words are),
// hits }: `hits` lists every piece of the set whose outline on screen meets the words' own outline (it should be empty:
// the set stands above the words, or behind them, from every seat). Uses reel-step.js for the clock.

import * as THREE from 'three';

export async function install(w = window) {
  const R = await import('/dev/reel-step.js');
  R.install(w);
  const S = w.slashed, st = S.stage;
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
  const rectOf = (pts) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = false;
    for (const p of pts) {
      v.copy(p).project(st.camera);
      if (v.z > 1) behind = true;
      const x = (v.x * 0.5 + 0.5) * st.w_, y = (-v.y * 0.5 + 0.5) * st.h_;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return behind ? null : [x0, y0, x1, y1];
  };
  const meet = (a, b) => a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  // Outlines on screen, exactly: the convex hull of a piece's projected corners against the words' own quad (a looking
  // around view tilts both, and their boxes would meet where they do not).
  const flat = (pts) => {
    const out = [];
    for (const p of pts) { v.copy(p).project(st.camera); if (v.z > 1) return null; out.push([(v.x * 0.5 + 0.5) * st.w_, (-v.y * 0.5 + 0.5) * st.h_]); }
    return out;
  };
  const hull = (P) => {
    P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && x(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && x(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const apart = (A, B) => {
    for (const Q of [A, B]) for (let i = 0; i < Q.length; i++) {
      const a = Q[i], b = Q[(i + 1) % Q.length], nx = a[1] - b[1], ny = b[0] - a[0];
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of A) { const d = p[0] * nx + p[1] * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of B) { const d = p[0] * nx + p[1] * ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      if (a1 <= b0 || b1 <= a0) return true;
    }
    return false;
  };
  const cross = (pts, W) => { const f = flat(pts); return !!(f && W && !apart(hull(f), W)); };
  w.__clash = () => {
    const C = st.caption;
    st.scene.updateMatrixWorld();
    st.camera.updateMatrixWorld();
    const M = C.mesh.matrixWorld, f = C.fill || 1, hw = 0.72;   // the ink: at most 90% of the sheet's width (spatial.js)
    const wq = [[-hw, 0.5], [hw, 0.5], [-hw, 0.5 - f], [hw, 0.5 - f]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(M));
    const words = rectOf(wq), wf = flat(wq), WQ = wf && hull(wf);
    const hits = [];
    const W = st.world.matrixWorld, cw = 1.5858 / 2, ch = 0.5;
    for (let i = 0; i < st.used; i++) {
      const s = st.S[i];
      if (s < 0.02) continue;
      const pts = [[-cw, -ch], [cw, -ch], [-cw, ch], [cw, ch]].map(([x, y]) => new THREE.Vector3(x * s, y * s, 0).applyQuaternion(st.Q[i]).add(st.P[i]).applyMatrix4(W));
      if (meet(rectOf(pts), words) && cross(pts, WQ)) hits.push(`card ${i}`);
    }
    st.world.traverseVisible((o) => {
      if (!o.isMesh || o === st.cards || o === st.floor || o === st.beam || o.userData.backdrop) return;
      const mt = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mt || mt.blending !== THREE.NormalBlending || (mt.transparent && mt.opacity < 0.08)) return;
      let bb = null;
      if (o.isInstancedMesh) { if (!o.count) return; o.computeBoundingBox(); bb = o.boundingBox; } else if (o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; }
      if (!bb || bb.isEmpty()) return;
      const pts = [];
      for (let c = 0; c < 8; c++) pts.push(new THREE.Vector3(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld));
      if (meet(rectOf(pts), words) && cross(pts, WQ)) hits.push(o.name || o.geometry.type || o.type);
    });
    const inView = !!words && words[0] >= 0 && words[1] >= 0 && words[2] <= st.w_ && words[3] <= st.h_;
    return { shot: st.shotName, seat: st.seatName, alpha: +C.alpha.toFixed(2), words: words && words.map((n) => Math.round(n)), px: words ? Math.round(words[3] - words[1]) : 0, inView, hits: [...new Set(hits)].slice(0, 12), nHits: hits.length };
  };
  w.__at = (i, seat = null, sec = 6) => {
    S.story.paused = true;                       // the reel's own clock does not move it on while this looks
    if (i != null && i !== S.story.i) S.story.go(i);
    if (seat) st.setSeat(seat);
    w.__step(sec);
    return w.__clash();
  };
  // A contact sheet: chapters `from`…`to` at one seat, `sec` into each, drawn from the stage's own canvas (so without
  // the page's chrome) with what __clash found under each, and sent to `sink` (a local receiver for test pictures).
  w.__sheet = async (name, seat, from = 0, to = S.story.list.length, sec = 6, sink = 'http://127.0.0.1:4199/') => {
    const cv = st.renderer.domElement, tw = cv.width > cv.height ? 360 : 180, th = Math.round((tw * cv.height) / cv.width);
    const n = to - from + 1, cols = cv.width > cv.height ? 4 : 8, rows = Math.ceil(n / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cols * tw; sheet.height = rows * (th + 18);
    const g = sheet.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, sheet.width, sheet.height);
    g.font = '11px ui-monospace, monospace';
    const notes = [];
    for (let i = from; i <= to; i++) {
      const r = w.__at(i, seat, sec), k = i - from, x = (k % cols) * tw, y = Math.floor(k / cols) * (th + 18);
      g.drawImage(cv, x, y, tw, th);
      g.fillStyle = r.nHits || !r.inView ? '#ff6b6b' : '#9fb0c8';
      g.fillText(`${i} ${r.shot} ${r.px}px ${r.inView ? '' : 'OFF '}${r.nHits ? `hits ${r.nHits}` : 'clear'}`, x + 4, y + th + 13);
      notes.push(`${i}:${r.shot}:${r.nHits}:${r.inView ? 'in' : 'OFF'}:${r.px}`);
    }
    const url = sheet.toDataURL('image/jpeg', 0.86);
    await fetch(`${sink}?name=${encodeURIComponent(name)}.jpg`, { method: 'POST', body: url });
    return notes.join(' ');
  };
  void q; void m;
  return w;
}
