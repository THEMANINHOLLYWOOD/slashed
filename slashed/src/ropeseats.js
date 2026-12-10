// Wrapped — who sits in which gondola, and where the cabins hang. Pure numbers (no scene), so it can be checked on
// its own (gondola.js uses it).
//
// The ropeway carries a short line of cabins, nose to tail along the rope, all going where the ride goes. Cabin k
// hangs ORDER[k] cabin-lengths from the middle one (0, ahead, behind, two ahead, …). Four sit in each, two on each
// bench. Whoever takes the gondola sits with the people they came with if there is room, else in the first free cabin.

export const SEATS = 4;                 // in each cabin
export const MAX = 6;                   // cabins at most (twenty people and room to move)
export const LEAST = 3;                 // cabins always on the rope, full or not
export const SPACE = 1.75;              // from one cabin's grip to the next, along the rope
export const ORDER = [0, 1, -1, 2, -2, 3];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** How many cabins hang on the rope for these slots taken (anyone's, yours too). */
export function cabins(slots) {
  let hi = LEAST - 1;
  for (const s of slots) if (s >= 0) hi = Math.max(hi, s);
  return clamp(hi + 1, LEAST, MAX);
}

/** Who sits where: { slot → [ids in seat order] }, for riders [{ id, gd }] (gd: their cabin, −1 not riding). A cabin
 *  holds SEATS; anyone over that stands (they are still shown, standing in the middle). */
export function seating(riders) {
  const by = new Map();
  for (const r of riders) {
    if (!r || !(r.gd >= 0) || r.gd >= MAX) continue;
    if (!by.has(r.gd)) by.set(r.gd, []);
    by.get(r.gd).push(r.id);
  }
  for (const L of by.values()) L.sort();
  return by;
}

/** The cabin to get into: one of `mates`' with a seat free (the fullest first, so friends sit together), else the
 *  first with a seat free, else the emptiest. `riders`: everyone else riding, [{ id, gd, mate }]. */
export function pickSlot(riders) {
  const count = new Array(MAX).fill(0), mate = new Array(MAX).fill(0);
  for (const r of riders) if (r && r.gd >= 0 && r.gd < MAX) { count[r.gd]++; if (r.mate !== false) mate[r.gd]++; }
  let best = -1;
  for (let k = 0; k < MAX; k++) if (mate[k] > 0 && count[k] < SEATS && (best < 0 || mate[k] > mate[best])) best = k;
  if (best >= 0) return best;
  for (let k = 0; k < MAX; k++) if (count[k] < SEATS) return k;
  let lo = 0;
  for (let k = 1; k < MAX; k++) if (count[k] < count[lo]) lo = k;
  return lo;
}

/** The middle of the line of cabins, in stops, for the ride at `pos`: kept far enough in from the two ends of the rope
 *  for the cabins ahead of it and behind it to fit (`len`: the span's length there). */
export function convoy(pos, n, count, len) {
  if (n < 2) return 0;
  let ahead = 0, behind = 0;
  for (let k = 0; k < count; k++) { ahead = Math.max(ahead, ORDER[k]); behind = Math.min(behind, ORDER[k]); }
  const per = SPACE / Math.max(1, len);
  const lo = -behind * per, hi = n - 1 - ahead * per;
  return lo > hi ? (n - 1) / 2 : clamp(pos, lo, hi);
}

/** Where cabin k hangs, in stops, with the line's middle at `mid`. */
export function cabinAt(mid, k, len) { return mid + (ORDER[k] * SPACE) / Math.max(1, len); }

/** A seat in a cabin (its own terms: x along the rope, z across), which way its sitter faces (a figure faces +x at
 *  yaw 0, so the two benches face each other), and which way its head is turned: out of the window beside it. */
export function seat(j) {
  const side = j % 2 ? 1 : -1, row = j % 4 < 2 ? -1 : 1;
  return { x: side * 0.36, z: row * 0.17, yaw: side > 0 ? Math.PI : 0, look: side * row * 0.85, side, row, stand: j >= SEATS };
}

/** Inside: how far you can walk (the floor between the benches' knees, up to the doors). */
export const ROOM = { x: 0.18, z: 0.22 };
export function inRoom(x, z) { return [clamp(x, -ROOM.x, ROOM.x), clamp(z, -ROOM.z, ROOM.z)]; }

/** Smootherstep: leaves at rest and arrives at rest, with no jolt in its speed either. */
export const soft = (t) => { const u = clamp(t, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };

/** The cinematic angles between stops, and how long each holds before the next one takes over (eased). */
export const ANGLES = ['shoulder', 'side', 'under', 'orbit'];
export const HOLD = 9, BLEND = 3.2;
/** Which two angles the lens is between at time t, and how far it is from the first to the second. */
export function angleAt(t) {
  const per = HOLD + BLEND, k = Math.floor(Math.max(0, t) / per), u = Math.max(0, t) - k * per;
  return { a: ANGLES[k % ANGLES.length], b: ANGLES[(k + 1) % ANGLES.length], w: u < HOLD ? 0 : soft((u - HOLD) / BLEND) };
}

/**
 * Down from the gondola under a parachute: where the jumper is `u` (0 … 1) of the way from `p0` (where the canopy
 * has opened: [x, y, z]) to `to` (where it lands), spiralling in. It circles the landing spot, closing on it and
 * coming down all the while, `sweep` radians round in all, and arrives at rest: level, on the spot, and slowing.
 * Pure numbers, so it can be checked on its own. Writes `out` ([x, y, z]) and returns it.
 */
export function chuteAt(u, p0, to, sweep, out = [0, 0, 0]) {
  const k = clamp(u, 0, 1), dx = p0[0] - to[0], dz = p0[2] - to[2];
  const r0 = Math.hypot(dx, dz), a0 = Math.atan2(dz, dx);
  const r = r0 * Math.pow(1 - k, 1.25), a = a0 + sweep * (1 - (1 - k) * (1 - k));
  out[0] = to[0] + Math.cos(a) * r;
  out[1] = to[1] + (p0[1] - to[1]) * Math.pow(1 - k, 1.15);
  out[2] = to[2] + Math.sin(a) * r;
  return out;
}
