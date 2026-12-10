// Wrapped — words that stand in the set. In Spatial (the flight over the reel, aloft.js) the words a chapter pins to
// its set are cut out of solid stuff and stood where they were pinned, so the plane flies round them and behind them
// instead of under a sheet of glass with the words painted on it. On the regular reel they are the page's own words,
// as before (sharper, and the page's to lay out).
//
// A word here is its letters drawn once, then stacked: a lit face at the front and a few layers of the same letters
// behind it, darker, so seen from the side it has a body as deep as `depth`. Nothing to load, one draw per word.
//
// `mixWords` is the mix chapter's (shots.js, ribbon; story.js, mix): each run of cards has its share and its name
// beside it, and the one the reel is talking about is the big gold one.
//
// Removable: delete this file and the lines marked "words3d" in shots.js and story.js.

import * as THREE from 'three';
import { FONT } from './util.js';
import { lerp, damp, ease, span } from './kit.js';
import { GOLD, GOLD_HI, GOLD_DEEP } from './gold.js';

const R = 4;                     // canvas pixels for a pixel of the page's own type
const WPX = 0.0105;              // the set's units for a pixel of the page's type (a 8.6-tall frame on an 800-tall screen)
const LAYERS = 9;                // layers behind the face

const INK = '#f5efe2', INK2 = 'rgba(245, 239, 226, .62)';
const SIDE = { ink: 0x2e2a24, gold: 0x6e4a06 };

function fill(g, kind, y0, y1) {
  if (kind !== 'gold') return kind === 'ink2' ? INK2 : INK;
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, GOLD_HI); gr.addColorStop(0.45, GOLD); gr.addColorStop(1, GOLD_DEEP);
  return gr;
}

/**
 * Letters as a solid: `runs` are [{ t, px, weight, kind: 'ink' | 'ink2' | 'gold' }], laid in a row on one baseline
 * (`col` false), or one under the other, the first on top (`col` true). Its origin is at the left of the block,
 * half way up. Returns { group, w, h } (w and h in the set's units) and dispose().
 */
export function solid(runs, { col = false, gap = 10, depth = 0.05, side = 'ink' } = {}) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const font = (r) => `${r.weight || 500} ${r.px * R}px ${FONT.sans}`;
  const m = runs.map((r) => {
    g.font = font(r);
    const k = g.measureText(r.t);
    return { w: k.width, up: k.actualBoundingBoxAscent || r.px * R * 0.74, down: k.actualBoundingBoxDescent || r.px * R * 0.2 };
  });
  const pad = 6 * R, G = gap * R;
  let W, H;
  if (col) { W = Math.max(...m.map((x) => x.w)); H = m.reduce((a, x) => a + x.up + x.down, 0) + G * (m.length - 1); }
  else { W = m.reduce((a, x) => a + x.w, 0) + G * (m.length - 1); H = Math.max(...m.map((x) => x.up)) + Math.max(...m.map((x) => x.down)); }
  c.width = Math.ceil(W + 2 * pad); c.height = Math.ceil(H + 2 * pad);
  g.textBaseline = 'alphabetic';
  if (col) {
    let y = pad;
    runs.forEach((r, i) => { g.font = font(r); const base = y + m[i].up; g.fillStyle = fill(g, r.kind, y, base + m[i].down); g.fillText(r.t, pad, base); y = base + m[i].down + G; });
  } else {
    const up = Math.max(...m.map((x) => x.up)), base = pad + up;
    let x = pad;
    runs.forEach((r, i) => { g.font = font(r); g.fillStyle = fill(g, r.kind, base - m[i].up, base + m[i].down); g.fillText(r.t, x, base); x += m[i].w + G; });
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const w = (c.width / R) * WPX, h = (c.height / R) * WPX, ox = w / 2 - pad / R * WPX;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(ox, 0, 0);
  const face = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, alphaTest: 0.42, toneMapped: false, side: THREE.DoubleSide }));
  const body = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, color: SIDE[side] || SIDE.ink, roughness: 0.55, metalness: side === 'gold' ? 0.35 : 0.05, side: THREE.DoubleSide }), LAYERS);
  const M = new THREE.Matrix4();
  for (let k = 0; k < LAYERS; k++) { M.makeTranslation(0, 0, -depth * ((k + 1) / LAYERS)); body.setMatrixAt(k, M); }
  body.instanceMatrix.needsUpdate = true;
  body.computeBoundingBox();
  face.position.z = 0.002;
  const group = new THREE.Group();
  group.add(face, body);
  return {
    group, w, h,
    dispose() { geo.dispose(); map.dispose(); face.material.dispose(); body.material.dispose(); body.dispose(); },
  };
}

/** How much the set is the plane's: 0 on the regular reel, 1 in Spatial (the flight, or a headset's room). */
export const spatialWeight = (S) => (S.rig ? S.rig.w * S.rig.w * (3 - 2 * S.rig.w) : S.spatial ? 1 : 0);

const pctOf = (x) => `${Math.round(x * 100)}%`;

/**
 * The mix chapter's labels as solids, beside their runs of cards (`st.anchors`: the left of each label, half way up).
 * `head` is the run the reel (or a hand) is on: its name is the big gold one. Called every frame from the shot.
 */
export function mixWords(S, st, el, dt, head) {
  const show = spatialWeight(S);
  let W = st.words3d;
  if (!W) {
    if (show < 0.01) return;                          // not built until Spatial is first asked for
    W = st.words3d = { root: new THREE.Group(), tags: [], show: 0 };
    W.root.name = 'words3d';
    st.parts.forEach((p) => {
      const small = solid([{ t: pctOf(p.share), px: 12, kind: 'ink2' }, { t: p.label, px: 20, kind: 'ink' }], { depth: 0.045 });
      const big = solid([{ t: p.label, px: 96, weight: 500, kind: 'gold' }, { t: pctOf(p.share), px: 13, kind: 'gold' }], { col: true, gap: 8, depth: 0.16, side: 'gold' });
      if (!small || !big) return;
      W.root.add(small.group, big.group);
      W.tags.push({ small, big, b: p.top ? 1 : 0 });
    });
    S.world.add(W.root);
  }
  W.show = show;
  W.root.visible = show > 0.01 && W.tags.length > 0;
  if (!W.root.visible) return;
  const sp = S.sprout, grow = sp ? sp.k * sp.k * (3 - 2 * sp.k) : 1;
  const n = W.tags.length;
  for (let k = 0; k < n; k++) {
    const T = W.tags[k], A = st.anchors[k];
    T.b = lerp(T.b, k === head ? 1 : 0, damp(5, dt));
    const a = ease.outQuint(span(el, 1.5 + k * 0.13, 0.9)) * show * grow;
    // The big one is as large as the gap to the labels above and below leaves it (as the page's is).
    const up = k > 0 ? st.anchors[k - 1][1] - A[1] : Infinity, down = k < n - 1 ? A[1] - st.anchors[k + 1][1] : Infinity;
    const room = Math.min(up, down), fit = Number.isFinite(room) ? Math.min(1, Math.max(0.3, (1.6 * room) / T.big.h)) : 1;
    const x = sp ? lerp(sp.seed.x, A[0], grow) : A[0], y = sp ? lerp(sp.seed.y, A[1], grow) : A[1], z = sp ? lerp(sp.seed.z, A[2], grow) : A[2];
    const s1 = a * (1 - T.b), s2 = a * T.b * fit;
    T.small.group.visible = s1 > 0.01; T.small.group.position.set(x, y, z); T.small.group.scale.setScalar(Math.max(1e-3, s1));
    T.big.group.visible = s2 > 0.01; T.big.group.position.set(x, y, z + 0.08); T.big.group.scale.setScalar(Math.max(1e-3, s2));
  }
}

/** The chapter is over: its words go (they are made again if it comes round again). */
export function dropWords(S, st) {
  const W = st && st.words3d;
  if (!W) return;
  W.root.removeFromParent();
  for (const T of W.tags) { T.small.dispose(); T.big.dispose(); }
  st.words3d = null;
}
