// Slashed — the wreath, looping: the reel's finale (finale.js) as ten seconds that play for ever.
//
// It is what the year is shared as (ringloop.js: the picture and the video) and what stands at the head of the
// overview. Where the finale is told once, this is a round: the Slash card in its wreath of the year's cards,
// breathing. Every two beats a ripple runs down both halves of the wreath like a hand along a harp, and twice the
// card turns over and back; the wreath turns slowly as one. Then it lets go: it opens a little along its radii and
// the two halves run back up to the top and are gone into it, while the card draws back. On the hit (7.5 s, the
// downbeat of the last bar of the share score, loop.js) the card is knocked once round, the two halves race out
// from the top both ways, meet under the card (8.75 s) and a ring of light goes out from it. By ten seconds all of
// that has died away and the frame is the first frame again.
//
// Everything here is a pure function of where it is in the loop (`tau`, 0…10 s): nothing keeps a clock of its own,
// so a film can ask for any frame (ringloop.js sets `S.state.tau`), and the live picture just plays the stage's.
//
// Nothing can touch anything else, by the finale's own arrangement (see the head of finale.js) and only that:
//   · the blades run along one circle in two trains, STEP apart; they slide out along their own radii, all by the
//     same amount; they twist about their own radii by TWIST_MAX at most; the wreath turns as one;
//   · the wreath's inner edge (IN) is outside the card's reach (REACH, its half-diagonal) however it turns, even
//     at the size the ring of light swells it to (×1.035), so the card can be knocked round inside it;
//   · a blade is small until it is half a step from the top, where the trains set out side by side and come home.
//
// Remove this file and its two lines in shots.js, and ringloop.js with its lines in share.js and main.js, and the
// year is shared as the poster with its card again.

import * as THREE from 'three';
import { TAU, AX, AZ, clamp, smooth, ease, span } from './kit.js';
import { N, HALF, STEP, RC, IN, REACH, TWIST, TWIST_MAX, OPEN, HERO_S, HERO_Y, kit, struck } from './finale.js';

export const WREATH = {
  T: 10,
  hit: 7.5,                       // the score's hit: the card is knocked round, the trains set out
  meet: 8.75,                     // …and meet under the card, two beats later
  cues: [1.25, 2.5, 3.75, 5.0],   // a ripple round the wreath, every two beats
  flips: [2.5, 5.0],              // the card turns over and back on these
  unwind: [6.1, 7.4],             // the two halves run back up to the top
};
const T = WREATH.T;
const SPIN = 3 * STEP;            // how far the closed wreath turns in a round: whole steps, so it comes home
// (The card struck by the ring of light swells by 3.5 %: still inside the wreath.)
if (REACH * 1.035 >= IN) console.warn('[slashed] wreath: the card can reach the wreath');

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
const eu = new THREE.Euler();

// From rest to 1 with no kick at the start and a long tail: a critically damped spring let go.
const settle = (t, rate) => (t <= 0 ? 0 : 1 - Math.exp(-rate * t) * (1 + rate * t));
// A card given a turn of the wrist at s = 0 (the finale's flip spring, solved): over and back, and still.
const WD = Math.sqrt(30 - 2.1 * 2.1);
const flipped = (s, v0) => (s <= 0 ? 0 : (v0 / WD) * Math.exp(-2.1 * s) * Math.sin(WD * s));
const wrap = (t) => ((t % T) + T) % T;

/** Where everything is, `tau` seconds into the round. */
export function wreathAt(tau) {
  const t = wrap(tau), p = (t / T) * TAU;
  const { hit, meet, unwind: [u0, u1] } = WREATH;
  const gone = 1 - smooth(T - 0.9, T, t);              // what the hit starts is over by the loop point
  const since = t - meet;                               // since the halves met (negative before)

  // How far round the two halves are (1: closed). They run back up to the top before the hit and race out from it.
  let run = 1;
  if (t >= u0 && t < hit) run = 1 - ease.inOut(span(t, u0, u1 - u0));
  else if (t >= hit && t < meet) run = 1 - Math.pow(1 - span(t, hit, meet - hit), 2);   // out at speed, home softly

  // Out along the radii: a breath before it lets go (and in again while the last blades are still small at the top),
  // and the push the ring of light gives.
  const breath = t < hit ? ease.inOut(span(t, 5.7, 0.8)) * (1 - smooth(7.0, 7.45, t)) : 0;
  const out = OPEN * breath + (since > 0 ? 0.26 * struck(since, 3.2) * gone : 0);

  // The closed wreath turns as one, slowly, from the moment it closes until it lets go, and turns back as it unwinds.
  const u = wrap(t - meet), shut = u0 - meet + T;
  const turn = t >= u0 && t < meet ? SPIN * (t < u1 ? 1 - ease.inOut(span(t, u0, u1 - u0)) : 0) : SPIN * smooth(0, shut, u);

  // The card: a slow sway (whole cycles per round), turned over on two cues, drawn back before the hit and knocked
  // once round by it (a whole turn: it is home by the loop point, where `gone` has let the turn finish).
  const tc = t - hit;
  const wind = tc < 0 ? smooth(6.2, hit - 0.05, t) : 1 - settle(tc, 16);
  const knock = tc < 0 ? 0 : 1 - (1 - settle(tc, 5.4)) * gone;
  let flip = 0;
  for (const c of WREATH.flips) flip += flipped(t - c, 12);
  // (It sways about the angle at which its face mirrors the lamp as silver: turned 0.1 and tipped back 0.11 its face
  // reads about 160 of 255 with next to nothing white; turned 0.3 it is a dark slab, at 0 it starts to glare.)
  const yaw = 0.12 + 0.14 * Math.sin(p) + 0.04 * Math.sin(2 * p + 1.1) - 0.32 * wind + TAU * knock + flip;
  const pitch = -0.11 + 0.04 * Math.sin(2 * p + 0.9) + 0.05 * wind;

  // Light: a little on every cue, a flash on the hit, and the strike when the halves meet.
  let cue = 0;
  for (const c of WREATH.cues) cue += struck(t - c, 4);
  const flash = tc > 0 ? struck(tc, 4) * gone : 0;
  const strike = since > 0 ? struck(since, 2.4) * gone : 0;
  return { t, p, gone, since, run, out, turn, yaw, pitch, cue, flash, strike };
}

/** How much a blade `k` from the top of its train is lit at `t`: the ripples, and the strike running down the train. */
function litAt(t, k, since, gone) {
  let r = 0;
  for (const c of WREATH.cues) r += Math.exp(-Math.pow((t - c - 0.05 - k * 0.03) / 0.17, 2));
  return clamp(r + (since > 0 ? struck(since - k * 0.012, 2.6) * gone : 0));
}

/** The frame the wreath sits in. `f` overrides (the overview and the film each say where it goes in their frame). */
function frameAt(W, f) {
  f = f || {};
  const sw = Math.sin(W.p);
  return {
    at: [0, HERO_Y + (f.dy || 0), 0],
    az: (f.az ?? -6) + 5 * sw, el: (f.el ?? 2) + 1.5 * Math.sin(2 * W.p + 0.6),
    box: f.box || [6.4, 6.4], shift: f.shift || [0, 0],
  };
}

export const wreath = {
  lens: { range: 2.8, near: 3.2, bloom: 0.7, streak: 0.62, fog: 0.02, haze: 1, par: 3 },
  fadeIn: 1.4,
  /**
   * @param p.frame  { box, shift, az, el, dy }: where the wreath sits in the frame
   * @param p.dress  (rig) => undo: the type's word cut into the card (types.js dressType), if wanted
   */
  setup(S, p = {}) {
    const st = S.state, K = kit(S);
    st.frame = p.frame || null;
    st.tau = null;                                       // set by a film; otherwise the stage's own clock
    st.n = S.use(N);
    S.heroOn();
    S.heroRig.position.set(0, HERO_Y, 0);
    S.heroRig.scale.setScalar(HERO_S);
    st.undress = p.dress ? p.dress(S.heroRig) : null;
    K.rig.visible = true;
    K.coins.visible = false;                             // the coins belong to the count, which this does not have
    K.rig.position.set(0, HERO_Y, 0);
    K.ring.material.color.setScalar(0); K.ring2.material.color.setScalar(0); K.glow.material.color.setScalar(0);
    K.glow.position.set(0, 0, -0.5);
    S.goldAt = 0.95;                                             // only a blade truly lit turns gold, not one being born
    S.spark.color.set(0xe6edff);
    st.rimWas = S.rim.color.getHex(); S.rim.color.set(0xe3e9f5);
    S.light({ from: [-3.2, HERO_Y + 11, 8], at: [0, HERO_Y, 0], angle: 19, power: 285, haze: 1, rim: 1.5, rimFrom: [6, HERO_Y + 2.5, -8], fill: 0.34 });
    const f = frameAt(wreathAt(0), st.frame);
    S.shoot(f, f, 1);
    this.update(S, 0, S.el);
  },

  update(S, dt, el) {
    const st = S.state, K = S.finaleKit;
    const W = wreathAt(st.tau ?? el);
    const { t, since, gone } = W;

    // The lens: a slow drift round the wreath and back, once a round.
    const f = frameAt(W, st.frame);
    if (S.cam) { S.cam.a = f; S.cam.b = f; S.cam.t = S.cam.dur; }

    // The card.
    q1.setFromEuler(eu.set(W.pitch, W.yaw, 0.025));
    S.heroRig.quaternion.copy(q1);
    S.heroRig.scale.setScalar(HERO_S * (1 + 0.035 * W.strike));
    S.heroRig.position.y = HERO_Y + Math.sin(2 * W.p + 0.4) * 0.03;

    // The wreath: two trains of blades from the top, one each way round.
    const reachK = W.run * (HALF - 0.5) * STEP;
    for (let i = 0; i < N; i++) {
      const side = i < HALF ? 1 : -1, k = i < HALF ? i : i - HALF;
      const gn = reachK - (HALF - 1 - k) * STEP;
      const born = smooth(0, STEP * 0.5, gn);
      const a = Math.PI / 2 - side * Math.min(Math.max(gn, 0), (k + 0.5) * STEP) + W.turn;
      const lit = litAt(t, k, since, gone);
      const twist = TWIST + (TWIST_MAX - TWIST) * lit + Math.sin(2 * W.p + a * 3) * 0.02 * (1 - lit);
      const r = RC + W.out;
      q2.setFromAxisAngle(AZ, a);
      q3.setFromAxisAngle(AX, -side * (Math.PI / 2 - Math.min(TWIST_MAX, twist)));
      S.put(i, Math.cos(a) * r, HERO_Y + Math.sin(a) * r, 0, q2.multiply(q3), 0.42 * born);
      S.G[i] = 0.08 + lit * 1.3 + (1 - born) * 0.8;
    }

    // The light: a spark at the card, a glow behind it, and the ring that goes out when the halves meet.
    S.spark.position.set(0, HERO_Y, 0.8);
    S.spark.intensity = 0.3 + 0.35 * W.cue + 2.2 * W.flash + 2.6 * W.strike;
    const gs = 5.2 + 2.2 * W.strike;
    K.glow.scale.set(gs, gs, 1);
    const gk = 0.16 + 0.04 * W.cue + 0.1 * W.flash + 0.34 * W.strike;
    K.glow.material.color.setRGB(gk * 0.92, gk * 0.95, gk);
    const ringAt = (m, delay, reach, life) => {
      const x = (since - delay) / life;
      if (x <= 0 || x >= 1) { m.material.color.setScalar(0); return; }
      const R = IN * 0.7 + reach * ease.outQuint(x);
      m.scale.set(R, R, 1);
      const v = Math.pow(1 - x, 2.4) * 0.62 * gone;
      m.material.color.setRGB(v, v * 0.78, v * 0.44);              // the ring of light goes out in gold
    };
    ringAt(K.ring, 0, 5.0, 1.15);
    ringAt(K.ring2, 0.18, 3.3, 1.0);
  },

  exit(S) {
    const st = S.state;
    if (st && st.undress) { st.undress(); st.undress = null; }
    if (S.finaleKit) { S.finaleKit.rig.visible = false; S.finaleKit.coins.visible = true; }
    if (S.spark) { S.spark.intensity = 0; S.spark.color.setHex(S.spark.userData.base); }
    S.goldAt = S.goldAt0;
    if (S.rim && st && st.rimWas != null) S.rim.color.setHex(st.rimWas);
  },
};
