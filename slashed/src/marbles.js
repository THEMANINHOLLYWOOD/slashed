// Wrapped — steel balls loose about Story's mountain, the pinball's own, for feet and wheels to knock about.
//
// They lie about each stop's page and the ground round it, a dozen or so, and more turn up wherever the visitor
// roams. Each is a real thing: it sits on whatever is under it (the page, a stack's top, the line's deck: terrain.js
// `top`), rolls down off what it is on, drops off an edge and bounces when it lands, glances off a stack's side or a
// card standing on the page, and knocks into the others. The visitor's feet push it on as it walks into it and kick
// it as it runs (and a landing sends the near ones skittering); the train shoves aside or carries off any that lie in
// its way; whatever the visitor rides (vehicles.js) does as its feet would, harder. Rolling, a ball turns as it goes.
//
// All in the world's terms (K.root). Balls nobody is near and that have come to rest sleep, and cost nothing.

import * as THREE from 'three';

const R = 0.026;                 // a ball's radius (the figure stands about 0.36)
const G = 6.4;                   // as the figure falls (walker.js)
const MAX = 140;                 // balls in all
const PER = 12;                  // laid about a stop the first time someone stands there
const NEAR = 9;                  // what is further than this from the visitor and at rest stays asleep
const FOOT = 0.06;               // how near a foot has to come to move one
const STEP = 0.03;               // a ledge taller than this over a ball is a wall to it

/** A seeded little generator, so a stop's balls lie where they did the last time. */
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function marbles(K, st) {
  if (!st.ground || !st.fig) return null;
  const T = st.ground, F = st.fig;
  const geo = new THREE.SphereGeometry(R, 20, 14);
  const mat = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 1, roughness: 0.16, envMapIntensity: 1.2 });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.count = 0; mesh.castShadow = true; mesh.frustumCulled = false;
  K.root.add(mesh);

  const P = new Float32Array(MAX * 3), V = new Float32Array(MAX * 3), Q = [], awake = new Uint8Array(MAX), rest = new Float32Array(MAX);
  let n = 0;
  const seeded = new Set(), spots = [];
  const M = new THREE.Matrix4(), S1 = new THREE.Vector3(1, 1, 1), AX = new THREE.Vector3(), QR = new THREE.Quaternion(), V3 = new THREE.Vector3();

  const place = (k) => { mesh.setMatrixAt(k, M.compose(V3.set(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]), Q[k], S1)); mesh.instanceMatrix.needsUpdate = true; };
  const wake = (k) => { awake[k] = 1; rest[k] = 0; };
  const add = (x, z, y = null) => {
    if (n >= MAX) return -1;
    const k = n++;
    P[k * 3] = x; P[k * 3 + 1] = (y ?? T.top(x, z)) + R; P[k * 3 + 2] = z;
    V[k * 3] = V[k * 3 + 1] = V[k * 3 + 2] = 0;
    Q[k] = new THREE.Quaternion().setFromEuler(new THREE.Euler(k * 1.3, k * 0.7, k * 2.1));
    wake(k);
    mesh.count = n;
    place(k);
    return k;
  };

  /** A card standing on the page of the stop the visitor is at, at (x, z) in the world's terms (and near its height). */
  const standing = (x, z, y) => {
    if (F.i < 0 || !F.grid || !F.shut) return false;
    const o = st.site[F.i];
    if (Math.abs(y - o.y) > 1.2) return false;
    const dx = x - o.x, dz = z - o.z, c = Math.cos(o.psi), s = Math.sin(o.psi);
    return F.shut(dx * c - dz * s, dx * s + dz * c);
  };
  /** A dozen about stop i: on its page (between the cards, not inside one) and on the ground in front of it. */
  const seed = (i) => {
    if (seeded.has(i)) return;
    seeded.add(i);
    const o = st.site[i], c = Math.cos(o.psi), s = Math.sin(o.psi), r = rng(i * 7919 + 17);
    let laid = 0;
    for (let tries = 0; laid < PER && tries < PER * 8; tries++) {
      const lx = (r() * 2 - 1) * 3.0, lz = -3.4 + r() * 4.6;
      if (lz > -0.5 && lz < 0.45) continue;                         // (not on the line itself)
      const x = o.x + lx * c + lz * s, z = o.z - lx * s + lz * c;
      if (standing(x, z, o.y)) continue;
      add(x, z);
      laid++;
    }
    spots.push([o.x, o.z]);
  };
  /** A few more wherever the visitor has roamed a way from where any were laid. */
  const scatter = (x, z) => {
    for (const [sx, sz] of spots) if ((sx - x) ** 2 + (sz - z) ** 2 < 25) return;
    spots.push([x, z]);
    const r = rng(Math.floor(x * 13) * 31 + Math.floor(z * 7));
    for (let j = 0; j < 4; j++) { const a = r() * Math.PI * 2, d = 1 + r() * 2.5; add(x + Math.cos(a) * d, z + Math.sin(a) * d); }
  };

  // The train's cars, to shove with: their outlines in their own terms (measured once) and how each was moving.
  let cars = null;
  const carInv = new THREE.Matrix4(), CL = new THREE.Vector3();
  const measure = () => {
    cars = st.cars.map((car) => {
      const b = new THREE.Box3(), inv = new THREE.Matrix4();
      car.updateMatrixWorld(true);
      inv.copy(car.matrixWorld).invert();
      car.traverse((m) => {
        if (!m.isMesh || !m.geometry) return;
        for (let p = m; p && p !== car; p = p.parent) if (p === F.fig.root) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        b.union(new THREE.Box3().copy(m.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
      });
      b.min.y = Math.max(b.min.y, -0.02);
      return { b, last: car.position.clone(), v: new THREE.Vector3() };
    });
  };

  /** Where the visitor's feet are in the world's terms, and how they are going (not when it is aboard). */
  const feet = { x: 0, y: 0, z: 0, vx: 0, vz: 0, v: 0, r: FOOT, ok: false };
  const findFeet = () => {
    feet.ok = false;
    if (F.mode !== 'out' || F.i < 0) return;
    const o = st.site[F.i], W = F.toWorld(F.x, F.z), c = Math.cos(o.psi), s = Math.sin(o.psi);
    feet.x = W[0]; feet.z = W[1]; feet.y = o.y + F.y;
    const vx = F.vx || 0, vz = F.vz || 0;
    feet.vx = vx * c + vz * s; feet.vz = -vx * s + vz * c;
    feet.v = Math.hypot(feet.vx, feet.vz);
    feet.r = F.ride ? 0.14 : FOOT;
    feet.ok = true;
  };

  const step = (k, dt) => {
    const i3 = k * 3;
    const x = P[i3], y = P[i3 + 1], z = P[i3 + 2];
    let vx = V[i3], vy = V[i3 + 1], vz = V[i3 + 2];
    const g0 = T.top(x, z), onGround = y - R <= g0 + 0.002;
    // Down the slope of what it lies on (the stacks are level; the line's deck runs downhill), and rolling friction.
    if (onGround) {
      const e = 0.04, gx = (T.top(x + e, z) - T.top(x - e, z)) / (2 * e), gz = (T.top(x, z + e) - T.top(x, z - e)) / (2 * e);
      if (Math.abs(gx) < 0.6) vx -= gx * G * 0.7 * dt;
      if (Math.abs(gz) < 0.6) vz -= gz * G * 0.7 * dt;
      const f = Math.exp(-0.9 * dt); vx *= f; vz *= f;
    } else vy -= G * dt;
    let nx = x + vx * dt, nz = z + vz * dt;
    // A ledge taller than a ball is a wall to it: it glances off, losing some of its way.
    const wallAt = (px, pz) => T.top(px, pz) > y - R + STEP || standing(px, pz, y);
    if (wallAt(nx, nz)) {
      const bx = wallAt(nx, z), bz = wallAt(x, nz);
      if (bx || !bz) { vx = -vx * 0.45; nx = x; }
      if (bz || !bx) { vz = -vz * 0.45; nz = z; }
    }
    let ny = y + vy * dt;
    const g = T.top(nx, nz);
    if (ny - R <= g) {
      ny = g + R;
      if (vy < -0.6) { vy = -vy * 0.38; vx *= 0.85; vz *= 0.85; } else vy = 0;
    }
    // Rolling: it turns about the level axis across its way, as far as it has gone over its radius.
    const d = Math.hypot(nx - x, nz - z);
    if (d > 1e-5 && onGround) { AX.set(nz - z, 0, -(nx - x)).normalize(); Q[k].premultiply(QR.setFromAxisAngle(AX, d / R)); }
    P[i3] = nx; P[i3 + 1] = ny; P[i3 + 2] = nz; V[i3] = vx; V[i3 + 1] = vy; V[i3 + 2] = vz;
    // At rest a moment: asleep.
    if (Math.abs(vx) + Math.abs(vz) + Math.abs(vy) < 0.02 && ny - R <= g + 0.003) { if ((rest[k] += dt) > 0.6) { awake[k] = 0; V[i3] = V[i3 + 1] = V[i3 + 2] = 0; } }
    else rest[k] = 0;
  };

  /** A pair of feet `ft` (in the world's terms, as `feet`) among the balls: pushed, kicked, and scattered by a landing. */
  const kick = (ft, land, ride) => {
    for (let k = 0; k < n; k++) {
      const i3 = k * 3, dx = P[i3] - ft.x, dz = P[i3 + 2] - ft.z, dy = P[i3 + 1] - R - ft.y;
      if (Math.abs(dx) > 0.6 || Math.abs(dz) > 0.6 || dy < -0.06 || dy > 0.15) continue;
      const d = Math.hypot(dx, dz) || 1e-4;
      if (land > 0.8 && d < 0.4) {                                // a landing: what lies near skitters off
        const kk = land * 0.5 * (1 - d / 0.4);
        V[i3] += (dx / d) * kk; V[i3 + 2] += (dz / d) * kk; V[i3 + 1] += kk * 0.6; wake(k);
      }
      const reach = (ft.r || FOOT) + R;
      if (d < reach) {
        const nx = dx / d, nz = dz / d;
        P[i3] = ft.x + nx * reach; P[i3 + 2] = ft.z + nz * reach;
        const along = ft.vx * nx + ft.vz * nz, hard = ft.v > 0.8 || ride ? 1.6 : 1.15;
        if (along > 0) { V[i3] += nx * along * hard + ft.vx * 0.3; V[i3 + 2] += nz * along * hard + ft.vz * 0.3; }
        if (ft.v > 0.8 || (ride && ft.v > 0.4)) V[i3 + 1] = Math.max(V[i3 + 1], 0.35 * ft.v);
        wake(k);
      }
    }
  };

  return {
    get count() { return n; },
    P, V, awake, R,
    add, wake,
    update(S, st2, dt) {
      if (!(dt > 0)) return;
      dt = Math.min(dt, 1 / 30);
      findFeet();
      if (feet.ok) { seed(F.i); if (F.roam) scatter(feet.x, feet.z); }
      // The train: how far each car went; any ball it meets is put out of it (onto the roof or out to the side) and
      // sent on as fast as it was going.
      if (!cars && st.cars && st.cars.length) measure();
      if (cars) {
        K.root.updateMatrixWorld();
        cars.forEach((c, j) => {
          const car = st.cars[j];
          c.v.copy(car.position).sub(c.last).divideScalar(dt); c.last.copy(car.position);
          if (car.parent !== K.root) return;
          carInv.copy(car.matrix).invert();
          const b = c.b, sp = c.v.length();
          for (let k = 0; k < n; k++) {
            const i3 = k * 3;
            if (Math.abs(P[i3] - car.position.x) > 2.2 || Math.abs(P[i3 + 2] - car.position.z) > 2.2 || Math.abs(P[i3 + 1] - car.position.y) > 1.2) continue;
            CL.set(P[i3], P[i3 + 1], P[i3 + 2]).applyMatrix4(carInv);
            if (CL.x < b.min.x - R || CL.x > b.max.x + R || CL.y < b.min.y - R || CL.y > b.max.y + R || CL.z < b.min.z - R || CL.z > b.max.z + R) continue;
            const up = b.max.y + R - CL.y, sideP = b.max.z + R - CL.z, sideN = CL.z - (b.min.z - R), roof = up < Math.min(sideP, sideN) && up < 0.08;
            if (roof) CL.y = b.max.y + R;
            else if (sideP < sideN) CL.z = b.max.z + R + 0.002; else CL.z = b.min.z - R - 0.002;
            CL.applyMatrix4(car.matrix);
            P[i3] = CL.x; P[i3 + 1] = Math.max(CL.y, P[i3 + 1]); P[i3 + 2] = CL.z;
            if (sp > 0.02 && !roof) {
              const ox = P[i3] - car.position.x, oz = P[i3 + 2] - car.position.z, ol = Math.hypot(ox, oz) || 1;
              V[i3] = c.v.x * 1.1 + (ox / ol) * sp * 0.5; V[i3 + 2] = c.v.z * 1.1 + (oz / ol) * sp * 0.5; V[i3 + 1] = Math.max(V[i3 + 1], 0.25 * sp);
            } else if (sp > 0.02) { V[i3] = c.v.x; V[i3 + 2] = c.v.z; }        // (riding on the roof, carried along)
            else if (!roof) { V[i3] *= -0.4; V[i3 + 2] *= -0.4; }
            wake(k);
          }
        });
      }
      // Feet (or the wheels of what it rides): walked into, a ball is pushed on ahead; run into, it is kicked. The
      // party's too (court.js keeps where theirs are: `st.crowd`), so a ball one of them kicks goes here as well.
      if (feet.ok) {
        const land = F.landed && F.landed.t === 0 ? F.landed.v : 0;
        if (F.landed) F.landed.t += dt;
        kick(feet, land, !!F.ride);
      }
      if (st.crowd) for (const c of st.crowd) { if (st.site[c.i]) { seed(c.i); kick(c, c.land || 0, !!c.ride); c.land = 0; } }
      // Each one awake (and near enough to matter), in two half steps.
      for (let k = 0; k < n; k++) {
        if (!awake[k]) continue;
        const i3 = k * 3;
        if (feet.ok && (P[i3] - feet.x) ** 2 + (P[i3 + 2] - feet.z) ** 2 > NEAR * NEAR && rest[k] > 0.2) { awake[k] = 0; continue; }
        step(k, dt * 0.5); step(k, dt * 0.5);
      }
      // Into each other: apart, and an even trade of their speeds along the line between them.
      for (let a = 0; a < n; a++) {
        const a3 = a * 3;
        for (let b = a + 1; b < n; b++) {
          if (!awake[a] && !awake[b]) continue;
          const b3 = b * 3, dx = P[b3] - P[a3], dy = P[b3 + 1] - P[a3 + 1], dz = P[b3 + 2] - P[a3 + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= 4 * R * R || d2 < 1e-10) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (2 * R - d) / 2;
          P[a3] -= nx * push; P[a3 + 1] -= ny * push * 0.5; P[a3 + 2] -= nz * push;
          P[b3] += nx * push; P[b3 + 1] += ny * push * 0.5; P[b3 + 2] += nz * push;
          const rv = (V[b3] - V[a3]) * nx + (V[b3 + 1] - V[a3 + 1]) * ny + (V[b3 + 2] - V[a3 + 2]) * nz;
          if (rv < 0) {
            const j = -rv * 0.92;
            V[a3] -= nx * j; V[a3 + 1] -= ny * j; V[a3 + 2] -= nz * j;
            V[b3] += nx * j; V[b3 + 1] += ny * j; V[b3 + 2] += nz * j;
          }
          wake(a); wake(b);
        }
      }
      for (let k = 0; k < n; k++) if (awake[k]) place(k);
    },
    dispose() { K.root.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}
