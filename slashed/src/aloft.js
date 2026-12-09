// Slashed — Spatial on a flat screen: a flight over the reel.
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
import { TAU, clamp, lerp, damp, smooth } from './kit.js';
import { PAPER as C } from './rails.js';
import { figure, posed } from './walker.js';
import { LEAN, SQ, HY, HZ, HIP, KNEE, ANK, SW, OUT, ELB, WIND, NP } from './cast.js';
import { paperKit, plane, bakePlane } from './plane.js';

const PS = 0.42;                 // the plane, against the mountain flight's: a span of 0.71 (a card is 1.59 across)
const CLEAR = 1.05;              // how far outside the set the loop runs
const LAP = 15;                  // seconds round, about: slow across the front (0.75), quicker round the back (1.45)
const TURN = 1.25, CLIMB = 0.85; // the most the stick turns and climbs it, a second
const IDLE = 3, HAND_IN = 0.35, HAND_OUT = 1.6;   // the autopilot: back after IDLE s without a hand, in that long
const ENTER = 1.6, LEAVE = 1.3, BLEND = 1.8;      // the lens out of the reel, back into it, from one view to the next
const VIEWS = ['auto', 'chase', 'cockpit', 'wing', 'reel', 'orbit'];
const NAMES = { auto: 'Auto', chase: 'Chase', cockpit: 'Cockpit', wing: 'Wing', reel: 'Reel', orbit: '360', wide: 'Wide' };
// The lens's own cut: each chapter opens wide, to see the set grow; then round the plane, and back to the reel's frame.
const AUTO = ['wide', 'chase', 'wing', 'reel', 'chase', 'cockpit'];
const RINGS = 6, RING_R = 0.62;

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smoother = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const pose = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, roll: 0, band: 1 });
const copyPose = (o, a) => { o.pos.copy(a.pos); o.look.copy(a.look); o.fov = a.fov; o.roll = a.roll; o.band = a.band; return o; };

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
  const h = ha + wrap(hb - ha) * s, e = lerp(ea, eb, s), r = Math.exp(lerp(Math.log(ra), Math.log(rb), s));
  out.pos.set(m.x + Math.sin(h) * Math.cos(e) * r, m.y + Math.sin(e) * r, m.z + Math.cos(h) * Math.cos(e) * r);
  out.look.lerpVectors(a.look, b.look, s);
  out.fov = lerp(a.fov, b.fov, s); out.roll = lerp(a.roll, b.roll, s); out.band = lerp(a.band, b.band, s);
  return out;
}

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
      const m = new THREE.MeshStandardMaterial({ color: 0xd3d8e0, metalness: 0.9, roughness: 0.28, emissive: 0xe2ad55, emissiveIntensity: 0 });
      const mesh = new THREE.Mesh(geo, m);
      mesh.scale.set(RING_R * 0.78, RING_R, RING_R);
      mesh.visible = false;
      K.root.add(mesh);
      K.rings.push({ mesh, a: ((i + 0.5) / RINGS) * TAU, lit: false, glow: 0, side: 0 });
    }
    K.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    for (const R of K.rings) R.mesh.castShadow = false;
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
    K.fig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.pose = new Float32Array(NP);
  }

  ui() {
    this.tag = document.createElement('div');
    this.tag.className = 'aloft-tag';
    this.tag.setAttribute('aria-live', 'polite');
    this.stick = document.createElement('div');
    this.stick.className = 'aloft-stick';
    this.stick.innerHTML = '<i></i>';
    document.body.append(this.tag, this.stick);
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
    this.say(matchMedia('(pointer: coarse)').matches ? 'Drag to fly · Tap the set' : 'Drag to fly · Tap the set · V to look', 6);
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
  }

  // ---------------------------------------------------------------- each frame (scene.js calls it after the reel's lens)

  lens(S, dt) {
    if (!this.attached) return;
    this.dt = dt;
    // (A frame lent to a film, the share sheet's: the reel's own lens, as it was cut.)
    if (S.lent) { if (S.camera.fov !== this.fov0) { S.camera.fov = this.fov0; S.camera.updateProjectionMatrix(); } return; }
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
        if ((off && this.goneT > 0.6) || this.goneT > 3.5) { this.detach(); return; }
      }
    }
    const k = smoother(this.w);

    this.measT -= dt;
    if (this.measT <= 0) { this.measT = 0.25; this.measure(S); }
    const L = this.L, T = this.T, e = damp(1.1, dt);
    L.c.lerp(T.c, e); L.az += wrap(T.az - L.az) * e; L.r = lerp(L.r, T.r, e); L.ylo = lerp(L.ylo, T.ylo, e); L.yhi = lerp(L.yhi, T.yhi, e);
    const mid = this.mid || (this.mid = new THREE.Vector3());
    mid.set(L.c.x, (L.ylo + L.yhi) / 2, L.c.z);

    this.fly(S, dt);
    this.place(dt);
    if (this.ringsOn || this.K.rings[0].mesh.visible) this.ringStep(dt);

    // ---- the lens: the view (eased from the last), and the reel's own frame eased into it
    if (this.view === 'auto' && this.live) this.autoStep(S, dt);
    this.viewPose(S, this.cur, this.P);
    if (this.blendK < 1) {
      this.blendK = Math.min(1, this.blendK + dt / BLEND);
      arc(this.from, this.P, smoother(this.blendK), mid, this.V);
    } else copyPose(this.V, this.P);
    const o = arc(R, this.V, k, mid, this.out);
    S.camPos.copy(o.pos); S.camLook.copy(o.look); S.camRoll = o.roll;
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
    const B = this.box.makeEmpty(), part = this.part || (this.part = new THREE.Box3());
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
    const L = this.L, b = (1 - Math.cos(a)) / 2, s = b * b * (3 - 2 * b);
    const r = L.r + CLEAR + (0.25 * L.r + 0.6) * s;
    const yF = lerp(L.ylo, L.yhi, 0.38), yB = L.yhi + 0.5 + 0.15 * L.r;
    const h = L.az + a;
    return out.set(L.c.x + Math.sin(h) * r, lerp(yF, yB, s), L.c.z + Math.cos(h) * r);
  }

  /** The plane: on its loop by itself, in a hand while there is one, away out of the frame once Spatial is left. */
  fly(S, dt) {
    const F = this.F, L = this.L, I = this.I;
    F.t += dt;
    const ix = clamp(I.x + (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0), -1, 1);
    const iy = clamp(I.y + (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0), -1, 1);
    const hand = this.live && !this.paused && ((this.drag && this.drag.moved && !this.drag.orbit) || this.keys.size > 0);
    F.idle = hand ? 0 : F.idle + dt;
    const off = !this.live;
    F.auto = clamp(F.auto + (off || F.idle > IDLE ? dt / HAND_OUT : -dt / HAND_IN));
    F.sx = lerp(F.sx, hand ? ix : 0, damp(7, dt)); F.sy = lerp(F.sy, hand ? iy : 0, damp(7, dt));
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
      const bound = 2.6 * rr;
      if (hd > bound) {
        const back = Math.atan2(F.p.x - L.c.x, F.p.z - L.c.z);   // (facing the middle: fw = -(out))
        tx = lerp(tx, clamp(-wrap(back - F.psi) * 1.4, -1, 1), smooth(bound, bound * 1.25, hd));
      }
      const inR = L.r + 0.3, top = L.yhi + 0.35;
      if (hd < inR + 0.9 && F.p.y < top) ty = Math.max(ty, smooth(inR + 0.9, inR, hd) * 0.95);
      const ce = L.yhi + 3.5;
      if (F.p.y > ce - 1) ty = Math.min(ty, -smooth(ce - 1, ce, F.p.y) * 0.95);
    }
    const fl = Math.max(this.floorY, L.ylo - 0.8) + 0.3;
    if (F.p.y < fl + 0.6) ty = Math.max(ty, smooth(fl + 0.6, fl, F.p.y) * 0.95);
    // ---- and round any card in its way, hand or no hand: a set's cards can reach out past the loop (the Volume
    // streams fall across the back of it). It looks a second and a bit ahead, and turns or climbs off the nearest.
    if (!off) {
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
        tx = clamp(tx + Math.sign(side || 1) * u * 1.4 * Math.min(1, Math.abs(side) * 2 + 0.3), -1, 1);
        ty = clamp(ty + Math.sign(up) * u * 1.6, -1, 1);
      }
    }

    F.psi = wrap(F.psi - tx * TURN * dt);
    F.th = clamp(F.th + ty * CLIMB * dt, -0.6, 0.6);
    if (Math.abs(ty) < 0.05) F.th += -F.th * damp(0.9, dt) * (1 - w);
    F.phV += ((-tx * 0.75 - F.ph) * 32 - F.phV * 9.5) * dt;
    F.ph += F.phV * dt;
    this.stX = tx; this.stY = ty;

    // ---- its pace: the lap's, slower across the front (slower still while something is kept), and in from afar quicker
    const b = (1 - Math.cos(a)) / 2, s = b * b * (3 - 2 * b);
    const pace = lerp(this.story.pin ? 0.6 : 0.75, 1.45, s);
    let want = (TAU / LAP) * pace * (rr + (0.25 * L.r + 0.6) * s) - Math.sin(F.th) * 0.5;
    want += clamp((hd - rr * 1.15) * 0.5, 0, 3.5);
    if (off) want = Math.max(want, 4.5);
    F.speed = lerp(F.speed, want, damp(1.3, dt));
    const fw = F.fw.set(-Math.sin(F.psi) * Math.cos(F.th), Math.sin(F.th), -Math.cos(F.psi) * Math.cos(F.th));
    F.p.addScaledVector(fw, F.speed * dt);
    // (And if a hand has put it against the set anyway, it is held outside: it slides round, never through. So with a
    // card that has come at it.)
    if (!off) {
      const inR = L.r + 0.2, h2 = Math.hypot(F.p.x - L.c.x, F.p.z - L.c.z);
      if (h2 < inR && F.p.y < L.yhi + 0.25 && h2 > 1e-3) { const k = inR / h2; F.p.x = L.c.x + (F.p.x - L.c.x) * k; F.p.z = L.c.z + (F.p.z - L.c.z) * k; }
      for (let i = 0; i < S.used; i++) {
        const s = S.S[i];
        if (!(s > 0.05)) continue;
        const P = S.P[i], c = 0.95 * s + 0.4, d = F.p.distanceTo(P);
        if (d < c && d > 1e-3) F.p.sub(P).multiplyScalar(c / d).add(P);
      }
    }
    F.p.y = Math.max(F.p.y, fl);
  }

  /** The plane and its pilot where the flight has them. */
  place(dt) {
    const F = this.F, PL = this.K.plane, tx = this.stX || 0, ty = this.stY || 0;
    PL.g.position.copy(F.p);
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

  // ---------------------------------------------------------------- the ways to look

  /** Where view `name` puts the lens now, into `o`. */
  viewPose(S, name, o) {
    const F = this.F, L = this.L, mid = this.mid, asp = S.aspect || 1;
    // (An upright phone sees little to either side: every view stands a little further off there.)
    const phone = asp < 1 ? clamp((1 - asp) / 0.55) : 0, nf = lerp(1, 1.9, phone);
    const fwh = v1.set(-Math.sin(F.psi), 0, -Math.cos(F.psi));
    const out = v2.set(F.p.x - L.c.x, 0, F.p.z - L.c.z);
    if (out.lengthSq() < 1e-6) out.set(Math.sin(L.az), 0, Math.cos(L.az)); else out.normalize();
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
      const t36 = Math.tan((36 * Math.PI) / 360), room = S.lee ? clamp(S.lee.bottom - S.lee.top, 0.35, 1) : 0.6;
      const fit = Math.max((L.r * 0.95) / (t36 * asp), ((L.yhi - L.ylo) * 1.15) / (2 * t36 * room)) + L.r * 0.5;
      const dist = wide ? Math.max(rr * 2.45, fit) : rr * 2.2 * O.zoom * nf;
      o.pos.set(mid.x + Math.sin(yaw) * Math.cos(pit) * dist, mid.y + Math.sin(pit) * dist, mid.z + Math.cos(yaw) * Math.cos(pit) * dist);
      o.look.copy(mid);
      o.fov = 36;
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
      const c = this.camIn || (this.camIn = { k: 1 });
      c.k += (k - c.k) * (k < c.k ? damp(5, this.dt || 0.016) : damp(1.2, this.dt || 0.016));
      // (Along the line to the plane, the way it looks unchanged: the plane stays where it was on the screen, larger.)
      const mx = (F.p.x - o.pos.x) * (1 - c.k), my = (F.p.y - o.pos.y) * (1 - c.k), mz = (F.p.z - o.pos.z) * (1 - c.k);
      o.pos.x += mx; o.pos.y += my; o.pos.z += mz; o.look.x += mx; o.look.y += my; o.look.z += mz;
    }
    const fl = this.floorY + 0.12;
    if (o.pos.y < fl) o.pos.y = fl;
    return o;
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

  /** Change the way of looking: the lens glides from wherever it is to the new view. */
  useView(name) {
    if (name === this.cur && this.blendK >= 1) return;
    copyPose(this.from, this.V);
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
    this.O.drift = 0;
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
        if (this.sfx && this.sfx.ui) this.sfx.ui('open');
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
        if (!D.orbit) { this.stick.style.transform = `translate3d(${D.x0}px, ${D.y0}px, 0)`; this.stick.classList.add('on'); }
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
      if (e.type === 'pointerup' && !D.moved && performance.now() - D.t < 420) {
        // (The stage never saw this finger, the flight had it: it is told where it is for the tap, as its own would be.)
        const P = this.S.ptr;
        P.on = true; P.px = e.clientX; P.py = e.clientY;
        this.story.tap(e.clientX, e.clientY);
        if (e.pointerType === 'touch') P.on = false;
      }
    };
    this.onKey = (e) => {
      if (!this.live || this.paused || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      if (this.story.overlay || this.story.diving || document.querySelector('.sheet-backdrop, .slash-menu.open, .ask.on')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'w' || k === 'a' || k === 's' || k === 'd') { e.preventDefault(); e.stopImmediatePropagation(); this.keys.add(k); }
      else if (k === 'v') { e.preventDefault(); e.stopImmediatePropagation(); this.cycleView(); }
      else if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.onLeave(); }
    };
    this.onKeyUp = (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (this.keys.delete(k)) e.stopImmediatePropagation();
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
    m.actions = [
      ...(this.onStory ? [{ label: 'Travel to Story', hint: 'Jump and glide down', gold: true, fn: () => this.onStory() }] : []),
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
