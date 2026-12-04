// Slashed — the paper line. One shot, `rails`: a pop-up book laid out along a
// single track, with a paper train that carries the viewer through their year.
//
// The Journey controller (journey.js) says where the train is, in stops
// (`S.state.pos`); everything here follows from that one number, so the ride
// can be played, stepped or scrubbed and always looks the same at the same spot.
//
// How nothing ever touches anything else:
//   • The corridor |z| < CORRIDOR belongs to the track and the train. No card
//     stands in it, folds into it or leans into it.
//   • Every card is hinged to the ground along x. Rows behind the track fold
//     straight back, the row in front of it folds straight forward. The strip
//     a card sweeps — its own width in x, its own height in z — is its
//     footprint, and footprints never overlap. Two cards therefore cannot meet
//     at any fold angle, however the folds are staggered. `audit()` checks this
//     against the set that was actually built.
//   • Parts that share a hinge are parallel sheets, one card's thickness apart.
//     Parts that turn (cogs, pinwheels, clock hands) turn in their own sheet.

import * as THREE from 'three';
import { TAU, rnd, lerp, clamp, smooth, damp, ease, span, canvas2d, glowMat, disposeTree } from './kit.js';
import { FONT, num } from './util.js';

const GAP = 12;                 // track between two stops
const T = 0.034;                // card stock
const LAYER = T + 0.008;        // one sheet in front of another
const LIFT = 0.02;              // hinges sit just clear of the page
const CORRIDOR = 0.6;
const ROW = { a: -0.95, b: -2.45, c: -4.6, f: 0.95 };
const HILLS = -11;              // the far hills never fold; nothing reaches them
const UP = 0.9, DOWN = 0.75;    // seconds a card takes to stand, and to lie back down
const REACH = 2.3;              // between stops, a tree stands while the train is this near it
const ROW_LAG = 0.14;           // each row back answers a moment after the one in front
const LEAN = 0.08;              // the most a card tips past upright as it settles (sin of ~4.5°)
const HALF = Math.PI / 2;
const WHEEL = 0.085;
const WIRE = 0.95;              // where the telegraph wires leave their poles

// Night paper, all in the gold family: umber ground, cream and charcoal stock,
// gold foil, gold light, bronze for the far things. (The papers keep the names
// they were cut under: `orange` and `rust` are golds now, `cobalt` is bronze,
// `sky` is pale gold, and `night` and `page` are umber.)
const C = {
  ground: '#150f09', page: '#20170d', night: '#2a1e11', cream: '#efe5cf', bone: '#f8f4ea',
  coal: '#2b2722', slate: '#544a3c', gold: '#e6b34a', orange: '#ffc23d', rust: '#b47a16',
  cobalt: '#9a6a17', sky: '#dcb869',
  lit: '#ffb52e',               // light seen through a cut window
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
  const n = 128, [c, g] = canvas2d(n, n);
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
const dart = () => poly([[0.34, 0], [-0.3, 0.17], [-0.19, 0.03], [-0.3, -0.11]]);

/** Punch holes in a wall; returns the wall. */
const punch = (shape, holes) => { shape.holes.push(...holes); return shape; };

// ---------------------------------------------------------------- the kit

function makeKit(reduced) {
  const root = new THREE.Group();
  const mats = new Map();
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3, ...o });
  const edge = std({ color: C.bone });            // the white core every cut shows
  const pops = [], spins = [], sways = [], owned = [];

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
    const [c, g] = canvas2d(Math.round(w * px), Math.round(h * px));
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
   * A hinge on the ground at (x, z). It folds back (dir −1) or forward (+1).
   */
  const pop = (x, z, name, dir = -1) => {
    const g = new THREE.Group();
    g.position.set(x, dir < 0 ? LIFT : LIFT + T, z);
    root.add(g);
    const i = pops.length, stop = K.stop;
    // A stop's cards answer to the stop (so the whole page opens as the train
    // pulls in); anything between stops answers to the train passing it.
    pops.push({ g, x, z, dir, name, stop, u: stop == null ? 0 : x - stop, lag: z < ROW.b - 0.5 ? 2 * ROW_LAG : z < ROW.a - 0.5 ? ROW_LAG : 0, r: 0, o: 0, j: rnd(i, 3) * 0.4, j2: rnd(i, 4) * 0.4, ph: rnd(i, 5) * TAU });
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
  const spin = (mesh, speed) => { mesh.userData.turns = true; spins.push({ mesh, speed }); return mesh; };
  const sway = (mesh, amp, speed, ph = 0) => { mesh.userData.turns = true; sways.push({ mesh, amp, speed, ph, base: mesh.rotation.z }); return mesh; };

  const K = { root, pops, spins, sways, owned, reduced, paper, glow, std, edge, card, printed, sign, pop, put, lit, dot, spin, sway, hands: null, stop: null };
  return K;
}

// ---------------------------------------------------------------- small set pieces

// Clearance: one thin post alone on its hinge, 0.28 wide at the head.
function lamp(K, x, z = ROW.a, h = 1) {
  const g = K.pop(x, z, 'lamp');
  K.put(g, K.card(poly([[-0.03, 0], [0.03, 0], [0.03, h - 0.13], [0.14, h - 0.13], [0.14, h], [-0.14, h], [-0.14, h - 0.13], [-0.03, h - 0.13]]), 'coal'));
  K.dot(g, 0.05, 0, h - 0.065, 0, 'lit', 2.6);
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
    g.fillStyle = C.coal; write(g, s.sign || 'Slash', W / 2, H * 0.43, W * 0.86, px * 0.28, 400, FONT.display);
    g.fillStyle = C.rust; write(g, (s.sub || '').toUpperCase(), W / 2, H * 0.8, W * 0.86, px * 0.092, 600, FONT.mono);
  }), 0, 0.5, 1);
  lamp(K, X - 2.1); lamp(K, X + 2.1);

  const hall = K.pop(X, ROW.b, 'station hall');
  const wins = [-1.1, -0.55, 0, 0.55, 1.1].map((x) => arch(0.3, 0.58, x, 0.26));
  K.lit(hall, 2.7, 0.66, 0, 0.22);
  K.put(hall, K.card(punch(gable(3, 1.15, 0.62, 0.14), wins), 'cream/pin/slate/4'));
  K.put(hall, K.card(rect(3.3, 0.09, 0, 1.15), 'coal'), 0, 0, 1);
  K.put(hall, K.card(disc(0.17, 0, 1.46), 'gold'), 0, 0, 1);

  K.put(K.pop(X - 2.3, ROW.b, 'tree'), K.card(tree(0.42, 0.5), 'night/scales/cobalt/3'));
  K.put(K.pop(X + 2.3, ROW.b, 'tree'), K.card(tree(0.36, 0.62), 'slate/scales/night/3'));
  [[-2.2, 2.5], [-0.75, 3.1], [0.8, 2.3], [2.2, 2.8]].forEach(([x, h], i) => K.put(K.pop(X + x, ROW.c, 'pine'), K.card(pine(1.05, h, h > 2.7 ? 4 : 3), i % 2 ? 'slate/pin/night/4' : 'night/pin/cobalt/4')));
  tuft(K, X - 1.5, 1); tuft(K, X + 1.2, 2);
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
  months.forEach((v, m) => {
    const h = 0.55 + 1.4 * clamp(v), g = K.pop(X + (m - 5.5) * 0.4, ROW.b, 'month tower');
    const holes = [];
    for (let y = 0.2; y < h - 0.24; y += 0.3) holes.push(rect(0.12, 0.15, 0, y));
    K.lit(g, 0.2, h - 0.3, 0, 0.12);
    K.put(g, K.card(punch(rect(0.32, h), holes), m === s.peak ? 'gold' : ['cream', 'coal/pin/slate/6', 'slate', 'cream/bars/slate/5'][m % 4]));
    if (m === s.peak) {
      K.put(g, K.card(rect(0.03, 0.32, 0, h), 'bone'), 0, 0, 1);
      K.put(g, K.card(poly([[0.015, h + 0.17], [0.2, h + 0.245], [0.015, h + 0.32]]), 'orange'), 0, 0, 2);
    }
  });
  const sun = K.pop(X, ROW.c - 0.7, 'sun');
  K.put(sun, K.card(dome(4.6, 2.5), 'orange/bars/rust/1.3'));
  K.put(sun, K.card(dome(3, 1.62), 'gold'), 0, 0, 1);
  tuft(K, X - 2.2, 3); tuft(K, X + 0.4, 4); tuft(K, X + 2.4, 5);
  return [0, 1.3, ROW.b];
}

// Clearance: the star, the posts, the frame and the board are four parallel
// sheets on one hinge in row b; the star turns in the back sheet and stays above
// the hinge line. They reach 2.45 back. The inner pinwheels are hinged 3.5 behind
// the board; the outer ones stand clear of its width. Bunting and footlights
// share row a without overlapping in x (the bunting's poles are outside the lights).
function spike(K, X, s) {
  const b = K.pop(X, ROW.b, 'billboard');
  K.spin(K.put(b, K.card(star(1.15, 0.86, 14), 'gold'), 0, 1.25, 0), 0.12);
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
    K.put(g, K.card(poly([[-0.1, 0], [0.1, 0], [0.06, 0.15], [-0.06, 0.15]]), 'coal'));
    K.dot(g, 0.04, 0, 0.09, 0, 'cream', 2.4);
  });
  for (const side of [-1, 1]) {
    const g = K.pop(X + side * 2.2, ROW.a, 'bunting');
    K.put(g, K.card(rect(0.05, 1.1, -0.55), 'coal'));
    K.put(g, K.card(rect(0.05, 1.1, 0.55), 'coal'));
    K.put(g, K.card(slung(-0.55, 0.55, 1.06, 0.16, 0.03, 0.15, 8), side < 0 ? 'orange/stripes/cream/6' : 'cobalt/stripes/cream/6'), 0, 0, 1);
  }
  [[-2.35, ROW.c, 2.2, 'orange'], [2.35, ROW.c, 2.5, 'cobalt'], [-1, ROW.c - 1.2, 3, 'cream'], [1.05, ROW.c - 1.2, 2.7, 'orange']].forEach(([x, z, h, ink], i) => {
    const g = K.pop(X + x, z, 'pinwheel');
    K.put(g, K.card(rect(0.045, h), 'bone'));
    K.spin(K.put(g, K.card(pinwheel(0.48), `${ink}/diag/${ink === 'cream' ? 'gold' : 'cream'}/3`), 0, h, 1), (i % 2 ? -1 : 1) * (0.9 + i * 0.2));
  });
  tuft(K, X - 2.3, 6); tuft(K, X + 1.6, 7);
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
  fronts.forEach((f, i) => {
    const g = K.pop(X + (i - 1) * 1.72, ROW.b, 'shopfront');
    K.lit(g, 1.24, 0.84, 0, 0.04);
    K.put(g, K.card(punch(f.wall, [rect(0.64, 0.5, -0.3, 0.26), rect(0.3, 0.74, 0.46, 0.06)]), f.paper));
    K.put(g, K.card(awning(1.36, 0.14, 6), f.awn), 0, 0.96, 1);
    K.put(g, K.sign(1.3, 0.24, f.board, (c, W, H, px) => {
      c.fillStyle = f.ink; write(c, (shops[i] || 'Open').toUpperCase(), W / 2, H * 0.54, W * 0.88, px * 0.13, 600, FONT.mono);
    }), 0, 1.0, 2);
  });
  lamp(K, X - 0.86); lamp(K, X + 0.86);
  [[-0.86, 2.75, 'slate/pin/night/5', 3], [0.86, 2.5, 'cream/bars/slate/4', 4]].forEach(([x, h, spec, k]) => {
    const g = K.pop(X + x, ROW.c - 0.2, 'block');
    const holes = [];
    for (let r = 0; r * 0.42 + 0.9 < h - 0.3; r++) for (let q = -1; q <= 1; q++) if (rnd(k * 9 + r, q + 2) > 0.3) holes.push(rect(0.16, 0.24, q * 0.36, 0.9 + r * 0.42));
    K.lit(g, 1.0, h - 1.1, 0, 0.84);
    K.put(g, K.card(punch(rect(1.24, h), holes), spec));
    if (shops[k]) {
      K.put(g, K.card(rect(0.05, 0.1, -0.4, h), 'coal'), 0, 0, 1);
      K.put(g, K.card(rect(0.05, 0.1, 0.4, h), 'coal'), 0, 0, 1);
      K.put(g, K.sign(1.16, 0.26, 'coal', (c, W, H, px) => {
        c.fillStyle = C.gold; write(c, shops[k].toUpperCase(), W / 2, H * 0.54, W * 0.88, px * 0.14, 600, FONT.mono);
      }), 0, h + 0.08, 2);
    }
  });
  tuft(K, X - 2.5, 8); tuft(K, X + 2.2, 9);
  return [0, 1, ROW.b];
}

// Clearance: hangar, windsock and finger-post share row b side by side; the
// post is the tallest at 2.0 and the tower and the planes' stalks are hinged at
// least 2.3 behind it. The stalks are 1.1 apart and each plane rocks inside its
// own 0.7 of width. Runway lights (row a) are 0.16 tall.
function airfield(K, X, s) {
  const places = s.places || [];
  const post = K.pop(X + 1.75, ROW.b, 'finger-post');
  K.put(post, K.card(rect(0.08, 2), 'bone'));
  places.slice(0, 3).forEach((p, i) => {
    const dir = i % 2 ? -1 : 1;
    K.put(post, K.printed(arm(1.6, 0.3, dir), [-0.8, 0, 1.6, 0.3], i === 0 ? 'gold' : 'cream', (g, W, H, px) => {
      g.fillStyle = C.coal;
      write(g, `${String(p.name).toUpperCase()}  ${num(p.miles)} MI`, W / 2 - dir * px * 0.06, H * 0.54, W * 0.8, px * 0.13, 600, FONT.mono);
    }), dir * 0.1, 1.62 - i * 0.4, 1);
  });

  const hangar = K.pop(X - 1.35, ROW.b, 'hangar');
  K.lit(hangar, 1.2, 0.8, 0, 0.04, 0, 'lit', 1.0);
  K.put(hangar, K.card(punch(dome(2.2, 1.15), [arch(1.2, 0.82, 0, 0.05)]), 'slate/bars/night/3'));

  const sock = K.pop(X + 0.2, ROW.b, 'windsock');
  K.put(sock, K.card(rect(0.05, 1.5), 'bone'));
  K.sway(K.put(sock, K.card(poly([[0, -0.1], [0.46, -0.05], [0.46, 0.05], [0, 0.1]]), 'orange/stripes/cream/7'), 0.03, 1.38, 1), 0.16, 1.3);

  const tower = K.pop(X - 1.35, ROW.c - 0.2, 'control tower');
  const cab = [-0.34, 0, 0.34].map((x) => rect(0.24, 0.3, x, 2.5));
  K.lit(tower, 1.0, 0.34, 0, 2.48, 0, 'lit', 1.7);
  K.put(tower, K.card(punch(poly([[-0.24, 0], [0.24, 0], [0.24, 2.3], [0.56, 2.42], [0.62, 2.92], [0.05, 2.92], [0.05, 3.25], [-0.05, 3.25], [-0.05, 2.92], [-0.62, 2.92], [-0.56, 2.42], [-0.24, 2.3]]), cab), 'cream/bars/slate/3'));
  K.dot(tower, 0.035, 0, 3.2, 0, 'lit', 3);

  [[0.3, ROW.c - 0.3, 2.4, 'cream'], [1.4, ROW.c - 1, 3.1, 'orange'], [2.5, ROW.c - 0.3, 2.0, 'cream']].forEach(([x, z, h, ink], i) => {
    const g = K.pop(X + x, z, 'paper plane');
    K.put(g, K.card(rect(0.035, h), 'bone'));
    const d = K.put(g, K.card(dart(), ink), 0, h, 1);
    d.rotation.z = 0.32;
    K.sway(d, 0.09, 0.8 + i * 0.2, i * 2);
  });
  [-2, -1, 0, 1, 2].forEach((k) => {
    const g = K.pop(X + k * 1.05, ROW.a, 'runway light');
    K.put(g, K.card(rect(0.1, 0.12), 'coal'));
    K.dot(g, 0.034, 0, 0.07, 0, 'sky', 2.6);
  });
  tuft(K, X - 2.4, 10); tuft(K, X + 2.6, 11);
  return [1.2, 1.3, ROW.b];
}

// Clearance: the works and its three cogs are sheets on one hinge in row b (the
// big cogs share a sheet and are further apart than their radii; the small one
// turns in the sheet in front). It reaches 1.6 back. The stacks are hinged 2.3
// behind it, 1.6 apart, each with its smoke on its own sheets. The telegraph
// (row a) is one piece: three poles, their wires in front, the pulses in front of those.
function works(K, X) {
  const f = K.pop(X - 0.1, ROW.b, 'works');
  const wins = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25].map((x) => rect(0.26, 0.26, x, 0.16));
  K.lit(f, 2.9, 0.34, 0, 0.12);
  K.put(f, K.card(punch(sawtooth(3.2, 1.2, 4, 0.36), wins), 'coal/brick/slate/3'));
  K.spin(K.put(f, K.card(cog(0.38, 10), 'gold'), -0.92, 0.8, 1), 0.5);
  K.spin(K.put(f, K.card(cog(0.42, 12), 'cobalt/pin/sky/5'), 0.66, 0.8, 1), 0.5 * (10 / 12));
  K.spin(K.put(f, K.card(cog(0.28, 8), 'cream'), -0.16, 0.76, 2), -0.5 * (10 / 8));

  [[-1.15, 2.7], [0.45, 2.3]].forEach(([x, h], i) => {
    const g = K.pop(X + x, ROW.c - 0.2, 'stack');
    K.put(g, K.card(poly([[-0.22, 0], [0.22, 0], [0.16, h], [-0.16, h]]), 'cream/bars/rust/2.5'));
    K.sway(K.put(g, K.card(blob(0.26, 7), 'bone'), 0.14, h + 0.24, 1), 0.2, 0.5, i);
    K.sway(K.put(g, K.card(blob(0.18, 6), 'cream'), 0.44, h + 0.62, 2), 0.3, 0.6, i + 2);
  });

  const t = K.pop(X, ROW.a, 'telegraph');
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
  tuft(K, X - 1.2, 12); tuft(K, X + 1.7, 13);
  return [-0.1, 1, ROW.b];
}

// Clearance: four houses share row b in two pairs either side of the square, no
// taller than 1.75; the tower is hinged 2.3 behind them. Its rim, face, two hands
// and hub are five parallel sheets, each hand turning in its own.
function clock(K, X, s) {
  const tw = K.pop(X, ROW.c, 'clock tower');
  K.lit(tw, 0.4, 1.3, 0, 0.4);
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
  K.hands = { hour, minute, pop: K.pops.find((q) => q.g === tw), h: (s.hour ?? 14) % 12 || 12, k: 0 };

  [[-2.25, 0.92, 0.42, 'cream/pin/slate/5'], [-1.2, 1.3, 0.45, 'coal/brick/slate/3'], [1.2, 1.12, 0.5, 'slate/pin/night/5'], [2.25, 0.82, 0.42, 'cream/bars/slate/4']].forEach(([x, h, roof, spec], i) => {
    const g = K.pop(X + x, ROW.b, 'house');
    const holes = [rect(0.18, 0.24, -0.2, 0.2), rect(0.18, 0.24, 0.2, 0.2)];
    if (h > 1) holes.push(rect(0.18, 0.24, i % 2 ? -0.2 : 0.2, 0.68));
    K.lit(g, 0.7, h - 0.2, 0, 0.12);
    K.put(g, K.card(punch(gable(0.92, h, roof, 0.06), holes), spec));
  });
  lamp(K, X - 0.5); lamp(K, X + 0.5);
  K.put(K.pop(X, ROW.b, 'fountain'), K.card(dome(0.7, 0.34), 'cobalt/scales/sky/4'));
  tuft(K, X - 2.4, 14); tuft(K, X + 0.5, 15);
  return [0, 2.5, ROW.c];
}

// Clearance: the bank (row b) is 1.9 tall; the moon behind it is hinged 2.5
// back, and the pines stand outside the moon's width. The coin stacks share row
// a, 0.44 apart and 0.3 wide. The buffer is the one thing in the corridor: it
// stands still, 0.7 beyond where the train's nose stops.
function terminus(K, X) {
  const bank = K.pop(X, ROW.b, 'bank');
  const cols = [-1.02, -0.6, 0.6, 1.02].map((x) => rect(0.2, 0.72, x, 0.14));
  K.lit(bank, 2.4, 0.86, 0, 0.06, 0, 'lit', 1.6);
  K.put(bank, K.card(punch(poly([[-1.35, 0], [1.35, 0], [1.35, 1.14], [1.5, 1.14], [1.5, 1.27], [0, 1.88], [-1.5, 1.27], [-1.5, 1.14], [-1.35, 1.14]]), [...cols, arch(0.36, 0.8, 0, 0.06)]), 'cream/pin/gold/4'));
  K.put(bank, K.sign(2.5, 0.16, 'coal', (g, W, H, px) => { g.fillStyle = C.gold; write(g, 'T E R M I N U S', W / 2, H * 0.56, W * 0.8, px * 0.1, 600, FONT.mono); }), 0, 0.96, 1);
  K.put(bank, K.card(disc(0.2, 0, 1.46), 'gold'), 0, 0, 1);
  K.put(bank, K.card(poly([[-0.07, 1.34], [-0.015, 1.34], [0.07, 1.58], [0.015, 1.58]]), 'coal', 0.02), 0, 0, 2);   // the slash

  for (let i = 0; i < 7; i++) {
    const h = 0.24 + 0.84 * ease.out((i + 1) / 7) * (0.9 + 0.1 * (i % 2));
    K.put(K.pop(X + (i - 3) * 0.44, ROW.a, 'coins'), K.card(pill(0.3, h), 'gold/bars/rust/9'));
  }
  const moon = K.pop(X, ROW.c - 0.2, 'moon');
  K.put(moon, K.card(dome(4, 2.2), 'cream/scales/gold/1.6'));
  K.put(K.pop(X - 2.75, ROW.c, 'pine'), K.card(pine(1.0, 2.6), 'night/pin/cobalt/4'));
  K.put(K.pop(X + 2.75, ROW.c, 'pine'), K.card(pine(1.05, 3.0, 4), 'slate/pin/night/4'));
  tuft(K, X - 2, 16); tuft(K, X + 0.9, 17);

  const buf = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.62), K.paper('cream/diag/orange/5'));
  beam.position.y = 0.34;
  for (const z of [-0.2, 0.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.07), K.paper('coal')); p.position.set(0.02, 0.15, z); buf.add(p); }
  buf.add(beam);
  buf.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  buf.position.x = X + 2.35;
  K.root.add(buf);
  return [0, 1, ROW.b];
}

const BUILD = { depart, volume, spike, vendors, map: airfield, agents: works, clock, terminus };

// ---------------------------------------------------------------- the world around them

// Clearance: everything here lies flat and thin under the hinges (which sit
// LIFT above it), or stands beyond HILLS, further back than any card can reach.
function land(K, n) {
  const len = (n - 1) * GAP, x0 = -24, x1 = len + 24, w = x1 - x0;
  const gt = paperTex(C.ground, 'plain').clone();
  gt.repeat.set(w / 2, 60);
  gt.needsUpdate = true;
  K.owned.push(gt);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, 120), K.std({ map: gt }));
  ground.rotation.x = -HALF;
  ground.position.set((x0 + x1) / 2, 0, -38);
  ground.receiveShadow = true;
  K.root.add(ground);

  // A page under each stop, so a diorama sits on its own sheet.
  for (let i = 0; i < n; i++) {
    const page = K.card(rect(6.6, 7.8), 'page/dots/night/2.5', 0.008);
    page.rotation.x = -HALF;
    page.position.set(i * GAP, 0.002, -0.72);
    page.castShadow = false;
    K.root.add(page);
  }

  // The line: a printed bed and two folded rails.
  const tx0 = -15, tx1 = len + 2.4, tl = tx1 - tx0;
  const [c, g] = canvas2d(64, 128);
  g.fillStyle = C.night; g.fillRect(0, 0, 64, 128);
  g.fillStyle = C.coal; g.fillRect(18, 8, 28, 112);
  fibre(g, 64, 128);
  const bt = new THREE.CanvasTexture(c);
  bt.colorSpace = THREE.SRGBColorSpace; bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(tl / 0.26, 1); bt.anisotropy = 4;
  K.owned.push(bt);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(tl, 0.01, 0.84), [K.edge, K.edge, K.std({ map: bt }), K.edge, K.edge, K.edge]);
  bed.position.set((tx0 + tx1) / 2, 0.007, 0);
  bed.receiveShadow = true;
  K.root.add(bed);
  for (const z of [-0.15, 0.15]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(tl, 0.035, 0.035), K.paper('bone'));
    rail.position.set((tx0 + tx1) / 2, 0.0295, z);
    rail.castShadow = rail.receiveShadow = true;
    K.root.add(rail);
  }

  // Far hills: two rows of scalloped paper that never fold. Neighbours overlap
  // in x, so each stands 0.12 behind the last (three deep, then the pattern
  // repeats further along than any hill is wide); the rows are 2.5 apart.
  for (let row = 0; row < 2; row++) {
    const pitch = row ? 5.2 : 3.4;
    for (let x = x0 + row * 1.7, i = 0; x < x1; x += pitch, i++) {
      const w = (row ? 6.4 : 4.2) + rnd(i, row) * 2.2, h = (row ? 3.3 : 1.5) + rnd(i, row + 2) * 1.8;
      const hill = K.card(dome(w, h), row ? 'night/scales/page/1.1' : ['night/scales/cobalt/1.1', 'page/scales/cobalt/1.3', 'night/dots/cobalt/2'][i % 3], 0.05);
      hill.position.set(x, 0, HILLS - row * 2.5 - (i % 3) * 0.12);
      K.root.add(hill);
    }
  }
}

// Clearance: the train is 0.46 wide (wheels included) and rides in the corridor,
// where nothing else is built. Its cars are one rigid piece; wheels turn outside
// the bodies; smoke rises straight up out of the stack, above the roofs.
function buildTrain(K) {
  const train = new THREE.Group();
  const wheels = [];
  const WID = 0.38, BASE = 0.12;
  const box = (l, h, w, x, y, mats) => { const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), mats); m.position.set(x, y, 0); m.castShadow = m.receiveShadow = true; train.add(m); return m; };
  const flat = (l, w, x, y, spec, t = 0.028) => { const m = K.card(rect(l, w, 0, -w / 2), spec, t); m.rotation.x = -HALF; m.position.set(x, y, 0); train.add(m); return m; };

  // A side is printed once and lit from inside: the windows are the only part that glows.
  const side = (l, h, base, draw) => {
    const px = 256, [c, g] = canvas2d(Math.round(l * px), Math.round(h * px)), [e, eg] = canvas2d(c.width, c.height);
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
  const wheelMats = [K.edge, K.std({ map: wheelTex }), K.std({ map: wheelTex })];
  const wheelGeo = new THREE.CylinderGeometry(WHEEL, WHEEL, 0.03, 22);
  const wheel = (x) => { const m = new THREE.Mesh(wheelGeo, wheelMats); m.position.set(x, WHEEL + 0.047, WID / 2 + 0.022); m.rotation.x = HALF; m.castShadow = true; train.add(m); wheels.push(m); };

  const coal = K.paper('coal'), cream = K.paper('cream');
  // Two coaches.
  const coach = side(0.95, 0.36, C.cream, (g, e, W, H) => {
    g.fillStyle = C.coal; g.fillRect(0, H * 0.2, W, H * 0.42);
    g.fillStyle = C.gold; g.fillRect(0, H * 0.78, W, H * 0.08);
    for (let i = 0; i < 4; i++) {
      const x = W * (0.09 + i * 0.22), y = H * 0.26, w = W * 0.16, h = H * 0.3;
      g.fillStyle = C.orange; g.fillRect(x, y, w, h);
      e.fillStyle = '#ffb22a'; e.fillRect(x, y, w, h);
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
    e.fillStyle = '#ffb22a'; e.fillRect(W * 0.2, H * 0.14, W * 0.6, H * 0.3);
    g.strokeStyle = C.gold; g.lineWidth = W * 0.09; g.lineCap = 'round';
    g.beginPath(); g.moveTo(W * 0.4, H * 0.86); g.lineTo(W * 0.6, H * 0.58); g.stroke();        // the slash
    g.fillStyle = C.gold; g.fillRect(0, H * 0.91, W, H * 0.04);
  });
  box(0.62, 0.3, 0.34, 1.26, BASE + 0.15, [coal, coal, coal, coal, boiler, boiler]);
  box(0.42, 0.52, WID, 0.72, BASE + 0.26, [coal, coal, coal, coal, cab, cab]);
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

  // Smoke: seven scalloped rounds, each its own sheet, let go one at a time.
  const puffs = [];
  for (let i = 0; i < 7; i++) {
    const m = K.card(blob(0.1, 7), i % 2 ? 'bone' : 'cream', 0.016);
    m.castShadow = false;
    m.visible = false;
    K.root.add(m);
    puffs.push({ m, born: -99, x: 0 });
  }
  K.root.add(train);
  return { train, wheels, puffs, stackX: 1.4, top: BASE + 0.48 };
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
    let ax0 = b.min.x, ax1 = b.max.x, ay0 = b.min.y, ay1 = b.max.y;
    if (m.userData.turns || m.rotation.z) {
      // Anything that turns sweeps the circle around its own pivot.
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const sp = m.geometry.boundingSphere, r = Math.hypot(sp.center.x, sp.center.y) + sp.radius;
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
    if (a.y0 < -0.002) out.push(`${a.name} @${a.x.toFixed(1)} dips ${(-a.y0).toFixed(3)} below its hinge`);
    if (a.z0 < CORRIDOR && a.z1 > -CORRIDOR) out.push(`${a.name} @${a.x.toFixed(1)} enters the corridor`);
    if (a.z0 < HILLS + 0.2) out.push(`${a.name} @${a.x.toFixed(1)} reaches the hills`);
    for (let j = i + 1; j < F.length; j++) {
      const b = F[j];
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.004 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.004) {
        out.push(`${a.name} @${a.x.toFixed(1)} × ${b.name} @${b.x.toFixed(1)}`);
      }
    }
  });
  return out;
}

// ---------------------------------------------------------------- the shot

const P = { x: 0, y: 0 };

export const rails = {
  // A miniature: a narrow band of the frame is sharp, the rest falls away.
  lens: { tilt: 0.85, tiltY: 0.36, tiltBand: 0.13, range: 9, near: 6, bloom: 0.55, streak: 0.1, threshold: 0.62, exposure: 1.02, fog: 0.015, haze: 0.45, dust: 0.5, par: 1.0, env: 0.22 },
  fadeIn: 1.2,

  setup(S, p) {
    const st = S.state;
    const stops = p.stops && p.stops.length ? p.stops : [{ id: 'depart' }, { id: 'terminus' }];
    const K = makeKit(S.reduced);
    st.K = K;
    st.n = stops.length;
    land(K, st.n);
    st.focus = stops.map((s, i) => { K.stop = i * GAP; return (BUILD[s.id] || depart)(K, i * GAP, s); });
    K.stop = null;
    scenery(K, -10.25, -3.75, 0);
    for (let i = 0; i < st.n - 1; i++) scenery(K, i * GAP + 3.75, i * GAP + 7.65, i + 1);
    scenery(K, (st.n - 1) * GAP + 3.75, (st.n - 1) * GAP + 10.25, st.n);
    Object.assign(st, buildTrain(K));
    S.world.add(K.root);
    // Where each stop's cards top out once they stand (the caption above has to stay clear of them).
    st.tops = stops.map(() => []);
    for (const q of K.pops) {
      if (q.stop == null) continue;
      const fp = footprint(q);
      st.tops[Math.round(q.stop / GAP)].push({ x0: fp.x0, x1: fp.x1, h: fp.h, z: q.z });
    }
    st.drop = 0;

    st.pos = p.at ?? 0;
    st.x = st.pos * GAP;
    st.vel = 0; st.lead = 0; st.puffT = 0; st.puffI = 0;
    // Start folded as this spot on the line would have it, so the first frame is already true.
    for (const q of K.pops) { q.r = q.o = standing(q, st.x) ? 1 : 0; q.g.rotation.x = q.dir * HALF * (1 - q.o); }
    S.floorAt(null);
    this.update(S, 0, 0);
  },

  update(S, dt) {
    const st = S.state, K = st.K;
    if (!K) return;
    const t = S.time;
    const x = (st.pos ?? 0) * GAP;
    const v = dt > 0 ? (x - st.x) / dt : 0;
    st.vel += (v - st.vel) * damp(5, dt);
    st.x = x;

    // The train: one rigid piece on the rails; its wheels roll with the ground.
    st.train.position.set(x, Math.sin(x * 9) * 0.0035 * clamp(Math.abs(st.vel) * 0.3), 0);
    for (const w of st.wheels) w.rotation.y = -x / WHEEL;

    // Where the train is decides which cards should stand; each then takes its
    // own time to get there, so a fast scrub still folds softly and a card caught
    // half-way simply turns back.
    const k = dt > 0 ? damp(14, dt) : 1;
    for (const q of K.pops) {
      q.r = standing(q, x) ? Math.min(1, q.r + dt / UP) : Math.max(0, q.r - dt / DOWN);
      q.o += (openAt(q.r, K.reduced) - q.o) * k;
      const breathe = K.reduced ? 0 : Math.sin(t * 0.8 + q.ph) * 0.011 * clamp(q.o);
      q.g.rotation.x = q.dir * (HALF * (1 - q.o) - breathe);
    }
    for (const s of K.spins) s.mesh.rotation.z += s.speed * dt;
    for (const s of K.sways) s.mesh.rotation.z = s.base + Math.sin(t * s.speed + s.ph) * s.amp;
    if (K.wires) for (const w of K.wires) {
      const u = (t * 0.22 + w.ph) % 1;
      w.m.position.x = lerp(w.a, w.b, u);
      w.m.position.y = WIRE - 0.18 * 4 * u * (1 - u) - 0.009;
      w.m.scale.setScalar(smooth(0, 0.08, u) * (1 - smooth(0.92, 1, u)));
    }
    // The clock's hands run from twelve to the hour once the tower stands, and back as it folds.
    if (K.hands) {
      const H = K.hands;
      H.k += (smooth(0.55, 1, H.pop.r) - H.k) * damp(1.6, dt);
      H.hour.rotation.z = -H.k * (H.h / 12) * TAU;
      H.minute.rotation.z = -H.k * H.h * TAU;
    }

    // Smoke: a round is let go every half second, rises above the roofs and closes up again.
    st.puffT += dt;
    if (st.puffT > 0.55) {
      st.puffT = 0;
      const q = st.puffs[st.puffI++ % st.puffs.length];
      q.born = t; q.x = x + st.stackX; q.z = (st.puffI % 7) * 0.02 - 0.06;
    }
    for (const q of st.puffs) {
      const a = (t - q.born) / 3.4;
      q.m.visible = a > 0 && a < 1;
      if (!q.m.visible) continue;
      q.m.position.set(q.x - a * 0.5, st.top + 0.08 + a * 1.5, q.z);
      q.m.scale.setScalar(ease.out(span(a, 0, 0.2)) * (1 - ease.inOut(span(a, 0.4, 0.6))) * (0.8 + a * 0.6) + 0.0001);
    }

    // Camera: it rides with the train, a little ahead of it at speed.
    const near = clamp(Math.round(st.pos), 0, st.n - 1);
    const at = 1 - smooth(0.04, 0.42, Math.abs(st.pos - near));      // 1 standing at a stop, 0 between two
    st.lead += (clamp(st.vel * 0.16, -0.9, 0.9) - st.lead) * damp(2.5, dt);
    const tall = S.aspect < 0.9;
    const f = tall
      ? { box: [5.7, 11.2], shift: [0, -0.27 - clamp((S.aspect - 0.47) * 1.3, 0, 0.16) - st.drop] }   // short phones: the set sits lower, clear of the caption
      : { box: [11.6, 7], shift: [0.24, -0.03] };      // wide: the set sits right of centre, the caption to its left
    f.at = [x + st.lead, 1.15, -1.9];
    f.az = -9 + Math.sin(st.pos * 1.05) * 4;
    f.el = 21.5 + Math.sin(st.pos * 0.7 + 1) * 1.5;
    f.focus = -0.6;
    S.shoot(f, f, 0);

    // The words stand above the set (st.cap: where they end, as a share of the screen's
    // height; the Journey measures it). If this stop's tallest card would reach them the
    // whole set sinks a little, eased, and never so far that the train leaves the frame.
    let want = 0;
    if (tall && S.h_ && st.cap > 0) {
      let top = Infinity;
      for (const c of st.tops[near]) top = Math.min(top, S.project(c.x0, c.h, c.z, P).y, S.project(c.x1, c.h, c.z, P).y);
      const half = S.h_ / 2;                                             // one unit of shift is half the screen
      const need = (st.cap * S.h_ + 14 - top) / half;                    // + sink further, − room to rise again
      const room = (S.h_ - 34 - S.project(x, 0, CORRIDOR, P).y) / half;  // how far the track can still sink
      want = clamp(st.drop + Math.min(need, room), 0, 0.3);
    }
    st.drop += (want - st.drop) * damp(2.5, dt);

    // One warm lamp above the train, and the engine's own.
    S.light({ from: [x - 6.5, 15, 9.5], at: [x + 0.6, 0, -2.4], angle: 25, power: 300, haze: 0.5, rim: 0.32, fill: 0.34 });
    S.spark.position.set(x + 2.0, 0.34, 0.05);
    S.spark.intensity = 2.4;

    // Keep the train sharp on the way, and the train and the stop's subject both sharp on arrival.
    if (S.h_) {
      const fo = st.focus[near];
      const yA = 1 - S.project(x, 0.35, 0, P).y / S.h_;
      const yB = 1 - S.project(near * GAP + fo[0], fo[1], fo[2], P).y / S.h_;
      S.lens.tiltY = lerp(yA, (yA + yB) / 2, at);
      S.lens.tiltBand = lerp(0.1, Math.abs(yB - yA) / 2 + 0.09, at);
    }
  },

  tap() { return false; },
  /** Debug: every way two pieces could meet (empty when the set is clean). */
  audit(S) { return S.state.K ? audit(S.state.K) : ['not built']; },
  /** Debug: how tall each stop's cards stand and where, to check them against the caption. */
  tops(S) {
    return !S.state.K ? [] : S.state.K.pops.filter((q) => q.stop != null).map((q) => { const f = footprint(q); return { stop: Math.round(q.stop / GAP), name: q.name, x0: f.x0, x1: f.x1, h: f.h, z: q.z }; });
  },

  exit(S) {
    const K = S.state.K;
    if (K) {
      S.world.remove(K.root);
      disposeTree(K.root);
      K.owned.forEach((t) => t.dispose());
    }
    S.spark.intensity = 0;
  },
};
