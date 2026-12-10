// Wrapped — the biplane: cut from the train's own stock (charcoal and white card, silver foil, a crease along every
// fold), with the year's figure in its open cockpit. Made here for both skies: the flight over the reel in Spatial
// (aloft.js) and the mountain flight that Travel to Story jumps from (flight.js).

import * as THREE from 'three';
import { TAU, canvas2d } from './kit.js';
import { PAPER as C, paperTex, fibre } from './rails.js';

const v1 = new THREE.Vector3();
const FIG = 1.3;                           // the pilot, against the figure that rides the train

/**
 * The paper kit a sky is made with (on `K`): `std(o)` a folded-card material, `crease` the line along a fold,
 * `add(geo, m, parent, x, y, z, fold)` a part with its creases, `print(w, h, draw, grain)` a printed sheet.
 */
export function paperKit(K, S) {
  K.std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, flatShading: true, envMapIntensity: 0.35, ...o });
  K.crease = new THREE.LineBasicMaterial({ color: 0x3b404a, transparent: true, opacity: 0.6 });
  K.add = (geo, m, parent, x = 0, y = 0, z = 0, fold = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    if (fold) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 15), K.crease));
    parent.add(mesh);
    return mesh;
  };
  K.print = (w, h, draw, grain = 0.7) => {
    const [c, g] = canvas2d(w, h, !!grain);
    draw(g, w, h);
    if (grain) fibre(g, w, h, grain);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  return K;
}

/** A "/" for printing on a sheet: `len` long, `w` thick, leaning like the slash; `along` lays it along the x axis. */
export function slash(g, cx, cy, len, w, col, along = false) {
  const a = len / 2, b = a * 0.42;
  g.fillStyle = col;
  g.beginPath();
  if (along) {
    // (On the hull the sheet is wrapped round: its x runs round the body and its y along it, see `plane`.)
    g.moveTo(cx - a, cy - b - w / 2); g.lineTo(cx - a, cy - b + w / 2); g.lineTo(cx + a, cy + b + w / 2); g.lineTo(cx + a, cy + b - w / 2);
  } else {
    g.moveTo(cx - b - w / 2, cy + a); g.lineTo(cx - b + w / 2, cy + a); g.lineTo(cx + b + w / 2, cy - a); g.lineTo(cx + b - w / 2, cy - a);
  }
  g.closePath(); g.fill();
}


/** The plane, built facing -z, on `K.root`: { g, prop, disc, elevator, rudder, mount } (mount: the pilot's seat). */
export function plane(K) {
  const { std, add } = K;
  const P = new THREE.Group();
  const cream = std({ map: paperTex(C.cream) }), coal = std({ map: paperTex(C.coal) }), slate = std({ map: paperTex(C.slate) });
  const foil = std({ color: C.gold, roughness: 0.36, metalness: 0.62, envMapIntensity: 0.9 });

  // The hull's sheet is wrapped round it: x round the body (0 on top, a quarter on the right flank, three quarters on
  // the left), y along it (top of the sheet at the nose).
  const hull = K.print(512, 512, (g, W, H) => {
    g.fillStyle = C.coal; g.fillRect(0, 0, W, H);
    g.fillStyle = C.gold;
    g.fillRect(0, H * 0.03, W, H * 0.035);                                    // a band behind the cowl
    for (const u of [0.25, 0.75]) {
      g.fillRect(u * W - 0.04 * W - 2, H * 0.08, 4, H * 0.88);                // the pinstripe, high on the flank
      slash(g, u * W, H * 0.76, W * 0.11, H * 0.03, C.cream, true);            // the slash, aft of the cockpit
    }
  });
  const len = 1.2, fz = 0.08;
  add(new THREE.CylinderGeometry(0.12, 0.06, len, 6, 1).rotateX(-Math.PI / 2).translate(0, 0, fz), std({ map: hull }), P);
  // Cowl, spinner and propeller.
  add(new THREE.CylinderGeometry(0.128, 0.124, 0.15, 6).rotateX(-Math.PI / 2), cream, P, 0, 0, -0.47);
  add(new THREE.ConeGeometry(0.052, 0.12, 6).rotateX(-Math.PI / 2), foil, P, 0, 0, -0.6);
  const prop = new THREE.Group();
  prop.position.set(0, 0, -0.565);
  add(new THREE.BoxGeometry(0.036, 0.84, 0.012), cream, prop);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), new THREE.MeshBasicMaterial({ color: 0xdfe6f2, transparent: true, opacity: 0.03, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  disc.position.z = -0.003;
  prop.add(disc);
  P.add(prop);

  // Wings. The top one is printed: foil along its leading edge, ribs, and a slash roundel near each tip.
  const wing = K.print(1024, 192, (g, W, H) => {
    g.fillStyle = C.cream; g.fillRect(0, 0, W, H);
    g.fillStyle = C.gold; g.fillRect(0, 0, W, H * 0.13);
    g.strokeStyle = 'rgba(38,40,45,.16)'; g.lineWidth = 2;
    for (let i = 1; i < 18; i++) { g.beginPath(); g.moveTo((i * W) / 18, H * 0.13); g.lineTo((i * W) / 18, H); g.stroke(); }
    for (const u of [0.17, 0.83]) {
      g.fillStyle = C.coal; g.beginPath(); g.arc(u * W, H * 0.56, H * 0.31, 0, TAU); g.fill();
      slash(g, u * W, H * 0.56, H * 0.4, H * 0.1, C.gold);
    }
  });
  const wingTop = std({ map: wing });
  add(new THREE.BoxGeometry(1.7, 0.018, 0.3), [cream, cream, wingTop, cream, cream, cream], P, 0, 0.27, -0.22);
  add(new THREE.BoxGeometry(1.5, 0.018, 0.27), coal, P, 0, -0.075, -0.19);
  for (const s of [1, -1]) {
    add(new THREE.BoxGeometry(0.016, 0.345, 0.03), slate, P, s * 0.56, 0.098, -0.2);            // between the wings
    add(new THREE.BoxGeometry(0.012, 0.19, 0.014), slate, P, s * 0.085, 0.18, -0.27).rotation.z = s * 0.18;   // up to the top wing
    add(new THREE.BoxGeometry(0.012, 0.19, 0.014), slate, P, s * 0.085, 0.18, -0.15).rotation.z = s * 0.18;
  }

  // Tail: the tailplane with its elevator, the fin with its rudder, and the slash in foil on both sides of the fin.
  add(new THREE.BoxGeometry(0.62, 0.014, 0.17), cream, P, 0, 0.02, 0.58);
  const elevator = new THREE.Group();
  elevator.position.set(0, 0.02, 0.665);
  add(new THREE.BoxGeometry(0.58, 0.01, 0.075), coal, elevator, 0, 0, 0.037);
  P.add(elevator);
  const fin = new THREE.Shape();
  fin.moveTo(0, 0); fin.lineTo(0.22, 0); fin.lineTo(0.21, 0.23); fin.lineTo(0.13, 0.26); fin.lineTo(0.03, 0.07); fin.closePath();
  add(new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: false }).translate(0, 0, -0.007).rotateY(-Math.PI / 2), cream, P, 0, 0.04, 0.45);
  const rudder = new THREE.Group();
  rudder.position.set(0, 0.05, 0.672);
  add(new THREE.BoxGeometry(0.01, 0.22, 0.06), coal, rudder, 0, 0.11, 0.03);
  P.add(rudder);
  for (const s of [1, -1]) {
    const m = add(new THREE.BoxGeometry(0.004, 0.13, 0.028), foil, P, s * 0.0095, 0.16, 0.6, false);
    m.rotation.x = -s * 0.42;                   // a "/" read from either side
  }

  // Undercarriage: the train's wheels on slate legs, and a skid under the tail.
  const wheelTex = K.print(64, 64, (g) => {
    g.fillStyle = C.coal; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = C.cream; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 24, 0, TAU); g.stroke();
    g.lineWidth = 4; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(32 + Math.cos(i * 1.047) * 22, 32 + Math.sin(i * 1.047) * 22); g.lineTo(32 - Math.cos(i * 1.047) * 22, 32 - Math.sin(i * 1.047) * 22); g.stroke(); }
    g.fillStyle = C.gold; g.beginPath(); g.arc(32, 32, 6, 0, TAU); g.fill();
  }, 0);
  const hub = std({ map: wheelTex });
  for (const s of [1, -1]) {
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.032, 18).rotateZ(Math.PI / 2), [slate, hub, hub], P, s * 0.17, -0.235, -0.3, false);
    add(new THREE.BoxGeometry(0.012, 0.16, 0.016), slate, P, s * 0.12, -0.16, -0.3).rotation.z = -s * 0.5;
  }
  add(new THREE.BoxGeometry(0.008, 0.07, 0.012), slate, P, 0, -0.07, 0.62).rotation.x = 0.5;

  // The cockpit: a charcoal coaming round it and a small windscreen ahead of the pilot.
  add(new THREE.TorusGeometry(0.072, 0.014, 5, 14).rotateX(Math.PI / 2), coal, P, 0, 0.092, 0.12, false);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.065), new THREE.MeshStandardMaterial({ color: 0xdfe8ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.22, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }));
  screen.position.set(0, 0.125, 0.035); screen.rotation.x = -0.55;
  P.add(screen);

  const mount = new THREE.Group();         // the pilot's seat: turned so the figure (built facing +x) faces the nose
  mount.position.set(0, -0.07, 0.13);
  mount.rotation.y = Math.PI / 2;
  mount.scale.setScalar(FIG);
  P.add(mount);

  K.root.add(P);
  return { g: P, prop, disc, elevator, rudder, mount };
}

/**
 * The plane's fixed parts drawn as one mesh a material, and all their creases as one set of lines (54 draws down to
 * 16). It is built part by part above so the crew can trace their wire copies from the parts (ghosts.js `wireOf`, in
 * makeGhosts), and baked after that. What moves (the propeller, elevator and rudder), what is see-through (the
 * windscreen) and the pilot's seat stay as they are.
 */
export function bakePlane(K) {
  const PL = K.plane, P = PL.g, keep = new Set([PL.prop, PL.elevator, PL.rudder, PL.mount]);
  const by = new Map(), folds = [], nm = new THREE.Matrix3(), gone = [];
  for (const o of [...P.children]) {
    if (keep.has(o) || !o.isMesh || (!Array.isArray(o.material) && o.material.transparent)) continue;
    o.updateMatrix();
    nm.getNormalMatrix(o.matrix);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const runs = Array.isArray(o.material) ? g.groups.map((r) => [r.start, r.start + r.count, o.material[r.materialIndex]]) : [[0, pos.count, o.material]];
    for (const [a, b, m] of runs) {
      if (!by.has(m)) by.set(m, { p: [], n: [], u: [] });
      const B = by.get(m);
      for (let i = a; i < b; i++) {
        v1.fromBufferAttribute(pos, i).applyMatrix4(o.matrix); B.p.push(v1.x, v1.y, v1.z);
        v1.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); B.n.push(v1.x, v1.y, v1.z);
        B.u.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      }
    }
    for (const c of o.children) if (c.isLineSegments) {
      const e = c.geometry.attributes.position;
      for (let i = 0; i < e.count; i++) { v1.fromBufferAttribute(e, i).applyMatrix4(o.matrix); folds.push(v1.x, v1.y, v1.z); }
      gone.push(c.geometry);
    }
    if (g !== o.geometry) g.dispose();
    gone.push(o.geometry);
    P.remove(o);
  }
  for (const [m, B] of by) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2));
    P.add(new THREE.Mesh(g, m));
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(folds, 3));
  P.add(new THREE.LineSegments(fg, K.crease));
  for (const g of gone) g.dispose();
}
