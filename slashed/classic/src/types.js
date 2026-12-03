// 09 — Your type. One card, laid flat like a tabletop and filmed as a
// miniature (tilt-shift), with a small scene playing out on it. There are six
// scenes, one per business type; each has a little figure, a few props that
// give off their own light, and something that happens when you tap the card.
//
// Scenes are built in card units with z pointing up out of the card's face:
// the card is 1.586 wide (x) and 1 deep (y).

import * as THREE from 'three';
import { CARD, TAU, AX, AY, AZ, rnd, lerp, clamp, smooth, damp, ease, span, glowMat, disposeTree } from './kit.js';

const Z0 = CARD.thick / 2;
const FLAT = new THREE.Quaternion().setFromAxisAngle(AX, -Math.PI / 2);
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();

// ---------------------------------------------------------------- parts

const G = {
  ball: new THREE.SphereGeometry(1, 18, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  rod: new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2),          // along z, centred
  cone: new THREE.ConeGeometry(1, 1, 16).rotateX(Math.PI / 2),                // points up +z
  limb: new THREE.CapsuleGeometry(1, 1, 4, 10).rotateX(Math.PI / 2).translate(0, 0, -1.5),  // 3 long, hanging down from its pivot
  dart: new THREE.ConeGeometry(0.5, 1, 3),                                    // a paper plane, nose toward +y
};

function mats() {
  return {
    ink: glowMat(0xfff0dc, 1.7),          // the figure: lit from within, so it blooms
    gold: glowMat(0xffbe4e, 2.6),
    soft: glowMat(0xffe6c4, 0.55),
    ember: glowMat(0xff8a2e, 2.2),
    steel: new THREE.MeshStandardMaterial({ color: 0x5b5d62, metalness: 1, roughness: 0.34, envMapIntensity: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x17171a, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.5 }),
  };
}

function part(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/**
 * A person, about `h` tall, standing at the origin and facing +y. Jointed at
 * the hips, knees, shoulders and elbows, so it can actually run: `stride()`
 * poses the whole body from one number, the phase of the stride.
 *
 * The run follows the four poses animators use — contact (front leg reaching,
 * heel down), down (weight taken, the lowest point), passing (the free knee
 * driving through, heel tucked up) and up (push-off, both feet about to leave
 * the ground) — with the arms bent at the elbow and swinging against the legs,
 * the chest turning against the hips, and two bounces to every full stride.
 */
function person(M, h = 0.3) {
  const g = new THREE.Group();
  const body = new THREE.Group();                // pivots at the feet: lean and hop live here
  const rig = new THREE.Group();                 // the hips
  rig.position.z = 0.5 * h;
  body.add(rig);
  g.add(body);
  const chest = new THREE.Group();               // everything above the hips turns as one
  rig.add(chest);
  part(chest, G.limb, M.ink, 0, 0, 0.31 * h, 0.066 * h, 0.05 * h, (0.31 * h) / 3);
  const head = part(chest, G.ball, M.ink, 0, 0.012 * h, 0.425 * h, 0.078 * h);
  const joint = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  const leg = (side) => {
    const hip = joint(rig, side * 0.05 * h, 0, 0);
    part(hip, G.limb, M.ink, 0, 0, 0, 0.04 * h, 0.04 * h, (0.25 * h) / 3);
    const knee = joint(hip, 0, 0, -0.25 * h);
    part(knee, G.limb, M.ink, 0, 0, 0, 0.032 * h, 0.032 * h, (0.25 * h) / 3);
    const foot = joint(knee, 0, 0, -0.25 * h);
    part(foot, G.box, M.ink, 0, 0.035 * h, 0, 0.05 * h, 0.11 * h, 0.03 * h);
    return { hip, knee, foot };
  };
  const arm = (side) => {
    const shoulder = joint(chest, side * 0.105 * h, 0, 0.29 * h);
    part(shoulder, G.limb, M.ink, 0, 0, 0, 0.028 * h, 0.028 * h, (0.17 * h) / 3);
    const elbow = joint(shoulder, 0, 0, -0.17 * h);
    part(elbow, G.limb, M.ink, 0, 0, 0, 0.024 * h, 0.024 * h, (0.16 * h) / 3);
    return { shoulder, elbow };
  };
  const L = leg(-1), R = leg(1), aL = arm(-1), aR = arm(1);
  const swing = (limb, phase, pace) => {
    // Thigh forward at phase ¼, back at ¾; the knee folds as the leg comes through underneath.
    limb.hip.rotation.x = (0.1 + 0.82 * Math.sin(phase)) * pace;
    const fold = 0.5 + 0.5 * Math.cos(phase + 0.35);
    limb.knee.rotation.x = -(0.12 + 1.32 * fold * fold) * pace;
    limb.foot.rotation.x = (0.25 * Math.sin(phase - 0.8) + 0.12) * pace;
  };
  return {
    g, body, rig, chest, head, h,
    armL: aL.shoulder, armR: aR.shoulder, elbowL: aL.elbow, elbowR: aR.elbow, legL: L.hip, legR: R.hip,
    /** `phase` drives the stride; `pace` 0 (standing) … 1 (flat out). */
    stride(phase, pace = 1) {
      swing(L, phase, pace);
      swing(R, phase + Math.PI, pace);
      aL.shoulder.rotation.x = -0.82 * Math.sin(phase) * pace;        // arms against the legs
      aR.shoulder.rotation.x = 0.82 * Math.sin(phase) * pace;
      aL.shoulder.rotation.y = aR.shoulder.rotation.y = 0;
      aL.elbow.rotation.x = 0.12 + (1.35 + 0.28 * Math.sin(phase + 0.5)) * pace;
      aR.elbow.rotation.x = 0.12 + (1.35 - 0.28 * Math.sin(phase + 0.5)) * pace;
      chest.rotation.z = 0.22 * Math.sin(phase) * pace;               // chest turns against the hips
      chest.rotation.x = 0;
      head.rotation.z = -0.16 * Math.sin(phase) * pace;               // eyes stay on the road
      rig.rotation.y = 0.05 * Math.sin(phase) * pace;
      rig.position.z = (0.5 - 0.035 * pace - 0.032 * pace * Math.cos(2 * phase + 0.9)) * h;   // two bounces a stride
      body.position.z = 0;
      body.rotation.x = -0.24 * pace;                                 // lean into it
    },
    /** Stand at (x, y) facing the way you are going. */
    at(x, y, heading) { g.position.set(x, y, Z0); g.rotation.z = heading - Math.PI / 2; },
  };
}

// ---------------------------------------------------------------- the six

const SCENES = {
  /**
   * Running flat out along the top of the card, in slow motion, while the
   * world comes to meet them: pins rise at the far edge, light as they are
   * passed, and fall away behind. A paper plane keeps pace overhead.
   */
  globetrotter(M) {
    const g = new THREE.Group();
    const who = person(M, 0.5);
    g.add(who.g);
    who.at(-0.1, 0, 0);                                       // facing down the long edge of the card
    const SPAN = 0.78, RATE = 3.3;                            // half the track; stride phase per second
    const SPEED = (0.5 * 1.32 * RATE) / Math.PI;              // ground covered: about 1.3 body-heights a stride
    const pins = Array.from({ length: 6 }, (_, i) => {
      const pin = new THREE.Group();
      part(pin, G.rod, M.steel, 0, 0, 0.09, 0.006, 0.006, 0.18);
      const head = part(pin, G.ball, M.gold, 0, 0, 0.195, 0.03);
      head.castShadow = false;
      g.add(pin);
      return { pin, head, x: -SPAN + (i / 6) * SPAN * 2, y: i % 2 ? 0.32 : -0.32, lit: 0.3 };
    });
    // Footfalls: a mark where each foot lands, carried back with the ground.
    const marks = Array.from({ length: 8 }, () => ({ m: part(g, G.rod, M.soft, 0, 0, Z0 + 0.002, 0.03, 0.03, 0.002), x: 9 }));
    marks.forEach((o) => { o.m.castShadow = false; });
    const dust = Array.from({ length: 14 }, (_, i) => ({ m: part(g, G.ball, M.soft, 0, 0, 0, 0.008), life: 1, x: 0, y: 0, seed: rnd(i, 3) }));
    dust.forEach((o) => { o.m.castShadow = false; });
    const plane = part(g, G.dart, M.ink, 0, 0, 0.5, 0.09, 0.15, 0.022);
    let phase = 0, lastStep = 0, next = 0, leap = 0, leapV = 0, nextDust = 0;
    return {
      g,
      yaw: -0.62,
      cam: [
        { at: [0, 1.6, 0], az: 40, el: 7, box: [2.5, 3.3], shift: [0, 0.2] },
        { at: [0, 1.55, 0], az: 22, el: 13, box: [3.2, 4.0], shift: [0, 0.24] },
      ],
      update(t, dt) {
        phase += RATE * dt;
        who.stride(phase, 1);
        // A tap is a leap: up, knees tucked, and down again.
        leapV -= 2.6 * dt; leap = Math.max(0, leap + leapV * dt); if (leap === 0) leapV = 0;
        who.g.position.z = Z0 + leap;
        if (leap > 0) { who.legL.rotation.x = 0.9; who.legR.rotation.x = -0.5; who.body.rotation.x = -0.34; }
        // A foot comes down twice a stride.
        const step = Math.floor((phase - 1.9) / Math.PI);
        if (step !== lastStep && leap === 0) {
          lastStep = step;
          const o = marks[next++ % marks.length];
          o.x = -0.1 + 0.14; o.side = step % 2 ? 0.025 : -0.025;
          for (let k = 0; k < 3; k++) { const d = dust[nextDust++ % dust.length]; d.life = 0; d.x = -0.1 + 0.1; d.y = o.side * 2 + (rnd(nextDust, 5) - 0.5) * 0.05; }
        }
        for (const o of marks) {
          o.x -= SPEED * dt;
          const k = clamp((o.x + SPAN) / (SPAN + 0.1));
          o.m.position.set(o.x, o.side || 0, Z0 + 0.002);
          o.m.scale.set(0.035 * k, 0.05 * k, 0.002);
        }
        for (const d of dust) {
          d.life = Math.min(1, d.life + dt * 0.9);
          d.m.position.set(d.x - SPEED * 0.7 * d.life, d.y + (d.seed - 0.5) * 0.1 * d.life, Z0 + 0.02 + d.life * 0.12 * (0.5 + d.seed));
          d.m.scale.setScalar(0.011 * (1 - d.life) * (0.5 + d.seed));
        }
        // The places: rising ahead, lit as they are passed, sinking behind.
        for (const p of pins) {
          p.x -= SPEED * dt;
          if (p.x < -SPAN) { p.x += SPAN * 2; p.lit = 0.3; }
          if (p.x < -0.1 && p.lit < 0.9 && p.x > -0.2) p.lit = 1;
          p.lit = Math.max(0.3, p.lit - dt * 0.25);
          const up = smooth(SPAN, SPAN - 0.2, p.x) * smooth(-SPAN, -SPAN + 0.2, p.x);
          p.pin.position.set(p.x, p.y, Z0 - 0.2 * (1 - up));
          p.pin.scale.setScalar(Math.max(0.001, up));
          p.head.scale.setScalar(0.02 + 0.024 * p.lit);
        }
        plane.position.set(0.25 + Math.sin(t * 0.5) * 0.3, 0.12 + Math.cos(t * 0.37) * 0.22, 0.86 + Math.sin(t * 0.8) * 0.05);
        plane.rotation.set(Math.sin(t * 0.8) * 0.12, Math.cos(t * 0.37) * 0.25, -Math.PI / 2 + Math.sin(t * 0.5) * 0.12);
      },
      poke() { if (leap === 0) leapV = 1.05; for (const p of pins) p.lit = 1; },
    };
  },

  /** Three billboards and someone working the lever that fires them. */
  admachine(M) {
    const g = new THREE.Group();
    const boards = [-0.42, 0, 0.42].map((x, i) => {
      const b = new THREE.Group();
      b.position.set(x, 0.2, Z0);
      part(b, G.rod, M.steel, 0, 0, 0.09, 0.008, 0.008, 0.18);
      part(b, G.box, M.dark, 0, 0, 0.26, 0.3, 0.02, 0.17);
      const screen = part(b, G.box, glowMat(0xffd9a0, 1), 0, -0.012, 0.26, 0.27, 0.004, 0.14);
      screen.castShadow = false;
      g.add(b);
      return { screen, on: 0, i };
    });
    const who = person(M);
    g.add(who.g);
    who.at(-0.56, -0.22, Math.PI / 2 + 0.5);
    const lever = new THREE.Group();
    lever.position.set(-0.46, -0.2, Z0);
    part(lever, G.rod, M.steel, 0, 0, 0.06, 0.006, 0.006, 0.12);
    part(lever, G.ball, M.gold, 0, 0, 0.125, 0.018);
    g.add(lever);
    const motes = Array.from({ length: 21 }, (_, i) => ({ m: part(g, G.ball, M.gold, 0, 0, 0, 0.008), b: i % 3, seed: rnd(i, 4) }));
    motes.forEach((o) => { o.m.castShadow = false; });
    let burst = 0, last = -1;
    return {
      g,
      update(t, dt) {
        const beat = t * 1.4;
        const step = Math.floor(beat) % 3;
        if (step !== last) { last = step; boards[step].on = 1; }
        const pull = Math.pow(Math.max(0, Math.sin(beat * Math.PI)), 6);
        lever.rotation.y = 0.5 - pull * 0.9;
        who.stride(0, 0);
        who.armR.rotation.x = 1.1 - pull * 0.6;                 // hand on the lever
        who.elbowR.rotation.x = 0.5 + pull * 0.5;
        who.body.rotation.x = -0.08 * pull;
        burst = Math.max(0, burst - dt * 0.9);
        for (const b of boards) {
          b.on = Math.max(0.12, b.on - dt * 1.5);
          const k = Math.min(3.6, 0.35 + b.on * 2.4 + burst * 3);
          b.screen.material.color.setRGB(1 * k, 0.8 * k, 0.5 * k);
        }
        for (const o of motes) {
          const life = (t * (0.35 + o.seed * 0.3) + o.seed * 7) % 1;
          const bx = boards[o.b];
          o.m.position.set([-0.42, 0, 0.42][o.b] + (o.seed - 0.5) * 0.24 + Math.sin(t * 2 + o.seed * 30) * 0.02, 0.19 - life * 0.08, Z0 + 0.34 + life * 0.42);
          o.m.scale.setScalar(0.009 * (1 - life) * (0.4 + bx.on + burst));
        }
      },
      poke() { burst = 1; boards.forEach((b) => { b.on = 1; }); },
    };
  },

  /** Tiles for every tool, stacked five wide. One more lands every half-second; a full shelf clears itself. */
  saas(M) {
    const g = new THREE.Group();
    const cols = [-0.5, -0.25, 0, 0.25, 0.5], H = 0.03, MAX = 6;
    const tiles = [];
    for (let i = 0; i < cols.length * MAX; i++) {
      const m = part(g, G.box, i % 4 === 0 ? M.gold : M.soft, 0, 0, 0, 0.12, 0.12, 0.022);
      m.scale.setScalar(0.0001);
      tiles.push({ m, col: -1, k: 0, z: 0, landed: false, used: false });
    }
    const heights = cols.map(() => 0);
    const who = person(M);
    g.add(who.g);
    const carry = part(who.body, G.box, M.soft, 0, 0.02, who.h * 1.13, 0.1, 0.1, 0.02);
    let falling = null, wait = 0.4, clearing = -1, hurry = 0;
    const drop = () => {
      const t = tiles.find((x) => !x.used);
      const col = heights.indexOf(Math.min(...heights));
      if (!t || heights[col] >= MAX) { clearing = 0; return; }
      t.used = true; t.landed = false; t.col = col; t.k = heights[col]; t.z = 0.75;
      t.m.scale.set(0.12, 0.12, 0.022);
      falling = t;
    };
    return {
      g,
      update(t, dt) {
        hurry = Math.max(0, hurry - dt);
        const speed = hurry > 0 ? 3 : 1;
        // Only one tile is ever in the air, so nothing can meet on the way down.
        if (clearing >= 0) {
          clearing += dt * 2.2;
          tiles.forEach((x, i) => { if (x.used) x.m.scale.multiplyScalar(Math.max(0, 1 - dt * (6 + i * 0.4))); });
          if (clearing > 1) { tiles.forEach((x) => { x.used = false; x.m.scale.setScalar(0.0001); }); heights.fill(0); clearing = -1; wait = 0.3; }
        } else if (falling) {
          const rest = Z0 + H * (falling.k + 0.5);
          falling.z = Math.max(rest, falling.z - dt * 1.7 * speed);
          if (falling.z === rest) { falling.landed = true; heights[falling.col]++; falling = null; wait = 0.34 / speed; }
        } else {
          wait -= dt;
          if (wait <= 0) drop();
        }
        for (const x of tiles) if (x.used) x.m.position.set(cols[x.col], 0.12, x.landed ? Z0 + H * (x.k + 0.5) : x.z);
        // Pacing the shelf with the next tile overhead.
        const px = Math.sin(t * 0.9) * 0.55, dir = Math.cos(t * 0.9) >= 0 ? 1 : -1;
        who.at(px, -0.24, dir > 0 ? 0 : Math.PI);
        who.stride(t * 5.2, 0.45);
        who.armL.rotation.x = who.armR.rotation.x = Math.PI * 0.94;   // tile held overhead
        who.elbowL.rotation.x = who.elbowR.rotation.x = 0.1;
        who.body.rotation.x = -0.06;
        carry.rotation.z = Math.sin(t * 9) * 0.05;
      },
      poke() { hurry = 2.2; },
    };
  },

  /** Everyone has gone home. One desk, one lamp, the moon going over. */
  nightshift(M, env) {
    const g = new THREE.Group();
    part(g, G.box, M.dark, 0.05, 0.02, Z0 + 0.075, 0.34, 0.16, 0.012);
    for (const [x, y] of [[-0.1, -0.04], [0.2, -0.04], [-0.1, 0.08], [0.2, 0.08]]) part(g, G.rod, M.steel, x, y, Z0 + 0.035, 0.006, 0.006, 0.07);
    const screen = part(g, G.box, glowMat(0xdfe8ff, 1.4), 0.03, 0.04, Z0 + 0.125, 0.11, 0.004, 0.075);
    screen.castShadow = false;
    const lamp = new THREE.Group();
    lamp.position.set(0.19, 0.06, Z0 + 0.082);
    part(lamp, G.rod, M.steel, 0, 0, 0.06, 0.004, 0.004, 0.12);
    const shade = part(lamp, G.cone, M.steel, -0.03, 0, 0.125, 0.034, 0.034, 0.04);
    shade.rotation.y = 0.5;
    const bulb = part(lamp, G.ball, M.gold, -0.035, 0, 0.108, 0.014);
    bulb.castShadow = false;
    const pool = part(g, G.cone, new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffc980).multiplyScalar(0.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }), 0.155, 0.06, Z0 + 0.137, 0.085, 0.085, 0.1);
    pool.castShadow = false;
    g.add(lamp);
    const who = person(M);
    g.add(who.g);
    who.at(0.04, -0.13, Math.PI / 2);
    const moon = part(g, G.ball, glowMat(0xe8eeff, 2.2), 0, 0.3, 0.8, 0.05);
    moon.castShadow = false;
    const stars = Array.from({ length: 22 }, (_, i) => {
      const s = part(g, G.ball, M.soft, (rnd(i, 1) - 0.5) * 1.7, 0.1 + rnd(i, 2) * 0.5, 0.45 + rnd(i, 3) * 0.6, 0.006);
      s.castShadow = false;
      return s;
    });
    let on = 1, lit = 1;
    return {
      g,
      update(t, dt) {
        lit = lerp(lit, on, damp(9, dt));
        const flick = on && lit < 0.98 ? 0.75 + 0.25 * Math.sin(t * 60) : 1;
        bulb.material.color.setRGB(1, 0.74, 0.3).multiplyScalar(0.2 + 2.6 * lit * flick);
        pool.material.color.setRGB(1, 0.78, 0.5).multiplyScalar(0.5 * lit * flick);
        screen.material.color.setRGB(0.87, 0.91, 1).multiplyScalar(1.1 + 0.4 * Math.sin(t * 7) * Math.sin(t * 2.3));
        const m = (t * 0.09) % 1;
        moon.position.set(lerp(-0.85, 0.85, m), 0.34, 0.5 + Math.sin(m * Math.PI) * 0.42);
        moon.scale.setScalar(0.05 * smooth(0, 0.08, m) * smooth(1, 0.92, m) * (1.25 - 0.25 * lit));
        stars.forEach((s, i) => s.scale.setScalar(0.006 * (0.6 + 0.4 * Math.sin(t * (1 + rnd(i, 5) * 2) + i))));
        // Typing: small, quick movements of the forearms.
        who.stride(0, 0);
        who.armL.rotation.x = 0.55; who.armR.rotation.x = 0.55;
        who.elbowL.rotation.x = 1.0 + Math.sin(t * 17) * 0.09;      // typing
        who.elbowR.rotation.x = 1.0 + Math.sin(t * 19 + 1) * 0.09;
        who.body.rotation.x = -0.14 + Math.sin(t * 0.6) * 0.02;
        if (env && env.spark) {
          env.spark.intensity = 1.4 * lit * flick;
          pool.getWorldPosition(env.spark.position);
        }
      },
      poke() { on = on ? 0 : 1; },
    };
  },

  /** Count down, lift off, come back, land. Again. */
  rocket(M) {
    const g = new THREE.Group();
    part(g, G.rod, M.dark, 0.18, 0, Z0 + 0.008, 0.16, 0.16, 0.016);
    const r = new THREE.Group();
    part(r, G.rod, M.ink, 0, 0, 0.1, 0.03, 0.03, 0.14);
    part(r, G.cone, M.gold, 0, 0, 0.2, 0.03, 0.03, 0.07);
    for (let i = 0; i < 3; i++) {
      const fin = part(r, G.box, M.steel, Math.cos((i * TAU) / 3) * 0.036, Math.sin((i * TAU) / 3) * 0.036, 0.05, 0.03, 0.005, 0.055);
      fin.rotation.z = (i * TAU) / 3;
    }
    g.add(r);
    const fire = Array.from({ length: 18 }, (_, i) => ({ m: part(g, G.ball, M.ember, 0, 0, 0, 0.01), seed: rnd(i, 8) }));
    fire.forEach((o) => { o.m.castShadow = false; });
    const who = person(M);
    g.add(who.g);
    who.at(-0.42, -0.14, 0.4);
    let clock = 1.2;
    const CYCLE = 6.4;
    return {
      g,
      update(t, dt) {
        clock = (clock + dt) % CYCLE;
        const c = clock;
        // 0–1.2 rumble · 1.2–3.2 up · 3.2–3.8 hang · 3.8–5.8 down · then rest
        let z = 0, thrust = 0, shake = 0;
        if (c < 1.2) { shake = c / 1.2; thrust = 0.35 * shake; }
        else if (c < 3.2) { const k = (c - 1.2) / 2; z = 1.5 * ease.in(k) + 0.25 * k; thrust = 1; }
        else if (c < 3.8) { z = 1.75; thrust = 0.2; }
        else if (c < 5.8) { const k = (c - 3.8) / 2; z = 1.75 * (1 - ease.inOut(k)); thrust = 0.35 + 0.65 * k; }
        r.position.set(0.18 + Math.sin(t * 70) * 0.004 * shake, Math.cos(t * 63) * 0.004 * shake, Z0 + z);
        r.rotation.y = Math.sin(t * 1.7) * 0.03 * (z > 0 ? 1 : 0);
        for (const o of fire) {
          const life = (t * (2.2 + o.seed * 2) + o.seed * 9) % 1;
          o.m.position.set(r.position.x + (o.seed - 0.5) * 0.05 * life, r.position.y + (rnd(o.seed * 99, 2) - 0.5) * 0.05 * life, Math.max(Z0 + 0.01, r.position.z + 0.02 - life * 0.3 * (0.4 + thrust)));
          o.m.scale.setScalar(0.022 * (1 - life) * thrust);
        }
        // Arms up while it is in the air.
        const up = smooth(1.0, 1.6, c) * (1 - smooth(5.4, 6, c));
        who.stride(0, 0);
        who.armL.rotation.x = who.armR.rotation.x = up * (2.7 + Math.sin(t * 9) * 0.25);
        who.elbowL.rotation.x = who.elbowR.rotation.x = 0.12;
        who.body.rotation.x = -0.12 * up;
        who.body.position.z = up * Math.abs(Math.sin(t * 7)) * 0.012;
      },
      poke() { if (clock > 5.8 || clock < 1.2) clock = 1.2; },
    };
  },

  /** A belt that runs itself: every parcel is checked by an arm, and nobody has to touch anything. */
  operator(M) {
    const g = new THREE.Group();
    const L = 0.46, RAD = 0.2;                                 // a stadium: two straights joined by half-circles
    const len = 4 * L + TAU * RAD;
    const onBelt = (s, out) => {
      s = ((s % len) + len) % len;
      if (s < 2 * L) return out.set(-L + s, -RAD, 0);
      s -= 2 * L;
      if (s < Math.PI * RAD) { const a = -Math.PI / 2 + s / RAD; return out.set(L + Math.cos(a) * RAD, Math.sin(a) * RAD, 0); }
      s -= Math.PI * RAD;
      if (s < 2 * L) return out.set(L - s, RAD, 0);
      s -= 2 * L;
      const a = Math.PI / 2 + s / RAD;
      return out.set(-L + Math.cos(a) * RAD, Math.sin(a) * RAD, 0);
    };
    const p = new THREE.Vector3();
    for (let i = 0; i < 64; i++) { onBelt((i / 64) * len, p); part(g, G.box, M.dark, p.x, p.y, Z0 + 0.008, 0.05, 0.05, 0.012).rotation.z = (i / 64) * TAU; }
    const N = 10;
    const parcels = Array.from({ length: N }, () => ({ m: part(g, G.box, glowMat(0xffe6c4, 0.55), 0, 0, 0, 0.055, 0.055, 0.045), hot: 0 }));
    const arms = [-0.2, 0.26].map((x, i) => {
      const a = new THREE.Group();
      a.position.set(x, i ? RAD + 0.12 : -RAD - 0.12, Z0);
      part(a, G.rod, M.steel, 0, 0, 0.03, 0.03, 0.03, 0.06);
      const sh = new THREE.Group(); sh.position.z = 0.06; a.add(sh);
      part(sh, G.box, M.steel, 0, 0, 0.07, 0.016, 0.016, 0.14);
      const el = new THREE.Group(); el.position.z = 0.14; sh.add(el);
      part(el, G.box, M.steel, 0, 0, 0.055, 0.012, 0.012, 0.11);
      part(el, G.ball, M.gold, 0, 0, 0.115, 0.014);
      a.rotation.z = i ? Math.PI : 0;
      g.add(a);
      return { sh, el, s: i ? 2 * L + Math.PI * RAD + (L - x) : L + x };
    });
    const who = person(M);
    g.add(who.g);
    who.at(0.62, -0.36, Math.PI / 2 + 0.9);
    let fast = 0, travel = 0;
    return {
      g,
      update(t, dt) {
        fast = Math.max(0, fast - dt);
        travel += dt * 0.34 * (1 + 2.4 * smooth(0, 0.5, fast));
        parcels.forEach((o, i) => {
          const s = travel + (i / N) * len;                   // evenly spaced round the loop, so they never meet
          onBelt(s, p);
          o.m.position.set(p.x, p.y, Z0 + 0.04);
          const near = Math.min(...arms.map((a) => Math.abs(((s - a.s) % len + len + len / 2) % len - len / 2)));
          if (near < 0.03) o.hot = 1;
          o.hot = Math.max(0, o.hot - dt * 0.8);
          const k = 0.55 + o.hot * 2.4;
          o.m.material.color.setRGB(1 * k, lerp(0.9, 0.72, o.hot) * k, lerp(0.77, 0.3, o.hot) * k);
        });
        arms.forEach((a) => {
          // Dip as each parcel goes underneath.
          const phase = (((travel - a.s) / (len / N)) % 1 + 1) % 1;
          const dip = Math.pow(Math.cos((phase - 0.5) * Math.PI * 2) * 0.5 + 0.5, 6);
          a.sh.rotation.x = -0.75 - dip * 0.28;
          a.el.rotation.x = -1.2 - dip * 0.42;
        });
        // Hands on hips, watching.
        who.stride(0, 0);
        who.armL.rotation.y = -0.6; who.armR.rotation.y = 0.6;      // hands on hips
        who.armL.rotation.x = who.armR.rotation.x = -0.25;
        who.elbowL.rotation.x = who.elbowR.rotation.x = 1.5;
        who.body.rotation.z = Math.sin(t * 0.5) * 0.25;
      },
      poke() { fast = 2.4; },
    };
  },
};

/** Build a scene and seat it on a card mesh. Returns { update, poke, remove }. */
function seat(id, card, env) {
  const M = mats();
  const scene = (SCENES[id] || SCENES.operator)(M, env);
  card.add(scene.g);
  return {
    update: scene.update, poke: scene.poke, cam: scene.cam, yaw: scene.yaw,
    remove() {
      card.remove(scene.g);
      disposeTree(scene.g);
      Object.values(M).forEach((m) => m.dispose());
    },
  };
}

/** For stills (the share poster): dress a card with a scene, frozen at a good moment. */
export function dressType(id) {
  return (rig) => {
    const s = seat(id, rig.children[0], null);
    for (let i = 0; i < 150; i++) s.update(i * 0.02, 0.02);     // run it forward three seconds
    return () => s.remove();
  };
}

const AT = [0, 1.05, 0];
const SCALE = 2.5;

export const type = {
  // A narrow sharp band across the card and blur above and below it: the
  // tilt-shift look that makes a real scene read as a model.
  lens: { range: 1.3, near: 1.5, tilt: 1, tiltY: 0.66, tiltBand: 0.09, bloom: 0.62, streak: 0.16, fog: 0.018, haze: 1.0, par: 3, threshold: 0.6 },
  caption: [0, -1.4, 0.6, 0.8],
  setup(S, p) {
    const st = S.state;
    S.heroOn();
    S.heroRig.position.fromArray(AT);
    S.heroRig.scale.setScalar(SCALE);
    st.scene = seat(p.type, S.hero, { spark: S.spark });
    st.t = 0; st.pokes = 0;
    st.yaw = st.scene.yaw ?? -0.5; st.bump = 0; st.bumpV = 0;
    S.light({ from: [-4.5, 11, 6], at: AT, angle: 13, power: 420, haze: 1.1, rim: 1.3, rimFrom: [7, 2.5, -6], fill: 0.14 });
    const cam = st.scene.cam || [{ at: AT, az: 32, el: 22, box: [3.0, 4.0], shift: [0, 0.28] }, { at: AT, az: 16, el: 28, box: [3.9, 4.8], shift: [0, 0.3] }];
    S.shoot(cam[0], cam[1], 10, ease.out);
  },
  update(S, dt, el) {
    const st = S.state;
    st.t += dt * 1.25;                                         // a touch fast, like time-lapse
    st.scene.update(st.t, dt * 1.25);
    // The card is a turntable: it drifts, and a hand can spin it.
    const g = S.grabStep(dt, { spring: 3.5, friction: 2.2, hover: 0.07 });
    st.bumpV += -st.bump * 160 * dt; st.bumpV *= Math.exp(-9 * dt); st.bump += st.bumpV * dt;
    qa.setFromAxisAngle(AY, st.yaw + Math.sin(S.time * 0.22) * 0.2 + g.ry * 1.6);
    qb.setFromAxisAngle(AX, g.hx * 0.6 + clamp(g.rx, -0.5, 0.5) * 0.5);
    S.heroRig.quaternion.copy(qb).multiply(qa).multiply(FLAT);
    S.heroRig.position.y = AT[1] + st.bump + Math.sin(S.time * 0.7) * 0.015;
    S.heroRig.scale.setScalar(SCALE * ease.out(span(el, 0, 0.9)) * 0.08 + SCALE * 0.92);
  },
  down(S) { S.grab.on = !!S.pickHero(); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },
  tap(S) {
    if (!S.pickHero()) return false;
    S.state.scene.poke();
    S.state.bumpV -= 1.5;                                      // the table takes the knock
    S.emit('focus', { poke: ++S.state.pokes });
    return true;
  },
  exit(S) {
    if (S.state.scene) S.state.scene.remove();
    if (S.spark) S.spark.intensity = 0;
  },
};
