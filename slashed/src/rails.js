// Wrapped — the paper line. One shot, `rails`: a pop-up book laid out along a
// single track that climbs a mountain made of the cardholder's own cards, with
// a paper train that carries the viewer through their year.
//
// The Journey controller (journey.js) says where the train is, in stops
// (`S.state.pos`); the set follows from that one number, so the ride can be
// played, stepped or scrubbed and always looks the same at the same spot.
//
// The mountain. The ride is a descent: the first stop stands under the summit
// and the last on the ground. Between two stops the line turns towards the
// mountain and comes down DROP, and each leg runs DR further out than the one
// before, so the line is a spiral that opens as it falls and the stops are
// terraces cut into the slope. The cards are the mountain: stacks of them, each
// stack in a cell of its own (`mountain`).
//
// How nothing ever touches anything else:
//   • The corridor |z| < CORRIDOR belongs to the track and the train. No card
//     stands in it, folds into it or leans into it.
//   • Every paper card is hinged to its terrace along x. Rows behind the track
//     fold straight back, the row in front of it folds straight forward. The
//     strip a card sweeps — its own width in x, its own height in z — is its
//     footprint, and footprints never overlap. Two cards therefore cannot meet
//     at any fold angle, however the folds are staggered.
//   • Parts that share a hinge are parallel sheets, one card's thickness apart.
//     Parts that turn (cogs, pinwheels, clock hands) turn in their own sheet.
//   • The metal cards lie flat on one another in stacks, and no two stacks
//     share ground: each owns one cell of a brick-bond grid and is SEAM smaller
//     than it. A stack is only as tall as the lowest the terrain gets anywhere
//     in its cell, and the terrain is held down over every terrace and under
//     the line, so no stack stands up into a page, a folded card or the girder.
//   • Between two terraces the line is a real one on a bridge: a ballasted deck on a plate girder, carried by
//     steel trestle piers. A pier's leg comes down to the highest card under its foot and stands on it; the
//     cards keep UNDER below the line, well clear of the girder, so the piers stand in open air.
//   `audit()` checks all of this against the set that was actually built.
//
// The acts. A page that has opened does not then stand still: every stop performs its figure while the train
// waits (`K.act`, and the three things built on it: `K.on`, a light that catches; `K.climb`, light that fills a
// wall of windows from the ground up; and a hinge told to wait, `after`, so a row of cards stands up one by one
// in time with the number counting above it). An act is on a clock of its own, which starts when the stop's
// shot comes on. None of it moves a card out of the ground it was built over: a late card stands in its own
// strip like any other, lights are only light, and whatever slides or turns does so inside its own sheet and
// no further than where it was cut (so `audit()` and the caption's clearance, taken as built, still hold).
//
// What flies. A stop also has loose paper in the air over it: planes, banknotes, cards (`K.flock`, and the courses
// they keep to: `course`, `flow`, `wake`). None of it is hinged, so it has rules of its own: a course lies in the air
// over its own terrace, where the mountain may not stand; it stays clear of every card as it stands, of the train
// where it stops and of the cards under the line beyond the terrace; and what comes down comes down in a lane that
// is left empty for it (the airfield's runway lies between row a's lights and the terminal). `auditAir()` holds
// every course to that. A flock is in the air from when its stop's act starts until the train is well away.
//
// The book. A stop is not one page but up to three (`book`; the further pages are cut in spreads.js, and without
// that file every stop has one). They are bound along a spine that runs beside the line, SPINE behind it. A page's
// front half (rows a and b) stands before the spine and its back half (row c) behind it, and no card lies across
// it. Turning a page folds the standing cards flat, takes the leaf over away from the viewer in FLIP seconds and
// stands up the next page's cards, which were lying on its underside. Because a leaf carries only cards that keep
// to their own strips on it, a page turning can meet nothing that the page standing could not: `audit()` checks
// every page of every book as built, and that a card is no taller than the leaf it lies on. Each page has its own
// act, its own paper in the air, and places a hand can touch (`K.touch`): a point of the page that the Journey is
// told the screen position of every frame, and a thing the piece does when it is touched.
//
// Besides the ride's own camera there are two more, each described where it is written: a visitor who gets out of
// the train stands beside the line and looks round from there (`foot`), and a stop lent to the share sheet holds
// one composed frame with its book open at one page (`posed`).
//
// The air (`air`): the ground the mountain stands on fades out into the page's
// dunes, a sea of mist lies round its foot and a thinner band half-way up, a
// few clouds hang at the summit, every stop has a glow and the line is strung
// with lamps that come on as the train passes them. All of it is light added
// to the picture and none of it is seen from close by, so it never stands
// between the lens and a stop.
//
// The camera (`direct`) is cut like film: a wide shot of the whole mountain to
// open, a composed shot for each stop, a different travelling shot for each
// leg, and a pull-back to the wide at the end. Cuts fall on the beats (the
// train drawing in, the train pulling out); inside a shot every move is eased.
// At a stop the lens does not stay up on the composed shot: once the figure has
// landed it goes in (`close`), down to the height of the train and near, on a
// wider lens, and from there the picture can be turned a long way round.

import * as THREE from 'three';
import { TAU, CARD, rnd, lerp, clamp, smooth, damp, ease, span, canvas2d, dotTexture, glowMat, disposeTree, regroup, LIGHT_ONLY } from './kit.js';
import { FONT, num } from './util.js';
import { spreads } from './spreads.js';
import { makeWalker, figure as paperFigure, posed as posedFigure } from './walker.js';
import { flats, trimTrain } from './railfuse.js';
import { SKYLINE, skyRun } from './skyline.js';
import { BASE, hillNow } from './hillsize.js';   // how big this company's mountain is: the base, or more (never less)
import { terrain } from './terrain.js';  // the whole mountain as ground, to roam and roll on (walker.js, marbles.js)
import { marbles } from './marbles.js';  // steel balls loose about the set that feet and wheels knock about
import { gondola } from './gondola.js';   // the ropeway over the mountain: remove this line and the `ropeway` lines below
import { GOLD } from './gold.js';
// The amphitheater past the end of the line (amphi.js): a test, there only with `?amp=1` in the address.
const AMP = typeof location !== 'undefined' && /[?&]amp=1(&|$)/.test(location.search || '');

// The mountain's measures. These five are the base: the mountain every company gets at the least. A company's own may
// be bigger (hillsize.js says by how much, and `sized` below sets these from it as a world is built), never smaller.
let GAP = 26;                   // track between two stops
const LEVEL = 4.1;              // half of a stop's level: straight track, on a terrace of its own
let R0 = 19, DR = 3.5;          // how far from the mountain's axis the first leg runs, and how much further out each one after it
const SLAB = CARD.thick;        // one card
let DROP = 286 * SLAB;          // between two stops the line comes down this many cards (26 decks of eleven: four card-heights)
let SUMMIT = 31;                // how far the peak stands above the first stop
const STEP = 2.6;               // off the line the slope comes down in treads this tall, like a quarry's
const LEAD = 13;                // level track before the first stop
let START = -0.4;               // (stops) where the train is when the ride opens: on the level, up the line from the first stop, and as
                                // far up it on the ground whatever the mountain's size (journey.js has the same number: hillsize.js `startNow`)
let HILL = BASE;                // the size the world being built, or ridden, was made at
/** Take a size (hillsize.js) as the mountain's measures. At the base every one of them is the number it always was. */
function sized(h) {
  HILL = h && h.key ? h : BASE;
  GAP = 26 * HILL.gap; R0 = 19 * HILL.rad; DR = 3.5 * HILL.dr; SUMMIT = 31 * HILL.rad;
  DROP = Math.round(286 * HILL.drop) * SLAB;                   // (a whole number of cards, as the base's is)
  START = -0.4 / HILL.gap;
  // The cuts to and from a stop are made where they always were on the ground, however long the leg (see ARRIVE).
  ARRIVE = 0.14 / HILL.gap; LEAVE = 0.1 / HILL.gap;
}
const SEAM = 0.04;              // the gap between two stacks of cards
const FALL = 1.2;               // how steeply the cards fall away from a terrace or from the line
const WALL = 2.6;               // the steepest they may rise behind one
const SHOULDER = 1.0;           // level ground either side of the line
const BED = 1.0;                // away from the line the slope lies this far below it, so the line rides a ledge
const UNDER = 0.95;             // between terraces the cards stay this far below the bed…
const GIRDER = 0.34;            // …the girder hangs this far below it, and the piers stand in the daylight between
// The track, built like a real one at about 1:3.6 (standard gauge, 1.435 m between the rails, is 0.396 here).
const GAUGE = 0.198;            // half the distance between the rails: the wheels' own track (buildTrain)
const FORM = 0.011;             // the formation the ballast lies on: the deck's top, or the page's on a terrace
const SLEEPER = 0.15;           // sleeper spacing (55 cm)
const DECK = 0.5;               // half the deck's width, to the outside of its edge beams
const PARAPET = 0.035;          // how far the edge beams stand above the deck
const BANK = 0.1;               // the most the track leans into a curve (cant, 5.7°)
const SKY_BANK = 0.24;          // …and the track in the air, which turns far tighter (`skyPath`)
const SINK = 0.04;              // how far the deck lies lower where it leans, so the sleepers' inner ends keep their ballast
const PIER = 2.2;               // between two piers
const JOINT = 3.3;              // one length of rail (12 m): the wheels knock at every joint
const METAL = 2.2;              // how much of the room the stacks reflect, against the paper's 0.3
const DEG = 180 / Math.PI;
const T = 0.034;                // card stock
const LAYER = T + 0.008;        // one sheet in front of another
const LIFT = 0.02;              // hinges sit just clear of the page
const CORRIDOR = 0.6;
const ROW = { a: -0.95, b: -2.45, c: -4.6, f: 0.95 };
const UP = 0.9, DOWN = 0.75;    // seconds a card takes to stand, and to lie back down
const REACH = 2.3;              // between stops, a tree stands while the train is this near it
const ROW_LAG = 0.14;           // each row back answers a moment after the one in front
const LEAN = 0.08;              // the most a card tips past upright as it settles (sin of ~4.5°)
const HALF = Math.PI / 2;
const WHEEL = 0.085;
const WIRE = 0.95;              // where the telegraph wires leave their poles
const PAGE_Z = -0.72;           // a stop's page begins this far behind the line
const LEAF_T = 0.008;           // one leaf of a stop's book
const FLIP = 1.25;              // (s) a leaf going over

// Night paper, all in the silver family: graphite ground, white and charcoal stock,
// silver foil, cool light, pewter for the far things. (The papers keep the names
// they were cut under: `gold`, `orange` and `rust` are silvers now, `cobalt` is pewter,
// `sky` is pale silver, and `night` and `page` are graphite.)
const C = {
  ground: '#0c0d10', page: '#16181d', night: '#1e2128', cream: '#e4e7ee', bone: '#f4f5f8',
  coal: '#26282d', slate: '#474c57', gold: '#c9cfda', orange: '#e3e8f1', rust: '#8b93a3',
  cobalt: '#6f7889', sky: '#b9c1d0',
  lit: '#d0853f',               // light seen through a cut window, and a lamp: gold, the one warm thing in the night paper
};

// ---------------------------------------------------------------- paper

/** Fibre and tooth, so a flat colour reads as a sheet of something. */
function fibre(g, w, h, k = 1) {
  g.lineWidth = 0.8;
  for (let i = 0, n = (w * h) / 70; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, a = Math.random() * TAU, l = 3 + Math.random() * 9;
    g.strokeStyle = Math.random() < 0.5 ? `rgba(255,255,255,${0.06 * k})` : `rgba(0,0,0,${0.08 * k})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const im = g.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = (Math.random() - 0.5) * 16 * k;
    d[i] += v; d[i + 1] += v; d[i + 2] += v;
  }
  g.putImageData(im, 0, 0);
}

const TEX = new Map();
/** A printed sheet that tiles: `per` repeats of the pattern to one unit of card. */
function paperTex(base, kind = 'plain', ink = C.coal, per = 1.5) {
  const key = [base, kind, ink, per].join('|');
  if (TEX.has(key)) return TEX.get(key);
  const n = 128, [c, g] = canvas2d(n, n, true);
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  g.fillStyle = ink; g.strokeStyle = ink;
  if (kind === 'stripes') { g.fillRect(0, 0, 32, n); g.fillRect(64, 0, 32, n); }
  else if (kind === 'bars') { g.fillRect(0, 0, n, 32); g.fillRect(0, 64, n, 32); }
  else if (kind === 'pin') { for (let x = 0; x < n; x += 32) g.fillRect(x + 12, 0, 6, n); }
  else if (kind === 'check') { g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); }
  else if (kind === 'diag') {
    g.lineWidth = 23;
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(k * 64 - 8, -8); g.lineTo(k * 64 + n + 8, n + 8); g.stroke(); }
  } else if (kind === 'dots') {
    for (const [x, y] of [[32, 32], [96, 96]]) { g.beginPath(); g.arc(x, y, 13, 0, TAU); g.fill(); }
  } else if (kind === 'scales') {
    g.lineWidth = 5;
    for (let r = 0; r <= 4; r++) for (let q = -1; q <= 4; q++) { g.beginPath(); g.arc(q * 32 + (r % 2) * 16 + 16, r * 32, 16, 0, Math.PI); g.stroke(); }
  } else if (kind === 'brick') {
    g.lineWidth = 4;
    for (let r = 0; r < 4; r++) {
      g.beginPath(); g.moveTo(0, r * 32 + 2); g.lineTo(n, r * 32 + 2); g.stroke();
      for (let q = 0; q < 2; q++) { const x = q * 64 + (r % 2) * 32 + 2; g.beginPath(); g.moveTo(x, r * 32); g.lineTo(x, r * 32 + 32); g.stroke(); }
    }
  } else if (kind === 'grid') {
    g.lineWidth = 3;
    for (let x = 0; x < n; x += 32) { g.beginPath(); g.moveTo(x + 1.5, 0); g.lineTo(x + 1.5, n); g.moveTo(0, x + 1.5); g.lineTo(n, x + 1.5); g.stroke(); }
  }
  fibre(g, n, n);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(per, per);
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}

/** Text that shrinks to fit its line. */
function write(g, str, x, y, maxW, size, weight, family) {
  g.font = `${weight} ${size}px ${family}`;
  const w = g.measureText(str).width;
  if (w > maxW) g.font = `${weight} ${(size * maxW) / w}px ${family}`;
  g.fillText(str, x, y);
}

// ---------------------------------------------------------------- cut shapes
// All drawn standing: x across, y up from the hinge at y = 0.

const poly = (pts) => {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
};
const rect = (w, h, x = 0, y = 0) => poly([[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]]);
const disc = (r, x = 0, y = 0) => { const s = new THREE.Shape(); s.absarc(x, y, r, 0, TAU, false); return s; };
const dome = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.absellipse(0, 0, w / 2, h, 0, Math.PI, false, 0); s.closePath(); return s; };
const gable = (w, h, roof, over = 0) => poly([[-w / 2, 0], [w / 2, 0], [w / 2, h], [w / 2 + over, h], [0, h + roof], [-w / 2 - over, h], [-w / 2, h]]);
/** A window with a round head. */
const arch = (w, h, x = 0, y = 0) => {
  const s = new THREE.Shape();
  s.moveTo(x - w / 2, y); s.lineTo(x + w / 2, y); s.lineTo(x + w / 2, y + h - w / 2);
  s.absarc(x, y + h - w / 2, w / 2, 0, Math.PI, false);
  s.closePath();
  return s;
};
const pill = (w, h) => arch(w, h);
/** A scalloped round, for crowns, smoke and clouds. */
const blob = (r, n = 8, cx = 0, cy = 0, k = 0.3) => {
  const s = new THREE.Shape();
  s.moveTo(cx + r, cy);
  for (let i = 1; i <= n; i++) {
    const a = (i * TAU) / n, m = a - TAU / n / 2;
    s.quadraticCurveTo(cx + Math.cos(m) * r * (1 + k), cy + Math.sin(m) * r * (1 + k), cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return s;
};
/** A tree in one cut: trunk and scalloped crown. Stands `th + 1.97 r` tall. */
const tree = (r, th, tw = 0.09, n = 9) => {
  const cy = th + r * 0.82, d = Math.asin(Math.min(0.9, tw / 2 / r)), a0 = -HALF + d, a1 = 1.5 * Math.PI - d;
  const s = new THREE.Shape();
  s.moveTo(-tw / 2, 0); s.lineTo(tw / 2, 0); s.lineTo(Math.cos(a0) * r, cy + Math.sin(a0) * r);
  for (let i = 1; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, m = a - (a1 - a0) / n / 2;
    s.quadraticCurveTo(Math.cos(m) * r * 1.3, cy + Math.sin(m) * r * 1.3, Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  s.closePath();
  return s;
};
const pine = (w, h, tiers = 3, tw = 0.1, th = 0.24) => {
  const R = [[tw / 2, 0], [tw / 2, th]], step = (h - th) / tiers;
  for (let k = 0; k < tiers; k++) {
    const wk = (w * (1 - 0.24 * k)) / 2, y = th + k * step;
    R.push([wk, y]);
    if (k < tiers - 1) R.push([wk * 0.42, y + step]);
  }
  R.push([0, h]);
  return poly([...R, ...R.slice(0, -1).reverse().map(([x, y]) => [-x, y])]);
};
const cog = (r, n, depth = 0.2) => {
  const pts = [], ri = r * (1 - depth), da = TAU / n;
  for (let i = 0; i < n; i++) for (const [f, q] of [[0.08, r], [0.42, r], [0.58, ri], [0.92, ri]]) pts.push([Math.cos((i + f) * da) * q, Math.sin((i + f) * da) * q]);
  const s = poly(pts);
  s.holes.push(disc(r * 0.2));
  return s;
};
const star = (r1, r2, n) => {
  const pts = [];
  for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n, q = i % 2 ? r2 : r1; pts.push([Math.cos(a) * q, Math.sin(a) * q]); }
  return poly(pts);
};
const pinwheel = (r) => {
  const pts = [];
  for (let i = 0; i < 4; i++) { const a = i * HALF; pts.push([Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a + 1.12) * r * 0.34, Math.sin(a + 1.12) * r * 0.34]); }
  return poly(pts);
};
/** Hangs down from y = 0 with a scalloped hem. */
const awning = (w, drop, n) => {
  const s = new THREE.Shape(), d = w / n;
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -drop);
  for (let i = 1; i <= n; i++) s.quadraticCurveTo(w / 2 - (i - 0.5) * d, -drop - d * 0.55, w / 2 - i * d, -drop);
  s.closePath();
  return s;
};
const sawtooth = (w, h, n, th) => {
  const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, h]], tw = w / n;
  for (let k = 0; k < n; k++) { const x = w / 2 - (k + 1) * tw; pts.push([x, h + th]); if (k < n - 1) pts.push([x, h]); }
  return poly(pts);
};
/** A finger-post arm, pointing `dir`. */
const arm = (w, h, dir) => (dir > 0
  ? poly([[-w / 2, 0], [w / 2 - h / 2, 0], [w / 2, h / 2], [w / 2 - h / 2, h], [-w / 2, h]])
  : poly([[-w / 2 + h / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2 + h / 2, h], [-w / 2, h / 2]]));
/** A wire (or a string of pennants) slung between two points. */
const slung = (x0, x1, y, sag, thick, pennant = 0, n = 12) => {
  const at = (u) => [lerp(x0, x1, u), y - sag * 4 * u * (1 - u)];
  const top = [], low = [];
  for (let i = 0; i <= n; i++) top.push(at(i / n));
  for (let i = n; i >= 0; i--) {
    const [x, yy] = at(i / n);
    low.push([x, yy - thick]);
    if (pennant && i > 0) { const [mx, my] = at((i - 0.5) / n); low.push([mx, my - thick - pennant]); }
  }
  return poly([...top, ...low]);
};

/** Punch holes in a wall; returns the wall. */
const punch = (shape, holes) => { shape.holes.push(...holes); return shape; };

// ---------------------------------------------------------------- the kit

function makeKit(reduced) {
  const root = new THREE.Group();
  const mats = new Map();
  const std = (o) => fogged(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3, ...o }));   // (everything in this world stands in its fog: `fogged`)
  const edge = std({ color: C.bone });            // the white core every cut shows
  // (The same core for what is drawn as instances, the wheels and the loose paper: a material that plain meshes and
  // instanced ones share has its program worked out again each time the renderer goes from one kind to the other.)
  const edgeI = edge.clone();
  const pops = [], spins = [], sways = [], owned = [], acts = [];
  // Which stop is being built (-1 between stops).
  const si = () => (K.stop == null ? -1 : Math.round(K.stop / GAP));

  /** Card stock by name: 'cream', or 'cream/stripes/coal/3' for a printed sheet. */
  const paper = (spec) => {
    let m = mats.get(spec);
    if (m) return m;
    const [base, kind, ink, per] = spec.split('/');
    m = std({ map: paperTex(C[base], kind || 'plain', C[ink] || C.coal, Number(per) || 1.5) });
    // Foil is still paper: a soft sheen, never a mirror.
    if (base === 'gold') { m.roughness = 0.66; m.metalness = 0.28; }
    mats.set(spec, m);
    return m;
  };
  const glow = (name, k) => {
    const key = `glow:${name}:${k}`;
    if (!mats.has(key)) mats.set(key, glowMat(new THREE.Color(C[name]).getHex(), k));
    return mats.get(key);
  };

  /** Cut a shape out of card: printed face, white cut edge. */
  const card = (shape, spec, t = T) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 8 });
    const m = new THREE.Mesh(geo, [typeof spec === 'string' ? paper(spec) : spec, edge]);
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  /** A card with something printed across the whole of it (a sign, a clock face). */
  const printed = (shape, [x0, y0, w, h], base, draw) => {
    const px = Math.min(320, Math.floor(1300 / Math.max(w, h)));
    const [c, g] = canvas2d(Math.round(w * px), Math.round(h * px), true);
    g.fillStyle = C[base]; g.fillRect(0, 0, c.width, c.height);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); draw(g, c.width, c.height, px); g.restore();
    fibre(g, c.width, c.height, 0.7);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    owned.push(tex);
    const m = card(shape, std({ map: tex }));
    const pos = m.geometry.attributes.position, uv = m.geometry.attributes.uv, lid = m.geometry.groups[0];
    for (let i = lid.start; i < lid.start + lid.count; i++) uv.setXY(i, (pos.getX(i) - x0) / w, (pos.getY(i) - y0) / h);
    uv.needsUpdate = true;
    return m;
  };
  const sign = (w, h, base, draw) => printed(rect(w, h), [-w / 2, 0, w, h], base, draw);

  /**
   * A hinge on the ground at (x, z). It folds back (dir −1) or forward (+1). `after` keeps it down until its
   * stop's act has run that many seconds: a row of them stands up one at a time.
   */
  const pop = (x, z, name, dir = -1, after = null) => {
    const g = new THREE.Group();
    g.position.set(x, dir < 0 ? LIFT : LIFT + T, z);
    (K.into || root).add(g);
    const i = pops.length, stop = K.stop;
    // A stop's cards answer to the stop (so the whole page opens as the train
    // pulls in); anything between stops answers to the train passing it.
    pops.push({ g, x, z, dir, name, stop, after, si: si(), pg: stop == null || z > 0 ? -1 : K.pg, kick: 0, u: stop == null ? 0 : x - stop, lag: z < ROW.b - 0.5 ? 2 * ROW_LAG : z < ROW.a - 0.5 ? ROW_LAG : 0, r: 0, o: 0, j: rnd(i, 3) * 0.4, j2: rnd(i, 4) * 0.4, ph: rnd(i, 5) * TAU });
    return g;
  };
  /** Stand a card on a hinge. Layer 0 is the back sheet; each layer is one sheet nearer the viewer. */
  const put = (g, mesh, x = 0, y = 0, layer = 0) => { mesh.position.set(x, y, layer * LAYER); g.add(mesh); return mesh; };
  /** Light behind a wall, seen through whatever is cut out of it. */
  const lit = (g, w, h, x, y, layer = 0, name = 'lit', k = 1.5) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(name, k));
    m.position.set(x, y + h / 2, layer * LAYER - 0.004);
    g.add(m);
    return m;
  };
  /** A small lamp on the face of the card at `layer`. */
  const dot = (g, r, x, y, layer = 0, name = 'lit', k = 2.2) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18), glow(name, k));
    m.position.set(x, y, layer * LAYER + T + 0.003);
    g.add(m);
    return m;
  };
  /** `gust(a)` scales the speed by how far into its stop's act it is: a wheel that is spun, then left to slow. */
  const spin = (mesh, speed, gust = null) => { mesh.userData.turns = true; spins.push({ mesh, speed, gust, si: si(), pg: K.pg }); return mesh; };
  const sway = (mesh, amp, speed, ph = 0) => { mesh.userData.turns = true; sways.push({ mesh, amp, speed, ph, base: mesh.rotation.z }); return mesh; };

  /**
   * Something a stop performs while the train stands at it: fn(a, t), where `a` is how many seconds the stop's
   * shot has been on (0 before it, and again once the train is well away) and `t` is the clock.
   */
  const act = (fn) => { acts.push({ si: si(), pg: K.pg, fn }); };
  /** A light that comes on `at` seconds in, the way a tube catches: twice, then steady. */
  const on = (mesh, at = 0.2) => {
    const ph = rnd(acts.length, 31) * TAU;
    act((a) => { mesh.visible = reduced || (a >= at && !(a < at + 0.26 && Math.sin((a - at) * 58 + ph) > 0.3)); });
    return mesh;
  };
  /** Light that climbs: a lit wall of windows fills from its foot, from `at`, over `dur`. */
  const climb = (mesh, at, dur = 0.55) => {
    const h = mesh.geometry.parameters.height, y0 = mesh.position.y - h / 2;
    act((a) => {
      const k = reduced ? 1 : ease.out(span(a, at, dur));
      mesh.visible = k > 0.002;
      mesh.scale.y = Math.max(k, 0.002);
      mesh.position.y = y0 + (h * k) / 2;
    });
    return mesh;
  };

  // Loose paper (see "What flies" at the top): `n` pieces of one cut over the stop being built, drawn as one
  // instanced mesh in the stop's own frame. `fn(a, t, put)` runs each frame the stop's act is on and places a piece
  // with put(k, x, y, z, yaw, pitch, roll, size), x along the line; a piece not placed that frame is put away.
  const flocks = [], airways = [], cutOf = new Map();
  const flock = (n, cut, fn, calm = false) => {
    if (!cutOf.has(cut)) cutOf.set(cut, CUTS[cut](K));
    const [geo, mat] = cutOf.get(cut);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true; mesh.frustumCulled = false; mesh.visible = false;
    for (let k = 0; k < n; k++) mesh.setMatrixAt(k, GONE);
    (K.into || root).add(mesh);
    flocks.push({ mesh, n, fn, calm, si: si(), pg: K.pg, used: new Uint8Array(n) });
  };
  /** Say where something flies, so `auditAir()` can hold it to the rules: its course, when it is flown, the room it
   *  needs to either side and how low it may come. */
  const airway = (name, path, t0, t1, room = 0.2, floor = 0.2) => { airways.push({ name, path, t0, t1, room, floor, si: si(), pg: K.pg }); return path; };

  // What a hand can touch (see "The book" at the top): a place on the page being built, in the stop's own terms
  // [along the line from its middle, up, towards the viewer], the card that answers there (`pop`: it is tipped back
  // on its hinge and springs up again, inside its own strip) and anything else it does (`fn(seconds since, dt)`).
  const touches = [], prints = [];
  const touch = (key, at, o = {}) => { touches.push({ key, si: si(), pg: K.pg, at, pop: o.pop ? pops.find((q) => q.g === o.pop) : null, fn: o.fn || null, burst: o.burst !== false, t: 99 }); };
  /** Something printed flat on the page being built (a runway): it is turned with its page. */
  const print = (mesh, x, z) => { (K.into || root).add(mesh); prints.push({ m: mesh, si: si(), pg: K.pg, x, z }); return mesh; };

  const K = { root, pops, spins, sways, owned, acts, flocks, airways, reduced, paper, glow, std, edge, edgeI, card, printed, sign, pop, put, lit, dot, spin, sway, act, on, climb, flock, airway, touches, prints, touch, print, spines: [], pg: 0, hands: null, stop: null, into: null };
  return K;
}

// ---------------------------------------------------------------- what flies

const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
const FL = { F: null, k: 1 }, PIECE = new THREE.Object3D(), FA = [0, 0, 0], FB = [0, 0, 0], FC = [0, 0, 0];
PIECE.rotation.order = 'YZX';
/** Set one piece of the flock being drawn (`FL.F`) down in the air: where, which way it heads, nose up, banked, how big. */
function place(k, x, y, z, yaw, pitch, roll, size) {
  const s = size * FL.k;
  if (!(s > 0.002)) return;
  PIECE.position.set(x, y, z); PIECE.rotation.set(roll, yaw, pitch); PIECE.scale.setScalar(s); PIECE.updateMatrix();
  FL.F.mesh.setMatrixAt(k, PIECE.matrix);
  FL.F.used[k] = 1;
}

const sheetTex = (K, c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; K.owned.push(t); return t; };
/** The cuts loose paper comes in: each gives [geometry, materials] for a flock. All lie flat, heading along +x. */
const CUTS = {
  // A banknote, 0.21 long: pale stock, a ruled border, the slash in a roundel.
  bill(K) {
    const [c, g] = canvas2d(256, 116, true);
    g.fillStyle = C.cream; g.fillRect(0, 0, 256, 116);
    g.strokeStyle = C.slate; g.lineWidth = 5; g.strokeRect(11, 11, 234, 94);
    g.lineWidth = 2; g.strokeRect(21, 21, 214, 74);
    g.fillStyle = C.slate; g.beginPath(); g.arc(128, 58, 27, 0, TAU); g.fill();
    g.strokeStyle = C.bone; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(119, 74); g.lineTo(137, 42); g.stroke();
    g.fillStyle = C.slate; for (const x of [42, 214]) { g.fillRect(x - 9, 34, 18, 5); g.fillRect(x - 9, 77, 18, 5); }
    fibre(g, 256, 116, 0.6);
    const face = K.std({ map: sheetTex(K, c) });
    return regroup(new THREE.BoxGeometry(0.21, 0.0045, 0.095), [K.edgeI, K.edgeI, face, face, K.edgeI, K.edgeI]);   // (two draws, not six: kit.js)
  },
  // A card as it leaves the station, 0.3 long: foil stock, its chip, its slash.
  slip(K) {
    const [c, g] = canvas2d(256, 162, true);
    g.fillStyle = C.gold; g.fillRect(0, 0, 256, 162);
    g.fillStyle = C.coal; g.fillRect(28, 60, 42, 32);
    g.strokeStyle = C.coal; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(198, 126); g.lineTo(224, 78); g.stroke();
    fibre(g, 256, 162, 0.6);
    const face = K.std({ map: sheetTex(K, c), roughness: 0.66, metalness: 0.28 });
    return regroup(new THREE.BoxGeometry(0.3, 0.006, 0.19), [K.edgeI, K.edgeI, face, face, K.edgeI, K.edgeI]);
  },
  // A paper dart, folded: two wings off a keel, 0.68 long and 0.62 across. (Its keel hangs 0.115 under its back.)
  dart(K) {
    const N = [0.36, 0, 0], KL = [-0.26, -0.115, 0], TL = [-0.3, 0.012, 0.035], TR = [-0.3, 0.012, -0.035], WL = [-0.32, 0.058, 0.31], WR = [-0.32, 0.058, -0.31];
    const pos = [N, TL, WL, N, WR, TR, N, KL, TL, N, TR, KL].flat();
    const uv = [];
    for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] + 0.32) / 0.68, (pos[i + 2] + 0.31) / 0.62 + pos[i + 1]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mat = K.std({ map: paperTex(C.bone, 'plain'), side: THREE.DoubleSide });
    mat.shadowSide = THREE.DoubleSide;
    return [geo, mat];
  },
};

/**
 * A course through the air: keys [t, x, y, z] in a stop's own terms (x from the stop's middle), flown smoothly
 * through every key and held at both ends. A fifth entry scales the speed the course has as it passes that key: 0
 * brings it to rest there, [1, 0, 1] takes only the rise out of it (a touchdown: it must not sink through the ground).
 */
function course(keys) {
  const n = keys.length;
  const m = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)], dt = Math.max(1e-3, b[0] - a[0]);
    const sc = k[4] == null ? [1, 1, 1] : typeof k[4] === 'number' ? [k[4], k[4], k[4]] : k[4];
    return [((b[1] - a[1]) / dt) * sc[0], ((b[2] - a[2]) / dt) * sc[1], ((b[3] - a[3]) / dt) * sc[2]];
  });
  const at = (t, o) => {
    if (t <= keys[0][0]) { o[0] = keys[0][1]; o[1] = keys[0][2]; o[2] = keys[0][3]; return o; }
    if (t >= keys[n - 1][0]) { o[0] = keys[n - 1][1]; o[1] = keys[n - 1][2]; o[2] = keys[n - 1][3]; return o; }
    let i = 0;
    while (keys[i + 1][0] < t) i++;
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = (t - a[0]) / h, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    for (let c = 0; c < 3; c++) o[c] = h00 * a[c + 1] + h10 * h * m[i][c] + h01 * b[c + 1] + h11 * h * m[i + 1][c];
    return o;
  };
  at.t0 = keys[0][0]; at.t1 = keys[n - 1][0];
  return at;
}

/** Which way something on a course is heading at `t`: [yaw, pitch], and how hard it is turning (for the bank). It
 *  measures with scratch of its own, so `o` may be any of the callers' (it is only written once all is read). */
const HA = [0, 0, 0], HB = [0, 0, 0];
function heading(path, t, o) {
  path(t - 0.03, HA); path(t + 0.03, HB);
  const vx = HB[0] - HA[0], vy = HB[1] - HA[1], vz = HB[2] - HA[2];
  const yaw = Math.atan2(-vz, vx), pitch = Math.atan2(vy, Math.hypot(vx, vz) + 1e-6);
  path(t - 0.2, HA); path(t - 0.14, HB);
  const bx = HB[0] - HA[0], bz = HB[2] - HA[2];
  // (A moment ago it may not have been moving yet: then it is not turning either.)
  let d = bx * bx + bz * bz > 1e-10 ? yaw - Math.atan2(-bz, bx) : 0;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  o[0] = yaw; o[1] = pitch; o[2] = d / 0.17;
  return o;
}

/**
 * Pieces going down a course one behind another, `every` apart from `from` on. Each keeps a place of its own off
 * the course (`spread`: they leave from a point, open out, and over the last `gather` of the way close up again),
 * turns over as it goes (`tumble`; or heads the way it flies, `aim`), and is put away when it gets there. `loop`:
 * the first leaves again that long after it first did, so the stream does not run dry.
 */
function flow(put, a, o) {
  const { n, path, T, X = 0, base = 0, from = 0, every = 0.1, spread = 0.14, gather = 0.2, tumble = 1, aim = false, size = 1, loop = 0, lanes = null } = o;
  for (let k = 0; k < n; k++) {
    let u = a - from - k * every;
    if (u <= 0) continue;
    if (loop) u %= loop;
    if (u >= T) continue;
    const way = lanes ? lanes[k % lanes.length] : path;
    way(u, FA);
    const p = u / T, open = smooth(0, 0.16, p) * (gather ? 1 - smooth(1 - gather, 1, p) : 1);
    const r1 = rnd(k + base, 11) - 0.5, r2 = rnd(k + base, 12) - 0.5, r3 = rnd(k + base, 13);
    const x = X + FA[0] + r1 * spread * open, y = FA[1] + r2 * spread * open + Math.sin(u * (5 + 4 * r3) + r3 * 9) * 0.035 * open, z = FA[2] + (r3 - 0.5) * spread * open;
    const s = size * smooth(0, 0.07, p) * (1 - smooth(0.88, 1, p));
    if (aim) { heading(way, u, FB); put(base + k, x, y, z, FB[0], FB[1], clamp(-FB[2] * 0.45, -0.8, 0.8), s); }
    else put(base + k, x, y, z, r1 * 6 + u * (2 + 3 * r3) * tumble, u * (3 + 4 * (r2 + 0.5)) * tumble, r2 * 6 + u * (2.5 + 2 * r1) * tumble, s);
  }
}

/**
 * The notes a plane sheds: one every `every` from `t0` to `t1` on its course, each let go where the plane was, carried
 * on a little way, then left behind to turn over and sink until it is gone (`life`). They keep to the course's own
 * lane (0.12 either side of it), and none comes lower than `floor`.
 */
function wake(put, a, o) {
  const { n, path, X = 0, base = 0, t0, t1, every = 0.055, life = 1.5, floor = 0.06 } = o;
  for (let k = 0; k < n; k++) {
    const te = t0 + k * every, g = a - te;
    if (te > t1 || g <= 0 || g >= life) continue;
    path(te - 0.03, FB); path(te + 0.03, FC); path(te, FA);
    const vx = (FC[0] - FB[0]) / 0.06, vy = (FC[1] - FB[1]) / 0.06, vz = (FC[2] - FB[2]) / 0.06, sp = Math.hypot(vx, vy, vz) + 1e-6;
    const r1 = rnd(k + base, 21) - 0.5, r2 = rnd(k + base, 22) - 0.5, r3 = rnd(k + base, 23);
    const carry = 0.2 * (1 - Math.exp(-3 * g)), open = 1 - Math.exp(-3.5 * g);
    // Behind the tail, not in the wing: it leaves from a dart's length back along the way the plane is going.
    const x = X + FA[0] - (vx / sp) * 0.34 + vx * carry + r1 * 0.2 * open * (Math.abs(vz) / sp);
    const y = Math.max(floor, FA[1] - (vy / sp) * 0.34 + vy * carry + (0.05 + r2 * 0.16) * open - 0.2 * g - 0.09 * g * g + Math.sin(g * (6 + 5 * r3) + r3 * 9) * 0.03 * open);
    const z = FA[2] - (vz / sp) * 0.34 + vz * carry + r1 * 0.2 * open * (Math.abs(vx) / sp);
    put(base + k, x, y, z, r1 * 6 + g * (2 + 4 * r3), g * (4 + 5 * (r2 + 0.5)), r2 * 6 + g * (3 + 3 * r1), smooth(0, 0.09, g) * (1 - smooth(life * 0.55, life, g)));
  }
}

// ---------------------------------------------------------------- small set pieces

// Clearance: one thin post alone on its hinge, 0.28 wide at the head.
function lamp(K, x, z = ROW.a, h = 1) {
  const g = K.pop(x, z, 'lamp');
  K.put(g, K.card(poly([[-0.03, 0], [0.03, 0], [0.03, h - 0.13], [0.14, h - 0.13], [0.14, h], [-0.14, h], [-0.14, h - 0.13], [-0.03, h - 0.13]]), 'coal'));
  K.on(K.dot(g, 0.05, 0, h - 0.065, 0, 'lit', 2.6), 0.1 + rnd(Math.round(x * 7), 33) * 0.3);
}

// Clearance: a post and its arm on one hinge, the arm in the sheet in front. The arm turns about its own end and
// sweeps a circle 0.37 across, so the whole piece keeps inside the 0.76 of row a that a lamp's place allows it,
// and stands 1.21 at most: short of row b's ground.
// The starting signal: its arm stands level while the train waits, and drops `at` seconds in, lamp lit: line clear.
function signal(K, x, at) {
  const g = K.pop(x, ROW.a, 'signal');
  K.put(g, K.card(rect(0.06, 0.92), 'coal'));
  const arm = K.put(g, K.card(poly([[-0.05, -0.05], [0.36, -0.05], [0.36, 0.05], [-0.05, 0.05]]), 'cream/stripes/coal/9'), 0, 0.84, 1);
  arm.userData.turns = true;
  K.on(K.dot(g, 0.045, 0, 0.84, 1, 'lit', 2.8), at + 0.25);
  // It falls, bounces once on its stop and rests.
  K.act((a) => {
    const u = span(a, at, 0.7), fall = K.reduced ? (a >= at ? 1 : 0) : ease.out(span(u, 0, 0.55)) - 0.09 * Math.sin(Math.PI * span(u, 0.55, 0.45));
    arm.rotation.z = -0.92 * fall;
  });
  return { g, arm };
}

// Clearance: the only row in front of the track. Each tuft is under 0.4 tall,
// hinged 0.95 out and folds away from the rails, so it never nears the corridor.
function tuft(K, x, i) {
  const g = K.pop(x, ROW.f + rnd(i, 7) * 0.5, 'tuft', 1);
  const h = 0.2 + rnd(i, 8) * 0.16;
  K.put(g, K.card(poly([[-0.2, 0], [0.2, 0], [0.24, h * 0.7], [0.1, h * 0.45], [0.04, h], [-0.07, h * 0.5], [-0.2, h * 0.85]]), i % 3 ? 'night/pin/cobalt/5' : 'slate'));
}

// Clearance: between stops each row holds at most one tree per 1.3 of track and
// none is wider than 1.1; a row's tallest tree is shorter than the gap to the row behind.
function scenery(K, from, to, seed) {
  for (let x = from, i = seed * 10; x <= to + 0.01; x += 1.3, i++) {
    if (rnd(i, 1) > 0.22) {
      const r = 0.3 + rnd(i, 2) * 0.16;
      K.put(K.pop(x + (rnd(i, 3) - 0.5) * 0.2, ROW.b, 'tree'), K.card(tree(r, 0.42 + rnd(i, 4) * 0.4), ['night/scales/cobalt/3', 'slate/scales/night/3', 'cobalt/dots/sky/4'][i % 3]));
    }
    if (rnd(i, 5) > 0.18) {
      const h = 2.1 + rnd(i, 6) * 1.1;
      K.put(K.pop(x + 0.35 + (rnd(i, 7) - 0.5) * 0.2, ROW.c - 0.2, 'pine'), K.card(pine(0.85 + rnd(i, 8) * 0.2, h, h > 2.7 ? 4 : 3), i % 2 ? 'night/pin/cobalt/4' : 'slate/pin/night/4'));
    }
    if (rnd(i, 9) > 0.55) K.put(K.pop(x - 0.4, ROW.a, 'bush'), K.card(dome(0.56, 0.3), 'night/dots/cobalt/5'));
    if (i % 2) tuft(K, x, i);
  }
}

// ---------------------------------------------------------------- the stops
// Each builder gets the stop's x and its data, and returns the point the
// camera should keep sharp there: [dx, y, z].

// Clearance: the name board (row a) is 1.1 tall and the hall behind it is
// hinged 1.35 back; the hall is 1.8 tall and the pines are hinged 2.3 behind it.
// The round trees flank the hall, outside its eaves.
function depart(K, X, s) {
  const b = K.pop(X, ROW.a, 'name board');
  K.put(b, K.card(rect(0.07, 0.56, -1.08), 'coal'));
  K.put(b, K.card(rect(0.07, 0.56, 1.08), 'coal'));
  K.put(b, K.sign(2.7, 0.58, 'cream', (g, W, H, px) => {
    g.strokeStyle = C.gold; g.lineWidth = px * 0.02; g.strokeRect(px * 0.05, px * 0.05, W - px * 0.1, H - px * 0.1);
    g.fillStyle = C.coal; write(g, s.sign || 'Wrapped', W / 2, H * 0.43, W * 0.86, px * 0.28, 400, FONT.display);
    g.fillStyle = C.rust; write(g, (s.sub || '').toUpperCase(), W / 2, H * 0.8, W * 0.86, px * 0.092, 600, FONT.mono);
  }), 0, 0.5, 1);
  // The act: the hall's windows come on one at a time down its length, then the starting signal drops.
  lamp(K, X - 2.1);
  const sig = signal(K, X + 2.1, 2.5);
  // (Touched, the arm goes back up to danger and drops again.)
  K.touch('signal', [2.1, 1.05, ROW.a], { pop: sig.g, burst: false, fn: (u) => { if (u < 1.5) sig.arm.rotation.z = -0.92 * (u < 0.4 ? 1 - ease.out(u / 0.4) : ease.out(span(u, 0.55, 0.4)) - 0.09 * Math.sin(Math.PI * span(u, 0.95, 0.35))); } });
  K.touch('board', [0, 1.2, ROW.a], { pop: b });

  const hall = K.pop(X, ROW.b, 'station hall');
  const wx = [-1.1, -0.55, 0, 0.55, 1.1], wins = wx.map((x) => arch(0.3, 0.58, x, 0.26));
  wx.forEach((x, i) => K.on(K.lit(hall, 0.38, 0.62, x, 0.24), 0.4 + i * 0.2));
  K.put(hall, K.card(punch(gable(3, 1.15, 0.62, 0.14), wins), 'cream/pin/slate/4'));
  K.put(hall, K.card(rect(3.3, 0.09, 0, 1.15), 'coal'), 0, 0, 1);
  K.put(hall, K.card(disc(0.17, 0, 1.46), 'gold'), 0, 0, 1);
  K.touch('hall', [0, 1.85, ROW.b], { pop: hall });

  K.put(K.pop(X - 2.3, ROW.b, 'tree'), K.card(tree(0.42, 0.5), 'night/scales/cobalt/3'));
  K.put(K.pop(X + 2.3, ROW.b, 'tree'), K.card(tree(0.36, 0.62), 'slate/scales/night/3'));
  [[-2.2, 2.5], [-0.75, 3.1], [0.8, 2.3], [2.2, 2.8]].forEach(([x, h], i) => K.put(K.pop(X + x, ROW.c - 0.2, 'pine'), K.card(pine(1.05, h, h > 2.7 ? 4 : 3), i % 2 ? 'slate/pin/night/4' : 'night/pin/cobalt/4')));
  tuft(K, X - 1.5, 1); tuft(K, X + 1.2, 2);

  // …and once the line is clear the cards themselves leave: out from behind the hall, up over its roof (2.2 at the
  // lowest, the ridge is 1.8), across the line high over the train and away down it, one after another.
  const out = K.airway('cards leaving', course([[0, -0.3, 0.5, -3.05], [0.55, -0.2, 2.3, -3.0], [1.1, 0.5, 2.8, -2.2], [1.9, 2.4, 2.35, -0.7], [2.8, 5.2, 2.5, 0.1], [3.8, 9.5, 3.4, 0.6]]), 0, 3.8, 0.3, 0.3);
  K.flock(48, 'slip', (a, t, put) => flow(put, a, { n: 48, path: out, T: 3.8, X, from: 2.9, every: 0.13, spread: 0.3, gather: 0, tumble: 0.42, loop: 48 * 0.13 }));
  return [0, 0.9, ROW.a];
}

// Clearance: twelve towers share row b, 0.4 apart and 0.32 wide; the tallest
// (with its pennant) is 2.3 and the sun behind is hinged 2.7 further back. The
// month strip in row a is 0.28 tall.
function volume(K, X, s) {
  const months = s.months || new Array(12).fill(0.5);
  const strip = K.pop(X, ROW.a, 'month strip');
  K.put(strip, K.sign(4.8, 0.28, 'coal', (g, W, H, px) => {
    'JFMAMJJASOND'.split('').forEach((ch, m) => {
      g.fillStyle = m === s.peak ? C.gold : C.cream;
      write(g, ch, W / 2 + (m - 5.5) * 0.4 * px, H * 0.54, px * 0.3, px * 0.15, 500, FONT.mono);
    });
  }));
  // The act: the year fills in. Month by month, January first, each tower's windows light from the street up as
  // the figure above counts; the best month, lit brightest, then runs its pennant up; and the sun rises last.
  months.forEach((v, m) => {
    const h = 0.55 + 1.4 * clamp(v), g = K.pop(X + (m - 5.5) * 0.4, ROW.b, 'month tower');
    const holes = [];
    for (let y = 0.2; y < h - 0.24; y += 0.3) holes.push(rect(0.12, 0.15, 0, y));
    K.climb(K.lit(g, 0.2, h - 0.3, 0, 0.12, 0, 'lit', m === s.peak ? 2.6 : 1.5), 0.35 + m * 0.11);
    K.put(g, K.card(punch(rect(0.32, h), holes), m === s.peak ? 'gold' : ['cream', 'coal/pin/slate/6', 'slate', 'cream/bars/slate/5'][m % 4]));
    K.touch('m' + m, [(m - 5.5) * 0.4, h + 0.1, ROW.b], { pop: g });
    if (m === s.peak) {
      K.put(g, K.card(rect(0.03, 0.32, 0, h), 'bone'), 0, 0, 1);
      const flag = K.put(g, K.card(poly([[0.015, h + 0.17], [0.2, h + 0.245], [0.015, h + 0.32]]), 'orange'), 0, 0, 2);
      // (It only ever sits lower on its pole than where it was cut.)
      K.act((a) => { flag.position.y = K.reduced ? 0 : -0.15 * (1 - ease.out(span(a, 1.9, 0.6))); });
    }
  });
  const sun = K.pop(X, ROW.c - 0.7, 'sun', -1, 1.75);
  K.put(sun, K.card(dome(4.6, 2.5), 'orange/bars/rust/1.3'));
  K.put(sun, K.card(dome(3, 1.62), 'gold'), 0, 0, 1);
  K.touch('sun', [-1.95, 1.55, ROW.c - 0.7], { pop: sun });
  tuft(K, X - 2.2, 3); tuft(K, X + 0.4, 4); tuft(K, X + 2.4, 5);

  // …and the money goes by: a ribbon of notes down the street in front of the towers, riding as high as each month
  // stood (half a unit out from their faces), then off down the line.
  const ride = [[0, -2.6, 0.4, -1.95]];
  months.forEach((v, m) => ride.push([0.5 + m * 0.2, (m - 5.5) * 0.4, 0.55 + 1.4 * clamp(v) + 0.44, -1.95]));
  ride.push([3.25, 3.0, 1.15, -1.85], [4.3, 5.4, 2.0, -0.6], [5.4, 9.0, 3.1, 0.4]);
  const river = K.airway('notes down the street', course(ride), 0, 5.4, 0.22, 0.2);
  K.flock(64, 'bill', (a, t, put) => flow(put, a, { n: 64, path: river, T: 5.4, X, from: 0.5, every: 0.105, spread: 0.16, gather: 0, loop: 64 * 0.105 }));
  return [0, 1.3, ROW.b];
}

// Clearance: the star, the posts, the frame and the board are four parallel
// sheets on one hinge in row b; the star turns in the back sheet and stays above
// the hinge line. They reach 2.45 back. The inner pinwheels are hinged 3.5 behind
// the board; the outer ones stand clear of its width. Bunting and footlights
// share row a without overlapping in x (the bunting's poles are outside the lights).
function spike(K, X, s) {
  // The act: a show. The star behind the board is spun and left to slow, the footlights catch one by one, the
  // pinwheels spring up after the board and whirl, and rounds of sparks go up from behind it: two close together,
  // then one every couple of seconds for as long as the train stands there.
  const b = K.pop(X, ROW.b, 'billboard');
  const burst = K.spin(K.put(b, K.card(star(1.15, 0.86, 14), 'gold'), 0, 1.25, 0), 0.12, (a) => 1 + 20 * smooth(0.2, 0.5, a) * Math.exp(-Math.max(0, a - 0.5) * 1.2));
  // (Touched, the star is spun again.)
  K.touch('board', [0, 1.3, ROW.b], { pop: b, fn: (u, dt) => { burst.rotation.z += 2.6 * Math.exp(-1.5 * u) * dt; } });
  // Sparks are light on the star's own sheet, behind the posts and the board. Each is hung where it ends (1.45
  // from the star's middle, never under 22° from level) and only ever flies between there and the middle, so the
  // hinge's strip as built holds all of it: 2.7 back, still short of the inner pinwheels' ground.
  const sparks = [];
  for (let r = 0; r < 2; r++) for (let k = 0; k < 9; k++) {
    const ang = (22 + (k + r * 0.5) * 16) / DEG, c = Math.cos(ang), sn = Math.sin(ang);
    sparks.push({ m: K.dot(b, 0.042, c * 1.45, 1.25 + sn * 1.45, 0, 'lit', 3.2), c, sn, r });
  }
  // The rounds: 1.05 s in, 2.75, and then one every 2.3 s.
  const when = (m) => (m ? 2.75 + (m - 1) * 2.3 : 1.05);
  // The latest round to have gone by `a`, of those that fall to hand `j` when `of` hands take the rounds in turn.
  const turn = (a, j, of) => { let m = j; while (when(m + of) <= a) m += of; return m; };
  K.act((a) => {
    for (const q of sparks) {
      const u = span(a, when(turn(a, q.r, 2)), 1.15), d = lerp(0.55, 1.45, ease.out(u));
      q.m.visible = !K.reduced && u > 0 && u < 1;
      q.m.position.x = q.c * d;
      q.m.position.y = 1.25 + q.sn * d - 0.22 * u * u;          // they hang, and begin to fall
      q.m.scale.setScalar(1.3 * (1 - u * u) + 0.01);
    }
  });
  K.put(b, K.card(rect(0.09, 0.76, -1.05), 'coal'), 0, 0, 1);
  K.put(b, K.card(rect(0.09, 0.76, 1.05), 'coal'), 0, 0, 1);
  K.put(b, K.card(rect(3.08, 1.38, 0, 0.53), 'gold'), 0, 0, 2);
  K.put(b, K.sign(2.9, 1.2, 'cream', (g, W, H, px) => {
    g.fillStyle = C.rust; write(g, 'BIGGEST DAY', W / 2, H * 0.17, W * 0.8, px * 0.12, 600, FONT.mono);
    g.fillStyle = C.coal; write(g, s.date || '', W / 2, H * 0.58, W * 0.88, px * 0.72, 400, FONT.display);
    g.fillStyle = C.gold; g.fillRect(W * 0.38, H * 0.9, W * 0.24, px * 0.014);
  }), 0, 0.62, 3);

  [-0.9, 0, 0.9].forEach((x) => {
    const g = K.pop(X + x, ROW.a, 'footlight');
    if (!x) K.touch('lights', [0, 0.3, ROW.a], { pop: g });
    K.put(g, K.card(poly([[-0.1, 0], [0.1, 0], [0.06, 0.15], [-0.06, 0.15]]), 'coal'));
    K.on(K.dot(g, 0.04, 0, 0.09, 0, 'cream', 2.4), 0.25 + (x + 0.9) * 0.14);
  });
  for (const side of [-1, 1]) {
    const g = K.pop(X + side * 2.2, ROW.a, 'bunting');
    K.put(g, K.card(rect(0.05, 1.1, -0.55), 'coal'));
    K.put(g, K.card(rect(0.05, 1.1, 0.55), 'coal'));
    K.put(g, K.card(slung(-0.55, 0.55, 1.06, 0.16, 0.03, 0.15, 8), side < 0 ? 'orange/stripes/cream/6' : 'cobalt/stripes/cream/6'), 0, 0, 1);
  }
  const wheels = [];
  [[-2.35, ROW.c - 1.1, 2.2, 'orange'], [2.35, ROW.c - 1.1, 2.5, 'cobalt'], [-1, ROW.c - 1.2, 3, 'cream'], [1.05, ROW.c - 1.2, 2.7, 'orange']].forEach(([x, z, h, ink], i) => {
    const up = 0.55 + [0, 3, 1, 2][i] * 0.22;                    // outside in, one side then the other
    const g = K.pop(X + x, z, 'pinwheel', -1, up);
    K.put(g, K.card(rect(0.045, h), 'bone'));
    wheels.push([K.spin(K.put(g, K.card(pinwheel(0.48), `${ink}/diag/${ink === 'cream' ? 'gold' : 'cream'}/3`), 0, h, 1), (i % 2 ? -1 : 1) * (0.9 + i * 0.2), (a) => 1 + 5 * Math.exp(-Math.max(0, a - up - 0.6) * 0.9)), i % 2 ? -1 : 1]);
    // (Touched, all four are blown round again.)
    if (i === 2) K.touch('wheel', [x, h + 0.1, z], { pop: g, fn: (u, dt) => { for (const [m, d] of wheels) m.rotation.z += d * 9 * Math.exp(-1.3 * u) * dt; } });
  });
  tuft(K, X - 2.3, 6); tuft(K, X + 1.6, 7);

  // …and with each round of sparks a salvo of notes goes up from behind the board: straight up at first (they are
  // over the star and its sparks, 2.9, before they come forward of it), fanning out, then turning over all the way down in
  // front of it, and gone before they reach the footlights.
  const shot = (k, g, o) => {
    const r1 = rnd(k, 41) * 2 - 1, r2 = rnd(k, 42), r3 = rnd(k, 43);
    o[0] = r1 * 1.85 * (1 - Math.exp(-2.2 * g));
    o[1] = 0.7 + (2.6 + 0.7 * r3) * (1 - Math.exp(-3.4 * g)) - 0.4 * Math.pow(Math.max(0, g - 0.6), 1.6);
    o[2] = -3.05 + (1.3 + 0.5 * r2) * smooth(0.5, 1.9, g);
    return o;
  };
  K.airway('a salvo of notes', (t, o) => shot(7, t, o), 0, 3.2, 0.2, 0.3);
  // (Three hands of 36 notes take the rounds in turn: a hand is in the air 3.4 s at most, and is next wanted 6.3 s on.)
  K.flock(108, 'bill', (a, t, put) => {
    for (let k = 0; k < 108; k++) {
      const tt = a - rnd(k, 44) * 0.22, m = turn(tt, (k / 36) | 0, 3), g = tt - when(m);
      if (g <= 0 || g >= 3.2) continue;
      shot(k + 211 * m, g, FA);
      const r1 = rnd(k, 45) - 0.5, r2 = rnd(k, 46);
      put(k, X + FA[0], FA[1] + Math.sin(g * (5 + 4 * r2) + k) * 0.04, FA[2], r1 * 6 + g * (2 + 3 * r2), g * (4 + 4 * r2), r1 * 4 + g * 3, smooth(0, 0.1, g) * (1 - smooth(2.3, 3.2, g)));
    }
  });
  return [0, 1.25, ROW.b];
}

// Clearance: three fronts share row b, 1.72 apart and 1.5 wide, under 1.95
// tall. The two taller blocks are hinged 2.5 behind them and do not overlap each
// other. Street lamps stand in row a between the fronts' doors.
function vendors(K, X, s) {
  const shops = s.shops || [];
  const fronts = [
    { wall: poly([[-0.75, 0], [0.75, 0], [0.75, 1.42], [0.5, 1.42], [0.5, 1.58], [-0.5, 1.58], [-0.5, 1.42], [-0.75, 1.42]]), paper: 'cream/brick/slate/3', awn: 'orange/stripes/cream/6', board: 'coal', ink: C.cream },
    { wall: gable(1.5, 1.32, 0.55), paper: 'coal/pin/slate/5', awn: 'cream/stripes/cobalt/6', board: 'cream', ink: C.coal },
    { wall: poly([[-0.75, 0], [0.75, 0], [0.75, 1.36], [0.42, 1.36], [0.3, 1.72], [-0.3, 1.72], [-0.42, 1.36], [-0.75, 1.36]]), paper: 'cobalt/dots/sky/4', awn: 'gold/stripes/cream/6', board: 'coal', ink: C.gold },
  ];
  // The act: the street opens for business in the order the money went. The front that took the most stands up
  // first and burns brightest, then the next, and the next; the blocks behind follow, and each one's lights catch
  // as it stands.
  fronts.forEach((f, i) => {
    const up = 0.15 + i * 0.36;
    const g = K.pop(X + (i - 1) * 1.72, ROW.b, 'shopfront', -1, up);
    K.on(K.lit(g, 1.24, 0.84, 0, 0.04, 0, 'lit', i === 0 ? 2.5 : 1.5), up + 0.8);
    K.put(g, K.card(punch(f.wall, [rect(0.64, 0.5, -0.3, 0.26), rect(0.3, 0.74, 0.46, 0.06)]), f.paper));
    K.put(g, K.card(awning(1.36, 0.14, 6), f.awn), 0, 0.96, 1);
    K.put(g, K.sign(1.3, 0.24, f.board, (c, W, H, px) => {
      c.fillStyle = f.ink; write(c, (shops[i] || 'Open').toUpperCase(), W / 2, H * 0.54, W * 0.88, px * 0.13, 600, FONT.mono);
    }), 0, 1.0, 2);
    K.touch('shop' + i, [(i - 1) * 1.72, 1.7, ROW.b], { pop: g });
  });
  lamp(K, X - 0.86); lamp(K, X + 0.86);
  [[-0.86, 2.75, 'slate/pin/night/5', 3], [0.86, 2.5, 'cream/bars/slate/4', 4]].forEach(([x, h, spec, k]) => {
    const up = 0.15 + k * 0.36;
    const g = K.pop(X + x, ROW.c - 0.2, 'block', -1, up);
    const holes = [];
    for (let r = 0; r * 0.42 + 0.9 < h - 0.3; r++) for (let q = -1; q <= 1; q++) if (rnd(k * 9 + r, q + 2) > 0.3) holes.push(rect(0.16, 0.24, q * 0.36, 0.9 + r * 0.42));
    K.climb(K.lit(g, 1.0, h - 1.1, 0, 0.84), up + 0.75, 0.9);
    K.put(g, K.card(punch(rect(1.24, h), holes), spec));
    if (shops[k]) K.touch('shop' + k, [x, h + 0.42, ROW.c - 0.2], { pop: g });
    if (shops[k]) {
      K.put(g, K.card(rect(0.05, 0.1, -0.4, h), 'coal'), 0, 0, 1);
      K.put(g, K.card(rect(0.05, 0.1, 0.4, h), 'coal'), 0, 0, 1);
      K.put(g, K.sign(1.16, 0.26, 'coal', (c, W, H, px) => {
        c.fillStyle = C.gold; write(c, shops[k].toUpperCase(), W / 2, H * 0.54, W * 0.88, px * 0.14, 600, FONT.mono);
      }), 0, h + 0.08, 2);
    }
  });
  tuft(K, X - 2.5, 8); tuft(K, X + 2.2, 9);

  // …and they are paid: from each coach of the train a line of notes goes up over the street lamps (1.75 at the top
  // of its arc, the lamps are 1.0) and in at a shop's door, the most to the front that took the most.
  const pay = [[-1.125, -1.26, 40, 0.085], [-0.075, 0.46, 26, 0.13], [1.05, 2.18, 16, 0.21]].map(([sx, tx, n, every], i) => ({
    n, every, from: 1.1 + i * 0.36,
    path: K.airway('notes to a shop', course([[0, sx, 0.84, -0.05], [0.85, (sx + tx) / 2, 1.75, -1.1], [1.7, tx, 0.46, -2.1]]), 0, 1.7, 0.14, 0.3),
  }));
  K.flock(82, 'bill', (a, t, put) => {
    let base = 0;
    for (const p of pay) { flow(put, a, { n: p.n, path: p.path, T: 1.7, X, base, from: p.from, every: p.every, spread: 0.13, gather: 0.3, loop: p.n * p.every }); base += p.n; }
  });
  return [0, 1, ROW.b];
}

// Clearance: the terminal and the finger-post share row b side by side (the post is the tallest at 2.0); the tower,
// the hangar and the windsock share row c, hinged 2.3 behind them. The runway is printed on the page between row
// a's lights (0.12 tall) and the terminal: a lane 1.2 wide that nothing stands in or folds into further than the
// lights' own height. The planes are loose paper (see "What flies"): they come in from down the line, high over the
// track, turn onto the runway's middle and land along it, 0.6 across in a lane of 1.2.
function airfield(K, X, s) {
  const places = s.places || [];
  const post = K.pop(X + 1.75, ROW.b, 'finger-post');
  K.touch('post', [1.75, 2.05, ROW.b], { pop: post });
  K.put(post, K.card(rect(0.08, 2), 'bone'));
  places.slice(0, 3).forEach((p, i) => {
    const dir = i % 2 ? -1 : 1;
    K.put(post, K.printed(arm(1.6, 0.3, dir), [-0.8, 0, 1.6, 0.3], i === 0 ? 'gold' : 'cream', (g, W, H, px) => {
      g.fillStyle = C.coal;
      write(g, `${String(p.name).toUpperCase()}  ${num(p.miles)} MI`, W / 2 - dir * px * 0.06, H * 0.54, W * 0.8, px * 0.13, 600, FONT.mono);
    }), dir * 0.1, 1.62 - i * 0.4, 1);
  });

  // The act: the field comes alive. The terminal's windows catch down its length, the tower's cab lights and its
  // beacon starts to turn over, the runway lights catch and then run, one swelling after another, the way approach
  // lights do; and the planes come home with the year's money streaming off them: two land, one after the other,
  // and roll out in front of the terminal, and the third comes down the runway low and goes round again, and again
  // for as long as the train stands there.
  const term = K.pop(X - 1.05, ROW.b, 'terminal');
  const wxs = [-1.35, -1.05, -0.75, -0.45, 0.45, 0.75, 1.05, 1.35];
  wxs.forEach((x, i) => K.on(K.lit(term, 0.24, 0.24, x, 0.32), 0.3 + i * 0.09));
  [-0.15, 0.15].forEach((x) => K.on(K.lit(term, 0.26, 0.5, x, 0.04, 0, 'lit', 2), 0.75));
  K.put(term, K.card(punch(poly([[-1.65, 0], [1.65, 0], [1.65, 0.7], [1.05, 0.7], [0.9, 0.98], [-0.9, 0.98], [-1.05, 0.7], [-1.65, 0.7]]),
    [...wxs.map((x) => rect(0.18, 0.18, x, 0.35)), arch(0.2, 0.46, -0.15, 0.05), arch(0.2, 0.46, 0.15, 0.05)]), 'cream/bars/slate/3'));
  K.put(term, K.card(rect(3.4, 0.06, 0, 0.64), 'coal'), 0, 0, 1);
  K.put(term, K.sign(1.5, 0.2, 'coal', (g, W, H, px) => { g.fillStyle = C.gold; write(g, 'A R R I V A L S', W / 2, H * 0.56, W * 0.84, px * 0.11, 600, FONT.mono); }), 0, 0.74, 1);
  K.touch('term', [-1.05, 1.1, ROW.b], { pop: term });

  const tower = K.pop(X - 1.35, ROW.c - 0.4, 'control tower');
  K.touch('tower', [-1.35, 3.0, ROW.c - 0.4], { pop: tower });
  const cab = [-0.34, 0, 0.34].map((x) => rect(0.24, 0.3, x, 2.5));
  K.on(K.lit(tower, 1.0, 0.34, 0, 2.48, 0, 'lit', 1.7), 0.3);
  K.put(tower, K.card(punch(poly([[-0.24, 0], [0.24, 0], [0.24, 2.3], [0.56, 2.42], [0.62, 2.92], [0.05, 2.92], [0.05, 3.25], [-0.05, 3.25], [-0.05, 2.92], [-0.62, 2.92], [-0.56, 2.42], [-0.24, 2.3]]), cab), 'cream/bars/slate/3'));
  const beacon = K.dot(tower, 0.035, 0, 3.2, 0, 'lit', 3);
  K.act((a, t) => { beacon.scale.setScalar(K.reduced ? 1 : smooth(0.3, 0.6, a) * (0.55 + 1.1 * Math.pow(0.5 + 0.5 * Math.sin(t * 3.4), 4))); });

  const hangar = K.pop(X + 1.35, ROW.c - 0.4, 'hangar');
  K.touch('hangar', [1.35, 1.3, ROW.c - 0.4], { pop: hangar });
  K.lit(hangar, 1.2, 0.8, 0, 0.04, 0, 'lit', 1.0);
  K.put(hangar, K.card(punch(dome(2.2, 1.15), [arch(1.2, 0.82, 0, 0.05)]), 'slate/bars/night/3'));

  const sock = K.pop(X + 3.1, ROW.c - 0.4, 'windsock');
  K.put(sock, K.card(rect(0.05, 1.5), 'bone'));
  K.sway(K.put(sock, K.card(poly([[0, -0.1], [0.46, -0.05], [0.46, 0.05], [0, 0.1]]), 'orange/stripes/cream/7'), 0.03, 1.38, 1), 0.16, 1.3);

  // The runway: printed on the page (it lies under the hinges' own height, so a light folded down lies over it).
  const RZ = -1.75, [rc, rg] = canvas2d(1240, 184, true);
  rg.fillStyle = C.night; rg.fillRect(0, 0, 1240, 184);
  rg.fillStyle = C.cream;
  rg.fillRect(0, 9, 1240, 4); rg.fillRect(0, 171, 1240, 4);
  for (let x = 150; x < 1010; x += 100) rg.fillRect(x, 88, 52, 8);                       // the centre line
  for (let y = 26; y < 160; y += 22) rg.fillRect(1120, y, 86, 10);                        // the threshold, at the end they land from
  for (const x of [1030, 940]) { rg.fillRect(x, 40, 44, 22); rg.fillRect(x, 122, 44, 22); }   // where they touch down
  fibre(rg, 1240, 184, 0.8);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.92), K.std({ map: sheetTex(K, rc) }));
  strip.rotation.x = -HALF;
  strip.position.set(X + 0.1, 0.016, RZ);
  strip.receiveShadow = true;
  K.print(strip, X + 0.1, RZ);

  [-2, -1, 0, 1, 2].forEach((k) => {
    const g = K.pop(X + k * 1.05, ROW.a, 'runway light');
    K.put(g, K.card(rect(0.1, 0.12), 'coal'));
    const m = K.on(K.dot(g, 0.034, 0, 0.07, 0, 'sky', 2.6), 0.2 + (k + 2) * 0.1);
    K.act((a, t) => { m.scale.setScalar(K.reduced ? 1 : 1 + 1.1 * smooth(1.0, 1.6, a) * Math.pow(Math.max(0, Math.cos(Math.PI * ((((t * 0.8 - (k + 2) / 5) % 1) + 1) % 1 - 0.5))), 6)); });
  });

  // The planes. A dart on the ground rides on its keel, 0.13 up. (Where each rolls out, a dart's length and more
  // lies between it and the one ahead; the third passes 0.6 over their backs.)
  const G = 0.133, land = (t, stop, hi) => course([
    [t, 10.5, hi, 0.9], [t + 1.4, 7.2, hi - 1.3, 0.5], [t + 2.6, 4.9, 1.45, -0.9], [t + 3.4, 3.45, 0.62, RZ],
    [t + 4.0, 2.35, G, RZ, [1, 0, 1]], [t + 5.8, stop, G, RZ, 0]]);
  const flights = [
    { path: land(1.6, -0.75, 3.9), down: 5.6, rest: 7.4 },
    { path: land(3.4, 0.75, 4.1), down: 7.4, rest: 9.2 },
    { path: course([[5.2, 10.5, 3.6, 0.7], [6.6, 7.0, 2.4, 0.3], [7.8, 4.6, 1.5, -1.0], [8.6, 3.0, 1.0, RZ], [9.4, 0.9, 0.82, RZ], [10.2, -1.2, 0.95, RZ],
      [11.0, -2.9, 1.7, -0.9], [11.9, -3.6, 2.8, 1.0], [13.0, -2.4, 4.2, 4.5], [14.2, 1.0, 5.6, 9.0]]), down: 0, rest: 0 },
  ];
  flights.forEach((f, i) => K.airway(`plane ${i + 1}`, f.path, f.path.t0, f.path.t1, 0.36, 0.1));
  // Round again: once its course is flown the one that does not land is out of sight for 0.6 s and then on it anew.
  const again = (a, p) => (a < p.t1 ? a : p.t0 + ((a - p.t0) % (p.t1 - p.t0 + 0.6)));
  K.flock(3, 'dart', (a, t, put) => {
    flights.forEach((f, i) => {
      const p = f.path, u = K.reduced ? 99 : f.rest ? a : again(a, p);
      if (u <= p.t0 || (!f.rest && u >= p.t1)) return;
      p(u, FA);
      const x = X + FA[0], y = FA[1], z = FA[2], air = smooth(G + 0.02, G + 0.4, y);
      heading(p, Math.min(u, f.rest ? f.rest - 0.25 : p.t1 - 0.1), FB);
      // It flares as it comes over the threshold, sits down, and noses over a breath as it runs out.
      const flare = f.down ? 0.2 * smooth(f.down - 1.1, f.down - 0.15, u) * (1 - smooth(f.down, f.down + 0.5, u)) : 0;
      put(i, x, y, z, FB[0], FB[1] * air + flare, clamp(-FB[2] * 0.5, -0.75, 0.75) * air, smooth(p.t0, p.t0 + 0.5, u) * (f.rest ? 1 : 1 - smooth(p.t1 - 0.8, p.t1, u)));
    });
  }, true);
  K.flock(330, 'bill', (a, t, put) => {
    if (K.reduced) return;
    flights.forEach((f, i) => wake(put, f.rest ? a : again(a, f.path), { n: 110, base: i * 110, path: f.path, X, t0: f.path.t0 + 0.3, t1: f.rest ? f.rest - 0.9 : f.path.t1 - 0.9, every: f.rest ? 0.05 : 0.075, life: 1.5, floor: 0.05 }));
  });
  tuft(K, X - 2.4, 10); tuft(K, X + 2.6, 11);
  return [0.5, 0.9, ROW.b];
}

// Clearance: the works and its three cogs are sheets on one hinge in row b (the
// big cogs share a sheet and are further apart than their radii; the small one
// turns in the sheet in front). It reaches 1.6 back. The stacks are hinged 2.3
// behind it, 1.6 apart, each with its smoke on its own sheets. The telegraph
// (row a) is one piece: three poles, their wires in front, the pulses in front of those.
function works(K, X) {
  // The act: the shift starts. The windows come on down the shop floor, the cogs are thrown into gear together
  // (fast, then down to their working speed, in mesh throughout), the stacks go up behind and the first pulses
  // leave on the wire.
  const f = K.pop(X - 0.1, ROW.b, 'works');
  const wxs = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25], wins = wxs.map((x) => rect(0.26, 0.26, x, 0.16));
  wxs.forEach((x, i) => K.on(K.lit(f, 0.32, 0.32, x, 0.13), 0.3 + i * 0.13));
  K.put(f, K.card(punch(sawtooth(3.2, 1.2, 4, 0.36), wins), 'coal/brick/slate/3'));
  const gear = (a) => smooth(0.25, 1.0, a) * (1 + 3.4 * Math.exp(-Math.max(0, a - 1.0) * 1.1));
  const train = [
    [K.spin(K.put(f, K.card(cog(0.38, 10), 'gold'), -0.92, 0.8, 1), 0.5, gear), 0.5],
    [K.spin(K.put(f, K.card(cog(0.42, 12), 'cobalt/pin/sky/5'), 0.66, 0.8, 1), 0.5 * (10 / 12), gear), 0.5 * (10 / 12)],
    [K.spin(K.put(f, K.card(cog(0.28, 8), 'cream'), -0.16, 0.76, 2), -0.5 * (10 / 8), gear), -0.5 * (10 / 8)],
  ];
  // (Touched, the gears are run up again, still in mesh: each by its own ratio.)
  K.touch('cogs', [-0.92, 1.3, ROW.b], { pop: f, fn: (u, dt) => { for (const [m, v] of train) m.rotation.z += v * 7 * Math.exp(-1.2 * u) * dt; } });
  K.touch('cog2', [0.66, 1.35, ROW.b], { pop: f, fn: (u, dt) => { for (const [m, v] of train) m.rotation.z -= v * 7 * Math.exp(-1.2 * u) * dt; } });

  [[-1.15, 2.7], [0.45, 2.3]].forEach(([x, h], i) => {
    const g = K.pop(X + x, ROW.c - 0.2, 'stack', -1, 0.8 + i * 0.35);
    if (!i) K.touch('stack', [x, h + 0.2, ROW.c - 0.2], { pop: g });
    K.put(g, K.card(poly([[-0.22, 0], [0.22, 0], [0.16, h], [-0.16, h]]), 'cream/bars/rust/2.5'));
    K.sway(K.put(g, K.card(blob(0.26, 7), 'bone'), 0.14, h + 0.24, 1), 0.2, 0.5, i);
    K.sway(K.put(g, K.card(blob(0.18, 6), 'cream'), 0.44, h + 0.62, 2), 0.3, 0.6, i + 2);
  });

  const t = K.pop(X, ROW.a, 'telegraph');
  K.touch('wire', [1.15, 0.95, ROW.a], { pop: t });
  const wires = [];
  for (const x of [-2.3, 0, 2.3]) {
    K.put(t, K.card(rect(0.05, 1, x), 'coal'));
    K.put(t, K.card(rect(0.42, 0.05, x, 0.85), 'coal'), 0, 0, 1);
  }
  for (const [a, b] of [[-2.3, 0], [0, 2.3]]) {
    K.put(t, K.card(slung(a, b, WIRE, 0.18, 0.018), 'bone', 0.016), 0, 0, 2);
    // A payment is a pulse on the wire.
    for (let k = 0; k < 2; k++) wires.push({ m: K.dot(t, 0.032, 0, 0, 2, 'lit', 3), a, b, ph: k / 2 + (a < 0 ? 0 : 0.27) });
  }
  K.wires = wires;
  K.wireStop = Math.round(X / GAP);
  tuft(K, X - 1.2, 12); tuft(K, X + 1.7, 13);

  // …and the agents go out: small darts off the back of the roof, one every seventh of a second, up over the works
  // (2.3 where they cross it, the roof's teeth are 1.56), high over the wire and the line, and away on five
  // headings between straight out and down the line. Nobody sends them.
  const lanes = [[1.2, 2.5, 5.6], [3.2, 2.8, 5.2], [5.4, 3.0, 4.0], [7.2, 3.2, 2.4], [8.6, 3.4, 0.7]].map(([ex, ey, ez], i) =>
    K.airway('an agent', course([[0, -0.9 + i * 0.45, 0.8, -2.85], [0.55, -0.8 + i * 0.45, 2.1, -2.8], [1.05, -0.4 + i * 0.5, 2.35, -1.9], [1.8, 0.2 + i * 0.7, 2.05, -0.2], [3.4, ex, ey, ez]]), 0, 3.4, 0.24, 0.3));
  K.flock(60, 'dart', (a, t, put) => flow(put, a, { n: 60, lanes, T: 3.4, X, from: 1.3, every: 0.14, spread: 0.1, gather: 0, aim: true, size: 0.4, loop: 60 * 0.14 }));
  return [-0.1, 1, ROW.b];
}

// Clearance: four houses share row b in two pairs either side of the square, no
// taller than 1.75; the tower is hinged 2.3 behind them. Its rim, face, two hands
// and hub are five parallel sheets, each hand turning in its own.
function clock(K, X, s) {
  // The act: the tower stands first and its hands run round to the hour; while they do the square's houses stand
  // up one by one and light, and as the hands arrive the tower's own windows come on.
  const TZ = ROW.c - 0.35, tw = K.pop(X, TZ, 'clock tower');
  // (Touched, the hands go twice round and come back to the hour.)
  K.touch('tower', [0, 3.2, TZ], { pop: tw, fn: (u) => { K.hands.extra = TAU * 2 * ease.inOut(clamp(u / 2.4)); } });
  K.on(K.lit(tw, 0.4, 1.3, 0, 0.4), 2.5);
  K.put(tw, K.card(punch(poly([[-0.45, 0], [0.45, 0], [0.45, 2.05], [0.62, 2.05], [0.62, 3.06], [0.36, 3.06], [0, 3.62], [-0.36, 3.06], [-0.62, 3.06], [-0.62, 2.05], [-0.45, 2.05]]), [arch(0.22, 0.46, 0, 0.5), arch(0.22, 0.46, 0, 1.2)]), 'cream/brick/slate/3'));
  K.put(tw, K.card(disc(0.5, 0, 2.56), 'gold'), 0, 0, 1);
  K.put(tw, K.printed(disc(0.43), [-0.43, -0.43, 0.86, 0.86], 'bone', (g, W, H) => {
    g.translate(W / 2, H / 2);
    g.fillStyle = C.coal;
    for (let i = 0; i < 12; i++) { g.save(); g.rotate((i * TAU) / 12); g.fillRect(-W * (i % 3 ? 0.012 : 0.022), -H * 0.46, W * (i % 3 ? 0.024 : 0.044), H * (i % 3 ? 0.07 : 0.12)); g.restore(); }
  }), 0, 2.56, 2);
  const hour = K.put(tw, K.card(rect(0.07, 0.27, 0, -0.03), 'coal', 0.02), 0, 2.56, 3);
  const minute = K.put(tw, K.card(rect(0.045, 0.39, 0, -0.03), 'coal', 0.02), 0, 2.56, 4);
  K.put(tw, K.card(disc(0.045), 'gold', 0.02), 0, 2.56, 5);
  hour.userData.turns = minute.userData.turns = true;
  K.hands = { hour, minute, pop: K.pops.find((q) => q.g === tw), h: (s.hour ?? 14) % 12 || 12, k: 0, extra: 0 };

  [[-2.25, 0.92, 0.42, 'cream/pin/slate/5'], [-1.2, 1.3, 0.45, 'coal/brick/slate/3'], [1.2, 1.12, 0.5, 'slate/pin/night/5'], [2.25, 0.82, 0.42, 'cream/bars/slate/4']].forEach(([x, h, roof, spec], i) => {
    const up = 0.35 + [1, 0, 2, 3][i] * 0.3;                     // from the square outwards
    const g = K.pop(X + x, ROW.b, 'house', -1, up);
    const holes = [rect(0.18, 0.24, -0.2, 0.2), rect(0.18, 0.24, 0.2, 0.2)];
    if (h > 1) holes.push(rect(0.18, 0.24, i % 2 ? -0.2 : 0.2, 0.68));
    K.on(K.lit(g, 0.7, h - 0.2, 0, 0.12), up + 0.85);
    K.put(g, K.card(punch(gable(0.92, h, roof, 0.06), holes), spec));
    if (i === 1 || i === 2) K.touch('house' + i, [x, h + roof + 0.1, ROW.b], { pop: g });
  });
  lamp(K, X - 0.5); lamp(K, X + 0.5);
  const well = K.pop(X, ROW.b, 'fountain');
  K.put(well, K.card(dome(0.7, 0.34), 'cobalt/scales/sky/4'));
  K.touch('fountain', [0, 0.5, ROW.b], { pop: well });
  tuft(K, X - 2.4, 14); tuft(K, X + 0.5, 15);

  // …and on the hour the notes go up round the tower like birds off a belfry: a ring of them wheeling about it, a
  // unit and more out from its middle (the tower is 0.62 to each side, and they cross its sheet outside that),
  // above the houses' roofs and under the tower's own top.
  const ring = (k, a, o) => {
    const r2 = rnd(k, 52), r3 = rnd(k, 53), g = a - 2.6 - r2 * 0.7;
    const th = k * 2.399 + g * (1.25 + 0.5 * r3), rad = 1.05 + 0.5 * r2 + 0.12 * Math.sin(g * 1.7 + k);
    o[0] = Math.cos(th) * rad; o[1] = 1.95 + 0.95 * r3 + 0.1 * Math.sin(g * 2.3 + k * 1.3); o[2] = TZ - Math.sin(th) * rad;
    return g;
  };
  K.flock(56, 'bill', (a, t, put) => {
    for (let k = 0; k < 56; k++) {
      const g = ring(k, a, FA);
      if (g <= 0) continue;
      const r1 = rnd(k, 54) - 0.5;
      put(k, X + FA[0], FA[1], FA[2], k * 2.399 + g * 1.5 + HALF, 0.5 * Math.sin(g * 5 + k), r1 * 2 + Math.sin(g * 3.1 + k) * 0.9, smooth(0, 0.5, g));
    }
  });
  return [0, 2.5, TZ];
}

// Clearance: the bank (row b) is 1.9 tall; the moon behind it is hinged 2.5
// back, and the pines stand outside the moon's width. The coin stacks share row
// a, 0.44 apart and 0.3 wide. The buffer is the one thing in the corridor: it
// stands still, 0.7 beyond where the train's nose stops.
function terminus(K, X) {
  // The act: what came back is counted out. The bank lights, the stacks of coin stand up one after another from
  // the smallest to the tallest in time with the figure, and the moon comes up behind it all.
  const bank = K.pop(X, ROW.b, 'bank');
  const cols = [-1.02, -0.6, 0.6, 1.02].map((x) => rect(0.2, 0.72, x, 0.14));
  K.on(K.lit(bank, 2.4, 0.86, 0, 0.06, 0, 'lit', 1.6), 0.25);
  K.put(bank, K.card(punch(poly([[-1.35, 0], [1.35, 0], [1.35, 1.14], [1.5, 1.14], [1.5, 1.27], [0, 1.88], [-1.5, 1.27], [-1.5, 1.14], [-1.35, 1.14]]), [...cols, arch(0.36, 0.8, 0, 0.06)]), 'cream/pin/gold/4'));
  K.put(bank, K.sign(2.5, 0.16, 'coal', (g, W, H, px) => { g.fillStyle = C.gold; write(g, 'T E R M I N U S', W / 2, H * 0.56, W * 0.8, px * 0.1, 600, FONT.mono); }), 0, 0.96, 1);
  K.put(bank, K.card(disc(0.2, 0, 1.46), 'gold'), 0, 0, 1);
  K.put(bank, K.card(poly([[-0.07, 1.34], [-0.015, 1.34], [0.07, 1.58], [0.015, 1.58]]), 'coal', 0.02), 0, 0, 2);   // the slash
  K.touch('bank', [0, 1.95, ROW.b], { pop: bank });

  for (let i = 0; i < 7; i++) {
    const h = 0.24 + 0.84 * ease.out((i + 1) / 7) * (0.9 + 0.1 * (i % 2));
    const g = K.pop(X + (i - 3) * 0.44, ROW.a, 'coins', -1, 0.3 + i * 0.2);
    K.put(g, K.card(pill(0.3, h), 'gold/bars/rust/9'));
    if (i === 6) K.touch('coins', [(i - 3) * 0.44, h + 0.1, ROW.a], { pop: g });
  }
  const moon = K.pop(X, ROW.c - 0.2, 'moon', -1, 2.0);
  K.put(moon, K.card(dome(4, 2.2), 'cream/scales/gold/1.6'));
  K.touch('moon', [1.7, 1.45, ROW.c - 0.2], { pop: moon });
  K.put(K.pop(X - 2.75, ROW.c - 0.25, 'pine'), K.card(pine(1.0, 2.6), 'night/pin/cobalt/4'));
  K.put(K.pop(X + 2.75, ROW.c - 0.25, 'pine'), K.card(pine(1.05, 3.0, 4), 'slate/pin/night/4'));
  tuft(K, X - 2, 16); tuft(K, X + 0.9, 17);

  const buf = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.62), K.paper('cream/diag/orange/5'));
  beam.position.y = 0.34;
  for (const z of [-0.2, 0.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.07), K.paper('coal')); p.position.set(0.02, 0.15, z); buf.add(p); }
  buf.add(beam);
  buf.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  buf.position.x = X + 2.35;
  (K.into || K.root).add(buf);

  // …and it comes back: a long line of notes in from over the end of the line, down behind the stacks of coin
  // (they stay 0.6 behind that row) and in at the bank's door.
  const back = K.airway('notes coming back', course([[0, 8.5, 4.2, -0.5], [1.1, 5.2, 3.0, -1.05], [2.0, 2.7, 1.9, -1.6], [2.7, 1.2, 1.05, -1.85], [3.3, 0.12, 0.48, -2.1]]), 0, 3.3, 0.2, 0.3);
  K.flock(84, 'bill', (a, t, put) => flow(put, a, { n: 84, path: back, T: 3.3, X, from: 1.2, every: 0.075, spread: 0.24, gather: 0.3, loop: 84 * 0.075 }));
  return [0, 1, ROW.b];
}

// A stop of the visitor's own (ownstops.js): a halt. Its name board is the other way about from the first stop's,
// dark stock printed in silver, with its name and what it is (`s.sign`, `s.sub`); behind it a shelter with the slash
// cut through its gable; a lamp, the starting signal, trees, pines. The act: the shelter's windows come on one after
// another, the slash in its gable lights, and the signal drops.
// Clearance: as the first stop's. The board (row a) is 2.3 wide and 1.1 tall, the lamp and the signal stand 1.95
// either side of it; the shelter (row b) is 2.2 wide with its eaves and 1.52 tall, hinged 2.3 in front of the pines;
// its trees stand outside its eaves.
function own(K, X, s) {
  const b = K.pop(X, ROW.a, 'name board');
  K.put(b, K.card(rect(0.07, 0.56, -0.9), 'coal'));
  K.put(b, K.card(rect(0.07, 0.56, 0.9), 'coal'));
  K.put(b, K.sign(2.3, 0.58, 'coal', (g, W, H, px) => {
    g.strokeStyle = C.gold; g.lineWidth = px * 0.016; g.strokeRect(px * 0.05, px * 0.05, W - px * 0.1, H - px * 0.1);
    g.fillStyle = C.bone; write(g, s.sign || 'Your stop', W / 2, H * 0.43, W * 0.84, px * 0.26, 400, FONT.display);
    g.fillStyle = C.gold; write(g, (s.sub || '').toUpperCase(), W / 2, H * 0.8, W * 0.84, px * 0.085, 600, FONT.mono);
  }), 0, 0.5, 1);
  lamp(K, X - 1.95);
  const sig = signal(K, X + 1.95, 2.3);
  K.touch('signal', [1.95, 1.05, ROW.a], { pop: sig.g, burst: false, fn: (u) => { if (u < 1.5) sig.arm.rotation.z = -0.92 * (u < 0.4 ? 1 - ease.out(u / 0.4) : ease.out(span(u, 0.55, 0.4)) - 0.09 * Math.sin(Math.PI * span(u, 0.95, 0.35))); } });
  K.touch('board', [0, 1.2, ROW.a], { pop: b });

  const hall = K.pop(X, ROW.b, 'shelter');
  const wx = [-0.6, 0, 0.6], wins = wx.map((x) => arch(0.3, 0.5, x, 0.22));
  // The slash, leaning as it does everywhere else, cut through the gable over the windows.
  const cut = poly([[-0.13, 1.02], [-0.02, 1.02], [0.13, 1.34], [0.02, 1.34]]);
  wx.forEach((x, i) => K.on(K.lit(hall, 0.36, 0.54, x, 0.2), 0.45 + i * 0.28));
  K.on(K.lit(hall, 0.34, 0.38, 0, 1.0, 0, 'lit', 2.4), 1.5);
  K.put(hall, K.card(punch(gable(2, 0.92, 0.6, 0.1), [...wins, cut]), 'cream/brick/slate/3'));
  K.put(hall, K.card(rect(2.2, 0.08, 0, 0.92), 'coal'), 0, 0, 1);
  K.touch('hall', [0, 1.62, ROW.b], { pop: hall });

  K.put(K.pop(X - 2.2, ROW.b, 'tree'), K.card(tree(0.38, 0.5), 'slate/scales/night/3'));
  K.put(K.pop(X + 2.2, ROW.b, 'tree'), K.card(tree(0.34, 0.6), 'night/scales/cobalt/3'));
  [[-2.1, 2.6], [-0.7, 3.0], [0.75, 2.4], [2.15, 2.9]].forEach(([x, h], i) => K.put(K.pop(X + x, ROW.c - 0.2, 'pine'), K.card(pine(1.0, h, h > 2.7 ? 4 : 3), i % 2 ? 'night/pin/cobalt/4' : 'slate/pin/night/4')));
  tuft(K, X - 1.4, 3); tuft(K, X + 1.1, 4);
  return [0, 0.9, ROW.a];
}

const BUILD = { depart, volume, spike, vendors, map: airfield, agents: works, clock, terminus, own };

// ---------------------------------------------------------------- the book
// (See "The book" at the top.) Where each stop's page is bound: its spine runs along the line, this far behind it.
// Everything in rows a and b lies in front of it when folded, everything in row c stands behind it.
const SPINE = { depart: -4.4, volume: -4.9, spike: -5.3, vendors: -4.35, map: -4.6, agents: -4.22, clock: -4.33, terminus: -4.47, own: -4.4 };
// The further pages of every stop (spreads.js), built with this file's own paper and scissors.
const MORE = spreads({
  THREE, C, ROW, T, LAYER, HALF, DEG, TAU, GAP, FONT, num, rnd, lerp, clamp, smooth, ease, span, canvas2d,
  rect, poly, disc, dome, gable, arch, pill, blob, tree, pine, cog, star, pinwheel, awning, sawtooth, arm, slung, punch,
  write, fibre, sheetTex, course, flow, wake, heading, lamp, FA, FB,
});

/**
 * Bind stop i's pages into a book. Page p's front half (rows a and b) stands on leaf p, and its back half (row c)
 * on the back of leaf p − 1; the first page's back half and the last page's front half stand on the terrace's own
 * page. A leaf is hinged along the spine and goes over away from the viewer, so what was its underside comes up
 * facing the lens with the next page's tall cards lying flat on it, the right way up, and is laid down behind.
 */
function book(K, site, i, X, zs, focus) {
  const n = focus.length, D = PAGE_Z - zs, leaves = [];
  for (let k = 0; k < n - 1; k++) {
    const g = new THREE.Group(), front = new THREE.Group(), back = new THREE.Group();
    const slab = K.card(rect(6.6, D), k % 2 ? 'page/pin/night/3' : 'page/dots/night/2.5', LEAF_T);
    slab.rotation.x = HALF; slab.position.y = LEAF_T;        // from the spine towards the viewer, its thickness up
    front.position.y = LEAF_T; back.rotation.x = Math.PI;
    g.add(slab, front, back);
    g.position.set(X, 0, zs);
    site.inner.add(g);
    leaves.push({ g, front, back, th: 0 });
  }
  const home = (pg, z) => (z > zs ? (pg < n - 1 ? leaves[pg].front : null) : pg > 0 ? leaves[pg - 1].back : null);
  const pops = K.pops.filter((q) => q.si === i && q.pg >= 0), prints = K.prints.filter((q) => q.si === i);
  for (const q of pops) {
    const face = home(q.pg, q.z);
    if (face) { face.add(q.g); q.g.position.set(q.x - X, 0.01, q.z - zs); }
    // A page that is turned to opens as a wave too: up the line first, the rows behind a moment after.
    if (q.pg > 0 && q.after == null) q.after = 0.05 + (q.u + 3.3) * 0.04 + (q.z < zs ? 0.2 : q.z < -1.6 ? 0.1 : 0);
  }
  for (const q of prints) { const face = home(q.pg, q.z); if (face) { face.add(q.m); q.m.position.set(q.x - X, 0.005, q.z - zs); } }
  K.spines[i] = zs;
  return { i, n, zs, D, leaves, pops, prints, focus, tops: null, page: 0, turn: null, air: 1, burst: null };
}

/**
 * One stop's book, a frame on. The Journey says which page it wants at the stop the train stands at (`st.pg`); the
 * book goes there a leaf at a time: the open page's cards lie down, the leaf goes over, the next page's stand up
 * and its act begins. Cards lying under a leaf are put away, and pressed thin as one comes down on them.
 */
function turnBook(st, i, dt, x) {
  const B = st.books[i], K = st.K;
  if (Math.abs(x - i * GAP) > 4.5) {
    // The train is well away and the page is shut: the book is closed at its first page again.
    if (B.page || B.turn) { B.page = 0; B.turn = null; st.tops[i] = B.tops[0]; st.focus[i] = B.focus[0]; }
    B.air = 1;
  } else {
    const want = st.zone === i && st.pgAt === i ? clamp(st.pg | 0, 0, B.n - 1) : B.page;
    if (!B.turn && want !== B.page) { const to = B.page + Math.sign(want - B.page); B.turn = { from: B.page, to, leaf: Math.min(B.page, to), dir: to > B.page ? 1 : -1, t: 0, phase: 0 }; }
    const tr = B.turn;
    B.air += ((tr ? 0 : 1) - B.air) * damp(tr ? 8 : 3, dt);          // what is in the air is put away for the turn
    if (tr && tr.phase === 0) {
      // The page's cards lie down first (and the lens is back on the composed shot), then the leaf lifts.
      let open = 0;
      for (const q of B.pops) if (q.pg === tr.from) open = Math.max(open, q.o);
      if (open < 0.02 && (st.zone !== i || st.in < 0.35)) tr.phase = 1;
    } else if (tr) {
      tr.t += dt;
      const p = K.reduced ? 1 : clamp(tr.t / FLIP), e = ease.inOut(p);
      B.leaves[tr.leaf].th = Math.PI * (tr.dir > 0 ? e : 1 - e);
      if (p >= 1) { B.page = tr.to; B.turn = null; st.act[i] = 1e-4; st.tops[i] = B.tops[B.page]; st.focus[i] = B.focus[B.page]; }
    }
  }
  const tr = B.turn, n1 = B.leaves.length;
  B.leaves.forEach((L, k) => {
    if (!tr || tr.leaf !== k || tr.phase === 0) L.th = B.page > k ? Math.PI : 0;
    L.g.rotation.x = -L.th;
    // Leaves lie on one another either side of the spine: the first to go over is the bottom of the pile behind.
    L.g.position.y = lerp(0.012 + 0.01 * (n1 - 1 - k), 0.02 + 0.01 * k, L.th / Math.PI);
  });
  const th = tr ? B.leaves[tr.leaf].th : 0;
  const shown = (pg) => (!tr ? pg === B.page : pg === tr.leaf ? th < Math.PI - 0.04 : pg === tr.leaf + 1 ? th > 0.04 : false);
  for (const q of B.pops) {
    q.g.visible = shown(q.pg);
    q.g.scale.z = !tr ? 1 : q.pg === tr.leaf ? 1 - 0.9 * smooth(1.75, 2.6, th) : 0.1 + 0.9 * smooth(0.5, 1.4, th);
  }
  for (const q of B.prints) q.m.visible = shown(q.pg);
}

// ---------------------------------------------------------------- the line

/**
 * The line in plan and in height. Every stop is a level: straight track on a
 * terrace of its own. Between two stops the line turns towards the mountain
 * and comes down DROP, eased at both ends so the train never kinks.
 * `s` is distance along the line (stop i is at i × GAP): the same number the
 * folding rules call x. A stop's cards are still built flat, exactly as they
 * were, and the whole page is then set down on its terrace (`site`).
 */
function makePath(n) {
  const ds = 0.05, s0 = -LEAD, s1 = (n - 1) * GAP + 2.4, N = Math.ceil((s1 - s0) / ds) + 2;
  const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N), Q = new Float32Array(N);
  const arc = GAP - 2 * LEVEL, top = (n - 1) * DROP;
  // A leg that runs r from the axis turns GAP / r: tight under the summit, broad at the foot.
  const turn = (i) => GAP / (R0 + i * DR), head = [0];
  for (let i = 0; i < n - 1; i++) head.push(head[i] + turn(i));
  let x = 0, z = 0;
  for (let k = 0; k < N; k++) {
    const s = s0 + k * ds, i = clamp(Math.floor(s / GAP), 0, Math.max(0, n - 2));
    const u = clamp((s - i * GAP - LEVEL) / arc), e = u * u * (3 - 2 * u);
    X[k] = x; Z[k] = z; Y[k] = top - (i + e) * DROP; A[k] = head[i] + e * turn(i);
    B[k] = -Math.atan((DROP * 6 * u * (1 - u)) / arc);
    // Cant: the track leans into the bend in step with how sharply it turns, so it comes on and goes off as gently
    // as the curve itself (which is what a transition curve is for); the level at a stop is straight and flat.
    // (It waits until the line is clear of the terrace, as the deck under it does: `formAt`.)
    Q[k] = Math.min(BANK, 0.8 * turn(i) * 6 * u * (1 - u) / arc) * smooth(LEVEL + 0.3, LEVEL + 1.1, between(s, n));
    x += Math.cos(A[k]) * ds; z -= Math.sin(A[k]) * ds;
  }
  // (Before its start the line goes on up into the air: the track the train lays itself, coming in from the sky.)
  let sky = null;
  const at = (s, o) => {
    if (sky && s < s0) return sky.at(s0 - s, o);
    const f = clamp((s - s0) / ds, 0, N - 1.001), k = Math.floor(f), t = f - k;
    o.x = lerp(X[k], X[k + 1], t); o.y = lerp(Y[k], Y[k + 1], t); o.z = lerp(Z[k], Z[k + 1], t);
    o.psi = lerp(A[k], A[k + 1], t); o.pitch = lerp(B[k], B[k + 1], t); o.bank = lerp(Q[k], Q[k + 1], t);
    return o;
  };
  // The mountain's axis. Each leg turns about the point where the inward normals of its two stops meet; those
  // points wander a little as the legs widen, and the axis is their middle. Everything is measured from it.
  let cx = 0, cz = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = at(i * GAP, {}), b = at((i + 1) * GAP, {});
    const nx = Math.sin(b.psi) - Math.sin(a.psi), nz = Math.cos(b.psi) - Math.cos(a.psi);
    const r = ((b.x - a.x) * nx + (b.z - a.z) * nz) / (nx * nx + nz * nz);
    cx += (a.x - Math.sin(a.psi) * r) / (n - 1); cz += (a.z - Math.cos(a.psi) * r) / (n - 1);
  }
  let rin = Infinity, rout = 0;
  for (let k = 0; k < N; k++) { X[k] -= cx; Z[k] -= cz; const r = Math.hypot(X[k], Z[k]); rin = Math.min(rin, r); rout = Math.max(rout, r); }
  sky = skyPath(X[0], Y[0], Z[0], A[0], ds);
  return { at, s0, s1, top, rin, rout, sky };
}

/**
 * The line before its start: the track in the air the train comes in from the sky on (skyline.js has its measures,
 * and where the train is along it at each moment). Followed the way the train goes, it climbs out from beside the way
 * in, away from the first stop over the mountain's open side; runs level and straight where the rider comes down to
 * it; turns back towards the mountain, half a circle and leaning into it; and comes down straight onto the line's
 * start, level and on its heading by the time it gets there, so the train rolls from the one onto the other without a
 * kink in where it is, which way it points or how it is tilted. It is laid out backwards from the line's start (`d`
 * back from it), like the line itself: a heading that turns smoothly, and a height.
 */
function skyPath(x0, y0, z0, psi0, ds) {
  const { home, R, ease: e, meet, level, len, top, grade } = SKYLINE;
  const L = len + 1.5, N = Math.ceil(L / ds) + 2;
  const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N), Q = new Float32Array(N);
  // The turn comes on and goes off as the line's own curves do; the way down is one eased fall from the level to the
  // line, and the climb out eases into its grade over `vc`.
  const curv = (d) => (smooth(home, home + e, d) * (1 - smooth(meet - e, meet, d))) / R;
  const d0 = 0.6, d1 = meet - 0.4, c0 = meet + level, vc = 3.5;
  let x = x0, z = z0, psi = psi0;
  for (let k = 0; k < N; k++) {
    const d = k * ds, t = clamp((d - d0) / (d1 - d0)), u = Math.max(0, d - c0), q = Math.min(1, u / vc);
    const fall = u < vc ? grade * vc * (q * q * q - (q * q * q * q) / 2) : grade * (vc / 2 + u - vc);
    X[k] = x; Z[k] = z; A[k] = psi;
    Y[k] = y0 + top * t * t * t * (t * (t * 6 - 15) + 10) - fall;
    // (As the train goes: down on the way home, up on the climb out.)
    B[k] = Math.atan(-(top * 30 * t * t * (1 - t) * (1 - t)) / (d1 - d0) + grade * q * q * (3 - 2 * q));
    Q[k] = -Math.min(SKY_BANK, 0.85 * curv(d));
    const pm = psi + curv(d + ds / 4) * ds / 2;
    x -= Math.cos(pm) * ds; z += Math.sin(pm) * ds;
    psi += curv(d + ds / 2) * ds;
  }
  const at = (d, o) => {
    const f = clamp(d / ds, 0, N - 1.001), k = Math.floor(f), t = f - k;
    o.x = lerp(X[k], X[k + 1], t); o.y = lerp(Y[k], Y[k + 1], t); o.z = lerp(Z[k], Z[k + 1], t);
    o.psi = lerp(A[k], A[k + 1], t); o.pitch = lerp(B[k], B[k + 1], t); o.bank = lerp(Q[k], Q[k + 1], t);
    return o;
  };
  return { at, len: L };
}

/** Where stop i's page is set down: its place, its heading, and the group its cards are built into. */
function site(K, path, i) {
  const o = path.at(i * GAP, {});
  const outer = new THREE.Group(), inner = new THREE.Group();
  outer.position.set(o.x, o.y, o.z);
  outer.rotation.y = o.psi;
  inner.position.x = -i * GAP;
  outer.add(inner);
  K.root.add(outer);
  return { i, x: o.x, y: o.y, z: o.z, psi: o.psi, deg: o.psi * DEG, inner };
}

/** A point in a frame's own terms (along the line, up, towards the viewer) → the world. */
const rel = (o, lx, ly, lz) => { const c = Math.cos(o.psi), s = Math.sin(o.psi); return [o.x + lx * c + lz * s, o.y + ly, o.z - lx * s + lz * c]; };

const between = (s, n) => (s <= 0 || s >= (n - 1) * GAP ? -1 : Math.abs(s - Math.round(s / GAP) * GAP));
/** How deep the girder under the line is at s: nothing on a level (the bed lies on its terrace), GIRDER between two, and never into the ground. */
const girderAt = (path, s, n) => Math.min(GIRDER * smooth(LEVEL + 1.2, LEVEL + 2.2, between(s, n)), path.at(s, {}).y);
/** How far the cards stay below the rail bed at s: always further than the girder reaches. */
const underAt = (s, n) => UNDER * smooth(LEVEL + 0.3, LEVEL + 1.1, between(s, n));
const BK = {};
/**
 * A point of the track's cross-section [towards the viewer, up], leaned by the cant `c` about the line's middle.
 * The sleepers, the rails and the train all lean by this one rule, so the wheels stay on the rails in a bend.
 */
const lean = (lz, y, c) => (c ? [lz * Math.cos(c) - y * Math.sin(c), y * Math.cos(c) + lz * Math.sin(c)] : [lz, y]);
/** The formation at s: the deck's top, lying a little lower where the track leans (so the ballast under the low
 *  ends of the sleepers stays deep), and the page's own top on a terrace. */
const formAt = (path, s) => FORM - SINK * (path.at(s, BK).bank / BANK);
/** The deck's underside at s: the girder's between two terraces, a slab's thickness under the formation elsewhere. */
const deckAt = (path, s, n) => Math.min(formAt(path, s) - 0.008, 0.004 - girderAt(path, s, n));
/** How tall the deck's edge beams stand at s: their full height wherever there is a girder, nothing on a terrace. */
const parapetAt = (path, s, n) => PARAPET * smooth(0.02, GIRDER, girderAt(path, s, n));

/** Paper that follows the line. Each strip is two edges, given as [towards the viewer, up] from the bed at s. */
function strips(path, s0, s1, list, per = 1) {
  const ds = 0.2, n = Math.ceil((s1 - s0) / ds), o = {}, w = list.length * 6;
  // Measured every 0.2 along the line, then only as often as the shape needs: a sample is left out wherever every
  // edge of every strip passes within TOL of the straight line between the samples kept either side of it (on a
  // terrace's straight that is almost all of them; round the tightest curve, about every half unit).
  const TOL = 0.0015, S = new Float64Array(n + 1), at = new Float64Array((n + 1) * w);
  for (let k = 0; k <= n; k++) {
    const s = (S[k] = Math.min(s1, s0 + k * ds));
    path.at(s, o);
    const sx = Math.sin(o.psi), cz = Math.cos(o.psi);
    list.forEach(([a, b], j) => {
      const A = a(s), B = b(s), p = k * w + j * 6;
      at[p] = o.x + sx * A[0]; at[p + 1] = o.y + A[1]; at[p + 2] = o.z + cz * A[0];
      at[p + 3] = o.x + sx * B[0]; at[p + 4] = o.y + B[1]; at[p + 5] = o.z + cz * B[0];
    });
  }
  const fits = (i, j) => {
    for (let m = i + 1; m < j; m++) {
      const u = (S[m] - S[i]) / (S[j] - S[i]);
      for (let c = 0; c < w; c++) if (Math.abs(at[m * w + c] - (at[i * w + c] + (at[j * w + c] - at[i * w + c]) * u)) > TOL) return false;
    }
    return true;
  };
  const keep = [0];
  for (let i = 0; i < n;) {
    let j = i + 1;
    while (j < n && fits(i, j + 1)) j++;
    keep.push(j);
    i = j;
  }
  const pos = [], uv = [], idx = [], m = keep.length;
  list.forEach((_, j) => {
    const base = pos.length / 3;
    keep.forEach((k, r) => {
      const p = k * w + j * 6;
      pos.push(at[p], at[p + 1], at[p + 2], at[p + 3], at[p + 4], at[p + 5]);
      uv.push(S[k] / per, 0, S[k] / per, 1);
      if (r < m - 1) { const q = base + 2 * r; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- the mountain

/** The edge of a stack: one ruled line for every card in it, and a deeper one between decks of eleven. */
function stackEdge() {
  const m = new THREE.MeshStandardMaterial({ color: 0xc6cad2, metalness: 1, roughness: 0.3, envMapIntensity: METAL });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vStackY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vStackY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;
        #else
          vStackY = (modelMatrix * vec4(transformed, 1.0)).y;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vStackY;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // Where a line is finer than a pixel it gives way to its own average, so the edge never shimmers.
          float c = vStackY / ${SLAB.toFixed(6)}, f = fract(c);
          float card = smoothstep(0.0, 0.22, f) * (1.0 - smoothstep(0.78, 1.0, f));
          card = mix(card, 0.78, smoothstep(0.1, 0.34, fwidth(c)));
          float d = c / 11.0, g = fract(d);
          float deck = smoothstep(0.0, 0.08, g) * (1.0 - smoothstep(0.92, 1.0, g));
          deck = mix(deck, 0.84, smoothstep(0.1, 0.34, fwidth(d)));
          diffuseColor.rgb *= mix(0.22, 1.0, card) * mix(0.4, 1.0, deck);
        }`);
  };
  return m;
}

/**
 * The mountain: every card the year went through, stacked. One instanced
 * mesh; a stack is drawn as a single slab with the card's own face on top and
 * its edge ruled card by card, and it is always a whole number of cards tall.
 *
 * The shape follows the line. The line is a spiral that falls as it opens, so
 * at any distance from the axis there is a lowest height it passes at; the
 * slope lies BED under that, which leaves the line on a ledge with the ground
 * falling away on its outer side and rising on its inner one. Above the first
 * stop the slope runs up to a spire; gullies are cut into it (they only ever
 * lower it), and a few loose decks lie about the foot. The terraces are let
 * into all of this. Why no card passes through another (or through anything
 * else) is set out at the top of this file; the numbers:
 *   • cells are one card plus SEAM, laid brick-bond, so stacks never share ground;
 *   • over a terrace the cards may not rise above it, and for WALL of height
 *     they must stand a unit further back (`hi`), so nothing leans over a page;
 *   • under the line they stay UNDER below the bed, more than the girder's GIRDER;
 *   • a stack takes the lowest of nine soundings across its cell.
 */
function mountain(K, S, path, sites) {
  const n = sites.length;
  const F = K.pops.map(footprint);
  const regs = sites.map((st) => {
    let x0 = -3.9, x1 = 3.9, z0 = Math.min(-8.9, 2 * (K.spines[st.i] ?? -4.5) - PAGE_Z - 0.5), z1 = 2;
    K.pops.forEach((q, k) => {
      if (q.stop == null ? st.i !== 0 : Math.round(q.stop / GAP) !== st.i) return;
      const f = F[k], at = st.i * GAP;
      x0 = Math.min(x0, f.x0 - at - 0.5); x1 = Math.max(x1, f.x1 - at + 0.5);
      z0 = Math.min(z0, f.z0 - 0.5); z1 = Math.max(z1, f.z1 + 0.5);
    });
    const c = Math.cos(st.psi), s = Math.sin(st.psi);
    return {
      h: st.y,
      dist: (x, z) => {
        const dx = x - st.x, dz = z - st.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
        return Math.hypot(Math.max(x0 - lx, 0, lx - x1), Math.max(z0 - lz, 0, lz - z1));
      },
    };
  });
  const tk = [], o = {};
  for (let s = path.s0; s <= path.s1; s += 0.25) { path.at(s, o); tk.push(o.x, o.z, o.y - underAt(s, n)); }

  // The lowest the line passes at each distance from the axis (a 2-wide band either side), never rising outwards.
  const rin = path.rin, rout = path.rout, low = new Float32Array(Math.ceil(rout) + 4).fill(Infinity);
  for (let k = 0; k < tk.length; k += 3) {
    const r = Math.hypot(tk[k], tk[k + 1]);
    for (let b = Math.max(0, Math.floor(r - 2)); b <= Math.min(low.length - 1, Math.ceil(r + 2)); b++) low[b] = Math.min(low[b], tk[k + 2]);
  }
  for (let b = 1; b < low.length; b++) low[b] = Math.min(low[b], low[b - 1]);
  const road = (r) => { const f = clamp(r, 0, low.length - 1.001), b = Math.floor(f); return Math.min(low[b], low[b + 1]); };
  // The spire stands off the axis, away from the first stop, so that stop has the peak over its shoulder.
  const G = HILL.rad, s0 = sites[0], k0 = (4 * G) / Math.max(1, Math.hypot(s0.x, s0.z)), px = -s0.x * k0, pz = -s0.z * k0, peak = path.top + SUMMIT;
  const crown = HILL.crown ? crownOf(HILL.seed, path, px, pz, peak) : null;
  const slope = (x, z, loose) => {
    const r = Math.hypot(x, z), th = Math.atan2(x, z);
    // Gullies: four deep ones, winding as they run down, and a finer set between them. They only take away,
    // and what is left comes down in treads: buttresses of stacked decks, not a smooth cone. (Neither can put a
    // card in a lens's way: both only lower the slope, and the line keeps its ledge whatever they do.)
    // (On a bigger mountain they wind as they do on the base, over its longer slopes: `r / G`.)
    const cut = 5.2 * Math.pow(Math.max(0, Math.sin(4 * th + (r / G) * 0.13 + 0.8)), 2) * smooth(rin - 2, rin + 8, r) + 1.1 * Math.pow(Math.max(0, Math.sin(11 * th - (r / G) * 0.31)), 2);
    const body = r < rin ? path.top - BED + (rin - r) * 1.5 : r <= rout ? road(r) - BED : road(rout) - BED - (r - rout) * 1.05;
    // The peak: a needle on a broad shoulder.
    const d = Math.hypot(x - px, z - pz);
    // (A company's own summit, where it has one, only ever adds to this: `crownOf`.)
    return Math.max(0, loose, STEP * Math.floor((body - cut) / STEP), peak - 3.1 * d, peak - 9 * G - 1.55 * d, crown ? crown(x, z) : 0);
  };
  /** How high the cards may stand at (x, z). `near`: the stretch of line that can matter here (indices into tk). */
  const height = (x, z, near, loose) => {
    let lo = slope(x, z, loose), hi = Infinity;
    for (const R of regs) { const d = R.dist(x, z); lo = Math.max(lo, R.h - FALL * d); hi = Math.min(hi, R.h + WALL * d); }
    let best = Infinity, bh = 0;
    for (const k of near) {
      const dx = x - tk[k], dz = z - tk[k + 1], d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; bh = tk[k + 2]; }
    }
    const d = Math.max(0, Math.sqrt(best) - SHOULDER);
    return Math.min(Math.max(lo, bh - FALL * d), hi, bh + WALL * d);
  };

  const PW = CARD.w + SEAM, PD = CARD.h + SEAM, FOOT = 26 * Math.sqrt(G), RAD = rout + FOOT;
  const cells = new Map(), list = [], near = [], dist = new Float32Array(tk.length / 3);
  const jn = Math.ceil(RAD / PD), im = Math.ceil(RAD / PW) + 1;
  let tallest = 0;
  for (let j = -jn; j <= jn; j++) for (let i = -im; i <= im; i++) {
    const cx = (i + (j & 1) * 0.5) * PW, cz = j * PD, cr = Math.hypot(cx, cz);
    if (cr > RAD) continue;
    // A sounding is under 0.95 from the middle of its cell, so the point of the line nearest to it is within
    // 1.9 of the nearest to the middle: only that stretch is searched again.
    let best = Infinity;
    for (let k = 0; k < dist.length; k++) { const dx = cx - tk[k * 3], dz = cz - tk[k * 3 + 1]; dist[k] = Math.sqrt(dx * dx + dz * dz); if (dist[k] < best) best = dist[k]; }
    near.length = 0;
    for (let k = 0; k < dist.length; k++) if (dist[k] <= best + 2) near.push(k * 3);
    // Loose decks about the foot: fewer the further out, none of them tall.
    const q = rnd(i * 31 + j * 17, 3), far = (cr - rout) / FOOT;
    const loose = cr > rout + 2 && best > 5 && q < 0.13 * (1 - far) * (1 - far) ? 0.12 + 1.5 * rnd(i * 13 + j * 7, 5) * (1 - far) : 0;
    let h = height(cx, cz, near, loose);
    if (h < 4 * SLAB) continue;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) h = Math.min(h, height(cx + (a * CARD.w) / 2, cz + (b * CARD.h) / 2, near, loose));
    const cards = Math.floor(h / SLAB + 1e-6);
    if (cards < 4) continue;
    cells.set(i + ',' + j, cards * SLAB);
    list.push(cx, cz, cards * SLAB);
    tallest = Math.max(tallest, cards * SLAB);
  }

  const { w, h } = CARD, geo = stackGeo();

  // The face is the stage's own card: the same baked maps (borrowed, never disposed of here) on a material of its
  // own, because this shot keeps the room dim for the paper's sake and the metal has to take more of it.
  const face = S.cardMats[0].clone(), edge = stackEdge(), count = list.length / 3;
  face.envMapIntensity = METAL;
  face.onBeforeCompile = S.cardMats[0].onBeforeCompile;          // (a clone is not given these: the printing stays silver)
  face.customProgramCacheKey = S.cardMats[0].customProgramCacheKey;
  fogged(face); fogged(edge);                                     // the foot of the mountain is lost in the fog on the ground
  // Drawn in a few pieces, each a sector of the mountain (and its core), so that a lens or the key light's shadow
  // that takes in only part of it draws only that part.
  const SECT = 6, CORE = 12, of = (k) => (Math.hypot(list[k * 3], list[k * 3 + 1]) < CORE ? SECT : Math.floor(((Math.atan2(list[k * 3 + 1], list[k * 3]) + Math.PI) / TAU) * SECT) % SECT);
  const sizes = new Array(SECT + 1).fill(0);
  for (let k = 0; k < count; k++) sizes[of(k)]++;
  const meshes = sizes.map((n) => { const m = new THREE.InstancedMesh(geo, [face, edge], Math.max(1, n)); m.count = 0; return m; });
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  for (let k = 0; k < count; k++) {
    const mesh = meshes[of(k)], j = mesh.count++;
    mesh.setMatrixAt(j, m4.makeScale(1, list[k * 3 + 2], 1).setPosition(list[k * 3], 0, list[k * 3 + 1]));
    // Polished a little brighter than the card on the reel, and no two stacks quite alike: lit by one lamp in a
    // dark room, bare metal would otherwise sit darker than the paper around it.
    // (Left as bare silver, a breath cool: this page is silver.)
    const v = 1.02 + 0.26 * rnd(k, 2);
    mesh.setColorAt(j, col.setRGB(v * 0.97, v * 0.985, v));
  }
  // What they cast: the same stacks in the same places (sharing them), each an octagon just inside its outline, 22
  // triangles. It is drawn into the key light's shadow and nowhere else: in the picture it is asked for no stack.
  const ghost = stackGeo(1);
  const none = function () { this.count = 0; }, back = function () { this.count = this.userData.n; }, all = [];
  for (const mesh of meshes) {
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    if (!mesh.count) continue;
    K.root.add(mesh);
    all.push(mesh);
    const cast = new THREE.InstancedMesh(ghost, edge, 1);
    cast.instanceMatrix = mesh.instanceMatrix; cast.instanceColor = mesh.instanceColor;
    cast.count = cast.userData.n = mesh.count;
    cast.boundingSphere = mesh.boundingSphere;
    cast.castShadow = cast.receiveShadow = true;
    cast.onBeforeRender = none; cast.onAfterRender = back;
    all.push(cast);
    K.root.add(cast);
  }

  /** How high the cards stand at a point (0 in a seam or on open ground). */
  const topAt = (x, z) => {
    const j = Math.round(z / PD), i = Math.round(x / PW - (j & 1) * 0.5);
    return Math.abs(x - (i + (j & 1) * 0.5) * PW) <= w / 2 && Math.abs(z - j * PD) <= h / 2 ? cells.get(i + ',' + j) || 0 : 0;
  };
  return { mesh: meshes[0], meshes: all, ghost, face, edge, count, rad: rout + 5, peak: tallest, top: [px, tallest, pz], topAt, heightAt: (r) => road(clamp(r, rin, rout)) };
}

/**
 * A summit of a company's own (hillsize.js `crown`): a few more spires about the peak, dealt from the company's name,
 * so that no two mountains have the same skyline. They stand on the summit's own ground, inside the first leg of the
 * line, and they are only ever added to the slope: what keeps the cards clear of a page and of the line (`height`) is
 * applied after them, exactly as it is to the rest. Returns how high they stand at (x, z).
 */
function crownOf(seed, path, px, pz, peak) {
  const G = HILL.rad, id = seed % 99991, n = 2 + (seed % 3), sp = [], a0 = rnd(id, 70) * TAU;
  for (let k = 0; k < n; k++) {
    // Round the peak, never two together, each shorter than the peak itself and none of them a needle.
    const a = a0 + ((k + 0.25 + 0.5 * rnd(id + k, 71)) / n) * TAU, r = path.rin * (0.3 + 0.32 * rnd(id + k, 72));
    sp.push({ x: px * 0.4 + Math.sin(a) * r, z: pz * 0.4 + Math.cos(a) * r, h: peak - (5 + 11 * rnd(id + k, 73)) * G, f: 2.1 + 1.1 * rnd(id + k, 74) });
  }
  return (x, z) => { let h = 0; for (const p of sp) h = Math.max(h, p.h - p.f * Math.hypot(x - p.x, z - p.z)); return h; };
}

/**
 * One stack: a card's outline one unit tall, standing on the ground (its height is the stack's). Only its lid and its
 * walls, since nothing ever sees under a stack, and each rounded corner in three facets shaded as one curve: 46
 * triangles. The lid is printed with the card's face (the top half of its maps, as the reel's card has it).
 */
function stackGeo(SEG = 3) {
  const { w, h, radius: r } = CARD, ring = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, HALF], [-1, -1, Math.PI], [1, -1, 3 * HALF]]) {
    for (let k = 0; k <= SEG; k++) {
      const a = a0 + (k / SEG) * HALF, c = Math.cos(a), s = Math.sin(a);
      ring.push([sx * (w / 2 - r) + r * c, sz * (h / 2 - r) + r * s, c, s]);
    }
  }
  const n = ring.length, P = [], N = [], U = [], I = [];
  // The lid (vertices 0…n-1), a fan, facing up; then the walls, a ring at the foot and one at the top.
  for (const [x, z] of ring) { P.push(x, 1, z); N.push(0, 1, 0); U.push((x + w / 2) / w, 0.5 + ((-z + h / 2) / h) * 0.5); }
  for (let k = 1; k < n - 1; k++) I.push(0, k + 1, k);
  const lid = I.length;
  for (const y of [0, 1]) for (const [x, z, c, s] of ring) { P.push(x, y, z); N.push(c, 0, s); U.push(0, 0); }
  for (let k = 0; k < n; k++) {
    const a = n + k, b = n + ((k + 1) % n), at = a + n, bt = b + n;
    I.push(a, at, bt, a, bt, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  geo.addGroup(0, lid, 0);
  geo.addGroup(lid, I.length - lid, 1);
  return geo;
}

// ---------------------------------------------------------------- the fog on the ground

/**
 * The mountain stands in a sea of fog, the way a summit stands out of cloud: from any distance the ground is not
 * seen at all, only a cold, even fog that the slope comes up out of, so there is nowhere the cards are seen to stop.
 * It is not drawn: no sheets, no particles, nothing laid over the picture. Each thing in this world tints itself
 * towards the fog by how low it lies (a few lines at the end of its own shader), and the ground under it all is at
 * the bottom of it, so it is that tint and nothing else.
 *   • `uFloorLie`: how high the fog reaches up the slope, the share of that under which nothing shows through, and
 *     the depth of air it is seen through (none of it within the first distance of the lens, all of it from the
 *     second): a stop's own shot, and a visitor on foot, see their surroundings as they are and the fog beyond.
 *   • The last stop stands on the ground itself, so over its terrace the fog lies no deeper than the page
 *     (`uFloorBay`, `uFloorBox`: the terrace's place and heading, and its middle and half-size in its own terms):
 *     from far off its set stands clear, on a floor of fog.
 * The uniforms are shared by every material, so the ride sets them once (`rails.setup`, `rails.update`).
 */
const FLOOR = {
  uFloorTint: { value: new THREE.Color(0.075, 0.085, 0.11) },
  uFloorLie: { value: new THREE.Vector4(DROP - 0.05, 0.45, 16, 64) },   // (it stops just under the terrace of the last stop but one: `ready` sets it for the mountain's size)
  uFloorBay: { value: new THREE.Vector4(0, 0, 1, 0) },
  uFloorBox: { value: new THREE.Vector4(0, 0, 0, 0) },
};
const FLOOR_VERT = `#include <project_vertex>
  {
    vec4 floorW = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      floorW = instanceMatrix * floorW;
    #endif
    vFloorW = (modelMatrix * floorW).xyz;
  }`;
const FLOOR_FRAG = `{
    vec2 fq = vFloorW.xz - uFloorBay.xy;
    fq = vec2(fq.x * uFloorBay.z - fq.y * uFloorBay.w, fq.x * uFloorBay.w + fq.y * uFloorBay.z) - uFloorBox.xy;
    float fTop = max(uFloorLie.x * smoothstep(0.3, 3.3, length(max(abs(fq) - uFloorBox.zw, 0.0))), 0.004);
    float fAir = smoothstep(uFloorLie.z, uFloorLie.w, distance(cameraPosition, vFloorW));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, uFloorTint, fAir * (1.0 - smoothstep(fTop * uFloorLie.y, fTop, vFloorW.y)));
  }
  #include <fog_fragment>`;
/** Stand a material in the fog on the ground. (Whatever the material already does to its shader is kept.) */
function fogged(m) {
  const own = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = function (sh, renderer) {
    own.call(this, sh, renderer);
    Object.assign(sh.uniforms, FLOOR);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFloorW;').replace('#include <project_vertex>', FLOOR_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uFloorTint; uniform vec4 uFloorLie, uFloorBay, uFloorBox; varying vec3 vFloorW;')
      .replace('#include <fog_fragment>', FLOOR_FRAG);
  };
  m.customProgramCacheKey = () => key + '|floor-1';
  return m;
}

// ---------------------------------------------------------------- the air

/** Soft cloud, tiling left to right: what the mist is cut from. */
function cloudTex(K) {
  const W = 256, [c, g] = canvas2d(W, W);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const x = rnd(i, 11) * W, y = rnd(i, 12) * W, r = 18 + rnd(i, 13) * 46, a = 0.05 + rnd(i, 14) * 0.1;
    for (const dx of [-W, 0, W]) for (const dy of [-W, 0, W]) {
      const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = q; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  K.owned.push(t);
  return t;
}

/** One soft puff, for a cloud or a glow. */
function puffTex(K, lobes) {
  const W = 128, [c, g] = canvas2d(W, W);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);                   // on black: this light is added by its colour, its alpha counts for nothing
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < lobes; i++) {
    const x = lobes > 1 ? 34 + rnd(i, 21) * 60 : 64, y = lobes > 1 ? 50 + rnd(i, 22) * 28 : 64, r = lobes > 1 ? 20 + rnd(i, 23) * 16 : 62;
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(255,255,255,${lobes > 1 ? 0.5 : 1})`); q.addColorStop(0.35, `rgba(255,255,255,${lobes > 1 ? 0.22 : 0.4})`); q.addColorStop(0.7, `rgba(255,255,255,${lobes > 1 ? 0.05 : 0.08})`); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q; g.fillRect(0, 0, W, W);
  }
  const t = new THREE.CanvasTexture(c);
  K.owned.push(t);
  return t;
}

const MIST_VERT = `
attribute float aT;
varying vec2 vUv; varying float vT; varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vT = aT; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;
const MIST_FRAG = `
uniform sampler2D uMap; uniform float uTime, uPower, uNear, uFar; uniform vec3 uColor;
varying vec2 vUv; varying float vT; varying vec3 vW;
void main(){
  float a = texture2D(uMap, vUv + vec2(uTime * .0035, 0.)).r;
  float b = texture2D(uMap, vUv * vec2(1.7, 1.3) - vec2(uTime * .005, uTime * .0016)).r;
  float edge = smoothstep(0., .3, vT) * (1. - smoothstep(.5, 1., vT));
  // Air is seen through a depth of it: none of this shows close to the lens.
  float far = smoothstep(uNear, uFar, distance(cameraPosition, vW));
  gl_FragColor = vec4(uColor * (a * b * 2.2 + a * .25) * edge * far * uPower, 0.);
}`;
const LAMP_VERT = `
attribute float aS;
uniform float uAt, uTime, uPx, uSize, uMin, uNear, uFar;
varying float vK;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * mv;
  float px = uSize * projectionMatrix[1][1] * uPx * .5 / max(.001, -mv.z);
  gl_PointSize = clamp(px, uMin, 48.);
  float on = smoothstep(uAt + 1.5, uAt - 1.5, aS);            // a lamp comes on as the train passes it
  float run = .5 + .5 * sin(aS * .8 - uTime * 2.4);              // …and a slow shimmer runs on down the line
  vK = mix(.16, 1., on) * (.8 + .2 * run) * clamp(px / uMin, .7, 1.) * smoothstep(uNear, uFar, -mv.z);
}`;
const LAMP_FRAG = `
uniform vec3 uColor; uniform float uPower;
varying float vK;
void main(){ float a = clamp(1. - length(gl_PointCoord - .5) * 2., 0., 1.); gl_FragColor = vec4(uColor * a * a * vK * uPower, 0.); }`;

/**
 * Everything that is only light: mist, clouds, the glow of each stop, the
 * lamps along the line. Flat sheets and points, none of them solid, all added
 * to the picture (they never darken or cover it) and all fading out towards
 * the lens.
 */
function air(K, S, path, sites, hill) {
  const cloud = cloudTex(K), puff = puffTex(K, 5), halo = puffTex(K, 1);
  const mats = [], rings = [];
  const ring = (r0, r1, y, power, near, far, rep, spin) => {
    const A = 96, B = 6, pos = [], uv = [], tt = [], idx = [];
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const a = (i / A) * TAU, t = j / B, r = lerp(r0, r1, t);
      pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push((i / A) * rep, t * rep * 0.35); tt.push(t);
      if (i < A && j < B) { const q = j * (A + 1) + i; idx.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, ...LIGHT_ONLY,
      uniforms: { uMap: { value: cloud }, uTime: { value: 0 }, uPower: { value: power }, uNear: { value: near }, uFar: { value: far }, uColor: { value: new THREE.Color(0.72, 0.80, 1) } },
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y; mesh.renderOrder = 2; mesh.frustumCulled = false;
    K.root.add(mesh);
    mats.push(m); rings.push({ mesh, spin });
  };
  // A sea of it round the foot, in three sheets that drift against each other…
  const R = path.rout;
  ring(R + 2, R + 96, 0.5, 0.34, 30, 85, 7, 0.006);
  ring(R + 7, R + 82, 1.7, 0.27, 30, 85, 5, -0.009);
  ring(R + 14, R + 70, 3.1, 0.2, 30, 85, 4, 0.012);
  // …and a thinner band part of the way up, which the summit stands clear of.
  const out = (h) => { let r = path.rin; while (r < R && hill.heightAt(r) > h) r += 1; return r; };
  for (const [k, power, spin] of [[0.34, 0.13, -0.007], [0.6, 0.09, 0.01]]) { const h = path.top * k, r = out(h); ring(r - 4, r + 20, h, power, 42, 100, 4, spin); }

  // Clouds hang at the summit and turn slowly round it.
  const sprite = (map, color, x, y, z, w, h) => {
    const m = new THREE.SpriteMaterial({ map, color: 0x000000, transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY });
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, z); sp.scale.set(w, h, 1); sp.renderOrder = 3; sp.visible = false;
    sp.userData.base = new THREE.Color(color);
    K.root.add(sp);
    mats.push(m);
    return sp;
  };
  // How bright one of them is: its colour, scaled (the blend adds colour as it stands).
  const lit = (sp, k) => { sp.visible = k > 0.003; if (sp.visible) sp.material.color.copy(sp.userData.base).multiplyScalar(k); };
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const r = (14 + rnd(i, 31) * 24) * HILL.rad, w = (30 + rnd(i, 33) * 22) * HILL.rad;
    clouds.push({ sp: sprite(puff, 0xd5dded, 0, path.top + 1 + rnd(i, 32) * (SUMMIT - 6), 0, w, w * 0.24), r, a: (i / 7) * TAU + rnd(i, 34), w: (0.008 + rnd(i, 35) * 0.008) * (i % 2 ? 1 : -1), k: 0.14 + rnd(i, 36) * 0.12 });
  }
  // Each stop has a glow of its own, brighter once the train has been there.
  const glows = sites.map((o) => { const q = rel(o, 0, 0.9, -1.4); return sprite(halo, 0xc9d4ea, q[0], q[1], q[2], 11, 6.5); });
  // …and behind all of it the last of the day: a low glow the mountain stands against, always on the far side of it from the lens.
  const dusk = sprite(halo, 0xc2cee6, 0, 0, 0, hill.rad * 4.4, hill.peak * 2.5);
  dusk.renderOrder = 1;

  // The lamps along the line, on its outer edge beam (on a terrace, at the edge of the ballast).
  const lp = [], ls = [], o = {}, n = sites.length;
  for (let s = path.s0 + 0.6; s <= path.s1; s += 1.3) {
    path.at(s, o);
    const q = rel(o, 0, formAt(path, s, n) + parapetAt(path, s, n) + 0.024, DECK - 0.015);
    lp.push(q[0], q[1], q[2]); ls.push(s);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  lg.setAttribute('aS', new THREE.Float32BufferAttribute(ls, 1));
  const lm = new THREE.ShaderMaterial({
    vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY,
    uniforms: { uAt: { value: 0 }, uTime: { value: 0 }, uPx: { value: 800 }, uSize: { value: 0.2 }, uMin: { value: 3 }, uNear: { value: 26 }, uFar: { value: 70 }, uPower: { value: 2.4 }, uColor: { value: new THREE.Color(1, 0.56, 0.12) } },   // gold lamps
  });
  const lamps = new THREE.Points(lg, lm);
  lamps.frustumCulled = false; lamps.renderOrder = 3;
  K.root.add(lamps);
  mats.push(lm);

  // (S.camPos is where the lens is this frame; the camera object itself is only moved when the frame is drawn.)
  const seen = (p, near, far) => smooth(near, far, S.camPos.distanceTo(p));
  return {
    update(st, t, dt, f) {
      for (const r of rings) { r.mesh.material.uniforms.uTime.value = t; r.mesh.rotation.y += r.spin * dt; }
      for (const c of clouds) {
        c.a += c.w * dt;
        c.sp.position.x = hill.top[0] + Math.sin(c.a) * c.r; c.sp.position.z = hill.top[2] + Math.cos(c.a) * c.r;
        // Only the ones beyond the summit show: a cloud between the lens and the peak would wash the peak out.
        const beyond = -(Math.sin(c.a) * Math.sin(f.az / DEG) + Math.cos(c.a) * Math.cos(f.az / DEG));
        lit(c.sp, c.k * smooth(0.1, 0.7, beyond) * seen(c.sp.position, 45, 120));
      }
      glows.forEach((g, i) => lit(g, (st.pos >= i - 0.08 ? 0.3 : 0.07) * seen(g.position, 50, 130)));
      const b = (f.az + 168) / DEG, far = hill.rad * 2.1;
      dusk.position.set(Math.sin(b) * far, hill.peak * 0.36, Math.cos(b) * far);
      lit(dusk, 0.5 * (f.wide || 0));
      const u = lm.uniforms;
      u.uAt.value = st.x; u.uTime.value = t; u.uPx.value = (S.h_ || 800) * (S.px || S.dpr); u.uMin.value = 3.2 * (S.px || S.dpr);
    },
    dispose() { for (const m of mats) m.dispose(); for (const r of rings) r.mesh.geometry.dispose(); lg.dispose(); },
  };
}

// ---------------------------------------------------------------- the world around them

/** Ballast: crushed stone in a few cool greys, each stone lit from above. Its bump is its own height. */
function ballastTex(K) {
  const n = 256, [c, g] = canvas2d(n, n), [b, bg] = canvas2d(n, n);
  g.fillStyle = '#17191d'; g.fillRect(0, 0, n, n);
  bg.fillStyle = '#000'; bg.fillRect(0, 0, n, n);
  const tones = ['#32353b', '#40444b', '#4f535b', '#272a2f', '#5d626b', '#393d44', '#494d55'];
  for (let i = 0; i < 1700; i++) {
    const x = rnd(i, 41) * n, y = rnd(i, 42) * n, r = 2.4 + rnd(i, 43) * 3.8, k = 5 + Math.floor(rnd(i, 44) * 3), a0 = rnd(i, 45) * TAU;
    const pts = [];
    for (let j = 0; j < k; j++) { const a = a0 + (j / k) * TAU, q = r * (0.68 + 0.32 * rnd(i * 7 + j, 46)); pts.push([Math.cos(a) * q, Math.sin(a) * q]); }
    // Stones over an edge are drawn again on the far side, so the sheet tiles.
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      const cx = x + dx, cy = y + dy;
      if (cx < -9 || cx > n + 9 || cy < -9 || cy > n + 9) continue;
      const shape = (G, k2 = 1, ox = 0, oy = 0) => { G.beginPath(); pts.forEach(([px, py], j) => (j ? G.lineTo(cx + ox + px * k2, cy + oy + py * k2) : G.moveTo(cx + ox + px * k2, cy + oy + py * k2))); G.closePath(); };
      shape(g); g.fillStyle = tones[Math.floor(rnd(i, 47) * tones.length)]; g.fill();
      g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke();
      shape(g, 0.5, -r * 0.22, -r * 0.24); g.fillStyle = `rgba(232,238,250,${0.08 + rnd(i, 48) * 0.1})`; g.fill();
      shape(bg); bg.fillStyle = `rgb(${110 + Math.floor(rnd(i, 49) * 140)},0,0)`; bg.fill();
      shape(bg, 0.55, -r * 0.1, -r * 0.1); bg.fillStyle = '#fff'; bg.globalAlpha = 0.35; bg.fill(); bg.globalAlpha = 1;
    }
  }
  const map = new THREE.CanvasTexture(c), bump = new THREE.CanvasTexture(b);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; K.owned.push(t); }
  return { map, bump };
}

/** Sleeper timber: dark, creosoted, the grain running the length of it. */
function timberTex(K) {
  const [c, g] = canvas2d(32, 256, true);
  g.fillStyle = '#2a2c31'; g.fillRect(0, 0, 32, 256);
  for (let i = 0; i < 46; i++) {
    const x = rnd(i, 61) * 32;
    g.strokeStyle = rnd(i, 62) < 0.55 ? `rgba(0,0,0,${0.12 + rnd(i, 63) * 0.18})` : `rgba(214,224,242,${0.05 + rnd(i, 63) * 0.07})`;
    g.lineWidth = 0.6 + rnd(i, 64) * 1.4;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 3, 80, x - 3, 170, x + 1, 256); g.stroke();
  }
  fibre(g, 32, 256, 0.9);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  K.owned.push(t);
  return t;
}

/** A plate girder's web: flanges along its edges, a stiffener every 30 cm, rivets down the flanges. */
function girderTex(K) {
  const W = 128, H = 64, [c, g] = canvas2d(W, H, true);
  g.fillStyle = '#202328'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3c4048'; g.fillRect(0, 0, W, 6); g.fillRect(0, H - 6, W, 6);
  for (const x of [20, 84]) {
    g.fillStyle = '#363a42'; g.fillRect(x, 0, 6, H);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + 6, 0, 3, H);
    g.fillStyle = 'rgba(226,234,250,.14)'; g.fillRect(x, 0, 1, H);
  }
  g.fillStyle = 'rgba(228,236,250,.32)';
  for (let x = 3; x < W; x += 8) { g.fillRect(x, 2, 1.5, 1.5); g.fillRect(x, H - 3.5, 1.5, 1.5); }
  fibre(g, W, H, 0.5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  K.owned.push(t);
  return t;
}

// Clearance: the ground, the pages and the bed lie flat and thin under the
// hinges (which sit LIFT above them). The girder hangs GIRDER below the bed
// between two terraces, where the cards keep UNDER below it.
function land(K, path, sites) {
  const n = sites.length;
  // The ground is a sheet of dark paper that gives out before the frame does: past the mountain's foot it thins
  // to nothing, and what is seen beyond it is the page's own dunes.
  const G = path.rout + 110;
  const gt = paperTex(C.ground, 'plain').clone();
  gt.repeat.set(G, G);
  gt.needsUpdate = true;
  K.owned.push(gt);
  const [fc, fg] = canvas2d(256, 256), fade = fg.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, '#fff'); fade.addColorStop(0.46, '#fff'); fade.addColorStop(0.7, '#6a6a6a'); fade.addColorStop(0.9, '#151515'); fade.addColorStop(1, '#000');
  fg.fillStyle = '#000'; fg.fillRect(0, 0, 256, 256);
  fg.fillStyle = fade; fg.fillRect(0, 0, 256, 256);
  const ft = new THREE.CanvasTexture(fc);
  K.owned.push(ft);
  // (It keeps out of the depth: where it has given out, its square's far edge was still in the depth the lens reads
  // its focus from, and drew a straight line across the fog. It lies under everything, so nothing needs its depth.)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2 * G, 2 * G), K.std({ map: gt, alphaMap: ft, transparent: true, depthWrite: false }));
  ground.rotation.x = -HALF;
  ground.receiveShadow = true;
  ground.renderOrder = -1;
  K.root.add(ground);

  // A page under each stop, so a diorama sits on its own sheet.
  for (const s of sites) {
    const page = K.card(rect(6.6, Math.max(7.8, 2 * (PAGE_Z - (K.spines[s.i] ?? -4.5)) + 0.15)), 'page/dots/night/2.5', 0.008);
    page.rotation.x = -HALF;
    page.position.set(s.i * GAP, 0.002, PAGE_Z);
    page.castShadow = false;
    s.inner.add(page);
  }

  // The line, built the way a real one is (the numbers are a standard-gauge track's, at the scale above):
  //   • between two terraces a ballasted deck on a steel plate girder, with an edge beam either side that holds
  //     the ballast in, carried on trestle piers that stand on the cards below (`piers`, once the mountain is up);
  //     on a terrace there is no deck, and the ballast lies on the page;
  //   • a bank of crushed stone, a timber sleeper in it every 55 cm, and two rails with a head, a web and a foot,
  //     the head's top polished bright by the wheels and the rest of the rail dark with rust;
  //   • through a curve the outer rail stands higher (cant): the sleepers, the rails and the train lean into the
  //     bend together (`lean`) while the deck under them stays level, so the ballast is deeper on the high side.
  const s0 = path.s0, s1 = path.s1, Q = {};
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; K.root.add(m); return m; };
  const leaned = (lz, y) => (s) => lean(lz, y, path.at(s, Q).bank);
  const at = (lz, f) => (s) => [lz, f(s)];
  const form = (s) => formAt(path, s, n), under = (s) => deckAt(path, s, n), top = (s) => form(s) + parapetAt(path, s, n);

  // The deck. (Strips run clockwise round the section, so each face looks outwards.)
  const E = DECK - 0.03;
  const web = K.std({ map: girderTex(K), metalness: 0.55, roughness: 0.5, envMapIntensity: 0.9 });
  const steel = K.std({ color: 0x2c2f35, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.9 });
  add(strips(path, s0, s1, [[at(DECK, top), at(DECK, under)], [at(-DECK, under), at(-DECK, top)]], 0.6), web);
  add(strips(path, s0, s1, [
    [at(E, form), at(E, top)], [at(E, top), at(DECK, top)],
    [at(-DECK, top), at(-E, top)], [at(-E, top), at(-E, form)],
    [at(DECK, under), at(-DECK, under)],
  ]), steel);

  // The ballast: a bank between the edge beams, its top following the sleepers' lean.
  const bt = ballastTex(K);
  add(strips(path, s0, s1, [
    [at(-E, form), leaned(-0.38, 0.018)],
    [leaned(-0.38, 0.018), leaned(0.38, 0.018)],
    [leaned(0.38, 0.018), at(E, form)],
  ], 0.76), K.std({ map: bt.map, bumpMap: bt.bump, bumpScale: 1.4, roughness: 0.95, envMapIntensity: 0.25 }), false);

  // The sleepers: no two quite alike, none quite square to the line.
  const list = [];
  for (let s = s0 + 0.04; s <= s1; s += SLEEPER) list.push(s);
  const timber = K.std({ map: timberTex(K), roughness: 0.86 });
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.052, 0.011, 0.66), timber, list.length);
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YZX'), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  list.forEach((s, k) => {
    path.at(s + (rnd(k, 51) - 0.5) * 0.014, Q);
    const [lz, y] = lean((rnd(k, 52) - 0.5) * 0.01, 0.0185, Q.bank);
    v.set(Q.x + Math.sin(Q.psi) * lz, Q.y + y, Q.z + Math.cos(Q.psi) * lz);
    eu.set(-Q.bank, Q.psi + (rnd(k, 53) - 0.5) * 0.026, Q.pitch);
    sleepers.setMatrixAt(k, m4.compose(v, qt.setFromEuler(eu), one));
    const tone = 0.7 + 0.38 * rnd(k, 54);
    sleepers.setColorAt(k, col.setRGB(tone * 0.94, tone * 0.97, tone));
  });
  sleepers.castShadow = sleepers.receiveShadow = true;
  sleepers.frustumCulled = false;
  K.root.add(sleepers);

  // The rails, on the sleepers: foot, web and head (a light flat-bottomed rail).
  const RAIL = [[-0.016, 0.024], [-0.016, 0.027], [-0.003, 0.0305], [-0.003, 0.0385], [-0.0085, 0.04], [-0.0085, 0.0455], [-0.006, 0.047],
    [0.006, 0.047], [0.0085, 0.0455], [0.0085, 0.04], [0.003, 0.0385], [0.003, 0.0305], [0.016, 0.027], [0.016, 0.024]];
  const head = [], body = [];
  for (const z of [-GAUGE, GAUGE]) for (let j = 0; j < RAIL.length - 1; j++) {
    const a = RAIL[j], b = RAIL[j + 1];
    (j === 6 ? head : body).push([leaned(z + a[0], a[1]), leaned(z + b[0], b[1])]);
  }
  const bright = K.std({ color: 0xe9edf5, metalness: 1, roughness: 0.16, envMapIntensity: 1.8 });
  const rust = K.std({ color: 0x3d4149, metalness: 0.45, roughness: 0.68, envMapIntensity: 0.7 });
  add(strips(path, s0, s1, head), bright);
  add(strips(path, s0, s1, body), rust);
  // (The track in the air is the same track: `skyTrack`.)
  K.line = { timber, bright, rust, RAIL };
}

// ---------------------------------------------------------------- the track in the air

const SKY_LAY = 0.4, SKY_FOLD = 0.46;      // (s) a sleeper turning down into place, and one folding away
const SKY_FRONT = 1.62, SKY_REAR = -1.72;  // the train's two ends, from its middle
const GLINT = GOLD;                   // the page's gold (the wing's second sheet is the same: wing.js)
const M4 = new THREE.Matrix4(), M4Q = new THREE.Quaternion(), M4R = new THREE.Quaternion(), M4P = new THREE.Vector3(), M4S = new THREE.Vector3();
const AXZ = new THREE.Vector3(0, 0, 1), M40 = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * The track the train lays for itself, coming in from the sky (`skyPath`): the line's own sleepers and rails with
 * nothing under them, and only ever as much of them as the train needs. Just ahead of the engine each sleeper comes
 * tumbling down into its place and lands with a small gold glint, and the two rails draw on along the sleepers that
 * are down; behind the last coach the rails draw back and the sleepers lift and fold away. Further ahead the faster
 * it goes, so the wheels are always on finished track.
 *
 * All of it is made once, with the world: every sleeper there will ever be is an instance (most of them nothing, most
 * of the time), and each rail is one strip along the whole way of which only a run is drawn, its two ends slid to
 * exactly where the rail starts and stops this frame (so it draws on smoothly at a crawl, not a ring at a time).
 * Nothing is built, and nothing new is asked of the GPU, while it runs.
 */
function skyTrack(K, path) {
  const sk = path.sky, mats = K.line, s0 = path.s0, sMin = s0 - sk.len, O = {};
  const g = new THREE.Group();
  g.name = 'skytrack';
  g.visible = false;
  K.root.add(g);

  // The sleepers, on in step with the line's own (so the last of these and the first of those are a pace apart).
  const list = [];
  for (let s = s0 + 0.04 - SLEEPER; s > sMin + 0.2; s -= SLEEPER) list.push(s);
  const n = list.length, P = new Float32Array(n * 3), QT = new Float32Array(n * 4);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.052, 0.011, 0.66), mats.timber, n);
  const eu = new THREE.Euler(0, 0, 0, 'YZX'), col = new THREE.Color();
  list.forEach((s, k) => {
    path.at(s + (rnd(k, 151) - 0.5) * 0.014, O);
    const [lz, y] = lean((rnd(k, 152) - 0.5) * 0.01, 0.0185, O.bank);
    P[k * 3] = O.x + Math.sin(O.psi) * lz; P[k * 3 + 1] = O.y + y; P[k * 3 + 2] = O.z + Math.cos(O.psi) * lz;
    M4Q.setFromEuler(eu.set(-O.bank, O.psi + (rnd(k, 153) - 0.5) * 0.026, O.pitch)).toArray(QT, k * 4);
    const tone = 0.7 + 0.38 * rnd(k, 154);
    sleepers.setColorAt(k, col.setRGB(tone * 0.94, tone * 0.97, tone));
    sleepers.setMatrixAt(k, M40);
  });
  sleepers.castShadow = sleepers.receiveShadow = true;
  sleepers.frustumCulled = false;
  g.add(sleepers);

  // The rails: the line's own section (`land`), a ring of it every RS along the way, the last exactly on the line's start.
  const M = Math.round(sk.len / 0.1) + 1, RS = sk.len / (M - 1);
  const rail = (which, mat) => {
    const pairs = [];
    for (const z of [-GAUGE, GAUGE]) for (let j = 0; j < mats.RAIL.length - 1; j++) {
      const a = mats.RAIL[j], b = mats.RAIL[j + 1];
      if ((j === 6) === which) pairs.push([[z + a[0], a[1]], [z + b[0], b[1]]]);
    }
    const J = pairs.length, w = J * 6, pos = new Float32Array(M * w), idx = [];
    for (let r = 0; r < M; r++) {
      path.at(Math.min(s0, sMin + r * RS), O);
      const sx = Math.sin(O.psi), cz = Math.cos(O.psi);
      pairs.forEach(([a, b], j) => {
        const A = lean(a[0], a[1], O.bank), B = lean(b[0], b[1], O.bank), p = r * w + j * 6;
        pos[p] = O.x + sx * A[0]; pos[p + 1] = O.y + A[1]; pos[p + 2] = O.z + cz * A[0];
        pos[p + 3] = O.x + sx * B[0]; pos[p + 4] = O.y + B[1]; pos[p + 5] = O.z + cz * B[0];
        if (r < M - 1) { const q = (r * J + j) * 2, q2 = q + J * 2; idx.push(q, q + 1, q2, q + 1, q2 + 1, q2); }
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    g.add(mesh);
    K.owned.push(geo);
    return { geo, mesh, pos, base: pos.slice(), w, moved: [] };
  };
  const rails = [rail(true, mats.bright), rail(false, mats.rust)];
  // A rail from `a` to `b` (in rings, between two as often as not): the rings between drawn as they are, and the one
  // at each end slid along to it.
  const draw = (R, a, b) => {
    const A = R.geo.attributes.position, w = R.w;
    if (A.updateRanges.length > 48) A.clearUpdateRanges();       // (not drawn for a while: all of it goes up at once)
    for (const r of R.moved) { R.pos.set(R.base.subarray(r * w, r * w + w), r * w); A.addUpdateRange(r * w, w); }
    R.moved.length = 0;
    A.needsUpdate = true;
    if (b - a < 1e-3) { R.geo.setDrawRange(0, 0); return; }
    const r0 = Math.min(M - 2, Math.floor(a)), r1 = Math.max(r0 + 1, Math.ceil(b));
    const slide = (r, to, f) => {
      for (let i = 0; i < w; i++) R.pos[r * w + i] = R.base[r * w + i] + (R.base[to * w + i] - R.base[r * w + i]) * f;
      R.moved.push(r); A.addUpdateRange(r * w, w);
    };
    if (a > r0) slide(r0, r0 + 1, a - r0);
    if (b < r1) slide(r1, r1 - 1, r1 - b);
    R.geo.setDrawRange(r0 * w, (r1 - r0) * w);
  };

  // The glints: a few points of gold light, each lit for a moment where a sleeper has just landed.
  const dot = dotTexture(64);
  const gm = new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(GLINT).multiplyScalar(2.6), transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY });
  K.owned.push(dot, gm);
  const glints = [];
  for (let i = 0; i < 18; i++) { const sp = new THREE.Sprite(gm); sp.visible = false; sp.userData.t0 = -9; g.add(sp); glints.push(sp); }
  let gi = 0;

  // Each sleeper: not there yet, coming down, down, folding away, gone; and when it started on the way it is going.
  const phase = new Uint8Array(n), since = new Float32Array(n);
  const T = { g, on: false, t: 0, head: sMin, tail: sMin };
  const put = (k, a, b) => {
    // a: down into place (0 … 1); b: away again (0 … 1).
    M4Q.fromArray(QT, k * 4);
    M4P.fromArray(P, k * 3);
    let turn = 0, fwd = 0, up = 0, sc = 1;
    if (a < 1) {
      const e = 1 - (1 - a) * (1 - a) * (1 - a), back = 1 + 2.2 * (a - 1) * (a - 1) * (a - 1) + 1.2 * (a - 1) * (a - 1);
      turn = -2.5 * (1 - back); fwd = 0.2 * (1 - e); up = 0.26 * (1 - e) * (1 - a); sc = smooth(0, 0.4, a);
    } else if (b > 0) {
      const e = b * b;
      turn = 2.1 * e; fwd = -0.12 * e; up = 0.16 * Math.sin(Math.PI * Math.min(1, b) * 0.5); sc = 1 - smooth(0.35, 1, b);
    }
    if (fwd || up) { M4P.addScaledVector(M4S.set(1, 0, 0).applyQuaternion(M4Q), fwd); M4P.y += up; }
    if (turn) M4Q.multiply(M4R.setFromAxisAngle(AXZ, turn));
    sleepers.setMatrixAt(k, sc <= 1e-3 ? M40 : M4.compose(M4P, M4Q, M4S.set(lerp(0.5, 1, sc), lerp(0.5, 1, sc), sc)));
  };
  const ahead = (v) => Math.max(2.3, 1.15 + 0.8 * v);
  /** As the ride opens: with the train at x, going v, the track under it and a little way ahead already there (or, on the line, none of it). */
  T.reset = (x, v = SKYLINE.v0) => {
    T.t = 0;
    T.on = x + SKY_REAR - 1.5 < s0;
    g.visible = T.on;
    for (const sp of glints) { sp.visible = false; sp.userData.t0 = -9; }
    if (!T.on) return;
    const head = Math.min(s0 + 0.2, x + SKY_FRONT + ahead(v)), tail = x + SKY_REAR - 0.6;
    for (let k = 0; k < n; k++) {
      const s = list[k];
      if (s > head) { phase[k] = 0; sleepers.setMatrixAt(k, M40); continue; }
      if (s < tail) { const b = (tail - s) / v / SKY_FOLD; phase[k] = b >= 1 ? 4 : 3; since[k] = -(tail - s) / v; if (b >= 1) sleepers.setMatrixAt(k, M40); else put(k, 1, b); continue; }
      const a = (head - s) / v / SKY_LAY;
      phase[k] = a >= 1 ? 2 : 1; since[k] = -(head - s) / v;
      put(k, Math.min(1, a), 0);
    }
    sleepers.instanceMatrix.needsUpdate = true;
    T.update(x, v, 0);
  };
  /** Each frame: the train's middle at x, going v. */
  T.update = (x, v, dt) => {
    if (!T.on) return;
    T.t += dt;
    const now = T.t, sp = Math.max(Math.abs(v), 0.25);
    const head = Math.min(s0 + 0.2, x + SKY_FRONT + ahead(sp)), tail = x + SKY_REAR - 0.6;
    T.head = head; T.tail = tail;
    let live = false, busy = false;
    for (let k = 0; k < n; k++) {
      let ph = phase[k];
      const s = list[k];
      // (Started when the front passed it, which was part of the way through this frame.)
      if (ph === 0 && s <= head) { ph = phase[k] = 1; since[k] = now - Math.min(dt, (head - s) / sp); }
      else if (ph < 3 && s < tail) { ph = phase[k] = 3; since[k] = now - Math.min(dt, (tail - s) / sp); }
      if (ph === 1) {
        const a = (now - since[k]) / SKY_LAY;
        put(k, Math.min(1, a), 0);
        // (The glint a moment before it is quite down, at one rail's seat and then the other's.)
        if (a >= 0.82 && (now - dt - since[k]) / SKY_LAY < 0.82) {
          const q = glints[gi++ % glints.length], z = (k % 2 ? 1 : -1) * GAUGE;
          M4S.set(0, 0.03, z).applyQuaternion(M4Q.fromArray(QT, k * 4));
          q.position.set(P[k * 3] + M4S.x, P[k * 3 + 1] + M4S.y, P[k * 3 + 2] + M4S.z);
          q.userData.t0 = now; q.userData.k = 0.75 + 0.5 * rnd(k, 155);
        }
        if (a >= 1) phase[k] = 2;
        busy = true;
      } else if (ph === 3) {
        const b = (now - since[k]) / SKY_FOLD;
        if (b >= 1) { phase[k] = 4; sleepers.setMatrixAt(k, M40); } else put(k, 1, b);
        busy = true;
      }
      if (ph !== 4) live = true;
    }
    if (busy) sleepers.instanceMatrix.needsUpdate = true;
    for (const q of glints) {
      const u = (now - q.userData.t0) / 0.24;
      q.visible = u >= 0 && u < 1;
      if (q.visible) q.scale.setScalar(q.userData.k * (0.015 + 0.075 * Math.sin(Math.PI * Math.pow(u, 0.6))));
    }
    // The rails: on as far as the sleepers that are down, back as far as the last coach's wheels have left.
    const a = clamp((tail + 0.22 - sMin) / RS, 0, M - 1), b = clamp((Math.min(s0, head - Math.max(0.36, 0.48 * sp + 0.06)) - sMin) / RS, 0, M - 1);
    for (const R of rails) draw(R, a, b);
    // (On the line, and the last of it folded away: nothing left to draw.)
    if (!live) { T.on = false; g.visible = false; }
  };
  return T;
}

/**
 * The piers: a steel trestle bent under the girder every PIER between two terraces, standing on whatever is under
 * each leg. A leg comes down until it meets the highest card anywhere under its foot (five soundings across a
 * footprint wider than a seam, so it never drops into one) and stands on a plate there: it rests on the cards and
 * never passes into them, and nothing else stands under the deck (the cards keep UNDER below the line). Each bent
 * is braced across in panels, a strut and a cross to each, and carries the girder on a cap beam.
 */
function piers(K, path, n, hill) {
  const o = {}, LEG = 0.34, parts = [];
  const sound = (lz) => {
    let h = 0;
    for (const [dx, dz] of [[0, 0], [-0.042, -0.042], [0.042, -0.042], [-0.042, 0.042], [0.042, 0.042]]) {
      const p = rel(o, dx, 0, lz + dz);
      h = Math.max(h, hill.topAt(p[0], p[2]));
    }
    // A sized mountain (hillsize.js) turns its line through headings the base never takes, and a corner of a stack
    // can then lie between those five: there the whole footprint is sounded, square to the ground.
    if (HILL !== BASE) {
      const c = rel(o, 0, 0, lz);
      for (let ix = -3; ix <= 3; ix++) for (let iz = -3; iz <= 3; iz++) h = Math.max(h, hill.topAt(c[0] + ix * 0.02, c[2] + iz * 0.02));
    }
    return h;
  };
  const member = (lz0, y0, lz1, y1, w, d = w) => parts.push({ a: rel(o, 0, y0 - o.y, lz0), b: rel(o, 0, y1 - o.y, lz1), w, d, psi: o.psi });
  for (let i = 0; i < n - 1; i++) {
    const a = i * GAP + LEVEL + 2.3, b = (i + 1) * GAP - LEVEL - 2.3, k = Math.max(1, Math.round((b - a) / PIER));
    for (let j = 0; j <= k; j++) {
      const s = lerp(a, b, j / k);
      path.at(s, o);
      const cap = o.y + deckAt(path, s, n), y1 = cap - 0.05;
      const feet = [sound(-LEG), sound(LEG)];
      if (y1 - Math.max(...feet) < 0.12) continue;
      member(-0.43, cap - 0.025, 0.43, cap - 0.025, 0.05, 0.09);
      feet.forEach((f, side) => {
        const lz = side ? LEG : -LEG;
        member(lz, f, lz, y1, 0.058);
        member(lz - 0.055, f + 0.006, lz + 0.055, f + 0.006, 0.012, 0.11);     // the plate it stands on
      });
      // Panels of bracing, from the top down to just above the higher of the two feet.
      const lv = [], low = Math.max(...feet) + 0.1;
      for (let y = y1 - 0.08; y > low + 0.12; y -= 0.5) lv.push(y);
      if (lv.length && lv[lv.length - 1] - low > 0.2) lv.push(low);
      lv.forEach((y, q) => {
        member(-LEG, y, LEG, y, 0.026);
        if (q) { member(-LEG, lv[q - 1], LEG, y, 0.016); member(LEG, lv[q - 1], -LEG, y, 0.016); }
      });
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), K.std({ color: 0x2e3138, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.9 }), Math.max(1, parts.length));
  const m4 = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), f = new THREE.Vector3(), d = new THREE.Vector3(), z = new THREE.Vector3();
  parts.forEach((p, k) => {
    A.fromArray(p.a); B.fromArray(p.b);
    const len = A.distanceTo(B);
    f.set(Math.cos(p.psi), 0, -Math.sin(p.psi));
    d.subVectors(B, A).normalize();
    z.crossVectors(f, d).normalize();
    m4.makeBasis(f, d, z).scale(v3(p.d, len, p.w)).setPosition(A.add(B).multiplyScalar(0.5));
    mesh.setMatrixAt(k, m4);
  });
  mesh.count = parts.length;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  K.root.add(mesh);
  return { count: parts.length, parts };
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Clearance: the train is 0.46 wide (wheels included) and rides in the corridor,
// where nothing else is built. Each of its three cars follows the line on its
// own, so the train bends through a curve instead of cutting the corner; wheels
// turn outside the bodies; smoke rises out of the stack, above the roofs.
function buildTrain(K) {
  const train = new THREE.Group();
  const wheels = [];
  const WID = 0.38, BASE = 0.12;
  // (A body's sides are gathered by paper, kit.js regroup: two draws a box where there were six, for every coach of a party's train too.)
  const box = (l, h, w, x, y, mats, six = false) => { const m = six ? new THREE.Mesh(new THREE.BoxGeometry(l, h, w), mats) : new THREE.Mesh(...regroup(new THREE.BoxGeometry(l, h, w), mats)); m.position.set(x, y, 0); m.castShadow = m.receiveShadow = true; train.add(m); return m; };
  const flat = (l, w, x, y, spec, t = 0.028) => { const m = K.card(rect(l, w, 0, -w / 2), spec, t); m.rotation.x = -HALF; m.position.set(x, y, 0); train.add(m); return m; };

  // A side is printed once and lit from inside: the windows are the only part that glows.
  const side = (l, h, base, draw) => {
    const px = 256, [c, g] = canvas2d(Math.round(l * px), Math.round(h * px), true), [e, eg] = canvas2d(c.width, c.height);
    g.fillStyle = base; g.fillRect(0, 0, c.width, c.height);
    eg.fillStyle = '#000'; eg.fillRect(0, 0, e.width, e.height);
    draw(g, eg, c.width, c.height);
    fibre(g, c.width, c.height, 0.7);
    const map = new THREE.CanvasTexture(c), em = new THREE.CanvasTexture(e);
    map.colorSpace = em.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = em.anisotropy = 8;
    K.owned.push(map, em);
    return K.std({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 1.5 });
  };
  const wheelTex = (() => {
    const [c, g] = canvas2d(64, 64);
    g.fillStyle = C.coal; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = C.cream; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 24, 0, TAU); g.stroke();
    g.lineWidth = 4; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(32 + Math.cos(i * 1.047) * 22, 32 + Math.sin(i * 1.047) * 22); g.lineTo(32 - Math.cos(i * 1.047) * 22, 32 - Math.sin(i * 1.047) * 22); g.stroke(); }
    g.fillStyle = C.gold; g.beginPath(); g.arc(32, 32, 6, 0, TAU); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; K.owned.push(t);
    return t;
  })();
  // (edgeI: the wheels are drawn as instances, railfuse.js. Both faces are the one paper, so a wheel is two draws.)
  const wheelFace = K.std({ map: wheelTex });
  const [wheelGeo, wheelMats] = regroup(new THREE.CylinderGeometry(WHEEL, WHEEL, 0.03, 22), [K.edgeI, wheelFace, wheelFace]);
  // A wheel each side, each on its rail (GAUGE): the tread on the head, the flange just inside it.
  const wheel = (x) => {
    for (const z of [1, -1]) { const m = new THREE.Mesh(wheelGeo, wheelMats); m.position.set(x, WHEEL + 0.047, z * (WID / 2 + 0.022)); m.rotation.x = HALF; m.castShadow = true; train.add(m); wheels.push(m); }
  };

  const coal = K.paper('coal'), cream = K.paper('cream');
  // Two coaches.
  const coach = side(0.95, 0.36, C.cream, (g, e, W, H) => {
    g.fillStyle = C.coal; g.fillRect(0, H * 0.2, W, H * 0.42);
    g.fillStyle = C.gold; g.fillRect(0, H * 0.78, W, H * 0.08);
    for (let i = 0; i < 4; i++) {
      const x = W * (0.09 + i * 0.22), y = H * 0.26, w = W * 0.16, h = H * 0.3;
      g.fillStyle = C.orange; g.fillRect(x, y, w, h);
      e.fillStyle = '#eef3ff'; e.fillRect(x, y, w, h);
    }
  });
  for (const x of [-0.075, -1.125]) {
    box(0.95, 0.36, WID, x, BASE + 0.18, [cream, cream, cream, cream, coach, coach]);
    flat(1.0, WID + 0.1, x, BASE + 0.36, 'coal');
    flat(0.99, WID - 0.03, x, BASE - 0.03, 'coal');
    wheel(x - 0.3); wheel(x + 0.3);
    box(0.1, 0.03, 0.06, x + 0.525, BASE + 0.03, coal);
  }
  // The engine: boiler, cab, stack, lamp.
  const boiler = side(0.62, 0.3, C.coal, (g, e, W, H) => {
    g.fillStyle = C.gold; g.fillRect(W * 0.16, 0, W * 0.05, H); g.fillRect(W * 0.62, 0, W * 0.05, H);
    g.fillRect(0, H * 0.84, W, H * 0.07);
  });
  const cab = side(0.42, 0.52, C.coal, (g, e, W, H) => {
    g.fillStyle = C.orange; g.fillRect(W * 0.2, H * 0.14, W * 0.6, H * 0.3);
    e.fillStyle = '#eef3ff'; e.fillRect(W * 0.2, H * 0.14, W * 0.6, H * 0.3);
    g.strokeStyle = C.gold; g.lineWidth = W * 0.09; g.lineCap = 'round';
    g.beginPath(); g.moveTo(W * 0.4, H * 0.86); g.lineTo(W * 0.6, H * 0.58); g.stroke();        // the slash
    g.fillStyle = C.gold; g.fillRect(0, H * 0.91, W, H * 0.04);
  });
  box(0.62, 0.3, 0.34, 1.26, BASE + 0.15, [coal, coal, coal, coal, boiler, boiler]);
  box(0.42, 0.52, WID, 0.72, BASE + 0.26, [coal, coal, coal, coal, cab, cab], true);   // (its six sides kept apart: walker.js makes it hollow, side by side)
  flat(0.52, WID + 0.1, 0.72, BASE + 0.52, 'cream');
  flat(1.1, WID - 0.03, 1.05, BASE - 0.03, 'coal');
  wheel(0.68); wheel(1.08); wheel(1.42);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.048, 0.17, 10), K.paper('gold'));
  stack.position.set(1.4, BASE + 0.3 + 0.085, 0);
  stack.castShadow = true;
  train.add(stack);
  const head = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), K.glow('cream', 2.2));
  head.rotation.y = HALF;
  head.position.set(1.573, BASE + 0.17, 0);
  train.add(head);

  // Smoke: soft rounds of steam, let go one at a time. Each is a little cloud of its own (a few lobes, no two
  // alike), so the plume is lumpy as real smoke is and never a row of the same disc.
  const puffs = [], W = 64;
  for (let i = 0; i < 16; i++) {
    const [c, g] = canvas2d(W, W);
    for (let j = 0; j < 4; j++) {
      const x = 20 + rnd(i * 5 + j, 81) * 24, y = 20 + rnd(i * 5 + j, 82) * 24, r = 12 + rnd(i * 5 + j, 83) * 10;
      const q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, 'rgba(255,255,255,.55)'); q.addColorStop(0.55, 'rgba(255,255,255,.22)'); q.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = q; g.fillRect(0, 0, W, W);
    }
    const map = new THREE.CanvasTexture(c);
    K.owned.push(map);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xa3a9b5, transparent: true, depthWrite: false, opacity: 0 }));
    m.renderOrder = 4;
    m.visible = false;
    K.root.add(m);
    puffs.push({ m, born: -99, x: 0 });
  }
  // Engine and two coaches, each a piece of its own, set down where it is on the line (`at`: ahead of the train's middle).
  const cars = [1.05, -0.075, -1.125].map((at) => { const g = new THREE.Group(); g.rotation.order = 'YZX'; g.userData.at = at; K.root.add(g); return g; });
  for (const m of [...train.children]) {
    const g = cars[m.position.x > 0.47 ? 0 : m.position.x > -0.599 ? 1 : 2];
    m.position.x -= g.userData.at;
    g.add(m);
  }
  // The motion, on both sides of the engine (the far side a quarter turn behind, as a real engine's cranks are
  // set): a coupling rod joining the three drivers' crank pins, and a main rod from the middle one to a crosshead
  // that slides in and out of the cylinder. All of it turns with the wheels (`rods` in the update).
  const steel = K.std({ color: 0xdde1ea, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.4 });
  const rods = [];
  for (const side of [1, -1]) {
    const z = side * (WID / 2 + 0.022);
    // (The cylinder stands just clear of the leading driver, which reaches 0.455.)
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.08, 14), coal);
    cyl.rotation.z = HALF; cyl.position.set(0.5, WHEEL + 0.047, side * (WID / 2 + 0.008)); cyl.castShadow = true;
    const couple = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.016, 0.008), steel);
    const main = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.008), steel);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, 0.012), steel);
    couple.position.z = z + side * 0.023; main.position.z = cross.position.z = z + side * 0.033;
    for (const m of [cyl, couple, main, cross]) { m.castShadow = true; cars[0].add(m); }
    rods.push({ couple, main, cross, phase: side > 0 ? 0 : HALF });
  }
  return { cars, wheels, puffs, rods, stackX: 1.4 - 1.05, top: BASE + 0.48 };
}

// ---------------------------------------------------------------- folding

/**
 * Should this card be standing, with the train at `x`? A rule of place only, so
 * the same spot on the line always shows the same page.
 *   • At a stop the page opens as a wave: cards up the line first, each one as
 *     it comes into view, the last as the train draws to a halt — and closes the
 *     same way behind the train as it leaves.
 *   • Between stops a tree stands while the train is passing it.
 */
function standing(q, x) {
  if (q.stop == null) { const d = x - q.x; return d > -REACH - q.j && d < REACH + q.j2; }
  const d = x - q.stop, w = 0.55 * q.u + q.lag;
  return d >= Math.min(-0.15, w - 1.9) && d <= Math.max(0.25, w + 1.9);
}

/** Fold progress 0…1 → how far open: eases off the ground, tips a touch past upright (under 4.5%), settles. */
function openAt(r, reduced) {
  const bump = Math.sin(Math.PI * clamp((r - 0.62) / 0.38));
  return ease.inOut(r) + (reduced ? 0 : 0.045 * bump * bump);
}

/** The strip of ground a hinge's cards can ever occupy, and how tall they stand. */
function footprint(p) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zf = 0;
  const b = new THREE.Box3();
  p.g.children.forEach((m) => {
    if (!m.geometry) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    b.copy(m.geometry.boundingBox);
    // (At the size it is now: a light that an act has yet to switch on is a sliver, not its full pane.)
    let ax0 = b.min.x * m.scale.x, ax1 = b.max.x * m.scale.x, ay0 = b.min.y * m.scale.y, ay1 = b.max.y * m.scale.y;
    if (m.userData.turns || m.rotation.z) {
      // Anything that turns sweeps the circle around its own pivot.
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const sp = m.geometry.boundingSphere, r = (Math.hypot(sp.center.x, sp.center.y) + sp.radius) * Math.max(m.scale.x, m.scale.y);
      ax0 = ay0 = -r; ax1 = ay1 = r;
    }
    x0 = Math.min(x0, m.position.x + ax0); x1 = Math.max(x1, m.position.x + ax1);
    y0 = Math.min(y0, m.position.y + ay0); y1 = Math.max(y1, m.position.y + ay1);
    zf = Math.max(zf, m.position.z + b.max.z);
  });
  const back = p.dir < 0;
  return {
    name: p.name, x: p.x, x0: p.x + x0, x1: p.x + x1, y0, h: y1,
    z0: back ? p.z - y1 - 0.03 : p.z - LEAN * y1,
    z1: back ? p.z + LEAN * y1 + zf : p.z + y1 + 0.03,
  };
}

/** Every way two pieces could meet, for the set as built. An empty list means none. */
function audit(K) {
  const F = K.pops.map(footprint), out = [];
  F.forEach((a, i) => {
    const qa = K.pops[i], zs = qa.si >= 0 ? K.spines[qa.si] : null;
    if (a.y0 < -0.002) out.push(`${a.name} @${a.x.toFixed(1)} dips ${(-a.y0).toFixed(3)} below its hinge`);
    if (a.z0 < CORRIDOR && a.z1 > -CORRIDOR) out.push(`${a.name} @${a.x.toFixed(1)} enters the corridor`);
    // The book: a card lies wholly in front of its page's spine or stands wholly behind it, and one that rides a
    // leaf lies wholly on that leaf.
    if (zs != null && qa.pg >= 0) {
      const at = qa.si * GAP, D = PAGE_Z - zs;
      if (qa.z > zs ? a.z0 < zs - 0.001 || a.z1 > PAGE_Z + 0.001 : a.z1 > zs + 0.001) out.push(`${a.name} @${a.x.toFixed(1)} (page ${qa.pg + 1}) lies across its page's spine or off its front: ${a.z0.toFixed(2)} … ${a.z1.toFixed(2)} against ${zs}`);
      if (qa.z < zs && qa.pg > 0 && a.z0 < zs - D + 0.02) out.push(`${a.name} @${a.x.toFixed(1)} (page ${qa.pg + 1}) is ${(zs - D - a.z0).toFixed(2)} too tall for the leaf it lies on`);
      if (qa.pg > 0 && (a.x0 < at - 3.3 || a.x1 > at + 3.3)) out.push(`${a.name} @${a.x.toFixed(1)} (page ${qa.pg + 1}) hangs off the side of its leaf`);
    }
    for (let j = i + 1; j < F.length; j++) {
      const b = F[j], qb = K.pops[j];
      if (qa.si === qb.si && qa.pg >= 0 && qb.pg >= 0 && qa.pg !== qb.pg) continue;   // never open together
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.004 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.004) {
        out.push(`${a.name} @${a.x.toFixed(1)} × ${b.name} @${b.x.toFixed(1)}`);
      }
    }
  });
  return out;
}

/** …and the mountain against the set: no stack may stand above a terrace where a card can lie, or up into the line. */
function auditHill(st) {
  const out = [], hill = st.hill, o = {};
  for (const q of st.K.pops) {
    const f = footprint(q), at = st.site[q.stop == null ? 0 : Math.round(q.stop / GAP)];
    let worst = 0;
    for (let x = f.x0; x <= f.x1; x += 0.2) for (let z = f.z0; z <= f.z1; z += 0.2) {
      const p = rel(at, x - at.i * GAP, 0, z);
      worst = Math.max(worst, hill.topAt(p[0], p[2]) - at.y);
    }
    if (worst > 0.001) out.push(`${q.name} @${q.x.toFixed(1)}: the cards stand ${worst.toFixed(3)} above its terrace`);
  }
  let worst = 0, where = 0;
  for (let s = st.path.s0; s <= st.path.s1; s += 0.1) {
    st.path.at(s, o);
    const under = o.y + deckAt(st.path, s, st.n);
    if (lean(-0.33, 0.013, o.bank)[1] < formAt(st.path, s, st.n) - 0.0005) out.push(`the sleepers dip into the deck at ${s.toFixed(1)}`);
    for (const z of [-0.53, -0.36, -0.18, 0, 0.18, 0.36, 0.53]) {
      const p = rel(o, 0, 0, z), d = hill.topAt(p[0], p[2]) - under;
      if (d > worst) { worst = d; where = s; }
    }
  }
  if (worst > 0.0005) out.push(`the cards reach ${worst.toFixed(3)} into the line at ${where.toFixed(1)}`);
  // A pier's leg stands on the highest card under it: none may stand above its foot plate.
  if (st.piers) for (const p of st.piers.parts) {
    if (Math.abs(p.a[0] - p.b[0]) > 1e-4 || Math.abs(p.a[2] - p.b[2]) > 1e-4 || p.w < 0.05) continue;     // the legs only
    const foot = Math.min(p.a[1], p.b[1]);
    for (const [dx, dz] of [[-0.03, -0.03], [0.03, -0.03], [-0.03, 0.03], [0.03, 0.03], [0, 0]]) {
      const d = hill.topAt(p.a[0] + dx, p.a[2] + dz) - foot;
      if (d > 0.0005) { out.push(`a pier leg passes ${d.toFixed(3)} into the cards at ${p.a[0].toFixed(1)},${p.a[2].toFixed(1)}`); break; }
    }
  }
  return out;
}

/** …and what flies: no course may come within its room of a card as it stands, of the train where it stops, or of
 *  the cards of the mountain under it. */
function auditAir(st) {
  const out = [], p = [0, 0, 0];
  for (const w of st.K.airways) {
    const at = st.site[w.si], X = w.si * GAP;
    let hit = null;
    for (let t = w.t0; t <= w.t1 && !hit; t += 0.04) {
      w.path(t, p);
      const dx = p[0], y = p[1], z = p[2], q = rel(at, dx, 0, z), over = y - Math.max(0, st.hill.topAt(q[0], q[2]) - at.y);
      if (over < w.floor - 0.001) hit = `comes ${over.toFixed(2)} over the ground at ${dx.toFixed(1)}, ${z.toFixed(1)}`;
      else if (Math.abs(z) < 0.22 + w.room && y < 0.62 + w.room && dx > -3.7 && dx < 1.8) hit = `meets the train at ${dx.toFixed(1)}`;
      else for (const c of st.books[w.si].tops[Math.max(0, w.pg)]) {
        if (dx > c.x0 - X - w.room && dx < c.x1 - X + w.room && Math.abs(z - c.z) < 0.1 + w.room && y < c.h + Math.min(w.room, 0.2)) { hit = `meets the ${c.name} at ${dx.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`; break; }
      }
    }
    if (hit) out.push(`${w.name} @stop ${w.si}: ${hit}`);
  }
  return out;
}

// ---------------------------------------------------------------- the camera

// Film language only: where the lens stands, how long it is, how it moves.
// Every shot keeps to the outer side of the line (the train always runs left
// to right), so cutting between them never flips the ride round. The outer
// side is also the downhill side: the ground falls away from the line there,
// which is why a lens can stand low on it and far off without a card in its way.
let ARRIVE = 0.14;              // (stops) the cut to a stop, as the train draws in and its page starts to open (`sized`)
const DESCENT = 6.2;            // (s) coming in from the overview: one move down out of the dark onto the first stop (`direct`)
let LEAVE = 0.1;                // …and the cut away from it, once the train has pulled out
const LEGS = ['track', 'dive', 'long', 'top', 'low', 'wide', 'crane'];   // one travelling shot per leg, in this order
const isWide = (k) => k === 'open' || k === 'run' || k === 'finale' || k.startsWith('wide');

const RIM = 0.32, FILL = 0.34;  // the light from behind and the light in the shadows, close in
const mix3 = (a, b, p) => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
const grow = (a, b, p) => a * Math.pow(b / a, p);       // sizes and distances ease as ratios, not as lengths

/** Between two framings. The look-at follows the size of the frame, so a pull-back opens out from its subject. */
function blend(a, b, p) {
  const h = grow(a.box[1], b.box[1], p), q = Math.abs(b.box[1] - a.box[1]) > 1e-3 ? (h - a.box[1]) / (b.box[1] - a.box[1]) : p;
  return {
    at: mix3(a.at, b.at, q), az: lerp(a.az, b.az, p), el: lerp(a.el, b.el, p),
    box: [grow(a.box[0], b.box[0], p), h], shift: [lerp(a.shift[0], b.shift[0], q), lerp(a.shift[1], b.shift[1], q)],
    focus: lerp(a.focus, b.focus, p), fov: lerp(a.fov, b.fov, p), tilt: lerp(a.tilt, b.tilt, p), band: lerp(a.band, b.band, p), fog: b.fog, env: lerp(a.env ?? 0.22, b.env ?? 0.22, p),
    aim: mix3(a.aim, b.aim, q), aim2: mix3(a.aim2, b.aim2, q), stop: p < 0.5 ? a.stop : b.stop, wide: lerp(a.wide || 0, b.wide || 0, p),
    rim: lerp(a.rim ?? RIM, b.rim ?? RIM, p), fill: lerp(a.fill ?? FILL, b.fill ?? FILL, p), rimFrom: b.rimFrom || a.rimFrom,
    light: {
      from: mix3(a.light.from, b.light.from, q), at: mix3(a.light.at, b.light.at, q),
      angle: lerp(a.light.angle, b.light.angle, p), power: grow(a.light.power, b.light.power, q), haze: lerp(a.light.haze, b.light.haze, p),
    },
  };
}

/** The lamp that travels with a stop or with the train: above and behind the lens, to its left. */
const lamp3 = (o, d, angle = 25, power = 300) => ({ from: rel(o, d - 6.5, 15, 9.5), at: rel(o, d + 0.6, 0, -2.4), angle, power, haze: 0.5 });

/**
 * The whole mountain and the train on it, from low enough that it stands over the lens. `k` sizes the frame,
 * `cap` leaves room for the words, `lift` raises the lens (0 at the mountain's knees … 1 looking down on it).
 */
function wide(st, tall, az, k, cap, lift = 0.35) {
  const R = st.hill.rad, H = st.hill.peak, el = tall ? lerp(13, 31, lift) : lerp(5, 25, lift), e = el / DEG;
  const a = (az - 68) / DEG, b = (az + 150) / DEG, L = R * 2.4;
  // Fitted to its height when the frame is wide and to its width when it is tall; the mist takes the rest.
  const seen = H * Math.cos(e) + 2 * R * Math.sin(e);
  return {
    // (A tall frame is fitted a little inside the foot, which is mist and loose decks: the line itself stays in.)
    at: [0, H * 0.46, 0], az, el, box: [(tall ? 1.9 : 2.2) * R * k, seen * 1.24 * k], env: 0.5, wide: 1,
    shift: tall ? [0, cap ? -0.22 : -0.02] : [cap ? 0.2 : 0, 0], focus: 0, fov: 30, tilt: 0.1, band: 0.4,
    aim: [0, H * 0.35, 0], aim2: [0, H * 0.35, 0],
    // The lamp rakes across from the lens's left, low enough to throw every terrace's shadow; the rim is behind the mountain.
    light: { from: [Math.sin(a) * L * 0.8, L * 0.6, Math.cos(a) * L * 0.8], at: [0, H * 0.3, 0], angle: 28, power: 480 * Math.pow(L / 20.5, 2), haze: 0.85 },
    rim: 1.5, rimFrom: [Math.sin(b) * L, L * 0.5, Math.cos(b) * L], fill: 0.42,
  };
}

/** A stop: three-quarters, from above, the set to the right of the words; it pushes in slowly while the train stands. */
function master(S, st, i, tall, by = null) {
  const o = st.site[i], d = by ?? clamp(st.x - i * GAP, -LEVEL, LEVEL);   // (`by`: stood by another place along its level: `sky`)
  const push = 1 - 0.06 * ease.out(clamp(st.cutT / 9)), arc = 3 * ease.inOut(clamp(st.cutT / 10)) - 1.5;
  const f = tall
    ? { box: [5.7 * push * (1 + st.fit), 11.2 * push * (1 + st.fit)], shift: [0, -0.27 - clamp((S.aspect - 0.47) * 1.3, 0, 0.16) - st.drop] }   // short phones: the set sits lower, clear of the caption (and a little smaller if it must: `st.fit`)
    : { box: [11.6 * push, 7 * push], shift: [0.24, -0.03] };      // wide: the set sits right of centre, the caption to its left
  f.at = rel(o, d + st.lead, 1.15, -1.9);
  f.az = o.deg - 9 + Math.sin(i * 1.05) * 4 + arc;
  f.el = 21.5 + Math.sin(i * 0.7 + 1) * 1.5;
  f.focus = -0.6; f.fov = 30; f.tilt = 0.85; f.band = 0.095; f.stop = i;
  // Sharp: the train on the way in, the train and the stop's subject once it stands.
  const fo = st.focus[i], here = 1 - smooth(0.03 / HILL.gap, 0.22 / HILL.gap, Math.abs(st.pos - i));
  f.aim = rel(o, d, 0.35, 0);
  f.aim2 = mix3(f.aim, rel(o, fo[0], fo[1], fo[2]), here);
  f.light = lamp3(o, d);
  return f;
}

// Going in. `IN_AT` seconds after a stop's shot comes on (the figure has landed and been read) the lens leaves the
// composed shot and goes in over `IN_DUR`: down to a little over the train's height, a few units off, on a wider
// lens, looking across the train into the set from up the line. It stands on the outer side of the track still,
// forward of every card (they all fold away from it), so nothing can meet it; and it never quite stops moving.
// The words go first: `st.bow` tells the Journey to take them off `BOW` seconds before the lens moves (they need
// 0.7 s to leave), so the set never comes up under type that is still on its way out.
const IN_AT = 4.2, IN_DUR = 2.1, FOV_IN = 46, BOW = 0.8;
// A page that is turned to is read a little sooner (`IN_AT2`: it is one more figure, not the stop's headline), and the lens comes
// back out to the composed shot (`OUT_DUR`) for a page being turned and while a hand is asking what something is:
// that is the shot the words have their room in.
const IN_AT2 = 4.0, OUT_DUR = 1.05;
// Getting out. At a stop a visitor can leave the train (the Journey says so: `st.out`). The words go, as they do for
// the lens going in, and the lens comes down off its crane to stand by the line: lower and nearer than it ever goes
// by itself, and theirs. A hand turns it much further round from here (`lookMax`), a tap on the set walks over to
// that place (`st.tapAt`, a point of the screen, is carried down to the ground of the page or onto the back row:
// `st.walkTo`), and something touched is walked up to. The train stands for as long as they are out (journey.js).
// Where it stands: always on the outer side of the line, whatever it is looking at. A place further back in the set
// is looked at from further off, never from among the cards (`far` in `foot`), so the standpoint itself can meet
// nothing; from there the hand's own limits hold as they do everywhere (`clear` and `paper` in `update`).
const FOOT_DUR = 1.7, FOOT_BACK = 1.3, FOOT_Y = 0.7, FOOT_Z = 0.62;
const WALK = { x: 2.9, z: [-3.3, -0.9] };       // how far along a stop, and how far back into it, there is to walk to
function foot(S, st, i, tall) {
  const o = st.site[i], c0 = CLOSE[st.ids[i]] || CLOSE.depart, c = tall ? c0.tall : c0, w = st.walk, g = st.cutT;
  const th = c.th * 0.8 + 3 * Math.sin(g * 0.13), el = 7.5 + 0.8 * Math.sin(g * 0.19 + 1);
  const far = (FOOT_Z - w.z) / (Math.cos(th / DEG) * Math.cos(el / DEG));
  const D = Math.max(far, (tall ? 5.2 * clamp(0.5 / S.aspect, 0.9, 1.25) : 4.0 * clamp(1.55 / S.aspect, 0.9, 1.3)) * w.k);
  const fov = tall ? 58 : 50;
  const f = { box: [0.01, 2 * D * Math.tan((fov * Math.PI) / 360)], shift: [0, tall ? -0.06 : -0.04] };
  f.at = rel(o, w.x, FOOT_Y, w.z);
  f.az = o.deg + th;
  f.el = el;
  f.focus = 0; f.fov = fov; f.tilt = 0.35; f.band = 0.34; f.stop = i;
  f.aim = f.at;
  f.aim2 = rel(o, w.x, FOOT_Y + 0.6, w.z);
  f.light = lamp3(o, clamp(st.x - i * GAP, -LEVEL, LEVEL));
  return f;
}
// With the paper figure (walker.js) it is the figure that gets out, and the lens follows it: from the outer side
// of the line still, and a little from up it, as low as it can stand and still see the figure over whatever is
// between them (the train, a card in front of it), and as near as it can stand without being in any card's room
// (each card's strip and a little round it, up to a little over its top), so the standpoint itself meets nothing.
const RIDE_D = { plane: [1.9, 1.4], balloon: [1.35, 1.2], buggy: [1.3, 1.15], scooter: [1.15, 1.08], skate: [1.12, 1.06] };   // [a tall screen, a wide one]
function follow(S, st, i, tall) {
  const o = st.site[i], F = st.fig, w = st.walk, g = st.cutT, X = i * GAP, dt = st.dt || 0;
  // Something it has just hit is answering: the lens opens out and up to take the card in, then comes back.
  const wa = F.watch, wk = wa ? Math.sin(Math.PI * clamp(wa.t / 2.6)) : 0;
  // Left standing (and finding something to do with itself), it is the subject: the lens comes round to its side
  // and in close, low enough to see its face and what it is holding.
  const nt = Math.max(F.fidK || 0, smooth(1.0, 2.2, F.still || 0)) * (1 - wk), cc = F.cam || { near: 0 };
  cc.near = (cc.near || 0) + (nt - (cc.near || 0)) * (dt > 0 ? damp(1.6, dt) : 1);
  const near = ease.inOut(clamp(cc.near));
  const th = lerp(-22 + 4 * Math.sin(g * 0.11), -54, near), ct = Math.cos(th / DEG), tt = Math.tan(th / DEG), fy = F.y + lerp(0.24, 0.2, near);
  // (What has to be seen over them: its head, on foot; on wheels, the machine under it too.)
  const oy = F.ride && !F.ride.air ? F.y + 0.05 : fy;
  const over = (x0, x1, z, h) => {
    const dz = z - w.z, x = w.x + dz * tt;
    return dz > 0.03 && x > x0 - 0.15 && x < x1 + 0.15 ? Math.atan2(h + 0.1 - oy, dz / ct) * DEG : 0;
  };
  // (Over the train always; over a card only so far: one that is still in the way turns to tracing paper, walker.js.)
  let need = 0;
  for (const q of st.tops[i]) need = Math.max(need, over(q.x0 - X, q.x1 - X, q.z + 0.06, q.h));
  const tx = st.x - X;
  need = Math.max(Math.min(need, 50), over(tx - 1.7, tx + 1.66, 0.24, 0.66));
  const el = clamp(lerp(need + 2, Math.max(need + 2, 20), near), 16, 54);
  const free = (D, e) => {
    const ce = Math.cos(e / DEG), cx = w.x + D * Math.sin(th / DEG) * ce, cy = fy + D * Math.sin(e / DEG), cz = w.z + D * ct * ce;
    if (cz > -0.5 && cz < (st.front ? st.front - 0.1 : 0.5) && cy < 1.0 && cx > tx - 1.95 && cx < tx + 1.95) return false;   // (st.front: a second line beside this one, duorail.js)
    for (const q of st.tops[i]) if (cx > q.x0 - X - 0.25 && cx < q.x1 - X + 0.25 && cz > q.z - 0.3 && cz < q.z + 0.4 && cy < q.h + 0.3) return false;
    return true;
  };
  // (Close in, it would rather rise a little than stand back.)
  // On something it rides (vehicles.js) the lens stands further back: the whole machine and where it is going, not a wing.
  const rw = F.ride && RIDE_D[F.ride.kind] ? RIDE_D[F.ride.kind][tall ? 0 : 1] : 1;
  cc.wide = (cc.wide || 1) + (rw - (cc.wide || 1)) * (dt > 0 ? damp(1.5, dt) : 1);
  let D = (tall ? 2.0 : 1.7) * (1 + (wa ? clamp((wa.at[1] + 0.5) / 1.2, 0.4, 1.6) : 0) * wk) * lerp(1, 0.6, near) * cc.wide, E = el;
  while (D < 9 && !free(D, E)) { if (near > 0.05 && E < el + 14) E += 2; else D += 0.08; }
  const cam = F.cam || (F.cam = { el: E, D, near: cc.near, wide: cc.wide }), k = dt > 0 ? damp(2.2, dt) : 1;
  cam.el += (E - cam.el) * k; cam.D += (D - cam.D) * k;
  const fov = tall ? 54 : 46;
  const f = { box: [0.01, 2 * cam.D * Math.tan((fov * Math.PI) / 360)], shift: [0, tall ? -0.12 : -0.08] };
  f.at = rel(o, w.x, wa ? lerp(fy, fy + wa.at[1] * 0.4, wk) : fy, w.z);
  f.az = o.deg + th;
  f.el = cam.el;
  f.focus = 0; f.fov = fov; f.tilt = 0.6; f.band = 0.1 + 0.25 * wk; f.stop = i;
  f.aim = rel(o, w.x, F.y, w.z);
  f.aim2 = rel(o, w.x, F.y + 0.38, w.z);
  f.light = lamp3(o, clamp(w.x, -LEVEL, LEVEL));
  // Off the page, out on the mountain (walker.js `roam`): the lens goes over to following it from behind, eased.
  const rk = (cam.roam = (cam.roam || 0) + ((F.roam && st.ground ? 1 : 0) - (cam.roam || 0)) * (dt > 0 ? damp(F.roam ? 1.4 : 2.2, dt) : 1));
  if (rk < 0.002) { cam.rth = th; return f; }
  const r = roamFrame(st, i, tall, th);
  return rk > 0.998 ? r : blend(f, r, ease.inOut(rk));
}
/**
 * Following the visitor about the mountain, off its stop's page: from behind it and a little above, turning round
 * after it as it goes (and not while it stands), up over anything (a stack, the line's deck) that would come between
 * them, and in closer where even that will not do. The lamp goes with it.
 */
function roamFrame(st, i, tall, th0) {
  const o = st.site[i], F = st.fig, w = st.walk, cam = F.cam, dt = st.dt || 0, T = st.ground;
  if (cam.rth == null) cam.rth = th0;
  if (cam.ry == null) cam.ry = F.y;
  // (Behind its heading, as it moves: the shorter way round from where the lens is.)
  if (F.v > 0.15 || F.air) {
    const want = Math.atan2(-Math.cos(F.yaw), Math.sin(F.yaw)) * DEG;
    let e = want - cam.rth; e -= 360 * Math.round(e / 360);
    cam.rth += e * (dt > 0 ? damp(F.air ? 0.6 : 1.3, dt) : 1);
  }
  cam.ry += (F.y - cam.ry) * (dt > 0 ? damp(F.air ? 3 : 6, dt) : 1);
  const th = cam.rth, fy = cam.ry + 0.26, P = rel(o, w.x, fy, w.z);
  // Up until nothing stands between it and the lens; closer in if that is not enough.
  const sees = (D, e) => {
    const c = Math.cos(e / DEG), dx = Math.sin(th / DEG) * c, dz = Math.cos(th / DEG) * c, dy = Math.sin(e / DEG);
    for (let s = 0.25; s <= D + 0.3; s += 0.15) {
      const q = rel(o, w.x + dx * s, fy + dy * s, w.z + dz * s);
      if (T.top(q[0], q[2]) > q[1] - 0.12) return false;
    }
    return true;
  };
  let D = tall ? 2.7 : 2.3, E = 20;
  while (E < 66 && !sees(D, E)) E += 4;
  while (D > 0.9 && !sees(D, E)) D -= 0.2;
  const k = dt > 0 ? damp(2.4, dt) : 1;
  if (cam.rel == null) { cam.rel = E; cam.rD = D; }
  cam.rel += (E - cam.rel) * (E > cam.rel ? damp(5, dt || 1) : k); cam.rD += (D - cam.rD) * (D < cam.rD ? damp(6, dt || 1) : k);
  // (Never into the ground itself, eased or not: straight up over it.)
  const low = (Dd, e) => {
    const c = Math.cos(e / DEG), q = rel(o, w.x + Math.sin(th / DEG) * c * Dd, fy + Math.sin(e / DEG) * Dd, w.z + Math.cos(th / DEG) * c * Dd);
    return T.top(q[0], q[2]) > q[1] - 0.2;
  };
  for (let n = 0; n < 30 && cam.rel < 80 && (low(cam.rD * 0.5, cam.rel) || low(cam.rD, cam.rel) || low(cam.rD * 1.25, cam.rel)); n++) cam.rel += 2;      // (the frame can be drawn closer in than asked, to fit the words)
  const fov = tall ? 54 : 46;
  return {
    box: [0.01, 2 * cam.rD * Math.tan((fov * Math.PI) / 360)], shift: [0, tall ? -0.12 : -0.08],
    at: P, az: o.deg + th, el: cam.rel, focus: 0, fov, tilt: 0.6, band: 0.1, stop: i,
    aim: rel(o, w.x, F.y, w.z), aim2: rel(o, w.x, F.y + 0.38, w.z), light: lampAt(P),
  };
}
// In from the sky (journey.js `from: 'sky'`): the figure flies down under a paper wing onto the train, which is out on
// a track it lays itself in the air (walker.js `fromSky`, `skyTrack`), and the train brings it round and down onto
// the line and in to the first stop. The lens goes with them through five framings, each eased into the next to the
// second derivative so it never lurches:
//   • with the figure as it flies, from behind it and a little above and to one side, the mountain ahead of it and
//     the train coming up its track far below;
//   • round to their side as they close: the two of them, the figure and the cab's doorway it is flying at, a frame
//     as wide as they are apart (so it closes in as they do, and is in on the doorway as the figure swings through);
//   • out again once the figure is aboard and the train pulls away: the train small in the air on the track
//     unrolling ahead of it and folding away behind, round the turn back to the mountain;
//   • and, as it comes down onto the line, the first stop's own composed shot, which the ride goes on from as the
//     descent's does.
// Where the first two look is the figure's own place followed on a spring, and the third the train's, so the lens
// trails what it follows a little and comes level with it as it slows. All of it is in the world's terms: the place
// they meet is nowhere near a stop. (The ride cannot be taken on elsewhere before it is over: journey.js `go`.)
const SKY_IN = 2.6, SKY_OUT = 3.2;
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const SKP = new THREE.Vector3();
/** A lamp for something out in the air at `p`: the stops' own, stood `q` times as far off to light `q` times as much. */
const lampAt = (p, q = 1) => ({ from: [p[0] - 6.5 * q, p[1] + 15 * q, p[2] + 9.5 * q], at: [p[0] + 0.6, p[1] - 0.35, p[2] - 1.2], angle: 25, power: 300 * q * q, haze: 0.5 });
/** A point followed on a spring that is sent ahead along how the point is going, so it trails it only a little. */
function trail(m, tg, dt, w = 3.2) {
  if (!m.A) { m.A = tg.slice(); m.V = [0, 0, 0]; m.P = tg.slice(); m.U = [0, 0, 0]; }
  const A = m.A, V = m.V, P = m.P, U = m.U;
  for (let j = 0; j < 3; j++) {
    if (dt > 0) U[j] += ((tg[j] - P[j]) / dt - U[j]) * damp(6, dt);
    P[j] = tg[j];
    V[j] += (w * w * (tg[j] + U[j] * (1.4 / w) - A[j]) - 2 * w * V[j]) * dt; A[j] += V[j] * dt;
  }
  return A;
}
function sky(S, st, dt, tall) {
  const F = st.fig, k = st.sky, fs = F.sky, fall = !!fs && fs.ph === 'fall';
  k.t += dt;
  // The figure, in the world (it is in the terms of where it is met, and then the engine's: walker.js). What is
  // followed is the middle of it and its wing; how far above its feet that is goes over gently when it lets go of
  // the wing, so what follows it is never moved at once.
  const up = fall ? 0.56 : 0.3;
  k.o = k.o == null ? up : k.o + (up - k.o) * damp(5, dt);
  const par = F.fig.root.parent;
  par.updateWorldMatrix(true, false);
  const tg = par.localToWorld(SKP.set(F.X + F.x, F.y + k.o, F.z)).toArray();
  const A = trail(k.fig || (k.fig = {}), tg, dt);
  // …the doorway at the back of the cab on the side it comes in by, and the train (a little ahead of its middle:
  // where it is going is what there is to see).
  // (Off the line, not the car: the car dips at every rail joint, and the lens is not to.)
  const e = st.path.at(st.x + 1.05, TR), ce = Math.cos(e.psi), se = Math.sin(e.psi), cp = Math.cos(e.pitch), sp = Math.sin(e.pitch);
  const door = [e.x + (-0.49 * cp - 0.5 * sp) * ce - 0.12 * se, e.y - 0.49 * sp + 0.5 * cp, e.z - (-0.49 * cp - 0.5 * sp) * se - 0.12 * ce];
  const o = st.path.at(st.x + 0.9, TR), T = trail(k.train || (k.train = {}), [o.x, o.y + 0.55, o.z], dt, 2.4);

  // With the figure, from behind.
  const a = { at: A, az: -74 + 3 * Math.sin(k.t * 0.21), el: 15, box: tall ? [2.9, 5.2] : [5.4, 3.0], shift: [0, tall ? 0.16 : 0.12], focus: 0, fov: 30, tilt: 0.5, band: 0.3, env: 0.3 };
  a.aim = a.aim2 = tg;
  a.light = lampAt(A, 1.15);
  // The two of them. (The frame's size is rounded off where they are close: the figure goes close by the doorway's
  // point on its way in, and a frame sized straight off how far apart the two are would turn back on itself there.
  // Far apart, it grows with them.)
  const apart = Math.hypot(A[0] - door[0], A[1] - door[1], A[2] - door[2]), h = Math.hypot(apart, 0.3) - 0.3;
  const kk = 0.64 + 1.1 * Math.tanh(0.5 * h) + 0.3 * Math.log1p(Math.exp(1.6 * (h - 4.5))) / 1.6;
  const mid = [(A[0] + door[0]) / 2, (A[1] + door[1]) / 2 + 0.1, (A[2] + door[2]) / 2];
  const b = { at: mid, az: -30 + 2 * Math.sin(k.t * 0.2), el: 17, box: tall ? [2.1 * kk, 3.7 * kk] : [4.2 * kk, 2.35 * kk], shift: [0, -0.04], focus: 0, fov: 30, tilt: 0.6, band: 0.2, env: 0.3 };
  b.aim = tg;
  b.aim2 = [door[0], door[1] - 0.1, door[2]];
  b.light = lampAt(mid, 1 + 0.12 * Math.min(h, 6));
  // The train on its track in the air.
  const c = { at: T, az: -24 + 4 * Math.sin(k.t * 0.17), el: 21, box: tall ? [5.6, 9.9] : [11.2, 6.3], shift: [0, -0.02], focus: 0, fov: 30, tilt: 0.6, band: 0.22, env: 0.3 };
  c.aim = [o.x, o.y + 0.35, o.z];
  c.aim2 = door;
  c.light = lampAt(T, 1.7);
  // (Each move starts when they get that far: near enough to be one picture; aboard; and round the turn for home.)
  if (k.a == null && (!fall || apart < 6.2)) k.a = 0;
  if (k.c == null && (!fs || fs.inGap)) k.c = -0.7;
  if (k.a != null) k.a += dt;
  if (k.c != null) k.c += dt;
  const pa = smoother(clamp((k.a ?? 0) / SKY_IN)), pc = smoother(clamp((k.c ?? 0) / SKY_OUT));
  // (…and the last by where the train is, not when: it is on the stop's shot as the train rolls onto its level. That
  // shot stands still until the train is on the level and goes with it from there, at once; come on to from a move,
  // that would be a jolt. So here it is already going with the train as the lens arrives: it picks the train up
  // gently on the way down the last straight, and is the stop's own shot, to the hair, from the level on.)
  const x0 = -LEVEL - 5.2, w = 5, q = clamp((st.x - x0 + w) / (2 * w));
  const by = Math.min(LEVEL, st.x > x0 + w ? st.x : x0 + 2 * w * q * q * q * (1 - q / 2));
  const pd = smoother(clamp((st.x - (st.path.s0 - SKYLINE.home - 6.5)) / (-LEVEL - 0.05 - (st.path.s0 - SKYLINE.home - 6.5))));
  const f = blend(blend(blend(a, b, pa), c, pc), master(S, st, 0, tall, by), pd);
  k.done = pd >= 1 && st.x >= -LEVEL && F.mode === 'cab';
  return f;
}
/** Driving: from behind the cab and out to the side, the driver at its window and the line running on ahead. */
function cabin(S, st, tall) {
  const k = clamp(Math.abs(st.vel) / 5), g = st.cutT;
  const o = st.path.at(st.x + 1.05, TR), deg = o.psi * DEG;
  const D = (tall ? 3.3 : 2.6) * (1 + 0.2 * k), fov = tall ? 50 : 40;
  const f = { box: [0.01, 2 * D * Math.tan((fov * Math.PI) / 360)], shift: [0, tall ? -0.14 : -0.08] };
  f.at = rel(o, 0.3 + 0.5 * k, 0.4, 0);
  f.az = deg - lerp(44, 54, k) + 2.5 * Math.sin(g * 0.27);
  f.el = lerp(15, 11, k) + 0.8 * Math.sin(g * 0.31 + 1);
  f.focus = 0; f.fov = fov; f.tilt = 0.45; f.band = 0.2;
  f.aim = rel(o, -0.29, 0.45, 0.05);
  f.aim2 = rel(o, 1.4, 0.3, 0);
  f.light = lamp3(o, 0);
  return f;
}
// A stop as a picture to post. The share sheet borrows the stage (share.js, chapterloop.js) and asks for the ride
// with `share`: the train standing at one stop, its book open at one page, and this framing for as long as it is
// lent: three-quarters and from above, as a stop is always first seen, with the set in the upper part of the frame
// (the foot is the words') and filling it. It comes round a little while it is on, so the picture is never still.
function posed(S, st, i) {
  const o = st.site[i], sq = S.aspect > 0.9, g = st.cutT, fo = st.focus[i], EL = 19, ce = Math.cos(EL / DEG), se = Math.sin(EL / DEG);
  // How high the page's cards reach in the picture (a card further back stands higher in it), against the part of
  // the frame the piece leaves the picture (chapterloop.js: from under the top edge to where the words begin).
  let top = 2.6;
  for (const c of st.tops[i]) top = Math.max(top, c.h * ce - c.z * se);
  const win = sq ? [0.125, 0.62] : [0.145, 0.74], W = 7.4;
  const H = Math.max(W / S.aspect, ((top + 0.25) / (win[1] - win[0])) * 1.04);
  const pos = (win[0] + win[1]) / 2 + ((top - 0.25) / 2 - (1.2 * ce + 1.9 * se)) / H;
  const f = { box: [H * S.aspect, H], shift: [0, (0.5 - pos) * 2] };
  f.at = rel(o, 0, 1.2, -1.9);
  f.az = o.deg - 15 + 0.7 * g;
  f.el = EL;
  f.focus = -0.6; f.fov = 30; f.tilt = 0.8; f.band = 0.12; f.stop = i;
  f.aim = rel(o, 0, 0.35, 0);
  f.aim2 = rel(o, fo[0], fo[1], fo[2]);
  f.light = lamp3(o, 0);
  return f;
}
/** Every card as it stands before anything has played: up where the train is (the open page's only), down elsewhere. */
function settle(st, K) {
  for (const q of K.pops) {
    const B = q.pg < 0 ? null : st.books[q.si];
    q.r = q.o = standing(q, st.x) && (!B || q.pg === B.page) && (q.after == null || K.reduced) ? 1 : 0;
    q.kick = 0;
    q.g.rotation.x = q.dir * HALF * (1 - q.o);
  }
}
/** Where a visitor first stands when they get out: before what the lens goes in to look at. */
function standAt(st, i, tall) {
  const c0 = CLOSE[st.ids[i]] || CLOSE.depart, c = tall ? c0.tall : c0;
  return { x: clamp(c.at[0], -WALK.x, WALK.x), z: clamp(c.at[2], -2.4, -1.2), k: 1 };
}
// Per stop: what it looks at, from how far round (degrees from square-on; − is from up the line), how high, and
// how far off on a wide screen and on a tall one. `tall`: what a tall screen does differently. It shows half as much
// across, so there the lens looks at the building the stop is about and not the middle of the page, and where the
// set is a long one (the street, the runway) it stands further up the line and looks down its length.
const CLOSE = {
  depart: { at: [0.5, 1.0, -1.7], th: -32, el: 9, d: [4.7, 7.8], tall: { at: [0.1, 1.0, -1.7] } },
  volume: { at: [0.2, 1.15, -2.1], th: -27, el: 8, d: [4.9, 8.2], tall: { at: [-0.25, 1.15, -2.1] } },
  spike: { at: [0, 1.5, -2.1], th: -22, el: 7, d: [5.0, 8.6] },
  vendors: { at: [-0.2, 0.95, -1.9], th: -30, el: 9, d: [5.1, 8.2], tall: { at: [-0.3, 0.95, -1.9], th: -52, d: [5.1, 9.2] } },
  map: { at: [0.7, 1.0, -1.8], th: -44, el: 11, d: [6.0, 8.6], tall: { at: [0.15, 1.0, -1.8], th: -57, d: [6.0, 8.9] } },
  agents: { at: [0.3, 1.15, -1.8], th: -28, el: 9, d: [4.8, 8.0], tall: { at: [-0.5, 1.15, -1.8], th: -23 } },
  clock: { at: [0, 1.75, -3.1], th: -21, el: 6, d: [5.8, 9.4] },
  terminus: { at: [0.3, 1.0, -1.8], th: -26, el: 9, d: [4.7, 7.8], tall: { at: [-0.45, 1.0, -1.8], th: -21 } },
  own: { at: [0.4, 0.95, -1.7], th: -30, el: 9, d: [4.6, 7.6], tall: { at: [0.05, 0.95, -1.7] } },
};
for (const c of [...Object.values(CLOSE), ...Object.values(MORE.close).flat()]) if (c) c.tall = c.tall ? { ...c, ...c.tall, tall: null } : c;
function close(S, st, i, tall) {
  const pg = st.books[i].page, more = pg && MORE.close[st.ids[i]] ? MORE.close[st.ids[i]][pg - 1] : null;
  const o = st.site[i], c0 = more || CLOSE[st.ids[i]] || CLOSE.depart, c = tall ? c0.tall : c0, d = clamp(st.x - i * GAP, -LEVEL, LEVEL);
  // The frame is fitted by its height; a narrow window stands further off so the set still fits across it.
  const D = tall ? c.d[1] * clamp(0.5 / S.aspect, 0.9, 1.3) : c.d[0] * clamp(1.55 / S.aspect, 0.9, 1.4), g = st.cutT;
  const f = { box: [0.01, 2 * D * Math.tan((FOV_IN * Math.PI) / 360)], shift: tall ? [0, -0.05] : [0, -0.02] };
  f.at = rel(o, c.at[0], c.at[1], c.at[2]);
  f.az = o.deg + c.th + 5 * Math.sin((g - IN_AT) * 0.17);
  f.el = c.el + 1.3 * Math.sin((g - IN_AT) * 0.23 + 1);
  f.focus = 0; f.fov = FOV_IN; f.tilt = 0.5; f.band = 0.26; f.stop = i;
  f.aim = rel(o, d, 0.35, 0);
  f.aim2 = f.at;
  f.light = lamp3(o, d);
  return f;
}

/** A leg: one travelling shot, set by how far along the leg the train is, so it scrubs. */
function leg(S, st, key, tall) {
  const o = st.path.at(st.x, TR), deg = o.psi * DEG, kind = key.replace(/\d+$/, '');
  const u = ease.inOut(clamp((st.pos - Math.floor(st.pos) - LEAVE) / (1 - ARRIVE - LEAVE)));
  // The wide: the lens goes round the mountain with the train, sinking as the train comes down.
  if (kind === 'wide') return wide(st, tall, deg + lerp(34, 12, u), 1 - 0.07 * u, 0, lerp(0.55, 0.25, u));
  const both = (a, b) => [grow(a[0], b[0], u), grow(a[1], b[1], u)];
  let f;
  // Low tracking: at wheel height beside the engine, drifting ahead of it.
  if (kind === 'track') f = { at: rel(o, 0.3, 0.38, 0), az: deg + lerp(34, 46, u), el: lerp(3.5, 6, u), box: tall ? [3.5, 6.2] : [6.4, 3.6], shift: tall ? [0, -0.04] : [0.1, -0.1], fov: 30, tilt: 0.55, band: 0.2 };
  // Crane: starts low behind the last coach, rises and opens out as the train drops away below it.
  else if (kind === 'crane') f = { at: rel(o, 0.2, 0.4, 0), az: deg + lerp(-50, -34, u), el: lerp(8, 34, u), box: tall ? both([3.4, 6], [8, 14]) : both([5.6, 3.2], [14, 8.2]), shift: [0, -0.05], fov: 30, tilt: lerp(0.55, 0.7, u), band: 0.18 };
  // Dive: over the train's shoulder from up the line, looking down the fall of the mountain it is about to take.
  else if (kind === 'dive') f = { at: rel(o, 2.2, 0.2, 0), az: deg + lerp(-72, -62, u), el: lerp(24, 15, u), box: tall ? both([5.4, 9.6], [4.4, 7.8]) : both([11.5, 6.6], [9.4, 5.4]), shift: tall ? [0, 0.08] : [0, 0.12], fov: 38, tilt: 0.45, band: 0.26 };
  // Long lens: from far down the line and below it, the train coming on with the terraces it has left stacked close above it.
  else if (kind === 'long') f = { at: rel(o, 0, 0.5, 0), az: deg + lerp(64, 72, u), el: lerp(-5, -2.5, u), fog: 0.005, box: tall ? [3.6, 6.4] : [7.5, 4.2], shift: tall ? [0, -0.06] : [0, -0.08], fov: 9, tilt: 0.4, band: 0.25 };
  // Top shot: straight down, the frame turning with the line. Every lid faces the lens here and mirrors the
  // room, so the room is turned down for this one shot: it should sit as dark as the stops either side of it.
  else if (kind === 'top') f = { at: rel(o, 0.8, 0, 0), az: deg, el: 80, env: 0.15, box: tall ? [7.5, 13] : [15, 8.6], shift: [0, 0], fov: 30, tilt: 0.45, band: 0.3 };
  // Low angle: from below the girder, looking up at the train with the stacks above it.
  else f = { at: rel(o, 0, 0.7, 0), az: deg + lerp(-30, -18, u), el: lerp(-9, -5, u), box: tall ? [3.6, 6.4] : [6.6, 3.8], shift: tall ? [0, 0.1] : [0, 0.12], fov: 30, tilt: 0.5, band: 0.22 };
  f.focus = 0;
  f.aim = f.aim2 = rel(o, 0, 0.35, 0);
  f.light = kind === 'long' ? { from: rel(o, 8, 34, 20), at: rel(o, -10, 0, -7), angle: 38, power: 1500, haze: 0.3 } : lamp3(o, 0, 27, kind === 'top' ? 100 : 300);
  return f;
}

/** Which shot this moment is, and its framing. Cuts land on the beats; the two long moves are eased. */
function direct(S, st, dt) {
  const n = st.n, pos = st.pos ?? 0, tall = S.aspect < 0.9;
  const near = clamp(Math.round(pos), 0, n - 1), off = Math.abs(pos - near), toward = (near - pos) * st.vel;
  // In at ARRIVE on the way in, out at LEAVE on the way out; between the two a held train stays where it was.
  let inStop = st.zone === near;
  if (off < LEAVE) inStop = true; else if (off > ARRIVE) inStop = false; else if (toward > 0.02) inStop = true; else if (toward < -0.02) inStop = false;
  // Come down onto the first stop from the overview (the descent, below), the lens is on its shot from then on,
  // though the train is still rolling in.
  if (st.landed && near === 0 && pos < 0 && (st.to ?? 0) === 0) inStop = true;
  const to = st.to ?? near, far = (st.span || 0) > 1.5 && !(inStop && near === to);
  const drv = st.drive, away = !!(st.fig && st.fig.away);
  let key;
  if (far) key = 'run';                                           // a long run is watched from far off
  else if (pos < -ARRIVE && !(st.landed && inStop)) key = 'open';    // rolling in to the first stop
  // Driving (journey.js `drive`): over the driver's shoulder, the line ahead, for as long as the train is under way
  // and a moment after it has drawn up.
  else if (drv && !away && (drv.v > 0.0015 || drv.hold || drv.halt < 1.2)) key = 'drive';
  else if (inStop) key = st.done && near === n - 1 ? 'finale' : 'stop' + near;
  else { const j = clamp(Math.floor(pos), 0, n - 2); key = (S.reduced ? 'wide' : LEGS[j % LEGS.length]) + j; }
  // In the gondola (gondola.js) the lens is the cabin's, whatever the train is doing; the words still come at each stop.
  const rope = !!(st.gondola && st.ropeway && !st.share);
  if (rope) key = 'gondola';
  if (st.theater && st.amphi && !st.share) key = 'amphi';         // in a seat at the amphitheater (amphi.js)
  // The descent holds the opening's key (and so no words yet) for as long as the train is rolling in to the first
  // stop; asked to go on elsewhere before it is down, it lets go, and the lens glides from wherever it is.
  if (st.arrive != null) {
    if (key === 'open' || key === 'stop0') key = 'open';
    else { st.arrive = null; st.glide = true; st.sky = null; }
  }
  st.zone = inStop && key !== 'run' && key !== 'open' && key !== 'drive' && key !== 'amphi' ? near : -1;   // the Journey shows a stop's words while this says so

  if (key !== st.key) {
    const was = st.key;
    if (was === 'open' && key === 'stop0' && st.landed) {
      // Down: the descent ended on this very framing, so nothing changes but the name (its clock runs on with it).
      st.key = key; st.snap = false; st.move = null;
    } else {
      // Two moves are not cuts: the pull-back that ends the ride, and one wide shot handing over to another.
      // (…and into the gondola and out of it again the lens flies, up to the cabin and back down to the train.)
      const gd = was === 'gondola' || key === 'gondola' || was === 'amphi' || key === 'amphi';
      const soft = !!(was && st.last) && (gd || st.glide || (isWide(was) && isWide(key)) || (key === 'finale' && was === 'stop' + (n - 1)));
      st.move = soft ? { from: gd ? { ...st.last } : st.last, t: 0, dur: gd ? 2.8 : st.glide ? 1.8 : isWide(was) ? 2.4 : 7.5, gd } : null;
      st.key = key; st.cutT = 0; st.snap = !soft; st.in = 0; st.foot = 0; st.walk = st.walkTo = null;
      st.glide = false; st.landed = false;
      if (key === 'run') st.runFrom = clamp(pos, 0, n - 1);
    }
  }
  st.cutT += dt;

  let f;
  st.bow = false;
  if (key === 'gondola') {
    st.in = 0; st.foot = 0; st.walk = st.walkTo = null;
    f = st.ropeway.shot(S, st, tall, (i) => st.site[i]);
  } else if (key === 'amphi') {
    st.in = 0; st.foot = 0; st.walk = st.walkTo = null;
    f = st.amphi.shot(S, st, tall);
  } else if (key.startsWith('stop')) {
    f = master(S, st, near, tall);
    if (st.share) { st.in = 0; st.last = f = posed(S, st, near); return f; }       // lent to the share sheet: one framing, held
    // …and then it goes in (see `close`), and stays in until the cut away, a page being turned, or a hand asking.
    // (Out of the train the lens goes in at once, and with reduced motion too: it was asked for. There it cuts. With
    // the figure it stays out until the figure is back at the controls, and stays on it while what it hit answers.)
    // (…and on it still when the ride has been sent on with it out there: the train is held until it is back in
    // (journey.js `tick`), and it is seen to run back and climb in.)
    const out = (!!st.out && st.to === near) || away, q = S.reduced ? 1e3 : 1;
    const B = st.books[near], busy = !!B.turn || (st.pgAt === near && clamp(st.pg | 0, 0, B.n - 1) !== B.page) || (!!st.read && !(st.fig && out));
    st.bow = !busy && (out || (!S.reduced && st.act[near] > (B.page ? IN_AT2 : IN_AT) - BOW));
    st.bowT = st.bow ? st.bowT + dt : 0;                             // (the words have BOW to leave in, whenever it goes)
    st.in = clamp(st.in + (st.bow && st.bowT >= BOW ? (dt / IN_DUR) * q : (-dt / OUT_DUR) * q));
    // …and from there, or straight from the composed shot, down to where the visitor stands.
    if (out && !st.walk) { st.walk = st.fig ? { x: st.fig.x, z: st.fig.z, k: 1 } : standAt(st, near, tall); st.walkTo = { ...st.walk }; }
    st.foot = clamp(st.foot + (out ? (dt / FOOT_DUR) * q : (-dt / FOOT_BACK) * q));
    if (st.walk) {
      const w = st.walk, to = st.walkTo, k = damp(2.2, dt);
      w.x += (to.x - w.x) * k; w.z += (to.z - w.z) * k; w.k += (to.k - w.k) * k;
      if (!out && st.foot <= 0) st.walk = st.walkTo = null;
    }
    if (st.in > 0) {
      let c = close(S, st, near, tall);
      if (st.foot > 0 && st.walk) c = blend(c, st.fig ? follow(S, st, st.fig.mode === 'out' && st.fig.i >= 0 ? st.fig.i : near, tall) : foot(S, st, near, tall), ease.inOut(st.foot));
      f = blend(f, c, ease.inOut(st.in));
    }
  }
  // The descent, coming in from the overview: one unbroken move from high over the far side of the summit, round and
  // down onto the first stop's composed shot, timed to the train rolling in. Both ends are framings the ride already
  // has (the arrival's wide, still; the stop's shot, which moves only as the train and its own slow push do) and the
  // move between them eases in and out to the second derivative (smootherstep), so the lens leaves at rest and arrives
  // at exactly the speed of the shot it becomes: no step in speed anywhere, and no cut. (Sizes ease as ratios: the
  // lens's distance falls at an even rate in the eye's terms, a long way at first and inches at the end.)
  else if (key === 'open' && st.arrive != null) {
    st.arrive += dt;
    if (st.sky) {
      // (In from the sky instead: down once the figure is in the cab and the lens on the stop's shot.)
      f = sky(S, st, dt, tall);
      if (st.sky.done) { st.arrive = null; st.landed = true; st.sky = null; }
    } else {
      const p = clamp(st.arrive / DESCENT), e = smoother(p);
      f = blend(wide(st, tall, -122, 1.32, 0, 2.15), master(S, st, 0, tall), e);
      if (p >= 1) { st.arrive = null; st.landed = true; }
    }
  }
  // The opening otherwise: from the mountain's knees, looking up at where the train stands; the lens rises and comes
  // round as it rolls in.
  else if (key === 'open') { const a = ease.inOut(smooth(START, -ARRIVE, pos)); f = wide(st, tall, lerp(-46, -22, a), lerp(1.1, 0.96, a), 0, lerp(0.05, 0.4, a)); }
  else if (key === 'run') { const mid = (st.runFrom + to) / 2; f = wide(st, tall, st.path.at((mid + (clamp(pos, 0, n - 1) - mid) * 0.45) * GAP, TR).psi * DEG + 10, 1, 0, 0.5); }
  // The end: back out to all of it, the whole way down now lit, and the lens keeps going round.
  else if (key === 'drive') f = cabin(S, st, tall);
  else if (key === 'finale') { const q = Math.max(0, st.cutT - 4); f = wide(st, tall, st.site[n - 1].deg + 24 + 1.6 * (q - 2 * (1 - Math.exp(-q / 2))), tall ? 1 : 1.16, 1, 0.3); }
  else f = leg(S, st, key, tall);
  if (st.move) {
    const m = st.move;
    m.t += dt;
    // (the cabin's lens can face any way round the mountain: turn the short way to or from it)
    if (m.gd) { const d = m.from.az - f.az; m.from.az = f.az + d - 360 * Math.round(d / 360); }
    f = blend(m.from, f, ease.inOut(clamp(m.t / m.dur)));
    if (m.t >= m.dur) st.move = null;
  }
  st.last = f;
  return f;
}

// ---------------------------------------------------------------- the shot

const P = { x: 0, y: 0 }, O = {}, TR = {}, V = new THREE.Vector3();
const TAN30 = Math.tan(Math.PI / 12);         // the stage frames for a 30° lens; a longer one stands further back
const LOOKS = ['fog', 'range', 'near', 'tilt', 'tiltY', 'tiltBand', 'env'];
// Looking round. A hand on the picture (journey.js, `st.look`) turns the lens about what the shot is looking at
// and brings it nearer; let go, it eases back to the shot as composed. How far depends on the shot (`st.lookMax`,
// which the Journey keeps the hand inside): a stop is a place to look round, the wide shots turn freely too, and a
// travelling shot gives only a little, because its lens stands low among the cards. Whatever the hand asks, the
// lens stays as far above the cards as the shot itself stands (0.6 at most is asked): see `clear` in `update`.
const NOLOOK = { az: 0, el: [0, 0], zoom: [0, 0] };
// Inside the gondola the hand turns your head, as far round as it likes (gondola.js takes it from there).
const FPLOOK = { az: 1e4, el: [-1e4, 1e4], zoom: [-0.6, 0.4] };
const AROUND = [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]];

// The world made ahead by the loader, until Story first opens (`rails.setup`): { key, st }.
let kept = null;
function dropKit(S, st) {
  const K = st.K;
  // The stacks' faces are the stage's own card: take the mountain out before the paper is thrown away.
  // (Materials are dropped, not disposed, so that their programs are still there the next time: kit.js `disposeTree`.)
  if (st.extras) { for (const e of st.extras) if (e.drop) e.drop(); st.extras = null; st.front = 0; st.footPad = 0; }
  if (st.flats) st.flats.wake();
  if (st.marbles) { st.marbles.dispose(); st.marbles = null; }
  if (st.amphi) { st.amphi.drop(); st.amphi = null; st.theater = false; }
  if (st.hill) { for (const m of st.hill.meshes) { K.root.remove(m); m.dispose(); } st.hill.mesh.geometry.dispose(); st.hill.ghost.dispose(); }
  S.world.remove(K.root);
  disposeTree(K.root, true);
  K.owned.forEach((t) => t.dispose());
}

// The night paper and how a sheet of it is printed, for anything else folded in the same stock (flight.js).
export { C as PAPER, paperTex, fibre };
// What another file needs to lay more of the line into this world (duorail.js: the second line of a shared ride). Each
// thing it adds goes in `st.extras` ({ update(S, st, dt), drop() }), is stepped with the train and is dropped with the
// world. Nothing here depends on it: without that file the ride is as it was.
export const RAILKIT = { makePath, buildTrain, lean, formAt, deckAt, girderAt, parapetAt, underAt, between, rel, ballastTex, timberTex, girderTex, PAPER: C, get GAP() { return GAP; }, LEVEL, GAUGE, DECK, SLEEPER, WHEEL, PIER, PARAPET, GIRDER, JOINT, CORRIDOR };

export const rails = {
  // A miniature: a narrow band of the frame is sharp, the rest falls away.
  lens: { tilt: 0.85, tiltY: 0.36, tiltBand: 0.13, range: 9, near: 6, bloom: 0.55, streak: 0.1, threshold: 0.62, exposure: 1.02, fog: 0.015, haze: 0.45, dust: 0.5, par: 1.0, env: 0.22 },
  fadeIn: 1.2,

  setup(S, p) {
    const stops = p.stops && p.stops.length > 1 ? p.stops : [{ id: 'depart' }, { id: 'terminus' }];
    // Story's world is the biggest thing the stage makes (a few hundred milliseconds on a laptop, more on a phone,
    // and as long again to send its pictures to the GPU), so the loader makes it once behind the curtain
    // (scene.js `warm`) and it is kept, never shown, for the first time Story opens with the same stops and figure.
    // A world that has been ridden has had pages turned and pieces moved: that one is thrown away on the way out.
// (…and the same size of mountain: hillsize.js. The measures are set from it before anything is laid.)
    sized(hillNow());
    const key = `${S.reduced ? 1 : 0}|${p.type || ''}|${HILL.key}|${JSON.stringify(stops)}`;
    if (kept && kept.key === key && !p.warm) {
      const st = (S.state = kept.st);
      kept = null;
      S.world.add(st.K.root);
      st.warm = false;
      return this.ready(S, p, st);
    }
    if (kept) { dropKit(S, kept.st); kept = null; }
    const st = S.state;
    st.key0 = key; st.warm = !!p.warm; st.size = HILL;
    const born = performance.now();              // (how long the world takes to make: the test panel shows it)
    const K = makeKit(S.reduced);
    st.K = K;
    st.n = stops.length;
    const path = (st.path = makePath(st.n));
    st.site = stops.map((s, i) => site(K, path, i));
    st.ids = stops.map((s) => s.id);
    // Each stop is a book (see "The book"): its first page is the stop's own set, the rest are turned to.
    st.books = stops.map((s, i) => {
      const X = i * GAP, zs = SPINE[s.id] ?? -4.5;
      K.stop = X; K.into = st.site[i].inner; K.pg = 0;
      const focus = [(BUILD[s.id] || depart)(K, X, s)];
      (MORE.pages[s.id] || []).forEach((fn, k) => {
        if (!s.pages || !s.pages[k + 1]) return;
        K.pg = focus.length;
        focus.push(fn(K, X, s, { zs, zc: zs - 0.55, hb: -zs - 2.5, deep: PAGE_Z - zs - 0.65, page: s.pages[k + 1] }));
      });
      K.pg = 0;
      const B = book(K, st.site[i], i, X, zs, focus);
      // What a touched card throws up: a handful of notes off its top, in front of its own sheet, gone within the second.
      K.pg = -1;
      K.flock(26, 'bill', (a, t, put) => {
        const b = B.burst;
        if (!b) return;
        for (let k = 0; k < 26; k++) {
          const r1 = rnd(k, 61) - 0.5, r2 = rnd(k, 62), r3 = rnd(k, 63), u = b.t - r2 * 0.18;
          if (u <= 0 || u >= 1.5) continue;
          const up = 1 - Math.exp(-3.2 * u), out = 1 - Math.exp(-2.4 * u);
          put(k, X + b.at[0] + r1 * 0.95 * out, b.at[1] + 0.1 + (0.75 + 0.6 * r2) * up - 0.22 * Math.pow(Math.max(0, u - 0.55), 2), b.at[2] + 0.3 + r3 * 0.3 * out,
            r1 * 6 + u * 4, u * (4 + 3 * r2), r3 * 5 + u * 3, smooth(0, 0.08, u) * (1 - smooth(0.9, 1.5, u)));
        }
      });
      K.pg = 0;
      return B;
    });
    st.focus = st.books.map((B) => B.focus[0]);
    // The way in is level with the first stop and on its page's heading.
    K.stop = null; K.into = st.site[0].inner;
    scenery(K, -10.25, -3.75, 0);
    K.into = null;
    land(K, path, st.site);
    // The track in the air, for coming in from the sky; and where on it the rider is met (the figure flies in that
    // frame's terms: walker.js `fromSky`).
    st.skyTrack = skyTrack(K, path);
    st.skyRig = new THREE.Group();
    { const o = path.at(SKYLINE.at, {}); st.skyRig.position.set(o.x, o.y, o.z); st.skyRig.rotation.y = o.psi; }
    K.root.add(st.skyRig);
    Object.assign(st, buildTrain(K));
    st.wheelSet = trimTrain(st, K);
    st.hill = mountain(K, S, path, st.site);
    st.piers = piers(K, path, st.n, st.hill);
    st.ground = terrain(st, RAILKIT);
    st.air = air(K, S, path, st.site, st.hill);
    // The gondola's ropeway, folded away until it is asked for (gondola.js). (Never at the cost of the ride.)
    // (its riders are each their own figure, the visitor's own among them: walker.js)
    try { st.ropeway = typeof gondola === 'function' ? gondola(K, st, path, rel, { figure: (type) => paperFigure(C, type, K.owned), posed: posedFigure, type: p.type }) : null; } catch (e) { st.ropeway = null; console.warn('gondola', e); }
    // The amphitheater (amphi.js), only with the test's flag; made after the world, and the ride never waits on it.
    st.amphi = null;
    if (AMP) import('./amphi.js').then((m) => { if (st.K === K) st.amphi = m.amphitheater(K, st, path, rel, { figure: (type) => paperFigure(C, type, K.owned), posed: posedFigure, type: p.type }); }).catch((e) => console.warn('amphi', e));
    S.world.add(K.root);
    // Where each stop's cards top out once they stand (the caption above has to stay clear of them).
    // (A page at a time: only the open page's cards stand.)
    for (const B of st.books) B.tops = B.focus.map(() => []);
    for (const q of K.pops) {
      if (q.stop == null) continue;
      const fp = (q.fp = footprint(q)), c = { x0: fp.x0, x1: fp.x1, h: fp.h, z: q.z, name: q.name };
      st.books[q.si].tops.forEach((list, p) => { if (q.pg < 0 || q.pg === p) list.push(c); });
    }
    st.tops = st.books.map((B) => B.tops[0]);
    // What each hinge casts a shadow with while it stands (lying flat, its shadow falls under itself: not drawn).
    for (const q of K.pops) { q.casts = []; q.down = null; q.g.traverse((o) => { if (o.isMesh && o.castShadow) q.casts.push(o); }); }
    st.drop = 0; st.fit = 0;
    st.pg = 0; st.pgAt = -1; st.read = false; st.poke = null; st.play = null; st.spots = []; st.spotN = 0; st.bowT = 0;
    st.out = false; st.foot = 0; st.walk = st.walkTo = null; st.tapAt = null; st.walkBy = 0;   // a visitor off the train (see `foot`)
    // …who is a paper figure (walker.js): it drives the train, and gets out and walks about. What the Journey asks of
    // it: the keys held, a jump, the thing nearest it, back aboard (from a tap on the train), and Drive.
    st.fig = makeWalker(K, st, C, GAP, p.type);
    st.marbles = marbles(K, st);              // steel balls lying about, for its feet and the train to knock about
    st.buildMs = performance.now() - born;
    return this.ready(S, p, st);
  },

  /** What every opening of the ride starts from, whether its world was just made or was made ahead and kept. */
  ready(S, p, st) {
    const K = st.K;
    st.drop = 0; st.fit = 0; st.dropV = 0; st.fitV = 0; st.dropW = 0; st.fitW = 0;
    st.pg = 0; st.pgAt = -1; st.read = false; st.poke = null; st.play = null; st.spots = []; st.spotN = 0; st.bowT = 0;
    st.out = false; st.foot = 0; st.walk = st.walkTo = null; st.tapAt = null; st.walkBy = 0;
    st.keys = null; st.jump = false; st.useNear = false; st.wantIn = false; st.drive = null; st.hits = 0;
    st.gondola = false; if (st.ropeway) st.ropeway.reset();
    st.theater = false; if (st.amphi) st.amphi.reset();
    st.in = 0;                                // how far the lens has gone in at this stop (0 the composed shot … 1 in)

    st.pos = p.at ?? 0;
    st.x = st.pos * GAP;
    // Opened at a page (coming back from the share sheet, or posed for it: `posed`).
    st.share = !!p.share;
    if (p.page) {
      const i = clamp(Math.round(st.pos), 0, st.n - 1), B = st.books[i];
      B.page = clamp(p.page | 0, 0, B.n - 1);
      st.tops[i] = B.tops[B.page]; st.focus[i] = B.focus[B.page];
      st.pg = B.page; st.pgAt = i;
    }
    st.vel = 0; st.vel0 = 0; st.lead = 0; st.puffT = 0; st.puffI = 0; st.chuff = 0;
    st.slack = st.cars.map(() => ({ x: 0, v: 0 }));
    st.key = null; st.cutT = 0; st.zone = -1; st.move = null; st.last = null;
    st.act = new Float32Array(st.n);          // each stop's own clock: seconds its shot has been on
    st.gaze = { az: 0, el: 0, zoom: 0 };      // how far the lens is turned from the shot right now
    st.look = null; st.lookMax = NOLOOK;
    // Arriving from the overview, the ride fades up slowly and the first shot is a crane down onto the mountain.
    st.arrive = p.arrive && !S.reduced ? 0 : null;
    st.landed = false; st.glide = false;
    if (p.arrive) S.fadeIn = S.reduced ? 1.2 : 2.4;
    // …or from the sky (journey.js `from: 'sky'`): the figure comes down onto the train under a canopy, and the lens
    // with it (`sky`). With reduced motion it is any arrival: the ride fades up, the figure at the controls.
    st.sky = p.from === 'sky' && st.arrive != null && st.fig ? { t: 0, a: null, c: null, A: null, V: null, done: false } : null;
    // (…and the train is not on the line yet but out on the track it lays itself, already under way: skyline.js.)
    if (st.sky) { st.pos = skyRun(0) / GAP; st.x = st.pos * GAP; st.vel = SKYLINE.v0; }
    if (st.sky) S.fadeIn = 1.5;               // (…and it fades up sooner: the flight it follows was already this picture.)
    st.skyTrack.reset(st.x);
    if (st.fig) { if (st.sky) st.fig.fromSky(st); else if (st.fig.sky) st.fig.seat(); }
    // Start folded as this spot on the line would have it, so the first frame is already true.
    // (A card that waits for its stop's act starts down: the act has yet to play.)
    settle(st, K);
    S.floorAt(null);
    // The fog on the ground lies no deeper than the page over the last stop's terrace, which is on the ground (`FLOOR`).
    { const o = st.site[st.n - 1]; FLOOR.uFloorBay.value.set(o.x, o.z, Math.cos(o.psi), Math.sin(o.psi)); FLOOR.uFloorBox.value.set(-0.8, -3.7, 6.2, 5.6); }
    // The wide shot stands far back: the key light's shadow has to reach across the whole mountain.
    // (…of whatever size: the lamp stands off in step with it.)
    S.key.shadow.camera.far = 320 * Math.max(HILL.rad, HILL.gap);
    S.key.shadow.camera.updateProjectionMatrix();
    FLOOR.uFloorLie.value.x = DROP - 0.05;
    this.update(S, 0, 0);
    // Every page already lying shut is drawn as one from the first frame (made once, with the world).
    if (!st.flats) st.flats = flats(st, K, GAP);
    st.flats.ready(st.x, st.warm);
  },

  update(S, dt) {
    const st = S.state, K = st.K;
    if (!K) return;
    const t = S.time, path = st.path;
    const x = (st.pos ?? 0) * GAP;
    const v = dt > 0 ? (x - st.x) / dt : 0;
    st.vel += (v - st.vel) * damp(5, dt);
    st.x = x;

    // The train. Each car sits on its own spot of the line and takes its heading, its slope and the track's lean,
    // and on top of that does what a real one does: the couplings stretch as it pulls away and close up as it
    // brakes (each car on a spring, a little under-damped, so it settles with one small surge), every wheelset
    // dips at the rail joints, and at speed the cars rock a little on their springs.
    const acc = dt > 0 ? (st.vel - st.vel0) / dt : 0, pace = clamp(Math.abs(st.vel) / 3);
    st.vel0 = st.vel;
    st.cars.forEach((g, i) => {
      const sp = st.slack[i];
      if (dt > 0) {
        const want = i * clamp(-acc * 0.004, -0.03, 0.03);
        sp.v += ((want - sp.x) * 70 - sp.v * 7) * Math.min(dt, 1 / 30);
        sp.x += sp.v * Math.min(dt, 1 / 30);
      }
      const s = x + g.userData.at + sp.x;
      path.at(s, O);
      const knock = (d) => { const j = (((s + d) % JOINT) + JOINT) % JOINT, q = Math.min(j, JOINT - j) / 0.045; return Math.exp(-q * q) * pace; };
      const kf = knock(0.3), kr = knock(-0.3);
      g.position.set(O.x, O.y - 0.004 * (kf + kr), O.z);
      g.rotation.set(-O.bank + Math.sin(t * 2.6 + i * 1.9) * 0.009 * pace, O.psi, O.pitch + 0.009 * (kr - kf));
    });
    for (const w of st.wheels) w.rotation.y = -x / WHEEL;
    if (st.wheelSet) st.wheelSet.update();
    // The rods: the crank pins go round with the drivers (0.045 out from the axle), the coupling rod rides them
    // level, and the main rod runs from the middle pin to the crosshead sliding on the cylinder's line.
    const ax = WHEEL + 0.047, crank = 0.045;
    for (const r of st.rods) {
      const th = -x / WHEEL + r.phase, cx = Math.cos(th) * crank, cy = Math.sin(th) * crank;
      r.couple.position.x = cx; r.couple.position.y = ax + cy;
      const px = 0.03 + cx, xh = px + Math.sqrt(0.36 * 0.36 - cy * cy);
      r.main.position.set((px + xh) / 2, ax + cy / 2, r.main.position.z);
      r.main.rotation.z = Math.atan2(-cy, xh - px);
      r.cross.position.set(xh, ax, r.cross.position.z);
    }
    st.cars[0].updateMatrixWorld();
    if (st.extras) for (const e of st.extras) e.update(S, st, dt);    // more of the line, laid by another file (RAILKIT)
    if (st.skyTrack) st.skyTrack.update(x, Math.max(Math.abs(v), Math.abs(st.vel)), dt);   // the track in the air, laid ahead of the train and folded away behind it

    // Where the train is decides which cards should stand; each then takes its
    // own time to get there, so a fast scrub still folds softly and a card caught
    // half-way simply turns back.
    // A stop's act runs on a clock of its own: it starts when the stop's shot comes on (the same moment its words
    // do), holds while the train pulls out, and is wound back once the train is well away and the page is shut.
    const A = st.act;
    // (Once started it runs on while the train pulls out, so what is in the air goes on flying behind it.)
    for (let i = 0; i < st.n; i++) {
      if (Math.abs(x - i * GAP) > 4.5) A[i] = 0;
      else if (st.zone === i || A[i] > 0) A[i] += dt;
    }
    // A hand has touched something (the Journey says what, `st.poke`): it answers, and throws up a few notes.
    if (st.poke != null) {
      const B = st.books[clamp(st.pgAt, 0, st.n - 1)], c = K.touches.find((q) => q.si === B.i && q.pg === B.page && q.key === st.poke);
      // (Out of the train the figure goes up to it and has a go, and it answers when it is hit: walker.js `use`.)
      if (!(c && st.fig && st.fig.mode === 'out' && st.fig.use(c, B))) {
        if (c) { c.t = 0; if (c.burst && !K.reduced) B.burst = { at: c.at, t: 0 }; }
        if (c && st.out && st.walk && !st.fig) st.walkTo = { x: clamp(c.at[0], -WALK.x, WALK.x), z: clamp(c.at[2], WALK.z[0], WALK.z[1]), k: 0.84 };
      }
      st.poke = null;
    }
    // The page's activity (journey.js, `play`): out of the train the figure goes over and plays with it (walker.js
    // `play`); aboard, the thing answers by itself and throws its notes up.
    if (st.play != null) {
      const B = st.books[clamp(st.pgAt, 0, st.n - 1)], c = K.touches.find((q) => q.si === B.i && q.pg === B.page && q.key === st.play);
      if (!(c && st.fig && st.fig.mode === 'out' && st.fig.playAt && st.fig.playAt(c, B)) && c) { c.t = 0; if (!K.reduced) B.burst = { at: c.at, t: 0 }; }
      st.play = null;
    }
    for (let i = 0; i < st.n; i++) { const B = st.books[i]; if (B.burst && (B.burst.t += dt) > 1.7) B.burst = null; turnBook(st, i, dt, x); }
    const k = dt > 0 ? damp(14, dt) : 1;
    for (const q of K.pops) {
      const B = q.pg < 0 ? null : st.books[q.si];
      // (Up where the train is; and at a stop the visitor has walked to on their own, for them: walker.js `rehome`.)
      const up = (standing(q, x) || (q.stop != null && (q.si === st.roamAt || (st.roamOthers && st.roamOthers.has(q.si))))) && (!B || (B.page === q.pg && !B.turn)) && (q.after == null || K.reduced || A[q.si] >= q.after);
      q.r = up ? Math.min(1, q.r + dt / UP) : Math.max(0, q.r - dt / DOWN);
      q.o += (openAt(q.r, K.reduced) - q.o) * k;
      const breathe = K.reduced ? 0 : Math.sin(t * 0.8 + q.ph) * 0.011 * clamp(q.o);
      q.g.rotation.x = q.dir * (HALF * (1 - q.o) - breathe + (q.kick + (q.bump || 0)) * clamp(q.o));
      const down = q.o < 2e-3;
      if (q.down !== down && q.casts) { q.down = down; for (const m of q.casts) m.castShadow = !down; }
    }
    // (An act, a flock or a wheel belongs to a page: its clock runs only while that page is the open one.)
    const now = (c) => (c.si < 0 ? 0 : c.pg < 0 || st.books[c.si].page === c.pg ? A[c.si] : 0);
    for (const c of K.acts) c.fn(now(c), t);
    // What flies: in the air from the moment its stop's act starts, and grown small before it is put away as the
    // train leaves it behind, so nothing is ever taken out of a picture at its full size. (With reduced motion only
    // what has come to rest is shown: the planes on the ground.)
    for (const F of K.flocks) {
      const a = now(F), away = Math.abs(x - F.si * GAP), on = a > 0 && away < 4.5 && (!K.reduced || F.calm);
      if (F.mesh.visible !== on) F.mesh.visible = on;
      if (!on) continue;
      FL.F = F; FL.k = (1 - smooth(3.1, 4.4, away)) * (F.pg < 0 ? 1 : st.books[F.si].air);
      F.used.fill(0);
      F.fn(a, t, place);
      for (let k = 0; k < F.n; k++) if (!F.used[k]) F.mesh.setMatrixAt(k, GONE);
      F.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const s of K.spins) s.mesh.rotation.z += s.speed * (s.gust && !K.reduced ? s.gust(now(s)) : 1) * dt;
    for (const s of K.sways) s.mesh.rotation.z = s.base + Math.sin(t * s.speed + s.ph) * s.amp;
    if (K.wires) for (const w of K.wires) {
      const u = (t * 0.22 + w.ph) % 1;
      w.m.position.x = lerp(w.a, w.b, u);
      w.m.position.y = WIRE - 0.18 * 4 * u * (1 - u) - 0.009;
      w.m.scale.setScalar(smooth(0, 0.08, u) * (1 - smooth(0.92, 1, u)) * (K.reduced ? 1 : smooth(0.9, 1.5, A[K.wireStop])));
    }
    // The clock's hands run from twelve to the hour once the tower stands, and back as it folds.
    if (K.hands) {
      const H = K.hands;
      H.k += (smooth(0.55, 1, H.pop.r) - H.k) * damp(1.6, dt);
      H.hour.rotation.z = -H.k * (H.h / 12) * TAU - H.extra / 12;
      H.minute.rotation.z = -H.k * H.h * TAU - H.extra;
    }
    // What has been touched answers for a few seconds: its card tips back on its hinge and springs up (it only
    // ever leans the way it folds), and whatever else it does, it does after its page's act has had its say.
    for (const c of K.touches) {
      if (c.t >= 4) continue;
      c.t += dt;
      if (c.pop) c.pop.kick = c.t < 4 && !K.reduced ? 0.42 * Math.exp(-2.2 * c.t) * Math.abs(Math.sin(6.5 * c.t)) : 0;
      if (c.fn && c.t < 4 && !K.reduced) c.fn(c.t, dt);
    }
    // A shut page far from the train is drawn as one (railfuse.js); anything about to move on it, as itself.
    if (st.flats) st.flats.update(x, dt);

    // Smoke. The engine chuffs with its drivers, four beats to a turn of them (and never more than six a second,
    // when the beats run together into one plume); standing, it lets go a slow round every second and a half. A
    // round stays where it was let go and the train runs out from under it; it leaves the stack fast, slows,
    // opens out and thins away, drifting back over the mountain on a light air (away from every lens).
    const moving = Math.abs(st.vel) > 0.08;
    st.chuff += Math.abs(st.vel) * dt;
    st.puffT += dt;
    if (moving ? st.chuff >= Math.max((TAU * WHEEL) / 4, Math.abs(st.vel) / 6) : st.puffT > 1.5) {
      st.chuff = 0; st.puffT = 0;
      const i = st.puffI++, q = st.puffs[i % st.puffs.length], k = moving ? clamp(Math.abs(st.vel) / 6) : 0;
      st.cars[0].localToWorld(V.set(st.stackX, st.top + 0.06, 0));
      path.at(x + 1.4, O);
      q.born = t; q.x = V.x; q.y = V.y; q.z = V.z;
      // At speed a round is gone within a few car lengths; standing, it hangs over the engine a while.
      q.life = lerp(3.2, 1.3, k); q.rise = lerp(0.5, 0.7, k); q.size = lerp(0.7, 0.95, k) * (0.85 + 0.3 * rnd(i, 71));
      q.dx = -Math.sin(O.psi) * 0.2; q.dz = -Math.cos(O.psi) * 0.2; q.spin = (rnd(i, 72) - 0.5) * 0.8;
      q.m.material.rotation = rnd(i, 73) * TAU;
    }
    for (const q of st.puffs) {
      const a = (t - q.born) / (q.life || 3);
      q.m.visible = a > 0 && a < 1;
      if (!q.m.visible) continue;
      const up = 1 - Math.exp(-3 * a);
      q.m.position.set(q.x + q.dx * a, q.y + q.rise * up, q.z + q.dz * a);
      q.m.material.rotation += q.spin * dt;
      const w = q.size * 0.36 * ease.out(span(a, 0, 0.12)) * (0.45 + 1.2 * up) + 0.0001;
      q.m.scale.set(w, w, 1);
      q.m.material.opacity = 0.62 * (1 - ease.inOut(span(a, 0.12, 1)));
    }

    // The camera. At speed it leads the train a little.
    st.lead += (clamp(st.vel * 0.16, -0.9, 0.9) - st.lead) * damp(2.5, dt);
    const tall = S.aspect < 0.9;
    // A visitor off the train has tapped the set (a point of the screen, as it was last drawn): the ray through it
    // is carried, in the stop's own terms, down to the ground of the page, or onto the back row if it meets that
    // first, and that is where they walk to. Or they have stepped along the line (`walkBy`, the keys).
    if (st.tapAt || st.walkBy) {
      const tp = st.tapAt, by = st.walkBy, i = st.zone;
      st.tapAt = null; st.walkBy = 0;
      if (st.fig) { if (tp && st.fig.mode === 'out') st.fig.tap(S, st, tp); }
      else if (i >= 0 && st.out && st.walk && st.walkTo) {
        if (by) st.walkTo = { x: clamp(st.walkTo.x + by, -WALK.x, WALK.x), z: st.walkTo.z, k: st.walkTo.k };
        else if (S.w_ && S.h_) {
          const o = st.site[i], cam = S.camera, cs = Math.cos(o.psi), sn = Math.sin(o.psi);
          V.set((tp.x / S.w_) * 2 - 1, 1 - (tp.y / S.h_) * 2, 0.5).unproject(cam).sub(cam.position);
          const wx = cam.position.x - o.x, wz = cam.position.z - o.z;
          const px = wx * cs - wz * sn, py = cam.position.y - o.y, pz = wx * sn + wz * cs;
          const dx = V.x * cs - V.z * sn, dy = V.y, dz = V.x * sn + V.z * cs;
          const g = dy < -1e-4 ? (FOOT_Y - py) / dy : Infinity, b = dz < -1e-4 ? (ROW.b - pz) / dz : Infinity, s = Math.min(g, b);
          if (s > 0 && s < 1e4) st.walkTo = { x: clamp(px + dx * s, -WALK.x, WALK.x), z: clamp(pz + dz * s, WALK.z[0], WALK.z[1]), k: 0.84 };
        }
      }
    }
    st.dt = dt;
    if (st.fig) st.fig.update(S, st, dt, t);
    if (st.marbles) st.marbles.update(S, st, dt);
    if (st.ropeway) { st.ropeway.want(!!st.gondola && !st.share, st.pos, !!st.share); st.ropeway.update(S, st, dt); }
    if (st.amphi) st.amphi.update(S, st, dt);
    let f = direct(S, st, dt);
    const frame = (g) => {
      const z = TAN30 / Math.tan((g.fov * Math.PI) / 360);
      const fr = { at: g.at, az: g.az, el: g.el, box: [g.box[0] * z, g.box[1] * z], shift: g.shift, focus: g.focus };
      S.shoot(fr, fr, 0);
      const cam = S.camera, D = S.camDist, np = clamp(D * 0.04, 0.1, 12), fp = D * 2.5 + 160;
      if (cam.fov !== g.fov || cam.near !== np || cam.far !== fp) { cam.fov = g.fov; cam.near = np; cam.far = fp; cam.updateProjectionMatrix(); }
    };
    // Looking round: how far this shot lets the lens be turned, and where the hand has it now.
    const gz = st.gaze, lk = st.look, live = !!(lk && lk.live);
    const lim = (st.lookMax = st.arrive != null ? NOLOOK
      : f.fp ? FPLOOK
      : f.wide > 0.5 ? { az: 70, el: [Math.max(-8, Math.min(0, 4 - f.el)), 26], zoom: [-0.5, 0.12] }
      : f.stop != null ? (st.in > 0.5 && st.foot > 0.5 ? { az: 112, el: [Math.min(0, 2 - f.el), Math.max(0, 62 - f.el)], zoom: [-0.8, 0.4] }
        : st.in > 0.5 ? { az: 84, el: [Math.min(0, 3 - f.el), Math.max(0, 60 - f.el)], zoom: [-0.95, 0.3] } : { az: 58, el: [Math.min(0, 9 - f.el), Math.max(0, 62 - f.el)], zoom: [-0.6, 0.18] })
      : { az: 16, el: [-4, Math.max(0, Math.min(8, 86 - f.el))], zoom: [-0.2, 0.1] });
    if (st.snap && !live) gz.az = gz.el = gz.zoom = 0;                   // a cut starts from the shot as it was composed
    {
      const k = damp(live ? 14 : 3, dt);
      gz.az += (clamp(lk ? lk.az : 0, -lim.az, lim.az) - gz.az) * k;
      gz.el += (clamp(lk ? lk.el : 0, lim.el[0], lim.el[1]) - gz.el) * k;
      gz.zoom += (clamp(lk ? lk.zoom : 0, lim.zoom[0], lim.zoom[1]) - gz.zoom) * k;
      if (f.fp) gz.az = gz.el = gz.zoom = 0;                            // (inside the gondola the head turns, not the lens)
    }
    const turned = () => !f.fp && Math.abs(gz.az) + Math.abs(gz.el) + Math.abs(gz.zoom) * 40 > 0.02;
    const gazed = (h) => { if (h.fp || !turned()) return h; const z = Math.exp(gz.zoom); return { ...h, az: h.az + gz.az, el: h.el + gz.el, box: [h.box[0] * z, h.box[1] * z] }; };
    // How far the lens stands above the cards under and beside it.
    const clear = () => { const c = S.camPos; let top = 0; for (const [dx, dz] of AROUND) top = Math.max(top, st.hill.topAt(c.x + dx, c.z + dz)); return c.y - top; };
    // …and how far it stands from this stop's paper as it stands, and from the train (close in, a hand can bring
    // the lens right into the set: it may go between the cards, never through one).
    const paper = () => {
      if (f.stop == null) return 9;
      const at = st.site[f.stop], c = S.camPos, wx = c.x - at.x, wz = c.z - at.z, cs = Math.cos(at.psi), sn = Math.sin(at.psi);
      const lx = wx * cs - wz * sn, ly = c.y - at.y, lz = wx * sn + wz * cs, X = f.stop * GAP, tx = x - X;
      let best = Math.hypot(Math.max(tx - 3.7 - lx, 0, lx - tx - 1.8), Math.max(ly - 0.62, 0), Math.max(Math.abs(lz) - 0.22, 0));
      for (const q of st.tops[f.stop]) best = Math.min(best, Math.hypot(Math.max(q.x0 - X - lx, 0, lx - q.x1 + X), Math.max(ly - q.h, 0), Math.max(Math.abs(lz - q.z) - 0.1, 0)));
      return best;
    };
    frame(f);
    const looking = turned();
    if (looking) {
      const need = Math.min(0.6, clear()), room = Math.min(0.3, paper());
      frame(gazed(f));
      let gave = false;
      for (let i = 0; i < 10 && turned() && (clear() < need || paper() < room); i++) { gz.az *= 0.8; gz.el *= 0.8; gz.zoom *= 0.8; gave = true; frame(gazed(f)); }
      if (gave && live) { lk.az = gz.az; lk.el = gz.el; lk.zoom = gz.zoom; }                     // the hand goes no further that way
    }

    // The words stand above the set (st.cap: where they end, as a share of the screen's
    // height; the Journey measures it). If this stop's tallest card would reach them the
    // whole set sinks a little, eased, and never so far that the train leaves the frame.
    // (While someone is looking round the words have stepped back, and the set stays where it is.)
    // (Nor once the lens has gone in: the words have stepped back for that too.)
    // And where sinking cannot make the room (a short phone, a page with a tall card: the track is at the foot of the
    // frame already) the set is framed a little smaller as well (`st.fit`, see `master`), which lowers its top and
    // lifts the track both. It grows back to its size before it rises again, so the two never work against each other.
    const held = looking || st.in > 0.01;
    let want = held ? st.drop : 0, fit = held ? st.fit : 0;
    if (!held && tall && f.stop != null && !st.move && S.h_ && st.cap > 0) {
      const at = st.site[f.stop], half = S.h_ / 2;                       // one unit of shift is half the screen
      const ask = () => {
        let top = Infinity;
        for (const c of st.tops[f.stop]) for (const cx of [c.x0, c.x1]) {
          const q = rel(at, cx - f.stop * GAP, c.h, c.z);
          top = Math.min(top, S.project(q[0], q[1], q[2], P).y);
        }
        const need = (st.cap * S.h_ + 14 - top) / half;                  // + sink further, − room to rise again
        const q = rel(at, clamp(x - f.stop * GAP, -LEVEL, LEVEL), 0, st.front || CORRIDOR);
        const room = (S.h_ - (st.footPad || 34) - S.project(q[0], q[1], q[2], P).y) / half;  // how far the track can still sink (st.front, st.footPad: a second line, and a bar under it)
        fit = clamp(st.fit + (need > room ? (need - room) * 0.5 : need < 0 ? need * 0.5 : 0), 0, 0.42);
        want = fit > 0.002 && need < 0 ? st.drop : clamp(st.drop + Math.min(need, room), 0, 0.3);
      };
      ask();
      // On the cut to a stop the set is already where it has to be: it does not arrive and then sink.
      if (st.snap) { for (let k = 0; k < 10; k++) { st.drop = want; st.fit = fit; f = st.last = master(S, st, f.stop, tall); frame(f); ask(); } st.dropV = st.fitV = 0; }
    }
    // (Each eased as a spring that is critically damped, after what it is asked for has itself been eased: it sets off
    // from rest and comes to rest with no step in its speed or in how fast that changes, so the set never starts to
    // sink with a jolt, as the words arrive at the end of the descent above all.)
    if (st.snap) { st.dropW = st.drop; st.fitW = st.fit; }
    for (let k = 0, m = Math.max(1, Math.ceil(dt * 120)), h = dt / m; k < m; k++) {
      st.dropW = (st.dropW ?? st.drop) + (want - (st.dropW ?? st.drop)) * Math.min(1, 6 * h);
      st.fitW = (st.fitW ?? st.fit) + (fit - (st.fitW ?? st.fit)) * Math.min(1, 6 * h);
      st.dropV = (st.dropV || 0) + (36 * (st.dropW - st.drop) - 12 * (st.dropV || 0)) * h; st.drop += st.dropV * h;
      st.fitV = (st.fitV || 0) + (36 * (st.fitW - st.fit) - 12 * (st.fitV || 0)) * h; st.fit += st.fitV * h;
    }
    const g = gazed(f);                       // the shot as the lens now stands: the lights and the air go by this

    // The key lamp belongs to the shot; the rim and the fill keep their place relative to the lens. From far off
    // the rim stands behind the whole mountain and is turned up: it is what cuts the mountain out of the dark.
    const ra = (g.az + 155) / DEG, fa = (g.az - 28) / DEG;
    S.light({ ...f.light, rim: f.rim ?? RIM, rimFrom: f.rimFrom || [Math.sin(ra) * 10.8, 3, Math.cos(ra) * 10.8], fill: f.fill ?? FILL });
    S.fill.position.set(Math.sin(fa) * 10, 1, Math.cos(fa) * 10);
    // Far off it is moonlight that lights the mountain, and that light is silver, a little bluer with distance.
    S.key.color.setRGB(lerp(0.945, 0.80, f.wide || 0), lerp(0.957, 0.86, f.wide || 0), 1);
    // …and the engine's own.
    S.spark.position.copy(st.cars[0].localToWorld(V.set(0.95, 0.34, 0.05)));
    S.spark.intensity = 2.4;

    // The air and the sharp band follow the distance: close in it is a miniature, far off the whole mountain holds.
    const L = S.lens, D = S.camDist;
    L.fog = f.fog ?? Math.min(0.015, 0.5 / D);
    // From far off the air has a colour: the far side of the mountain sinks into a cold haze, not into black.
    S.scene.fog.color.setRGB(lerp(0.012, 0.050, f.wide || 0), lerp(0.012, 0.056, f.wide || 0), lerp(0.012, 0.070, f.wide || 0));
    st.air.update(st, t, dt, g);
    L.range = Math.max(9, D * 0.55);
    L.near = Math.max(6, D * 0.5);
    L.tilt = f.tilt;
    L.env = f.env ?? 0.22;                    // far off, the metal takes more of the room
    if (S.h_) {
      const yA = 1 - S.project(f.aim[0], f.aim[1], f.aim[2], P).y / S.h_;
      const yB = 1 - S.project(f.aim2[0], f.aim2[1], f.aim2[2], P).y / S.h_;
      L.tiltY = (yA + yB) / 2;
      L.tiltBand = Math.abs(yB - yA) / 2 + f.band;
    }
    // What a hand can touch on the open page, and where each is on the screen: the Journey marks them and takes the taps.
    let ns = 0;
    if (f.stop != null && S.h_) {
      const B = st.books[f.stop], at = st.site[f.stop];
      if (!B.turn) for (const c of K.touches) {
        if (c.si !== f.stop || c.pg !== B.page || (c.pop ? c.pop.o < 0.9 : A[f.stop] < 0.9)) continue;
        const q = rel(at, c.at[0], c.at[1], c.at[2]);
        S.project(q[0], q[1], q[2], P);
        if (P.behind) continue;
        const sp = st.spots[ns] || (st.spots[ns] = {});
        sp.key = c.key; sp.x = P.x; sp.y = P.y; ns++;
      }
    }
    st.spotN = ns;
    // A cut is a cut for the look as well: nothing drifts into place after it.
    if (st.snap) { for (const key of LOOKS) S.look[key] = L[key]; st.snap = false; }
  },

  tap() { return false; },
  /**
   * A posed stop begins again: its act from the top, its cards as they stood, nothing built twice. (The share loop
   * comes round every ten seconds, and building the mountain again would be a stall on its beat.)
   */
  again(S) {
    const st = S.state, K = st.K;
    if (!K || !st.share) return false;
    st.act.fill(0);
    st.cutT = 0; st.key = null; st.zone = -1; st.in = 0; st.vel = st.vel0 = 0; st.puffT = 0; st.chuff = 0;
    for (const c of K.touches) c.t = 4;
    for (const B of st.books) { B.burst = null; B.turn = null; B.air = 1; }
    for (const q of st.puffs) q.born = -1e3;
    settle(st, K);
    return true;
  },
  /** Debug: the close shots, to be tuned by hand while looking at them. */
  close: CLOSE,
  /** Debug: the fog on the ground, the same. */
  floor: FLOOR,
  /** Debug: each stop's book (its open page, the turn in progress, its leaves). */
  books(S) { return S.state.books; },
  /** Debug: every way two pieces could meet, paper or metal (empty when the set is clean). */
  /** Whether a point of the window (client coordinates) lands on the set of the stop the train stands at. */
  onSet(S, cx, cy) {
    const st = S.state, i = clamp(Math.round(st.pos ?? 0), 0, st.n - 1);
    if (!st.site || !st.site[i]) return false;
    S.rayAt(cx, cy);
    return S.onDesign(st.site[i].inner);
  },
  audit(S) { return S.state.K ? [...audit(S.state.K), ...auditHill(S.state), ...auditAir(S.state)] : ['not built']; },
  /** Debug: how tall each stop's cards stand and where, to check them against the caption. */
  tops(S) {
    return !S.state.K ? [] : S.state.K.pops.filter((q) => q.stop != null).map((q) => { const f = footprint(q); return { stop: Math.round(q.stop / GAP), name: q.name, x0: f.x0, x1: f.x1, h: f.h, z: q.z }; });
  },

  exit(S) {
    const st = S.state, K = st.K;
    if (K) {
      // Made ahead and never shown: kept for its first showing (see `setup`). Anything else is thrown away.
      if (st.warm && !kept) { S.world.remove(K.root); kept = { key: st.key0, st }; }
      else dropKit(S, st);
    }
    S.spark.intensity = 0;
    S.scene.fog.color.setHex(0x030303);
    S.key.color.setHex(0xf1f4ff);
    // Hand the stage back as it was lent.
    S.fill.position.set(-6, 1, 8);
    S.key.shadow.camera.far = 60;
    S.key.shadow.camera.updateProjectionMatrix();
    S.camera.fov = 30; S.camera.near = 0.1; S.camera.far = 120;
    S.camera.updateProjectionMatrix();
  },
};
