// Wrapped — every month's card in its own outfit.
//
// Where a row of cards is the twelve months of the calendar year (the vendors' row, shots.js `months`; the current of
// months in Volume, `stream`), each card wears its month, so the row reads January to December at a glance and no two
// cards look alike. Over the brand's own face (the baked maps stay as they are) each month gets three things, all cut into
// the silver rather than printed on it:
//   · its name, in the top-right corner, with the year under it ("Mar", "2026");
//   · one engraved motif under the name, in the strip of the card that still shows when the row overlaps;
//   · a finish across the whole face: a faint tint of its own and a field of hairlines that goes with the motif.
//
//     Jan  frost      a six-armed ice crystal, rime scattered over the face, glacier tint
//     Feb  heart      a heart cut twice, an arrow through it, rose-engine rings, rose tint
//     Mar  wind       three gusts curling at their ends, long wind lines, sage tint
//     Apr  rain       slanted rain over two ripples, a fine rain, slate tint
//     May  blossom    a five-petal blossom and a bud on a twig, petals drifting, blossom tint
//     Jun  sun        a sun and its rays, a sunburst across the face, warm ivory tint
//     Jul  fireworks  two bursts and a trail, a sky of sparks, platinum tint
//     Aug  waves      waves with a curling crest, swell lines, sea tint
//     Sep  leaf       a veined leaf on its stem, leaves falling, straw tint
//     Oct  pumpkin    a ribbed pumpkin with its stem and tendril, lantern ribs, smoke tint
//     Nov  harvest    two ears of wheat, a woven basket hatch, taupe tint
//     Dec  stars      an eight-point star and sparkles, snow, snow tint
//
// How: one overlay, drawn once per year. A sheet the size of the card's face lies a hair in front of the face of every
// card that is a month (card i is month i % 12): one instanced mesh that shares the cards' own instance matrices and
// colours (scene.js `cards`), so it goes wherever its card goes, lifts, dims and lights with it, with nothing to do per
// frame. Which month a sheet shows comes from an atlas of twelve tiles (4 × 3), painted once on a canvas, picked per
// instance in the shader. One draw call, no shadow pass (it casts none), nothing allocated per frame.
//
//   wear(S, { year, count })   show it on the first `count` cards
//   unwear(S)                  take it off (the next shot's cards are not months)

import * as THREE from 'three';
import { CARD } from './kit.js';
import { MONTHS } from './data.js';
import { FONT, fontsReady } from './util.js';

const COLS = 4, ROWS = 3;
const TW = 512, TH = Math.round(TW / CARD.w);                 // one card face, 512 × 323
const R = Math.round((CARD.radius / CARD.h) * TH);            // its corner

// Ink in the cut, and the lip of the cut that catches the lamp (the light comes from above and to the left).
const INK = 'rgba(24, 26, 31, 0.9)';
const LIP = 'rgba(248, 250, 255, 0.62)';
const HAIR = 'rgba(26, 28, 33, 0.2)';

// The tints: silver turned a breath warmer or cooler, never a colour of its own.
const TINT = ['#c6d3e4', '#e6c9d1', '#c9d9c5', '#bcc6d1', '#ead3dd', '#ece2c9', '#dde2ee', '#c3dadb', '#e0d5bd', '#c8bdb5', '#d6cbbb', '#eaeef5'];

// The strip of a card that shows when the row overlaps is its right-hand side, over the VISA mark: the name and the
// motif stand there. (Tile pixels; the face is 512 × 323, the VISA mark sits at about x 388–488, y 250–298.)
const NAME_X = 498, NAME_Y = 54;                              // right edge, baseline (the row shows little more than a card's right edge)
const MO = { x: 445, y: 172, r: 46 };                         // the motif's middle and reach

/** A cut: the lip first, a little down and to the right, then the ink over it. `path(g)` lays the path down. */
function cut(g, w, path, fill = false) {
  g.lineWidth = w;
  g.save();
  g.translate(w * 0.45, w * 0.6);
  g.strokeStyle = LIP; g.fillStyle = LIP;
  g.beginPath(); path(g); fill ? g.fill() : g.stroke();
  g.restore();
  g.strokeStyle = INK; g.fillStyle = INK;
  g.beginPath(); path(g); fill ? g.fill() : g.stroke();
}
/** Hairlines: the finish, too fine to cast a lip. */
function hair(g, w, path) {
  g.lineWidth = w; g.strokeStyle = HAIR;
  g.beginPath(); path(g); g.stroke();
}
const rnd = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
const TAU = Math.PI * 2;

/** A spiral curling in from (x, y), turning `dir` (1: clockwise on the page). */
function curl(g, x, y, r, dir = 1, turns = 1.25) {
  const steps = 28;
  for (let k = 0; k <= steps; k++) {
    const a = (k / steps) * turns * TAU, rr = r * (1 - (0.78 * k) / steps);
    g.lineTo(x + Math.sin(a) * rr * dir, y - r + Math.cos(a) * rr);
  }
}
function heartPath(g, x, y, s) {
  for (let k = 0; k <= 64; k++) {
    const t = (k / 64) * TAU;
    const hx = 16 * Math.sin(t) ** 3, hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    k ? g.lineTo(x + hx * s, y - hy * s) : g.moveTo(x + hx * s, y - hy * s);
  }
  g.closePath();
}
function crystal(g, x, y, r, branch = true) {
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU, c = Math.cos(a), s = Math.sin(a);
    g.moveTo(x, y); g.lineTo(x + c * r, y + s * r);
    if (!branch) continue;
    for (const [at, len] of [[0.42, 0.3], [0.7, 0.2]]) {
      const bx = x + c * r * at, by = y + s * r * at;
      for (const d of [-1, 1]) { const b = a + d * 1.05; g.moveTo(bx, by); g.lineTo(bx + Math.cos(b) * r * len, by + Math.sin(b) * r * len); }
    }
  }
}
function star(g, x, y, r, points, inner) {
  for (let k = 0; k <= points * 2; k++) {
    const a = -Math.PI / 2 + (k / (points * 2)) * TAU, rr = k % 2 ? r * inner : r;
    k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}
function petal(g, x, y, a, len, wid) {
  const c = Math.cos(a), s = Math.sin(a), tx = x + c * len, ty = y + s * len;
  g.moveTo(x, y);
  g.quadraticCurveTo(x + c * len * 0.5 - s * wid, y + s * len * 0.5 + c * wid, tx, ty);
  g.quadraticCurveTo(x + c * len * 0.5 + s * wid, y + s * len * 0.5 - c * wid, x, y);
}
function leaf(g, x, y, a, len, wid, veins = 0) {
  petal(g, x, y, a, len, wid);
  const c = Math.cos(a), s = Math.sin(a);
  g.moveTo(x - c * len * 0.18, y - s * len * 0.18); g.lineTo(x + c * len * 0.92, y + s * len * 0.92);
  for (let k = 1; k <= veins; k++) {
    const t = k / (veins + 1), bx = x + c * len * t, by = y + s * len * t, l = wid * 0.62 * Math.sin(Math.PI * t) + 2;
    for (const d of [-1, 1]) {
      const b = a + d * 0.85;
      g.moveTo(bx, by); g.lineTo(bx + Math.cos(b) * l, by + Math.sin(b) * l);
    }
  }
}

// ---------------------------------------------------------------- the twelve
// Each: `motif(g)` around MO, `finish(g)` over the whole face. Both in tile pixels.

const { x: X, y: Y, r: Rm } = MO;
const OUTFITS = [
  { // Jan: frost
    motif(g) {
      cut(g, 2.6, (p) => crystal(p, X, Y, Rm * 0.92));
      cut(g, 2.2, (p) => { p.moveTo(X + 9, Y); p.arc(X, Y, 9, 0, TAU); });
    },
    finish(g) { hair(g, 1.1, (p) => { for (let i = 0; i < 46; i++) crystal(p, 12 + rnd(i, 1) * 488, 12 + rnd(i, 2) * 299, 3 + rnd(i, 3) * 5, false); }); },
  },
  { // Feb: heart
    motif(g) {
      cut(g, 2.6, (p) => heartPath(p, X, Y - 4, 2.55));
      cut(g, 1.8, (p) => heartPath(p, X, Y - 4, 1.9));
      cut(g, 2.4, (p) => { p.moveTo(X - 48, Y + 40); p.lineTo(X + 44, Y - 42); });
      cut(g, 2.2, (p) => { p.moveTo(X + 44, Y - 42); p.lineTo(X + 31, Y - 40); p.moveTo(X + 44, Y - 42); p.lineTo(X + 42, Y - 29); });
      cut(g, 1.8, (p) => { for (const d of [0, 7]) { p.moveTo(X - 44 + d, Y + 36 - d); p.lineTo(X - 50 + d, Y + 28 - d); p.moveTo(X - 44 + d, Y + 36 - d); p.lineTo(X - 36 + d, Y + 42 - d); } });
    },
    finish(g) { hair(g, 1, (p) => { for (let r = 30; r < 560; r += 9) { p.moveTo(X + r, Y); p.arc(X, Y, r, 0, TAU); } }); },
  },
  { // Mar: wind
    motif(g) {
      cut(g, 2.6, (p) => { p.moveTo(X - 50, Y - 18); p.bezierCurveTo(X - 20, Y - 26, X + 6, Y - 10, X + 22, Y - 22); curl(p, X + 22, Y - 22, 15, -1); });
      cut(g, 2.6, (p) => { p.moveTo(X - 44, Y + 8); p.bezierCurveTo(X - 10, Y + 2, X + 20, Y + 16, X + 40, Y + 4); curl(p, X + 40, Y + 4, 11, -1); });
      cut(g, 2.2, (p) => { p.moveTo(X - 36, Y + 34); p.bezierCurveTo(X - 16, Y + 28, X + 2, Y + 40, X + 14, Y + 32); curl(p, X + 14, Y + 32, 8, -1); });
    },
    finish(g) {
      hair(g, 1, (p) => {
        for (let k = 0; k < 15; k++) {
          const y0 = 18 + k * 21, ph = k * 0.9;
          p.moveTo(0, y0);
          for (let x = 0; x <= TW; x += 16) p.lineTo(x, y0 + Math.sin(x / 70 + ph) * 5);
        }
      });
    },
  },
  { // Apr: rain
    motif(g) {
      cut(g, 2.4, (p) => {
        for (let k = 0; k < 9; k++) {
          const x = X - 40 + (k % 5) * 20 + (k > 4 ? 10 : 0), y = Y - 50 + (k > 4 ? 26 : 0) + (k % 2) * 8;
          p.moveTo(x, y); p.lineTo(x - 6, y + 17);
        }
      });
      cut(g, 2.2, (p) => { p.ellipse(X, Y + 38, 34, 8, 0, 0, TAU); });
      cut(g, 1.8, (p) => { p.moveTo(X + 17, Y + 38); p.ellipse(X, Y + 38, 17, 4, 0, 0, TAU); });
    },
    finish(g) { hair(g, 1, (p) => { for (let i = 0; i < 90; i++) { const x = rnd(i, 4) * 540, y = rnd(i, 5) * 330; p.moveTo(x, y); p.lineTo(x - 4, y + 13); } }); },
  },
  { // May: blossom
    motif(g) {
      cut(g, 2.4, (p) => { p.moveTo(X - 50, Y + 46); p.bezierCurveTo(X - 26, Y + 30, X - 4, Y + 30, X + 8, Y + 6); });
      cut(g, 2.4, (p) => { for (let k = 0; k < 5; k++) petal(p, X + 8, Y - 4, -Math.PI / 2 + (k / 5) * TAU, 30, 12); });
      cut(g, 2, (p) => { p.moveTo(X + 13, Y - 4); p.arc(X + 8, Y - 4, 5, 0, TAU); });
      cut(g, 2, (p) => { petal(p, X - 30, Y + 34, -2.2, 18, 7); petal(p, X - 30, Y + 34, -1.5, 16, 6); });
    },
    finish(g) { hair(g, 1, (p) => { for (let i = 0; i < 30; i++) petal(p, rnd(i, 6) * 500 + 6, rnd(i, 7) * 300 + 10, rnd(i, 8) * TAU, 9, 4); }); },
  },
  { // Jun: sun
    motif(g) {
      cut(g, 2.6, (p) => { p.moveTo(X + 21, Y); p.arc(X, Y, 21, 0, TAU); });
      cut(g, 2.2, (p) => {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TAU, r0 = 29, r1 = k % 2 ? 40 : 52;
          p.moveTo(X + Math.cos(a) * r0, Y + Math.sin(a) * r0); p.lineTo(X + Math.cos(a) * r1, Y + Math.sin(a) * r1);
        }
      });
    },
    finish(g) { hair(g, 1, (p) => { for (let k = 0; k < 72; k++) { const a = (k / 72) * TAU; p.moveTo(X + Math.cos(a) * 60, Y + Math.sin(a) * 60); p.lineTo(X + Math.cos(a) * 640, Y + Math.sin(a) * 640); } }); },
  },
  { // Jul: fireworks
    motif(g) {
      const burst = (p, x, y, r, n) => {
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU;
          p.moveTo(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3); p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
      };
      cut(g, 2.2, (p) => burst(p, X + 6, Y - 14, 36, 14));
      cut(g, 2, (p) => burst(p, X - 30, Y + 30, 16, 10));
      cut(g, 3, (p) => { for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU, x = X + 6 + Math.cos(a) * 42, y = Y - 14 + Math.sin(a) * 42; p.moveTo(x + 1.4, y); p.arc(x, y, 1.4, 0, TAU); } });
      cut(g, 1.8, (p) => { p.moveTo(X + 22, Y + 52); p.quadraticCurveTo(X + 14, Y + 26, X + 8, Y + 8); });
    },
    finish(g) { hair(g, 1.2, (p) => { for (let i = 0; i < 70; i++) { const x = 8 + rnd(i, 9) * 496, y = 8 + rnd(i, 10) * 307, r = 0.8 + rnd(i, 11) * 1.8; p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); } }); },
  },
  { // Aug: waves
    motif(g) {
      const wave = (p, y, a, len) => { p.moveTo(X - len, y); for (let x = -len; x <= len; x += 3) p.lineTo(X + x, y + Math.sin((x / len) * Math.PI * 2) * a); };
      cut(g, 2.6, (p) => { p.moveTo(X - 50, Y - 4); p.bezierCurveTo(X - 30, Y - 40, X + 18, Y - 52, X + 34, Y - 22); curl(p, X + 34, Y - 22, -13, 1, 1.1); });
      cut(g, 2.4, (p) => wave(p, Y + 14, 6, 50));
      cut(g, 2.2, (p) => wave(p, Y + 32, 5, 46));
      cut(g, 1.8, (p) => wave(p, Y + 48, 4, 40));
    },
    finish(g) { hair(g, 1, (p) => { for (let y0 = 10; y0 < TH; y0 += 13) { p.moveTo(0, y0); for (let x = 0; x <= TW; x += 8) p.lineTo(x, y0 + Math.sin(x / 26 + y0 * 0.3) * 3); } }); },
  },
  { // Sep: leaf
    motif(g) {
      cut(g, 2.4, (p) => leaf(p, X - 34, Y + 40, -0.92, 92, 26, 5));
      cut(g, 2.2, (p) => { p.moveTo(X - 34, Y + 40); p.quadraticCurveTo(X - 44, Y + 48, X - 48, Y + 56); });
    },
    finish(g) { hair(g, 1, (p) => { for (let i = 0; i < 18; i++) leaf(p, rnd(i, 12) * 470 + 20, rnd(i, 13) * 280 + 20, rnd(i, 14) * TAU, 18, 6, 0); }); },
  },
  { // Oct: pumpkin
    motif(g) {
      cut(g, 2.4, (p) => { for (const w of [46, 32, 15]) { p.moveTo(X + w, Y + 12); p.ellipse(X, Y + 12, w, 36, 0, 0, TAU); } });
      cut(g, 2.4, (p) => { p.moveTo(X - 2, Y - 23); p.quadraticCurveTo(X - 2, Y - 36, X + 8, Y - 44); });
      cut(g, 1.8, (p) => { p.moveTo(X + 2, Y - 30); p.bezierCurveTo(X + 22, Y - 46, X + 34, Y - 30, X + 24, Y - 26); p.bezierCurveTo(X + 18, Y - 24, X + 18, Y - 32, X + 24, Y - 33); });
    },
    finish(g) { hair(g, 1, (p) => { for (let x = 8; x < TW; x += 15) { p.moveTo(x, 0); p.quadraticCurveTo(x + Math.sin(x / 40) * 10, TH / 2, x, TH); } }); },
  },
  { // Nov: harvest
    motif(g) {
      const ear = (p, x0, y0, a, len) => {
        const c = Math.cos(a), s = Math.sin(a);
        p.moveTo(x0, y0); p.lineTo(x0 + c * len, y0 + s * len);
        for (let k = 0; k < 6; k++) {
          const t = 0.48 + k * 0.085, bx = x0 + c * len * t, by = y0 + s * len * t;
          for (const d of [-1, 1]) petal(p, bx, by, a + d * 0.5, 13, 4.5);
        }
        p.moveTo(x0 + c * len, y0 + s * len); p.lineTo(x0 + c * (len + 14), y0 + s * (len + 14));
      };
      cut(g, 2, (p) => { ear(p, X - 12, Y + 58, -1.75, 92); ear(p, X - 6, Y + 58, -1.28, 86); });
    },
    finish(g) { hair(g, 1, (p) => { for (let k = -40; k < 60; k++) { const x = k * 14; p.moveTo(x, 0); p.lineTo(x + TH * 0.58, TH); p.moveTo(x + TH * 0.58, 0); p.lineTo(x, TH); } }); },
  },
  { // Dec: stars
    motif(g) {
      cut(g, 2.4, (p) => star(p, X + 2, Y - 6, 40, 8, 0.42));
      cut(g, 1.8, (p) => star(p, X + 2, Y - 6, 18, 8, 0.5));
      cut(g, 2, (p) => { star(p, X - 36, Y + 40, 10, 4, 0.3); star(p, X + 38, Y + 38, 7, 4, 0.3); star(p, X - 40, Y - 42, 6, 4, 0.3); });
    },
    finish(g) { hair(g, 1.3, (p) => { for (let i = 0; i < 110; i++) { const x = 6 + rnd(i, 15) * 500, y = 6 + rnd(i, 16) * 311, r = 0.7 + rnd(i, 17) * 1.6; p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); } }); },
  },
];

/** One month's face: the tint, the finish, the motif, and the name with the year. */
function tile(g, m, year) {
  g.save();
  g.beginPath();
  g.roundRect(2, 2, TW - 4, TH - 4, R);
  g.clip();
  g.globalAlpha = 0.16;
  g.fillStyle = TINT[m];
  g.fillRect(0, 0, TW, TH);
  g.globalAlpha = 1;
  g.lineCap = 'round'; g.lineJoin = 'round';
  OUTFITS[m].finish(g);
  OUTFITS[m].motif(g);
  // The name, set as the rest of the page is (Inter, sentence case), and the year under it in figures that line up.
  g.textAlign = 'right'; g.textBaseline = 'alphabetic';
  g.font = `600 38px ${FONT.sans}`;
  const word = MONTHS[m];
  g.save(); g.translate(1.1, 1.5); g.fillStyle = LIP; g.fillText(word, NAME_X, NAME_Y); g.restore();
  g.fillStyle = INK; g.fillText(word, NAME_X, NAME_Y);
  g.font = `500 18px ${FONT.sans}`;
  if ('fontVariantNumeric' in g) g.fontVariantNumeric = 'tabular-nums';
  g.save(); g.translate(0.8, 1.1); g.fillStyle = LIP; g.fillText(String(year), NAME_X, NAME_Y + 23); g.restore();
  g.fillStyle = INK; g.fillText(String(year), NAME_X, NAME_Y + 23);
  g.restore();
}

function paint(W, year) {
  const g = W.g;
  g.clearRect(0, 0, W.canvas.width, W.canvas.height);
  for (let m = 0; m < 12; m++) {
    g.save();
    g.translate((m % COLS) * TW, Math.floor(m / COLS) * TH);
    tile(g, m, year);
    g.restore();
  }
  W.year = year;
  W.tex.needsUpdate = true;
}

function make(S) {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TW; canvas.height = ROWS * TH;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
  // A sheet the size of the face, a hair in front of it. Which tile each shows: card i is month i % 12.
  const geo = new THREE.PlaneGeometry(CARD.w, CARD.h);
  geo.translate(0, 0, CARD.thick / 2 + 0.0004);
  const tiles = new Float32Array(S.N);
  for (let i = 0; i < S.N; i++) tiles[i] = i % 12;
  geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles, 1));
  // Metal like the face under it: the ink is dark metal, the lips bright, the tint a tinted one.
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, depthWrite: false, metalness: 1, roughness: 0.5, envMapIntensity: 0.85,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vMapUv = vec2((mod(aTile, ${COLS}.0) + uv.x) / ${COLS}.0, 1.0 - (floor(aTile / ${COLS}.0 + 0.01) + 1.0 - uv.y) / ${ROWS}.0);`);
  };
  mat.customProgramCacheKey = () => 'slashed-monthwear-1';
  const mesh = new THREE.InstancedMesh(geo, mat, 1);
  // The cards' own instances: where each card is, and how lit, is where and how lit its outfit is.
  mesh.instanceMatrix = S.cards.instanceMatrix;
  mesh.instanceColor = S.cards.instanceColor;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.visible = false;
  S.world.add(mesh);
  return { canvas, g, tex, mesh, year: null, fonts: false };
}

/** Dress the first `count` cards as months of `year`. */
export function wear(S, { year = new Date().getFullYear(), count = 12 } = {}) {
  const W = S.monthwear || (S.monthwear = make(S));
  if (W.year !== year) paint(W, year);
  // The names are drawn in the page's own face: once it has come in, they are drawn again in it (only the once).
  if (!W.fonts) {
    W.fonts = true;
    fontsReady().then(() => { if (W.year != null) paint(W, W.year); });
  }
  W.mesh.count = Math.min(count, S.N);
  W.mesh.visible = W.mesh.count > 0;
  W.mesh.receiveShadow = S.cards.receiveShadow;                 // shaded as the cards it is on are (wear after setting theirs)
}

export function unwear(S) {
  if (S.monthwear) S.monthwear.mesh.visible = false;
}
