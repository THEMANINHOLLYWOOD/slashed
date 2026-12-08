// The reel's last screen: every chapter is a Slash card sealed in a clear hard
// case, like a graded collectable — the card on end, and above it a label with
// the chapter, its figure and its grade (its rank where there is one, else its
// mark). The cases stand on an arc. Swipe to run along it; the one in the
// middle steps forward and the words under it change; tap it and the reel goes
// back to that chapter.
//
// The overview shows its chapters and the six types the same way, on shelves of
// their own (hubring.js): the same cases in a box on the page, framed by that
// box (`frame`), and when a shelf comes back to life it is as it was left
// (`back`), not arriving again.
//
// Clearance: the cases are tangent to a circle, and the distance between
// neighbours along it is 14% more than a case is wide, so they cannot touch.
// The arrangement only ever turns as a whole (and each case moves along its own
// radius), so nothing passes through anything else on the way in or while it
// is being dragged.

import * as THREE from 'three';
import { CARD, lerp, clamp, damp, ease, span, canvas2d } from './kit.js';
import { plasticMat, slabGeometry } from './plastic.js';
import { FONT } from './util.js';

const CW = 1.2, CH = 2.08, CD = 0.085;          // the case
const CARD_S = 0.94, CARD_Y = -0.225;            // the card inside it, on end
const LABEL_H = 0.3, LABEL_Y = 0.83;
const R = 4.2;                                   // the arc
const DTH = 2 * Math.atan((CW * 1.14) / (2 * R)); // the angle between neighbours
const Y0 = 1.25;
const MAX = 16, COLS = 4, CELL_W = 512, CELL_H = 160;
// Label sheets kept printed at once: the reel's index and the overview's two shelves. One that is needed again is
// reprinted into the sheet used least lately; none is ever thrown away (a material let go can take its program with
// it, and the next one would be compiled in front of someone).
const SHEETS = 3;

// A long shelf (`loop`) goes round: the case after the last is the first again. There are never more cases on it
// than half the circle holds (14 at most, the circle holds 19), so the one going round from one end to the other
// does it out of sight, behind, where nothing is drawn (update: |angle| ≥ 1.5 is hidden).
const LOOP_MIN = 9;
/** How far case `k` is from the middle, `pos` being where the arc stands: round the shortest way on a loop. */
const off = (st, k, pos) => {
  const d = k - pos;
  return st.loop ? d - st.n * Math.round(d / st.n) : d;
};
/** The case standing in the middle. */
const middle = (st) => {
  const c = Math.round(st.pos);
  return st.loop ? ((c % st.n) + st.n) % st.n : clamp(c, 0, st.n - 1);
};
/** Where the arc has to stand for case `k` to be in the middle: on a loop, the nearest way round to where it is. */
const standFor = (st, k) => (st.loop ? Math.round(st.pos) + off(st, k, Math.round(st.pos)) : clamp(k, 0, st.n - 1));

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m1 = new THREE.Matrix4();

function build(S) {
  if (S.casesKit) return S.casesKit;
  const rig = new THREE.Group();
  rig.visible = false;
  S.world.add(rig);
  const slab = slabGeometry(CW, CH, CD, 0.07, 0.014);
  // Hard, polished plastic: all but invisible face-on, bright along every edge.
  const shell = plasticMat({ base: 0.075, edge: 0.7, gloss: 1.15, rough: 0.06, env: 3.4 });
  // Inside it, a frosted frame holds the card: a rounded window a little larger than the card.
  const fw = CW - 0.1, fh = CARD.w * CARD_S + 0.16, iw = CARD.h * CARD_S + 0.05, ih = CARD.w * CARD_S + 0.05;
  const ring = (w, h, r, P) => {
    const p = new P(), x = -w / 2, y = -h / 2;
    p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    p.lineTo(x + w, y + h - r); p.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    p.lineTo(x + r, y + h); p.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    p.lineTo(x, y + r); p.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    return p;
  };
  const frameShape = ring(fw, fh, 0.05, THREE.Shape);
  frameShape.holes.push(ring(iw, ih, CARD.radius * CARD_S + 0.02, THREE.Path));
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.03, bevelEnabled: false, curveSegments: 8 });
  frameGeo.translate(0, CARD_Y, -0.015);
  const frost = plasticMat({ base: 0.1, edge: 0.3, gloss: 0.55, rough: 0.5, env: 1.4 });
  const sheets = Array.from({ length: SHEETS }, () => {
    const [lc, lg] = canvas2d(COLS * CELL_W, (MAX / COLS) * CELL_H);
    const map = new THREE.CanvasTexture(lc);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.85, metalness: 0 });
    return { lg, map, mat, sig: '', used: 0 };
  });
  const list = [];
  for (let k = 0; k < MAX; k++) {
    const g = new THREE.Group();
    const card = new THREE.Mesh(S.hero.geometry, S.cardMats);
    card.rotation.z = Math.PI / 2;
    card.scale.setScalar(CARD_S);
    card.position.y = CARD_Y;
    const lgeo = new THREE.PlaneGeometry(CW - 0.16, LABEL_H);
    const col = k % COLS, row = (k / COLS) | 0, rows = MAX / COLS;
    const u0 = col / COLS, u1 = (col + 1) / COLS, t1 = 1 - row / rows, t0 = 1 - (row + 1) / rows;
    lgeo.attributes.uv.array.set([u0, t1, u1, t1, u0, t0, u1, t0]);
    const label = new THREE.Mesh(lgeo, sheets[0].mat);
    label.position.set(0, LABEL_Y, 0.004);
    const shellMesh = new THREE.Mesh(slab, shell);
    shellMesh.renderOrder = 2;
    const frame = new THREE.Mesh(frameGeo, frost);
    frame.renderOrder = 1;
    g.add(card, label, frame, shellMesh);
    g.userData.label = label;
    g.visible = false;
    rig.add(g);
    list.push(g);
  }
  S.casesKit = { rig, list, sheets, uses: 0 };
  return S.casesKit;
}

/** The sheet these labels are printed on: one that already says them, or the one used least lately, reprinted. */
function sheetFor(K, items, year) {
  const sig = JSON.stringify([items, year]);
  let sh = K.sheets.find((x) => x.sig === sig);
  if (!sh) {
    sh = K.sheets.reduce((a, b) => (b.used < a.used ? b : a));
    sh.sig = sig;
    printLabels(sh, items, year);
  }
  sh.used = ++K.uses;
  return sh;
}

/** A mark (marks.js: strokes on a 12-unit square) drawn `size` pixels square with its top left at x, y. */
function drawMark(g, mark, x, y, size) {
  g.save();
  g.translate(x, y);
  g.scale(size / 12, size / 12);
  g.lineWidth = 1.05; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [d, solid] of mark) { const path = new Path2D(d); if (solid) g.fill(path); else g.stroke(path); }
  g.restore();
}

/**
 * Print the labels: what it is over the figure on the left, the grade on the right (a rank: "Top 4%" → TOP 4%,
 * under whose name; with no rank, the item's mark). `tag` is the line at the top, if not "NN / KICKER".
 */
function printLabels(K, items, year) {
  const g = K.lg;
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  const spaced = (text, x, y, gap) => { for (const ch of text) { g.fillText(ch, x, y); x += g.measureText(ch).width + gap; } };
  items.slice(0, MAX).forEach((it, k) => {
    const x = (k % COLS) * CELL_W, y = ((k / COLS) | 0) * CELL_H;
    g.fillStyle = '#0c0c0e'; g.fillRect(x, y, CELL_W, CELL_H);
    g.fillStyle = '#d3d8e0'; g.fillRect(x, y + CELL_H - 4, CELL_W, 4);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = `500 20px ${FONT.mono}`;
    g.fillStyle = '#d3d8e0';
    spaced((it.tag ?? `${String(k + 1).padStart(2, '0')} / ${it.kicker}`).toUpperCase(), x + 26, y + 46, 3);
    // The grade: "Top 4% in e-commerce" → 4%, and under whose name.
    const m = it.rank ? /^Top (\S+)\s+(.*)$/.exec(it.rank) : null;
    let room = CELL_W - 52;
    g.textAlign = 'right';
    if (m) {
      g.font = `italic 400 76px ${FONT.display}`;
      g.fillStyle = '#d3d8e0';
      g.fillText(m[1], x + CELL_W - 26, y + 128);
      const w = g.measureText(m[1]).width;
      g.font = `500 14px ${FONT.mono}`;
      g.fillText('TOP', x + CELL_W - 26 - w - 10, y + 128);
      g.fillStyle = 'rgba(245,239,226,.55)';
      g.fillText(m[2].toUpperCase(), x + CELL_W - 26, y + 46);
      room -= w + 70;
    } else {
      g.font = `500 14px ${FONT.mono}`;
      g.fillStyle = 'rgba(245,239,226,.4)';
      g.fillText(`SLASHED ${year}`, x + CELL_W - 26, y + 46);
      if (it.mark) {
        // Its pictogram where a grade would stand, in the label's silver, sitting on the figure's line.
        g.fillStyle = g.strokeStyle = '#d3d8e0';
        drawMark(g, it.mark, x + CELL_W - 26 - 54, y + 128 - 52, 54);
        room -= 54 + 24;
      }
    }
    g.textAlign = 'left';
    let size = 66;
    g.font = `400 ${size}px ${FONT.display}`;
    const wide = g.measureText(it.big).width;
    if (wide > room) { size *= room / wide; g.font = `400 ${size.toFixed(1)}px ${FONT.display}`; }
    g.fillStyle = '#f5efe2';
    g.fillText(it.big, x + 26, y + 128);
  });
  K.map.needsUpdate = true;
}

/** Which case is under the pointer, or -1. */
function pick(S) {
  const st = S.state, K = S.casesKit;
  if (!S.ptr.on) return -1;
  let best = -1, bt = Infinity;
  for (let k = 0; k < st.n; k++) {
    const g = K.list[k];
    if (!g.visible) continue;
    g.updateWorldMatrix(true, false);
    m1.copy(g.matrixWorld).invert();
    v1.copy(S.ray.origin).applyMatrix4(m1);
    v2.copy(S.ray.direction).transformDirection(m1);
    if (Math.abs(v2.z) < 1e-5) continue;
    const t = -v1.z / v2.z;
    if (t <= 0 || t >= bt) continue;
    if (Math.abs(v1.x + v2.x * t) <= CW / 2 && Math.abs(v1.y + v2.y * t) <= CH / 2) { bt = t; best = k; }
  }
  return best;
}

/** How many cases one full screen-width of drag is worth. */
const perNdc = (S) => (S.camDist * Math.tan((S.camera.fov * Math.PI) / 360) * S.aspect) / (R * Math.sin(DTH));

const frame = { at: [0, Y0, 0], az: 0, el: 2, box: [2.0, 4.0], shift: [0, 0.25] };

export const cases = {
  lens: { range: 2.0, near: 2.4, bloom: 0.55, streak: 0.45, fog: 0.02, haze: 0.9, par: 2.2 },
  /**
   * @param p.items  [{ kicker, big, rank?, mark?, tag? }]
   * @param p.at     the case in the middle to begin with
   * @param p.frame  a framing of its own (the overview's shelves): the words are not over the stage there
   * @param p.back   as it was left: no turning into place, no rising
   * @param p.loop   a long shelf goes round (the overview's chapters)
   */
  setup(S, p) {
    const st = S.state, K = build(S);
    const items = (p.items || []).slice(0, MAX);
    const sh = sheetFor(K, items, p.year || '');
    for (const g of K.list) g.userData.label.material = sh.mat;
    st.n = items.length;
    st.loop = !!p.loop && st.n >= LOOP_MIN;
    st.target = clamp(p.at ?? 0, 0, Math.max(0, st.n - 1));
    st.skip = p.back ? 10 : 0;                     // added to the shot's clock: arrived long ago
    st.pos = p.back ? st.target : st.target - 3.2;  // the arc turns into place
    st.centre = -1; st.drag = false; st.moved = 0; st.open = null; st.openT = 0;
    K.list.forEach((g, k) => { g.visible = k < st.n; });
    K.rig.visible = true;
    S.light({ from: [-2.5, 12, 8], at: [0, Y0, 0], angle: 24, power: 330, haze: 0.9, rim: 1.6, rimFrom: [6, 3, -8], fill: 0.18 });
    // The cases stand in the room the words leave (the year over them, the chapter's name and the buttons under
    // them), on every screen: a small phone has as little of it as a laptop. And they keep to it as the words under
    // them change from case to case (scene.js banded). The case in the middle comes forward and stands a little
    // taller than the rest (update): the stretch is its height, not theirs.
    if (p.frame) {
      const f = { ...frame, ...p.frame };
      if (p.back) S.shoot(f, f, 0.01);
      else S.shoot({ ...f, box: [f.box[0] * 1.18, f.box[1] * 1.18] }, f, 2.8, ease.out);
      return;
    }
    const lo = Y0 - CH / 2 - 0.13, hi = Y0 + CH / 2 + 0.16;
    S.shoot({ ...frame, box: [2.3, 4.6], band: [lo, hi, 0.03, 1.15] }, { ...frame, band: [lo, hi, 0.03] }, 3.4, ease.out);
  },

  update(S, dt, el0) {
    const st = S.state, K = S.casesKit, t = S.time, el = el0 + (st.skip || 0);
    if (!st.drag) st.pos = lerp(st.pos, st.target, damp(el < 2.4 ? 3.0 : 8, dt));
    // A case that has been opened comes forward out of the arc, toward the lens, and the others give it room, each
    // sliding further along the circle it stands on (in its own order, so none crosses another; the opened one leaves
    // the circle forwards, away from all of them). The light goes down on that move and the chapter comes up.
    if (st.open != null) st.openT += dt;
    const o = st.open != null ? ease.out(clamp(st.openT / 1.1)) : 0;
    const c = middle(st);
    // While the arc is still turning into place the words stay on the case it is heading for.
    if (c !== st.centre && (el > 2.2 || st.drag)) { st.centre = c; S.emit('focus', { centre: c }); }
    const hover = S.ptr.on && !S.ptr.touch && st.open == null;
    st.hx = lerp(st.hx || 0, hover ? -S.ptr.y * 0.1 : 0, damp(6, dt));
    st.hy = lerp(st.hy || 0, hover ? S.ptr.x * 0.18 : 0, damp(6, dt));
    for (let k = 0; k < st.n; k++) {
      const g = K.list[k];
      const opened = k === st.open, d = off(st, k, st.pos), th = d * DTH * (opened ? 1 : 1 + 0.7 * o);
      g.visible = Math.abs(th) < 1.5;
      if (!g.visible) continue;
      const near = ease.inOut(clamp(1 - Math.abs(d)));            // 1 for the case in the middle
      const rise = ease.out(span(el, 0.1 + Math.min(6, Math.abs(off(st, k, st.target))) * 0.08, 1.2));
      const r = R + 0.26 * near + (opened ? 1.15 * o : 0);
      const sink = opened ? 0 : 0.3 * o;
      g.position.set(Math.sin(th) * r, Y0 - (1 - rise) * 0.45 - sink + Math.sin(t * 0.7 + k * 1.3) * 0.018 * (1 - o), Math.cos(th) * r - R);
      g.rotation.set((-0.03 + st.hx * near) * (opened ? 1 - o : 1), th + (Math.sin(t * 0.4 + k) * 0.03 + st.hy) * near * (opened ? 1 - o : 1), 0);
      g.scale.setScalar(lerp(0.9, 1, rise) * (1 + 0.04 * near) * (opened ? 1 : 1 - 0.08 * o));
    }
  },

  down(S) { const st = S.state; if (st.open != null) return; st.drag = true; st.moved = 0; },
  drag(S, dx) {
    const st = S.state;
    if (!st.drag || st.open != null) return;
    st.moved += Math.abs(dx);
    // Past either end the arc resists.
    const over = st.loop ? 0 : st.pos < 0 ? -st.pos : st.pos > st.n - 1 ? st.pos - (st.n - 1) : 0;
    st.pos -= (dx * perNdc(S)) / (1 + over * 4);
  },
  up(S) {
    const st = S.state;
    if (!st.drag) return;
    st.drag = false;
    if (st.open != null) return;                    // the finger that opened a case lifts: it is not a throw
    // A flick carries on to the next case or two; otherwise it settles on the nearest.
    // (Four at most: a flick is a hurry, not a spin; on a loop nothing else would stop it.)
    const throwTo = st.moved > 0.02 ? st.pos + clamp(-S.ptr.vx * perNdc(S) * 0.16, -4, 4) : st.pos;
    st.target = st.loop ? Math.round(throwTo) : clamp(Math.round(throwTo), 0, st.n - 1);
  },
  tap(S) {
    const st = S.state, k = pick(S);
    if (k < 0) return false;
    if (st.open != null) return true;
    if (k === middle(st) && Math.abs(off(st, k, st.pos)) < 0.3) openCase(S, k);
    else st.target = standFor(st, k);
    return true;
  },
  exit(S) { if (S.casesKit) S.casesKit.rig.visible = false; },
};

/** Open case `k`: it comes out of the arc toward the lens, and whoever is listening hears which. */
export function openCase(S, k) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open != null || k < 0 || k >= st.n) return;
  st.open = k; st.openT = 0; st.target = standFor(st, k); st.drag = false;
  S.emit('focus', { open: k });
}

/** Bring case `k` to the middle (the nearest way round, on a loop). */
export function caseTo(S, k) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open != null || !(st.n > 0)) return;
  st.target = standFor(st, k);
}

/** Move the arc `d` cases along: on a loop for ever, otherwise to either end. */
export function caseStep(S, d) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open != null || !(st.n > 0)) return;
  st.target = st.loop ? Math.round(st.target) + d : clamp(Math.round(st.target) + d, 0, st.n - 1);
}

/** The case in the middle now, and whether the shelf goes round. */
export function caseAt(S) {
  const st = S.state;
  return S.shotName === 'cases' && st.n > 0 ? { k: middle(st), loop: !!st.loop, n: st.n } : null;
}

// The card's own size, for anyone laying type out against a case.
export const CASE = { w: CW, h: CH, card: CARD.h * CARD_S };
