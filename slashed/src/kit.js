// Shared pieces for the 3D stage: the card itself, a few maths helpers, and the
// tiny builders the shots use for props.

import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const AX = new THREE.Vector3(1, 0, 0);
export const AY = new THREE.Vector3(0, 1, 0);
export const AZ = new THREE.Vector3(0, 0, 1);

export const rnd = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7 + 1.3) * 43758.5453; return x - Math.floor(x); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const ease = {
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  out: (p) => 1 - Math.pow(1 - p, 3),
  outQuint: (p) => 1 - Math.pow(1 - p, 5),
  in: (p) => p * p * p,
  // Overshoots a little, then settles: for things that land.
  back: (p) => { const c = 1.70158; const q = p - 1; return 1 + (c + 1) * q * q * q + c * q * q; },
};
/** 0 → 1 over [t0, t0 + d], clamped. */
export const span = (t, t0, d) => clamp((t - t0) / d);

/**
 * The same shape and the same materials, with one group for each material: three.js draws every group of a shape
 * by itself, so a box with one paper on four of its sides and another on two was six draws a pass (and six more for
 * its shadow) where two do. Returns [geometry, materials] to hand to a Mesh; the geometry is changed in place.
 */
export function regroup(geo, mats) {
  if (!Array.isArray(mats) || !geo.index || geo.groups.length < 2) return [geo, mats];
  const uniq = [...new Set(geo.groups.map((g) => mats[g.materialIndex]))];
  if (uniq.length === geo.groups.length) return [geo, mats];
  const src = geo.index.array, out = new src.constructor(src.length), groups = [];
  let at = 0;
  uniq.forEach((m, i) => {
    const start = at;
    for (const g of geo.groups) if (mats[g.materialIndex] === m) { out.set(src.subarray(g.start, g.start + g.count), at); at += g.count; }
    groups.push([start, at - start, i]);
  });
  geo.setIndex(new THREE.BufferAttribute(at === out.length ? out : out.slice(0, at), 1));
  geo.clearGroups();
  for (const [start, count, i] of groups) geo.addGroup(start, count, i);
  return [geo, uniq];
}

// The card is the brand's real one: a bead-blasted silver CR80 metal card. Its
// faces are maps baked from the Blender asset by tools/bake_card.py (front in
// the top half of each map, back in the bottom half) and the slab they wrap
// uses the asset's own measurements, in units of card height.
export const CARD = {
  w: 85.6 / 53.98,          // 1.5858
  h: 1,
  radius: 3.18 / 53.98,
  thick: 0.765 / 53.98,     // 0.0142
  maps: 'assets/card/',
  // Where things sit on the faces, in card units from the centre (front: +z).
  wordmark: [-0.55, 0.36],
  chip: [-0.48, 0.06],
  name: [0.46, -0.342],     // on the back; appears bottom-left once the card is turned over
};

export function cardGeometry() {
  const { w, h, radius: r } = CARD;
  const b = 0.002;                       // the rolled, polished edge
  const d = CARD.thick - 2 * b;
  const x = -w / 2 + b, y = -h / 2 + b, W = w - 2 * b, H = h - 2 * b, rr = r - b;
  const sh = new THREE.Shape();
  sh.moveTo(x + rr, y);
  sh.lineTo(x + W - rr, y);
  sh.absarc(x + W - rr, y + rr, rr, -Math.PI / 2, 0, false);
  sh.lineTo(x + W, y + H - rr);
  sh.absarc(x + W - rr, y + H - rr, rr, 0, Math.PI / 2, false);
  sh.lineTo(x + rr, y + H);
  sh.absarc(x + rr, y + H - rr, rr, Math.PI / 2, Math.PI, false);
  sh.lineTo(x, y + rr);
  sh.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6, steps: 1,
  });
  g.translate(0, 0, -d / 2);
  // Map the two faces onto the baked atlas: front = top half, back = bottom
  // half (mirrored, so it reads correctly when the card is turned over).
  const pos = g.attributes.position, uv = g.attributes.uv;
  const lid = g.groups[0];
  for (let i = lid.start; i < lid.start + lid.count; i++) {
    const u = (pos.getX(i) + w / 2) / w;
    const v = (pos.getY(i) + h / 2) / h;
    if (pos.getZ(i) > 0) uv.setXY(i, u, 0.5 + v * 0.5);
    else uv.setXY(i, 1 - u, v * 0.5);
  }
  uv.needsUpdate = true;
  return g;
}

export function canvas2d(w, h, read = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // `read`: its pixels will be read back (the paper's grain is added to them: rails.js `fibre`). Said up front, the
  // browser keeps the sheet in memory and the read is a copy; unsaid, each read waited on the GPU to hand it back,
  // which was half of the time Story's world took to make (64 sheets), and far more of it on a phone.
  return [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)];
}

/** A soft round sprite, for motes and markers. */
export function dotTexture(size = 64) {
  const [c, g] = canvas2d(size, size);
  const h = size / 2;
  const gr = g.createRadialGradient(h, h, 0, h, h, h);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,.4)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/** Something that gives off its own light (and so blooms). `k` is brightness in scene units. */
export function glowMat(hex = 0xe1e8f5, k = 2) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });
}

// Haze, dust and glows add light and nothing else: they leave the canvas's
// alpha alone, so the light lands on top of whatever is behind the stage.
export const LIGHT_ONLY = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

/**
 * Give back what `obj` holds on the GPU. With `keep`, its materials are not disposed, only dropped: a disposed
 * material takes its compiled program with it when it was the last to use it, and the next set made of the same
 * kinds of material would then compile them all again, mid-show, in front of whoever is watching. A material left
 * undisposed keeps its program alive and costs nothing else once it is gone (three.js holds it only weakly), and
 * a new material of the same kind finds that program waiting. Its geometry and pictures go either way.
 */
export function disposeTree(obj, keep = false) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map && m.map.dispose(); if (!keep) m.dispose(); });
  });
}

/**
 * What the metal reflects: a black room with a few thin strips of light.
 * Small bright sources on black give the cards streaks, not an even sheen.
 * The texture belongs to the renderer it was made with.
 */
export function roomEnv(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(
    new THREE.SphereGeometry(40, 24, 12),
    new THREE.MeshBasicMaterial({ color: 0x0b0a09, side: THREE.BackSide }),
  ));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const panel = (hex, k, pos, scale) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) }));
    m.position.set(...pos); m.scale.set(...scale); s.add(m);
  };
  panel(0xf3f5ff, 15, [-2, 16, 2], [7, 0.2, 2.2]);     // the overhead strip
  panel(0xd6e0f3, 5, [-16, 3, 4], [0.2, 10, 1.2]);     // a cool sliver, left
  panel(0xdfe6ff, 3.2, [15, -2, 8], [0.2, 5, 1.2]);    // a cool sliver, right
  panel(0xdbe4f5, 9, [6, 8, -16], [5, 1.2, 0.2]);      // rim, behind
  panel(0xf6f8ff, 2.6, [-5, 2, 18], [5, 2.2, 0.2]);    // what a card facing the lens reflects
  panel(0xa9b3c6, 1.1, [3, -14, -2], [9, 0.2, 3]);     // a little light from below
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  disposeTree(s);
  return tex;
}
