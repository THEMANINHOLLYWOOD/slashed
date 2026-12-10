// Wrapped — the party in Spatial (aloft.js, the flight over the reel). Everyone in the party who is in Spatial at the
// same chapter flies their own plane round its set, and on everyone else's screen there it is: the same paper plane,
// solid, with their name over it in their ink. They come in from far out, flying, and join the loop.
//
// Fly into someone and both planes pop apart into little bricks, the way a toy does when it is dropped; shoot someone
// and theirs does. A moment later you are flying again, in a fresh plane coming in from out past the loop, and the lens
// glides after it. For a breath after that nothing can hit you. The one button for it shows only while someone is in
// front of you (Space too, on a keyboard), and glows the first time it does.
//
// Tap someone's name and you are behind them: a short glide, the plane put on their tail.
//
// What goes to the others, ten times a second and only to the party in Spatial: which chapter, where you are against
// the middle of its set, your heading, and whether you are down. A hit goes to whoever was hit, and a crash to all.
// Never a figure, a merchant or a wire.
//
// Removable: this file, and the lines marked "aloft party" in aloft.js and flight.css.

import * as THREE from 'three';
import { clamp, lerp, damp } from './kit.js';
import { party, INKS } from './together.js';
import { coach } from './coach.js';
import { ic } from './icons.js';

const BEAT = 0.1;               // where you are, ten times a second
const STALE = 2;                // not heard from for this long: they have gone
const HIT_R = 0.3;              // a shot this near a plane hits it
const BUMP_R = 0.4;             // two planes this near have flown into each other
const DOWN = 1.35;              // seconds in pieces before you are flying again
const SAFE = 2.6;               // and after that, this long that nothing can hit you
const SIGHT = 0.34, RANGE = 7;  // someone this far off your nose, and this near: the button shows
const SHOT_V = 12, SHOT_LIFE = 0.6, RATE = 0.09;
const BRICKS = 72, STUDS = 2;   // bricks in the air at once, and studs on each
const ENTRY = 3.5;              // after coming into Spatial, this long that nothing can hit you
const GLIDE = 0.8;              // seconds to someone's tail, their name tapped
const MOST = 12;
const RIDE_IN = 2;              // seconds for your plane to slip into the leader's, riding in one plane
const BIG = 1.6;                // the one plane everyone rides in is this much bigger

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const DUMMY = new THREE.Object3D(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fwOf = (psi, th, out) => out.set(-Math.sin(psi) * Math.cos(th), Math.sin(th), -Math.cos(psi) * Math.cos(th));
const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, a, b) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, a, b) : 0; };
const ease5 = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const PAPER = ['#e4e7ee', '#26282d', '#474c57', '#c9cfda', '#f4f5f8'];

/** Into v3: the nearest point to `p` on the segment a…b, and back its distance. */
function segDist(p, a, b) {
  v3.subVectors(b, a);
  const L = v3.lengthSq(), t = L > 1e-9 ? clamp(v2.subVectors(p, a).dot(v3) / L) : 0;
  v3.multiplyScalar(t).add(a);
  return v3.distanceTo(p);
}

export class AloftParty {
  /** `A`: the flight over the reel (aloft.js). `T()`: the party, if there is one (together.js; tests pass their own). */
  constructor(A, T = party) {
    this.A = A;
    this.Tf = T;
    this.them = new Map();
    this.beatT = 0;
    this.down = null;            // you, in pieces: { t }
    this.safe = 0; this.blinkT = 0;
    this.glide = null;
    this.firing = false; this.fireT = 0;
    this.shots = [];
    this.bricks = [];
    this.root = new THREE.Group();
    this.root.name = 'aloft party';
    this.msg = { t: 'ap', c: 0, p: [0, 0, 0], a: [0, 0, 0], s: 0, d: 0, h: 0, r: 0, b: 0 };
    // Riding in one plane: whose (`ride`, their id), how far in (`rideK`), and how big yours is shown (`bigK`, eased).
    this.ride = null; this.rideK = 0; this.rideFrom = null; this.lost = 0; this.bigK = 0;
    this.build();
    this.ui();
    this.heard = false;
  }

  /** Into Spatial: a breath in which nothing can hit you (everyone the party sends in comes in at once, side by side). */
  enter() {
    this.safe = Math.max(this.safe, ENTRY); this.beatT = 0;
    // (Sent in to ride in the leader's plane: together.js says whose, as it sends you in.)
    const T = this.T;
    this.ride = T && T.rideWith ? T.rideWith : null;
    if (T) T.rideWith = null;
    this.rideK = 0; this.rideFrom = null; this.lost = 0;
  }

  /** Into someone's plane (their id), or back into your own (null). */
  rideIn(id) {
    if (id === this.ride) return;
    this.ride = id || null; this.rideK = 0; this.rideFrom = null; this.lost = 0;
    if (!id) { const F = this.A.F; F.idle = 99; F.auto = 1; }
    if (this.A.letGo) this.A.letGo();
  }

  /** Who is flying a plane here that you could ride in: [{ id, name }]. */
  pilots() {
    const out = [];
    for (const P of this.them.values()) if (P.u > 0.5 && !P.rider && !P.down && P.id !== this.ride) out.push({ id: P.id, name: P.name || 'them' });
    return out;
  }

  /** The name of whoever's plane you are riding in ('' when it is your own). */
  get pilot() { const P = this.ride && this.them.get(this.ride); return this.ride ? (P && P.name) || 'them' : ''; }

  /** How much bigger your plane is shown: the one plane everyone is riding in. */
  get big() { return 1 + (BIG - 1) * ease5(this.bigK); }

  get T() { const t = this.Tf(); return t && t.on ? t : null; }

  build() {
    // Shots: short streaks of light.
    const sg = new THREE.BoxGeometry(0.016, 0.016, 0.15);
    this.shotMesh = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }), 48);
    this.shotMesh.count = 0; this.shotMesh.frustumCulled = false;
    // Bricks: a block and its two studs, each in one of the plane's papers or its flyer's ink.
    const bg = new THREE.BoxGeometry(0.07, 0.04, 0.07), tg = new THREE.CylinderGeometry(0.012, 0.012, 0.014, 10);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0 });
    this.brickMesh = new THREE.InstancedMesh(bg, mat, BRICKS);
    this.studMesh = new THREE.InstancedMesh(tg, mat, BRICKS * STUDS);
    for (const m of [this.brickMesh, this.studMesh]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.brickMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BRICKS * 3), 3);
    this.studMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BRICKS * STUDS * 3), 3);
    this.root.add(this.shotMesh, this.brickMesh, this.studMesh);
  }

  ui() {
    const b = this.fire = document.createElement('button');
    b.type = 'button';
    b.className = 'ap-fire';
    b.setAttribute('aria-label', 'Shoot');
    b.innerHTML = ic('crosshair');
    const down = (e) => { e.preventDefault(); e.stopPropagation(); this.firing = true; this.fireT = 0; try { b.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } };
    const up = (e) => { e.stopPropagation(); this.firing = false; };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    this.onKey = (e) => {
      if (e.key !== ' ' || !this.A.live || (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]'))) return;
      if (!this.canShoot()) return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.firing = e.type === 'keydown';
    };
    addEventListener('keydown', this.onKey, true);
    addEventListener('keyup', this.onKey, true);
    document.body.appendChild(b);
  }

  // ---------------------------------------------------------------- what the others say

  /** together.js, a message in the reel's world. */
  hear(m, from) {
    if (!m || typeof m !== 'object' || !from || !this.A.live) return;
    const T = this.T;
    if (!T || (T.sees && !T.sees(from))) return;
    if (m.t === 'ap') {
      let P = this.them.get(from);
      if (!P) { if (this.them.size >= MOST) return; P = this.player(from); }
      const at = P.at;
      at.c = num(m.c, -1, 999) | 0;
      at.p.set(num(m.p && m.p[0], -60, 60), num(m.p && m.p[1], -60, 60), num(m.p && m.p[2], -60, 60));
      at.psi = num(m.a && m.a[0], -10, 10); at.th = num(m.a && m.a[1], -2, 2); at.ph = num(m.a && m.a[2], -3, 3); at.s = num(m.s, 0, 20);
      const d = !!m.d;
      if (d) P.sawDown = true;
      if (d && !P.down && P.u > 0.5) this.popThem(P);                                    // (their word that they went, if the crash never came)
      // (back: a fresh plane, in from far out; though a word from before they went to pieces brings nothing back)
      if (P.down && !d && (P.sawDown || this.now() - P.downAt > DOWN + 0.8)) { P.down = false; P.u = 0; P.show.ok = false; P.safe = SAFE; }
      P.downHeard = P.down || d;
      P.hand = !!m.h;
      P.rider = !!m.r; P.cap = !!m.b;
      if (!P.name && T.person) { const q = T.person(from); if (q) { P.name = String(q.name || '').split(' ')[0]; P.ink = INKS[q.ink] || INKS[0]; P.tag.textContent = P.name || '·'; P.tag.style.setProperty('--c', P.ink.join(', ')); } }
      at.t = performance.now(); at.ok = true; P.seen = this.now();
      return;
    }
    if (m.t === 'ah') { if (this.hittable()) this.crash(); return; }                        // you were hit
    if (m.t === 'ab') {                                                                     // someone went to pieces
      const P = this.them.get(from);
      if (P && !P.down) this.popThem(P);
      if (m.w && m.w === (T && T.id) && this.hittable()) this.crash(true);                  // (you were the one they flew into)
    }
  }

  now() { return performance.now() / 1000; }

  player(id) {
    const T = this.T, p = T && T.person ? T.person(id) : null;
    const PL = this.A.K.plane;
    if (PL.prop && !PL.prop.name) PL.prop.name = 'prop';
    const g = PL.g.clone(true);
    g.visible = false;
    this.root.add(g);
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.className = 'ap-tag';
    tag.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.toThem(id); });
    document.body.appendChild(tag);
    const P = {
      id, g, tag, name: '', ink: INKS[0], u: 0, down: false, downHeard: false, safe: ENTRY, hand: false, seen: this.now(),
      at: { c: -1, p: new THREE.Vector3(), psi: 0, th: 0, ph: 0, s: 0, t: 0, ok: false },
      show: { p: new THREE.Vector3(), psi: 0, th: 0, ph: 0, ok: false },
    };
    if (p) { P.name = String(p.name || '').split(' ')[0]; P.ink = INKS[p.ink] || INKS[0]; }
    tag.textContent = P.name || '·';
    tag.style.setProperty('--c', P.ink.join(', '));
    this.them.set(id, P);
    return P;
  }

  drop(id) {
    const P = this.them.get(id);
    if (!P) return;
    this.root.remove(P.g);
    P.tag.remove();
    this.them.delete(id);
  }

  // ---------------------------------------------------------------- each frame (aloft.js `lens`, after the plane)

  /** Whether the flight should leave the plane where it is this frame (in pieces, or on its way to someone). */
  hold(dt) {
    if (this.down) return true;
    if (this.glide) return this.glideStep(dt);
    if (this.ride) return this.rideStep(dt);
    return false;
  }

  step(S, dt) {
    const A = this.A, T = this.T, F = A.F, L = A.L;
    if (!this.root.parent) A.K.root.add(this.root);
    if (T && this.listening !== T) { this.listening = T; T.listen('reel', (m, from) => this.hear(m, from)); }
    const live = !!T && A.live;
    const ch = A.story.i, now0 = this.now();
    this.safe = Math.max(0, this.safe - dt); this.blinkT = Math.max(0, this.blinkT - dt);
    if (T) A.lane = this.ride ? 0 : this.laneOf(T);
    // Carrying anyone (they say they ride, and yours is the plane flying here): yours is the one big plane.
    let carry = false;
    for (const P of this.them.values()) if (P.rider && now0 - P.seen < STALE) carry = true;
    this.carrying = carry && !this.ride;
    this.bigK = clamp(this.bigK + ((this.ride && this.rideK > 0.5) || this.carrying ? dt / 1.2 : -dt / 1.2));
    // You, in pieces: then a fresh plane, in from far out.
    if (this.down) { this.down.t += dt; if (this.down.t >= DOWN) this.respawn(); }
    // ---- where you are, for the others
    if (live && (this.beatT -= dt) <= 0) {
      this.beatT = BEAT;
      const M = this.msg;
      M.c = ch; M.p[0] = r3(F.p.x - L.c.x); M.p[1] = r3(F.p.y - L.c.y); M.p[2] = r3(F.p.z - L.c.z);
      M.a[0] = r3(F.psi); M.a[1] = r3(F.th); M.a[2] = r3(F.ph); M.s = r3(F.speed); M.d = this.down ? 1 : 0; M.h = this.flown() ? 1 : 0;
      M.r = this.ride ? 1 : 0; M.b = this.carrying ? 1 : 0;
      T.send('reel', M);
    }
    // ---- the others: eased after where they last said they were, a little ahead of it
    const now = this.now(), W = S.w_ || innerWidth, H = S.h_ || innerHeight;
    let target = null, tBest = Infinity;
    const fw = fwOf(F.psi, F.th, new THREE.Vector3());
    for (const P of [...this.them.values()]) {
      if (!live || now - P.seen > STALE) { P.u = Math.max(0, P.u - dt / 0.4); if (P.u === 0) { this.drop(P.id); continue; } }
      P.safe = Math.max(0, P.safe - dt);
      const here = live && P.at.ok && P.at.c === ch && !P.down && !P.downHeard && now - P.seen < STALE && A.w > 0.6;
      const A2 = P.at, S2 = P.show;
      const ahead = Math.min(0.25, (performance.now() - A2.t) / 1000);
      v1.copy(A2.p).add(L.c).addScaledVector(fwOf(A2.psi, A2.th, v2), A2.s * ahead);
      if (!S2.ok) {
        // (In from far out: a few lengths back along their way and up, so they fly into the picture.)
        S2.p.copy(v1).addScaledVector(fwOf(A2.psi, A2.th, v2), -4.5); S2.p.y += 1.4;
        S2.psi = A2.psi; S2.th = A2.th; S2.ph = A2.ph; S2.ok = true; P.inT = 0;
      }
      P.inT = (P.inT || 0) + dt;
      const k = damp(P.inT < 1.6 ? 2.6 : 9, dt);
      S2.p.lerp(v1, k); S2.psi += wrap(A2.psi - S2.psi) * k; S2.th = lerp(S2.th, A2.th, k); S2.ph = lerp(S2.ph, A2.ph, k);
      P.u = clamp(P.u + (here ? dt / 0.5 : -dt / 0.35));
      const g = P.g;
      // (Riders are inside a plane: theirs is not shown. Nor is the one you ride in, once yours is in it: yours is it.)
      const inside = P.rider || (this.ride === P.id && this.rideK >= 1);
      g.visible = !inside && P.u > 0.01 && (P.safe <= 0 || Math.floor(P.safe * 12) % 2 === 0);
      g.position.copy(S2.p);
      g.rotation.set(S2.th, S2.psi, S2.ph, 'YXZ');
      g.scale.setScalar((A.K.plane.g.scale.x / this.big) * (P.cap || this.ride === P.id ? BIG : 1) * (0.35 + 0.65 * ease5(P.u)));
      const prop = g.getObjectByName && g.getObjectByName('prop');
      if (prop) prop.rotation.z += dt * 50;
      // their name over them
      const p = S.project(S2.p.x, S2.p.y + 0.22, S2.p.z, P.scr || (P.scr = {}));
      const on = !P.rider && P.u > 0.5 && !p.behind && p.x > -40 && p.x < W + 40 && p.y > 50 && p.y < H - 60;
      if (on !== P.tagOn) { P.tagOn = on; P.tag.classList.toggle('on', on); }
      if (on) P.tag.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (!here || P.u < 0.9 || P.rider || this.ride) continue;
      // in your sights?
      v2.subVectors(S2.p, F.p);
      const d = v2.length();
      if (d > 1e-3 && d < RANGE && !this.down) {
        const ang = Math.acos(clamp(v2.dot(fw) / d, -1, 1));
        if (ang < SIGHT && ang * d < tBest) { tBest = ang * d; target = P; }
      }
      // flown into each other
      // (only when one of the two is being flown by hand: two autopilots never ram each other)
      if (d < BUMP_R && this.hittable() && P.safe <= 0 && !this.glide && (this.flown() || P.hand)) { this.crash(false, P.id); this.popThem(P); }
    }
    this.target = target;
    // ---- shooting
    const show = live && !this.down && !this.ride && (!!target || this.firing);
    if (show !== this.fireOn) { this.fireOn = show; this.fire.classList.toggle('on', show); if (show) coach(this.fire, 'aloft-fire', 2600); }
    if (this.firing && !this.down && live) {
      this.fireT -= dt;
      if (this.fireT <= 0) { this.fireT = RATE; this.shoot(); }
    }
    this.shotStep(dt);
    this.brickStep(dt);
    // While you are safe, your plane is a breath see-through (so is anyone else who is).
    this.blink(A.K.plane.g, this.blinkT);
  }

  /** Safe a moment after coming back: the plane flickers (its materials are shared with the others', so it is shown
   *  and hidden, never faded). */
  blink(g, safe) {
    if (this.down) return;
    g.visible = safe <= 0 || Math.floor(safe * 12) % 2 === 0;
  }

  /** Whether a hand is flying your plane (a drag or keys, just now). */
  flown() { return this.A.F.idle < 1.1; }

  /** Your lane: everyone in the party flies their own loop round the set, a little wider or higher than the next. */
  laneOf(T) {
    const all = T.s && T.s.people ? T.s.people.filter((p) => !p.bot).map((p) => p.id).sort() : [];
    const i = all.indexOf(T.id);
    return i < 0 || all.length < 2 ? 0 : (i % 4) - 1.5;
  }

  hittable() { return !this.down && !this.ride && this.safe <= 0 && this.A.live; }
  canShoot() { return !!this.target || this.firing; }

  // ---------------------------------------------------------------- shots

  shoot() {
    const F = this.A.F, fw = fwOf(F.psi, F.th, new THREE.Vector3());
    const side = (this.side = -(this.side || 1));
    const right = v1.set(-fw.z, 0, fw.x).normalize();
    const p = F.p.clone().addScaledVector(fw, 0.2).addScaledVector(right, side * 0.12);
    const v = fw.multiplyScalar(SHOT_V + F.speed);
    if (this.shots.length >= 48) this.shots.shift();
    this.shots.push({ p, v, life: SHOT_LIFE, prev: p.clone() });
    if (this.A.sfx && this.A.sfx.ui) try { this.A.sfx.ui('tick'); } catch (_) { /* no sound */ }
  }

  shotStep(dt) {
    const T = this.T, ch = this.A.story.i;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.prev.copy(s.p);
      s.p.addScaledVector(s.v, dt);
      s.life -= dt;
      let gone = s.life <= 0;
      if (!gone) for (const P of this.them.values()) {
        if (P.down || P.u < 0.9 || P.safe > 0 || P.at.c !== ch) continue;
        if (segDist(P.show.p, s.prev, s.p) < HIT_R) {
          gone = true;
          if (T) T.send('reel', { t: 'ah' }, P.id);
          this.spark(P.show.p, P.ink);
          break;
        }
      }
      if (gone) this.shots.splice(i, 1);
    }
    const M = this.shotMesh;
    M.count = this.shots.length;
    this.shots.forEach((s, i) => {
      DUMMY.position.copy(s.p);
      DUMMY.lookAt(v1.copy(s.p).add(s.v));
      DUMMY.scale.setScalar(1);
      DUMMY.updateMatrix();
      M.setMatrixAt(i, DUMMY.matrix);
    });
    M.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- to pieces, and back

  /** You: hit, or flown into someone (`w`: who, so their plane goes too; `told`: they said so). */
  crash(told = false, w = null) {
    if (!this.hittable()) return;
    const A = this.A, F = A.F, vel = A.vel || new THREE.Vector3();
    this.down = { t: 0 };
    this.firing = false;
    this.glide = null;
    A.K.plane.g.visible = false;
    if (A.letGo) A.letGo();
    const me = this.T && this.T.person ? this.T.person(this.T.id) : null;
    this.pop(F.p, vel, me ? INKS[me.ink] || INKS[0] : INKS[0]);
    const T = this.T;
    if (T) T.send('reel', { t: 'ab', w: told ? null : w });
    this.beatT = 0;
  }

  popThem(P) {
    P.down = true; P.downHeard = true; P.sawDown = false; P.downAt = this.now();
    const v = fwOf(P.show.psi, P.show.th, new THREE.Vector3()).multiplyScalar(P.at.s || 2);
    this.pop(P.show.p, v, P.ink);
    P.u = 0; P.g.visible = false; P.show.ok = false;
    if (P.tagOn) { P.tagOn = false; P.tag.classList.remove('on'); }
  }

  /** A plane into bricks at `at`, flying on at `vel` and outward, each brick tumbling, falling, then gone. */
  pop(at, vel, ink) {
    const n = 26;
    const inkC = new THREE.Color(ink[0] / 255, ink[1] / 255, ink[2] / 255).convertSRGBToLinear();
    for (let k = 0; k < n; k++) {
      if (this.bricks.length >= BRICKS) this.bricks.shift();
      const dir = v1.set(Math.random() - 0.5, Math.random() * 0.8 - 0.1, Math.random() - 0.5).normalize();
      const c = k % 4 === 0 ? inkC : new THREE.Color(PAPER[k % PAPER.length]).convertSRGBToLinear();
      this.bricks.push({
        p: at.clone().addScaledVector(dir, 0.05 + Math.random() * 0.12),
        v: vel.clone().multiplyScalar(0.45).addScaledVector(dir, 1.1 + Math.random() * 1.5).add(v2.set(0, 0.7, 0)),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        life: 1.2 + Math.random() * 0.5, age: 0, c,
      });
    }
    if (this.A.sfx && this.A.sfx.ui) try { this.A.sfx.ui('pop'); } catch (_) { /* no sound */ }
  }

  spark(at, ink) {
    // (A hit: three bricks chip off, before theirs says it is down.)
    const inkC = new THREE.Color(ink[0] / 255, ink[1] / 255, ink[2] / 255).convertSRGBToLinear();
    for (let k = 0; k < 3; k++) {
      if (this.bricks.length >= BRICKS) this.bricks.shift();
      const dir = v1.set(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize();
      this.bricks.push({ p: at.clone(), v: dir.multiplyScalar(1.2), r: new THREE.Euler(), w: new THREE.Vector3(8, 5, 3), life: 0.6, age: 0, c: inkC, small: true });
    }
  }

  brickStep(dt) {
    const B = this.brickMesh, ST = this.studMesh;
    let j = 0;
    for (let i = this.bricks.length - 1; i >= 0; i--) { const b = this.bricks[i]; b.age += dt; if (b.age >= b.life) this.bricks.splice(i, 1); }
    for (const b of this.bricks) {
      b.v.y -= 4.2 * dt;
      b.v.multiplyScalar(1 - 0.6 * dt);
      b.p.addScaledVector(b.v, dt);
      b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
      const s = (b.small ? 0.6 : 1) * (b.age < 0.08 ? b.age / 0.08 : 1) * (1 - ease5(clamp((b.age - (b.life - 0.4)) / 0.4)));
      Q.setFromEuler(b.r);
      DUMMY.position.copy(b.p); DUMMY.quaternion.copy(Q); DUMMY.scale.setScalar(Math.max(1e-4, s)); DUMMY.updateMatrix();
      B.setMatrixAt(j, DUMMY.matrix); B.setColorAt(j, b.c);
      for (let k = 0; k < STUDS; k++) {
        v1.set(k ? 0.017 : -0.017, 0.026, 0).multiplyScalar(s).applyQuaternion(Q).add(b.p);
        DUMMY.position.copy(v1); DUMMY.updateMatrix();
        ST.setMatrixAt(j * STUDS + k, DUMMY.matrix); ST.setColorAt(j * STUDS + k, b.c);
      }
      j++;
    }
    B.count = j; ST.count = j * STUDS;
    B.instanceMatrix.needsUpdate = true; ST.instanceMatrix.needsUpdate = true;
    if (B.instanceColor) B.instanceColor.needsUpdate = true;
    if (ST.instanceColor) ST.instanceColor.needsUpdate = true;
  }

  /** Flying again: a fresh plane far out past the loop, coming in, and the lens gliding after it. */
  respawn() {
    const A = this.A, F = A.F, L = A.L, rr = L.r + 1.05;
    const a = Math.atan2(F.p.x - L.c.x, F.p.z - L.c.z) + Math.PI * 0.55;
    F.p.set(L.c.x + Math.sin(a) * rr * 1.8, L.yhi + 1.1, L.c.z + Math.cos(a) * rr * 1.8);
    F.psi = Math.atan2(-(L.c.x - F.p.x), -(L.c.z - F.p.z)) + 0.35;
    F.th = -0.12; F.ph = 0; F.phV = 0; F.speed = 4; F.auto = 1; F.idle = 99; F.sx = F.sy = F.ax = F.ay = 0;
    if (A.pPrev) A.pPrev.copy(F.p);
    if (A.A) { A.A.mode = 'loop'; A.A.C = null; }
    // (the lens: from where it looked at the pieces to its view of the new plane, round the set)
    if (A.from && A.V) {
      A.from.pos.copy(A.V.pos); A.from.look.copy(A.V.look); A.from.fov = A.V.fov; A.from.roll = A.V.roll; A.from.band = A.V.band;
      A.prevLive = false; A.blendK = 0; A.soBy = null;
      if (A.view === 'auto') { A.cur = 'chase'; A.autoT = 0; A.autoHold = 5; A.handV = false; }   // (riding in behind it)
    }
    A.K.plane.g.visible = true;
    this.down = null;
    this.safe = SAFE; this.blinkT = SAFE;
    this.beatT = 0;
  }

  // ---------------------------------------------------------------- to someone

  toThem(id) {
    const P = this.them.get(id);
    if (!P || P.u < 0.5 || this.down || !this.A.live) return;
    const F = this.A.F;
    this.glide = { id, t: 0, from: F.p.clone(), psi: F.psi, th: F.th };
    if (this.A.letGo) this.A.letGo();
  }

  glideStep(dt) {
    const g = this.glide, P = this.them.get(g.id), F = this.A.F;
    if (!P || P.down || P.u < 0.3) { this.glide = null; return false; }
    g.t = Math.min(1, g.t + dt / GLIDE);
    const e = ease5(g.t), S2 = P.show;
    v1.copy(S2.p).addScaledVector(fwOf(S2.psi, 0, v2), -0.95); v1.y += 0.22;
    F.p.lerpVectors(g.from, v1, e);
    F.psi = g.psi + wrap(S2.psi - g.psi) * e;
    F.th = lerp(g.th, S2.th * 0.5, e);
    F.speed = Math.max(F.speed, P.at.s || F.speed);
    F.idle = 99; F.auto = 1;
    if (g.t >= 1) { this.glide = null; this.safe = Math.max(this.safe, 0.8); }
    return true;
  }

  /** Riding in someone's plane: yours slips into it, then is it, wherever they fly it (the lens on it as on yours). */
  rideStep(dt) {
    const P = this.them.get(this.ride), F = this.A.F;
    const ok = !!P && P.show.ok && !P.down && P.u > 0.5;
    if (!ok) {
      // (Not here yet, or gone: your own plane flies on meanwhile; gone a while, it is yours again.)
      this.lost += dt;
      if (this.lost > (this.rideK > 0 ? 3 : 8)) this.rideIn(null);
      this.rideFrom = null;
      return false;
    }
    this.lost = 0;
    const S2 = P.show;
    if (this.rideK < 1) {
      if (!this.rideFrom) this.rideFrom = { p: F.p.clone(), psi: F.psi, th: F.th, ph: F.ph, k: this.rideK };
      this.rideK = Math.min(1, this.rideK + dt / RIDE_IN);
      const R = this.rideFrom, e = ease5(clamp((this.rideK - R.k) / Math.max(1e-3, 1 - R.k)));
      F.p.lerpVectors(R.p, S2.p, e);
      F.psi = R.psi + wrap(S2.psi - R.psi) * e; F.th = lerp(R.th, S2.th, e); F.ph = lerp(R.ph, S2.ph, e);
    } else {
      F.p.copy(S2.p); F.psi = S2.psi; F.th = S2.th; F.ph = S2.ph;
    }
    F.phV = 0;
    F.speed = P.at.s || F.speed;
    F.fw.copy(fwOf(F.psi, F.th, v2));
    F.idle = 99; F.auto = 1; F.sx = F.sy = 0;
    const A = this.A;
    if (A.A && A.A.mode === 'pass') { A.A.mode = 'loop'; A.A.C = null; }
    A.stX = clamp(-F.ph / 0.75, -1, 1); A.stY = 0;
    return true;
  }

  /** Out of Spatial: the others' planes and names go (they come back, from far out, next time). */
  hide() {
    for (const id of [...this.them.keys()]) this.drop(id);
    this.fire.classList.remove('on'); this.fireOn = false;
    this.firing = false; this.shots.length = 0; this.bricks.length = 0;
    this.shotMesh.count = 0; this.brickMesh.count = 0; this.studMesh.count = 0;
    if (this.down) this.down = null;
    this.A.K.plane.g.visible = true; this.blinkT = 0; this.A.lane = 0;
    this.glide = null;
    this.ride = null; this.rideK = 0; this.rideFrom = null; this.bigK = 0; this.carrying = false;
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
