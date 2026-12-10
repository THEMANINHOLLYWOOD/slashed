// Wrapped — the party's train (duo.js). Now one train: everyone on the ride has a coach coupled into yours, and each
// glides down under a canopy in their colour and lands in place as they join (`couple`). The second line below is no
// longer laid (duo.js hands it nobody); it is kept for now in case a ride ever wants it back.
//
// The second line of a ride in a party. Removable: without this file a shared ride still works,
// with everyone else shown by their name and figure only.
//
// When anyone rides with you, a second track is laid beside yours on its outer side, Z2 out: the viaduct becomes a
// double one. It is laid from where your train stands, both ways at once and faster the further it goes: what is in
// the picture arrives in under two seconds, the far end of the mountain a few seconds later. Each piece drops into
// place as the front passes it (the rails' ends curl down onto the sleepers, each sleeper falls flat into the
// ballast), so nothing appears whole out of nowhere. Then one train rolls in from up the line: an engine and a coach
// for each of the others on the ride (up to five), each coach a breath of its rider's colour with its windows lit in
// it. From then on it runs at where they are (in stops, as the Journey counts; their middle), its coaches beside
// yours so all of them are seen. One train with a coach each, rather than a train each: an engine is twice the draws
// of a coach, and five more trains would be five more engines on a phone.
//
// Clearances, as rails.js keeps them (see the top of that file):
//   • the second deck is the first one widened: from the first deck's outer edge (DECK) to Z2 + DECK, its girder as
//     deep as the first one's at every point, on the same rule, so the cards under it are as far below as under the
//     first (they fall away from the line on its outer side, and the terraces are level out to 2);
//   • its piers stand wherever there is daylight under it, between the terraces and on the way in, a leg on each
//     side of the second track, each on the highest card under its foot; their cap beams stop short of the first
//     line's;
//   • its train is 0.46 wide on a track Z2 out: it keeps 0.3 from the first train, and the lamps on the first
//     deck's outer edge stand between the two. The only card in front of the line (the tufts on the way in) folds
//     down and is put away before the second deck reaches it.
//   • the lens: rails.js is told how far out the line now reaches (`st.front`), so a framed stop keeps the whole of
//     the second track on screen and a visitor's lens never stands in the second train.

import * as THREE from 'three';
import { RAILKIT as R } from './rails.js';
import { clamp, smooth, damp, lerp, ease, rnd, TAU } from './kit.js';

const Z2 = 1.0;                  // the second track's middle, out from the first's
const LAG = 1.3;                 // with two coaches the train stands this far up the line from yours, so both are seen
const CAR = 1.05;                // a car's length
const COACHES = 19;              // the most: you and nineteen others (coaches are made as they are wanted)
const TAIL = -1.125;             // where your own train's last car stands behind its engine (rails.js buildTrain)
const MID = -0.075;              // …and its middle one: your group's coaches are coupled in after it
const LEG = 0.34;                // a pier's legs, either side of the second track
const DS = 0.2;
const S_REDUCED = (r) => !!(r.S && r.S.reduced);

/** Paper that follows the second line: as rails.js's `strips`, with each point's place along the line kept (`aS`). */
function strips(path, s0, s1, list, per = 1) {
  const n = Math.ceil((s1 - s0) / DS), pos = [], uv = [], ss = [], idx = [], o = {};
  for (const [a, b] of list) {
    const base = pos.length / 3;
    for (let k = 0; k <= n; k++) {
      const s = Math.min(s1, s0 + k * DS);
      path.at(s, o);
      const A = a(s), B = b(s), sx = Math.sin(o.psi), cz = Math.cos(o.psi);
      pos.push(o.x + sx * A[0], o.y + A[1], o.z + cz * A[0], o.x + sx * B[0], o.y + B[1], o.z + cz * B[0]);
      uv.push(s / per, 0, s / per, 1);
      ss.push(s, s);
      if (k < n) { const q = base + 2 * k; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(ss, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A material that is only there where the line has been laid: `aS` (where along the line) against the front, which
 * stands uR either side of uC. Just inside the front a piece is still coming down onto its place (uDrop above it).
 */
function laid(mat, U) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aS;\nuniform float uC;\nuniform float uR;\nuniform float uDrop;\nvarying float vLaid;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float dS = abs(aS - uC) - uR;
        vLaid = dS;
        float fall = clamp((dS + 1.4) / 1.4, 0.0, 1.0);
        transformed.y += uDrop * fall * fall;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLaid;')
      .replace('void main() {', 'void main() {\n  if (vLaid > 0.0) discard;');
  };
  mat.customProgramCacheKey = () => 'duo-laid';
  return mat;
}

/** Tinted toward a rider's colour (rgb 0…255), a little: the paper stays paper. */
const tint = (c, ink, k) => c.lerp(new THREE.Color(ink[0] / 255, ink[1] / 255, ink[2] / 255), k);

export class DuoRail {
  constructor(S, st) {
    this.S = S;
    this.st = st;
    this.K = st.K;
    this.U = { uC: { value: (st.x || 0) }, uR: { value: 0 }, uDrop: { value: 0.9 } };
    this.meshes = [];
    this.lay = 0;                 // seconds since the laying began (null: not being laid)
    this.reach = 0;               // how far either side of where it began the line is laid
    this.gone = false;            // taken up again (no one rides with you)
    this.train = null;
    this.x2 = null;               // where the train is, in units along the line
    this.come = 0;                // the train arriving: 0 … 1
    this.away = 0;                // …and leaving
    this.riders = null;           // [{ pos, ink }] in coach order: set by duo.js each frame (the other groups' riders)
    this.mates = null;            // [{ ink }]: your own group's riders, each a coach of your own train
    this.mc = [];                 // those coaches (made as they are wanted, kept for the ride)
    this.grow = 0;                // how many of them are coupled in, eased
    // Screen points over your train and over each coach (where()): made once, filled each frame.
    this.pts = { me: { x: 0, y: 0, ok: false }, them: Array.from({ length: COACHES }, () => ({ x: 0, y: 0, ok: false })), mates: Array.from({ length: COACHES }, () => ({ x: 0, y: 0, ok: false })) };
    this.V = new THREE.Vector3(); this.P = {}; this.O = {}; this.V2 = new THREE.Vector3();
    this.build();
    // (Its own shaders are made off the frame before any of it shows: it is laid in the first breath of a ride, and the
    // frame that first drew it would otherwise stop for all of them at once. Until they are made nothing is laid.)
    this.held = !!S.ready;
    if (this.held) {
      for (const m of this.meshes) m.visible = false;
      Promise.all(this.meshes.map((m) => S.ready(m))).then(() => { this.held = false; for (const m of this.meshes) m.visible = true; });
    }
  }

  add(geo, mat, cast = true) {
    laid(mat, this.U);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = true;
    m.customDepthMaterial = laid(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this.U);
    m.frustumCulled = false;
    this.K.root.add(m);
    this.meshes.push(m);
    return m;
  }

  build() {
    const { K, st } = this, path = st.path, n = st.n, s0 = path.s0, s1 = path.s1, Q = {};
    const formAt = (s) => R.formAt(path, s, n), deckAt = (s) => R.deckAt(path, s, n), parapetAt = (s) => R.parapetAt(path, s, n);
    const at = (lz, f) => (s) => [lz, f(s)];
    // The second track leans about its own middle, as the first does about its.
    const leaned = (lz, y) => (s) => { const [a, b] = R.lean(lz, y, path.at(s, Q).bank); return [Z2 + a, b]; };
    const form = formAt, under = deckAt, top = (s) => form(s) + parapetAt(s);
    const D = R.DECK, O2 = Z2 + D, E2 = O2 - 0.03, I2 = D + 0.03;

    // The deck, widened: the outer web, its edge beam, the underside out to it, and a beam between the two beds.
    const web = K.std({ map: R.girderTex(K), metalness: 0.55, roughness: 0.5, envMapIntensity: 0.9 });
    const steel = K.std({ color: 0x2c2f35, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.9 });
    this.add(strips(path, s0, s1, [[at(O2, top), at(O2, under)]], 0.6), web);
    this.add(strips(path, s0, s1, [
      [at(E2, form), at(E2, top)], [at(E2, top), at(O2, top)],
      [at(D, top), at(I2, top)], [at(I2, top), at(I2, form)],
      [at(O2, under), at(D, under)],
    ]), steel);
    // The ballast, its top following the sleepers' lean.
    const bt = R.ballastTex(K);
    this.add(strips(path, s0, s1, [
      [at(I2, form), leaned(-0.38, 0.018)],
      [leaned(-0.38, 0.018), leaned(0.38, 0.018)],
      [leaned(0.38, 0.018), at(E2, form)],
    ], 0.76), K.std({ map: bt.map, bumpMap: bt.bump, bumpScale: 1.4, roughness: 0.95, envMapIntensity: 0.25 }), false);

    // The sleepers.
    const list = [];
    for (let s = s0 + 0.11; s <= s1; s += R.SLEEPER) list.push(s);
    const geo = new THREE.BoxGeometry(0.052, 0.011, 0.66);
    const sl = new THREE.InstancedMesh(geo, laid(K.std({ map: R.timberTex(K), roughness: 0.86 }), this.U), list.length);
    sl.geometry.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(list), 1));
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YZX'), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    list.forEach((s, k) => {
      path.at(s + (rnd(k, 151) - 0.5) * 0.014, Q);
      const [lz, y] = R.lean((rnd(k, 152) - 0.5) * 0.01, 0.0185, Q.bank);
      v.set(Q.x + Math.sin(Q.psi) * (Z2 + lz), Q.y + y, Q.z + Math.cos(Q.psi) * (Z2 + lz));
      eu.set(-Q.bank, Q.psi + (rnd(k, 153) - 0.5) * 0.026, Q.pitch);
      sl.setMatrixAt(k, m4.compose(v, qt.setFromEuler(eu), one));
      const tone = 0.7 + 0.38 * rnd(k, 154);
      sl.setColorAt(k, col.setRGB(tone * 0.94, tone * 0.97, tone));
    });
    sl.castShadow = sl.receiveShadow = true;
    sl.customDepthMaterial = laid(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this.U);
    sl.frustumCulled = false;
    K.root.add(sl);
    this.meshes.push(sl);

    // The rails.
    const RAIL = [[-0.016, 0.024], [-0.016, 0.027], [-0.003, 0.0305], [-0.003, 0.0385], [-0.0085, 0.04], [-0.0085, 0.0455], [-0.006, 0.047],
      [0.006, 0.047], [0.0085, 0.0455], [0.0085, 0.04], [0.003, 0.0385], [0.003, 0.0305], [0.016, 0.027], [0.016, 0.024]];
    const head = [], body = [];
    for (const z of [-R.GAUGE, R.GAUGE]) for (let j = 0; j < RAIL.length - 1; j++) {
      const a = RAIL[j], b = RAIL[j + 1];
      (j === 6 ? head : body).push([leaned(z + a[0], a[1]), leaned(z + b[0], b[1])]);
    }
    this.add(strips(path, s0, s1, head), K.std({ color: 0xe9edf5, metalness: 1, roughness: 0.16, envMapIntensity: 1.8 }));
    this.add(strips(path, s0, s1, body), K.std({ color: 0x3d4149, metalness: 0.45, roughness: 0.68, envMapIntensity: 0.7 }));

    this.piers();
    this.makeTrain();
    // The tufts on the way in stand where the second deck goes: they fold down, and are put away once flat.
    this.tufts = K.pops.filter((q) => q.name === 'tuft');
    // (Sent far down the line, each to a place of its own, so nothing ever raises them and nothing reads them as meeting.)
    this.tufts.forEach((q, k) => { q.x0 = q.x; q.x = 1e6 + k * 10; });
    this.front = O2 - 0.05;
  }

  /** Where there is daylight under the second deck: a bent of two legs, braced, on the cards under each foot. */
  piers() {
    const { K, st } = this, path = st.path, n = st.n, hill = st.hill, o = {}, parts = [];
    const sound = (lz) => {
      let h = 0;
      for (const [dx, dz] of [[0, 0], [-0.042, -0.042], [0.042, -0.042], [-0.042, 0.042], [0.042, 0.042]]) {
        const p = R.rel(o, dx, 0, lz + dz);
        h = Math.max(h, hill.topAt(p[0], p[2]));
      }
      return h;
    };
    const member = (s, lz0, y0, lz1, y1, w, d = w) => parts.push({ s, a: R.rel(o, 0, y0 - o.y, lz0), b: R.rel(o, 0, y1 - o.y, lz1), w, d, psi: o.psi });
    for (let s = path.s0 + 1.1; s < path.s1 - 1; s += R.PIER) {
      // (Not on a terrace: there the deck lies on the page.)
      const b = R.between(s, n);
      if ((b >= 0 && b < R.LEVEL - 0.2) || (b < 0 && s > -R.LEVEL + 0.2 && s < (n - 1) * R.GAP + R.LEVEL)) continue;
      path.at(s, o);
      const cap = o.y + R.deckAt(path, s, n), y1 = cap - 0.05;
      const feet = [sound(Z2 - LEG), sound(Z2 + LEG)];
      if (y1 - Math.max(...feet) < 0.14) continue;
      member(s, Z2 - 0.4, cap - 0.025, Z2 + 0.43, cap - 0.025, 0.05, 0.09);
      feet.forEach((f, side) => {
        const lz = Z2 + (side ? LEG : -LEG);
        member(s, lz, f, lz, y1, 0.058);
        member(s, lz - 0.055, f + 0.006, lz + 0.055, f + 0.006, 0.012, 0.11);
      });
      const lv = [], low = Math.max(...feet) + 0.1;
      for (let y = y1 - 0.08; y > low + 0.12; y -= 0.5) lv.push(y);
      if (lv.length && lv[lv.length - 1] - low > 0.2) lv.push(low);
      lv.forEach((y, q) => {
        member(s, Z2 - LEG, y, Z2 + LEG, y, 0.026);
        if (q) { member(s, Z2 - LEG, lv[q - 1], Z2 + LEG, y, 0.016); member(s, Z2 + LEG, lv[q - 1], Z2 - LEG, y, 0.016); }
      });
    }
    const count = Math.max(1, parts.length);
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), laid(K.std({ color: 0x2e3138, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.9 }), this.U), count);
    const ss = new Float32Array(count);
    const m4 = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), f = new THREE.Vector3(), d = new THREE.Vector3(), z = new THREE.Vector3(), sc = new THREE.Vector3();
    parts.forEach((p, k) => {
      A.fromArray(p.a); B.fromArray(p.b);
      const len = A.distanceTo(B);
      f.set(Math.cos(p.psi), 0, -Math.sin(p.psi));
      d.subVectors(B, A).normalize();
      z.crossVectors(f, d).normalize();
      m4.makeBasis(f, d, z).scale(sc.set(p.d, len, p.w)).setPosition(A.add(B).multiplyScalar(0.5));
      mesh.setMatrixAt(k, m4);
      ss[k] = p.s;
    });
    mesh.geometry.setAttribute('aS', new THREE.InstancedBufferAttribute(ss, 1));
    mesh.count = parts.length;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = laid(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this.U);
    mesh.frustumCulled = false;
    K.root.add(mesh);
    this.meshes.push(mesh);
  }

  /**
   * The train: the same engine, and a coach for each rider. buildTrain gives an engine, a middle coach and a tail;
   * the middle one is copied for more (each copy wears paper of its own, to take its rider's colour), and the tail
   * always comes last. Coach j stands j cars behind the engine's first coach.
   */
  makeTrain() {
    const T = R.buildTrain(this.K);
    this.train = T;
    const own = (g) => {
      const mats = [], seen = new Map();
      g.traverse((m) => {
        if (!m.isMesh) return;
        const one = (mt) => {
          if (!seen.has(mt)) { const c = mt.clone(); seen.set(mt, c); mats.push({ c, base: mt.color.clone(), lit: !!mt.emissiveMap }); }
          return seen.get(mt);
        };
        m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
      });
      return mats;
    };
    const wheelSet = new Set(T.wheels);
    const mid = T.cars[1], tail = T.cars[2];
    // (a copy's wheels are its own: found at the same places among its children as the original's)
    const coach = (g, src = g) => ({ g, mats: own(g), wheels: src.children.map((m, i) => (wheelSet.has(m) ? g.children[i] : null)).filter(Boolean), ink: '', s: 0, slack: { x: 0, v: 0 } });
    T.engine = { g: T.cars[0], s: 0, slack: { x: 0, v: 0 } };
    T.mids = [coach(mid)];
    // Another coach like the middle one (for the second train, or coupled into yours), made the first time it is wanted.
    this.make = (wheels = T.wheels) => {
      const g = mid.clone();
      this.K.root.add(g);
      const c = coach(g, mid);
      for (const w of c.wheels) wheels.push(w);
      g.visible = false;
      return c;
    };
    this.mwheels = [];
    T.tail = coach(tail);
    T.slots = [];                 // the coaches in use, in order (the tail last)
    for (const g of [T.cars[0], ...T.mids.map((c) => c.g), tail]) g.visible = false;
    T.puffT = 0; T.puffI = 0; T.chuff = 0; T.vel = 0; T.vel0 = 0;
  }

  /** A rider's colour on their coach. */
  dress(c, ink) {
    const key = ink.join();
    if (c.ink === key) return;
    c.ink = key;
    for (const q of c.mats) {
      q.c.color.copy(q.base);
      tint(q.c.color, ink, 0.24);
      if (q.lit) { q.c.emissive.setRGB(1, 1, 1); tint(q.c.emissive, ink, 0.75); }
    }
  }

  /** Begin laying (from where your train is), or take it up (`false`). */
  begin(on = true) {
    if (on) {
      if (this.lay == null) { this.lay = 0; this.U.uC.value = this.st.x || 0; this.reach = 0; }
      this.gone = false;                          // (taken up part of the way: it is laid again from there)
      return;
    }
    this.gone = true;
  }

  /**
   * Screen points over the roof of your train and of each coach (CSS pixels), for the names and figures that ride on
   * them: { me, them: [coach 0, 1, …] }, each { x, y, ok }. The same objects every frame.
   */
  where(S) {
    const st = this.st, out = this.pts, V = this.V, P = this.P;
    out.me.ok = false;
    for (const q of out.them) q.ok = false;
    if (!st.cars || !S.h_) return out;
    const w = S.w_ || innerWidth, h = S.h_;
    // Yours: over whichever car is most in the picture (close in, the engine can be off the edge), the one nearest the
    // middle; with none in it, over the engine.
    let far = Infinity;
    for (const c of st.cars) {
      c.localToWorld(V.set(-0.3, 0.95, 0));
      S.project(V.x, V.y, V.z, P);
      const fit = !P.behind && P.x > 40 && P.x < w - 40 && P.y > 90 && P.y < h - 120;
      const d = Math.abs(P.x - w * 0.55) + (fit ? 0 : 1e5);
      if (d < far) { far = d; out.me.x = P.x; out.me.y = P.y; out.me.ok = !P.behind; }
    }
    for (const q of out.mates) q.ok = false;
    this.mc.forEach((c, j) => {
      if (j >= out.mates.length || c.s < 0.6 || !c.g.visible) return;
      c.g.localToWorld(V.set(0, 0.95, 0));
      S.project(V.x, V.y, V.z, P);
      const q = out.mates[j];
      q.x = P.x; q.y = P.y; q.ok = !P.behind;
    });
    const T = this.train;
    if (!T || !T.engine.g.visible || this.come < 0.5 || this.away > 0.3) return out;
    T.slots.forEach((c, j) => {
      if (j >= out.them.length || c.s < 0.6) return;
      c.g.localToWorld(V.set(0, 0.95, 0));
      S.project(V.x, V.y, V.z, P);
      const q = out.them[j];
      q.x = P.x; q.y = P.y; q.ok = !P.behind;
    });
    return out;
  }

  /**
   * Your own group's coaches, coupled into your own train behind its middle coach (its last car stands back to make
   * room, as many cars as there are of them, eased): one train for the group, however many are on it.
   */
  couple(st, dt, t) {
    const M = this.mates || [], m = Math.min(M.length, COACHES);
    while (this.mc.length < m) this.mc.push(this.make(this.mwheels));
    this.grow += (m - this.grow) * damp(2.2, dt);
    if (Math.abs(this.grow - m) < 0.002) this.grow = m;
    const tail = st.cars && st.cars[2];
    if (tail) tail.userData.at = TAIL - CAR * this.grow;
    const x = st.x || 0, path = st.path, O = this.O;
    const acc = dt > 0 ? ((st.vel || 0) - (this.mv0 || 0)) / dt : 0, pace = clamp(Math.abs(st.vel || 0) / 3);
    this.mv0 = st.vel || 0;
    let fresh = 0;
    this.mc.forEach((c, j) => {
      const want = j < m ? 1 : 0;
      // Joining: the coach glides down out of the sky under a canopy in its rider's colour and lands in its place
      // (several at once come down one after another). Leaving: it sinks away as before.
      if (want && c.fly == null) { c.fly = -0.22 * fresh++; c.s = Math.max(c.s, 0.004); c.bump = -1; }
      if (!want) c.fly = null;
      if (want && c.fly < 1) { c.fly = Math.min(1, c.fly + dt / (S_REDUCED(this) ? 0.2 : 1.6)); c.s = c.fly >= 1 ? 1 : Math.max(0.004, c.s); if (c.fly >= 1) c.bump = 0; }
      else c.s += (want - c.s) * damp(want ? 3 : 6, dt);
      if (c.s < 0.003 && !want) c.s = 0;
      c.g.visible = c.s > 0.003 && !(c.fly != null && c.fly <= 0);
      if (c.canopy) c.canopy.visible = false;
      if (!c.g.visible) return;
      if (j < m) this.dress(c, M[j].ink);
      const sp = c.slack;
      if (dt > 0) {
        const wantS = (j + 2) * clamp(-acc * 0.004, -0.03, 0.03);
        sp.v += ((wantS - sp.x) * 70 - sp.v * 7) * Math.min(dt, 1 / 30);
        sp.x += sp.v * Math.min(dt, 1 / 30);
      }
      path.at(x + MID - CAR * (j + 1) + sp.x, O);
      if (c.fly != null && c.fly < 1) {
        // in the air: down from high on the outer side, swinging a little under the canopy, slowing as it lands
        const u = clamp(c.fly), e = 1 - Math.pow(1 - u, 2.4), off = 1 - e;
        const side = 1.8 * off * off, up = 3.4 * off;
        c.g.position.set(O.x + Math.sin(O.psi) * side, O.y + up, O.z + Math.cos(O.psi) * side);
        c.g.rotation.set(-O.bank + Math.sin(t * 2.2 + j) * 0.12 * off, O.psi + Math.sin(t * 1.3 + j) * 0.25 * off, O.pitch + Math.cos(t * 1.9 + j) * 0.06 * off);
        c.g.scale.setScalar(Math.min(1, 0.35 + u * 3));
        this.canopyOf(c, M[j] ? M[j].ink : null, 1 - smooth(0.82, 1, u));
      } else {
        // (on the rails: a little squash as it lands; going, it sinks away)
        const k = smooth(0, 1, c.s);
        let sq = 1;
        if (c.bump != null && c.bump >= 0) { c.bump += dt; sq = 1 - 0.16 * Math.exp(-7 * c.bump) * Math.cos(16 * c.bump); if (c.bump > 1) c.bump = null; }
        c.g.position.set(O.x, O.y - 0.25 * (1 - k), O.z);
        c.g.rotation.set(-O.bank + Math.sin(t * 2.6 + (j + 2) * 1.9) * 0.009 * pace, O.psi, O.pitch);
        c.g.scale.set(Math.max(0.001, k) * (2 - sq), Math.max(0.001, k) * sq, Math.max(0.001, k) * (2 - sq));
      }
    });
    for (const w of this.mwheels) w.rotation.y = -x / R.WHEEL;
  }

  /** The canopy over a coach coming down: a dome of paper in its rider's colour on four lines, folded away as it lands. */
  canopyOf(c, ink, k) {
    if (!c.canopy) {
      const g = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 6, 0, TAU, 0, Math.PI / 2.4), new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.85, side: THREE.DoubleSide }));
      dome.scale.set(1.25, 0.55, 0.85);
      dome.position.y = 1.55;
      g.add(dome);
      const pts = [];
      for (const [a, b] of [[0.42, 0.28], [-0.42, 0.28], [0.42, -0.28], [-0.42, -0.28]]) pts.push(a * 0.9, 0.52, b * 0.7, a * 1.2, 1.62, b * 0.85);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xd8d2c6, transparent: true, opacity: 0.7 })));
      c.g.add(g);
      c.canopy = g; c.dome = dome;
    }
    if (ink) { const key = ink.join(); if (c.domeInk !== key) { c.domeInk = key; c.dome.material.color.setRGB(0.96, 0.94, 0.9); tint(c.dome.material.color, ink, 0.55); } }
    c.canopy.visible = k > 0.01;
    c.canopy.scale.set(Math.max(0.01, k), Math.max(0.01, k * k), Math.max(0.01, k));
  }

  update(S, st, dt) {
    const path = st.path, t = S.time, x = st.x || 0, U = this.U;
    // Laying (or taking up).
    if (this.lay != null && !this.held) {
      this.lay += dt;
      // Out from where it began, slowly at first and faster the further it has gone (what is in the picture is laid
      // within two seconds, the whole mountain in six); taken up the same way, back towards your train.
      const rate = 1.3 + 1.7 * Math.pow(this.reach, 0.75);
      this.reach = this.gone ? Math.max(0, this.reach - dt * rate * 1.2) : Math.min(420, this.reach + dt * rate);
      U.uR.value = Math.min(this.reach, 400);
      if (S.reduced) U.uR.value = this.gone ? 0 : 400;
    }
    U.uDrop.value = this.gone ? 0.5 : 0.9;
    // The tufts: flat first, then put away.
    for (const q of this.tufts) if (q.o < 0.02 && q.g.visible) q.g.visible = false;

    // The train.
    const T = this.train, rd = this.riders;
    if (!T) return;
    const n = rd ? Math.min(rd.length, COACHES) : 0;
    while (T.mids.length < n - 1) T.mids.push(this.make());
    this.couple(st, dt, t);
    st.front = this.reach > 0.5 ? this.front : 0;
    // The coaches in use: the middle ones, then the tail; each in its rider's colour. (Nobody left: the train leaves
    // as it was.)
    if (n && T.slots.length !== n) {
      T.slots.length = 0;
      for (let j = 0; j < n - 1; j++) T.slots.push(T.mids[j]);
      if (n) T.slots.push(T.tail);
    }
    let mean = 0;
    for (let j = 0; j < n; j++) { this.dress(T.slots[j], rd[j].ink); mean += rd[j].pos; }
    mean = n ? mean / n : 0;
    // Where it stands: at their middle, a little up the line from yours; longer, it reaches forward by as much as it
    // grows, so its coaches stay beside your train.
    const want = n && !this.gone && U.uR.value > 9 ? clamp(mean, -1, st.n - 1) * R.GAP - LAG + 0.525 * Math.max(0, n - 2) : null;
    if (want != null && this.x2 == null) { this.x2 = Math.min(want, x) - 15; this.come = 0; this.away = 0; }
    if (want != null) {
      this.away = Math.max(0, this.away - dt / 1.2);
      this.come = Math.min(1, this.come + dt / 3.4);
      // In: rolled down from up the line and drawn up beside yours; after that it follows where they are.
      const k = this.come < 1 ? damp(1.5 + 2.5 * this.come, dt) : damp(6, dt);
      this.x2 += (want - this.x2) * k;
    } else if (this.x2 != null) {
      // Out: it pulls away down the line, and is grown small before it is put away.
      this.away = Math.min(1, this.away + dt / 2.6);
      this.x2 += dt * (1.5 + 9 * this.away * this.away);
      if (this.away >= 1) { this.x2 = null; this.come = 0; T.last = null; }
    }
    const on = this.x2 != null;
    const x2 = on ? this.x2 : 0, scale = on ? smooth(0, 0.22, this.come) * (1 - smooth(0.7, 1, this.away)) : 0;
    const v = dt > 0 && T.last != null ? (x2 - T.last) / dt : 0;
    T.last = x2;
    T.vel += (v - T.vel) * damp(5, dt);
    const acc = dt > 0 ? (T.vel - T.vel0) / dt : 0, pace = clamp(Math.abs(T.vel) / 3);
    T.vel0 = T.vel;
    const O = this.O;
    // Each car: the engine, then the coaches in use (one more joining grows in at its place; one fewer, the last goes).
    const car = (c, at, i, grow) => {
      c.s += (grow - c.s) * damp(5, dt);
      if (c.s < 0.002 && grow === 0) c.s = 0;
      const sc = scale * (grow ? smooth(0, 1, c.s) : c.s);
      c.g.visible = on && sc > 0.001;
      if (!c.g.visible) return;
      const sp = c.slack;
      if (dt > 0) {
        const wantS = i * clamp(-acc * 0.004, -0.03, 0.03);
        sp.v += ((wantS - sp.x) * 70 - sp.v * 7) * Math.min(dt, 1 / 30);
        sp.x += sp.v * Math.min(dt, 1 / 30);
      }
      const s = x2 + at + sp.x;
      path.at(s, O);
      const knock = (d) => { const j = (((s + d) % R.JOINT) + R.JOINT) % R.JOINT, q = Math.min(j, R.JOINT - j) / 0.045; return Math.exp(-q * q) * pace; };
      const kf = knock(0.3), kr = knock(-0.3);
      c.g.position.set(O.x + Math.sin(O.psi) * Z2, O.y - 0.004 * (kf + kr), O.z + Math.cos(O.psi) * Z2);
      c.g.rotation.set(-O.bank + Math.sin(t * 2.4 + i * 2.3) * 0.009 * pace, O.psi, O.pitch + 0.009 * (kr - kf));
      c.g.scale.setScalar(sc);
    };
    car(T.engine, T.cars[0].userData.at, 0, 1);
    for (let j = 0; j < T.slots.length; j++) car(T.slots[j], T.cars[1].userData.at - CAR * j, j + 1, 1);
    // (coaches not in use: shrunk away where they stood)
    for (const c of T.mids) if (!T.slots.includes(c) && c.g.visible) car(c, T.cars[1].userData.at - CAR * T.slots.length, T.slots.length + 1, 0);
    if (!T.slots.includes(T.tail) && T.tail.g.visible) car(T.tail, T.cars[1].userData.at - CAR * T.slots.length, T.slots.length + 1, 0);
    for (const w of T.wheels) w.rotation.y = -x2 / R.WHEEL;
    const ax = R.WHEEL + 0.047, crank = 0.045;
    for (const r of T.rods) {
      const th = -x2 / R.WHEEL + r.phase, cx = Math.cos(th) * crank, cy = Math.sin(th) * crank;
      r.couple.position.x = cx; r.couple.position.y = ax + cy;
      const px = 0.03 + cx, xh = px + Math.sqrt(0.36 * 0.36 - cy * cy);
      r.main.position.set((px + xh) / 2, ax + cy / 2, r.main.position.z);
      r.main.rotation.z = Math.atan2(-cy, xh - px);
      r.cross.position.set(xh, ax, r.cross.position.z);
    }
    // Its smoke, chuffed with its drivers as the first engine's is.
    const moving = Math.abs(T.vel) > 0.05;
    T.chuff += Math.abs(T.vel) * dt; T.puffT += dt;
    if (on && scale > 0.9 && (moving ? T.chuff >= Math.max((TAU * R.WHEEL) / 4, Math.abs(T.vel) / 6) : T.puffT > 1.6)) {
      T.chuff = 0; T.puffT = 0;
      const i = T.puffI++, q = T.puffs[i % T.puffs.length], k = moving ? clamp(Math.abs(T.vel) / 6) : 0, V = this.V2;
      T.cars[0].updateMatrixWorld();
      T.cars[0].localToWorld(V.set(T.stackX, T.top + 0.06, 0));
      path.at(x2 + 1.4, O);
      q.born = t; q.x = V.x; q.y = V.y; q.z = V.z;
      q.life = lerp(3.2, 1.3, k); q.rise = lerp(0.5, 0.7, k); q.size = lerp(0.7, 0.95, k) * (0.85 + 0.3 * rnd(i, 171));
      q.dx = -Math.sin(O.psi) * 0.2; q.dz = -Math.cos(O.psi) * 0.2; q.spin = (rnd(i, 172) - 0.5) * 0.8;
      q.m.material.rotation = rnd(i, 173) * TAU;
    }
    for (const q of T.puffs) {
      const a = (t - q.born) / (q.life || 3);
      q.m.visible = a > 0 && a < 1;
      if (!q.m.visible) continue;
      const up = 1 - Math.exp(-3 * a);
      q.m.position.set(q.x + q.dx * a, q.y + q.rise * up, q.z + q.dz * a);
      q.m.material.rotation += q.spin * dt;
      const w = q.size * 0.36 * ease.out(clamp(a / 0.12)) * (0.45 + 1.2 * up) + 0.0001;
      q.m.scale.set(w, w, 1);
      q.m.material.opacity = 0.62 * (1 - ease.inOut(clamp((a - 0.12) / 0.88)));
    }
  }

  /** The world is being thrown away (rails.js `dropKit` disposes of what is in it). */
  drop() {
    this.dropped = true;
    for (const q of this.tufts || []) { if (q.x0 != null) q.x = q.x0; q.g.visible = true; }
  }

  /** Taken out of a world that stays (the ride is no longer shared): everything laid here goes. */
  remove() {
    if (this.dropped) return;
    const st = this.st, K = this.K;
    for (const m of this.meshes) { K.root.remove(m); m.geometry.dispose(); }
    if (this.train) {
      for (const g of this.train.cars) { K.root.remove(g); g.traverse((m) => { if (m.isMesh) m.geometry.dispose(); }); }
      for (const c of this.train.mids) { K.root.remove(c.g); for (const q of c.mats) q.c.dispose(); }
      for (const q of this.train.tail.mats) q.c.dispose();
      for (const q of this.train.puffs) K.root.remove(q.m);
    }
    for (const c of this.mc) { K.root.remove(c.g); for (const q of c.mats) q.c.dispose(); if (c.canopy) c.canopy.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); }
    if (st.cars && st.cars[2]) st.cars[2].userData.at = TAIL;
    for (const q of this.tufts || []) { if (q.x0 != null) q.x = q.x0; q.g.visible = true; }
    st.front = 0;
    if (st.extras) st.extras = st.extras.filter((e) => e !== this);
    this.dropped = true;
  }
}

/** Lay a second line into the ride on the stage now (or find the one already there). */
export function duoRail(S) {
  const st = S && S.state;
  if (!S || S.shotName !== 'rails' || !st || !st.K || !st.path || !st.hill) return null;
  let r = (st.extras || []).find((e) => e instanceof DuoRail);
  if (!r) { r = new DuoRail(S, st); (st.extras || (st.extras = [])).push(r); }
  return r;
}
