// Wrapped — the six types as collector cards.
//
// Each type has a card of its own, made for it the way a rare trading card is: a black metal face, a picture laid
// in as a mosaic of foil tiles (the globe in hexagons for the Globetrotter, the moon over a skyline in triangles
// for the Night Shift…), the type's name printed over it, and on the back how the year measured up against it.
//
// The shine is the real thing, not a sheen painted on: every tile is its own facet, tilted a little its own way
// (the normal map), and coated with a film of its own thickness (three.js iridescence: thin-film interference), so
// as the card turns each tile catches the room's strip lights at its own moment and in its own colour, and colour
// runs across the picture in bands. The black around the picture is etched with fine lines that catch the light,
// with no film: on metal this dark the film would turn the whole card one colour. The print (names, figures) is
// ink, not metal: it reads from any angle. A clear coat over all of it gives a soft glare.
//
// The pictures are drawn here in code (no artwork files), on the card's own layout: the stage's card geometry maps
// its front to the top half of a map and its back, mirrored, to the bottom half (kit.js cardGeometry). The cards are
// shown standing on end, so each face is drawn upright for that.
//
//   typeCardMats(S, { id, own, year, score, line })  →  [face, edge] materials for the stage's card mesh
//
// One material per type, kept for good and redrawn in place when what it says changes (a material let go can take
// its program with it). Removable: cases.js asks for these only for items that carry `holo`.

import * as THREE from 'three';
import { TYPES, TYPE_IDS } from './data.js';
import { FONT } from './util.js';

const PW = 646, PH = 1024;          // a face, upright, in pixels at full size (the card's short side across)
const TAG = { globetrotter: 'Cross-border', admachine: 'Ad spend', saas: 'Software', nightshift: 'After 10pm', rocket: 'Growth', operator: 'Automation' };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hash = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7 + 7.7) * 43758.5453; return x - Math.floor(x); };
const segD = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return [Math.hypot(x - ax - dx * t, y - ay - dy * t), t];
};
const STARS = [[0.6, 0.66, 0.045], [0.74, 0.22, 0.032], [0.36, 0.8, 0.028], [-0.62, 0.7, 0.04], [0.8, -0.18, 0.03], [-0.76, 0.18, 0.03], [-0.3, 0.86, 0.024]];
const star = (x, y) => STARS.some(([sx, sy, r]) => Math.hypot(x - sx, y - sy) < r);

/**
 * The pictures. Each is a tile shape, a tile size (pixels) and a field: for a point of the picture (x right, y up,
 * the shorter side of the window from -1 to 1) and that tile's own random number, how bright its tile is (0 dark
 * graphite … 1 the brightest silver), or -1 for the ground behind the picture.
 */
const ART = {
  // A globe, turned a little, its lines of latitude and longitude laid in bright, and a ring round it in orbit.
  globetrotter: { tile: 'hex', size: 12.5, field(x, y) {
    const r = 0.6, dx = x + 0.02, dy = y - 0.04, d2 = dx * dx + dy * dy;
    const a = -0.38, ca = Math.cos(a), sa = Math.sin(a);
    const u = (dx * ca + dy * sa) / 0.95, w = (-dx * sa + dy * ca) / 0.27;
    const ring = Math.abs(Math.hypot(u, w) - 1) < 0.075;
    if (d2 < r * r) {
      if (ring && w < 0) return 1;                          // the near half of the ring passes in front
      const z = Math.sqrt(r * r - d2), rot = 0.55;
      const X = dx * Math.cos(rot) + z * Math.sin(rot), Z = -dx * Math.sin(rot) + z * Math.cos(rot);
      const lat = Math.asin(clamp(dy / r, -1, 1)), lon = Math.atan2(X, Z);
      const lit = clamp((-dx * 0.55 + dy * 0.55 + z * 0.63) / r);
      if (Math.abs(Math.sin(lat * 4)) < 0.15 || Math.abs(Math.sin(lon * 3)) < 0.11) return 0.72 + 0.28 * lit;
      return 0.16 + 0.42 * lit;
    }
    if (ring) return 0.88;
    return star(x, y) ? 1 : -1;
  } },
  // A target: rings of tiles, bright and dark by turns, round a bright middle.
  admachine: { tile: 'square', size: 13, field(x, y) {
    const d = Math.hypot(x, y - 0.02);
    if (d < 0.1) return 1;
    if (d < 0.76) { const i = Math.floor((d - 0.1) / 0.11); return i % 2 ? 0.2 : 0.95 - i * 0.07; }
    // Pulses going out from it to one side, as a signal does.
    const ang = Math.atan2(y - 0.02, x);
    if (d < 1.05 && Math.abs(ang) < 0.42 && ((d - 0.8) % 0.11 + 0.11) % 0.11 < 0.035) return 0.62;
    return star(x, y) ? 1 : -1;
  } },
  // A shelf of apps: nine rounded squares, each its own brightness, each with a mark of its own inside.
  saas: { tile: 'square', size: 11, field(x, y) {
    const S = 0.37, G = 0.1, L = [0.55, 0.85, 0.42, 0.72, 1, 0.6, 0.36, 0.78, 0.5];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = i * (S + G), cy = j * (S + G) + 0.02, rr = 0.08;
        const qx = Math.abs(x - cx) - (S / 2 - rr), qy = Math.abs(y - cy) - (S / 2 - rr);
        const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
        if (d < 0) {
          const v = L[(j + 1) * 3 + i + 1];
          const k = (i + 2) * 3 + j;                        // a different glyph in each
          const inner = k % 3 === 0 ? Math.hypot(x - cx, y - cy) < 0.08
            : k % 3 === 1 ? Math.abs(x - cx) < 0.035 || Math.abs(y - cy) < 0.035
              : Math.abs(x - cx + (y - cy)) < 0.05 && Math.abs(x - cx) < 0.1;
          return inner && d < -0.06 ? (v > 0.6 ? 0.2 : 1) : v;
        }
      }
    }
    return -1;
  } },
  // The moon over a city at night: a crescent, a few stars, and a skyline along the bottom with its windows lit.
  nightshift: { tile: 'tri', size: 19, field(x, y, h) {
    const A = Math.hypot(x + 0.1, y - 0.14) < 0.55, B = Math.hypot(x - 0.17, y - 0.31) < 0.47;
    if (A && !B) return 0.6 + 0.4 * clamp(0.5 - (x + 0.1) * 0.9 + (y - 0.14) * 0.3);
    if (star(x, y)) return 1;
    if (y < -0.5) {
      const b = Math.floor((x + 1.3) / 0.17), top = -0.92 + 0.14 + 0.34 * hash(b, 3);
      if (y < top) return h > 0.72 ? 0.95 : 0.14;
    }
    return -1;
  } },
  // Up and to the right: a trail that brightens as it climbs, an arrowhead, and the rush of air either side.
  rocket: { tile: 'diamond', size: 15, field(x, y) {
    const [d, t] = segD(x, y, -0.7, -0.7, 0.5, 0.5);
    if (d < 0.08) return 0.3 + 0.7 * t;
    if (segD(x, y, 0.6, 0.6, 0.18, 0.6)[0] < 0.075 || segD(x, y, 0.6, 0.6, 0.6, 0.18)[0] < 0.075) return 1;
    for (const k of [-1, 1]) {
      const o = 0.24 * k, [dd, tt] = segD(x, y, -0.55 + o, -0.55 - o, 0.2 + o, 0.2 - o);
      if (dd < 0.03 && (tt * 5) % 1 < 0.62) return 0.5 + 0.3 * tt;
    }
    return star(x, y) ? 1 : -1;
  } },
  // A nut, its six faces lit by turns from the top left, with the hole through it, in rings of the same shape.
  operator: { tile: 'hex', size: 13, field(x, y) {
    const px = x, py = y - 0.02, R = 0.62;
    let best = -1e9, face = 0;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6, v = px * Math.cos(a) + py * Math.sin(a);
      if (v > best) { best = v; face = k; }
    }
    const ap = R * Math.cos(Math.PI / 6), d = best - ap, hole = Math.hypot(px, py);
    if (d < 0 && hole > 0.24) {
      const a = (face * Math.PI) / 3 + Math.PI / 6;
      return 0.3 + 0.65 * clamp(-Math.cos(a) * 0.6 + Math.sin(a) * 0.8);
    }
    if (hole <= 0.24) return hole > 0.19 ? 0.95 : -1;
    if (Math.abs(d - 0.16) < 0.028 || Math.abs(d - 0.3) < 0.022) return 0.55;
    return star(x, y) ? 1 : -1;
  } },
};

/** The four maps one card is drawn into, each with a pen that turns a description of a surface into its colours. */
function layers(q) {
  const make = (s, kind) => {
    const c = document.createElement('canvas');
    c.width = Math.round(PH * s); c.height = Math.round(2 * PW * s);
    return { c, g: c.getContext('2d'), s, kind };
  };
  return [make(q, 'col'), make(q / 2, 'orm'), make(q / 2, 'foil'), make(q / 2, 'nrm')];
}

/** What a surface is: its colour, how rough and how metal, how much film and how thick, and how its facet leans. */
const SURF = { col: '#0f1012', rough: 0.4, metal: 0.9, irid: 0, thick: 0.5, nx: 0, ny: 0 };
function penFor(L, m) {
  switch (L.kind) {
    case 'col': return m.col;
    case 'orm': return `rgb(255,${Math.round(clamp(m.rough) * 255)},${Math.round(clamp(m.metal) * 255)})`;
    case 'foil': return `rgb(${Math.round(clamp(m.irid) * 255)},${Math.round(clamp(m.thick) * 255)},0)`;
    default: {
      const nz = Math.sqrt(Math.max(0, 1 - m.nx * m.nx - m.ny * m.ny));
      return `rgb(${Math.round((0.5 + m.nx / 2) * 255)},${Math.round((0.5 + m.ny / 2) * 255)},${Math.round((0.5 + nz / 2) * 255)})`;
    }
  }
}

/** Draw into every map at once, upright on the face (front, or the back as it is seen once turned over). */
function each(Ls, back, fn) {
  for (const L of Ls) {
    const s = L.s, W = L.c.width, H = L.c.height;
    if (back) L.g.setTransform(0, -s, s, 0, 0, H); else L.g.setTransform(0, s, -s, 0, W, 0);
    fn(L, (m) => penFor(L, { ...SURF, ...m }));
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** The tiles of a picture in window `R`, each polygon given to `put` with where it is and its own random numbers. */
function tiles(R, shape, size, put) {
  const out = [];
  let n = 0;
  if (shape === 'square') {
    for (let y = R.y; y < R.y + R.h; y += size) for (let x = R.x; x < R.x + R.w; x += size) {
      out.push([[x, y], [x + size, y], [x + size, y + size], [x, y + size]]);
    }
  } else if (shape === 'diamond') {
    const s = size / 2;
    for (let j = 0, y = R.y - s; y < R.y + R.h + s; y += s, j++) for (let x = R.x - s + (j % 2) * s; x < R.x + R.w + s; x += size) {
      out.push([[x, y - s], [x + s, y], [x, y + s], [x - s, y]]);
    }
  } else if (shape === 'hex') {
    const r = size, w = Math.sqrt(3) * r;
    for (let j = 0, y = R.y; y < R.y + R.h + r; y += 1.5 * r, j++) for (let x = R.x + (j % 2) * (w / 2); x < R.x + R.w + w; x += w) {
      out.push(Array.from({ length: 6 }, (_, k) => [x + r * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), y + r * Math.sin(Math.PI / 6 + (k * Math.PI) / 3)]));
    }
  } else {
    const h = (size * Math.sqrt(3)) / 2;
    for (let j = 0, y = R.y; y < R.y + R.h; y += h, j++) for (let i = 0, x = R.x - size; x < R.x + R.w + size; x += size / 2, i++) {
      const up = (i + j) % 2 === 0;
      out.push(up ? [[x, y + h], [x + size / 2, y], [x + size, y + h]] : [[x, y], [x + size, y], [x + size / 2, y + h]]);
    }
  }
  for (const poly of out) {
    const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length, cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
    put(poly, cx, cy, n++);
  }
}

/** A picture laid in as a mosaic, in the window `R` (rounded, with a hairline of polished silver round it). */
function mosaic(Ls, back, R, art, seed, unit = Math.min(R.w, R.h) / 2) {
  const mx = R.x + R.w / 2, my = R.y + R.h / 2;
  const cells = [];
  tiles(R, art.tile, art.size, (poly, cx, cy, i) => {
    const x = (cx - mx) / unit, y = (my - cy) / unit, h = hash(i, seed);
    let v = art.field(x, y, h);
    const ground = v < 0;
    if (ground) {
      // Behind the picture: dark tiles with a slow burst of rays out of its middle, as foil art has.
      const d = Math.hypot(x, y), ray = Math.max(0, Math.cos(Math.atan2(y, x) * 14 + d * 1.5));
      v = 0.05 + 0.12 * Math.exp(-d * d * 0.9) + 0.07 * ray * ray;
    }
    v = clamp(v + (h - 0.5) * (ground ? 0.04 : 0.09));
    const h2 = hash(i, seed + 1), h3 = hash(i, seed + 2), tilt = (ground ? 0.07 : 0.15) + 0.12 * h3, a = h2 * Math.PI * 2;
    const c = Math.round(18 + Math.pow(v, 0.85) * 222), warm = Math.round((h - 0.5) * 6);
    cells.push([poly, cx, cy, {
      col: `rgb(${Math.min(255, c + warm)},${Math.min(255, c + 2)},${Math.min(255, c + 6 - warm)})`,
      // Ink laid over foil: the picture reads in any light (its diffuse part), and the foil under it flashes.
      rough: 0.26 - 0.18 * v + h3 * 0.05, metal: ground ? 0.75 : 0.5 - 0.15 * v,
      irid: ground ? 0.25 + 0.3 * v : 0.55 + 0.45 * v,
      // Colour in bands across the picture, broken up tile by tile.
      thick: clamp(0.62 * (((x * 0.55 + y * 0.35 + 1.4) / 2.8) % 1) + 0.38 * h2),
      nx: Math.cos(a) * tilt, ny: Math.sin(a) * tilt,
    }]);
  });
  each(Ls, back, (L, pen) => {
    const g = L.g;
    g.save();
    roundRect(g, R.x, R.y, R.w, R.h, 24);
    g.fillStyle = pen({ col: '#050506', rough: 0.9, metal: 0, irid: 0 });   // the grout
    g.fill();
    g.clip();
    const k = 1.7;                                                     // the grout, the same width in every map
    for (const [poly, cx, cy, m] of cells) {
      g.beginPath();
      poly.forEach(([px, py], j) => {
        const dx = px - cx, dy = py - cy, l = Math.hypot(dx, dy) || 1, f = Math.max(0, (l - k) / l);
        if (j) g.lineTo(cx + dx * f, cy + dy * f); else g.moveTo(cx + dx * f, cy + dy * f);
      });
      g.closePath();
      g.fillStyle = pen(m);
      g.fill();
    }
    g.restore();
    roundRect(g, R.x, R.y, R.w, R.h, 24);
    g.lineWidth = 2.2;
    g.strokeStyle = pen({ col: '#d9dee6', rough: 0.14, metal: 1, irid: 0.7, thick: 0.4 });
    g.stroke();
  });
}

/**
 * The black metal of the card, etched with fine diagonal lines. No film on any of it: on metal this dark even a
 * trace of film outshines the metal and the whole card goes one colour. The colour is the picture's alone.
 */
function ground(Ls, back) {
  each(Ls, back, (L, pen) => {
    const g = L.g;
    g.fillStyle = pen({});
    g.fillRect(0, 0, PW, PH);
    g.lineWidth = 1.1;
    for (let k = -PH; k < PW + PH; k += 7) {
      g.beginPath();
      g.moveTo(k, 0); g.lineTo(k + PH * (back ? -0.6 : 0.6), PH);
      g.strokeStyle = pen({ col: '#202228', rough: 0.2, metal: 1, irid: 0 });
      g.stroke();
    }
  });
}

/** Print: ink, not metal, so it reads from any angle and never takes the foil. */
function print(Ls, back, fn) {
  each(Ls, back, (L, pen) => fn(L.g, (col) => pen({ col, rough: 0.55, metal: 0, irid: 0, thick: 0 })));
}

function spaced(g, text, x, y, gap, align = 'left') {
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width + gap;
  w -= gap;
  let at = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  const was = g.textAlign;
  g.textAlign = 'left';
  for (const ch of text) { g.fillText(ch, at, y); at += g.measureText(ch).width + gap; }
  g.textAlign = was;
}

function wrap(g, text, width) {
  const out = [];
  let line = '';
  for (const w of String(text).split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > width && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/** The one-stroke mark, as the cards carry it. */
function slash(g, x, y, h) {
  g.beginPath();
  g.moveTo(x + h * 0.33, y); g.lineTo(x, y + h);
  g.lineWidth = h * 0.12; g.lineCap = 'round';
  g.stroke();
}

function draw(Ls, info) {
  const { id, own, year, score, line } = info;
  const T = TYPES[id] || TYPES.operator, art = ART[id] || ART.operator, no = TYPE_IDS.indexOf(id) + 1;
  const seed = no * 17;
  for (const L of Ls) { L.g.setTransform(1, 0, 0, 1, 0, 0); L.g.clearRect(0, 0, L.c.width, L.c.height); }

  // ---- the front
  ground(Ls, false);
  mosaic(Ls, false, { x: 34, y: 96, w: PW - 68, h: 566 }, art, seed);
  print(Ls, false, (g, ink) => {
    g.textBaseline = 'alphabetic';
    g.font = `500 19px ${FONT.mono}`;
    g.fillStyle = ink('#c9ced6');
    spaced(g, 'WRAPPED TYPE', 38, 66, 4);
    g.textAlign = 'right';
    g.fillStyle = ink(own ? '#f4f1ea' : '#9ba1aa');
    spaced(g, `${String(no).padStart(2, '0')} / ${String(TYPE_IDS.length).padStart(2, '0')}`, PW - 38, 66, 3, 'right');
    g.textAlign = 'left';
    let size = 76;
    g.font = `400 ${size}px ${FONT.display}`;
    const wide = g.measureText(T.name).width, room = PW - 80;
    if (wide > room) { size *= room / wide; g.font = `400 ${size.toFixed(1)}px ${FONT.display}`; }
    g.fillStyle = ink('#f4efe4');
    g.fillText(T.name, 38, 752);
    g.font = `500 18px ${FONT.mono}`;
    g.fillStyle = ink('#c9ced6');
    spaced(g, (own ? `${TAG[id]} · your type` : TAG[id]).toUpperCase(), 40, 798, 3.2);
    g.fillStyle = ink('#2a2c31');
    g.fillRect(40, 834, PW - 80, 1.5);
    g.font = `400 25px ${FONT.sans}`;
    g.fillStyle = ink('#d7d3ca');
    wrap(g, T.rule, PW - 84).slice(0, 2).forEach((t, i) => g.fillText(t, 40, 886 + i * 34));
    g.font = `500 16px ${FONT.mono}`;
    g.fillStyle = ink('#8d939c');
    spaced(g, `WRAPPED ${year}`, 40, 982, 3);
    g.strokeStyle = ink('#d3d8e0');
    slash(g, PW - 64, 954, 34);
  });

  // ---- the back: how the year measured up against this type
  ground(Ls, true);
  mosaic(Ls, true, { x: 34, y: 830, w: PW - 68, h: 120 }, art, seed + 5, 150);
  print(Ls, true, (g, ink) => {
    g.textBaseline = 'alphabetic';
    g.font = `500 19px ${FONT.mono}`;
    g.fillStyle = ink('#c9ced6');
    spaced(g, T.name.toUpperCase(), 38, 66, 4);
    g.textAlign = 'right';
    g.fillStyle = ink('#9ba1aa');
    spaced(g, String(year), PW - 38, 66, 3, 'right');
    g.textAlign = 'left';
    const pctTxt = `${Math.round(clamp(score || 0, 0, 9.99) * 100)}%`;
    g.font = `400 168px ${FONT.display}`;
    g.fillStyle = ink('#f4efe4');
    g.fillText(pctTxt, 36, 330);
    g.font = `500 18px ${FONT.mono}`;
    g.fillStyle = ink('#c9ced6');
    spaced(g, (own ? 'of the bar · your type' : 'of the bar').toUpperCase(), 42, 380, 3.2);
    g.fillStyle = ink('#2a2c31');
    g.fillRect(40, 420, PW - 80, 1.5);
    g.font = `500 17px ${FONT.mono}`;
    g.fillStyle = ink('#8d939c');
    spaced(g, 'THE BAR', 40, 470, 3);
    g.font = `400 28px ${FONT.sans}`;
    g.fillStyle = ink('#e4e0d6');
    wrap(g, T.rule, PW - 84).slice(0, 2).forEach((t, i) => g.fillText(t, 40, 512 + i * 38));
    g.font = `500 17px ${FONT.mono}`;
    g.fillStyle = ink('#8d939c');
    spaced(g, 'YOUR YEAR', 40, 622, 3);
    g.font = `400 28px ${FONT.sans}`;
    g.fillStyle = ink('#e4e0d6');
    wrap(g, line || '', PW - 84).slice(0, 4).forEach((t, i) => g.fillText(t, 40, 664 + i * 38));
    g.font = `500 16px ${FONT.mono}`;
    g.fillStyle = ink('#8d939c');
    spaced(g, `WRAPPED ${year}`, 40, 994, 3);
    g.strokeStyle = ink('#d3d8e0');
    slash(g, PW - 64, 966, 34);
  });
}

/** The face and edge materials for one type's card, made once and redrawn when what it says changes. */
export function typeCardMats(S, info) {
  if (!info || !TYPES[info.id] || !S.cardMats) return null;
  const all = S.typeCards || (S.typeCards = {});
  let E = all[info.id];
  if (!E) {
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    const Ls = layers(coarse ? 0.75 : 1);
    const tex = (L, srgb) => {
      const t = new THREE.CanvasTexture(L.c);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };
    const [col, orm, foil, nrm] = Ls.map((L) => tex(L, L.kind === 'col'));
    const mat = new THREE.MeshPhysicalMaterial({
      map: col, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1,
      normalMap: nrm, normalScale: new THREE.Vector2(1, 1),
      iridescence: 1, iridescenceMap: foil, iridescenceThicknessMap: foil,
      iridescenceIOR: 2.0, iridescenceThicknessRange: [220, 680],
      specularIntensity: 1, specularColor: new THREE.Color(1, 1, 1),
      clearcoat: 0.3, clearcoatRoughness: 0.2,
      envMapIntensity: 1.45,
    });
    E = all[info.id] = { Ls, texs: [col, orm, foil, nrm], mats: [mat, S.cardMats[1]], sig: '' };
  }
  const sig = JSON.stringify([info.own, info.year, info.score, info.line]);
  if (E.sig !== sig) {
    E.sig = sig;
    draw(E.Ls, info);
    for (const t of E.texs) t.needsUpdate = true;
  }
  return E.mats;
}
