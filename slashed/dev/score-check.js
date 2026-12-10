// Numbers about the share loop's score (src/score.js), for when nobody can listen to it:
//   const { check } = await import('/dev/score-check.js?v=' + Date.now());
//   await check();                  // the score as the app renders it: played on the files
//   await check({ made: false });   // the synthesiser's (what `?sfx=0` renders)
// Levels are dB relative to full scale; the loop point is compared with an ordinary step between samples.
// Nothing here makes a sound: it renders offline.
export async function check({ made = true } = {}) {
  const { renderScore } = await import('/src/score.js');
  const t0 = performance.now();
  const buf = await renderScore({ made });
  const ms = Math.round(performance.now() - t0);
  window.scoreBuf = buf;
  const L = buf.getChannelData(0), R = buf.getChannelData(1), sr = buf.sampleRate, N = buf.length;
  const db = (x) => +(20 * Math.log10(Math.max(1e-9, x))).toFixed(1);
  const win = (a, b) => {
    let s = 0, n = 0, pk = 0;
    for (let i = Math.round(a * sr); i < Math.min(N, Math.round(b * sr)); i++) { const m = (L[i] + R[i]) / 2; s += m * m; n++; pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); }
    return [db(Math.sqrt(s / n)), db(pk)];
  };
  // how much of the energy sits in each band (a one-pole split is rough but enough to see the balance)
  const band = (lo, hi) => {
    let a = 0, b = 0, s = 0;
    const ka = 1 - Math.exp(-2 * Math.PI * hi / sr), kb = 1 - Math.exp(-2 * Math.PI * lo / sr);
    for (let i = 0; i < N; i++) { const m = (L[i] + R[i]) / 2; a += ka * (m - a); b += kb * (m - b); const v = a - b; s += v * v; }
    return db(Math.sqrt(s / N));
  };
  const beats = [];
  for (let b = 0; b < 16; b++) beats.push(win(b * 0.625, (b + 1) * 0.625)[0]);
  let step = 0, worst = 0;
  for (let i = 1; i < N; i++) { const d = Math.abs(L[i] - L[i - 1]); step += d; if (d > worst) worst = d; }
  let side = 0, mid = 0;
  for (let i = 0; i < N; i++) { const m = (L[i] + R[i]) / 2, s = (L[i] - R[i]) / 2; mid += m * m; side += s * s; }
  return {
    renderMs: ms, seconds: N / sr, sampleRate: sr,
    whole: win(0, 10), beats,
    gapBeforeHit: win(7.44, 7.5), hit: win(7.5, 7.8), afterHit: win(8.5, 10),
    bands: { 'under 80': band(20, 80), '80-300': band(80, 300), '300-2k': band(300, 2000), '2k-8k': band(2000, 8000), 'over 8k': band(8000, 20000) },
    width: +(Math.sqrt(side / mid)).toFixed(2),
    loopPoint: { jump: +Math.max(Math.abs(L[0] - L[N - 1]), Math.abs(R[0] - R[N - 1])).toFixed(5), ordinaryStep: +(step / N).toFixed(5), largestStep: +worst.toFixed(4) },
  };
}
