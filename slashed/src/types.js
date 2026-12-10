// 09 — Your type. The card says it.
//
// Given the type's collector card (`holo`: typecards.js, the same card its case holds on the overview), that is the
// card: it stands on end, the lens goes in close on its mosaic and back out, and each beat of the reel turns it over
// to its back, where the year is measured against the type, and round again. Without one (a still for the share
// poster), it is the Slash card with the type's name cut in where the wordmark was, as below.
//
// One card, turning to face the lens. Where the Slash wordmark is cut into the
// metal, this card has the business's type instead: "Globetrotter", "Night
// Shift". The lens goes in close on the word, holds, and comes back out.
//
// The word is cut into the card's own baked maps at run time: the wordmark is
// covered with clean metal copied from beside it, then the new word is sunk in
// the same way the bake sinks everything else on the card — darker and a touch
// rougher inside the cut, with the surface sloping at its edges.

import * as THREE from 'three';
import { CARD, lerp, damp, ease, span } from './kit.js';
import { TYPES } from './data.js';
import { FONT, turnOnce, turnStep } from './util.js';
import { typeCardMats } from './typecards.js';

const AT = [0, 1.2, 0];
const SCALE = 2.1;

// Where things are on the front of the card, in pixels of a 1024-wide map.
const MARK = { x: 36, y: 36, w: 254, h: 104 };          // the wordmark, with a margin
const CLEAN = { x: 300, y: 36, w: 110 };                // bare metal just to its right
const WORD = { x: 52, y: 38, w: 366, h: 100, size: 76 }; // room for the new word, clear of the flowing lines

const eu = new THREE.Euler();

/** Card materials with `word` cut into the front. Null until the card's maps have loaded. */
function engraved(S, word) {
  const cache = S.engravedMats || (S.engravedMats = {});
  if (cache[word]) return cache[word];
  const [face, edge] = S.cardMats;
  const nImg = face.normalMap && face.normalMap.image, oImg = face.roughnessMap && face.roughnessMap.image;
  if (!nImg || !nImg.width || !oImg || !oImg.width) return null;
  const k = nImg.width / 1024;                           // the maps may be re-baked at another size
  const copy = (img) => {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return g;
  };
  const ng = copy(nImg), og = copy(oImg);
  const R = { x: Math.round(MARK.x * k), y: Math.round(MARK.y * k), w: Math.round((WORD.x + WORD.w - MARK.x + 8) * k), h: Math.round(MARK.h * k) };
  const mw = Math.round(MARK.w * k);

  // Which way do this map's normals lean at the edge of a cut? Read it off the
  // baked wordmark before it goes, so the new cut is lit the same way.
  let sx = 0, sy = 0;
  {
    const n = ng.getImageData(R.x, R.y, mw, R.h).data, o = og.getImageData(R.x, R.y, mw, R.h).data;
    for (let y = 1; y < R.h - 1; y++) {
      for (let x = 1; x < mw - 1; x++) {
        const i = (y * mw + x) * 4;
        sx += (n[i] - 128) * (o[i - 4] - o[i + 4]);      // cavity is darker inside the cut
        sy += (n[i + 1] - 128) * (o[i - mw * 4] - o[i + mw * 4]);
      }
    }
  }
  const gx = sx >= 0 ? 1 : -1, gy = sy >= 0 ? 1 : -1;

  // 1. Take the wordmark off: tile clean metal over it.
  for (const g of [ng, og]) {
    const sw = Math.round(CLEAN.w * k), end = R.x + mw;
    for (let x = R.x; x < end; x += sw) {
      const w = Math.min(sw, end - x);
      g.drawImage(g.canvas, Math.round(CLEAN.x * k), R.y, w, R.h, x, R.y, w, R.h);
    }
  }

  // 2. The new word, as a soft-edged mask.
  const mc = document.createElement('canvas');
  mc.width = R.w; mc.height = R.h;
  const mg = mc.getContext('2d', { willReadFrequently: true });
  let size = WORD.size * k;
  mg.font = `400 ${size}px ${FONT.display}`;
  const wide = mg.measureText(word).width;
  if (wide > WORD.w * k) size *= (WORD.w * k) / wide;
  mg.font = `400 ${size}px ${FONT.display}`;
  mg.filter = `blur(${(0.7 * k).toFixed(2)}px)`;
  mg.fillStyle = mg.strokeStyle = '#fff';
  mg.lineWidth = 1.6 * k;                                 // a slightly heavier cut than the face's own weight
  mg.lineJoin = 'round';
  mg.textBaseline = 'alphabetic';
  const bx = (WORD.x - MARK.x) * k, by = (WORD.y - MARK.y) * k + WORD.h * k * 0.5 + size * 0.34;
  mg.fillText(word, bx, by);
  mg.strokeText(word, bx, by);
  const m = mg.getImageData(0, 0, R.w, R.h).data;

  // 3. Sink it into the maps.
  const od = og.getImageData(R.x, R.y, R.w, R.h), nd = ng.getImageData(R.x, R.y, R.w, R.h);
  const o = od.data, n = nd.data, row = R.w * 4;
  for (let y = 1; y < R.h - 1; y++) {
    for (let x = 1; x < R.w - 1; x++) {
      const i = (y * R.w + x) * 4;
      const a = m[i] / 255;
      if (a > 0) {
        o[i] *= 1 - 0.2 * a;                              // cavity: darker inside the cut
        o[i + 1] = Math.min(255, o[i + 1] * (1 + 0.22 * a)); // and a little rougher
      }
      const dx = (m[i - 4] - m[i + 4]) / 255, dy = (m[i - row] - m[i + row]) / 255;
      if (dx || dy) {
        let nx = n[i] / 127.5 - 1 + gx * dx * 1.5, ny = n[i + 1] / 127.5 - 1 + gy * dy * 1.5;
        const nz = n[i + 2] / 127.5 - 1;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len;
        n[i] = (nx * 0.5 + 0.5) * 255; n[i + 1] = (ny * 0.5 + 0.5) * 255; n[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      }
    }
  }
  og.putImageData(od, R.x, R.y);
  ng.putImageData(nd, R.x, R.y);

  const tex = (g, like) => {
    const t = new THREE.CanvasTexture(g.canvas);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = like.anisotropy;
    return t;
  };
  const mat = face.clone();
  mat.normalMap = tex(ng, face.normalMap);
  mat.aoMap = mat.roughnessMap = mat.metalnessMap = tex(og, face.roughnessMap);
  return (cache[word] = [mat, edge]);
}

/** For stills (the share poster): put the type's word on the card. Returns a function that undoes it. */
export function dressType(S, id) {
  return (rig) => {
    const mesh = rig.children[0];
    const was = mesh.material;
    const mats = engraved(S, (TYPES[id] || TYPES.operator).name);
    if (mats) mesh.material = mats;
    return () => { mesh.material = was; };
  };
}

// The middle of the engraved word, in card units.
const WORD_AT = [((WORD.x + WORD.w * 0.5) / 1024 - 0.5) * CARD.w, 0.5 - (WORD.y + WORD.h * 0.5) / 646];
// The card, top to bottom, with the little more it takes as it turns over (its near edge comes toward the lens):
// both framings keep that out of the words under it (scene.js banded).
const BAND = [AT[1] - SCALE * 0.5 - 0.2, AT[1] + SCALE * 0.5 + 0.15];
const wide = { at: [0, 1.05, 0], az: -8, el: 2, box: [4.1, 8.4], shift: [0, 0.16], band: BAND };
const close = { at: [AT[0] + WORD_AT[0] * SCALE + 0.12, AT[1] + WORD_AT[1] * SCALE - 0.1, 0], az: 7, el: -3, box: [2.15, 2.3], shift: [0, 0.14], band: BAND };
// In close on the word, as near as the room over the words lets the card come. Where that frame is wide enough for
// the whole card, the card is in the middle of it; where it is not (a phone), it is the word's end of the card.
const closeFor = (S) => {
  const f = S.banded(close), half = (Math.max(f.box[1], f.box[0] / S.aspect) * S.aspect) / 2;
  return { ...close, at: [Math.max(close.at[0], -Math.max(0, (CARD.w * SCALE) / 2 + 0.1 - half)), close.at[1], 0] };
};

// The collector card on end: a little smaller, so its height (the card's long side) sits where the card's width did.
const PSCALE = 1.5;
const PBAND = [AT[1] - (CARD.w * PSCALE) / 2 - 0.2, AT[1] + (CARD.w * PSCALE) / 2 + 0.15];
const holoWide = { at: [0, 1.15, 0], az: -8, el: 2, box: [3.0, 3.3], shift: [0, 0.16], band: PBAND };
// In close on the mosaic (its window is the top two thirds of the card's height, centred across it).
const holoClose = { at: [0, AT[1] + 0.2 * PSCALE, 0], az: 7, el: -3, box: [1.55, 1.7], shift: [0, 0.12], band: PBAND };

export const type = {
  lens: { range: 2.4, near: 2.8, bloom: 0.6, streak: 0.4, fog: 0.02, haze: 1.0, par: 3 },
  caption: [0, -1.5, 0.6, 0.8],
  setup(S, p) {
    const st = S.state;
    st.word = (TYPES[p.type] || TYPES.operator).name;
    st.mats = null;
    st.flip = 0; st.flipV = 0; st.flipTo = st.flipMid = st.flipMidV = 0; st.pokes = 0; st.beat = 0;
    S.heroOn();
    st.holo = p.holo ? typeCardMats(S, p.holo) : null;
    st.scale = st.holo ? PSCALE : SCALE;
    st.wide = st.holo ? holoWide : wide;
    if (st.holo) { S.hero.material = st.holo; S.hero.rotation.z = Math.PI / 2; }
    S.heroRig.position.fromArray(AT);
    S.heroRig.scale.setScalar(st.scale);
    S.light({ from: [-3, 13, 7], at: AT, angle: 15, power: 300, haze: 1, rim: 1.4, rimFrom: [6, 3, -8], fill: 0.16 });
    S.shoot({ ...st.wide, az: 12, box: [st.wide.box[0] * 0.88, st.wide.box[1] * 0.9] }, st.wide, 3.2, ease.out);
  },
  update(S, dt, el) {
    const st = S.state, t = S.time;
    // The maps may still be arriving; cut the word in as soon as they are here.
    if (!st.mats && !st.holo) { st.mats = engraved(S, st.word); if (st.mats) S.hero.material = st.mats; }

    // In close on the word (on the collector card, its mosaic), hold, and back out.
    if (st.beat === 0 && el > 2.8) { st.beat = 1; S.shoot(st.wide, (st.close = st.holo ? holoClose : closeFor(S)), 2.6, ease.inOut); S.lens.range = 1.2; S.lens.near = 1.5; }
    if (st.beat === 1 && el > 8.4) { st.beat = 2; S.shoot(st.close, st.wide, 3.2, ease.inOut); S.lens.range = 2.4; S.lens.near = 2.8; }
    const near = st.beat === 1 ? ease.inOut(span(el, 2.8, 2.4)) : st.beat === 2 ? 1 - ease.inOut(span(el, 8.4, 2.6)) : 0;

    // It arrives with its back to us and turns round, the opening in reverse.
    const turn = ease.inOut(span(el, 0.15, 1.7));
    const g = S.grabStep(dt, { hover: 0.12 });
    turnStep(st, dt);                                         // (a tap: one smooth turn round, no swing back)
    const sway = 1 - 0.75 * near;
    S.heroRig.quaternion.setFromEuler(eu.set(
      (-0.1 + Math.sin(t * 0.3) * 0.02) * sway + g.rx + g.hx,
      (1 - turn) * Math.PI + (0.24 + Math.sin(t * 0.22) * 0.04) * sway + g.ry + g.hy + st.flip,   // (at rest: barely a drift, no rocking)
      0.03 * sway));
    S.heroRig.position.y = AT[1] + Math.sin(t * 0.5) * 0.025 * sway;          // a slow float
    S.heroRig.scale.setScalar(st.scale * lerp(0.9, 1, ease.out(span(el, 0, 1.2))));
    S.key.intensity = lerp(S.key.intensity, 300 - 110 * near, damp(3, dt));     // bare metal this close needs less lamp
  },
  down(S) { S.grab.on = !!S.pickHero(); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },
  tap(S) {
    if (!S.pickHero()) return false;
    turnOnce(S.state);                                         // once round
    S.emit('focus', { poke: ++S.state.pokes });
    return true;
  },
  /** A beat changes the words; the card stays where it is (calm: only a hand turns it). */
  cue() {},
  exit(S) { S.hero.material = S.cardMats; S.hero.rotation.z = 0; },
};
