// The opening: a sealed foil pack hanging in the light, and one instruction.
// Draw a line across it — with a finger or the cursor — and the pack is cut
// along exactly that line. The two halves fall away, the card comes out, turns
// over, and the lens goes in close on the name engraved on its back.
//
// The cut is real geometry: each half is the whole pack drawn with a clipping
// plane, and the plane is the one that contains the stroke and the lens.

import * as THREE from 'three';
import { CARD, TAU, AX, AY, AZ, lerp, clamp, smooth, damp, ease, span, canvas2d, rnd } from './kit.js';
import { FONT } from './util.js';

const PW = 1.34, PH = 2.06, PT = 0.06;
const CARD_S = 1.0;
const NAME_S = 1.9;                       // how big the card is once it is out

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const eu = new THREE.Euler();
const ma = new THREE.Matrix4();
const plane = new THREE.Plane();

function packGeometry() {
  const nu = 24, nv = 40, crimp = 0.085;
  const pos = [], uv = [], idx = [];
  const tri = (x) => Math.abs((x % 1) - 0.5) * 2;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        const e = Math.min(v, 1 - v) / crimp;                 // 0 at the sealed end, 1 where the body begins
        const body = smooth(0.7, 2.4, e);
        const z = side * (0.004 + PT * Math.pow(Math.sin(Math.PI * u), 0.55) * body);
        let y = (v - 0.5) * PH;
        if (j === 0 || j === nv) y += (j === 0 ? -1 : 1) * 0.014 * tri(u * 22);   // the zig-zag cut of a foil pack
        pos.push((u - 0.5) * PW, y, z);
        uv.push(side > 0 ? u * 0.5 : 0.5 + (1 - u) * 0.5, v);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The pack's print: dark foil, the name of the thing in gold, a dotted line where to cut. */
function drawPack(g, bump, year) {
  const W = 1024, H = 1024, half = 512;
  // colour
  g.fillStyle = '#131211'; g.fillRect(0, 0, W, H);
  for (const x0 of [0, half]) {
    const gr = g.createLinearGradient(x0, 0, x0 + half, 0);
    gr.addColorStop(0, 'rgba(255,240,220,.05)'); gr.addColorStop(0.5, 'rgba(255,240,220,0)'); gr.addColorStop(1, 'rgba(255,240,220,.04)');
    g.fillStyle = gr; g.fillRect(x0, 0, half, H);
  }
  g.fillStyle = 'rgba(255,236,208,.06)';
  g.fillRect(0, 0, W, H * 0.085); g.fillRect(0, H * 0.915, W, H * 0.085);
  // front
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#e9b64c';
  g.font = `400 132px ${FONT.display}`;
  g.fillText('Slashed', half / 2, H * 0.47);
  g.font = `italic 400 62px ${FONT.display}`;
  g.fillText(String(year), half / 2, H * 0.47 + 78);
  g.font = `500 15px ${FONT.mono}`;
  g.fillStyle = 'rgba(233,182,76,.6)';
  const label = 'YOUR YEAR ON SLASH';
  let x = half / 2 - (g.measureText(label).width + (label.length - 1) * 4) / 2;
  g.textAlign = 'left';
  for (const ch of label) { g.fillText(ch, x, H * 0.84); x += g.measureText(ch).width + 4; }
  // where to cut
  g.fillStyle = 'rgba(233,182,76,.5)';
  for (let k = 0; k <= 30; k++) {
    const t = k / 30;
    g.beginPath(); g.arc(lerp(46, half - 46, t), lerp(H * 0.31, H * 0.2, t), 2.1, 0, TAU); g.fill();
  }
  g.restore();
  // back: almost nothing
  g.save();
  g.textAlign = 'center';
  g.font = `500 14px ${FONT.mono}`;
  g.fillStyle = 'rgba(233,182,76,.42)';
  g.fillText('SLASH.COM', half + half / 2, H * 0.86);
  g.restore();

  // relief: fine ribs across the sealed ends, a faint grain everywhere else
  bump.fillStyle = '#808080'; bump.fillRect(0, 0, W, H);
  for (let x1 = 0; x1 < W; x1 += 7) {
    bump.fillStyle = '#b4b4b4';
    bump.fillRect(x1, 0, 3, H * 0.08); bump.fillRect(x1, H * 0.92, 3, H * 0.08);
  }
  for (let k = 0; k < 2600; k++) {
    const v = 110 + Math.floor(rnd(k, 5) * 40);
    bump.fillStyle = `rgb(${v},${v},${v})`;
    bump.fillRect(rnd(k, 1) * W, H * 0.09 + rnd(k, 2) * H * 0.82, 1 + rnd(k, 3) * 26, 1);
  }
}

function build(S) {
  if (S.pack) return S.pack;
  const geo = packGeometry();
  const [cc, cg] = canvas2d(1024, 1024);
  const [bc, bg] = canvas2d(1024, 1024);
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bc);
  const mat = () => new THREE.MeshStandardMaterial({
    map, bumpMap: bump, bumpScale: 2.4, metalness: 0.72, roughness: 0.44, envMapIntensity: 2.2,
    side: THREE.DoubleSide, clipShadows: true,
  });
  const rig = new THREE.Group();
  const whole = new THREE.Mesh(geo, mat());
  whole.castShadow = true;
  rig.add(whole);
  const halves = [0, 1].map(() => {
    const m = mat();
    const clip = new THREE.Plane();
    m.clippingPlanes = [clip];
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    mesh.visible = false;
    const g = new THREE.Group();
    g.add(mesh);
    rig.add(g);
    return { g, mesh, clip, local: new THREE.Plane() };
  });
  // Two strokes of light: the blade under the pointer, and the cut it leaves.
  const strokeMat = () => new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const quad = new THREE.PlaneGeometry(1, 1);
  const blade = new THREE.Mesh(quad, strokeMat());
  const scar = new THREE.Mesh(quad, strokeMat());
  blade.renderOrder = scar.renderOrder = 8;
  blade.visible = scar.visible = false;
  S.world.add(rig, blade, scar);
  S.pack = { rig, whole, halves, blade, scar, cg, bg, map, bump, year: null };
  return S.pack;
}

/** Lay a glowing stroke between two world points, facing the lens. */
function stroke(S, mesh, a, b, width, power, tint = [1, 0.82, 0.55]) {
  va.copy(b).sub(a);
  const len = va.length();
  if (len < 1e-4) { mesh.visible = false; return; }
  va.multiplyScalar(1 / len);
  vb.copy(S.camera.position).sub(a).normalize();
  vc.crossVectors(vb, va).normalize();                  // across the stroke
  vb.crossVectors(va, vc);
  ma.makeBasis(va, vc, vb);
  mesh.quaternion.setFromRotationMatrix(ma);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(len, width, 1);
  mesh.material.color.setRGB(tint[0] * power, tint[1] * power, tint[2] * power);
  mesh.visible = power > 0.01;
}

/** A point on the screen (NDC) → the plane the pack hangs in. */
function onPackPlane(S, x, y, out) {
  S.caster.setFromCamera({ x, y }, S.camera);
  vd.copy(S.camera.position).sub(S.pack.rig.position).normalize();
  plane.setFromNormalAndCoplanarPoint(vd, S.pack.rig.position);
  return S.caster.ray.intersectPlane(plane, out);
}

const WIDE = { at: [0, 0.1, 0], az: 0, el: 0, box: [2.5, 4.5], shift: [0, 0.1] };

export const pack = {
  lens: { range: 2.4, near: 2.6, bloom: 0.6, streak: 0.6, fog: 0.02, haze: 1.2, par: 2.4 },
  caption: [0, -2, 0, 0.8],
  fadeIn: 1.4,
  setup(S, p) {
    const st = S.state, K = build(S);
    if (K.year !== p.year) {
      drawPack(K.cg, K.bg, p.year || '');
      K.map.needsUpdate = true; K.bump.needsUpdate = true;
      K.year = p.year;
    }
    st.K = K;
    st.phase = 'idle';
    st.trail = []; st.taps = 0; st.cutT = 0; st.done = false;
    st.hint = 2.6; st.ghost = -1; st.shake = 0;
    K.rig.visible = true;
    K.rig.position.set(0, 0.25, 0);
    K.rig.quaternion.identity();
    K.whole.visible = true;
    K.halves.forEach((h) => { h.mesh.visible = false; h.g.position.set(0, 0, 0); h.g.quaternion.identity(); });
    K.blade.visible = K.scar.visible = false;
    S.light({ from: [-1.6, 13, 5.5], at: [0, 0.2, 0], angle: 11, power: 1500, haze: 1.3, rim: 2.4, rimFrom: [6, 3, -8], fill: 0.12 });
    S.shoot({ ...WIDE, box: [2.9, 5.2] }, WIDE, 5, ease.out);
  },

  /** Cut the pack along the screen line through two NDC points. */
  slash(S, x0, y0, x1, y1) {
    const st = S.state, K = st.K;
    if (st.phase !== 'idle') return;
    const A = onPackPlane(S, x0, y0, new THREE.Vector3());
    const B = onPackPlane(S, x1, y1, new THREE.Vector3());
    if (!A || !B) return;
    // The plane that holds the stroke and the lens: everything on one side of
    // it is one half of the pack.
    const cut = new THREE.Plane().setFromCoplanarPoints(S.camera.position, A, B);
    K.rig.updateWorldMatrix(true, true);
    ma.copy(K.rig.matrixWorld).invert();
    const local = cut.clone().applyMatrix4(ma);
    K.halves[0].local.copy(local);
    K.halves[1].local.copy(local).negate();
    st.n = local.normal.clone();                              // which way the halves part (pack space)
    st.along = B.clone().sub(A).normalize().transformDirection(ma);
    st.A = A.clone().addScaledVector(B.clone().sub(A), -0.35);
    st.B = B.clone().addScaledVector(B.clone().sub(A), 0.35);
    K.whole.visible = false;
    K.halves.forEach((h) => { h.mesh.visible = true; });
    st.phase = 'cut';
    st.cutT = 0;
    st.pose0 = K.rig.quaternion.clone();
    // The card is inside, standing on end.
    S.heroOn();
    S.heroRig.position.copy(K.rig.position);
    S.heroRig.quaternion.copy(K.rig.quaternion);
    S.hero.scale.setScalar(CARD_S);
    S.hero.rotation.set(0, 0, Math.PI / 2);
    // Follow it out, then go in on the name.
    const nx = -CARD.name[0] * NAME_S + 0.3, ny = 0.3 + CARD.name[1] * NAME_S + 0.12;
    st.close = { at: [nx, ny, 0.35], az: 9, el: -4, box: [2.0, 1.5], shift: [0, 0.1] };
    S.shoot(WIDE, { at: [0, 0.3, 0], az: -6, el: 2, box: [3.9, 5.2], shift: [0, 0.16] }, 1.5, ease.inOut);
    S.lens.exposure = 1.2;
    S.emit('slashed');
    if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(22);
  },

  /** For keyboards, and for anyone who taps instead of swiping. */
  auto(S) {
    const st = S.state;
    if (st.phase !== 'idle') { if (st.cutT > 1.8) st.skip = true; return; }
    const r = pack.rect(S);
    pack.slash(S, r.x0 - 0.1, lerp(r.y0, r.y1, 0.42), r.x1 + 0.1, lerp(r.y0, r.y1, 0.68));
  },

  /** The pack's bounding box on screen, in NDC. */
  rect(S) {
    const K = S.state.K;
    K.rig.updateWorldMatrix(true, false);
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      va.set((sx * PW) / 2, (sy * PH) / 2, 0).applyMatrix4(K.rig.matrixWorld).project(S.camera);
      x0 = Math.min(x0, va.x); x1 = Math.max(x1, va.x); y0 = Math.min(y0, va.y); y1 = Math.max(y1, va.y);
    }
    return { x0, y0, x1, y1 };
  },

  move(S, dx, dy, e) {
    const st = S.state;
    if (st.phase !== 'idle') return;
    if (e.pointerType === 'touch' && !S.ptr.down) return;
    const now = performance.now();
    st.trail.push({ x: S.ptr.x, y: S.ptr.y, t: now });
    while (st.trail.length > 2 && now - st.trail[0].t > 240) st.trail.shift();
    if (st.trail.length < 3) return;
    const a = st.trail[0], b = st.trail[st.trail.length - 1];
    const w = S.w_ / 2, h = S.h_ / 2;
    const len = Math.hypot((b.x - a.x) * w, (b.y - a.y) * h);
    const speed = len / Math.max(1, b.t - a.t);               // px per ms
    if (speed < 0.45) return;
    // How much of that stroke lies across the pack?
    const r = pack.rect(S);
    let t0 = 0, t1 = 1;
    const ddx = b.x - a.x, ddy = b.y - a.y;
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-9) return q >= 0;
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
      return true;
    };
    if (!(clip(-ddx, a.x - r.x0) && clip(ddx, r.x1 - a.x) && clip(-ddy, a.y - r.y0) && clip(ddy, r.y1 - a.y))) return;
    const inside = (t1 - t0) * len;
    const need = Math.min((r.x1 - r.x0) * w, (r.y1 - r.y0) * h) * 0.62;
    if (inside >= need) { st.trail = []; pack.slash(S, a.x, a.y, b.x, b.y); }
  },

  tap(S) {
    const st = S.state;
    if (st.phase !== 'idle') { if (st.cutT > 1.6) st.skip = true; return true; }
    // A tap is not a slash: the pack shrugs, and shows you the move.
    st.taps++;
    st.shake = 1;
    st.ghost = 0;
    if (st.taps >= 2 || S.reduced) pack.auto(S);
    return true;
  },

  update(S, dt, el) {
    const st = S.state, K = st.K, t = S.time;
    if (st.phase === 'idle') {
      // Hanging in the light, turning a little toward the hand.
      st.shake *= Math.exp(-5 * dt);
      const hx = S.ptr.on ? -S.ptr.y * 0.22 : 0, hy = S.ptr.on ? S.ptr.x * 0.4 : 0;
      st.hx = lerp(st.hx || 0, hx, damp(5, dt));
      st.hy = lerp(st.hy || 0, hy, damp(5, dt));
      eu.set(st.hx + Math.sin(t * 0.7) * 0.04, st.hy + Math.sin(t * 0.5) * 0.16 + Math.sin(t * 38) * 0.05 * st.shake, Math.sin(t * 0.6 + 1) * 0.025 + 0.02);
      K.rig.quaternion.setFromEuler(eu);
      K.rig.position.y = 0.25 + Math.sin(t * 0.9) * 0.035;
      K.rig.scale.setScalar(ease.out(span(el, 0, 1.2)) * 0.06 + 0.94);

      // The blade: a streak of light that follows a fast hand.
      const tr = st.trail;
      const fresh = tr.length > 1 && performance.now() - tr[tr.length - 1].t < 90;
      if (fresh) {
        const a = tr[0], b = tr[tr.length - 1];
        if (onPackPlane(S, a.x, a.y, va.set(0, 0, 0)) && onPackPlane(S, b.x, b.y, vb.set(0, 0, 0))) {
          const A = va.clone(), B = vb.clone();
          stroke(S, K.blade, A, B, 0.02, clamp(A.distanceTo(B) * 2.2, 0, 3.5));
        }
      } else if (st.ghost >= 0) {
        // The hint: a faint stroke that crosses the pack along the dotted line.
        st.ghost += dt / 0.55;
        const r = pack.rect(S);
        const g0 = clamp(st.ghost - 0.35), g1 = clamp(st.ghost);
        const px = (k) => lerp(r.x0 - 0.06, r.x1 + 0.06, k), py = (k) => lerp(lerp(r.y0, r.y1, 0.4), lerp(r.y0, r.y1, 0.7), k);
        if (onPackPlane(S, px(g0), py(g0), va.set(0, 0, 0)) && onPackPlane(S, px(g1), py(g1), vb.set(0, 0, 0))) {
          const A = va.clone(), B = vb.clone();
          stroke(S, K.blade, A, B, 0.012, 0.9 * Math.sin(clamp(st.ghost / 1.35) * Math.PI));
        }
        if (st.ghost > 1.35) { st.ghost = -1; K.blade.visible = false; }
      } else {
        K.blade.visible = false;
        st.hint -= dt;
        if (st.hint <= 0) { st.hint = 4.2; st.ghost = 0; }
      }
      return;
    }

    // ---- cut
    st.cutT += dt;
    const c = st.cutT;
    K.blade.visible = false;
    stroke(S, K.scar, st.A, st.B, 0.05 * Math.exp(-c * 3.2) + 0.004, 7 * Math.exp(-c * 3.6));
    S.lens.exposure = lerp(S.lens.exposure, 0.9, damp(5, dt));
    // The foil needed a hard light; bare metal facing the lens does not.
    S.key.intensity = lerp(1500, 360, smooth(0.05, 1.1, c));
    S.lens.streak = lerp(0.6, 0.3, smooth(0.3, 1.4, c));

    // The halves part along the cut, then drop out of the light.
    K.halves.forEach((h, k) => {
      const sgn = k === 0 ? 1 : -1;
      const part = ease.out(span(c, 0, 0.5));
      h.g.position.copy(st.n).multiplyScalar(sgn * (0.05 + 0.5 * part + c * 0.25));
      h.g.position.y -= 4.6 * c * c * smooth(0.12, 0.5, c);
      h.g.position.z -= 0.5 * c;
      qa.setFromAxisAngle(st.along, sgn * (0.9 * part + c * 0.9));
      qb.setFromAxisAngle(AZ, sgn * c * 0.5);
      h.g.quaternion.copy(qa).multiply(qb);
      h.mesh.visible = c < 2.2;
      h.g.updateWorldMatrix(true, true);
      h.clip.copy(h.local).applyMatrix4(h.g.matrixWorld);
    });
    if (c > 2.2) K.rig.visible = false;

    // The card comes out, lies down, and turns its back to the lens.
    const rise = ease.out(span(c, 0.05, 1.2));
    const turn = ease.inOut(span(c, 0.25, 1.25));
    const flip = ease.inOut(span(c, 0.55, 1.5));
    const g = S.grabStep(dt, { hover: 0.1 });
    S.heroRig.position.set(0, 0.25 + rise * 0.05 + Math.sin(t * 0.8) * 0.02 * flip, rise * 0.35);
    qa.copy(st.pose0).slerp(qb.identity(), rise);
    qb.setFromEuler(eu.set(g.rx + g.hx + 0.16 * flip, g.ry + g.hy + Math.PI * flip + Math.sin(t * 0.5) * 0.05 * flip, 0));
    S.heroRig.quaternion.copy(qa).multiply(qb);
    S.hero.rotation.set(0, 0, (Math.PI / 2) * (1 - turn));
    S.heroRig.scale.setScalar(lerp(CARD_S, NAME_S, ease.inOut(span(c, 0.2, 1.4))));

    if (!st.closing && c > 1.5) {
      st.closing = true;
      S.shoot({ at: [0, 0.3, 0], az: -6, el: 2, box: [3.9, 5.2], shift: [0, 0.16] }, st.close, 2.6, ease.inOut);
      S.lens.range = 1.1; S.lens.near = 1.3;
      S.emit('named');
    }
    if (!st.done && (c > 5.4 || st.skip)) { st.done = true; S.emit('opened'); }
  },

  down(S) { S.state.trail = []; S.grab.on = S.state.phase !== 'idle' && !!S.pickHero(); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },

  exit(S) {
    const K = S.pack;
    if (!K) return;
    K.rig.visible = false;
    K.blade.visible = K.scar.visible = false;
  },
};
