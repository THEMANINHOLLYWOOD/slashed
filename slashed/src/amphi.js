// Wrapped — the amphitheater at the mountain's foot (Story, a test: only with `?amp=1`, see rails.js `setup`).
//
// A paper theater in the open, past the end of the line: a horn of plenty lying on its side (ribs of card, the
// widest a gold arch) with a screen in its mouth, a half-ring of steps for seats, a crowd cut out of card and a few
// of the six types sat among them. It stands on its own stack of cards, placed from where the last stop and the
// outside of the mountain are (`st.site`, `path.rout`, `st.hill`), so it holds whatever size the mountain is. From
// far off it is a lit screen under a gold arch at the mountain's knees.
//
// Inside (journey.js `theater`): the lens takes a seat. The screen plays the year's reel as a film (every chapter:
// its two lines of setup, then its figure counting up, its line and what else it knows), and every stat of the year
// is on a row of chips under the picture: choose one and it is on the screen, and a paper act of it stands up on the
// floor in front (bars that can be touched one by one, a wheel, a clock, a globe, a fan of cards…). Months and the six
// types are there too, as in the overview. Nothing here is loaded unless the flag is on, and the ride is as it was
// without it: rails.js asks for this file, and goes on without it if it does not come.
import * as THREE from 'three';
import { TAU, rnd, lerp, clamp, damp, ease, canvas2d } from './kit.js';
import { FONT, usdShort, num, esc } from './util.js';
import { chapters, typeLine } from './chapters.js';
import { TYPES, TYPE_IDS, MONTHS, MONTHS_LONG } from './data.js';
import { SQ, HIP, SPREAD, KNEE, SW, OUT, ELB, LEAN, WIND, NP } from './cast.js';
import { GOLD, GOLD_HI, GOLD_DEEP } from './gold.js';
import { ic } from './icons.js';

const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('../amphi.css', import.meta.url).href;
document.head.appendChild(sheet);

const DEG = 180 / Math.PI;
// The screen (its width, height, foot and how far back it hangs), the seats (the middle of the ring, its first row,
// a row's depth and rise, how many, and how far round they go) and the horn.
const SW_ = 5.2, SH = 2.925, SY = 1.4, SZ = -1.0;
const ZC = 0.6, R0 = 3.0, TREAD = 0.3, RISE = 0.06, ROWS = 12, ARC = 1.66, RB = R0 + ROWS * TREAD;
const SEAT_H = 0.052, EYE = 0.27;
const RIBS = 8, T = 0.034, MQ = 6.62;   // (MQ: the marquee's foot, over the gold arch)
const CW = 800, CH = 450;                 // the film, in pixels
const SETUP_T = 1.9, HOLD_T = 4.6, TITLE_T = 2.4, END_T = 3.2;

const poly = (pts) => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; };
const rect = (w, h, x = 0, y = 0) => poly([[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]]);
const disc = (r, x = 0, y = 0) => { const s = new THREE.Shape(); s.absarc(x, y, r, 0, TAU, false); return s; };
/** An arch on two legs: `a` half its width, `h` its height, the top a half ellipse. */
const archPath = (s, a, h) => { const hl = h * 0.42; s.moveTo(-a, 0); s.lineTo(-a, hl); s.absellipse(0, hl, a, h - hl, Math.PI, 0, true, 0); s.lineTo(a, 0); return s; };
const rib = (a, h, b) => {
  const s = archPath(new THREE.Shape(), a + b, h + b);
  s.lineTo(a, 0);
  // (back down the inside, the other way round)
  const hl = h * 0.42;
  s.lineTo(a, hl); s.absellipse(0, hl, a, h - hl, 0, Math.PI, false, 0); s.lineTo(-a, 0);
  s.closePath();
  return s;
};
const star = (r1, r2, n) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n + Math.PI / 2, q = i % 2 ? r2 : r1; p.push([Math.cos(a) * q, Math.sin(a) * q]); } return poly(p); };
const bust = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.085, 0); s.lineTo(0.085, 0); s.lineTo(0.085, 0.09); s.quadraticCurveTo(0.085, 0.135, 0.035, 0.14);
  s.absarc(0, 0.19, 0.056, -1.05, Math.PI + 1.05, false);
  s.quadraticCurveTo(-0.085, 0.135, -0.085, 0.09);
  s.closePath();
  return s;
};
/** Lands a little past and settles (a card on a hinge let go). */
const spring = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.exp(-6.5 * p) * Math.cos(11 * p));
const wrap = (g, text, x, y, w, lh, max = 3) => {
  const words = String(text).split(/\s+/);
  let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const t = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(t).width > w && line) { g.fillText(line, x, y + n * lh); n++; line = words[i]; if (n >= max) return n; } else line = t;
  }
  if (line && n < max) { g.fillText(line, x, y + n * lh); n++; }
  return n;
};
const fit = (g, text, w, size, face, min = 18, weight = '') => { let s = size; do { g.font = `${weight} ${s}px ${face}`; if (g.measureText(text).width <= w) break; s -= 4; } while (s > min); return s; };

export function amphitheater(K, st, path, rel, opts = {}) {
  const reduced = !!K.reduced, n = st.n, last = st.site[n - 1], prev = st.site[Math.max(0, n - 2)];
  // ---- where it stands: past the end of the line, out beyond the mountain's skirt, its back to the mountain.
  const a1 = Math.atan2(last.x, last.z), a0 = Math.atan2(prev.x, prev.z);
  let d = a1 - a0; d -= TAU * Math.round(d / TAU);
  const dir = n > 1 && d < 0 ? -1 : 1;
  const rT = Math.max(path.rout, Math.hypot(last.x, last.z)) + 10.5, aT = a1 + dir * 0.9;
  const sn = Math.sin(aT), cs = Math.cos(aT), ox = sn * rT, oz = cs * rT;
  const world = (x, y, z, out = []) => { out[0] = ox + x * cs + z * sn; out[1] = base + y; out[2] = oz - x * sn + z * cs; return out; };
  // The stack it stands on is as tall as the tallest loose deck under it.
  let base = 0.3;
  if (st.hill && st.hill.topAt) {
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
      const x = -7.6 + (15.2 * i) / 12, z = -6.5 + (14.8 * j) / 12;
      base = Math.max(base, st.hill.topAt(ox + x * cs + z * sn, oz - x * sn + z * cs) + 0.06);
    }
  }
  base = Math.min(base, 4);

  const root = new THREE.Group();
  root.position.set(ox, base, oz);
  root.rotation.y = aT;
  K.root.add(root);
  const goldFoil = K.std({ color: new THREE.Color(GOLD), roughness: 0.55, metalness: 0.35 });
  const flat = (mesh, y = 0) => { mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; return mesh; };

  // ---- the stack under it, the floor and the seats
  {
    const pts = [];
    for (let i = 0; i <= 28; i++) { const a = -1.84 + (3.68 * i) / 28; pts.push([Math.sin(a) * 7.7, -(ZC + Math.cos(a) * 7.7)]); }
    pts.push([5.6, 6.5], [-5.6, 6.5]);
    const m = K.card(poly(pts), 'page', base);
    root.add(flat(m, -base));
    // The floor between the screen and the first row: a half round of lighter card.
    const fl = new THREE.Shape(); fl.absarc(0, 0, R0, 0, Math.PI, false); fl.closePath();
    const f = K.card(fl, 'night', 0.012);
    f.rotation.x = -Math.PI / 2; f.rotation.z = Math.PI; f.position.set(0, 0.002, ZC); f.castShadow = false;
    root.add(f);
    const ap = K.card(rect(7.4, 2.0, 0, -1), 'coal', 0.16);
    root.add(flat(ap)); ap.position.z = -1.0;
  }
  // The steps: one piece, the treads printed card and the risers the white of the cut.
  {
    const pos = [], uv = [], idxA = [], idxB = [], SEG = 44;
    const quad = (list, p) => { const b = pos.length / 3; for (const q of p) { pos.push(q[0], q[1], q[2]); uv.push(q[0] * 0.5, q[2] * 0.5); } list.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const at = (r, a, y) => [Math.sin(a) * r, y, ZC + Math.cos(a) * r];
    for (let i = 0; i < ROWS; i++) {
      const r0 = R0 + i * TREAD, r1 = r0 + TREAD, y0 = i * RISE, y1 = y0 + RISE;
      for (let s = 0; s < SEG; s++) {
        const aa = -ARC + (2 * ARC * s) / SEG, ab = -ARC + (2 * ARC * (s + 1)) / SEG;
        quad(idxB, [at(r0, aa, y0), at(r0, aa, y1), at(r0, ab, y1), at(r0, ab, y0)]);
        quad(idxA, [at(r0, aa, y1), at(r1, aa, y1), at(r1, ab, y1), at(r0, ab, y1)]);
      }
    }
    // (…and the wall behind the last row)
    const yb = ROWS * RISE, wallH = yb + 0.5;
    for (let s = 0; s < SEG; s++) {
      const aa = -ARC + (2 * ARC * s) / SEG, ab = -ARC + (2 * ARC * (s + 1)) / SEG;
      quad(idxB, [at(RB, aa, yb), at(RB, aa, wallH), at(RB, ab, wallH), at(RB, ab, yb)]);
      quad(idxA, [at(RB, aa, wallH), at(RB + 0.3, aa, wallH), at(RB + 0.3, ab, wallH), at(RB, ab, wallH)]);
      quad(idxB, [at(RB + 0.3, ab, 0), at(RB + 0.3, ab, wallH), at(RB + 0.3, aa, wallH), at(RB + 0.3, aa, 0)]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex([...idxA, ...idxB]);
    geo.addGroup(0, idxA.length, 0); geo.addGroup(idxA.length, idxB.length, 1);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, [K.paper('slate'), K.edge]);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    // The two cut ends of the ring: the steps in profile, a card each.
    const prof = [[R0, 0]];
    for (let i = 0; i < ROWS; i++) prof.push([R0 + i * TREAD, (i + 1) * RISE], [R0 + (i + 1) * TREAD, (i + 1) * RISE]);
    prof.push([RB, wallH], [RB + 0.3, wallH], [RB + 0.3, 0]);
    for (const s of [-1, 1]) {
      const c = K.card(poly(prof), 'cream', T);
      c.rotation.y = s * ARC - Math.PI / 2; c.position.set(0, 0, ZC);
      // (the card's own thickness goes to the outside of the cut)
      c.translateZ(s > 0 ? -T : 0);
      root.add(c);
    }
  }

  // ---- the horn: ribs of card, each smaller than the one before it, along a spine that turns aside and curls up
  const bulbsAt = [];
  {
    const specs = ['gold', 'cream', 'cream/stripes/coal/3', 'gold', 'cream', 'cream/stripes/coal/3', 'gold', 'cream'];
    for (let k = 0; k < RIBS; k++) {
      const u = k / (RIBS - 1), s = 1 - 0.8 * u, a = 4.3 * s, h = 6.0 * s, b = 0.46 * s + 0.12;
      const z = -0.32 - 5.0 * Math.pow(u, 0.92), cx = 2.3 * Math.pow(u, 2.2), up = 2.1 * Math.pow(Math.max(0, u - 0.55) / 0.45, 1.6);
      const m = K.card(rib(a, h, b), k === 0 ? goldFoil : specs[k], T * 1.4);
      m.position.set(cx, up, z);
      m.rotation.y = -Math.atan2(2.3 * 2.2 * Math.pow(u, 1.2), 5.0) * 0.9;
      m.rotation.x = -0.75 * Math.pow(Math.max(0, u - 0.5) / 0.5, 1.4);
      root.add(m);
      if (k === 0) {
        // Lamps round the gold arch.
        const hl = (h + b) * 0.42, A = a + b * 0.5, H = h + b * 0.5;
        for (let i = 0; i <= 5; i++) { const y = 0.2 + ((hl - 0.2) * i) / 5; bulbsAt.push([-A, y, z + T * 1.4 + 0.004], [A, y, z + T * 1.4 + 0.004]); }
        for (let i = 1; i < 22; i++) { const q = (Math.PI * i) / 22; bulbsAt.push([-Math.cos(q) * A, hl + Math.sin(q) * (H - hl), z + T * 1.4 + 0.004]); }
      }
    }
    // Warm light inside it, seen between the ribs and round the screen.
    const g = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 4.4), K.glow('lit', 0.42));
    g.position.set(0.25, 2.6, SZ - 0.9);
    root.add(g);
  }

  // ---- the screen: one sheet of film, drawn here (see `paint`), on a frame of dark card
  const [cv, g2] = canvas2d(CW, CH);
  const film = new THREE.CanvasTexture(cv);
  film.colorSpace = THREE.SRGBColorSpace; film.anisotropy = 4; film.generateMipmaps = false; film.minFilter = THREE.LinearFilter;
  K.owned.push(film);
  const filmMat = new THREE.MeshBasicMaterial({ map: film, toneMapped: false });
  {
    const fr = K.card(rect(SW_ + 0.3, SH + 0.3), 'coal', T);
    fr.position.set(0, SY - 0.15, SZ - T - 0.004);
    root.add(fr);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(SW_, SH), filmMat);
    sc.position.set(0, SY + SH / 2, SZ + 0.004);
    root.add(sc);
    for (const s of [-1, 1]) { const leg = K.card(rect(0.16, SY - 0.1), 'coal', T); leg.position.set(s * 2.2, 0, SZ - T - 0.004); root.add(leg); }
    // The marquee over the arch.
    const mq = K.sign(4.7, 0.66, 'coal', (g, w, h) => {
      g.fillStyle = GOLD;
      g.font = `600 ${Math.round(h * 0.5)}px ${FONT.display}`;
      g.fillText('THE CORNUCOPIA', w / 2, h * 0.53, w * 0.86);
      g.strokeStyle = GOLD_DEEP; g.lineWidth = Math.max(2, h * 0.03); g.strokeRect(h * 0.1, h * 0.1, w - h * 0.2, h - h * 0.2);
    });
    mq.position.set(0, MQ, -0.32 + T * 1.4 + 0.02);
    root.add(mq);
    for (let i = 0; i <= 14; i++) { const x = -2.25 + (4.5 * i) / 14; bulbsAt.push([x, MQ - 0.07, -0.32 + T * 2.6 + 0.03], [x, MQ + 0.66 + 0.07, -0.32 + T * 2.6 + 0.03]); }
    // The box office and the popcorn, at the top of the steps.
    const bo = K.sign(0.62, 0.66, 'cream', (g, w, h) => {
      g.fillStyle = '#26282d'; g.fillRect(w * 0.14, h * 0.3, w * 0.72, h * 0.34);
      g.fillStyle = GOLD; g.font = `700 ${Math.round(h * 0.15)}px ${FONT.sans}`; g.fillText('TICKETS', w / 2, h * 0.17, w * 0.8);
      g.fillStyle = '#26282d'; g.font = `600 ${Math.round(h * 0.1)}px ${FONT.sans}`; g.fillText('TAKE A SEAT', w / 2, h * 0.82, w * 0.86);
    });
    bo.position.set(Math.sin(1.16) * (RB + 0.75), ROWS * RISE + 0.5, ZC + Math.cos(1.16) * (RB + 0.75)); bo.rotation.y = 1.16 + Math.PI; bo.position.y = 0;
    root.add(bo);
    const pc = K.card(poly([[-0.1, 0], [0.1, 0], [0.14, 0.3], [-0.14, 0.3]]), 'cream/stripes/rust/3', T);
    pc.position.set(Math.sin(-1.16) * (RB + 0.7), 0, ZC + Math.cos(-1.16) * (RB + 0.7)); pc.rotation.y = -1.16 + Math.PI;
    root.add(pc);
    const pk = K.card(poly([[-0.15, 0.28], [-0.17, 0.36], [-0.08, 0.42], [0, 0.38], [0.09, 0.43], [0.17, 0.36], [0.15, 0.28]]), 'bone', T);
    pk.position.copy(pc.position); pk.rotation.y = pc.rotation.y; pk.translateZ(-0.01);
    root.add(pk);
  }
  // Every lamp is one draw: round the arch, round the marquee, and one at the end of each row by the aisle.
  for (let i = 1; i < ROWS; i += 2) for (const s of [-1, 1]) bulbsAt.push([s * 0.34, (i + 1) * RISE + 0.03, ZC + R0 + i * TREAD + 0.04, 0.5]);
  const bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.05, 10), K.glow('lit', 2.4), bulbsAt.length);
  {
    const M = new THREE.Matrix4();
    bulbsAt.forEach((p, i) => { M.makeScale(p[3] || 1, p[3] || 1, 1); M.setPosition(p[0], p[1], p[2]); bulbs.setMatrixAt(i, M); });
    bulbs.frustumCulled = false;
    root.add(bulbs);
  }

  // ---- the crowd: cut out of card, one draw, sat round the ring with the aisle up the middle left clear
  const TONES = ['#8b93a3', '#6f7889', '#b9c1d0', '#474c57', '#e4e7ee', '#c9cfda'];
  const seats = [];
  for (let i = 1; i < ROWS; i++) {
    const r = R0 + i * TREAD + 0.13, nn = Math.floor((2 * ARC * r) / 0.27);
    for (let s = 0; s < nn; s++) {
      const a = -ARC + (2 * ARC * (s + 0.5)) / nn + (rnd(i * 97 + s, 1) - 0.5) * 0.02;
      if (Math.abs(Math.sin(a) * r) < 0.5 || rnd(i * 31 + s, 2) > 0.34) continue;
      seats.push({ i, a, r, k: rnd(i * 13 + s, 3) });
    }
  }
  const crowd = new THREE.InstancedMesh(new THREE.ShapeGeometry(bust(), 6), K.std({ color: 0xffffff, side: THREE.DoubleSide }), seats.length);
  {
    const D = new THREE.Object3D(), col = new THREE.Color();
    seats.forEach((q, j) => {
      D.position.set(Math.sin(q.a) * q.r, (q.i + 1) * RISE, ZC + Math.cos(q.a) * q.r);
      D.rotation.set(0, q.a + (q.k - 0.5) * 0.3, 0);
      D.scale.setScalar(0.92 + q.k * 0.22);
      D.updateMatrix();
      crowd.setMatrixAt(j, D.matrix);
      crowd.setColorAt(j, col.set(TONES[Math.floor(q.k * 5.99)]));
    });
    crowd.castShadow = true; crowd.frustumCulled = false;
    root.add(crowd);
  }

  // ---- the six types, sat among them (walker.js figures: made one a frame, the first time anyone comes in)
  const makeFigure = opts.figure || null, posedFig = opts.posed || null;
  const folk = [];
  const SPOTS = [[3, -0.11], [2, 0.2], [5, -0.34], [4, 0.44], [7, 0.16], [6, -0.62]];
  const sit = (type, row, a) => {
    let F = null;
    try { F = makeFigure(type); } catch (_) { F = null; }
    if (!F || !F.root) return;
    F.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    const P = new Float32Array(NP);
    P[SQ] = 1; P[OUT] = -0.16; P[OUT + 1] = 0.16; P[SPREAD] = -0.05; P[SPREAD + 1] = 0.05;
    P[HIP] = P[HIP + 1] = 1.45; P[KNEE] = P[KNEE + 1] = 1.45; P[SW] = P[SW + 1] = 0.72; P[ELB] = P[ELB + 1] = 0.95; P[LEAN] = -0.05; P[WIND] = 0;
    try { posedFig(F, P, 0); } catch (_) { /* a figure without some joint */ }
    const r = R0 + row * TREAD + 0.1;
    F.root.position.set(Math.sin(a) * r, (row + 1) * RISE - SEAT_H, ZC + Math.cos(a) * r);
    F.root.rotation.y = a + FACE;
    root.add(F.root);
    folk.push({ F, ph: rnd(folk.length, 7) * 9, hy: 0 });
  };
  // (which way a figure faces as it is made: along its own +x; turned here to look down at the screen)
  const FACE = Math.PI / 2;

  // ---- the acts: paper that stands up on the floor for the stat on the screen
  const floor = new THREE.Group();
  floor.position.set(0, 0.016, ZC + 1.15);
  root.add(floor);
  const acts = new Map();
  /** A card on a hinge at its foot, lying on its back until its turn. */
  const hinge = (act, mesh, x, z, delay, o = {}) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.add(mesh);
    act.g.add(g);
    const p = { g, mesh, delay, k: 0, ...o };
    act.parts.push(p);
    return p;
  };
  const bars = (act, vals, { lit = -1, w = 4.2, hMax = 1.0, labels = null, fmt = null, z = 0 } = {}) => {
    const m = Math.max(...vals, 1e-9), nb = vals.length, bw = Math.min(0.46, (w / nb) * 0.74);
    act.bars = [];
    vals.forEach((v, i) => {
      const h = 0.08 + (hMax - 0.08) * (v / m), x = -w / 2 + (w * (i + 0.5)) / nb;
      const mesh = K.card(rect(bw, h), i === lit ? goldFoil : i % 2 ? 'cream' : 'sky', T);
      const p = hinge(act, mesh, x, z, 0.05 + i * (0.6 / nb), { bar: i, top: [x, h, z] });
      act.bars.push({ p, v, h, label: labels ? labels[i] : null, text: fmt ? fmt(v, i) : null, lit: i === lit });
    });
  };
  const KINDS = {
    all(act) {
      // The mountain itself, small: a stack of cards and a flag on top.
      for (let i = 0; i < 6; i++) hinge(act, K.card(rect(2.6 - i * 0.4, 0.15, 0, i * 0.15), i % 2 ? 'slate' : 'cream', T), 0, -i * 0.012, 0.05 + i * 0.07);
      hinge(act, K.card(poly([[0, 0.9], [0.02, 0.9], [0.02, 1.02], [0.26, 1.1], [0.02, 1.18], [0.02, 1.2], [0, 1.2]]), goldFoil, T), 0, -0.09, 0.55);
    },
    volume(act, c, Y) { bars(act, Y.spendM, { lit: Y.peakMonth, labels: MONTHS_LONG, fmt: (v) => usdShort(v) }); },
    months(act, c, Y) { bars(act, Y.spendM, { lit: Y.peakMonth, labels: MONTHS_LONG, fmt: (v) => usdShort(v) }); },
    spike(act) {
      const v = [0.2, 0.26, 0.18, 0.3, 1, 0.24, 0.2, 0.28, 0.16];
      bars(act, v, { lit: 4, w: 3.2 });
      act.bars = null;
      hinge(act, K.card(star(0.16, 0.07, 5), goldFoil, T), 0, 0.05, 0.6, { lift: 1.2, spin: 1 });
    },
    issued(act, c, Y) {
      const nn = clamp(Y.cards || 1, 1, 9);
      for (let i = 0; i < nn; i++) {
        const q = nn > 1 ? i / (nn - 1) - 0.5 : 0;
        const m = K.card(rect(0.62, 0.39, 0, 0.5), i === Math.floor(nn / 2) ? goldFoil : i % 2 ? 'coal' : 'cream', T);
        const p = hinge(act, m, q * 2.6, -Math.abs(q) * 0.5 + i * 0.01, 0.06 + i * 0.07);
        m.rotation.z = -q * 0.9;
      }
    },
    vendors(act, c) { const R = c.rows || []; bars(act, R.map((r) => r.k), { lit: R.findIndex((r) => r.lit), w: 3.0, labels: R.map((r) => r.name), fmt: (v, i) => usdShort(R[i].amount) }); },
    mix(act, c) {
      // A wheel, a slice for each kind of spend, set spinning as it lands.
      const g = new THREE.Group();
      let a = 0;
      (c.parts || []).forEach((p, i) => {
        const s = new THREE.Shape(), a1 = a + Math.max(0.04, p.share) * TAU;
        s.moveTo(0, 0); s.absarc(0, 0, 0.5, a, a1, false); s.closePath();
        const m = K.card(s, p.top ? goldFoil : ['cream', 'slate', 'sky', 'coal', 'rust', 'cobalt'][i % 6], T);
        m.position.z = i * 0.001;
        g.add(m);
        a = a1;
      });
      g.position.y = 0.6;
      const holder = new THREE.Group(); holder.add(g);
      hinge(act, holder, 0, 0, 0.08, { wheel: g });
      hinge(act, K.card(rect(0.08, 0.6), 'coal', T), 0, -0.05, 0.02);
    },
    clock(act, c, Y) {
      const face = K.printed(disc(0.5), [-0.5, -0.5, 1, 1], 'cream', (g, w, h) => {
        g.strokeStyle = '#26282d'; g.lineCap = 'round';
        for (let i = 0; i < 12; i++) { const q = (i / 12) * TAU; g.lineWidth = i % 3 ? w * 0.012 : w * 0.026; g.beginPath(); g.moveTo(w / 2 + Math.sin(q) * w * 0.4, h / 2 - Math.cos(q) * h * 0.4); g.lineTo(w / 2 + Math.sin(q) * w * 0.46, h / 2 - Math.cos(q) * h * 0.46); g.stroke(); }
      });
      const hand = K.card(poly([[-0.025, -0.06], [0.025, -0.06], [0.012, 0.36], [-0.012, 0.36]]), goldFoil, T);
      hand.position.z = T + 0.004;
      const g = new THREE.Group(); g.add(face, hand); g.position.y = 0.62;
      const holder = new THREE.Group(); holder.add(g);
      hinge(act, holder, 0, 0, 0.08, { hand, hour: Y.peakHour || 0 });
      hinge(act, K.card(rect(0.08, 0.2), 'coal', T), 0, -0.05, 0.02);
    },
    map(act, c, Y) {
      const globe = K.printed(disc(0.5), [-0.5, -0.5, 1, 1], 'sky', (g, w, h) => {
        g.strokeStyle = '#474c57'; g.lineWidth = w * 0.012;
        for (const k of [0.16, 0.34, 0.5]) { g.beginPath(); g.ellipse(w / 2, h / 2, w * k, h * 0.48, 0, 0, TAU); g.stroke(); }
        for (const k of [-0.26, 0, 0.26]) { g.beginPath(); g.moveTo(w * 0.04, h / 2 + h * k); g.lineTo(w * 0.96, h / 2 + h * k); g.stroke(); }
      });
      const g = new THREE.Group(); g.add(globe); g.position.y = 0.62;
      const plane = K.card(poly([[0.16, 0], [-0.06, 0.1], [-0.02, 0.02], [-0.14, 0.02], [-0.18, 0.07], [-0.2, 0], [-0.18, -0.07], [-0.14, -0.02], [-0.02, -0.02], [-0.06, -0.1]]), goldFoil, T * 0.6);
      g.add(plane);
      const holder = new THREE.Group(); holder.add(g);
      hinge(act, holder, 0, 0, 0.08, { plane });
      const nn = clamp((Y.countries || []).length, 0, 7);
      for (let i = 0; i < nn; i++) { const q = i / Math.max(1, nn - 1) - 0.5; hinge(act, K.card(poly([[0, 0], [0.06, 0.2], [0.0, 0.26], [-0.06, 0.2]]), i ? 'cream' : goldFoil, T), q * 3.4, 0.25 + Math.abs(q) * -0.3, 0.3 + i * 0.06); }
      hinge(act, K.card(rect(0.08, 0.2), 'coal', T), 0, -0.05, 0.02);
    },
    agents(act) {
      for (let i = 0; i < 5; i++) {
        const g = new THREE.Group();
        g.add(K.card(rect(0.34, 0.3, 0, 0.12), i === 2 ? goldFoil : 'cream', T), K.card(rect(0.2, 0.12), 'slate', T));
        const eye = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), K.glow('lit', 2.2));
        const eye2 = eye.clone();
        eye.position.set(-0.07, 0.29, T + 0.004); eye2.position.set(0.07, 0.29, T + 0.004);
        g.add(eye, eye2, K.card(rect(0.02, 0.1, 0, 0.42), 'coal', T));
        hinge(act, g, (i - 2) * 0.62, -Math.abs(i - 2) * 0.12, 0.06 + i * 0.08, { nod: i });
      }
    },
    hours(act, c, Y) {
      const W = Y.weeks || [], v = [];
      for (let i = 0; i < 13; i++) { let s = 0; for (let j = 0; j < 4; j++) s += W[i * 4 + j] || 0; v.push(s); }
      let pk = 0; v.forEach((x, i) => { if (x > v[pk]) pk = i; });
      bars(act, v, { lit: pk, labels: v.map((_, i) => `Weeks ${i * 4 + 1} to ${i * 4 + 4}`), fmt: (x) => `${num(x)} hrs` });
    },
    standing(act) {
      [[-0.62, 0.42, 'cream'], [0, 0.66, null], [0.62, 0.3, 'sky']].forEach(([x, h, sp], i) => hinge(act, K.card(rect(0.6, h), sp || goldFoil, T), x, 0, 0.06 + i * 0.1));
      hinge(act, K.card(star(0.2, 0.085, 5), goldFoil, T), 0, 0.03, 0.5, { lift: 0.9, spin: 1 });
    },
    field(act, c) {
      const F = c.feats || [];
      bars(act, F.map((f) => 100 - f.pct), { lit: 0, w: Math.min(4, 0.9 * Math.max(2, F.length)), labels: F.map((f) => f.kicker), fmt: (v, i) => `Top ${F[i].pct}%` });
    },
    twin(act) {
      const house = () => poly([[-0.34, 0], [0.34, 0], [0.34, 0.5], [0, 0.82], [-0.34, 0.5]]);
      hinge(act, K.card(house(), 'cream', T), -0.7, 0, 0.06);
      hinge(act, K.card(house(), goldFoil, T), 0.7, 0, 0.2);
      for (let i = 0; i < 5; i++) hinge(act, K.card(disc(0.035, 0, 0.42), 'sky', T), -0.28 + i * 0.14, 0.02, 0.36 + i * 0.05);
    },
    thanks(act) {
      hinge(act, K.card(rect(1.3, 0.8), 'cream', T), 0, 0, 0.06);
      hinge(act, K.card(poly([[-0.65, 0.8], [0.65, 0.8], [0, 0.36]]), 'sky', T), 0, 0.02, 0.2);
      const heart = new THREE.Shape();
      heart.moveTo(0, -0.1); heart.bezierCurveTo(-0.22, 0.04, -0.12, 0.2, 0, 0.09); heart.bezierCurveTo(0.12, 0.2, 0.22, 0.04, 0, -0.1);
      hinge(act, K.card(heart, goldFoil, T), 0, 0.06, 0.45, { lift: 1.0, beat: 1 });
    },
    returned(act) {
      for (let s = 0; s < 4; s++) for (let i = 0; i < 2 + ((s * 3) % 4); i++) hinge(act, K.card(rect(0.44, 0.07, 0, i * 0.08), i % 2 ? 'gold' : goldFoil, T), (s - 1.5) * 0.62, -0.02 * i, 0.05 + s * 0.08 + i * 0.05);
      hinge(act, K.card(disc(0.17), goldFoil, T), 0, 0.08, 0.5, { lift: 0.95, coin: 1 });
    },
    types(act, c, Y) {
      act.cards = [];
      TYPE_IDS.forEach((id, i) => {
        const q = i / (TYPE_IDS.length - 1) - 0.5, own = id === Y.type;
        const m = K.printed(rect(0.58, 0.86), [-0.29, 0, 0.58, 0.86], own ? 'coal' : 'slate', (g, w, h) => {
          g.fillStyle = own ? GOLD : '#e4e7ee';
          g.font = `600 ${Math.round(h * 0.11)}px ${FONT.display}`;
          const words = TYPES[id].name.split(' ');
          words.forEach((wd, j) => g.fillText(wd, w / 2, h * (0.5 + (j - (words.length - 1) / 2) * 0.14), w * 0.86));
          g.strokeStyle = own ? GOLD : '#8b93a3'; g.lineWidth = w * 0.03; g.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
        });
        const p = hinge(act, m, q * 3.9, -Math.abs(q) * 0.5, 0.06 + i * 0.07, { top: [q * 3.9, 0.86, -Math.abs(q) * 0.5] });
        m.rotation.y = -q * 0.5;
        act.cards.push({ p, id });
      });
    },
  };
  const actFor = (id) => {
    if (acts.has(id)) return acts.get(id);
    const c = A.find(id), act = { id, g: new THREE.Group(), parts: [], t: 0, up: false, bars: null, cards: null };
    try { (KINDS[id] || KINDS.all)(act, c, A.Y); } catch (err) { console.warn('amphi act', id, err); }
    act.g.visible = false;
    floor.add(act.g);
    acts.set(id, act);
    return act;
  };
  const V = new THREE.Vector3(), P2 = { x: 0, y: 0 };

  // ---- the film
  const INK = '#f5efe2', INK2 = 'rgba(245,239,226,.66)', INK3 = 'rgba(245,239,226,.4)';
  const back = (g) => {
    const gr = g.createLinearGradient(0, 0, 0, CH);
    gr.addColorStop(0, '#15161b'); gr.addColorStop(1, '#090a0d');
    g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    const v = g.createRadialGradient(CW / 2, CH / 2, CH * 0.3, CW / 2, CH / 2, CW * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)');
    g.fillStyle = v; g.fillRect(0, 0, CW, CH);
  };
  /** One stat, as the film shows it: `k` is how far its figure has counted (0 … 1), `al` how far it has faded in. */
  const card = (g, c, k, al, sel) => {
    g.globalAlpha = al;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const gx = graphic(g, c, k, sel), tw = gx ? 400 : 690;
    g.fillStyle = INK2; g.font = `600 17px ${FONT.sans}`;
    g.fillText(String(c.kicker || '').toUpperCase().split('').join(' '), 56, 96);
    let big = c.big;
    if (c.value != null && c.fmt && k < 1) big = c.fmt(c.value * ease.out(k));
    const size = fit(g, big, tw - (c.unit ? 70 : 0), 112, FONT.display, 44, '500');
    g.fillStyle = GOLD;
    g.fillText(big, 54, 96 + 34 + size * 0.78);
    if (c.unit) { const bw = g.measureText(big).width; g.font = `500 26px ${FONT.sans}`; g.fillStyle = GOLD_HI; g.fillText(c.unit, 54 + bw + 12, 96 + 34 + size * 0.78); }
    let y = 96 + 34 + size * 0.78 + 46;
    g.fillStyle = INK; g.font = `400 25px ${FONT.sans}`;
    y += wrap(g, c.line || '', 56, y, tw, 32, 3) * 32 + 6;
    g.fillStyle = INK2; g.font = `400 18px ${FONT.sans}`;
    for (const s of (c.small || []).slice(0, 3)) { if (y > CH - 70) break; y += wrap(g, s, 56, y, tw, 25, 2) * 25; }
    const chip = c.rank ? c.rank.text : c.chip;
    if (chip && y < CH - 58) {
      g.font = `600 16px ${FONT.sans}`;
      const w = g.measureText(chip).width + 28;
      g.strokeStyle = GOLD; g.lineWidth = 1.5; g.beginPath(); g.roundRect(56, y + 2, w, 32, 16); g.stroke();
      g.fillStyle = GOLD; g.fillText(chip, 70, y + 24);
    }
    g.globalAlpha = 1;
  };
  /** What stands beside the words for this stat (and whether anything does). */
  const graphic = (g, c, k, sel) => {
    const act = acts.get(c.id), X = 500, W = 250, Y0 = 330, H = 220;
    const e = ease.out(clamp(k * 1.4));
    if (act && act.bars) {
      const B = act.bars, m = Math.max(...B.map((b) => b.v), 1e-9), bw = (W / B.length) * 0.7;
      B.forEach((b, i) => {
        const h = Math.max(4, (b.v / m) * H * e), x = X + (W * (i + 0.5)) / B.length - bw / 2;
        g.fillStyle = i === sel ? GOLD_HI : b.lit ? GOLD : 'rgba(211,216,224,.5)';
        g.fillRect(x, Y0 - h, bw, h);
      });
      const b = B[sel >= 0 ? sel : Math.max(0, B.findIndex((q) => q.lit))];
      if (b && (b.label || b.text)) {
        g.textAlign = 'center';
        g.fillStyle = INK; g.font = `600 19px ${FONT.sans}`; g.fillText(b.label || '', X + W / 2, Y0 + 34, W + 30);
        g.fillStyle = GOLD; g.font = `500 19px ${FONT.sans}`; g.fillText(b.text || '', X + W / 2, Y0 + 60, W + 30);
        g.textAlign = 'left';
      }
      return true;
    }
    if (c.id === 'mix' && c.parts) {
      let a = -Math.PI / 2;
      const cx = X + W / 2, cy = 205, r = 105;
      c.parts.forEach((p, i) => {
        const a1 = a + Math.max(0.02, p.share) * TAU * e;
        g.fillStyle = p.top ? GOLD : `rgba(211,216,224,${0.62 - (i % 4) * 0.13})`;
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a, a1); g.closePath(); g.fill();
        a = a1;
      });
      g.fillStyle = '#0b0c10'; g.beginPath(); g.arc(cx, cy, 46, 0, TAU); g.fill();
      g.textAlign = 'center'; g.font = `500 16px ${FONT.sans}`;
      c.parts.slice(0, 3).forEach((p, i) => { g.fillStyle = p.top ? GOLD : INK2; g.fillText(`${p.label} ${Math.round(p.share * 100)}%`, cx, 348 + i * 23, W + 40); });
      g.textAlign = 'left';
      return true;
    }
    if (c.id === 'clock' && A.Y && A.Y.hours) {
      const hs = A.Y.hours, m = Math.max(...hs, 1e-9), cx = X + W / 2, cy = 225;
      for (let i = 0; i < 24; i++) {
        const q = (i / 24) * TAU - Math.PI / 2, r0 = 54, r1 = 54 + (hs[i] / m) * 78 * e;
        g.strokeStyle = i === A.Y.peakHour ? GOLD : 'rgba(211,216,224,.55)'; g.lineWidth = 9; g.lineCap = 'butt';
        g.beginPath(); g.moveTo(cx + Math.cos(q) * r0, cy + Math.sin(q) * r0); g.lineTo(cx + Math.cos(q) * r1, cy + Math.sin(q) * r1); g.stroke();
      }
      g.fillStyle = INK3; g.font = `500 15px ${FONT.sans}`; g.textAlign = 'center';
      g.fillText('12am', cx, cy - 142); g.fillText('12pm', cx, cy + 152);
      g.textAlign = 'left';
      return true;
    }
    const rows = c.id === 'map' && c.far ? c.far.map((f) => [f.name, `${num(f.miles)} mi`])
      : c.id === 'types' ? TYPE_IDS.map((id) => [TYPES[id].name, `${Math.max(0, Math.round(((A.Y.scores && A.Y.scores[id]) || 0) * 100))}%`, id === A.Y.type])
        : null;
    if (rows) {
      rows.forEach((r, i) => {
        const y = 140 + i * (rows.length > 4 ? 40 : 56);
        g.globalAlpha *= clamp(k * 3 - i * 0.25);
        g.fillStyle = r[2] || (i === 0 && c.id === 'map') || i === sel ? GOLD : INK; g.font = `500 20px ${FONT.sans}`; g.textAlign = 'left'; g.fillText(r[0], X - 10, y, 190);
        g.fillStyle = INK2; g.textAlign = 'right'; g.fillText(r[1], X + W + 20, y);
        g.globalAlpha = clamp(g.globalAlpha / Math.max(1e-3, clamp(k * 3 - i * 0.25)));
        g.textAlign = 'left';
      });
      return true;
    }
    return false;
  };
  const ticks = (g, i, nn, p) => {
    const w = (CW - 112 - (nn - 1) * 6) / nn;
    for (let k = 0; k < nn; k++) {
      g.fillStyle = 'rgba(245,239,226,.2)'; g.fillRect(56 + k * (w + 6), CH - 30, w, 3);
      if (k <= i) { g.fillStyle = GOLD; g.fillRect(56 + k * (w + 6), CH - 30, k < i ? w : w * clamp(p), 3); }
    }
  };
  const title = (g, a, b, al) => {
    g.globalAlpha = al; g.textAlign = 'center';
    g.fillStyle = INK2; g.font = `600 18px ${FONT.sans}`; g.fillText(a.toUpperCase().split('').join(' '), CW / 2, CH / 2 - 56);
    g.fillStyle = GOLD; fit(g, b, CW - 140, 96, FONT.display, 40, '500'); g.fillText(b, CW / 2, CH / 2 + 34);
    g.textAlign = 'left'; g.globalAlpha = 1;
  };
  /** Everything at once: every stat of the year on one sheet. */
  const board = (g) => {
    const L = A.list.filter((c) => c.real), cols = L.length > 9 ? 4 : 3, rowsN = Math.ceil(L.length / cols);
    g.textAlign = 'left';
    g.fillStyle = INK2; g.font = `600 16px ${FONT.sans}`; g.fillText(`YOUR ${A.Y ? A.Y.year : 'YEAR'}`.split('').join(' '), 56, 62);
    g.fillStyle = INK3; g.textAlign = 'right'; g.fillText('EVERYTHING'.split('').join(' '), CW - 56, 62); g.textAlign = 'left';
    const cw = (CW - 112) / cols, ch = Math.min(110, (CH - 120) / rowsN);
    L.forEach((c, i) => {
      const x = 56 + (i % cols) * cw, y = 104 + Math.floor(i / cols) * ch;
      g.fillStyle = INK2; g.font = `500 14px ${FONT.sans}`; g.fillText(c.kicker, x, y, cw - 16);
      g.fillStyle = GOLD; fit(g, c.big + (c.unit ? ` ${c.unit}` : ''), cw - 18, Math.min(40, ch * 0.42), FONT.display, 18, '500'); g.fillText(c.big + (c.unit ? ` ${c.unit}` : ''), x, y + ch * 0.48);
    });
  };
  const paint = () => {
    const g = g2;
    back(g);
    if (!A.Y) { title(g, 'Now showing', 'Your year', 1); film.needsUpdate = true; return; }
    const R = A.reel;
    if (R) {
      const L = A.list.filter((c) => c.real);
      if (R.i < 0) title(g, `Your ${A.Y.year}`, 'The highlight reel', clamp(R.t * 2) * clamp((TITLE_T - R.t) * 3));
      else if (R.i >= L.length) title(g, 'That was', `Your ${A.Y.year}`, clamp(R.t * 2));
      else {
        const c = L[R.i], su = c.setup;
        const t0 = su ? SETUP_T : 0;
        if (R.t < t0) {
          const al = clamp(R.t * 3) * clamp((t0 - R.t) * 4);
          g.globalAlpha = al; g.textAlign = 'center'; g.fillStyle = INK;
          g.font = `400 34px ${FONT.display}`; g.fillText(su[0] || '', CW / 2, CH / 2 - (su[1] ? 12 : -8), CW - 120);
          if (su[1]) { g.globalAlpha = al * clamp((R.t - 0.5) * 3); g.fillStyle = GOLD; g.fillText(su[1], CW / 2, CH / 2 + 36, CW - 120); }
          g.textAlign = 'left'; g.globalAlpha = 1;
        } else card(g, c, reduced ? 1 : (R.t - t0) / 1.1, clamp((R.t - t0) * 3) * clamp((t0 + HOLD_T - R.t) * 4), -1);
        ticks(g, R.i, L.length, R.t / (t0 + HOLD_T));
      }
    } else if (A.at === 'all') board(g);
    else { const c = A.find(A.at); if (c) card(g, c, reduced ? 1 : A.showT / 1.1, clamp(A.showT * 3), A.sel); }
    film.needsUpdate = true;
  };

  // ---- the words and the chips under the picture (journey.js opens and closes them)
  let hud = null;
  const chipsHtml = () => A.list.map((c) => `<button class="amp-chip" data-amp="show" data-id="${esc(c.id)}" aria-pressed="false">${esc(c.chip || c.kicker)}</button>`).join('');
  const makeHud = (host) => {
    const el = document.createElement('div');
    el.className = 'amp';
    el.innerHTML = `
      <div class="amp-top">
        <button class="amp-b" data-amp="leave" aria-label="Back to the train">${ic('arrow-left', { cls: 'amp-ico' })}<span>Train</span></button>
        <button class="amp-b amp-view" data-amp="view" aria-label="See the whole theater">${ic('camera', { cls: 'amp-ico' })}<span>Step back</span></button>
      </div>
      <div class="amp-foot">
        <div class="amp-cap" aria-live="polite">
          <p class="amp-k"></p>
          <p class="amp-fig"></p>
          <p class="amp-line"></p>
          <p class="amp-small"></p>
          <button class="amp-link" data-amp="reel" hidden>${ic('film-strip', { cls: 'amp-ico' })}<span>Watch this chapter in the reel</span></button>
        </div>
        <div class="amp-row">
          <button class="amp-chip amp-play" data-amp="play" aria-pressed="false">${ic('play', { w: 'fill', cls: 'amp-ico' })}<span>Play the reel</span></button>
          <span class="amp-chips"></span>
        </div>
      </div>`;
    const $ = (q) => el.querySelector(q);
    const H = { el, k: $('.amp-k'), fig: $('.amp-fig'), line: $('.amp-line'), small: $('.amp-small'), link: $('.amp-link'), chips: $('.amp-chips'), play: $('.amp-play'), view: $('.amp-view'), key: '' };
    // (the row is dragged along, and the picture behind it is not turned by that)
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) $('.amp-foot').addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-amp]');
      if (!b) return;
      const a = b.dataset.amp, cb = A.cb || {};
      if (a === 'leave') { if (cb.leave) cb.leave(); }
      else if (a === 'view') { A.setView(A.view === 'seat' ? 'house' : 'seat'); if (cb.tap) cb.tap(); }
      else if (a === 'play') { if (A.reel) A.stop(); else A.play(); if (cb.tap) cb.tap(); }
      else if (a === 'show') { A.show(b.dataset.id); if (cb.page) cb.page(); }
      else if (a === 'reel') { const c = A.find(A.at); if (cb.reel && c && c.real) cb.reel(c.id); }
    });
    host.appendChild(el);
    return H;
  };
  /** What the words under the picture say now. */
  const words = () => {
    const Y = A.Y, R = A.reel, L = A.list;
    let c = A.find(A.at), k = '', fig = '', line = '', small = '', real = false;
    if (R && R.i < 0) { k = `Your ${Y.year}`; fig = 'The highlight reel'; line = 'On the big screen, start to finish.'; }
    else if (R && R.i >= L.filter((q) => q.real).length) { k = 'That was'; fig = `Your ${Y.year}`; line = 'Pick any stat below to see it again.'; }
    else if (A.at === 'all' && !R) { k = 'The Cornucopia'; fig = `Your ${Y.year}`; line = 'Every stat from the ride, in one place. Pick one below, or play the reel on the screen.'; }
    else if (c) {
      const act = acts.get(c.id), b = act && act.bars && A.sel >= 0 ? act.bars[A.sel] : null, cd = act && act.cards && A.sel >= 0 ? act.cards[A.sel] : null;
      k = c.kicker; fig = c.big + (c.unit ? ` ${c.unit}` : ''); line = c.line || ''; small = (c.small || []).slice(0, 2).join(' '); real = !!c.real;
      if (b && (b.label || b.text)) { k = `${c.kicker} · ${b.label || ''}`; fig = b.text || fig; line = b.lit ? 'The tallest of them.' : 'Touch another bar to compare.'; small = ''; }
      else if (cd) {
        const id = cd.id, own = id === Y.type, score = Math.max(0, Math.round(((Y.scores && Y.scores[id]) || 0) * 100));
        k = own ? 'Your type' : TYPES[id].rule; fig = TYPES[id].name; line = typeLine(Y, id) || ''; small = `Your year scored ${score}% of its bar.`;
      } else if (act && (act.bars || act.cards) && !R) small = small || (act.cards ? 'Touch a card on the floor to read it.' : 'Touch a bar on the floor to read it.');
      const chip = c.rank ? c.rank.text : c.chip0;
      if (chip && !b && !cd) small = small ? `${small} ${chip}.` : `${chip}.`;
    }
    return { k, fig, line, small, real: real && !R };
  };
  const sync = () => {
    if (!hud || !A.Y) return;
    const w = words(), L = A.list.filter((q) => q.real), now = A.reel ? (A.reel.i >= 0 && A.reel.i < L.length ? L[A.reel.i].id : '') : A.at;
    const key = `${w.k}|${w.fig}|${w.line}|${w.small}|${w.real}|${now}|${!!A.reel}|${A.view}`;
    if (key === hud.key) return;
    hud.key = key;
    hud.k.textContent = w.k; hud.fig.textContent = w.fig; hud.line.textContent = w.line; hud.small.textContent = w.small;
    hud.link.hidden = !w.real || !(A.cb && A.cb.reel);
    hud.play.setAttribute('aria-pressed', String(!!A.reel));
    hud.play.querySelector('span').textContent = A.reel ? 'Stop the reel' : 'Play the reel';
    hud.view.querySelector('span').textContent = A.view === 'seat' ? 'Step back' : 'Take a seat';
    hud.view.setAttribute('aria-label', A.view === 'seat' ? 'See the whole theater' : 'Take a seat');
    let on = null;
    for (const b of hud.chips.children) { const is = b.dataset.id === now; b.setAttribute('aria-pressed', String(is)); if (is) on = b; }
    if (on && on.scrollIntoView) { const row = on.closest('.amp-row'), l = on.offsetLeft - row.scrollLeft; if (l < 60 || l + on.offsetWidth > row.clientWidth - 20) row.scrollTo({ left: Math.max(0, on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2), behavior: reduced ? 'auto' : 'smooth' }); }
  };

  const look = { yaw: 0, pitch: 0, zoom: 0, ly: 0, lz: 0, lp: 0 };
  const CA = [0, 0, 0], AA = [0, 0, 0], AIM = [0, 0, 0], AIM2 = [0, 0, 0], LF = [0, 0, 0], LA = [0, 0, 0];
  const A = {
    root, Y: null, type: null, list: [], at: 'all', sel: -1, showT: 0, reel: null, view: 'seat', vk: 1, on: false, cb: null, built: 0, dirty: true, paintT: 0, cheer: 0,
    get base() { return base; },
    get people() { return folk.length; },
    /** Where it stands, for anything that wants to keep clear of it or look at it: [x, y, z] of the floor's middle. */
    place: world(0, 0, ZC, []),
    find(id) { return this.list.find((c) => c.id === id) || null; },
    /** The year it shows (and as whom): every chapter of the reel, then the months and the six types. */
    data(Y, type) {
      if (!Y) return;
      const key = `${Y.year}|${type || Y.type}|${Y.spend}`;
      if (key === this.key) return;
      this.key = key; this.Y = Y; this.type = type || Y.type;
      let L = [];
      try { L = chapters(Y, { type: this.type }).map((c) => ({ ...c, real: true, chip0: c.chip || null, chip: null })); } catch (err) { console.warn('amphi chapters', err); }
      const pm = Y.peakMonth ?? 0;
      this.list = [
        { id: 'all', kicker: 'Everything', big: `Your ${Y.year}`, line: '', small: [] },
        ...L,
        ...(Y.spendM ? [{ id: 'months', kicker: 'Months', big: MONTHS_LONG[pm], line: `Your biggest month. ${usdShort(Y.spendM[pm])} moved.`, small: ['Month by month, the whole year.'] }] : []),
        { id: 'types', kicker: 'The six types', big: TYPES[Y.type] ? TYPES[Y.type].name : '', line: typeLine(Y, Y.type) || '', small: ['Your year against the bar of each of the six.'] },
      ];
      // (a new year: the old acts are for the old figures)
      for (const act of acts.values()) floor.remove(act.g);
      acts.clear();
      this.at = 'all'; this.sel = -1; this.reel = null; this.dirty = true;
      if (hud) { hud.chips.innerHTML = chipsHtml(); hud.key = ''; }
    },
    /** In: the words and the chips come up (inside `host`), and the lens has a seat. */
    open(host, Y, type, cb) {
      this.cb = cb || null;
      this.data(Y, type);
      if (!hud) { hud = makeHud(host); hud.chips.innerHTML = chipsHtml(); }
      else if (hud.el.parentNode !== host) host.appendChild(hud.el);
      this.on = true; this.view = 'seat'; this.vk = 1;
      look.yaw = look.pitch = look.zoom = 0;
      this.show('all', true);
      hud.key = '';
      requestAnimationFrame(() => hud && hud.el.classList.add('on'));
      sync();
    },
    close() {
      this.on = false; this.reel = null;
      if (hud) hud.el.classList.remove('on');
      this.show('all', true);
    },
    reset() { this.on = false; this.reel = null; this.at = 'all'; this.sel = -1; this.dirty = true; if (hud) hud.el.classList.remove('on'); for (const act of acts.values()) { act.up = false; act.t = 0; act.g.visible = false; } },
    setView(v) { this.view = v === 'house' ? 'house' : 'seat'; sync(); },
    /** Put a stat on the screen and stand its paper up on the floor. */
    show(id, quiet = false) {
      if (!this.find(id)) id = 'all';
      if (!quiet) this.reel = null;
      for (const act of acts.values()) if (act.id !== id && act.up) { act.up = false; act.t = 0; }
      this.at = id; this.sel = -1; this.showT = 0; this.dirty = true;
      if (this.Y) { const act = actFor(id); act.up = true; act.t = 0; act.g.visible = true; }
      if (!quiet) this.cheer = 1;
      sync();
    },
    play() { this.reel = { i: -1, t: 0 }; this.sel = -1; this.dirty = true; sync(); },
    stop() { if (!this.reel) return; const L = this.list.filter((c) => c.real), i = this.reel.i; this.reel = null; this.show(i >= 0 && i < L.length ? L[i].id : 'all', true); sync(); },
    /** A tap on the picture: a bar or a card on the floor answers. */
    tap(S, x, y) {
      const act = acts.get(this.at);
      if (!act || !act.up || this.reel) return false;
      const list = act.bars ? act.bars.map((b) => b.p) : act.cards ? act.cards.map((c) => c.p) : null;
      if (!list) return false;
      let best = -1, bd = 46;
      list.forEach((p, i) => {
        for (const f of [1, 0.5]) {
          V.set(p.top[0], p.top[1] * f, p.top[2]); floor.localToWorld(V);
          S.project(V.x, V.y, V.z, P2);
          if (P2.behind) continue;
          const dd = Math.hypot(P2.x - x, P2.y - y);
          if (dd < bd) { bd = dd; best = i; }
        }
      });
      if (best < 0) return false;
      this.sel = this.sel === best ? -1 : best; this.dirty = true;
      const p = list[best]; p.kick = 1;
      if (this.cb && this.cb.tap) this.cb.tap();
      sync();
      return true;
    },

    update(S, st, dt) {
      const t = S.time, inside = this.on && st.key === 'amphi';
      // The people: one a frame, the first time anyone is in.
      if (this.on && makeFigure && posedFig && this.built < SPOTS.length && this.Y) {
        const mine = this.type || this.Y.type, others = TYPE_IDS.filter((id) => id !== mine);
        const sp = SPOTS[this.built];
        sit(this.built === 0 ? mine : others[(this.built - 1) % others.length], sp[0], sp[1]);
        this.built++;
      }
      if (this.on) for (const q of folk) { const hy = Math.sin(t * 0.23 + q.ph) > 0.86 ? 0.5 * Math.sin(q.ph * 3) : 0; q.hy += (hy - q.hy) * damp(2, dt); if (q.F.head) q.F.head.rotation.set(0, q.hy, -0.12); }
      // The reel: one chapter after another, by its own clock.
      const R = this.reel;
      if (R && this.on) {
        R.t += dt;
        const L = this.list.filter((c) => c.real);
        const len = R.i < 0 ? TITLE_T : R.i >= L.length ? END_T : (L[R.i].setup ? SETUP_T : 0) + HOLD_T;
        // (its paper stands up as its figure comes on)
        if (R.i >= 0 && R.i < L.length) { const c = L[R.i], t0 = c.setup ? SETUP_T : 0; if (R.t >= t0 && this.at !== c.id) { this.show(c.id, true); this.cheer = 1; } }
        if (R.t >= len) {
          R.i++; R.t = 0;
          if (R.i > L.length) { this.reel = null; this.show('all', true); }
          sync();
        }
        // (while a figure sits still on the screen, only its progress line moves: drawn a few times a second)
        const t0 = R.i >= 0 && R.i < L.length && L[R.i].setup ? SETUP_T : 0, still = R.i >= 0 && R.i < L.length && R.t > t0 + 1.3 && R.t < t0 + HOLD_T - 0.4;
        this.slow = still;
        this.dirty = true;
      } else this.slow = false;
      this.showT += dt;
      if (this.showT < 1.6) this.dirty = true;
      // The acts: each card on its hinge.
      for (const act of acts.values()) {
        if (!act.g.visible) continue;
        act.t += dt;
        let any = false;
        for (const p of act.parts) {
          const want = act.up ? clamp((act.t - p.delay) / 0.7) : 0;
          p.k = act.up ? (reduced ? 1 : want) : Math.max(0, p.k - dt * 4);
          if (p.k > 0) any = true;
          const e = act.up ? spring(p.k) : p.k;
          p.kick = Math.max(0, (p.kick || 0) - dt * 2.2);
          p.g.rotation.x = (1 - e) * (-Math.PI / 2) - Math.sin(p.kick * Math.PI) * 0.35;
          p.g.visible = e > 0.002;
          if (p.bar != null) {
            // (the bar being read is lit gold, and stands a step nearer)
            const on = act.id === this.at && this.sel === p.bar;
            if (!p.mat0) p.mat0 = p.mesh.material[0];
            p.mesh.material[0] = on ? goldFoil : p.mat0;
            p.g.position.z += ((on ? p.top[2] + 0.22 : p.top[2]) - p.g.position.z) * damp(10, dt);
          }
          if (p.lift) p.mesh.position.y = p.lift * e + Math.sin(t * 1.7) * 0.03;
          if (p.spin) p.mesh.rotation.z = Math.sin(t * 0.9) * 0.3;
          if (p.coin) p.mesh.scale.x = Math.cos(t * 2.4);
          if (p.beat) p.mesh.scale.setScalar(1 + 0.08 * Math.max(0, Math.sin(t * 5)));
          if (p.wheel) p.wheel.rotation.z = -6 * (1 - ease.out(clamp(act.t / 2.6))) + t * 0.06;
          if (p.hand) p.hand.rotation.z = -((p.hour % 12) / 12) * TAU * ease.out(clamp((act.t - 0.5) / 1.4)) ;
          if (p.plane) { const q = t * 0.9; p.plane.position.set(Math.cos(q) * 0.66, Math.sin(q) * 0.3, Math.sin(q) > 0 ? -0.03 : T + 0.03); p.plane.rotation.z = Math.atan2(Math.cos(q) * 0.3, -Math.sin(q) * 0.66); }
          if (p.nod != null) p.g.rotation.z = Math.sin(t * 2.2 + p.nod * 1.3) * 0.05 * e;
        }
        if (!act.up && !any) act.g.visible = false;
      }
      // The film is drawn when it changes, and no more than twenty-four times a second.
      this.paintT += dt;
      if (this.dirty && (this.paintT > (this.slow ? 1 / 5 : 1 / 24) || !inside)) { this.paintT = 0; this.dirty = false; paint(); }
      this.cheer = Math.max(0, this.cheer - dt * 1.4);
      const vk = this.view === 'seat' ? 1 : 0;
      this.vk += (vk - this.vk) * damp(reduced ? 60 : 2.6, dt);
      if (hud && this.on) sync();
    },

    /** The lens: in a seat half-way up the ring, looking at the screen (a hand turns the head, a pinch draws in); or
     *  stood back and above, the whole theater and the mountain behind it. */
    shot(S, st, tall) {
      const lk = st.look;
      if (lk && lk.live) {
        look.yaw = clamp(look.yaw - ((lk.az - look.ly) * Math.PI) / 180, -2.2, 2.2);
        look.pitch = clamp(look.pitch + ((lk.el - look.lz) * Math.PI) / 180, -0.5, 0.9);
        look.zoom = clamp(look.zoom + (lk.zoom - look.lp), -0.6, 0.4);
        look.ly = lk.az; look.lz = lk.el; look.lp = lk.zoom;
      } else { look.ly = lk ? lk.az : 0; look.lz = lk ? lk.el : 0; look.lp = lk ? lk.zoom : 0; }
      const asp = S.aspect || 1, e = ease.inOut(clamp(this.vk));
      // The seat: far enough back that the whole screen is in the picture, however narrow the picture is.
      const fovS = tall ? 60 : 46, hs = Math.tan((fovS * Math.PI) / 360);
      // (on a wide screen the words stand at the left, so the screen is set off to the right of them)
      const wideK = clamp((asp - 1.15) / 0.6), D = Math.max(6.5 + wideK, 3.05 / (hs * asp)), q = clamp((D - 6.5) / 5);
      const tx0 = -2.1 * wideK;
      const sz = SZ + D, sy = 0.75 * wideK + Math.max(lerp(ROWS * 0.5 * RISE + EYE + 0.06, 3.0, q), sz - ZC > RB ? 2.3 : clamp((sz - ZC - R0) / TREAD, 0, ROWS) * RISE + EYE);
      const ty = lerp(lerp(2.5, 2.15, wideK), tall ? 0.55 : 1.9, q);
      // Stood back: off to one side and above.
      const fovH = tall ? 56 : 40, hh = Math.tan((fovH * Math.PI) / 360);
      const DH = Math.max(15, 8.6 / (hh * Math.min(asp, 1.5)));
      const hx = 0.36 * DH, hy = 1.6 + 0.3 * DH, hz = 0.8 + 0.88 * DH;
      const cx = lerp(hx, 0, e), cy = lerp(hy, sy, e), cz = lerp(hz, sz, e);
      const tx = lerp(0, tx0, e), tyy = lerp(2.4, ty, e), tz = lerp(0.8, SZ, e);
      let dx = tx - cx, dy = tyy - cy, dz = tz - cz;
      const L = Math.hypot(dx, dy, dz) || 1;
      // (the head turns about where it is)
      const yaw0 = Math.atan2(dx, -dz), pit0 = Math.asin(clamp(dy / L, -1, 1));
      const yaw = yaw0 - look.yaw * e, pit = clamp(pit0 + look.pitch * e, -1.2, 1.2);
      dx = Math.sin(yaw) * Math.cos(pit); dy = Math.sin(pit); dz = -Math.cos(yaw) * Math.cos(pit);
      world(cx, cy, cz, CA); world(cx + dx * L, cy + dy * L, cz + dz * L, AA);
      const fov = lerp(fovH, fovS, e) * Math.exp(look.zoom * 0.8 * e);
      const ddx = CA[0] - AA[0], ddy = CA[1] - AA[1], ddz = CA[2] - AA[2];
      world(0, SY + SH, SZ, AIM); world(0, 0, ZC + 1, AIM2);
      world(-7, 17, 10, LF); world(0, 0.6, 0.4, LA);
      return {
        at: AA, az: Math.atan2(ddx, ddz) * DEG, el: Math.asin(clamp(ddy / L, -1, 1)) * DEG,
        box: [0.01, 2 * L * Math.tan((fov * Math.PI) / 360)], shift: [0, 0], focus: 0, fov, tilt: 0, band: 0.6, env: 0.3, wide: 0.3,
        aim: AIM, aim2: AIM2, stop: null, fp: e > 0.5,
        light: { from: LF, at: LA, angle: 32, power: 560, haze: 0.55 },
        rim: 0.9, fill: 0.5,
      };
    },
    drop() { if (hud) { hud.el.remove(); hud = null; } this.on = false; },
  };
  paint();
  return A;
}
