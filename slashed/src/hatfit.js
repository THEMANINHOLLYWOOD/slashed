// Wrapped — a hat that sits on its card's corner, and moves like one.
//
// wear.js puts a hat on a card; this says where it sits and how it moves. A hat is worn the way you would put one on
// the corner of a picture frame: tipped over the card's top-right corner, its opening resting on the card at two
// points, one on the top edge and one on the right edge, with the corner itself up inside the hat. Nothing of the
// hat passes through the card: the card's corner is in the hollow, the rim is in front of the face and behind the
// back, and the walls stand clear of the card everywhere else.
//
// How it is fitted (`fitHat`, once per hat file, when it loads):
//   · The model is read as it was made (wearlist.js: v2 files stand upright on the middle of their opening; the
//     first files stood on the middle of the card's top edge, which is about the same thing): the middle and radius
//     of the opening are measured from the lowest ring of the model, and the model is moved so the opening's middle
//     is the origin and its axis is +Y.
//   · Each vertex has a give, `_flex` (0: stiff, at the rim; 1: as floppy as the hat gets, a Santa hat's tip, a pom).
//     A v2 file carries its own; for one that does not, it rises with height.
//   · A floppy end that hangs to one side is turned to hang inward, over the card, not out into the next card's air.
//   · The tilt is found, not guessed: from the hat's own best lean, outward and inward a degree at a time, the first
//     tilt at which no edge of the model crosses the card's face (inside its rounded outline) is the one it wears.
//
// How it moves (`swing`, every frame, per wearer): the hat feels what its card does. The point where it sits is
// followed from frame to frame; how fast that point is gaining speed, and which way is down, are turned into the
// hat's own frame, and three springs answer them:
//   · rock: the whole hat tips forward and back about the line through its two contacts (it is resting on two
//     points, so that is the one way a stiff hat can move without sliding);
//   · body: the hat's middle leans, a little behind the card;
//   · tip: what is floppy (by `_flex`) lags further and swings longer: a Santa hat's tip and pom, a beanie's pom, a
//     party hat's ribbon.
// A card that is picked spins once on its upright: its hat is flung outward and swings back as it stops. A card that
// comes forward leaves its hat behind for a moment. A card that leans lets its hat lean. Gravity here is lighter
// than the real one (a real hat on a real card barely moves); it is set so the motion reads on a phone.
// The bend is done in the vertex shader of the hat's own materials (two vec2s a frame, nothing allocated).
// Under reduced motion the hats sit still.

import * as THREE from 'three';
import { CARD, clamp } from './kit.js';

const DEG = Math.PI / 180;
const FLEX = '_flex';                     // GLTFLoader names a glTF attribute `_FLEX` so
const LEAN = { party: 34, santa: 28, beanie: 30, cap: 26, crown: 24, halo: 22 };   // each hat's best tilt, degrees
const GRAV = 30;                          // card heights per second², the hats' own gravity (see above)
const LOOK = 0.28;                        // where on its axis a hat is felt from (the point that is followed)
const SPRINGS = {
  rock: { f: 3.6, z: 0.38, k: 0.008, max: 0.2 },    // Hz, damping ratio, radians per unit of push, most it tips
  body: { f: 2.8, z: 0.22, k: 0.0038, max: 0.07 },  // …card heights per unit of push, most it leans
  tip: { f: 1.45, z: 0.1, k: 0.011, max: 0.2 },
};

const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const ma = new THREE.Matrix4();

// ------------------------------------------------------------------ fitting a hat file

/** Every mesh under `root`, its vertices moved into root's space for good (so one frame holds the whole hat). */
function bake(root) {
  root.updateMatrixWorld(true);
  const inv = ma.copy(root.matrixWorld).invert(), meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    o.geometry = o.geometry.clone();
    o.geometry.applyMatrix4(m);
    if (m.determinant() < 0) flipWinding(o.geometry);
    o.removeFromParent();
    o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
    o.updateMatrix();
  }
  // What is left (empty groups and the like) is dropped: the hat is its meshes.
  for (const c of [...root.children]) root.remove(c);
  root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.set(1, 1, 1);
  for (const o of meshes) root.add(o);
  root.updateMatrixWorld(true);
  return meshes;
}

function flipWinding(g) {
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    g.index.needsUpdate = true;
  } else {
    for (const name in g.attributes) {
      const at = g.attributes[name], n = at.itemSize, arr = at.array;
      for (let i = 0; i < at.count; i += 3) for (let k = 0; k < n; k++) { const j1 = (i + 1) * n + k, j2 = (i + 2) * n + k, t = arr[j1]; arr[j1] = arr[j2]; arr[j2] = t; }
      at.needsUpdate = true;
    }
  }
  const tg = g.attributes.tangent;
  if (tg) { for (let i = 0; i < tg.count; i++) tg.setW(i, -tg.getW(i)); tg.needsUpdate = true; }
}

/** The edges of a mesh (each triangle's three), as pairs of vertex numbers. */
function edgesOf(g) {
  const n = g.attributes.position.count, idx = g.index ? g.index.array : null, out = [];
  const tris = idx ? idx.length / 3 : n / 3;
  const seen = new Set();
  for (let t = 0; t < tris; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? p * n + q : q * n + p;
      if (!seen.has(key)) { seen.add(key); out.push(p, q); }
    }
  }
  return out;
}

/** Is the point (x, y) of the card's plane inside the card, by more than `m`? (Its corners are rounded.) */
function onCard(x, y, m) {
  const r = CARD.radius, hx = CARD.w / 2 - m, hy = CARD.h / 2 - m;
  const qx = Math.abs(x) - (hx - r), qy = Math.abs(y) - (hy - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r < 0;
}

/**
 * Where a hat tipped by `tilt` (radians, toward the outside) with an opening of radius `R` sits: its opening's middle
 * in the card's own space (origin the card's middle, +x right, +y up, +z out of the face), and its turn.
 */
export function seatOf(tilt, R) {
  const p = new THREE.Vector3(CARD.w / 2 - R * Math.cos(tilt), CARD.h / 2 - R * Math.sin(tilt), 0);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tilt);
  return { p, q };
}

/** A halo hovers over the corner, tipped a little; it rests on nothing. */
function haloSeat(tilt) {
  const r = CARD.radius, k = Math.SQRT1_2;
  const p = new THREE.Vector3(CARD.w / 2 - r + r * k - 0.02, CARD.h / 2 - r + r * k + 0.02, 0);
  // Its ring is tipped toward the lens as well, so it reads as a ring and not as a line seen edge on.
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tilt).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5));
  return { p, q };
}

/** How many of the hat's edges cross the card's face (or lie in its thickness) when it sits so. */
function clashes(P, E, seat) {
  const { p, q } = seat, half = CARD.thick / 2 + 0.002, m = 0.006;
  const n = P.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    va.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyQuaternion(q).add(p);
    X[i] = va.x; Y[i] = va.y; Z[i] = va.z;
  }
  let bad = 0;
  for (let i = 0; i < n; i++) if (Math.abs(Z[i]) < half && onCard(X[i], Y[i], m)) bad++;
  for (let j = 0; j < E.length; j += 2) {
    const a = E[j], b = E[j + 1], za = Z[a], zb = Z[b];
    if ((za > half && zb < -half) || (za < -half && zb > half)) {
      const t = za / (za - zb);
      if (onCard(X[a] + (X[b] - X[a]) * t, Y[a] + (Y[b] - Y[a]) * t, m)) bad++;
    }
  }
  return bad;
}

/**
 * Fit a freshly loaded hat (`root`: the glTF scene; `id`: which hat). Moves its meshes so its opening is the origin,
 * gives every vertex its `_flex`, turns a floppy end inward, and finds its tilt. Gives back { seat, top, R, tilt }:
 * `top` is how far over the card's top edge the seated hat reaches.
 */
export function fitHat(root, id) {
  const meshes = bake(root);
  const halo = id === 'halo';
  // The opening: the lowest ring of the model.
  let y0 = Infinity, y1 = -Infinity, had = true;
  for (const o of meshes) {
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!o.geometry.attributes[FLEX]) had = false;
  }
  let sx = 0, sz = 0, sn = 0, far = 0;
  const band = y0 + Math.max(0.02, (y1 - y0) * 0.06);
  for (const o of meshes) {
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) if (P.getY(i) < band) { sx += P.getX(i); sz += P.getZ(i); sn++; }
  }
  const cx = sn && !halo ? sx / sn : 0, cz = sn && !halo ? sz / sn : 0;
  for (const o of meshes) {
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) if (P.getY(i) < band) far = Math.max(far, Math.hypot(P.getX(i) - cx, P.getZ(i) - cz));
  }
  // A v2 file's opening is 0.20 across its inside (wearlist.js); an older one's is read off its outside.
  const R = halo ? 0 : had ? 0.2 : clamp(far * 0.9, 0.12, 0.34);
  const lift = halo ? 0 : -y0;
  for (const o of meshes) o.geometry.translate(-cx, lift, -cz);
  if (halo && !had) for (const o of meshes) o.geometry.scale(0.62, 0.62, 0.62);   // (the first halo was made for the middle of the edge)
  const H = Math.max(0.1, y1 + lift);
  // The give of each vertex, where the file has none: nothing at the rim, rising with height to a little.
  for (const o of meshes) {
    const g = o.geometry, P = g.attributes.position;
    if (g.attributes[FLEX]) continue;
    const f = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) { const u = clamp(P.getY(i) / H); f[i] = halo ? 0 : 0.32 * u * u * (3 - 2 * u); }
    g.setAttribute(FLEX, new THREE.BufferAttribute(f, 1));
  }
  // A floppy end that hangs to the outside is turned to hang over the card instead.
  let wx = 0, ww = 0;
  for (const o of meshes) {
    const g = o.geometry, P = g.attributes.position, F = g.attributes[FLEX];
    for (let i = 0; i < P.count; i++) { const w = F.getX(i) ** 3; wx += P.getX(i) * w; ww += w; }
  }
  if (ww > 1e-3 && wx / ww > 0.03) for (const o of meshes) { o.geometry.scale(-1, 1, 1); flipWinding(o.geometry); }
  for (const o of meshes) { o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }

  // The tilt: the hat's own lean first, then a degree either way, out to what still sits.
  const lean = (LEAN[id] ?? 30) * DEG;
  let seat = null, tilt = lean;
  if (halo) seat = haloSeat(lean);
  else {
    const pts = [], E = [];
    let base = 0;
    for (const o of meshes) {
      const P = o.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) pts.push(P.getX(i), P.getY(i), P.getZ(i));
      for (const k of edgesOf(o.geometry)) E.push(k + base);
      base += P.count;
    }
    const Pf = new Float32Array(pts);
    let best = Infinity;
    for (let d = 0; d <= 24; d++) {
      for (const s of d ? [1, -1] : [1]) {
        const t = lean + s * d * DEG;
        if (t < 12 * DEG || t > 52 * DEG) continue;
        const st = seatOf(t, R), c = clashes(Pf, E, st);
        if (c < best) { best = c; seat = st; tilt = t; }
        if (c === 0) break;
      }
      if (best === 0) break;
    }
  }
  // How far over the top edge the seated hat reaches (podium `parkFor` keeps the row's head under the bar).
  let top = 0;
  for (const o of meshes) {
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i += 3) { va.fromBufferAttribute(P, i).applyQuaternion(seat.q).add(seat.p); top = Math.max(top, va.y - CARD.h / 2); }
  }
  return { seat, top, R, tilt, H };
}

// ------------------------------------------------------------------ the bend, in the hat's materials

/** A wearer's own copy of a hat material, which bends by `u.uHatBend` (body xz, tip xz, in the hat's frame). */
export function bendable(m, u) {
  const c = m.clone();
  const was = c.onBeforeCompile;
  c.onBeforeCompile = (sh, r) => {
    if (was && was !== THREE.Material.prototype.onBeforeCompile) was.call(c, sh, r);
    sh.uniforms.uHatBend = u.uHatBend;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float _flex;\nuniform vec4 uHatBend;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    float hf = clamp(_flex, 0., 1.);
    vec2 hd = uHatBend.xy * hf + uHatBend.zw * (hf * hf * hf);
    transformed.xz += hd;
    transformed.y -= .45 * dot(hd, hd) / max(transformed.y + .12, .12);
  }`);
  };
  const key = c.customProgramCacheKey ? c.customProgramCacheKey.bind(c) : () => '';
  c.customProgramCacheKey = () => `${key()}|slashed-hat-bend-1`;
  return c;
}

// ------------------------------------------------------------------ the swing

/** A wearer's springs. */
export function swingState() {
  return {
    on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(),
    rock: [0, 0], body: [0, 0, 0, 0], tip: [0, 0, 0, 0],   // rock: angle, speed; body, tip: x, z, their speeds
    u: { uHatBend: { value: new THREE.Vector4() } },
  };
}

const sat = (x, m) => m * Math.tanh(x / m);

function spring2(s, i, tx, tz, c, h) {
  const w = 2 * Math.PI * c.f, d = 2 * c.z * w;
  s[i + 2] += (w * w * (tx - s[i]) - d * s[i + 2]) * h; s[i] += s[i + 2] * h;
  s[i + 3] += (w * w * (tz - s[i + 1]) - d * s[i + 3]) * h; s[i + 1] += s[i + 3] * h;
}

/**
 * One frame of a hat's swing. `cardM`: the card's world matrix (its place, turn and size); `seat`: where the hat
 * sits on it; `sw`: the wearer's springs; `rock`: the group that tips about the contacts; `still`: no motion.
 */
export function swing(sw, cardM, seat, rock, dt, still) {
  const U = sw.u.uHatBend.value;
  if (still || dt <= 0) { if (still) { U.set(0, 0, 0, 0); rock.rotation.x = 0; sw.on = false; } return; }
  dt = Math.min(dt, 1 / 20);
  // The point the hat is felt from, in the world, and its size (to read the card's motion in card heights).
  const s = Math.max(1e-3, va.setFromMatrixColumn(cardM, 1).length());
  vb.set(0, LOOK, 0).applyQuaternion(seat.q).add(seat.p).applyMatrix4(cardM).divideScalar(s);
  if (!sw.on) { sw.p.copy(vb); sw.v.set(0, 0, 0); sw.a.set(0, 0, 0); sw.on = true; return; }
  vc.subVectors(vb, sw.p).divideScalar(dt);                 // speed
  sw.p.copy(vb);
  va.subVectors(vc, sw.v).divideScalar(dt);                 // gaining speed
  sw.v.copy(vc);
  if (va.lengthSq() > 4e6) va.setLength(2000);              // (a jump: the card was put somewhere new)
  sw.a.lerp(va, 1 - Math.exp(-dt * 40));                    // smoothed over a few frames, as a hat's own weight would
  // What the hat feels, in its own frame: gravity less the card's push.
  cardM.decompose(vc, qa, va);
  qb.copy(qa).multiply(seat.q).invert();
  va.set(0, -GRAV, 0).sub(sw.a).applyQuaternion(qb);
  vb.set(0, -GRAV, 0).applyQuaternion(qb.copy(seat.q).invert());   // …and what it feels at rest, on an upright card
  const fx = va.x - vb.x, fz = va.z - vb.z;
  const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
  const R = SPRINGS.rock, B = SPRINGS.body, T = SPRINGS.tip;
  for (let k = 0; k < n; k++) {
    const w = 2 * Math.PI * R.f, d = 2 * R.z * w;
    sw.rock[1] += (w * w * (sat(fz * R.k, R.max) - sw.rock[0]) - d * sw.rock[1]) * h; sw.rock[0] += sw.rock[1] * h;
    spring2(sw.body, 0, sat(fx * B.k, B.max), sat(fz * B.k, B.max), B, h);
    spring2(sw.tip, 0, sat(fx * T.k, T.max), sat(fz * T.k, T.max), T, h);
  }
  rock.rotation.x = sw.rock[0];
  U.set(sat(sw.body[0], B.max), sat(sw.body[1], B.max), sat(sw.tip[0], T.max), sat(sw.tip[1], T.max));
}
