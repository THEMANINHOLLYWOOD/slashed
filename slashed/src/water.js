// Slashed — water, for the flight: silver rivers down the valleys, each from a waterfall off the mountains round the
// edge of the map, into a still tarn on a valley floor.
//
//   const map = waterMap(base)        the courses, laid once from the map's own ground (`base(x, z)`, flight.js):
//     map.cut(x, z, h)                the ground at x, z (h: `base` there) with the channels, gorges and tarns cut in
//     map.at(x, z)                    the water's surface at x, z, or -Infinity where it is dry
//     map.wet(x, z, r)                whether there is water within about r metres (no tree stands there)
//   const W = new Water(parent, map, { touch, reduced, moon })
//     W.at(x, z)                      (map.at)
//     W.step(dt, t, fire)             once a frame: the water flows, and mist rises at the foot of each fall (blaze.js)
//
// How a river is laid: it comes over a lip high on a mountain's inner face and down a steep face into a gorge cut back
// into the mountain, then runs down its valley, always the lowest way on toward its tarn, never uphill, and never standing
// higher than the ground at its banks (its surface is kept under the lowest of the ground beside it). The ground is
// cut along it with a smooth minimum, so the banks fold down into the channel like the rest of the card.
//
// How it is drawn: every river and tarn is one mesh (one draw), the falls one more; no lights of its own, no shadows.
// Silver, never blue: dark steel that takes the sky's light at a low angle and the moon's in glints carried down the
// stream (its normals move with the flow), thin bright lines of current, and white water at the foot of each fall.
// Removable with flight.js (its lines there are marked "water").

import * as THREE from 'three';
import { VAPOUR, PLAIN } from './blaze.js';

// Where each river falls from (degrees round the ring of mountains: x = cos a, z = sin a), and the valley floor it
// runs down to (its tarn's middle).
const COURSES = [
  { a: 165, to: [-70, 6] },
  { a: 90, to: [-2, 76] },
  { a: 16, to: [70, 24] },
  { a: 300, to: [6, -62] },
];
const LIP = 12;          // the lip: where, coming in over the mountains, the ground first stands no higher than this
const DROP = 6.5;        // the fall, at the least
const RUN = 4.5;         // how far out from the lip the fall comes down (its face: steep, and no steeper than the
                         // ground's own points, 2.5 m apart, can fold to, so the water never stands out over thin air)
const BACK = 3;          // the notch the water comes over, cut back into the mountain behind the lip
const WIDE = 5;          // a river's bed, across (its water runs a little way under each bank)
const STREAM = 3.4;      // … and the notch's, at the lip
const OVER = 0.5;        // the fall's sheet starts this far back from the lip, in the notch
const UNDER = 2.5;       // … this far (up the bank, where the ground is above it whatever its points)
const TARN = 9;          // a tarn's radius, about
const SLOPE = 1.1;       // how steeply the banks rise from the bed
const SOFT = 1.2;        // how far the cut is eased into the ground round it (a smooth minimum)
const STEP = 2;          // the spacing of a river's points (m)
const GRID = 1, SPAN = 142, NG = Math.round((2 * SPAN) / GRID) + 1;
const FAR = 1e4;         // (no cut here)

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** The courses, the cut and the water's surface, from the ground they are laid over. */
export function waterMap(base) {
  const cut = new Float32Array(NG * NG).fill(FAR);
  const lvl = new Float32Array(NG * NG).fill(NaN);
  const near = new Float32Array(NG * NG).fill(FAR);           // (how far the nearest river's line is: its water wins)
  const cell = (x, z) => [Math.round((x + SPAN) / GRID), Math.round((z + SPAN) / GRID)];
  const rivers = [], tarns = [], falls = [];

  // A river's surface at a point: never above the lowest ground across it (its middle and just past each bank).
  const lowAcross = (x, z, nx, nz) => {
    const o = WIDE / 2 + UNDER + 0.4;
    return Math.min(base(x, z), base(x + nx * o, z + nz * o), base(x - nx * o, z - nz * o));
  };

  for (const C of COURSES) {
    const t = (C.a * Math.PI) / 180, dx = Math.cos(t), dz = Math.sin(t);
    // The lip: coming in from behind the mountains, the first place the ground is no higher than LIP.
    let rl = 140;
    while (rl > 96 && base(dx * rl, dz * rl) > LIP) rl -= 0.5;
    // The stream above it, back over the mountain (falling all the way to the lip).
    const up = [];
    for (let s = BACK; s >= 0; s -= STEP) up.push([dx * (rl + s), dz * (rl + s)]);
    // Its tarn: an uneven round on the valley floor, its surface under the lowest of the ground round its shore.
    const ph = C.a * 0.37;
    const R = (th) => TARN * (1 + 0.16 * Math.sin(3 * th + ph) + 0.08 * Math.sin(5 * th + 2 * ph));
    let L = Infinity;
    for (let k = 0; k < 32; k++) { const th = (k / 32) * Math.PI * 2, r = R(th) + 1.2; L = Math.min(L, base(C.to[0] + Math.cos(th) * r, C.to[1] + Math.sin(th) * r)); }
    L -= 0.3;
    const T = { x: C.to[0], z: C.to[1], R, L };
    tarns.push(T);
    // Down from the foot of the fall: always on the lowest way toward the tarn (a little of the way ahead weighs too),
    // never turning back on itself.
    const foot = [dx * (rl - RUN), dz * (rl - RUN)];
    let px = foot[0], pz = foot[1], hd = Math.atan2(-dz, -dx);
    const down = [[px, pz]];
    for (let k = 0; k < 160; k++) {
      const tx = T.x - px, tz = T.z - pz, d = Math.hypot(tx, tz);
      if (d < R(Math.atan2(pz - T.z, px - T.x)) * 0.55) break;
      const b = Math.atan2(tz, tx);
      let best = hd, bc = Infinity;
      for (let j = -6; j <= 6; j++) {
        const g = hd + j * 0.1, ahead = Math.cos(g - b);
        if (ahead < 0.25) continue;
        const c = base(px + Math.cos(g) * 3, pz + Math.sin(g) * 3) + 0.6 * base(px + Math.cos(g) * 8, pz + Math.sin(g) * 8) + 2.4 * (1 - ahead);
        if (c < bc) { bc = c; best = g; }
      }
      hd = best;
      px += Math.cos(hd) * 2.5; pz += Math.sin(hd) * 2.5;
      down.push([px, pz]);
    }
    // Eased (Chaikin, twice), keeping its first point at the foot of the fall, then set out every STEP metres.
    let path = down;
    for (let it = 0; it < 2; it++) {
      const o = [path[0]];
      for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i], [bx, bz] = path[i + 1];
        o.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz], [0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz]);
      }
      o.push(path[path.length - 1]);
      path = o;
    }
    const even = (P) => {
      const out = [P[0]];
      let carry = 0;
      for (let i = 0; i < P.length - 1; i++) {
        const [ax, az] = P[i], [bx, bz] = P[i + 1], l = Math.hypot(bx - ax, bz - az);
        let s = STEP - carry;
        while (s <= l) { out.push([ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l]); s += STEP; }
        carry = l - (s - STEP);
      }
      return out;
    };
    path = even(path);
    // Its surface, all the way: the stream above the lip, the lip, the fall, and down to the tarn.
    const level = (P, start) => {
      const out = [];
      let w = start;
      for (let i = 0; i < P.length; i++) {
        const [x, z] = P[i], [ax, az] = P[Math.max(0, i - 1)], [bx, bz] = P[Math.min(P.length - 1, i + 1)];
        let nx = -(bz - az), nz = bx - ax;
        const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        w = Math.min(w - (i ? 0.004 * STEP : 0), lowAcross(x, z, nx, nz) - 0.35);
        out.push(w);
      }
      return out;
    };
    const upW = level(up, Infinity);
    const lipW = upW[upW.length - 1];
    const fW = Math.min(lipW - DROP, lowAcross(foot[0], foot[1], dz, -dx) - 0.35);
    const downW = level(path, fW).map((w) => Math.max(w, L + 0.02));
    // (Its last stretch runs in under the tarn's own surface, to just past its shore, and stops there.)
    let end = path.length;
    for (let i = 0; i < path.length; i++) {
      const [x, z] = path[i], th = Math.atan2(z - T.z, x - T.x);
      if (Math.hypot(x - T.x, z - T.z) < R(th) + 1) { end = Math.min(path.length, i + 1); break; }
    }
    for (let i = Math.max(0, end - 2); i < end; i++) downW[i] = Math.min(downW[i], L - 0.04);
    const river = { up, upW, path: path.slice(0, end), w: downW.slice(0, end), tarn: T };
    rivers.push(river);
    falls.push({ lip: [dx * rl, dz * rl], foot, top: lipW, bottom: fW, dir: [-dx, -dz] });

    // ---- cut into the grid: every stretch's channel (the fall's too, a sheer step), and where its water stands
    const lay = (P, Wv, wet, wide) => {
      for (let i = 0; i < P.length - 1; i++) seg(P[i], P[i + 1], Wv[i], Wv[i + 1], wet, wide);
    };
    const seg = ([ax, az], [bx, bz], wa, wb, wet, wide = WIDE) => {
      const reach = wide / 2 + 12;
      const [i0, j0] = cell(Math.min(ax, bx) - reach, Math.min(az, bz) - reach);
      const [i1, j1] = cell(Math.max(ax, bx) + reach, Math.max(az, bz) + reach);
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1;
      for (let j = Math.max(0, j0); j <= Math.min(NG - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(NG - 1, i1); i++) {
          const x = i * GRID - SPAN, z = j * GRID - SPAN;
          const u = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / L2));
          const d = Math.hypot(x - (ax + ex * u), z - (az + ez * u));
          if (d > reach) continue;
          const w = wa + (wb - wa) * u, k = j * NG + i;
          cut[k] = Math.min(cut[k], w - 0.6 + Math.max(0, d - wide / 2) * SLOPE);
          if (wet && d < wide / 2 + UNDER && d < near[k]) { near[k] = d; lvl[k] = w; }
        }
      }
    };
    lay(up, upW, false, STREAM);
    seg([dx * rl, dz * rl], foot, lipW, fW, false);
    lay(path, downW, true);
  }
  // ---- the tarns
  for (const T of tarns) {
    const reach = TARN * 1.4 + 12;
    const [i0, j0] = cell(T.x - reach, T.z - reach), [i1, j1] = cell(T.x + reach, T.z + reach);
    for (let j = Math.max(0, j0); j <= Math.min(NG - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(NG - 1, i1); i++) {
        const x = i * GRID - SPAN, z = j * GRID - SPAN, r = Math.hypot(x - T.x, z - T.z), rr = T.R(Math.atan2(z - T.z, x - T.x));
        const k = j * NG + i;
        cut[k] = Math.min(cut[k], T.L - 0.8 + Math.max(0, r - rr) * SLOPE * 0.8);
        if (r < rr + 1.5) lvl[k] = Number.isNaN(lvl[k]) ? T.L : Math.max(lvl[k], T.L);
      }
    }
  }

  const sample = (x, z) => {
    const fx = (x + SPAN) / GRID, fz = (z + SPAN) / GRID;
    if (fx < 0 || fz < 0 || fx >= NG - 1 || fz >= NG - 1) return FAR;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NG + i;
    return (cut[k] * (1 - u) + cut[k + 1] * u) * (1 - v) + (cut[k + NG] * (1 - u) + cut[k + NG + 1] * u) * v;
  };
  const at = (x, z) => {
    const i = Math.round((x + SPAN) / GRID), j = Math.round((z + SPAN) / GRID);
    if (i < 0 || j < 0 || i >= NG || j >= NG) return -Infinity;
    const w = lvl[j * NG + i];
    return Number.isNaN(w) ? -Infinity : w;
  };
  return {
    rivers, tarns, falls,
    cut(x, z, h) { const c = sample(x, z); return c >= FAR * 0.5 ? h : smin(h, c, SOFT); },
    at,
    wet(x, z, r = 2) { for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (at(x + ox, z + oz) > -Infinity) return true; return false; },
  };
}

// ---------------------------------------------------------------- drawn

const W_VERT = /* glsl */ `
attribute float aF;
attribute float aU;
attribute float aK;
attribute float aFoam;
varying vec3 vW;
varying float vF, vU, vK, vFoam;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vF = aF; vU = aU; vK = aK; vFoam = aFoam;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const W_FRAG = /* glsl */ `
uniform float uTime, uFlow;
uniform vec3 uMoon;
varying vec3 vW;
varying float vF, vU, vK, vFoam;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float t = uTime, river = 1.0 - vK;
  // The surface's slope, moving: carried down the stream along a river (its own along-and-across), drifting on a tarn.
  vec2 q = mix(vW.xz * 0.45, vec2(vU * 2.6, vF * 0.9), river);
  float sp = mix(0.12, uFlow, river);
  float a = sin(q.y * 2.1 - t * sp * 2.7 + sin(q.x * 1.7 + q.y * 0.37) * 1.4);
  float b = sin(q.y * 4.3 - t * sp * 4.6 + q.x * 2.3 + 1.7);
  float c = sin(q.x * 3.1 + q.y * 0.8 - t * sp * 1.3 + 0.6);
  vec3 n = normalize(vec3((a * 0.55 + c * 0.3) * 0.11, 1.0, (b * 0.45 + a * 0.2) * 0.11));
  float fr = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 R = reflect(-V, n);
  float m = max(dot(R, uMoon), 0.0);
  float glint = pow(m, 220.0) * 2.4 + pow(m, 24.0) * 0.07;
  // Lines of current, carried down: thin lanes that wander a little, broken into dashes, brightest mid-stream.
  float lane = vU * 2.2 + 0.45 * sin(vF * 0.17 + vU * 2.0) + 0.2 * sin(vF * 0.41 + 1.3);
  float li = floor(lane), h = fract(sin(li * 12.9898 + 4.1) * 43758.5453);
  float thin = smoothstep(0.07, 0.0, abs(fract(lane) - 0.5 + 0.2 * (h - 0.5)));
  float f2 = vF * (0.35 + 0.3 * h) - t * uFlow * (1.4 + 0.8 * h) + h * 19.0;
  float dash = smoothstep(0.82, 1.0, sin(f2)) * smoothstep(-0.2, 0.6, sin(f2 * 0.31 + h * 7.0));   // (now and then)
  float line = thin * dash * (1.0 - vU * vU) * river;
  // (From above it is the sky's dark it shows, but a sheen of silver still: it reads as water from any height.)
  vec3 deep = vec3(0.03, 0.033, 0.04), sky = vec3(0.12, 0.13, 0.155);
  vec3 col = mix(deep, sky, 0.14 + 0.55 * fr) + vec3(0.92, 0.95, 1.0) * (glint + line * 0.07);
  // White water where a fall comes down, breaking up as it goes.
  float foam = vFoam * (0.55 + 0.45 * sin(vF * 3.1 - t * 6.0 + vU * 5.0));
  col = mix(col, vec3(0.26, 0.28, 0.32), clamp(foam, 0.0, 1.0) * 0.75);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const F_VERT = /* glsl */ `
attribute vec2 aUV;
varying vec2 vUv;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = aUV;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const F_FRAG = /* glsl */ `
uniform float uTime, uFlow;
varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>
void main() {
  float u = vUv.x, v = vUv.y;                                     // u across (-1 … 1), v down the fall (0 … 1)
  float edge = smoothstep(1.0, 0.62, abs(u));
  float n = sin(u * 23.0) * 0.45 + sin(u * 57.0 + 1.3) * 0.25 + sin(u * 9.0 + 2.1) * 0.6;
  float s = fract(v * 2.4 - uTime * uFlow * 1.05 + n);
  float streak = smoothstep(0.0, 0.12, s) * smoothstep(1.0, 0.5, s);
  float lip = smoothstep(0.1, 0.0, v), foot = smoothstep(0.72, 1.0, v);
  vec3 col = mix(vec3(0.09, 0.1, 0.12), vec3(0.5, 0.53, 0.58), clamp(streak * 0.62 + foot * 0.5 + lip * 0.3, 0.0, 1.0));
  float a = edge * clamp(0.45 + 0.35 * streak + foot * 0.3, 0.0, 1.0) * smoothstep(0.0, 0.14, v);   // (it comes over the lip)
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const MIST = [0.56, 0.59, 0.65], SPRAY = [0.82, 0.86, 0.93];
const FALL_W = 3.6;       // a fall's sheet, across

export class Water {
  constructor(parent, map, { touch = false, reduced = false, moon = new THREE.Vector3(0, 1, 0) } = {}) {
    this.map = map;
    this.reduced = reduced;
    this.rate = touch ? 0.45 : 1;                                     // (less mist on a phone: its pool is smaller)
    const flow = reduced ? 0.5 : 1.4;

    // ---- every river and tarn: one mesh
    const P = [], F = [], U = [], Kd = [], Fo = [], I = [];
    const ribbon = (pts, ws, foamAt, half = WIDE / 2 + UNDER) => {
      let s = 0;
      const base = P.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i], [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
        let nx = -(bz - az), nz = bx - ax;
        const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        if (i) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
        const h = half, foam = foamAt == null ? 0 : Math.exp(-Math.abs(s - foamAt) / 3.2);
        for (const side of [-1, 1]) { P.push(x + nx * h * side, ws[i], z + nz * h * side); F.push(s); U.push(side); Kd.push(0); Fo.push(foam); }
        if (i) { const o = base + (i - 1) * 2; I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      }
    };
    for (const r of map.rivers) {
      ribbon(r.path, r.w, 0);                                       // (white water at the foot of its fall)
    }
    for (const T of map.tarns) {
      const c = P.length / 3, n = 48;
      P.push(T.x, T.L, T.z); F.push(0); U.push(0); Kd.push(1); Fo.push(0);
      for (let k = 0; k < n; k++) {
        const th = (k / n) * Math.PI * 2, r = T.R(th) + 1.5;
        P.push(T.x + Math.cos(th) * r, T.L, T.z + Math.sin(th) * r); F.push(0); U.push(1); Kd.push(1); Fo.push(0);
        I.push(c, c + 1 + ((k + 1) % n), c + 1 + k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 1));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 1));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(Kd, 1));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(Fo, 1));
    g.setIndex(I);
    g.computeBoundingSphere();
    this.u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uFlow: { value: flow }, uMoon: { value: moon.clone().normalize() } }]);
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: W_VERT, fragmentShader: W_FRAG, fog: true, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.renderOrder = 1;
    parent.add(this.mesh);

    // ---- the falls: one mesh, each a sheet that leaves its lip and comes down in an arc
    const fp = [], fu = [], fi = [];
    const ROWS = 12, COLS = 5;
    for (const f of map.falls) {
      const o = fp.length / 3, [dx, dz] = f.dir, nx = -dz, nz = dx, drop = f.top - f.bottom;
      for (let r = 0; r <= ROWS; r++) {
        // (flat over the end of the stream's bed, then over the lip and down its face, standing a little out from it)
        const v = r / ROWS, run = -OVER + (OVER + RUN) * v, k = Math.max(0, run) / RUN;
        const y = f.top + 0.04 - drop * k + (0.1 + 0.3 * (1 - k) + 0.45 * Math.sin(Math.PI * k)) * Math.min(1, k * 6);
        for (let c = 0; c < COLS; c++) {
          const u = (c / (COLS - 1)) * 2 - 1, w = (FALL_W / 2) * (1 + 0.12 * v) * u;
          fp.push(f.lip[0] + dx * run + nx * w, y, f.lip[1] + dz * run + nz * w);
          fu.push(u, v);
          if (r && c) { const a = o + (r - 1) * COLS + c - 1; fi.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1); }
        }
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fg.setAttribute('aUV', new THREE.Float32BufferAttribute(fu, 2));
    fg.setIndex(fi);
    fg.computeBoundingSphere();
    this.fu = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uFlow: { value: flow } }]);
    this.fmat = new THREE.ShaderMaterial({ uniforms: this.fu, vertexShader: F_VERT, fragmentShader: F_FRAG, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.falls = new THREE.Mesh(fg, this.fmat);
    this.falls.renderOrder = 3;
    parent.add(this.falls);
    this.em = map.falls.map(() => 0);
  }

  at(x, z) { return this.map.at(x, z); }

  step(dt, t, fire) {
    this.u.uTime.value = t; this.fu.uTime.value = t;
    if (!fire) return;
    // Mist rising off the foot of each fall, and a little spray thrown up.
    const map = this.map;
    for (let i = 0; i < map.falls.length; i++) {
      const f = map.falls[i];
      this.em[i] += dt * 15 * this.rate;
      for (; this.em[i] >= 1; this.em[i]--) {
        const x = f.foot[0] + f.dir[0] * 0.6 + (Math.random() - 0.5) * 2.6, z = f.foot[1] + f.dir[1] * 0.6 + (Math.random() - 0.5) * 2.6;
        if (Math.random() < 0.7) fire.emit(x, f.bottom + 0.3, z, f.dir[0] * 0.8 + (Math.random() - 0.5) * 0.9, 0.35 + Math.random() * 0.6, f.dir[1] * 0.8 + (Math.random() - 0.5) * 0.9, 1.8 + Math.random() * 1.2, MIST, VAPOUR, 0.45, 0.8 + Math.random() * 0.7);
        else fire.emit(x, f.bottom + 0.2, z, (Math.random() - 0.5) * 2.2, 1.5 + Math.random() * 2.2, (Math.random() - 0.5) * 2.2, 0.6 + Math.random() * 0.4, SPRAY, PLAIN, -9.8, 0.05 + Math.random() * 0.03);
      }
    }
  }
}
