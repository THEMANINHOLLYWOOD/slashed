// Wrapped — the agents chapter in Spatial: an agent of its own, floating in the set, for the plane to fly round.
// On the regular reel the chapter is its wall of requests scrolling by (shots.js, agents), as before. In Spatial
// (the flight over the reel, aloft.js) the wall goes dark and this stands in front of it: a small paper figure with a
// glass visor, gold eyes and the slash on its chest, hands floating at its sides, and round it a ring of the calls it
// makes, each lighting up as it is made (gold for MCP, white for the API). The chapter's API and MCP buttons sort the
// ring as they sort the wall, and a drag spins it as it scrolls the wall.
//
// It is lit by its own materials (matcaps drawn here), so the chapter's dark set needs no light for it.
//
// Removable: delete this file and the lines marked "agent3d" in shots.js.

import * as THREE from 'three';
import { lerp, damp, ease, span } from './kit.js';
import { spatialWeight } from './words3d.js';
import { GOLD, GOLD_HI, GOLD_DEEP, GLOW_HI, hex } from './gold.js';

const TILES = 22, RING = 1.18;
const API = new THREE.Color(0xd6deef), MCP = new THREE.Color(hex(GOLD)), DIM = 0.1;

const hash = (n) => { const x = Math.sin(n * 91.7) * 43758.5453; return x - Math.floor(x); };

/** A matcap: the look of a lit ball, drawn. `base` its body, `shade` its far side, `rim` the light from behind. */
function matcap(base, shade, rim, spec = 0.5) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  let gr = g.createRadialGradient(100, 92, 8, 128, 128, 128);
  gr.addColorStop(0, base[0]); gr.addColorStop(0.55, base[1]); gr.addColorStop(1, shade);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  gr = g.createRadialGradient(128, 128, 96, 128, 128, 128);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, rim);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  if (spec > 0) {
    gr = g.createRadialGradient(92, 78, 0, 92, 78, 34);
    gr.addColorStop(0, `rgba(255,255,255,${spec})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The figure and its ring, made once (kept on the stage, like the wall). */
function build() {
  const paper = matcap(['#fffaf0', '#efe5d3'], '#8f8170', 'rgba(232,180,92,.55)', 0.35);
  const glass = matcap(['#3a3530', '#14120f'], '#050505', 'rgba(232,180,92,.35)', 0.9);
  const goldM = matcap([GOLD_HI, GOLD], GOLD_DEEP, `rgba(${GLOW_HI},.6)`, 0.8);
  const mat = (m) => (m ? new THREE.MeshMatcapMaterial({ matcap: m }) : new THREE.MeshBasicMaterial({ color: 0xeeeeee }));
  const root = new THREE.Group(); root.name = 'agent3d';
  const fig = new THREE.Group(); root.add(fig);
  // The body: a soft bean, wider at the shoulders, tapering away to nothing below (it floats).
  const prof = [new THREE.Vector2(0.004, -0.75)];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24, y = lerp(-0.72, 0.2, u);
    const r = 0.36 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.92)), 0.55) * (0.55 + 0.45 * u);
    prof.push(new THREE.Vector2(Math.max(0.004, r), y));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mat(paper));
  fig.add(body);
  const head = new THREE.Group(); head.position.y = 0.58; fig.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 40, 28), mat(paper)));
  // The visor: a band of dark glass round the front of the head, and two gold eyes in it.
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.348, 40, 16, Math.PI / 2 - Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.36, Math.PI * 0.27), mat(glass));
  head.add(visor);
  const eyeG = new THREE.CapsuleGeometry(0.026, 0.05, 4, 10);
  const eyeM = new THREE.MeshBasicMaterial({ color: hex(GOLD_HI), toneMapped: false });
  const eyes = [-1, 1].map((s) => { const e = new THREE.Mesh(eyeG, eyeM); e.position.set(0.085 * s, 0.02, 0.345); head.add(e); return e; });
  // The halo, turning slowly over it.
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 10, 64), mat(goldM));
  halo.position.y = 0.5; halo.rotation.x = Math.PI / 2 - 0.18; head.add(halo);
  // The slash on its chest.
  const slash = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.2, 0.02), new THREE.MeshBasicMaterial({ color: hex(GOLD), toneMapped: false }));
  slash.position.set(0, 0.02, 0.245); slash.rotation.z = -0.42; fig.add(slash);
  // Hands, floating at its sides.
  const handG = new THREE.SphereGeometry(0.085, 24, 16), handM = mat(paper);
  const hands = [-1, 1].map((s) => { const h = new THREE.Mesh(handG, handM); h.position.set(0.52 * s, -0.08, 0.06); fig.add(h); return h; });
  // The ring of calls.
  const ring = new THREE.Group(); ring.rotation.set(0.32, 0, -0.14); root.add(ring);
  const tileG = new THREE.BoxGeometry(0.3, 0.085, 0.018);
  const tiles = new THREE.InstancedMesh(tileG, new THREE.MeshBasicMaterial({ toneMapped: false }), TILES);
  tiles.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(TILES * 3), 3);
  const kind = new Uint8Array(TILES);
  for (let i = 0; i < TILES; i++) kind[i] = hash(i * 3.1 + 2) < 0.42 ? 2 : 1;
  tiles.frustumCulled = false;
  ring.add(tiles);
  return { root, fig, head, eyes, halo, hands, ring, tiles, kind, lit: new Float32Array(TILES), spin: 0, look: 0, blink: 0, nextBlink: 1.5 };
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(1, 1, 1), E = new THREE.Euler(), C = new THREE.Color();

/**
 * Each frame of the agents chapter. `st.filter` (0 all, 1 API, 2 MCP) and `st.boost` (the drag) are the chapter's
 * own; `wall` its wall, which fades as this comes in. Builds nothing until Spatial is first asked for.
 */
export function agentFrame(S, st, el, dt, wall) {
  const show = spatialWeight(S);
  let A = S.agent3d;
  if (!A) {
    if (show < 0.01) return;
    A = S.agent3d = build();
    A.root.position.set(0.05, 0.45, -0.25);
    S.world.add(A.root);
  }
  if (wall) wall.material.uniforms.uIn.value *= 1 - show;
  const sp = S.sprout, grow = sp ? sp.k * sp.k * (3 - 2 * sp.k) : 1;
  const a = ease.outQuint(span(el, 0.3, 1.2)) * show * grow;
  A.root.visible = a > 0.01;
  if (!A.root.visible) return;
  const t = S.time || 0;
  A.root.scale.setScalar(Math.max(1e-3, a));
  if (sp) A.root.position.set(lerp(sp.seed.x, 0.05, grow), lerp(sp.seed.y, 0.45, grow), lerp(sp.seed.z, -0.25, grow));
  else A.root.position.set(0.05, 0.45 + 0.07 * Math.sin(t * 0.9), -0.25);
  // It floats, and looks about: now at the lens, now away along its ring, now back.
  A.look = lerp(A.look, 0.38 * Math.sin(t * 0.31) + 0.12 * Math.sin(t * 0.83), damp(2, dt));
  A.fig.rotation.set(0.04 * Math.sin(t * 0.7), A.look * 0.5, 0.03 * Math.sin(t * 0.53));
  A.head.rotation.set(0.08 * Math.sin(t * 0.61 + 1), A.look * 0.6, 0);
  A.halo.rotation.z = t * 0.6;
  A.hands.forEach((h, i) => { const s = i ? 1 : -1; h.position.set(0.52 * s, -0.08 + 0.06 * Math.sin(t * 1.3 + i * 2.1), 0.06 + 0.04 * Math.sin(t * 0.9 + i)); });
  // Blinks, now and then.
  A.nextBlink -= dt;
  if (A.nextBlink <= 0) { A.blink = 0.16; A.nextBlink = 2.2 + 3.5 * hash(t); }
  A.blink = Math.max(0, A.blink - dt);
  const ey = A.blink > 0 ? 0.12 : 1;
  for (const e of A.eyes) e.scale.y = lerp(e.scale.y, ey, damp(30, dt));
  // The ring: it turns (faster under a drag), and each call lights as it is made, then cools.
  A.spin += (0.22 + 0.9 * (st.boost || 0)) * dt;
  const f = st.filter || 0;
  for (let i = 0; i < TILES; i++) {
    const ph = (i / TILES) * Math.PI * 2 + A.spin, k = A.kind[i];
    const age = (t * 0.22 + hash(i + 7)) % 1, hot = Math.pow(1 - age, 9);
    const keep = f === 0 ? 1 : f === k ? 1.6 : DIM;
    A.lit[i] = lerp(A.lit[i], keep, damp(5, dt));
    const r = RING + 0.05 * Math.sin(t * 0.7 + i);
    P.set(Math.cos(ph) * r, 0.06 * Math.sin(ph * 3 + t), Math.sin(ph) * r);
    Q.setFromEuler(E.set(0, -ph + Math.PI / 2, 0));
    const s = 0.7 + 0.3 * Math.min(1, A.lit[i]);
    SC.set(s, s, s);
    A.tiles.setMatrixAt(i, M4.compose(P, Q, SC));
    C.copy(k === 2 ? MCP : API).multiplyScalar(Math.min(1.6, (0.35 + 1.3 * hot) * A.lit[i]));
    A.tiles.setColorAt(i, C);
  }
  A.tiles.instanceMatrix.needsUpdate = true;
  A.tiles.instanceColor.needsUpdate = true;
}

/** The chapter is over: it goes (and comes back, as made, the next time the chapter does). */
export function agentOff(S) { if (S.agent3d) S.agent3d.root.visible = false; }
