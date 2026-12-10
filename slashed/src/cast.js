// Wrapped — the cast: who climbs down from the train is who the year says the business is (data.js TYPES).
//
// Six figures folded from the same card on the same joints (walker.js builds the body and moves it), told apart
// the way the ride allows, since everything on the mountain is silver: by what each one wears and carries, by
// the line of it standing still, and by how it moves.
//
//   Globetrotter    a sun helmet and a pack with a bedroll; it unfolds a map to read and stamps what it touches
//   Ad Machine      a cap, a sandwich board with a target printed on it, a megaphone it shouts rings of paper out of
//   SaaS Collector  headphones, and a ring of app tiles that goes round it; it sorts them and sends them at things
//   Night Shift     a nightcap that flops, a mug that steams; it shuffles, yawns, nods off, and sleepwalks into cards
//   Rocket          a finned helmet and goggles, a jetpack that fires when it jumps; it can't stand still
//   Operator        a hard hat with a lamp, a reflective vest, a cog on its back that turns; it ticks a clipboard
//
// Each entry: `look` (its stock), `walk` (how it carries itself), `build` (what it wears and holds, on the joints
// walker.js made), `carry` (an arm that holds something stays holding it), `fidgets` (what it does when left
// standing), `sig` (its own way of having a go at a card: walker.js `use`), and `tick` (its props, each frame).
//
// Everything a figure carries stays inside the room the walker keeps clear for it (RAD), or rides on its back,
// so nothing it wears passes through a card; what it throws (rings, tiles) flies at the card it is facing.

import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, ease, canvas2d } from './kit.js';

const HALF = Math.PI / 2;

// The pose: one number per joint (walker.js `apply`), as turns from standing. [j] is the right side (+z), [j + 1]
// the left. An arm's tip (OUT) turns its plane about the shoulder: on the right a turn below 0 takes a hanging arm out
// and a raised one in over the head, so a raised arm goes out with a turn above 0 (the other way round on the left).
// Whatever a pose asks, walker.js keeps every limb clear of the body and of each other (`roomy`).
export const BY = 0, LEAN = 1, ROLL = 2, TWIST = 3, SQ = 4, HY = 5, HZ = 6, HIP = 7, SPREAD = 9, KNEE = 11, ANK = 13, SW = 15, OUT = 17, ELB = 19, WIND = 21, FWD = 22, NP = 23;

/** 0 → 1 over [a, b], held, then 1 → 0 over [c, d]. */
const bell = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** From angle a toward b by k, the short way round. */
const alerp = (a, b, k) => a + wrap(b - a) * k;
/** A spring on one number: it follows `to` and overshoots a little (`s` is { x, v }). */
export const spring = (s, to, dt, k = 120, d = 11) => {
  const h = Math.min(dt, 1 / 30);
  s.v += (-(s.x - to) * k - s.v * d) * h;
  s.x += s.v * h;
  return s.x;
};
/** The turn that keeps something held in hand j level, whatever the chest, shoulder and elbow are doing. */
const level = (P, j) => -(P[LEAN] + P[SW + j] + P[ELB + j]);
/** Shown at k (0 … 1): grown from nothing, gone below a hair. */
const grow = (o, k, s = 1) => { o.visible = k > 0.01; if (o.visible) o.scale.setScalar(s * ease.out(clamp(k))); };
/** Ease Q's joint k to v by w. */
const to = (Q, k, v, w) => { Q[k] += (v - Q[k]) * w; };

/** A pool of small things that fly off and fade (rings, tiles' sparks, Zs), each with its own clock. */
function pool(list) { return { list, t: list.map(() => 9), next: 0 }; }
function spawn(p) { const i = p.next; p.next = (p.next + 1) % p.list.length; p.t[i] = 0; return i; }

// ---------------------------------------------------------------- the six

export const CAST = {
  globetrotter: {
    look: { coat: 'rust', face: 'sky', leg: 'slate' },
    scarf: true,
    walk: { pace: 1.04, stride: 1.06, bounce: 1.1, swing: 1, twist: 1, lean: 0.01 },
    build(k, F) {
      const { C, add, joint, mat } = k, X = {};
      const cream = mat(C.cream), coal = mat(C.coal), slate = mat(C.slate);
      // A sun helmet: a dome of six gores, its brim, a dark band.
      const hat = mat(C.sky);
      add(new THREE.SphereGeometry(0.048, 6, 3, 0, TAU, 0, HALF).scale(1, 0.8, 1.08), hat, F.head, 0, 0.084, 0);
      add(new THREE.CylinderGeometry(0.062, 0.062, 0.004, 10).scale(1, 1, 1.06), hat, F.head, 0, 0.085, 0);
      add(new THREE.CylinderGeometry(0.0495, 0.0505, 0.01, 6, 1, true).scale(1, 1, 1.08), coal, F.head, 0, 0.092, 0, false);
      // A pack, hung from the shoulders so it swings a little behind, its flap, a pocket, a bedroll on top.
      const pk = (X.pack = joint(F.chest, -0.03, 0.09, 0));
      add(new THREE.BoxGeometry(0.044, 0.078, 0.064).translate(-0.022, -0.043, 0), slate, pk);
      add(new THREE.BoxGeometry(0.047, 0.018, 0.067).translate(-0.0225, -0.009, 0), F.M.coat, pk);
      add(new THREE.BoxGeometry(0.01, 0.03, 0.044).translate(-0.049, -0.056, 0), F.M.coat, pk);
      const roll = add(new THREE.CylinderGeometry(0.012, 0.012, 0.074, 6), cream, pk, -0.03, -0.004, 0);
      roll.rotation.x = HALF;
      X.packS = { x: 0, v: 0 };
      // A map in three panels that opens out between its hands and folds away again.
      const map = (X.map = joint(F.chest, 0.088, 0.07, 0));
      map.rotation.order = 'YXZ';
      map.rotation.set(-0.5, -HALF, 0);
      const tex = k.print(120, 52, (g, w, h) => {
        g.fillStyle = C.cream; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(38,40,45,0.18)'; g.lineWidth = 1;
        for (let x = 10; x < w; x += 14) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 8; y < h; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.strokeStyle = C.coal; g.lineWidth = 2; g.setLineDash([4, 3]);
        g.beginPath(); g.moveTo(8, 40); g.bezierCurveTo(30, 6, 60, 50, 84, 18); g.quadraticCurveTo(100, 6, 112, 26); g.stroke();
        g.setLineDash([]); g.fillStyle = C.coal;
        for (const [x, y] of [[8, 40], [46, 30], [84, 18], [112, 26]]) { g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(38,40,45,0.45)'; g.lineWidth = 1;
        for (const x of [40, 80]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }     // the folds
      });
      const pm = mat(C.cream, { map: tex, side: THREE.DoubleSide });
      X.leaf = [-1, 0, 1].map((i) => {
        const geo = new THREE.PlaneGeometry(0.04, 0.05).translate(i * 0.02, 0, 0);
        const uv = geo.attributes.uv;
        for (let n = 0; n < uv.count; n++) uv.setX(n, (uv.getX(n) + i + 1) / 3);
        const hinge = joint(map, i * 0.02, 0, i ? 0.0008 * (i + 2) : 0);
        add(geo, pm, hinge, 0, 0, 0, false);
        return hinge;
      });
      map.visible = false;
      // A stamp, for what it touches: a handle and a foot.
      const st = (X.stamp = joint(F.arms[0].hand, 0, -0.004, 0));
      add(new THREE.CylinderGeometry(0.006, 0.007, 0.03, 6).translate(0, -0.012, 0), coal, st);
      add(new THREE.BoxGeometry(0.024, 0.008, 0.024), F.M.foil, st, 0, -0.03, 0);
      st.visible = false;
      return X;
    },
    fidgets: [
      { // It gets the map out, opens it, reads it, looks up the way it's going, folds it away.
        dur: 4.6,
        pose(Q, s) {
          const up = bell(s, 0.1, 0.55, 3.9, 4.45), read = bell(s, 1.0, 1.4, 2.7, 3.1), look = bell(s, 2.9, 3.2, 3.6, 3.95);
          to(Q, SW, 0.92, up); to(Q, SW + 1, 0.92, up); to(Q, ELB, 1.15, up); to(Q, ELB + 1, 1.15, up);
          to(Q, OUT, 0.36, up); to(Q, OUT + 1, -0.36, up);
          to(Q, HZ, -0.42 + 0.5 * look, up);
          Q[HY] += read * 0.3 * Math.sin((s - 1.2) * 2.4) + look * 0.5;
          Q[LEAN] -= 0.05 * up;
        },
        props(s, X) { X.mapK = bell(s, 0.35, 0.65, 3.85, 4.2); X.open = bell(s, 0.6, 1.05, 3.35, 3.8); },
      },
      { // A hand to its brow, up on its toes, and a long look one way and the other.
        dur: 3.4,
        pose(Q, s) {
          const up = bell(s, 0.1, 0.5, 2.8, 3.3), toes = bell(s, 0.4, 0.7, 2.5, 2.9);
          to(Q, SW, 2.25, up); to(Q, ELB, 2.05, up); to(Q, OUT, 0.42, up);
          to(Q, SW + 1, -0.1, up); to(Q, OUT + 1, 0.25, up);
          Q[HY] += up * 0.75 * Math.sin((s - 0.6) * 1.9);
          Q[HZ] += 0.12 * up;
          Q[ANK] -= 0.32 * toes; Q[ANK + 1] -= 0.32 * toes; Q[BY] += 0.006 * toes;
        },
      },
    ],
    // Its own: a stamp, held high and brought down on the card like a passport's.
    sig: {
      hit: 0.46, end: 1.05,
      pose(Q, s) {
        const lift = smooth(0, 0.3, s), down = smooth(0.36, 0.46, s);
        Q[SW] = lerp(lerp(Q[SW], 2.85, lift), 1.42, down); Q[ELB] = lerp(lerp(Q[ELB], 0.55, lift), 0.05, down); Q[OUT] = -0.04;
        Q[SW + 1] = lerp(0.2, -0.55, down); Q[OUT + 1] = 0.3;
        Q[LEAN] = lerp(0.14 * lift, -0.3, down); Q[HZ] = lerp(0.3 * lift, -0.02, down); Q[HY] = 0;
        Q[HIP] = lerp(0.05, 0.5, down); Q[KNEE] = lerp(0.12, 0.6, down); Q[HIP + 1] = -0.25 * down; Q[KNEE + 1] = 0.1;
        Q[SQ] = lerp(1.02, 0.95, down);
      },
      props(s, X) { X.stampK = bell(s, 0.02, 0.2, 0.82, 1.02); },
    },
    tick(X, W, P, dt) {
      const bob = Math.sin(2 * W.phase) * 0.09 * W.amt;
      X.pack.rotation.z = Math.min(0.03, spring(X.packS, clamp(W.acc * 0.06 - P[LEAN] * 0.5 + bob + (W.air ? W.vy * 0.05 : 0), -0.45, 0.45), dt));
      grow(X.map, X.mapK || 0);
      const o = X.open || 0;
      X.leaf[0].rotation.y = (1 - o) * Math.PI * 0.96;
      X.leaf[2].rotation.y = -(1 - o) * Math.PI * 0.985;
      grow(X.stamp, X.stampK || 0);
      X.mapK = X.open = X.stampK = 0;
    },
  },

  admachine: {
    look: { coat: 'coal', face: 'sky', leg: 'cobalt' },
    walk: { pace: 1.02, stride: 1.04, bounce: 1.35, swing: 1.25, twist: 1.7, lean: -0.035 },   // (lean: forward, + )
    build(k, F) {
      const { C, add, joint, mat } = k, X = {};
      const bone = mat(C.bone), coal = mat(C.coal), sky = mat(C.sky);
      // A cap: its crown, a peak, a button.
      add(new THREE.SphereGeometry(0.047, 8, 3, 0, TAU, 0, HALF).scale(1, 0.56, 1.02), coal, F.head, 0, 0.082, 0);
      const peak = add(new THREE.BoxGeometry(0.046, 0.004, 0.07).translate(0.023, 0, 0), sky, F.head, 0.034, 0.085, 0);
      peak.rotation.z = -0.12;
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 6), sky, F.head, 0, 0.109, 0, false);
      // A sandwich board, front and back, on straps over the shoulders; the boards swing as it walks.
      const tex = k.print(48, 72, (g, w, h) => {
        g.fillStyle = C.bone; g.fillRect(0, 0, w, h);
        g.strokeStyle = C.coal; g.lineWidth = 3;
        for (const r of [15, 9]) { g.beginPath(); g.arc(w / 2, 27, r, 0, TAU); g.stroke(); }
        g.fillStyle = C.coal; g.beginPath(); g.arc(w / 2, 27, 3.5, 0, TAU); g.fill();
        g.fillRect(10, 52, 28, 4); g.fillRect(14, 60, 20, 3);
        g.strokeStyle = 'rgba(38,40,45,0.5)'; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6);
      });
      const face = mat(C.bone, { map: tex });
      X.boards = [1, -1].map((s) => {
        const hg = joint(F.chest, s * 0.035, 0.092, 0);
        const m = add(new THREE.BoxGeometry(0.004, 0.092, 0.062).translate(s * 0.003, -0.046, 0), [s > 0 ? face : bone, s < 0 ? face : bone, bone, bone, bone, bone], hg);
        void m;
        return { g: hg, s, sp: { x: 0, v: 0 } };
      });
      for (const z of [1, -1]) add(new THREE.BoxGeometry(0.074, 0.004, 0.007), coal, F.chest, 0, 0.094, z * 0.028, false);
      // A megaphone in its right hand, held level whatever the arm does.
      const mg = (X.mega = joint(F.arms[0].hand, 0.004, -0.004, 0));
      add(new THREE.CylinderGeometry(0.026, 0.006, 0.06, 10, 1, true).translate(0, 0.03, 0).rotateZ(-HALF), mat(C.gold, { roughness: 0.4, metalness: 0.55, side: THREE.DoubleSide }), mg);
      add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 6).translate(0, -0.011, 0), coal, mg, 0.012, 0, 0);
      X.aim = -1.15;
      // What it shouts: rings of paper, out of the megaphone's mouth and off ahead.
      const rm = new THREE.MeshBasicMaterial({ color: C.bone, transparent: true, opacity: 0, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });
      k.mats.push(rm);
      X.rings = pool([0, 1, 2, 3].map(() => {
        const r = new THREE.Mesh(new THREE.RingGeometry(0.022, 0.028, 24).rotateY(HALF), rm.clone());
        k.geos.push(r.geometry); k.mats.push(r.material);
        r.visible = false; r.renderOrder = 4;
        F.root.add(r);
        return r;
      }));
      X.from = new THREE.Vector3();
      X.lastS = 9;
      return X;
    },
    carry(P) { P[OUT] -= 0.08; },
    fidgets: [
      { // Megaphone up, three shouts, each one leaning into it.
        dur: 3.4,
        pose(Q, s) {
          const up = bell(s, 0.1, 0.5, 2.85, 3.35);
          let push = 0;
          for (const at of [0.75, 1.45, 2.15]) push = Math.max(push, bell(s, at - 0.12, at, at + 0.05, at + 0.42));
          to(Q, SW, 1.35, up); to(Q, ELB, 1.75, up); to(Q, OUT, 0.22, up);
          to(Q, SW + 1, 0.15 + 0.9 * push, up); to(Q, ELB + 1, 0.4 + 0.6 * push, up); to(Q, OUT + 1, -0.1, up);
          Q[LEAN] += up * (0.1 - 0.22 * push); Q[HZ] += up * (0.12 + 0.08 * push);
          Q[HIP] += 0.15 * push * up; Q[KNEE] += 0.12 * push * up; Q[SQ] *= 1 + 0.03 * push;
        },
        props(s, X) {
          X.aimTo = lerp(-1.15, 0.12, bell(s, 0.2, 0.55, 2.8, 3.2));
          for (const at of [0.75, 1.45, 2.15]) if (X.lastS < at && s >= at) X.shout = 1;
          X.lastS = s;
        },
      },
      { // A turn to show off the board: a step round, a thumb at it, a step back.
        dur: 2.8,
        pose(Q, s) {
          const k = bell(s, 0.1, 0.55, 2.2, 2.7);
          Q[TWIST] += 0.9 * k; Q[HY] -= 0.7 * k; Q[ROLL] += 0.05 * k;
          to(Q, SW + 1, 1.5, k); to(Q, ELB + 1, 1.7, k); to(Q, OUT + 1, -0.5, k);
          Q[HZ] += 0.1 * k;
        },
      },
    ],
    // Its own: the megaphone at the card, one big shout.
    sig: {
      hit: 0.38, end: 0.95,
      pose(Q, s) {
        const up = smooth(0, 0.25, s), go = bell(s, 0.3, 0.38, 0.5, 0.85);
        Q[SW] = lerp(Q[SW], 1.35, up); Q[ELB] = lerp(Q[ELB], 1.75, up); Q[OUT] = 0.2;
        Q[SW + 1] = lerp(0.2, 1.2, go); Q[ELB + 1] = 0.6; Q[OUT + 1] = -0.2;
        Q[LEAN] = lerp(0.14 * up, -0.22, go); Q[HZ] = 0.14; Q[HY] = 0;
        Q[HIP] = 0.1 + 0.3 * go; Q[KNEE] = 0.15 + 0.3 * go; Q[HIP + 1] = -0.15 * go;
      },
      props(s, X) {
        X.aimTo = lerp(-1.15, 0.05, smooth(0.05, 0.3, s) * (1 - smooth(0.8, 1.0, s)));
        if (X.lastS < 0.36 && s >= 0.36) { X.shout = 1.6; }
        X.lastS = s;
      },
    },
    tick(X, W, P, dt) {
      for (const b of X.boards) {
        const sw = Math.sin(2 * W.phase) * 0.14 * W.amt * b.s + W.acc * 0.07;
        const r = spring(b.sp, -P[LEAN] * 0.8 + sw + (W.air ? -W.vy * 0.06 * b.s : 0), dt, 90, 8);
        b.g.rotation.z = b.s > 0 ? Math.max(-0.02, r) : Math.min(0.02, r);
      }
      X.aim += ((X.aimTo ?? -1.15) - X.aim) * Math.min(1, dt * 9);
      X.mega.rotation.z = level(P, 0) + X.aim;
      // Rings: each out of the mouth and off ahead, opening and fading.
      const R = X.rings;
      if (X.shout) {
        const i = spawn(R), r = R.list[i];
        X.mega.updateWorldMatrix(true, false);
        r.position.copy(r.parent.worldToLocal(X.mega.localToWorld(X.from.set(0.064, 0, 0))));
        r.userData.big = X.shout;
        X.shout = 0;
      }
      R.list.forEach((r, i) => {
        const u = (R.t[i] += dt) / 0.7;
        r.visible = u < 1;
        if (!r.visible) return;
        r.position.x += dt * 0.32 * (r.userData.big || 1);
        r.scale.setScalar((0.8 + 2.2 * ease.out(u)) * (r.userData.big > 1 ? 1.3 : 1));
        r.material.opacity = 0.85 * (1 - u);
      });
      X.aimTo = null;
    },
  },

  saas: {
    look: { coat: 'cobalt', face: 'sky', leg: 'coal' },
    walk: { pace: 1, stride: 1, bounce: 0.95, swing: 0.9, twist: 1.1, lean: 0 },
    build(k, F) {
      const { C, add, joint, mat } = k, X = {};
      const coal = mat(C.coal), foil = F.M.foil;
      // Headphones: a band over, a cup each side.
      const band = add(new THREE.TorusGeometry(0.051, 0.0045, 4, 14, Math.PI), coal, F.head, 0, 0.045, 0, false);
      band.rotation.y = HALF;
      for (const z of [1, -1]) {
        const c = add(new THREE.CylinderGeometry(0.019, 0.019, 0.012, 10), foil, F.head, 0, 0.045, z * 0.052);
        c.rotation.x = HALF;
      }
      // A hoodie: its hood lying folded on its back, a pocket across the front.
      const hood = add(new THREE.BoxGeometry(0.018, 0.04, 0.064), F.M.coat, F.chest, -0.034, 0.09, 0);
      hood.rotation.z = 0.35;
      add(new THREE.BoxGeometry(0.004, 0.024, 0.046), F.M.coat, F.chest, 0.029, 0.026, 0);
      // The collection: six app tiles, each printed with its own glyph, going round it.
      const glyph = [
        (g) => { g.beginPath(); g.arc(16, 16, 7, 0, TAU); g.fill(); },
        (g) => { g.fillRect(8, 9, 16, 4); g.fillRect(8, 15, 11, 4); g.fillRect(8, 21, 14, 4); },
        (g) => { g.beginPath(); g.moveTo(16, 7); g.lineTo(25, 24); g.lineTo(7, 24); g.closePath(); g.fill(); },
        (g) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) g.fillRect(8 + x * 9, 8 + y * 9, 6, 6); },
        (g) => { g.lineWidth = 4; g.beginPath(); g.arc(16, 16, 7, 0, TAU); g.stroke(); },
        (g) => { g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(11, 23); g.lineTo(21, 9); g.stroke(); },
      ];
      const stock = [C.bone, C.sky, C.gold, C.cream, C.bone, C.sky];
      const shape = new THREE.Shape(), r = 0.0045, h = 0.013;
      shape.moveTo(-h + r, -h); shape.lineTo(h - r, -h); shape.quadraticCurveTo(h, -h, h, -h + r); shape.lineTo(h, h - r);
      shape.quadraticCurveTo(h, h, h - r, h); shape.lineTo(-h + r, h); shape.quadraticCurveTo(-h, h, -h, h - r); shape.lineTo(-h, -h + r);
      shape.quadraticCurveTo(-h, -h, -h + r, -h);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -0.002);
      // (The printed face takes its picture across the square.)
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let n = 0; n < pos.count; n++) uv.setXY(n, (pos.getX(n) + h) / (2 * h), (pos.getY(n) + h) / (2 * h));
      k.geos.push(geo);
      X.tiles = glyph.map((draw, i) => {
        const tex = k.print(32, 32, (g) => { g.fillStyle = stock[i]; g.fillRect(0, 0, 32, 32); g.fillStyle = g.strokeStyle = C.coal; draw(g); });
        const m = new THREE.Mesh(geo, [mat(stock[i], { map: tex }), mat(stock[i])]);
        m.castShadow = true;
        F.root.add(m);
        return { m, a: (i / 6) * TAU, p: new THREE.Vector3(), sp: { x: 0, v: 0 } };
      });
      X.spin = 0; X.room = 0.1; X.fly = null; X.by0 = F.body.position.y;
      return X;
    },
    fidgets: [
      { // The tiles come round in front in a grid; it swipes them along, one place, twice; they go back round.
        dur: 3.8,
        pose(Q, s) {
          const up = bell(s, 0.15, 0.6, 3.1, 3.6);
          let sw = 0;
          for (const at of [1.25, 2.15]) sw = Math.max(sw, bell(s, at - 0.2, at, at + 0.05, at + 0.4));
          to(Q, SW, 1.25, up); to(Q, ELB, 0.9, up); to(Q, OUT, lerp(0.1, -0.55, sw), up);
          to(Q, SW + 1, 0.5, up); to(Q, ELB + 1, 1.1, up);
          Q[HZ] += 0.15 * up; Q[HY] += up * (0.12 - 0.3 * sw); Q[TWIST] -= 0.25 * sw * up;
        },
        props(s, X) { X.grid = bell(s, 0.3, 0.8, 3.0, 3.5); X.shift = smooth(1.05, 1.45, s) + smooth(1.95, 2.35, s); },
      },
      { // It juggles three of them, the rest keep going round.
        dur: 3.0,
        pose(Q, s, X, W, t) {
          const up = bell(s, 0.1, 0.45, 2.5, 2.95), b = Math.sin(t * 9);
          to(Q, SW, 1.0 + 0.25 * b, up); to(Q, SW + 1, 1.0 - 0.25 * b, up);
          to(Q, ELB, 0.9, up); to(Q, ELB + 1, 0.9, up); to(Q, OUT, 0.2, up); to(Q, OUT + 1, -0.2, up);
          Q[HZ] += 0.35 * up;
        },
        props(s, X) { X.juggle = bell(s, 0.2, 0.5, 2.4, 2.8); },
      },
    ],
    // Its own: the tiles go at the card one after another and come back round.
    sig: {
      hit: 0.4, end: 1.05,
      pose(Q, s) {
        const k = bell(s, 0.0, 0.2, 0.75, 1.0), fl = Math.sin(s * 16) * 0.3 * bell(s, 0.25, 0.32, 0.6, 0.7);
        Q[SW] = lerp(Q[SW], 1.45 + fl, k); Q[ELB] = lerp(Q[ELB], 0.2, k); Q[OUT] = 0.05;
        Q[SW + 1] = lerp(Q[SW + 1], 0.4, k); Q[ELB + 1] = 1.2; Q[HZ] = 0.15; Q[HY] = 0; Q[LEAN] = -0.08 * k;
      },
      props(s, X) { X.send = s; },
    },
    tick(X, W, P, dt, t) {
      // How much room there is round it before a card: the ring comes in close to pass one.
      let room = 0.1;
      for (let a = 0; a < 8; a++) {
        const c = Math.cos(W.yaw + (a / 8) * TAU), sn = -Math.sin(W.yaw + (a / 8) * TAU);
        if (W.shut(W.x + c * 0.105, W.z + sn * 0.105)) room = 0.068;
      }
      X.room += (room - X.room) * Math.min(1, dt * 6);
      const run = W.amt, cab = W.mode === 'cab';
      X.spin += dt * lerp(0.9, 2.2, run) * (cab ? 0.6 : 1);
      // Flying in under the wing (walker.js `fromSky`) they are not round it: that is where the wing's lines come
      // down to it, and its arms on the brakes. They ride in their grid before its face, as low as it sits in the
      // harness, through the doorway ahead of it, and go round it again once it is at the controls.
      const air = W.sky ? 1 : 0, sat = W.fig.body.position.y - X.by0;
      X.fly = X.fly == null || dt <= 0 || (W.sky && W.sky.t < 0.05) ? air : X.fly + (air - X.fly) * Math.min(1, dt * 2.6);
      const R = cab ? 0.07 : X.room, grid = Math.max(X.grid || 0, X.fly), jug = X.juggle || 0, send = X.send;
      X.tiles.forEach((T, i) => {
        const a = X.spin + T.a;
        // Round it: a ring at chest height that tilts with the stride, trailing a little when it goes.
        let x = Math.cos(a) * R - 0.03 * run, z = Math.sin(a) * R, y = 0.255 + 0.018 * Math.sin(a * 2 + t * 1.3) + 0.01 * Math.sin(2 * W.phase) * run;
        let face = HALF - a;                                  // (its printed face outwards)
        if (grid > 0) {
          // In a grid of three by two before its face, and moved along one place with each swipe.
          const j = (i + Math.round(X.shift || 0)) % 6, gx = 0.115, gy = 0.29 - Math.floor(j / 3) * 0.032 + sat * X.fly, gz = ((j % 3) - 1) * 0.032;
          x = lerp(x, gx, ease.inOut(grid)); y = lerp(y, gy, ease.inOut(grid)); z = lerp(z, gz, ease.inOut(grid)); face = alerp(face, -HALF, grid);
        }
        if (jug > 0 && i < 3) {
          const ph = t * 4.2 + (i * TAU) / 3, jx = 0.085, jz = Math.cos(ph) * 0.035, jy = 0.27 + Math.abs(Math.sin(ph)) * 0.09;
          x = lerp(x, jx, jug); y = lerp(y, jy, jug); z = lerp(z, jz, jug);
        }
        if (send != null) {
          // Out to the card in turn, a tap on it, and back.
          const u = clamp((send - 0.18 - i * 0.05) / 0.5), go = Math.sin(Math.PI * u);
          x = lerp(x, 0.15, go); y = lerp(y, 0.22 + i * 0.012, go); z = lerp(z, (i - 2.5) * 0.018, go); face = alerp(face, -HALF, go);
        }
        T.m.position.set(x, y, z);
        T.m.rotation.set(0, face, 0.25 * Math.sin(a * 3 + t));
      });
      X.grid = X.juggle = 0; X.send = null;
    },
  },

  nightshift: {
    look: { coat: 'stripes', face: 'sky', leg: 'slate', eye: 0.45 },
    walk: { pace: 0.86, stride: 0.84, bounce: 0.7, swing: 0.5, twist: 0.7, lean: 0.07, droop: -0.14, knees: 0.75 },
    build(k, F) {
      const { C, add, joint, mat } = k, X = {};
      const cream = mat(C.cream), coal = mat(C.coal), bone = mat(C.bone);
      // A nightcap: a cone in three lengths that flops behind, a band at its foot, a pompom at its tip.
      add(new THREE.CylinderGeometry(0.0485, 0.0495, 0.014, 6, 1, true).scale(1, 1, 1.1), coal, F.head, 0, 0.087, 0, false);
      const seg = (parent, r0, r1, len, y) => { const g = joint(parent, 0, y, 0); add(new THREE.CylinderGeometry(r1, r0, len, 6).translate(0, len / 2, 0).scale(1, 1, 1.06), cream, g); return g; };
      const c0 = seg(F.head, 0.047, 0.032, 0.045, 0.084), c1 = seg(c0, 0.032, 0.018, 0.04, 0.045), c2 = seg(c1, 0.018, 0.006, 0.035, 0.04);
      add(new THREE.IcosahedronGeometry(0.013, 0), bone, c2, 0, 0.037, 0);
      X.cap = [c0, c1, c2];
      X.capRest = [0.3, 1.1, 1.0];                // (a turn about z takes it back, away from the face)
      X.capS = X.cap.map(() => ({ x: 0, v: 0 }));
      // A mug in its left hand, kept upright, and what comes off it.
      const mug = (X.mug = joint(F.arms[1].hand, 0.006, -0.008, 0));
      add(new THREE.CylinderGeometry(0.0125, 0.011, 0.026, 8), bone, mug, 0.008, 0, 0);
      const handle = add(new THREE.TorusGeometry(0.0075, 0.0022, 4, 8), bone, mug, -0.006, 0, 0, false);
      handle.rotation.y = HALF;
      const sm = new THREE.MeshBasicMaterial({ color: C.cream, transparent: true, opacity: 0, depthWrite: false });
      k.mats.push(sm);
      X.steam = [0, 1, 2].map((i) => {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.0045, 0), sm.clone());
        k.geos.push(m.geometry); k.mats.push(m.material);
        mug.add(m);
        return { m, ph: i / 3 };
      });
      // Zs, when it nods off.
      const zs = new THREE.Shape([[0, 0], [1, 0], [1, 0.2], [0.36, 0.8], [1, 0.8], [1, 1], [0, 1], [0, 0.8], [0.64, 0.2], [0, 0.2]].map(([x, y]) => new THREE.Vector2((0.5 - x) * 0.022, (y - 0.5) * 0.022)));
      const zg = new THREE.ExtrudeGeometry(zs, { depth: 0.003, bevelEnabled: false });
      k.geos.push(zg);
      X.zs = pool([0, 1, 2].map(() => {
        const m = new THREE.Mesh(zg, new THREE.MeshBasicMaterial({ color: C.bone, transparent: true, opacity: 0, depthWrite: false }));
        k.mats.push(m.material);
        m.visible = false; m.renderOrder = 4;
        F.root.add(m);
        return m;
      }));
      X.zT = 0;
      return X;
    },
    carry(P, X, W) {
      // The mug stays in front of it, and that arm hardly swings.
      const w = 1 - (W.actK || 0) * 0.6;
      P[SW + 1] = lerp(P[SW + 1], 0.42 + 0.12 * (P[SW + 1] - 0.05), w); P[ELB + 1] = lerp(P[ELB + 1], 1.15, w); P[OUT + 1] = lerp(P[OUT + 1], 0.02, w);
    },
    fidgets: [
      { // A yawn that takes the whole of it, arms up and out, and a sip to get over it.
        dur: 4.2,
        pose(Q, s) {
          const yawn = bell(s, 0.1, 0.8, 1.7, 2.3), sip = bell(s, 2.4, 2.8, 3.5, 3.95);
          to(Q, SW, 2.6, yawn); to(Q, OUT, 0.3, yawn); to(Q, ELB, 0.35, yawn);
          to(Q, SW + 1, 2.2, yawn * 0.8); to(Q, OUT + 1, -0.3, yawn);
          Q[HZ] += 0.38 * yawn - 0.12 * sip; Q[LEAN] += 0.14 * yawn; Q[SQ] *= 1 + 0.05 * yawn; Q[BY] += 0.004 * yawn;
          to(Q, SW + 1, 0.78, sip); to(Q, ELB + 1, 2.15, sip); to(Q, OUT + 1, -0.18, sip);
        },
        props(s, X) { X.yawn = bell(s, 0.3, 0.8, 1.6, 2.1); },
      },
      { // It nods off where it stands, Zs go up, then it starts awake.
        dur: 4.6,
        pose(Q, s) {
          const nod = smooth(0.2, 2.6, s) * (1 - smooth(3.4, 3.55, s)), jolt = bell(s, 3.4, 3.5, 3.6, 4.2);
          Q[HZ] -= 0.55 * nod - 0.25 * jolt; Q[LEAN] -= 0.1 * nod; Q[ROLL] += 0.04 * nod * Math.sin(s * 1.3);
          Q[HIP] += 0.05 * nod; Q[HIP + 1] += 0.05 * nod; Q[KNEE] += 0.12 * nod; Q[KNEE + 1] += 0.12 * nod;
          Q[BY] += 0.008 * jolt; Q[SQ] *= 1 + 0.06 * jolt;
          to(Q, SW, 0.6, jolt); to(Q, OUT, -0.6, jolt); to(Q, OUT + 1, 0.4, jolt);
        },
        props(s, X) { X.doze = s > 0.9 && s < 3.3; },
      },
    ],
    // Its own: it sleepwalks into the card, arms out ahead, and wakes with a start when it bumps it.
    sig: {
      hit: 0.5, end: 1.2,
      pose(Q, s) {
        const walk = bell(s, 0.0, 0.25, 0.5, 0.56), wake = bell(s, 0.5, 0.6, 0.8, 1.15);
        Q[SW] = lerp(Q[SW], 1.5, walk) + 1.0 * wake; Q[ELB] = lerp(Q[ELB], 0.08, walk);
        Q[SW + 1] = lerp(Q[SW + 1], 1.35, walk) + 0.6 * wake; Q[ELB + 1] = lerp(Q[ELB + 1], 0.5, walk);
        Q[OUT] = 0.12 - 0.6 * wake; Q[OUT + 1] = -0.12 + 0.4 * wake;
        Q[HZ] = -0.4 * walk + 0.35 * wake; Q[HY] = 0; Q[LEAN] = -0.12 * walk + 0.2 * wake;
        Q[FWD] = 0.012 * walk - 0.01 * wake; Q[BY] += 0.01 * wake; Q[SQ] = 1 + 0.06 * wake;
      },
    },
    tick(X, W, P, dt, t) {
      // The cap flops behind on the stride and swings out when it stops or turns.
      const base = clamp(W.acc * 0.12 + Math.sin(2 * W.phase) * 0.12 * W.amt - (W.air ? W.vy * 0.1 : 0) - P[LEAN] * 0.6 + P[HZ] * -0.4, -0.7, 0.7);
      X.cap.forEach((g, i) => {
        g.rotation.z = X.capRest[i] + spring(X.capS[i], base * (0.6 + 0.4 * i), dt, 70 - 15 * i, 6);
        g.rotation.x = -clamp(W.yawRate * 0.05, -0.4, 0.4) * (i + 1) * 0.4;
      });
      X.mug.rotation.z = level(P, 1);
      for (const s of X.steam) {
        const u = (t * 0.55 + s.ph) % 1;
        s.m.position.set(0.008 + 0.004 * Math.sin(u * 9 + s.ph * 6), 0.017 + u * 0.05, 0.003 * Math.cos(u * 7));
        s.m.scale.setScalar(0.6 + u * 1.2);
        s.m.material.opacity = 0.45 * Math.sin(Math.PI * u) * (W.mode === 'cab' ? 0.6 : 1);
      }
      // Zs, while it dozes: up off its head, drifting back.
      const Z = X.zs;
      if (X.doze && (X.zT -= dt) <= 0) {
        X.zT = 0.75;
        const i = spawn(Z), m = Z.list[i];
        m.position.set(-0.01, 0.39, 0.02);
      }
      Z.list.forEach((m, i) => {
        const u = (Z.t[i] += dt) / 1.6;
        m.visible = u < 1;
        if (!m.visible) return;
        m.position.y += dt * 0.05; m.position.x -= dt * 0.022; m.position.z += Math.sin(u * 6 + i) * dt * 0.02;
        m.scale.setScalar(0.6 + 0.9 * u);
        m.material.opacity = 0.8 * Math.sin(Math.PI * u);
        W.faceLens(m);
      });
      X.doze = false;
    },
  },

  rocket: {
    look: { coat: 'cobalt', face: 'sky', leg: 'slate' },
    walk: { pace: 1.12, stride: 1.08, bounce: 1.25, swing: 1.1, twist: 1, lean: 0.07 },
    jump: 1.28,
    build(k, F) {
      const { C, add, joint, mat } = k, X = {};
      const cream = mat(C.sky), coal = mat(C.coal), foil = F.M.foil;
      // A flying helmet: a band round the top of the head, a dome, a fin along the crown, goggles up on the front.
      add(new THREE.BoxGeometry(0.087, 0.03, 0.097), cream, F.head, 0, 0.079, 0);
      add(new THREE.SphereGeometry(0.05, 8, 3, 0, TAU, 0, HALF).scale(0.98, 0.42, 1.1), cream, F.head, 0, 0.094, 0);
      const fin = new THREE.Shape([[-0.032, 0], [0.018, 0], [-0.026, 0.034]].map(([x, y]) => new THREE.Vector2(x, y)));
      add(new THREE.ExtrudeGeometry(fin, { depth: 0.004, bevelEnabled: false }).translate(0, 0, -0.002), foil, F.head, 0, 0.108, 0);
      add(new THREE.BoxGeometry(0.003, 0.009, 0.099), coal, F.head, 0.0445, 0.079, 0, false);
      for (const z of [1, -1]) {
        const g = add(new THREE.CylinderGeometry(0.0115, 0.0115, 0.008, 10), foil, F.head, 0.048, 0.079, z * 0.02);
        g.rotation.z = HALF;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0085, 10).rotateY(HALF), mat(C.slate, { roughness: 0.25, metalness: 0.5 }));
        lens.position.set(0.0525, 0.079, z * 0.02);
        F.head.add(lens);
      }
      // A belt, and the jetpack: two tanks with noses and nozzles, on straps.
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 6, 1, true).scale(0.75, 1, 1.02), foil, F.chest, 0, 0.012, 0, false);
      for (const z of [1, -1]) add(new THREE.BoxGeometry(0.066, 0.005, 0.007), coal, F.chest, 0, 0.09, z * 0.026, false);
      const pack = joint(F.chest, -0.048, 0.03, 0);
      add(new THREE.BoxGeometry(0.012, 0.05, 0.032), coal, pack, 0.012, 0.025, 0);
      const fm = new THREE.MeshBasicMaterial({ color: C.lit, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      k.mats.push(fm);
      X.flames = [];
      for (const z of [1, -1]) {
        add(new THREE.CylinderGeometry(0.0145, 0.0145, 0.062, 8), foil, pack, 0, 0.031, z * 0.021);
        add(new THREE.CylinderGeometry(0, 0.0145, 0.022, 8), cream, pack, 0, 0.073, z * 0.021);
        add(new THREE.CylinderGeometry(0.0105, 0.014, 0.01, 8), coal, pack, 0, -0.005, z * 0.021);
        const f = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0012, 0.05, 7).translate(0, -0.025, 0), fm);
        f.position.set(0, -0.01, z * 0.021);
        f.renderOrder = 4;
        k.geos.push(f.geometry);
        pack.add(f);
        X.flames.push(f);
      }
      X.fire = 0; X.fireTo = 0;
      return X;
    },
    fidgets: [
      { // It can't stand still: up on its toes, bounce, bounce, a look back at the tanks, a puff of them.
        dur: 3.2,
        pose(Q, s, X, W, t) {
          const b = bell(s, 0.1, 0.35, 1.7, 2.0), look = bell(s, 1.9, 2.2, 2.6, 2.9), hop = bell(s, 2.55, 2.7, 2.8, 3.05);
          const bo = Math.abs(Math.sin(s * 7.5)) * b;
          Q[BY] += 0.012 * bo + 0.03 * hop; Q[ANK] -= 0.35 * b; Q[ANK + 1] -= 0.35 * b; Q[KNEE] += 0.12 * (1 - bo) * b; Q[KNEE + 1] += 0.12 * (1 - bo) * b;
          to(Q, SW, 0.4 + 0.3 * bo, b); to(Q, SW + 1, 0.4 + 0.3 * bo, b); to(Q, ELB, 1.2, b); to(Q, ELB + 1, 1.2, b);
          Q[HY] += 1.1 * look; Q[TWIST] += 0.5 * look; Q[HZ] += 0.1 * look;
          to(Q, SW, -0.6, hop); to(Q, SW + 1, -0.6, hop); Q[LEAN] += 0.1 * hop;
        },
        props(s, X) { X.fireTo = Math.max(bell(s, 2.5, 2.6, 2.85, 3.1), 0.25 * bell(s, 2.0, 2.2, 2.5, 2.6)); },
      },
      { // Stretches, like before a launch: one arm over, then the other.
        dur: 3.0,
        pose(Q, s) {
          const a = bell(s, 0.1, 0.5, 1.2, 1.5), b = bell(s, 1.4, 1.8, 2.5, 2.9);
          to(Q, SW, 2.9, a); to(Q, OUT, 0.5, a); to(Q, ELB, 0.3, a); Q[ROLL] += 0.12 * a;
          to(Q, SW + 1, 2.9, b); to(Q, OUT + 1, -0.5, b); to(Q, ELB + 1, 0.3, b); Q[ROLL] -= 0.12 * b;
          Q[HZ] += 0.15 * (a + b);
        },
      },
    ],
    // Its own: a crouch, and a burst of the jetpack that throws it at the card.
    sig: {
      hit: 0.36, end: 0.95,
      pose(Q, s) {
        const dip = bell(s, 0.0, 0.16, 0.2, 0.28), go = bell(s, 0.22, 0.34, 0.5, 0.8);
        Q[HIP] += 0.5 * dip; Q[HIP + 1] += 0.5 * dip; Q[KNEE] += 0.9 * dip; Q[KNEE + 1] += 0.9 * dip;
        Q[LEAN] = -0.25 * dip - 0.55 * go; Q[FWD] = 0.055 * go; Q[BY] += 0.025 * go;
        Q[SW] = lerp(Q[SW], 1.6, go); Q[ELB] = lerp(Q[ELB], 0.05, go); Q[OUT] = -0.05;
        Q[SW + 1] = lerp(Q[SW + 1], -0.9, go); Q[ELB + 1] = 0.3;
        Q[HIP + 1] -= 0.5 * go; Q[KNEE + 1] += 0.7 * go; Q[HZ] = 0.25 * go; Q[HY] = 0;
      },
      props(s, X) { X.fireTo = bell(s, 0.2, 0.28, 0.5, 0.7); },
    },
    tick(X, W, P, dt, t) {
      // The jets: a lick of flame running, full going up, a flicker while it lands.
      const want = Math.max(X.fireTo || 0, W.air && W.vy > 0 ? 1 : W.air ? 0.35 : 0, W.runK * 0.3 * W.amt);
      X.fire += (want - X.fire) * Math.min(1, dt * (want > X.fire ? 22 : 7));
      for (const f of X.flames) {
        const fl = 0.85 + 0.15 * Math.sin(t * 47 + f.position.z * 300) + 0.1 * Math.sin(t * 29);
        f.visible = X.fire > 0.02 && W.mode !== 'cab';
        f.scale.set(0.7 + 0.3 * X.fire, X.fire * fl * 1.2, 0.7 + 0.3 * X.fire);
        f.material.opacity = 0.75 * clamp(X.fire * 1.5);
      }
      X.fireTo = 0;
    },
  },

  operator: {
    look: { coat: 'rust', face: 'sky', leg: 'coal' },
    walk: { pace: 1, stride: 1, bounce: 0.6, swing: 0.8, twist: 0.6, lean: 0.005, steady: 0.7 },
    build(k, F) {
      const { C, add, joint, mat } = k, X = {};
      const cream = mat(C.cream, { roughness: 0.95 }), coal = mat(C.coal), bone = mat(C.bone), foil = F.M.foil;
      // A hard hat: dome, a brim that comes forward to a peak, a ridge, and a lamp that is lit.
      add(new THREE.SphereGeometry(0.052, 8, 4, 0, TAU, 0, HALF).scale(1, 0.62, 1.06), cream, F.head, 0, 0.082, 0);
      add(new THREE.CylinderGeometry(0.056, 0.058, 0.004, 12).scale(1.08, 1, 1), cream, F.head, 0.005, 0.083, 0);
      add(new THREE.BoxGeometry(0.066, 0.006, 0.01), cream, F.head, 0, 0.11, 0);
      const lamp = add(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 10), coal, F.head, 0.05, 0.097, 0);
      lamp.rotation.z = HALF;
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.0068, 10).rotateY(HALF), new THREE.MeshBasicMaterial({ color: C.lit }));
      glow.position.set(0.0545, 0.097, 0);
      k.geos.push(glow.geometry); k.mats.push(glow.material);
      F.head.add(glow);
      // A vest with two reflective bands round it.
      for (const y of [0.03, 0.06]) add(new THREE.CylinderGeometry(0.0395 - y * 0.06, 0.04 - y * 0.06, 0.008, 6, 1, true).scale(0.75, 1, 1.02), foil, F.chest, 0, y, 0, false);
      // A cog on its back that turns: the machine runs.
      const cog = new THREE.Shape(), n = 8;
      for (let i = 0; i <= n * 4; i++) {
        const a = (i / (n * 4)) * TAU, r = i % 4 < 2 ? 0.03 : 0.023;
        if (i) cog.lineTo(Math.cos(a) * r, Math.sin(a) * r); else cog.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      cog.holes.push(new THREE.Path().absarc(0, 0, 0.008, 0, TAU, true));
      X.cog = add(new THREE.ExtrudeGeometry(cog, { depth: 0.006, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.003).rotateY(HALF), foil, F.chest, -0.04, 0.056, 0);
      // A clipboard in its left hand, kept upright to read; a pen and a wrench when it wants them.
      const cb = (X.clip = joint(F.arms[1].hand, 0.008, -0.006, 0));
      add(new THREE.BoxGeometry(0.004, 0.052, 0.04), bone, cb, 0.006, 0.012, 0);
      add(new THREE.BoxGeometry(0.006, 0.008, 0.016), foil, cb, 0.006, 0.037, 0, false);
      for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.001, 0.003, 0.026), coal, cb, 0.0085, 0.024 - i * 0.01, 0.002, false);
      const pen = (X.pen = joint(F.arms[0].hand, 0, -0.004, 0));
      add(new THREE.CylinderGeometry(0.0025, 0.002, 0.03, 5).translate(0, -0.012, 0), coal, pen, 0, 0, 0, false);
      pen.visible = false;
      const wr = (X.wrench = joint(F.arms[0].hand, 0, -0.004, 0));
      add(new THREE.BoxGeometry(0.006, 0.04, 0.004).translate(0, -0.018, 0), foil, wr);
      for (const z of [1, -1]) add(new THREE.BoxGeometry(0.006, 0.012, 0.004), foil, wr, 0, -0.042, z * 0.006);
      wr.visible = false;
      return X;
    },
    carry(P, X, W) {
      const w = 1 - (W.actK || 0) * 0.8;
      P[SW + 1] = lerp(P[SW + 1], 0.5 + 0.1 * (P[SW + 1] - 0.05), w); P[ELB + 1] = lerp(P[ELB + 1], 1.3, w); P[OUT + 1] = lerp(P[OUT + 1], 0.1, w);
    },
    fidgets: [
      { // Down the list: a tick, a tick, a tick; a look round to see it all running; a tap of the hat.
        dur: 4.4,
        pose(Q, s) {
          const read = bell(s, 0.1, 0.45, 2.1, 2.5), look = bell(s, 2.3, 2.6, 3.0, 3.3), hat = bell(s, 3.2, 3.5, 3.8, 4.2);
          let tick = 0;
          for (const at of [0.8, 1.25, 1.7]) tick = Math.max(tick, bell(s, at - 0.08, at, at + 0.02, at + 0.15));
          to(Q, SW + 1, 0.7, read); to(Q, ELB + 1, 1.55, read);
          to(Q, SW, 0.8 + 0.1 * tick, read); to(Q, ELB, 1.55 - 0.2 * tick, read); to(Q, OUT, 0.3, read);
          Q[HZ] -= 0.35 * read; Q[HY] += 0.5 * look * Math.sin((s - 2.3) * 3); Q[HZ] += 0.1 * look;
          to(Q, SW, 2.35, hat); to(Q, ELB, 1.75, hat); to(Q, OUT, 0.2, hat); Q[HZ] -= 0.12 * hat;
        },
        props(s, X) { X.penK = bell(s, 0.2, 0.45, 2.0, 2.3); },
      },
      { // A look at its wrist, a nod: on time.
        dur: 2.6,
        pose(Q, s) {
          const k = bell(s, 0.1, 0.45, 1.8, 2.3), nod = bell(s, 1.3, 1.45, 1.55, 1.75);
          to(Q, SW, 1.2, k); to(Q, ELB, 1.6, k); to(Q, OUT, 0.55, k);
          Q[HZ] -= 0.4 * k + 0.15 * nod; Q[HY] += 0.3 * k;
        },
      },
    ],
    // Its own: the wrench, and three smart taps.
    sig: {
      hit: 0.34, end: 1.0,
      pose(Q, s) {
        const k = bell(s, 0.0, 0.2, 0.78, 1.0);
        let tap = 0;
        for (const at of [0.34, 0.5, 0.66]) tap = Math.max(tap, bell(s, at - 0.07, at, at + 0.01, at + 0.09));
        Q[SW] = lerp(Q[SW], 1.25 + 0.3 * (1 - tap), k); Q[ELB] = lerp(Q[ELB], 0.75 - 0.6 * tap, k); Q[OUT] = 0.04;
        Q[LEAN] = -0.08 * k - 0.05 * tap; Q[HZ] = 0.05; Q[HY] = 0;
      },
      props(s, X) { X.wrenchK = bell(s, 0.02, 0.2, 0.8, 1.0); },
    },
    tick(X, W, P, dt) {
      X.cog.rotation.x += dt * lerp(1.2, 5, W.amt) * (W.mode === 'cab' ? 2 : 1);
      X.clip.rotation.z = level(P, 1) + 0.35;
      grow(X.pen, X.penK || 0);
      grow(X.wrench, X.wrenchK || 0);
      X.penK = X.wrenchK = 0;
    },
  },
};

/** The stock its coat is cut from: a flat colour, or for Night Shift, pyjama stripes. */
export function coatOf(k, look) {
  if (look.coat !== 'stripes') return k.mat(k.C[look.coat]);
  const tex = k.print(8, 64, (g, w, h) => {
    g.fillStyle = k.C.cream; g.fillRect(0, 0, w, h);
    g.fillStyle = k.C.slate;
    for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 7);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return k.mat(k.C.bone, { map: tex });
}

/** A small printed sheet (canvas), owned by the ride so it goes when the ride does. */
export function printer(owned) {
  return (w, h, draw) => {
    const [c, g] = canvas2d(w, h);
    draw(g, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    owned.push(tex);
    return tex;
  };
}
