// Slashed — the person's agents, flying with them (Spatial's flight).
//
// While the visitor flies, their agents on Slash (agents.js: the ones that come with the year and any they added) fly
// along ahead of the plane, up to six of them: each a wireframe of the plane itself, thin silver lines and nothing
// else (no figure, no face), with its name over it and, while it is looked at or flown with, one of the things it
// knows about the year. Each one trails a thin smoke. An agent put up or put away in flight grows out of a spark, or folds back into one.
//
// They keep company with the plane, a little ahead of it. Fly into the smoke behind one of them (their wake) and you
// are drawn along with them, faster. Hold one of them in the sight for a moment and you fly together: the plane takes
// a place beside them and keeps it, until the stick is moved. Tap or click a name and that agent talks (agentchat.js,
// opened by the flight layer); the plane flies with it for as long as the talk is open.
//
//   makeGhosts(K, S)          once, into the flight's kit (after the plane: they are drawn from it)
//   resetGhosts(G, F)         each take-off: they gather in place, from a spark, round the plane
//   stepGhosts(G, S, F, dt)   each frame, after the plane has moved
//   crewOnLine(G, a, b)       whether a shot from a to b would reach one of them (it stops short: they are never hit)
//   hideGhosts(G)
//
// Who flies comes from the flight layer (F.hud.agents, the agents that are up, and F.hud.agentsV, bumped when that
// list changes; none when agents.js is not there). What it tells the flight (on its state F): F.draft (0 … 1, how far
// into someone's wake the plane is) and F.draftCap (a speed not to pass while in it, so it never runs into them);
// F.lockH (whom the plane flies with) is set here and cleared by the flight when the stick is moved, and G.slot is the
// place beside them that the flight steers for. To the layer: F.hud.tags (where each name is on screen, to be tapped);
// from it, F.hud.chat (the id of the agent being talked to, whom the plane then flies with).
//
// Removable: delete this file and the lines in flight.js marked "ghosts".

import * as THREE from 'three';
import { clamp, lerp, damp, smooth, canvas2d } from './kit.js';

// Where each of them flies in the formation (metres, in the formation's own heading: x to its right, y up, z behind
// it, from the point that keeps company with the plane), the first agent in the first place and so on.
// They fly in three rows, as seen from the lens behind the plane: the nearest two low and to either side, the next two
// higher and further out, the last two highest of all. Each row stands far enough above the one before it on screen
// that the names and lines over a row have the sky between them and the next row to themselves (about 100 px a row at
// the flight's 62° lens), so nobody's words land on anybody else.
// `side`: which side of them the plane takes when it flies with them (out of the formation; the two at the back, in
// toward the middle, clear of the row ahead).
const SLOTS = [
  { at: [-2.9, 0.7, -5.6], side: -1 },
  { at: [2.9, 0.5, -6], side: 1 },
  { at: [-6.2, 2.7, -10.6], side: -1 },
  { at: [6.4, 2.6, -11], side: 1 },
  { at: [2.8, 4.4, -16.8], side: -1 },
  { at: [-3.2, 4.8, -17.4], side: 1 },
];
export const CREW_SIZE = SLOTS.length;    // the most that fly at once (agents.js MAX_UP)
const WIRE = 0.75;                // a flyer is the plane drawn in lines, at this size: 1.3 m wing tip to wing tip
const WIRE_COL = [1.12, 1.15, 1.22];      // its lines, brighter than white where they cross (the lens's glow takes them)
const WEAVE = 0.35, BOB = 0.3;    // how far each one drifts in its lane, side to side and up and down
const RING_R = 2.5, RING_Y = 1.32;
const TAG_H = 30;                 // the tag's height on screen, CSS pixels (its line, and its name under it)
const SAY = 4.6;                  // how long each one has the floor
const GROW = 1.6, FOLD = 0.9;     // out of a spark, and back into one (s)

// Keeping company, and flying their own line.
const KEEP_ALONG = 1.2, KEEP_ACROSS = 0.2;   // how hard the formation closes on the plane, along its way and across it (per s)
const LAG_MAX = 0.4;              // keeping company, the furthest the formation's heading trails the plane's (rad)
const OFF_MAX = [3.5, 4.5];       // … and the furthest the plane is from the formation's middle: across it, and ahead of it (m)
const CREW_MAX = 11.5;            // the fastest they go: Shift (14) catches them up
const CREW_V = 8.8;               // their own speed, flying their own line
const EDGE = 62;                  // flying their own line, they turn back toward the middle past this far out
// The wake: from 2 to 10 m behind one of them, 0.5 m either side of their line close up, opening to 2.7 m at 10 m.
const DRAW = 0.2;                 // with someone in their wake they speed up this much (a little less than the plane
                                  // does in it, flight.js DRAFT: it closes on them gently, and the cap keeps it off them)
// Flying together.
const HOLD = 0.8, HOLD_R = 40;    // held this long within this many pixels of the sight (plus their own size)
// Your place beside them: to one side, a little behind and 1.2 m below (stepped down, as a wingman flies), so they are
// in view over the plane. On a wide screen 2.4 m out and 2.6 back; on an upright phone, which sees little to either
// side, 1.2 m out and 4.5 back (so they stand inside the frame, over the plane, not off its edge).
const SLOT_SIDE = [1.2, 2.4], SLOT_BACK = [4.5, 2.6], SLOT_DOWN = 1.2;
// Room. A flyer is about 1.3 m across, 0.4 tall and 1 m long (its `box`, about 0.84 m from its middle to a corner); the
// plane 1.7 m wing tip to wing tip and 1.3 long (about 0.95 m).
const CLEAR = 2.1;                // plane to flyer, middle to middle, at the least: 0.95 + 0.84 and a margin
const CLEAR_CREW = 1.8;           // flyer to flyer: 0.84 + 0.84 and a margin
const SPRING = 6;                 // how quickly one moves out of the plane's way (a critically damped spring, per s)
const HUD_GAP = 14;               // the top of a flyer is held this far (CSS px) under the HUD along the top of the screen
const HUD_AHEAD = 10;             // (or, rising over something, it goes on ahead of its place as far as this, m)

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3();
const M4 = new THREE.Matrix4(), B3 = new THREE.Box3();
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(), NEAR1 = new THREE.Vector3(), GUN1 = new THREE.Vector3(), CAMUP = new THREE.Vector3(), CAMFW = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** t as it is, up to most of L; past that, eased so it comes ever closer to L and never reaches it. */
function soft(t, L) {
  const a = Math.abs(t), k = L * 0.8;
  return a <= k ? t : Math.sign(t) * (k + (L - k) * Math.tanh((a - k) / (L - k)));
}

/** The box round everything `obj` draws, in its own space. */
function localBox(obj) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), out = new THREE.Box3();
  obj.traverse((o) => {
    if (!(o.isMesh || o.isLineSegments) || !o.visible || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    out.union(B3.copy(o.geometry.boundingBox).applyMatrix4(M4.multiplyMatrices(inv, o.matrixWorld)));
  });
  return out;
}

/**
 * Where box `b` (in the space of matrix `m`) lands on screen, in CSS pixels [x0, y0, x1, y1], written into `out`;
 * null if behind the lens.
 */
function rectOf(b, m, cam, W, H, out) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < 8; k++) {
    v1.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(m).project(cam);
    if (v1.z > 1) return null;
    const x = (v1.x * 0.5 + 0.5) * W, y = (-v1.y * 0.5 + 0.5) * H;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1;
  return out;
}
const byDist = (p, q) => p.dist - q.dist;

/** A flyer appearing or folding away: a spark where it is. */
function sparkAt(K, p, n) {
  for (let k = 0; k < n; k++) K.fire.spark(p.x, p.y, p.z, (Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 2, (Math.random() - 0.5) * 2.4, 0.7 + Math.random() * 0.5, 0.16);
}
/** How far apart two screen rects are, in margins (`px` across, `py` up and down): 1 = by the margin, ≤ 0 = touching. */
const apart = (r, b, px, py) => Math.max((b[0] - r[2]) / px, (r[0] - b[2]) / px, (b[1] - r[3]) / py, (r[1] - b[3]) / py);

/** The point of the stretch a→b nearest to c (into `out`). */
function nearestOn(c, a, b, out) {
  v5.subVectors(b, a);
  const L = v5.lengthSq();
  return out.copy(a).addScaledVector(v5, L > 0 ? clamp(v4.subVectors(c, a).dot(v5) / L, 0, 1) : 0);
}

/**
 * The plane in lines: the edges of every part of the flight's own plane (its creases, not the facets of a round
 * part), in two pieces, the airframe and the propeller (which turns), the propeller with the faint circle it sweeps.
 * Built once; every flyer draws the same two.
 */
function wireOf(plane) {
  const P = plane.g;
  P.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(P.matrixWorld).invert();
  const propInv = new THREE.Matrix4().copy(plane.prop.matrixWorld).invert();
  const body = [], prop = [], propC = [];
  const skip = new Set();
  if (plane.mount) plane.mount.traverse((o) => skip.add(o));               // (not the pilot)
  P.traverse((o) => {
    if (!o.isMesh || skip.has(o) || !o.geometry) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && m.transparent) return;                                        // (not the windscreen, nor the prop's disc)
    let inProp = false;
    for (let p = o.parent; p; p = p.parent) if (p === plane.prop) { inProp = true; break; }
    const e = new THREE.EdgesGeometry(o.geometry, 25);
    e.applyMatrix4(M4.multiplyMatrices(inProp ? propInv : inv, o.matrixWorld));
    const a = e.attributes.position.array;
    for (let i = 0; i < a.length; i++) (inProp ? prop : body).push(a[i]);
    if (inProp) for (let i = 0; i < a.length / 3; i++) propC.push(1, 1, 1);
    e.dispose();
  });
  // The circle the blade sweeps, faint.
  const n = 40, r = 0.42;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    prop.push(Math.cos(a0) * r, Math.sin(a0) * r, -0.004, Math.cos(a1) * r, Math.sin(a1) * r, -0.004);
    propC.push(0.22, 0.22, 0.22, 0.22, 0.22, 0.22);
  }
  const geo = (arr, col) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col || arr.map(() => 1), 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  return { body: geo(body), prop: geo(prop, propC), propAt: plane.prop.position.clone() };
}

/**
 * The tag: a name in the mono caps the site uses for eyebrows, and the line over it. No box behind it. Sheets of one
 * size, laid on one spot: the name (it stays), the line (one of the agent's lines, when it is that one's turn to
 * speak; written in again for the next turn), and "Flying with …" (while the plane flies with them), so a line coming
 * and going never moves or dims the name.
 */
const SCALE = 2;
const MONO = `500 ${10 * SCALE}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
const SANS = `400 ${12.5 * SCALE}px Inter, -apple-system, "Helvetica Neue", sans-serif`;
function tag(name, lines) {
  const H = TAG_H * SCALE;
  const [, g] = canvas2d(4, 4);
  const withLine = `Flying with ${name}`;
  g.font = SANS;
  const widths = lines.map((l) => g.measureText(l).width), ww = g.measureText(withLine).width;
  g.font = MONO;
  const nm = name.toUpperCase(), nw = g.measureText(nm).width + nm.length * 1.6 * SCALE;
  const W = Math.ceil(Math.max(ww, nw, ...widths) + 8 * SCALE);
  const sheet = (draw) => {
    const [cv, gg] = canvas2d(W, H);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    t.paint = (fn) => { gg.clearRect(0, 0, W, H); gg.textAlign = 'center'; gg.textBaseline = 'top'; fn(gg); t.needsUpdate = true; };
    t.paint(draw);
    return t;
  };
  const words = (text) => (gg) => { gg.font = SANS; gg.fillStyle = 'rgba(233,237,244,.74)'; gg.fillText(text, W / 2, 0); };
  const tLine = sheet(words(lines[0] || '')), tWith = sheet(words(withLine));
  const tName = sheet((gg) => {
    gg.font = MONO; gg.fillStyle = '#e9edf4';
    if ('letterSpacing' in gg) gg.letterSpacing = `${1.6 * SCALE}px`;
    gg.fillText(nm, W / 2, 18 * SCALE);
  });
  const mk = (map) => new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
  const said = new THREE.Sprite(mk(tLine)), named = new THREE.Sprite(mk(tName)), along = new THREE.Sprite(mk(tWith));
  for (const s of [said, named, along]) { s.renderOrder = 990; s.center.set(0.5, 0); s.frustumCulled = false; }
  const T = {
    line: said, name: named, with: along, sprites: [said, named, along], w: W / SCALE, h: H / SCALE, nw: nw / SCALE + 8, maps: [tLine, tName, tWith],
    lines, k: 0, lw: 0, ww: ww / SCALE + 8,
    /** Line `k` of theirs on the line's sheet, for their next turn. */
    say(k) { T.k = k; tLine.paint(words(lines[k] || '')); T.lw = Math.max(widths[k] || 0, ww) / SCALE + 8; },
    dispose() { for (const m of T.maps) m.dispose(); for (const s of [said, named, along]) s.material.dispose(); },
  };
  T.lw = Math.max(widths[0] || 0, ww) / SCALE + 8;
  return T;
}

export function makeGhosts(K, S) {
  const root = new THREE.Group();
  root.name = 'ghosts';
  const wire = wireOf(K.plane);
  // One flyer for each place, made once; an agent is given one when it goes up, and gives it back when it is put away.
  const pool = SLOTS.map((slot, i) => {
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    mat.color.setRGB(...WIRE_COL);
    const g = new THREE.Group(), w = new THREE.Group();
    w.scale.setScalar(WIRE);
    const body = new THREE.LineSegments(wire.body, mat), prop = new THREE.LineSegments(wire.prop, mat);
    prop.position.copy(wire.propAt);
    w.add(body, prop); g.add(w);
    g.visible = false;
    root.add(g);
    const box = localBox(g).expandByScalar(0.04);
    const H = {
      ...slot, i, g, w, prop, mat, box, mid: box.getCenter(new THREE.Vector3()),
      p: new THREE.Vector3(), c: new THREE.Vector3(), base: new THREE.Vector3(), av: new THREE.Vector3(), avV: new THREE.Vector3(),
      up: 0, say: 0, show: 0, agent: null, T: null, on: false,
      // (where it and its words are on screen, written in place each frame: nothing made new as it flies)
      rFigA: [0, 0, 0, 0], rName: [0, 0, 0, 0], rLine: [0, 0, 0, 0], placed: false, tag: { agent: null, x: 0, y: 0, r: [0, 0, 0, 0] },
    };
    H.wName = { H, r: H.rName }; H.wLine = { H, r: H.rLine };
    return H;
  });
  K.root.add(root);
  return {
    root, pool, list: [], ph: 0, th: 0, t: 0, k: 1, planeBox: null, agentsV: -1, tags: [],
    order: [], words: [], planeA: [0, 0, 0, 0], ringRA: [0, 0, 0, 0],
    A: { p: new THREE.Vector3(), v: new THREE.Vector3(), psi: 0, lead: 0, turn: 0 },
    slot: new THREE.Vector3(), slotVel: new THREE.Vector3(), slotFor: null, holdH: null, holdP: 0, ring: { H: null, p: 0, a: 0 },
  };
}

/** Fresh, for a flyer about to grow out of its spark at `t0` (seconds into the flight). */
function fresh(H, t0) {
  H.up = 0; H.say = 0; H.show = 0; H.clear = 1; H.lineClear = 0; H.ls = 0; H.held = 0; H.withA = 0; H.lift = 0; H.o = 0;
  H.sparked = false; H.folded = false; H.leaving = false; H.t0 = t0; H.g.visible = false; H.av.set(0, 0, 0); H.avV.set(0, 0, 0);
  H.rFig = null; H.placed = false; H.wake = 0;
  H.hudPx = 0; H.hudA = 1; H.figUp = 30; H.figHW = 30;
}

/** Take-off: the formation stands round the plane where it starts, and each flyer gathers out of a spark. */
export function resetGhosts(G, F) {
  const A = G.A;
  A.p.copy(F.p); A.psi = F.psi; A.lead = 0; A.turn = 0;
  A.v.set(-Math.sin(F.psi), 0, -Math.cos(F.psi)).multiplyScalar(F.speed || CREW_V);
  G.ph = 0; G.th = 0; G.t = 0;
  G.speaker = null; G.sayT = SAY; G.lastI = -1; G.lookH = null; G.lookT = 0;
  G.holdH = null; G.holdP = 0; G.ring.H = null; G.ring.p = 0; G.ring.a = 0; G.slotFor = null; G.left = G.was = null;
  F.draft = 0; F.draftCap = Infinity; F.lockH = null; F.apH = null;
  // Whoever is up now flies from the start, each out of a spark a moment after the last.
  for (const H of G.list) { H.on = false; H.g.visible = false; }
  G.list.length = 0;
  G.agentsV = -1;
  syncAgents(G, F, true);
}

/** Who is up (the flight layer's list) against who flies: new ones take a free place, put-away ones fold away. */
function syncAgents(G, F, start = false) {
  const hud = F.hud || {};
  if (hud.agentsV === G.agentsV) return;
  G.agentsV = hud.agentsV;
  const want = (hud.agents || []).slice(0, SLOTS.length), ids = new Set(want.map((a) => a.id));
  for (const H of G.list) if (!ids.has(H.agent.id) && !H.leaving) {
    H.leaving = true;
    if (F.lockH === H) F.lockH = null;
    if (G.holdH === H) { G.holdH = null; G.holdP = 0; }
  }
  for (const H of G.list) {                                              // (one still up keeps its place and its words)
    const a = want.find((x) => x.id === H.agent.id);
    if (a && !H.leaving) H.agent = a;
  }
  let n = 0;
  for (const a of want) {
    if (G.list.some((H) => H.agent.id === a.id && !H.leaving)) continue;
    const H = G.pool.find((q) => !q.on);
    if (!H) break;                                                       // (every place taken, some still folding away)
    if (H.T) { G.root.remove(H.T.line, H.T.name, H.T.with); H.T.dispose(); }
    H.agent = a;
    H.T = tag(a.name, a.facts && a.facts.length ? a.facts : [a.role || '']);
    H.T.say(0);
    H.fact = -1;
    G.root.add(H.T.line, H.T.name, H.T.with);
    H.on = true;
    fresh(H, start || G.t < 0.5 ? 0.5 + n * 0.22 : G.t);               // (at take-off, one after another)
    n++;
    G.list.push(H);
  }
  // A place given up in this same change may be wanted by one still waiting: it is taken next frame (agentsV again).
  if (want.some((a) => !G.list.some((H) => H.agent.id === a.id && !H.leaving))) G.agentsV = -1;
  G.list.sort((p, q) => p.i - q.i);
}

/** Room for words at `r` (CSS px) under the HUD's pieces along the top (flight.js hud.band): none behind one, all of
 *  it 8 px clear below. */
function underBand(r, band) {
  let room = 1;
  if (band) for (const b of band) if (r[2] > b[0] - 8 && r[0] < b[2] + 8) room = Math.min(room, smooth(b[3] - 10, b[3] + 8, r[1]));
  return room;
}

/** How far a flyer at (x, z), `y` high, rises to clear whatever stands there: a ring's rim, the pilot's canopy, a
 *  portal's top or a flight of cards (eased in over the last metres before it). */
function liftAt(K, F, x, z, y) {
  let lift = 0;
  for (const R of K.rings) {
    const d = Math.hypot(x - R.c.x, z - R.c.z), w = smooth(10, 4.8, d);
    if (w > 0) lift = Math.max(lift, (R.c.y + RING_R * RING_Y + 1.5 - y) * w);
  }
  if (F.bail && K.chute) {                                              // (chute: over the pilot's canopy, well clear)
    const c = K.chute.rig.position, d = Math.hypot(x - c.x, z - c.z), w = smooth(9, 4, d);
    if (w > 0) lift = Math.max(lift, (c.y + 2.5 - y) * w);
  }
  if (K.portals) for (const P of K.portals.list) {                      // (portals: over the top of one, well clear)
    if (!P.dest) continue;
    const d = Math.hypot(x - P.c.x, z - P.c.z), w = smooth(15, 7.5, d);
    if (w > 0) lift = Math.max(lift, (P.topY + 2.2 - y) * w);
  }
  for (const cd of F.cards) {
    if (cd.st !== 0) continue;
    const d = Math.hypot(x - cd.c.x, z - cd.c.z), w = smooth(10.5, 5.2, d);
    if (w > 0) lift = Math.max(lift, (cd.c.y + 2.8 - y) * w);
  }
  return lift;
}

/**
 * Each frame. Why none of them ever passes through another, or through the plane:
 *   · every one keeps its own slot in a formation, turned only about the vertical. Turning a set of points about one
 *     of them keeps every distance among them, so the formation swings wide and late through a turn but nobody's
 *     distance to anybody changes;
 *   · a flyer takes up about 1.3 m across (wing tip to wing tip) and 1 m along the way it flies (its `box`). The two
 *     in a row stand 2.3 m or more apart across it (at the narrowest screen, where the formation is drawn in toward
 *     the middle: `G.k`), more than a flyer's span plus both side-to-side drifts (1.3 + 2 × 0.35 m); the rows stand
 *     4.6 m or more apart along it, and however many fly (none to six), each keeps its own place;
 *   · anything else they do on their own is straight up or down (rising over a ring or a flight of cards ahead,
 *     keeping above the hills), which never brings two of them nearer across the ground; out from behind the HUD
 *     along the top they go lower on the screen (down, or on ahead along the way while rising over something),
 *     and should that ever bring two of them closer than CLEAR_CREW, they are set apart as below;
 *   · the formation keeps company with the plane but is its own: it can fall behind (Shift outruns it) or fly its own
 *     line, so the plane can come in among them. So each one also keeps out of the plane's way: out of the stretch
 *     the plane will fly in the next 1.2 s (and, while the guns are going, out of their line), by at least CLEAR,
 *     moving off to its own side of the formation on a spring; and should anything still bring the two closer than
 *     that, or two of them closer than CLEAR_CREW, they are set apart on the spot;
 *   · the place the plane takes to fly with one of them (G.slot) is to one side of them (out of the formation, or for
 *     the two at the back, in toward the middle), a little behind and 1.2 m below: 2.4 m out and 2.6 back on a wide
 *     screen, 1.2 out and 4.5 back on an upright phone. That keeps 2.7 m or more from every one of them at any
 *     screen (never in another's lane: the rows are 4.6 m apart along the way and stand at different heights), and
 *     the guns' line from there passes 1.7 m or more from anyone ahead (a shot stops short at 1.1 m: crewOnLine).
 */
export function stepGhosts(G, S, F, dt) {
  const K = F.K, t = S.time, A = G.A, I = F.input || {};
  G.t += dt;
  syncAgents(G, F);
  // Talking to one of them (the flight layer's chat): the plane flies with that one while the talk is open.
  const chat = F.hud && F.hud.chat;
  if (chat) {
    const H = G.list.find((q) => q.agent.id === chat && !q.leaving);
    if (H && F.lockH !== H) { F.lockH = F.apH = H; G.holdH = null; G.holdP = 0; G.speaker = H; G.sayT = 0; G.lastI = H.i; }
  }
  // The formation draws in on a narrow screen (an upright phone sees little to either side).
  G.k = lerp(G.k, clamp((S.aspect || 1.6) / 1.3, 0.4, 1), damp(2, dt));
  // (and there it keeps closer to the plane's heading and its line, and flies a little smaller: an upright phone sees
  // only some 30° across, so a formation lagging a turn as far as it does on a wide screen is out of the frame)
  const narrow = clamp((1 - G.k) / 0.6);

  // ---- where the formation is. Keeping company: it closes on the plane, quickly along the way and slowly across it,
  //      never faster than CREW_MAX, and turns with it, late. Its own line (while the plane is in someone's wake, has
  //      one of them in the sight, or flies with one): straight on at its own speed, turning back from the edge of the
  //      map, clear of the hills. The one eases into the other.
  // (A hold counts once it is a deliberate one: one swept through the sight in a turn is not looking at them.)
  const own = !!F.lockH || F.draft > 0.2 || G.holdP > 0.15;
  A.lead = lerp(A.lead, own ? 1 : 0, damp(own ? 2.2 : 0.8, dt));
  const psi0 = A.psi, r = Math.hypot(A.p.x, A.p.z);
  const back = clamp(wrap(Math.atan2(A.p.x, A.p.z) - A.psi), -1, 1) * 0.5 * smooth(EDGE, EDGE + 18, r);
  A.psi = wrap(A.psi + lerp(wrap(F.psi - A.psi) * damp(lerp(1.5, 2.6, narrow), dt), back * dt, A.lead));
  // (Keeping company, it is never further behind the plane's heading than LAG_MAX: eased, so a short turn still swings
  // it wide and late, and a long hard one, which left it ever further behind, no longer swings it out of the frame. On
  // its own line, the plane turning away from it, much further: then it comes round after the plane, at the frame's edge.)
  const lag = wrap(F.psi - A.psi);
  A.psi = wrap(A.psi + lag - soft(lag, lerp(LAG_MAX, 1, A.lead)));
  A.turn = lerp(A.turn, wrap(A.psi - psi0) / Math.max(dt, 1e-4), damp(4, dt));
  const fA = v1.set(-Math.sin(A.psi), 0, -Math.cos(A.psi));
  const e = v2.copy(F.p).sub(A.p), along = e.dot(fA);
  const vKeep = v3.copy(F.fw).multiplyScalar(F.speed).addScaledVector(fA, along * KEEP_ALONG).addScaledVector(e.addScaledVector(fA, -along), lerp(KEEP_ACROSS, 0.6, narrow));
  if (vKeep.length() > CREW_MAX) vKeep.setLength(CREW_MAX);
  const ground = F.ground || (() => 0);
  const ahead = ground(A.p.x + fA.x * 20, A.p.z + fA.z * 20);
  const alt = clamp(A.p.y, Math.max(ground(A.p.x, A.p.z), ahead) + 8, 44);
  const vOwn = v4.copy(fA).multiplyScalar(CREW_V * (1 + DRAW * F.draft)).addScaledVector(UP, clamp((alt - A.p.y) * 0.6, -2.5, 2.5));
  A.v.lerp(vKeep.lerp(vOwn, A.lead), damp(2.2, dt));
  A.p.addScaledVector(A.v, dt);
  // (and keeping company, the plane is never further from its middle than OFF_MAX, across it or out ahead of it: eased
  // the same way. Shift still takes the plane in among them, as far as between the rows. On its own line, further.
  // Not while the plane flies with one of them: its place is set from their middle, and their middle drawn along after
  // a plane that is holding that place had the two chase each other ever faster, out past the edge of the map.)
  {
    const ex = F.p.x - A.p.x, ez = F.p.z - A.p.z, cs = Math.cos(A.psi), sn = Math.sin(A.psi);
    const al = -ex * sn - ez * cs, ac = ex * cs - ez * sn;
    const al2 = al > 0 ? soft(al, lerp(OFF_MAX[1], 9, A.lead)) : al, ac2 = soft(ac, lerp(OFF_MAX[0], 8, A.lead));
    const free = F.apH ? 1 - smooth(0, 1, F.ap || 0) : 1;
    // (e - e', in the world: e' is al2 along the heading (-sn, -cs) and ac2 across it (cs, -sn))
    A.p.x += ((al - al2) * -sn + (ac - ac2) * cs) * free;
    A.p.z += ((al - al2) * -cs + (ac - ac2) * -sn) * free;
  }
  // (Flying their own line, they also draw in a little across: the plane is among them or beside one, and from there
  // a formation as wide as it keeps in company is wider than the frame.)
  G.kx = Math.max(0.4, G.k * lerp(1, 0.75, A.lead));
  const speedA = A.v.length();
  // How they lie in the air: banking into the formation's turns, nosing up a climb.
  G.ph = lerp(G.ph, lerp(F.ph, clamp(A.turn * 0.8, -0.6, 0.6), A.lead), damp(2.2, dt));
  G.th = lerp(G.th, lerp(F.th, Math.asin(clamp(A.v.y / Math.max(1, speedA), -0.6, 0.6)), A.lead), damp(1.8, dt));
  const c = Math.cos(A.psi), s = Math.sin(A.psi);
  const toWorld = (ox, oy, oz, out) => out.set(A.p.x + c * ox + s * oz, A.p.y + oy, A.p.z - s * ox + c * oz);

  // (None of them says anything while the flight's own message is up.)
  const busy = F.hud && F.hud.busy ? F.hud.busy() : false;
  const W = S.w_ || 1280, Hh = S.h_ || 800, f = Hh / 2 / Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2);
  // How much of a tag `r` (CSS px) the frame has room for: clear of its edges, and of the flight's own lines along the
  // top (the count) and the bottom (the hint).
  // (and of the HUD's pieces along the top, flight.js hud.band, where they reach lower: the agents' row on a phone)
  const roomFor = (rc) => Math.min(smooth(10, 26, rc[0]), smooth(10, 26, W - rc[2]), smooth(64, 84, rc[1]), smooth(90, 110, Hh - rc[3]), underBand(rc, band));
  const right = RIGHT.setFromMatrixColumn(S.camera.matrixWorld, 0);
  CAMUP.setFromMatrixColumn(S.camera.matrixWorld, 1); CAMFW.setFromMatrixColumn(S.camera.matrixWorld, 2).negate();
  const band = F.hud && F.hud.band ? F.hud.band() : null;             // (flight.js: the HUD along the top, on screen)
  // The plane's next 1.2 s, and the guns' line while they are going.
  const fw = F.fw, firing = I.fire || I.burst > 0;
  const near0 = F.p, near1 = NEAR1.copy(F.p).addScaledVector(fw, Math.max(4, F.speed * 1.2));
  const gun1 = GUN1.copy(F.p).addScaledVector(fw, 40);

  for (const H of G.list) {
    const a = H.at, ox = a[0] * G.kx + Math.sin(t * 0.62 + H.i * 1.9) * WEAVE, oz = a[2];
    const B = toWorld(ox, a[1] + Math.sin(t * 1.05 + H.i * 2.3) * BOB, oz, H.base);
    // Over whatever stands ahead: a ring (its rim) or a flight of cards, by rising before reaching it.
    const lift = liftAt(K, F, B.x, B.z, B.y);
    B.y += lift;
    H.liftY = lift;
    // (hAt is the map's; the plane already keeps above it: this keeps a flyer off a hill beside its path.)
    B.y = Math.max(B.y, ground(B.x, B.z) + 1.6);

    // Out of the plane's way: its middle (`mid`, ahead of where it is held) kept CLEAR from the plane's next stretch,
    // and from the guns' line while they fire, moving off to its own side.
    const mx = B.x + fA.x * -H.mid.z, my = B.y + H.mid.y, mz = B.z + fA.z * -H.mid.z;
    const want = v2.set(0, 0, 0);
    for (let k = 0, n = firing ? 2 : 1; k < n; k++) {
      const p1 = k ? gun1 : near1, room = k ? 1.5 : CLEAR;
      const q = nearestOn(v3.set(mx, my, mz), near0, p1, v4);
      const d = v3.sub(q);                                         // from the line to the flyer
      d.addScaledVector(fw, -d.dot(fw));
      const dist = d.length(), need = room - dist;
      if (need <= 0) continue;
      // (Right on the line: off to its own side of the formation, and a little up.)
      const side = Math.sign(a[0]) || 1;
      const dir = dist > 0.25 ? d.multiplyScalar(1 / dist) : d.set(c * side, 0.4, -s * side).normalize();
      if (need * 1.1 > want.length()) want.copy(dir).multiplyScalar(need * 1.1);
    }
    // (A critically damped spring: it moves off smoothly, and comes back once the plane has gone by.)
    H.avV.addScaledVector(v3.copy(want).sub(H.av).multiplyScalar(SPRING * SPRING).addScaledVector(H.avV, -2 * SPRING), dt);
    H.av.addScaledVector(H.avV, dt);
    H.p.copy(B).add(H.av);
    // Out from behind the flight's own lines along the top (flight.js hud.band: the count, its controls, the agents'
    // row): a flyer that would stand behind one of them on the screen is held lower, by as much as it would reach into
    // it and a margin, eased. (Measured from where it would be, not where it is held: nothing to chase.)
    let need = 0;
    if (band && band.length) {
      v3.copy(H.p).project(S.camera);
      if (v3.z < 1) {
        const sx = (v3.x * 0.5 + 0.5) * W, top = (-v3.y * 0.5 + 0.5) * Hh - H.figUp;
        for (const b of band) {
          const across = Math.min(sx + H.figHW - b[0], b[2] - sx + H.figHW) + 16;   // (how far within it, across)
          if (across > 0) need = Math.max(need, smooth(0, 20, across) * (b[3] + HUD_GAP - top));
        }
      }
    }
    H.hudPx = lerp(H.hudPx, Math.max(0, need), damp(need > H.hudPx ? 14 : 2.5, dt));
    if (H.hudPx > 0.05) {
      // (Rising over a ring, a portal or the cards it cannot go lower: it goes on ahead instead, as far as HUD_AHEAD,
      // where the same height stands lower on the screen, and over whatever stands there too. In between, some of each.
      // Whatever is still left behind the HUD fades there: see hudA.)
      const k = smooth(0.1, 0.8, lift);
      if (k < 1) H.p.addScaledVector(CAMUP, -H.hudPx * (1 - k) * S.camera.position.distanceTo(H.p) / f);
      if (k > 0) {
        // (s metres along the heading moves it fA.CAMUP up and fA.CAMFW deeper in the lens's view; s is what brings
        // f y / depth down by dn pixels)
        v3.copy(H.p).applyMatrix4(S.camera.matrixWorldInverse);
        const dz = -v3.z, py = (v3.y * f) / Math.max(dz, 0.5), dn = H.hudPx * k;
        const den = (py - dn) * fA.dot(CAMFW) - f * fA.dot(CAMUP);
        if (dz > 0.5 && py > dn + 2 && den > 1) {
          H.p.addScaledVector(fA, Math.min(HUD_AHEAD, (dz * dn) / den));
          const l2 = liftAt(K, F, H.p.x, H.p.z, B.y - lift);
          if (l2 > lift) H.p.y += l2 - lift;
        }
      }
    }
  }
  // Should anything still have brought two of them, or one and the plane, too close: set apart, on the spot.
  for (let i = 0; i < G.list.length; i++) {
    const P = G.list[i];
    for (let j = i + 1; j < G.list.length; j++) {
      const Q = G.list[j], d = v3.subVectors(Q.p, P.p), l = d.length();
      if (l < CLEAR_CREW && l > 1e-4) { d.multiplyScalar((CLEAR_CREW - l) / (2 * l)); Q.p.add(d); P.p.sub(d); }
    }
    const d = v3.subVectors(P.p, F.p), l = d.length();
    if (l < CLEAR && l > 1e-4) P.p.addScaledVector(d, (CLEAR - l) / l);
  }

  // ---- the wake: behind one of them, close to their line, flying their way (not while flying with one of them: the
  //      place beside them is out of everyone's wake, and the two would only pull at each other)
  let best = 0, cap = Infinity;
  for (const H of G.list) {
    H.wake = 0;
    if (H.up < 0.9 || F.lockH || F.apH) continue;
    const rr = v3.subVectors(F.p, H.p), bk = -rr.dot(fA);
    const side = rr.addScaledVector(fA, bk).length();
    // (Whether the plane is in their wake, whichever way it points: the sight's hold waits while it is. See the hold.)
    H.wake = smooth(1.2, 2.2, bk) * smooth(11.5, 9.5, bk) * smooth(0.55 + 0.24 * bk, 0.3 + 0.12 * bk, side);
    const w = smooth(1.6, 2.6, bk) * smooth(11, 8.5, bk) * smooth(0.5 + 0.22 * bk, 0.25 + 0.11 * bk, side) * smooth(0.75, 0.92, fw.dot(fA));
    if (w > best) { best = w; cap = speedA + clamp((bk - 3.2) * 1.2, -2, 6); }
  }
  F.draft = lerp(F.draft || 0, best, damp(best > F.draft ? 1.1 : 1.8, dt));
  F.draftCap = best > 0.01 ? cap : Infinity;

  // ---- the place beside the one the plane flies with (or is easing away from): out on their far side, a little back
  const L = F.lockH || F.apH;
  if (L) {
    const w = (G.k - 0.4) / 0.6;
    const P = toWorld(L.at[0] * G.kx + L.side * lerp(SLOT_SIDE[0], SLOT_SIDE[1], w), L.at[1] - SLOT_DOWN, L.at[2] + lerp(SLOT_BACK[0], SLOT_BACK[1], w), v3);
    P.y = Math.max(P.y + (L.liftY || 0), ground(P.x, P.z) + 2.4);
    // How the place itself is moving, measured (eased): in a turn a place out to the side swings round faster or slower
    // than the middle of the formation goes, and over a ring it rises; matching the middle's speed instead left the
    // plane metres off its place for as long as the turn lasted.
    const V = G.slotVel, fresh = G.slotFor !== L || !(dt > 0);
    if (fresh) { G.slotFor = L; V.copy(A.v); G.slotW = 0; }
    else V.lerp(v4.subVectors(P, G.slot).multiplyScalar(1 / dt), damp(6, dt));
    G.slot.copy(P);
    const hv = Math.hypot(V.x, V.z), psi = hv > 1 ? Math.atan2(-V.x, -V.z) : A.psi;
    // (and how fast it is turning, so the plane turns with it instead of trailing out to the side of it)
    if (!fresh) G.slotW = lerp(G.slotW, clamp(wrap(psi - G.slotPsi) / dt, -1.2, 1.2), damp(4, dt));
    G.slotPsi = psi; G.slotV = V.length(); G.slotVy = V.y;
  } else G.slotFor = null;

  // ---- each one: shown, posed, trailing smoke, and its place on the screen
  const sight = v4.copy(F.p).addScaledVector(fw, 32).project(S.camera);
  const qx = (sight.x * 0.5 + 0.5) * W, qy = (-sight.y * 0.5 + 0.5) * Hh, sightOn = sight.z < 1;
  let cand = null, candD = Infinity;
  for (const H of G.list) {
    // Appear: a spark where its place is, then the plane in lines grows out of it; put away, it folds back into one.
    if (H.leaving) H.up = Math.max(0, H.up - dt / FOLD);
    else H.up = Math.min(1, H.up + dt / GROW * (G.t > H.t0 ? 1 : 0));
    if (!H.sparked && H.up > 0) { H.sparked = true; sparkAt(K, H.p, 18); }
    if (H.leaving && !H.folded && H.up < 0.12) { H.folded = true; sparkAt(K, H.p, 14); }
    const u = smooth(0, 1, H.up);
    H.u = u;
    H.g.visible = u > 0.002;
    H.g.position.copy(H.p);
    H.g.rotation.set(G.th, A.psi, G.ph + Math.sin(t * 0.8 + H.i) * 0.06, 'YXZ');
    H.g.scale.setScalar((0.15 + 0.85 * u) * lerp(1, 0.8, narrow));
    H.prop.rotation.z += dt * (30 + speedA * 2);
    H.g.updateMatrixWorld();
    H.c.copy(H.mid).applyMatrix4(H.g.matrixWorld);
    // Where the figure itself is on screen (what the others' words keep off). Swung out to the frame's edge (in a hard
    // turn, or with the plane beside one of them at the far side), a flyer fades there instead of being cut by the edge,
    // and comes back into the picture the same way.
    H.rFig = u > 0.05 ? rectOf(H.box, H.g.matrixWorld, S.camera, W, Hh, H.rFigA) : null;
    const rc = H.rFig;
    H.edge = rc ? smooth(-6, 30, Math.min(rc[0], W - rc[2], rc[1], Hh - rc[3])) : 0;
    // (and still behind the HUD along the top, before the move out from behind it has caught up, or with no room left
    // to move: it fades there, by how far it reaches up into it. Its reach above its middle and half its width, on
    // screen, are what that move measures it by next frame.)
    H.hudA = 1;
    if (rc) {
      v3.copy(H.p).project(S.camera);
      const cx = (v3.x * 0.5 + 0.5) * W, cy = (-v3.y * 0.5 + 0.5) * Hh;
      H.figUp = Math.max(0, cy - rc[1]); H.figHW = Math.max(cx - rc[0], rc[2] - cx, 0);
      if (band) for (const b of band) {
        if (rc[2] <= b[0] || rc[0] >= b[2]) continue;
        H.hudA = Math.min(H.hudA, 1 - smooth(2, 18, b[3] - rc[1]));
      }
    }
    H.mat.opacity = 0.85 * u * H.edge * H.hudA;
    // Smoke off the tail (smoke.js): the wake there is to be caught.
    if (K.smoke) {                                                             // smoke
      if (u > 0.3) { v3.set(0, H.mid.y, H.box.max.z).applyMatrix4(H.g.matrixWorld); K.smoke.puff(1 + H.i, v3.x, v3.y, v3.z, clamp((speedA - 6) / 8, 0, 1)); }
      else K.smoke.stop(1 + H.i);
    }
    H.dist = S.camera.position.distanceTo(H.p);
    // In the sight: the nearest to it within reach. (Not the one just left, until they have been out of the sight:
    // otherwise steering away gently would only hold them again and fly straight back in beside them.)
    if (H.rFig && sightOn && !F.lockH && u > 0.99 && H.dist < 45 && G.t > 3) {
      const fx = (H.rFig[0] + H.rFig[2]) / 2, fy = (H.rFig[1] + H.rFig[3]) / 2;
      const d = Math.hypot(fx - qx, fy - qy) - 0.5 * Math.min(H.rFig[2] - H.rFig[0], H.rFig[3] - H.rFig[1]);
      if (H === G.left) { if (d > HOLD_R * 1.6) G.left = null; }
      else if (d < HOLD_R && d < candD) { cand = H; candD = d; }
    } else if (H === G.left && !F.lockH && (!H.rFig || !sightOn)) G.left = null;
  }
  if (G.was && !F.lockH) G.left = G.was;                                   // formation just broken: that one waits
  G.was = F.lockH || null;

  // ---- holding one in the sight: a ring fills round them, and at the end of it the plane flies with them
  //      (not from inside their wake: from there they sit right in the sight, and being behind one is drafting, not
  //      looking at them. A hold neither starts nor fills there; it waits, dimmed, and goes on once the plane is out of
  //      the wake with them still in the sight: beside them, above them, or farther back.)
  const R = G.ring;
  if (cand && cand === G.holdH) G.holdP = cand.wake > 0.3 ? G.holdP : Math.min(1, G.holdP + dt / HOLD);
  else if (cand && G.holdP < 0.05 && cand.wake <= 0.3) { G.holdH = cand; G.holdP = dt / HOLD; }
  else G.holdP = Math.max(0, G.holdP - dt / 0.35);
  if (G.holdP <= 0) G.holdH = null;
  if (G.holdH && G.holdP >= 1) {
    F.lockH = F.apH = G.holdH;
    G.holdH = null; G.holdP = 0;
    G.speaker = F.lockH; G.sayT = 0; G.lastI = F.lockH.i;
    if (F.hud) F.hud.sound('tap');
  }
  // (While the hold waits on a wake the ring dims: the draft has the say there.)
  if (G.holdH) { R.H = G.holdH; R.p = G.holdP; R.a = lerp(R.a, smooth(0, 0.12, G.holdP) * (G.holdH.wake > 0.3 ? 0.35 : 1), damp(G.holdH.wake > 0.3 ? 5 : 14, dt)); }
  else if (F.lockH && R.H === F.lockH) { R.p = 1; R.a = Math.max(0, R.a - dt / 0.6); }   // locked on: the ring closes, then goes
  else R.a = Math.max(0, R.a - dt / 0.3);
  if (R.a <= 0) R.H = null;
  let ringR = null;
  if (R.H && R.H.rFig) {
    const q = R.H.rFig, rx = (q[0] + q[2]) / 2, ry = (q[1] + q[3]) / 2;
    const rad = Math.max(16, 0.5 * Math.hypot(q[2] - q[0], q[3] - q[1]) + 6);
    ringR = G.ringRA;
    ringR[0] = rx - rad; ringR[1] = ry - rad; ringR[2] = rx + rad; ringR[3] = ry + rad;
    if (F.hud && F.hud.hold) F.hud.hold(rx, ry, rad, R.p, R.a);
  } else if (F.hud && F.hud.hold) F.hud.hold(0, 0, 0, 0, 0);

  // ---- the tags: over each one, a constant size on screen, 6 px clear of the top of the figure as it stands on screen
  //      (seen from close behind, a head or an arm can reach higher than where it is held), and lifted clear of the
  //      ring round whoever has it
  for (const H of G.list) {
    const T = H.T;
    v2.copy(H.p); v2.y += 0.2;
    const per = S.camera.position.distanceTo(v2) / f;                  // metres per CSS pixel there
    v1.copy(v2).project(S.camera);
    const y0 = (-v1.y * 0.5 + 0.5) * Hh;
    const overFig = H.rFig ? Math.max(0, y0 - H.rFig[1]) : 0;
    H.lift = lerp(H.lift, ringR && R.H === H ? Math.max(0, y0 - (ringR[1] - 4)) * R.a : 0, damp(10, dt));
    v2.y += (6 + Math.max(overFig, H.lift)) * per;
    v1.copy(v2).project(S.camera);
    const sx = (v1.x * 0.5 + 0.5) * W, sy = (-v1.y * 0.5 + 0.5) * Hh, behind = v1.z > 1;
    // (A line near a side of the frame slides in to stay on it, still over its name.)
    const lx = clamp(sx, T.lw / 2 + 18, W - T.lw / 2 - 18);
    const rn = H.rName, rl = H.rLine;
    rn[0] = sx - T.nw / 2; rn[1] = sy - 13; rn[2] = sx + T.nw / 2; rn[3] = sy;
    rl[0] = lx - T.lw / 2; rl[1] = sy - TAG_H; rl[2] = lx + T.lw / 2; rl[3] = sy - 15;
    H.placed = true;
    H.roomName = behind ? 0 : roomFor(H.rName);
    H.roomLine = behind ? 0 : roomFor(H.rLine);
    for (const sprite of T.sprites) sprite.scale.set(T.w * per, T.h * per, 1);
    T.name.position.copy(v2);
    T.line.position.copy(v2).addScaledVector(right, (lx - sx) * per);
    T.with.position.copy(T.line.position);
  }

  // Words over a flyer are words nobody reads: every tag and line keeps clear of the other flyers (each one's figure
  // as it stands on screen, and the ring round whoever is in the sight), of the plane, and of the words already
  // placed, and gives way (softly, with room to fade before they meet) where it would not. Names first, nearest
  // first; a line only where it is clear of all of that.
  if (!G.planeBox) G.planeBox = localBox(K.plane.g);
  // (Out of the plane, what the lens is on is the pilot under the canopy: words keep off that instead.     chute)
  const CH = F.bail && K.chute && K.chute.box ? K.chute : null;
  if (CH) CH.rig.updateMatrix();                                           // (the map's root stands at the origin)
  const plane = CH ? rectOf(CH.box, CH.rig.matrix, S.camera, W, Hh, G.planeA) : rectOf(G.planeBox, K.plane.g.matrixWorld, S.camera, W, Hh, G.planeA);
  G.planeRect = plane;                                                     // (portals.js keeps its names off it too)
  // How clear words at `r` are of all that: 1 or more, by the whole margin (24 × 10 px from other words, 14 × 9 from a
  // flyer or the plane); 0 or less, touching. What has given way waits for more than the margin to come back (no
  // flicker at the edge), and whatever the fades are doing, words are out altogether before anything touches them.
  const roomAmong = (H, rc, words) => {
    let k = 9;
    for (const w of words) if (w.H !== H) k = Math.min(k, apart(rc, w.r, 24, 10));
    if (plane) k = Math.min(k, apart(rc, plane, 14, 9));
    if (ringR && R.H !== H) k = Math.min(k, apart(rc, ringR, 14, 9));
    for (const o of G.list) if (o !== H && o.rFig) k = Math.min(k, apart(rc, o.rFig, 14, 9));
    return k;
  };
  const words = G.words, order = G.order;
  words.length = 0;
  // (A portal's name has the say over theirs: theirs give way to it, last frame's place for it is near enough.) (portals)
  if (F.portalWords) for (const w of F.portalWords) words.push(w);
  order.length = 0;
  for (const H of G.list) order.push(H);
  order.sort(byDist);
  for (const H of order) {
    const k = roomAmong(H, H.rName, words), hit = k < (H.clear < 0.5 ? 2 : 1.3);
    H.clear = lerp(H.clear ?? 1, hit ? 0 : 1, damp(hit ? 16 : 6, dt));
    H.show = lerp(H.show, H.roomName * H.u * (busy ? 0 : 1), damp(6, dt));
    H.o = H.show * H.clear * H.roomName * smooth(0.1, 0.9, k) * H.edge; // (room as it is now: never past an edge; nor its flyer)
    H.named = !hit && H.o > 0.6;
    if (H.o > 0.02) words.push(H.wName);
  }
  // A line may be said where its name is up and the line has the frame to itself (the line still going out from
  // whoever spoke last counts as in the way).
  for (const H of G.list) if (H.ls > 0.01) words.push(H.wLine);
  for (const H of G.list) {
    H.cLine = roomAmong(H, H.rLine, words);
    H.free = H.named && H.roomLine >= 0.99 && H.cLine >= ((H.lineClear ?? 0) < 0.5 ? 2 : 1.3);
  }

  // One speaks at a time, and only the one looked at (in the sight, or held there) or flown with: the rest keep to
  // their names. (A glance through the sight counts for 0.6 s after it, so a sweep past one does not flicker.) Its
  // line holds back while it is not free (another flyer has come in behind it, or it has run toward the edge), and
  // one looked away from bows out. Whoever the plane flies with keeps the floor ("Flying with …") for as long as it
  // does.                                                                                           (flight UI: quieter)
  const lookNow = F.lockH || G.holdH || cand;
  if (lookNow) { G.lookH = lookNow; G.lookT = 0; } else if ((G.lookT = (G.lookT || 0) + dt) > 0.6) G.lookH = null;
  const look = G.lookH;
  if (!busy) G.sayT = (G.sayT ?? SAY) + dt;
  if (F.lockH) { G.speaker = F.lockH; G.sayT = Math.min(G.sayT, 1); }
  else if (G.speaker && G.speaker.withA > 0.5 && G.sayT < SAY - 0.7) G.sayT = SAY - 0.7;   // (flown away from: it bows out)
  else if (G.speaker && G.speaker !== look && G.sayT < SAY - 0.7) G.sayT = SAY - 0.7;     // (looked away from: the same)
  const cur = G.speaker;
  if (cur) cur.held = cur.free ? 0 : (cur.held || 0) + dt;
  if (!busy && !F.lockH && G.t > 3 && (G.sayT >= SAY || (cur && cur.held > 0.8))) {
    // (the list is in the order of their places: round from the place after the last one to speak)
    const n = G.list.length, from = Math.max(0, G.list.findIndex((H) => H.i > (G.lastI ?? -1)));
    let next = null;
    for (let j = 0; j < n; j++) { const H = G.list[(from + j) % n]; if (H === look && H.free && H.u >= 0.99 && H !== cur && !H.leaving) { next = H; break; } }
    G.speaker = next;
    G.sayT = next ? 0 : SAY - 0.4;                                     // (nobody free: look again shortly)
    if (next) {
      G.lastI = next.i; next.held = 0;
      // (its next line, written in while its sheet is clear)
      if (next.T.lines.length > 1 && next.T.line.material.opacity < 0.02) next.T.say(next.fact = (next.fact + 1) % next.T.lines.length);
    }
  }
  for (const H of G.list) {
    const on = H === G.speaker && !busy;
    H.say = on ? Math.min(smooth(0, 0.6, G.sayT), 1 - smooth(SAY - 0.7, SAY, G.sayT)) : Math.max(0, H.say - dt * 2.5);
    // ("Flying with …" stays until the line has gone, so the quip never shows through as it goes.)
    const withOn = H === F.lockH || (H.withA > 0.01 && H.say > 0.01);
    H.withA = lerp(H.withA || 0, withOn ? 1 : 0, damp(withOn ? 5 : 8, dt));
    H.lineClear = lerp(H.lineClear ?? 0, H.free ? 1 : 0, damp(H.free ? 6 : 16, dt));
    H.ls = H.say * H.lineClear * H.roomLine * smooth(0.1, 0.9, H.cLine);
    H.T.name.material.opacity = H.o;
    H.T.line.material.opacity = H.o * H.ls * (1 - H.withA);
    H.T.with.material.opacity = H.o * H.ls * H.withA;
    for (const sp of H.T.sprites) sp.visible = sp.material.opacity > 0.003;   // (a sheet not showing is not drawn)
  }

  // Put away and folded: its place is free again.
  for (let j = G.list.length - 1; j >= 0; j--) {
    const H = G.list[j];
    if (!H.leaving || H.up > 0) continue;
    H.on = false; H.g.visible = false;
    H.T.line.material.opacity = H.T.name.material.opacity = H.T.with.material.opacity = 0;
    if (K.smoke) K.smoke.stop(1 + H.i);                                      // smoke
    for (const k of ['speaker', 'left', 'was', 'holdH', 'lookH']) if (G[k] === H) G[k] = null;
    if (G.ring.H === H) { G.ring.H = null; G.ring.a = 0; }
    if (F.lockH === H) F.lockH = null;
    if (F.apH === H) { F.apH = null; F.ap = 0; }
    G.list.splice(j, 1);
    G.agentsV = -1;                                                          // (one may be waiting for the place)
  }

  // Where each name is on screen, for a tap on it (the flight layer opens that agent's talk).
  const tags = G.tags;
  tags.length = 0;
  for (const H of G.list) {
    if (H.leaving || !(H.o > 0.3) || !H.placed) continue;
    const r = H.rName, l = H.ls > 0.3 ? H.rLine : null, q = H.tag, qr = q.r;
    q.agent = H.agent; q.x = (r[0] + r[2]) / 2; q.y = r[1];
    if (l) { qr[0] = Math.min(r[0], l[0]); qr[1] = l[1]; qr[2] = Math.max(r[2], l[2]); qr[3] = r[3]; }
    else { qr[0] = r[0]; qr[1] = r[1]; qr[2] = r[2]; qr[3] = r[3]; }
    tags.push(q);
  }
  if (F.hud) F.hud.tags = tags;
}

/** Whether a shot along a→b would reach one of the crew (so it stops short: they are never hit). */
export function crewOnLine(G, a, b) {
  for (const H of G.list) if (H.g.visible && H.u > 0.05 && nearestOn(H.c, a, b, v3).distanceToSquared(H.c) < 1.1 * 1.1) return true;
  return false;
}

/** Off: the crew go when the flight does. */
export function hideGhosts(G) {
  if (!G) return;
  for (const H of G.list) { H.g.visible = false; if (H.T) H.T.line.material.opacity = H.T.name.material.opacity = H.T.with.material.opacity = 0; }
  G.tags.length = 0;
}
