// Wrapped — smoke, for the flight: a thin silver-white trail off the plane's tail and off each of the crew.
//
// Fresh smoke is narrow and bright; over a couple of seconds it widens, sinks a touch and thins to nothing. It is
// thicker at speed and thinner slow. Each trail is one soft ribbon turned to face the lens, laid along the points the
// emitter has passed through (one every few centimetres of travel or every 50 ms, whichever comes first) plus where
// it is this frame, so it never lags its source or breaks. All the trails are one draw, no lights, no shadows; the
// crew's names and lines are drawn after it, so smoke is never in front of a word.
//
//   const smoke = new Smoke(parent, trails, { reduced })
//   smoke.puff(i, x, y, z, k)    trail i is at x, y, z this frame, going at k (0 slow … 1 flat out); call every frame
//   smoke.stop(i)                trail i stops (what it left behind thins out as usual)
//   smoke.reset(i)               trail i starts over, for another emitter (skyparty.js)
//   smoke.step(t)                once a frame, after the puffs
//   smoke.clear()
//
// Removable with flight.js (its lines there and in ghosts.js are marked "smoke").

import * as THREE from 'three';

const CAP = 72;                  // points a trail keeps (its last few seconds)
const EVERY = 0.05, SPACE = 0.45;   // a new point after this many seconds, or this many metres, whichever first

const VERT = /* glsl */ `
attribute float aT;
attribute float aSide;
attribute vec3 aDir;
attribute float aK;
uniform float uTime, uLife, uDrop, uW0, uW1;
varying float vA;
varying float vS;
void main() {
  float age = uTime - aT;
  float k = clamp(age / uLife, 0.0, 1.0);
  float e = 1.0 - (1.0 - k) * (1.0 - k);                       // widens fast, then slowly
  vec3 p = position;
  p.y -= uDrop * e;                                            // and sinks a touch
  float w = mix(uW0, uW1, e) * (0.7 + 0.6 * aK);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec3 toCam = normalize(cameraPosition - wp.xyz);
  vec3 dir = normalize(mat3(modelMatrix) * aDir + vec3(1e-5, 0.0, 0.0));
  vec3 s = cross(dir, toCam);
  float l = length(s);
  s = l > 1e-4 ? s / l : vec3(1.0, 0.0, 0.0);
  wp.xyz += s * aSide * w * 0.5;
  gl_Position = projectionMatrix * viewMatrix * wp;
  float born = smoothstep(0.0, 0.1, age);                      // no hard edge where it leaves the tail
  // (Thinning out where it streams past the lens, so it never fills the screen.)
  float near = smoothstep(1.5, 8.0, distance(cameraPosition, wp.xyz));
  vA = born * near * pow(1.0 - k, 1.5) * mix(0.36, 0.08, e) * (0.65 + 0.35 * aK);
  vS = aSide;
}`;
const FRAG = /* glsl */ `
uniform vec3 uCol;
varying float vA;
varying float vS;
void main() {
  float x = 1.0 - vS * vS;                                     // soft across: brightest down the middle
  float a = vA * x * x;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uCol, a);
}`;

/** A trail's i-th point, oldest first, and past its points the head (where its emitter is this frame). */
const nth = (T, i) => (i < T.n ? T.pts[(T.s + i) % CAP] : T.head);

export class Smoke {
  constructor(parent, trails, { reduced = false } = {}) {
    this.n = trails;
    this.reduced = reduced;
    // Each trail's points are a ring of CAP kept in place (`s` the oldest, `n` how many), and `head` is where its
    // emitter is this frame: nothing is made after this, frame to frame.
    const pt = () => ({ x: 0, y: 0, z: 0, t: 0, k: 0 });
    this.trails = Array.from({ length: trails }, () => ({ pts: Array.from({ length: CAP }, pt), s: 0, n: 0, on: false, head: pt(), has: false }));
    const V = trails * (CAP + 1) * 2;
    this.pos = new Float32Array(V * 3); this.dir = new Float32Array(V * 3);
    this.t = new Float32Array(V).fill(-1e4); this.k = new Float32Array(V);
    const side = new Float32Array(V);
    for (let i = 0; i < V; i++) side[i] = i % 2 ? 1 : -1;
    const idx = [];
    for (let j = 0; j < trails; j++) {
      const b = j * (CAP + 1) * 2;
      for (let i = 0; i < CAP; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    const attr = (name, arr, size, dyn = true) => { const A = new THREE.BufferAttribute(arr, size); if (dyn) A.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, A); };
    attr('position', this.pos, 3); attr('aDir', this.dir, 3); attr('aT', this.t, 1); attr('aK', this.k, 1); attr('aSide', side, 1, false);
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uCol: { value: new THREE.Color(0xe4e9f2) },
        // (Reduced motion: a short trail that keeps its shape and stays where it was left.)
        uLife: { value: reduced ? 0.5 : 2.2 }, uDrop: { value: reduced ? 0 : 0.35 },
        uW0: { value: 0.05 }, uW1: { value: reduced ? 0.07 : 0.42 },
      },
      vertexShader: VERT, fragmentShader: FRAG,
      // (one pass, both faces: a flat ribbon has no back to draw first)
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    parent.add(this.mesh);
    this.life = this.mat.uniforms.uLife.value;
    this.now = 0;
  }

  puff(i, x, y, z, k = 0.5) {
    const T = this.trails[i], P = T.pts, last = T.n ? P[(T.s + T.n - 1) % CAP] : null, h = T.head;
    T.on = T.has = true;
    h.x = x; h.y = y; h.z = z; h.t = this.now; h.k = k;
    if (!last || this.now - last.t >= EVERY || (x - last.x) ** 2 + (y - last.y) ** 2 + (z - last.z) ** 2 >= SPACE * SPACE) {
      if (T.n === CAP) { T.s = (T.s + 1) % CAP; T.n--; }
      const q = P[(T.s + T.n) % CAP];
      q.x = x; q.y = y; q.z = z; q.t = this.now; q.k = k;
      T.n++;
    }
  }

  stop(i) { const T = this.trails[i]; T.on = false; T.has = false; }

  /** Trail i starts over (another emitter takes it: nothing of the last one's is joined to the next one's). */
  reset(i) { const T = this.trails[i]; T.s = T.n = 0; T.on = T.has = false; }

  step(t) {
    this.now = t;
    this.mat.uniforms.uTime.value = t;
    const { pos, dir, life } = this;
    for (let j = 0; j < this.n; j++) {
      const T = this.trails[j];
      // What is still to be seen: the points younger than a trail's life, and where the emitter is now.
      while (T.n && t - T.pts[T.s].t > life) { T.s = (T.s + 1) % CAP; T.n--; }
      // (The points in order, oldest first, then the head: the i-th of them.)
      const base = j * (CAP + 1) * 2;
      const n = Math.min(T.n + (T.has ? 1 : 0), CAP + 1);
      for (let i = 0; i < CAP + 1; i++) {
        const q = n ? nth(T, Math.min(i, n - 1)) : null;
        for (let s = 0; s < 2; s++) {
          const v = base + i * 2 + s, o = v * 3;
          if (!q) { this.t[v] = -1e4; continue; }
          pos[o] = q.x; pos[o + 1] = q.y; pos[o + 2] = q.z;
          // Along the trail here: from the point before to the point after.
          const a = nth(T, Math.max(0, Math.min(i, n - 1) - 1)), b = nth(T, Math.min(n - 1, i + 1));
          dir[o] = b.x - a.x; dir[o + 1] = b.y - a.y; dir[o + 2] = b.z - a.z;
          // (Past the last real point the strip folds onto it, unseen.)
          this.t[v] = i < n ? q.t : -1e4;
          this.k[v] = q.k;
        }
      }
    }
    const at = this.mesh.geometry.attributes;
    at.position.needsUpdate = at.aDir.needsUpdate = at.aT.needsUpdate = at.aK.needsUpdate = true;
  }

  clear() {
    for (const T of this.trails) { T.s = T.n = 0; T.on = T.has = false; }
    this.t.fill(-1e4);
    this.mesh.geometry.attributes.aT.needsUpdate = true;
  }
}
