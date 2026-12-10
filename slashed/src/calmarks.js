// Wrapped — the calendar on the stage: month marks and the year beside the 3D charts that run along the year.
//
// So that a chart made of cards or bars reads as the calendar year at a glance, the months stand beside it as words:
// at the head of each row of the biggest day's calendar, up the side of the tower of cards issued, round the dial of
// the weeks. The year stands with them.
//
// Words on the stage are drawn once onto a canvas (an atlas of the few words a chart needs) and laid on flat quads in
// one mesh: a chart's marks are one draw call, and nothing is drawn or made per frame. Each set is made the first
// time a chart asks for it and kept (`key`), so a chart that comes round again finds its words waiting. They are set as
// the page sets its small type: Inter, sentence case, figures that line up.
//
//   const M = marks(S, key, items)   // items: [{ text, at: [x, y, z], h, right: [x, y, z], up: [x, y, z], align, a }]
//   showMarks(S, M)                  // the one set on stage (null: none)
//
// `at` is where the word stands (its left edge, middle or right edge by `align`: 'l', 'c', 'r'; vertically, its
// middle), `h` its height in set units, `right` and `up` the directions of its line and of its letters (unit vectors:
// a word can stand up facing the lens, or lie on the floor), `a` how bright (0 … 1; the year a little brighter).

import * as THREE from 'three';
import { FONT, fontsReady } from './util.js';

const PX = 72, ROW = 100, PAD = 16, W = 1024;
const FACE = `500 ${PX}px ${FONT.sans}`;

/** The words, side by side in rows on one canvas, and where each one is. */
function atlas(texts, c = document.createElement('canvas')) {
  const g = c.getContext('2d');
  g.font = FACE;
  const place = [];
  let x = 0, y = 0;
  for (const t of texts) {
    const w = Math.ceil(g.measureText(t).width) + PAD * 2;
    if (x + w > W) { x = 0; y += ROW; }
    place.push({ x, y, w });
    x += w;
  }
  c.width = W; c.height = Math.max(ROW, y + ROW);
  g.font = FACE;
  if ('fontVariantNumeric' in g) g.fontVariantNumeric = 'tabular-nums';
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = '#fff';
  // A soft shade round each word (no edge to see), so it reads over the bright haze of a light as well as over the dark.
  g.shadowColor = 'rgba(6, 7, 9, 0.8)'; g.shadowBlur = 12;
  texts.forEach((t, i) => g.fillText(t, place[i].x + PAD, place[i].y + ROW / 2 + 2));
  return { canvas: c, place };
}

/** Lay every word on its quad (into `geo`, which it fills or refills). */
function lay(geo, items, texts, A) {
  const n = items.length, H = A.canvas.height;
  const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 12), idx = [];
  const v = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
  items.forEach((it, k) => {
    const p = A.place[texts.indexOf(it.text)], w = it.h * (p.w / ROW);
    r.fromArray(it.right || [1, 0, 0]); u.fromArray(it.up || [0, 1, 0]);
    const x0 = it.align === 'r' ? -w : it.align === 'c' ? -w / 2 : 0, s = it.a ?? 0.6;
    [[x0, -it.h / 2], [x0 + w, -it.h / 2], [x0 + w, it.h / 2], [x0, it.h / 2]].forEach(([a, b], j) => {
      v.fromArray(it.at).addScaledVector(r, a).addScaledVector(u, b);
      pos.set([v.x, v.y, v.z], k * 12 + j * 3);
      col.set([s, s, s], k * 12 + j * 3);
    });
    const u0 = p.x / W, u1 = (p.x + p.w) / W, v1 = 1 - p.y / H, v0 = 1 - (p.y + ROW) / H;
    uv.set([u0, v0, u1, v0, u1, v1, u0, v1], k * 8);
    idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
}

/** The set of marks called `key`, made from `items` the first time it is asked for. */
export function marks(S, key, items) {
  const all = S.marks || (S.marks = new Map());
  if (all.has(key)) return all.get(key);
  const texts = [...new Set(items.map((it) => it.text))];
  const A = atlas(texts), geo = new THREE.BufferGeometry();
  lay(geo, items, texts, A);
  const tex = new THREE.CanvasTexture(A.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    // (They write their depth, last of all: the lens's depth of field then blurs them as much as what they stand beside,
    // not as much as the far distance behind them. Nor do they fade into the haze.)
    map: tex, color: 0xdde2ea, vertexColors: true, transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;                                       // after the light's beam and the dust (scene.js): over the haze, not under it
  mesh.visible = false;
  mesh.userData.backdrop = true;                               // words, not the design: a tap on one is a tap on the room
  S.world.add(mesh);
  all.set(key, mesh);
  // Made before the page's face had come in: set again in it once it has (only the once).
  if (document.fonts && !document.fonts.check(`500 16px Inter`)) {
    fontsReady().then(() => { lay(geo, items, texts, atlas(texts, A.canvas)); tex.needsUpdate = true; });
  }
  return mesh;
}

/** Put one set of marks on stage, and every other away. */
export function showMarks(S, M) {
  if (S.marks) for (const m of S.marks.values()) m.visible = m === M;
}
