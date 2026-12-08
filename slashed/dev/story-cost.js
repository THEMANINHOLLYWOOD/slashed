// What one frame of Story costs to draw, split by pass, and where the calls go. For a browser that is not on screen:
// open /?debug=1&view=story, install dev/ride-step.js (it holds the clock), put the ride where it is to be judged,
// then
//
//   const c = await import('/dev/story-cost.js?v=' + Date.now());
//   c.cost()          // { calls, tris, shadow: { calls, tris }, main: { calls, tris } } for the frame as it stands
//   c.where()         // the calls of the main pass by what makes them: cards, glows, the mountain, the train…
//
// (The shadow pass is told apart by drawing the frame twice, once with the shadow map left as it is: no program is
// changed for it, so nothing compiles.)

const count = (S) => {
  const R = S.renderer, info = R.info, auto = info.autoReset;
  info.autoReset = false;
  info.reset();
  S.draw();
  const out = { calls: info.render.calls, tris: info.render.triangles };
  info.autoReset = auto;
  return out;
};

export function cost(w = window) {
  const S = w.slashed.stage, R = S.renderer, sm = R.shadowMap;
  const all = count(S);
  const was = sm.autoUpdate;
  sm.autoUpdate = false; sm.needsUpdate = false;
  let main;
  try { main = count(S); } finally { sm.autoUpdate = was; }
  return { ...all, shadow: { calls: all.calls - main.calls, tris: all.tris - main.tris }, main };
}

/** The main pass's calls, by kind of thing, for what is in the frame now (frustum-culled as three.js would). */
export function where(w = window) {
  const S = w.slashed.stage, st = S.state, K = st.K, cam = S.camera;
  cam.updateMatrixWorld();
  const inPop = new Map();
  for (const q of K.pops) q.g.traverse((o) => inPop.set(o, q));
  const kinds = {};
  const m4 = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
  // (The renderer's own culling is not exposed: each mesh is tested on its bounding sphere here, as it would be.)
  const planes = planesOf(m4.elements);
  const sphere = { c: [0, 0, 0], r: 0 };
  S.scene.traverseVisible((o) => {
    if (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine) return;
    if (o.frustumCulled !== false && o.geometry) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const b = o.geometry.boundingSphere, e = o.matrixWorld.elements;
      sphere.c = [e[0] * b.center.x + e[4] * b.center.y + e[8] * b.center.z + e[12], e[1] * b.center.x + e[5] * b.center.y + e[9] * b.center.z + e[13], e[2] * b.center.x + e[6] * b.center.y + e[10] * b.center.z + e[14]];
      sphere.r = b.radius * Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      for (const p of planes) if (p[0] * sphere.c[0] + p[1] * sphere.c[1] + p[2] * sphere.c[2] + p[3] < -sphere.r) return;
    }
    const n = Array.isArray(o.material) && o.geometry && o.geometry.groups.length ? o.geometry.groups.length : 1;
    const q = inPop.get(o);
    const kind = q ? (q.stop == null ? 'set between stops' : `stop ${q.si} cards`) : o.isInstancedMesh ? `instanced ${o.geometry.type} ×${o.count}` : (o.parent && o.parent.name) || o.geometry.type;
    kinds[kind] = (kinds[kind] || 0) + n;
  });
  return Object.fromEntries(Object.entries(kinds).sort((a, b) => b[1] - a[1]));
}

/** A frustum's six planes [a, b, c, d] (normalised, pointing in) from a view-projection matrix. */
function planesOf(m) {
  const P = [
    [m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]],
    [m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]],
    [m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]],
    [m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]],
    [m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]],
    [m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]],
  ];
  return P.map((p) => { const l = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / l); });
}
