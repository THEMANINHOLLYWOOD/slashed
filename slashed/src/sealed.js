// How you stack up. One clear pouch, sealed at both ends, with a single gold
// object vacuum-packed inside it: the thing that stands for this business's
// vertical (a shopping bag, a megaphone…). Then the pouch lets its breath out,
// turns once, and what is inside has become the next thing they did — a card
// for cards issued, a bolt for agent calls, a pin for countries — and the film
// is drawn tight over the new shape.
//
// The film is a height field over a grid: wherever the object is, the film
// sits a hair above its top face; everywhere else the two sheets lie together.
// Between objects the field swells into a pillow that clears both of them, so
// the film never passes through what it is wrapping.

import * as THREE from 'three';
import { TAU, lerp, clamp, smooth, damp, ease, span, canvas2d } from './kit.js';
import { plasticMat, crinkleNormal } from './plastic.js';

const PW = 1.3, PH = 1.82;                 // the pouch
const NU = 46, NV = 64, CRIMP = 0.085;
const HALF = 0.085, BEVEL = 0.03;          // the object: half its thickness, and its rounded edge
const AT = [0, 1.3, 0];
const SCALE = 1.7;
const FIRST = 3.0, STEP = 2.9, SWAP = 1.7; // when the first change comes (the setup sentence has gone by then), and how often (story.js SEALED keeps the same two)

const eu = new THREE.Euler();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m1 = new THREE.Matrix4();

// ---- the objects, drawn flat. Units are arbitrary: each is fitted to the pouch.
const poly = (pts, S = THREE.Shape) => { const s = new S(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const disc = (cx, cy, r, S = THREE.Shape) => { const s = new S(); s.absarc(cx, cy, r, 0, TAU, false); return s; };
const rrect = (x, y, w, h, r, S = THREE.Shape) => {
  const s = new S();
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

const SHAPES = {
  // e-commerce: a shopping bag
  bag() {
    const body = poly([[-0.34, 0.2], [0.34, 0.2], [0.4, -0.46], [-0.4, -0.46]]);
    const handle = new THREE.Shape();
    handle.moveTo(0.21, 0.19); handle.absarc(0, 0.19, 0.21, 0, Math.PI, false);
    handle.lineTo(-0.13, 0.19); handle.absarc(0, 0.19, 0.13, Math.PI, 0, true);
    handle.closePath();
    return [body, handle];
  },
  // marketing: a megaphone
  megaphone: () => [poly([[-0.44, -0.1], [-0.44, 0.1], [0.2, 0.34], [0.2, -0.34]]), rrect(0.2, -0.42, 0.1, 0.84, 0.04), rrect(-0.3, -0.42, 0.15, 0.3, 0.04)],
  // software: </>
  brackets: () => [
    poly([[-0.2, 0.3], [-0.48, 0], [-0.2, -0.3], [-0.1, -0.21], [-0.3, 0], [-0.1, 0.21]]),
    poly([[0.2, 0.3], [0.1, 0.21], [0.3, 0], [0.1, -0.21], [0.2, -0.3], [0.48, 0]]),
    poly([[0.03, 0.38], [0.12, 0.38], [-0.03, -0.38], [-0.12, -0.38]]),
  ],
  // travel, logistics: a paper plane
  plane: () => [poly([[0.48, 0.42], [-0.48, 0.05], [-0.15, -0.1], [-0.05, -0.44], [0.09, -0.17]])],
  // everything else: the slash
  slash: () => [poly([[0.06, 0.5], [0.32, 0.5], [-0.06, -0.5], [-0.32, -0.5]])],
  // cards issued: a card on end, its chip a window
  card() {
    const s = rrect(-0.3, -0.47, 0.6, 0.94, 0.05);
    s.holes.push(rrect(-0.1, 0.12, 0.2, 0.15, 0.03, THREE.Path));
    return [s];
  },
  // agent calls: a bolt
  bolt: () => [poly([[0.1, 0.5], [-0.3, -0.07], [-0.03, -0.07], [-0.13, -0.5], [0.3, 0.1], [0.03, 0.1]])],
  // countries: a map pin
  pin() {
    const s = new THREE.Shape();
    s.moveTo(0, -0.5);
    s.quadraticCurveTo(-0.3, -0.12, -0.32, 0.16);
    s.absarc(0, 0.16, 0.32, Math.PI, 0, true);
    s.quadraticCurveTo(0.3, -0.12, 0, -0.5);
    s.holes.push(disc(0, 0.16, 0.13, THREE.Path));
    return [s];
  },
  // the streak: a flame
  flame() {
    const s = new THREE.Shape();
    s.moveTo(0.05, 0.5);
    s.bezierCurveTo(0.1, 0.28, 0.36, 0.1, 0.36, -0.16);
    s.bezierCurveTo(0.36, -0.36, 0.2, -0.5, 0, -0.5);
    s.bezierCurveTo(-0.2, -0.5, -0.36, -0.36, -0.36, -0.16);
    s.bezierCurveTo(-0.36, 0.02, -0.24, 0.1, -0.18, 0.22);
    s.bezierCurveTo(-0.1, 0.16, -0.02, 0.3, 0.05, 0.5);
    const h = new THREE.Path();
    h.moveTo(0, -0.04);
    h.bezierCurveTo(0.03, -0.14, 0.15, -0.2, 0.15, -0.3);
    h.bezierCurveTo(0.15, -0.38, 0.08, -0.43, 0, -0.43);
    h.bezierCurveTo(-0.08, -0.43, -0.15, -0.38, -0.15, -0.3);
    h.bezierCurveTo(-0.15, -0.2, -0.03, -0.14, 0, -0.04);
    s.holes.push(h);
    return [s];
  },
  // money back: a coin with the slash cut through it
  coin() {
    const s = disc(0, 0, 0.44);
    s.holes.push(poly([[0.03, 0.24], [0.14, 0.24], [-0.03, -0.24], [-0.14, -0.24]], THREE.Path));
    return [s];
  },
  // time: a clock face
  clock() {
    const s = disc(0, 0, 0.45);
    s.holes.push(disc(0, 0, 0.34, THREE.Path));
    return [s, rrect(-0.035, -0.035, 0.07, 0.27, 0.03), rrect(-0.035, -0.035, 0.24, 0.07, 0.03)];
  },
};

/** A flat drawing → a solid with rounded edges, and the height field of film drawn over it. */
function makeSymbol(name, mat) {
  const shapes = SHAPES[name]();
  let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
  for (const sh of shapes) for (const p of sh.getPoints(12)) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const s = Math.min(0.78 / (x1 - x0), 0.92 / (y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const depth = 2 * (HALF - BEVEL);
  const g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: (BEVEL * 0.8) / s, bevelSegments: 4, curveSegments: 20, steps: 1 });
  g.translate(-cx, -cy, -depth / 2);
  g.scale(s, s, 1);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.visible = false;

  // Its silhouette, blurred: 1 over the object, falling away just outside it.
  const W = 104, H = 146;
  const [, c] = canvas2d(W, H);
  const X = (x) => (((x - cx) * s) / PW + 0.5) * W, Y = (y) => (0.5 - ((y - cy) * s) / PH) * H;
  c.fillStyle = '#fff';
  for (const sh of shapes) {
    c.beginPath();
    const ring = (pts) => { pts.forEach((p, i) => (i ? c.lineTo(X(p.x), Y(p.y)) : c.moveTo(X(p.x), Y(p.y)))); c.closePath(); };
    ring(sh.getPoints(16));
    sh.holes.forEach((h) => ring(h.getPoints(16)));
    c.fill('evenodd');
  }
  const d = c.getImageData(0, 0, W, H).data;
  let a = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = d[i * 4 + 3] / 255;
  const R = 3;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += a[y * W + clamp(x + k, 0, W - 1)];
      b[y * W + x] = sum / (2 * R + 1);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += b[clamp(y + k, 0, H - 1) * W + x];
      a[y * W + x] = sum / (2 * R + 1);
    }
  }
  const h = new Float32Array((NU + 1) * (NV + 1));
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const fx = (i / NU) * (W - 1), fy = (1 - j / NV) * (H - 1);
    const ix = Math.min(W - 2, fx | 0), iy = Math.min(H - 2, fy | 0), tx = fx - ix, ty = fy - iy;
    h[j * (NU + 1) + i] = lerp(lerp(a[iy * W + ix], a[iy * W + ix + 1], tx), lerp(a[(iy + 1) * W + ix], a[(iy + 1) * W + ix + 1], tx), ty);
  }
  return { mesh, h };
}

function pouchGeometry() {
  const pos = [], uv = [], idx = [];
  const tri = (x) => Math.abs((x % 1) - 0.5) * 2;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const u = i / NU, v = j / NV;
      let y = (v - 0.5) * PH;
      if (j === 0 || j === NV) y += (j === 0 ? -1 : 1) * 0.014 * tri(u * 22);   // the zig-zag edge of a sealed pouch
      pos.push((u - 0.5) * PW, y, 0);
      uv.push(side > 0 ? u * 0.5 : 0.5 + (1 - u) * 0.5, v);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Draw the film over one object (`ha`), another (`hb`), or `m` of the way between; `puff` lets the air in. */
function setFilm(K, ha, hb, m, puff) {
  const pos = K.geo.attributes.position, n1 = NU + 1, per = n1 * (NV + 1);
  for (let j = 0; j <= NV; j++) {
    const v = j / NV, y = (v - 0.5) * PH;
    const body = smooth(0.7, 2.4, Math.min(v, 1 - v) / CRIMP);            // 0 at the seal, 1 where the pouch opens out
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, x = (u - 0.5) * PW, k = j * n1 + i;
      const on = smooth(0.04, 0.5, lerp(ha[k], hb[k], m));
      const loose = 0.005 * (1 - on) * (0.5 + 0.5 * Math.sin(x * 37 + y * 11 + Math.sin(y * 17) * 1.7));
      const tight = (HALF + 0.008) * on + loose;
      const pillow = 0.125 * Math.pow(Math.sin(Math.PI * u), 0.55) * (0.92 + 0.08 * Math.sin(x * 9 + y * 6));
      const z = 0.004 + body * (tight + puff * Math.max(0, pillow - tight));
      pos.setZ(k, z); pos.setZ(per + k, -z);
    }
  }
  pos.needsUpdate = true;
  K.geo.computeVertexNormals();
}

function build(S) {
  if (S.sealed) return S.sealed;
  const geo = pouchGeometry();
  // The sealed ends: ribbed silver, printed on an otherwise clear sheet.
  const [cc, cg] = canvas2d(512, 512);
  const [bc, bg] = canvas2d(512, 512);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, 512, 512);
  for (const y0 of [0, 512 * (1 - CRIMP)]) {
    const gr = cg.createLinearGradient(0, y0, 0, y0 + 512 * CRIMP);
    gr.addColorStop(0, '#c9ccd2'); gr.addColorStop(0.5, '#8d9097'); gr.addColorStop(1, '#bfc2c8');
    cg.fillStyle = gr; cg.fillRect(0, y0, 512, 512 * CRIMP);
    bg.fillStyle = '#c4c4c4';
    for (let x = 0; x < 512; x += 4) bg.fillRect(x, y0, 2, 512 * CRIMP);
  }
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  const ink = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map, alphaTest: 0.5, bumpMap: new THREE.CanvasTexture(bc), bumpScale: 2.2, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.3, side: THREE.DoubleSide,
  }));
  ink.scale.z = 0.97;
  const crinkle = (S.crinkle = S.crinkle || crinkleNormal(512, 7));
  const film = new THREE.Mesh(geo, plasticMat({ normalMap: crinkle, normalScale: 1.7, base: 0.05, edge: 0.42 }));
  film.renderOrder = 2;
  ink.frustumCulled = film.frustumCulled = false;
  const rig = new THREE.Group();
  const inner = new THREE.Group();
  rig.add(inner, ink, film);
  rig.visible = false;
  S.world.add(rig);
  const gold = new THREE.MeshStandardMaterial({ color: 0xd3d8e0, metalness: 1, roughness: 0.3, envMapIntensity: 1.3 });
  S.sealed = { rig, inner, geo, gold, sym: {}, last: '' };
  return S.sealed;
}

function symbol(K, name) {
  if (!K.sym[name]) { K.sym[name] = makeSymbol(SHAPES[name] ? name : 'slash', K.gold); K.inner.add(K.sym[name].mesh); }
  return K.sym[name];
}

/** Is the pointer on the pouch? */
function pick(S) {
  const K = S.sealed;
  if (!K || !S.ptr.on) return false;
  K.rig.updateWorldMatrix(true, false);
  m1.copy(K.rig.matrixWorld).premultiply(S.worldInv).invert();
  v1.copy(S.ray.origin).applyMatrix4(m1);
  v2.copy(S.ray.direction).transformDirection(m1);
  if (Math.abs(v2.z) < 1e-5) return false;
  const t = -v1.z / v2.z;
  return t > 0 && Math.abs(v1.x + v2.x * t) <= PW / 2 + 0.04 && Math.abs(v1.y + v2.y * t) <= PH / 2 + 0.04;
}

const wide = { at: [0, 0.78, 0], az: -5, el: 2, box: [3.0, 6.3], shift: [0, 0] };

export const sealed = {
  lens: { range: 2.4, near: 2.8, bloom: 0.58, streak: 0.5, fog: 0.02, haze: 1.0, par: 3 },
  caption: [0, -1.5, 0.6, 0.8],
  setup(S, p) {
    const st = S.state, K = build(S);
    st.K = K;
    st.list = (p.symbols && p.symbols.length ? p.symbols : ['slash']).map((n) => (SHAPES[n] ? n : 'slash'));
    st.list.forEach((n) => symbol(K, n));                    // build them all now, not mid-turn
    st.k = 0; st.a = st.b = st.list[0];
    st.swapT = -1; st.next = FIRST; st.said = true;
    st.spin = 0; st.kick = 0; st.kv = 0; st.sealedOnce = false;
    for (const n of Object.keys(K.sym)) K.sym[n].mesh.visible = false;
    K.last = '';
    K.rig.visible = true;
    K.rig.position.fromArray(AT);
    S.grab.rx = S.grab.ry = S.grab.vx = S.grab.vy = 0;
    S.light({ from: [-2.6, 13, 6.5], at: AT, angle: 14, power: 540, haze: 1.1, rim: 2.2, rimFrom: [6, 3, -8], fill: 0.16 });
    // On a wide screen the pouch hangs in the room the words leave, clear of the label over the figure.
    const fr = S.above(AT[1] - PH * 0.62, AT[1] + PH * 0.62);
    // On a tall one it hangs where it always has, unless that is in the words (a short phone): then it keeps to
    // the room over them (scene.js banded).
    const band = [AT[1] - PH * SCALE * 0.56, AT[1] + PH * SCALE * 0.56];   // the pouch as it hangs, seal to seal
    const to = fr ? { ...wide, at: [AT[0], fr.y, AT[2]], box: [wide.box[0], Math.max(wide.box[1], fr.h)], shift: [0, fr.shift] } : { ...wide, band };
    S.shoot({ ...to, az: 8, box: [2.7, to.box[1] * (fr ? 0.95 : 5.7 / 6.3)], band: fr ? null : [...band, 0.025, 5.7 / 6.3] }, to, 4.5, ease.out);
  },

  /** Move on to the next object now (a tap does this; so does the clock). */
  advance(S) {
    const st = S.state;
    if (st.swapT >= 0 || st.list.length < 2) return false;
    st.a = st.list[st.k];
    st.k = (st.k + 1) % st.list.length;
    st.b = st.list[st.k];
    st.swapT = 0; st.said = false;
    st.next = S.el + STEP;
    return true;
  },

  update(S, dt, el) {
    const st = S.state, K = st.K, t = S.time;
    if (st.swapT < 0 && el > st.next) sealed.advance(S);

    // How much air is in the pouch, which object the film is drawn over, and how big each object is.
    let puff, m = 1, sa = 0, sb, turn = 0;
    if (st.swapT >= 0) {
      st.swapT += dt;
      const w = st.swapT;
      puff = ease.out(span(w, 0, 0.5)) * (1 - ease.inOut(span(w, 1.0, 0.7)));
      m = smooth(0.6, 0.82, w);
      sa = 1 - ease.in(span(w, 0.16, 0.5));
      sb = ease.back(span(w, 0.72, 0.55));
      turn = ease.inOut(span(w, 0, 1.6));
      if (!st.said && w > 0.72) { st.said = true; S.emit('focus', { feat: st.k }); }
      if (w >= SWAP) { st.swapT = -1; st.spin += TAU; st.a = st.b; st.kv = -1.1; turn = 0; }
    } else {
      // Arriving: full of air, the object drops in, then the air is drawn out.
      puff = 1 - ease.inOut(span(el, 2.2, 0.8));
      sb = ease.back(span(el, 1.5, 0.6));
      if (!st.sealedOnce && el > 3.0) { st.sealedOnce = true; st.kv = -1.1; }
    }
    const key = `${st.a}|${st.b}|${m.toFixed(3)}|${puff.toFixed(3)}`;
    if (key !== K.last) { K.last = key; setFilm(K, K.sym[st.a].h, K.sym[st.b].h, m, puff); }
    for (const n of Object.keys(K.sym)) {
      const mesh = K.sym[n].mesh;
      const s = n === st.b ? sb : n === st.a && st.swapT >= 0 ? sa : 0;
      mesh.visible = s > 0.002;
      if (!mesh.visible) continue;
      mesh.scale.setScalar(Math.max(0.002, s));
      mesh.rotation.z = (n === st.b ? 1 : -1) * 1.1 * (1 - clamp(s));
    }

    // The film snapping tight gives the whole pouch a small knock.
    st.kv += -st.kick * 90 * dt; st.kv *= Math.exp(-19 * dt); st.kick += st.kv * dt;   // (critically damped: a knock, no wobble)
    const g = S.grabStep(dt, { hover: 0.14 });
    const arrive = 1 - ease.out(span(el, 0, 2.0));
    K.rig.quaternion.setFromEuler(eu.set(
      -0.06 + Math.sin(t * 0.3) * 0.02 + g.rx + g.hx,
      0.26 + Math.sin(t * 0.22) * 0.04 - arrive * 2.3 + st.spin + turn * TAU + g.ry + g.hy,
      0.03));
    K.rig.position.y = AT[1] + Math.sin(t * 0.5) * 0.025;   // a slow float, no rocking
    K.rig.scale.setScalar(SCALE * lerp(0.88, 1, ease.out(span(el, 0, 1.4))) * (1 + st.kick * 0.5 + 0.03 * puff));
    S.key.intensity = lerp(S.key.intensity, 540, damp(3, dt));
  },

  down(S) { S.grab.on = pick(S); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },
  tap(S) {
    if (!pick(S)) return false;
    if (S.el > 3.2) sealed.advance(S);
    return true;
  },
  exit(S) { if (S.sealed) S.sealed.rig.visible = false; },
};
