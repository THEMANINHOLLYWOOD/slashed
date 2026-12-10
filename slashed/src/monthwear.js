// Wrapped — every month's card in its own outfit.
//
// Where a row of cards is the twelve months of the calendar year (the vendors' wall, shots.js `months`; the current of
// months in Volume, `stream`), each card wears its month, so the set reads January to December at a glance and no two
// cards look alike. The face stays clean: over the brand's own silver (the baked maps stay as they are) each month gets
//   · its name, short and big, cut into the top-left corner over the chip ("Mar");
//   · one sticker on the right of the face, die-cut vinyl with a white edge, glossy, the season's own thing:
//
//     Jan  snowflake      Feb  heart          Mar  shamrock       Apr  umbrella in the rain
//     May  daisy          Jun  sun in shades  Jul  rocket          Aug  watermelon
//     Sep  apple          Oct  jack-o'-lantern Nov acorn          Dec  tree with its star
//
// (The vendors' wall dresses some of them in the party's hats as well: shots.js `months`, DRESS.)
//
// How: one overlay, drawn once per year. A sheet the size of the card's face lies a hair in front of the face of every
// card that is a month (card i is month i % 12): one instanced mesh that shares the cards' own instance matrices and
// colours (scene.js `cards`), so it goes wherever its card goes, lifts, dims and lights with it, with nothing to do per
// frame. Which month a sheet shows comes from an atlas of twelve tiles (4 × 3), painted once on a canvas, picked per
// instance in the shader; a second atlas says what each pixel is made of (the name is cut metal, a sticker is vinyl).
// One draw call, no shadow pass (it casts none), nothing allocated per frame.
//
//   wear(S, { year, count })   show it on the first `count` cards
//   unwear(S)                  take it off (the next shot's cards are not months)

import * as THREE from 'three';
import { CARD } from './kit.js';
import { MONTHS } from './data.js';
import { FONT, fontsReady } from './util.js';

const COLS = 4, ROWS = 3;
const TW = 640, TH = Math.round(TW / CARD.w);                 // one card face, 640 × 404
const R = Math.round((CARD.radius / CARD.h) * TH);            // its corner

// Ink in the cut, and the lip of the cut that catches the lamp (the light comes from above and to the left).
const INK = 'rgba(20, 22, 27, 0.92)';
const LIP = 'rgba(250, 252, 255, 0.7)';

// What the face is made of, per pixel (the second atlas): green is roughness, blue is metalness (three.js reads them
// so). The cut name is metal like the face; a sticker is glossy vinyl, not metal at all.
const METAL = 'rgb(0, 128, 255)';
const VINYL = 'rgb(0, 120, 0)';

// The name: top left, over the chip (which sits at about x 83–166, y 150–210 of the face). The sticker: the right of
// the face, clear of the VISA mark under it (about x 485–610, y 312–372).
const NAME = { x: 36, y: 122, size: 120 };
const STICK = { x: 462, y: 158, d: 232 };                    // its middle and its size, in tile pixels
const BOX = 260;                                             // a sticker is drawn in a box this big, its art within 100 of the middle
const EDGE = 11;                                             // the white edge round the art

const TAU = Math.PI * 2;
const rnd = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------------------------------------------------------------- the stickers
// Each draws its art about (0, 0), within 100 of it, in flat colour with a little shading; the edge and the gloss are
// added after (sticker). Colours are the sticker's own, not the brand's: they are the one loud thing on a quiet card.

function heartPath(g, x, y, s) {
  g.moveTo(x, y + 13 * s);
  for (let k = 0; k <= 64; k++) {
    const t = (k / 64) * TAU;
    const hx = 16 * Math.sin(t) ** 3, hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    g.lineTo(x + hx * s, y - hy * s);
  }
  g.closePath();
}
function starPath(g, x, y, r, points, inner, turn = -Math.PI / 2) {
  for (let k = 0; k <= points * 2; k++) {
    const a = turn + (k / (points * 2)) * TAU, rr = k % 2 ? r * inner : r;
    k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}
const fill = (g, c, path) => { g.fillStyle = c; g.beginPath(); path(g); g.fill(); };
const stroke = (g, c, w, path) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); path(g); g.stroke(); };
const shine = (g, x, y, rx, ry, a = 0.45) => fill(g, `rgba(255,255,255,${a})`, (p) => p.ellipse(x, y, rx, ry, -0.6, 0, TAU));

const STICKERS = [
  function snowflake(g) {                                    // Jan
    const arms = (p, r) => {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU - Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
        p.moveTo(0, 0); p.lineTo(c * r, s * r);
        for (const [at, len] of [[0.5, 0.32], [0.78, 0.22]]) {
          const bx = c * r * at, by = s * r * at;
          for (const d of [-1, 1]) { const b = a + d * 0.95; p.moveTo(bx, by); p.lineTo(bx + Math.cos(b) * r * len, by + Math.sin(b) * r * len); }
        }
      }
    };
    stroke(g, '#1f6fe0', 17, (p) => arms(p, 90));
    stroke(g, '#7cc0ff', 5, (p) => arms(p, 86));
    fill(g, '#1f6fe0', (p) => starPath(p, 0, 0, 26, 6, 0.6));
    fill(g, '#d9efff', (p) => starPath(p, 0, 0, 13, 6, 0.6));
  },
  function heart(g) {                                        // Feb
    fill(g, '#e8204f', (p) => heartPath(p, 0, 4, 5.6));
    fill(g, '#ff4f74', (p) => heartPath(p, -6, -2, 4.6));
    shine(g, -42, -40, 20, 11, 0.55);
  },
  function shamrock(g) {                                     // Mar
    stroke(g, '#1f8a43', 13, (p) => { p.moveTo(0, 8); p.quadraticCurveTo(10, 60, 34, 92); });
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + (k - 1) * 2.15;
      g.save(); g.rotate(a + Math.PI / 2); g.translate(0, -44);
      fill(g, '#2bb558', (p) => heartPath(p, 0, 6, 3.05));
      stroke(g, '#1f8a43', 4, (p) => { p.moveTo(0, 38); p.lineTo(0, -6); });
      g.restore();
    }
    shine(g, -34, -62, 12, 7, 0.5);
  },
  function umbrella(g) {                                     // Apr
    const top = -18, r = 84;
    const canopy = (p) => {
      p.moveTo(-r, top); p.arc(0, top, r, Math.PI, 0);
      for (let k = 3; k >= 0; k--) { const x0 = -r + (k + 0.5) * (2 * r / 4); p.arc(x0, top, r / 4, 0, Math.PI, true); }
      p.closePath();
    };
    fill(g, '#ffc61a', canopy);
    g.save(); g.beginPath(); canopy(g); g.clip();
    for (let k = 0; k < 4; k += 2) fill(g, '#ff8f1a', (p) => { p.moveTo(0, top - r); p.lineTo(-r + k * (2 * r / 4), top + 2); p.lineTo(-r + (k + 1) * (2 * r / 4), top + 2); p.closePath(); });
    g.restore();
    stroke(g, '#3a3d45', 9, (p) => { p.moveTo(0, top - r - 8); p.lineTo(0, top - r + 4); p.moveTo(0, top); p.lineTo(0, 64); p.arc(-15, 64, 15, 0, Math.PI); });
    for (const [x, y] of [[-70, 52], [62, 44], [40, 86]]) fill(g, '#3d8bff', (p) => { p.moveTo(x, y - 18); p.quadraticCurveTo(x + 11, y, x, y + 7); p.quadraticCurveTo(x - 11, y, x, y - 18); });
    shine(g, -40, -74, 18, 8, 0.5);
  },
  function daisy(g) {                                        // May
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      fill(g, k % 2 ? '#ff7eb6' : '#ff9ccb', (p) => p.ellipse(Math.cos(a) * 52, Math.sin(a) * 52, 40, 21, a, 0, TAU));
    }
    fill(g, '#ffcf2e', (p) => p.arc(0, 0, 34, 0, TAU));
    fill(g, '#f2a900', (p) => { for (let k = 0; k < 9; k++) { const a = k * 2.4, d = 7 + (k % 3) * 7; p.moveTo(Math.cos(a) * d + 3.5, Math.sin(a) * d); p.arc(Math.cos(a) * d, Math.sin(a) * d, 3.5, 0, TAU); } });
    shine(g, -12, -14, 10, 6, 0.55);
  },
  function sun(g) {                                          // Jun
    fill(g, '#ff9a1a', (p) => starPath(p, 0, 0, 98, 12, 0.72, 0));
    fill(g, '#ffd21f', (p) => p.arc(0, 0, 62, 0, TAU));
    // …in shades.
    fill(g, '#16181d', (p) => { p.roundRect(-50, -18, 42, 30, [6, 6, 16, 16]); p.roundRect(8, -18, 42, 30, [6, 6, 16, 16]); p.rect(-10, -16, 20, 6); });
    shine(g, -36, -10, 8, 4, 0.7); shine(g, 22, -10, 8, 4, 0.7);
    stroke(g, '#8a4b00', 6, (p) => { p.moveTo(-20, 32); p.quadraticCurveTo(0, 46, 20, 32); });
  },
  function firework(g) {                                     // Jul: a rocket going up, and the stars it threw
    for (const [x, y, r, c] of [[-62, -58, 20, '#ffb300'], [-10, -86, 15, '#1f5eff'], [70, 2, 12, '#ff1f4b']]) fill(g, c, (p) => starPath(p, x, y, r, 5, 0.45));
    g.save(); g.rotate(0.62);
    fill(g, '#ffb300', (p) => { p.moveTo(-15, 56); p.quadraticCurveTo(0, 112, 15, 56); p.closePath(); });
    fill(g, '#ff6a00', (p) => { p.moveTo(-8, 56); p.quadraticCurveTo(0, 88, 8, 56); p.closePath(); });
    fill(g, '#1f5eff', (p) => { p.moveTo(-24, 58); p.lineTo(-38, 72); p.lineTo(-24, 30); p.closePath(); p.moveTo(24, 58); p.lineTo(38, 72); p.lineTo(24, 30); p.closePath(); });
    fill(g, '#ff1f4b', (p) => p.roundRect(-24, -40, 48, 100, 8));
    fill(g, '#ffffff', (p) => { p.rect(-24, -8, 48, 12); p.rect(-24, 22, 48, 12); });
    fill(g, '#1f5eff', (p) => { p.moveTo(-24, -40); p.quadraticCurveTo(-22, -78, 0, -96); p.quadraticCurveTo(22, -78, 24, -40); p.closePath(); });
    shine(g, -12, -30, 5, 16, 0.5);
    g.restore();
  },
  function watermelon(g) {                                   // Aug
    g.rotate(-0.32);
    const slice = (p, r) => { p.moveTo(-r, -26); p.arc(0, -26, r, Math.PI, 0, true); p.closePath(); };
    fill(g, '#2a9d4b', (p) => slice(p, 96));
    fill(g, '#c9f29b', (p) => slice(p, 84));
    fill(g, '#ff4d5f', (p) => slice(p, 76));
    for (let k = 0; k < 7; k++) {
      const a = 0.35 + k * 0.4, d = k % 2 ? 50 : 34, x = Math.cos(a) * d, y = -26 + Math.sin(a) * d;
      fill(g, '#2a1a1a', (p) => p.ellipse(x, y, 4.5, 8, a + 1.4, 0, TAU));
    }
    shine(g, -42, -8, 16, 6, 0.4);
  },
  function apple(g) {                                        // Sep
    const body = (p) => {
      p.moveTo(0, -48);
      p.bezierCurveTo(30, -74, 92, -56, 86, 4);
      p.bezierCurveTo(82, 64, 36, 98, 0, 80);
      p.bezierCurveTo(-36, 98, -82, 64, -86, 4);
      p.bezierCurveTo(-92, -56, -30, -74, 0, -48);
    };
    fill(g, '#e3262b', body);
    stroke(g, '#5b3417', 10, (p) => { p.moveTo(0, -46); p.quadraticCurveTo(4, -76, 16, -90); });
    fill(g, '#36b24a', (p) => { p.moveTo(10, -66); p.quadraticCurveTo(40, -104, 74, -82); p.quadraticCurveTo(46, -54, 10, -66); });
    shine(g, -44, -22, 16, 26, 0.45);
  },
  function pumpkin(g) {                                      // Oct
    stroke(g, '#4f6b22', 14, (p) => { p.moveTo(0, -56); p.quadraticCurveTo(4, -80, 18, -92); });
    fill(g, '#e86a00', (p) => { p.ellipse(-44, 8, 50, 66, 0, 0, TAU); p.moveTo(94, 8); p.ellipse(44, 8, 50, 66, 0, 0, TAU); });
    fill(g, '#ff8a1c', (p) => p.ellipse(0, 6, 54, 72, 0, 0, TAU));
    // The face, cut: two eyes, a nose and a grin.
    fill(g, '#3b1700', (p) => {
      p.moveTo(-44, -6); p.lineTo(-18, -6); p.lineTo(-31, -30); p.closePath();
      p.moveTo(18, -6); p.lineTo(44, -6); p.lineTo(31, -30); p.closePath();
      p.moveTo(-7, 12); p.lineTo(7, 12); p.lineTo(0, 2); p.closePath();
      p.moveTo(-52, 24); p.quadraticCurveTo(0, 66, 52, 24); p.lineTo(36, 30); p.lineTo(26, 22); p.lineTo(14, 34); p.lineTo(0, 26); p.lineTo(-14, 34); p.lineTo(-26, 22); p.lineTo(-36, 30); p.closePath();
    });
    shine(g, -22, -44, 14, 7, 0.45);
  },
  function acorn(g) {                                        // Nov
    fill(g, '#c98a46', (p) => { p.moveTo(-58, -6); p.bezierCurveTo(-60, 60, -16, 92, 0, 98); p.bezierCurveTo(16, 92, 60, 60, 58, -6); p.closePath(); });
    fill(g, '#e0a86a', (p) => p.ellipse(-24, 34, 12, 30, -0.2, 0, TAU));
    const cap = (p) => { p.moveTo(-74, 0); p.bezierCurveTo(-76, -60, 76, -60, 74, 0); p.quadraticCurveTo(0, 18, -74, 0); };
    fill(g, '#6e4220', cap);
    g.save(); g.beginPath(); cap(g); g.clip();
    stroke(g, '#4c2c12', 4, (p) => { for (let k = -8; k <= 8; k++) { p.moveTo(k * 18 - 40, -60); p.lineTo(k * 18 + 40, 20); p.moveTo(k * 18 + 40, -60); p.lineTo(k * 18 - 40, 20); } });
    g.restore();
    stroke(g, '#4c2c12', 11, (p) => { p.moveTo(0, -42); p.quadraticCurveTo(2, -66, 14, -76); });
  },
  function tree(g) {                                         // Dec
    fill(g, '#7a4a22', (p) => p.rect(-12, 66, 24, 26));
    const tier = (p, y, w, h) => { p.moveTo(0, y - h); p.lineTo(w, y); p.quadraticCurveTo(0, y + 12, -w, y); p.closePath(); };
    fill(g, '#16924a', (p) => { tier(p, 70, 74, 62); tier(p, 30, 60, 56); tier(p, -6, 46, 52); });
    fill(g, '#1fb55d', (p) => { tier(p, 64, 40, 50); tier(p, 24, 32, 44); tier(p, -12, 24, 40); });
    for (const [x, y, c] of [[-38, 56, '#ff2e4d'], [30, 46, '#ffd23f'], [-14, 16, '#2f6bff'], [22, 4, '#ff2e4d'], [-4, -28, '#ffd23f']]) fill(g, c, (p) => p.arc(x, y, 7.5, 0, TAU));
    fill(g, '#ffd23f', (p) => starPath(p, 0, -60, 24, 5, 0.45));
    shine(g, -4, -66, 5, 3, 0.7);
  },
];

/**
 * A sticker: the art, a white edge round it (cut close round the shape, as a die cut is), a soft shadow under it and
 * a gloss across it. Drawn on its own canvas; `mask` is the whole sticker's shape, for the other atlas.
 */
function sticker(m) {
  const art = document.createElement('canvas'), cut = document.createElement('canvas');
  art.width = art.height = cut.width = cut.height = BOX;
  const a = art.getContext('2d'), c = cut.getContext('2d');
  a.lineCap = 'round'; a.lineJoin = 'round';
  a.translate(BOX / 2, BOX / 2); a.scale(1.05, 1.05);
  STICKERS[m](a);
  // The edge: the art's shape grown by EDGE all round (the shape drawn again and again round a circle), in white.
  for (let k = 0; k < 32; k++) { const t = (k / 32) * TAU; c.drawImage(art, Math.cos(t) * EDGE, Math.sin(t) * EDGE); }
  c.drawImage(art, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, BOX, BOX);
  const mask = document.createElement('canvas');
  mask.width = mask.height = BOX;
  mask.getContext('2d').drawImage(cut, 0, 0);
  // The art on its white, and a sheen over the whole sticker, brightest at its top left (where the lamp is).
  c.globalCompositeOperation = 'source-over';
  c.drawImage(art, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  const gl = c.createLinearGradient(0, 0, BOX * 0.7, BOX * 0.7);
  gl.addColorStop(0, 'rgba(255,255,255,0.32)'); gl.addColorStop(0.45, 'rgba(255,255,255,0.06)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  c.fillStyle = gl; c.fillRect(0, 0, BOX, BOX);
  // A hair of grey at the white edge, so it reads as an edge on bright silver.
  c.globalCompositeOperation = 'destination-over';
  c.fillStyle = 'rgba(60, 64, 72, 0.5)';
  for (let k = 0; k < 16; k++) { const t = (k / 16) * TAU; c.drawImage(mask, Math.cos(t) * 1.4, Math.sin(t) * 1.4); }
  return { img: cut, mask };
}

/** One month's face: the name cut in, the sticker on. `mr`: the same tile in the atlas of what it is made of. */
function tile(g, mr, m) {
  g.save();
  g.beginPath(); g.roundRect(2, 2, TW - 4, TH - 4, R); g.clip();
  // The name, set as the rest of the page is (Inter), cut into the metal: the lip first, then the ink over it.
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `700 ${NAME.size}px ${FONT.sans}`;
  if ('letterSpacing' in g) g.letterSpacing = '-2px';
  const word = MONTHS[m];
  g.fillStyle = LIP; g.fillText(word, NAME.x + 1.6, NAME.y + 2.2);
  g.fillStyle = INK; g.fillText(word, NAME.x, NAME.y);
  // The sticker, a little askew, each its own way.
  const st = sticker(m), turn = (rnd(m, 4) - 0.5) * 0.3, k = STICK.d / BOX;
  g.save();
  g.translate(STICK.x, STICK.y); g.rotate(turn); g.scale(k, k); g.translate(-BOX / 2, -BOX / 2);
  g.shadowColor = 'rgba(0, 0, 0, 0.38)'; g.shadowBlur = 14; g.shadowOffsetX = 3; g.shadowOffsetY = 7;
  g.drawImage(st.mask, 0, 0);
  g.shadowColor = 'transparent';
  g.drawImage(st.img, 0, 0);
  g.restore();
  g.restore();
  // What it is made of: metal everywhere, vinyl where the sticker is.
  mr.save();
  mr.fillStyle = METAL; mr.fillRect(0, 0, TW, TH);
  const tint = document.createElement('canvas');
  tint.width = tint.height = BOX;
  const t = tint.getContext('2d');
  t.drawImage(st.mask, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = VINYL; t.fillRect(0, 0, BOX, BOX);
  mr.translate(STICK.x, STICK.y); mr.rotate(turn); mr.scale(k, k); mr.translate(-BOX / 2, -BOX / 2);
  mr.drawImage(tint, 0, 0);
  mr.restore();
}

function paint(W, year) {
  const g = W.g, mr = W.mr;
  g.clearRect(0, 0, W.canvas.width, W.canvas.height);
  for (let m = 0; m < 12; m++) {
    const x = (m % COLS) * TW, y = Math.floor(m / COLS) * TH;
    g.save(); g.translate(x, y);
    mr.save(); mr.translate(x, y);
    tile(g, mr, m);
    g.restore(); mr.restore();
  }
  W.year = year;
  W.tex.needsUpdate = true;
  W.mrTex.needsUpdate = true;
}

function make(S) {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TW; canvas.height = ROWS * TH;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
  const mrCanvas = document.createElement('canvas');
  mrCanvas.width = canvas.width; mrCanvas.height = canvas.height;
  const mr = mrCanvas.getContext('2d');
  const mrTex = new THREE.CanvasTexture(mrCanvas);
  mrTex.colorSpace = THREE.NoColorSpace;
  // A sheet the size of the face, a hair in front of it. Which tile each shows: card i is month i % 12.
  const geo = new THREE.PlaneGeometry(CARD.w, CARD.h);
  geo.translate(0, 0, CARD.thick / 2 + 0.0004);
  const tiles = new Float32Array(S.N);
  for (let i = 0; i < S.N; i++) tiles[i] = i % 12;
  geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles, 1));
  // The name is metal like the face under it (dark metal in the cut, bright at the lip); the sticker is vinyl.
  const mat = new THREE.MeshStandardMaterial({
    map: tex, roughnessMap: mrTex, metalnessMap: mrTex, transparent: true, depthWrite: false, metalness: 1, roughness: 1, envMapIntensity: 0.9,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  // (Every map of the sheet reads its tile through the same uv: the one line below sets them all, as three.js
  // gives each map its own varying only when its transform differs, and these share the default.)
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vec2 tileUv = vec2((mod(aTile, ${COLS}.0) + uv.x) / ${COLS}.0, 1.0 - (floor(aTile / ${COLS}.0 + 0.01) + 1.0 - uv.y) / ${ROWS}.0);
  vMapUv = tileUv;
  #ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = tileUv;
  #endif
  #ifdef USE_METALNESSMAP
  vMetalnessMapUv = tileUv;
  #endif`);
  };
  mat.customProgramCacheKey = () => 'slashed-monthwear-2';
  const mesh = new THREE.InstancedMesh(geo, mat, 1);
  // The cards' own instances: where each card is, and how lit, is where and how lit its outfit is.
  mesh.instanceMatrix = S.cards.instanceMatrix;
  mesh.instanceColor = S.cards.instanceColor;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.visible = false;
  S.world.add(mesh);
  return { canvas, g, tex, mr, mrTex, mesh, year: null, fonts: false };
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
