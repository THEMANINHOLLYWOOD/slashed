// Wrapped — Spatial on a flat screen: a flight over the reel.
//
// The reel plays on as it is: its words, its sets, its clock, every chapter. The paper biplane from Story's world
// (plane.js, with the year's figure in the seat) flies a loop round each chapter's set, and the lens rides with it.
// Going into Spatial from the reel flies the lens out of the reel's own frame into the plane's, with nothing cut and
// nothing dark; leaving flies it back into the reel's frame while the plane goes on its way.
//
// The loop is measured off the set on stage (its framing, its cards, what else stands in it): low and slow across the
// front, where the reel's own lens is, wider and higher round the back. A chapter folds down into a point of gold and
// the next grows out of it (scene.js, `sprout`), and the plane follows the set to where it grows.
//
// A drag flies the plane (let go, and it finds its loop again); WASD do the same. A tap is the reel's own tap
// (story.tap), seen through the plane's lens: on what is on stage. The ways to look are the menu's "View": Auto (the
// lens's own cut), Chase, Cockpit, Wing, Reel (the reel's frame, with the plane flying through it) and 360 (round the
// set, by hand). "Rings" stands six slash rings on the loop to fly through: off unless asked for. V changes the view.
//
// Removable: delete this file and the lines marked "aloft" in fly.js, main.js, scene.js, story.js and flight.css.

import * as THREE from 'three';
import { TAU, clamp, lerp, damp, smooth, rnd, dotTexture, LIGHT_ONLY } from './kit.js';
import { PAPER as C } from './rails.js';
import { figure, posed } from './walker.js';
import { LEAN, SQ, HY, HZ, HIP, KNEE, ANK, SW, OUT, ELB, WIND, NP } from './cast.js';
import { paperKit, plane, bakePlane } from './plane.js';
import { AloftParty } from './aloftparty.js';   // aloft party
import { GOLD, hex } from './gold.js';

const PS = 0.42;                 // the plane, against the mountain flight's: a span of 0.71 (a card is 1.59 across)
const CLEAR = 1.05;              // how far outside the set the loop runs
const LAP = 15;                  // seconds round, about: slow across the front (0.75), quicker round the back (1.45)
const TURN = 1.25, CLIMB = 0.85; // the most the stick turns and climbs it, a second
const IDLE = 1.1, HAND_IN = 0.35, HAND_OUT = 2.2; // the autopilot: back after IDLE s without a hand, in that long
const ENTER = 1.6, LEAVE = 1.3, BLEND = 1.8;      // the lens out of the reel, back into it, from one view to the next
const VIEWS = ['auto', 'chase', 'cockpit', 'wing', 'reel', 'orbit'];
const NAMES = { auto: 'Auto', chase: 'Chase', cockpit: 'Cockpit', wing: 'Wing', reel: 'Reel', orbit: '360', wide: 'Wide', thru: 'Through' };
const PASS_EVERY = 13, PASS_FIRST = 5.5;           // the autopilot's fly-through: after this long round the loop (the first sooner)
// The cards' way of letting the plane through: a whirl of them round a clear eye (see `part`). `r`: the eye's radius
// (the plane's span is 0.71) on a pass and in a hand; `spin`: how fast the wall turns, radians a second; `tail`: how
// far behind the plane the eye stays open (the lens rides in it on a pass).
const WHIRL = { r: 0.95, rFree: 0.8, spin: 2.2, spinFree: 1.1, tail: 3.8, tailFree: 1.3, open: 7.5, close: 2.4 };
const TRAIL_STEP = 0.12, TRAIL_N = 52, WAY_MAX = 72, VK = 18;  // the marks the plane leaves behind it; the most points in the eye's way
const GOLDEN = 2.39996323;
// Over the globe (chapter of the places paid): the plane shrinks to the world's scale and flies the routes the card's
// lines draw, home and from place to place, the globe turning to each. `scale`: its size against its own; `alt`: how
// far over the line it rides; `most`: places on one tour; `wait`: seconds round the globe before it goes down to it.
const TOUR = { scale: 0.15, alt: 0.035, most: 4, wait: 3.5, again: 22 };
const GR = 2.05;                 // (the globe's radius, globe.js R)
// The lens's own cut: each chapter opens wide, to see the set grow; then round the plane, and back to the reel's frame.
const AUTO = ['wide', 'chase', 'wing', 'reel', 'chase', 'cockpit'];
const RINGS = 6, RING_R = 0.62;

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smoother = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const pose = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, roll: 0, band: 1 });
const copyPose = (o, a) => { o.pos.copy(a.pos); o.look.copy(a.look); o.fov = a.fov; o.roll = a.roll; o.band = a.band; return o; };

// The ray of sun down the eye of the whirl: light seen through haze, brightest where the eye looks through the most
// of it, rising toward the sun's end, with slow streaks turning in it.
const RAY_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const RAY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uPower;
uniform float uTime;
void main(){
  float thick = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
  float y = vUv.y;                                       // 0 where it comes in, 1 at the sun
  float along = smoothstep(0., .22, y) * (.3 + .7 * y) * smoothstep(1., .9, y);
  float a = vUv.x * 6.2831853;
  float streak = .7 + .3 * sin(a * 3. + uTime * .8 - y * 5.) * sin(a * 7. - uTime * .55 + y * 2.);
  gl_FragColor = vec4(max(uColor * thick * along * streak * uPower, 0.), 0.);
}`;

/**
 * Between two places for the lens, round the set rather than through it: the way from one to the other is turned
 * about `m` (heading, height and distance each eased), and what it looks at slides across.
 */
function arc(a, b, s, m, out) {
  if (s <= 0) return copyPose(out, a);
  if (s >= 1) return copyPose(out, b);
  const ax = a.pos.x - m.x, ay = a.pos.y - m.y, az = a.pos.z - m.z, bx = b.pos.x - m.x, by = b.pos.y - m.y, bz = b.pos.z - m.z;
  const ra = Math.max(1e-3, Math.hypot(ax, ay, az)), rb = Math.max(1e-3, Math.hypot(bx, by, bz));
  const ha = Math.atan2(ax, az), hb = Math.atan2(bx, bz);
  const ea = Math.asin(clamp(ay / ra, -1, 1)), eb = Math.asin(clamp(by / rb, -1, 1));
  // (Half a turn apart, either way round is as short: it keeps to the way it took, never flips across mid-glide.)
  let dh = wrap(hb - ha);
  if (Math.abs(dh) > 2.6 && out._dh && Math.sign(dh) !== out._dh) dh -= TAU * Math.sign(dh);
  out._dh = Math.sign(dh) || 1;
  const h = ha + dh * s, e = lerp(ea, eb, s), r = Math.exp(lerp(Math.log(ra), Math.log(rb), s));
  out.pos.set(m.x + Math.sin(h) * Math.cos(e) * r, m.y + Math.sin(e) * r, m.z + Math.cos(h) * Math.cos(e) * r);
  out.look.lerpVectors(a.look, b.look, s);
  out.fov = lerp(a.fov, b.fov, s); out.roll = lerp(a.roll, b.roll, s); out.band = lerp(a.band, b.band, s);
  return out;
}

/** A smooth way through points (Catmull-Rom), laid out as a fine line with its length so far at each point. */
function curve(pts, step = 0.06, pre = null) {
  // Centripetal Catmull-Rom (never a cusp or a loop where the points bunch or spread), sampled densely.
  // `pre`: where it came from, before the first point, so it leaves the first point the way it was already going.
  const P = [], n = pts.length, V = THREE.Vector3;
  const ghost = (a, b) => new V().subVectors(a, b).add(a);
  const tj = (a, b, t) => t + Math.max(1e-4, Math.sqrt(a.distanceTo(b)));
  const q1 = new V(), q2 = new V(), q3 = new V(), r1 = new V(), r2 = new V(), o = new V();
  const I = [];
  for (let i = 0; i < n - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1];
    I.push(P.length);
    const p0 = i > 0 ? pts[i - 1] : pre || ghost(p1, p2), p3 = i + 2 < n ? pts[i + 2] : ghost(p2, p1);
    const t0 = 0, t1 = tj(p0, p1, t0), t2 = tj(p1, p2, t1), t3 = tj(p2, p3, t2);
    const m = Math.max(2, Math.ceil(p1.distanceTo(p2) / step));
    for (let j = 0; j < m; j++) {
      const t = t1 + ((t2 - t1) * j) / m;
      q1.copy(p0).multiplyScalar((t1 - t) / (t1 - t0)).addScaledVector(p1, (t - t0) / (t1 - t0));
      q2.copy(p1).multiplyScalar((t2 - t) / (t2 - t1)).addScaledVector(p2, (t - t1) / (t2 - t1));
      q3.copy(p2).multiplyScalar((t3 - t) / (t3 - t2)).addScaledVector(p3, (t - t2) / (t3 - t2));
      r1.copy(q1).multiplyScalar((t2 - t) / (t2 - t0)).addScaledVector(q2, (t - t0) / (t2 - t0));
      r2.copy(q2).multiplyScalar((t3 - t) / (t3 - t1)).addScaledVector(q3, (t - t1) / (t3 - t1));
      o.copy(r1).multiplyScalar((t2 - t) / (t2 - t1)).addScaledVector(r2, (t - t1) / (t2 - t1));
      P.push(o.clone());
    }
  }
  I.push(P.length);
  P.push(pts[n - 1].clone());
  const L = new Float32Array(P.length);
  for (let i = 1; i < P.length; i++) L[i] = L[i - 1] + P[i].distanceTo(P[i - 1]);
  // (`at`: how far along the line each of the points it was drawn through is.)
  return { P, L, len: L[P.length - 1], at: I.map((j) => L[j]) };
}
function along(Cv, s, out) {
  const { P, L } = Cv, n = P.length;
  // (Past either end: on along the way it ran there, so what rides a little behind or ahead never stops dead.)
  if (s <= 0) return out.subVectors(P[1], P[0]).multiplyScalar(s / ((L[1] - L[0]) || 1)).add(P[0]);
  if (s >= L[n - 1]) return out.subVectors(P[n - 1], P[n - 2]).multiplyScalar((s - L[n - 1]) / ((L[n - 1] - L[n - 2]) || 1)).add(P[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; }
  return out.lerpVectors(P[lo], P[hi], (s - L[lo]) / ((L[hi] - L[lo]) || 1));
}
const w1 = new THREE.Vector3(), w2 = new THREE.Vector3(), w3 = new THREE.Vector3(), qs = new THREE.Quaternion(), mB = new THREE.Matrix4();
const w4 = new THREE.Vector3(), E = new THREE.Euler();   // (the globe tour)

export class Aloft {
  /**
   * `stage`, `story`: the page's. `type()`: who flies (the figure from Story). `sky(o)`: the dunes behind the stage
   * told where the lens is looking ({ lift, lean }; null: as the reel has them). `onLeave()`: leave Spatial (main.js).
   * `onStory()`: Travel to Story (fly.js: the mountain flight, and the jump).
   */
  constructor({ stage, story, sfx = null, type = () => '', sky = null, onLeave = () => {}, onStory = null }) {
    this.S = stage; this.story = story; this.sfx = sfx; this.type = type; this.sky = sky;
    this.onLeave = onLeave; this.onStory = onStory;
    this.live = false;           // in Spatial (from enter until leave)
    this.attached = false;       // the plane in the scene and the lens its (until it has flown off)
    this.w = 0; this.wDir = 0; this.leaving = null; this.goneT = 0;
    this.view = 'auto'; this.cur = 'chase'; this.autoI = 1; this.autoT = 0; this.autoHold = 8; this.autoCh = -1;
    this.blendK = 1; this.from = pose(); this.V = pose(); this.R = pose(); this.out = pose(); this.P = pose();
    this.O = { yaw: 0.5, pitch: 0.28, zoom: 1, drift: 0 };
    this.I = { x: 0, y: 0 }; this.keys = new Set(); this.drag = null; this.paused = false;
    this.room = { dx: 0, dy: 0, s: 1 };
    this.L = { c: new THREE.Vector3(), az: 0, r: 2, ylo: 0, yhi: 2, set: false };
    this.T = { c: new THREE.Vector3(), az: 0, r: 2, ylo: 0, yhi: 2 };
    this.measT = 0; this.floorY = -Infinity;
    this.F = { p: new THREE.Vector3(), fw: new THREE.Vector3(), psi: 0, th: 0, ph: 0, phV: 0, speed: 2, sx: 0, sy: 0, ax: 0, ay: 0, auto: 1, idle: 99, t: 0 };
    this.ringsOn = false; this.lit = 0; this.litT = 0;
    this.A = { mode: 'loop', t: 0, next: PASS_FIRST, C: null, s: 0, v: 0, ch: -1, roll: 0 };   // the autopilot's own flying: round the loop, or a pass through
    // The eye of the whirl: the way it follows (X: points, D and Ln: each stretch's heading and length), how open it is.
    this.bore = {
      amt: 0, R: WHIRL.rFree, spin: WHIRL.spinFree, lead: 1.4, tail: WHIRL.tailFree, sun: 0, dt: 0, time: 0, eA: 0, eW: 0,
      X: new Float32Array(WAY_MAX * 3), D: new Float32Array(WAY_MAX * 3), Ln: new Float32Array(WAY_MAX), n: 0,
      cx: 0, cy: 0, cz: 0, cr2: 0, sight: false, sa: new THREE.Vector3(), sd: new THREE.Vector3(), sl: 0,
    };
    this.vk = null; this.boreShot = null; this.parting = false; this.trail = [];
    this.upV = new THREE.Vector3(0, 1, 0); this.roomE = null; this.flE = -Infinity;
    this.pops = []; this.handV = false; this.cardy = false; this.sroll = 0;
    this.tipsT = -1; this.tipsDone = [false, false, false]; this.tipsXY = null;
    this.tagT = 0; this.tagText = '';
    this.box = new THREE.Box3();
    this.build();
    this.ui();
    this.bindInput();
  }

  // ---------------------------------------------------------------- made once

  build() {
    const S = this.S, K = this.K = { root: new THREE.Group(), owned: [] };
    K.root.name = 'aloft';
    paperKit(K, S);
    K.plane = plane(K);
    bakePlane(K);
    K.plane.g.scale.setScalar(PS);
    this.seat(this.type());
    // The rings (an option): upright ovals of silver, leaning like the slash, lit gold when flown through.
    const geo = new THREE.TorusGeometry(1, 0.045, 8, 56);
    K.rings = [];
    for (let i = 0; i < RINGS; i++) {
      const m = new THREE.MeshStandardMaterial({ color: 0xd3d8e0, metalness: 0.9, roughness: 0.28, emissive: hex(GOLD), emissiveIntensity: 0 });
      const mesh = new THREE.Mesh(geo, m);
      mesh.scale.set(RING_R * 0.78, RING_R, RING_R);
      mesh.visible = false;
      K.root.add(mesh);
      K.rings.push({ mesh, a: ((i + 0.5) / RINGS) * TAU, lit: false, glow: 0, side: 0 });
    }
    K.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    for (const R of K.rings) R.mesh.castShadow = false;
    // The ray of sun down the eye of the whirl, and the sun it comes from (off until a pass).
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true);
    cyl.translate(0, 0.5, 0);                                         // its foot at the origin, the sun's end up
    const ray = new THREE.Mesh(cyl, new THREE.ShaderMaterial({
      vertexShader: RAY_VERT, fragmentShader: RAY_FRAG,
      uniforms: { uColor: { value: new THREE.Color(1, 0.8, 0.5) }, uPower: { value: 0 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, ...LIGHT_ONLY,
    }));
    ray.frustumCulled = false; ray.renderOrder = 5; ray.visible = false;
    const dot = dotTexture(128);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xffffff, transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY }));
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xffffff, transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY }));
    glow.renderOrder = core.renderOrder = 6; glow.visible = core.visible = false;
    K.root.add(ray, glow, core);
    K.sun = { ray, glow, core };
  }

  /** The pilot: whoever the year says the business is, the same figure as in Story; only their top half shows. */
  seat(type) {
    const K = this.K;
    if (K.fig && K.figType === type) return;
    if (K.fig) {
      K.plane.mount.remove(K.fig.root);
      for (const g of K.fig.geos) g.dispose();
      for (const m of K.fig.mats) m.dispose();
    }
    K.fig = figure(C, type, K.owned);
    K.figType = type;
    K.plane.mount.add(K.fig.root);
    for (const L of K.fig.legs) L.hip.visible = false;
    this.pose = new Float32Array(NP);
  }

  ui() {
    this.tag = document.createElement('div');
    this.tag.className = 'aloft-tag';
    this.tag.setAttribute('aria-live', 'polite');
    this.stick = document.createElement('div');
    this.stick.className = 'aloft-stick';
    this.stick.innerHTML = '<i></i>';
    // The first few times: no words, a finger shows it. A ring, its dot dragged right then left (and the plane banks
    // with it), let go, then a tap on the set. Any real touch or key and it is gone.
    this.tips = document.createElement('div');
    this.tips.className = 'aloft-demo';
    this.tips.setAttribute('aria-hidden', 'true');
    this.tips.innerHTML = '<span class="ring"><i></i></span><span class="tip"></span><span class="rip"></span>';
    this.lock = document.createElement('div');
    this.lock.className = 'aloft-lock';
    document.body.append(this.tag, this.stick, this.tips, this.lock);
  }

  // ---------------------------------------------------------------- in and out

  get on() { return this.live; }

  /** Out of the reel's frame and into the plane's, with the reel playing on. Resolves once the lens is the plane's. */
  enter() {
    const S = this.S;
    if (this.live) return Promise.resolve();
    this.seat(this.type());
    this.live = true;
    this.wDir = 1;
    this.leaving = null;
    if (this.attached) return new Promise((r) => setTimeout(r, ENTER * 1000));   // (still flying off: it comes back round)
    this.attached = true;
    this.fov0 = S.camera.fov;
    S.scene.add(this.K.root);
    S.rig = this;
    S.grows = true;
    this.L.set = false;
    this.measure(S);
    // The plane comes from just behind the reel's own lens, under it and a little to one side, already flying, out
    // toward the front of its loop: it goes out ahead of the lens into the set, and the lens follows it.
    const F = this.F;
    const dir = v1.subVectors(S.camLook, S.camPos).normalize(), right = v2.crossVectors(dir, UP).normalize();
    F.p.copy(S.camPos).addScaledVector(dir, -0.25).addScaledVector(UP, -0.5).addScaledVector(right, 0.3);
    this.loopAt(0.45, v3);
    v4.subVectors(v3, F.p);
    F.psi = Math.atan2(-v4.x, -v4.z);
    F.th = clamp(Math.atan2(v4.y, Math.hypot(v4.x, v4.z)), -0.4, 0.4);
    F.ph = 0; F.phV = 0; F.speed = 4.2; F.auto = 1; F.idle = 99; F.sx = F.sy = F.ax = F.ay = 0; F.t = 0;
    this.place(0);
    this.w = 0;
    this.view = 'auto'; this.autoI = AUTO.indexOf('chase'); this.cur = 'chase'; this.autoT = 0; this.autoHold = 8.5;
    this.autoCh = this.story.i; this.blendK = 1;
    for (const R of this.K.rings) { R.lit = false; R.glow = 0; R.side = 0; }
    this.lit = 0;
    const A = this.A; A.mode = 'loop'; A.t = 0; A.next = PASS_FIRST; A.C = null; this.handV = false; this.trail.length = 0; this.outA = null;
    if (!this.party) this.party = new AloftParty(this);   // aloft party
    this.party.enter();
    // The first time out, the plane's programs are made off the frame and it is in the picture once they are (it
    // starts behind the lens anyway). Made as it was first drawn, they held the reel still as it came in.
    if (!this.made && S.ready) {
      this.made = true;
      const root = this.K.root;
      root.visible = false;
      S.ready(root).then(() => { root.visible = true; });
    }
    this.tipsT = -1; this.tipsDone = [false, false, false]; this.tipsXY = null; this.demoX = 0;
    try { const seen = Number(localStorage.getItem('slashed.flydemo') || 0); if (seen < 3) { this.tipsT = 0; localStorage.setItem('slashed.flydemo', String(seen + 1)); } } catch (_) { this.tipsT = 0; }
    return new Promise((r) => setTimeout(r, ENTER * 1000));
  }

  /** Back into the reel's frame (the plane flies on, out of it). Resolves once the lens is the reel's again. */
  leave() {
    if (!this.attached) { this.live = false; return Promise.resolve(); }
    this.live = false;
    this.letGo();
    this.wDir = -1;
    this.goneT = 0;
    this.say('', 0);
    if (this.party) this.party.hide();   // aloft party
    return new Promise((r) => { this.leaving = r; });
  }

  /** Gone at once (behind the page's own dark). */
  drop() {
    this.live = false;
    this.letGo();
    if (this.leaving) { const r = this.leaving; this.leaving = null; r(); }
    this.detach();
  }

  detach() {
    const S = this.S;
    if (!this.attached) return;
    this.attached = false;
    this.w = 0; this.wDir = 0;
    S.scene.remove(this.K.root);
    if (S.rig === this) S.rig = null;
    S.grows = false;
    S.roomT = null;
    if (S.camera.fov !== this.fov0) { S.camera.fov = this.fov0; S.camera.updateProjectionMatrix(); }
    if (this.sky) this.sky(null);
    this.tag.classList.remove('on');
    this.stick.classList.remove('on');
    this.tips.classList.remove('on'); this.lock.classList.remove('on');
    this.clearPops(); this.parting = false; this.A.mode = 'loop'; this.A.C = null; this.trail.length = 0; S.camUp = null;
    this.bore.amt = 0; this.bore.sun = 0; this.vk = null; this.flE = -Infinity; this.roomE = null;
    this.demoX = 0; this.tipsT = -1;
    if (this.party) this.party.hide();   // aloft party
  }

  // ---------------------------------------------------------------- each frame (scene.js calls it after the reel's lens)

  lens(S, dt) {
    if (!this.attached) return;
    dt = Math.min(dt, 1 / 24);
    this.dt = dt;
    // (A frame lent to a film, the share sheet's: the reel's own lens, as it was cut.)
    if (S.lent) { this.bore.dt = 0; S.camUp = null; if (S.camera.fov !== this.fov0) { S.camera.fov = this.fov0; S.camera.updateProjectionMatrix(); } return; }
    const R = this.R;
    R.pos.copy(S.camPos); R.look.copy(S.camLook); R.fov = this.fov0; R.roll = S.camRoll || 0; R.band = 0;

    if (this.wDir > 0) this.w = Math.min(1, this.w + dt / ENTER);
    else if (this.wDir < 0) {
      this.w = Math.max(0, this.w - dt / LEAVE);
      if (this.w <= 0 && this.leaving) {
        const r = this.leaving; this.leaving = null;
        S.grows = false; S.roomT = null;
        if (this.sky) this.sky(null);
        r();
      }
      if (this.w <= 0) {
        // Flown off: gone once it is out of the frame (or after a while, whatever it is doing).
        this.goneT += dt;
        const p = S.project(this.F.p.x, this.F.p.y, this.F.p.z, this.scr || (this.scr = {}));
        const off = p.behind || p.x < -80 || p.x > S.w_ + 80 || p.y < -80 || p.y > S.h_ + 80;
        if ((off && this.goneT > 0.4) || this.goneT > 2.2) { this.detach(); return; }
      }
    }
    const k = smoother(this.w);

    this.measT -= dt;
    if (this.measT <= 0) { this.measT = 0.25; this.measure(S); }
    const L = this.L, T = this.T, e = damp(1.1, dt);
    L.c.lerp(T.c, e); L.az += wrap(T.az - L.az) * e; L.r = lerp(L.r, T.r, e); L.ylo = lerp(L.ylo, T.ylo, e); L.yhi = lerp(L.yhi, T.yhi, e);
    const mid = this.mid || (this.mid = new THREE.Vector3());
    mid.set(L.c.x, (L.ylo + L.yhi) / 2, L.c.z);

    if (!(this.party && this.live && this.party.hold(dt))) this.fly(S, dt);   // (aloft party: in pieces, or gliding to someone)
    // (How it is really moving, whoever flies it: a pass takes off from this, so its speed and way carry straight on.)
    const pv = this.pPrev || (this.pPrev = this.F.p.clone()), vel = this.vel || (this.vel = new THREE.Vector3());
    vel.subVectors(this.F.p, pv).divideScalar(Math.max(dt, 1e-3)); pv.copy(this.F.p);
    this.place(dt);
    // (Where it has been, a mark every little way: the eye of the whirl stays open along it, and the lens rides in it.)
    const tr = this.trail, last = tr[tr.length - 1];
    if (!last || last.distanceToSquared(this.F.p) > TRAIL_STEP * TRAIL_STEP) {
      const m = tr.length >= TRAIL_N ? tr.shift() : new THREE.Vector3();
      tr.push(m.copy(this.F.p));
    }
    // (Which side of the set the plane is on, eased: over the middle of it, the views that ride out at its side swing
    // round, never jump across.)
    const sa = Math.atan2(this.F.p.x - L.c.x, this.F.p.z - L.c.z), near = Math.hypot(this.F.p.x - L.c.x, this.F.p.z - L.c.z);
    if (this.outA == null) this.outA = sa;
    else this.outA = wrap(this.outA + wrap(sa - this.outA) * damp(lerp(0.6, 3, smooth(0.3, 1.5, near)), dt));
    // (The floor the lens keeps over: eased to where the set's floor is, so a new set never lifts the lens with a jolt.)
    if (Number.isFinite(this.floorY)) this.flE = Number.isFinite(this.flE) ? lerp(this.flE, this.floorY, damp(2.2, dt)) : Math.min(this.floorY, this.V.pos.y - 0.3);
    else if (Number.isFinite(this.flE)) { this.flE -= dt * 3; if (this.flE < -40) this.flE = -Infinity; }
    if (this.ringsOn || this.K.rings[0].mesh.visible) this.ringStep(dt);
    if (this.party && this.live) this.party.step(S, dt);   // aloft party

    // ---- the lens: the view (eased from the last), and the reel's own frame eased into it
    // The lens's own cut, but never while a hand flies it (then it is behind the plane, steady) nor while it flies
    // through the set (then it rides in behind it); let go, and it goes wide, to see the whole of what is playing.
    const F = this.F, A = this.A;
    if (this.view === 'auto' && this.live) {
      if (A.mode === 'pass' && A.C) { if (this.cur !== 'thru') this.useView('thru'); this.handV = false; }
      else if (F.idle === 0) { if (!this.handV) { this.handV = true; if (this.cur !== 'chase') this.useView('chase'); } this.autoT = 0; }
      else if (this.handV) { if (F.idle > IDLE) { this.handV = false; this.autoI = 0; this.cut(S); } }
      else if (this.cur === 'thru') { this.autoI = 0; this.cut(S); }
      else this.autoStep(S, dt);
    } else if (this.cur === 'thru' && !(A.mode === 'pass' && A.C)) this.useView(this.view === 'auto' ? 'chase' : this.view);
    this.frameN = (this.frameN || 0) + 1;
    this.viewPose(S, this.cur, this.P);
    this.soft(this.cur, this.P, dt);
    // (The view it is leaving goes on moving as it would have, so the glide from it starts at its pace, not from rest.)
    if (this.blendK < 1 && this.prevLive) { this.posingPrev = true; this.viewPose(S, this.prev, this.from); this.soft(this.prev, this.from, dt); this.posingPrev = false; }
    if (this.blendK < 1) {
      this.blendK = Math.min(1, this.blendK + dt / BLEND);
      arc(this.from, this.P, smoother(this.blendK), mid, this.V);
    } else copyPose(this.V, this.P);
    const o = arc(R, this.V, k, mid, this.out);
    this.tourLens(S, dt, o, k);
    S.camPos.copy(o.pos); S.camLook.copy(o.look); S.camRoll = o.roll;
    // (Looking straight up or down a stack, which way is up for the picture is carried on from the frame before, so the
    // picture never spins round as the lens passes the upright.)
    const dir = v1.subVectors(o.look, o.pos), dl = dir.length();
    if (dl > 1e-5 && this.w > 0) {
      dir.divideScalar(dl);
      const h = smooth(0.7, 0.97, Math.abs(dir.y)), up = this.upV;
      up.addScaledVector(dir, -up.dot(dir));
      if (up.lengthSq() < 1e-6) up.copy(UP).addScaledVector(dir, -dir.y);
      up.normalize();
      v2.copy(UP).addScaledVector(dir, -dir.y);
      if (v2.lengthSq() < 1e-6) v2.copy(up); else v2.normalize();
      // (The picture turns back upright at a steady, eased pace, never all at once: up the shaft slowly, freely
      // once the look leans off it, and the last of the way blended out as it leaves the upright.)
      v3.crossVectors(up, v2);
      let ang = Math.atan2(v3.dot(dir), up.dot(v2));
      if (Math.abs(ang) > 2.8 && this.upW && Math.sign(ang) !== Math.sign(this.upW)) ang -= TAU * Math.sign(ang);
      // (…on its own clock: a look that swings off the upright fast still turns the picture upright at an even pace.)
      this.upH = h >= (this.upH || 0) ? h : Math.max(h, (this.upH || 0) - dt * 2.2);
      const lim = lerp(14, 2.6, this.upH);
      this.upW = lerp(this.upW || 0, clamp(ang * 5, -lim, lim), damp(8, dt));
      let st = this.upW * dt;
      if (st * ang <= 0) st = 0; else if (Math.abs(st) > Math.abs(ang)) st = ang;
      up.applyAxisAngle(dir, st); ang -= st;
      const hE = this.upH, upO = this.upO || (this.upO = new THREE.Vector3());
      upO.copy(up).applyAxisAngle(dir, ang * (1 - smooth(0, 1, hE)));
      if (hE <= 1e-3) { up.copy(v2); this.upW = 0; }
      S.camUp = hE > 1e-3 ? upO : null;
    } else { S.camUp = null; this.upW = 0; this.upH = 0; }
    this.tourUp(S);
    S.push *= 1 - k;
    const d = o.pos.distanceTo(o.look);
    S.camDist = lerp(S.camDist, d, k);
    S.camFocus = lerp(S.camFocus || S.camDist, d, k);
    this.deep = lerp(1, 4, k);
    if (Math.abs(S.camera.fov - o.fov) > 1e-3) { S.camera.fov = o.fov; S.camera.updateProjectionMatrix(); }
    // The set where the reel keeps it: in the room the words leave (the picture slid up into it, as the reel's own
    // framing is). The reel's frame is already there.
    const lee = S.lee;
    this.room.dy = lee && S.h_ ? (0.5 - (lee.top + lee.bottom) / 2) * S.h_ * k * o.band : 0;
    if (this.w > 0 && !this.story.diving) S.roomT = this.room;
    // The dunes behind: the horizon where the lens's tilt puts it, the light leaning the way it has turned.
    if (this.sky && this.w > 0) {
      const dR = v1.subVectors(R.look, R.pos), dC = v2.subVectors(o.look, o.pos);
      const tR = dR.y / Math.max(1e-3, Math.hypot(dR.x, dR.z)), tC = dC.y / Math.max(1e-3, Math.hypot(dC.x, dC.z));
      const half = Math.tan((o.fov * Math.PI) / 360);
      this.sky({ lift: clamp(-(tC - tR) * 0.5 / half, -0.5, 0.3), lean: clamp(wrap(Math.atan2(dC.x, dC.z) - Math.atan2(dR.x, dR.z)) / 1.4, -1, 1) * k });
    }
    this.boreStep(S, dt, o);
    this.popStep(S, dt);
    this.tipsStep(S, dt);
    this.tagStep(S, dt);
  }

  /** The set on stage now: where it stands, which side the reel's lens sees it from, how far it reaches, how high. */
  measure(S) {
    const c = S.cam;
    if (!c) return;
    const f = S.framing(c.dur > 0 ? c.t / c.dur : 1), T = this.T;
    T.c.set(f.at[0], f.at[1], f.at[2]);
    T.az = Math.atan2(S.camPos.x - f.at[0], S.camPos.z - f.at[2]);
    let reach = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < S.used; i++) {
      const s = S.S[i];
      if (!(s > 0.05)) continue;
      const P = S.P[i];
      reach = Math.max(reach, Math.hypot(P.x - T.c.x, P.z - T.c.z) + 0.8 * s);
      lo = Math.min(lo, P.y - 0.6 * s); hi = Math.max(hi, P.y + 0.6 * s);
    }
    // …and whatever else solid the shot stands in it (a globe, a tower, the hero): not its glows, haloes and light.
    const B = this.box.makeEmpty(), part = this.partBox || (this.partBox = new THREE.Box3());   // (not `this.part`: that is the method the cards part by)
    const solid = (o) => {
      if (!o.visible || o.userData.backdrop) return;
      if (o.isMesh && o.geometry) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        const glow = !m || m.visible === false || (m.blending !== THREE.NormalBlending && m.blending !== THREE.NoBlending) || (m.transparent && (m.opacity < 0.08 || m.depthWrite === false));
        if (!glow) {
          if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); part.copy(o.boundingBox); }
          else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); part.copy(o.geometry.boundingBox); }
          B.union(part.applyMatrix4(o.matrixWorld));
        }
      }
      for (const c of o.children) solid(c);
    };
    for (const ch of S.world.children) {
      if (ch === S.cards || ch === S.floor || ch === S.beam || ch === S.dust || ch.isLight || ch === S.key.target) continue;
      solid(ch);
    }
    if (!B.isEmpty() && Number.isFinite(B.min.x)) {
      const rx = Math.max(Math.abs(B.min.x - T.c.x), Math.abs(B.max.x - T.c.x)), rz = Math.max(Math.abs(B.min.z - T.c.z), Math.abs(B.max.z - T.c.z));
      reach = Math.max(reach, Math.hypot(rx, rz) * 0.85);
      lo = Math.min(lo, B.min.y); hi = Math.max(hi, B.max.y);
    }
    let nc = 0;
    for (let i = 0; i < S.used && nc < 8; i++) if (S.S[i] > 0.05) nc++;
    this.cardy = nc >= 8;              // a set of cards: the plane may fly through it, and they part
    const b0 = f.box[0], b1 = f.box[1];
    if (!Number.isFinite(lo)) { lo = f.at[1] - b1 * 0.45; hi = f.at[1] + b1 * 0.45; }
    this.floorY = S.floor.visible ? S.floor.position.y : -Infinity;
    T.r = clamp(Math.max(reach, 0.3 * b0), 0.3 * b0, 0.75 * Math.max(b0, b1));
    T.ylo = clamp(lo, Math.max(this.floorY + 0.2, f.at[1] - b1 * 0.7), f.at[1]);
    T.yhi = clamp(hi, T.ylo + 0.6, f.at[1] + b1 * 0.7);
    if (!this.L.set) { const L = this.L; L.c.copy(T.c); L.az = T.az; L.r = T.r; L.ylo = T.ylo; L.yhi = T.yhi; L.set = true; }
  }

  /** The point on the loop at `a` (radians round from the front, where the reel's lens is), into `out`. */
  loopAt(a, out) {
    const L = this.L, b = (1 - Math.cos(a)) / 2, s = b * b * (3 - 2 * b), ln = this.lane || 0;   // (lane: aloft party)
    const r = L.r + CLEAR + (0.25 * L.r + 0.6) * s + ln * 0.34;
    const yF = lerp(L.ylo, L.yhi, 0.38) + ln * 0.16, yB = L.yhi + 0.5 + 0.15 * L.r + ln * 0.16;
    const h = L.az + a;
    return out.set(L.c.x + Math.sin(h) * r, lerp(yF, yB, s), L.c.z + Math.cos(h) * r);
  }

  /** The plane: on its loop by itself, in a hand while there is one, away out of the frame once Spatial is left. */
  fly(S, dt) {
    const F = this.F, L = this.L, I = this.I;
    F.t += dt;
    const demo = this.live && !this.paused && this.demoX ? this.demoX : 0;   // (the first-time walkthrough's finger)
    const ix = clamp(I.x + demo + (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0), -1, 1);
    const iy = clamp(I.y + (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0), -1, 1);
    const hand = this.live && !this.paused && ((this.drag && this.drag.moved && !this.drag.orbit) || this.keys.size > 0);
    // (The walkthrough's finger flies it like a hand, but the lens keeps its own view: it shows the plane banking.)
    const lead = hand || demo !== 0;
    F.idle = hand ? 0 : F.idle + dt;
    const off = !this.live;
    F.auto = clamp(F.auto + (off || (F.idle > IDLE && !demo) ? dt / HAND_OUT : -dt / HAND_IN));
    // (The stick is gentle near its middle and full at its edge, and eased: the plane answers a finger, never twitches.)
    const cx = Math.sign(ix) * Math.pow(Math.abs(ix), 1.5), cy = Math.sign(iy) * Math.pow(Math.abs(iy), 1.5);
    F.sx = lerp(F.sx, lead ? cx : 0, damp(5, dt)); F.sy = lerp(F.sy, lead ? cy : 0, damp(5, dt));
    if (this.tourStep(S, dt, lead, off)) return;
    if (this.passStep(S, dt, lead, off)) return;
    let tx = F.sx, ty = F.sy;

    // ---- where it is making for: a point a little ahead of it on the loop (or, leaving, out away from the set and up)
    const rr = L.r + CLEAR;
    const a = wrap(Math.atan2(F.p.x - L.c.x, F.p.z - L.c.z) - L.az);
    const T = v3;
    if (off) {
      const ox = F.p.x - L.c.x, oz = F.p.z - L.c.z, on = Math.max(1e-3, Math.hypot(ox, oz));
      T.set(F.p.x + (ox / on) * 8, L.yhi + 3 + rr, F.p.z + (oz / on) * 8);
    } else this.loopAt(a + clamp(1.6 / rr, 0.2, 0.6), T);
    const dx = T.x - F.p.x, dy = T.y - F.p.y, dz = T.z - F.p.z, dh = Math.max(0.5, Math.hypot(dx, dz));
    const psiDes = Math.atan2(-dx, -dz), thDes = clamp(Math.atan2(dy, dh), -0.5, 0.5);
    F.ax = lerp(F.ax, clamp(-wrap(psiDes - F.psi) * 2.6 / TURN, -1, 1), damp(4, dt));
    F.ay = lerp(F.ay, clamp((thDes - F.th) * 2.6 / CLIMB, -1, 1), damp(4, dt));
    const w = smoother(F.auto);
    tx = lerp(tx, F.ax, w); ty = lerp(ty, F.ay, w);

    // ---- in a hand: never far from the set, never into it, never into the floor or out of the sky
    const hd = Math.hypot(F.p.x - L.c.x, F.p.z - L.c.z);
    if (!off) {
      // (Out past the set there is only the dark: a hand is turned back while the set still fills the picture.)
      const bound = 1.7 * rr;
      if (hd > bound) {
        const back = Math.atan2(F.p.x - L.c.x, F.p.z - L.c.z);   // (facing the middle: fw = -(out))
        tx = lerp(tx, clamp(-wrap(back - F.psi) * 1.8, -1, 1), smooth(bound, bound * 1.3, hd));
      }
      const inR = L.r + 0.3, top = L.yhi + 0.35;
      if (!this.cardy && hd < inR + 0.9 && F.p.y < top) ty = Math.max(ty, smooth(inR + 0.9, inR, hd) * 0.95);
      const ce = L.yhi + 3.5;
      if (F.p.y > ce - 1) ty = Math.min(ty, -smooth(ce - 1, ce, F.p.y) * 0.95);
    }
    // (Never under the set's ground: where the reel has no floor, the foot of the set is the ground.)
    const fl = Math.max(this.floorY, L.ylo - 0.35) + 0.3;
    if (F.p.y < fl + 0.8) ty = Math.max(ty, smooth(fl + 0.8, fl, F.p.y));
    // ---- and round any card in its way, hand or no hand: a set's cards can reach out past the loop (the Volume
    // streams fall across the back of it). It looks a second and a bit ahead, and turns or climbs off the nearest.
    if (!off && !this.cardy) {
      const fw0 = v4.set(-Math.sin(F.psi) * Math.cos(F.th), Math.sin(F.th), -Math.cos(F.psi) * Math.cos(F.th));
      const ahead = Math.min(2.6, F.speed * 1.2 + 0.4);
      let best = null, bd = Infinity, bt = 0;
      for (let i = 0; i < S.used; i++) {
        const s = S.S[i];
        if (!(s > 0.05)) continue;
        const P = S.P[i], c = 0.95 * s + 0.45;
        const px = P.x - F.p.x, py = P.y - F.p.y, pz = P.z - F.p.z;
        const t = clamp(px * fw0.x + py * fw0.y + pz * fw0.z, 0, ahead);
        const qx = px - fw0.x * t, qy = py - fw0.y * t, qz = pz - fw0.z * t, d = Math.hypot(qx, qy, qz) - c;
        if (d < bd) { bd = d; best = P; bt = t; }
      }
      if (best && bd < 0.7) {
        const u = smooth(0.7, -0.1, bd);
        // Away from it, across the way it is going: to the side it is already off, and over it when dead ahead.
        const ax = F.p.x + fw0.x * bt - best.x, ay = F.p.y + fw0.y * bt - best.y, az = F.p.z + fw0.z * bt - best.z;
        const rx = -fw0.z, rz = fw0.x, rn = Math.max(1e-3, Math.hypot(rx, rz));
        const side = (ax * rx + az * rz) / rn, up = ay + 0.25;
        // (Which side, it keeps while the same card is in its way: dead ahead, it never flips from one to the other.)
        const av = this.avoid || (this.avoid = { card: null, side: 1 });
        if (av.card !== best || Math.abs(side) > 0.35) { av.card = best; av.side = Math.sign(side || av.side); }
        tx = clamp(tx + av.side * u * 1.4 * Math.min(1, Math.abs(side) * 2 + 0.3), -1, 1);
        ty = clamp(ty + Math.sign(up) * u * 1.6, -1, 1);
      }
    }

    F.psi = wrap(F.psi - tx * TURN * dt);
    F.th += ty * CLIMB * dt;
    if (Math.abs(F.th) > 0.6) F.th -= Math.sign(F.th) * Math.min(Math.abs(F.th) - 0.6, 0.9 * dt);   // (out of a climb through a stack: eased back)
    if (Math.abs(ty) < 0.05) F.th += -F.th * damp(0.9, dt) * (1 - w);
    F.phV += ((-tx * 0.75 - F.ph) * 30 - F.phV * 11) * dt;          // (critically damped: banks, and never wobbles)
    F.ph += F.phV * dt;
    this.stX = tx; this.stY = ty;

    // ---- its pace: the lap's, slower across the front (slower still while something is kept), and in from afar quicker
    const b = (1 - Math.cos(a)) / 2, s = b * b * (3 - 2 * b);
    const pace = lerp(this.story.pin ? 0.6 : 0.75, 1.45, s);
    let want = (TAU / LAP) * pace * (rr + (0.25 * L.r + 0.6) * s) - Math.sin(F.th) * 0.5;
    want += clamp((hd - rr * 1.15) * 0.5, 0, 3.5);
    if (off) want = Math.max(want, 4.5);
    F.speed = lerp(F.speed, want, damp(1.3, dt));
    if (this.sfx && this.sfx.fly) try { this.sfx.fly(this.live ? F.speed / 12 : 0); } catch (_) { /* quiet */ }
    const fw = F.fw.set(-Math.sin(F.psi) * Math.cos(F.th), Math.sin(F.th), -Math.cos(F.psi) * Math.cos(F.th));
    F.p.addScaledVector(fw, F.speed * dt);
    // (And if a hand has put it against the set anyway, it is held outside: it slides round, never through. So with a
    // card that has come at it.)
    if (!off && !this.cardy) {
      // (Softly: eased out, never snapped, so a lens behind it never jolts.)
      const inR = L.r + 0.2, h2 = Math.hypot(F.p.x - L.c.x, F.p.z - L.c.z), e = damp(10, dt);
      if (h2 < inR && F.p.y < L.yhi + 0.25 && h2 > 1e-3) { const k = 1 + (inR / h2 - 1) * e; F.p.x = L.c.x + (F.p.x - L.c.x) * k; F.p.z = L.c.z + (F.p.z - L.c.z) * k; }
      for (let i = 0; i < S.used; i++) {
        const s = S.S[i];
        if (!(s > 0.05)) continue;
        const P = S.P[i], c = 0.95 * s + 0.4, d = F.p.distanceTo(P);
        if (d < c && d > 1e-3) F.p.sub(P).multiplyScalar(1 + (c / d - 1) * e).add(P);
      }
    }
    F.p.y = Math.max(F.p.y, fl);
    // (…and however a hand holds it, never out past where the set is still in the picture.)
    if (!off) {
      const far = 2.3 * rr, hx = F.p.x - L.c.x, hz = F.p.z - L.c.z, h3 = Math.hypot(hx, hz);
      if (h3 > far) { const k = 1 - (1 - far / h3) * damp(3, dt); F.p.x = L.c.x + hx * k; F.p.z = L.c.z + hz * k; }
    }
  }

  /** The plane and its pilot where the flight has them. */
  place(dt) {
    const F = this.F, PL = this.K.plane, tx = this.stX || 0, ty = this.stY || 0;
    PL.g.position.copy(F.p);
    // (Out of Spatial it is small and on its way, so it never takes the reel's eye: a third its size by the time the
    // lens is the reel's own again.)
    PL.g.scale.setScalar(PS * (this.live ? 1 : 0.32 + 0.68 * smoother(this.w)) * (this.party ? this.party.big : 1)   // (aloft party: the one plane, bigger)
      * lerp(1, TOUR.scale, smoother(this.tourK || 0)));                    // (over the globe: the world's scale)
    PL.g.rotation.set(F.th, F.psi, F.ph, 'YXZ');
    PL.g.updateMatrixWorld(true);
    PL.prop.rotation.z += dt * (38 + F.speed * 6);
    PL.disc.material.opacity = 0.03;
    PL.elevator.rotation.x = lerp(PL.elevator.rotation.x, -ty * 0.45, damp(10, dt));
    PL.rudder.rotation.y = lerp(PL.rudder.rotation.y, -tx * 0.4, damp(10, dt));
    const P = this.pose, t = F.t;
    if (!P || !this.K.fig) return;
    P.fill(0);
    P[SQ] = 1 + 0.01 * Math.sin(t * 2.4);
    P[HIP] = P[HIP + 1] = 1.42; P[KNEE] = P[KNEE + 1] = 1.5; P[ANK] = P[ANK + 1] = 0.15;
    P[SW] = P[SW + 1] = 0.75; P[ELB] = P[ELB + 1] = 0.9; P[OUT] = -0.12; P[OUT + 1] = 0.12;
    P[LEAN] = -0.06 - ty * 0.05;
    P[HY] = -tx * 0.38 + this.lookToSet() * 0.5; P[HZ] = ty * 0.16;     // into the turn, and across at the set
    P[WIND] = 1;
    posed(this.K.fig, P, t);
  }

  /** How far round the pilot would turn their head to see the set (−1 … 1, radians-ish, left positive). */
  lookToSet() {
    const F = this.F, L = this.L;
    const to = Math.atan2(-(L.c.x - F.p.x), -(L.c.z - F.p.z));
    return clamp(wrap(to - F.psi), -1.1, 1.1);
  }

  // ---------------------------------------------------------------- the plane as a ghost

  /** Made of light more than card: see-through, its folds drawn bright, so the set shows through it. */
  ghost(root) {
    const keep = this.ghostMats || (this.ghostMats = []);
    root.traverse((o) => {
      if (o.isMesh) {
        const one = (m) => {
          if (!m || m.userData.ghost) return m;
          const g = m.clone();
          g.userData.ghost = true;
          g.transparent = true;
          g.opacity = m.transparent ? m.opacity * 0.5 : 0.3;
          g.depthWrite = false;
          if (g.emissive) { g.emissive.setRGB(0.55, 0.66, 0.85); g.emissiveIntensity = 0.32; }
          keep.push(g);
          return g;
        };
        o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
        o.renderOrder = 3;
        o.castShadow = false;
      } else if (o.isLineSegments || o.isLine) {
        const g = o.material.clone();
        g.userData.ghost = true;
        g.color && g.color.setRGB(0.9, 0.94, 1);
        g.transparent = true; g.opacity = 0.85; g.depthWrite = false;
        keep.push(g);
        o.material = g;
        o.renderOrder = 4;
      }
    });
  }

  // ---------------------------------------------------------------- the autopilot's fly-through

  /**
   * Each turn round the loop or so, the autopilot flies through the set: up through a stack from its foot, along a
   * row through every card. The way is laid out smooth (from where the plane is and the way it is going, back out
   * onto the loop the way it goes round), and flown exactly; a hand takes it back at any moment.
   * Returns true while it is flying a pass (the plane is placed: nothing else moves it this frame).
   */
  // ---------------------------------------------------------------- over the globe: the tour of the places

  /** The globe on stage now (globe.js), with its routes drawn: its kit, or null. */
  globeOn(S) {
    const K = S.globeKit, st = S.state;
    return K && K.rig.visible && st && st.K === K && st.hqDir && K.list.length ? K : null;
  }

  /** Where leg `g` is at `t` (0…1), in the globe's own frame (it turns under the lens). */
  tourAt(g, t, out) {
    const a = g.a, b = g.b, ang = g.ang;
    if (ang < 1e-5) out.copy(a);
    else { const sn = Math.sin(ang); out.copy(a).multiplyScalar(Math.sin((1 - t) * ang) / sn).addScaledVector(b, Math.sin(t * ang) / sn); }
    return out.normalize().multiplyScalar(lerp(g.ra, g.rb, t) + GR * g.lift * Math.sin(Math.PI * t));
  }

  tourStep(S, dt, hand, off) {
    const F = this.F, K = this.globeOn(S), T = this.tour;
    this.tourK = clamp((this.tourK || 0) + (T && T.on ? dt / 1.6 : -dt / 1.4));
    if (!T || !T.on) {
      const ch = this.story.i;
      if (this.tourCh !== ch) { this.tourCh = ch; this.tourWait = TOUR.wait; }
      if (!K || off || !this.live || hand || this.tipsT >= 0 || F.auto < 0.97 || this.w < 0.95 || this.story.diving || S.sprout || (this.party && this.party.ride)) return false;
      if ((this.tourWait -= dt) > 0) return false;
      this.tourBegin(S, K);
      if (!this.tour || !this.tour.on) return false;
    }
    const U = this.tour;
    if (!K || hand || off || !this.live || this.story.i !== U.ch || this.story.diving || S.sprout) { this.tourEnd(S, K); return false; }
    // Along the leg it is on, slower over each place (to see it) and quicker between.
    const g = U.legs[U.i];
    U.t += dt / g.dur;
    if (U.t >= 1) {
      this.tourArrive(S, K, g);
      U.i++; U.t -= 1;
      if (U.i >= U.legs.length) { this.tourEnd(S, K); return false; }
      this.tourLeave(S, K, U.legs[U.i]);
    }
    const leg = U.legs[U.i], e = leg.slow ? U.t - (0.55 / TAU) * Math.sin(TAU * U.t) : U.t;
    const M = K.spin.matrixWorld;
    const p0 = this.tourAt(leg, clamp(e), w1).applyMatrix4(M);
    const p1 = this.tourAt(leg, clamp(e + 0.01), w2).applyMatrix4(M);
    const cw = K.spin.getWorldPosition(w3);
    const fw = p1.sub(p0);
    if (fw.lengthSq() < 1e-12) fw.copy(F.fw); else fw.normalize();
    // (Where one route meets the next it turns, never snaps round: its nose eases onto the new way.)
    const sf = U.fw || (U.fw = fw.clone());
    sf.lerp(fw, damp(3.2, dt)).normalize();
    fw.copy(sf);
    F.p.copy(p0);
    F.psi = Math.atan2(-fw.x, -fw.z); F.th = Math.asin(clamp(fw.y, -1, 1));
    // (Belly to the globe: rolled so its up is the way out from the middle of the world.)
    const r = w4.subVectors(p0, cw).normalize();
    const u0 = v1.set(0, 1, 0).applyEuler(E.set(F.th, F.psi, 0, 'YXZ'));
    const ph = Math.atan2(v2.crossVectors(u0, fw).dot(r), u0.dot(r));
    F.ph = U.phOk ? U.ph + wrap(ph - U.ph) : ph; U.ph = F.ph; U.phOk = true; F.phV = 0;
    F.fw.copy(fw);
    F.speed = leg.len / leg.dur;
    F.idle = 99; F.auto = 1; F.sx = F.sy = 0; this.stX = this.stY = 0;
    U.r = U.r || new THREE.Vector3(); U.r.copy(r); U.c = U.c || new THREE.Vector3(); U.c.copy(cw);
    this.tourTrail(K, p0);
    return true;
  }

  /** Down to the globe: home first, then the places by the way round from it, back home, and up off it. */
  tourBegin(S, K) {
    const st = S.state, F = this.F, hq = st.hqDir.clone().normalize();
    // The farthest place, and the rest spread round home: at most a few, in order of their bearing from it.
    const ref = new THREE.Vector3(0, 1, 0).addScaledVector(hq, -hq.y);
    if (ref.lengthSq() < 1e-6) ref.set(1, 0, 0);
    ref.normalize();
    const side = new THREE.Vector3().crossVectors(hq, ref);
    const bearing = (d) => Math.atan2(d.dot(side), d.dot(ref));
    const all = K.list.filter((x) => x.ang > 0.05);
    if (!all.length) { this.tourWait = TOUR.again; return; }
    const pick = [all[0]];
    const rest = all.slice(1).sort((a, b) => bearing(a.to) - bearing(b.to));
    const want = Math.min(TOUR.most - 1, rest.length);
    for (let k = 0; k < want; k++) pick.push(rest[Math.floor(((k + 0.5) * rest.length) / want)]);
    pick.sort((a, b) => wrap(bearing(a.to) - bearing(pick[0].to) + 0.01) - wrap(bearing(b.to) - bearing(pick[0].to) + 0.01));
    const inv = new THREE.Matrix4().copy(K.spin.matrixWorld).invert();
    const q0 = F.p.clone().applyMatrix4(inv);
    const top = GR * 1.006 + TOUR.alt;
    const leg = (a, ra, b, rb, lift, name, arc, slow = true) => {
      const ang = a.angleTo(b), g = { a: a.clone().normalize(), b: b.clone().normalize(), ang, ra, rb, lift, name, arc, slow };
      g.len = Math.max(0.3, ang * (ra + rb) * 0.5 + Math.abs(rb - ra) + GR * lift * 1.4);
      g.dur = clamp(1.4 + g.len / 0.75, 2.4, 7.5);
      return g;
    };
    const lift = (a, b) => 0.1 + 0.42 * (a.angleTo(b) / Math.PI);
    const legs = [leg(q0, q0.length(), hq, top, 0, 'Home', null, false)];
    let from = hq;
    for (const x of pick) { legs.push(leg(from, top, x.to, top, lift(from, x.to), x.c.short || x.c.name, x)); from = x.to; }
    legs.push(leg(from, top, hq, top, lift(from, hq), 'Home', null));
    const out = new THREE.Vector3().copy(hq).addScaledVector(ref, 0.9).normalize();
    legs.push(leg(hq, top, out, GR * 1.9, 0.05, '', null, false));
    legs[0].dur = Math.max(legs[0].dur, 3.2); legs[legs.length - 1].dur = 3.4;
    this.tour = { on: true, ch: this.story.i, legs, i: 0, t: 0, ph: 0, phOk: false, k: 0, fw: this.F.fw.clone().normalize() };
    if (this.A) { this.A.mode = 'loop'; this.A.C = null; }
    this.letGo();
    this.tourLeave(S, K, legs[0]);
  }

  tourLeave(S, K, g) {
    // (The globe turns to where it is going: globe.js eases round to a place it is told the name of.)
    S.state.cue = g.arc ? g.arc.c.id : null;
  }

  tourArrive(S, K, g) {
    if (g.arc) {
      g.arc.rip = 0;
      const c = g.arc.c, n = Math.round(c.payments || 0);
      this.say(n > 0 ? `${g.name} · ${n.toLocaleString()} payments` : g.name, 2.4);
    } else if (g.name === 'Home') { S.state.hqRip = 0; this.say('Home', 1.6); }
  }

  tourEnd(S, K) {
    const U = this.tour;
    if (!U || !U.on) return;
    U.on = false;
    if (S.state && K) S.state.cue = null;
    this.tourWait = TOUR.again;
    this.tourCh = this.story.i;
    if (this.A) { this.A.t = 0; this.A.next = Math.max(this.A.next, 4); }
    // (On its way again from where the tour leaves it, as fast as it was going.)
    if (this.F.speed < 1.5) this.F.speed = 1.5;
  }

  /** The gold line of where it has been, on the globe itself (so it turns with it), fading after the tour. */
  tourTrail(K, p) {
    let L = this.tourLine;
    if (!L || L.parent !== K.spin) {
      if (L && L.parent) L.parent.remove(L);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(900 * 3), 3));
      g.setDrawRange(0, 0);
      L = this.tourLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color(hex(GOLD)).multiplyScalar(2.2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
      L.frustumCulled = false; L.renderOrder = 4; L.userData.n = 0;
      K.spin.add(L);
    }
    if (this.tour && this.tour.i === 0 && this.tour.t < 0.02 && L.userData.n && L.userData.fresh !== this.tour) { L.userData.n = 0; }
    L.userData.fresh = this.tour;
    const inv = this.tourInv || (this.tourInv = new THREE.Matrix4());
    inv.copy(K.spin.matrixWorld).invert();
    const q = v3.copy(p).applyMatrix4(inv), A = L.geometry.attributes.position, n = L.userData.n;
    if (this.tour && this.tour.i === 0) return;   // (from home on: the way down to it is not a route)
    if (n > 0 && Math.hypot(A.array[n * 3 - 3] - q.x, A.array[n * 3 - 2] - q.y, A.array[n * 3 - 1] - q.z) < 0.02) return;
    const m = n >= 900 ? 899 : n;
    if (n >= 900) A.array.copyWithin(0, 3);
    A.array[m * 3] = q.x; A.array[m * 3 + 1] = q.y; A.array[m * 3 + 2] = q.z;
    L.userData.n = Math.min(900, n + 1);
    L.geometry.setDrawRange(0, L.userData.n);
    A.needsUpdate = true;
    L.material.opacity = 0.9;
  }

  /** The lens over the globe: close behind the little plane at each place, high over the world between them. */
  tourLens(S, dt, o, k) {
    const on = this.tour && this.tour.on, U = this.tour;
    this.tourW = clamp((this.tourW || 0) + (on ? dt / 1.5 : -dt / 1.3));
    // (The gold line fades once the tour is over, and goes with the globe.)
    const L = this.tourLine;
    if (L && !on) { L.material.opacity = Math.max(0, L.material.opacity - dt / 3); if (L.material.opacity <= 0 && L.parent) { L.parent.remove(L); L.userData.n = 0; L.geometry.setDrawRange(0, 0); } }
    const e = smoother(this.tourW) * k;
    this.tourE = e;
    if (e <= 0 || !U || !U.r) return;
    const F = this.F, r = U.r, fw = F.fw, cw = U.c;
    const g = U.legs[Math.min(U.i, U.legs.length - 1)];
    // high between places on a long way, close as it comes to one
    const t = U.t, far = g.slow && g.ang > 0.55 ? smooth(0.12, 0.35, t) * (1 - smooth(0.62, 0.86, t)) : 0;
    const m = this.tourM = lerp(this.tourM || 0, far, damp(3, dt));
    // (Close in it sits well back and above, so the plane stays small and the curve of the world shows ahead of it.)
    const cp = v1.copy(F.p).addScaledVector(fw, -1.05).addScaledVector(r, 0.5);
    const cl = v2.copy(F.p).addScaledVector(fw, 0.85).addScaledVector(r, 0.06);
    const hp = v3.copy(r).addScaledVector(fw, -0.42).normalize().multiplyScalar(GR * 2.5).add(cw);
    const hl = v4.copy(cw).lerp(F.p, 0.62);
    cp.lerp(hp, m); cl.lerp(hl, m);
    // (never inside the world)
    const d = cp.distanceTo(cw);
    if (d < GR * 1.04) cp.sub(cw).multiplyScalar((GR * 1.04) / Math.max(d, 1e-3)).add(cw);
    o.pos.lerp(cp, e); o.look.lerp(cl, e);
    o.fov = lerp(o.fov, lerp(52, 40, m), e); o.roll *= 1 - e; o.band = lerp(o.band, 1, e);
    const up = this.tourUpV || (this.tourUpV = new THREE.Vector3());
    up.copy(r).lerp(fw, m).normalize();
  }

  /** …and which way is up for the picture over it: out from the world close in, the way it is going from high. */
  tourUp(S) {
    const e = this.tourE || 0;
    if (e <= 0 || !this.tourUpV) return;
    const base = S.camUp ? w1.copy(S.camUp) : w1.set(0, 1, 0);
    const up = this.tourUpO || (this.tourUpO = new THREE.Vector3());
    up.copy(base).lerp(this.tourUpV, e);
    if (up.lengthSq() < 1e-6) up.copy(this.tourUpV);
    S.camUp = up.normalize();
  }

  passStep(S, dt, hand, off) {
    const F = this.F, A = this.A;
    A.t += dt;
    if (A.mode !== 'pass') {
      if (!off && this.live && !hand && this.tipsT < 0 && F.auto > 0.97 && this.cardy && A.t > A.next && this.w > 0.95 && !this.story.diving && !S.sprout) {
        A.t = 0; A.next = PASS_EVERY;
        const Cv = this.plan(S);
        if (Cv) {
          A.mode = 'pass'; A.C = Cv; A.s = 0; A.v = this.vel ? clamp(this.vel.length(), 0.3, 6) : F.speed; A.vEnd = F.speed; A.ch = this.story.i;
          // (What differs between how it was moving and how the way leaves, it keeps, and lets go of softly.)
          const d = A.d || (A.d = new THREE.Vector3()), dv = A.dv || (A.dv = new THREE.Vector3());
          d.set(0, 0, 0); along(Cv, 0.05, dv).sub(Cv.P[0]).normalize().multiplyScalar(-A.v);
          if (this.vel) dv.add(this.vel);
        }
      }
      if (A.mode !== 'pass') return false;
    }
    if (hand || off || !this.live || this.story.i !== A.ch || this.story.diving || S.sprout) { A.mode = 'loop'; A.C = null; A.t = 0; return false; }
    const Cv = A.C, left = Cv.len - A.s;
    const want = left < 3 ? lerp(A.vEnd, Cv.v, left / 3) : Cv.v;
    A.v = lerp(A.v, want, damp(1.2, dt));
    A.s += A.v * dt;
    if (A.s >= Cv.len - 0.02) { A.mode = 'loop'; A.C = null; A.t = 0; return false; }
    const d = A.d, dv = A.dv, kk = 1.6;
    dv.addScaledVector(d, -kk * kk * dt).multiplyScalar(Math.max(0, 1 - 2 * kk * dt)); d.addScaledVector(dv, dt);
    along(Cv, A.s, w2);
    along(Cv, Math.min(Cv.len, A.s + 0.35), w1).sub(w2);
    F.p.copy(w2).add(d);
    if (w1.lengthSq() < 1e-8) w1.copy(F.fw);
    w1.normalize();
    const e = damp(8, dt), hz = Math.hypot(w1.x, w1.z);
    // (Straight up the shaft the heading means little: it follows only as the way leans, so the climb never spins.)
    const dpsi = hz > 0.02 ? wrap(Math.atan2(-w1.x, -w1.z) - F.psi) * e * smooth(0.06, 0.4, hz) : 0;
    F.psi = wrap(F.psi + dpsi);
    F.th = lerp(F.th, Math.asin(clamp(w1.y, -1, 1)), e);
    const rate = dpsi / Math.max(dt, 1e-3);
    F.phV += ((clamp(-rate * 0.32, -0.9, 0.9) - F.ph) * 30 - F.phV * 11) * dt;
    F.ph += F.phV * dt;
    F.speed = A.v;
    F.fw.set(-Math.sin(F.psi) * Math.cos(F.th), Math.sin(F.th), -Math.cos(F.psi) * Math.cos(F.th));
    F.ax = F.ay = 0;
    this.stX = clamp(-rate * 0.25, -0.6, 0.6); this.stY = 0;
    return true;
  }

  /** The way through the cards on stage now: up a stack that stands tall, along a row otherwise (null: no cards). */
  plan(S) {
    const F = this.F, L = this.L, V = THREE.Vector3;
    const mn = new V(Infinity, Infinity, Infinity), mx = new V(-Infinity, -Infinity, -Infinity);
    let n = 0;
    for (let i = 0; i < S.used; i++) { if (!(S.S[i] > 0.05)) continue; mn.min(S.P[i]); mx.max(S.P[i]); n++; }
    if (n < 8) return null;
    const c = new V().addVectors(mn, mx).multiplyScalar(0.5), ext = new V().subVectors(mx, mn);
    const fl = Math.max(this.floorY, L.ylo - 0.8) + 0.35;
    // (Off the way it is really going: on along it a little, then bending, never turning on the spot.)
    const go = this.vel && this.vel.lengthSq() > 1e-4 ? w3.copy(this.vel).normalize() : w3.copy(F.fw);
    const pts = [];
    const pre = F.p.clone().addScaledVector(go, -1.2), go0 = go.clone();
    let v, endK = 0;
    const sa = new V(), sb = new V();
    if (ext.y > Math.max(ext.x, ext.z) * 1.3 && ext.y > 1.5) {
      // A stack: round and down to its foot, in under it, and up through the middle of it to the top, turning.
      const h = Math.atan2(F.p.x - c.x, F.p.z - c.z), y0 = Math.max(mn.y + 0.1, fl), y1 = mx.y;
      pts.push(new V(c.x + Math.sin(h + 0.5) * 2.6, Math.max(fl + 0.4, y0 + 0.9), c.z + Math.cos(h + 0.5) * 2.6));
      pts.push(new V(c.x + Math.sin(h + 1) * 1.2, y0 + 0.25, c.z + Math.cos(h + 1) * 1.2));
      // (A slow, wide-open corkscrew round the middle: the eye it leaves is near enough a straight shaft to see up.)
      const turns = clamp(0.5 + ext.y / 14, 0.6, 1.2), m = Math.ceil(turns * 10);
      for (let k = 0; k <= m; k++) {
        const u = k / m, a = h + 1.4 + u * turns * TAU, r = lerp(0.4, 0.12, smooth(0, 0.2, u));
        pts.push(new V(c.x + Math.sin(a) * r, lerp(y0 + 0.4, y1 + 0.35, u), c.z + Math.cos(a) * r));
      }
      endK = pts.length - 1;
      sa.set(c.x, y0 + 0.2, c.z); sb.set(c.x, y1 + 2.2, c.z);
      // (Out of the top as a plane pulls out of a climb: on up a little, then a wide, easy bend over, never a hook.)
      const ae = h + 1.4 + turns * TAU + 0.5;
      pts.push(new V(c.x + Math.sin(ae) * 0.35, y1 + 1.3, c.z + Math.cos(ae) * 0.35));
      pts.push(new V(c.x + Math.sin(ae + 0.25) * 1.5, y1 + 2.3, c.z + Math.cos(ae + 0.25) * 1.5));
      pts.push(new V(c.x + Math.sin(ae + 0.45) * 3.3, y1 + 2.8, c.z + Math.cos(ae + 0.45) * 3.3));
      v = 3.1;
    } else {
      // A row (or a spread): along its length through the middle of it, weaving a little, from the end nearer.
      const alongX = ext.x >= ext.z, ax = alongX ? new V(1, 0, 0) : new V(0, 0, 1), side = new V(-ax.z, 0, ax.x);
      const half = Math.min((alongX ? ext.x : ext.z) / 2 + 1.3, 5.5);
      const sgn = Math.sign((F.p.x - c.x) * ax.x + (F.p.z - c.z) * ax.z) || 1, y = Math.max(fl, c.y);
      pts.push(c.clone().addScaledVector(ax, sgn * (half + 1.4)).addScaledVector(side, 0.5).setY(y + 0.55));
      const m = Math.max(3, Math.ceil((half * 2) / 0.9));
      for (let k = 0; k <= m; k++) {
        const u = k / m;
        pts.push(c.clone().addScaledVector(ax, sgn * lerp(half, -half, u)).addScaledVector(side, 0.06 * Math.sin(u * TAU + 0.6)).setY(y + 0.04 * Math.sin(u * TAU * 1.5)));
      }
      endK = pts.length - 1;
      sa.copy(c).addScaledVector(ax, sgn * half).setY(y); sb.copy(c).addScaledVector(ax, -sgn * (half + 2.4)).setY(y + 0.35);
      pts.push(c.clone().addScaledVector(ax, -sgn * (half + 1.4)).addScaledVector(side, -0.4).setY(y + 0.7));
      v = 2.3;
    }
    // (In from where it is: on along its way, turning toward the first mark a little at a time, as a plane turns.)
    const lead = [F.p.clone()], dir = go0.clone(), at = F.p.clone().addScaledVector(dir, 1.2), want = new V();
    lead.push(at.clone());
    for (let k = 0; k < 10; k++) {
      want.subVectors(pts[0], at);
      const dist = want.length();
      if (dist < 1.6) break;
      want.divideScalar(dist);
      const ang = Math.acos(clamp(dir.dot(want), -1, 1));
      if (ang < 0.25) break;
      const ax3 = new V().crossVectors(dir, want);
      if (ax3.lengthSq() < 1e-6) ax3.set(0, 1, 0);
      dir.applyAxisAngle(ax3.normalize(), Math.min(ang, 0.5)).normalize();
      at.addScaledVector(dir, 0.9);
      lead.push(at.clone());
    }
    pts.unshift(...lead);
    endK += lead.length;
    // …and out onto the loop again, the way it goes round.
    const last = pts[pts.length - 1], a0 = wrap(Math.atan2(last.x - L.c.x, last.z - L.c.z) - L.az);
    for (const p of pts) if (p.y < fl) p.y = fl;
    pts.push(this.loopAt(a0 + 0.4, new V()), this.loopAt(a0 + 0.8, new V()));
    const Cv = curve(pts, 0.06, pre);
    Cv.v = v;
    Cv.s1 = Cv.at[Math.min(endK, Cv.at.length - 1)];   // (where the last of the cards is behind it)
    Cv.sa = sa; Cv.sb = sb;                             // (the line the ray of sun comes down)
    return Cv;
  }

  // ---------------------------------------------------------------- the cards part round the plane (scene.js flush)

  /**
   * The eye of the whirl, each frame: the way it follows (where the plane has been, the plane, where it goes next), how
   * open it is, and the ray of sun down it on a pass. On a pass the eye opens well ahead of the plane (so the lens sees
   * up it to the sun) and stays open a long way behind (the lens rides in it); flown by hand it is smaller and
   * shorter, and runs from the lens to the plane when the lens is close behind.
   */
  boreStep(S, dt, o) {
    const B = this.bore, F = this.F, A = this.A;
    if (S.shot !== this.boreShot || !this.vk || this.vk.length < S.N * VK) { this.vk = new Float32Array(S.N * VK); this.boreShot = S.shot; this.trail.length = 0; }
    B.dt = dt; B.time += dt;
    const pass = A.mode === 'pass' && !!A.C;
    const on = this.cardy && this.w > 0.05 && !S.sprout && !S.lent;
    B.amt = lerp(B.amt, on ? smoother(this.w) : 0, damp(3, dt));
    const e = damp(1.4, dt);
    B.R = lerp(B.R, pass ? WHIRL.r : WHIRL.rFree, e);
    B.spin = lerp(B.spin, pass ? WHIRL.spin : WHIRL.spinFree, e);
    B.tail = lerp(B.tail, pass || this.cur === 'thru' ? WHIRL.tail : WHIRL.tailFree, e);
    this.parting = true;
    // ---- the way: behind, the plane, ahead
    const X = B.X;
    let n = 0;
    const put = (x, y, z) => { if (n < WAY_MAX) { X[n * 3] = x; X[n * 3 + 1] = y; X[n * 3 + 2] = z; n++; } };
    const close = !pass && this.cur !== 'thru' && o.pos.distanceTo(F.p) < 3.2;
    if (close) put(o.pos.x, o.pos.y, o.pos.z);
    else {
      // (Its marks, from as far back as the eye stays open, a mark every 0.24 or so.)
      const T = this.trail;
      let i = T.length - 1, got = 0, x = F.p;
      const keep = this.keepI || (this.keepI = []);
      keep.length = 0;
      for (; i >= 0 && got < B.tail; i--) { const d = x.distanceTo(T[i]); if (d < 0.22 && i > 0) continue; got += d; x = T[i]; keep.push(i); }
      for (let j = keep.length - 1; j >= 0 && n < WAY_MAX - 16; j--) { const q = T[keep[j]]; put(q.x, q.y, q.z); }
    }
    put(F.p.x, F.p.y, F.p.z);
    if (pass) {
      const Cv = A.C, ahead = Math.min(3.2, Math.max(0, Cv.len - A.s));
      for (let s = 0.3; s <= ahead + 1e-3 && n < WAY_MAX; s += 0.3) { along(Cv, A.s + s, w1).add(A.d); put(w1.x, w1.y, w1.z); }
    } else {
      for (const s of [0.7, 1.4]) put(F.p.x + F.fw.x * s, F.p.y + F.fw.y * s, F.p.z + F.fw.z * s);
    }
    B.n = n;
    const D = B.D, Ln = B.Ln;
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < n; j++) { cx += X[j * 3]; cy += X[j * 3 + 1]; cz += X[j * 3 + 2]; }
    cx /= n; cy /= n; cz /= n;
    let r2 = 0;
    for (let j = 0; j < n; j++) {
      const jx = X[j * 3] - cx, jy = X[j * 3 + 1] - cy, jz = X[j * 3 + 2] - cz;
      r2 = Math.max(r2, jx * jx + jy * jy + jz * jz);
      if (j < n - 1) {
        const dx = X[j * 3 + 3] - X[j * 3], dy = X[j * 3 + 4] - X[j * 3 + 1], dz = X[j * 3 + 5] - X[j * 3 + 2], l = Math.hypot(dx, dy, dz);
        Ln[j] = l;
        if (l > 1e-6) { D[j * 3] = dx / l; D[j * 3 + 1] = dy / l; D[j * 3 + 2] = dz / l; } else { D[j * 3] = 0; D[j * 3 + 1] = 1; D[j * 3 + 2] = 0; }
      }
    }
    const reach = Math.sqrt(r2) + B.R * 2.6 + 0.3;
    B.cx = cx; B.cy = cy; B.cz = cz; B.cr2 = reach * reach;
    this.sunStep(S, dt, pass);
  }

  /** The ray of sun down the eye, and the sun at its end: on while a pass has cards still ahead of it. */
  sunStep(S, dt, pass) {
    const B = this.bore, A = this.A, K = this.K.sun, Cv = A.C;
    const want = pass && this.cardy && Cv.sa && A.s < Cv.s1 + 0.4 ? 1 : 0;
    if (pass && Cv.sa) { B.sa = Cv.sa; B.sb = Cv.sb; }
    B.sun = lerp(B.sun, want * smoother(this.w), damp(want ? 1.6 : 1.1, dt));
    const u = B.sun, show = u > 0.004 && B.sb;
    K.ray.visible = K.glow.visible = K.core.visible = !!show;
    if (!show) return;
    const a = B.sa, b = B.sb, d = w1.subVectors(b, a), len = d.length();
    if (len < 1e-3) { K.ray.visible = false; return; }
    d.divideScalar(len);
    const r = B.R * 0.62;
    K.ray.position.copy(a);
    K.ray.quaternion.setFromUnitVectors(UP, d);
    K.ray.scale.set(r, len, r);
    K.ray.updateMatrixWorld();
    const m = K.ray.material.uniforms;
    m.uPower.value = 0.85 * u; m.uTime.value = B.time;
    // (The sun: a wide warm bloom, and a white-hot middle, a little beyond the last of the cards.)
    // (Softer the nearer the lens comes to it, so flying out into it never whites out the screen.)
    const pulse = 1 + 0.06 * Math.sin(B.time * 1.7), f = u * (0.25 + 0.75 * smooth(1.2, 5, S.camPos.distanceTo(b)));
    K.glow.position.copy(b); K.glow.scale.setScalar(B.R * 2.8 * pulse);
    K.glow.material.color.setRGB(1.25 * f, 0.88 * f, 0.42 * f);
    K.core.position.copy(b); K.core.scale.setScalar(B.R * 0.9);
    K.core.material.color.setRGB(2.2 * f, 1.95 * f, 1.5 * f);
  }

  /**
   * Card `i` (at p, turned q) as the whirl leaves it, into op and oq; returns how much it glows. Near the eye a card is
   * carried out to its wall and round it, turned to face the eye, its long side along the turn; once the eye has gone
   * by it winds down onto a whole turn and settles exactly where it was. Each card eases on a spring of its own, so
   * none of it ever jumps; a card on the eye's own line takes a place of its own round it (a golden turn apart), so
   * cards that stood in a column open into a spiral wall.
   */
  part(i, p, q, op, oq) {
    const B = this.bore, V = this.vk;
    if (!V || (i + 1) * VK > V.length) { op.copy(p); oq.copy(q); return 0; }
    const j = i * VK, dt = B.dt;
    let k = V[j], kv = V[j + 1];
    const qx0 = p.x - B.cx, qy0 = p.y - B.cy, qz0 = p.z - B.cz;
    const near = B.n > 1 && B.amt > 1e-3 && qx0 * qx0 + qy0 * qy0 + qz0 * qz0 < B.cr2;
    if (k === 0 && kv === 0 && !near) { op.copy(p); oq.copy(q); return 0; }
    // ---- how open it should be: by how near it is to the way
    let want = 0, fx = 0, fy = 0, fz = 0, tx = 0, ty = 1, tz = 0;
    if (near) {
      const X = B.X, D = B.D, Ln = B.Ln;
      let best = Infinity;
      for (let s = 0; s < B.n - 1; s++) {
        const a = s * 3, ln = Ln[s];
        const ax = p.x - X[a], ay = p.y - X[a + 1], az = p.z - X[a + 2];
        let t = ax * D[a] + ay * D[a + 1] + az * D[a + 2];
        t = t < 0 ? 0 : t > ln ? ln : t;
        const ex = ax - D[a] * t, ey = ay - D[a + 1] * t, ez = az - D[a + 2] * t, d2 = ex * ex + ey * ey + ez * ez;
        if (d2 < best) { best = d2; fx = X[a] + D[a] * t; fy = X[a + 1] + D[a + 1] * t; fz = X[a + 2] + D[a + 2] * t; tx = D[a]; ty = D[a + 1]; tz = D[a + 2]; }
      }
      want = B.amt * (1 - smooth(B.R * 1.1, B.R * 2.5, Math.sqrt(best)));
    }
    if (dt > 0) {
      const w = want > k ? WHIRL.open : WHIRL.close;
      kv += (w * w * (want - k) - 2 * w * kv) * dt;
      k += kv * dt;
      if (k < 0) { k = 0; if (kv < 0) kv = 0; }
      if (want === 0 && k < 2e-4 && Math.abs(kv) < 2e-3) { k = 0; kv = 0; }
      V[j] = k; V[j + 1] = kv;
    }
    if (k === 0) { V[j + 17] = 0; V[j + 11] = 0; V[j + 12] = 0; op.copy(p); oq.copy(q); return 0; }
    // ---- its line through the eye (eased while the eye is by it, kept once it has gone)
    const fresh = V[j + 17] === 0;
    if (near && want > 1e-3) {
      if (fresh) { V[j + 2] = fx; V[j + 3] = fy; V[j + 4] = fz; V[j + 5] = tx; V[j + 6] = ty; V[j + 7] = tz; }
      else {
        const ef = damp(8, dt);
        V[j + 2] += (fx - V[j + 2]) * ef; V[j + 3] += (fy - V[j + 3]) * ef; V[j + 4] += (fz - V[j + 4]) * ef;
        const sg = tx * V[j + 5] + ty * V[j + 6] + tz * V[j + 7] < 0 ? -1 : 1;
        V[j + 5] += (sg * tx - V[j + 5]) * ef; V[j + 6] += (sg * ty - V[j + 6]) * ef; V[j + 7] += (sg * tz - V[j + 7]) * ef;
        const tl = Math.hypot(V[j + 5], V[j + 6], V[j + 7]) || 1;
        V[j + 5] /= tl; V[j + 6] /= tl; V[j + 7] /= tl;
      }
    } else if (fresh) { V[j + 2] = p.x; V[j + 3] = p.y; V[j + 4] = p.z; V[j + 5] = 0; V[j + 6] = 1; V[j + 7] = 0; }
    const Tx = V[j + 5], Ty = V[j + 6], Tz = V[j + 7];
    let gx = p.x - V[j + 2], gy = p.y - V[j + 3], gz = p.z - V[j + 4];
    const ga = gx * Tx + gy * Ty + gz * Tz;
    gx -= Tx * ga; gy -= Ty * ga; gz -= Tz * ga;
    const dp = Math.hypot(gx, gy, gz);
    // ---- which way out from the line it goes: kept, so it never flips from one side to the other
    let ux = V[j + 8], uy = V[j + 9], uz = V[j + 10];
    if (fresh) {
      if (dp > 0.05) { ux = gx / dp; uy = gy / dp; uz = gz / dp; }
      else {
        // (On the line itself: a place of its own round it, each card a golden turn on from the last.)
        w1.set(Tz, 0, -Tx); if (w1.lengthSq() < 1e-4) w1.set(1, 0, 0); w1.normalize();
        w2.set(Ty * w1.z - Tz * w1.y, Tz * w1.x - Tx * w1.z, Tx * w1.y - Ty * w1.x);
        const a = i * GOLDEN, c = Math.cos(a), sn = Math.sin(a);
        ux = w1.x * c + w2.x * sn; uy = w1.y * c + w2.y * sn; uz = w1.z * c + w2.z * sn;
      }
      V[j + 17] = 1; V[j + 11] = 0; V[j + 12] = 0;
      V[j + 16] = 0;
    } else if (dp > 0.05 && near && dt > 0) {
      const ix = gx / dp, iy = gy / dp, iz = gz / dp;
      if (ux * ix + uy * iy + uz * iz > -0.2) {
        const ew = smooth(0.05, 0.5, dp) * damp(5, dt);
        ux += (ix - ux) * ew; uy += (iy - uy) * ew; uz += (iz - uz) * ew;
      }
    }
    const ua = ux * Tx + uy * Ty + uz * Tz;
    ux -= Tx * ua; uy -= Ty * ua; uz -= Tz * ua;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    V[j + 8] = ux; V[j + 9] = uy; V[j + 10] = uz;
    // ---- round the eye: on while it is open, then down onto a whole turn as it closes
    let psi;
    if (V[j + 12] === 0) {
      if (dt > 0) {
        let ph = V[j + 11] + B.spin * (0.85 + 0.3 * rnd(i, 61)) * k * k * dt;
        if (ph > TAU * 4) ph -= TAU * 4;
        V[j + 11] = ph;
      }
      psi = V[j + 11];
      if (want < k * 0.6 && kv < 0 && k > 0.02) {
        // (Closing: it lands on the nearest whole turn, on round if it is past a little way, back if only just over.)
        const fr = ((psi % TAU) + TAU) % TAU;
        V[j + 12] = 1; V[j + 13] = psi; V[j + 14] = k; V[j + 15] = fr < 1.2 ? psi - fr : psi + (TAU - fr);
      }
    }
    if (V[j + 12] === 1) {
      const x = V[j + 14] > 1e-4 ? clamp(k / V[j + 14]) : 0, E = x * x * (3 - 2 * x);
      psi = V[j + 15] + (V[j + 13] - V[j + 15]) * E;
      if (want > k + 0.03) { V[j + 12] = 0; V[j + 11] = psi; }   // (opening again before it landed: on from here)
    }
    // ---- where: out to the wall (never nearer the line than the eye), turned round the line by psi
    const R = B.R, rk = R * Math.min(k, 1.15), dd = Math.sqrt(dp * dp + rk * rk);
    const c = Math.cos(psi), sn = Math.sin(psi);
    const bx = Ty * uz - Tz * uy, by = Tz * ux - Tx * uz, bz = Tx * uy - Ty * ux;     // round the turn (T × u)
    const rx = ux * c + bx * sn, ry = uy * c + by * sn, rz = uz * c + bz * sn;
    op.set(p.x - ux * dp + rx * dd, p.y - uy * dp + ry * dd, p.z - uz * dp + rz * dd);
    // ---- how: its face in toward the eye, its long side along the turn, pitched as a blade in a whirl
    const kk = clamp(k), ease = kk * kk * (3 - 2 * kk);
    const tnx = Ty * rz - Tz * ry, tny = Tz * rx - Tx * rz, tnz = Tx * ry - Ty * rx;   // along the turn (T × r)
    const pc = Math.cos(0.38), ps = Math.sin(0.38);
    let xx = tnx * pc + Tx * ps, xy = tny * pc + Ty * ps, xz = tnz * pc + Tz * ps;
    if (V[j + 16] === 0) {
      // (Which way round the card lies along it, chosen once: the nearer to how it stood.)
      const rqx = 1 - 2 * (q.y * q.y + q.z * q.z), rqy = 2 * (q.x * q.y + q.w * q.z), rqz = 2 * (q.x * q.z - q.w * q.y);
      V[j + 16] = xx * rqx + xy * rqy + xz * rqz < 0 ? -1 : 1;
    }
    const sg = V[j + 16];
    xx *= sg; xy *= sg; xz *= sg;
    w1.set(xx, xy, xz); w3.set(-rx, -ry, -rz); w2.crossVectors(w3, w1);       // x along, z in (to the eye), y = z × x
    mB.makeBasis(w1, w2, w3);
    qs.setFromRotationMatrix(mB);
    oq.copy(q).slerp(qs, ease * 0.9);
    return kk * (0.22 + 0.62 * B.sun);
  }

  // ---------------------------------------------------------------- a tap: a balloon on it, and the plane pops it

  /** What the tap at x, y (window) touched: a card (it carries the balloon) or a point on the design. */
  mark(x, y) {
    const S = this.S;
    if (!this.live || this.w < 0.6) return;
    S.rayAt(x, y);
    let m = S.pickCard(), at = null;
    if (m < 0) {
      for (const h of S.caster.intersectObject(S.world, true)) {
        const o = h.object, mt = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!o.isMesh || o === S.floor || o === S.beam || o.userData.backdrop || !mt || mt.visible === false) continue;
        if (mt.blending === THREE.AdditiveBlending || (mt.transparent && (mt.opacity < 0.08 || mt.depthWrite === false))) continue;
        at = h.point.clone(); break;
      }
      if (!at) return;
    }
    if (this.pops.length >= 4) this.endPop(this.pops[0]);
    const G = this.popKit();
    const g = new THREE.Group();
    const ball = new THREE.Mesh(G.ball, G.skin);
    const knot = new THREE.Mesh(G.knot, G.skin); knot.position.y = -0.105; ball.add(knot);
    g.add(ball);
    const str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), G.thread);
    g.add(str);
    const dart = new THREE.Mesh(G.dart, G.lightM); dart.visible = false; g.add(dart);
    g.scale.setScalar(1);
    this.K.root.add(g);
    ball.scale.setScalar(0.01);
    this.pops.push({ g, ball, str, dart, m: m >= 0 ? m : null, at, anc: (at || S.P[m]).clone(), t: 0, v: 0, sc: 0.01, fired: false, dp: new THREE.Vector3(), dv: new THREE.Vector3(), ft: 0, burst: null });
    if (this.sfx && this.sfx.ui) try { this.sfx.ui('tick'); } catch (_) { /* quiet */ }
  }

  popKit() {
    if (this.PK) return this.PK;
    const prof = [[0.0001, -0.1], [0.04, -0.095], [0.075, -0.06], [0.092, -0.005], [0.088, 0.04], [0.068, 0.078], [0.035, 0.1], [0.0001, 0.108]].map(([x, y]) => new THREE.Vector2(x, y));
    const PK = this.PK = {
      ball: new THREE.LatheGeometry(prof, 14),
      knot: new THREE.ConeGeometry(0.014, 0.022, 6),
      skin: new THREE.MeshStandardMaterial({ color: hex(GOLD), roughness: 0.35, metalness: 0.1, emissive: 0x8a5a08, emissiveIntensity: 0.35, flatShading: true }),
      thread: new THREE.LineBasicMaterial({ color: 0xe8e2d4, transparent: true, opacity: 0.7 }),
      dart: new THREE.OctahedronGeometry(1, 0),
      lightM: new THREE.MeshBasicMaterial({ color: 0xfff1cf }),
      shard: new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(-0.024, -0.02, 0), new THREE.Vector3(0.026, -0.016, 0)]),
      ring: new THREE.RingGeometry(0.85, 1, 40),
    };
    PK.shard.computeVertexNormals();
    return PK;
  }

  popStep(S, dt) {
    if (!this.pops.length) { if (this.lock.classList.contains('on')) this.lock.classList.remove('on'); return; }
    const F = this.F;
    let shown = null;
    for (const T of [...this.pops]) {
      T.t += dt;
      if (T.m != null) {
        if (!(S.S[T.m] > 0.05)) { this.endPop(T); continue; }
        const p = S.P[T.m], s = S.S[T.m];
        T.anc.set(p.x, p.y + 0.55 * s, p.z);
      }
      if (T.burst) {
        const B = T.burst; B.t += dt;
        const u = B.t / 0.85;
        for (const sh of B.shards) {
          sh.v.y -= 2.2 * dt; sh.v.multiplyScalar(Math.exp(-1.6 * dt));
          sh.m.position.addScaledVector(sh.v, dt); sh.m.rotation.x += sh.spin * dt; sh.m.rotation.z += sh.spin * 0.7 * dt;
        }
        B.mat.opacity = Math.max(0, 1 - u);
        B.ring.scale.setScalar(0.05 + 0.32 * (1 - Math.pow(1 - Math.min(1, u * 1.6), 3)));
        B.ringM.opacity = Math.max(0, 0.9 * (1 - u * 1.4));
        B.ring.quaternion.copy(S.camera.quaternion);
        if (u >= 1) this.endPop(T);
        continue;
      }
      // The balloon: grows out of what was touched (on a spring), and floats over it.
      const bp = w1.copy(T.anc); bp.y += 0.36 + 0.025 * Math.sin(T.t * 2.3);
      T.v += ((1 - T.sc) * 160 - T.v * 15) * dt; T.sc += T.v * dt;
      T.ball.position.copy(bp); T.ball.scale.setScalar(Math.max(0.01, T.sc));
      T.ball.rotation.y += dt * 0.6; T.ball.rotation.z = 0.08 * Math.sin(T.t * 1.7);
      const pa = T.str.geometry.attributes.position;
      pa.setXYZ(0, bp.x, bp.y - 0.11 * T.sc, bp.z); pa.setXYZ(1, T.anc.x, T.anc.y, T.anc.z); pa.needsUpdate = true;
      T.str.geometry.computeBoundingSphere();
      if (T.t < 0.75) shown = { T, bp: bp.clone() };
      // Locked on: the plane fires, and the shot finds it.
      if (!T.fired && T.t > 0.62) {
        T.fired = true; T.ft = 0;
        T.dp.copy(F.p).addScaledVector(F.fw, 0.3);
        T.dv.subVectors(bp, T.dp).normalize().lerp(F.fw, 0.35).normalize().multiplyScalar(5.5);
        T.dart.visible = true;
        if (this.sfx && this.sfx.ui) try { this.sfx.ui('throw'); } catch (_) { /* quiet */ }
      }
      if (T.fired) {
        T.ft += dt;
        const to = w2.subVectors(bp, T.dp), d = to.length();
        T.dv.lerp(to.normalize().multiplyScalar(6.5), damp(9, dt));
        T.dp.addScaledVector(T.dv, dt);
        T.dart.position.copy(T.dp);
        T.dart.quaternion.setFromUnitVectors(w3.set(0, 0, 1), w2.copy(T.dv).normalize());
        T.dart.scale.set(0.012, 0.012, 0.07);
        if (d < 0.09 || T.ft > 2.2) this.burst(T, bp);
      }
    }
    // The lock: a ring on the newest balloon that closes on it.
    if (shown) {
      const p = S.project(shown.bp.x, shown.bp.y, shown.bp.z, this.scr2 || (this.scr2 = {}));
      const u = clamp((shown.T.t - 0.1) / 0.5), sc = lerp(2.4, 1, 1 - Math.pow(1 - u, 3));
      if (!p.behind) {
        this.lock.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${sc.toFixed(3)}) rotate(${(45 * (1 - u)).toFixed(1)}deg)`;
        if (!this.lock.classList.contains('on')) this.lock.classList.add('on');   // (written when it changes: a class set again is still news to whoever watches the page, boxes.js)
        this.lock.classList.toggle('locked', u >= 1);
      }
    } else if (this.lock.classList.contains('on')) this.lock.classList.remove('on');
  }

  /** Pop: the balloon into bits of foil and a ring of light. */
  burst(T, at) {
    const PK = this.PK;
    T.ball.visible = false; T.dart.visible = false; T.str.visible = false;
    const mat = new THREE.MeshStandardMaterial({ color: hex(GOLD), roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide, transparent: true, emissive: 0x8a5a08, emissiveIntensity: 0.4 });
    const ringM = new THREE.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(PK.ring, ringM); ring.position.copy(at); T.g.add(ring);
    const shards = [];
    for (let i = 0; i < 11; i++) {
      const m = new THREE.Mesh(PK.shard, mat);
      m.position.copy(at); m.rotation.set(Math.random() * TAU, Math.random() * TAU, 0);
      const a = Math.random() * TAU, e = (Math.random() - 0.3) * 1.2;
      const v = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e) + 0.4, Math.sin(a) * Math.cos(e)).multiplyScalar(0.6 + Math.random() * 0.7);
      T.g.add(m); shards.push({ m, v, spin: (Math.random() - 0.5) * 14 });
    }
    T.burst = { t: 0, shards, mat, ring, ringM };
    if (this.sfx && this.sfx.ui) try { this.sfx.ui('pop'); } catch (_) { /* quiet */ }
  }

  endPop(T) {
    const i = this.pops.indexOf(T);
    if (i >= 0) this.pops.splice(i, 1);
    if (T.g.parent) T.g.parent.remove(T.g);
    T.str.geometry.dispose();
    if (T.burst) { T.burst.mat.dispose(); T.burst.ringM.dispose(); }
  }

  clearPops() { for (const T of [...this.pops]) this.endPop(T); if (this.lock) this.lock.classList.remove('on'); }

  // ---------------------------------------------------------------- the three steps, beside the plane, at first

  /** A real hand (a drag, a key, a tap): the walkthrough has done its job. */
  tipDone() { if (this.tipsT >= 0) { this.tipsT = -1; this.demoX = 0; this.tips.classList.remove('on'); } }

  /** The walkthrough, without words: a ring and its dot dragged right, then left (the plane banks each way), let go
   *  (the plane finds its loop), then a fingertip taps the set. Twice round at most, then gone. */
  tipsStep(S, dt) {
    const el = this.tips;
    if (this.tipsT < 0) return;
    if (this.w < 0.7 || !this.live || this.paused || (this.party && this.party.down)) { el.classList.remove('on'); this.demoX = 0; return; }
    this.tipsT += dt;
    const CYC = 5.4, t = this.tipsT, u = t % CYC;
    if (t >= CYC * 2) { this.tipDone(); return; }
    const W = S.w_ || innerWidth, H = S.h_ || innerHeight, R = 30;
    const rx = W / 2, ry = clamp(H * 0.7, 140, H - 150);
    const sm = (a, b) => { const k = clamp((u - a) / (b - a)); return k * k * (3 - 2 * k); };
    // the drag: right (0.5–1.1 s), across to the left (1.5–2.4 s), home (2.9–3.4 s)
    const d = sm(0.5, 1.1) - 2 * sm(1.5, 2.4) + sm(2.9, 3.4);
    this.demoX = Math.abs(d) > 0.02 ? d * 0.85 : 0;
    const ringO = sm(0.1, 0.45) * (1 - sm(3.4, 3.8));
    const ring = el.children[0], tip = el.children[1], rip = el.children[2];
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    ring.style.opacity = ringO.toFixed(3);
    ring.firstChild.style.transform = `translate3d(${(d * R).toFixed(1)}px, 0, 0)`;
    // the fingertip: on the dot while it drags, then over to the set for a tap
    const mid = this.mid, p = mid ? S.project(mid.x, mid.y, mid.z, this.scr4 || (this.scr4 = {})) : null;
    const tx = p && !p.behind ? clamp(p.x, 60, W - 60) : W / 2, ty = p && !p.behind ? clamp(p.y, 120, H - 200) : H * 0.4;
    const go = sm(3.6, 4.2);
    const fx = lerp(rx + d * R, tx, go), fy = lerp(ry, ty, go);
    const press = go >= 1 ? Math.sin(clamp((u - 4.25) / 0.35) * Math.PI) : 0;
    tip.style.transform = `translate3d(${fx.toFixed(1)}px, ${fy.toFixed(1)}px, 0) scale(${(1 - 0.18 * press).toFixed(3)})`;
    tip.style.opacity = (sm(0.25, 0.5) * (1 - sm(4.8, 5.2))).toFixed(3);
    const rk = clamp((u - 4.35) / 0.7);
    rip.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${(0.3 + 1.4 * rk).toFixed(3)})`;
    rip.style.opacity = (rk > 0 && rk < 1 ? 1 - rk : 0).toFixed(3);
    el.classList.add('on');
  }

  // ---------------------------------------------------------------- the ways to look

  /** Where view `name` puts the lens now, into `o`. */
  viewPose(S, name, o) {
    const F = this.F, L = this.L, mid = this.mid, asp = S.aspect || 1;
    // (An upright phone sees little to either side: every view stands a little further off there.)
    const phone = asp < 1 ? clamp((1 - asp) / 0.55) : 0, nf = lerp(1, 1.9, phone);
    const fwh = v1.set(-Math.sin(F.psi), 0, -Math.cos(F.psi));
    const oa = this.outA == null ? Math.atan2(F.p.x - L.c.x, F.p.z - L.c.z) : this.outA;
    const out = v2.set(Math.sin(oa), 0, Math.cos(oa));
    const rr = L.r + CLEAR;
    o.band = 1; o.roll = 0;
    // (Each view with the plane in it looks at about the plane's own height, so the plane sits just under the middle of
    // the room the words leave, never down among them, and the set stands over and beside it.)
    if (name === 'chase') {
      // (A phone is too narrow to hold the plane and a set off to its side: there the lens rides out over its outer
      // shoulder, so the set stands beyond the plane, up the tall screen.)
      o.pos.copy(F.p).addScaledVector(fwh, -lerp(1.7, 1.15, phone) * nf).addScaledVector(UP, lerp(0.38, 0.62, phone) * nf).addScaledVector(out, lerp(0.3, 1.35, phone) * nf);
      o.fov = 50; o.roll = (F.ph * 180 / Math.PI) * 0.22;
      this.aim(o, asp, asp < 1 ? 0.1 : 0.32, 0.14);
    } else if (name === 'cockpit') {
      o.pos.set(0, 0.215, 0.05).applyMatrix4(this.K.plane.g.matrixWorld);
      const to = v3.subVectors(mid, o.pos).normalize();
      const dir = v4.copy(F.fw).lerp(to, 0.35).normalize();
      dir.y -= 0.1;
      o.look.copy(o.pos).addScaledVector(dir, 4);
      o.fov = 68; o.roll = (F.ph * 180 / Math.PI) * 0.9;
    } else if (name === 'wing') {
      o.pos.copy(F.p).addScaledVector(out, 1.15 * lerp(1, 2.5, phone)).addScaledVector(UP, 0.22 * nf).addScaledVector(fwh, -0.2);
      o.look.copy(F.p).lerp(mid, 0.62);
      o.look.y = F.p.y + 0.12 + (mid.y - F.p.y) * 0.25;
      o.fov = 46; o.roll = (F.ph * 180 / Math.PI) * 0.12;
    } else if (name === 'orbit' || name === 'wide') {
      const O = this.O, wide = name === 'wide';
      const yaw = L.az + (wide ? 0.75 + O.drift * 0.03 : O.yaw), pit = wide ? lerp(0.36, 0.46, phone) : O.pitch;
      // (Wide stands back far enough for the set to fill the screen's width, a phone's too; the loop may run past it.)
      // (How much room the words leave, eased: a chapter's new words never throw the lens back or in.)
      const room0 = S.lee ? clamp(S.lee.bottom - S.lee.top, 0.35, 1) : 0.6;
      if (this.roomE == null) this.roomE = room0;
      else if (!this.posingPrev && this.roomF !== this.frameN) { this.roomE = lerp(this.roomE, room0, damp(1.2, this.dt || 0.016)); this.roomF = this.frameN; }
      const t36 = Math.tan((36 * Math.PI) / 360), room = this.roomE;
      const fit = Math.max((L.r * 0.95) / (t36 * asp), ((L.yhi - L.ylo) * 1.15) / (2 * t36 * room)) + L.r * 0.5;
      const dist = wide ? Math.max(rr * 2.45, fit) : rr * 2.2 * O.zoom * nf;
      o.pos.set(mid.x + Math.sin(yaw) * Math.cos(pit) * dist, mid.y + Math.sin(pit) * dist, mid.z + Math.cos(yaw) * Math.cos(pit) * dist);
      o.look.copy(mid);
      o.fov = 36;
    } else if (name === 'thru' && this.A.C) {
      // Riding in behind it on its way through: a little back along the way it flies, looking on ahead of it.
      const A = this.A;
      along(A.C, A.s - 0.95 * nf, o.pos).add(A.d); o.pos.y += 0.1;
      along(A.C, A.s + 1.1, o.look).add(A.d);
      o.fov = 64; o.roll = (F.ph * 180 / Math.PI) * 0.18; o.band = 0.6;
    } else if (name === 'thru') {
      // (Just out of a pass: still riding in behind it, the way the pass left it.)
      // (Back along the way it came, as the pass had it, so leaving the pass never moves the lens.)
      const fw = F.fw;
      this.behind(0.95 * nf, o.pos); o.pos.y += 0.1;
      o.look.copy(F.p).addScaledVector(fw, 1.1);
      o.fov = 64; o.roll = (F.ph * 180 / Math.PI) * 0.18; o.band = 0.6;
    } else {
      copyPose(o, this.R);
    }
    // (Never in a card: a view that rides with the plane comes in toward it, gently, until it is clear of every card.
    // Never under the floor.)
    if (name === 'chase' || name === 'wing') {
      let k = 1;
      for (const t of [1, 0.8, 0.62, 0.46, 0.32]) {
        k = t;
        const x = F.p.x + (o.pos.x - F.p.x) * t, y = F.p.y + (o.pos.y - F.p.y) * t, z = F.p.z + (o.pos.z - F.p.z) * t;
        let hit = false;
        for (let i = 0; i < S.used && !hit; i++) {
          const s = S.S[i];
          if (s > 0.05) hit = Math.hypot(S.P[i].x - x, S.P[i].y - y, S.P[i].z - z) < 0.95 * s + 0.3;
        }
        if (!hit) break;
      }
      // (Eased as a spring, in quickly and out slowly, so it never starts or stops with a jolt.)
      const c = this.camIn || (this.camIn = {}), cd = Math.min(this.dt || 0.016, 1 / 24), wv = k < c.k ? 6 : 2;
      const ci = c[name] || (c[name] = { k: 1, v: 0, f: -9 });
      // (The view being left keeps how far in it was: it is on its way out.)
      if (ci.f !== this.frameN && !this.posingPrev) { ci.v += ((k - ci.k) * wv * wv - 2 * wv * ci.v) * cd; ci.k = clamp(ci.k + ci.v * cd, 0.25, 1); ci.f = this.frameN; }
      c.k = ci.k;
      // (Along the line to the plane, the way it looks unchanged: the plane stays where it was on the screen, larger.)
      const mx = (F.p.x - o.pos.x) * (1 - c.k), my = (F.p.y - o.pos.y) * (1 - c.k), mz = (F.p.z - o.pos.z) * (1 - c.k);
      o.pos.x += mx; o.pos.y += my; o.pos.z += mz; o.look.x += mx; o.look.y += my; o.look.z += mz;
    }
    const fl = this.flE + 0.12;
    if (o.pos.y < fl) o.pos.y = fl;
    return o;
  }

  /** The point `dist` back along the way the plane has flown (its marks), into `out`. */
  behind(dist, out) {
    const F = this.F, T = this.trail;
    let x = F.p, left = dist;
    for (let i = T.length - 1; i >= 0; i--) {
      const d = x.distanceTo(T[i]);
      if (d < 1e-6) continue;
      if (d >= left) return out.lerpVectors(x, T[i], left / d);
      left -= d; x = T[i];
    }
    return out.copy(x).addScaledVector(F.fw, -left);
  }

  /**
   * Turn a lens at `o.pos` so the plane sits where it should on the screen: `px` of the way out from the middle (into
   * the half of the screen away from the set, which the lens turns toward), and `py` of the way down. However near,
   * big or high the set, the plane is never pushed off an edge or up under the bar, and on a phone it stays central.
   * (The middle is the middle of the room the words leave: the picture is slid up into it, `room`.)
   */
  aim(o, asp, px, py) {
    const F = this.F, mid = this.mid, t = Math.tan((o.fov * Math.PI) / 360);
    const dx = F.p.x - o.pos.x, dz = F.p.z - o.pos.z, d = Math.max(0.3, Math.hypot(dx, dz));
    const h = Math.atan2(dx, dz), lean = wrap(Math.atan2(mid.x - o.pos.x, mid.z - o.pos.z) - h);
    const nh = h + Math.sign(lean) * Math.min(Math.abs(lean) * 0.6, Math.atan(px * t * asp));
    const e = Math.atan2(F.p.y - o.pos.y, d) + Math.atan(py * t);
    o.look.set(o.pos.x + Math.sin(nh) * d, o.pos.y + Math.tan(e) * d, o.pos.z + Math.cos(nh) * d);
  }

  /**
   * A lens that rides with the plane follows it softly: what it keeps of the plane's every turn is eased, so a flick of
   * the stick turns the picture, never jolts it. (Kept for each view, fresh when that view was not used last frame.)
   */
  soft(name, o, dt) {
    if (name !== 'chase' && name !== 'wing' && name !== 'thru') return;
    const F = this.F, SO = this.soBy || (this.soBy = {});
    const so = SO[name] || (SO[name] = { p: new THREE.Vector3(), l: new THREE.Vector3(), r: 0, f: -9 });
    w1.subVectors(o.pos, F.p); w2.subVectors(o.look, F.p);
    if (so.f !== this.frameN - 1 && so.f !== this.frameN) { so.p.copy(w1); so.l.copy(w2); so.r = o.roll; }
    if (so.f !== this.frameN) {
      const k = name === 'thru' ? 12 : 7;
      so.p.lerp(w1, damp(k, dt)); so.l.lerp(w2, damp(k + 2, dt)); so.r = lerp(so.r, o.roll, damp(6, dt));
      so.f = this.frameN;
    }
    o.pos.copy(F.p).add(so.p); o.look.copy(F.p).add(so.l); o.roll = so.r;
    if (o.pos.y < this.flE + 0.12) o.pos.y = this.flE + 0.12;
  }

  /** Change the way of looking: the lens glides from wherever it is to the new view. */
  useView(name) {
    if (name === this.cur && this.blendK >= 1) return;
    copyPose(this.from, this.V);
    this.prevLive = this.blendK >= 1 && this.cur !== 'cockpit';
    this.prev = this.cur;
    this.cur = name;
    this.blendK = this.w > 0 ? 0 : 1;
    if (name === 'orbit') { const O = this.O, d = v1.subVectors(this.V.pos, this.mid); O.yaw = wrap(Math.atan2(d.x, d.z) - this.L.az); O.pitch = clamp(Math.asin(clamp(d.y / Math.max(1e-3, d.length()), -1, 1)), 0.05, 1.1); O.zoom = clamp(d.length() / (2.2 * (this.L.r + CLEAR)), 0.55, 1.8); }
  }

  /** The menu's View (and V): `auto` is the lens's own cut. */
  setView(name) {
    if (!VIEWS.includes(name)) return;
    this.view = name;
    if (name === 'auto') { this.autoT = 0; this.autoHold = 6; this.useView(AUTO[this.autoI]); }
    else this.useView(name);
  }

  cycleView() {
    const i = (VIEWS.indexOf(this.view) + 1) % VIEWS.length;
    this.setView(VIEWS[i]);
    this.say(NAMES[VIEWS[i]], 1.6);
  }

  /** The lens's own cut: a new chapter opens wide (to see its set grow); after that it goes round, a while on each. */
  autoStep(S, dt) {
    this.autoT += dt;
    this.O.drift += dt;
    const ch = this.story.i;
    if (ch !== this.autoCh) {
      this.autoCh = ch;
      if (this.autoT > 3) { this.autoI = 0; this.cut(S); }
    } else if (this.autoT > this.autoHold) {
      let i = (this.autoI + 1) % AUTO.length;
      if (AUTO[i] === 'cockpit' && S.aspect < 1.2) i = (i + 1) % AUTO.length;   // (a cockpit on a phone shows only the cockpit)
      this.autoI = i;
      this.cut(S);
    }
  }

  cut() {
    this.autoT = 0;
    // (Wide's slow drift round the set runs on: a view being left goes on as it was, see lens.)
    const name = AUTO[this.autoI];
    this.autoHold = name === 'wide' ? 7 : name === 'cockpit' ? 6.5 : 8 + Math.random() * 2;
    this.useView(name);
  }

  // ---------------------------------------------------------------- the rings (an option)

  setRings(on) {
    this.ringsOn = !!on;
    for (const R of this.K.rings) { R.lit = false; R.glow = 0; R.side = 0; }
    this.lit = 0;
    if (on) this.say(`0 of ${RINGS}`, 2.5);
  }

  ringStep(dt) {
    const F = this.F;
    let seen = false;
    for (const R of this.K.rings) {
      const m = R.mesh;
      m.visible = this.ringsOn;
      if (!this.ringsOn) continue;
      seen = true;
      this.loopAt(R.a, m.position);
      this.loopAt(R.a + 0.02, v1);
      v1.sub(m.position).normalize();                                   // the way round: the ring faces along it
      m.quaternion.setFromUnitVectors(v2.set(0, 0, 1), v1);
      m.rotateZ(-0.42);
      // Through it: from one side of it to the other, near its middle.
      v2.subVectors(F.p, m.position);
      const side = Math.sign(v2.dot(v1)), near = v2.length() < RING_R * 0.95;
      if (R.side && side !== R.side && near && !R.lit) {
        R.lit = true; this.lit++;
        if (this.sfx && this.sfx.ui) this.sfx.ui('ring', { n: this.lit - 1 });
        this.say(this.lit >= RINGS ? `All ${RINGS}` : `${this.lit} of ${RINGS}`, 1.8);
        if (this.lit >= RINGS) this.litT = 3;
      }
      R.side = side;
      R.glow = lerp(R.glow, R.lit ? 1 : 0, damp(R.lit ? 6 : 2, dt));
      m.material.emissiveIntensity = R.glow * 1.6;
      m.material.color.setRGB(lerp(0.83, 0.89, R.glow), lerp(0.85, 0.68, R.glow), lerp(0.88, 0.33, R.glow));
    }
    if (this.litT > 0) { this.litT -= dt; if (this.litT <= 0) { for (const R of this.K.rings) R.lit = false; this.lit = 0; } }
    if (!seen) for (const R of this.K.rings) R.mesh.visible = false;
  }

  // ---------------------------------------------------------------- the words under the plane, and the stick

  say(text, sec) {
    this.tagText = text;
    this.tagT = sec;
    if (text) this.tag.textContent = text;
  }

  tagStep(S, dt) {
    this.tagT -= dt;
    const on = this.tagT > 0 && !!this.tagText && this.w > 0.6 && this.live;
    if (on) {
      const F = this.F, p = S.project(F.p.x, F.p.y - 0.12, F.p.z, this.scr || (this.scr = {}));
      const W = S.w_ || innerWidth, H = S.h_ || innerHeight;
      if (p.behind || p.y < 60 || p.y > H - 120) { this.tag.classList.remove('on'); return; }
      const x = clamp(p.x, 90, W - 90), y = clamp(p.y + 22, 70, H - 110);
      this.tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translateX(-50%)`;
    }
    this.tag.classList.toggle('on', on);
  }

  // ---------------------------------------------------------------- hands

  bindInput() {
    const mine = (e) => {
      if (!this.live || this.paused || !e.target || !e.target.closest) return false;
      if (!e.target.closest('#story') || e.target.closest('button, a, input, textarea, [data-act], .reel-chrome, .slash-menu, .dive, .sheet-backdrop')) return false;
      if (this.story.diving || this.story.overlay || this.story.atIndex) return false;
      return true;
    };
    this.onDown = (e) => {
      if (this.drag || !mine(e)) return;
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.stopPropagation();
      this.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, orbit: this.cur === 'orbit' };
    };
    this.onMove = (e) => {
      const D = this.drag;
      if (!D || e.pointerId !== D.id) return;
      e.stopPropagation();
      const mx = e.clientX - D.x, my = e.clientY - D.y;
      D.x = e.clientX; D.y = e.clientY;
      if (!D.moved && Math.hypot(D.x - D.x0, D.y - D.y0) > 12) {
        D.moved = true;
        if (!D.orbit) { this.stick.style.transform = `translate3d(${D.x0}px, ${D.y0}px, 0)`; this.stick.classList.add('on'); this.tipDone(0); }
      }
      if (!D.moved) return;
      if (D.orbit) {
        const O = this.O;
        O.yaw = O.yaw - mx * 0.006; O.pitch = clamp(O.pitch + my * 0.004, 0.02, 1.15);
        return;
      }
      // (A finger from where it went down: right turns right, up climbs; the dot shows how far, the ring the most.)
      const R = 38, ox = clamp(D.x - D.x0, -R * 1.85, R * 1.85), oy = clamp(D.y - D.y0, -R * 1.85, R * 1.85);
      this.I.x = clamp(ox / 70, -1, 1); this.I.y = clamp(-oy / 70, -1, 1);
      const n = Math.min(1, Math.hypot(ox, oy) / (R * 1.85)), a = Math.atan2(oy, ox);
      this.stick.firstChild.style.transform = `translate3d(${(Math.cos(a) * n * R).toFixed(1)}px, ${(Math.sin(a) * n * R).toFixed(1)}px, 0)`;
    };
    this.onUp = (e) => {
      const D = this.drag;
      if (!D || e.pointerId !== D.id) return;
      e.stopPropagation();
      this.drag = null;
      this.I.x = this.I.y = 0;
      this.stick.classList.remove('on');
      if (D.moved && !D.orbit) this.tipDone(1);
      if (e.type === 'pointerup' && !D.moved && performance.now() - D.t < 420) {
        // Two quick taps in one place: back to the regular view (what the first put up goes with the plane).
        const now = performance.now(), L = this.lastTap;
        if (L && now - L.t < 340 && Math.hypot(e.clientX - L.x, e.clientY - L.y) < 44) {
          this.lastTap = null;
          this.clearPops();
          this.onLeave();
          return;
        }
        this.lastTap = { t: now, x: e.clientX, y: e.clientY };
        // (The stage never saw this finger, the flight had it: it is told where it is for the tap, as its own would be.)
        const P = this.S.ptr;
        P.on = true; P.px = e.clientX; P.py = e.clientY;
        this.story.tap(e.clientX, e.clientY);
        this.mark(e.clientX, e.clientY);
        if (e.pointerType === 'touch') P.on = false;
        this.tipDone(2);
      }
    };
    this.onKey = (e) => {
      if (!this.live || this.paused || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      if (this.story.overlay || this.story.diving || document.querySelector('.sheet-backdrop, .slash-menu.open, .ask.on')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'w' || k === 'a' || k === 's' || k === 'd') { e.preventDefault(); e.stopImmediatePropagation(); this.keys.add(k); this.tipDone(0); }
      else if (k === 'v') { e.preventDefault(); e.stopImmediatePropagation(); this.cycleView(); }
      else if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.onLeave(); }
    };
    this.onKeyUp = (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (this.keys.delete(k)) { e.stopImmediatePropagation(); if (!this.keys.size) this.tipDone(1); }
    };
    this.onWheel = (e) => {
      if (this.cur !== 'orbit' || !mine(e)) return;
      e.preventDefault();
      this.O.zoom = clamp(this.O.zoom * Math.exp(e.deltaY * 0.0012), 0.55, 1.8);
    };
    this.onBlur = () => this.letGo();
    window.addEventListener('pointerdown', this.onDown, true);
    window.addEventListener('pointermove', this.onMove, true);
    window.addEventListener('pointerup', this.onUp, true);
    window.addEventListener('pointercancel', this.onUp, true);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('wheel', this.onWheel, { capture: true, passive: false });
    window.addEventListener('blur', this.onBlur);
  }

  /** Hands off: the stick back to the middle. */
  letGo() {
    this.drag = null; this.keys.clear(); this.I.x = this.I.y = 0;
    this.stick.classList.remove('on');
  }

  // ---------------------------------------------------------------- the menu

  /** The reel's own menu, with the ways to look, the rings, Travel to Story and the way out. */
  menu() {
    const m = this.story.menuModel();
    const items = VIEWS.map((id) => ({ label: NAMES[id], on: this.view === id, fn: () => this.setView(id) }));
    items.push({ label: this.ringsOn ? 'No rings' : 'Rings', sep: true, to: VIEWS.indexOf(this.view), fn: () => this.setRings(!this.ringsOn) });
    m.chips = { kicker: 'View', open: true, items };
    // (aloft party: in someone's plane, or into one: everyone in one plane watches the same flight)
    const AP = this.party && this.live ? this.party : null;
    const ride = AP ? (AP.ride ? [{ label: 'Fly your own plane', hint: `Out of ${AP.pilot}'s`, fn: () => AP.rideIn(null) }]
      : AP.pilots().slice(0, 3).map((q) => ({ label: `Ride with ${q.name}`, hint: 'In one plane', fn: () => AP.rideIn(q.id) }))) : [];
    m.actions = [
      ...ride,
      ...(this.onStory ? [{ label: 'Travel to Story', hint: 'Jump and glide down', gold: !ride.length, fn: () => this.onStory() }] : []),
      ...m.actions.map((a) => ({ ...a, gold: false })),
    ];
    const sfx = this.sfx;
    m.links = [
      ...(sfx && typeof sfx.toggle === 'function' ? [{ label: sfx.on ? 'Sound off' : 'Sound on', fn: () => sfx.toggle() }] : []),
      { label: 'Leave Spatial', fn: () => this.onLeave() },
    ];
    const pause = m.pause;
    m.pause = (on) => { this.paused = !!on; if (on) this.letGo(); if (pause) pause(on); };
    return m;
  }
}
