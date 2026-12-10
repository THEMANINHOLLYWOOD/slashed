// The gold, for what is drawn in script (3D materials, canvas pictures, share pictures). The page's own gold
// is the same set in styles.css (:root --gold, --gold-hi, --gold-deep, --glow); change both together, so every gold
// in the app matches. Polished yellow gold, bright and clean against the dark room: never brown, never bronze.
export const GOLD = '#f4c44c';      // the colour (--gold)
export const GOLD_HI = '#ffe7a0';   // its lit edge (--gold-hi)
export const GOLD_DEEP = '#cf9620'; // its shade, still gold (--gold-deep)
export const GLOW = '246, 198, 78'; // r, g, b, for light that spills (--glow)
export const GLOW_HI = '255, 231, 160';
export const GOLD_RGB = [246, 198, 78];
export const hex = (s) => parseInt(s.slice(1), 16);
// Linear-light gold for emissive and additive light in three.js (the colour of `GOLD` as light, not paint).
export const GOLD_LIGHT = [1, 0.56, 0.08];
