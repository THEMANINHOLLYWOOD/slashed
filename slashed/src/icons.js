// Slashed — icons, drawn here in the hand of the Slash mark itself: straight strokes with square-cut ends and sharp
// corners, no rounded caps, chamfers where a corner would have been round, and the whole set leaning a little forward
// the way the slash does. Every icon is one stroked path on a 256 grid, so the set reads as one line weight.
//
//   ic('train-simple')            an <svg> string, 1em square, in the text's colour
//   ic('x', { w: 'regular' })     a heavier line, for where it is drawn small
//   ic('play', { w: 'fill' })     filled
//   ic('play', { cls: 'x' })      with a class on the <svg>

/** A closed polygon of `n` sides round (cx, cy): wheels and heads, cut flat rather than round. */
const poly = (cx, cy, r, n = 6, rot = 0) => {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  }
  return d + 'Z';
};
/** A box with its corners cut at 45°. */
const chamfer = (x0, y0, x1, y1, c) => `M${x0 + c} ${y0}H${x1 - c}L${x1} ${y0 + c}V${y1 - c}L${x1 - c} ${y1}H${x0 + c}L${x0} ${y1 - c}V${y0 + c}Z`;

const P = {
  'caret-left': 'M160 44L76 128L160 212',
  'caret-right': 'M96 44L180 128L96 212',
  'caret-down': 'M44 92L128 176L212 92',
  'x': 'M60 60L196 196M196 60L60 196',
  'plus': 'M128 36V220M36 128H220',
  'arrow-up': 'M128 224V44M52 120L128 44L204 120',
  'arrow-right': 'M32 128H216M140 52L216 128L140 204',
  'arrow-counter-clockwise': 'M72 200L100 220H172L220 172V100L172 52H100L52 100M44 44V108H108',
  'export': 'M92 100H52V220H204V100H164M128 148V28M84 72L128 28L172 72',
  'download-simple': 'M36 152V220H220V152M128 28V164M80 116L128 164L176 116',
  'virtual-reality': 'M56 64H200L240 104V156L204 192H164L128 156L92 192H52L16 156V104Z',
  'users-three': `${poly(128, 92, 30, 4)}M72 212L92 156H164L184 212${poly(56, 84, 20, 4)}M20 172L34 132H74${poly(200, 84, 20, 4)}M182 132H222L236 172`,
  'train-simple': `${chamfer(48, 28, 208, 208, 28)}M48 124H208M92 208L68 240M164 208L188 240M78 162H100V178H78ZM156 162H178V178H156Z`,
  'paper-plane-tilt': 'M228 28L24 96L108 140L152 232ZM108 140L228 28',
  'film-strip': 'M28 48H228V208H28ZM28 88H228M28 168H228M74 48V88M118 48V88M162 48V88M206 48V88M74 168V208M118 168V208M162 168V208M206 168V208',
  'squares-four': 'M44 44H112V112H44ZM144 44H212V112H144ZM44 144H112V212H44ZM144 144H212V212H144Z',
  'airplane-tilt': 'M196 36L220 60L172 116L204 212L184 232L136 152L100 188V220L84 236L68 196L28 180L44 164H76L112 128L32 80L52 60L148 92Z',
  'person-simple-walk': `${poly(152, 44, 22, 4)}M100 92L60 132M100 92H148L172 132H216M128 92L84 176L64 236M108 140L152 176V236`,
  'balloon': 'M128 20L200 60V124L128 196L56 124V60ZM128 196L108 236H148Z',
  'hot-air-balloon': 'M128 20L204 68V120L156 184H100L52 120V68ZM128 20V184M100 184L104 208M156 184L152 208M100 208H156V240H100Z',
  'jeep': 'M32 104L48 44H208L224 104V176H32ZM14 104H242M40 176V214H76V176M180 176V214H216V176M56 132H80M176 132H200',
  'scooter': `M70 172H126L188 98L162 34H130${poly(44, 176, 26, 6, Math.PI / 6)}${poly(212, 176, 26, 6, Math.PI / 6)}`,
  'skateboard': `M22 120L40 102H216L234 120L216 138H40ZM70 138V156M186 138V156${poly(70, 178, 20, 6, Math.PI / 6)}${poly(186, 178, 20, 6, Math.PI / 6)}`,
  'cable-car': `M14 74L242 30M128 54V100${chamfer(40, 100, 216, 226, 26)}M40 164H216M98 100V164M158 100V164`,
  'play': 'M68 32V224L228 128Z',
  'camera': `${chamfer(20, 72, 236, 212, 22)}M80 72L100 40H156L176 72${poly(128, 142, 42, 6, Math.PI / 6)}M196 100H212`,
};
P['play:fill'] = P.play;
const FILLED = new Set(['play:fill']);

// The lean: the slash's own slant, from the middle so nothing walks off its square.
const LEAN = 'translate(128 128) skewX(-9) translate(-128 -128)';
const WEIGHT = { '': 14, regular: 18, fill: 14 };

/** One icon as an <svg> string. The path carries its own stroke and fill, so a stylesheet on the <svg> leaves it be. */
export function ic(name, { w = '', cls = '' } = {}) {
  const key = w === 'fill' && P[`${name}:fill`] ? `${name}:fill` : name, d = P[key];
  if (!d) return '';
  const sw = WEIGHT[w] || WEIGHT[''];
  const look = FILLED.has(key)
    ? 'fill:currentColor;stroke:currentColor;stroke-width:6;stroke-linejoin:miter'
    : `fill:none;stroke:currentColor;stroke-width:${sw};stroke-linecap:butt;stroke-linejoin:miter;stroke-miterlimit:10`;
  return `<svg viewBox="0 0 256 256" width="1em" height="1em"${cls ? ` class="${cls}"` : ''} aria-hidden="true" focusable="false"><path transform="${LEAN}" style="${look}" d="${d}"/></svg>`;
}
