// Dresses the party's row by hand, to see every hat, paint and sticker on real cards (src/wear.js, wearlist.js) and to
// play a newcomer's arrival again. In a browser on /?debug=1&view=party, once the row of cards stands in the lobby
// (add a bot or two first: a look shows best beside another, and an arrival needs a neighbour to hop):
//
//   const k = await import('/dev/wear-check.js')
//   k.look({ h: 'crown', p: 'king', s: 'star' })    // this look on every seat (a piece left out is taken off)
//   k.look('halo')                                   // one piece by its id, the rest of each look as it is
//   k.look({ h: 'cap' }, 2)                          // …on the card in place 2 only (places count from 0, left to right)
//   k.cycle()                                        // every hat, then every paint, then every sticker: 2.5 s each
//   k.cycle('h', 1.5)                                // only the hats ('h', 'p', 's', or any of them together), 1.5 s each
//   k.stop()                                         // end a cycle where it is
//   k.arrive()                                       // the last card leaves the row and drops in again: the arrival
//   k.arrive(1)                                      // …the card in place 1, so the cards on both sides of it hop
//   k.state()                                        // who wears what, what is still loading, which files could not be had
//   k.free()                                         // give the row back to the party: everyone wears their own look again
//
// In a cycle each card is one further along the list than the card to its left, so a full row shows six at once and
// every card wears every piece in its turn. A piece whose file is missing is simply not worn; `state()` names the file.
//
// While this holds the row, the party's own word on who wears what is set aside (or it would put the dealt looks
// straight back); its players, their inks and everything else are the party's as always. `free()` ends that.
//
// To try files that are not in assets/wear/ yet, open the page with &wearbase=/some/folder/ after ?debug=1 (a folder
// of this site, holding files named as wearlist.js names them): every hat and picture is then looked for there.
// Under reduced motion nothing is shown going on or arriving: the looks are simply on.

import { WEAR, SLOTS, cleanWear } from '/src/wearlist.js';
import { wearState } from '/src/wear.js';

const LIST = Object.fromEntries(SLOTS.map(({ k, slot }) => [k, WEAR[slot].map((it) => it.id)]));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

let held = null;          // while this holds the row: the look it has given each player, by id
let turn = 0;             // counts cycles and arrivals, so one that is overtaken stops

/** The stage and the party, if the row of cards is up and can be told things. */
function row() {
  const app = window.slashed || {}, S = app.stage, P = app.party;
  if (!S || !P || typeof P.seats !== 'function') throw new Error('No party here: open /?debug=1&view=party first.');
  if (S.shotName !== 'podium' || S.pending || !S.shot.dress) throw new Error('The row of cards is not on the stage just now.');
  return { S, P };
}

/** From here on the party's seats wear what this file says (the party still says who sits where, and in what ink). */
function hold(P) {
  if (held) return held;
  held = new Map();
  const own = Object.getPrototypeOf(P).seats;
  P.seats = function () { return own.call(this).map((s) => ({ ...s, wear: held.get(String(s.id)) || s.wear })); };
  return held;
}

/** `w` as a look: a whole one as it is given, or one piece by its id laid over `was`. */
function lookOf(w, was) {
  if (typeof w !== 'string') return cleanWear(w);
  const k = Object.keys(LIST).find((key) => LIST[key].includes(w));
  if (!k) throw new Error(`Nothing on the list is called "${w}". Hats: ${LIST.h.join(', ')}. Paints: ${LIST.p.join(', ')}. Stickers: ${LIST.s.join(', ')}.`);
  return { ...cleanWear(was), [k]: w };
}

/** Put look `w` on every seat, or on the card in place `only`. Gives back what the row now wears. */
export function look(w, only = -1) {
  const { P } = row(), looks = hold(P);
  P.seats().forEach((s, i) => { if (only < 0 || i === only) looks.set(String(s.id), lookOf(w, s.wear)); });
  P.dress();
  return state();
}

/** Every piece of the slots in `which` in turn, `each` seconds apiece. Resolves when it has been through them all. */
export async function cycle(which = 'hps', each = 2.5) {
  const { P } = row(), looks = hold(P), mine = ++turn;
  for (const k of ['h', 'p', 's']) {
    if (!String(which).includes(k)) continue;
    for (let j = 0; j < LIST[k].length; j++) {
      if (mine !== turn || !held) return 'stopped';
      P.seats().forEach((s, i) => looks.set(String(s.id), { ...cleanWear(s.wear), [k]: LIST[k][(i + j) % LIST[k].length] }));
      P.dress();
      await wait(each * 1000);
    }
  }
  return mine === turn ? state() : 'stopped';
}

/** End a cycle where it is: the row keeps what it has on. */
export function stop() { turn++; }

/** The card in place `i` (the last, if none is named) leaves the row and drops in again, with the whole arrival. */
export async function arrive(i) {
  const { S, P } = row(), seats = P.seats(), n = seats.length, mine = ++turn;
  if (n < 2) return 'An arrival needs a row to arrive in: add a bot first.';
  if (!S.shot.seat) return 'This row cannot change in place.';
  i = i == null ? n - 1 : Math.max(0, Math.min(n - 1, i | 0));
  S.shot.seat(S, n - 1, seats.filter((_, j) => j !== i));
  await wait(1200);                                                  // (the row closes up over where it stood)
  // Unless the party has already put the row right itself, or the stage has moved on.
  if (mine === turn && S.shotName === 'podium' && !S.pending && S.state.n === n - 1) S.shot.seat(S, n, P.seats());
  await wait(2600);
  return state();
}

/** Who wears what, piece by piece (`on`, `loading`, `missing`…), and the files that could not be had. */
export function state() {
  const { S } = row(), w = wearState(S);
  if (!w) return 'Nobody in this row wears anything yet.';
  if (console.table) console.table(w.seats);
  return { missing: w.missing, held: !!held, lights: w.lights };
}

/** Give the row back to the party: everyone wears their own look again. */
export function free() {
  turn++;
  held = null;
  const app = window.slashed || {}, P = app.party;
  if (!P) return;
  delete P.seats;
  if (typeof P.dress === 'function') P.dress();
}
