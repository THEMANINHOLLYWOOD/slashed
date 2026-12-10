// The shots: one per chapter of the rewind.
//
// A shot sets the stage (`setup`), runs it (`update`), and says what a hand
// can do to it (`tap`, `drag`). Each arrangement is collision-free by design,
// and the notes on each shot say why — that is the thing that keeps hundreds of
// cards from reading as a pile of overlapping rectangles.

import * as THREE from 'three';
import { CARD, TAU, AX, AY, AZ, rnd, lerp, clamp, smooth, damp, ease, span, canvas2d, glowMat } from './kit.js';
import { allocate, MONTHS, MONTHS_LONG } from './data.js';
import { turnOnce, turnStep } from './util.js';
import { pack } from './pack.js';
import { globe } from './globe.js';
import { type } from './types.js';
import { sealed } from './sealed.js';
import { cases } from './cases.js';
import { rails } from './rails.js';
import { finale } from './finale.js';   // the last chapter's shot: remove this line and `finale` below to go back to `returned`
import { wreath } from './wreath.js';   // the finale as a loop (the year's share, the overview): remove this line and `wreath` below
import { FAN, skySetup, skyFrame, skyOff, stackLift, sheetAt } from './partysky.js';   // what a party's answer throws into the air: remove this line and the lines marked "partysky"
import { wear, unwear } from './monthwear.js';   // each month's card in its own outfit: remove this line and the lines marked "monthwear"
import { marks, showMarks } from './calmarks.js';   // the months beside the charts along the year: remove this line and the lines marked "calmarks"
import { mixWords, dropWords } from './words3d.js';   // the labels as solids in Spatial: remove this line and the lines marked "words3d"
import { agentFrame, agentOff } from './agent3d.js';   // the agents chapter's figure in Spatial: remove this line and the lines marked "agent3d"
import { GOLD, GOLD_LIGHT, hex } from './gold.js';
import { wearSetup, wearOff, wearFrom, wearSeat, wearDress, wearFrame, wearHead } from './wear.js';   // what a party's cards wear, and how a newcomer arrives: the lines marked "wear"

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const eu = new THREE.Euler();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const ma = new THREE.Matrix4();
const ca = new THREE.Color();
const FLAT = new THREE.Quaternion().setFromAxisAngle(AX, -Math.PI / 2);   // lying face-up

// ---------------------------------------------------------------- bars
// A pool of plain metal bars, for the two shots that are charts.

function bars(S) {
  if (S.bars) return S.bars;
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);                                   // grows from its base
  const mesh = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({
    color: 0xa4a7ad, metalness: 1, roughness: 0.36, envMapIntensity: 0.7,
  }), 400);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = true; mesh.receiveShadow = true;
  for (let i = 0; i < 400; i++) mesh.setColorAt(i, ca.setRGB(1, 1, 1));
  const lit = new THREE.Mesh(box, glowMat(hex(GOLD), 3.2));    // the one bar that matters, in gold
  lit.visible = false;
  S.world.add(mesh, lit);
  S.bars = { mesh, lit, p: new THREE.Vector3(), s: new THREE.Vector3(), q: new THREE.Quaternion() };
  return S.bars;
}
function barsOff(S) {
  if (!S.bars) return;
  S.bars.mesh.visible = false;
  S.bars.lit.visible = false;
}
function setBar(B, i, x, y, z, w, h, d, q = null, glow = 0) {
  B.p.set(x, y, z); B.s.set(w, Math.max(h, 0.0001), d);
  if (q) B.q.copy(q); else B.q.identity();
  ma.compose(B.p, B.q, B.s);
  B.mesh.setMatrixAt(i, ma);
  // A bar a little lit stays silver (a breath cool); the one that matters, lit high, is gold.
  const g = 1 + glow * 5, k = clamp((glow - 0.45) / 0.4), c = Math.min(1, glow) * (1 - k);
  B.mesh.setColorAt(i, ca.setRGB(g * (1 - 0.18 * c), g * (1 - 0.09 * c - 0.34 * k), g * (1 - 0.84 * k)));
}

// ---------------------------------------------------------------- a steady hand
// Which of a set of parallel sheets is the pointer on? Asked of where each sheet
// rests, not of where it has moved to. A sheet that is touched slides (or rises)
// in its own plane; a pick that follows it loses the card at the edge it moved
// away from, finds the one behind, loses that one in turn, and so on, forty
// times a second. So the footprint asked about is the resting card plus the room
// it has moved into, and a sheet that is held stays held.
// `rest`: three numbers per card; `slideX` / `slideY`: how far each has moved along
// its own width / height.
function overSheets(S, q, n, rest, scale = 1, slideX = null, slideY = null) {
  if (!S.ptr.on) return -1;
  qc.copy(q).invert();
  const o = va.copy(S.ray.origin).applyQuaternion(qc), d = vb.copy(S.ray.direction).applyQuaternion(qc);
  if (Math.abs(d.z) < 1e-5) return -1;
  const hw = (CARD.w / 2) * scale + 0.04, hh = (CARD.h / 2) * scale + 0.04;
  let best = -1, bt = Infinity;
  for (let i = 0; i < n; i++) {
    if (S.S[i] < 0.05) continue;
    vc.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]).applyQuaternion(qc);
    const t = (vc.z - o.z) / d.z;
    if (t <= 0 || t >= bt) continue;
    const x = o.x + d.x * t - vc.x, y = o.y + d.y * t - vc.y;
    const sx = slideX ? slideX[i] : 0, sy = slideY ? slideY[i] : 0;
    if (x >= -hw + Math.min(0, sx) && x <= hw + Math.max(0, sx) && y >= -hh + Math.min(0, sy) && y <= hh + Math.max(0, sy)) { bt = t; best = i; }
  }
  return best;
}

// ---------------------------------------------------------------- 01 volume
// Money moving: a ribbon of cards, nose to tail, crossing the frame through
// the light, with a second ribbon far behind it. Every so often a roll runs
// down the line, one card after the next.
// Clearance: the cards lie along the direction of travel with a gap between
// them, so each owns its own stretch of the path and can roll about its long
// axis; the two ribbons are seven units apart.

const STREAM = { gap: 1.86, len: 44.64, at: [0.5, 1.5, -2.5], cue: -0.8 };   // cue: where along the path a card the reel points at comes to rest
const FLOW = new THREE.Vector3(-0.36, -0.69, 0.63).normalize();              // down, left, and toward the lens
const FACE = new THREE.Vector3(0.1, 0.3, 1).addScaledVector(FLOW, -new THREE.Vector3(0.1, 0.3, 1).dot(FLOW)).normalize();
const SIDE = new THREE.Vector3().crossVectors(FACE, FLOW).normalize();
const RIBBONS = [
  { off: [0, 0, 0], speed: 1.05, roll: 0.3 },
  { off: [3.0, 2.6, -7.5], speed: 0.6, roll: -0.5 },
];

// Which card of the front line is the pointer over? Asked of the path, not of the
// card: a rolling card goes edge-on to the lens, and a pick that follows the card
// flickers on and off with it. So: where does the pointer's ray meet the plane the
// line lies in, and whose stretch of the path is that. A card that is held stays
// held until its neighbour is clearly nearer, or the pointer has left the line.
function overStream(S, st) {
  if (!S.ptr.on || !st.live) return -1;
  const o = S.ray.origin, d = S.ray.direction;
  const k = d.dot(FACE);
  if (Math.abs(k) < 1e-5) return -1;
  const t = va.fromArray(STREAM.at).sub(o).dot(FACE) / k;
  if (t <= 0) return -1;
  va.copy(o).addScaledVector(d, t).sub(vb.fromArray(STREAM.at));
  const along = va.dot(FLOW), across = Math.abs(va.dot(SIDE));
  if (across > CARD.h / 2 + (st.hot >= 0 ? 0.16 : 0.03)) return -1;
  let best = -1, bd = STREAM.gap * 0.5 + 0.1;
  for (let j = 0; j < st.per; j++) {
    if (S.S[j] < 0.5) continue;
    const dist = Math.abs(st.d[j] - along) - (j === st.hot ? 0.14 : 0);
    if (dist < bd) { bd = dist; best = j; }
  }
  return best;
}

const PX = {};                                                // a point on screen (S.project)

const stream = {
  lens: { range: 3.2, near: 3.4, bloom: 0.5, streak: 0.36, fog: 0.03, haze: 0.8, par: 3, env: 0.6 },
  caption: [0, 0.5, 2, 1],
  setup(S, p = {}) {
    const st = S.state;
    st.per = Math.round(STREAM.len / STREAM.gap);
    st.n = S.use(RIBBONS.length * st.per);
    wear(S, { year: p.year, count: st.n });                          // every card is a month, and wears it (monthwear)
    st.pinM = -1;                                                     // the month a tap has kept
    st.push = 0; st.flow = RIBBONS.map(() => 0);
    st.spin = new Float32Array(st.n); st.spinV = new Float32Array(st.n);
    st.d = new Float32Array(st.n);
    st.pulse = null; st.wave = 1.2; st.hotM = -1;
    st.hot = -1; st.live = false; st.slow = 0; st.lean = new Float32Array(st.per);
    ma.makeBasis(FLOW, SIDE, FACE);
    st.q = new THREE.Quaternion().setFromRotationMatrix(ma);          // long edge along the path, face to the lens
    const [cx, cy, cz] = STREAM.at;
    // Lit from behind: the faces stay dark silver and only catch the lamp as they roll.
    S.light({ from: [cx + 2, cy + 12, cz - 7], at: [cx, cy, cz], angle: 13, power: 130, haze: 1.6, rim: 1.0, rimFrom: [-7, 3, -9], fill: 0.3 });
    // The stretch of the line the reel brings a month's card to (STREAM.cue) stays in the room over the words.
    const band = [STREAM.at[1] + FLOW.y * STREAM.cue - 1.2, STREAM.at[1] + FLOW.y * STREAM.cue + 0.95];
    S.shoot(
      { at: [0.1, 0.6, 0], az: -9, el: -4, box: [4.3, 9.2], focus: 2.5, band },
      { at: [0.1, 0.8, 0], az: 5, el: -1, box: [3.5, 7.6], focus: 2.5, band }, 10, ease.out);
  },
  /**
   * The line runs down the frame toward the lens, and the figure it adds up to is set at the foot of the frame: so
   * the line ends at the figure. Along each run, where a card is last whole (`d0`) and where it has gone (`d1`):
   * gone as its middle reaches the words, and whole a card's reach above that, so no part of one is ever behind
   * them. Asked of the picture every frame, since the lens is moving and the words change. (In Spatial, of the picture
   * at rest: a look round does not move where the line ends. scene.js atRest.)
   */
  ends(S, st) {
    const room = S.lent ? null : S.lee;
    st.ends = S.atRest(() => RIBBONS.map((R) => {
      if (!room) return null;
      const limit = (room.bottom - 0.025) * S.h_;
      let d0 = null, d1 = null, was = null;
      for (let d = -9; d <= 14; d += 0.5) {
        const x = STREAM.at[0] + R.off[0] + FLOW.x * d, y = STREAM.at[1] + R.off[1] + FLOW.y * d, z = STREAM.at[2] + R.off[2] + FLOW.z * d;
        const on = S.project(x, y, z, PX);
        if (on.behind) break;
        const p = on.y, reach = 1.2 * (p - S.project(x, y + 1, z, PX).y);
        const now = { d, a: p + reach - limit, b: p - limit };
        if (was) {
          if (d0 == null && now.a >= 0) d0 = was.a >= 0 ? was.d : lerp(was.d, d, -was.a / (now.a - was.a));
          if (d1 == null && now.b >= 0) d1 = was.b >= 0 ? was.d : lerp(was.d, d, -was.b / (now.b - was.b));
        }
        if (d1 != null) break;
        was = now;
      }
      return d0 == null ? null : [d0, Math.max(d1 == null ? d0 + 2 : d1, d0 + 0.5)];
    }));
  },
  update(S, dt, el) {
    const st = S.state;
    st.push *= Math.exp(-1.6 * dt);
    const hot = (st.hot = overStream(S, st));
    // Each card in the front line stands for a month: touch one and the words follow.
    const hotM = hot >= 0 ? hot % 12 : -1;
    if (hotM !== st.hotM) { st.hotM = hotM; S.emit('focus', hotM < 0 ? null : { month: hotM }); }
    // The reel points at a month (cue): the line runs on, quickly, until that month's card has come to the middle of
    // the frame, eases to a stop there, and only then does the card turn to the lens. Always forward, as the money flows.
    let chase = 0, near = false;
    const cj = hot < 0 && st.cueJ >= 0 ? st.cueJ : -1;
    if (cj >= 0) {
      let e = (((STREAM.cue - st.d[cj]) % STREAM.len) + STREAM.len) % STREAM.len;
      if (e > STREAM.len - 3) e -= STREAM.len;                    // just past its place: settle back onto it
      chase = clamp(e * 5, -3, 26);
      near = Math.abs(e) < 2.4;                                   // it starts to turn as it comes in
    }
    st.nearCue = near;
    const lit = hot >= 0 ? hot : near ? cj : -1;                  // the card a hand is on, else the one the reel has brought in
    // Under a hand the current all but stops, so the card being read stays where it is.
    st.slow = lerp(st.slow, hot >= 0 || cj >= 0 ? 1 : 0, damp(hot >= 0 || cj >= 0 ? 6 : 2.5, dt));
    if (st.pulse) { st.pulse.t += dt; if (st.pulse.t > 3) st.pulse = null; }
    // The roll that runs down the line on its own, every few seconds.
    st.wave += dt;
    const front = -STREAM.len / 2 + ((st.wave * 9) % (STREAM.len + 6));
    stream.ends(S, st);
    RIBBONS.forEach((R, r) => {
      const end = st.ends[r];
      st.flow[r] += (R.speed * (r ? 1 : 1 - 0.96 * st.slow) + st.push * (r ? 0.5 : 1) + (r ? 0 : chase)) * dt;
      for (let j = 0; j < st.per; j++) {
        const i = r * st.per + j;
        let s = (j * STREAM.gap + st.flow[r]) % STREAM.len;
        if (s < 0) s += STREAM.len;
        const d = s - STREAM.len / 2;                               // distance along the path from its middle
        st.d[i] = d;
        // The held card does one calm thing: it turns to face the lens, comes a little
        // nearer and lights. (It used to spin for as long as it was held.)
        const lean = r ? 0 : (st.lean[j] = lerp(st.lean[j], i === lit ? 1 : 0, damp(i === lit ? 9 : 5, dt)));
        if (i === lit) S.G[i] = lerp(S.G[i], 1.05, damp(12, dt));
        if (st.pulse && r === 0) {
          const w = Math.abs(d - st.pulse.d) - st.pulse.t * 20;
          if (w < 0 && w > -2.5) { st.spinV[i] = Math.max(st.spinV[i], 10); S.G[i] = Math.max(S.G[i], 0.8); }
        }
        st.spinV[i] *= Math.exp(-1.5 * dt);
        st.spin[i] += st.spinV[i] * dt;
        // Come to rest face-up again once a roll dies away.
        if (st.spinV[i] < 0.6) st.spin[i] += (Math.round(st.spin[i] / TAU) * TAU - st.spin[i]) * damp(3.5, dt);
        S.G[i] *= Math.exp(-2.2 * dt);
        const wave = r === 0 ? TAU * ease.inOut(clamp((front - d) / 3.2)) : 0;
        const up = ease.inOut(lean);
        qb.setFromAxisAngle(AX, R.roll * (1 - up) + wave + st.spin[i] + Math.sin(S.time * 0.5 + j * 0.7) * 0.05 * (1 - up));
        qa.copy(st.q).multiply(qb);
        const lift = 0.22 * up;                                     // along the line's own normal: clear of its neighbours either way
        S.put(i,
          STREAM.at[0] + R.off[0] + FLOW.x * d + FACE.x * lift, STREAM.at[1] + R.off[1] + FLOW.y * d + FACE.y * lift, STREAM.at[2] + R.off[2] + FLOW.z * d + FACE.z * lift,
          qa, smooth(0, 3, s) * smooth(0, 3, STREAM.len - s) * (end ? 1 - smooth(end[0], end[1], d) : 1));
      }
    });
    st.live = true;
  },
  drag(S, dx, dy) { S.state.push = clamp(S.state.push + (-dx * 0.5 - dy) * 9, -8, 12); },
  tap(S) {
    const st = S.state, hot = st.hot;
    if (hot < 0) return false;
    st.pulse = { d: st.d[hot], t: 0 };
    stream.pin(S, st.pinM === hot % 12 ? -1 : hot % 12, hot);      // a tap keeps that month (again: lets it go)
    return true;
  },
  /** A hand keeps month `m` (-1: lets go): its card comes to the middle and turns to the lens, as when the reel points
   *  at it, and stays there (story.js keeps the words on it, with the way back). */
  pin(S, m, j = -1) {
    const st = S.state;
    stream.cue(S, m);
    if (j >= 0 && m >= 0) st.cueJ = j;                               // the very card under the hand
    st.pinM = m == null ? -1 : m;
    S.emit('pin', st.pinM < 0 ? null : { month: st.pinM });
  },
  exit: unwear,                                                       // monthwear
  /** The reel points at month `m` (story.js beats), or null to let go. Of that month's two cards in the front line,
   *  the one with less far to run is brought to the middle of the frame (see update). */
  cue(S, m) {
    const st = S.state;
    st.cueJ = -1; st.pinM = -1;
    if (m == null || m < 0) return;
    let best = Infinity;
    for (let j = m % 12; j < st.per; j += 12) {
      const run = (((STREAM.cue - st.d[j]) % STREAM.len) + STREAM.len) % STREAM.len;
      if (run < best) { best = run; st.cueJ = j; }
    }
  },
  /** Where a hand would be to pick the month the reel has brought in (once it is in: story.js shows a touch there). */
  spot(S) { const j = S.state.cueJ; return j >= 0 && S.state.nearCue ? S.P[j] : null; },
};

// ---------------------------------------------------------------- 02 spike
// The year as a calendar: twelve rows of days, one bar per day. Bars only
// ever change height, so nothing here can collide.

const CAL = { col: 0.15, row: 0.5, w: 0.07, d: 0.07 };
// A hand moves the view over the year, a little. On a phone the lens stands at one corner and up to a third of the days
// are off the screen, so nobody could touch them. A drag slides the calendar under the finger (the day it took hold
// of stays under it), only as far as it takes to bring any day to the middle of the room the words leave; let go
// and it glides a little and rests where it is, and a tap still picks a day. A finger that has rested on a day
// until it lit (`rest` seconds, about when the reel says it is held) reads the days it slides over, as it always did.
// When the reel points at a day itself (cue) the view goes back to where the shot put it.
// `slop`: css px that make a drag; `in`: how far inside the calendar's edge the middle of the view stays; `out`: how far
// it goes any way from where the shot put it, whatever the edge says (a first drag always moves it); `far`: ground
// further from the lens than this many times its distance to what it looks at (up by the horizon, where a hair's
// move of a finger is a long way over the ground) is not held on to: there the view goes by a steady rule (`j`).
const PAN = { rest: 0.28, slop: { touch: 9, mouse: 3 }, in: 0.5, out: 0.8, far: 1.8, glide: 7 };
const CAL_UI = 'button, a, input, textarea, select, label, [role="dialog"], [role="menu"], .dive-panel';   // the page's own controls: a hand on them is not on the year
const ga = [0, 0], gb = [0, 0], gc = [0, 0];

/** Where the lens's line through a point of the frame (-1…1 each way) meets the tops of the days, as [x, z]; null at or over the horizon. */
function calGround(S, x, y, out) {
  const o = S.camera.position;
  va.set(x, y, 0.5).unproject(S.camera).sub(o);
  if (va.y > -1e-4) return null;
  const t = (0.25 - o.y) / va.y;
  out[0] = o.x + va.x * t; out[1] = o.z + va.z * t;
  return out;
}

const calendar = {
  lens: { range: 3.2, near: 3.4, bloom: 0.6, streak: 0.6, fog: 0.026, haze: 0.9, par: 3 },
  caption: [0, 3.4, 0, 0.8],
  setup(S, p) {
    const st = S.state, B = bars(S);
    const daily = p.daily, starts = p.monthStart;
    st.B = B; st.daily = daily; st.spike = p.spike;
    st.n = Math.min(400, daily.length);
    // Normal days share one scale; the spike is allowed to tower over it.
    const sorted = [...daily].sort((a, b) => a - b);
    const ref = sorted[Math.floor(sorted.length * 0.97)] || 1;
    st.h = new Float32Array(st.n); st.x = new Float32Array(st.n); st.z = new Float32Array(st.n);
    st.lift = new Float32Array(st.n);
    let m = 0;
    for (let i = 0; i < st.n; i++) {
      while (m < 11 && starts[m + 1] <= i) m++;
      const d = i - starts[m];
      st.x[i] = (d - 15) * CAL.col;
      st.z[i] = (m - 5.5) * CAL.row;
      st.h[i] = 0.03 + 0.62 * Math.pow(Math.min(1.25, daily[i] / ref), 1.3);
    }
    st.top = 2.7;
    st.sx = st.x[p.spike.doy]; st.sz = st.z[p.spike.doy];
    st.anchor = [st.sx, st.top + 0.12, st.sz];
    st.hot = -1; st.rip = null; st.pin = -1;
    st.pan = [0, 0]; st.shown = [0, 0]; st.vel = [0, 0]; st.hand = null; st.home = false;   // the view under a hand (PAN)
    const total = daily.length;
    st.index = (mm, d) => { const i = starts[mm] + d; const end = mm < 11 ? starts[mm + 1] : total; return i < Math.min(end, st.n) ? i : -1; };
    st.label = (i) => { let mm = 11; while (starts[mm] > i) mm--; return `${MONTHS_LONG[mm]} ${i - starts[mm] + 1}`; };
    B.mesh.visible = true; B.mesh.count = st.n;
    B.lit.visible = false;
    S.floorAt(0);
    S.light({ from: [st.sx * 0.5 - 6, 13, st.sz * 0.5 + 4], at: [st.sx * 0.5, 0.2, st.sz * 0.5], angle: 17, power: 2600, haze: 0.8, rim: 1.6, rimFrom: [6, -1.5, -8], fill: 0.25 });
    // Framed with headroom, so the figure that lands on the spike stays in shot on a wide screen too.
    const at = [st.sx * 0.5, 1.4, st.sz * 0.5];
    st.at = at; st.at0 = [at[0], at[2]];                              // (both ends of the move look at this one point: a hand moves it, `view`)
    S.shoot({ at, az: -46, el: 15, box: [3.9, 5.8], shift: [0, 0.2] }, { at, az: -31, el: 23, box: [5.0, 6.8], shift: [0, 0.22] }, 8, ease.out);
    // The months beside their rows, standing up to the lens, and the year beside them over January (calmarks). On a wide
    // screen at the head of each row, on the floor, nearest the lens. On a phone the heads are off the screen to the
    // left, so at the other end, past the 31st, and up at the height of the tallest days (the lens looks at the ends
    // over the rows in front of them), a little larger the further back they are.
    if (p.year) {
      const a = (-36 * Math.PI) / 180, right = [Math.cos(a), 0, -Math.sin(a)], tall = S.aspect < 1;
      const x = tall ? (30 - 15) * CAL.col + 0.14 : (0 - 15) * CAL.col - 0.13, y = tall ? 0.92 : 0.1, align = tall ? 'l' : 'r';
      const items = MONTHS.map((M, mm) => ({ text: M, at: [x, y, (mm - 5.5) * CAL.row], h: tall ? 0.15 + (11 - mm) * 0.01 : 0.15, right, align, a: 0.66 }));
      items.push({ text: String(p.year), at: [x, y + 0.01, (-1 - 5.5) * CAL.row], h: tall ? 0.28 : 0.17, right, align, a: 0.9 });
      showMarks(S, marks(S, `calendar-${p.year}-${tall ? 'end' : 'head'}`, items));
    }
  },
  /** Which day the pointer's ray is on, or -1. (Where it meets the tops of the bars: the nearest day.) */
  over(S) {
    const st = S.state, hit = S.rayPlane(AY, -0.25);
    if (!hit) return -1;
    const d = Math.round(hit.x / CAL.col + 15), m = Math.round(hit.z / CAL.row + 5.5);
    return m >= 0 && m < 12 && d >= 0 && d < 31 ? st.index(m, d) : -1;
  },
  /**
   * The view under a hand (PAN). `pan` is how far the point the lens looks at has been slid over the ground from
   * where the shot put it. It is kept to where the middle of the room the words leave is still on the calendar (a
   * little inside its edge), and to a little way from where the shot's own framing has it, if that is further.
   */
  view(S, st, dt) {
    const P = st.pan, V = st.vel, h = st.hand, held = !!h && h.mode === 'pan';
    if (!held && !st.home && !P[0] && !P[1] && !V[0] && !V[1]) return;
    if (!held) {
      if (st.home) {                                                // the reel is pointing at a day: back to the shot's own view
        const k = Math.exp(-3.4 * dt);
        P[0] *= k; P[1] *= k; V[0] = V[1] = 0;
        if (Math.hypot(P[0], P[1]) < 0.004) { P[0] = P[1] = 0; st.home = false; }
      } else if (V[0] || V[1]) {                                    // let go: it glides to rest
        const k = Math.exp(-PAN.glide * dt);
        P[0] += V[0] * dt; P[1] += V[1] * dt; V[0] *= k; V[1] *= k;
        if (Math.hypot(V[0], V[1]) < 0.03) V[0] = V[1] = 0;
      }
    }
    // (The lens is where the last frame's `pan` put it, `shown`.)
    if (held) {
      // The ground the finger took hold of is kept under it: wherever the finger's line meets the ground now, the view
      // is slid by what that is short of it. (So it holds through the lens's own move in, too.)
      const g = calGround(S, S.ptr.x, S.ptr.y, ga), o = S.camera.position;
      if (!g || Math.hypot(g[0] - o.x, 0.25 - o.y, g[1] - o.z) > PAN.far * S.camDist) h.g = null;   // too far off to hold: by `j` (drag) until it is near again
      else if (!h.g) h.g = [g[0] + P[0] - st.shown[0], g[1] + P[1] - st.shown[1]];                // taken hold of, here
      else { P[0] = st.shown[0] + h.g[0] - g[0]; P[1] = st.shown[1] + h.g[1] - g[1]; }
    }
    // Where the middle of the room would be with no hand on it is known from `shown`, and so how far it may go.
    const w = S.words, c = calGround(S, 0, w ? clamp(1 - (w.top + w.bottom), -0.6, 0.3) : -0.1, gc);
    const lim = [15 * CAL.col - PAN.in, 5.5 * CAL.row - PAN.in];
    for (let k = 0; k < 2; k++) {
      const c0 = c ? c[k] - st.shown[k] : 0, lo = Math.min(-lim[k], c0 - PAN.out), hi = Math.max(lim[k], c0 + PAN.out);
      const to = clamp(c0 + P[k], lo, hi) - c0;
      if (to !== P[k]) { P[k] = to; V[k] = 0; }
    }
    if (held && dt > 0) {                                           // what the finger is giving it, for when it lets go
      const k = damp(20, dt);
      V[0] = lerp(V[0], (P[0] - st.shown[0]) / dt, k); V[1] = lerp(V[1], (P[1] - st.shown[1]) / dt, k);
    }
    st.at[0] = st.at0[0] + P[0]; st.at[2] = st.at0[1] + P[1];
    st.shown[0] = P[0]; st.shown[1] = P[1];
  },
  update(S, dt, el) {
    const st = S.state, B = st.B, n = st.n;
    calendar.view(S, st, dt);
    // Which day is the pointer over? Not while a finger is sliding the view, nor in the first moment of a touch: a
    // finger on its way across is not on a day (PAN). A cursor is on the day under it throughout.
    const h = st.hand, passing = !!h && S.ptr.touch && (h.mode === 'pan' || (!h.mode && performance.now() - h.t < PAN.rest * 1000));
    const hot = S.ptr.on && !passing ? calendar.over(S) : -1;
    if (hot !== st.hot) {
      st.hot = hot;
      S.emit('focus', hot < 0 ? null : { day: hot, label: st.label(hot), amount: st.daily[hot] });
    }
    const vis = hot >= 0 ? hot : st.pin >= 0 ? st.pin : st.cue ?? -1;   // the day a hand is on, else the one kept, else the one the reel points at
    st.pinAt = vis >= 0 && vis !== st.spike.doy ? [st.x[vis], st.h[vis] + 0.42, st.z[vis]] : null;
    if (st.rip) { st.rip.t += dt; if (st.rip.t > 2.4) st.rip = null; }
    const rise = ease.outQuint(span(el, 1.5, 1.1));              // the spike leaving the rest behind
    S.meter = rise;
    for (let i = 0; i < n; i++) {
      const grow = ease.back(span(el, 0.15 + (i / n) * 0.9, 0.55));
      let h = st.h[i] * grow;
      const isSpike = i === st.spike.doy;
      if (isSpike) h = lerp(h, st.top, rise);
      const want = i === vis ? 0.32 : vis >= 0 ? 0.1 * Math.exp(-((st.x[i] - st.x[vis]) ** 2 + (st.z[i] - st.z[vis]) ** 2) / 0.12) : 0;
      st.lift[i] += (want - st.lift[i]) * damp(12, dt);
      h += st.lift[i];
      if (st.rip) {
        const r = Math.hypot(st.x[i] - st.rip.x, st.z[i] - st.rip.z) - st.rip.t * 2.6;
        if (r < 0 && r > -1.4) h += 0.22 * Math.sin(-r * 4.5) * (1 + r / 1.4) * Math.exp(-st.rip.t * 0.8);
      }
      setBar(B, i, st.x[i], 0, st.z[i], CAL.w, Math.max(h, 0.002), CAL.d, null, i === vis ? 0.8 : 0);
      if (isSpike) {
        B.lit.visible = rise > 0.02;
        B.lit.position.set(st.x[i], 0, st.z[i]);
        B.lit.scale.set(CAL.w * 1.04, h * 1.001, CAL.d * 1.04);
        B.lit.material.color.setRGB(...GOLD_LIGHT).multiplyScalar((0.3 + 1.5 * rise) * 0.62);   // gold, kept under white
      }
    }
    B.mesh.instanceMatrix.needsUpdate = true;
    B.mesh.instanceColor.needsUpdate = true;
  },
  tap(S) {
    const st = S.state, hot = calendar.over(S);                       // (asked of the tap itself: a quick one is over before its day lights)
    if (hot < 0) return false;
    if (hot !== st.hot) { st.hot = hot; S.emit('focus', { day: hot, label: st.label(hot), amount: st.daily[hot] }); }
    st.rip = { x: st.x[st.hot], z: st.z[st.hot], t: 0 };
    calendar.pin(S, st.pin === st.hot ? -1 : st.hot);               // a tap keeps that day (again: lets it go)
    return true;
  },
  /**
   * A finger (or the button) comes down, not on the page's own controls: the view stops where it is. How far the
   * ground goes for a move across the frame is measured there, a little lower down for a finger up by the horizon
   * (`j`): the rule the view goes by while the finger is over ground too far off to hold (`view`).
   */
  down(S, e) {
    const st = S.state, p = S.ptr;
    if (st.hand && e && e.pointerId !== st.hand.id) return;
    if (e && e.target && e.target.closest && e.target.closest(CAL_UI)) { st.hand = null; return; }
    st.vel[0] = st.vel[1] = 0; st.home = false;
    const y = Math.min(p.y, 0.3), g = calGround(S, p.x, y, ga), gx = g && calGround(S, p.x + 0.1, y, gb);
    const j = gx ? [(gx[0] - g[0]) / 0.1, (gx[1] - g[1]) / 0.1, 0, 0] : null;
    const gy = j && calGround(S, p.x, y - 0.1, gb);
    if (gy) { j[2] = (g[0] - gy[0]) / 0.1; j[3] = (g[1] - gy[1]) / 0.1; }
    st.hand = { id: e ? e.pointerId : 0, t: performance.now(), px: p.px, py: p.py, mode: null, g: null, j: gy ? j : null };
  },
  /** It moves. Past the slop it is sliding the view, unless it had rested on a day until the day lit: then it is reading the days. */
  drag(S, dx, dy, e) {
    const st = S.state, h = st.hand, p = S.ptr;
    if (!h || (e && e.pointerId !== h.id)) return;
    if (!h.mode) {
      if (Math.hypot(p.px - h.px, p.py - h.py) < PAN.slop[p.touch ? 'touch' : 'mouse']) return;
      // (Asked of the clock and of where the finger was put down, not of `hot`: the frame that lights the day may not have come yet.)
      h.mode = !h.j || (p.touch && performance.now() - h.t >= PAN.rest * 1000 && calendar.over(S) >= 0) ? 'read' : 'pan';
      return;                                                         // from here on, so the view does not jump as it starts
    }
    if (h.mode === 'pan' && !h.g) { st.pan[0] -= h.j[0] * dx + h.j[2] * dy; st.pan[1] -= h.j[1] * dx + h.j[3] * dy; }
  },
  up(S, e) {
    const st = S.state, h = st.hand;
    if (!h || (e && e.pointerId != null && e.pointerId !== h.id)) return;
    st.hand = null;
    if (h.mode !== 'pan' || (e && e.type === 'pointercancel')) st.vel[0] = st.vel[1] = 0;
  },
  /** Whether a hand is sliding the view just now (story.js: a quick drag down on the year is not a flick out of the reel). */
  dragging(S) { const h = S.state.hand; return !!h && h.mode === 'pan'; },
  /** A hand keeps day `d` (-1: lets go): its bar stays up and lit with the figure on it. */
  pin(S, d) {
    const st = S.state;
    st.pin = d == null ? -1 : d;
    S.emit('pin', st.pin < 0 ? null : { day: st.pin, label: st.label(st.pin), amount: st.daily[st.pin] });
  },
  /** The reel points at day `d` (null: back to the spike). The bar rises and lights, the figure goes to stand on it,
   *  and a ripple runs out across the year from wherever it landed. */
  cue(S, d) {
    const st = S.state, at = d == null || d < 0 ? st.spike.doy : d;
    st.cue = d == null ? -1 : d; st.pin = -1;
    if (!calendar.dragging(S)) st.home = true;                        // (PAN: the view a hand left it on goes back to the shot's)
    st.rip = { x: st.x[at], z: st.z[at], t: 0 };
  },
  /** Where a hand would be to do what the reel has just done (story.js shows a touch there). */
  spot(S) { const st = S.state, d = st.cue; return d != null && d >= 0 ? va.set(st.x[d], st.h[d] * 0.6, st.z[d]) : null; },
  exit(S) { barsOff(S); showMarks(S, null); },                       // (calmarks)
};
// ---------------------------------------------------------------- 03 issued
// Every card issued, dropped onto one tower, each turned a little from the
// last so the edges catch the light like a spiral stair.
// Clearance: the falling cards are beads on one string — they share a column
// and a speed, so the gap between any two never changes on the way down. Wide
// gaps let the first and last few tumble; tight ones fall flat. In the stack,
// cards only ever turn about the shared axis or lift by an amount that grows
// with height.

const PITCH = CARD.thick + 0.0007;
const TWIST = 0.052;

const tower = {
  lens: { range: 4, near: 3.4, bloom: 0.62, streak: 0.5, fog: 0.024, haze: 1.3, par: 2.6 },
  caption: [-1.6, 2.6, 0.5, 0.8],
  setup(S, p) {
    const st = S.state;
    const count = Math.max(1, p.count || 1);
    const n = (st.n = S.use(count <= 100 ? count : S.N));
    st.H = n * PITCH;
    st.x0 = 0.75;
    st.pre = 1.4;                                              // the first card falls alone
    st.build = lerp(1.0, 3.4, smooth(1, 300, n));
    st.rate = Math.min(1, (2.4 * st.build) / Math.max(1, n - 1));
    st.s = new Float32Array(n + 1);
    st.cum = new Float32Array(n + 2);                         // cum[k] = height of the string up to bead k
    for (let j = 0; j <= n; j++) {
      st.s[j] = 0.3 * (0.75 + 0.9 * rnd(j, 31)) + 2.3 * Math.exp(-j / 4) + 1.7 * Math.exp(-(n - 1 - j) / 3.2);
      st.cum[j + 1] = st.cum[j] + st.s[j];
    }
    st.landed = new Float32Array(n).fill(-1);
    st.twist = 0; st.twistV = 0; st.open = 0; st.kp = 0; st.waves = []; st.pinK = -1;
    S.floorAt(0);
    S.light({ from: [st.x0 - 1.2, st.H + 15, 2.2], at: [st.x0, st.H * 0.35, 0], angle: 11.5, power: 560, haze: 1.5, rim: 1.3, rimFrom: [7, -1, -9], fill: 0.14 });
    const bh = Math.max(3.6, st.H * 1.42 + 2.4);
    // The whole tower, opened as far as a hand or the reel opens it (0.42), stands between the figure over it and
    // the line under it, on a window of any shape (scene.js banded).
    S.shoot(
      { at: [st.x0, 0.3, 0], az: -34, el: 14, box: [2.8, 2.6], shift: [0, -0.1] },
      { at: [0.1, st.H * 0.5, 0], az: -14, el: 8, box: [3.7, bh], shift: [0, -0.12], band: [-0.1, st.H + 0.54] },
      st.pre + st.build * 0.92, ease.inOut);
    // Each month's name up the side of the tower, beside its own cards: January at the foot, where the year began
    // (calmarks). A month with too few cards to stand a word beside shares the one under it.
    if (p.months && p.months.length === 12) {
      const total = p.months.reduce((a, b) => a + b, 0) || 1, a = (-20 * Math.PI) / 180, right = [Math.cos(a), 0, -Math.sin(a)];
      const items = [];
      let run = 0, last = -Infinity;
      p.months.forEach((c, m) => {
        const y = st.H * ((run + c / 2) / total);
        run += c;
        if (!c || y - last < 0.2) return;
        last = y;
        items.push({ text: MONTHS[m], at: [st.x0 + 1.06, Math.max(0.09, y), 0], h: 0.15, right, align: 'l', a: 0.62 });
      });
      showMarks(S, marks(S, `tower-${p.year}-${n}-${p.months.join(',')}`, items));
    }
  },
  exit(S) { showMarks(S, null); },                                   // (calmarks)
  /** How far down the string we are, in beads: bead k lands when this passes k + 1. */
  fed(st, t) {
    if (t <= st.pre) return -4 + 5 * (t / st.pre);
    const u = clamp((t - st.pre) / st.build);
    return 1 + (st.n - 1) * (st.rate * u + (1 - st.rate) * u * u * (3 - 2 * u));
  },
  /** Length of string up to (fractional) bead x. */
  along(st, x) {
    if (x <= 0) return x * st.s[0];
    const i = Math.min(st.n, Math.floor(x));
    return st.cum[i] + (x - i) * st.s[Math.min(st.n, i)];
  },
  update(S, dt, el) {
    const st = S.state, n = st.n;
    const L = tower.fed(st, el);
    const base = tower.along(st, L);
    S.meter = clamp(L / n);

    // The hand: dragging winds the tower up, hovering opens it where you point.
    st.twistV += -st.twist * 14 * dt;
    st.twistV *= Math.exp(-2.6 * dt);
    st.twist += st.twistV * dt;
    let over = false;
    if (S.ptr.on) {
      const hit = S.rayPlane(AZ, 0);
      if (hit && Math.abs(hit.x - st.x0) < 1.15 && hit.y > -0.2 && hit.y < st.H + 0.8) { over = true; st.kp = hit.y / PITCH; }
    }
    st.over = over;
    const at = over && L >= n ? clamp(Math.round(st.kp), 0, n - 1) : -1;
    if (at !== st.at) { st.at = at; S.emit('focus', at < 0 ? null : { card: at, of: n }); }
    // Not under a hand, the tower stays open where a tap kept it, or where the reel points (a month's cards, the first card).
    const cued = !over && (st.pinK >= 0 || st.cue != null) && L >= n;
    if (cued) st.kp = lerp(st.kp, st.pinK >= 0 ? st.pinK : st.cue * (n - 1), damp(5, dt));
    st.open += ((over || cued ? 0.42 : 0) - st.open) * damp(7, dt);
    for (const w of st.waves) w.t += dt;
    st.waves = st.waves.filter((w) => w.t < 3);
    // The string comes down out of the figure, not through it: a card is nothing until it is under the words over
    // the tower, and whole a little way below them (or by the time it lands, where the tower has grown that high).
    const ceil = S.lee && !S.lent ? S.heightAt(S.lee.top + 0.02, st.x0, 0) : Infinity;

    for (let k = 0; k < n; k++) {
      const h = Math.max(0, tower.along(st, k + 1) - base);     // height above its place in the stack
      if (h <= 0 && st.landed[k] < 0) st.landed[k] = el;
      const up = st.open * 0.5 * (1 + Math.tanh((k - st.kp) / 7));
      let yaw = k * TWIST + st.twist * (k / n) + Math.sin(S.time * 0.5 + k * 0.02) * 0.012;
      for (const w of st.waves) {
        const d = (k - w.k - w.dir * w.t * 190) / 16;
        yaw += 0.85 * Math.exp(-d * d) * Math.exp(-w.t * 0.9);
      }
      // Wide gaps on the string leave room to tumble; tight ones fall flat.
      const room = smooth(1.15, 1.9, Math.min(st.s[k], st.s[k + 1]));
      const tum = room * TAU * (h / 3.2);
      const wob = (1 - room) * 0.09 * Math.sin(h * 2.1 + k) * smooth(0, 1.2, h);
      qa.setFromAxisAngle(AY, yaw + h * 0.32);
      qb.setFromAxisAngle(AX, tum + wob);
      qa.multiply(FLAT).multiply(qb);
      const y = PITCH * (k + 0.5) + up + h;
      const whole = h <= 0 || ceil === Infinity ? 1 : Math.max(1 - smooth(ceil - 0.65, ceil - 0.05, y), 1 - smooth(0, 0.3, h));
      S.put(k, st.x0, y, 0, qa, h < 17 ? whole : 0);
      const since = st.landed[k] < 0 ? 9 : el - st.landed[k];
      const near = over || cued ? Math.exp(-(((k - st.kp) / 9) ** 2)) * 0.5 : 0;
      S.G[k] = Math.max(1.5 * Math.exp(-since * 5), near);
    }
  },
  drag(S, dx) { if (S.state.over || Math.abs(S.state.twistV) > 0.2) { S.state.twistV += dx * 46; S.state.twist += dx * 2.4; } },
  tap(S) {
    const st = S.state;
    if (!st.over) return false;
    st.waves.push({ k: st.kp, t: 0, dir: 1 }, { k: st.kp, t: 0, dir: -1 });
    if (st.at >= 0) tower.pin(S, st.pinK === st.at ? -1 : st.at);  // a tap keeps that card (again: lets it go)
    return true;
  },
  /** A hand keeps card `k` (-1: lets go): the tower stays open there. */
  pin(S, k) {
    const st = S.state;
    st.pinK = k == null ? -1 : k;
    S.emit('pin', st.pinK < 0 ? null : { card: st.pinK, of: st.n });
  },
  /** The reel points at a height up the tower, 0 (its foot) to 1 (its top), or null to let it close. A turn runs
   *  up and down the tower from there as it opens. */
  cue(S, f) {
    const st = S.state;
    st.cue = f == null ? null : clamp(f); st.pinK = -1;
    if (f != null) { const k = st.cue * (st.n - 1); st.waves.push({ k, t: 0, dir: 1 }, { k, t: 0, dir: -1 }); }
  },
  spot(S) { const st = S.state; return st.cue != null ? S.P[Math.round(st.cue * (st.n - 1))] : null; },
};

// ---------------------------------------------------------------- 04 vendors
// The twelve months as a wall of cards turned to the lens, one per month, in the calendar's own order: four across and
// three down where the frame is narrow (a phone, a tablet held upright), six across and two down where it is wide, so
// every month is whole on any screen and a turned phone reflows the wall in place. Each card wears its month
// (monthwear.js: the name and a sticker) and a few wear the party's hats (wear.js, DRESS below). The months the vendor
// was paid stand in the wall; the others have stepped back into the dark. Pick a card and it comes forward with a
// turn, a ripple runs out through the wall from it, and the words below become that month.
// Clearance: every card is the same sheet facing the lens, each in its own cell of the grid with air on all four sides
// (WALL.gap across, WALL.row down, which holds a hat as well). A card only moves toward or away from the lens, grows a
// little or leans within its cell, and its spin on a pick is about its own upright, inside the cylinder its cell holds.

const WALL = { gap: 0.26, row: 0.64, back: 0.95, head: 0.6, foot: 0.2 };
const UNPAID = [7, 1, 9, 4, 11, 2, 6, 0, 10, 3, 5, 8];        // which months go missing first
// What some months wear on top, from the party's own wardrobe (wear.js, wearlist.js); every month has its sticker.
const DRESS = {
  0: { h: 'party', ink: [244, 196, 76] },                     // Jan: the new year's party hat
  1: { h: 'halo', ink: [255, 206, 112] },                     // Feb: an angel's halo over the heart
  5: { h: 'cap', ink: [38, 92, 196] },                        // Jun: a summer cap
  10: { h: 'beanie', ink: [196, 90, 46] },                    // Nov: a warm beanie
  11: { h: 'santa', ink: [218, 30, 44] },                     // Dec: a Santa hat
};
const TILT = -0.15;                                           // every card leant back this much (radians), to the lamp
const UP = new THREE.Quaternion().setFromAxisAngle(AX, TILT); // a card at rest

/** The wall for this frame: how many across, and where each month's cell is. */
function wallOf(S) {
  const cols = (S.aspect || 1) < 1.1 ? 4 : 6, rows = 12 / cols;
  const PX = CARD.w + WALL.gap + (cols === 6 ? 0.1 : 0), PY = CARD.h + WALL.row;
  const cells = [];
  for (let m = 0; m < 12; m++) {
    const c = m % cols, r = Math.floor(m / cols);
    cells.push({ x: (c - (cols - 1) / 2) * PX, y: ((rows - 1) / 2 - r) * PY, k: c + r });
  }
  return { cols, rows, PX, cells, w: (cols - 1) * PX + CARD.w, top: ((rows - 1) / 2) * PY + 0.5 + WALL.head, bottom: -((rows - 1) / 2) * PY - 0.5 - WALL.foot };
}
/** Frame the wall: square on, drifting a few degrees round as it settles. `glide`: the wall has changed shape under a
 *  lens already on it (a turned phone), and the lens goes on from where it is. */
function wallShot(S, L, glide) {
  const mid = (L.top + L.bottom) / 2, h = L.top - L.bottom, band = [L.bottom, L.top];
  const air = L.cols === 4 ? 0.5 : 0;                              // (a phone's wall keeps clear of its edges)
  const a = { at: [0, mid, 0], az: -11, el: 8, box: [L.w + 0.8 + air, h + 0.3], shift: [0, 0], band };
  const b = { at: [0, mid, 0], az: -4, el: 4, box: [L.w + 0.55 + air, h + 0.15], shift: [0, 0], band };
  if (glide && S.cam) { S.cam.a = a; S.cam.b = b; } else S.shoot(a, b, 10, ease.out);
}

function wallLight(S, L) {
  const mid = (L.top + L.bottom) / 2, narrow = L.cols === 4;
  S.light({ from: narrow ? [-16, mid + 7, 8] : [-19, mid + 8, 6], at: [0, mid, 0], angle: 32, power: narrow ? 1800 : 1650, haze: 0.3, rim: 1.2, rimFrom: [9, mid + 5, -7], fill: narrow ? 0.42 : 0.32 });
}

const months = {
  lens: { range: 2.6, near: 2.6, bloom: 0.5, streak: 0.28, fog: 0.03, haze: 1.1, par: 3 },
  caption: [0, 2.6, 0, 0.8],
  setup(S, p) {
    const st = S.state, B = bars(S);
    const paid = clamp(p.months ?? 12, 0, 12);
    const skip = new Set(UNPAID.slice(0, 12 - paid));
    st.on = Array.from({ length: 12 }, (_, m) => !skip.has(m));
    st.n = S.use(12); st.s = 1;
    st.L = wallOf(S);
    st.x = new Float32Array(12); st.y = new Float32Array(12);
    st.L.cells.forEach((c, m) => { st.x[m] = c.x; st.y[m] = c.y; });
    st.z = new Float32Array(12); st.v = new Float32Array(12);   // toward the lens, and how fast
    st.ln = new Float32Array(12);                                // a depth of its own while it glides to a new cell
    st.k = new Float32Array(12).fill(1);                         // how big
    st.rx = new Float32Array(12); st.ry = new Float32Array(12);  // leaning, toward the hand
    st.g = new Float32Array(12);                                 // how lit, before the passing light
    st.flip = new Float32Array(12).fill(9);                      // how long since its turn began
    st.rest = new Float32Array(36); st.live = false;
    st.hot = -1; st.pick = -1; st.kept = -1; st.waves = [];
    st.anchor = [0, st.L.bottom, 0.5];
    // Nothing on the wall takes a shadow: every card faces the lamp, and a hat's shadow on the card above it is a
    // smudge. (scene.js cut gives the cards their shadows back.) There is no floor: the wall stands in the dark.
    S.cards.receiveShadow = false;
    wear(S, { year: p.year, count: 12 });                         // each card dressed as its month (monthwear)
    wearSetup(S, st, Array.from({ length: 12 }, (_, m) => DRESS[m] ? { id: `month-${m}`, wear: { h: DRESS[m].h }, ink: DRESS[m].ink } : null));   // (wear)
    st.B = B; B.mesh.visible = true; B.mesh.count = 12; B.lit.visible = false;   // a hairline under each month
    S.floorAt(null);
    // The lamp stands far out to the left and a little above, and every card leans back a touch (TILT). Square to the
    // lens, a face of metal shows it only the dark behind the lens and the wall reads grey; with the lamp near the
    // lens, the cards that mirror it go white. From out here the shine rakes across the faces, so each card is bright
    // silver with its curves showing, the name dark in its cut and the sticker clear, all the way along the wall.
    // (The narrow wall stands further off in a phone's short room for it: a little more light, and more fill.)
    wallLight(S, st.L);
    wallShot(S, st.L, false);
  },
  update(S, dt, el) {
    const st = S.state, B = st.B;
    // A turned phone (or a window pulled wide): the wall takes its other shape, the cards glide to their new cells.
    if (((S.aspect || 1) < 1.1 ? 4 : 6) !== st.L.cols) { st.L = wallOf(S); wallShot(S, st.L, true); wallLight(S, st.L); st.anchor[1] = st.L.bottom; }
    const L = st.L, phone = L.cols === 4;
    const hot = st.live ? overSheets(S, UP, 12, st.rest, phone ? 1.12 : 1.04) : -1;   // card i is month i; picked from where it stands
    if (hot !== st.hot) { st.hot = hot; S.emit('probe', hot < 0 ? null : { month: hot }); }   // story.js says what it is, and what a tap does
    // Where on the touched card the hand is (−1 … 1 across, down), so the card can lean to it.
    let hx = 0, hy = 0;
    if (hot >= 0 && S.ptr.on && !S.ptr.touch && Math.abs(S.ray.direction.z) > 1e-4) {
      const t = (st.rest[hot * 3 + 2] - S.ray.origin.z) / S.ray.direction.z;
      hx = clamp((S.ray.origin.x + S.ray.direction.x * t - st.rest[hot * 3]) / (CARD.w / 2), -1, 1);
      hy = clamp((S.ray.origin.y + S.ray.direction.y * t - st.rest[hot * 3 + 1]) / (CARD.h / 2), -1, 1);
    }
    for (let j = st.waves.length - 1; j >= 0; j--) { st.waves[j].t += dt; if (st.waves[j].t > 2.4) st.waves.splice(j, 1); }
    const sweep = el > 4 ? ((el - 4) % 8.5) * 1.9 - 1.5 : -9;       // now and then a light runs across the wall, corner to corner
    for (let m = 0; m < 12; m++) {
      const c = L.cells[m], on = st.on[m] || m === st.pick;
      // Coming in: out of the dark behind the wall, turning once, corner first, each landing with a small settle.
      const d0 = 0.28 + c.k * 0.1 + rnd(m, 7) * 0.08, a = S.reduced ? 1 : clamp((el - d0) / 1.15), e = ease.outQuint(a);
      st.x[m] += (c.x - st.x[m]) * damp(5, dt); st.y[m] += (c.y - st.y[m]) * damp(5, dt);
      // Toward the lens: the picked month well forward, a touched one a little, the unpaid back in the dark. A spring,
      // so a card that comes forward overshoots a touch and settles.
      const want = m === st.pick ? 0.62 : m === hot ? 0.24 : on ? 0 : -WALL.back;
      st.v[m] += (want - st.z[m]) * 120 * dt; st.v[m] *= Math.exp(-12 * dt); st.z[m] += st.v[m] * dt;
      st.k[m] += ((m === st.pick ? 1.1 : m === hot ? 1.04 : on ? 1 : 0.94) - st.k[m]) * damp(8, dt);
      const lx = m === hot ? -hy * 0.2 : on ? 0 : -0.14, ly = m === hot ? hx * 0.26 : 0;
      st.rx[m] += (lx - st.rx[m]) * damp(7, dt); st.ry[m] += (ly - st.ry[m]) * damp(7, dt);
      // A pick: the card turns once on its upright as it comes forward, and a ripple runs out from it through the wall.
      st.flip[m] += dt;
      const f = st.flip[m] < 1 && !S.reduced ? ease.inOut(clamp(st.flip[m] / 0.95)) : 1;
      let push = 0, flash = 0;
      for (const w of st.waves) {
        if (w.m === m) continue;
        const dist = Math.hypot(st.x[m] - st.x[w.m], st.y[m] - st.y[w.m]) / L.PX, front = w.t * 6.5;
        const hit = Math.exp(-((dist - front) ** 2) * 1.6) * Math.exp(-w.t * 1.4);
        push -= 0.3 * hit; flash += 0.28 * hit;
      }
      // At rest a card breathes: a slow drift up and down and a little turn, each to its own time.
      const idle = e * (S.reduced ? 0 : 1);
      const y = lerp(c.y - 1.4, st.y[m], e) + 0.028 * Math.sin(el * 1.1 + m * 0.9) * idle;
      // Gliding to a new cell after the wall changed shape, each card keeps a depth of its own (one step per month,
      // only while it is on its way), so cards crossing each other's paths pass in front and behind, never through.
      const away = Math.min(1, Math.hypot(c.x - st.x[m], c.y - st.y[m]) / (L.PX * 0.5));
      st.ln[m] += ((m - 5.5) * 0.12 * away - st.ln[m]) * damp(10, dt);
      const lane = st.ln[m];
      const z = (1 - e) * -11 + st.z[m] + push + lane;
      eu.set(TILT + st.rx[m] + (1 - e) * 0.7, st.ry[m] + (1 - e) * TAU + (f < 1 ? f * TAU : 0) + 0.035 * Math.sin(el * 0.6 + m * 1.7) * idle, 0, 'YXZ');
      qa.setFromEuler(eu);
      const s = st.k[m] * lerp(0.6, 1, e) * (a > 0.001 ? 1 : 0);
      st.rest[m * 3] = st.x[m]; st.rest[m * 3 + 1] = st.y[m]; st.rest[m * 3 + 2] = st.z[m];
      S.put(m, st.x[m], y, z, qa, s);
      const glow = m === st.pick ? 0.45 : m === hot ? 0.3 : !on ? -0.5 : st.pick >= 0 ? -0.12 : 0;
      st.g[m] = lerp(st.g[m], glow, damp(9, dt));
      S.G[m] = st.g[m] + flash + (on ? 0.14 * Math.exp(-((c.k - sweep) ** 2) * 1.4) * idle : 0);
      // The hairline under the card: gold under the month that is picked.
      const bs = ease.out(span(el, d0 + 0.6, 0.6));
      setBar(B, m, st.x[m], y - 0.5 * s - 0.13, z, CARD.w * 0.86 * bs * st.k[m], 0.006, 0.012, null, m === st.pick ? 0.9 : on ? 0.06 : 0);
    }
    B.mesh.instanceMatrix.needsUpdate = true;
    B.mesh.instanceColor.needsUpdate = true;
    wearFrame(S, st, dt, el);                                     // the hats go where their cards are (wear)
    st.live = el > 0.8;
  },
  tap(S) {
    const st = S.state;
    if (st.hot < 0) return false;
    months.pin(S, st.kept === st.hot ? -1 : st.hot);              // the same card again puts the year back (one the reel picked is kept)
    return true;
  },
  /** A hand picks month `m` (-1: the year again): it comes forward, and story.js says so, with the way back. */
  pin(S, m) {
    const st = S.state;
    months.cue(S, m);
    st.kept = st.pick;
    S.emit('pin', st.pick < 0 ? null : { month: st.pick });
  },
  /** The reel picks month `m` itself (-1 or null: the year again); the words are story.js's to change. */
  cue(S, m) {
    const st = S.state;
    st.pick = m == null ? -1 : m; st.kept = -1;
    if (st.pick >= 0) { st.flip[st.pick] = 0; st.waves.push({ m: st.pick, t: 0 }); }
  },
  spot(S) { const m = S.state.pick; return m >= 0 ? S.P[m] : null; },
  exit(S) { barsOff(S); unwear(S); wearOff(S); S.cards.receiveShadow = true; },   // (monthwear, wear)
};

// ---------------------------------------------------------------- 05 mix
// One bar, built from a cascade of cards: each category is a run of them.
// Clearance: every card is the same sheet tilted back 24° and stepped down, so
// the sheets are parallel with two card-thicknesses of air between them. They
// only ever slide within their own plane, or spread further apart.

const RIB = { s: 0.72, tilt: 0.42, pitch: 0.056, wide: 0.09, gap: 0.11, x: -0.95, y: 0.15, seam: 0.13 };   // seam: the air between two vendors' cards

const ribbon = {
  lens: { range: 2.8, near: 3, bloom: 0.55, streak: 0.45, fog: 0.022, haze: 0.8, par: 2.6 },
  caption: [1.6, 0.4, 0.4, 0.75],
  setup(S, p) {
    const st = S.state;
    const parts = p.parts;
    const M = Math.min(36, S.N);
    const counts = allocate(M - parts.length, parts.map((x) => x.share)).map((c) => c + 1);
    st.n = S.use(M);
    st.parts = parts.map((x, k) => ({ ...x, n: counts[k] }));
    st.seg = new Uint8Array(M); st.j = new Uint16Array(M);
    let i = 0;
    // Within its run, each card belongs to one of that part's vendors (biggest first), in proportion to what each was
    // paid: `vk`. A run that is talked about parts at those seams (`split`, update).
    st.vk = new Uint8Array(M);
    st.parts.forEach((x, k) => {
      const v = (x.vend || []).filter((a) => a > 0);
      const per = v.length > 1 && x.n >= v.length ? allocate(x.n - v.length, v).map((c) => c + 1) : [x.n];
      x.nv = per.length;
      let j = 0;
      per.forEach((c, q) => { for (let e = 0; e < c; e++, j++) { st.seg[i] = k; st.j[i] = j; st.vk[i] = q; i++; } });
    });
    st.split = new Float32Array(parts.length);
    st.out = new Float32Array(M); st.v = new Float32Array(M);
    st.rest = new Float32Array(M * 3); st.live = false;
    st.fan = null; st.hot = -1; st.grow = 0; st.pinK = -1;
    st.q = new THREE.Quaternion().setFromAxisAngle(AX, -RIB.tilt);
    st.face = RIB.s * Math.cos(RIB.tilt);                        // height of one whole card, as seen
    st.anchors = st.parts.map(() => [0, 0, 0]);
    st.total = st.parts.reduce((a, x) => a + (x.n - 1) * RIB.pitch + st.face, 0) + (st.parts.length - 1) * RIB.gap;
    // Lit from the side, each run threw a hard block of shadow onto the face of the one below it.
    // These are flat sheets read as a chart: they take no shadow here. (The stage puts it back at the next cut.)
    S.cards.receiveShadow = false;
    S.light({ from: [-11, 4, 5], at: [RIB.x, 0.2, 0], angle: 20, power: 330, haze: 0.5, rim: 1.2, rimFrom: [7, 1, -7], fill: 0.16 });
    // The column is held in the room the words leave (a vendor list sits under the line), seams and all.
    const band = [RIB.y - st.total / 2 - 0.55, RIB.y + st.total / 2 + 0.45];
    S.shoot({ at: [0.05, 0.1, 0], az: 16, el: 3, box: [4.3, 8.6], band }, { at: [0.05, 0.1, 0], az: 10, el: 5, box: [4.5, 9.0], band }, 9, ease.out);
  },
  update(S, dt, el) {
    const st = S.state, n = st.n;
    const hot = st.live ? overSheets(S, st.q, n, st.rest, RIB.s, st.out) : -1;   // from where the sheets rest: see overSheets
    if (hot !== st.hot) {
      const was = st.hot < 0 ? -1 : st.seg[st.hot], now = hot < 0 ? -1 : st.seg[hot];
      st.hot = hot;
      if (was !== now) S.emit('focus', now < 0 ? null : { part: now });
    }
    if (st.fan) { st.fan.t += dt; if (st.fan.t > 2) st.fan = null; }
    st.grow = ease.inOut(span(el, 2.3, 1.1));                    // the biggest part takes more room
    // The run that is being talked about (under the hand, kept, or the reel's) parts at its vendors' seams.
    const on = hot >= 0 ? st.seg[hot] : st.pinK >= 0 ? st.pinK : st.cue ?? -1;
    for (let k = 0; k < st.parts.length; k++) st.split[k] = lerp(st.split[k], k === on && st.parts[k].nv > 1 ? 1 : 0, damp(6, dt));
    // Lay the parts out top to bottom.
    let y = RIB.y + st.total / 2 + st.grow * 0.3;
    const tops = [];
    st.parts.forEach((x, k) => {
      const pitch = x.top ? lerp(RIB.pitch, RIB.wide, st.grow) : RIB.pitch;
      const seam = RIB.seam * st.split[k];
      tops.push({ y, pitch, seam });
      const height = (x.n - 1) * pitch + st.face + seam * (x.nv - 1);
      st.anchors[k][0] = RIB.x + (CARD.w * RIB.s) / 2 + 0.3;
      st.anchors[k][1] = y - height / 2;
      st.anchors[k][2] = x.top ? 0.4 * st.grow : 0;
      y -= height + RIB.gap;
    });
    for (let i = 0; i < n; i++) {
      const k = st.seg[i], x = st.parts[k], T = tops[k];
      const cued = hot < 0 && (st.pinK >= 0 ? st.pinK : st.cue) === k;   // the run a tap kept, else the one the reel is talking about
      let want = i === hot ? 0.3 : cued ? 0.12 : 0;
      if (st.fan && st.fan.k === k) {
        const d = st.j[i] - st.fan.t * 26;
        if (d < 0 && d > -10) want += 0.42 * Math.sin((-d / 10) * Math.PI);
      }
      st.v[i] += (want - st.out[i]) * 120 * dt;
      st.v[i] *= Math.exp(-12 * dt);
      st.out[i] += st.v[i] * dt;
      const a = ease.outQuint(span(el, 0.2 + (i / n) * 1.25, 0.8)); // dealt top to bottom, in from the left
      const cy = T.y - st.face / 2 - st.j[i] * T.pitch - st.vk[i] * T.seam;
      const cz = x.top ? 0.4 * st.grow : 0;                        // the biggest part steps forward
      const rx = RIB.x - (1 - a) * 4.5;
      st.rest[i * 3] = rx; st.rest[i * 3 + 1] = cy; st.rest[i * 3 + 2] = cz;
      S.put(i, rx + st.out[i], cy, cz, st.q, a > 0.001 ? RIB.s : 0);
      S.G[i] = lerp(S.G[i], i === hot ? 1 : cued ? 0.5 : x.top ? 0.22 * st.grow : 0, damp(9, dt));
    }
    st.live = true;
    // In Spatial the labels stand beside their runs as solids, the one being talked about big and gold.   (words3d)
    const head = hot >= 0 ? st.seg[hot] : st.pinK >= 0 ? st.pinK : st.cue >= 0 ? st.cue : st.parts.findIndex((x) => x.top);
    mixWords(S, st, el, dt, head);
  },
  exit(S) { dropWords(S, S.state); },                            // (words3d)
  tap(S) {
    const st = S.state;
    if (st.hot < 0) return false;
    const k = st.seg[st.hot];
    st.fan = { k, t: 0 };
    ribbon.pin(S, st.pinK === k ? -1 : k);                        // a tap keeps that part (again: lets it go)
    return true;
  },
  /** A hand keeps part `k` (-1: lets go): its run stays out and lit, and its label keeps the headline. */
  pin(S, k) {
    const st = S.state;
    st.pinK = k == null ? -1 : k;
    S.emit('pin', st.pinK < 0 ? null : { part: st.pinK });
  },
  /** The reel points at part `k` (null: none): its run slides out a little, lights, and a fan runs down it. */
  cue(S, k) {
    const st = S.state;
    st.cue = k == null ? -1 : k; st.pinK = -1;
    if (st.cue >= 0) st.fan = { k: st.cue, t: 0 };
  },
  spot(S) {
    const st = S.state;
    if (st.cue == null || st.cue < 0) return null;
    let a = -1, b = -1;
    for (let i = 0; i < st.n; i++) if (st.seg[i] === st.cue) { if (a < 0) a = i; b = i; }
    return a < 0 ? null : S.P[(a + b) >> 1];
  },
};

// ---------------------------------------------------------------- 06 clock (and hours)
// A dial made of cards: one for every slice of time, each lying along its own
// spoke with the figure in the middle. They come out of the centre edge-on, so
// at first the ring reads as fine lines. Then one turn runs round it like the
// hand of a clock: each card rolls once about its spoke and settles open by as
// much as that slice was busy, and slides out along the spoke by the same
// measure. Quiet hours stay slivers. The busiest one lies fully open, lit, and
// steps toward the lens. Given 24 values it is the day by hour; given 52 it is
// the year by week.
// Clearance: a card only ever rolls about its own spoke, and at the ring's
// inner edge the spokes are further apart than a card is wide, so the space one
// card can sweep never meets its neighbour's. Sliding out only widens the gap,
// and the card that grows has stepped clear of the ring before it does.

const DIAL = { cy: 1.2, sliver: 1.4, deal: 0.5, wave: [0.6, 1.0, 0.8] };  // wave: how long after the lines it starts, how long it takes to go round, how long one card's roll lasts
const angleOf = (i, n) => Math.PI / 2 - (TAU * i) / n;
const slotAt = (a, n) => ((Math.round(((Math.PI / 2 - a) / TAU) * n) % n) + n) % n;

const dial = {
  lens: { range: 2.6, near: 3, bloom: 0.3, streak: 0.06, fog: 0.022, haze: 0.8, par: 3 },
  caption: [0, -1.6, 0.4, 0.8],
  setup(S, p) {
    const st = S.state;
    const n = (st.count = S.use(p.values.length));
    st.vals = p.values; st.peak = p.peak;
    st.max = Math.max(...p.values);
    // A year has twice the slices of a day: smaller cards on a wider ring.
    st.s = n > 30 ? 0.172 : 0.3;
    st.r0 = Math.max(1.2, (n * st.s * 1.05) / TAU);
    st.reach = n > 30 ? 0.3 : 0.36;
    st.out = st.r0 + CARD.w * st.s + st.reach;
    st.lift = new Float32Array(n);                // how far each card has stepped out of the ring, 0 … 1
    st.hot = -1; st.rip = null; st.pin = -1;
    st.anchor = [0, DIAL.cy, 0];
    // The sentence that opens the chapter has the screen first: the lines come out from under it as it goes.
    st.t0 = Math.max(0.1, (p.lead || 0) - 0.5);
    st.w0 = st.t0 + DIAL.wave[0];
    st.figAt = st.w0 + DIAL.wave[1] + DIAL.wave[2] - 0.45;       // when the figure in the middle may show
    st.fig = 0;
    // The cards are metal: each shows whatever lamp it is turned toward. Round a ring every card leans a
    // different way, so one lamp lights one side of it. A second, low and opposite, answers for the other.
    S.light({ from: [-3, 11, 9], at: [0, DIAL.cy, 0], angle: 17, power: 130, haze: 0.8, rim: 1.15, rimFrom: [3.5, -9, 9], fill: 0.14 });
    // How tall the dial stands once its busiest card has stepped out of the ring and grown (a little more than its
    // measure, for standing nearer the lens): that much is kept in the room the words leave, wherever the card is.
    const pk = p.peak >= 0 && p.peak < n ? angleOf(p.peak, n) : 0;
    const far = (st.r0 + (CARD.w * st.s) / 2 + st.reach + 0.1) * Math.sin(pk);
    const half = ((Math.abs(Math.sin(pk)) * CARD.w + Math.abs(Math.cos(pk)) * CARD.h) * st.s * 1.58) / 2;
    const band = [DIAL.cy - Math.max(st.out, (half - far) * 1.08), DIAL.cy + Math.max(st.out, (half + far) * 1.08)];
    // From a little to one side, so the roll reads in depth; then round to face it.
    S.shoot({ at: [0, DIAL.cy, 0], az: 22, el: -7, box: [4.4, 6.5], shift: [0, 0.16], band: [...band, 0.025, 6.5 / 7.15] }, { at: [0, DIAL.cy, 0], az: -5, el: 2, box: [4.7, 7.15], shift: [0, 0.17], band }, 10, ease.out);
  },
  update(S, dt, el) {
    const st = S.state, n = st.count, t = S.time;
    // Pointing at the dial opens the card on that spoke.
    let hot = -1;
    const hit = S.ptr.on ? S.rayPlane(AZ, 0) : null;
    if (hit) {
      const dx = hit.x, dy = hit.y - DIAL.cy, r = Math.hypot(dx, dy);
      if (r > st.r0 - 0.3 && r < st.out + 0.35) hot = slotAt(Math.atan2(dy, dx), n);
    }
    if (hot !== st.hot) {
      st.hot = hot;
      S.emit('focus', hot < 0 ? null : { idx: hot, value: st.vals[hot] });
    }
    const [, round, roll] = DIAL.wave, w0 = st.w0;
    const settled = ease.inOut(span(el, w0 + round + roll - 0.3, 0.9));      // the hand has been round: the busiest answers
    st.fig = el > st.figAt ? 1 : 0;
    if (st.rip) { st.rip.t += dt; if (st.rip.t > 2.2) st.rip = null; }

    for (let i = 0; i < n; i++) {
      const a = angleOf(i, n), k = st.vals[i] / st.max;
      // Out of the centre, one after the next, clockwise from the top.
      const deal = ease.outQuint(span(el, st.t0 + (i / n) * DIAL.deal, 0.8));
      // The turn reaches each card in order; it rolls once and lands open.
      const at = w0 + (i / n) * round;
      const w = ease.inOut(span(el, at, roll));
      const rest = lerp(DIAL.sliver, 0.16, Math.pow(k, 0.85));
      const after = Math.max(0, el - at - roll);
      // (It starts one whole turn away from where it will rest, which looks the same as edge-on.)
      let tilt = rest + (DIAL.sliver + TAU - rest) * (1 - w)
        + 0.2 * Math.exp(-5.5 * after) * Math.sin(13 * after) * (after > 0 ? 1 : 0)   // it lands, and rocks once
        + 0.045 * Math.sin(t * 0.9 - i * (TAU / n) * 2) * w;                          // and is never quite still
      // Stepping out of the ring: the busiest one once the turn is done, or whichever a hand is on.
      const vis = hot >= 0 ? hot : st.pin >= 0 ? st.pin : st.cue ?? -1;   // the card a hand is on, else the one kept, else the one the reel points at
      const want = i === vis ? (i === st.peak ? Math.max(0.7, settled) : 0.7) : i === st.peak ? (vis >= 0 ? 0.32 : 1) * settled : 0;
      const L = (st.lift[i] = lerp(st.lift[i], want, damp(i === vis ? 9 : 5, dt)));
      tilt = lerp(tilt, 0.02 * Math.sin(t * 0.8), Math.min(1, L * 1.5));
      // A tap sends one more roll round, both ways from where it landed.
      if (st.rip) {
        const d = Math.min((i - st.rip.at + n) % n, (st.rip.at - i + n) % n);
        tilt -= TAU * (1 - ease.inOut(span(st.rip.t, d * (0.9 / n), 0.85)));
      }
      const r = lerp(st.r0 * 0.3, st.r0 + (CARD.w * st.s) / 2 + st.reach * k * ease.out(span(el, at, roll)) + 0.1 * L, deal);
      qa.setFromAxisAngle(AZ, a);
      qb.setFromAxisAngle(AX, tilt);
      // The fuller the hour, the nearer the lens: the ring has depth, and the slow turn of the camera shows it.
      const z = 0.3 * k * ease.inOut(span(el, at, roll)) + 0.62 * ease.out(L);
      S.put(i, Math.cos(a) * r, DIAL.cy + Math.sin(a) * r, z, qa.multiply(qb), st.s * deal * (1 + 0.58 * L * L));
      // Light: a flare while it rolls, then only what stands out keeps any.
      const turning = Math.sin(Math.PI * span(el, at, roll));
      S.G[i] = lerp(S.G[i], Math.max(0.16 * turning * turning, L * 0.42), damp(10, dt));
    }
  },
  tap(S) {
    const st = S.state;
    if (st.hot < 0) return false;
    st.rip = { at: st.hot, t: 0 };                                // send a roll round from here
    dial.pin(S, st.pin === st.hot ? -1 : st.hot);                 // and keep it (again: let it go)
    return true;
  },
  /** A hand keeps slice `i` (-1: lets go): its card stays out of the ring. */
  pin(S, i) {
    const st = S.state;
    st.pin = i == null ? -1 : i;
    S.emit('pin', st.pin < 0 ? null : { idx: st.pin, value: st.vals[st.pin] });
  },
  /** The reel points at slice `i` (null: none): it steps out of the ring and a roll runs round from it. */
  cue(S, i) {
    const st = S.state;
    st.cue = i == null ? -1 : i; st.pin = -1;
    if (st.cue >= 0) st.rip = { at: st.cue, t: 0 };
  },
  spot(S) { const i = S.state.cue; return i != null && i >= 0 ? S.P[i] : null; },
};

// ---------------------------------------------------------------- twin
// Two cards side by side, moving as mirror images of each other, each standing
// on a stack of cards. Yours is on the left. The stacks are the facts (story.js
// says which one is on screen, `fact`): for everything the two businesses share
// they rise and fall together, level, and where the two part, the stacks part.
// Clearance: each card turns about its own upright axis, and the two axes
// (2 × TW_X = 2.08 apart) are further apart than a card is wide (1.78 at this
// size). The stacks lie in the same two columns, long edge across, turned at
// most 0.07 either way: a sheet reaches 0.93 from its column's axis, which
// leaves 0.22 between the two stacks. The sheets are parallel, TW_STEP (0.13)
// apart against a sheet's 0.016 of thickness. A card's lower edge rides
// TW_CLEAR above the height the stack has reached, and since a card only turns
// about an upright axis that edge stays level whatever it does: it is never
// less than 0.1 above the top sheet, which, tipped TW_TIP toward the lens,
// rises at most 0.56 · sin(TW_TIP) = 0.08 at its far edge, and less while it is
// still growing in (a sheet grows from nothing once the card has passed most
// of the way over where it lies).

const TW_PILE = 12, TW_HIGH = 1.6, TW_STEP = TW_HIGH / TW_PILE, TW_TIP = 0.14, TW_CLEAR = 0.06;
const TW_X = 1.04, TW_S = 1.12, TW_FOOT = -0.3, TW_EVERY = 2.6;
const TW_SHEET = new THREE.Quaternion().setFromAxisAngle(AX, -Math.PI / 2 + TW_TIP);   // lying face up, tipped toward the lens
const twins = {
  lens: { range: 2.6, near: 3, bloom: 0.55, streak: 0.4, fog: 0.022, haze: 0.9, par: 3 },
  caption: [0, -1.4, 0.6, 0.8],
  setup(S, p = {}) {
    const st = S.state;
    st.n = S.use(2 + 2 * TW_PILE);                                 // the two cards, then each one's stack
    st.flip = 0; st.flipV = 0; st.flipTo = st.flipMid = st.flipMidV = 0; st.lean = [0, 0];
    st.facts = p.h || [];                                          // each fact's two stack heights, yours first (0…1)
    st.at = -1; st.auto = !!p.auto;                                // no fact yet: the cards stand on the ground
    st.h = [0, 0]; st.to = [0, 0];
    st.under = [[-TW_X, TW_FOOT - 0.2, 0], [TW_X, TW_FOOT - 0.2, 0]];   // where each one's figure goes (story.js)
    S.light({ from: [-3, 12, 8], at: [0, 0.9, 0], angle: 20, power: 320, haze: 0.9, rim: 1.4, rimFrom: [6, 3, -8], fill: 0.18 });
    // A tall frame is filled by the pair's width, a wide one by its height (and the words under it), so the two are set apart.
    const tall = S.aspect < 1, h0 = tall ? 8.4 : 7.2, h1 = tall ? 9 : 7.7;
    // On a wide screen the pair, its tallest stacks and the figures under them go in the room the words leave.
    // So they do on a short phone, where the words reach past the middle of the screen: framed by its width alone
    // the figures under the stacks would hang down into them.
    const lo = TW_FOOT - 0.66, hi = TW_FOOT + TW_HIGH + TW_CLEAR + TW_S + 0.1;
    // (There a figure and its name are about as tall as a whole unit of the set, so the band reaches lower.)
    const fr = S.above(lo, hi) || (tall && S.words && S.words.bottom < 0.56 ? S.above(TW_FOOT - 1.3, hi, 0.025, true) : null);
    if (fr) S.shoot({ at: [0, fr.y, 0], az: 12, el: 2, box: [4.9, Math.max(h0, fr.h * 0.95)], shift: [0, fr.shift] }, { at: [0, fr.y, 0], az: -6, el: 4, box: [5.3, Math.max(h1, fr.h)], shift: [0, fr.shift] }, 12, ease.out);
    else S.shoot({ at: [0, 0.95, 0], az: 12, el: 2, box: [4.9, h0], shift: [0, 0.34] }, { at: [0, 0.95, 0], az: -6, el: 4, box: [5.3, h1], shift: [0, 0.36] }, 12, ease.out);
  },
  /** Show fact `i`: both stacks go to its heights. */
  fact(S, i) {
    const st = S.state, f = st.facts[i];
    if (!f) return;
    st.at = i; st.to[0] = f[0]; st.to[1] = f[1];
  },
  update(S, dt, el) {
    const st = S.state, t = S.time;
    // Told nothing (a share piece plays it on its own): step through the facts.
    if (st.auto && st.facts.length && el > 1.4) { const k = Math.floor((el - 1.4) / TW_EVERY) % st.facts.length; if (k !== st.at) this.fact(S, k); }
    turnStep(st, dt);
    const raw = S.pickCard(), hot = raw < 0 ? -1 : raw < 2 ? raw : Math.floor((raw - 2) / TW_PILE);   // a stack answers for the card on it
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, x = side * TW_X;
      const a = ease.outQuint(span(el, 0.2 + i * 0.3, 1.2));
      st.lean[i] = lerp(st.lean[i], hot === i ? 1 : 0, damp(7, dt));
      st.h[i] += (st.to[i] - st.h[i]) * damp(2.2, dt);              // the two move together, so level stacks stay level
      const k = st.h[i] * TW_PILE;
      // Whatever one does, the other does the other way round.
      const yaw = side * (0.5 + Math.sin(t * 0.3) * 0.05) * (1 - st.lean[i]) + side * st.flip;   // (at rest: barely a drift)
      qa.setFromAxisAngle(AY, yaw);
      qb.setFromAxisAngle(AX, -0.08 + Math.sin(t * 0.5) * 0.04);
      const y = TW_FOOT + k * TW_STEP + TW_CLEAR + 0.5 * TW_S + (1 + Math.sin(t * 0.8)) * 0.02 + st.lean[i] * 0.08;
      S.put(i, side * (TW_X + (1 - a) * 3.6), y, st.lean[i] * 0.25, qa.multiply(qb), TW_S);
      S.G[i] = lerp(S.G[i], hot === i ? 0.5 : i ? -0.28 : 0, damp(8, dt));
      // The stack: each sheet appears once the card has passed most of the way over where it lies.
      for (let j = 0; j < TW_PILE; j++) {
        const m = 2 + i * TW_PILE + j, g = smooth(j + 0.3, j + 1, k);
        qb.setFromAxisAngle(AY, j % 2 ? 0.07 : -0.07).multiply(TW_SHEET);
        S.put(m, x, TW_FOOT + j * TW_STEP, 0, qb, TW_S * g);
        S.G[m] = lerp(S.G[m], hot === i ? 0.1 : i ? -0.55 : -0.3, damp(8, dt));   // the stacks stay under the cards, in brightness too
      }
    }
  },
  tap(S) {
    const st = S.state;
    if (S.pickCard() < 0) return false;
    turnOnce(st);                                                 // both turn round once, opposite ways…
    if (st.facts.length) this.fact(S, (st.at + 1) % st.facts.length);   // …and the next fact comes up
    S.emit('focus', { poke: st.at + 1 });
    return true;
  },
};

// ---------------------------------------------------------------- party
// One card per player, standing in a row. Each round answers in its own way, and
// in every one of them the card that scored most ends highest:
//   rise   the cards go straight up by how much each scored
//   stack  a pile of cards is dealt under each player's, one for every tenth of
//          the top score, and lifts it
//   glide  the cards lie back, banking a little like something in flight, and climb
//   wind   each turns on its heel as it climbs, once and again for the higher scores
//   flip   each turns its back to the lens as it climbs
// Clearance: the players stand 1.8 card-heights apart, which is more than a card
// is wide (1.59). A card only ever moves straight up and down in its own column
// and turns about that column's axis, so the space it can sweep is a cylinder
// 0.79 wide inside a column 0.9 wide; banked by 0.1 it reaches 0.84. Lying back
// in the glide a card's long corners leave that cylinder (to 0.92 from the axis
// at full tilt), which is why its turn is tied to its tilt: 0.48 at most, half
// way over, and almost none once flat, so it never reaches past 0.9. The piles
// lie in the same columns, long edge across, turned at most 0.07 (reaching
// 0.83) and all tipped toward the lens by the same 0.2 so their faces show.
// Locked in, your card steps forward out of the row, toward the lens, and turns
// to face it: forward is out of every column's way, so it meets nothing. A slash
// knocks each card once round about its own column's axis, like the turns above.
// They are parallel sheets a tenth of the full lift apart (0.157 between their
// planes, against a card's 0.01 of thickness), and each appears only once the
// card it raises has cleared the height of its middle, which is where it crosses
// that card's plane.

const PILE = 10;
const SHEET = new THREE.Quaternion().setFromAxisAngle(AX, -Math.PI / 2 + 0.2);   // lying face-up, tipped toward the lens
const SWING = 0.48;                                                 // how far the row turns from the lamp while it lies back
const PARK = 0.44;                                                  // how far up the frame the row stands when parked, in half-frames
const LOW = 0.12;                                                   // …and in a round: a little above the middle, the question over it and the names under
/**
 * How far up the frame the parked row stands, in half-frames. PARK, unless whoever lays a list under it has said
 * where the list begins (`room.above`, CSS pixels from the top of the screen) and that is higher than the cards'
 * feet: a full table on a short screen. Then the row goes up to clear it, as far as `room.top` allows (the bar
 * along the top); `room.rise` is how high the tallest card will climb above the line (0…1, as in `show`), so a
 * ranked row is measured to its highest card. Leaves in `st.band` where the row then is on screen, its top and
 * bottom in CSS pixels, so the list can stop under it.
 * A row that wears hats is taller by its tallest hat (wear): that is part of its head, and where the hats would
 * otherwise stand in the bar the row comes down by as much, as far as the round's own height.
 */
function parkFor(S) {
  const st = S.state, r = st.room, H = S.h_ || 1, s = st.s, w = st.n * st.pitch;
  // Pixels to a unit of the set, where the lens starts its move (closest: the cards are largest) and where it ends.
  const near = H / Math.max(7.2, (w + 0.5) / S.aspect), far = H / Math.max(7.8, (w + 0.9) / S.aspect);
  const hat = wearHead(S) * s;                                      // wear
  const head = 0.55 + 0.5 * s + 0.12 + hat + (r ? (r.rise || 0) * 1.6 : 0), foot = 0.55 - 0.5 * s - 0.03;
  // The lens aims at height 1.5, so a point at height y is (1.5 − y) units under the middle of the frame, and the
  // frame is slid up by LOW + up half-frames. Each edge is taken at whichever end of the move puts it furthest out.
  const headAt = (1.5 - head) * (head > 1.5 ? near : far), footAt = (1.5 - foot) * near;
  let up = PARK;
  if (r) {
    const need = (H / 2 + footAt - r.above) / (H / 2) - LOW;        // the feet on the list's first line
    const most = (H / 2 + headAt - (r.top || 0)) / (H / 2) - LOW;   // the head on the bar
    up = clamp(need, PARK, Math.max(PARK, most));
    if (hat > 0) up = Math.min(up, Math.max(0, most));             // wear
  }
  const mid = H / 2 - (LOW + up) * (H / 2);
  st.band = { top: mid + headAt, bottom: mid + footAt };
  return up;
}
const podium = {
  lens: { range: 3, near: 3.2, bloom: 0.55, streak: 0.26, fog: 0.022, haze: 1.1, par: 2.6 },
  setup(S, p) {
    const st = S.state;
    const n = (st.n = clamp(p.count || 3, 1, 6));                    // (one card while you are alone in the lobby)
    S.use(n * (1 + PILE) + FAN);                                    // each player's card, then their piles, then a hand (partysky)
    st.s = n > 4 ? 0.72 : n > 3 ? 0.86 : 1;
    st.pitch = 1.8 * st.s;
    st.room = p.room || null;
    wearSetup(S, st, p.seats);                                      // wear (before the row is parked: its hats are part of its head)
    st.pFrom = st.pTo = st.pv = p.parked ? parkFor(S) : 0; st.pT = -9;   // parked: the row stands higher, with a list under it
    st.h = new Float32Array(n); st.to = new Float32Array(n);
    st.m = new Float32Array(n);                                     // how far into the round's own move each card is
    st.mode = 'rise'; st.next = 'rise'; st.shown = false; st.t0 = 0;
    st.win = -1; st.pick = -1; st.hot = -1;
    st.hop = new Float32Array(n); st.hopV = new Float32Array(n);    // a card's little jump when its player locks in
    st.fwd = new Float32Array(n); st.fwdV = new Float32Array(n);    // how far your locked-in card has stepped out of the row
    st.knockT = new Float32Array(n).fill(-9); st.knockD = new Float32Array(n).fill(1);   // when a slash knocked it round, and which way
    st.flash = new Float32Array(n);                                 // light off a card the moment something happens to it
    st.tense = 0; st.tenseTo = 0;                                   // the last seconds: the row cannot keep still
    st.under = Array.from({ length: n }, () => [0, 0, 0]);          // where each player's name goes
    st.came = null; st.slide = null;                                // (`seat`: who dropped in late, and the row closing up)
    const w = n * st.pitch;
    S.light({ from: [-3, 13, 8], at: [0, 1.2, 0], angle: 20, power: 380, haze: 1.1, rim: 1.4, rimFrom: [6, 3, -8], fill: 0.18 });
    S.shoot({ at: [0, 1.5, 0], az: 9, el: 2, box: [w + 0.5, 7.2], shift: [0, LOW + st.pv] }, { at: [0, 1.5, 0], az: -5, el: 3, box: [w + 0.9, 7.8], shift: [0, LOW + st.pv] }, 8, ease.out);
    skySetup(S, st);                                                // partysky
  },
  exit(S) { skyOff(S); wearOff(S); },                               // partysky, wear
  /**
   * Stand the row higher in the frame (a list goes under it), or bring it back down for a round. `room` says
   * where that list begins, so the row can clear it (see parkFor); left out, the last one said still holds.
   */
  park(S, on, room) {
    const st = S.state;
    if (room !== undefined) st.room = room;
    const to = on ? parkFor(S) : 0;
    if (Math.abs(st.pTo - to) < 1e-4) return;
    st.pFrom = st.pv; st.pTo = to; st.pT = S.el;
  },
  /**
   * Someone came or went while the row stands (the lobby): the row changes in place instead of being set up again.
   * The cards already there slide to their new places; a newcomer's card drops in from above, spinning, and lands
   * with a bounce and a flash, the way a player drops into a lobby. `seats` (wear): who is in the new row, left to
   * right; with them the cards that stay keep their players, so when someone in the middle leaves it is their card
   * that goes and the ones beyond it that close up. Without them the row changes at its end, as it always did.
   */
  seat(S, count, seats) {
    const st = S.state, was = st.n, n = clamp(count || 1, 1, 6);
    if (!st.h) return false;
    if (n === was) { if (seats) this.dress(S, seats); return false; }   // (the same number of cards: at most their looks have changed)
    // Where each card stands now (part-way, if the row was still closing up from the last change).
    const pitch0 = st.pitch, k0 = st.slide ? ease.inOut(span(S.el, st.slide.t, 0.9)) : 1;
    const xs = Array.from({ length: was }, (_, i) => { const x = (i - (was - 1) / 2) * pitch0; return st.slide ? lerp(st.slide.from[i], x, k0) : x; });
    const ph = Array.from({ length: was }, (_, i) => (st.slide ? lerp(st.slide.ph[i], i, k0) : i));
    const from = wearFrom(S, seats, was, n);                        // wear: the place each card of the new row had (-1: a newcomer)
    const carry = (a, fill = 0) => { const b = new a.constructor(n).fill(fill); for (let i = 0; i < n; i++) if (from[i] >= 0) b[i] = a[from[i]]; return b; };
    S.use(n * (1 + PILE) + FAN);
    st.n = n;
    st.s = n > 4 ? 0.72 : n > 3 ? 0.86 : 1;
    st.pitch = 1.8 * st.s;
    for (const k of ['h', 'to', 'm', 'hop', 'hopV', 'fwd', 'fwdV', 'flash']) st[k] = carry(st[k]);
    st.knockT = carry(st.knockT, -9); st.knockD = carry(st.knockD, 1);
    st.under = Array.from({ length: n }, (_, i) => (from[i] >= 0 && st.under[from[i]]) || [0, 0, 0]);
    const came = new Float32Array(n).fill(-99), land = new Uint8Array(n).fill(1);
    for (let i = 0, late = 0; i < n; i++) {
      if (from[i] < 0) { came[i] = S.el + late++ * 0.22; land[i] = 0; }
      else if (st.came) { came[i] = st.came[from[i]]; land[i] = st.land[from[i]]; }   // (one still on its way down lands as it would have)
    }
    st.came = came; st.land = land;
    // `from`: where each card slides from; `ph`: the place its sway was keeping time with, so that does not jump either.
    st.slide = { t: S.el, from: Array.from({ length: n }, (_, i) => (from[i] >= 0 ? xs[from[i]] : (i - (n - 1) / 2) * st.pitch)), ph: Array.from({ length: n }, (_, i) => (from[i] >= 0 ? ph[from[i]] : i)) };
    st.win = st.win >= 0 ? from.indexOf(st.win) : -1;
    st.pick = st.pick >= 0 ? from.indexOf(st.pick) : -1;
    if (st.sky) { st.sky.prev = carry(st.sky.prev, -9); st.sky.hc = carry(st.sky.hc, 0); st.sky.fan0 = n * 11; }
    wearSeat(S, st, seats, from);                                   // wear: looks go with their cards; a newcomer gets an arrival
    // The lens opens out (or closes in) to keep the whole row in the picture.
    const c = S.cam;
    if (c) { const now = S.framing(c.dur > 0 ? c.t / c.dur : 1), w = n * st.pitch; S.shoot(now, { at: [0, 1.5, 0], az: now.az, el: now.el, box: [w + 0.9, 7.8], shift: [0, LOW + st.pv] }, 1.6, ease.inOut); }
    return true;
  },
  /**
   * Someone changed their look or their ink while the row stands, or the same players are back in line (wear): the
   * cards stay as they are and what they wear changes on them. A hat on or off changes how tall the row is, so a
   * parked row is stood clear of the bar again.
   */
  dress(S, seats) {
    const st = S.state;
    if (!st.h) return;
    wearDress(S, st, seats);
    if (st.pTo > 1e-4) this.park(S, true);
  },
  /** Player `i` has locked in: their card gives a jump (straight up and down in its own column, like every move here). */
  lock(S, i) {
    const st = S.state;
    if (st.hopV && i >= 0 && i < st.n) st.hopV[i] = 3.4;
  },
  /** Your pick: the card you picked steps forward and flashes (a spring, so it lands with a little give). */
  picked(S, k) {
    const st = S.state;
    if (!st.fwdV || k < 0 || k >= st.n) return;
    st.fwdV[k] += 7;
    st.flash[k] = 1;
  },
  /** A slash crossed the row: each card is knocked once round, `delay` s apart along the stroke (`dir` ±1 the way it went). */
  knock(S, dir = 1, delay = 0.05, from = 0) {
    const st = S.state;
    if (!st.knockT) return;
    for (let i = 0; i < st.n; i++) {
      const k = dir > 0 ? i : st.n - 1 - i;
      st.knockT[i] = S.el + from + k * delay;
      st.knockD[i] = dir;
    }
  },
  /** Where each card is on the screen this frame (client pixels): its box, for whatever is laid over it. */
  rects(S) {
    const st = S.state, out = [];
    for (let i = 0; i < st.n; i++) {
      const s = S.S[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        va.set(u * CARD.w * 0.5 * s, v * CARD.h * 0.5 * s, 0).applyQuaternion(S.Q[i]).add(S.P[i]);
        const p = S.project(va.x, va.y, va.z);
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  },
  /** How on edge the row is, 0…1 (the clock is running out; votes are closed and the answer has not come). */
  tension(S, v) { S.state.tenseTo = v; },
  /**
   * A new move for the lens, starting from wherever it is now, so nothing jumps: `ask` swings to the other side
   * for each new question, `tense` creeps in over the last seconds, `win` goes toward the winner's column.
   */
  frame(S, kind, k = 0) {
    const st = S.state, c = S.cam;
    if (!c) return;
    const now = S.framing(c.dur > 0 ? c.t / c.dur : 1), w = st.n * st.pitch;
    // Every framing keeps the whole row in the picture, with room at both ends: nobody's card leaves the screen.
    const sh = [0, LOW + st.pv];
    if (kind === 'ask') {
      const side = k % 2 ? -1 : 1;
      S.shoot(now, { at: [0, 1.5, 0], az: side * (5 + (k % 3) * 1.5), el: 2 + (k % 2) * 2, box: [w + 0.9, 7.6], shift: sh }, 9, ease.out);
    } else if (kind === 'tense') {
      S.shoot(now, { at: [0, 1.4, 0], az: now.az * 0.35, el: 1, box: [w + 0.6, 7.0], shift: sh }, 3.4, ease.inOut);
    } else if (kind === 'win') {
      const x = (k - (st.n - 1) / 2) * st.pitch;
      S.shoot(now, { at: [x * 0.06, 1.7, 0], az: x > 0.1 ? -5 : x < -0.1 ? 5 : now.az * 0.4, el: 4, box: [w + 1.0, 7.8], shift: sh }, 2.8, ease.inOut);
    }
  },
  /** Answer with these heights (0…1) in this round's `mode`, and light the winner; `null` puts the cards back in line. */
  show(S, heights, win = -1, mode = 'rise') {
    const st = S.state;
    for (let i = 0; i < st.n; i++) st.to[i] = heights ? heights[i] : 0;
    st.win = win;
    st.shown = !!heights;
    if (heights) { st.next = mode; st.t0 = S.el; } else st.pick = -1;
  },
  update(S, dt, el) {
    const st = S.state, t = S.time, n = st.n, s = st.s;
    st.pv = lerp(st.pFrom, st.pTo, ease.inOut(span(el, st.pT, 1.2)));
    S.cam.a.shift[1] = S.cam.b.shift[1] = LOW + st.pv;
    const raw = S.pickCard();
    const hot = (st.hot = raw < 0 ? -1 : raw < n ? raw : raw < n * (1 + PILE) ? Math.floor((raw - n) / PILE) : -1);   // a pile answers for the player standing on it
    // A round's own move starts from the line: the last one has to have come home first.
    let away = 0;
    for (let i = 0; i < n; i++) away = Math.max(away, st.m[i]);
    if (st.mode !== st.next && away < 0.03) { st.mode = st.next; st.t0 = el; }
    const go = st.shown && st.mode === st.next;
    const foot = 0.55 - 0.5 * s - 0.03;                             // where a card's lower edge rests
    st.tense += (st.tenseTo - st.tense) * damp(5, dt);
    for (let i = 0; i < n; i++) {
      let a = ease.outQuint(span(el, 0.15 + i * 0.14, 1.0)), drop = 0;
      // Dropped in late (`seat`): from high up, a turn and a half on the way down, and a bounce and a flash on landing.
      if (st.came && st.came[i] > -50) {
        const u = span(el, st.came[i], 0.9);
        a = u <= 0 ? 0 : 1; drop = (1 - u) * (1 - u) * 5.5;
        if (u >= 1 && !st.land[i]) { st.land[i] = 1; st.hopV[i] = 2.6; st.flash[i] = Math.max(st.flash[i], 1.3); }
      }
      const on = go && el - st.t0 > i * 0.09;                       // one after the other, left to right
      st.h[i] += ((on ? st.to[i] : 0) - st.h[i]) * damp(2.6, dt);
      st.m[i] += ((on ? 1 : 0) - st.m[i]) * damp(on ? 2.3 : 4.2, dt);
      stackLift(S, st, i, dt, el);                                  // partysky: minted, the card rides up as its cards come in
      const e = ease.inOut(clamp(st.m[i]));
      let x = (i - (n - 1) / 2) * st.pitch, ph = i;
      if (st.slide) { const k = ease.inOut(span(el, st.slide.t, 0.9)); x = lerp(st.slide.from[i], x, k); ph = lerp(st.slide.ph[i], i, k); }
      const lift = st.h[i] * 1.6;
      let yaw = Math.sin(t * 0.5 + ph * 2.1) * 0.22 + (i === st.win ? Math.sin(t * 2) * 0.08 : 0);
      if (drop > 0) yaw += (drop / 5.5) * TAU * 1.5;
      // On edge: a quick shiver about its own axis (a few hundredths of a turn, well inside the column).
      yaw += Math.sin(t * 27 + i * 1.9) * 0.035 * st.tense;
      // A jump is a spring on the card's own height: up, and back down onto its place, never below it.
      st.hopV[i] += (-st.hop[i] * 140 - st.hopV[i] * 11) * dt;
      st.hop[i] = Math.max(0, st.hop[i] + st.hopV[i] * dt);
      // Your pick steps forward on a spring and stays out of the row until the answer starts to come.
      const out = i === st.pick && !st.shown ? 1 : 0;
      st.fwdV[i] += ((out - st.fwd[i]) * 120 - st.fwdV[i] * 13) * dt;
      st.fwd[i] = Math.max(-0.1, st.fwd[i] + st.fwdV[i] * dt);
      const fw = Math.max(0, st.fwd[i]);
      yaw *= 1 - 0.85 * Math.min(1, fw);
      // Knocked round by a slash: one whole turn, fast out of the blow and settling, so it ends as it began.
      const kt = el - st.knockT[i];
      if (kt > 0 && kt < 1.2) { yaw += st.knockD[i] * TAU * ease.out(clamp(kt / 1.05)); if (kt < 0.05) st.flash[i] = Math.max(st.flash[i], 1.2); }
      st.flash[i] *= Math.exp(-4.5 * dt);
      let tip = -0.06, bank = 0;
      // Lying back, a card passes the angle that mirrors the lamp into the lens (about 0.5), and no amount of turning it down
      // survives that: so the row peels away from the lamp as it goes over, all the same way, and straightens once past.
      if (st.mode === 'glide') { tip = lerp(-0.06, -1.05, e); yaw = yaw * (1 - 0.75 * e) + Math.sin(Math.PI * e) * SWING; bank = Math.sin(t * 0.8 + i * 1.7) * 0.1 * e; }
      else if (st.mode === 'wind') yaw += e * TAU * (1 + Math.round(st.to[i] * 2));
      else if (st.mode === 'flip') yaw += e * Math.PI;
      // Head over heels, forward: a whole turn for each card, more for the bigger figures, ending as it began.
      else if (st.mode === 'tumble') tip += e * TAU * (1 + Math.round(st.to[i] * 2));
      // Bounding up: the card hops on its way, the bigger figures more times, and lands still.
      let bob = 0;
      if (st.mode === 'hop' && e > 0 && e < 1) bob = Math.abs(Math.sin(e * Math.PI * (2 + Math.round(st.to[i] * 3)))) * 0.38 * (1 - e);
      const y = 0.55 + lift + bob + (1 - a) * 6 + drop + Math.sin(t * 0.9 + ph * 1.3) * 0.03 + (i === hot ? 0.07 : 0) + st.hop[i];
      qa.setFromAxisAngle(AY, yaw);
      qa.multiply(qb.setFromAxisAngle(AX, tip));
      if (bank) qa.multiply(qb.setFromAxisAngle(AZ, bank));
      S.put(i, x, y + 0.08 * fw, 0.42 * fw, qa, a > 0.001 ? s * (1 + 0.04 * fw) : 0);
      const glow = (i === st.win ? 0.6 : st.win >= 0 ? -0.35 : i === st.pick ? 0.4 : st.pick >= 0 && !st.shown ? -0.18 : i === hot ? 0.3 : 0) - (st.mode === 'glide' ? 0.3 * e : 0) + st.flash[i];
      S.G[i] = lerp(S.G[i], glow, damp(7, dt));
      // The pile under this player's card: each sheet appears as the card clears the place it lies in.
      for (let j = 0; j < PILE; j++) {
        const k = n + i * PILE + j;
        const grown = st.mode === 'stack' ? smooth(j + 0.4, j + 1.2, st.h[i] * PILE) : 0;
        qb.setFromAxisAngle(AY, j % 2 ? 0.07 : -0.07).multiply(SHEET);
        if (!sheetAt(S, st, i, j, k, x, foot, qb, el))              // partysky: minted, it flies in instead
          S.put(k, x, foot + (j + 0.5) * (1.6 / PILE), 0, qb, s * grown);
        S.G[k] = lerp(S.G[k], i === st.win ? 0.3 : st.win >= 0 ? -0.35 : 0, damp(7, dt));
      }
      // The name stays under whatever stands in the column: the card, or the pile it stands on.
      st.under[i][0] = x;
      st.under[i][1] = y - 0.5 * s * Math.cos(tip) - 0.22 - (st.mode === 'stack' ? lift : 0);
      st.under[i][2] = 0;
    }
    skyFrame(S, st, dt, el);                                        // partysky
    wearFrame(S, st, dt, el);                                       // wear
  },
  tap(S) {
    const st = S.state;
    if (st.hot < 0) return false;
    st.pick = st.hot;
    S.emit('focus', { pick: st.hot });
    return true;
  },
};

// ---------------------------------------------------------------- 08 agents
// A wall of requests scrolling by, filmed close and from the side so most of
// it falls out of focus.

const LINES = 64;
function logTexture() {
  const [c, g] = canvas2d(1024, 2048);
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 2048);
  g.font = '500 21px Inter, -apple-system, "Helvetica Neue", sans-serif';
  g.textBaseline = 'middle';
  const kinds = [];
  const calls = [
    ['POST', '/card', '201'], ['GET', '/transaction', '200'], ['PATCH', '/card/{id}', '200'], ['GET', '/account/balance', '200'],
    ['MCP', 'create_card', 'ok'], ['MCP', 'list_transactions', 'ok'], ['POST', '/transfer', '201'], ['GET', '/card/{id}', '200'],
    ['MCP', 'set_card_limit', 'ok'], ['GET', '/merchant', '200'], ['POST', '/card/{id}/pause', '200'], ['MCP', 'get_spend_summary', 'ok'],
  ];
  const hex = (i, k) => Math.floor(rnd(i, k) * 0xfffff).toString(16).padStart(5, '0');
  for (let i = 0; i < LINES; i++) {
    const [verb, path, code] = calls[Math.floor(rnd(i, 3) * calls.length)];
    kinds.push(verb === 'MCP' ? 2 : 1);
    const y = (i + 0.5) * (2048 / LINES);
    const ms = 18 + Math.floor(rnd(i, 5) * 240);
    g.fillStyle = verb === 'MCP' ? '#fff' : '#b4b4b4';
    g.fillText(verb, 28, y);
    g.fillStyle = '#d8d8d8';
    g.fillText(path.replace('{id}', 'c_' + hex(i, 7)), 112, y);
    g.fillStyle = '#7a7a7a';
    g.fillText(code, 560, y);
    g.fillText(`${ms}ms`, 640, y);
    g.fillText(`req_${hex(i, 9)}${hex(i, 10)}`, 760, y);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.kinds = kinds;                                  // 1 = API, 2 = MCP, by line from the top
  return t;
}

const WALL_VERT = /* glsl */ `
varying vec2 vUv;
varying float vDist;
varying vec4 vClip;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
  vClip = gl_Position;
}`;
const WALL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vDist;
uniform sampler2D uMap;
uniform float uScroll;
uniform float uTime;
uniform float uFog;
uniform float uIn;
uniform vec2 uPtr;
uniform float uHover;
uniform float uKind[${LINES}];
uniform float uFilter;
uniform vec4 uRoom;
uniform float uRoomOn;
uniform float uAspect;
varying vec4 vClip;
float hash(float n){ return fract(sin(n * 91.7) * 43758.5453); }
void main(){
  vec2 uv = vec2(vUv.x, vUv.y * 1.1 + uScroll);
  float ink = texture2D(uMap, uv).r;
  float line = floor(fract(uv.y) * ${LINES}.);
  // The canvas is drawn top-down and sampled bottom-up.
  float kind = uKind[int(clamp(${LINES}. - 1. - line, 0., ${LINES}. - 1.))];
  float keep = uFilter < .5 ? 1. : mix(.12, 1.7, step(abs(kind - uFilter), .5));
  // Every line lights up as it is written, then cools.
  float age = fract(uTime * .22 + hash(line + floor(uv.y) * 7.));
  float hot = pow(1. - age, 9.);
  float hover = uHover * exp(-pow((vUv.y - uPtr.y) * 18., 2.));
  float edge = smoothstep(0., .08, vUv.x) * smoothstep(0., .1, vUv.y) * smoothstep(1., .9, vUv.y);
  vec3 col = mix(vec3(.72, .79, .92), vec3(.93, .96, 1.), hot + hover) * ink * (.34 + 2.6 * hot + 1.6 * hover);
  float f = exp(-pow(vDist * uFog, 2.));
  // Nothing is written where the words stand (uRoom: their middle and half their size, on screen): the lines come
  // out of the dark a little way off from them, with no edge to it.
  vec2 off = max(abs(vClip.xy / vClip.w - uRoom.xy) - uRoom.zw, 0.) * vec2(uAspect, 1.);
  float clear = mix(1., smoothstep(0., .3, length(off)), uRoomOn);
  gl_FragColor = vec4(col * keep * f * edge * uIn * clear, 1.);
}`;

const agents = {
  lens: { range: 2.4, near: 2.4, bloom: 0.7, streak: 0.4, fog: 0.03, haze: 0, dust: 0.4, par: 2.2, threshold: 0.5 },
  caption: [-0.6, 0.4, 2.6, 0.8],
  setup(S) {
    const st = S.state;
    if (!S.wall) {
      const tex = logTexture();
      S.wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 19.8), new THREE.ShaderMaterial({
        vertexShader: WALL_VERT, fragmentShader: WALL_FRAG,
        uniforms: {
          uKind: { value: tex.userData.kinds }, uFilter: { value: 0 },
          uMap: { value: tex }, uScroll: { value: 0 }, uTime: { value: 0 }, uFog: { value: 0.045 },
          uIn: { value: 0 }, uPtr: { value: new THREE.Vector2(0.5, 0.5) }, uHover: { value: 0 },
          uRoom: { value: new THREE.Vector4(0, 0, 0, 0) }, uRoomOn: { value: 0 }, uAspect: { value: 1 },
        },
      }));
      S.wall.frustumCulled = false;
      S.wall.userData.backdrop = true;        // behind the words, not something to reach for: a tap on it goes on (scene.js onDesign)
      S.world.add(S.wall);
    }
    S.wall.visible = true;
    S.wall.position.set(1.7, 0.2, -2.2);
    S.wall.rotation.set(0.04, -0.82, -0.03);
    st.speed = 0.16; st.boost = 0; st.scroll = 0; st.filter = 0; st.room = null;
    S.wall.material.uniforms.uFilter.value = 0;
    S.wall.material.uniforms.uRoomOn.value = 0;
    S.light({ from: [0, 12, 4], at: [0, 0, 0], angle: 10, power: 0, haze: 0, rim: 0, fill: 0 });
    // On a wide screen the wall stands to the right of the figure, not behind it.
    const side = S.aspect > 1.15 ? 0.34 : 0;
    S.shoot({ at: [0, 0.4, 0], az: 3, el: 1, box: [4.2, 9.2], shift: [side, 0], focus: 0.6 }, { at: [0, 0.3, 0], az: -3, el: 0, box: [3.9, 8.6], shift: [side, 0], focus: 0.6 }, 9, ease.out);
  },
  update(S, dt, el) {
    const st = S.state, u = S.wall.material.uniforms;
    st.boost *= Math.exp(-1.7 * dt);
    st.scroll += (st.speed + st.boost) * dt;
    u.uScroll.value = st.scroll;
    u.uTime.value = S.time;
    u.uIn.value = span(el, 0, 0.8);
    // Where the words are (story.js says: `words.ink`, their letters' box in fractions of the frame), with a little
    // air; the wall is written round them. It follows them as they change.
    // (In Spatial the words are the ones standing in the room, wherever they fall on the frame: scene.js capInk.)
    const ink = !S.lent && (S.spatial ? S.capInk() : S.words && S.words.ink);
    if (ink) {
      const air = 0.03, to = [ink.l + ink.r - 1, 1 - ink.t - ink.b, ink.r - ink.l + (2 * air) / S.aspect, ink.b - ink.t + 2 * air];
      const k = st.room ? damp(to[2] > st.room[2] + 1e-3 || to[3] > st.room[3] + 1e-3 ? 12 : 4, dt) : 1;   // sooner when the words grow
      u.uRoomOn.value = st.room ? lerp(u.uRoomOn.value, 1, damp(4, dt)) : 1;
      st.room = (st.room || to).map((v, i) => lerp(v, to[i], k));
      u.uRoom.value.fromArray(st.room);
    } else u.uRoomOn.value = lerp(u.uRoomOn.value, 0, damp(4, dt));
    u.uAspect.value = S.aspect;
    // The pointer warms the lines under it.
    let hover = 0;
    if (S.ptr.on) {
      S.wall.updateWorldMatrix(true, false);
      ma.copy(S.wall.matrixWorld).premultiply(S.worldInv).invert();
      va.copy(S.ray.origin).applyMatrix4(ma);
      vb.copy(S.ray.direction).transformDirection(ma);
      if (Math.abs(vb.z) > 1e-4) {
        const t = -va.z / vb.z;
        if (t > 0) { u.uPtr.value.set((va.x + vb.x * t) / 9 + 0.5, (va.y + vb.y * t) / 19.8 + 0.5); hover = 1; }
      }
    }
    u.uHover.value = lerp(u.uHover.value, hover, damp(8, dt));
    agentFrame(S, st, el, dt, S.wall);                       // in Spatial, a figure of its own in front of the wall (agent3d)
  },
  drag(S, dx, dy) { S.state.boost = clamp(S.state.boost + dy * 3.2, -1.6, 2.4); },
  /** Show everything (0), only API calls (1) or only MCP calls (2); the wall lurches as it re-sorts. */
  filter(S, kind) {
    S.state.filter = kind;
    S.wall.material.uniforms.uFilter.value = kind;
    S.state.boost = 2.2;
  },
  exit(S) { if (S.wall) S.wall.visible = false; agentOff(S); },   // (agent3d)
};

// ---------------------------------------------------------------- 10 returned
// The card, and what came back to it: coins spiralling in out of the dark.
// Clearance: four spiral lanes a quarter-turn apart; along each lane the coins
// keep more than a coin's width between them, and they have shrunk to nothing
// by the time the lanes meet at the card.

const COINS = { lanes: 4, per: 9 };
const HERO_AT = [0, 1.0, 0];
const HERO_S = 2.1;

function coinMesh(S) {
  if (S.coins) return S.coins;
  const g = new THREE.CylinderGeometry(0.105, 0.105, 0.018, 32);
  g.rotateX(Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({
    color: 0xdde2ea, metalness: 1, roughness: 0.28, envMapIntensity: 1.6,
    emissive: new THREE.Color(0xaeb9cc), emissiveIntensity: 0.16,
  });
  S.coins = new THREE.InstancedMesh(g, m, COINS.lanes * COINS.per);
  S.coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  S.coins.frustumCulled = false;
  S.coins.castShadow = true;
  S.world.add(S.coins);
  return S.coins;
}

const wide = { at: [0, 0.75, 0], az: -9, el: 2, box: [4.1, 8.4], shift: [0, 0.12] };
const returned = {
  lens: { range: 2.6, near: 2.8, bloom: 0.66, streak: 0.6, fog: 0.022, haze: 1, par: 3 },
  caption: [0, -1.6, 0.6, 0.8],
  setup(S, p) {
    const st = S.state;
    st.coins = coinMesh(S);
    st.coins.visible = true;
    st.u = new Float32Array(COINS.lanes * COINS.per);
    for (let i = 0; i < st.u.length; i++) st.u[i] = -((i / COINS.lanes) | 0) / COINS.per - (i % COINS.lanes) * 0.03 - 0.05;
    st.flash = 0; st.flip = 0; st.flipV = 0; st.flipTo = st.flipMid = st.flipMidV = 0; st.hold = false;
    st.holdAt = p.holdAt ?? 6.4;
    st.still = !!p.still;
    S.heroOn();
    S.heroRig.position.fromArray(HERO_AT);
    S.heroRig.scale.setScalar(HERO_S);
    S.light({ from: [-3, 13, 7], at: HERO_AT, angle: 15, power: 300, haze: 1, rim: 1.4, rimFrom: [6, 3, -8], fill: 0.14 });
    S.shoot({ ...wide, az: 10, box: [4.0, 8.2] }, wide, 7, ease.out);
    if (st.still) { st.coins.visible = false; S.lens.focus = 7; S.lens.exposure = 0.5; S.lens.haze = 0.5; }
    if (p.bare) S.heroOn(false);                                // a page of words: the room and its light, nothing else
  },
  update(S, dt, el) {
    const st = S.state;
    const flowing = !st.still && el < st.holdAt - 1.2;
    // Once the count is in, come in close on the wordmark and stay there.
    if (!st.still && !st.hold && el >= st.holdAt) {
      st.hold = true;
      const wx = HERO_AT[0] + CARD.wordmark[0] * HERO_S, wy = HERO_AT[1] + CARD.wordmark[1] * HERO_S;
      S.shoot(wide, { at: [wx + 0.35, wy - 0.16, 0], az: -4, el: 3, box: [1.75, 1.5], shift: [0, 0] }, 2.6, ease.inOut);
      S.lens.range = 1.2; S.lens.near = 1.4;
    }
    const settle = st.hold ? ease.inOut(span(el, st.holdAt, 1.6)) : 0;
    const g = S.grabStep(dt);
    turnStep(st, dt);                                          // (a tap: one smooth turn round, no swing back)
    const sway = 1 - settle;
    qa.setFromEuler(eu.set(
      (-0.1 + Math.sin(S.time * 0.3) * 0.02) * sway + g.rx + g.hx,
      (0.3 + Math.sin(S.time * 0.22) * 0.04) * sway + g.ry + g.hy + st.flip,   // (at rest: barely a drift, no rocking)
      0.03 * sway));
    S.heroRig.quaternion.copy(qa);
    S.heroRig.position.y = HERO_AT[1] + Math.sin(S.time * 0.8) * 0.04 * sway;

    const C = st.coins;
    const n = st.u.length;
    for (let i = 0; i < n; i++) {
      let u = st.u[i];
      if (u < 1.5) {
        u += dt * (flowing ? 0.21 : 0.75);                          // once the count is in, the last ones hurry home
        if (u >= 1) { st.flash = 1; u = flowing ? u - 1 : 2; }      // absorbed; 2 = spent
        st.u[i] = u;
      }
      const lane = i % COINS.lanes;
      const on = u >= 0 && u < 1;
      const k = clamp(u);
      const r = 0.08 + 4.4 * Math.pow(1 - k, 1.15);
      const a = lane * (TAU / COINS.lanes) + 5.4 * k + 0.4;
      va.set(HERO_AT[0] + Math.cos(a) * r, HERO_AT[1] + Math.sin(a) * r * 0.82, 0.12 + 3.4 * Math.pow(1 - k, 1.4));
      qa.setFromAxisAngle(AY, S.time * 3.1 + i * 1.7);
      const s = on ? smooth(0, 0.1, k) * (1 - smooth(0.86, 1, k)) : 0;
      vb.setScalar(Math.max(s, 0.0001));
      ma.compose(va, qa, vb);
      C.setMatrixAt(i, ma);
    }
    C.instanceMatrix.needsUpdate = true;
    st.flash *= Math.exp(-5 * dt);
    S.spark.position.set(HERO_AT[0], HERO_AT[1], 0.7);
    S.spark.intensity = st.still || st.hold ? 0 : st.flash * 5 + (flowing ? 0.6 : 0);
    if (st.hold) S.key.intensity = lerp(S.key.intensity, 150, damp(2, dt));
  },
  down(S) { S.grab.on = !!S.pickHero(); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },
  tap(S) {
    if (!S.pickHero()) return false;
    turnOnce(S.state);                                             // once round
    S.state.face = ((S.state.face || 0) + 1) % 3;
    S.emit('focus', { face: S.state.face });
    return true;
  },
  /** A beat changes the words; the card stays where it is (calm: only a hand turns it). */
  cue() {},
  exit(S) { if (S.coins) S.coins.visible = false; if (S.spark) S.spark.intensity = 0; },
};

export const SHOTS = { pack, stream, calendar, tower, months, ribbon, dial, globe, agents, type, twins, returned, podium, sealed, cases, rails, finale, wreath };
