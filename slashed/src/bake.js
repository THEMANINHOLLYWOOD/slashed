// Slashed — baking: a thing built part by part, drawn as one mesh a material (and its creases as one set of lines).
// Every mesh is a draw (two with shadows), so a vehicle of fifty card parts costs a hundred draws a frame and twenty
// riders a couple of thousand. Baked, it is a handful. What moves (wheels, a propeller, a flame) is kept as it is.
//
//   bake(group, keep)   merges every mesh under `group` (not under anything in `keep`) into one per material,
//                       in `group`'s own terms, and their LineSegments into one per material; returns the new meshes.
//   mergeParts(list)    [{ geo, matrix }] → one BufferGeometry (position, normal, uv), for building instanced things.

import * as THREE from 'three';

const V = new THREE.Vector3(), NM = new THREE.Matrix3(), M = new THREE.Matrix4(), INV = new THREE.Matrix4();

/** Parts (geometry + where it stands) as one geometry with position, normal and uv. */
export function mergeParts(list) {
  let n = 0;
  const flat = list.map(({ geo, matrix }) => { const g = geo.index ? geo.toNonIndexed() : geo; n += g.attributes.position.count; return { g, own: g !== geo, matrix }; });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
  let o = 0;
  for (const { g, own, matrix } of flat) {
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    NM.getNormalMatrix(matrix);
    for (let i = 0; i < pos.count; i++, o++) {
      V.fromBufferAttribute(pos, i).applyMatrix4(matrix); P[o * 3] = V.x; P[o * 3 + 1] = V.y; P[o * 3 + 2] = V.z;
      if (nor) { V.fromBufferAttribute(nor, i).applyMatrix3(NM).normalize(); N[o * 3] = V.x; N[o * 3 + 1] = V.y; N[o * 3 + 2] = V.z; }
      if (uv) { U[o * 2] = uv.getX(i); U[o * 2 + 1] = uv.getY(i); }
    }
    if (own) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.computeBoundingSphere();
  return out;
}

/** Bake `group`'s fixed parts (see above). Transparent meshes, sprites and anything in `keep` stay as they are. */
export function bake(group, keep = new Set()) {
  group.updateMatrixWorld(true);
  INV.copy(group.matrixWorld).invert();
  const meshes = new Map(), lines = new Map(), gone = [];
  const walk = (o) => {
    for (const c of [...o.children]) {
      if (keep.has(c)) continue;
      if (c.isMesh && !c.isInstancedMesh && !Array.isArray(c.material) && !c.material.transparent && !c.isSkinnedMesh) {
        M.multiplyMatrices(INV, c.matrixWorld);
        if (!meshes.has(c.material)) meshes.set(c.material, { parts: [], cast: false });
        const B = meshes.get(c.material);
        B.parts.push({ geo: c.geometry, matrix: M.clone() });
        B.cast = B.cast || c.castShadow;
        for (const l of c.children) if (l.isLineSegments && !keep.has(l)) {
          M.multiplyMatrices(INV, l.matrixWorld);
          if (!lines.has(l.material)) lines.set(l.material, []);
          lines.get(l.material).push({ geo: l.geometry, matrix: M.clone() });
          gone.push(l.geometry);
        }
        gone.push(c.geometry);
        // what hangs under it that is kept goes on hanging where it was
        for (const k of [...c.children]) if (!k.isLineSegments) { M.multiplyMatrices(INV, k.matrixWorld); k.matrix.copy(M); k.matrix.decompose(k.position, k.quaternion, k.scale); group.add(k); }
        c.parent.remove(c);
      } else if (c.isLineSegments && !c.parent.isMesh) {
        M.multiplyMatrices(INV, c.matrixWorld);
        if (!lines.has(c.material)) lines.set(c.material, []);
        lines.get(c.material).push({ geo: c.geometry, matrix: M.clone() });
        gone.push(c.geometry);
        c.parent.remove(c);
      } else walk(c);
    }
  };
  walk(group);
  const made = [];
  for (const [mat, B] of meshes) {
    const m = new THREE.Mesh(mergeParts(B.parts), mat);
    m.castShadow = B.cast; m.receiveShadow = true;
    group.add(m); made.push(m);
  }
  for (const [mat, L] of lines) {
    let n = 0;
    for (const { geo } of L) n += geo.attributes.position.count;
    const P = new Float32Array(n * 3);
    let o = 0;
    for (const { geo, matrix } of L) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++, o++) { V.fromBufferAttribute(p, i).applyMatrix4(matrix); P[o * 3] = V.x; P[o * 3 + 1] = V.y; P[o * 3 + 2] = V.z; } }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const ls = new THREE.LineSegments(g, mat);
    group.add(ls); made.push(ls);
  }
  for (const g of new Set(gone)) g.dispose();
  return made;
}
