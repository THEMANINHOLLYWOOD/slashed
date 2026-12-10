// The reel's last screen: every chapter is a card sealed in a clear hard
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
// The overview's shelves go round for ever, turning by themselves (hubring.js: `caseDrift`), and the types' shelf
// holds each type's own collector card (typecards.js) instead of the plain card. Opened there, a case comes
// forward and stays (`hold`): it leans with the hand, or sways by itself so its foil plays, turns over to show the
// back of its card, and goes back into the arc when it is closed.
//
// Clearance: the cases are tangent to a circle, and the distance between
// neighbours along it is 14% more than a case is wide, so they cannot touch.
// The arrangement only ever turns as a whole (and each case moves along its own
// radius), so nothing passes through anything else on the way in or while it
// is being dragged.

import * as THREE from 'three';
import { CARD, lerp, clamp, damp, ease, span, smooth, canvas2d } from './kit.js';
import { plasticMat, slabGeometry } from './plastic.js';
import { FONT } from './util.js';
import { typeCardMats } from './typecards.js';

const CW = 1.2, CH = 2.08, CD = 0.085;          // the case
const CARD_S = 0.94, CARD_Y = -0.225;            // the card inside it, on end
const LABEL_H = 0.3, LABEL_Y = 0.83;
const R = 4.2;                                   // the arc
const DTH = 2 * Math.atan((CW * 1.14) / (2 * R)); // the angle between neighbours
const Y0 = 1.25;
const MAX = 16, COLS = 4, CELL_W = 512, CELL_H = 160;
// Label sheets kept printed at once: the reel's index and the overview's three shelves (chapters, parties, types).
// One that is needed again is reprinted into the sheet used least lately; none is ever thrown away (a material let go
// can take its program with it, and the next one would be compiled in front of someone).
const SHEETS = 4;

// A long shelf (`loop`) goes round: the case after the last is the first again. There are never more cases on it
// than half the circle holds (16 at most, the circle holds 19), so the one going round from one end to the other
// does it out of sight, behind, where nothing is drawn (update: past BACK it is hidden, and it shrinks to nothing on
// the way there). A shelf asked to go round with fewer than this many on it is dealt twice over (or more), so that is
// true of it too: the six types are twelve cases, each type twice, and which one a case is is its place on the shelf
// modulo the six (`st.base`).
const LOOP_MIN = 9;
const OPEN = 1.1;      // seconds a case takes to come out of the arc (and, held, to go back)
// Going round the back of the arc a case is not put out like a light: over its last stretch (GONE, in radians) it
// shrinks away to nothing, and coming round it grows out of nothing. On a wide box the end of the arc is on screen,
// and a case switched off there was a slab of lit edges blinking out. On a loop of few cases the end comes sooner:
// a case is gone before it is the one going round to the other end.
const BACK = 1.5, GONE = 0.24;
// The plastic of the cases, and of one held out in the hand (gloss down, so the lamp does not mirror in it).
const GLOSSY = { base: 0.075, edge: 0.7, gloss: 1.15, rough: 0.06, env: 3.4 };
const HELD = { base: 0.075, edge: 0.55, gloss: 0.42, rough: 0.14, env: 2.4 };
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
  const shell = plasticMat(GLOSSY);
  // The same plastic for a case held out and leaning in the hand, its gloss going down as it comes out (update): leaned
  // toward the lamp, the full gloss would mirror it in one white patch over the card. (Same program: nothing new is
  // compiled for it.)
  const held = plasticMat(GLOSSY);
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
    g.userData.card = card;
    g.userData.shell = shellMesh;
    g.userData.frame = frame;
    g.visible = false;
    rig.add(g);
    list.push(g);
  }
  S.casesKit = { rig, list, sheets, uses: 0, shell, held };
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
 * under whose name; a party's place: PLACED 4th, out of how many; with neither, the item's mark). `tag` is the line
 * at the top, if not "NN / KICKER".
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
    // The grade: "Top 4% in e-commerce" → 4%, and under whose name (or an item's own: a party's place).
    const m = it.rank ? /^Top (\S+)\s+(.*)$/.exec(it.rank) : null;
    const gr = it.grade || (m ? { v: m[1], pre: 'Top', over: m[2] } : null);
    let room = CELL_W - 52;
    g.textAlign = 'right';
    if (gr) {
      g.font = `italic 400 76px ${FONT.display}`;
      g.fillStyle = '#d3d8e0';
      g.fillText(gr.v, x + CELL_W - 26, y + 128);
      const w = g.measureText(gr.v).width;
      g.font = `500 14px ${FONT.mono}`;
      const pre = gr.pre.toUpperCase();
      g.fillText(pre, x + CELL_W - 26 - w - 10, y + 128);
      g.fillStyle = 'rgba(245,239,226,.55)';
      g.fillText(gr.over.toUpperCase(), x + CELL_W - 26, y + 46);
      room -= w + 34 + g.measureText(pre).width;
    } else {
      g.font = `500 14px ${FONT.mono}`;
      g.fillStyle = 'rgba(245,239,226,.4)';
      g.fillText(`WRAPPED ${year}`, x + CELL_W - 26, y + 46);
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
    m1.copy(g.matrixWorld).premultiply(S.worldInv).invert();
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
   * @param p.items  [{ kicker, big, rank?, grade? { v, pre, over }, mark?, tag?, holo? }]
   * @param p.at     the case in the middle to begin with
   * @param p.frame  a framing of its own (the overview's shelves): the words are not over the stage there
   * @param p.back   as it was left: no turning into place, no rising
   * @param p.loop   the shelf goes round (the overview's): dealt twice over if it is short
   * @param p.pos    where the arc stood, to the fraction (coming back to a shelf that was turning)
   * @param p.hold   an opened case stays out, in the hand (the overview's types), until it is closed
   */
  setup(S, p) {
    const st = S.state, K = build(S);
    let items = (p.items || []).slice(0, MAX);
    st.base = Math.max(1, items.length);
    if (p.loop && items.length > 1 && items.length < LOOP_MIN) {
      const one = items;
      items = Array.from({ length: Math.min(MAX, one.length * Math.ceil(LOOP_MIN / one.length)) }, (_, i) => one[i % one.length]);
    }
    const sh = sheetFor(K, items, p.year || '');
    for (const g of K.list) g.userData.label.material = sh.mat;
    st.n = items.length;
    st.loop = !!p.loop && st.n >= LOOP_MIN;
    st.hold = !!p.hold;
    st.target = p.pos != null && p.back ? p.pos : clamp(p.at ?? 0, 0, Math.max(0, st.base - 1));
    st.skip = p.back ? 10 : 0;                     // added to the shot's clock: arrived long ago
    st.pos = p.back ? st.target : st.target - 3.2;  // the arc turns into place
    st.centre = -1; st.drag = false; st.moved = 0; st.open = null; st.was = null; st.openT = 0; st.closing = false;
    st.flip = 0; st.flipV = 0; st.flipTo = 0; st.ix = 0; st.iy = 0; st.dir = 1;
    K.list.forEach((g, k) => {
      g.visible = k < st.n;
      const it = items[k];
      g.userData.card.material = (it && it.holo && typeCardMats(S, it.holo)) || S.cardMats;
    });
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
    // In Spatial a drag looks round the room instead of turning the arc, so the arc turns by itself, one case every
    // few seconds (and the words in the room follow the case in the middle: scene.js caseCaption).
    if (S.spatial && st.loop && st.open == null && !st.hold && !st.drag) {
      st.auto = (st.auto || 0) + dt;
      if (el > 5.2 && st.auto > 5.2) { st.auto = 0; st.target = Math.round(st.target) + 1; }
    }
    // Slow while it turns into place, brisk after (the one handing over to the other, so a hand that sent it on its way
    // during the arrival does not feel it change step).
    if (!st.drag) st.pos = lerp(st.pos, st.target, damp(lerp(3.0, 8, smooth(1.8, 2.6, el)), dt));
    // A case that has been opened comes forward out of the arc, toward the lens, and the others give it room, each
    // sliding further along the circle it stands on (in its own order, so none crosses another; the opened one leaves
    // the circle forwards, away from all of them). The light goes down on that move and the chapter comes up. Held
    // (the overview's types), it comes out less far, stays, and goes back the way it came when it is closed.
    if (st.open != null) {
      st.openT += st.closing ? -dt : dt;
      if (st.closing && st.openT <= 0) { st.open = null; st.openT = 0; st.closing = false; }
    }
    const o = st.open != null ? (st.hold ? ease.inOut : ease.out)(clamp(st.openT / OPEN)) : 0;
    // Turned over and back on a spring with a little give, so it lands rather than stops.
    st.flipV += (st.flipTo - st.flip) * 46 * dt; st.flipV *= Math.exp(-8.5 * dt); st.flip += st.flipV * dt;
    if (st.open == null && Math.abs(st.flip) < 1e-3 && Math.abs(st.flipV) < 1e-3) st.flip = st.flipV = 0;
    const c = middle(st);
    // While the arc is still turning into place the words stay on the case it is heading for.
    if (c !== st.centre && (el > 2.2 || st.drag)) { st.centre = c; S.emit('focus', { centre: c % st.base }); }
    const hover = S.ptr.on && !S.ptr.touch && st.open == null;
    st.hx = lerp(st.hx || 0, hover ? -S.ptr.y * 0.1 : 0, damp(6, dt));
    st.hy = lerp(st.hy || 0, hover ? S.ptr.x * 0.18 : 0, damp(6, dt));
    // Held out, it leans with the hand (or, left alone, sways by itself so its foil plays) and turns over on a tap.
    if (st.hold && st.open != null) {
      const hand = S.ptr.on && (!S.ptr.touch || S.ptr.down);
      st.ix = lerp(st.ix, hand ? -S.ptr.y * 0.34 : Math.sin(t * 0.55) * 0.11 + Math.sin(t * 1.3) * 0.03, damp(hand ? 7 : 2.5, dt));
      st.iy = lerp(st.iy, hand ? S.ptr.x * 0.52 : Math.sin(t * 0.37) * 0.32, damp(hand ? 7 : 2.5, dt));
    }
    // Held out, its plastic loses its gloss as it comes forward and gets it back going home: blended, never swapped.
    if (st.hold && st.open != null) {
      const H = K.held, u = H.userData.u;
      u.uBase.value = lerp(GLOSSY.base, HELD.base, o);
      u.uEdge.value = lerp(GLOSSY.edge, HELD.edge, o);
      u.uGloss.value = lerp(GLOSSY.gloss, HELD.gloss, o);
      H.roughness = lerp(GLOSSY.rough, HELD.rough, o);
      H.envMapIntensity = lerp(GLOSSY.env, HELD.env, o);
    }
    const back = st.loop ? Math.min(BACK, (st.n / 2 - 0.1) * DTH) : BACK;
    for (let k = 0; k < st.n; k++) {
      const g = K.list[k];
      const opened = k === st.open, d = off(st, k, st.pos), th = d * DTH * (opened ? 1 : 1 + 0.7 * o);
      g.visible = Math.abs(th) < back;
      if (!g.visible) continue;
      // (While one is out the rest spread along the arc in a second, so the stretch is longer then: the ones pushed
      // round the back go over the whole of that move, not in a blink.)
      const away = ease.inOut(clamp((back - Math.abs(th)) / (GONE + 0.4 * o)));
      // The last case held out keeps whatever turn it still has as it settles back into the arc.
      const turn = k === st.was ? st.flip * Math.PI : 0;
      const near = ease.inOut(clamp(1 - Math.abs(d)));            // 1 for the case in the middle
      const rise = ease.out(span(el, 0.1 + Math.min(6, Math.abs(off(st, k, st.target))) * 0.08, 1.2));
      const r = R + 0.26 * near + (opened ? (st.hold ? 0.16 : 1.15) * o : 0);   // held: the box is only so tall
      const sink = opened ? 0 : 0.3 * o;
      g.position.set(Math.sin(th) * r, Y0 - (1 - rise) * 0.45 - sink + Math.sin(t * 0.7 + k * 1.3) * 0.018 * (1 - o), Math.cos(th) * r - R);
      g.userData.shell.material = opened && st.hold ? K.held : K.shell;
      // (In Spatial, with no cinematic pass to light the plastic from within, the tinted shell and its frosted frame
      // were dark slabs standing behind each card: there the card stands bare under its label.)
      g.userData.shell.visible = g.userData.frame.visible = !S.spatial;
      if (opened && st.hold) {
        g.rotation.set(-0.03 * (1 - o) + st.hx * near * (1 - o) + st.ix * o, th + (Math.sin(t * 0.4 + k) * 0.03 + st.hy) * near * (1 - o) + st.iy * o + turn, 0);
      } else {
        g.rotation.set((-0.03 + st.hx * near) * (opened ? 1 - o : 1), th + (Math.sin(t * 0.4 + k) * 0.03 + st.hy) * near * (opened ? 1 - o : 1) + turn, 0);
      }
      g.scale.setScalar(lerp(0.9, 1, rise) * (1 + 0.04 * near) * (opened ? 1 : 1 - 0.08 * o) * away);
    }
  },

  down(S) {
    const st = S.state;
    if (st.open != null) return;
    st.drag = true; st.moved = 0; st.swept = 0;
    // Caught while it is still turning into place (or a long way from where it was going), a swipe adds to where it
    // was going instead of starting from wherever it happens to be: else the first swipe on a shelf that has just
    // arrived was spent finishing the arrival, and it ended on the card it began on.
    st.from = Number.isFinite(st.target) && Math.abs(st.target - st.pos) > 0.6 ? st.target : null;
  },
  drag(S, dx) {
    const st = S.state;
    if (!st.drag || st.open != null) return;
    st.moved += Math.abs(dx);
    // Past either end the arc resists.
    const over = st.loop ? 0 : st.pos < 0 ? -st.pos : st.pos > st.n - 1 ? st.pos - (st.n - 1) : 0;
    const d = (dx * perNdc(S)) / (1 + over * 4);
    st.pos -= d; st.swept = (st.swept || 0) + d;
  },
  up(S) {
    const st = S.state;
    if (!st.drag) return;
    st.drag = false;
    if (st.open != null) return;                    // the finger that opened a case lifts: it is not a throw
    // A flick carries on to the next case or two; otherwise it settles on the nearest.
    // (Four at most: a flick is a hurry, not a spin; on a loop nothing else would stop it.)
    const base = st.moved > 0.02 && st.from != null ? st.from - st.swept : st.pos;
    const throwTo = st.moved > 0.02 ? base + clamp(-S.ptr.vx * perNdc(S) * 0.16, -4, 4) : st.pos;
    st.target = st.loop ? Math.round(throwTo) : clamp(Math.round(throwTo), 0, st.n - 1);
  },
  tap(S) {
    const st = S.state, k = pick(S);
    if (st.open != null) {
      // Held out: a tap on it turns it over, a tap on any other case puts it back.
      if (!st.hold || st.closing) return k >= 0;
      if (k === st.open) flipCase(S); else if (k >= 0) closeCase(S);
      return k >= 0;
    }
    if (k < 0) return false;
    if (k === middle(st)) openCase(S, k);
    else st.target = standFor(st, k);
    return true;
  },
  exit(S) { if (S.casesKit) S.casesKit.rig.visible = false; },
};

/** Open case `k` (its place on the shelf): it comes out of the arc toward the lens, and whoever is listening hears which. */
export function openCase(S, k) {
  const st = S.state;
  if (S.shotName !== 'cases' || k < 0 || k >= st.n) return;
  if (st.open != null) {
    if (st.closing && st.open === k) { st.closing = false; S.emit('focus', { open: k % st.base }); }   // asked back while going
    return;
  }
  st.open = k; st.was = k; st.openT = 0; st.closing = false; st.flipTo = 0; st.target = standFor(st, k); st.drag = false;
  st.ix = st.hx || 0; st.iy = st.hy || 0;
  S.emit('focus', { open: k % st.base });
}

/** A case held out goes back into the arc (turning face up again on the way). */
export function closeCase(S) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open == null || st.closing) return;
  st.closing = true;
  st.openT = Math.min(st.openT, OPEN);
  st.flipTo = 0;
  S.emit('focus', { closed: st.open % st.base });
}

/** A case held out turns over, or back. */
export function flipCase(S) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open == null || st.closing || !st.hold) return;
  st.flipTo = st.flipTo ? 0 : 1;
  S.emit('focus', { flip: st.flipTo });
}

/** Bring case `k` (which of the items: on a shelf dealt twice over, the nearer of its places) to the middle. */
export function caseTo(S, k) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open != null || !(st.n > 0)) return;
  let best = null;
  for (let c = ((k % st.base) + st.base) % st.base; c < st.n; c += st.base) {
    const to = standFor(st, c);
    if (best === null || Math.abs(to - st.pos) < Math.abs(best - st.pos)) best = to;
  }
  if (best !== null) st.target = best;
}

/**
 * Left alone, a shelf that goes round keeps turning: never still, but slowest as each case passes the middle, so
 * each is there long enough to be read. `speed` is cases a second at the quickest. Returns whether it turned.
 */
export function caseDrift(S, dt, speed) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open != null || st.drag || !(st.n > 1)) return false;
  if (Math.abs(st.target - st.pos) > 0.45) return false;       // still on its way where a hand sent it
  if (!st.loop) {
    const to = st.target + st.dir * 0.5;
    if (to < 0 || to > st.n - 1) st.dir = -st.dir;
  }
  const f = st.target - Math.floor(st.target);
  st.target += speed * (0.2 + 0.8 * (1 - Math.cos(f * Math.PI * 2)) / 2) * dt * st.dir;
  if (!st.loop) st.target = clamp(st.target, 0, st.n - 1);
  return true;
}

/** Move the arc `d` cases along: on a loop for ever, otherwise to either end. */
export function caseStep(S, d) {
  const st = S.state;
  if (S.shotName !== 'cases' || st.open != null || !(st.n > 0)) return;
  st.target = st.loop ? Math.round(st.target) + d : clamp(Math.round(st.target) + d, 0, st.n - 1);
}

/**
 * The case in the middle now: which of the items it is (`k`), its place on the shelf (`i`), where the arc stands to
 * the fraction (`pos`), whether the shelf goes round, how many items, and which is held out (or null).
 */
export function caseAt(S) {
  const st = S.state;
  if (S.shotName !== 'cases' || !(st.n > 0)) return null;
  const i = middle(st);
  return { k: i % st.base, i, pos: st.pos, loop: !!st.loop, n: st.base, open: st.open == null || st.closing ? null : st.open % st.base };
}

// The card's own size, for anyone laying type out against a case.
export const CASE = { w: CW, h: CH, card: CARD.h * CARD_S };
