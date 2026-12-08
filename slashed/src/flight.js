// Slashed — flying, in Spatial.
//
// From the flat Spatial preview the visitor can take the plane: the paper figure who drives the train in Story
// (walker.js, dressed as the year's type), in the open cockpit of a biplane cut from the train's own stock: charcoal
// and white card, silver foil, a crease along every fold. Ten slash rings stand on a loop round the map, and each one
// catches silver fire when the plane goes through it; the year's cards circle in six flights of four, and they can be
// shot out of the air. Landing (or leaving Spatial) puts everything back: the next flight starts on a fresh map.
//
//   SHOTS.flight   the stage shot (scene.js drives it like any other): the map, the plane, the rings, the cards, the fire
//   Flight         the layer over the screen (a compass along the top, the sight, a line of words, a first-flight hint)
//                  and the hand on the stick; everything else (Land, Bail out, the count, the agents, sound) is in the
//                  page's one slash menu (menuModel)
//
// Removable: delete this file, fly.js and flight.css, and the lines in main.js and story.js marked "flight".
// The person's agents flying along are ghosts.js (its lines here are marked "ghosts"; who they are comes from agents.js
// and talking to them from agentchat.js, both fetched with the flight and both optional); the smoke trails are
// smoke.js ("smoke"); fire, and what a shot does to the world it hits, blaze.js ("blaze"); the rivers, their falls
// and their tarns, water.js ("water"); the portals out of the sky to Story, three chapters and the overview,
// portals.js ("portals"); bailing out under a paper parachute, down into Story ("chute"); a ring race against the
// others in a party or against bots (?race=1), race.js ("race": it has the rings and the start, F.race, while it runs).
// Nothing else knows it is here (scene.js only skips its Spatial seat while `S.flying` is set).

import * as THREE from 'three';
import { TAU, AZ, clamp, lerp, damp, smooth, rnd, canvas2d, glowMat } from './kit.js';
import { SHOTS } from './shots.js';
import { SEATS } from './scene.js';
import { PAPER as C, paperTex, fibre } from './rails.js';
import { figure, posed } from './walker.js';
import { LEAN, SQ, HY, HZ, HIP, SPREAD, KNEE, ANK, SW, OUT, ELB, WIND, NP } from './cast.js';
import { makeGhosts, resetGhosts, stepGhosts, crewOnLine, CREW_SIZE } from './ghosts.js';   // ghosts: the agents flying along
import { getYear } from './data.js';                                 // ghosts: whose agents fly
import { Smoke } from './smoke.js';                                   // smoke: the trails off the plane and the crew
import { Blaze, Scorch, FLAME, FIRE, VAPOUR, PLAIN } from './blaze.js'; // blaze: fire, sparks, splashes, scorch
import { waterMap, Water } from './water.js';                         // water: the rivers, the falls, the tarns
import { makePortals, setPortals, pullOf, stepPortals, hidePortals, passage } from './portals.js';   // portals: the ways out
import { WING, WING_SHEETS, buildWing, wingLines } from './wing.js';             // wing: the paraglider out of the plane (Story's too)

const RINGS = 10, FLOCKS = 6, PER = 4, CARDS = FLOCKS * PER;
// The plane flies itself (the autopilot) from the moment it is up, and again whenever nobody has had a hand on it for
// IDLE seconds (LONG, with a mouse still held off the middle: that is a turn being held): round the loop the rings
// stand on, through the middle of each, for ever. A hand on the stick has it at once (HAND_IN); let go, and it comes
// back onto the loop from wherever it was left (HAND_OUT). `AP_LOOK`: how far ahead along the loop it steers for.
const IDLE = 3.2, LONG = 9, HAND_IN = 0.35, HAND_OUT = 1.6, AP_LOOK = 7;
// Nobody flies along now: the agents' wire planes and their names are stood down (ghosts.js is still what would fly
// them: turn this on and they are back, the menu's list with them).
const CREW = false;
// The ways to look at it (the menu's "View"; `auto` is the lens's own cut, VIEW_CUT, while the plane flies itself, and
// `chase` in the hand). Each: where the lens stands round the plane (`az` degrees from its nose, 180 behind it, `r`
// out and `h` up), how far ahead of the plane it looks (`ahead`, and `up` over that), its field, how much of the
// plane's bank it rolls with, how closely it keeps its place (`stiff`), how much of the plane's own tilt its place is
// in (`rig`: 0 level with the ground, 1 fixed to the airframe), and how much further off it stands on an upright
// phone, which sees little to either side (`tall`).
const VIEWS = {
  chase:   { az: 180, r: 2.9,  h: 1.0,  ahead: 5,   up: 0,    fov: 62, roll: 0.35, stiff: 6,   rig: 0,   tall: 1 },
  // (the pilot's own eyes: just ahead of their face, under the top wing, looking out between its struts over the nose)
  cockpit: { az: 180, r: 0.03, h: 0.21, ahead: 12,  up: 0,    fov: 78, roll: 0.9,  stiff: 60,  rig: 1,   tall: 1 },
  wing:    { az: 102, r: 2.5,  h: 0.34, ahead: 0.5, up: 0.05, fov: 46, roll: 0.4,  stiff: 14,  rig: 0.5, tall: 2.1 },
  front:   { az: 24,  r: 3.3,  h: 0.6,  ahead: 0.1, up: 0.1,  fov: 44, roll: 0.1,  stiff: 12,  rig: 0,   tall: 1.7 },
  above:   { az: 180, r: 1.6,  h: 6.8,  ahead: 3.6, up: 0,    fov: 56, roll: 0,    stiff: 5,   rig: 0,   tall: 1 },
  port:    { az: 262, r: 2.7,  h: 0.1,  ahead: 0.5, up: 0.1,  fov: 46, roll: 0.4,  stiff: 14,  rig: 0.5, tall: 2.1 },
  wide:    { az: 216, r: 8.4,  h: 3.1,  ahead: 2.5, up: 0.2,  fov: 46, roll: 0.15, stiff: 3.5, rig: 0,   tall: 1.25 },
  // (Leaving it, `arm`: side on, to see the pilot go up out of the seat. Its side is set as it is taken.)
  eject:   { az: 108, r: 2.7,  h: 0.45, ahead: 0.3, up: 0.5,  fov: 50, roll: 0.1,  stiff: 9,   rig: 0,   tall: 1.7 },
};
export const VIEW_NAMES = [['auto', 'Auto'], ['chase', 'Chase'], ['cockpit', 'Cockpit'], ['wing', 'Wing'], ['above', 'Top']];
// The lens's own cut while the plane flies itself: each view and how long it is held; one glides into the next. In
// this order it goes once round the plane, a part of the way at a time (out on the starboard wing, across the nose,
// back down the port side), and only then up over it: never from dead ahead to dead astern in one.
const VIEW_CUT = [['wide', 6.5], ['chase', 7], ['wing', 7], ['front', 7.5], ['port', 7], ['chase', 5.5], ['above', 6.5]];
const VK = ['az', 'r', 'h', 'ahead', 'up', 'fov', 'roll', 'stiff', 'rig'];
const smoother = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const CRUISE = 8.5, BOOST = 14;            // units a second
const FLOOR = 2.2, CEIL = 52, BOUND = 88;  // how low it may fly over the ground, how high, how far out before it turns back
const RING_R = 2.5, RING_Y = 1.32, SLANT = -0.42;   // a ring is an upright oval leaning like the slash
const FIG = 1.3;                           // the pilot, against the figure that rides the train
const FOG = 0x1a1d24;                      // the haze along the horizon: the far ground fades into the sky's own colour
const MOON = new THREE.Vector3(-0.55, 0.3, -0.78).normalize();
const BOLTS = 48, RATE = 9, BOLT_V = 72;
const DRAFT = 0.25;                        // in one of the crew's wake, this much faster than cruising (ghosts.js)
const MINE = 5;                            // a hand on the controls within this (s): the plane's line is the player's (portals)
const BAND = ['.fl-compass', '.fl-cmp-sub.on'];   // the HUD's pieces along the top the crew keep clear of (ghosts.js)
const SOLO_RACE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('race') === '1';   // race: ?race=1
const BAND_PAGE = ['.slash-menu.on .slash-btn'];   // (and the page's own slash in the corner, over the flight)

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const m1 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), SC = new THREE.Vector3(1, 1, 1);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const deg = THREE.MathUtils.radToDeg;
const TINT = new THREE.Color(), HIT = { T: null, u: 1 }, PA = { x: 0, y: 0, behind: false };
// The moon's light over the plane's shoulder, moved with it each frame (one spec, written in place).
const LIGHT = { from: [0, 0, 0], at: [0, 0, 0], angle: 34, power: 300, haze: 0, rim: 1.05, rimFrom: [MOON.x * 60, MOON.y * 60, MOON.z * 60], fill: 0.16 };

/** The ground as it was folded: low hills, and mountains standing round the edge of the map. */
function baseAt(x, z) {
  const r = Math.hypot(x, z);
  return Math.max(0.2, 2.2 + 2.4 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.04 - 0.7) + 1.3 * Math.sin(x * 0.11 + z * 0.07) + 0.8 * Math.cos(z * 0.13 - x * 0.05)
    + 1.1 * Math.sin(x * 0.23 + 0.4) * Math.cos(z * 0.21 - 1.2))
    + 17 * smooth(84, 150, r) * (0.62 + 0.38 * Math.sin(Math.atan2(z, x) * 5 + r * 0.05));
}
// The rivers are laid down the valleys once, from that ground, and cut into it (water.js).                      (water)
const WATER = waterMap(baseAt);
/** The ground: those hills and mountains, with the rivers' channels, gorges and tarns cut into them. */
function hAt(x, z) { return WATER.cut(x, z, baseAt(x, z)); }

/** The loop the rings stand on: round the middle of the map, swelling in and out and rising and falling. */
function course(a, out = new THREE.Vector3()) {
  const r = 44 + 12 * Math.sin(2 * a + 0.7);
  return out.set(Math.sin(a) * r, 17 + 6 * Math.sin(3 * a + 1.1), -Math.cos(a) * r);
}

/**
 * The loop at `a`, for the autopilot to fly along (into `o`): the point (x, y, z), the heading along it (`ps`) and how
 * fast that turns with `a` (`dps`), its slope (`sl`) and how fast that changes (`dsl`), and how much ground one of `a`
 * covers (`dh`). All from the course's own formula, exactly: nothing is measured off the rings.
 */
function courseAt(a, o) {
  const s = Math.sin(a), c = Math.cos(a), u = 2 * a + 0.7, w = 3 * a + 1.1;
  const r = 44 + 12 * Math.sin(u), r1 = 24 * Math.cos(u), r2 = -48 * Math.sin(u);
  const x1 = c * r + s * r1, z1 = s * r - c * r1, x2 = -s * r + 2 * c * r1 + s * r2, z2 = c * r + 2 * s * r1 - c * r2;
  const y1 = 18 * Math.cos(w), y2 = -54 * Math.sin(w), dh = Math.hypot(x1, z1), dh1 = (x1 * x2 + z1 * z2) / dh;
  o.x = s * r; o.y = 17 + 6 * Math.sin(w); o.z = -c * r;
  o.ps = Math.atan2(-x1, -z1); o.dps = (x2 * z1 - x1 * z2) / (dh * dh);
  o.sl = Math.atan2(y1, dh); o.dsl = (y2 * dh - y1 * dh1) / (dh * dh + y1 * y1);
  o.dh = dh;
  return o;
}
const CA = {}, CB = {};

/** A "/" for printing on a sheet: `len` long, `w` thick, leaning like the slash; `along` lays it along the x axis. */
function slash(g, cx, cy, len, w, col, along = false) {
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

// ---------------------------------------------------------------- the kit (made once, kept on the stage)

function makeKit(S) {
  const K = { root: new THREE.Group(), owned: [] };
  K.root.name = 'flight';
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
    const [c, g] = canvas2d(w, h);
    draw(g, w, h);
    if (grain) fibre(g, w, h, grain);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  ground(K);
  K.sky = sky();
  K.root.add(K.sky);
  K.plane = plane(K);
  K.chute = chute(K);                                                                                  // chute
  K.rings = rings(K);
  K.ringKit = ringKit(K);                                                                              // race
  // One pool of light for all of it (blaze.js): 1200 at most on a phone, 3000 otherwise; and the marks shots leave.
  K.fire = new Blaze(K.root, { touch: matchMedia('(pointer: coarse)').matches, reduced: S.reduced });   // blaze
  K.scorch = new Scorch(K.root, 28);                                                                   // blaze
  K.water = new Water(K.root, WATER, { touch: matchMedia('(pointer: coarse)').matches, reduced: S.reduced, moon: MOON });   // water
  K.portals = makePortals(K, hAt);                                                                     // portals
  K.bolts = bolts(K);
  K.ghosts = makeGhosts(K, S);                                         // ghosts (stood down while CREW is off: nobody in the list)
  bakePlane(K);                                                        // (after the crew have traced its parts)
  K.smoke = new Smoke(K.root, 1 + CREW_SIZE, { reduced: S.reduced });  // smoke: the plane's, then one for each of the crew
  return K;
}

/** The map: one sheet of graphite card folded into hills, a scatter of paper pines, and a few far clouds. */
function ground(K) {
  // (2.5 m between its points: fine enough for a river's banks to fold down into its channel. water)
  const geo = new THREE.PlaneGeometry(340, 340, 136, 136).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const tex = K.print(256, 256, (g, w, h) => {
    g.fillStyle = C.night; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); }
  }, 1);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(34, 34);
  const land = K.add(geo, K.std({ map: tex, roughness: 0.96 }), K.root, 0, 0, 0, false);
  // The folds show where the sheet turns sharply (the hill tops, the feet of the mountains), not on every facet.
  const folds = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 11), new THREE.LineBasicMaterial({ color: 0x2c3038, transparent: true, opacity: 0.55 }));
  K.root.add(folds);

  // Pines, only down in the valleys (so none stands near a ring or a flight of cards: those all fly higher).
  const pine = new THREE.ConeGeometry(0.55, 1.9, 5).translate(0, 0.95, 0);
  const trees = new THREE.InstancedMesh(pine, K.std({ map: paperTex(C.slate) }), 220);
  // (Each one kept: where it stands and how big, for a shot to find it without looking at the mesh. blaze)
  const list = [];
  let n = 0, top = 0;
  for (let i = 0; i < 900 && n < 220; i++) {
    const a = rnd(i, 3) * TAU, r = 12 + rnd(i, 4) * 110, x = Math.sin(a) * r, z = Math.cos(a) * r, y = hAt(x, z);
    if (y > 2.6 || WATER.wet(x, z, 2.5)) continue;                       // (none in the water: water)
    const s = 0.7 + rnd(i, 5) * 0.8, sy = s * (0.8 + rnd(i, 7) * 0.5), yaw = rnd(i, 6) * TAU;
    m1.compose(v1.set(x, y - 0.05, z), q1.setFromAxisAngle(UP, yaw), v2.set(s, sy, s));
    trees.setMatrixAt(n, m1);
    trees.setColorAt(n, TINT.setScalar(1));
    list.push({ i: n, x, y: y - 0.05, z, s, sy, yaw, r: 0.55 * s, h: 1.9 * sy, shake: 0, char: 0, dx: 1, dz: 0 });
    top = Math.max(top, y + 1.9 * sy);
    n++;
  }
  trees.count = n;
  K.root.add(trees);
  K.trees = { mesh: trees, list, top, shaking: new Set() };

  // Clouds: soft and faint, high over the loop.
  const cloud = K.print(256, 128, (g, w, h) => {
    for (let i = 0; i < 9; i++) {
      const x = w * (0.2 + 0.6 * rnd(i, 21)), y = h * (0.45 + 0.2 * rnd(i, 22)), r = h * (0.2 + 0.18 * rnd(i, 23));
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  }, 0);
  const cm = new THREE.SpriteMaterial({ map: cloud, color: 0xc4ccdb, transparent: true, opacity: 0.09, depthWrite: false });
  for (let i = 0; i < 16; i++) {
    const sp = new THREE.Sprite(cm), a = rnd(i, 31) * TAU, r = 25 + rnd(i, 32) * 95, s = 20 + rnd(i, 33) * 22;
    sp.position.set(Math.sin(a) * r, 34 + rnd(i, 34) * 12, Math.cos(a) * r);
    sp.scale.set(s, s * 0.42, 1);
    K.root.add(sp);
  }
}

/**
 * The night over the map: graphite overhead, a silver haze along the horizon (the fog's own colour, through the same
 * tone curve, so the far hills go into it without a seam), stars, and a low moon where the moonlight comes from.
 */
function sky() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({
    uniforms: { uMoon: { value: MOON }, uTime: { value: 0 }, uHor: { value: new THREE.Color(FOG) }, uZen: { value: new THREE.Color(0x040507) }, uLow: { value: new THREE.Color(0x0b0c0f) } },
    vertexShader: `
      varying vec3 vD;
      void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uMoon; uniform float uTime; uniform vec3 uHor; uniform vec3 uZen; uniform vec3 uLow;
      varying vec3 vD;
      float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      void main() {
        vec3 d = normalize(vD);
        float up = d.y;
        vec3 col = up >= 0.0 ? mix(uHor, uZen, pow(smoothstep(0.0, 0.8, up), 0.55)) : mix(uHor, uLow, smoothstep(0.0, -0.25, up));
        col += uHor * 0.35 * exp(-abs(up) * 16.0);
        vec3 p = d * 72.0, i = floor(p), f = fract(p);
        float h = h3(i);
        vec3 c = vec3(h3(i + 1.7), h3(i + 3.1), h3(i + 5.9)) * 0.8 + 0.1;
        float s = step(0.935, h) * smoothstep(0.17, 0.03, length(f - c)) * (0.65 + 0.35 * sin(uTime * (0.8 + 2.4 * h3(i + 7.3)) + h * 40.0));
        col += vec3(0.55, 0.6, 0.72) * s * smoothstep(0.04, 0.3, up) * (0.35 + 0.65 * h3(i + 9.1));
        float md = dot(d, uMoon);
        col += vec3(1.1, 1.13, 1.2) * smoothstep(0.99955, 0.99978, md);
        col += vec3(0.12, 0.13, 0.16) * pow(max(md, 0.0), 260.0) + vec3(0.025, 0.028, 0.035) * pow(max(md, 0.0), 14.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  }));
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * The plane, nose to −z, in the train's stock: a six-sided charcoal hull with a silver pinstripe and the slash on
 * each flank, a white cowl and a foil spinner, a white top wing printed with two slash roundels, a charcoal lower one,
 * a white tail with a foil slash on the fin, and the train's own wheels. The pilot sits in the open cockpit.
 */
function plane(K) {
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
function bakePlane(K) {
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

/**
 * Ten slash rings on the loop, each facing along it: silver foil that lights from within once flown through. All ten
 * are one draw, and their fine inner hairlines another: how each one glows (its `ec` × `ei`) and how bright its hair
 * (`fo`) are per ring, written to the two meshes by `ringLook`. Each ring keeps its own frame (`g`, `inv`) for the
 * plane and the fire to find it by.
 */
function rings(K) {
  const geo = new THREE.TorusGeometry(RING_R, 0.08, 8, 80), hair = new THREE.TorusGeometry(RING_R * 0.9, 0.012, 4, 80);
  const em = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 3), 3), op = new THREE.InstancedBufferAttribute(new Float32Array(RINGS), 1);
  em.setUsage(THREE.DynamicDrawUsage); op.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aEm', em);
  hair.setAttribute('aOp', op);
  const mat = K.std({ color: C.gold, roughness: 0.28, metalness: 0.78, flatShading: false, envMapIntensity: 1.1, emissive: 0xe3e9f6, emissiveIntensity: 1 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec3 aEm;\nvarying vec3 vEm;\nvoid main() {\n  vEm = aEm;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vEm;\nvoid main() {')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vEm;');
  };
  mat.customProgramCacheKey = () => 'flight-rings';
  const fine = new THREE.MeshBasicMaterial({ color: 0xd2dbec, transparent: true, opacity: 1, depthWrite: false });
  fine.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aOp;\nvarying float vOp;\nvoid main() {\n  vOp = aOp;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vOp;\nvoid main() {')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * vOp );');
  };
  fine.customProgramCacheKey = () => 'flight-ring-hair';
  const body = new THREE.InstancedMesh(geo, mat, RINGS), hairs = new THREE.InstancedMesh(hair, fine, RINGS);
  const list = [];
  list.mesh = { em, op, fine, body, hairs };                        // (sky party tints the hairlines: fine)
  for (let i = 0; i < RINGS; i++) {
    const a = (i / RINGS) * TAU;
    const g = new THREE.Object3D();                 // (its frame only: the map's root stands at the origin in flight)
    const R = { i, g, a, c: new THREE.Vector3(), inv: new THREE.Matrix4(), lit: false, t: 0, z: 0, em: 0, ec: new THREE.Color(0xe3e9f6), ei: 0.06, fo: 0.22 };
    list.push(R);
    stand(list, R, course(a, v4), course(a + 0.02, v1).sub(course(a - 0.02, v2)).normalize());
  }
  body.computeBoundingSphere(); hairs.computeBoundingSphere();
  K.root.add(body, hairs);
  ringLook(list);
  return list;
}

/** Ring R stood at `c`, facing along `t` (a unit vector), at `s` of its size (0: put away). */
function stand(list, R, c, t, s = 1) {
  const up = v2.copy(UP).addScaledVector(t, -UP.dot(t)).normalize(), x = v3.crossVectors(up, t);
  const g = R.g;
  g.quaternion.setFromRotationMatrix(m1.makeBasis(x, up, t)).multiply(q1.setFromAxisAngle(AZ, SLANT));
  g.position.copy(c); g.scale.set(s, RING_Y * s, s);
  g.updateMatrixWorld(true);
  R.c.copy(c);
  if (s > 0) R.inv.copy(g.matrixWorld).invert();                 // (a ring put away keeps the frame it had)
  const { body, hairs } = list.mesh;
  body.setMatrixAt(R.i, g.matrixWorld); hairs.setMatrixAt(R.i, g.matrixWorld);
  body.instanceMatrix.needsUpdate = hairs.instanceMatrix.needsUpdate = true;
}

/**
 * The rings, for a race (race.js) while it runs: `place(i, c, t, s)` stands ring i at c facing along t (at s of its
 * size), `home()` stands all ten back on the loop, `light(S, F, R)` sets one alight as flying through it does, without
 * counting it (a lit ring then burns on as any other), `look()` writes their glows. What is lit, and how each one
 * glows, is the race's to set while it runs (R.lit, R.t, R.ec, R.ei, R.fo).                                    (race)
 */
function ringKit(K) {
  const list = K.rings;
  return {
    list, R: RING_R, Y: RING_Y, count: RINGS, cruise: CRUISE, floor: FLOOR, ceil: CEIL, bound: BOUND,
    ground: (x, z) => floorAt(K, x, z),
    place: (i, c, t, s = 1) => { stand(list, list[i], c, t, s); list.mesh.body.computeBoundingSphere(); list.mesh.hairs.computeBoundingSphere(); },
    home: (s = 1) => {
      for (const R of list) stand(list, R, course(R.a, v4), course(R.a + 0.02, v1).sub(course(R.a - 0.02, v2)).normalize(), s);
      list.mesh.body.computeBoundingSphere(); list.mesh.hairs.computeBoundingSphere();
    },
    light: (S, F, R) => light(S, F, R, false),
    look: () => ringLook(list),
  };
}

/** Each ring's glow and hairline, as the update left them, onto the two meshes. */
function ringLook(list) {
  const { em, op } = list.mesh;
  for (const R of list) {
    em.setXYZ(R.i, R.ec.r * R.ei, R.ec.g * R.ei, R.ec.b * R.ei);
    op.setX(R.i, R.fo);
  }
  em.needsUpdate = op.needsUpdate = true;
}

// ---------------------------------------------------------------- out of the plane, down to Story           (chute)
//
// "Travel to Story" (the menu, or B): the plane pulls up, the pilot is thrown up out of the seat, tips over at the top
// into a dive, head first down the line of flight, and then the wing opens over them: the same paper paraglider that
// Story flies them down onto the train under (wing.js). They swing in under it, fly on a moment, and Story takes over
// in one breath of dark (the flight layer, fly.js). The plane flies on round its loop without them.

const EJ_UP = 7.5;                    // how fast the seat throws them up (the top of it 0.77 s on, 2.9 up)
const EJ_TOP = 0.8;                   // seconds from the seat to tipping over
const DIVE = 1.0, DIVE_V = 7;         // the dive: how steep (radians under level), how fast
const DIVE_MIN = 0.9, DIVE_MAX = 2.1; // seconds of it: as long as the air under them allows
const OPEN = 0.95;                    // seconds for the wing to come out and fill
const GLIDE = 1.5;                    // seconds under it before Story takes over
const ARM_AIR = 15, ARM_MIN = 0.9, ARM_MAX = 2.8;   // the pull-up first: until there is this much air (or that long)
const HANG = (WING.SK - 0.15) * FIG;  // from the pilot's middle up to the wing, once its lines are out
const PACK = 0.16;                    // how far up its lines the wing is as it comes out of its pack

// The pilot's poses out of the seat, each every joint in one row (cast.js). Thrown up: knees to the chest, hands in at
// the harness, chin down. The dive: laid out head first, arms swept back along the body, legs trailing, the head up to
// see where it is going. Under the wing: Story's own pose for it (walker.js `pose`), sat back in the harness, legs
// hanging from the knee, a hand up on each brake.
const pair = (P, k, v) => { if (Array.isArray(v)) { P[k] = v[0]; P[k + 1] = v[1]; } else if (k === OUT || k === SPREAD) { P[k] = -v; P[k + 1] = v; } else P[k] = P[k + 1] = v; };
const row = (o) => {
  const P = new Float32Array(NP);
  P[SQ] = 1;
  for (const [k, v] of o) { if (k === HIP || k === SPREAD || k === KNEE || k === ANK || k === SW || k === OUT || k === ELB) pair(P, k, v); else P[k] = v; }
  return P;
};
const TUCK = row([[HIP, [1.85, 1.75]], [KNEE, [2.1, 2.0]], [ANK, 0.2], [SW, 0.5], [ELB, 1.9], [OUT, 0.08], [LEAN, -0.26], [HZ, -0.3], [WIND, 0.5]]);
const HEAD = row([[HIP, [-0.2, -0.1]], [KNEE, [0.26, 0.4]], [ANK, 0], [SPREAD, 0.1], [SW, -0.16], [OUT, 0.34], [ELB, 0.12], [LEAN, 0.1], [HZ, 0.6], [WIND, 1]]);
const HUNG = row([[HIP, [1.32, 1.26]], [KNEE, [1.42, 1.36]], [SPREAD, 0.07], [OUT, 2.05], [SW, 0.3], [ELB, 0.75], [LEAN, 0.14], [HZ, -0.16], [WIND, 0.75]]);
const mixP = (P, Q, w) => { if (w <= 0) return; for (let k = 0; k < NP; k++) P[k] += (Q[k] - P[k]) * w; };

/**
 * What the pilot leaves the plane in: a rig that stands at the pilot (and, once the wing is out, at the wing: the
 * pilot hangs from it down its lines, and swings about it), the wing, and the pilot, who turns over about their own
 * middle (`flip`) inside it. The figure is built facing +x: `hang` turns that to the rig's heading, at the pilot's size.
 */
function chute(K) {
  const rig = new THREE.Group();
  rig.name = 'chute';
  rig.visible = false;
  const hang = new THREE.Group();
  hang.rotation.y = Math.PI / 2;
  hang.scale.setScalar(FIG);
  const flip = new THREE.Group();
  // The wing: cream and gold cells by turns, as Story's is, creased as everything here is.
  const two = (hex) => K.std({ map: paperTex(hex), side: THREE.DoubleSide });
  const mats = WING_SHEETS.map(two);
  const wing = buildWing({ a: mats[0], b: mats[1], crease: K.crease, line: 0xaab2c0, owned: K.owned });
  wing.g.position.set(0, -0.15, 0);                      // (its terms are the figure's: from the feet up)
  hang.add(flip, wing.g);
  rig.add(hang);
  K.root.add(rig);
  // (What it fills, open, in the rig's own terms: the wing, its lines and the pilot under them, for words over the
  // screen to keep off: ghosts.js.)
  const half = WING.R * Math.sin(WING.A) * FIG;
  const box = new THREE.Box3(new THREE.Vector3(-half, -HANG - 0.3, -0.3), new THREE.Vector3(half, 0.12, 0.3));
  return { rig, hang, flip, wing, mats, box };
}

/** The pilot back in the seat (a fresh flight), and the wing packed away. */
function homeFigure(K) {
  const CH = K.chute, home = K.figHome;
  if (!CH) return;
  CH.rig.visible = false; CH.wing.g.visible = false;
  if (!K.fig || !home || K.fig.root.parent === K.plane.mount) return;
  K.plane.mount.add(K.fig.root);
  K.fig.root.position.copy(home.p); K.fig.root.quaternion.copy(home.q); K.fig.root.scale.copy(home.s);
}

/**
 * In the seat only the pilot's top half shows: the legs are inside the hull, where nothing sees them but the odd knee
 * through its side (and they are ten draws). Out of it, all of them.
 */
function seated(K, on) {
  if (K.fig) for (const L of K.fig.legs) L.hip.visible = !on;
}

/** Thrown up out of the seat, with the plane's way on. How long the dive will be is settled now, from the air there is. */
function startBail(S, F, K) {
  const B = F.bail = F.bailS || (F.bailS = { X: new THREE.Vector3(), V: new THREE.Vector3(), cam: new THREE.Vector3(), body: new THREE.Vector3(), cv: new THREE.Vector3(), side: 1 });
  const fig = K.fig.root, CH = K.chute;
  if (!K.figHome) K.figHome = { p: fig.position.clone(), q: fig.quaternion.clone(), s: fig.scale.clone() };
  fig.getWorldPosition(B.X);
  B.X.y += 0.15 * FIG;                                   // (their middle: what they turn over about)
  // The lens stays on the side of the plane it is already on (or, dead astern, the high side of the bank).
  v1.subVectors(S.camPos, F.p);
  const sd = v1.x * Math.cos(F.psi) - v1.z * Math.sin(F.psi);
  B.side = Math.abs(sd) > 0.5 ? Math.sign(sd) : F.ph > 0 ? -1 : 1;
  B.V.copy(F.fw).multiplyScalar(F.speed * 0.8);
  B.V.y = Math.max(0, B.V.y) + EJ_UP;
  B.t = 0; B.psi = F.psi; B.th0 = F.th; B.ph0 = F.ph; B.handed = false; B.orbit = 0; B.snapped = false;
  // The air under the top of the leap, over the highest ground on the way down: the dive takes what is left of it
  // once the wing's opening and the glide have theirs.
  const fx = -Math.sin(F.psi), fz = -Math.cos(F.psi);
  let g = 0;
  for (const d of [0, 7, 14, 21]) g = Math.max(g, floorAt(K, B.X.x + fx * d, B.X.z + fz * d));
  const air = B.X.y + (EJ_UP * EJ_UP) / 19.6 - g;
  B.dive = clamp((air - 9.5) / (DIVE_V * Math.sin(DIVE)) + 0.3, DIVE_MIN, DIVE_MAX);
  B.open = EJ_TOP + B.dive;
  CH.flip.add(fig);
  fig.position.set(0, -0.15, 0); fig.quaternion.identity(); fig.scale.setScalar(1);
  CH.flip.rotation.z = F.th;
  seated(K, false);
  CH.rig.visible = true; CH.wing.g.visible = false;
  CH.hang.position.y = 0;
  B.cam.copy(S.camPos); B.body.copy(B.X); B.cv.copy(F.cv);
  // (where the lens stands about them now: round from astern toward its side, up, and how far off)
  v1.subVectors(S.camPos, B.X);
  B.ro0 = Math.max(0.6, v1.length());
  B.al0 = Math.atan2((v1.x * Math.cos(F.psi) - v1.z * Math.sin(F.psi)) * B.side, v1.x * Math.sin(F.psi) + v1.z * Math.cos(F.psi));
  B.el0 = Math.asin(clamp(v1.y / B.ro0, -1, 1));
  // The seat going: a thump of sparks where they sat, and a ring of light off it.
  K.fire.burst(B.X.x, B.X.y - 0.2, B.X.z, 26, 4.5, 0.7, 0.14);
  K.fire.shock(B.X.x, B.X.y - 0.2, B.X.z, FLAME.tip, 1.5, 0.45, v4.set(0, 1, 0));
  F.hud.sound('tap');
}

/**
 * Each frame of it: up out of the seat and over, down the dive, the wing out and the swing in under it, and on. The
 * lens comes off the plane: side on as they leave the seat, behind them and looking down the dive, then round onto
 * them under the wing. Once they have flown on a moment, Story takes over.
 */
function stepBail(S, F, K, dt, t) {
  const B = F.bail, CH = K.chute, H = F.hud, W = CH.wing;
  B.t += dt;
  const tt = B.t, T2 = B.open, tau = tt - T2, u = tau / OPEN;
  const fx = -Math.sin(B.psi), fz = -Math.cos(B.psi);
  // ---- where they are: thrown up and falling back; then drawn onto the line of the dive; then, the wing out, slowed
  //      to its glide. (X is the pilot throughout, and nothing ever happens to their way at a stroke: the wing, which
  //      weighs nothing, is what goes up off their back and stops in the air, and it takes hold of them only as it
  //      fills.)
  if (tt < EJ_TOP) {
    B.V.y -= 9.8 * dt;
    B.V.x *= Math.exp(-0.5 * dt); B.V.z *= Math.exp(-0.5 * dt);
  } else if (tau < 0) {
    // (the fall hands over to the dive, not at a stroke: the one lets go as the other takes hold)
    const on = smooth(0, 0.35, tt - EJ_TOP), k = damp(3.2 * on, dt), h = DIVE_V * Math.cos(DIVE);
    B.V.y -= 9.8 * (1 - on) * dt;
    B.V.x = lerp(B.V.x, fx * h, k); B.V.z = lerp(B.V.z, fz * h, k); B.V.y = lerp(B.V.y, -DIVE_V * Math.sin(DIVE), k);
    // (should the ground come up sooner than was reckoned, the wing comes out now)
    if (B.X.y - floorAt(K, B.X.x + fx * 4, B.X.z + fz * 4) < 7.5) B.open = tt;
  } else {
    const k = damp(3.6 * smooth(0.05, 0.5, u), dt);
    B.V.x = lerp(B.V.x, fx * 2.8, k); B.V.z = lerp(B.V.z, fz * 2.8, k); B.V.y = lerp(B.V.y, -1.15, k);
    const low = B.X.y - floorAt(K, B.X.x, B.X.z);
    if (low < 3) B.V.y = Math.max(B.V.y, (3 - low) * 1.5 - 1.15);
  }
  B.X.addScaledVector(B.V, dt);

  // ---- the wing: out of its pack as a furled streamer up its lines, then it fills from the middle out to its tips,
  //      a little past full and back, and breathes
  const rise = tau < 0 ? PACK : lerp(PACK, 1, 1 - Math.pow(1 - clamp(u / 0.42), 3));
  const pv = (rise - PACK) / (1 - PACK);
  if (tau >= 0) {
    if (!B.snapped) { B.snapped = true; H.sound('ring'); }
    const x = Math.max(0, (u - 0.2) * 1.25), fill = 1 - Math.exp(-6 * x) * Math.cos(8 * x), br = 0.014 * Math.sin(t * 2.3) * clamp(u - 1);
    W.g.visible = true;
    W.w.position.set(0, WING.SK * rise, 0);
    W.w.rotation.set(0, 0, 0);
    W.w.scale.set(lerp(0.55, 1, smooth(0.08, 0.6, u)), lerp(1.9, 1, smooth(0.2, 0.8, u)) * (1 + br), (0.1 + 0.9 * fill) * (1 - 0.4 * br));
  }
  // ---- the rig: it leans back along the lines as the wing drags, and the pilot swings through under it and settles
  const tilt = tau < 0 ? 0 : 0.5 * Math.exp(-2 * tau) * Math.cos(3.3 * tau);
  const roll = B.ph0 * Math.exp(-3 * tt) + (tau < 0 ? 0 : 0.06 * Math.exp(-0.5 * tau) * Math.sin(1.9 * tau + 0.6)) + 0.02 * Math.sin(t * 0.8) * clamp(u);
  CH.rig.rotation.set(tilt, B.psi, roll, 'YXZ');
  CH.rig.position.copy(B.X).add(v1.set(0, HANG * pv, 0).applyEuler(CH.rig.rotation));   // (the top of the wing)
  CH.hang.position.y = -HANG * pv;
  // ---- the pilot: as the seat left them, thrown back a little, then over the top head first; whipped upright as the
  //      wing takes their weight, to hang along its lines
  const over = smoother((tt - (EJ_TOP - 0.32)) / 0.78), up = tau < 0 ? 0 : smoother((u - 0.1) / 0.62);
  const lie = lerp(lerp(B.th0, 0.22, smooth(0, 0.3, tt)), -(Math.PI / 2 + DIVE), over);
  CH.flip.rotation.z = lerp(lie, tilt, up) - tilt;       // (how they lie to the ground, less the rig's own lean)
  const P = F.pose;
  P.fill(0);
  P[SQ] = 1;
  P[HIP] = P[HIP + 1] = 1.42; P[KNEE] = P[KNEE + 1] = 1.5; P[ANK] = P[ANK + 1] = 0.15;                // (as they sat)
  P[SW] = P[SW + 1] = 0.75; P[ELB] = P[ELB + 1] = 0.9; P[OUT] = -0.12; P[OUT + 1] = 0.12; P[WIND] = 1;
  mixP(P, TUCK, smooth(0, 0.16, tt));
  mixP(P, HEAD, smoother((tt - (EJ_TOP - 0.3)) / 0.6));
  if (up < 1 && over > 0) {                              // (the dive is alive: the air working on arms and legs)
    const fl = over * (1 - up);
    P[SW] += 0.05 * Math.sin(t * 9) * fl; P[SW + 1] += 0.05 * Math.sin(t * 9 + 1.7) * fl;
    P[KNEE] += 0.06 * Math.sin(t * 7.3) * fl; P[KNEE + 1] += 0.06 * Math.sin(t * 7.3 + 2.1) * fl;
  }
  mixP(P, HUNG, up);
  if (up > 0) {
    const sw = Math.sin(t * 1.25) * up;
    P[HIP] += 0.06 * sw; P[HIP + 1] -= 0.06 * sw; P[KNEE] -= 0.1 * sw; P[KNEE + 1] += 0.1 * sw;
    P[HY] = 0.25 * Math.sin(t * 0.6) * up;
  }
  posed(K.fig, P, t);
  // ---- its lines: from the wing down to the harness at the shoulders, and the brakes to the hands, wherever the
  //      pilot is in the rig just now
  CH.rig.updateMatrixWorld(true);
  B.body.setFromMatrixPosition(CH.flip.matrixWorld);
  if (tau >= 0) {
    m1.copy(W.g.matrixWorld).invert();
    v1.set(-0.012, K.fig.body.position.y + 0.104, 0).applyMatrix4(K.fig.root.matrixWorld).applyMatrix4(m1);
    for (let j = 0; j < 2; j++) HANDS[j].setFromMatrixPosition(K.fig.arms[j].hand.matrixWorld).applyMatrix4(m1);
    wingLines(W, v1.x, v1.y, 0.062, up > 0.5 ? HANDS : null);
  }

  // ---- the lens. It travels with the pilot, and what eases is only where it stands about them: an angle round
  //      from astern toward its own side (`al`), an angle up (`el`) and how far off (`ro`), so it swings round them
  //      and never cuts across. Side on and close as they leave the seat; up behind them looking down the dive at
  //      the ground coming up; then down and round onto them under the wing, the whole wing in the frame.
  const tv = Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2), th = tv * (S.camera.aspect || 1.6);
  // (It starts round for the wing before the wing is out: the wing fills in the frame, not over the top of it.)
  const wB = smoother((tt - 0.35) / 1.35), wC = smoother((tau + 0.8) / 1.2);
  const rx = Math.cos(B.psi) * B.side, rz = -Math.sin(B.psi) * B.side;
  B.orbit += dt * wC * 0.3;
  const half = WING.R * Math.sin(WING.A) * FIG;
  // (In the dive it is off their quarter and a little over them, not behind their feet: from dead astern a body
  // laid along the line of the dive is seen end on, a dot. From here it is seen along its length, laid across the
  // frame, with the ground it is falling to beyond it.)
  // It starts from where the lens was about them as they left the seat (`al0`, `el0`, `ro0`): so there is nothing
  // for it to make up at the start, and it closes on them from there.
  const al = lerp(lerp(B.al0, 0.9, wB), 0.55 + B.orbit, wC), el = lerp(lerp(B.el0, 0.28, wB), -0.1, wC);
  const ro = lerp(lerp(B.ro0, clamp(0.42 / th, 1.3, 2.6), smoother(tt / 0.9)), Math.max(2.3, Math.max((1.4 * half) / th, (0.5 * HANG + 0.42) / tv) + 0.3), wC);
  const ce = Math.cos(el), bx = -fx * Math.cos(al) + rx * Math.sin(al), bz = -fz * Math.cos(al) + rz * Math.sin(al);
  // (about the pilot; and, the wing out, about the middle of pilot and wing)
  v4.copy(B.body).lerp(v1.copy(B.body).lerp(CH.rig.position, 0.5), wC);
  v2.set(v4.x + bx * ce * ro, v4.y + Math.sin(el) * ro, v4.z + bz * ce * ro);
  // (it looks at them: a little over them as they go up, a little down the dive ahead of them as they fall)
  // (less of it on a tall screen, where there is less width to put them off to one side of)
  const lead = wB * (1 - wC) * 1.1 * clamp(S.camera.aspect || 1.6, 0.4, 1), dc = Math.cos(DIVE), ds = Math.sin(DIVE);
  v3.set(v4.x + fx * dc * lead, v4.y + 0.3 * (1 - wB) - ds * lead, v4.z + fz * dc * lead);
  // (For the first moments it is still going as it was about the plane, and takes up the pilot's way gradually: they
  // leave the seat faster than the lens leaves the plane, and it goes after them.)
  v4.copy(B.cv).lerp(B.V, smooth(0, 0.6, tt));
  B.cam.addScaledVector(v4, dt); S.camPos.addScaledVector(v4, dt); F.look.addScaledVector(v4, dt);
  B.cam.lerp(v2, damp(3.6, dt));
  S.camPos.lerp(B.cam, damp(7, dt));
  S.camPos.y = Math.max(S.camPos.y, floorAt(K, S.camPos.x, S.camPos.z) + 0.6);
  F.look.lerp(v3, damp(5, dt));
  S.camLook.copy(F.look);
  S.camRoll = lerp(S.camRoll, 0, damp(3, dt));
  S.camDist = S.camFocus = S.camPos.distanceTo(B.body);
  // (The glass does what the lens cannot do gently: it closes on them at the top of the leap, while the lens is still
  // coming, and opens wide as they dive, so the ground rushes.)
  const fov = lerp(lerp(lerp(50, 36, smoother(tt / 0.55)), 58, wB), 50, wC);
  if (Math.abs(S.camera.fov - fov) > 0.01) { S.camera.fov = lerp(S.camera.fov, fov, damp(4, dt)); S.camera.updateProjectionMatrix(); }
  S.applyCam();
  if (!B.handed && tau >= OPEN + GLIDE) { B.handed = true; if (H.bailDone) H.bailDone(); }
}
const HANDS = [new THREE.Vector3(), new THREE.Vector3()];

/** The guns' tracer: one bar of light per shot in flight. */
function bolts(K) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1.1), glowMat(0xe8eeff, 2.2), BOLTS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  K.root.add(mesh);
  return { mesh, list: Array.from({ length: BOLTS }, () => ({ p: new THREE.Vector3(), o: new THREE.Vector3(), d: new THREE.Vector3(), t: 9 })), next: 0, side: 1 };
}

// ---------------------------------------------------------------- what a shot does to the world it hits     (blaze)
// It stops at the first thing it meets (bolts, in the shot) and leaves its mark there, drawn by blaze.js.

/** What a shot comes down onto at x, z: the ground, or the water where a river runs over it. */
const floorAt = (K, x, z) => Math.max(hAt(x, z), K.water ? K.water.at(x, z) : -Infinity);

/** The ground's slope at x, z: the way straight out of it (into `out`). */
function normalAt(x, z, out) {
  const e = 0.35;
  return out.set(hAt(x - e, z) - hAt(x + e, z), 2 * e, hAt(x, z - e) - hAt(x, z + e)).normalize();
}

/** The first tree the stretch a→b runs into (its trunk and boughs taken as a cone), or null. Into HIT. */
function treeOnLine(K, a, b) {
  const TR = K.trees;
  if (!TR || Math.min(a.y, b.y) > TR.top) return null;                 // (most shots are well over every tree)
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz;
  HIT.T = null; HIT.u = 2;
  for (const T of TR.list) {
    const u = L > 0 ? clamp(((T.x - a.x) * dx + (T.z - a.z) * dz) / L) : 0;
    if (u >= HIT.u) continue;
    const x = a.x + dx * u, z = a.z + dz * u, hy = a.y + (b.y - a.y) * u - T.y;
    if (hy < 0 || hy > T.h) continue;
    const r = T.r * (1 - hy / T.h) + 0.08;
    if ((x - T.x) ** 2 + (z - T.z) ** 2 < r * r) { HIT.T = T; HIT.u = u; }
  }
  return HIT.T ? HIT : null;
}

/** A tree hit: it shudders, sheds embers and a few leaves of paper, and chars a little more each time. */
function treeHit(K, T, p, d) {
  const B = K.fire, TR = K.trees;
  T.shake = 1;
  const l = Math.hypot(d.x, d.z) || 1;
  T.dx = d.x / l; T.dz = d.z / l;
  T.char = Math.min(1, T.char + 0.3);
  TR.mesh.setColorAt(T.i, TINT.setScalar(1 - 0.74 * T.char));
  TR.mesh.instanceColor.needsUpdate = true;
  TR.shaking.add(T);
  B.fire(p.x, p.y, p.z, 0, 0, 0, 0.14, 0.4, 1);                         // (the flash where it went in)
  for (let k = 0; k < 7; k++) B.fire(p.x, p.y, p.z, (Math.random() - 0.5) * 2.4 - d.x, Math.random() * 2, (Math.random() - 0.5) * 2.4 - d.z, 0.7 + Math.random() * 0.9, 0.08 + Math.random() * 0.06, 0.6 + 0.4 * Math.random());
  for (let k = 0; k < 9; k++) B.emit(p.x, p.y + 0.3, p.z, (Math.random() - 0.5) * 2.6, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 2.6, 1.6 + Math.random(), LEAF, PLAIN, -1.3, 0.07 + Math.random() * 0.04);
  B.emit(p.x, p.y, p.z, 0, 0.4, 0, 1.2, SMOKE, VAPOUR, 0.4, 0.4);
}
const LEAF = [0.46, 0.49, 0.56], SMOKE = [0.3, 0.31, 0.35], DUST = [0.34, 0.36, 0.41], DROP = [0.8, 0.86, 0.96], STEAM = [0.62, 0.66, 0.73];

/** The trees still shuddering from a hit: a quick shiver about their foot, away from the shot, dying out. */
function stepTrees(K, dt, t) {
  const TR = K.trees;
  if (!TR || !TR.shaking.size) return;                                 // (nothing changes, nothing is sent up)
  for (const T of TR.shaking) {
    T.shake = Math.max(0, T.shake - dt / 0.9);
    const a = Math.sin(t * 40 + T.i) * 0.11 * T.shake * T.shake;
    q1.setFromAxisAngle(v4.set(T.dz, 0, -T.dx), a).multiply(q2.setFromAxisAngle(UP, T.yaw));
    m1.compose(v1.set(T.x, T.y, T.z), q1, v2.set(T.s, T.sy, T.s));
    TR.mesh.setMatrixAt(T.i, m1);
    if (T.shake <= 0) TR.shaking.delete(T);
  }
  TR.mesh.instanceMatrix.needsUpdate = true;
}

/** Into the ground: sparks off it, a puff of dust, a few embers left glowing, and a scorch that fades. */
function groundHit(K, p, d) {
  const B = K.fire, n = normalAt(p.x, p.z, v4);
  const dn = d.dot(n);
  v3.copy(d).addScaledVector(n, -2 * dn);                              // (the way a ricochet would go)
  for (let k = 0; k < 9; k++) {
    const sp = 2.5 + Math.random() * 5;
    B.fire(p.x, p.y + 0.05, p.z, (v3.x * 0.7 + n.x * 0.5 + (Math.random() - 0.5) * 0.9) * sp, (v3.y * 0.7 + n.y * 0.5 + Math.random() * 0.4) * sp, (v3.z * 0.7 + n.z * 0.5 + (Math.random() - 0.5) * 0.9) * sp, 0.22 + Math.random() * 0.3, 0.05 + Math.random() * 0.04, 1);
  }
  for (let k = 0; k < 3; k++) B.emit(p.x, p.y + 0.1, p.z, n.x * 0.8 + (Math.random() - 0.5), n.y * 0.8 + Math.random() * 0.5, n.z * 0.8 + (Math.random() - 0.5), 1 + Math.random() * 0.7, DUST, VAPOUR, 0.25, 0.32 + Math.random() * 0.2);
  for (let k = 0; k < 3; k++) B.emit(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.04, p.z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4, 1.3 + Math.random() * 1.2, B.pal.ember[k], FIRE, 0.15, 0.07);
  K.scorch.add(p.x, p.y + 0.02, p.z, n, 0.6 + Math.random() * 0.35);
}

/** Into the water (the rivers): a splash thrown up, rings running out over it, and a breath of steam. */
function splash(K, p) {
  const B = K.fire;
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * TAU, o = 0.8 + Math.random() * 1.6;
    B.emit(p.x, p.y + 0.05, p.z, Math.cos(a) * o, 3 + Math.random() * 3.5, Math.sin(a) * o, 0.55 + Math.random() * 0.4, DROP, PLAIN, -9.8, 0.05 + Math.random() * 0.04);
  }
  B.shock(p.x, p.y + 0.03, p.z, DROP, 1.7, 0.9);
  B.shock(p.x, p.y + 0.03, p.z, DROP, 1.0, 0.65);
  for (let k = 0; k < 3; k++) B.emit(p.x, p.y + 0.2, p.z, (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.5, 1.3 + Math.random() * 0.6, STEAM, VAPOUR, 0.9, 0.36 + Math.random() * 0.2);
}

// ---------------------------------------------------------------- the shot

const NOHUD = { score() {}, say() {}, ret() {}, compass() {}, sound() {}, busy() { return false; }, hold() {} };

SHOTS.flight = {
  lens: { range: 60, near: 2.5, bloom: 0.9, streak: 0.5, threshold: 0.55, exposure: 0.95, fog: 0.0042, haze: 0, dust: 0, par: 0, env: 0.85, tilt: 0 },
  fadeIn: 0.6,

  setup(S, p) {
    const K = S.flightKit || (S.flightKit = makeKit(S));
    const F = S.state;
    F.K = K;
    F.input = p.input || { x: 0, y: 0, fire: false, boost: false, burst: 0 };
    F.hud = p.hud || NOHUD;
    homeFigure(K);                                                       // chute: back in the seat
    F.bail = null;
    // The pilot is whoever the year says the business is: the same figure as in Story.
    const type = p.type || '';
    if (!K.fig || K.figType !== type) {
      if (K.fig) {
        K.plane.mount.remove(K.fig.root);
        for (const g of K.fig.geos) g.dispose();
        for (const m of K.fig.mats) m.dispose();
      }
      K.fig = figure(C, type, K.owned);
      K.figType = type;
      K.plane.mount.add(K.fig.root);
    }
    seated(K, true);
    F.pose = new Float32Array(NP);

    // Take the stage over from Spatial's seat (exit gives it back).
    S.flying = true;
    F.saved = {
      fov: S.camera.fov, near: S.camera.near, far: S.camera.far,
      sky: S.sky ? S.sky.visible : false, cap: S.caption ? S.caption.mesh.visible : false,
    };
    if (S.sky) S.sky.visible = false;                 // (the room's sky: flight has a night of its own)
    S.world.scale.setScalar(1);
    S.world.position.set(0, 0, 0);
    if (S.caption) S.caption.mesh.visible = false;
    S.camera.near = 0.1; S.camera.far = 420; S.camera.fov = 62;
    S.camera.updateProjectionMatrix();
    S.scene.fog.color.setHex(FOG);
    S.spark.distance = 16; S.spark.intensity = 0;
    S.world.add(K.root);
    S.use(CARDS);

    // A fresh map every time: the plane on the loop a little short of the first ring and already flying it (heading,
    // climb, bank and the autopilot's stick all as they are a lap later at this place, so the first second is like any
    // other: nothing to settle), every ring dark, every card up.
    courseAt(-0.5, CA);
    F.p = course(-0.5);
    F.psi = CA.ps; F.th = CA.sl; F.speed = CRUISE - Math.sin(CA.sl) * 3; F.sx = 0; F.sy = 0;
    const ad0 = (F.speed * Math.cos(F.th)) / Math.max(20, CA.dh);
    const ap0 = { a: -0.5, x: clamp(-(CA.dps * ad0) / 1.15, -1, 1), y: clamp((CA.dsl * ad0) / 0.95, -1, 1) };
    F.ph = -ap0.x * 0.9; F.phV = 0;
    F.t = 0; F.cool = 0; F.lit = 0; F.down = 0; F.done = { rings: false, cards: false, both: false }; F.backT = 0;
    F.fw = new THREE.Vector3(); F.look = new THREE.Vector3(); F.snap = true; F.flash = 0;
    F.cv = F.cv || new THREE.Vector3(); F.cwas = F.cwas || new THREE.Vector3();
    F.ground = (x, z) => floorAt(K, x, z); resetGhosts(K.ghosts, F);                            // ghosts
    setPortals(K.portals, p.portals, F);                                 // portals: where they lead this time
    F.homeDests = p.portals;                                             // sky party: your own sky's, to go back to
    if (F.hud.party) F.hud.party.reset();                                // sky party: a fresh map is your own sky
    F.ap = 0; F.lockSeen = false; F.lockRef = { x: 0, y: 0 };            // ghosts: flying with one of them
    F.handT = 99; F.autoT = 99; F.mine = false;                          // portals: nobody's line until a hand is on it
    // The autopilot has it from the first frame: `auto` is how much of the plane is its (1 all of it), `idle` how long
    // since a hand was on the stick, `apS` where on the loop it reckons the plane is and the stick it holds.
    F.auto = 1; F.idle = 99; F.apS = ap0; F.autoHud = null;
    F.arm = null;                                                        // chute: the pull-up before the pilot goes
    // The lens (VIEWS): where it stands now (`c`) and how fast each of those is changing (`v`), and its own cut.
    F.V = { c: { ...VIEWS[VIEW_CUT[0][0]] }, g: { ...VIEWS[VIEW_CUT[0][0]] }, v: Object.fromEntries(VK.map((k) => [k, 0])), cut: 0, cutT: VIEW_CUT[0][1], side: 1 };
    K.smoke.clear();                                                     // smoke
    F.race = null; K.ringKit.home();                                     // race: (none yet, and the rings on the loop)
    for (const R of K.rings) { R.lit = false; R.out = null; R.t = 0; R.em = 0; R.z = R.g.worldToLocal(v1.copy(F.p)).z; R.ei = 0.06; R.ec.setHex(0xe3e9f6); R.fo = 0.22; }
    ringLook(K.rings);
    // A fresh map each time: no fire in the air, no marks on the ground, every tree whole.                (blaze)
    K.scorch.clear();
    for (const T of K.trees.list) if (T.char || T.shake) {
      T.char = T.shake = 0;
      K.trees.mesh.setColorAt(T.i, TINT.setScalar(1));
      m1.compose(v1.set(T.x, T.y, T.z), q1.setFromAxisAngle(UP, T.yaw), v2.set(T.s, T.sy, T.s));
      K.trees.mesh.setMatrixAt(T.i, m1);
      K.trees.mesh.instanceColor.needsUpdate = K.trees.mesh.instanceMatrix.needsUpdate = true;
    }
    K.trees.shaking.clear();
    F.cards = [];
    for (let k = 0; k < FLOCKS; k++) {
      const a = ((k + 0.5) / FLOCKS) * TAU + 0.2;
      const c = course(a).addScaledVector(v1.set(Math.sin(a), 0, -Math.cos(a)), k % 2 ? 9 : -9);
      c.y += 3;
      for (let j = 0; j < PER; j++) F.cards.push({ k, j, c, w: (k % 2 ? 1 : -1) * 0.32, st: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), spin: new THREE.Vector3(), t: 0, rest: new THREE.Quaternion(), em: 0 });
    }
    for (const B of K.bolts.list) B.t = 9;
    K.fire.clear();
    F.hud.score(0, 0);
  },

  update(S, dt, el) {
    const F = S.state, K = F.K, I = F.input, H = F.hud;
    dt = Math.min(dt, 0.05);
    F.t += dt;
    const t = S.time;
    // A race (race.js) while one runs: its rings stand where the free ones were, no portal opens and nothing draws the
    // plane in, the crew stand down, nobody has the throttle up, and race.js takes the plane through the start.  (race)
    const race = F.race || null;

    // ---- the stick, eased; for the first moments the plane flies itself, so a hand already off-centre does not yank it
    F.sx = lerp(F.sx, clamp(I.x, -1, 1), damp(7, dt));
    F.sy = lerp(F.sy, clamp(I.y, -1, 1), damp(7, dt));
    const hands = smooth(0.5, 1.6, F.t);
    let tx = F.sx * hands, ty = F.sy * hands;
    // ---- the autopilot: the plane is its own until a hand is on the stick (a key held, a finger dragging, a mouse
    //      that has taken it, the layer's `held` and `live`), and again once nobody has touched it for a while. It flies
    //      the loop: for a point AP_LOOK ahead of where the plane is abeam of it, at the loop's own slope, turning
    //      with the loop as it turns (fed forward, so it does not trail out of the bends), and its stick is eased so
    //      nothing it does is sudden. Its share of the plane comes in slowly and goes at once.
    {
      const out = !!(F.bail || F.arm), off = Math.abs(I.x) > 0.04 || Math.abs(I.y) > 0.04;
      if (I.held || I.live) F.idle = 0; else F.idle += dt;
      I.live = false;
      const on = !race && !F.apH && (out || F.idle > (off ? LONG : IDLE));
      F.auto = clamp(F.auto + (on ? dt / HAND_OUT : -dt / HAND_IN));
      const hud = on && !out;
      if (hud !== F.autoHud) { F.autoHud = hud; if (H.auto) H.auto(hud); }
      if (F.auto > 0) {
        const A = F.apS, pol = Math.atan2(F.p.x, -F.p.z);
        if (Math.abs(wrap(A.a - pol)) > 0.5) A.a = pol;                  // (well off it: abeam is simply the way out from the middle)
        for (let k = 0; k < 2; k++) { courseAt(A.a, CA); A.a += clamp(((F.p.x - CA.x) * -Math.sin(CA.ps) + (F.p.z - CA.z) * -Math.cos(CA.ps)) / CA.dh, -0.1, 0.1); }
        A.a = wrap(A.a);
        courseAt(A.a, CA);
        const adot = (F.speed * Math.cos(F.th)) / Math.max(20, CA.dh);
        courseAt(A.a + 0.25 * adot, CB);                                 // (the bend a quarter of a second on)
        const eS = (CA.x - F.p.x) * Math.cos(CA.ps) - (CA.z - F.p.z) * Math.sin(CA.ps), eY = CA.y - F.p.y;
        const ff = smooth(12, 4, Math.hypot(eS, eY));
        const cx = clamp(-(wrap(CA.ps - Math.atan2(eS, AP_LOOK) - F.psi) * 2.6 + CB.dps * adot * ff) / 1.15, -1, 1);
        const cy = clamp(((clamp(CA.sl + Math.atan2(eY, AP_LOOK), -0.6, 0.6) - F.th) * 2.6 + CB.dsl * adot * ff) / 0.95, -1, 1);
        A.x = lerp(A.x, cx, damp(4, dt)); A.y = lerp(A.y, cy, damp(4, dt));
        const w = smoother(F.auto);
        tx = lerp(tx, A.x, w); ty = lerp(ty, A.y, w);
      } else { F.apS.x = lerp(F.apS.x, 0, damp(4, dt)); F.apS.y = lerp(F.apS.y, 0, damp(4, dt)); }
    }
    // ---- "Travel to Story" (the layer's control, or B): the plane pulls up first, wings level, for the air to jump
    //      into (`arm`); the pilot goes once there is enough of it, further down.                          (chute)
    if (I.bail) {
      I.bail = false;
      if (!F.bail && !F.arm) { F.arm = { t: 0 }; if (H.bailed) H.bailed(); }
    }
    if (I.home) {                                                        // (Story could not take them: back in the seat)
      I.home = false;
      if (F.bail || F.arm) { homeFigure(K); seated(K, true); F.bail = null; F.arm = null; F.snap = true; }
    }
    if (F.arm) {
      F.arm.t += dt;
      const w = smooth(0, 0.5, F.arm.t);
      tx = lerp(tx, 0, w); ty = lerp(ty, clamp(((0.42 - F.th) * 2.6) / 0.95, -1, 1), w);
    }
    // ---- flying with one of the crew (ghosts.js): the plane steers itself for the place beside them and keeps their
    //      heading, height and speed. Any real move of the stick (well off where it rested when they locked on, or,
    //      once it has come back toward the middle, off that) breaks formation, and the stick comes back to the hand
    //      over half a second.                                                                          (ghosts)
    let fly = 0, flyV = 0;                                             // (how far the crew's place has the throttle, and at what)
    {
      const ix = clamp(I.x, -1, 1), iy = clamp(I.y, -1, 1), R = F.lockRef;
      if (F.lockH && !F.lockSeen) { F.lockSeen = true; R.x = ix; R.y = iy; }
      // (While one of them is being talked to, the plane stays with it whatever the stick does; where the stick is
      // when the talk closes is where it rests.)
      if (F.hud && F.hud.chat) F.lockSeen = false;
      else if (F.lockH) {
        if (Math.abs(ix) < Math.abs(R.x)) R.x = ix;
        if (Math.abs(iy) < Math.abs(R.y)) R.y = iy;
        if (Math.abs(ix - R.x) > 0.22 || Math.abs(iy - R.y) > 0.22) { F.lockH = null; F.lockSeen = false; }
      }
      F.ap = clamp(F.ap + (F.lockH ? dt / 0.7 : -dt / 0.5));
      if (F.ap <= 0) F.apH = null;
      const G = K.ghosts;
      if (F.apH && F.ap > 0 && G.slotPsi != null) {
        // Steering for the place: aim at a point on their heading a second and a bit ahead of it, so the plane eases
        // in on a curve (heading and height each follow on a first-order lag: no overshoot, no snap).
        const w = smooth(0, 1, F.ap), ps = G.slotPsi;
        v1.subVectors(G.slot, F.p);
        const eS = v1.x * Math.cos(ps) - v1.z * Math.sin(ps), eL = -v1.x * Math.sin(ps) - v1.z * Math.cos(ps);
        const look = Math.max(6, F.speed * 1.25);
        const psiDes = ps - Math.atan2(eS, look);
        const thDes = clamp(Math.atan2(v1.y, look) + Math.asin(clamp(G.slotVy / Math.max(1, G.slotV), -0.5, 0.5)), -0.6, 0.6);
        // (plus the place's own turn, fed forward: the plane turns with it rather than trailing out of it)
        tx = lerp(tx, clamp(-(wrap(psiDes - F.psi) * 2.6 + (G.slotW || 0)) / 1.15, -1, 1), w);
        ty = lerp(ty, clamp((thDes - F.th) * 2.6 / 0.95, -1, 1), w);
        flyV = G.slotV + clamp(eL * 0.6, -2.5, 2.5); fly = w;
      }
    }
    // ---- whose line it is: the player's while a hand has been on the stick within the last MINE seconds (a key, a
    //      finger on the screen, the mouse moved or off the middle; the guns and the throttle choose no way) and the
    //      plane has not turned itself back from the edge of the map since. A flight only watched (or carried round by
    //      the turn back) is nobody's: then no portal or rift draws it in or opens, and the plane is steered clear of
    //      their frames (portals.js, skyparty.js). Only a deliberate pass takes it anywhere.            (portals)
    {
      const hand = I.held || I.moved || Math.abs(I.x) > 0.04 || Math.abs(I.y) > 0.04;
      I.moved = false;
      F.handT = hand ? 0 : F.handT + dt;
      F.autoT += dt;
      F.mine = F.handT < Math.min(F.autoT, MINE);
      if (race) F.mine = false;                                          // (race: no portal or rift fires)
    }
    // ---- lined up on a portal, the plane is drawn through the middle of it (not while flying with one of the crew,
    //      nor once it is through and on its way out)                                                   (portals)
    const pull = race || F.apH || (H.passing && H.passing()) ? null : pullOf(K.portals, F) || (H.party && H.party.on ? H.party.pullOf(F) : null);   // (sky party: a rift too)
    if (pull) {
      tx = lerp(tx, clamp(-wrap(pull.psi - F.psi) * 2.6 / 1.15, -1, 1), pull.w);
      ty = lerp(ty, clamp((pull.th - F.th) * 2.6 / 0.95, -1, 1), pull.w);
    }
    const self = F.apH || pull || F.auto > 0 || F.arm;
    const stX = self ? tx : F.sx, stY = self ? ty : F.sy;               // (what the rudder, elevator and pilot follow)
    // Past the edge of the map it turns itself back toward the middle.
    const r = Math.hypot(F.p.x, F.p.z);
    if (r > BOUND) {
      const d = wrap(Math.atan2(F.p.x, F.p.z) - F.psi);
      tx = lerp(tx, clamp(-d * 1.4, -1, 1), smooth(BOUND, BOUND + 10, r));
      F.autoT = 0;                                                       // (portals: the line is the edge's now)
      // (Said only to someone flying it: a plane nobody has touched, as one is when it arrives from another world and
      // flies on by itself, just comes round.)
      if (F.t - F.backT > 4 && F.handT < MINE) { F.backT = F.t; H.say('Turning back', 1.8); }
    }
    // It will not fly into the ground, nor out of the sky.
    const gh = floorAt(K, F.p.x, F.p.z), low = F.p.y - gh;
    if (low < FLOOR + 2.5) ty = Math.max(ty, smooth(FLOOR + 2.5, FLOOR, low) * 0.95);
    if (F.p.y > CEIL - 5) ty = Math.min(ty, -smooth(CEIL - 5, CEIL, F.p.y) * 0.95);

    F.psi = wrap(F.psi - tx * 1.15 * dt);
    F.th += ty * 0.95 * dt;
    // Let go and it levels out. (A hand's plane: the autopilot holds the climb it means to, and this would fight it,
    // on and off as its stick crossed the middle.)
    if (Math.abs(ty) < 0.05) F.th += -F.th * damp(0.9, dt) * (1 - smoother(F.auto));
    F.th = clamp(F.th, -0.8, 0.8);
    F.phV += ((-tx * 0.9 - F.ph) * 32 - F.phV * 9.5) * dt;             // it banks into the turn and settles there
    F.ph += F.phV * dt;
    const boost = I.boost && !race && F.auto < 0.5;                      // (race: everyone at the same pace; nor on the autopilot; a phone has no throttle)
    const base = (boost ? BOOST : CRUISE) - Math.sin(F.th) * 3;
    // In one of the crew's wake (ghosts.js): drawn along a little faster, but never up into them.
    let want = base + Math.min(CRUISE * DRAFT * (F.draft || 0), Math.max(0, (F.draftCap ?? Infinity) - base));
    if (fly) want = lerp(want, flyV, fly);
    // (Flying with one of the crew the throttle answers quicker: with the gap fed back that way the plane settles into
    // its place without passing it, eL'' + 4 eL' + 2.4 eL = 0.)
    F.speed = lerp(F.speed, want, damp(lerp(boost ? 2.2 : 1.3, 4, fly), dt));
    const fw = F.fw.set(-Math.sin(F.psi) * Math.cos(F.th), Math.sin(F.th), -Math.cos(F.psi) * Math.cos(F.th));
    F.p.addScaledVector(fw, F.speed * dt);
    F.p.y = clamp(F.p.y, floorAt(K, F.p.x, F.p.z) + 1.1, CEIL + 2);
    if (race && race.pin(F, dt)) fw.set(-Math.sin(F.psi) * Math.cos(F.th), Math.sin(F.th), -Math.cos(F.psi) * Math.cos(F.th));   // race: on the start line

    // ---- the plane
    const PL = K.plane;
    PL.g.position.copy(F.p);
    PL.g.rotation.set(F.th, F.psi, F.ph, 'YXZ');
    PL.g.updateMatrixWorld(true);
    // A thin smoke off the tail: thicker at speed (smoke.js).                                    (smoke)
    v1.set(0, 0.03, 0.72).applyMatrix4(PL.g.matrixWorld);
    K.smoke.puff(0, v1.x, v1.y, v1.z, clamp((F.speed - 6) / (BOOST - 6)));
    PL.prop.rotation.z += dt * (38 + F.speed * 2.5);
    PL.disc.material.opacity = 0.022 + 0.018 * (F.speed / BOOST);
    PL.elevator.rotation.x = lerp(PL.elevator.rotation.x, -stY * 0.45, damp(10, dt));
    PL.rudder.rotation.y = lerp(PL.rudder.rotation.y, -stX * 0.4, damp(10, dt));
    // ---- out of the seat, once the pull-up has the air for it (or has gone on long enough)             (chute)
    if (F.arm && !F.bail && ((F.arm.t >= ARM_MIN && low >= ARM_AIR) || F.arm.t >= ARM_MAX)) { F.arm = null; startBail(S, F, K); }
    if (!F.bail) {
      const P = F.pose;
      P.fill(0);
      P[SQ] = 1 + 0.01 * Math.sin(t * 2.4);
      P[HIP] = P[HIP + 1] = 1.42; P[KNEE] = P[KNEE + 1] = 1.5; P[ANK] = P[ANK + 1] = 0.15;
      P[SW] = P[SW + 1] = 0.75; P[ELB] = P[ELB + 1] = 0.9; P[OUT] = -0.12; P[OUT + 1] = 0.12;
      P[LEAN] = -0.06 - stY * 0.05;
      P[HY] = -stX * 0.38; P[HZ] = stY * 0.16;                           // looks into the turn, and up into a climb
      P[WIND] = 1;
      posed(K.fig, P, t);
    }

    // ---- guns: from the roots of the lower wing, left and right in turn
    const BL = K.bolts;
    F.cool -= dt;
    if ((I.fire || I.burst > 0) && F.cool <= 0 && F.t > 0.6) {
      F.cool = 1 / RATE;
      if (I.burst > 0) I.burst--;
      const B = BL.list[BL.next];
      BL.next = (BL.next + 1) % BOLTS;
      BL.side = -BL.side;
      B.p.set(BL.side * 0.32, -0.06, -0.5).applyMatrix4(PL.g.matrixWorld);
      B.o.copy(B.p); B.d.copy(fw); B.t = 0;
      K.fire.fire(B.p.x, B.p.y, B.p.z, fw.x * 2, fw.y * 2, fw.z * 2, 0.09, 0.13, 1);                  // blaze
    }
    let bi = 0;
    for (const B of BL.list) {
      if (B.t < 1) {
        B.t += dt;
        B.o.copy(B.p);
        B.p.addScaledVector(B.d, (BOLT_V + F.speed) * dt);
        // What it meets first, along this frame's stretch: a tree, the water, the ground (from the map's own numbers:
        // the height of the ground, where the trees stand, where the rivers run; nothing is cast against a mesh).  (blaze)
        const tree = treeOnLine(K, B.o, B.p);
        const a1 = B.p.y - floorAt(K, B.p.x, B.p.z);
        if (a1 < 0 || tree) {
          const a0 = B.o.y - floorAt(K, B.o.x, B.o.z);
          const uG = a1 < 0 ? clamp(a0 / Math.max(1e-6, a0 - a1)) : 1;
          B.t = 9;
          if (tree && tree.u <= uG) { B.p.lerpVectors(B.o, B.p, tree.u); treeHit(K, tree.T, B.p, B.d, t); }
          else {
            B.p.lerpVectors(B.o, B.p, uG);
            const g = hAt(B.p.x, B.p.z), w = K.water ? K.water.at(B.p.x, B.p.z) : -Infinity;
            if (w > g) { B.p.y = w; splash(K, B.p); } else { B.p.y = g; groundHit(K, B.p, B.d); }
          }
        } else {
          for (const c of F.cards) if (c.st === 0 && segHit(c.p, B.o, B.p, 0.95)) { hit(S, F, c, B.d); B.t = 9; break; }
          if (B.t < 1 && crewOnLine(K.ghosts, B.o, B.p)) B.t = 9;      // ghosts: a shot stops short of the crew, unseen
        }
      }
      if (B.t < 1) m1.compose(B.p, q2.setFromUnitVectors(v4.set(0, 0, -1), B.d), SC);
      else m1.makeScale(0, 0, 0);
      BL.mesh.setMatrixAt(bi++, m1);
    }
    BL.mesh.instanceMatrix.needsUpdate = true;

    // ---- the cards: four to a flight, each flight circling where it hangs; a card hit tumbles down burning
    for (let i = 0; i < CARDS; i++) {
      const c = F.cards[i];
      S.G[i] = Math.max(0, S.G[i] - dt * 3);
      if (c.st === 0) {
        const th = c.w * t + (c.j * TAU) / PER + c.k;
        c.p.set(c.c.x + Math.cos(th) * 2.4, c.c.y + 0.35 * Math.sin(t * 0.9 + c.j * 1.7), c.c.z + Math.sin(th) * 2.4);
        c.q.setFromEuler(e1.set(0.15 * Math.sin(t * 0.8 + c.j), Math.PI / 2 - th + 0.35 * Math.sin(t * 0.6 + c.j * 2), 0));
        if (c.p.distanceToSquared(F.p) < 1.2) hit(S, F, c, fw);           // flown into: it goes down too, nothing flies through it
        S.put(i, c.p.x, c.p.y, c.p.z, c.q, 0.9);
      } else if (c.st === 1) {
        c.t += dt;
        c.v.y -= 9.8 * dt;
        c.v.multiplyScalar(Math.exp(-0.5 * dt));
        c.p.addScaledVector(c.v, dt);
        c.q.premultiply(q2.setFromAxisAngle(v4.copy(c.spin).normalize(), c.spin.length() * dt));
        c.em += dt * 46;
        // (it burns as it falls: flame off it, cooling as it trails up behind)                             (blaze)
        for (; c.em >= 1; c.em--) K.fire.fire(c.p.x + (Math.random() - 0.5) * 0.5, c.p.y, c.p.z + (Math.random() - 0.5) * 0.5, c.v.x * 0.15, 0.6, c.v.z * 0.15, 0.45 + 0.5 * Math.random(), 0.34 + 0.2 * Math.random(), 0.55 + 0.45 * Math.random());
        const gnd = hAt(c.p.x, c.p.z), wet = K.water.at(c.p.x, c.p.z) > gnd, floor = Math.max(gnd, K.water.at(c.p.x, c.p.z)) + 0.02;
        if (c.p.y <= floor) {
          c.p.y = floor; c.st = 2; c.t = 0; c.rest.setFromEuler(e1.set(-Math.PI / 2, rnd(i, 9) * TAU, 0));
          if (wet) splash(K, c.p);                                                                      // water: it goes out
          else {
            K.scorch.add(c.p.x, floor, c.p.z, normalAt(c.p.x, c.p.z, v4), 1.3);                         // blaze
            K.fire.burst(c.p.x, floor + 0.1, c.p.z, 14, 2.2, 1.4, 0.16);
          }
        }
        S.put(i, c.p.x, c.p.y, c.p.z, c.q, 0.9);
      } else if (c.st === 2) {
        // Down: it settles flat, lies a moment, and folds away to nothing.
        c.t += dt;
        c.q.slerp(c.rest, damp(14, dt));
        const s = 0.9 * (1 - smooth(0.5, 1.2, c.t));
        if (s <= 0.001) c.st = 3;
        S.put(i, c.p.x, c.p.y, c.p.z, c.q, s);
      } else S.put(i, 0, -50, 0, c.q, 0);
    }

    // ---- the rings: through one and it catches; one alight keeps burning
    //      Once all ten have been alight the loop goes on for ever: each one flown through flares up again, and the
    //      one three on from it burns down and goes dark, to be lit when the plane comes to it.
    let next = null, best = 1e9;
    for (let ri = 0; ri < RINGS; ri++) {
      const R = K.rings[ri];
      const l = v1.copy(F.p).applyMatrix4(R.inv);
      if (!race && Math.sign(l.z) !== Math.sign(R.z) && Math.abs(l.z) < 3 && l.x * l.x + l.y * l.y < RING_R * RING_R * 0.97) {
        const again = F.done.rings;
        if (!R.lit || again) { R.out = null; light(S, F, R, !again); }
        if (again) { const N = K.rings[(ri + 3) % RINGS]; if (N.lit && N.out == null) N.out = 0; }
      }
      R.z = l.z || 1e-6;
      if (R.lit) {
        R.t += dt;
        let ei = 2.4 * Math.exp(-1.5 * R.t) + 0.55 + 0.08 * Math.sin(t * 9 + R.a * 5), fo = 0.22 + 0.5 * Math.exp(-1.2 * R.t), lick = R.t < 1.4 ? 240 : 125;
        if (R.out != null) {                                             // (burning down)
          R.out += dt;
          const k = 1 - smooth(0, 2.4, R.out);
          ei = lerp(0.06, ei, k); fo = lerp(0.22, fo, k); lick *= k * k;
          if (R.out >= 2.4) { R.lit = false; R.out = null; R.ec.setHex(0xe3e9f6); }
        }
        R.ei = ei; R.fo = fo;
        R.em += dt * lick * (K.fire.n / 3000);                           // (fewer licks on a phone: its pool is smaller)
        for (; R.em >= 1; R.em--) emitOnRing(K, R, t, R.t < 1.6);
      } else if (!race) {                                                // (race: the dark ones are race.js's to light up)
        // (the one to fly to next: the nearest still dark, one abeam counted twice as far as one ahead and one behind
        // three times, so one just behind the plane does not call it round. The compass shows it.)
        v2.subVectors(R.c, F.p);
        const d = v2.length(), s = d * (2 - v2.dot(fw) / Math.max(d, 1e-3));
        if (s < best) { best = s; next = R; }
        R.ei = 0.06;
      }
    }
    if (next) next.ei = 0.16 + 0.14 * (0.5 + 0.5 * Math.sin(t * 4.2));   // the next one still dark breathes
    if (race) race.step(S, F, dt);                                       // race: the course, the passes, the others
    ringLook(K.rings);
    F.flash = Math.max(0, F.flash - dt * 2.2);
    S.spark.intensity = 60 * F.flash * F.flash;
    stepTrees(K, dt, t);                                                 // blaze

    // ---- the lens: one of the views (VIEWS), each a place round the plane; from one to the next every number of it
    //      is sprung across, so it swings round the plane and never cuts or passes through it. On the autopilot the
    //      menu's "Auto" is the lens's own cut of them (VIEW_CUT); in the hand it is the chase, which is the one
    //      the stick is flown from. (Out of the plane it is on the pilot: stepBail.)
    if (F.bail) stepBail(S, F, K, dt, t);                                // chute
    else {
    const V = F.V, c = V.c;
    let name = VIEWS[I.view] ? I.view : 'auto';
    if (race) name = 'chase';
    else if (F.arm) {
      if (name !== 'eject' && V.name !== 'eject') { v1.subVectors(S.camPos, F.p); const sd = v1.x * Math.cos(F.psi) - v1.z * Math.sin(F.psi); V.side = Math.abs(sd) > 0.5 ? Math.sign(sd) : F.ph > 0 ? -1 : 1; }
      name = 'eject';
    } else if (name === 'auto') {
      if (F.auto < 0.5) { name = 'chase'; V.cutT = Math.max(V.cutT, 2.5); }
      else {
        V.cutT -= dt;
        if (V.cutT <= 0) { V.cut = (V.cut + 1) % VIEW_CUT.length; V.cutT = VIEW_CUT[V.cut][1]; }
        name = VIEW_CUT[V.cut][0];
      }
    }
    V.name = name;
    // (Each number is led toward its new value, `g`, and sprung after that: so it sets off as gently as it arrives,
    // and a change of mind half way is taken up without a jolt. Quicker for the pull-up, which is short.)
    // The further round it has to go, the more time it takes over it: a long swing is slow, never a whip.)
    const T = VIEWS[name], narrow = smooth(1.3, 0.55, S.camera.aspect || 1.6), om = F.arm ? 5.5 : 3;
    let azTo = T.az;
    if (name === 'eject') azTo = 180 + V.side * (azTo - 180);            // (the side the lens is already on)
    else if (I.view === 'auto' || !VIEWS[I.view]) azTo += 5 * Math.sin(t * 0.21);   // (its own cut is never quite still)
    azTo = V.g.az + ((((azTo - V.g.az) % 360) + 540) % 360) - 180;       // (the short way round)
    const lead = damp(F.arm ? 5 : 1.7 / (1 + Math.abs(azTo - V.g.az) / 70), dt);
    for (const k of VK) {
      let to = T[k];
      if (k === 'az') to = azTo;
      else if (k === 'r') to *= 1 + (T.tall - 1) * narrow;
      if (F.snap) { c[k] = V.g[k] = to; V.v[k] = 0; }
      else {
        V.g[k] += (to - V.g[k]) * lead;
        V.v[k] += ((V.g[k] - c[k]) * om * om - V.v[k] * 2 * om) * dt; c[k] += V.v[k] * dt;
      }
    }
    const az = THREE.MathUtils.degToRad(c.az);
    q1.setFromEuler(e1.set(F.th * lerp(0.5, 1, c.rig), F.psi, F.ph * c.rig, 'YXZ'));
    v1.set(Math.sin(az) * c.r, 0, -Math.cos(az) * c.r).applyQuaternion(q1);
    v4.set(0, 1, 0).applyQuaternion(q1).lerp(UP, 1 - c.rig);
    v2.copy(F.p).add(v1).addScaledVector(v4, c.h);
    v3.copy(F.p).addScaledVector(fw, c.ahead);
    v3.y += c.up;
    if (race && race.lens) race.lens(S, F, v2, v3);                      // race: the whole line, from behind it, before Go
    // (Put there at once, it is put where it trails to at this speed: so it does not then drop back to it.)
    if (F.snap) { S.camPos.copy(v2).addScaledVector(fw, -F.speed / c.stiff); F.look.copy(v3).addScaledVector(fw, -F.speed / (c.stiff * 1.5)); F.snap = false; F.cwas.copy(S.camPos).addScaledVector(fw, -F.speed * dt); }
    else { S.camPos.lerp(v2, damp(c.stiff, dt)); F.look.lerp(v3, damp(c.stiff * 1.5, dt)); }
    S.camPos.y = Math.max(S.camPos.y, floorAt(K, S.camPos.x, S.camPos.z) + 0.6);
    if (dt > 1e-4) F.cv.subVectors(S.camPos, F.cwas).divideScalar(dt);   // (how fast the lens itself is going: the jump's takes it up)
    F.cwas.copy(S.camPos);
    S.camLook.copy(F.look);
    S.camRoll = deg(F.ph * c.roll);
    S.camDist = S.camFocus = S.camPos.distanceTo(F.p);
    const fov = c.fov + (boost ? 8 : 0);
    if (Math.abs(S.camera.fov - fov) > 0.01) { S.camera.fov = lerp(S.camera.fov, fov, damp(3, dt)); S.camera.updateProjectionMatrix(); }
    S.applyCam();                                   // (now, not next frame: the plane has already moved this one)
    }
    if (!race) stepGhosts(K.ghosts, S, F, dt);                           // ghosts (after the lens: their tags face it; race: stood down)
    else if (race.late) race.late(S, F, dt);                             // race: the others' names (after the lens)
    stepPortals(K.portals, S, F, dt);                                    // portals (after the crew: clear of the plane)
    if (H.party && H.party.on) H.party.step(S, F, K, dt);               // sky party (after both: its names give way to theirs)
    K.smoke.step(t);                                                     // smoke (after the crew have puffed theirs)
    K.water.step(dt, t, K.fire);                                         // water (its mist, before the pool moves on)
    K.fire.step(dt, t, S.camera, S.renderer); K.scorch.step(dt);         // blaze (after the crew's sparks)
    K.sky.position.copy(S.camPos);
    K.sky.material.uniforms.uTime.value = t;

    // ---- the light: a moon over the plane's shoulder, so it carries its own pool of light over the map (no shadows:
    //      Spatial draws none, scene.js enterSpatial)
    const L = LIGHT, lp = F.bail ? F.bail.X : F.p;                       // (out of the plane, the light goes with the pilot)
    L.from[0] = lp.x - 6; L.from[1] = lp.y + 22; L.from[2] = lp.z + 8;
    L.at[0] = lp.x; L.at[1] = lp.y - 2; L.at[2] = lp.z;
    S.light(L);

    // ---- the layer over the screen: where the guns point, and the compass along the top (north, the next ring, the
    //      portals, the nearest cards still up, whoever flies with you)
    v3.copy(F.p).addScaledVector(fw, 32);
    const a = S.project(v3.x, v3.y, v3.z, PA);
    H.ret(a.x, a.y, !a.behind, F.draft || 0);                           // (it tightens a little in someone's wake)
    H.compass(F, next);
  },

  exit(S) {
    const F = S.state, K = F.K;
    S.flying = false;
    if (K) S.world.remove(K.root);
    const sv = F.saved;
    if (sv) {
      // (Left for the flat page rather than for Spatial's seat, exitSpatial has already set the lens: leave it be.)
      if (S.spatial) S.camera.fov = sv.fov;
      S.camera.near = sv.near; S.camera.far = sv.far;
      S.camera.updateProjectionMatrix();
      if (S.sky) S.sky.visible = sv.sky;
      if (S.caption) S.caption.mesh.visible = sv.cap;
    }
    if (S.spatial) {
      const seat = SEATS[S.seatName] || SEATS.front;
      S.world.scale.setScalar(seat.scale);
      S.world.position.fromArray(seat.origin);
    } else { S.world.scale.setScalar(1); S.world.position.set(0, 0, 0); }
    S.scene.fog.color.setHex(0x030303);
    S.spark.intensity = 0; S.spark.distance = 7;
    S.camRoll = 0;
    if (F.hud) F.hud.ret(0, 0, false);
    hidePortals(K && K.portals);                                         // portals
    if (F.race) { const r = F.race; F.race = null; r.exit(S, F); }       // race: down mid-race, it is left
  },
};

/** Does the stretch a→b pass within `r` of `c`? */
function segHit(c, a, b, r) {
  v3.subVectors(b, a);
  const L = v3.lengthSq();
  const k = L > 0 ? clamp(v4.subVectors(c, a).dot(v3) / L) : 0;
  return v4.copy(a).addScaledVector(v3, k).distanceToSquared(c) < r * r;
}

/** A card hit: a flash, a burst of sparks, and it goes over and down. */
function hit(S, F, c, dir) {
  const K = F.K, i = F.cards.indexOf(c);
  c.st = 1; c.t = 0; c.em = 0;
  c.v.copy(dir).multiplyScalar(3).add(v4.set(0, 3, 0));
  c.spin.set(rnd(i, 1) - 0.5, rnd(i, 2) - 0.5, rnd(i, 3) - 0.5).normalize().multiplyScalar(4 + rnd(i, 4) * 3);
  S.G[i] = 3;
  // It bursts: embers every way, a white-hot flash at the heart of it, and a ring of light thrown off.        (blaze)
  K.fire.burst(c.p.x, c.p.y, c.p.z, 46, 7, 0.9, 0.3);
  for (let k = 0; k < 6; k++) K.fire.fire(c.p.x, c.p.y, c.p.z, (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2, 0.25, 0.7, 1);
  K.fire.shock(c.p.x, c.p.y, c.p.z, FLAME.hot, 2.4, 0.5, dir);
  F.down++;
  F.hud.score(F.lit, F.down);
  F.hud.sound('tap');
  if (F.down === CARDS && !F.done.cards) { F.done.cards = true; F.hud.say('Every card down', 2.6); F.hud.sound('win'); done(F); }
}

/** A ring flown through: it catches, all the way round, and the light of it washes over the plane. (`count`: false
 *  for a race's ring, race.js, which keeps its own count.) */
function light(S, F, R, count = true) {
  R.lit = true; R.t = 0; R.em = 0;
  // It catches: the ring itself glows like metal in a fire, a ring of light races out along it, embers fly.  (blaze)
  R.ec.setRGB(FLAME.hot[0], FLAME.hot[1] * 0.85, FLAME.hot[2] * 0.7);
  v4.set(0, 0, 1).transformDirection(R.g.matrixWorld);
  F.K.fire.shock(R.c.x, R.c.y, R.c.z, FLAME.tip, RING_R * 2.2, 0.75, v4);
  F.K.fire.burst(R.c.x, R.c.y, R.c.z, 30, 5, 1, 0.22);
  F.flash = 1;
  S.spark.position.copy(R.c);
  F.hud.sound('ring');
  if (!count) return;
  F.lit++;
  F.hud.score(F.lit, F.down);
  // (Said to whoever is flying it: on the autopilot the rings just catch, one after another.)
  const mine = F.auto < 0.5;
  if (F.lit === RINGS && !F.done.rings) { F.done.rings = true; if (mine) { F.hud.say('All ten rings alight', 2.8); F.hud.sound('win'); } done(F); }
  else if (F.lit < RINGS && mine) F.hud.say(`${F.lit} of ${RINGS}`, 1.1);
}

function done(F) {
  if (F.done.rings && F.done.cards && !F.done.both) { F.done.both = true; setTimeout(() => F.hud.say('Clear skies', 3.4), 2900); }
}

/**
 * One lick of a ring's fire, somewhere round it: mostly flame, which hugs the ring and rises off it, and now and then
 * a spark thrown clear. While it has just caught (`burst`) it burns high and throws more.
 */
function emitOnRing(K, R, t, burst) {
  const th = Math.random() * TAU, j = 0.08 * (Math.random() - 0.5);
  v1.set(Math.cos(th) * (RING_R + j), Math.sin(th) * (RING_R + j), (Math.random() - 0.5) * 0.14).applyMatrix4(R.g.matrixWorld);
  v2.set(Math.cos(th), Math.sin(th), 0).transformDirection(R.g.matrixWorld);
  const u = Math.random();
  if (u < (burst ? 0.22 : 0.06)) {
    const out = 1.6 + Math.random() * 2.4;
    K.fire.fire(v1.x, v1.y, v1.z, v2.x * out, v2.y * out + 1.4, v2.z * out, 0.7 + Math.random() * 0.6, 0.14, 0.9);
  } else {
    const out = 0.2 + Math.random() * 0.35, rise = (burst ? 1.4 : 0.8) + Math.random() * (burst ? 1.2 : 0.7);
    K.fire.fire(v1.x, v1.y, v1.z, v2.x * out, v2.y * out + rise, v2.z * out, (burst ? 0.5 : 0.4) + Math.random() * 0.4, (burst ? 0.62 : 0.42) + Math.random() * 0.22, burst ? 1 : 0.6 + 0.4 * Math.random());
  }
}

// ---------------------------------------------------------------- the compass                                (compass)
// A thin ribbon along the top of the screen that turns with the heading: the four points in mono letters (north the
// brightest), the four between them quieter, ticks every 15°, and a short bright line where the nose points. On a row
// under them, each at its bearing, what there is to fly to: the next ring still dark (a leaning oval, with how far it
// is), the portals (small slashes), the nearest cards still up (a small card; with how far, once every ring is lit),
// whoever flies with you (a point in their ink: hud.blips) and, in a race, the race's next ring instead of all of that
// (hud.goal, with its count under the ribbon: hud.race). The first of them (the ring, or the cards once every ring is
// lit) and the people wait at the nearer end when they are behind, with a chevron; a portal or cards behind just go.
// North is the way the plane faces as a flight sets out (−z). It is drawn into one small canvas each frame: nothing
// on the page moves, and nothing is made.

const C_HALF = Math.PI / 2;            // the ribbon shows 90° either way of the nose
const C_H = 40;                        // its height (CSS px)
const C_ROW = 29;                      // the row of things to fly to
const C_PTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const C_DIST = [];                     // "34 m", each one made the first time it is needed
const SILVER = '#e8edf8';
const CP = { x: 0, side: 0 };          // where a bearing falls on the ribbon (and at which end, if it is behind)
const HINTED = 'slashed.flown';        // the first-flight hint has been shown on this device

/** Where something at (x, z) falls on the ribbon: CP.x, and CP.side (−1, 1: waiting at that end; 0: in view). */
function onRibbon(c, F, x, z) {
  const rel = wrap(Math.atan2(x - F.p.x, F.p.z - z) + F.psi), mid = c.w / 2;
  CP.side = Math.abs(rel) > C_HALF ? Math.sign(rel) : 0;
  CP.x = mid + clamp(rel / C_HALF, -1, 1) * (mid - 13);
  return CP;
}

function drawCompass(c, F, next, hud) {
  const g = c.g, W = c.w, mid = W / 2, R = mid - 13, h = -F.psi;
  g.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
  g.clearRect(0, 0, W, C_H);
  g.fillStyle = SILVER; g.strokeStyle = SILVER; g.lineCap = 'round';
  // ---- the points, and the ticks between (fading toward the ends)
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (let pass = 0; pass < 3; pass++) {
    if (pass === 0) g.font = c.fBig; else if (pass === 1) g.font = c.fSmall;
    for (let k = 0; k < 24; k++) {
      const kind = k % 6 === 0 ? 0 : k % 3 === 0 ? 1 : 2;
      if (kind !== pass) continue;
      const rel = wrap(k * (Math.PI / 12) - h), u = Math.abs(rel) / C_HALF;
      if (u > 1) continue;
      const x = mid + (rel / C_HALF) * R, fade = 1 - smooth(0.5, 1, u);
      if (kind === 2) { g.globalAlpha = fade * 0.3; g.fillRect(x - 0.5, 15, 1, 3); continue; }
      g.globalAlpha = fade * (k === 0 ? 1 : kind === 0 ? 0.7 : 0.38);
      g.fillText(C_PTS[k / 3], x, 10);
      g.fillRect(x - 0.5, 14, 1, kind === 0 ? 6 : 4);
    }
  }
  g.globalAlpha = 0.95;
  g.fillRect(mid - 0.75, 12.5, 1.5, 9);                                // the nose
  // ---- what there is to fly to
  const K = F.K, goal = hud.goal && hud.goal.on ? hud.goal : null;
  let endL = 0, endR = 0, prim = null, primD = 0, primS = 0;
  if (!goal) {
    if (K.portals) for (const P of K.portals.list) {
      if (!P.dest) continue;
      const p = onRibbon(c, F, P.c.x, P.c.z);
      if (p.side) continue;                                            // (one behind is not worth a chevron)
      g.globalAlpha = 0.55; g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(p.x - 2.3, C_ROW + 4.6); g.lineTo(p.x + 2.3, C_ROW - 4.6); g.stroke();
    }
    let fl = null, fd = Infinity;
    for (const cd of F.cards) if (cd.st === 0) { const d = cd.c.distanceToSquared(F.p); if (d < fd) { fd = d; fl = cd.c; } }
    if (fl) {
      const p = onRibbon(c, F, fl.x, fl.z);
      if (!next) { prim = p.x; primD = Math.sqrt(fd); primS = p.side; }
      if (!p.side || !next) { g.globalAlpha = next ? 0.6 : 1; g.lineWidth = 1.2; g.strokeRect(p.x - 4, C_ROW - 2.75, 8, 5.5); }
    }
  }
  for (let k = 0; k < 2; k++) {
    const list = k ? goal && goal.blips : hud.blips;                    // (race: the racers are the goal's)
    if (list) for (const b of list) {
      if (!b || !b.on) continue;
      const p = onRibbon(c, F, b.x, b.z);
      g.globalAlpha = p.side ? 0.5 : 0.95; g.fillStyle = b.css || SILVER;   // (people waiting at an end show there: in ink)
      g.beginPath(); g.arc(p.side ? p.x + p.side * 4 : p.x, C_ROW, 2.6, 0, TAU); g.fill();
      if (p.side < 0) endL = Math.max(endL, 0.5); else if (p.side > 0) endR = Math.max(endR, 0.5);
    }
  }
  g.fillStyle = SILVER;
  const tgt = goal || (next ? next.c : null);
  if (tgt) {
    const p = onRibbon(c, F, tgt.x, tgt.z);
    g.clearRect(p.x - 7, C_ROW - 8, 14, 16);                           // (nothing else shows through it)
    g.globalAlpha = 1; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(p.x, C_ROW, 3.1, 5.4, 0.42, 0, TAU); g.stroke();
    prim = p.x; primS = p.side; primD = Math.hypot(tgt.x - F.p.x, tgt.y - F.p.y, tgt.z - F.p.z);
  }
  // ---- how far the first of them is, beside it (on the side with room)
  if (prim != null) {
    if (primS < 0) endL = 1; else if (primS > 0) endR = 1;
    const d = Math.round(primD), s = C_DIST[d] || (C_DIST[d] = `${d} m`), left = prim > W - 52;
    const x = prim + (left ? -9 : 9), tw = s.length * 6 + 10;           // (a mono face: under 6 px a letter, and a gap)
    g.clearRect(left ? x - tw + 2 : x - 2, C_ROW - 7, tw, 14);
    g.globalAlpha = 0.78; g.font = c.fDist; g.textBaseline = 'middle'; g.textAlign = left ? 'right' : 'left';
    g.fillText(s, x, C_ROW + 0.5);
  }
  // ---- the chevrons at the ends, for what is behind
  g.lineWidth = 1.3;
  if (endL) { g.globalAlpha = endL; g.beginPath(); g.moveTo(5.5, C_ROW - 3.5); g.lineTo(2, C_ROW); g.lineTo(5.5, C_ROW + 3.5); g.stroke(); }
  if (endR) { g.globalAlpha = endR; g.beginPath(); g.moveTo(W - 5.5, C_ROW - 3.5); g.lineTo(W - 2, C_ROW); g.lineTo(W - 5.5, C_ROW + 3.5); g.stroke(); }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------- the layer over the screen, and the hand on the stick

export class Flight {
  /**
   * `onLand`: what Land (or Esc) does. `onPortal(dest)`: where a portal flown through leads (called once its passage
   * has all but covered the screen; fly.js). `onBail()`: down into Story, once the pilot has drifted a while under the
   * canopy (fly.js; without it there is no bailing out). `sfx`: the page's sound, or null.
   */
  constructor({ onLand, onPortal = null, onBail = null, sfx = null }) {
    this.onLand = onLand; this.onPortal = onPortal; this.onBail = onBail; this.sfx = sfx;
    this.passing = null;                                 // portals: the way out being taken
    this.bailing = false;                                // chute: out of the plane
    // (`held`: a key down or a finger dragging; `live`: the stick moved by a hand this frame; `view`: the lens, VIEWS;
    // `home`: back in the seat, should Story not take them.)
    this.input = { x: 0, y: 0, fire: false, boost: false, burst: 0, bail: false, held: false, moved: false, live: false, home: false, view: 'auto' };
    this.view = 'auto';                                  // the menu's "View"
    this.on = false;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, on: false, grab: false };   // (`grab`: a click has taken the stick from the autopilot)
    this.steer = null;                                   // a finger steering: where it went down
    this.bandR = []; this.bandT = -1e9;                  // ghosts: the HUD's rects on the screen, and when they were measured
    const el = (this.el = document.createElement('div'));
    el.className = 'flight';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="fl-compass" aria-hidden="true"><canvas></canvas><div class="fl-cmp-sub"></div></div>
      <div class="fl-msg" aria-live="polite"></div>
      <div class="fl-ret"><i></i></div>
      <div class="fl-hold"><svg aria-hidden="true"><circle class="tr" cx="0" cy="0" r="20"/><circle class="pg" cx="0" cy="0" r="20"/></svg></div>
      <div class="fl-stick"><i></i></div>
      <div class="fl-hint"></div>
      <canvas class="fl-pass" aria-hidden="true"></canvas>`;
    document.body.appendChild(el);
    const $ = (s) => el.querySelector(s);
    this.$ = { msg: $('.fl-msg'), ret: $('.fl-ret'), hold: $('.fl-hold'), holdSvg: $('.fl-hold svg'), holdPg: $('.fl-hold .pg'), stick: $('.fl-stick'), knob: $('.fl-stick i'), hint: $('.fl-hint'), pass: $('.fl-pass'), compass: $('.fl-compass'), sub: $('.fl-cmp-sub') };
    // The compass (drawCompass): its canvas, sized to its place in the layer (sizeCompass), and its faces.     (compass)
    this.cmp = { cv: $('.fl-compass canvas'), g: null, w: 0, dpr: 0, fBig: '', fSmall: '', fDist: '' };
    window.addEventListener('resize', () => { if (this.on) this.sizeCompass(); });
    this.lit = 0; this.down = 0;                                         // (the count, for the menu)
    this.race = null;                                                    // race: the race being flown (race.js), if any

    // Nothing on the screen to press: a mouse steers by where it is (off the middle is the stick) once a click has
    // taken the plane from the autopilot, and fires while pressed; a finger steers by how far it has been dragged from
    // where it went down, a quick tap fires a short burst, and a second finger down while one steers fires for as
    // long as it is down. Arrows or WASD take it too. Left alone, the autopilot has it back (the shot's `idle`).
    el.addEventListener('pointerdown', (e) => {
      if (!this.on || this.passing || this.bailing) return;
      this.heard();
      // A name over one of the agents: that one talks (and nothing fires or steers).                    (ghosts)
      const q = this.tagAt(e.clientX, e.clientY);
      if (q) { e.preventDefault(); this.talk(q.agent, { x: q.x, y: q.y }); return; }
      if (e.pointerType === 'mouse') { if (e.button === 0) { this.input.fire = true; this.mouse.grab = true; } this.aim(e); return; }
      if (this.steer) {
        if (this.trig || e.pointerId === this.steer.id) return;
        this.trig = { id: e.pointerId, t: performance.now() };
        this.input.fire = true;
        return;
      }
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      this.steer = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), far: 0, dx: 0, dy: 0 };
      const s = this.$.stick;
      s.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.$.knob.style.transform = 'translate(0px, 0px)';
      s.classList.add('on');
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.on) return;
      if (e.pointerType === 'mouse') {
        this.aim(e);
        const over = !!this.tagAt(e.clientX, e.clientY);                // (ghosts: a name can be clicked)
        if (over !== this.overTag) { this.overTag = over; el.style.cursor = over ? 'pointer' : ''; }
        return;
      }
      const st = this.steer;
      if (!st || e.pointerId !== st.id) return;
      st.dx = e.clientX - st.x; st.dy = e.clientY - st.y;
      st.far = Math.max(st.far, Math.hypot(st.dx, st.dy));
      const R = 70, k = Math.min(1, R / Math.max(1, Math.hypot(st.dx, st.dy)));
      this.$.knob.style.transform = `translate(${st.dx * k}px, ${st.dy * k}px)`;
      this.mix();
    });
    const up = (e) => {
      if (e.pointerType === 'mouse') { if (e.button === 0) this.input.fire = false; return; }
      const tr = this.trig;
      if (tr && e.pointerId === tr.id) {
        this.trig = null; this.input.fire = false;
        if (e.type === 'pointerup' && performance.now() - tr.t < 260) this.input.burst = Math.max(this.input.burst, 4);
        return;
      }
      const st = this.steer;
      if (!st || e.pointerId !== st.id) return;
      if (e.type === 'pointerup' && st.far < 10 && performance.now() - st.t < 260) this.input.burst = Math.max(this.input.burst, 4);
      this.steer = null;
      this.$.stick.classList.remove('on');
      this.mix();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.mouse.on = false; this.input.fire = false; this.mix(); } });
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
    window.addEventListener('keydown', (e) => {
      if (!this.on || this.passing || this.bailing || e.metaKey || e.ctrlKey || e.altKey) return;
      // (Keys typed to an agent are the talk's own, Esc included: it closes the talk first.)              (ghosts)
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.code === 'Escape' && this.el.classList.contains('ag-talking')) return;
      if (e.code === 'Escape') { e.preventDefault(); this.onLand(); return; }
      if (e.code === 'Space') { e.preventDefault(); this.input.fire = true; this.heard(); return; }
      if (e.code === 'KeyB' && this.onBail) { e.preventDefault(); this.bail(); return; }                // chute
      if (e.code === 'KeyV' && !this.race) { e.preventDefault(); const i = VIEW_NAMES.findIndex((v) => v[0] === this.view); this.setView(VIEW_NAMES[(i + 1) % VIEW_NAMES.length][0], true); return; }
      if (e.key === 'Shift') { this.input.boost = true; return; }
      if (KEYS[e.code]) { e.preventDefault(); this.keys.add(KEYS[e.code]); this.heard(); this.mix(); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.input.fire = false;
      if (e.key === 'Shift') this.input.boost = false;
      if (KEYS[e.code]) { this.keys.delete(KEYS[e.code]); this.mix(); }
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.input.fire = false; this.input.boost = false; this.mix(); });
    for (const ev of ['agentchat:open', 'agentchat:close']) el.addEventListener(ev, () => { this.input.fire = false; this.mix(); });   // ghosts

    // The agents (agents.js, agentchat.js): who flies along, and talking to them. Fetched with the flight; without them
    // (or should they not load) nobody flies along and nothing else changes.                               (ghosts)
    // (Stood down, CREW: nobody flies along, and neither file is fetched.)
    this.agentsMod = !CREW ? Promise.resolve(null) : Promise.all([import('./agents.js'), import('./agentchat.js')])
      .then(([a, c]) => ({ ...a, ...c }))
      .catch((err) => { console.warn('[slashed] flying without agents:', err); return null; });

    // What the shot tells the layer.
    let sayT = 0;
    this.hud = {
      agents: [], agentsV: 0, tags: [], chat: null,                   // ghosts: who flies, where their names are, who talks
      party: null,                                                     // sky party: the party in the air, once there is one
      // The count (rings lit, cards down): the slash menu says it, under Land (menuModel).
      score: (r, c) => { this.lit = r; this.down = c; },
      // The compass along the top (drawCompass), each frame. What else it shows, others write here:  (compass)
      //   blips  [{ x, z, css, on }]   whoever flies with you, a point each in their ink (sky party, a race); kept and
      //                                written in place, read every frame
      //   goal   { on, x, y, z, blips }   a race's next ring: shown instead of the rings, the cards and the portals
      //                                (and its racers, `blips` as above: race.js)
      //   race(text)                   a line under the ribbon ("3/8"), or '' for none
      compass: (F, next) => {
        this.withId = F.lockH && F.lockH.agent ? F.lockH.agent.id : null;    // (ghosts: whom the plane flies with, for the menu)
        if (this.on && !this.passing && !this.bailing && this.cmp.g) drawCompass(this.cmp, F, next, this.hud);
      },
      blips: [], goal: null,
      race: (text) => {
        const s = this.$.sub, t = text || '';
        if (s.textContent !== t) s.textContent = t;
        s.classList.toggle('on', !!t);
      },
      say: (text, sec = 1.6) => {
        const m = this.$.msg;
        m.textContent = text;
        m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
        clearTimeout(sayT); sayT = setTimeout(() => m.classList.remove('on'), sec * 1000);
      },
      busy: () => this.$.msg.classList.contains('on'),            // (a line of its own is up: the crew keep quiet)
      // The autopilot has the plane (or a hand has taken it): the sight and the compass are the hand's, so they go
      // while it flies itself; a quiet line says how to take it, and, the first time it is taken, how to fly it.
      auto: (on) => {
        this.el.classList.toggle('auto', on);
        if (on) { this.mouse.grab = false; this.mix(); }
        const touch = this.el.classList.contains('touch');
        if (on) this.hint(touch ? 'Autopilot · drag to fly' : 'Autopilot · click or use the arrow keys to fly', 6500);
        else if (this.firstHand) { this.firstHand = false; this.hint(touch ? 'Drag to steer · Tap to fire' : 'Steer with the pointer · Click or Space to fire · Shift for speed', 5600); }
        else this.hint('');
      },
      // What stands along the top over the flight (the compass, and the page's slash in the corner) as rects on the
      // screen, [x0, y0, x1, y1] each (CSS px): the crew keep their planes out from behind them (ghosts.js). Measured
      // twice a second, not every frame.                                                                  (ghosts)
      band: () => {
        const now = performance.now();
        if (now - this.bandT < 500) return this.bandR;
        this.bandT = now;
        const out = this.bandR;
        out.length = 0;
        for (const q of BAND) this.bandOf(this.el.querySelector(q), out);
        for (const q of BAND_PAGE) this.bandOf(document.querySelector(q), out);
        return out;
      },
      ret: (x, y, on, d = 0) => {
        this.follow();                                                   // ghosts: the talk's panel by its agent
        this.$.ret.style.transform = `translate(${x}px, ${y}px)`; this.$.ret.classList.toggle('on', on && this.on);
        const dr = Math.round(d * 50) / 50;
        if (dr !== this.dr) { this.dr = dr; this.$.ret.style.setProperty('--dr', dr); }
      },
      // Holding one of the crew in the sight: a thin ring round them, filling (`p`), at `a` of its full strength.
      hold: (x, y, r, p, a) => {
        const el = this.$.hold;
        if (!(a > 0.002) || !this.on) { if (this.holdA !== 0) { this.holdA = 0; el.style.opacity = '0'; } return; }
        this.holdA = a;
        el.style.opacity = a.toFixed(3);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        const R = Math.round(r * 2) / 2, C = 2 * Math.PI * R;
        if (R !== this.holdR) {
          this.holdR = R;
          const s = this.$.holdSvg, D = 2 * R + 4;
          s.setAttribute('viewBox', `${-D / 2} ${-D / 2} ${D} ${D}`); s.style.setProperty('--d', `${D}px`);
          for (const c of s.querySelectorAll('circle')) c.setAttribute('r', R);
          this.$.holdPg.style.strokeDasharray = `${C}`;
        }
        this.$.holdPg.style.strokeDashoffset = `${(C * (1 - clamp(p))).toFixed(2)}`;
      },
      // Through a portal (portals.js): its passage over the screen, then wherever it leads.               (portals)
      portal: (dest) => this.pass(dest),
      passing: () => !!(this.passing || this.bailing),                // (chute: nor once the pilot is out)
      // Out of the plane (chute): the layer clears; refused (too low), the control is back; drifted, down into Story.
      bailed: (ok = true) => {
        if (!ok) { this.bailing = false; this.input.bail = false; this.mix(); return; }
        this.el.classList.add('bailing');
        this.closePanels();
        this.$.msg.classList.remove('on');
        if (this.sfx) { try { this.sfx.ui('open'); } catch (_) { /* a sound is never worth a frame */ } }
      },
      bailDone: () => { if (this.bailing && this.on && this.onBail) this.onBail(); },
      sound: (kind) => {
        const s = this.sfx;
        if (!s) return;
        try { if (kind === 'ring') s.cut(0.11); else s.ui(kind); } catch (_) { /* a sound is never worth a frame */ }
      },
    };
  }

  /** One of the HUD's pieces as a rect on the screen, added to `out` (not when it is not shown). */
  bandOf(el, out) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.height > 1) out.push([r.left, r.top, r.right, r.bottom]);
  }

  /** The mouse as the stick: how far off the middle of the screen it is, with a little dead ground in the middle. */
  aim(e) {
    const W = innerWidth, H = innerHeight, m = this.mouse;
    m.x = (e.clientX - W / 2) / (W / 2); m.y = -(e.clientY - H / 2) / (H / 2); m.on = true;
    this.input.moved = true;                                             // (a hand on the mouse: portals)
    if (m.grab) this.input.live = true;                                  // (and, once it has the stick, on the stick)
    this.mix();
  }

  mix() {
    const I = this.input, K = this.keys, dz = (v, d = 0.07) => Math.sign(v) * clamp((Math.abs(v) - d) / (1 - d));
    I.held = K.size > 0 || (!!this.steer && this.steer.far >= 8);        // (a key down or a finger dragging: a tap is not a hand on the stick)
    if (this.passing || this.bailing) { I.x = 0; I.y = 0; }            // (portals, chute: on its way out, no hands on it)
    else if (K.size) { I.x = (K.has('r') ? 1 : 0) - (K.has('l') ? 1 : 0); I.y = (K.has('u') ? 1 : 0) - (K.has('d') ? 1 : 0); }
    else if (this.steer) { I.x = clamp(this.steer.dx / 70, -1, 1); I.y = clamp(-this.steer.dy / 70, -1, 1); }
    // (While one of the agents' panels is open the pointer is the panel's: the plane holds its line.)     (ghosts)
    else if (this.mouse.on && this.mouse.grab && !this.el.classList.contains('ag-talking')) { I.x = dz(this.mouse.x * 1.25); I.y = dz(this.mouse.y * 1.4); }
    else { I.x = 0; I.y = 0; }
  }

  /** The compass's canvas at the size of its place in the layer (on show, and when the window changes). (compass) */
  sizeCompass() {
    const c = this.cmp, w = Math.round(this.$.compass.clientWidth), dpr = Math.min(3, window.devicePixelRatio || 1);
    if (!w || (w === c.w && dpr === c.dpr && c.g)) return;
    c.w = w; c.dpr = dpr;
    c.cv.width = Math.round(w * dpr); c.cv.height = Math.round(C_H * dpr);
    c.g = c.cv.getContext('2d');
    const face = getComputedStyle(this.$.compass).fontFamily || 'ui-monospace, monospace';
    c.fBig = `600 10px ${face}`; c.fSmall = `500 8.5px ${face}`; c.fDist = `500 9.5px ${face}`;
  }

  /** (A hand on a control. The hints are the autopilot's now: `hud.auto`.) */
  heard() {}

  /** The quiet line at the foot of the flight: `text` for `ms`, the last one faded out first; '' for none. */
  hint(text, ms = 5000) {
    const h = this.$.hint, was = h.classList.contains('on');
    clearTimeout(this.hintT); clearTimeout(this.hintS);
    h.classList.remove('on');
    if (!text) return;
    this.hintS = setTimeout(() => {
      h.textContent = text;
      h.classList.add('on');
      this.hintT = setTimeout(() => h.classList.remove('on'), ms);
    }, was ? 460 : 0);
  }

  /** The lens (VIEWS): the menu's "View", or V. `say`: its name over the flight a moment (the key gives no other sign). */
  setView(id, say = false) {
    if (!VIEW_NAMES.some((v) => v[0] === id)) return;
    this.view = this.input.view = id;
    if (say) this.hud.say(VIEW_NAMES.find((v) => v[0] === id)[1], 1.2);
  }

  show(year) {
    this.endPass();                                                      // portals
    const I = this.input;
    I.x = I.y = 0; I.fire = I.boost = false; I.burst = 0; I.held = I.moved = I.live = I.home = false; I.view = this.view;
    this.keys.clear(); this.steer = null; this.trig = null; this.mouse.on = this.mouse.grab = false;
    this.lit = this.down = 0;
    const touch = matchMedia('(pointer: coarse)').matches;
    this.el.classList.toggle('touch', touch);
    this.Y = year ? getYear(year) : null;                                // ghosts
    if (CREW) this.wireAgents();
    this.on = true;
    this.el.classList.add('on');
    this.el.setAttribute('aria-hidden', 'false');
    document.body.classList.add('flying');
    this.liftMenu(true);                                                 // menu
    this.sizeCompass();                                                  // compass
    this.hud.race('');
    // How to fly it is said the first time a hand takes the plane, on the first flight on this device only (`hud.auto`,
    // which the shot calls as the autopilot takes the plane: its own line goes up then).
    let first = true;
    try { first = !localStorage.getItem(HINTED); localStorage.setItem(HINTED, '1'); } catch (_) { /* private mode: every time */ }
    this.firstHand = first;
    this.hint('');
  }

  /**
   * Behind the dark at take-off, once the programs are compiled (fly.js): every picture and every mesh the flight can
   * show goes to the GPU now, the hidden ones too (the parachute, the pilot's legs, the rings of light, the portals'
   * names), in one frame drawn with all of it showing, so that nothing is made the first time it is drawn mid-flight.
   */
  warm(S) {
    this.stage = S;                                                      // race: the stage a race flies on
    // ?race=1: a race against bots, a moment after take-off (race.js `solo`; the way to try one alone).       (race)
    if (SOLO_RACE && !this.soloAsked) {
      this.soloAsked = true;
      setTimeout(() => { if (this.on && !this.race) import('./race.js').then((m) => m.solo(this, S)).catch((err) => console.warn('[slashed] no race:', err)); }, 1400);
    }
    const root = S.flightKit && S.flightKit.root, r = S.renderer;
    if (!root) return;
    const shown = [], culled = [];
    const pic = (v) => { if (v && v.isTexture && v.image && !v.isRenderTargetTexture) r.initTexture(v); };
    root.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        for (const k in m) pic(m[k]);
        if (m.uniforms) for (const k in m.uniforms) pic(m.uniforms[k] && m.uniforms[k].value);
      }
      if (!o.visible) { o.visible = true; shown.push(o); }
      if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
    });
    try { S.draw(); } finally {
      for (const o of shown) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
    }
  }

  hide() {
    this.endPass();                                                      // portals
    this.on = false;
    this.input.fire = false; this.input.x = this.input.y = 0;
    this.el.classList.remove('on');
    this.el.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('flying');
    this.liftMenu(false);                                                // menu
    this.$.ret.classList.remove('on'); this.$.stick.classList.remove('on');
    this.$.hold.style.opacity = '0'; this.holdA = 0;
    this.steer = null; this.trig = null;
    this.hint('');
    this.el.classList.remove('auto');
    this.unwireAgents();                                                 // ghosts
    if (this.hud.party) this.hud.party.close();                          // sky party: landing leaves it
  }

  // ---- a party in the air (skyparty.js, fetched the first time Party is pressed)                        (sky party)

  /** Party: open one in this sky; once open, Invite. `join`: get into somebody else's (a link with ?sky=). */
  async party(join = null) {
    if (!this.on || this.passing || this.bailing || this.partyBusy) return;
    const P = this.hud.party;
    if (P && P.on) { if (!join) P.invite(); return; }
    this.partyBusy = true;
    try {
      if (!P) { const { SkyParty } = await import('./skyparty.js'); this.hud.party = new SkyParty(this); }
      if (this.on) this.hud.party.open(join);                            // (the room opens as it flies: Invite once it is up)
    } catch (err) { console.warn('[slashed] no party in the air:', err); }
    this.partyBusy = false;
  }

  // ---- the page's one slash menu, in the air (main.js `menu.use`, while the flight is on)                (menu)

  /**
   * What the slash menu holds over the flight: "Travel to Story" (the pilot jumps, and glides down to the train), the
   * ways to look at the plane ("View", standing open), sound, and the way out of Spatial. Each fn runs once the menu
   * has closed. While it is open the stick is let go (the autopilot has the plane) and the guns are quiet.
   */
  menuModel() {
    const free = () => this.on && !this.passing && !this.bailing;
    const leave = { label: 'Leave Spatial', fn: () => { if (free()) this.onLand(); } };
    // In a race (race.js): leaving it, where everyone stands, and out of Spatial (which leaves it too).      (race)
    if (this.race) {
      const r = this.race.menu();
      r.links = [...this.soundLinks(), leave]; r.pause = (on) => this.pause(on);
      return r;
    }
    const actions = [];
    if (this.onBail) actions.push({ label: 'Travel to Story', hint: 'Jump and glide down' + (this.el.classList.contains('touch') ? '' : ' · B'), gold: true, fn: () => this.bail() });  // chute
    const M = this.M, Y = this.Y, m = { actions, links: [], pause: (on) => this.pause(on) };
    m.chips = { kicker: 'View', open: true, items: VIEW_NAMES.map(([id, label]) => ({ label, on: this.view === id, fn: () => this.setView(id) })) };
    if (CREW && M && Y) {                                                                                 // ghosts
      let all = [];
      try { all = M.agentsFor(Y); } catch (_) { /* no agents to show */ }
      const room = M.canAdd(Y);
      actions.push({ label: 'Add an agent', hint: room ? 'Any topic' : `${M.MAX_UP} flying`, fn: () => { if (free()) this.addAgent(); } });
      const items = [];
      for (const a of all) if (!a.hidden) {
        const lead = this.hud.chat === a.id || this.withId === a.id;
        items.push({ label: a.name, value: lead ? 'With you' : 'Talk', on: lead, fn: () => { if (free()) this.talk(a); } });
      }
      for (const a of all) if (a.hidden) {
        items.push({ label: a.name, value: 'Bring back', fn: () => { if (!M.restoreAgent(Y, a.id)) this.hud.say(`${M.MAX_UP} are flying. Put one away first`, 2.2); } });
      }
      if (items.length) m.list = { kicker: 'Your agents', items };
    }
    m.links = [...this.soundLinks(), leave];
    return m;
  }

  soundLinks() {
    const sfx = this.sfx;
    return sfx && typeof sfx.toggle === 'function' ? [{ label: sfx.on ? 'Sound off' : 'Sound on', fn: () => sfx.toggle() }] : [];
  }

  /**
   * The page's slash lives in #app, which steps aside (and stays under this layer) while the plane is up: it is lifted
   * out onto the page over the flight for as long as the flight is on (flight.css puts it over the layer), and put
   * back where it was after. (Should menu.js come to do this itself, these lines go.)
   */
  liftMenu(on) {
    const m = on ? document.querySelector('#app > .slash-menu') : this.menuEl;
    if (on && m) { this.menuEl = m; this.menuHome = m.parentNode; document.body.appendChild(m); }
    else if (!on && m && this.menuHome && m.parentNode === document.body) { this.menuHome.appendChild(m); this.menuEl = this.menuHome = null; }
  }

  /** The menu over the flight: hands off the stick and the guns while it is open. */
  pause(on) {
    this.paused = !!on;
    if (!on) return;
    const I = this.input;
    I.fire = false; I.burst = 0; I.boost = false;
    this.keys.clear(); this.steer = null; this.trig = null; this.mouse.on = this.mouse.grab = false;
    this.$.stick.classList.remove('on');
    this.mix();
  }

  // ---- bailing out                                                                                      (chute)

  /** Out: the guns and the stick go quiet, the plane pulls up, and the shot takes the pilot out of it. */
  bail() {
    if (!this.on || this.passing || this.bailing || !this.onBail || this.race) return;   // (race: leave it first)
    this.bailing = true;
    const I = this.input;
    I.fire = false; I.burst = 0; I.boost = false; I.bail = true;
    this.keys.clear(); this.steer = null; this.trig = null; this.$.stick.classList.remove('on');
    this.mix();
  }

  // ---- the portals (portals.js)                                                                       (portals)

  /** Flown through one: the stick goes quiet, the layer clears, and the portal's passage plays; then onPortal. */
  pass(dest) {
    if (!this.on || this.passing || !this.onPortal) return;
    this.passing = dest;
    const I = this.input;
    I.fire = false; I.burst = 0; I.boost = false;
    this.keys.clear(); this.steer = null; this.trig = null; this.$.stick.classList.remove('on');
    this.mix();
    this.closePanels();
    this.$.msg.classList.remove('on');
    this.el.classList.add('passing');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.passFx = passage(this.$.pass, dest.kind, { reduced, onCovered: () => { if (this.passing === dest) this.onPortal(dest); } });
  }

  /** Back to the stick: the page could not go there just then (the passage fades off the picture again). */
  resume() {
    if (!this.passing) return;
    this.passing = null;
    const fx = this.passFx;
    this.passFx = null;
    if (fx) fx.stop(true, () => { if (!this.passing) this.el.classList.remove('passing'); });
    else this.el.classList.remove('passing');
    this.mix();
  }

  endPass() {
    this.passing = null;
    if (this.passFx) { this.passFx.stop(); this.passFx = null; }
    this.el.classList.remove('passing');
    this.bailing = false; this.input.bail = false;                       // chute
    this.el.classList.remove('bailing');
  }

  // ---- the agents (ghosts.js flies them; agents.js says who they are; agentchat.js talks)                 (ghosts)

  /** Who flies: the year's agents that are up (six at most), kept current while the flight is on. */
  wireAgents() {
    const Y = this.Y, token = (this.agentToken = {});
    if (!Y) return;
    this.agentsMod.then((M) => {
      if (!M || !this.on || this.agentToken !== token) return;
      this.M = M;
      const put = (list) => { this.hud.agents = list.filter((a) => !a.hidden).slice(0, CREW_SIZE); this.hud.agentsV++; };
      try {
        put(M.agentsFor(Y));
        this.offAgents = M.onAgents((list, y) => { if (y && y.year === Y.year) put(list); });
        // (Their controls are the slash menu's now: menuModel. Put away is in each one's talk.)
      } catch (err) { console.warn('[slashed] the agents could not fly:', err); }
    });
  }

  unwireAgents() {
    this.agentToken = null;
    this.closePanels();
    this.hud.chat = null; this.hud.tags = [];
    if (this.offAgents) { this.offAgents(); this.offAgents = null; }
    this.overTag = false; this.el.style.cursor = '';
  }

  /** The agent's talk, or the add prompt, whichever is open: closed. */
  closePanels() {
    if (this.chatClose) { const c = this.chatClose; this.chatClose = null; c(); }
    if (this.addClose) { const c = this.addClose; this.addClose = null; c(); }
  }

  /** "Add an agent" (the slash menu): what it should know about; once it is up, its talk opens by it. */
  addAgent() {
    const M = this.M;
    if (!M || !this.on || !this.Y || !M.openAgentAdd || this.race) return;     // (race: the agents wait)
    if (this.chatClose) { const c = this.chatClose; this.chatClose = null; c(); }
    const close = M.openAgentAdd({ Y: this.Y, root: this.el, onAdded: (a) => { if (this.addClose === close) this.addClose = null; this.talk(a); } });
    this.addClose = close;
  }

  /** The name under a point on the screen (with a little room round it for a finger), or null. */
  tagAt(x, y) {
    for (const q of this.hud.tags || []) {
      const r = q.r;
      if (x >= r[0] - 10 && x <= r[2] + 10 && y >= r[1] - 10 && y <= r[3] + 10) return q;
    }
    return null;
  }

  /** Talk to `agent`, its panel by its name (`anchor`, or wherever its name is now); the plane flies with it meanwhile. */
  talk(agent, anchor = null) {
    const M = this.M;
    if (!M || !this.on || !agent || this.race) return;                   // (race: the agents wait)
    const q = (this.hud.tags || []).find((t) => t.agent.id === agent.id);
    this.hud.chat = agent.id;
    const close = M.openAgentChat(agent, {
      Y: this.Y, root: this.el, anchor: anchor || (q ? { x: q.x, y: q.y } : null),
      onClose: () => { if (this.hud.chat === agent.id) this.hud.chat = null; if (this.chatClose === close) this.chatClose = null; },
    });
    this.chatClose = close;
  }

  /** Each frame: the open talk's panel stays by its agent's name as the agent moves (it moves only when it must). */
  follow() {
    const c = this.chatClose, id = this.hud.chat;
    if (!c || !c.move || !id) return;
    const now = performance.now();
    if (now - (this.followT || 0) < 250) return;
    this.followT = now;
    const q = (this.hud.tags || []).find((t) => t.agent.id === id);
    if (q) c.move({ x: q.x, y: q.y });
  }
}
