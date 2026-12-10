// Wrapped Party — what an answer throws into the air over the table.
//
// The podium shot (shots.js) stands the players' cards in a row and gives each round its own move. This adds what
// fills the air round them as the answer lands, one thing per round (its `move`, ROUNDS in party.js):
//
//   rise  · Who moved the most money?   The money goes out: silver coins pour off the top of every card in a file,
//                                        arc back behind the row and sweep away over the dunes, more of them the more
//                                        it moved, each burning out into a point of light. Behind the winner, a glow.
//   stack · Who minted the most cards?  The cards are minted: one by one they come flying in out of the air in front,
//                                        nearly upright and spinning in their own plane like thrown cards, lie down
//                                        over their slot and slide in under their player's card, which rides up on
//                                        the pile. Behind the winner's card a hand of fresh cards then fans open,
//                                        turns once and goes back into the dark, burning into light.
//   glide · Whose money flew furthest?  The way each card came: a line of light out of the dunes far behind and off to
//                                        its player's side into the back of the card, as long as its miles, bright
//                                        points running along it toward the card.
//   wind  · Who practically lives here? Round each spinning card a dial of 24 hours in light, lit as far round as its
//                                        hours, its hand going round with the card.
//   flip  · Who clawed the most back?   Once the cards have turned over, coins spiral in out of the dark and land on
//                                        each card's face, every one a flash.
//
// Only while a round's answer is up: the awards (the row parked high, a list under it) keep the air to themselves.
//
// Clearance: nothing here passes through anything, by arrangement, and dev/partysky-check.js walks the two that move
// solid things through each other's way (the minted cards and the coins going out) and measures it.
//   · The row's columns are 1.8·s apart. Everything solid a player's answer throws stays within 0.88·s of the middle of
//     their own column, or behind everything solid in the row, so no two players' things can meet.
//   · Coins going out keep over their own card's top until they are behind the row, then go out at a depth of their
//     own player's (see `outflow`).
//   · Minted cards stay in front of the row (their middle at z 1.6 or more) until they lie as the pile lies, then slide
//     in along their own slot, parallel to the sheet under them; the cards in the air in a column are far enough apart
//     in depth, and over their slot, that they never meet one another, and the player's card rides up off the pile by
//     more than a sheet while one slides in (see `sheetPose`, `liftFor`).
//   · The winner's hand of cards stands behind everything solid in the row (see `hand`).
//   · Coins coming home spiral in along an axis aimed at the middle of the card's face and shrink to nothing in front
//     of it: a coin r from that axis is always further than r plus its own size in front of the card's middle, and
//     nothing of a card turning about its upright comes further forward than its distance from that upright.
//   · The miles line, the dial and every glint are light, not things.
//
// Remove this file, its import in shots.js and the lines there that call it (marked "partysky"), and the party
// answers as it did: the cards' own moves alone.

import * as THREE from 'three';
import { CARD, TAU, AX, AY, AZ, clamp, smooth, damp, ease, canvas2d, LIGHT_ONLY } from './kit.js';

export const FAN = 8;                  // cards the podium keeps aside for the winner's hand
const COINS = 112;                     // 16 a column at most, six columns, and a few to spare
const GLINTS = 520;
export const SLOT = 0.16;              // the height of one sheet of a pile (podium: 1.6 / PILE)
const DEAL = 0.24;                     // seconds between one minted card and the next
const FLY = 0.9;                       // seconds a minted card is in the air
const COME = 0.5, LAID = 0.74;         // …of which: coming in, then lying down over its slot; the rest it slides in
const UP = 0.62;                       // how high over its slot a card comes in, nearly upright…
const SMALL = 0.72;                    // …and drawn this much smaller, growing to full size as it lies down
const REACH = 0.88;                    // how far across from its column's middle anything solid may go (× s)
const HW = CARD.w / 2, HH = CARD.h / 2;

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
const va = new THREE.Vector3(), vs = new THREE.Vector3(), ma = new THREE.Matrix4(), ca = new THREE.Color();

/** A point of light: white-hot in the middle, a soft halo, and a faint four-pointed star. Black is nothing (added light). */
function glintMap() {
  const [c, g] = canvas2d(128, 128);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  g.globalCompositeOperation = 'lighter';
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#ffffff'); r.addColorStop(0.06, '#e9eefb'); r.addColorStop(0.18, '#4c5468'); r.addColorStop(0.42, '#12151c'); r.addColorStop(1, '#000000');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  for (const [w, h] of [[128, 2], [2, 128]]) {
    const s = w > h ? g.createLinearGradient(0, 0, 128, 0) : g.createLinearGradient(0, 0, 0, 128);
    s.addColorStop(0, '#000'); s.addColorStop(0.5, '#3c4253'); s.addColorStop(1, '#000');
    g.fillStyle = s; g.fillRect(64 - w / 2, 64 - h / 2, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The pools, made once per stage and kept. */
function pools(S) {
  if (S.partySky) return S.partySky;
  const cg = new THREE.CylinderGeometry(0.085, 0.085, 0.014, 28);
  cg.rotateX(Math.PI / 2);                                         // face to the lens, like a card
  const coins = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({
    color: 0xe6eaf1, metalness: 1, roughness: 0.3, envMapIntensity: 2, emissive: new THREE.Color(0xc3ccdc), emissiveIntensity: 0.5,
  }), COINS);
  coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coins.frustumCulled = false;
  coins.count = 0;
  for (let i = 0; i < COINS; i++) coins.setColorAt(i, ca.setRGB(1, 1, 1));
  coins.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const glints = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: glintMap(), transparent: true, depthWrite: false, toneMapped: false, fog: false, ...LIGHT_ONLY,
  }), GLINTS);
  glints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  glints.frustumCulled = false;
  glints.renderOrder = 3;
  glints.count = 0;
  for (let i = 0; i < GLINTS; i++) glints.setColorAt(i, ca.setRGB(0, 0, 0));
  glints.instanceColor.setUsage(THREE.DynamicDrawUsage);
  coins.visible = glints.visible = false;
  S.world.add(coins, glints);
  S.partySky = { coins, glints, nc: 0, ng: 0 };
  return S.partySky;
}

/** The podium is being set up: the pools come on, empty. */
export function skySetup(S, st) {
  const P = pools(S);
  P.coins.visible = P.glints.visible = !S.reduced;
  P.coins.count = P.glints.count = 0;
  st.sky = { a: 0, T: 0, mode: null, prev: new Float32Array(st.n).fill(-9), hc: new Float32Array(st.n), fan0: st.n * 11 };
}

/** The podium has left the stage. */
export function skyOff(S) {
  const P = S.partySky;
  if (!P) return;
  P.coins.visible = P.glints.visible = false;
  P.coins.count = P.glints.count = 0;
}

function coin(P, x, y, z, q, s, b = 1) {
  if (P.nc >= COINS || s <= 0.001) return;
  ma.compose(va.set(x, y, z), q, vs.set(s, s, s));
  P.coins.setMatrixAt(P.nc, ma);
  P.coins.setColorAt(P.nc, ca.setRGB(b, b, b * 1.04));
  P.nc++;
}

/** A point of light facing the lens. */
function glint(P, cam, x, y, z, size, b) {
  if (P.ng >= GLINTS || b <= 0.004 || size <= 0.001) return;
  ma.compose(va.set(x, y, z), cam.quaternion, vs.set(size, size, 1));
  P.glints.setMatrixAt(P.ng, ma);
  P.glints.setColorAt(P.ng, ca.setRGB(b * 0.94, b * 0.97, b));
  P.ng++;
}

// ------------------------------------------------------------------ minted cards (stack)

const live = (S, st) => !!st.sky && !S.reduced && st.mode === 'stack' && st.shown && st.mode === st.next && st.pTo < 1e-4;

/** How many sheets a player's pile gets this round: whole sheets only, so none is left half there. */
const sheets = (v) => Math.floor(clamp(v) * 10 + 1e-6);
/** When the last of `N` sheets is home. */
export const home = (N) => 0.2 + (N - 1) * DEAL + FLY;

/**
 * How high (in sheets) a player's card stands `tau` seconds into the minted round: it rides a sheet and more ahead of
 * the one sliding in under it, up to its pile and 0.9 over, and once the last is home it settles onto the pile (a
 * third of a sheet above it, so a card knocked round over it still clears the top sheet).
 */
export function liftFor(N, tau) {
  if (N <= 0) return 0;
  const up = clamp((tau - 0.4) / DEAL, 0, N + 0.9);
  return tau > home(N) ? N + 0.35 + 0.55 * (1 - smooth(home(N), home(N) + 0.6, tau)) : up;
}

/**
 * The podium's card `i` has had its height for this frame (`st.h`): in the minted round, while the answer is up, this
 * takes it over, so the card rides up as its sheets come in. Otherwise it only keeps count of where the card is.
 */
export function stackLift(S, st, i, dt, el) {
  if (!st.sky) return;
  if (!live(S, st)) { st.sky.hc[i] = st.h[i] * 10; return; }
  const want = liftFor(sheets(st.to[i]), el - st.t0 - i * 0.09);
  st.sky.hc[i] += (want - st.sky.hc[i]) * damp(14, dt);
  st.h[i] = st.sky.hc[i] / 10;
}

const LEAN_AIR = 0.22;                 // a minted card in the air leans back this far from upright, its face to the lens (much
                                       // further and it mirrors the lamp into the lens: about 0.5, see the podium's glide)
const LEAN_HOME = Math.PI / 2 - 0.2;   // …and lies as the pile does (podium SHEET: face up, tipped 0.2 to the lens)
const rm = new THREE.Matrix4();

/**
 * Where sheet `j` of a pile of `N` is, `tau` s into the minted round, its slot at height `y` in a column at x = 0:
 * into `o` (y, z, q, sc, and `p`, how far through its time in the air, 1 once it is sliding or home). In the air it comes
 * down out of the dark in front and above, leaning back with its face to the lens and spinning in its own plane like a
 * thrown card, slowing; then lies down as the pile lies and slides straight in under its player's card.
 * Pure, so dev/partysky-check.js can walk it: that check boxes every card and sheet of a column through the whole deal,
 * for piles of 1 to 10 and rows of 2 to 6, and finds no two meeting, and nothing past 0.88·s across.
 */
export function sheetPose(o, j, N, tau, s, y) {
  const at = 0.2 + j * DEAL, f = clamp((tau - at) / FLY), yaw = j % 2 ? 0.07 : -0.07;
  o.f = f;
  if (j >= N || f <= 0) { o.sc = 0; o.y = y; o.z = 0; o.p = 0; o.q.identity(); return o; }
  if (f < LAID) {
    let lean = LEAN_AIR, up, grow;
    if (f < COME) {
      // Coming in, nearly upright: down out of the dark in front and above to a point over its slot.
      const a = f / COME;
      o.z = 1.6 + 1.6 * (1 - a) * (1 - 0.35 * a);
      up = UP + 0.25 * (1 - a) * (1 - a);
      grow = SMALL;
    } else {
      // Lying down over its slot, coming down to it as it goes.
      const b = ease.inOut((f - COME) / (LAID - COME));
      lean += (LEAN_HOME - LEAN_AIR) * b;
      o.z = 1.6;
      up = UP * (1 - b);
      grow = SMALL + (1 - SMALL) * b;
    }
    const spin = TAU * (1 - ease.out(f / LAID));
    o.q.setFromAxisAngle(AY, yaw).multiply(qb.setFromAxisAngle(AX, -lean)).multiply(qc.setFromAxisAngle(AZ, spin));
    o.y = y + up;
    // Drawn just small enough, while it spins, that it never reaches more than REACH·s across from its column's middle.
    const e = rm.makeRotationFromQuaternion(o.q).elements;
    const wide = HW * Math.abs(e[0]) + HH * Math.abs(e[4]) + 0.008 * Math.abs(e[8]);
    o.sc = s * Math.min(grow, REACH / wide) * smooth(0, 0.08, f);
    o.p = f / LAID;
  } else {
    // Lying exactly as the pile lies, straight in under its player's card.
    o.q.setFromAxisAngle(AY, yaw).multiply(qb.setFromAxisAngle(AX, -LEAN_HOME));
    o.y = y; o.z = 1.6 * (1 - ease.out((f - LAID) / (1 - LAID))); o.sc = s; o.p = 1;
  }
  return o;
}
const pose = { y: 0, z: 0, sc: 0, p: 0, f: 0, q: new THREE.Quaternion() };

/**
 * In the minted round, sheet `j` of player `i`'s pile (instance `k`), as `sheetPose` has it. Returns false when it is
 * not this one's to place.
 */
export function sheetAt(S, st, i, j, k, x, foot, q, el) {
  if (!live(S, st)) return false;
  const tau = el - st.t0 - i * 0.09, o = sheetPose(pose, j, sheets(st.to[i]), tau, st.s, foot + (j + 0.5) * SLOT);
  S.put(k, x, o.y, o.z, o.q, o.sc);
  if (o.p < 1) S.G[k] = 0.05 * (1 - o.p);
  // The moment it is home, a flash off it and off the card over it.
  const at = 0.2 + j * DEAL;
  if (o.f >= 1 && st.sky.prev[i] < at + FLY) { S.G[k] = 0.5; st.flash[i] = Math.max(st.flash[i], 0.3); }
  return true;
}

/** Light off the minted cards: a flash where each lands. */
function minted(S, P, cam, st, i, x, tau, A) {
  const s = st.s, N = sheets(st.to[i]), foot = 0.55 - 0.5 * s - 0.03;
  for (let j = 0; j < N; j++) {
    const o = sheetPose(pose, j, N, tau, s, foot + (j + 0.5) * SLOT);
    if (o.sc <= 0) continue;
    const since = tau - (0.2 + j * DEAL + FLY);
    if (since >= 0 && since < 0.35) glint(P, cam, x, o.y + 0.02, 0.45 * s, 0.9 * s * (1 - since / 0.35), 0.45 * A * (1 - since / 0.35));
  }
}

// ------------------------------------------------------------------ the air

/** Everything in the air this frame. The podium calls it once its cards are placed. */
export function skyFrame(S, st, dt, el) {
  const P = S.partySky, K = st.sky;
  if (!P || !K) return;
  // Only for a round's answer: when the row is parked high (the awards, with their list under it) the air over it is
  // the scoreboard's.
  const go = st.shown && st.mode === st.next && !S.reduced && st.pTo < 1e-4;
  if (go && K.mode !== st.mode) K.mode = st.mode;
  K.T = go ? el - st.t0 : K.T + dt;                                  // after the answer, time runs on while it all fades
  K.a += ((go ? 1 : 0) - K.a) * damp(go ? 3 : 6, dt);
  P.nc = 0; P.ng = 0;
  const cam = S.camera, n = st.n, s = st.s, t = S.time, A = K.a;
  let fanned = false;
  if (A > 0.004) {
    for (let i = 0; i < n; i++) {
      const tau = K.T - i * 0.09, v = clamp(st.to[i]), win = i === st.win, W = win ? 1.3 : 0.8;
      const x = S.P[i].x, yc = S.P[i].y, top = yc + HH * s;
      if (K.mode === 'rise') outflow(P, cam, i, n, x, top, tau, v, W, A, s, t, win);
      else if (K.mode === 'stack') { minted(S, P, cam, st, i, x, tau, A); if (win) fanned = hand(S, P, cam, st, i, x, yc, tau, A); }
      else if (K.mode === 'glide') contrail(P, cam, i, n, x, yc, tau, v, W * A, s, t);
      else if (K.mode === 'wind') dial(P, cam, st, i, x, yc, tau, v, W * A, s, t);
      else if (K.mode === 'flip') homecoming(P, cam, st, x, yc, tau, v, W, A, s, go && K.prev[i] < tau ? K.prev[i] : tau, i);
      K.prev[i] = tau;
    }
  }
  if (!fanned) for (let f = 0; f < FAN; f++) S.put(K.fan0 + f, 0, -50, 0, qa.identity(), 0);
  P.coins.count = P.nc; P.glints.count = P.ng;
  P.coins.instanceMatrix.needsUpdate = true; P.glints.instanceMatrix.needsUpdate = true;
  P.coins.instanceColor.needsUpdate = true; P.glints.instanceColor.needsUpdate = true;
}

// Money moved. Each player's coins pour off the top edge of their card in single file, arc up and back behind the
// row, and sweep out sideways over the dunes, away from the middle, burning out into points of light. The path is a
// curve (below) walked at a speed that only grows, so the coins in a file are never nearer than 0.19 (one launched
// every 2.4 / 18 s at 1.4 a second at least): a coin is 0.17 across.
//   Each player's file goes out at its own depth, deeper the nearer the middle of the row it starts: the files that
// pass behind a column are all deeper than that column's own, and every file goes away from the middle. Checked
// numerically for rows of 2 to 6 (dev/partysky-check.js): while within 0.9·s of the row a coin is over its own card's
// top and 0.33 inside its own column, and no two players' files ever come within 0.55 of each other across and in depth.
const RIB = 32;
const ribT = new Float32Array(RIB + 1), ribL = new Float32Array(RIB + 1), rp = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
function bez(t, k) { const u = 1 - t; return u * u * u * rp[0][k] + 3 * u * u * t * rp[1][k] + 3 * u * t * t * rp[2][k] + t * t * t * rp[3][k]; }
export function ribbon(n, i, s) {
  const e = Math.min(i, n - 1 - i), dir = i < (n - 1) / 2 ? -1 : 1, zb = -(1.15 + 0.3 * e);
  rp[0][0] = rp[0][1] = rp[0][2] = 0;
  rp[1][0] = 0; rp[1][1] = 0.5; rp[1][2] = zb * 0.9;
  rp[2][0] = dir * 0.55 * s; rp[2][1] = 0.5; rp[2][2] = zb - 0.15;
  rp[3][0] = dir * 4.2; rp[3][1] = -0.6; rp[3][2] = zb - 0.9;
  let L = 0, px = 0, py = 0, pz = 0;
  for (let k = 0; k <= RIB; k++) {
    const t = k / RIB, x = bez(t, 0), y = bez(t, 1), z = bez(t, 2);
    if (k) L += Math.hypot(x - px, y - py, z - pz);
    ribT[k] = t; ribL[k] = L; px = x; py = y; pz = z;
  }
  return L;
}
/** The point `d` along the current ribbon, into `va`. */
export function along(d) {
  let k = 1;
  while (k < RIB && ribL[k] < d) k++;
  const f = clamp((d - ribL[k - 1]) / Math.max(1e-6, ribL[k] - ribL[k - 1])), t = ribT[k - 1] + (ribT[k] - ribT[k - 1]) * f;
  return va.set(bez(t, 0), bez(t, 1), bez(t, 2));
}

function outflow(P, cam, i, n, x, top, tau, v, W, A, s, t, win) {
  const L = ribbon(n, i, s), K = 5 + Math.round(v * 13), life = 2.4, b = W * A;
  // Distance along after `a` seconds: 1.4 a second, gathering speed, so it is about the whole way at `life`.
  const acc = (2 * (L - 1.4 * life)) / (life * life);
  for (let c = 0; c < K; c++) {
    const age = tau - 0.3 - (c / K) * life;
    if (age < 0) continue;
    const a = age % life, d = Math.min(L, 1.4 * a + 0.5 * acc * a * a), u = d / L;
    const p = along(d), px = x + p.x, py = top + 0.1 + p.y, pz = p.z;
    const grow = smooth(0, 0.05, u) * (1 - smooth(0.7, 0.96, u)) * A;
    qa.setFromAxisAngle(AY, a * 7 + c * 1.1).multiply(qb.setFromAxisAngle(AX, 0.35));
    coin(P, px, py, pz, qa, grow * (0.85 + 0.15 * v), 0.85 + 0.45 * W);
    glint(P, cam, px, py, pz + 0.03, 0.22 * s, 0.12 * b * grow);
    const burn = Math.sin(Math.PI * smooth(0.64, 1, u));               // the moment it burns out
    if (burn > 0.01) glint(P, cam, px, py, pz, 0.55 * s * burn, 1.0 * b * burn);
  }
  if (win) {
    // Behind the winner, a slow breath of light.
    const on = smooth(0.4, 1.5, tau) * A;
    glint(P, cam, x, top - 0.45 * s, -1.2 * s, 3.2 * s, 0.2 * on * (0.85 + 0.15 * Math.sin(t * 1.8)));
  }
}

/**
 * The winner of the minted round: once its pile is in, a hand of fresh cards opens behind its card like a fan held up
 * behind it, holds, then turns once in its own plane and goes back into the dark, burning into light. The hand stands
 * 0.95·s and more behind the card, further back than anything of a card turning about its upright (0.79·s), a pile
 * (0.5·s) or a minted card in the air (all in front): so it can show past the winner's edges and meet nothing. Its cards
 * turn only in their own planes, 0.03 apart, and go back together, so they never cross one another.
 * Returns true while it is up.
 */
function hand(S, P, cam, st, i, x, yc, tau, A) {
  const s = st.s, N = sheets(st.to[i]), u = tau - (N ? home(N) + 0.1 : 0.8);
  if (u <= 0 || u >= 3.1) return false;
  const sc = 0.78 * s * ease.out(clamp(u / 0.55)) * A;               // grows out from behind the card
  const open = ease.inOut(clamp((u - 0.2) / 0.9)) * (1 + 0.025 * Math.sin(u * 3));
  const away = clamp((u - 1.9) / 1.2), back = 4.5 * ease.in(away);
  const turn = Math.PI * ease.inOut(away);                            // once round, half a turn each way of the middle
  const d = 0.6 * s, py = yc - 0.45 * s;                              // the hand's pivot, and from it to each card's middle
  for (let f = 0; f < FAN; f++) {
    const k = st.sky.fan0 + f, ph = ((f - (FAN - 1) / 2) / ((FAN - 1) / 2)) * 1.0 * open + turn;
    const cx = x - Math.sin(ph) * d, cy = py + Math.cos(ph) * d, cz = -0.95 * s - f * 0.03 - back;
    qa.setFromAxisAngle(AZ, ph);
    S.put(k, cx, cy, cz, qa, sc * (1 - smooth(0.5, 1, away)));
    S.G[k] = 0.25 + 0.5 * away;
    const burn = Math.sin(Math.PI * smooth(0.4, 1, away));
    if (burn > 0.01) glint(P, cam, cx, cy, cz + 0.05, 0.9 * s * burn, 1.1 * burn * A);
  }
  return true;
}

/**
 * Miles: the way each card came. A line of light sweeps in out of the dunes far behind and off to its player's side
 * (away from the middle, as the money goes in the first round) into the back of the gliding card: as long as its
 * miles, drawn out from the card, with bright points running along it toward the card, as if it had just flown it.
 */
function contrail(P, cam, i, n, x, yc, tau, v, b, s, t) {
  const dir = i < (n - 1) / 2 ? -1 : 1, len = 0.3 + 0.7 * v;
  rp[0][0] = 0; rp[0][1] = 0; rp[0][2] = -0.35;
  rp[1][0] = dir * 0.5; rp[1][1] = -0.05; rp[1][2] = -2.4;
  rp[2][0] = dir * 2.6; rp[2][1] = -0.35; rp[2][2] = -5.2;
  rp[3][0] = dir * 6; rp[3][1] = -0.75; rp[3][2] = -10;
  const M = Math.round(14 + 40 * len), drawn = len * ease.out(clamp((tau - 0.3) / 1.6));
  for (let k = 0; k <= M; k++) {
    const u = (k / M) * len;
    if (u > drawn) break;
    const px = x + bez(u, 0), py = yc + bez(u, 1), pz = bez(u, 2);
    // Two bright points run down it toward the card, a little apart.
    let head = 0;
    for (const off of [0, 0.43]) { const h = len * (1 - ((t * 0.32 + off + i * 0.29) % 1)); head = Math.max(head, Math.exp(-Math.pow((u - h) * 28, 2))); }
    const fade = Math.pow(1 - u / Math.max(len, 1e-3), 0.6) * smooth(drawn, drawn - 0.04, u);
    glint(P, cam, px, py, pz, (0.34 + 0.3 * head) * s * (1 + 0.6 * u), b * (0.6 * fade + 1.5 * head * fade));
  }
}

/** Hours: a dial of 24 in light behind the spinning card, lit round as far as its hours, its hand going round with the card. */
function dial(P, cam, st, i, x, yc, tau, v, b, s, t) {
  const RX = 1.02 * s, RY = 0.7 * s, z = -0.9 * s, lit = Math.round(24 * v);   // round the card, just clear of its corners
  const sweep = ease.inOut(clamp(st.m[i])) * (1 + Math.round(v * 2));   // turns: the card's own winding
  const now = (sweep % 1) * 24, going = sweep > 1e-3 && st.m[i] < 0.995 ? 1 : 0;   // where the dial's hand is
  const show = smooth(0.1, 0.8, tau);
  for (let k = 0; k < 24; k++) {
    const a = Math.PI / 2 - (k / 24) * TAU, px = x + Math.cos(a) * RX, py = yc + Math.sin(a) * RY;
    const on = k < lit && (sweep >= 1 || k <= now) ? 1 : 0;
    const near = Math.exp(-Math.pow(((now - k + 24) % 24) * 0.9, 2)) * going;
    glint(P, cam, px, py, z, (k % 6 ? 0.2 : 0.3) * s * (1 + 0.8 * near), b * show * (0.12 + 0.85 * on + 1.1 * near) * (0.9 + 0.1 * Math.sin(t * 3 + k)));
  }
}

/** Money back: once the card has turned over, coins spiral in out of the dark and land on its face, each a flash. */
function homecoming(P, cam, st, x, yc, tau, v, W, A, s, was, i) {
  const K = 4 + Math.round(v * 12), D = 1.25, b = W * A;
  for (let c = 0; c < K; c++) {
    const at = 0.15 + D + c * 0.11, p = (tau - (at - D)) / D;
    if (p >= 1) {
      const age = tau - at;
      if (age < 0.3) glint(P, cam, x, yc, 0.1, 0.7 * s * (1 - age / 0.3), 1.2 * b * (1 - age / 0.3));
      if (was < at) st.flash[i] = Math.max(st.flash[i], 0.3);
      continue;
    }
    if (p <= 0) continue;
    // Coming in: r from the axis, z in front of the card's middle, always z > r + twice the coin's size (see the top).
    const r = 0.75 * s * (1 - p) * (1 - p), z = 0.1 + 3.4 * Math.pow(1 - p, 1.4);
    const th = c * 2.4 + p * TAU * 1.75;
    const px = x + Math.cos(th) * r, py = yc + Math.sin(th) * r * 0.9;
    qa.setFromAxisAngle(AY, th * 0.5).multiply(qc.setFromAxisAngle(AX, p * TAU));
    const sc = smooth(0, 0.1, p) * (1 - smooth(0.75, 1, p)) * A;
    coin(P, px, py, z, qa, sc, 0.9 + 0.4 * W);
    glint(P, cam, px, py, z + 0.03, 0.3 * s, 0.4 * b * sc);
  }
}
