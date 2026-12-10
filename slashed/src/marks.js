// Wrapped — marks: one small pictogram for each type and each chapter.
//
// They are what makes one card not the next: the mint cuts a card's mark into its metal where a bank card
// carries its contactless waves (mint.js, `spec.mark`), the party sets a player's type mark on a plate beside
// their name (party.js), and the pictures a shared link shows carry the mark of what was shared (dev/og.js).
//
// A mark is a list of strokes on a 12-unit square, as SVG path data: [d] is a line, [d, 1] is solid. Lines are
// drawn about one unit thick with round ends, so keep a unit of air inside the square and between strokes.
// Paths only (no <circle>, no <rect>): the same data is drawn by SVG on the page and by a 2D canvas in the mint.

const O = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const R = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** The six types (the names are data.js's TYPES). */
export const TYPE_MARK = {
  globetrotter: [[O(6, 6, 4.4)], ['M1.6 6h8.8M6 1.6c-2.1 2.5-2.1 6.3 0 8.8M6 1.6c2.1 2.5 2.1 6.3 0 8.8']],                 // a globe
  admachine: [[O(6, 6, 4.4)], [O(6, 6, 1.6), 1]],                                                                        // a target
  saas: [[R(1.7, 1.7, 3.5, 3.5, 0.9)], [R(6.8, 1.7, 3.5, 3.5, 0.9)], [R(1.7, 6.8, 3.5, 3.5, 0.9)], [R(6.8, 6.8, 3.5, 3.5, 0.9), 1]],   // a shelf of apps
  nightshift: [['M10 7.4A4.5 4.5 0 0 1 4.6 2 4.5 4.5 0 1 0 10 7.4z']],                                                    // a moon
  rocket: [['M3.9 8.1 9.6 2.4M5.5 2.4h4.1v4.1M2.2 9.8l.5-.5']],                                                           // up and to the right
  operator: [['M6 1.5 9.9 3.75v4.5L6 10.5 2.1 8.25v-4.5z'], [O(6, 6, 1.3), 1]],                                           // a nut: the machine runs
};

/** The chapters of the reel, by id (chapters.js). A chapter with no mark here keeps the waves. */
export const CHAPTER_MARK = {
  volume: [[R(1.5, 6.9, 2.3, 3.4, 0.5), 1], [R(4.85, 4.3, 2.3, 6, 0.5), 1], [R(8.2, 1.7, 2.3, 8.6, 0.5), 1]],             // bars, rising
  spike: [['M1.4 9.4h2.5L6 2l2.1 7.4h2.5']],                                                                              // one day above the rest
  issued: [[R(1.6, 4.3, 8.8, 5.9, 1.1)], ['M3.3 2.2h5.4']],                                                               // a card, and the edge of the next
  vendors: [['M1.7 10.2V6.7h2.87v3.5M4.57 6.7V3h2.86v7.2M7.43 5h2.87v5.2M1.2 10.2h9.6']],                                 // a podium
  mix: [[O(6, 6, 4.4)], ['M6 1.6V6l3.8 2.2']],                                                                            // a pie, cut
  clock: [[O(6, 6, 4.4)], ['M6 3.3V6l2 1.3']],                                                                            // a clock
  map: [['M6 10.7C3.6 8 2.5 6.4 2.5 4.9a3.5 3.5 0 0 1 7 0C9.5 6.4 8.4 8 6 10.7z'], [O(6, 4.9, 1.15), 1]],                 // a pin
  agents: [['M6 1 7.3 4.7 11 6 7.3 7.3 6 11 4.7 7.3 1 6 4.7 4.7z', 1]],                                                   // a spark
  hours: [['M3 1.7h6M3 10.3h6M3.6 1.7C3.6 4.3 6 4.9 6 6S3.6 7.7 3.6 10.3M8.4 1.7C8.4 4.3 6 4.9 6 6s2.4 1.7 2.4 4.3']],     // an hourglass
  standing: [['M2.6 6.2 6 2.8l3.4 3.4M2.6 9.6 6 6.2l3.4 3.4']],                                                           // stripes
  field: [['M1.2 9.9C3.7 9.9 3.9 2.5 6 2.5S8.3 9.9 10.8 9.9'], [O(9.8, 4.3, 1.2), 1]],                                    // the curve, and you, out past it
  twin: [[O(4.4, 6, 3.1)], [O(7.6, 6, 3.1)]],                                                                             // two alike
  thanks: [[R(1.5, 2.9, 9, 6.4, 1)], ['M2 3.6 6 6.9l4-3.3']],                                                             // a letter
  returned: [['M9.9 6.9a4 4 0 1 1-1.2-3.7M9.9 1.9v2.6H7.3']],                                                             // round and back
};

/** A mark as SVG, for a `viewBox="0 0 12 12"` whose paths are stroked; solid ones carry class "f". */
export const markSvg = (mark) => (mark || []).map(([d, solid]) => `<path${solid ? ' class="f"' : ''} d="${d}"/>`).join('');
