// Step a party by hand. For a browser that is not on screen (it runs at about a frame a second): open
// /?debug=1&view=party, then
//
//   const k = await import('/dev/party-step.js'); await k.install();   // waits for the stage, mutes, presses Start
//   __pstep(2, true)                      // run the stage and the party 2 s (false: the stage alone, the party held)
//   __show([0.6, 1, 0.3], 1, 'stack')     // answer on the row with these heights and this winner, in a round's move
//   __reveal()                            // run the party until the current round's answer is in
//
// `__pstep` returns the shot, the party's phase and round, and how many coins and lights partysky has up.

export async function install(w = window, start = true) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!w.__muted) {
    const d = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination');
    Object.defineProperty(BaseAudioContext.prototype, 'destination', {
      get() { if (!this.__z) { const g = d.get.call(this); this.__z = this.createGain(); this.__z.gain.value = 0; this.__z.connect(g); } return this.__z; },
    });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
    w.__muted = 1;
  }
  for (let k = 0; k < 60 && !(w.slashed && w.slashed.stage); k++) await wait(1000);
  await wait(1500);
  if (start) {
    const b = [...document.querySelectorAll('button')].find((n) => n.textContent.trim() === 'Start');
    if (b) b.click();
    await wait(1200);
  }
  const S = w.slashed, st = S.stage, SP = Object.getPrototypeOf(st), PP = Object.getPrototypeOf(S.party);
  st.update = () => {};
  S.party.tick = () => {};
  w.__pstep = (sec, party = false) => {
    for (let i = 0, n = Math.max(1, Math.round(sec * 60)); i < n; i++) { SP.update.call(st, 1 / 60); if (party) PP.tick.call(S.party, 1 / 60); }
    st.draw();
    const P = st.partySky;
    return { shot: st.shotName, phase: S.party.phase, round: S.party.i, coins: P ? P.nc : 0, lights: P ? P.ng : 0 };
  };
  w.__show = (h, win, mode) => st.shot.show(st, h, win, mode);
  w.__reveal = () => { for (let k = 0; k < 120 && !S.party.revealed; k++) w.__pstep(0.5, true); return w.__pstep(0.05, true); };
  w.__thaw = () => { delete st.update; delete S.party.tick; };
  return w;
}
