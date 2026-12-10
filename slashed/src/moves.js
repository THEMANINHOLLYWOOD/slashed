// Slashed — the ball moves on a figure: shoot, dribble, steal, kick, putt, bowl, and the stance held while you aim.
//
// They were keyframed in Blender and sampled into moves-data.js (tools/moves.py). Here they play on a figure's pose
// (cast.js joints), over whatever it is already doing: a stance (`hold`) is a loop that fades in and out; a move
// (`play`) runs once, eased in and out, over the stance. A move's `at` is the moment the ball goes. A move names only
// the joints it moves, so a dribble leaves the legs to the walk (and adds its lean to the run's).

import { MOVES, FPS } from './moves-data.js';
import { BY, LEAN, ROLL, TWIST, SQ, HY, HZ, HIP, SPREAD, KNEE, ANK, SW, OUT, ELB, WIND, FWD } from './cast.js';

const AT = { BY, LEAN, ROLL, TWIST, SQ, HY, HZ, WIND, FWD };
for (const [k, j] of Object.entries({ HIP, SPREAD, KNEE, ANK, SW, OUT, ELB })) { AT[`${k}.R`] = j; AT[`${k}.L`] = j + 1; }
// Each move, ready to play: its joints as indices, its samples as one array each.
const CLIP = {};
for (const [name, M] of Object.entries(MOVES)) {
  const add = new Set(M.add || []);
  CLIP[name] = { name, len: M.len, n: M.n, loop: !!M.loop, at: M.at ?? -1, ch: Object.entries(M.ch).map(([k, v]) => ({ j: AT[k], v: Float32Array.from(v), add: add.has(k) })) };
}
export const MOVE_NAMES = Object.keys(CLIP);
export const moveLen = (name) => (CLIP[name] ? CLIP[name].len : 0);
export const moveAt = (name) => (CLIP[name] ? CLIP[name].at : -1);

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function sample(C, t, P, w) {
  const f = (C.loop ? ((t % C.len) + C.len) % C.len : Math.min(Math.max(t, 0), C.len)) * FPS;
  const k = Math.min(C.n - 1, Math.floor(f)), k2 = C.loop ? (k + 1) % C.n : Math.min(C.n - 1, k + 1), u = f - k;
  for (const c of C.ch) {
    const v = c.v[k] + (c.v[k2] - c.v[k]) * u;
    if (c.add) P[c.j] += v * w;
    else P[c.j] += (v - P[c.j]) * w;
  }
}

/** One figure's moves: the stance it holds, and the move it is making. */
export class Moves {
  constructor() { this.held = null; this.heldT = 0; this.heldK = 0; this.want = null; this.one = null; this.t = 0; this.done = null; }

  /** Hold a stance (a looped move) while it is wanted; null lets it go (it fades out). */
  hold(name) { this.want = CLIP[name] ? name : null; if (this.want && (!this.held || this.held.name !== this.want) && this.heldK < 0.05) { this.held = CLIP[this.want]; this.heldT = 0; } }

  /** Make a move, from `from` seconds into it (someone else's shot is heard as the ball leaves: from its `at`). */
  play(name, from = 0, done = null) {
    const C = CLIP[name];
    if (!C) return;
    this.one = C; this.t = from; this.done = done; this.fired = from >= C.at;
  }

  /** Is a move being made (and which)? */
  busy() { return this.one ? this.one.name : ''; }

  tick(dt) {
    if (this.want && this.held && this.held.name !== this.want) {
      this.heldK = Math.max(0, this.heldK - dt / 0.12);                         // out of the old stance, then into the new
      if (this.heldK === 0) { this.held = CLIP[this.want]; this.heldT = 0; }
    } else this.heldK = Math.max(0, Math.min(1, this.heldK + (this.want && this.held ? dt / 0.16 : -dt / 0.22)));
    if (this.held) this.heldT += dt;
    if (this.one) {
      this.t += dt;
      if (!this.fired && this.t >= this.one.at) { this.fired = true; const d = this.done; this.done = null; if (d) d(); }
      if (this.t >= this.one.len) { this.one = null; if (this.done) { const d = this.done; this.done = null; d(); } }
    }
  }

  /** Over the pose `P` (cast.js joints), as far as each is in. */
  apply(P) {
    if (this.held && this.heldK > 0.001) sample(this.held, this.heldT, P, smooth(this.heldK));
    if (this.one) {
      const C = this.one, t = this.t;
      // In fast (a move starts where the stance is, which is its own first key), out slowly.
      const w = smooth(Math.min(1, t / 0.05)) * smooth(Math.min(1, (C.len - t) / 0.22));
      sample(C, t, P, w);
    }
  }
}
