// Wrapped — fire, for the flight: one pool of light for every spark, flame, ember, splash and puff in the air, drawn in
// one go, plus the rings of light that race out from anything sudden and the scorch a shot leaves on the ground.
//
// The way it is drawn comes from Icarus (the same author's game, MIT licence; the technique and code only, none of
// its media): every particle is one point, drawn out on screen into a short capsule along the way it is moving, so a
// fast spark is a streak and a slow ember a dot; colours are brighter than white, so the lens's glow takes them.
// Fire cools as it dies: white, then gold, then orange-red, then gone (the blue leaves first, then the green), and its
// size flickers. Vapour (dust, steam) swells and thins instead. Everything is shoved about a little by the air, each
// particle its own way, and fire rises.
//
//   const B = new Blaze(parent, { touch, reduced })     at most 1200 alive on a phone, 3000 otherwise
//   B.fire(x, y, z, vx, vy, vz, life, size, heat)        flame or ember (heat 0 … 1: how hot it starts)
//   B.spark(x, y, z, vx, vy, vz, life, size)             silver light that only fades (the agents' sparks)
//   B.emit(x, y, z, vx, vy, vz, life, rgb, kind, buoy, size)   anything: kind FIRE, VAPOUR or PLAIN
//   B.burst(x, y, z, n, speed, life, size)               embers thrown every way
//   B.shock(x, y, z, rgb, radius, seconds, normal)       a ring of light racing out, square to `normal`
//   B.step(dt, t, camera, renderer)                      once a frame
//   B.clear()
//
//   const M = new Scorch(parent, n)                      the marks shots leave: n at most, the oldest taken first
//   M.add(x, y, z, normal, size); M.step(dt); M.clear()
//
// FLAME is the fire's colours, in one place: PALETTES.silver turns every flame in the flight silver.
// Removable with flight.js (its lines there are marked "blaze").

import * as THREE from 'three';

const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const PALETTES = {
  // The phoenix's fire in Icarus: deep, root, mid, hot, tip; and its embers.
  fire: { deep: hex('#8f0f08'), root: hex('#d4231a'), mid: hex('#ff6a14'), hot: hex('#ffb030'), tip: hex('#fff0a0'), cools: true,
    ember: [hex('#ffd27a'), hex('#ff9a3a'), hex('#ff5a1f'), hex('#fff1c0')] },
  silver: { deep: hex('#5d677c'), root: hex('#9aa6bd'), mid: hex('#c9d3e6'), hot: hex('#e8eefa'), tip: hex('#ffffff'), cools: false,
    ember: [hex('#f2f5fb'), hex('#dfe6f2'), hex('#c4cede'), hex('#ffffff')] },
};
export const FLAME = PALETTES.fire;
export const SILVER = hex('#dfe6f2');
export const FIRE = 1, VAPOUR = 2, PLAIN = 0;

const VERT = /* glsl */ `
attribute vec3 color;
attribute vec3 aVel;
attribute float aSize;
uniform float uScale, uHalf, uAspect, uFar;
varying vec3 vCol;
varying vec2 vDir;
varying float vLen;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // Where it will be a moment from now, on screen: that is the way its streak lies, and how long it is.
  vec4 p2 = projectionMatrix * (modelViewMatrix * vec4(position + aVel * 0.03, 1.0));
  vec2 d = (p2.xy / p2.w - gl_Position.xy / gl_Position.w) * vec2(uAspect, 1.0);
  float px = max(aSize * uScale / max(-mv.z, 0.05), 1.0), len = length(d);
  vLen = clamp(len * uHalf / px, 0.0, 3.0);                  // in radii
  vDir = len > 1e-6 ? d / len : vec2(1.0, 0.0);
  gl_PointSize = aSize > 0.0 ? clamp(px * (1.0 + vLen), 1.0, 200.0) : 0.0;
  vCol = color * (1.0 - smoothstep(uFar * 0.6, uFar, -mv.z)); // (the far ones go into the haze)
  vCol *= smoothstep(0.4, 1.8, -mv.z);                       // (and one the lens is about to pass through, out of it)
}`;
const FRAG = /* glsl */ `
varying vec3 vCol;
varying vec2 vDir;
varying float vLen;
void main() {
  vec2 q = (gl_PointCoord - 0.5) * 2.0 * (1.0 + vLen); q.y = -q.y;
  // A capsule: a core as long as the streak, a soft radius round it.
  float a = max(abs(dot(q, vDir)) - vLen, 0.0), b = dot(q, vec2(-vDir.y, vDir.x));
  float k = max(1.0 - sqrt(a * a + b * b), 0.0);
  if (k <= 0.0) discard;
  gl_FragColor = vec4(vCol * k * k * (1.0 + 0.6 * k) / (1.0 + vLen * 0.5), 0.0);
}`;

export class Blaze {
  constructor(parent, { touch = false, reduced = false, palette = FLAME } = {}) {
    const n = (this.n = touch ? 1200 : 3000);
    this.pal = palette;
    this.reduced = reduced;
    this.head = 0;
    this.pos = new Float32Array(n * 3).fill(0); this.col = new Float32Array(n * 3); this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1);
    this.base = new Float32Array(n * 3); this.buoy = new Float32Array(n); this.s0 = new Float32Array(n); this.kind = new Uint8Array(n);
    this.live = 0;                // how many are alive: always the first `live` of the pool, so only those are drawn and sent
    const g = new THREE.BufferGeometry();
    const at = (name, arr, k) => g.setAttribute(name, new THREE.BufferAttribute(arr, k).setUsage(THREE.DynamicDrawUsage));
    at('position', this.pos, 3); at('color', this.col, 3); at('aVel', this.vel, 3); at('aSize', this.size, 1);
    this.three = [g.attributes.position, g.attributes.color, g.attributes.aVel];
    this.u = { uScale: { value: 500 }, uHalf: { value: 400 }, uAspect: { value: 1 }, uFar: { value: 160 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
    });
    this.pts = new THREE.Points(g, this.mat);
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 6;
    parent.add(this.pts);

    // Rings of light that race outward: a ring catching, a card bursting, a shot into water.
    this.rings = Array.from({ length: 8 }, () => {
      const m = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
      m.visible = false; m.renderOrder = 7; parent.add(m);
      return { m, t: 1, T: 1, r0: 0.2, r1: 3 };
    });
    this.ringN = 0;
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector2();
  }

  /** Anything: rgb 0 … 1 (it is drawn 1.4 times brighter), `kind` FIRE (cools), VAPOUR (swells) or PLAIN (fades). */
  emit(x, y, z, vx, vy, vz, life, c, kind = PLAIN, buoy = 0, size = 0.2) {
    let i;
    if (this.live < this.n) i = this.live++;                               // the next free place, just after the last alive
    else { i = this.head; this.head = (i + 1) % this.n; }                  // (full: one is taken, round the pool in turn)
    const o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
    this.life[i] = this.max[i] = life;
    this.base[o] = c[0] * 1.4; this.base[o + 1] = c[1] * 1.4; this.base[o + 2] = c[2] * 1.4;
    this.kind[i] = kind === FIRE && !this.pal.cools ? PLAIN : kind;
    this.buoy[i] = buoy; this.s0[i] = size;
  }

  /** Flame or an ember: the hotter (`heat`), the whiter it starts. It rises. */
  fire(x, y, z, vx, vy, vz, life, size, heat = 1) {
    const P = this.pal;
    const c = heat > 0.82 ? P.tip : heat > 0.55 ? P.hot : heat > 0.3 ? P.mid : P.root;
    this.emit(x, y, z, vx, vy, vz, life, c, FIRE, 2.2 * Math.min(1, 0.4 + heat), size);
  }

  /** Silver light that only fades: the agents' sparks. */
  spark(x, y, z, vx, vy, vz, life, size) { this.emit(x, y, z, vx, vy, vz, life, SILVER, PLAIN, 0.6, size); }

  /** Embers thrown every way from one point. */
  burst(x, y, z, n, speed, life = 1, size = 0.2) {
    const E = this.pal.ember, v = this.v;
    for (let i = 0; i < n; i++) {
      v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.7));
      this.emit(x, y, z, v.x, v.y, v.z, life * (0.6 + Math.random() * 0.6), E[(Math.random() * E.length) | 0], FIRE, 1.6, size * (0.6 + Math.random() * Math.random() * 1.4));
    }
  }

  /** A ring of light racing out from x, y, z to `r1` over `T` seconds, square to `n` (up when none is given). */
  shock(x, y, z, c, r1 = 3, T = 0.6, n = null) {
    const R = this.rings[this.ringN++ % this.rings.length];
    R.t = 0; R.T = this.reduced ? T * 0.6 : T; R.r1 = r1;
    R.m.visible = true; R.m.position.set(x, y, z);
    R.m.material.color.setRGB(c[0], c[1], c[2]);
    R.m.quaternion.setFromUnitVectors(Z, n ? this.v.copy(n).normalize() : Y);
  }

  step(dt, t, camera, renderer) {
    const { pos, vel, col, size, life, max, base, buoy, s0, kind } = this;
    const drag = Math.pow(0.3, dt), sw = t * 3.1;
    let live = this.live;
    for (let i = 0; i < live; ) {
      life[i] -= dt;
      const o = i * 3;
      if (life[i] <= 0) {
        // Gone: the last one alive takes its place, so those alive stay together at the front (light adds up the same
        // whatever order it is drawn in). It has not been moved on yet this frame; it is, next time round.
        const j = --live, q = j * 3;
        if (j !== i) {
          pos[o] = pos[q]; pos[o + 1] = pos[q + 1]; pos[o + 2] = pos[q + 2];
          vel[o] = vel[q]; vel[o + 1] = vel[q + 1]; vel[o + 2] = vel[q + 2];
          base[o] = base[q]; base[o + 1] = base[q + 1]; base[o + 2] = base[q + 2];
          life[i] = life[j] + dt; max[i] = max[j]; buoy[i] = buoy[j]; s0[i] = s0[j]; kind[i] = kind[j];
        }
        life[j] = 0;
        continue;
      }
      const f = life[i] / max[i], k = kind[i], tb = k === VAPOUR ? 0.9 : 0.45;
      // The air is never still: every one of them is turned a little, each its own way.
      vel[o] = vel[o] * drag + Math.sin(sw + i * 1.7) * tb * dt;
      vel[o + 1] = vel[o + 1] * drag + (buoy[i] + Math.sin(sw * 1.3 + i * 2.3) * tb * 0.6) * dt;
      vel[o + 2] = vel[o + 2] * drag + Math.cos(sw * 0.9 + i * 1.1) * tb * dt;
      pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt;
      if (k === FIRE) {                                                     // fire cools: the blue goes first, then the green
        const h = f * f;
        col[o] = base[o] * Math.min(1, f * 1.7) * (1 + 0.5 * h);
        col[o + 1] = base[o + 1] * f * (0.55 + 0.75 * h);
        col[o + 2] = base[o + 2] * f * h * 1.3 + base[o] * h * h * 0.25;
        size[i] = s0[i] * (0.45 + 0.75 * f) * (0.85 + 0.3 * Math.sin(sw * 5 + i));   // and it flickers
      } else if (k === VAPOUR) {                                            // vapour swells and thins
        const a = Math.min(1, (1 - f) * 6) * f;
        col[o] = base[o] * a; col[o + 1] = base[o + 1] * a; col[o + 2] = base[o + 2] * a;
        size[i] = s0[i] * (0.8 + (1 - f) * 2.4);
      } else {
        col[o] = base[o] * f; col[o + 1] = base[o + 1] * f; col[o + 2] = base[o + 2] * f;
        size[i] = s0[i] * (0.5 + 0.6 * f);
      }
      i++;
    }
    this.live = live;
    const g = this.pts.geometry, A = g.attributes;
    g.setDrawRange(0, live);
    this.pts.visible = live > 0;
    if (live) {
      // (Only what has changed goes up to the card: the part of the pool in use.)
      for (const a of this.three) { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, live * 3); }
      A.aSize.needsUpdate = true; A.aSize.clearUpdateRanges(); A.aSize.addUpdateRange(0, live);
    }
    if (camera && renderer) {
      const h = renderer.getDrawingBufferSize(this.v2).y;
      this.u.uHalf.value = h * 0.5;
      this.u.uScale.value = h * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      this.u.uAspect.value = camera.aspect;
    }
    for (const R of this.rings) {
      if (!R.m.visible) continue;
      R.t += dt;
      const u = R.t / R.T;
      if (u >= 1) { R.m.visible = false; continue; }
      R.m.scale.setScalar(R.r0 + (R.r1 - R.r0) * (1 - Math.pow(1 - u, 3)));
      R.m.material.opacity = (1 - u) * (1 - u) * 0.9;
    }
  }

  clear() {
    this.life.fill(0); this.size.fill(0); this.col.fill(0); this.live = 0; this.head = 0;
    this.pts.geometry.setDrawRange(0, 0); this.pts.visible = false;
    for (const R of this.rings) R.m.visible = false;
  }
}
const RING_GEO = new THREE.TorusGeometry(1, 0.025, 5, 56);
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// ---------------------------------------------------------------- the marks shots leave

const S_VERT = /* glsl */ `
attribute float aA;
attribute float aSeed;
varying vec2 vUv;
varying float vA;
varying float vSeed;
void main() {
  vUv = uv; vA = aA; vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const S_FRAG = /* glsl */ `
uniform vec3 uHot;
varying vec2 vUv;
varying float vA;
varying float vSeed;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p), th = atan(p.y, p.x);
  // A ragged blot, its own shape each time; while fresh, its middle still glows.
  float edge = 0.62 + 0.16 * sin(th * 5.0 + vSeed * 6.3) + 0.09 * sin(th * 11.0 + vSeed * 17.0);
  float blot = 1.0 - smoothstep(edge - 0.28, edge, r);
  float heat = smoothstep(0.72, 1.0, vA) * (1.0 - smoothstep(0.0, 0.42, r));
  float a = blot * vA * 0.72;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.012, 0.012, 0.014), uHot, heat), a);
}`;

export class Scorch {
  constructor(parent, n = 28) {
    this.n = n; this.next = 0;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.a = new Float32Array(n); this.seed = new Float32Array(n); this.age = new Float32Array(n).fill(99);
    geo.setAttribute('aA', new THREE.InstancedBufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(this.seed, 1));
    const P = FLAME.hot;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uHot: { value: new THREE.Color(P[0] * 1.6, P[1] * 1.2, P[2]) } }, vertexShader: S_VERT, fragmentShader: S_FRAG,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    parent.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
    this.life = 4.5;                                                       // (seconds a mark takes to fade)
  }

  /** A mark at x, y, z, lying square to `normal`, `size` across. */
  add(x, y, z, normal, size = 0.9) {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.q.setFromUnitVectors(Y, normal).multiply(Q2.setFromAxisAngle(Y, Math.random() * Math.PI * 2));
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(size, 1, size * (0.8 + Math.random() * 0.4)));
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.age[i] = 0; this.seed[i] = Math.random();
    this.mesh.geometry.attributes.aSeed.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.visible = true;
  }

  step(dt) {
    let any = false, live = false;
    for (let i = 0; i < this.mesh.count; i++) {
      if (this.age[i] >= this.life) { if (this.a[i] !== 0) { this.a[i] = 0; any = true; } continue; }
      this.age[i] += dt;
      this.a[i] = Math.pow(Math.max(0, 1 - this.age[i] / this.life), 0.7);
      any = live = true;
    }
    if (any) this.mesh.geometry.attributes.aA.needsUpdate = true;
    this.mesh.visible = live;                                              // (no mark left: nothing drawn)
  }

  clear() { this.age.fill(99); this.a.fill(0); this.mesh.count = 0; this.next = 0; this.mesh.visible = false; this.mesh.geometry.attributes.aA.needsUpdate = true; }
}
const Q2 = new THREE.Quaternion();
