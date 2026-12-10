// 07 — Countries. A dark globe made of points of light, turned to the HQ; then
// an arc to every country that was paid, and the card itself flying the
// longest one. Once an arc is drawn its payments keep flowing along it, beads of
// light that leave HQ and ripple where they land; naming a place (the reel's
// beats, a row in the deep dive) turns the globe to it and lights its route.
//
// The continents come from sampling a public-domain-style land mask (the
// specular map that ships with three.js) at a few thousand evenly spread
// points. If it can't be loaded the globe is simply drawn without land.

import * as THREE from 'three';
import { TAU, AX, AY, lerp, clamp, smooth, damp, ease, span, dotTexture, glowMat, LIGHT_ONLY } from './kit.js';
import { num } from './util.js';
import * as G from './gold.js';
const { GOLD_LIGHT, hex } = G;

const R = 2.05;
const C = [0, 1.1, 0];
const LAND = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/earth_specular_2048.jpg';
const rad = (d) => (d * Math.PI) / 180;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const ma = new THREE.Matrix4();
const pr = {};

/** Latitude/longitude → a unit direction. Longitude 0 faces +z; east is +x. */
const dirOf = (lat, lon, out = new THREE.Vector3()) =>
  out.set(Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat)), Math.cos(rad(lat)) * Math.cos(rad(lon)));

function slerpDir(a, b, t, out) {
  const ang = a.angleTo(b);
  if (ang < 1e-5) return out.copy(a);
  const s = Math.sin(ang);
  return out.copy(a).multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(b, Math.sin(t * ang) / s);
}

function loadLand(K) {
  if (K.landAsked) return;
  K.landAsked = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = 720; c.height = 360;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, 720, 360);
      const px = g.getImageData(0, 0, 720, 360).data;
      const pts = [];
      const N = 15000, golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < N; i++) {
        const y = 1 - (2 * (i + 0.5)) / N;
        const r = Math.sqrt(1 - y * y), th = i * golden;
        const x = Math.sin(th) * r, z = Math.cos(th) * r;
        const lat = Math.asin(y), lon = Math.atan2(x, z);
        const u = Math.floor(((lon / TAU + 0.5) % 1) * 720), v = Math.floor((0.5 - lat / Math.PI) * 359.99);
        if (px[(v * 720 + u) * 4] < 46) pts.push(x * R * 1.002, y * R * 1.002, z * R * 1.002);   // dark in the mask = land
      }
      K.land.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      K.land.visible = true;
    } catch (err) { console.info('[slashed] globe drawn without land:', err.message); }
  };
  img.onerror = () => console.info('[slashed] globe drawn without land (mask unavailable)');
  img.src = LAND;
}

function build(S) {
  if (S.globeKit) return S.globeKit;
  const rig = new THREE.Group();
  rig.position.fromArray(C);
  const spin = new THREE.Group();
  rig.add(spin);
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(R, 72, 48),
    new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1, metalness: 0, envMapIntensity: 0.05 }),
  );
  spin.add(core);
  // A thin rim of air: brightest just inside the edge of a slightly larger ball.
  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 72, 48), new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vV;
      void main(){ float d = abs(dot(normalize(vN), normalize(vV))); float f = pow(1. - d, 4.2) * smoothstep(0., .3, d);
        gl_FragColor = vec4(vec3(.80, .86, 1.) * f * .5, 0.); }`,
    transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY,
  }));
  rig.add(air);
  const land = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    // (Sized for the long lens the shot is framed with: about a pixel and a half across on a phone.)
    size: 0.078, sizeAttenuation: true, map: dotTexture(32), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, color: new THREE.Color(0.82, 0.88, 1.0).multiplyScalar(2.1), fog: false,
  }));
  land.visible = false;
  land.frustumCulled = false;
  spin.add(land);
  const arcs = new THREE.Group();
  spin.add(arcs);
  S.world.add(rig);
  S.globeKit = { rig, spin, core, land, arcs, list: [] };
  return S.globeKit;
}

// The routes are made afresh each time the globe comes on. Their geometry is given back; their materials are only
// dropped, so that the programs they were drawn with are still compiled for the next ones (kit.js `disposeTree`):
// disposed, the first frame of every later visit compiled them all again.
function clearArcs(K) {
  for (const a of K.list) {
    K.arcs.remove(a.tube, a.dot, a.ring);
    a.tube.geometry.dispose();
  }
  if (K.hq) { K.arcs.remove(K.hq, K.hqRing); K.hq = null; }
  if (K.beads) { K.arcs.remove(K.beads); K.beads.geometry.dispose(); if (K.beads.material.map) K.beads.material.map.dispose(); K.beads = null; }
  K.list = [];
}

const dotGeo = new THREE.SphereGeometry(1, 16, 12);
const ringGeo = new THREE.RingGeometry(0.78, 1, 48);
const ZUP = new THREE.Vector3(0, 0, 1);
const GOLD = new THREE.Color().setRGB(...GOLD_LIGHT);            // the furthest route is the gold one; the rest are silver
const FAR = hex(G.GOLD);
const CREAM = new THREE.Color(0xb4bfd3);
const BEADS = 8;                                                  // the most payments in flight on one route at once

/** A ripple lying flat on the ground at `dir`. */
function ripple(dir, hex) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: new THREE.Color(hex), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  m.position.copy(dir).multiplyScalar(R * 1.003);
  m.quaternion.setFromUnitVectors(ZUP, dir);
  m.scale.setScalar(0.0001);
  return m;
}

/** Where the globe should face to show a place: on it if it is near home, else far enough round that it sits in view. */
function viewOf(st, arc, out) {
  const deg = (arc.ang * 180) / Math.PI;
  return slerpDir(st.hqDir, arc.to, deg <= 60 ? 0.5 : 1 - 30 / deg, out).normalize();
}

export const globe = {
  lens: { range: 1.9, near: 3, bloom: 0.7, streak: 0.6, fog: 0.016, haze: 0.7, par: 2, threshold: 0.55 },
  caption: [0, -1.8, 0.6, 0.8],
  setup(S, p) {
    const st = S.state, K = build(S);
    st.K = K;
    loadLand(K);
    clearArcs(K);
    K.rig.visible = true;
    const hq = dirOf(p.hq.lat, p.hq.lon);
    st.hqDir = hq;
    const places = p.countries;                                  // farthest first
    const far = places[0];
    K.hq = new THREE.Mesh(dotGeo, glowMat(0xf1f4ff, 3));
    K.hq.position.copy(hq).multiplyScalar(R * 1.004);
    K.hq.scale.setScalar(0.034);
    K.hqRing = ripple(hq, 0xf1f4ff);
    K.arcs.add(K.hq, K.hqRing);
    places.forEach((c, i) => {
      const to = dirOf(c.lat, c.lon);
      const ang = hq.angleTo(to);
      const lift = 0.1 + 0.42 * (ang / Math.PI);
      const pts = [];
      for (let k = 0; k <= 48; k++) {
        const t = k / 48;
        pts.push(slerpDir(hq, to, t, new THREE.Vector3()).multiplyScalar(R * (1.006 + lift * Math.sin(Math.PI * t))));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const isFar = c === far;
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 72, isFar ? 0.011 : 0.006, 6, false),
        glowMat(isFar ? FAR : 0xb4bfd3, isFar ? 3 : 1.15),
      );
      tube.geometry.setDrawRange(0, 0);
      const dot = new THREE.Mesh(dotGeo, glowMat(isFar ? FAR : 0xc6cfdf, isFar ? 3.4 : 2.2));
      dot.position.copy(to).multiplyScalar(R * 1.004);
      dot.scale.setScalar(0.0001);
      const ring = ripple(to, isFar ? FAR : 0xb4bfd3);
      K.arcs.add(tube, dot, ring);
      K.list.push({
        c, to, ang, curve, tube, dot, ring, isFar, at: 1.9 + (places.length - 1 - i) * 0.13, dur: 0.9 + 0.9 * (ang / Math.PI), grow: 0, hover: 0, dim: 1, total: 72 * 6 * 6,
        base: tube.material.color.clone(),
        path: curve.getSpacedPoints(120),
        // Its payments in flight: more of them on a busier route, each crossing in a time set by the distance.
        n: Math.max(2, Math.min(BEADS, Math.round((c.payments || 120) / 70))),
        period: 2.1 + 2.8 * (ang / Math.PI), flow: 0, landed: 0, rip: 9,
      });
    });
    st.far = K.list[0];
    // The payments in flight, as one cloud of points (positions and brightness written each frame).
    const bp = new Float32Array(K.list.length * BEADS * 3), bc = new Float32Array(K.list.length * BEADS * 3);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    bg.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    K.beads = new THREE.Points(bg, new THREE.PointsMaterial({
      size: 0.2, sizeAttenuation: true, map: dotTexture(32), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    }));
    K.beads.frustumCulled = false;
    K.arcs.add(K.beads);
    st.cue = null; st.pin = null; st.look = null; st.hqRip = 9; st.hqLaps = 0;
    // Three views: somewhere else on the planet, then home, then far enough
    // round that the longest arc lands in sight.
    const hqLon = p.hq.lon, hqLat = p.hq.lat;
    st.v0 = dirOf(clamp(hqLat * 0.4, -30, 30), hqLon - 115);
    st.v1 = dirOf(clamp(hqLat * 0.55, -35, 35), hqLon + 12);
    st.v2 = slerpDir(hq, st.far.to, 0.8, new THREE.Vector3());   // far enough round to watch the longest one land
    st.yaw = 0; st.pitch = 0; st.yawV = 0; st.pitchV = 0; st.hot = null;
    // The card flies the long one.
    S.heroOn();
    S.heroRig.scale.setScalar(0.3);
    S.light({ from: [-7, 9, 6], at: C, angle: 18, power: 240, haze: 0.5, rim: 0.8, rimFrom: [7, 2, -6], fill: 0.03 });
    // The box is as tall as it is so that on a wide screen, where height is what limits, the whole globe is in frame under the shift.
    // On a wide screen the globe goes in the room the words leave, whole, so the count does not stand on it.
    // (Over it, room for the flights as well: the long ones rise well clear of the ground, and the place's name is
    // set up there. How much room is the longest flight's to say: turned to a place, its arc can stand on the rim.)
    const over = R * Math.max(1.3, 1.02 + 0.1 + 0.42 * (K.list.reduce((m, a) => Math.max(m, a.ang), 0) / Math.PI));
    const fr = S.above(C[1] - R * 1.06, C[1] + over);
    if (fr) S.shoot({ at: C, az: 8, el: 2, box: [3.9, Math.max(7.1, fr.h * 0.94)], shift: [0, fr.shift], focus: -R * 0.8 }, { at: C, az: -4, el: 5, box: [4.7, Math.max(8.0, fr.h)], shift: [0, fr.shift], focus: -R * 0.8 }, 9, ease.out);
    else {
      // On a tall one it stands where it always has, unless that is in the words (a short phone: the place's name
      // over it, the list under it): then it keeps to the room between them (scene.js banded).
      const band = [C[1] - R * 1.06, C[1] + over];
      S.shoot({ at: C, az: 8, el: 2, box: [3.9, 7.1], shift: [0, 0.28], focus: -R * 0.8, band: [...band, 0.025, 3.9 / 4.7] }, { at: C, az: -4, el: 5, box: [4.7, 8.0], shift: [0, 0.32], focus: -R * 0.8, band }, 9, ease.out);
    }
  },
  update(S, dt, el) {
    const st = S.state, K = st.K;
    // Where the globe is facing: the opening's three views, or the place being named, eased toward either.
    const a = ease.inOut(span(el, 0, 1.9)), b = ease.inOut(span(el, 2.9, 4.4));
    slerpDir(st.v0, st.v1, a, va);
    slerpDir(va.clone(), st.v2, b, vb).normalize();
    const named = st.cue ? K.list.find((x) => x.c.id === st.cue || (x.c.short || x.c.name) === st.cue) : null;
    if (named && el > 2) viewOf(st, named, vb);
    if (!st.look || el < 0.05) st.look = vb.clone();
    else slerpDir(st.look.clone(), vb, damp(named ? 2.3 : 7, dt), st.look).normalize();
    const lat = Math.asin(clamp(st.look.y, -1, 1)), lon = Math.atan2(st.look.x, st.look.z);
    // A place being named takes the globe back from the hand: what a drag turned eases out.
    // (A flick from a tap, `poke`, plays out first: the globe turns under the finger, then comes back to the place.)
    st.pokeT = Math.max(0, (st.pokeT || 0) - dt);
    if (named && !S.ptr.down && !st.pokeT) { st.yaw *= Math.exp(-2.4 * dt); st.pitch *= Math.exp(-2.4 * dt); st.yawV = st.pitchV = 0; }
    if (!S.ptr.down) { st.yawV *= Math.exp(-2.2 * dt); st.pitchV *= Math.exp(-2.2 * dt); st.yaw += st.yawV * dt; st.pitch += st.pitchV * dt; }
    st.pitch = clamp(st.pitch, -1.1, 1.1);
    qa.setFromAxisAngle(AX, lat * 0.85 + st.pitch);
    // (The slow turn it takes once nothing is named fades in and out, so naming a place, or no longer, never jumps it.)
    st.drift = lerp(st.drift == null ? (named ? 0 : 1) : st.drift, named ? 0 : 1, damp(1.2, dt));
    qb.setFromAxisAngle(AY, -lon + st.yaw + (el > 6.8 ? Math.min(el - 6.8, 40) * 0.02 * st.drift : 0));
    K.spin.quaternion.copy(qa).multiply(qb);
    K.spin.updateWorldMatrix(true, false);

    // Arcs leave home one after another.
    let hot = null, best = 30;
    for (const arc of K.list) {
      const k = ease.out(span(el, arc.at, arc.dur));
      const seg = Math.floor(k * 72);
      arc.tube.geometry.setDrawRange(0, seg * 6 * 6);
      arc.grow = lerp(arc.grow, k >= 1 ? 1 : 0, damp(8, dt));
      // The pointer finds the nearest landing point that is on this side.
      va.copy(arc.dot.position).applyMatrix4(K.spin.matrixWorld);
      if (S.ptr.on && va.z > C[2] + 0.2) {
        S.project(va.x, va.y, va.z, pr);
        const d = Math.hypot(pr.x - S.ptr.px, pr.y - S.ptr.py);
        if (d < best) { best = d; hot = arc; }
      }
    }
    if (st.still) hot = null;                                  // the deep dive has the globe: a passing cursor is not a pick
    if (hot !== st.hot) {
      st.hot = hot;
      S.emit('focus', hot ? { place: hot.c } : null);
    }
    const shown = hot || named;                                  // a hand's, else the reel's
    const pos = K.beads.geometry.attributes.position, col = K.beads.geometry.attributes.color;
    let bi = 0;
    for (const arc of K.list) {
      const lit = arc === shown;
      arc.hover = lerp(arc.hover, lit ? 1 : 0, damp(10, dt));
      // With one route lit the others step back.
      arc.dim = lerp(arc.dim, shown && !lit ? (arc.isFar ? 0.16 : 0.35) : 1, damp(5, dt));   // (the long one burns brightest, so it steps back furthest)
      const pulse = arc.isFar ? 1 + 0.25 * Math.sin(S.time * 3.2) : 1;
      arc.dot.scale.setScalar((arc.isFar ? 0.04 : 0.024) * arc.grow * pulse * (1 + arc.hover * 0.9) + 0.0001);
      arc.tube.material.color.copy(arc.base).multiplyScalar(arc.dim * (1 + arc.hover * 1.6));

      // Payments in flight: once the route is drawn they leave HQ one after another and keep coming.
      if (arc.grow > 0.5) arc.flow += dt / arc.period * (1 + arc.hover * 0.6);
      const laps = Math.floor(arc.flow * arc.n);
      if (laps > arc.landed) { arc.landed = laps; if (arc.flow >= 1) arc.rip = 0; }   // one has just landed
      for (let j = 0; j < BEADS; j++, bi++) {
        const u = arc.flow - j / arc.n;
        let f = 0;
        if (j < arc.n && u > 0) {
          const t = u % 1, x = t * (arc.path.length - 1), i0 = Math.floor(x), i1 = Math.min(arc.path.length - 1, i0 + 1);
          va.lerpVectors(arc.path[i0], arc.path[i1], x - i0);
          pos.setXYZ(bi, va.x, va.y, va.z);
          f = smooth(0, 0.06, t) * (1 - smooth(0.93, 1, t)) * arc.dim * (0.75 + arc.hover * 1.1);
        }
        const c = arc.isFar || lit ? GOLD : CREAM;
        col.setXYZ(bi, c.r * f * 2.2, c.g * f * 2.2, c.b * f * 2.2);
      }
      // Where one lands, the ground rings.
      arc.rip += dt;
      const r = clamp(arc.rip / 1.15);
      arc.ring.scale.setScalar((0.025 + (arc.isFar || lit ? 0.17 : 0.11) * ease.out(r)) * (r < 1 ? 1 : 0.0001));
      arc.ring.material.opacity = (1 - r) * (1 - r) * arc.dim * (0.7 + arc.hover * 0.6);
    }
    for (; bi < pos.count; bi++) col.setXYZ(bi, 0, 0, 0);
    pos.needsUpdate = true; col.needsUpdate = true;
    // Home sends them: a slower ring of its own.
    const sent = Math.floor(Math.max(0, el - 3.4) / 1.4);
    if (sent > st.hqLaps) { st.hqLaps = sent; st.hqRip = 0; }
    st.hqRip += dt;
    const hr = clamp(st.hqRip / 1.6);
    K.hqRing.scale.setScalar((0.03 + 0.2 * ease.out(hr)) * (hr < 1 ? 1 : 0.0001));
    K.hqRing.material.opacity = (1 - hr) * (1 - hr) * 0.55;

    // Where the lit landing is on screen, for the words that sit beside it (story.js, map).
    if (shown) {
      va.copy(shown.dot.position).applyMatrix4(K.spin.matrixWorld);
      vc.copy(va).sub(K.rig.position);
      S.project(va.x, va.y, va.z, pr);
      st.pin = { x: pr.x, y: pr.y, c: shown.c, front: vc.z > 0.15 };
    } else st.pin = null;

    // The card rides the longest arc, belly to the ground.
    const far = st.far;
    const k = ease.inOut(span(el, far.at, far.dur + 0.5));
    const u = clamp(k * 0.985, 0.002, 0.985);
    far.curve.getPointAt(u, va);
    far.curve.getTangentAt(u, vb);
    vc.copy(va).normalize();                                   // straight up from the ground
    va.addScaledVector(vc, 0.07);
    const side = new THREE.Vector3().crossVectors(vc, vb).normalize();
    vb.crossVectors(side, vc).normalize();
    ma.makeBasis(vb, side, vc);                                // long edge along the flight path
    qa.setFromRotationMatrix(ma);
    K.spin.getWorldQuaternion(qb);
    S.heroRig.quaternion.copy(qb).multiply(qa);
    S.heroRig.position.copy(va).applyMatrix4(K.spin.matrixWorld);
    S.heroRig.scale.setScalar(0.3 * smooth(0, 0.08, k) * (1 - 0.35 * smooth(0.9, 1, k)));
    S.heroRig.visible = el > far.at;
  },
  drag(S, dx, dy) {
    const st = S.state;
    st.yaw += dx * 1.9; st.pitch -= dy * 1.3;
    st.yawV = dx * 1.9 * 40; st.pitchV = -dy * 1.3 * 40;
  },
  /** A tap on the globe away from any place: it turns a little under the finger, as if flicked. */
  poke(S) { const st = S.state; st.yawV += 2.6; st.pokeT = 0.8; },
  tap(S) {
    const st = S.state;
    if (!st.hot) return false;
    st.hot.at = S.el;                                          // send that one again
    st.hot.flow = 0; st.hot.landed = 0;
    S.emit('focus', { explore: st.hot.c.id });                 // and open its books (story.js passes it to the deep dive)
    return true;
  },
  /**
   * The reel names a place (its id or its name; null: none): the globe turns to it, its route lights and the others
   * step back. `still` keeps a passing cursor from picking another one meanwhile (the deep dive is open).
   */
  cue(S, name, still = false) { S.state.cue = name || null; S.state.still = !!still && !!name; },
  /** Where a hand would be to pick the place the reel has just named: its landing point, once that is on this side
   *  of the globe and has nearly stopped turning (story.js shows a touch there). */
  spot(S) {
    const st = S.state, K = st.K;
    const named = st.cue && K ? K.list.find((x) => x.c.id === st.cue || (x.c.short || x.c.name) === st.cue) : null;
    if (!named || st.still) return null;
    vc.copy(named.dot.position).applyMatrix4(K.spin.matrixWorld);
    return vc.z > C[2] + R * 0.72 ? vc : null;
  },
  exit(S) { if (S.globeKit) S.globeKit.rig.visible = false; },
};
