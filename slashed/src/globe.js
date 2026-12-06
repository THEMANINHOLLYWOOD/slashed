// 07 — Countries. A dark globe made of points of light, turned to the HQ; then
// an arc to every country that was paid, and the card itself flying the
// longest one.
//
// The continents come from sampling a public-domain-style land mask (the
// specular map that ships with three.js) at a few thousand evenly spread
// points. If it can't be loaded the globe is simply drawn without land.

import * as THREE from 'three';
import { TAU, AX, AY, lerp, clamp, smooth, damp, ease, span, dotTexture, glowMat, LIGHT_ONLY } from './kit.js';
import { num } from './util.js';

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
        gl_FragColor = vec4(vec3(1., .82, .46) * f * .5, 0.); }`,
    transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY,
  }));
  rig.add(air);
  const land = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    size: 0.042, sizeAttenuation: true, map: dotTexture(32), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, color: new THREE.Color(1.0, 0.88, 0.7).multiplyScalar(3.4), fog: false,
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

function clearArcs(K) {
  for (const a of K.list) {
    K.arcs.remove(a.tube, a.dot);
    a.tube.geometry.dispose(); a.tube.material.dispose(); a.dot.material.dispose();
  }
  if (K.hq) { K.arcs.remove(K.hq); K.hq.material.dispose(); K.hq = null; }
  K.list = [];
}

const dotGeo = new THREE.SphereGeometry(1, 16, 12);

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
    K.hq = new THREE.Mesh(dotGeo, glowMat(0xfff1d8, 3));
    K.hq.position.copy(hq).multiplyScalar(R * 1.004);
    K.hq.scale.setScalar(0.034);
    K.arcs.add(K.hq);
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
        glowMat(isFar ? 0xffc35c : 0xffe2b4, isFar ? 4.5 : 1.15),
      );
      tube.geometry.setDrawRange(0, 0);
      const dot = new THREE.Mesh(dotGeo, glowMat(isFar ? 0xffc35c : 0xffe9c8, isFar ? 5 : 2.2));
      dot.position.copy(to).multiplyScalar(R * 1.004);
      dot.scale.setScalar(0.0001);
      K.arcs.add(tube, dot);
      K.list.push({ c, to, ang, curve, tube, dot, isFar, at: 1.9 + (places.length - 1 - i) * 0.13, dur: 0.9 + 0.9 * (ang / Math.PI), grow: 0, hover: 0, total: 72 * 6 * 6 });
    });
    st.far = K.list[0];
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
    S.shoot({ at: C, az: 8, el: 2, box: [3.9, 7.1], shift: [0, 0.28], focus: -R * 0.8 }, { at: C, az: -4, el: 5, box: [4.7, 8.0], shift: [0, 0.32], focus: -R * 0.8 }, 9, ease.out);
  },
  update(S, dt, el) {
    const st = S.state, K = st.K;
    // Where the globe is facing.
    const a = ease.inOut(span(el, 0, 1.9)), b = ease.inOut(span(el, 2.9, 4.4));
    slerpDir(st.v0, st.v1, a, va);
    slerpDir(va.clone(), st.v2, b, vb).normalize();
    const lat = Math.asin(clamp(vb.y, -1, 1)), lon = Math.atan2(vb.x, vb.z);
    if (!S.ptr.down) { st.yawV *= Math.exp(-2.2 * dt); st.pitchV *= Math.exp(-2.2 * dt); st.yaw += st.yawV * dt; st.pitch += st.pitchV * dt; }
    st.pitch = clamp(st.pitch, -1.1, 1.1);
    qa.setFromAxisAngle(AX, lat * 0.85 + st.pitch);
    qb.setFromAxisAngle(AY, -lon + st.yaw + (el > 6.8 ? (el - 6.8) * 0.02 : 0));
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
    if (hot !== st.hot) {
      st.hot = hot;
      S.emit('focus', hot ? { place: hot.c } : null);
    }
    for (const arc of K.list) {
      const lit = arc === hot || (!hot && !!st.cue && (arc.c.short || arc.c.name) === st.cue);   // a hand's, else the reel's
      arc.hover = lerp(arc.hover, lit ? 1 : 0, damp(10, dt));
      const pulse = arc.isFar ? 1 + 0.25 * Math.sin(S.time * 3.2) : 1;
      arc.dot.scale.setScalar((arc.isFar ? 0.04 : 0.024) * arc.grow * pulse * (1 + arc.hover * 0.9) + 0.0001);
    }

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
  tap(S) {
    const st = S.state;
    if (!st.hot) return false;
    st.hot.at = S.el;                                          // send that one again
    return true;
  },
  /** The reel names a place (null: none): its landing swells and lights, as under a finger. */
  cue(S, name) { S.state.cue = name || null; },
  exit(S) { if (S.globeKit) S.globeKit.rig.visible = false; },
};
