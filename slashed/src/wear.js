// Wrapped Party — what a card wears, on the stage.
//
// The podium shot (shots.js) stands the players' cards in a row. This puts each player's look on their card: a hat on
// its top edge, paint across its face, a sticker (the list, a choice and the files' formats: wearlist.js), and it makes
// a newcomer's card arrive the way a player drops into a lobby.
//
// One small rig per seat, keyed by the player's id and not by the place in the row: when the row closes up a look
// goes with its player, and nobody's hat jumps to a neighbour or arrives twice. A rig is a group that takes its
// card's place, turn and size every frame (scene.js `P`, `Q`, `S`; hidden while the card's size is 0), so whatever
// the row does (the hop, the step forward, a knock round, rise, stack, glide, wind, flip) the look does too, and it
// leaves with the picture when the shot does.
//
//   · Paint and sticker are sheets the size of the face, a hair in front of it (paint under sticker). Their pictures
//     are not colours but shares (ink, white, chrome, the rest black), so one picture serves every ink: the material
//     mixes them, with the wearer's ink as a uniform of its own, and lights the result as what it is: glossy paint,
//     or silver foil where the picture says chrome, with the picture's relief.
//   · A hat is a small model sitting over the card's top-right corner, and it moves with its card: it rocks, leans
//     and its floppy end swings when the card is picked up, turned or moved (hatfit.js says how it is fitted and how
//     it swings). A material named `ink…` takes the wearer's
//     colour; one named `glow…` gives off light in it, just hot enough to bloom a little. Hats cast shadows like
//     cards, where the row is large enough for a hat's shadow to be seen.
//
// Putting a look on is a small show (`show`): paint sprays across the face, a sticker slaps on, a hat drops the last
// little way and settles with one wobble; a piece that is changed leaves quickly first. When the whole row first
// rises the looks are simply on, a few hundredths apart. Under reduced motion there is no show at all.
//
// The arrival (`wearSeat`, for a card that drops in while the row stands): a slim shaft of light in the newcomer's ink
// strikes their place a moment before they land; on landing a ring of light runs outward at their feet with a few
// sparks, the cards either side give a small hop, and then the look goes on in order: paint, sticker, hat.
//
// Clearance: a hat lies within 0.62 of its card's upright and 0.40 of its plane (wearlist.js), inside the cylinder its
// own card sweeps (0.79), so a card turning in its column never swings its hat into a neighbour. The shaft, the ring
// and the sparks are light, not things; they add light only (kit.js LIGHT_ONLY), keep within 0.86·s of the middle of
// their own column (a neighbour's card begins at 1.01·s), and stay above the names under the cards (0.22 under a
// card's foot: the ring reaches 0.15 under it at most) and under the bar along the top.
//
// Nothing here may hitch the lobby. Files load on their own time (the hat loader itself only when a first hat is
// needed), pictures are decoded off the main thread where the browser can (at half size on a small screen), and a
// piece is compiled and its pictures sent to the GPU before it is first shown. A file that is missing or fails means
// that piece is not worn, no more. What it costs: with six cards fully dressed, 33 draws a frame on a phone and 52 on
// a large screen over the row's own 16, and about a millisecond of the main thread on a slow phone.
//
// Remove this file, its import in shots.js and the lines there marked "wear", and the row is bare cards again.

import * as THREE from 'three';
import { CARD, clamp, lerp, smooth, damp, ease, rnd, AX, LIGHT_ONLY } from './kit.js';
import { WEAR_DIR, hatUrl, decalUrl, cleanWear } from './wearlist.js';
import { fitHat, bendable, swingState, swing } from './hatfit.js';

// The same build of three.js the page's import map names; its loader finds `three` through that map.
const GLTF = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';

const HAT_TOP = 0.62;                  // the highest a hat stands over its card's top edge, in card heights (wearlist.js)
const GAP = 0.0005;                    // how far off the face a sheet lies: paint one of these, a sticker two
const WHITE = 0.86;                    // white paint is not a lamp: under the key light a full 1 burns out
// Chrome is silver foil here, not a true mirror: this room is black with a few thin strips of light (kit.js roomEnv),
// and a mirror in it is a black shape with a glint. So the chrome share is a little rough, takes the room's light at
// more than its worth (CHROME_ENV), and keeps a floor of plain silver under it (CHROME_BODY, the card edge's own grey).
const CHROME = [0.9, 0.92, 0.95], CHROME_ROUGH = 0.2, CHROME_ENV = 2.4, CHROME_BODY = [0.2, 0.21, 0.225];
const LIFT = 0.22;                     // how much of its own colour paint gives off: the room is dark, and ink has to read as ink
const GLOW = 1.7;                      // how hot a `glow` material burns (bloom begins at 1: a little over, so it spills a little)
const SILVER = [225, 232, 245];        // the ink of someone who has none
const SPRAY = 0.5, SLAP = 0.3, FALL = 0.3, SOFT = 0.28, LEAVE = 0.18;   // seconds: paint, sticker, hat; simply coming on; leaving
const NEXT = { p: 0.42, s: 0.28, h: 0 };   // in a show, how long after a piece starts the next one may
const PATIENCE = 2.5;                  // …and how long a later piece waits for an earlier one whose file is slow
const DROP = 0.9;                      // a late card is this long coming down (podium `update`: span(el, st.came[i], 0.9))
const CAST = 60;                       // a hat casts a shadow while its card stands at least this many CSS pixels high
const KEEP = 20000;                    // ms after the row has left before its files are given back
const RETRY = 30000;                   // ms before a file that failed is asked for again
const ORDER = ['p', 's', 'h'];
const SLOT = { p: 'paint', s: 'stick' };

const va = new THREE.Vector3(), vs = new THREE.Vector3(), qa = new THREE.Quaternion(), ma = new THREE.Matrix4(), ca = new THREE.Color();
const pa = {}, pb = {};

// ------------------------------------------------------------------ where the files are

let BASE = null;
/** Dev only (dev/wear-check.js): look for the files in another folder of this site, `null` for the real one. */
export function wearBase(dir) {
  let ok = null;
  try { if (dir && new URL(dir, location.href).origin === location.origin) ok = String(dir).replace(/\/?$/, '/'); } catch (_) { /* not a folder */ }
  BASE = ok;
  return BASE;
}
try { const q = new URLSearchParams(location.search); if (q.has('debug') && q.get('wearbase')) wearBase(q.get('wearbase')); } catch (_) { /* no page */ }
const at = (u) => new URL(BASE ? u.replace(WEAR_DIR, BASE) : `../${u}`, BASE ? location.href : import.meta.url).href;

// ------------------------------------------------------------------ the stage's store

function store(S) {
  if (S.wear) return S.wear;
  const root = new THREE.Group();
  root.visible = false;
  S.world.add(root);
  const sheet = new THREE.PlaneGeometry(CARD.w, CARD.h);
  // `rigs`: by player id. `gone`: looks on their way off a card that now is someone else's. `ids`: who stands where.
  S.wear = { root, sheet, rigs: new Map(), gone: [], ids: [], hats: new Map(), pics: new Map(), arr: [], fx: null, flat: null, shade: null, warm: null, cast: true, on: false, gen: 0, freeT: 0 };
  return S.wear;
}

const breathe = () => new Promise((ok) => { const t = setTimeout(ok, 60); requestAnimationFrame(() => { clearTimeout(t); ok(); }); });

/**
 * Compile what `obj` is drawn with, for the buffer it will really be drawn into (scene.js `warm` says why), without
 * waiting on it: resolves when its programs are ready. If that cannot be done, it compiles as it is first drawn.
 */
function compiled(S, obj, into) {
  const r = S.renderer, was = r.getRenderTarget();
  try {
    r.setRenderTarget(into !== undefined ? into : S.post && S.post.enabled && !S.spatial ? S.post.rtScene : null);
    const p = r.compileAsync(obj, S.camera, S.scene);
    r.setRenderTarget(was);
    return p.then(() => {}, () => {});
  } catch (_) { r.setRenderTarget(was); return Promise.resolve(); }
}

// ------------------------------------------------------------------ hats

let loader = null;
const pictures = (m, fn) => { for (const k in m) { const v = m[k]; if (v && v.isTexture) fn(v); } };

/** Hat `id`: { state: 0 loading, 1 ready, -1 not to be had; tpl: the model; top: how high it stands; p: resolves when known }. */
function hat(S, id) {
  const W = S.wear, had = W.hats.get(id);
  if (had && !(had.state < 0 && performance.now() - had.at > RETRY)) return had;
  const e = { state: 0, tpl: null, top: HAT_TOP, at: performance.now(), p: null };
  W.hats.set(id, e);
  e.p = (async () => {
    try {
      const { GLTFLoader } = await (loader || (loader = import(GLTF).catch((err) => { loader = null; throw err; })));   // (asked for again next time, if it did not come)
      const g = await new GLTFLoader().loadAsync(at(hatUrl(id))).catch(() => new GLTFLoader().loadAsync(at(hatUrl(id, true))));   // (v2, or the first file)
      const aniso = Math.min(4, S.renderer.capabilities.getMaxAnisotropy());
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        let glow = false;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          const name = (m.name || '').toLowerCase();
          m.userData.wear = name.startsWith('ink') ? 'ink' : name.startsWith('glow') ? 'glow' : '';
          if (m.userData.wear === 'glow') { glow = true; if (m.emissive.r + m.emissive.g + m.emissive.b < 0.01) m.emissive.setRGB(1, 1, 1); }
          pictures(m, (t) => { t.anisotropy = aniso; });
        }
        // Hats cast shadows as the cards do (a light does not; and see `shade`), and take none: a shadow map made for
        // a row of cards is far too coarse for something this small, and its own shadow on it comes out as noise.
        o.castShadow = !glow; o.receiveShadow = false;
      });
      e.fit = fitHat(g.scene, id);                                   // onto the corner (hatfit.js)
      e.top = clamp(e.fit.top, 0, HAT_TOP);
      if (W.hats.get(id) !== e) { release(g.scene); return e; }      // (given back while it loaded)
      e.tpl = g.scene; e.state = 1;
    } catch (_) { e.state = -1; e.at = performance.now(); }
    return e;
  })();
  return e;
}

/**
 * What a hat is drawn with into the shadow map: itself, pressed toward its card's plane (the model's z) to a quarter
 * of its depth. The lamp stands high and in front, so a hat's true shadow runs half way down its own card's face, a
 * dark dome over the paint that reads as dirt; pressed, it is the shadow a brim leaves just under the edge it sits on.
 */
function shade(W) {
  if (W.shade) return W.shade;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.z *= .26;'); };
  m.customProgramCacheKey = () => 'slashed-wear-shade-1';
  // Before it draws a hat with this, the shadow pass copies that hat's own side, picture and cut-off onto it, and
  // each of those would make it another program, built in the very frame such a hat is first drawn. It stays the one
  // program that was made ahead (`warm`): every hat whole, both its sides.
  for (const [k, v] of [['side', THREE.DoubleSide], ['map', null], ['alphaTest', 0]]) Object.defineProperty(m, k, { get: () => v, set() {} });
  return (W.shade = m);
}

/**
 * The hats' shadow program, made before any hat is drawn into the shadow map and not in the frame that first draws
 * one. For that it is made as the shadow pass will ask for it: into a buffer, and with no fog (that pass has none).
 */
function warm(S, W) {
  if (W.warm) return;
  W.warm = new THREE.Mesh(W.sheet, shade(W));
  const fog = S.scene.fog;
  S.scene.fog = null;
  compiled(S, W.warm, (S.post && S.post.rtScene) || null);
  S.scene.fog = fog;
}

/**
 * One wearer's own hat: the model's shapes shared, its materials its own (each bends by this wearer's springs; the
 * `ink` and `glow` ones take this wearer's colour). Groups, outside in: `obj` (the card's space), `seat` (on the
 * corner, tipped), `drop` (its arrival and leaving), `rock` (tipping about its two contacts), then the model.
 */
function hatFor(W, e) {
  const obj = new THREE.Group(), seat = new THREE.Group(), dropG = new THREE.Group(), rock = new THREE.Group(), body = e.tpl.clone(true), tint = [], cast = [];
  const sw = swingState();
  seat.position.copy(e.fit.seat.p); seat.quaternion.copy(e.fit.seat.q);
  obj.add(seat); seat.add(dropG); dropG.add(rock); rock.add(body);
  const own = (m) => {
    const c = bendable(m, sw.u);
    c.userData.wear = m.userData.wear;
    if (m.userData.wear) tint.push({ m: c, glow: m.userData.wear === 'glow', color: m.color.clone(), light: m.emissive.clone() });
    return c;
  };
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
    if (o.castShadow) { o.customDepthMaterial = shade(W); cast.push(o); o.castShadow = W.cast; }
  });
  return { obj, tint, cast, drop: dropG, rock, sw, seat: e.fit.seat };
}

function inked(tint, ink) {
  const hot = GLOW / Math.max(ink.r, ink.g, ink.b, 0.05);            // every ink glows as brightly as any other
  for (const t of tint) {
    t.m.color.copy(t.color).multiply(ink);
    if (t.glow) t.m.emissive.copy(t.light).multiply(ink).multiplyScalar(hot);
  }
}

// ------------------------------------------------------------------ paint and stickers

// A picture decoded off the main thread and handed over ready to upload (what GLTFLoader does, and where it does not:
// Safari before 17 cannot flip one).
//
// The pictures are data (shares, wearlist.js), so nothing may convert their colours. They are taken multiplied by
// their alpha all the same: it is the one form every browser hands over alike by either road below (a picture asked
// for unmultiplied keeps what its bare pixels hold in one browser and not in the next), and the form that is right
// when the GPU averages pixels: a bare one then adds nothing, and no edge goes dark. The material divides it out.
//
// On a small screen a card is never as much as 512 pixels across, so there the pictures are taken at half size: a
// quarter of the memory (ten pictures and their reliefs are 70 MB at full size), and nothing to see for it.
const SMALL = 1400, HALF = 512;
const BITMAPS = (() => {
  if (typeof createImageBitmap === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent, safari = /^((?!chrome|android).)*safari/i.test(ua), v = ua.match(/Version\/(\d+)/);
  return !(safari && v && parseInt(v[1], 10) < 17);
})();

/** The picture at `url`, as a texture. `mul`: multiplied by its alpha (a picture of shares; a relief is taken as it is). */
async function picture(S, url, mul) {
  let t = null;
  if (BITMAPS) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('missing');
    const blob = await res.blob(), how = { imageOrientation: 'flipY', premultiplyAlpha: mul ? 'premultiply' : 'none', colorSpaceConversion: 'none' }, c = S.renderer.domElement;
    if (Math.min(c.width, c.height) < SMALL) { how.resizeWidth = HALF; how.resizeQuality = 'high'; }
    try {
      t = new THREE.Texture(await createImageBitmap(blob, how));
      t.flipY = false;                                               // (already turned over and multiplied, above:
      t.premultiplyAlpha = false;                                    //  three.js is to do neither again)
      t.userData.flipped = true;
    } catch (_) { t = null; }                                        // (a browser that will not make one so: the plain road)
  }
  if (!t) {
    const img = new Image();
    img.src = url;
    await img.decode();
    t = new THREE.Texture(img);
    t.premultiplyAlpha = mul;
  }
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}

/** Where on the face a picture's cover has its middle (u, v): a sticker lands about there. */
function middle(t) {
  try {
    const w = 64, h = 40, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(t.image, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let sx = 0, sy = 0, sa = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = d[(y * w + x) * 4 + 3]; sa += a; sx += a * (x + 0.5); sy += a * (y + 0.5); }
    if (sa > 0) return [sx / sa / w, t.userData.flipped ? sy / sa / h : 1 - sy / sa / h];
  } catch (_) { /* then about the middle of the upper right, where stickers go */ }
  return [0.76, 0.7];
}

/** A flat relief, for a picture whose own did not come: the same program draws it. */
function flat(W) {
  if (!W.flat) {
    W.flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    W.flat.needsUpdate = true;
  }
  return W.flat;
}

/** Paint or sticker `id`: { state, map, normal, pivot, p }, as `hat`. */
function decal(S, k, id) {
  const W = S.wear, key = k + id, had = W.pics.get(key);
  if (had && !(had.state < 0 && performance.now() - had.at > RETRY)) return had;
  const e = { state: 0, map: null, normal: null, pivot: [0.5, 0.5], at: performance.now(), p: null };
  W.pics.set(key, e);
  e.p = (async () => {
    const url = decalUrl(SLOT[k], id);
    try {
      const [map, normal] = await Promise.all([picture(S, at(url.map), true), picture(S, at(url.normal), false).catch(() => null)]);
      if (W.pics.get(key) !== e) { map.dispose(); if (normal) normal.dispose(); return e; }
      e.pivot = k === 's' ? middle(map) : [0.5, 0.5];
      // Sent to the GPU now, one a frame, so the frame that first shows them has nothing to upload.
      await breathe(); S.renderer.initTexture(map);
      if (normal) { await breathe(); S.renderer.initTexture(normal); }
      e.map = map; e.normal = normal; e.state = 1;
    } catch (_) { e.state = -1; e.at = performance.now(); }
    return e;
  })();
  return e;
}

const f = (v) => v.toFixed(4);
const FACE = `vec2(${f(CARD.w)}, ${f(CARD.h)})`;

/**
 * The sheet's material. The picture's shares are mixed here (uWInk: this wearer's ink), so the same picture and the
 * same program serve everyone. uWShow: x how far the spray has got (0…1), y how solid the piece is, z its size about
 * uWPivot (a sticker coming down onto the face), w how lit its card is (the row's own flashes and dimming).
 */
function sheetMat(pic, k, ink, W) {
  const m = new THREE.MeshStandardMaterial({
    map: pic.map, normalMap: pic.normal || flat(W), transparent: true, depthWrite: false,
    roughness: k === 's' ? 0.36 : 0.3, metalness: 0, envMapIntensity: 1,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: k === 's' ? -6 : -3,
  });
  const u = (m.userData.u = { uWInk: { value: ink }, uWShow: { value: new THREE.Vector4(1, 0, 1, 1) }, uWPivot: { value: new THREE.Vector2(pic.pivot[0], pic.pivot[1]) } });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWShow;\nuniform vec2 uWPivot;\nvarying vec2 vWUv;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vWUv = uv;
  vMapUv = uWPivot + (vMapUv - uWPivot) / uWShow.z;
  vNormalMapUv = uWPivot + (vNormalMapUv - uWPivot) / uWShow.z;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uWInk;
uniform vec4 uWShow;
varying vec2 vWUv;
vec3 wBase;
float wChrome;
float wHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(wHash(i), wHash(i + vec2(1., 0.)), f.x), mix(wHash(i + vec2(0., 1.)), wHash(i + vec2(1., 1.)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
  vec4 wPic = texture2D(map, vMapUv);
  // Shares, not a colour: what is left of a whole is black, and how much of the card is covered is the alpha alone.
  // The picture came multiplied by its alpha (the loader says why), so the shares are taken per unit of cover: a thin
  // coat of paint is thin, not dark, and no edge has a black rim.
  vec3 wShare = wPic.rgb / max(wPic.a, .004);
  wShare /= max(wShare.r + wShare.g + wShare.b, 1.);
  wChrome = wShare.b;
  wBase = (uWInk * wShare.r + vec3(${f(WHITE)}) * wShare.g) * uWShow.w;
  float wCover = wPic.a * uWShow.y;
  // Nothing past the card's own rounded corners.
  vec2 wq = abs(vWUv - .5) * ${FACE} - (${FACE} * .5 - ${f(CARD.radius)});
  wCover *= 1. - smoothstep(-.014, -.003, length(max(wq, 0.)) + min(max(wq.x, wq.y), 0.) - ${f(CARD.radius)});
  if (uWShow.x < 1.) {
    // Sprayed on: across the face from the left in drifts, fine grain ahead of the wet edge.
    float wAt = vWUv.x * .7 + (1. - vWUv.y) * .1 + wNoise(vWUv * vec2(7., 4.5)) * .2;
    wCover *= smoothstep(0., .24, uWShow.x * 1.36 - wAt - wHash(floor(vWUv * vec2(520., 328.))) * .12);
  }
  diffuseColor.rgb = wBase;
  diffuseColor.a *= wCover;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, ${f(CHROME_ROUGH)}, wChrome);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n  metalnessFactor = wChrome;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += wBase * ${f(LIFT)};`)
      // Paint where the picture says paint, metal where it says chrome, each lit as itself.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  material.diffuseColor = wBase + vec3(${CHROME_BODY.map(f).join(', ')}) * (wChrome * uWShow.w);
  material.specularColor = mix(vec3(.04), vec3(${CHROME.map(f).join(', ')}) * uWShow.w, wChrome);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n  reflectedLight.indirectSpecular *= 1. + ${f(CHROME_ENV - 1)} * wChrome;`);
  };
  m.customProgramCacheKey = () => 'slashed-wear-sheet-3';
  return m;
}

// ------------------------------------------------------------------ rigs and their pieces

const slot = () => ({ want: '', cur: null, old: [] });

function rigFor(W, id, i) {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.visible = false;
  W.root.add(group);
  // `hold`: nothing of the look shows before this; `next`: in a show, when the next piece may start.
  return { id, i, group, ink: new THREE.Color(), inkTo: new THREE.Color(), inkOn: false, moving: false, hold: -9, next: -9, dead: false, p: slot(), s: slot(), h: slot() };
}

const drop = (pc) => { pc.state = 4; if (pc.obj) pc.obj.removeFromParent(); };

/** Player `rig`'s piece `k` is to be `id` ('' for none). `seq`: with its show, in order; otherwise it is simply on, at `when`. */
function put(S, rig, k, id, seq, when) {
  const sl = rig[k];
  if (sl.want === id) return;
  sl.want = id;
  // What is on leaves quickly; what was still on its way never comes.
  if (sl.cur) { if (sl.cur.state === 2) { sl.cur.state = 3; sl.cur.t0 = S.el; sl.old.push(sl.cur); } else drop(sl.cur); sl.cur = null; }
  if (!id) return;
  const pc = (sl.cur = { k, id, obj: null, u: null, tint: null, cast: null, state: 0, seq: seq && !S.reduced, at: Math.max(when, rig.hold), t0: 0, done: false });
  make(S, rig, pc);
}

/** Fetch, build, compile: all before the piece is first drawn. A piece no longer wanted by then is let go. */
async function make(S, rig, pc) {
  const W = S.wear, gen = W.gen, sl = rig[pc.k];
  const stale = () => W.gen !== gen || rig.dead || sl.cur !== pc;
  const e = await (pc.k === 'h' ? hat(S, pc.id) : decal(S, pc.k, pc.id)).p;
  if (stale()) return;
  if (e.state !== 1) { sl.cur = null; return; }                     // no file: not worn
  if (pc.k === 'h') {
    const H = hatFor(W, e);
    pc.obj = H.obj; pc.tint = H.tint; pc.cast = H.cast; pc.drop = H.drop; pc.rock = H.rock; pc.sw = H.sw; pc.seat = H.seat;
    inked(pc.tint, rig.ink);
  } else {
    const mat = sheetMat(e, pc.k, rig.ink, W);
    pc.u = mat.userData.u.uWShow.value;
    pc.obj = new THREE.Mesh(W.sheet, mat);
    pc.obj.position.z = CARD.thick / 2 + GAP * (pc.k === 's' ? 2 : 1);
    pc.obj.renderOrder = pc.k === 's' ? 2 : 1;                       // paint, then the sticker on it, then light (3 and up)
    pc.obj.receiveShadow = true;
  }
  pc.obj.visible = false;
  rig.group.add(pc.obj);
  await compiled(S, pc.obj);
  if (stale()) { drop(pc); return; }
  pc.state = 1;
}

/** A piece arriving, `t` seconds in: its show, or (`seq` off) simply coming on. */
function arrive(pc, t, still) {
  const show = pc.seq && !still;
  if (pc.k === 'h') {
    const o = pc.drop;                                               // (along the hat's own axis, onto the corner)
    if (still || t >= (show ? FALL + 0.9 : SOFT)) { o.position.y = 0; o.rotation.z = 0; o.scale.setScalar(1); pc.done = true; return; }
    if (!show) { o.scale.setScalar(Math.max(0.001, ease.out(clamp(t / SOFT)))); return; }
    // Drops the last little way onto the edge (falling, so faster as it goes), gives as it lands, and settles with one wobble.
    const u = clamp(t / FALL), on = Math.max(0, t - FALL), grow = Math.max(0.001, ease.out(clamp(t / 0.16)));
    o.position.y = 0.34 * (1 - u * u);
    o.rotation.z = 0.15 * Math.exp(-on * 6.5) * Math.sin(on * 14) * (t > FALL ? 1 : 0);
    const give = t > FALL ? 0.1 * Math.exp(-on * 13) * Math.cos(on * 22) : 0;
    o.scale.set(grow * (1 + give * 0.5), grow * (1 - give), grow * (1 + give * 0.5));
    return;
  }
  const u = pc.u;
  if (still || t >= (show ? (pc.k === 'p' ? SPRAY : SLAP) : SOFT)) { u.x = 1; u.y = 1; u.z = 1; pc.done = true; return; }
  if (!show) { u.x = 1; u.z = 1; u.y = smooth(0, SOFT, t); return; }
  if (pc.k === 'p') { u.x = clamp(t / SPRAY); u.y = 1; u.z = 1; return; }
  // Slapped on: it comes down onto the face from a little large, goes a touch past flat, and is on.
  const k = clamp(t / SLAP);
  u.x = 1; u.y = smooth(0, 0.4, k); u.z = lerp(1.5, 1, ease.back(k));
}

/** A piece leaving, `k` of the way gone. */
function leave(pc, k) {
  if (pc.k === 'h') { pc.drop.scale.setScalar(Math.max(0.001, 1 - ease.in(k))); pc.drop.position.y = 0.1 * k; return; }
  pc.u.y = 1 - k;
  if (pc.k === 's') pc.u.z = 1 + 0.12 * k;
}

function kill(W, rig) {
  rig.dead = true;
  rig.group.removeFromParent();
  if (W.rigs.get(rig.id) === rig) W.rigs.delete(rig.id);
  const g = W.gone.indexOf(rig);
  if (g >= 0) W.gone.splice(g, 1);
  for (let j = W.arr.length - 1; j >= 0; j--) if (W.arr[j].rig === rig) W.arr.splice(j, 1);
}

/** This look leaves the card it is on (the card is someone else's now), and its rig goes once it has. */
function retire(S, W, rig) {
  W.rigs.delete(rig.id);
  for (const k of ORDER) put(S, rig, k, '', false, 0);
  W.gone.push(rig);
}

const idOf = (seat, i, used) => {
  let id = seat.id != null && seat.id !== '' ? String(seat.id) : `#${i}`;
  if (used.has(id)) id = `${id}#${i}`;                               // (two seats with one id are still two cards)
  used.add(id);
  return id;
};

/**
 * Make the row wear what `seats` says, place by place. A rig already there for the same player is changed in place
 * (a changed piece leaves and the new one arrives with its show); a look on a card that is now someone else's leaves
 * it. `from`: after `wearSeat`, the place each card had before (−1: it is dropping in now, and gets its arrival).
 * `rise`: the whole row is only now coming up, and the looks are simply on.
 */
function lay(S, st, seats, from, rise, W) {
  const n = st.n, ids = [], used = new Set();
  for (let i = 0; i < n; i++) {
    const seat = seats && seats[i] && typeof seats[i] === 'object' ? seats[i] : null;
    const id = seat ? idOf(seat, i, used) : null;
    ids.push(id);
    let swap = false;
    for (const r of W.rigs.values()) if (r.i === i && r.id !== id) { retire(S, W, r); swap = true; }
    if (!seat) continue;
    let rig = W.rigs.get(id);
    if (rig && rig.i !== i) { retire(S, W, rig); rig = null; }
    const fresh = !rig, late = !!from && from[i] < 0 && !!st.came && st.came[i] > -50;
    if (fresh) {
      rig = rigFor(W, id, i);
      W.rigs.set(id, rig);
      if (late && !S.reduced) {
        // Dropping in: bare until it has landed, then the look goes on in order. The light is `frame`'s to draw.
        const land = st.came[i] + DROP;
        rig.hold = land + 0.22;
        W.arr.push({ rig, land, seed: (st.came[i] * 37.7 + i * 11.3) % 97, hop: 0 });
      } else if (swap) rig.hold = S.el + LEAVE;                      // (the look that was on this card leaves first)
    }
    const c = Array.isArray(seat.ink) && seat.ink.length >= 3 ? seat.ink : SILVER;
    rig.inkTo.setRGB(clamp(c[0] / 255), clamp(c[1] / 255), clamp(c[2] / 255), THREE.SRGBColorSpace);
    if (!rig.inkOn) { rig.ink.copy(rig.inkTo); rig.inkOn = true; } else rig.moving = true;
    const w = cleanWear(seat.wear), show = !rise;
    ORDER.forEach((k, j) => put(S, rig, k, w[k], show, show ? S.el : S.el + i * 0.09 + j * 0.06));
  }
  W.ids = ids;
}

// ------------------------------------------------------------------ what the podium calls

/** The store, on: someone in the row wears something. (The light of an arrival and the hats' shadows are made ready now, long before they are wanted.) */
function wake(S) {
  const W = store(S);
  clearTimeout(W.freeT);
  W.on = true;
  W.root.visible = true;
  pool(S, W);
  warm(S, W);
  return W;
}

/** The podium is being set up with these seats (none: nobody wears anything, as in an old replay or the warm-up). */
export function wearSetup(S, st, seats) {
  if (!Array.isArray(seats) || !seats.length) { if (S.wear) S.wear.ids = []; return; }
  lay(S, st, seats, null, true, wake(S));
}

/** The podium has left the stage: every rig goes with it. The files are kept a little while, in case it is back. */
export function wearOff(S) {
  const W = S.wear;
  if (!W) return;
  W.gen++;
  for (const rig of [...W.rigs.values(), ...W.gone]) kill(W, rig);
  W.arr.length = 0; W.ids = [];
  W.on = false;
  W.root.visible = false;
  if (W.fx) { W.fx.mesh.count = 0; W.fx.mesh.visible = false; }
  clearTimeout(W.freeT);
  W.freeT = setTimeout(() => { if (!W.on) free(W); }, KEEP);
}

/** What `obj` holds on the GPU, given back; its materials only dropped, so their programs stay made (kit.js disposeTree). */
function release(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) pictures(m, (t) => t.dispose());
  });
}
function free(W) {
  for (const e of W.hats.values()) if (e.tpl) release(e.tpl);
  for (const e of W.pics.values()) { if (e.map) e.map.dispose(); if (e.normal) e.normal.dispose(); }
  W.hats.clear(); W.pics.clear();
}

/**
 * The row is about to change in place (podium `seat`): for each place of the new row, the place its card has in the
 * old one, −1 for a card that is new. By player when the seats say who is who, so the cards that stay keep their
 * players (and their looks) as the row closes up; by place, as the row always did, when they do not, or when going by
 * player would have two cards change sides (cards slide along one line: they may not pass through each other).
 */
export function wearFrom(S, seats, was, n) {
  const from = new Int8Array(n).fill(-1), W = S.wear;
  for (let i = 0; i < Math.min(was, n); i++) from[i] = i;
  // (Not while the row is still coming up: each card's rise goes by its place.)
  if (!W || !W.on || !Array.isArray(seats) || W.ids.length < was || S.el < 2) return from;
  const by = new Int8Array(n).fill(-1), used = new Set();
  let last = -1;
  for (let i = 0; i < n; i++) {
    if (!seats[i] || typeof seats[i] !== 'object') return from;
    const j = W.ids.indexOf(idOf(seats[i], i, used));
    if (j < 0 || j >= was) continue;
    if (j <= last) return from;
    by[i] = last = j;
  }
  return by;
}

/** The row has changed in place: `from` is what `wearFrom` gave. Looks go with their cards; a newcomer gets an arrival. */
export function wearSeat(S, st, seats, from) {
  if (!S.wear && !(Array.isArray(seats) && seats.length)) return;
  const W = wake(S);
  for (const rig of [...W.rigs.values(), ...W.gone]) {
    rig.i = from.indexOf(rig.i);
    if (rig.i < 0) kill(W, rig);                                     // its card has left the row
  }
  lay(S, st, seats, from, false, W);
}

/** Someone changed their look or their ink while the row stands, or the same players are back in line. */
export function wearDress(S, st, seats) {
  if (!S.wear && !(Array.isArray(seats) && seats.length)) return;
  lay(S, st, seats, null, false, wake(S));
}

/** How much higher the row's head is for its hats, in card heights (0 … 0.62): podium `parkFor` keeps it under the bar. */
export function wearHead(S) {
  const W = S.wear;
  let top = 0;
  if (W && W.on) for (const rig of W.rigs.values()) {
    const e = rig.h.want && W.hats.get(rig.h.want);
    if (rig.h.want) top = Math.max(top, e ? (e.state < 0 ? 0 : e.top) : HAT_TOP);
  }
  return Math.min(HAT_TOP, top);
}

/** For a person checking by hand (dev/wear-check.js): who wears what, and which files could not be had. */
export function wearState(S) {
  const W = S.wear;
  if (!W) return null;
  const word = ['loading', 'ready', 'on', 'leaving', 'gone'];
  return {
    on: W.on,
    seats: W.ids.map((id) => { const r = W.rigs.get(id); return r ? { id, place: r.i, ...Object.fromEntries(ORDER.map((k) => [k, r[k].cur ? `${r[k].cur.id}: ${word[r[k].cur.state]}` : r[k].want ? `${r[k].want}: missing` : ''])) } : { id }; }),
    missing: [...[...W.hats].filter(([, e]) => e.state < 0).map(([id]) => `hat-${id}`), ...[...W.pics].filter(([, e]) => e.state < 0).map(([key]) => `${SLOT[key[0]]}-${key.slice(1)}`)],
    lights: W.fx ? W.fx.mesh.count : 0,
  };
}

// ------------------------------------------------------------------ every frame

/** Each rig to its card, each piece through its show, and the light of an arrival. The podium calls it once its cards are placed. */
export function wearFrame(S, st, dt, el) {
  const W = S.wear;
  if (!W || !W.on) return;
  const n = st.n;
  // A hat's shadow is drawn only where it can be seen. With the row small (a full lobby on a phone, a card 40 pixels
  // high) it is a smudge of two or three pixels, and a quarter of everything the looks ask the GPU to draw.
  S.project(0, 0, 0, pa); S.project(0, 1, 0, pb);
  const cast = Math.abs(pa.y - pb.y) * st.s > (W.cast ? CAST - 4 : CAST + 4);
  if (cast !== W.cast) {
    W.cast = cast;
    for (const rig of W.rigs.values()) for (const pc of [rig.h.cur, ...rig.h.old]) if (pc && pc.cast) for (const o of pc.cast) o.castShadow = cast;
  }
  for (const rig of W.rigs.values()) step(S, W, rig, n, dt, el);
  for (let j = W.gone.length - 1; j >= 0; j--) {
    const rig = W.gone[j];
    step(S, W, rig, n, dt, el);
    if (!ORDER.some((k) => rig[k].cur || rig[k].old.length)) kill(W, rig);
  }
  if (W.arr.length || (W.fx && W.fx.mesh.count)) lights(S, W, st, el);
}

function step(S, W, rig, n, dt, el) {
  const i = rig.i, s = i >= 0 && i < n ? S.S[i] : 0, g = rig.group;
  if (rig.moving) {
    // A change of ink runs through the look, it does not snap.
    const k = damp(9, dt), a = rig.ink, b = rig.inkTo;
    a.r += (b.r - a.r) * k; a.g += (b.g - a.g) * k; a.b += (b.b - a.b) * k;
    if (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 0.004 || S.reduced) { a.copy(b); rig.moving = false; }
    if (rig.h.cur && rig.h.cur.tint) inked(rig.h.cur.tint, a);
  }
  // Lit as its card is: the row's flashes, the winner's light and the others' dimming reach the paint as well.
  const G = i >= 0 && i < n ? S.G[i] : 0, lit = clamp(1 + (G > 0 ? 0.6 : 1) * G, 0.3, 2.2);
  let any = false, wait = false;
  for (const k of ORDER) {
    const sl = rig[k];
    for (let j = sl.old.length - 1; j >= 0; j--) {
      const pc = sl.old[j], u = S.reduced ? 1 : (el - pc.t0) / LEAVE;
      if (u >= 1) { drop(pc); sl.old.splice(j, 1); } else { leave(pc, u); if (pc.u) pc.u.w = lit; any = true; }
    }
    const pc = sl.cur;
    if (!pc) continue;
    if (pc.state === 0) { if (pc.seq && el < pc.at + PATIENCE) wait = true; continue; }
    if (pc.state === 1) {
      // Its turn: not before its time, not while the piece it replaces is still leaving, and in a show not before
      // the pieces that go on ahead of it.
      if (el < pc.at || sl.old.length || (pc.seq && (wait || el < rig.next))) { if (pc.seq) wait = true; continue; }
      pc.state = 2; pc.t0 = el; pc.obj.visible = true;
      if (pc.seq) rig.next = el + NEXT[k];
    }
    if (!pc.done) arrive(pc, el - pc.t0, S.reduced);
    if (pc.u) pc.u.w = lit;
    any = true;
  }
  g.visible = any && s > 0.001;
  if (!g.visible) return;
  g.matrix.compose(S.P[i], S.Q[i], vs.set(s, s, s));
  g.matrixWorldNeedsUpdate = true;
  // The hat feels what its card just did (hatfit.js).
  const hc = rig.h.cur;
  if (hc && hc.sw && hc.state >= 2) swing(hc.sw, g.matrix, hc.seat, hc.rock, dt, S.reduced);
}

// ------------------------------------------------------------------ the light of an arrival

const FX = 72;
const FX_VERT = /* glsl */ `
attribute vec3 aTint;
attribute vec4 aKind;
varying vec2 vUv;
varying vec3 vTint;
varying vec4 vKind;
void main(){
  vUv = uv; vTint = aTint; vKind = aKind;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
  // The shaft is the air of its column lit up, in front of the card as much as behind it: it is drawn nearer the lens
  // along each line of sight, so it stays where it stands on the screen and the card coming down inside it is in it.
  if (aKind.x > .5 && aKind.x < 1.5) mv.xyz *= 1. - aKind.w / max(1., -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FX_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vTint;
varying vec4 vKind;
uniform float uFade;
void main(){
  vec2 q = vUv * 2. - 1.;
  float r = length(q), a;
  if (vKind.x < .5) {
    // A spark, or a breath of light: hot in the middle, a soft halo, nothing at the edge of its square.
    a = (exp(-r * r * 9.) + .22 * exp(-r * r * 2.4)) * smoothstep(1., .7, r);
  } else if (vKind.x < 1.5) {
    // The shaft: a thin bright core in a faint sleeve, strongest where it strikes and thinning out upward, come down
    // as far as vKind.y of its length from the top, a little brighter at its leading end.
    float h = vUv.y, down = 1. - vKind.y;
    a = (exp(-q.x * q.x * 60.) + .2 * exp(-q.x * q.x * 6.)) * smoothstep(1., .55, abs(q.x));
    a *= pow(1. - h, 1.5) * smoothstep(0., .04, h) * smoothstep(down - .02, down + .1, h) * (1. + 1.4 * exp(-pow((h - down) * 9., 2.)) * step(.001, down));
  } else {
    // The ring: a band of light at vKind.y of the way out, vKind.z thick.
    a = exp(-pow((r - vKind.y) / vKind.z, 2.)) * smoothstep(1., .9, r);
  }
  vec3 c = vTint * a * uFade;
  // Where there is any light to speak of it is drawn into the depth as well, so the lens keeps it as sharp as the
  // cards it stands among: with no depth of its own it is taken for the far distance, and a thin line of light is
  // smeared away. (The cut is far down in the dark, where no edge of it can be seen.)
  if (max(c.r, max(c.g, c.b)) < .012) discard;
  gl_FragColor = vec4(c, 0.);
}`;

function pool(S, W) {
  if (W.fx) return W.fx;
  const geo = new THREE.PlaneGeometry(1, 1);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(FX * 3), 3), kind = new THREE.InstancedBufferAttribute(new Float32Array(FX * 4), 4);
  tint.setUsage(THREE.DynamicDrawUsage); kind.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aTint', tint); geo.setAttribute('aKind', kind);
  const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
    vertexShader: FX_VERT, fragmentShader: FX_FRAG, uniforms: { uFade: { value: 1 } },
    transparent: true, fog: false, toneMapped: false, ...LIGHT_ONLY,
  }), FX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.count = 0;
  mesh.visible = false;
  W.root.add(mesh);
  W.fx = { mesh, tint, kind, n: 0 };
  compiled(S, mesh);
  return W.fx;
}

/** One piece of light: a square at (x, y, z) turned by `q`, `w` by `h`, in the colour `c` at brightness `b`. */
function light(F, x, y, z, q, w, h, c, b, kind, k1 = 0, k2 = 0, k3 = 0) {
  if (F.n >= FX || b <= 0.004 || w <= 0.001 || h <= 0.001) return;
  ma.compose(va.set(x, y, z), q, vs.set(w, h, 1));
  F.mesh.setMatrixAt(F.n, ma);
  F.tint.setXYZ(F.n, c.r * b, c.g * b, c.b * b);
  F.kind.setXYZW(F.n, kind, k1, k2, k3);
  F.n++;
}

function lights(S, W, st, el) {
  const F = pool(S, W), s = st.s, foot = 0.55 - 0.5 * s - 0.03;      // where a card's lower edge rests (podium)
  F.n = 0;
  // The lens, as the set sees it (in Spatial the set is moved and scaled: scene.js updateRay).
  const eye = va.copy(S.camera.position).applyMatrix4(S.worldInv), ex = eye.x, ey = eye.y, ez = eye.z;
  for (let j = W.arr.length - 1; j >= 0; j--) {
    const A = W.arr[j], rig = A.rig, i = rig.i, tau = el - A.land;
    if (tau > 1.3 || i < 0 || i >= st.n) { W.arr.splice(j, 1); continue; }
    const x = S.P[i].x;
    // Every ink as bright as any other.
    const c = ca.copy(rig.ink).multiplyScalar(1 / Math.max(rig.ink.r, rig.ink.g, rig.ink.b, 0.05));
    // The shaft strikes a moment before the card lands, holds while it comes down inside it, and goes as it lands.
    const t = tau + 0.42;
    if (t > 0 && tau < 0.5) {
      // It stops short of the bar along the top (st.room.top, where there is one; else the top of the screen).
      S.project(x, foot, 0, pa); S.project(x, foot + 1, 0, pb);
      const px = pa.y - pb.y, top = px > 1 ? (pa.y - ((st.room && st.room.top) || 0)) / px : 3;
      const len = clamp(top, 1.2, 4.4), down = ease.out(clamp(t / 0.16)), b = 1.1 * smooth(0, 0.08, t) * (1 - smooth(0, 0.5, tau));
      light(F, x, foot + len / 2, 0, qa.identity(), 0.4 * s, len, c, b, 1, down, 0, 0.9 * s);
      // Where it strikes, a breath of light on the ground.
      const hit = smooth(0.12, 0.2, t) * (1 - smooth(0, 0.45, tau));
      light(F, x, foot + 0.03 * s, 0.3 * s, S.camera.quaternion, 1.0 * s, 0.22 * s, c, 0.4 * hit, 0);
    }
    if (tau < 0) continue;
    // Landed: the cards either side give a small hop of welcome (a touch apart), if they are standing.
    if (A.hop !== 3 && st.hopV) {
      for (const d of [-1, 1]) {
        const k = i + d, due = d < 0 ? 0.06 : 0.13;
        if (tau >= due && !(A.hop & (d < 0 ? 1 : 2))) {
          A.hop |= d < 0 ? 1 : 2;
          if (k >= 0 && k < st.n && (!st.land || st.land[k]) && S.S[k] > 0.01) st.hopV[k] = Math.max(st.hopV[k], 1.7);
        }
      }
    }
    // A ring runs outward at its feet: flat on the ground, tipped just enough that the lens sees it as a ring.
    const p = ease.out(clamp(tau / 0.62));
    if (tau < 0.62) {
      const tip = Math.asin(0.14) - Math.atan2(ey - foot, Math.hypot(ex - x, ez));
      qa.setFromAxisAngle(AX, -Math.PI / 2 + tip);
      light(F, x, foot, 0, qa, 1.72 * s, 1.72 * s, c, 1.5 * Math.pow(1 - p, 1.2), 2, lerp(0.1, 0.93, p), lerp(0.12, 0.06, p));
    }
    // …with a few sparks thrown up from where it landed, slowing, falling back, going out.
    for (let m = 0; m < 9; m++) {
      const life = 0.38 + 0.26 * rnd(m, A.seed), k = tau / life;
      if (k >= 1) continue;
      const dir = m % 2 ? 1 : -1, vx = dir * (0.5 + 1.2 * rnd(m, A.seed + 1)) * s, vy = (0.8 + 1.3 * rnd(m, A.seed + 2)) * s;
      const y = foot + 0.02 + vy * tau - 2.7 * s * tau * tau;
      if (y < foot) continue;
      const size = (0.09 + 0.08 * rnd(m, A.seed + 3)) * s * (1 - 0.5 * k);
      light(F, x + (vx / 3) * (1 - Math.exp(-3 * tau)), y, 0.32 * s, S.camera.quaternion, size, size, c, 2 * (1 - k) * (1 - k), 0);
    }
  }
  F.mesh.count = F.n;
  F.mesh.visible = F.n > 0;
  // Without the cinematic pass the picture leaves by its exposure, which light that is not tone-mapped ignores.
  F.mesh.material.uniforms.uFade.value = S.post && S.post.enabled && !S.spatial ? 1 : S.look.fade;
  if (F.n) { F.mesh.instanceMatrix.needsUpdate = true; F.tint.needsUpdate = true; F.kind.needsUpdate = true; }
}
