// What a card can wear in the party lobby: a hat on its top edge, paint sprayed across its face, and a sticker.
// This file is the list, and the rules for a choice (what may be kept, sent and shown). It draws nothing and imports
// nothing: drawing is wear.js (on the stage, from shots.js `podium`), choosing is the Party section of the menu
// (together.js `section`, wearmenu.js).
//
// A CHOICE is { h, p, s }: a hat, a paint and a sticker, each by id, '' for none. It is kept on the device
// (`slashed.wear`) and goes to the party beside your name and your ink. Until someone chooses, their card wears a
// look dealt from their seed, so no two cards in a lobby start out alike.
//
// A SEAT is what the stage is told for each card in the row, left to right:
//   { id, wear: { h, p, s }, ink: [r, g, b] }        (id: the player's, so a look follows its player when the row closes up)
// The party hands the row its seats as `S.go('podium', { …, seats })` and, when anyone's look or ink changes while the
// row stands, `S.shot.dress(S, seats)`.
//
// THE FILES, in assets/wear/ (made by the scripts in tools/wear/, which say how to run them):
//
//   hat-<id>.glb      One hat. A unit is the card's height (the card is 1.5858 wide, 1 tall, 0.0142 thick). The
//                     origin is the middle of the card's top edge; +Y is up, +Z is the card's front, the top edge runs
//                     along X. Everything lies within |x| <= 0.62, |z| <= 0.40, -0.05 <= y <= 0.62, so a card turning
//                     on its upright never swings its hat into its neighbour. Plain glTF 2.0 binary, pictures inside,
//                     no compression extensions. A material whose name begins `ink` is authored near-white and takes
//                     the wearer's colour on the page; one whose name begins `glow` gives off light in that colour.
//   thumb/hat-<id>.webp   The hat alone, 256 x 256, see-through behind it, for the menu.
//
//   paint-<id>.png, stick-<id>.png        1024 x 646, the card's whole front face as you look at it.
//                     Four shares a pixel, not a colour: R = how much of the wearer's ink, G = how much white,
//                     B = how much chrome (mirror metal); what is left of R + G + B is black. A = how much of the card
//                     is covered there (0: bare metal).
//   paint-<id>-n.png, stick-<id>-n.png    The same picture's relief as a tangent-space normal map (green up; flat is
//                     128, 128, 255): the paint's thickness, a drip's roundness, a sticker's raised cut edge.
//
// On the face (card units from its centre, +x right, +y up): the card's own mark is at (-0.55, 0.36), the chip at
// (-0.48, 0.06), VISA at about (0.55, -0.33). Paint may cross them; a sticker keeps to the upper right, clear of all three.

export const WEAR_V = 2;                 // bump when a file in assets/wear/ changes, so nobody keeps yesterday's
export const WEAR_DIR = 'assets/wear/';
export const WEAR_KEY = 'slashed.wear';

/** The three places a card wears something, in the order the menu shows them. `k` is the key in a choice. */
export const SLOTS = [
  { k: 'h', slot: 'hat', label: 'Hat', none: 'No hat' },
  { k: 'p', slot: 'paint', label: 'Paint', none: 'No paint' },
  { k: 's', slot: 'stick', label: 'Sticker', none: 'No sticker' },
];

export const WEAR = {
  hat: [
    { id: 'beanie', label: 'Beanie' },
    { id: 'cap', label: 'Cap' },
    { id: 'santa', label: 'Santa hat' },
    { id: 'crown', label: 'Crown' },
    { id: 'party', label: 'Party hat' },
    { id: 'halo', label: 'Halo' },
  ],
  paint: [
    { id: 'tag', label: 'Tag' },
    { id: 'drip', label: 'Drips' },
    { id: 'slash', label: 'Streak' },
    { id: 'king', label: 'King' },
    { id: 'burst', label: 'Burst' },
  ],
  stick: [
    { id: 'star', label: 'Star' },
    { id: 'smile', label: 'Smiley' },
    { id: 'bolt', label: 'Bolt' },
    { id: 'flame', label: 'Flame' },
    { id: 'heart', label: 'Heart' },
  ],
};

const has = (slot, id) => typeof id === 'string' && WEAR[slot].some((it) => it.id === id);
const v = (u) => `${u}?v=${WEAR_V}`;

/** A hat's file: the v2 one (made to sit on a corner, with its give per vertex: see hatfit.js), or the first one. */
export const hatUrl = (id, first = false) => v(`${WEAR_DIR}${first ? '' : 'v2/'}hat-${id}.glb`);
export const thumbUrl = (id) => v(`${WEAR_DIR}v2/thumb/hat-${id}.webp`);
/** A paint or a sticker's two pictures. `slot`: 'paint' or 'stick'. */
export const decalUrl = (slot, id) => ({ map: v(`${WEAR_DIR}${slot}-${id}.png`), normal: v(`${WEAR_DIR}${slot}-${id}-n.png`) });


/** A choice as it may be kept, sent or drawn: only ids on the list, anything else none. Never throws. */
export function cleanWear(o) {
  o = o && typeof o === 'object' ? o : {};
  return { h: has('hat', o.h) ? o.h : '', p: has('paint', o.p) ? o.p : '', s: has('stick', o.s) ? o.s : '' };
}

export const sameWear = (a, b) => !!a && !!b && a.h === b.h && a.p === b.p && a.s === b.s;

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/**
 * The look a card starts out with, dealt from a seed (a person's, or a bot's id): always paint, a hat for a little
 * over half, a sticker for a third. The same seed always gets the same look.
 */
export function dealWear(seed) {
  const a = hash(`hat:${seed}`), b = hash(`paint:${seed}`), c = hash(`stick:${seed}`);
  return {
    h: a % 100 < 58 ? WEAR.hat[(a >>> 8) % WEAR.hat.length].id : '',
    p: WEAR.paint[(b >>> 8) % WEAR.paint.length].id,
    s: c % 100 < 34 ? WEAR.stick[(c >>> 8) % WEAR.stick.length].id : '',
  };
}

/** This device's choice; before there is one, the look dealt from `seed`. */
export function myWear(seed = '') {
  try {
    const raw = localStorage.getItem(WEAR_KEY);
    if (raw) return cleanWear(JSON.parse(raw));
  } catch (_) { /* private mode, or not JSON */ }
  return dealWear(seed || 'nobody');
}

/** Keep a choice on this device; gives back what was kept. */
export function keepWear(w) {
  const c = cleanWear(w);
  try { localStorage.setItem(WEAR_KEY, JSON.stringify(c)); } catch (_) { /* private mode */ }
  return c;
}
