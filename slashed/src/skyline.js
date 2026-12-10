// Wrapped — the way in from the sky: the numbers the ride and the stage share.
//
// Coming in from the sky (journey.js `open` with `from: 'sky'`) the train is not on the line. It is out in the air on
// a track it lays for itself: it climbs out from beside the way in, runs level and slow where the rider comes down
// to it, takes the rider aboard, swings round and comes down onto the line at its start, and rolls in to the first
// stop. The track is rails.js's to build (`skyPath`, `skyTrack`); the ride (journey.js, which never imports the 3D
// code) only has to know where along it the train is at each moment, and for how long. Both read it from here.

export const GAP = 26, LEAD = 13;         // (rails.js has the same two: a stop to the next, and the level before the first)

const smoother = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * t * (t * (t * 6 - 15) + 10); };

// The track, measured back from the line's start along it: `home` straight on the line's own heading; the turn back
// (`R` its radius, coming on and going off over `ease`; it turns half a circle and `splay` more); `level`, straight
// and flat, `top` over the line, where the rider is met; and before that `out` of climb at `grade`.
// The run: the train is on the climb at `v0` as the ride opens, down to `crawl` by `slow` seconds; the rider lets go
// of the wing at `letGo` and is on the footplate by `pull`, when the train pulls away; it is standing at the first
// stop at `dur`. (`engine`, `door`: the engine is this far ahead of the train's middle, and `door` short of the turn
// as the rider lets go.)
export const SKYLINE = {
  home: 3, R: 3.4, ease: 2.6, splay: -0.12, level: 3.4, out: 12, top: 3.2, grade: 0.3,
  v0: 2.9, crawl: 0.4, slow: 4.4, letGo: 6.65, pull: 7.25, dur: 16,
  engine: 1.05, door: 1.1,
};
const S = SKYLINE;
S.round = (Math.PI + S.splay) * S.R + S.ease;               // the turn back, end to end
S.meet = S.home + S.round;                                  // where the level begins, back from the line's start
S.len = S.meet + S.level + S.out;                           // all of it
S.at = -LEAD - S.meet - S.door - S.engine;                  // where the train's middle is as the rider lets go

// Where the train is at each moment: its speed is drawn (down off the climb to a crawl, the crawl, then away, up to a
// pace that carries it exactly to the stop, and down to nothing there, every change of it eased at both ends), and
// summed once into a table.
const DT = 1 / 120, N = Math.ceil(S.dur / DT) + 1, RUN = new Float64Array(N + 1);
{
  const up = (p) => smoother(p / 0.3), down = (p) => smoother((p - 0.5) / 0.5);
  const speed = (t, V) => {
    if (t < S.slow) return S.crawl + (S.v0 - S.crawl) * (1 - smoother(t / S.slow));
    if (t < S.pull) return S.crawl;
    const p = (t - S.pull) / (S.dur - S.pull);
    return (S.crawl + (V - S.crawl) * up(p)) * (1 - down(p));
  };
  const sum = (a, b, V) => { let d = 0; for (let t = a; t < b - 1e-9; t += DT) d += speed(t + DT / 2, V) * DT; return d; };
  // (The pace it pulls away to: its distance is a straight line in it, so two sums give it.)
  const before = sum(0, S.letGo, 0), go = S.at + sum(S.letGo, S.pull, 0), d0 = sum(S.pull, S.dur, 0), d1 = sum(S.pull, S.dur, 1);
  const V = (-go - d0) / (d1 - d0);
  RUN[0] = S.at - before;
  for (let k = 0; k < N; k++) RUN[k + 1] = RUN[k] + speed((k + 0.5) * DT, V) * DT;
  S.pace = V;
}

/** Where the train's middle is along the line (rails.js's units, the first stop at 0) `t` seconds into the arrival. */
export function skyRun(t) {
  const f = Math.min(N - 1e-6, Math.max(0, t / DT)), k = Math.floor(f);
  return t >= S.dur ? 0 : RUN[k] + (RUN[k + 1] - RUN[k]) * (f - k);
}
/** …and how long into the arrival it is there (the other way round: it only ever goes forward). */
export function skyWhen(x) {
  let a = 0, b = N;
  while (b - a > 1) { const m = (a + b) >> 1; if (RUN[m] <= x) a = m; else b = m; }
  const d = RUN[a + 1] - RUN[a];
  return (a + (d > 1e-9 ? Math.min(1, Math.max(0, (x - RUN[a]) / d)) : 0)) * DT;
}
