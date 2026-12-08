// Story, drawn with fewer draws (rails.js). The paper line is a few thousand pieces of card, each a mesh of its own
// so it can stand, fold and be touched; drawn one by one that is about a thousand draws a frame (two per card: its
// printed face and its white cut edge), and twice over with the shadow pass. A phone spends more on asking for
// those draws than on drawing them. So what is still right now is drawn as one, and nothing changes in the picture:
//
//   • A stop whose page lies shut, with the train well away from it (`flats`): its cards lie flat on their leaves
//     and nothing on them moves (an act is wound back to its start once the train is 4.5 away, and holds), so the
//     whole page is one mesh with a draw per material, made once, when the world is made, from the cards exactly
//     as they lie. The moment anything on that page is about to move (a card begins to stand, a leaf to turn, a
//     touch) the cards themselves are put back, in the same frame, before it is drawn. Anything that turns on
//     its own (a pinwheel, a clock hand, the wires' riders) is never in it. Before it is used again it is checked
//     against the cards as they now lie, and a page that has been changed is simply drawn card by card.
//   • The train (`trimTrain`): each car's body, roof, floor and fittings are one mesh, and the fourteen wheels are
//     one instanced mesh that follows the cars.
//
// The cards' own meshes are never taken apart: they are only left out of the picture (their layers emptied, which
// the main pass, the shadow pass and the pointer's ray all honour), so everything that measures them (footprints,
// the audits, the caption's clearance) goes on measuring the cards as built.

import * as THREE from 'three';

const PLAIN = new Set(['position', 'normal', 'uv']);
const MI = new THREE.Matrix4(), NM = new THREE.Matrix3();

/** A material that can share a mesh with others: opaque, blended normally, no colours in the vertices. */
const still = (m) => !!m && !m.transparent && m.blending === THREE.NormalBlending && !m.vertexColors;
/** A mesh whose triangles can be baked into another: plain attributes only, nothing that runs on its own. */
export function fusable(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences || o.renderOrder) return false;
  const g = o.geometry;
  if (!g || !g.attributes.position || !g.attributes.normal || g.morphAttributes.position) return false;
  for (const k in g.attributes) if (!PLAIN.has(k)) return false;
  return Array.isArray(o.material) ? o.material.every((m) => !m || still(m) || m.visible === false) : still(o.material);
}

/**
 * The triangles of `list` (meshes, their world matrices current) in `frame`'s own terms, gathered by material: one
 * mesh, one group (and so one draw) per material. Triangles of a material that is not shown are left out.
 */
export function fuse(list, frame) {
  frame.updateWorldMatrix(true, false);
  MI.copy(frame.matrixWorld).invert();
  const parts = new Map();
  for (const o of list) {
    const g = o.geometry, M = new THREE.Matrix4().multiplyMatrices(MI, o.matrixWorld);
    const n = g.index ? g.index.count : g.attributes.position.count;
    const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: -1 }];
    for (const gr of groups) {
      const mat = gr.materialIndex < 0 ? (Array.isArray(o.material) ? o.material[0] : o.material) : o.material[gr.materialIndex];
      if (!mat || mat.visible === false) continue;
      const count = Math.min(gr.count, n - gr.start);
      if (count <= 0) continue;
      if (!parts.has(mat)) parts.set(mat, []);
      parts.get(mat).push([g, M, gr.start, count]);
    }
  }
  if (!parts.size) return null;
  let total = 0;
  for (const L of parts.values()) for (const p of L) total += p[3];
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), U = new Float32Array(total * 2);
  const geo = new THREE.BufferGeometry(), mats = [...parts.keys()];
  let at = 0;
  mats.forEach((mat, mi) => {
    const s0 = at;
    for (const [g, M, start, count] of parts.get(mat)) {
      NM.getNormalMatrix(M);
      const e = M.elements, nm = NM.elements, flip = M.determinant() < 0;
      const idx = g.index, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
      for (let k = 0; k < count; k++) {
        // (A mirrored piece is wound the other way round, so its faces still face out.)
        const kk = flip ? k + (k % 3 === 1 ? 1 : k % 3 === 2 ? -1 : 0) : k;
        const i = idx ? idx.getX(start + kk) : start + kk;
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        P[at * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        P[at * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        P[at * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const a = nor.getX(i), b = nor.getY(i), c = nor.getZ(i);
        const nx = nm[0] * a + nm[3] * b + nm[6] * c, ny = nm[1] * a + nm[4] * b + nm[7] * c, nz = nm[2] * a + nm[5] * b + nm[8] * c;
        const l = Math.hypot(nx, ny, nz) || 1;
        N[at * 3] = nx / l; N[at * 3 + 1] = ny / l; N[at * 3 + 2] = nz / l;
        if (uv) { U[at * 2] = uv.getX(i); U[at * 2 + 1] = uv.getY(i); }
        at++;
      }
    }
    geo.addGroup(s0, at - s0, mi);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  const mesh = new THREE.Mesh(geo, mats);
  mesh.name = 'fused';
  frame.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- a shut page, as one

const HIDE = 0;
const shownIn = (o, top) => { for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === top) return true; } return true; };

/**
 * Every stop's first page, lying shut, as one mesh (see the top of this file). `rest(i)` says whether stop i is
 * lying still right now; `update(dt)` swaps each stop between its cards and its one mesh; `wake()` puts every card
 * back (before the world is shown again, or taken apart).
 */
export function flats(st, K, GAP) {
  // Whatever moves on its own is never baked in, nor anything under it.
  const moving = new Set();
  for (const s of K.spins) moving.add(s.mesh);
  for (const s of K.sways) moving.add(s.mesh);
  if (K.wires) for (const w of K.wires) moving.add(w.m);
  if (K.hands) { moving.add(K.hands.hour); moving.add(K.hands.minute); }
  const stops = st.books.map((B, i) => ({
    i, B, frame: st.site[i].inner,
    pops: K.pops.filter((q) => q.stop != null && q.si === i),
    touches: K.touches.filter((c) => c.si === i),
    // (and the sheet the stop stands on, which never moves at all)
    sheets: st.site[i].inner.children.filter((c) => c.isMesh && !c.isInstancedMesh && c.name !== 'fused'),
    mesh: null, list: null, rel: null, seen: null, masks: null, on: false, rest: 0, spoilt: false,
  }));

  /** What of stop `S` is drawn as it lies now: the meshes to bake, and every mesh with whether it is shown. */
  const survey = (S) => {
    const list = [], seen = [];
    const walk = (o, ok, top) => {
      if (moving.has(o) || (o.userData && o.userData.turns)) ok = false;
      if (o.isMesh) {
        const on = shownIn(o, top);
        seen.push([o, on]);
        if (ok && on && fusable(o)) list.push(o);
      }
      for (const c of o.children) walk(c, ok, top);
    };
    // The cards, the leaves they lie on, what is printed on those and the page under it all.
    for (const q of S.pops) walk(q.g, true, S.frame);
    for (const m of S.sheets) walk(m, true, S.frame);
    for (const L of S.B.leaves) walk(L.g.children[0], true, S.frame);
    for (const p of S.B.prints) walk(p.m, true, S.frame);
    return { list, seen };
  };
  // Where each baked card lies in its stop's frame (matrices as last drawn: the world was settled and stepped).
  const relOf = (S, list) => {
    S.frame.updateWorldMatrix(true, false);
    MI.copy(S.frame.matrixWorld).invert();
    return list.map((o) => new THREE.Matrix4().multiplyMatrices(MI, o.matrixWorld).elements.slice());
  };
  /** Lay every card of a resting stop exactly flat (it has been easing down for a while: the last thousandth). */
  const lay = (S) => {
    for (const q of S.pops) { q.o = 0; q.r = 0; q.g.rotation.x = q.dir * (Math.PI / 2); }
    S.frame.updateWorldMatrix(true, true);
  };
  const make = (S) => {
    lay(S);
    const { list, seen } = survey(S);
    S.list = list; S.seen = seen; S.rel = relOf(S, list);
    S.mesh = list.length ? fuse(list, S.frame) : null;
    if (S.mesh) { S.mesh.visible = false; S.mesh.castShadow = false; S.mesh.receiveShadow = true; }
    S.masks = new Uint32Array(list.length);
  };
  /** Is the page exactly as it was when it was baked? (Anything touched since and left changed: no.) */
  const same = (S) => {
    const { list, seen } = survey(S);
    if (list.length !== S.list.length || seen.length !== S.seen.length) return false;
    for (let k = 0; k < seen.length; k++) if (seen[k][0] !== S.seen[k][0] || seen[k][1] !== S.seen[k][1]) return false;
    const now = relOf(S, list);
    for (let k = 0; k < list.length; k++) {
      if (list[k] !== S.list[k]) return false;
      const a = now[k], b = S.rel[k];
      for (let j = 0; j < 16; j++) if (Math.abs(a[j] - b[j]) > 1e-5) return false;
    }
    return true;
  };
  const flatten = (S) => {
    if (S.spoilt) return;
    if (!S.mesh) {
      if (S.list) return;               // (nothing on it that could be baked)
      make(S);
      if (!S.mesh) return;
    } else {
      lay(S);
      if (!same(S)) { S.spoilt = true; return; }
    }
    S.list.forEach((o, k) => { S.masks[k] = o.layers.mask; o.layers.mask = HIDE; });
    S.mesh.visible = true;
    S.on = true;
  };
  const wake1 = (S) => {
    if (S.mesh) S.mesh.visible = false;
    if (!S.on) return;
    S.list.forEach((o, k) => { o.layers.mask = S.masks[k]; });
    S.on = false;
  };
  /** Is stop S lying still, the train well away, nothing on its page about to move? */
  const resting = (S, x) => {
    const { i, B } = S;
    if (Math.abs(x - i * GAP) <= 4.6 || st.act[i] > 0 || B.page || B.turn || B.burst) return false;
    for (const q of S.pops) if (q.r > 0 || q.o > 2e-4 || q.kick || q.bump) return false;
    for (const c of S.touches) if (c.t < 4) return false;
    return true;
  };

  return {
    stops,
    /** A frame on: after the cards, acts and touches have had theirs, before it is drawn. */
    update(x, dt) {
      for (const S of stops) {
        if (!resting(S, x)) { wake1(S); S.rest = 0; continue; }
        S.rest += dt;
        if (!S.on && S.rest >= 0.25) flatten(S);
      }
    },
    /**
     * At the opening (`ready`): every stop already at rest is laid as one straight away, so the first frame is.
     * Made ahead (`warm`, the loader's one frame in the dark): the one mesh is made and shown beside its cards, so
     * that both are on the GPU before either is first seen.
     */
    ready(x, warm = false) {
      for (const S of stops) {
        wake1(S);
        S.rest = 0;
        if (!resting(S, x)) continue;
        if (warm) { if (!S.mesh && !S.list) make(S); if (S.mesh) S.mesh.visible = true; continue; }
        S.rest = 1;
        flatten(S);
      }
    },
    wake() { for (const S of stops) wake1(S); },
    /** How many stops are drawn as one now (for the dev probes). */
    count() { return stops.filter((S) => S.on).length; },
  };
}

// ---------------------------------------------------------------- the train

/**
 * Each car's still parts as one mesh, and every wheel in one instanced mesh that is moved with the cars
 * (`update`, after the cars are placed). The cab is left as it is (walker.js makes it hollow, to be stood in), and
 * so are the rods, which slide and turn.
 */
export function trimTrain(st, K) {
  const keep = new Set(st.wheels);
  for (const r of st.rods) { keep.add(r.couple); keep.add(r.main); keep.add(r.cross); }
  const isCab = (m) => m.geometry.parameters && m.geometry.parameters.width === 0.42 && m.geometry.parameters.height === 0.52;
  for (const g of st.cars) {
    g.updateMatrixWorld(true);
    const list = g.children.filter((m) => !keep.has(m) && !m.children.length && !isCab(m) && fusable(m));
    if (list.length < 2) continue;
    const one = fuse(list, g);
    if (!one) continue;
    one.castShadow = one.receiveShadow = true;
    for (const m of list) { g.remove(m); m.geometry.dispose(); }
  }
  // The wheels: one geometry and one set of materials, fourteen places.
  const w0 = st.wheels[0];
  const set = new THREE.InstancedMesh(w0.geometry, w0.material, st.wheels.length);
  set.castShadow = true;
  set.frustumCulled = false;
  set.name = 'wheels';
  K.root.add(set);
  const home = st.wheels.map((w) => w.parent);
  for (const w of st.wheels) w.visible = false;
  const m4 = new THREE.Matrix4();
  return {
    update() {
      for (const g of st.cars) g.updateMatrix();
      st.wheels.forEach((w, k) => {
        w.updateMatrix();
        set.setMatrixAt(k, m4.multiplyMatrices(home[k].matrix, w.matrix));
      });
      set.instanceMatrix.needsUpdate = true;
    },
  };
}
