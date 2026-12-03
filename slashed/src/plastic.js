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
  const u = (m.userData.u = { uBase: { value: base }, uEdge: { value: edge }, uGloss: { value: gloss }, uCurl: { value: 0 }, uCut: { value: new THREE.Vector4(0, 1, 0, 0) } });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    // Film on either side of a cut lifts away from it, like lips parting.
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCurl;\nuniform vec4 uCut;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float d = abs(dot(position, uCut.xyz) + uCut.w);
          transformed.z += sign(position.z) * uCurl * exp(-d * 7.) * .11;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBase;\nuniform float uEdge;\nuniform float uGloss;')
      .replace('#include <opaque_fragment>', `
        {
          float fr = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6);
          // A soft shoulder: film facing the lamp glares, but its creases still show.
          outgoingLight /= 1. + max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b) * .55;
          float lum = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
          float a = clamp(uBase + uEdge * fr + lum * uGloss, 0., 1.);
          outgoingLight /= max(a, .02);        // blending multiplies by a: the reflection lands at full strength
          diffuseColor.a = a;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'slashed-plastic-2';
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

/** A burst of sparks: points that fly, fall and cool. Call `fire`, then `step` each frame. */
export class Sparks {
  constructor(parent, n = 90, map = null) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3); this.life = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.05, map, vertexColors: true, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: true, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    this.points.visible = false;
    parent.add(this.points);
  }

  /** Throw the sparks from points along the segment a→b, mostly along `out` (a unit vector). */
  fire(a, b, out, power = 1) {
    for (let i = 0; i < this.n; i++) {
      const t = rnd(i, 71), j = i * 3;
      this.pos[j] = a.x + (b.x - a.x) * t; this.pos[j + 1] = a.y + (b.y - a.y) * t; this.pos[j + 2] = a.z + (b.z - a.z) * t;
      const sgn = i % 2 ? 1 : -1, sp = (0.5 + rnd(i, 72) * 2.4) * power;
      const ang = rnd(i, 73) * TAU;
      this.vel[j] = out.x * sgn * sp + Math.cos(ang) * 0.5; this.vel[j + 1] = out.y * sgn * sp + Math.sin(ang) * 0.5 + 0.6; this.vel[j + 2] = out.z * sgn * sp + (rnd(i, 74) - 0.2) * 1.6;
      this.life[i] = 0.35 + rnd(i, 75) * 0.75;
    }
    this.t = 0;
    this.points.visible = true;
  }

  step(dt) {
    if (!this.points.visible) return;
    this.t += dt;
    let alive = false;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      this.vel[j + 1] -= 3.4 * dt;
      const drag = Math.exp(-1.8 * dt);
      this.vel[j] *= drag; this.vel[j + 1] *= drag; this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const k = Math.max(0, 1 - this.t / this.life[i]);
      if (k > 0) alive = true;
      const hot = k * k * 2.6;
      this.col[j] = hot; this.col[j + 1] = hot * (0.5 + 0.4 * k); this.col[j + 2] = hot * (0.16 + 0.5 * k * k);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    if (!alive) this.points.visible = false;
  }
}
