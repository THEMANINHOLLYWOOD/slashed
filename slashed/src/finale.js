// Wrapped — the finale: what came back.
//
// The last chapter of the reel, and the one the whole year has been walking toward. The card turns out of
// the dark; a wreath of the year's cards closes round it from the top, both ways at once, while coins come home
// to it and the figure counts; the two ends of the wreath meet under the card on the very frame the count lands,
// and a ring of light goes out from it; every beat after that runs round the wreath like a hand along a harp;
// then the wreath opens, turning, and the lens goes in on the wordmark and stays there.
//
// Nothing here can touch anything else, by arrangement rather than by luck:
//   · The wreath is N cards standing on one circle round the card, each with its long edge along its own radius,
//     like the blades of an iris. A blade only ever (a) runs along the circle in a train with the others, the
//     same angle apart (STEP) from the moment it appears;
//     (b) slides out along its own radius, all of them by the same amount; (c) twists about its own radius, by
//     TWIST_MAX at most. At the circle's inner edge neighbours are IN × STEP apart, and a blade twisted that far
//     is narrower than that by CLEAR, so two blades cannot meet. The whole wreath may turn as one.
//   · The wreath's inner edge (IN) is further out than the card's corner reaches however the card is turned
//     (REACH, its half-diagonal), so the card can be spun inside the wreath.
//   · The floor is under all of it: the wreath's lowest point, fully open, is still above it (see HERO_Y).
//   · The coins come down the lens's own axis, in front of everything, and are gone before they reach the card.
//     A coin r from the axis is at least 0.4 + r in front of the card's plane; the card turned by YIELD_BY or less reaches
//     no further forward than 0.72 r there, and turned further than that the coins have already let go (they
//     fade between YIELD_FROM and YIELD_BY), so a card spun by a beat or by a hand never meets one.
//   · A blade is small until it is half a step from the top, where the two trains set out side by side: at every
//     point of that first half step the pair are further apart than they are wide.
//
// Remove this file and its two lines in shots.js and the chapter goes back to the old shot (`returned`).

import * as THREE from 'three';
import { turnOnce, turnStep } from './util.js';
import { CARD, TAU, AX, AY, AZ, lerp, clamp, smooth, damp, ease, span, canvas2d, LIGHT_ONLY } from './kit.js';

// (Exported for the wreath that loops, wreath.js: the same wreath, kept to the same rules.)
export const HERO_S = 1.55;
export const REACH = Math.hypot(CARD.w, CARD.h) * 0.5 * HERO_S;              // 1.45: the card's corner, from its middle
export const N = 44, HALF = N / 2, STEP = TAU / N;
export const BS = 0.42;                                                       // a blade is a card at this size
export const IN = 1.68;                                                       // the wreath's inner edge (REACH + 0.23)
export const RC = IN + CARD.w * BS * 0.5;                                     // where a blade's middle rides
export const OUT = IN + CARD.w * BS;
export const TWIST = 0.34, TWIST_MAX = 0.46;                                  // how far a blade shows its face, at rest and at most
// At most twisted a blade is this wide across the circle; its neighbour is IN × STEP away.
const CLEAR = IN * STEP - (CARD.h * BS * Math.sin(TWIST_MAX) + CARD.thick * BS);   // 0.05
export const OPEN = 0.5;                                                      // how far the wreath opens at the end
export const HERO_Y = OUT + OPEN + 0.35;                                      // 3.2: its lowest point stays 0.35 over the floor
const COINS = { lanes: 4, per: 9 };
const YIELD_FROM = 0.5, YIELD_BY = 0.62;                               // radians the card may be turned before the coins let go

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
const eu = new THREE.Euler();
const va = new THREE.Vector3(), vb = new THREE.Vector3();
const ma = new THREE.Matrix4();

/** The pieces that are this shot's own: silver coins, the ring of light (gold), and the glow behind the card. */
export function kit(S) {
  if (S.finaleKit) return S.finaleKit;
  const g = new THREE.CylinderGeometry(0.105, 0.105, 0.018, 32);
  g.rotateX(Math.PI / 2);
  const coins = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({
    color: 0xe4e8ee, metalness: 1, roughness: 0.24, envMapIntensity: 1.9,
    emissive: new THREE.Color(0xc9d2e2), emissiveIntensity: 0.3,
  }), COINS.lanes * COINS.per);
  coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coins.frustumCulled = false;
  // (No shadow: a coin flying in front of the card would print a dark spot on it, which reads as dirt, not as a coin.)
  // Light only adds (LIGHT_ONLY): how bright each of these is, is its colour, so black is "off". The glow is a
  // soft disc painted white-to-black, not white-to-clear, for the same reason.
  const light = (extra) => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true, ...LIGHT_ONLY, ...extra });
  const [cv, g2] = canvas2d(128, 128);
  const gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.22, '#8a8a8a'); gr.addColorStop(0.55, '#262626'); gr.addColorStop(1, '#000');
  g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
  // The rings write depth, so the lens focuses on them where they are (in the card's plane) and they stay a hairline;
  // left out of the depth they would be blurred with the dunes far behind them, into a band of smoke.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.989, 1, 200), light({ depthWrite: true }));
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.994, 1, 200), light({ depthWrite: true }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), light({ map: new THREE.CanvasTexture(cv) }));
  const rig = new THREE.Group();
  rig.add(coins, ring, ring2, glow);
  rig.visible = false;
  S.world.add(rig);
  return (S.finaleKit = { rig, coins, ring, ring2, glow });
}

/** The frame the whole wreath sits in: over the words on a wide screen, a little above the middle on a tall one. */
function wide(S, k = 1) {
  const fr = S.above(HERO_Y - OUT - 0.3, HERO_Y + OUT + 0.3);
  if (fr) return { at: [0, fr.y, 0], az: -6, el: 2, box: [5.2 * k, Math.max(7.6, fr.h) * k], shift: [0, fr.shift] };
  // (…unless that puts the foot of the wreath in the words, on a short phone: then it keeps to the room over them.)
  return { at: [0, HERO_Y, 0], az: -6, el: 2, box: [5.5 * k, 9.4 * k], shift: [0, 0.25], band: [HERO_Y - OUT - 0.3, HERO_Y + OUT + 0.3, 0.025, k] };
}

/** Where the lens is this instant, to start the next move from (so one move hands over to the next without a jump). */
const now = (S) => S.framing(S.cam && S.cam.dur > 0 ? S.cam.t / S.cam.dur : 1);

/** A short swell and a long fall: something struck. */
export const struck = (t, fall = 3) => (t <= 0 ? 0 : (1 - Math.exp(-30 * t)) * Math.exp(-fall * t));

export const finale = {
  lens: { range: 2.8, near: 3.2, bloom: 0.7, streak: 0.62, fog: 0.02, haze: 1, par: 3 },
  caption: [0, -1.6, 0.6, 0.8],
  setup(S, p = {}) {
    const st = S.state, K = kit(S);
    st.lead = p.lead || 0;                                       // how long the stage is alone before the words come
    st.landAt = p.landAt ?? st.lead + 2.9;                       // when the count lands: the wreath closes on it
    st.holdAt = p.holdAt ?? st.landAt + 6;                       // when the lens goes in on the wordmark
    st.holdBy = p.holdBy ?? (isFinite(st.holdAt) ? st.holdAt : st.landAt + 6);   // (…or about when, where the reel's last beat is to say)
    st.from = Math.max(0.15, st.lead - 0.35);                    // when the wreath starts round
    st.n = S.use(N);
    st.u = new Float32Array(COINS.lanes * COINS.per);
    // The coins set out when the words do and are all home 0.55 s before the count lands: each takes 0.7 of that
    // time on the way, and the nine rounds of four set out across the other 0.3.
    st.flowFor = Math.max(0.8, st.landAt - 0.55 - (st.lead + 0.25));
    st.rate = 1 / (0.7 * st.flowFor);
    for (let i = 0; i < st.u.length; i++) st.u[i] = -(((i / COINS.lanes) | 0) / (COINS.per - 1)) * 0.3 * st.flowFor * st.rate - (i % COINS.lanes) * 0.012 - 0.01;
    st.flash = 0; st.flip = 0; st.flipV = 0; st.flipTo = st.flipMid = st.flipMidV = 0; st.hold = false; st.hit = false; st.cueT = -9; st.turn = 0; st.face = 0;
    st.back = false;
    S.heroOn();
    S.heroRig.position.set(0, HERO_Y, 0);
    S.heroRig.scale.setScalar(HERO_S);
    K.rig.visible = true;
    K.rig.position.set(0, HERO_Y, 0);
    K.ring.material.color.setScalar(0); K.ring2.material.color.setScalar(0); K.glow.material.color.setScalar(0);
    K.glow.position.set(0, 0, -0.5);
    S.goldAt = 0.95;                                             // only a blade truly lit turns gold, not one being born
    S.spark.color.set(0xe6edff);                                 // this light is silver here (exit gives it back)
    st.rimWas = S.rim.color.getHex(); S.rim.color.set(0xe3e9f5); // and so is the light from behind
    S.light({ from: [-3.2, HERO_Y + 11, 8], at: [0, HERO_Y, 0], angle: 19, power: 285, haze: 1, rim: 1.5, rimFrom: [6, HERO_Y + 2.5, -8], fill: 0.34 });
    // It opens close on the card, edge-on in the dark, and draws back as the wreath goes round it.
    S.shoot({ ...wide(S, 0.62), az: 13, el: 4 }, wide(S), st.landAt + 0.25, ease.inOut);
  },

  update(S, dt, el) {
    const st = S.state, K = S.finaleKit, t = S.time;
    const since = el - st.landAt;                                // seconds since the count landed
    const waiting = el <= st.lead + 0.25;                        // the card alone, before the words
    const flowing = !waiting && since < -0.55;

    // The count lands: one ring of light, and the lens leans in with it.
    if (!st.hit && since >= 0) {
      st.hit = true;
      st.flash = 1.6;
      S.shoot(now(S), { ...wide(S, 0.93), az: -2 }, 0.5, ease.out);
      S.emit('struck', {});
    }
    if (st.hit && !st.back && since >= 0.55) {                    // …and draws back, slowly, for the beats
      st.back = true;
      const w = wide(S);
      S.shoot(now(S), { ...w, az: 4, el: 3 }, Math.max(2, st.holdBy - el), ease.inOut);
    }
    // Once the last beat is said, come in close on the wordmark and stay there.
    if (!st.hold && el >= st.holdAt) {
      st.hold = true;
      const wx = CARD.wordmark[0] * HERO_S, wy = HERO_Y + CARD.wordmark[1] * HERO_S;
      S.shoot(now(S), { at: [wx + 0.26, wy - 0.12, 0], az: -4, el: 3, box: [1.3, 1.12], shift: [0, 0] }, 2.1, ease.inOut);
      S.lens.range = 1.2; S.lens.near = 1.4;
    }
    const settle = st.hold ? ease.inOut(span(el, st.holdAt, 1.5)) : 0;

    // ---- the card: out of the dark edge-on, then at rest with a slow sway; a beat turns it over and back.
    const arrive = ease.outQuint(span(el, 0.1, Math.max(1.6, st.lead + 0.6)));
    const g = S.grabStep(dt);
    turnStep(st, dt);                                          // (a tap: one smooth turn round, no swing back)
    const sway = 1 - settle;
    const yaw = (0.26 + Math.sin(t * 0.22) * 0.04) * sway * arrive + (1 - arrive) * 1.5 + g.ry + g.hy + st.flip;
    q1.setFromEuler(eu.set((-0.08 + Math.sin(t * 0.3) * 0.02) * sway + g.rx + g.hx, yaw, 0.025 * sway));
    S.heroRig.quaternion.copy(q1);
    S.heroRig.scale.setScalar(HERO_S * (0.86 + 0.14 * arrive) * (1 + 0.035 * struck(since, 5)));
    S.heroRig.position.y = HERO_Y + Math.sin(t * 0.8) * 0.03 * sway;
    const turned = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) + Math.abs(g.rx + g.hx);   // how far round it is

    // ---- the wreath: two trains of blades from the top, meeting under the card as the count lands.
    const run = ease.inOut(span(el, st.from, st.landAt - st.from));          // 0 → 1: how far round the trains are
    const reachK = run * (HALF - 0.5) * STEP;                                // the angle the head of each train has run
    const open = st.hold ? ease.inOut(span(el, st.holdAt, 2.1)) : 0;
    const out = OPEN * open + 0.26 * struck(since, 3.2);                     // all of them, along their own radii
    if (st.hold) st.turn += dt * 0.07 * open;                                // the opened wreath turns as one
    const cue = el - st.cueT;
    for (let i = 0; i < N; i++) {
      const side = i < HALF ? 1 : -1, k = i < HALF ? i : i - HALF;           // k: its place in its train, 0 at the top
      const gone = reachK - (HALF - 1 - k) * STEP;                           // how far this blade has run from the top
      const born = smooth(0, STEP * 0.5, gone);                             // full size by the time it is half a step from the top
      const a = Math.PI / 2 - side * Math.min(Math.max(gone, 0), (k + 0.5) * STEP) + st.turn;
      // A ripple runs down both trains on every beat, and all of them answer when the count lands.
      const ripple = Math.exp(-Math.pow((cue - 0.05 - k * 0.03) / 0.17, 2));
      const lit = clamp(ripple + struck(since - k * 0.012, 2.6) + st.flash * 0.1);
      const twist = TWIST + (TWIST_MAX - TWIST) * lit + Math.sin(t * 0.7 + k * 0.5) * 0.02 * (1 - lit);
      const r = RC + out;
      q2.setFromAxisAngle(AZ, a);
      q3.setFromAxisAngle(AX, -side * (Math.PI / 2 - Math.min(TWIST_MAX, twist)));   // mirrored, like a laurel: every face turns up to the light
      S.put(i, Math.cos(a) * r, HERO_Y + Math.sin(a) * r, 0, q2.multiply(q3), BS * born);
      S.G[i] = lerp(S.G[i], 0.08 + lit * 1.3 + (1 - born) * 0.22, damp(10, dt));   // (a blade being born only warms: more burns it white)
    }

    // ---- the coins: down the lens's axis in four turning lanes, absorbed in the light in front of the card.
    const yielded = 1 - smooth(YIELD_FROM, YIELD_BY, turned);
    const C = K.coins, n = st.u.length;
    // The lanes reach as far under the card as the room over the words lets them, and no further: a coin on its
    // way in is never behind the figure it is being added to. (Over the card they are as tall as they were.)
    let low = 0.86;
    if (S.lee && !S.lent) {
      for (let far = 1; far > 0.1; far -= 0.15) {
        const w = Math.pow(far, 1.15);
        low = Math.min(low, (HERO_Y - S.heightAt(S.lee.bottom - 0.03, 0, 0.52 + 3.6 * w) - 0.3) / (0.1 + 3.4 * w));
      }
      low = Math.max(0.15, low);
    }
    for (let i = 0; i < n; i++) {
      let u = st.u[i];
      if (u < 1.5) {
        u += dt * (waiting ? 0 : flowing ? st.rate : 0.9);                   // the count nearly in: any still out hurry home
        if (u >= 1) { st.flash = Math.max(st.flash, 0.5); u = 2; }           // absorbed; 2 = spent
        st.u[i] = u;
      }
      const lane = i % COINS.lanes, on = u >= 0 && u < 1, k = clamp(u), far = 1 - k;
      const r = 0.1 + 3.4 * Math.pow(far, 1.15);
      const a = lane * (TAU / COINS.lanes) + 5.4 * k + 0.4;
      va.set(Math.cos(a) * r, Math.sin(a) * r * (Math.sin(a) < 0 ? low : 0.86), 0.52 + 3.6 * Math.pow(far, 1.15));
      q1.setFromAxisAngle(AY, t * 3.1 + i * 1.7);
      const s = on ? smooth(0, 0.1, k) * (1 - smooth(0.8, 0.97, k)) * yielded : 0;
      ma.compose(va, q1, vb.setScalar(Math.max(s, 0.0001)));
      C.setMatrixAt(i, ma);
    }
    C.instanceMatrix.needsUpdate = true;

    // ---- the light: a spark where the coins land, a glow behind the card, a ring going out when the count lands.
    st.flash *= Math.exp(-5 * dt);
    S.spark.position.set(0, HERO_Y, 0.8);
    S.spark.intensity = st.hold ? st.flash * 1.6 * (1 - settle) : st.flash * 3.2 + (flowing ? 0.5 : 0.22 * arrive);
    const gs = 5.2 + 2.2 * struck(since, 2.2);
    K.glow.scale.set(gs, gs, 1);
    const gk = (0.1 * arrive + 0.12 * run + st.flash * 0.08 + 0.34 * struck(since, 2.4)) * (1 - 0.6 * settle);
    K.glow.material.color.setRGB(gk * 0.92, gk * 0.95, gk);            // silver, a breath cool
    // (A ring has gone out by the time it would reach the words under the wreath: it is not drawn across them.)
    const edge = S.lee && !S.lent ? HERO_Y - S.heightAt(S.lee.bottom - 0.02, 0, 0) : Infinity;
    const ringAt = (m, delay, reach, life) => {
      const x = (since - delay) / life;
      if (x <= 0 || x >= 1) { m.material.color.setScalar(0); return; }
      const R = IN * 0.7 + reach * ease.outQuint(x);
      m.scale.set(R, R, 1);
      const v = Math.pow(1 - x, 2.4) * 0.62 * (edge === Infinity ? 1 : 1 - smooth(edge - 0.6, edge - 0.05, R));
      m.material.color.setRGB(v, v * 0.8, v * 0.32);              // gold: the one light here that is not the card's own
    };
    ringAt(K.ring, 0, 5.0, 1.5);
    ringAt(K.ring2, 0.18, 3.3, 1.3);
    if (st.hold) S.key.intensity = lerp(S.key.intensity, 150, damp(2, dt));
  },

  down(S) { S.grab.on = !!S.pickHero(); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },
  tap(S) {
    if (!S.pickHero()) return false;
    const st = S.state;
    turnOnce(st);                                                  // once round
    st.cueT = S.el;
    st.face = (st.face + 1) % 3;
    S.emit('focus', { face: st.face });
    return true;
  },
  /** Each beat runs round the wreath (until the lens has come in close). The card stays where it is: only a hand turns it. */
  cue(S) {
    const st = S.state;
    if (st.hold) return;
    st.cueT = S.el;
    for (let i = 0; i < COINS.lanes * 3; i++) st.u[i] = -0.04 - ((i / COINS.lanes) | 0) * 0.11 - (i % COINS.lanes) * 0.02;   // and a few more coins come home
  },
  exit(S) {
    if (S.finaleKit) S.finaleKit.rig.visible = false;
    if (S.spark) { S.spark.intensity = 0; S.spark.color.setHex(S.spark.userData.base); }
    S.goldAt = S.goldAt0;
    if (S.rim && S.state && S.state.rimWas != null) S.rim.color.setHex(S.state.rimWas);
  },
};
