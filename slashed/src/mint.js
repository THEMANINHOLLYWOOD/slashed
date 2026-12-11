// Wrapped — the mint: the overview's cards, struck in metal instead of printed on it.
//
// A card on the overview used to be type laid over a dark panel, with CSS standing in for the light. Here each
// one is modelled the way the card on stage is, to the recipe measured from that card's own baked maps
// (assets/card/, made from the Blender asset by tools/bake_card.py). On the real card the wordmark and "VISA" are
// not ink: the colour map is one even silver right across them. They are cut into the metal, and three things
// make them read:
//   · relief   the normal map: each cut is a shallow recess with a steep wall round it (the real walls lean
//              to about 40°), and the face around it carries a fine bead-blast grain
//   · finish   inside a cut the metal is polished (roughness 0.20 against 0.34 for the face), still bare metal
//   · shade    a cut is a cavity, so it takes a little less of the room (0.84 of it)
// The small print on the real card's back (the number, the name, the contactless waves) is made another way:
// pressed in as well, but filled with a dark, matt ink (roughness 0.52, hardly metal).
// What a card here says is drawn as a stencil, the wordmark as a cut, the small print as print, and the figure and
// its pictogram as a cut filled with ink (a bare cut read too faintly at this size: see FILL_INK), and turned into
// those same maps with those same numbers. A card-shaped sheet carrying them is then
// photographed in the stage's room (kit.js, roomEnv: the thin strips of light the metal reflects), face-on,
// at the size it is shown. So the lettering has a shadow under the top of each cut, its lower lip catching
// the lamp, and a shine of its own that moves when the card is leaned — which is how the wordmark and "VISA" sit
// in the real card. The the wordmark in each card's corner is the real one: its stencil is lifted from the real
// card's maps.
//
//   const mint = new Mint();  await mint.ready;
//   mint.strike(spec, w, h, light, into) → canvas     w × h device pixels; `light` x, y in -1…1 (where the lamp is)
//   spec: { n, kicker, big, left, right, rightSmall, mark }     mark: the card's pictogram (marks.js), optional
//
// It has a small renderer of its own, so it never touches the stage's canvas (which may be on screen, fading,
// lent to the share sheet or in a headset). Two sets of maps are kept (one on a phone): the card under the
// cursor and the one it just left can both be relit every frame; any other card costs one redraw of the maps,
// a few milliseconds. Nothing is kept per card but its picture.
// Remove this file (and the lines that load it in hub.js) and the cards are the CSS ones again.

import * as THREE from 'three';
import { CARD, roomEnv } from './kit.js';
import { FONT } from './util.js';

// The maps, at the card's proportion. A phone shows a card a third the size a desk does, and has no cursor.
const COARSE = matchMedia('(pointer: coarse)').matches;
const MW = COARSE ? 768 : 1024, MH = Math.round(MW / CARD.w), SETS = COARSE ? 1 : 2;
const PAD_X = 0.075 * MW, PAD_T = 0.082 * MW, PAD_B = 0.078 * MW;

// Measured from assets/card/ (0…255): the face, the inside of a cut, and the ink of the small print.
const SILVER = [225, 226, 228];
const ROUGH = 87, ROUGH_CUT = 52, ROUGH_GRAIN = 3.9;
const SHADE_CUT = 214;
// (The card's own ink is 115 and a third metal. Here the print is a fraction of the size it is on the card, and
// at that size that grey sits too close to the metal round it to read, so it is laid on blacker and fully matt.)
const INK = 44 / 225, ROUGH_INK = 133, METAL_INK = 0;
const GRAIN = 3.8;                 // the bead-blast, as the spread of the normal's x and y
const WALL = 3.1;                  // how steep a cut's wall is: tuned so its normal leans as far as the real one's (±0.66)
const WALL_INK = 1.3;              // the print is pressed in less deep: small letters stay letters, not outlines
// What the card says (the figure, and its pictogram) is cut and then filled: a shallow recess with ink in it, the
// way the number is on the front of a real card. A bare cut in silver reads only by its walls, and at the size a
// card is shown here that is a double hairline round each letter, not a letter.
const FILL_INK = 26 / 225, WALL_FILL = 1.1;
// In the stencil, red is what is cut, green is what is printed and blue is what is cut and filled.
const CUT = '#ff0000', PRINT = '#00ff00', FILL = '#0000ff';

/** Where the lamp is when nobody is touching the card: high, a little to the left. */
export const REST = { x: -0.3, y: 0.45 };

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

/** Text with tracking, drawn a letter at a time (canvas letter-spacing is not everywhere yet). Returns its width. */
function track(g, text, x, y, spacing, align = 'left') {
  const chars = [...String(text)];
  const ws = chars.map((c) => g.measureText(c).width + spacing);
  const w = ws.reduce((a, b) => a + b, 0) - spacing;
  let at = align === 'right' ? x - w : x;
  g.textAlign = 'left';
  chars.forEach((c, i) => { g.fillText(c, at, y); at += ws[i]; });
  return Math.max(0, w);
}
const widthOf = (g, text, spacing) => Math.max(0, [...String(text)].reduce((w, c) => w + g.measureText(c).width + spacing, -spacing));

/** Box blur, in place, both ways, `n` times: three passes are near enough a Gaussian. */
function blur(H, T, w, h, r, n) {
  const k = 1 / (2 * r + 1);
  for (let pass = 0; pass < n; pass++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += H[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { T[o + x] = s * k; s += H[o + Math.min(w - 1, x + r + 1)] - H[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += T[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { H[y * w + x] = s * k; s += T[Math.min(h - 1, y + r + 1) * w + x] - T[Math.max(0, y - r) * w + x]; }
    }
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}

/**
 * The real the wordmark, as a stencil: white where the real card is cut. It is read from the cavity shading in the
 * card's own map (the front is the top half of the atlas; the word sits in its top-left corner), so it is the
 * word exactly as it is engraved on the card. Null if the map cannot be read.
 */
function wordmark(im) {
  if (!im || !im.width) return null;
  const W = im.width, H = im.height;
  // Its box in the atlas, with a little air round it.
  const x0 = Math.round(0.045 * W), y0 = Math.round(0.03 * H), w = Math.round(0.225 * W), h = Math.round(0.072 * H);
  const [c, g] = canvas(w, h);
  try {
    g.drawImage(im, x0, y0, w, h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), p = d.data;
    let any = 0;
    for (let i = 0; i < p.length; i += 4) {
      const v = Math.max(0, Math.min(255, ((255 - p[i]) / (255 - SHADE_CUT)) * 255));
      p[i] = v; p[i + 1] = p[i + 2] = 0; p[i + 3] = 255;   // red: it is a cut
      if (v > 128) any++;
    }
    if (any < 40) return null;
    g.putImageData(d, 0, 0);
  } catch (_) { return null; }
  return c;
}

export class Mint {
  constructor() {
    const n = MW * MH;
    [this.cutC, this.cut] = canvas(MW, MH);                 // what is written, as a stencil: white where the metal is cut
    this.H = new Float32Array(n); this.P = new Float32Array(n); this.F = new Float32Array(n); this.T = new Float32Array(n); this.Z = new Float32Array(n);

    // Its own small renderer, set up as the stage's is (scene.js): the same tone curve, the same room.
    const el = document.createElement('canvas');
    el.width = el.height = 4;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true }));
    r.setPixelRatio(1);
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.56;
    this.lost = false;
    el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    el.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.scene.environment = roomEnv(r);
      this.sets.forEach((s) => { s.key = ''; });
      if (this.onRestore) this.onRestore();
    });

    // The bead-blast: a grain with no direction, in the relief and (fainter) in the finish. Drawn once.
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bell = () => (rnd() + rnd() + rnd() - 1.5) * 2;   // about a unit bell curve
    this.gx = new Int8Array(n); this.gy = new Int8Array(n); this.gr = new Int8Array(n);
    for (let i = 0; i < n; i++) { this.gx[i] = Math.round(bell() * GRAIN); this.gy[i] = Math.round(bell() * GRAIN); this.gr[i] = Math.round(bell() * ROUGH_GRAIN); }

    // The rolled edge: flat across the card, falling away over the last few pixels (the real slab is bevelled).
    const [, eg] = canvas(MW, MH);
    eg.fillStyle = '#000'; eg.fillRect(0, 0, MW, MH);
    eg.fillStyle = '#fff'; roundRect(eg, 5, 5, MW - 10, MH - 10, CARD.radius * MH - 4); eg.fill();
    const ed = eg.getImageData(0, 0, MW, MH).data;
    this.edge = new Float32Array(n);
    for (let i = 0; i < n; i++) this.edge[i] = ed[i * 4] / 255;
    blur(this.edge, this.T, MW, MH, 2, 2);

    const aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    const tex = (data, srgb = false) => {
      const t = new THREE.DataTexture(data, MW, MH, THREE.RGBAFormat);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      return t;
    };
    this.sets = Array.from({ length: SETS }, () => {
      const col = new Uint8Array(n * 4).fill(255), orm = new Uint8Array(n * 4), nor = new Uint8Array(n * 4);
      return { key: '', used: 0, col, orm, nor, tCol: tex(col, true), tOrm: tex(orm), tNor: tex(nor) };
    });
    this.uses = 0;

    // The sheet. Row 0 of a map is the top of the card, so v runs down it (and so does the normal map's green).
    const sh = new THREE.Shape(), hw = CARD.w / 2, hh = 0.5, rr = CARD.radius;
    sh.moveTo(-hw + rr, -hh); sh.lineTo(hw - rr, -hh); sh.absarc(hw - rr, -hh + rr, rr, -Math.PI / 2, 0, false);
    sh.lineTo(hw, hh - rr); sh.absarc(hw - rr, hh - rr, rr, 0, Math.PI / 2, false);
    sh.lineTo(-hw + rr, hh); sh.absarc(-hw + rr, hh - rr, rr, Math.PI / 2, Math.PI, false);
    sh.lineTo(-hw, -hh + rr); sh.absarc(-hw + rr, -hh + rr, rr, Math.PI, Math.PI * 1.5, false);
    const geo = new THREE.ShapeGeometry(sh, 10);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + hw) / CARD.w, hh - pos.getY(i));
    uv.needsUpdate = true;
    // The card's own material (scene.js): one silver, everything else from the maps.
    const first = this.sets[0];
    this.mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(SILVER[0] / 255, SILVER[1] / 255, SILVER[2] / 255, THREE.SRGBColorSpace),
      map: first.tCol, normalMap: first.tNor, aoMap: first.tOrm, roughnessMap: first.tOrm, metalnessMap: first.tOrm,
      metalness: 1, roughness: 1, envMapIntensity: 0.85,
    });
    this.scene = new THREE.Scene();
    this.scene.environment = roomEnv(r);
    this.scene.environmentIntensity = 0.95;
    this.scene.add(new THREE.Mesh(geo, this.mat));
    // The lamp: high and to the left, raking across the face so every cut throws a shadow and lights a lip.
    this.key = new THREE.DirectionalLight(0xf1f4ff, 2.7);
    this.fill = new THREE.DirectionalLight(0xc4cee4, 0.45);
    this.fill.position.set(2.4, -1.4, 3);
    this.scene.add(this.key, this.fill);
    // Face-on, so the picture is exactly the card; a real lens all the same, so what the face reflects changes across it.
    const fov = 26;
    this.cam = new THREE.PerspectiveCamera(fov, CARD.w, 0.1, 20);
    this.cam.position.set(0, 0, 0.5 / Math.tan((fov * Math.PI) / 360));
    this.cam.lookAt(0, 0, 0);

    // The real wordmark comes from the card's own map (the stage loads the same file, so it is in the cache).
    this.word = null;
    this.ready = new Promise((done) => {
      const im = new Image();
      im.onload = () => { this.word = wordmark(im); done(); };
      im.onerror = () => done();                            // without it the corner carries the one-stroke mark
      // Asked for the way the page preloads it (index.html, `crossorigin`): asked for any other way the browser
      // does not count it as the same request, and a phone downloads the file a second time.
      im.crossOrigin = 'anonymous';
      im.src = CARD.maps + 'orm.webp';             // lossless, so the wordmark is the PNG's to the pixel
    });
  }

  /** Draw what the card says into the stencil. The layout is the CSS card's (styles.css, `.cc.full`). */
  write(spec) {
    const g = this.cut;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, MW, MH);
    g.globalCompositeOperation = 'lighter';
    g.textBaseline = 'alphabetic'; g.lineCap = 'round';
    const ink = (c) => { g.fillStyle = c; g.strokeStyle = c; };
    const inner = MW - 2 * PAD_X;

    // Top right: the real the wordmark, cut as it is on the card (or, if its map would not load, the one-stroke mark).
    let markW;
    if (this.word) {
      markW = 0.2 * MW;
      const mh = markW * (this.word.height / this.word.width);
      g.drawImage(this.word, MW - PAD_X - markW + markW * 0.03, PAD_T - mh * 0.36, markW, mh);
    } else {
      markW = 0.06 * MW;
      ink(CUT);
      g.lineWidth = MW * 0.011;
      g.beginPath(); g.moveTo(MW - PAD_X - markW * 0.1, PAD_T - markW * 0.1); g.lineTo(MW - PAD_X - markW * 0.62, PAD_T + markW * 0.9); g.stroke();
    }

    // Top left: the number and the label, in the small print's mono.
    ink(PRINT);
    const n = String(spec.n || '').toUpperCase(), kicker = String(spec.kicker || '').toUpperCase();
    let ks = 0.052 * MW;
    const top = (size) => { g.font = `600 ${size}px ${FONT.mono}`; return (n ? widthOf(g, n, size * 0.14) + size * 0.8 : 0) + widthOf(g, kicker, size * 0.14); };
    while (ks > MW * 0.026 && top(ks) > inner - markW - MW * 0.035) ks -= 1;
    const ky = PAD_T + ks * 0.82;
    g.font = `600 ${ks}px ${FONT.mono}`;
    const nw = n ? track(g, n, PAD_X, ky, ks * 0.14) + ks * 0.8 : 0;
    track(g, kicker, PAD_X + nw, ky, ks * 0.14);

    // Foot: whose card it is, and the year (or whatever the right-hand corner carries).
    const fs = 0.047 * MW, fy = MH - PAD_B;
    const right = String(spec.right || '').toUpperCase(), small = String(spec.rightSmall || '').toUpperCase();
    g.font = `600 ${fs}px ${FONT.mono}`;
    let rw = right ? track(g, right, MW - PAD_X, fy, fs * 0.08, 'right') : 0;
    if (small) {
      g.font = `600 ${fs * 0.84}px ${FONT.mono}`;
      rw += fs * 0.5 + track(g, small, MW - PAD_X - rw - (rw ? fs * 0.5 : 0), fy, fs * 0.08, 'right');
    }
    let left = String(spec.left || '').toUpperCase();
    g.font = `700 ${fs}px ${FONT.sans}`;
    const room = inner - rw - fs * 1.2;
    // (A name too long for the line goes as a card would print it, the first name to its initial ("E. ABERNATHY-
    // WHITFIELD"), then a little smaller, down to four fifths. Cut with an ellipsis only if even that is too long.)
    let lf = fs;
    const fits = (s) => widthOf(g, s, lf * 0.1) <= room;
    if (!fits(left) && /\S\s+\S/.test(left)) {
      const [first, ...rest] = left.trim().split(/\s+/);
      left = `${first[0]}. ${rest.join(' ')}`;
    }
    while (!fits(left) && lf > fs * 0.8) { lf -= fs * 0.04; g.font = `700 ${lf}px ${FONT.sans}`; }
    if (!fits(left)) {
      while (left.length > 1 && !fits(left + '…')) left = left.slice(0, -1).trimEnd();
      left += '…';
    }
    track(g, left, PAD_X, fy, lf * 0.1);

    // Middle right: the card's own mark, cut (marks.js: strokes on a 12-unit square), where a card with none has
    // the contactless waves in print, as on the real card's back. Then the figure, cut, set like a card number.
    const big = String(spec.big || '');
    const mark = Array.isArray(spec.mark) && spec.mark.length ? spec.mark : null;
    const nfc = (mark ? 0.132 : 0.078) * MW;
    const midY = (PAD_T + ks + (fy - fs)) / 2 + MW * 0.004;
    if (mark) {
      ink(FILL);
      g.save();
      g.translate(MW - PAD_X - nfc, midY - nfc / 2);
      g.scale(nfc / 12, nfc / 12);
      g.lineWidth = 1.2; g.lineJoin = 'round';
      for (const [d, solid] of mark) { const path = new Path2D(d); if (solid) g.fill(path); else g.stroke(path); }
      g.restore();
    } else {
      g.lineWidth = nfc * 0.1;
      const k = nfc / 16, half = Math.asin(0.62);
      [3.2, 6, 8.8, 11.6].forEach((r, i) => {
        const x = MW - PAD_X - nfc + (2.2 + i * 2.8) * k;
        g.beginPath(); g.arc(x - Math.cos(half) * r * k, midY, r * k, -half, half); g.stroke();
      });
    }
    ink(FILL);
    let bs = Math.min(0.2 * MW, (1.36 * MW) / Math.max(5, [...big].length));
    g.font = `600 ${bs}px ${FONT.sans}`;
    while (bs > MW * 0.05 && widthOf(g, big, bs * 0.012) > inner - nfc - MW * 0.04) { bs -= 2; g.font = `600 ${bs}px ${FONT.sans}`; }
    track(g, big, PAD_X - bs * 0.03, midY + bs * 0.355, bs * 0.012);
    g.globalCompositeOperation = 'source-over';
  }

  /** From the stencil to the three maps (colour, finish, relief). */
  bake(set) {
    const { H, P, F, T, Z, gx, gy, gr, edge } = this, { col, orm, nor } = set, n = MW * MH;
    const c = this.cut.getImageData(0, 0, MW, MH).data;
    for (let i = 0; i < n; i++) { H[i] = c[i * 4] / 255; P[i] = c[i * 4 + 1] / 255; F[i] = c[i * 4 + 2] / 255; }
    // Soften the stencil, so a cut has a wall and not a cliff (the print and the fill less: their edges are what
    // is read, and they stay sharp).
    blur(H, T, MW, MH, 1, 2);
    blur(P, T, MW, MH, 1, 1);
    blur(F, T, MW, MH, 1, 1);
    const EDGE = 2.6;
    for (let i = 0; i < n; i++) {
      const h = H[i], p = P[i], f = F[i], o = i * 4, ink = Math.max(p, f);
      Z[i] = -WALL * h - WALL_INK * p - WALL_FILL * f + EDGE * edge[i];
      // colour: one silver (the material's), darkened only where there is ink
      col[o] = col[o + 1] = col[o + 2] = 255 * Math.min(1 - (1 - INK) * p, 1 - (1 - FILL_INK) * f);
      // finish: R how much of the room it takes, G roughness, B metal
      orm[o] = 255 - (255 - SHADE_CUT) * h;
      orm[o + 1] = ROUGH + (ROUGH_CUT - ROUGH) * h + (ROUGH_INK - ROUGH) * ink + gr[i] * (1 - Math.max(h, f));
      orm[o + 2] = 255 - (255 - METAL_INK) * ink;
      orm[o + 3] = 255;
    }
    // relief: the slope of all of it, plus the grain on the face (the floor of a cut is polished flat)
    for (let y = 0; y < MH; y++) {
      const ya = (y > 0 ? y - 1 : 0) * MW, yb = (y < MH - 1 ? y + 1 : y) * MW, row = y * MW;
      for (let x = 0; x < MW; x++) {
        const i = row + x, xa = x > 0 ? x - 1 : 0, xb = x < MW - 1 ? x + 1 : x;
        // The surface normal of a height field is (-dz/dx, -dz/dy, 1); v runs down the card like y, so no flip.
        const nx = -(Z[row + xb] - Z[row + xa]) * 0.5, ny = -(Z[yb + x] - Z[ya + x]) * 0.5;
        const l = 1 / Math.sqrt(nx * nx + ny * ny + 1), flat = 1 - Math.max(H[i], F[i]), o = i * 4;
        nor[o] = Math.max(0, Math.min(255, 128 + nx * l * 127 + gx[i] * flat));
        nor[o + 1] = Math.max(0, Math.min(255, 128 + ny * l * 127 + gy[i] * flat));
        nor[o + 2] = 128 + l * 127;
        nor[o + 3] = 255;
      }
    }
    set.tCol.needsUpdate = set.tOrm.needsUpdate = set.tNor.needsUpdate = true;
  }

  /** Are this card's maps drawn already? (Then relighting it costs a render and nothing else.) */
  has(spec) { const key = JSON.stringify(spec); return this.sets.some((s) => s.key === key); }

  /**
   * One card, photographed: a canvas `w` × `h` device pixels. `light` is where the lamp is over the card, x and y
   * in -1…1 (the cursor, or how the card is being leaned): the lamp goes there and the room turns with it, so the
   * shine runs across the cuts. Pass `into` to draw over a canvas the card already has. Null if it cannot (the
   * graphics context is gone; it comes back by itself, see `onRestore`).
   */
  strike(spec, w, h, light = null, into = null) {
    if (this.lost) return null;
    const r = this.renderer, el = r.domElement, key = JSON.stringify(spec);
    let set = this.sets.find((s) => s.key === key);
    if (!set) {
      set = this.sets.reduce((a, b) => (a.used <= b.used ? a : b));     // the one used longest ago
      this.write(spec); this.bake(set); set.key = key;
    }
    set.used = ++this.uses;
    const m = this.mat;
    if (m.normalMap !== set.tNor) { m.map = set.tCol; m.normalMap = set.tNor; m.aoMap = m.roughnessMap = m.metalnessMap = set.tOrm; }
    const lx = light ? light.x : REST.x, ly = light ? light.y : REST.y;
    // The lamp follows, but stays well above the lens: brought down in front of the card it would mirror
    // off the whole flat face at once, and the card would go to a white sheet.
    this.key.position.set(-1.2 + lx * 3.4, 3.0 + ly * 1.2, 3.2);
    // The room turns a little with the lamp, far more from side to side than up and down: pitched right back,
    // the overhead strip would be mirrored straight into the lens and the whole face would go white.
    this.scene.environmentRotation.set(REST.y * 0.28 + (ly - REST.y) * 0.1, -lx * 0.42, 0);
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (el.width !== w || el.height !== h) r.setSize(w, h, false);
    r.render(this.scene, this.cam);
    const out = into || document.createElement('canvas');
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    const g = out.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.drawImage(el, 0, 0);
    return out;
  }
}
