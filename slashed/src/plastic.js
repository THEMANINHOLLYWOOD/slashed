// Clear plastic, in three forms: the crinkled film of the sealed pack that
// opens the reel, the pouch round the symbol in the standing chapter, and the
// hard cases the cards sit in when the reel ends.
//
// Real transmission (rendering the scene twice and refracting it) is more than
// a phone should be asked for, and here it is not needed: what makes plastic
// read as plastic is that it is nearly invisible face-on and bright wherever it
// catches a light. So the material below is a glossy dielectric whose opacity
// is driven by two things only — how edge-on the surface is, and how much light
// it is throwing back — and whose reflections are added at full strength
// whatever that opacity is.

import * as THREE from 'three';
import { canvas2d, rnd, TAU } from './kit.js';

/**
 * `base`  opacity face-on (0 = perfectly clear)
 * `edge`  extra opacity at grazing angles
 * `gloss` how much a reflection thickens the film where it lands
 */
export function plasticMat({ base = 0.045, edge = 0.4, gloss = 1.2, rough = 0.15, env = 4.2, tint = 0x0b0c10, normalMap = null, normalScale = 1, clipping = false } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: tint, metalness: 0, roughness: rough, envMapIntensity: env,
    // A higher index than real film: a dark room has few lights in it, and the film has to find them.
    clearcoat: 1, clearcoatRoughness: 0.05, ior: 2.2,
    transparent: true, side: THREE.DoubleSide,
    // The film writes depth so the lens focuses on it, not on what is behind it.
    depthWrite: true,
    normalMap,
  });
  if (normalMap) m.normalScale.setScalar(normalScale);
  if (clipping) m.clipShadows = true;
  const u = (m.userData.u = {
    uBase: { value: base }, uEdge: { value: edge }, uGloss: { value: gloss },
    uCurl: { value: 0 }, uCut: { value: new THREE.Vector4(0, 1, 0, 0) }, uHot: { value: 0 },
  });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    // Film on either side of a cut lifts away from it, like lips parting, and
    // not evenly: it is film, so it buckles a little along the way.
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCurl;\nuniform vec4 uCut;\nvarying float vCutD;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float d = abs(dot(position, uCut.xyz) + uCut.w);
          vCutD = d;
          float run = dot(position.xy, vec2(-uCut.y, uCut.x));
          float buckle = .8 + .2 * sin(run * 15. + position.x * 4.) ;
          transformed.z += sign(position.z) * uCurl * exp(-d * 7.) * buckle * .11;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBase;\nuniform float uEdge;\nuniform float uGloss;\nuniform float uHot;\nvarying float vCutD;')
      .replace('#include <opaque_fragment>', `
        {
          float fr = pow(max(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 0.), 2.6);
          // A soft shoulder: film facing the lamp glares, but its creases still show.
          outgoingLight /= 1. + max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b) * .55;
          float lum = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
          float a = clamp(uBase + uEdge * fr + lum * uGloss, 0., 1.);
          // A fresh cut is hot: a hair of white at the very edge, gold just behind it.
          float core = uHot * exp(-vCutD * 150.);
          float glow = uHot * exp(-vCutD * 30.);
          a = clamp(a + core + glow * .5, 0., 1.);
          outgoingLight /= max(a, .02);        // blending multiplies by a: the reflection lands at full strength
          outgoingLight += vec3(.92, .95, 1.) * core * 5. + vec3(.62, .72, .92) * glow * 1.6;
          diffuseColor.a = a;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'slashed-plastic-3';
  return m;
}

/**
 * A normal map of creased film: long straight folds crossing each other, a few
 * dents, and a fine tooth. Built once from a height field.
 */
export function crinkleNormal(size = 512, seed = 7, { folds = 70, depth = 1 } = {}) {
  const N = size;
  const h = new Float32Array(N * N);
  // Folds: each one is a ridge (or a valley) along a line, sharp at its spine.
  for (let k = 0; k < folds; k++) {
    const a = rnd(k, seed) * Math.PI, cx = rnd(k, seed + 1) * N, cy = rnd(k, seed + 2) * N;
    const nx = Math.cos(a), ny = Math.sin(a);
    const w = 3 + rnd(k, seed + 3) * 16, amp = (rnd(k, seed + 4) - 0.5) * 2, half = N * (0.12 + rnd(k, seed + 5) * 0.4);
    const tx = -ny, ty = nx;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const dx = x - cx, dy = y - cy;
        const d = Math.abs(dx * nx + dy * ny);
        if (d > w * 3) continue;
        const along = Math.abs(dx * tx + dy * ty);
        if (along > half) continue;
        const fade = 1 - (along / half) ** 2;
        h[y * N + x] += amp * Math.exp(-(d / w) * 1.6) * fade;
      }
    }
  }
  const [c, g] = canvas2d(N, N);
  const im = g.createImageData(N, N);
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  const k = 2.6 * depth;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const tooth = (rnd(x * 0.731 + y * 13.17, seed + 9) - 0.5) * 0.05;
      let nx = (at(x - 1, y) - at(x + 1, y)) * k + tooth, ny = (at(x, y - 1) - at(x, y + 1)) * k + tooth;
      const len = Math.hypot(nx, ny, 1);
      nx /= len; ny /= len;
      const i = (y * N + x) * 4;
      im.data[i] = (nx * 0.5 + 0.5) * 255; im.data[i + 1] = (ny * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / len) * 127.5 + 127.5; im.data[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A slab with rounded corners and a small bevel all round: a hard case, or a tile. */
export function slabGeometry(w, h, d, r = 0.06, bevel = 0.012) {
  const x = -w / 2 + bevel, y = -h / 2 + bevel, W = w - 2 * bevel, H = h - 2 * bevel, rr = Math.max(0.001, r - bevel);
  const sh = new THREE.Shape();
  sh.moveTo(x + rr, y);
  sh.lineTo(x + W - rr, y);
  sh.absarc(x + W - rr, y + rr, rr, -Math.PI / 2, 0, false);
  sh.lineTo(x + W, y + H - rr);
  sh.absarc(x + W - rr, y + H - rr, rr, 0, Math.PI / 2, false);
  sh.lineTo(x + rr, y + H);
  sh.absarc(x + rr, y + H - rr, rr, Math.PI / 2, Math.PI, false);
  sh.lineTo(x, y + rr);
  sh.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8, steps: 1 });
  g.translate(0, 0, -(d - 2 * bevel) / 2);
  return g;
}

/**
 * What comes off a cut: sparks and flecks of film. A spark is a streak of light
 * as long as it is fast, thrown ahead of the blade, that drags, falls and cools.
 * A fleck is a chip of film that tumbles, so it only shows when it catches the
 * light. Call `fire`, then `step` each frame.
 */
const sv = new THREE.Vector3();
const sw = new THREE.Vector3();
const st_ = new THREE.Vector3();

export class Sparks {
  constructor(parent, n = 90) {
    this.n = n;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.born = new Float32Array(n);
    this.pos = new Float32Array(n * 12); this.col = new Float32Array(n * 12);
    const idx = [];
    for (let i = 0; i < n; i++) { const k = i * 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.points = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, toneMapped: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true,
      // Never hidden, but it does write its depth: the lens focuses on a spark, so it stays a streak
      // and does not melt into a soft disc the way something with no depth of its own would.
      depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true,
      // Light only: it lands on top of whatever is behind the stage.
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    this.points.visible = false;
    parent.add(this.points);
  }

  /**
   * Throw them from points along the segment a→b. `along` is the way the blade
   * was travelling, `out` is across the cut, `fwd` is toward the lens (unit vectors).
   */
  fire(a, b, along, out, fwd, power = 1) {
    for (let i = 0; i < this.n; i++) {
      const t = rnd(i, 71), j = i * 3;
      this.p[j] = a.x + (b.x - a.x) * t; this.p[j + 1] = a.y + (b.y - a.y) * t; this.p[j + 2] = a.z + (b.z - a.z) * t;
      const fleck = i % 6 === 0;
      const side = (i % 2 ? 1 : -1) * (0.25 + rnd(i, 72) * 2.1);
      const run = (fleck ? 0.5 : 1.4 + rnd(i, 76) * rnd(i, 77) * 6.5) * power;   // most are quick, a few are very quick
      const lift = (rnd(i, 74) - 0.25) * 1.9;
      const ang = rnd(i, 73) * TAU;
      this.v[j] = along.x * run + out.x * side + fwd.x * lift + Math.cos(ang) * 0.4;
      this.v[j + 1] = along.y * run + out.y * side + fwd.y * lift + Math.sin(ang) * 0.4 + 0.5;
      this.v[j + 2] = along.z * run + out.z * side + fwd.z * lift;
      this.life[i] = fleck ? 0.9 + rnd(i, 75) * 0.9 : 0.22 + rnd(i, 75) * rnd(i, 78) * 0.85;
      this.born[i] = t * 0.012;                               // the blade reaches each one in turn
    }
    this.t = 0;
    this.points.visible = true;
  }

  step(dt, camera) {
    if (!this.points.visible) return;
    this.t += dt;
    let alive = false;
    const P = this.pos, C = this.col;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3, q = i * 12;
      const age = this.t - this.born[i];
      const k = age < 0 ? 0 : Math.max(0, 1 - age / this.life[i]);
      if (k <= 0) { for (let m = 0; m < 12; m++) C[q + m] = 0; if (age < 0) alive = true; continue; }
      alive = true;
      const fleck = i % 6 === 0;
      this.v[j + 1] -= (fleck ? 1.6 : 3.6) * dt;
      const drag = Math.exp(-(fleck ? 2.6 : 3.4) * dt);
      this.v[j] *= drag; this.v[j + 1] *= drag; this.v[j + 2] *= drag;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;

      // A quad facing the lens: a streak lies along its own motion, a fleck turns on the spot.
      sv.set(this.v[j], this.v[j + 1], this.v[j + 2]);
      const speed = sv.length() || 1e-4;
      st_.set(this.p[j], this.p[j + 1], this.p[j + 2]);
      sw.copy(camera.position).sub(st_).normalize();
      let len, wid, hot;
      if (fleck) {
        const spin = this.t * (7 + rnd(i, 81) * 9) + rnd(i, 82) * TAU;
        sv.set(Math.cos(spin), Math.sin(spin), 0).applyQuaternion(camera.quaternion);
        len = 0.016; wid = 0.006;
        // It flashes once a turn, when its face finds the lamp.
        hot = Math.pow(Math.abs(Math.sin(spin * 0.5 + i)), 14) * 5 * Math.min(1, k * 3);
      } else {
        sv.multiplyScalar(1 / speed);
        len = Math.min(0.5, speed * 0.066) + 0.02; wid = 0.0026 + 0.003 * k;      // half its width
        hot = k * k * 5;
      }
      sw.cross(sv).normalize().multiplyScalar(wid);
      const hx = st_.x, hy = st_.y, hz = st_.z;
      const tx = hx - sv.x * len, ty = hy - sv.y * len, tz = hz - sv.z * len;
      P[q] = hx + sw.x; P[q + 1] = hy + sw.y; P[q + 2] = hz + sw.z;
      P[q + 3] = hx - sw.x; P[q + 4] = hy - sw.y; P[q + 5] = hz - sw.z;
      P[q + 6] = tx + sw.x * 0.3; P[q + 7] = ty + sw.y * 0.3; P[q + 8] = tz + sw.z * 0.3;
      P[q + 9] = tx - sw.x * 0.3; P[q + 10] = ty - sw.y * 0.3; P[q + 11] = tz - sw.z * 0.3;
      // White-hot, then gold, then ember.
      const r = hot, gg = hot * (0.52 + 0.4 * k), bb = hot * (0.12 + 0.55 * k * k);
      C[q] = C[q + 3] = r; C[q + 1] = C[q + 4] = gg; C[q + 2] = C[q + 5] = bb;
      const tail = fleck ? 1 : 0.04;
      C[q + 6] = C[q + 9] = r * tail; C[q + 7] = C[q + 10] = gg * tail * 0.8; C[q + 8] = C[q + 11] = bb * tail * 0.5;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    if (!alive) this.points.visible = false;
  }
}
