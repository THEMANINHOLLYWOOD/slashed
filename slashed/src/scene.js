// The 3D stage.
//
// Think of it as a small film set in a dark room: one hard light from above
// with haze in it, a floor that only exists where the light lands, and Slash's
// real card as the only shiny thing. Each chapter of the rewind is a "shot" —
// its own arrangement, lens and camera move (see shots.js). Shots never morph
// into each other; the stage cuts through black, like film.
//
// Two rules keep it from looking like a physics demo:
//   · cards never pass through each other — every arrangement has clearance
//     built into its geometry, including while things are moving;
//   · the light comes off the cards — the room stays dark, highlights bloom.
//
// Everything is authored in "card heights": the card is 1.586 × 1 units.

import * as THREE from 'three';
import { Post } from './post.js';
import { CARD, cardGeometry, TAU, AX, AY, rnd, lerp, clamp, damp, ease, dotTexture, LIGHT_ONLY, roomEnv } from './kit.js';
import { SHOTS } from './shots.js';

const FOV = 30;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const rad = THREE.MathUtils.degToRad;
const deg = THREE.MathUtils.radToDeg;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const m1 = new THREE.Matrix4();
const c1 = new THREE.Color();
const sv = new THREE.Vector3();
const pv = new THREE.Vector3();
const pa = {};
// The phone's own orientation → a camera looking out of the back of it (as three's old DeviceOrientationControls).
const ZEE = new THREE.Vector3(0, 0, 1), UPY = new THREE.Vector3(0, 1, 0), mEuler = new THREE.Euler(), mq0 = new THREE.Quaternion(), mqYaw = new THREE.Quaternion();
const BACK = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));   // -90° about x: out of the back, not the top
function phoneQuat(q, alpha, beta, gamma, orient) {
  mEuler.set(beta, alpha, -gamma, 'YXZ');
  q.setFromEuler(mEuler).multiply(BACK).multiply(mq0.setFromAxisAngle(ZEE, -orient));
  return q;
}

// How hot the highlights run, everywhere at once: the glow, the streaks, and how far a lit surface may climb
// toward white. 1 is as each shot asks; lower turns all of them down together.
const HIGHLIGHTS = 0.7;

// The look every shot starts from; a shot's `lens` overrides what it needs.
/** How long the light takes to leave when one shot gives way to another. */
export const DIP = 0.55;
const LENS = {
  range: 3.2, near: 3.2, focus: 0, bloom: 0.5, streak: 0.42, threshold: 0.62, exposure: 0.9,
  tilt: 0, tiltY: 0.5, tiltBand: 0.12, fog: 0.03, haze: 1, dust: 1, par: 2.2,
  env: 1,          // how much of the room the metal reflects
};

// Angles: other ways to look at whatever is on stage (the menu's "Angle"). The shot still directs: its own framing
// is taken as it is, every frame, and then turned: round it, above it, low beside it, close on it, canted. So every
// angle works on every shot, the shot's own moves still play under it, and going from one angle to another is one
// glide of the lens (see camStep). `f` is a framing { at, az, el, roll, box, shift, focus }; `t` the stage's time.
export const ANGLES = {
  cinema: null,                                                                  // the director's cut
  // Round it, in a long slow arc and back: never so far that a set is seen from behind, where it was not built to be.
  orbit: (f, t) => { f.az += Math.sin(t * 0.3) * 52; f.el = f.el * 0.5 + 6 + Math.sin(t * 0.21 + 1) * 3; },
  overhead: (f) => { f.el = 66; f.az *= 0.25; f.roll = 0; f.box = [f.box[0] * 1.1, f.box[1] * 1.1]; f.shift = [f.shift[0] * 0.5, f.shift[1] * 0.5]; },
  low: (f, t, S) => { f.el = S.lowest(f, -7); f.az += 12; f.box = [f.box[0] * 0.94, f.box[1] * 0.94]; },
  macro: (f, t) => { f.box = [f.box[0] * 0.5, f.box[1] * 0.5]; f.az += Math.sin(t * 0.22) * 10; f.el += 3; f.shift = [f.shift[0] * 0.4, f.shift[1] * 0.4]; },
  tilt: (f) => { f.roll += 9; f.az += 18; f.el += 5; },
};
// (`cinema`, the reel as it was cut, is the one to come back to: the menu and Ask call it Default.)
export const ANGLE_NAMES = [['cinema', 'Default'], ['orbit', 'Orbit'], ['overhead', 'Overhead'], ['low', 'Low'], ['macro', 'Macro'], ['tilt', 'Tilt']];
const turn = (d) => ((((d + 180) % 360) + 360) % 360) - 180;                     // the short way round, in degrees

// Spatial mode (WebXR / look-around preview): one unit becomes 30 cm and the
// set stands 3 m in front of the viewer.
const SPATIAL = { scale: 0.3, origin: [0, 1.35, -3.0], eye: 1.5 };
// Where you sit in Spatial (the menu's "Seat"): how big the set is and where it stands, seen from the eye. The set
// glides from one to the next, and the flat preview turns its look to meet it (`pitch`, radians; a headset looks
// where the head does). `words`: how much larger the floating words are drawn, so they still read on a small set.
export const SEATS = {
  front: { scale: 0.3, origin: [0, 1.35, -3.0], pitch: 0, words: 1 },             // front row: the set at arm's length
  table: { scale: 0.13, origin: [0, 0.82, -1.25], pitch: -0.3, words: 1.7 },      // tabletop: the year as a model, looked down on
  inside: { scale: 0.72, origin: [0, 0.15, -5.4], pitch: 0.16, words: 0.8 },      // inside: it towers over you
  balcony: { scale: 0.3, origin: [0, -1.0, -4.4], pitch: -0.4, words: 1.15 },     // the balcony: from above and further back
};
export const SEAT_NAMES = [['front', 'Front row'], ['table', 'Tabletop'], ['inside', 'Inside'], ['balcony', 'Balcony']];

// ---------------------------------------------------------------- atmosphere

const BEAM_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

// The shaft of light: brightest where you look through the most haze (the
// middle of the cone), fading at its edges and toward the floor, with slow
// streaks drifting through it.
const BEAM_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uPower;
uniform float uTime;
float hash(float n){ return fract(sin(n) * 43758.5453); }
float noise(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(i), hash(i + 1.), f); }
void main(){
  float thick = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
  float d = 1. - vUv.y;                                  // 0 at the lamp, 1 at the far end
  float along = smoothstep(0., .03, d) * pow(clamp(1. - d, 0., 1.), 1.4);
  float a = vUv.x * 6.2831853;
  float streak = .62 + .38 * noise(a * 5. + uTime * .16) * noise(a * 13. - uTime * .11 + 4.);
  gl_FragColor = vec4(max(uColor * thick * along * streak * uPower, 0.), 0.);
}`;

const DUST_VERT = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uSize;
uniform vec3 uKey;      // where the light is
uniform vec3 uAxis;     // which way it points
uniform float uCos;     // half-angle of its cone
varying float vLit;
void main(){
  vec3 p = position;
  p.x += sin(uTime * .21 + aSeed * 40.) * .35;
  p.y += mod(uTime * (.05 + aSeed * .09) + aSeed * 30., 14.) - 7.;
  p.z += cos(uTime * .17 + aSeed * 23.) * .35;
  vec4 wp = modelMatrix * vec4(p, 1.);
  vec3 d = wp.xyz - uKey;
  float c = dot(normalize(d), uAxis);
  // Motes only show where the light catches them.
  vLit = smoothstep(uCos - .05, uCos + .03, c) * (.55 + .45 * sin(uTime * (1.5 + aSeed * 3.) + aSeed * 90.));
  vec4 mv = viewMatrix * wp;
  gl_PointSize = uSize * (.5 + aSeed) / max(.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const DUST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uPower;
varying float vLit;
void main(){
  float a = texture2D(uMap, gl_PointCoord).a;
  gl_FragColor = vec4(uColor * a * (vLit * uPower + .02 * uPower), 0.);
}`;

// ---------------------------------------------------------------- stage

export class CardScene {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.reduced = !!opts.reduced;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const mem = navigator.deviceMemory || 8;
    const N = (this.N = opts.count || (coarse ? (mem <= 4 ? 240 : 340) : 460));
    // Phones render at up to 2x (1.5x on small-memory devices); more than that costs frames, not sharpness.
    this.dpr = Math.min(window.devicePixelRatio || 1, coarse && mem <= 4 ? 1.5 : 2);
    this.listeners = {};

    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: true, powerPreference: 'high-performance',
    }));
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.localClippingEnabled = true;

    this.post = null;
    if (opts.fx !== false) {
      // Four samples a pixel everywhere: a phone's GPU resolves them in its own tile memory, so the cost is small,
      // and two left every edge of a card in motion visibly stepped. (Two on a phone short of memory.)
      try { this.post = new Post(r, { lite: coarse, samples: coarse && mem <= 4 ? 2 : 4 }); } catch (err) { console.info('[slashed] cinematic pass unavailable:', err.message); }
    }
    this.look = { ...LENS, fade: 0, time: 0 };
    this.lens = { ...LENS };
    this.fade = 0;
    this.dip = DIP;                 // how long the light takes to leave on a cut
    this.wait = 0;                  // and how long the picture is kept up before it starts to (go)

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x030303, LENS.fog);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
    this.camPos = new THREE.Vector3(0, 0, 14);
    this.camLook = new THREE.Vector3();
    this.camDist = 14;
    this.cam = null;
    this.par = { x: 0, y: 0 };

    this.env = this.makeEnv();
    this.scene.environment = this.env;

    this.world = new THREE.Group();
    this.scene.add(this.world);

    // One hard light from above. Everything else is spill.
    const key = (this.key = new THREE.SpotLight(0xf1f4ff, 260, 0, 0.3, 1, 1.3));
    key.castShadow = true;
    key.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.012;
    key.shadow.camera.near = 2; key.shadow.camera.far = 60;
    this.world.add(key, key.target);
    const rim = (this.rim = new THREE.DirectionalLight(0xc8d5ee, 0.9));
    rim.position.set(6, 3, -9);
    const fill = (this.fill = new THREE.DirectionalLight(0x93a4c4, 0.1));
    fill.position.set(-6, 1, 8);
    this.world.add(rim, fill, new THREE.AmbientLight(0x12141a, 0.2));
    // A small warm light any shot can borrow. It exists from the start so that
    // switching it on never forces the shaders to rebuild mid-reel.
    this.spark = new THREE.PointLight(0xcfdaf0, 0, 7, 1.5);
    this.world.add(this.spark);

    // The floor only shows where the light lands on it. Past the pool of light it thins to nothing, and what is seen
    // beyond it is the dunes behind the stage (the same way Story's ground gives out, rails.js `land`): a disc of
    // unit radius, centred and sized on the pool by `light()`.
    const fade = document.createElement('canvas');
    fade.width = fade.height = 256;
    const fg = fade.getContext('2d'), grad = fg.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, '#fff'); grad.addColorStop(0.46, '#fff'); grad.addColorStop(0.68, '#666'); grad.addColorStop(0.87, '#141414'); grad.addColorStop(1, '#000');
    fg.fillStyle = grad; fg.fillRect(0, 0, 256, 256);
    this.floor = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshStandardMaterial({ color: 0x090909, roughness: 0.6, metalness: 0.0, envMapIntensity: 0.1, alphaMap: new THREE.CanvasTexture(fade), transparent: true }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.floor.renderOrder = -1;                             // first of what is see-through: everything stands on it
    this.floor.scale.setScalar(120);
    this.floor.visible = false;
    this.world.add(this.floor);

    this.makeAir();

    // The card: one slab, three baked maps.
    const geo = (this.geo = cardGeometry());
    const aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    const loader = new THREE.TextureLoader();
    // Each map says when it is in (`maps`, for the loader: main.js). One that fails is let go: the card is drawn
    // without it rather than the page waiting for ever.
    this.maps = [];
    const map = (name, srgb) => {
      let t;
      this.maps.push(new Promise((ok) => { t = loader.load(CARD.maps + name, () => ok(true), undefined, () => ok(false)); }));
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = aniso;
      return t;
    };
    const orm = map('orm.png', false);
    const face = new THREE.MeshStandardMaterial({
      map: map('color.png', true),
      normalMap: map('normal.png', false),
      // R = cavity shading, G = roughness, B = metalness — all from the asset.
      aoMap: orm, roughnessMap: orm, metalnessMap: orm,
      metalness: 1, roughness: 1, envMapIntensity: 0.85,
    });
    // The printing (the Slash mark, the chip, VISA) is baked a touch more polished than the face around it, and a
    // polished patch in a dark room mirrors the dark: it came out black ink on a silver card. Nothing on the face is
    // let be glassier than the face itself, so the printing reads as what it is, silver cut into silver, shown by its
    // relief (the normal map) and its shading (the cavity map) rather than by going black.
    face.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = max(roughnessFactor, 0.33);');
    };
    face.customProgramCacheKey = () => 'slashed-card-face-1';
    // The edge is satin, not polished. A polished one (it was 0.26) mirrors the key lamp along a hair-thin
    // line of the rounded top edge, thousands of times brighter than the face beside it, and the glow
    // from that line then sits in the air above the card instead of on it.
    const edge = new THREE.MeshStandardMaterial({ color: 0xc4c6cb, metalness: 1, roughness: 0.6, envMapIntensity: 0.9 });
    this.cardMats = [face, edge];

    this.cards = new THREE.InstancedMesh(geo, this.cardMats, N);
    this.cards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cards.frustumCulled = false;
    this.cards.castShadow = true;
    this.cards.receiveShadow = true;
    this.world.add(this.cards);
    this.P = []; this.Q = [];
    this.S = new Float32Array(N);       // scale; 0 = not on stage
    this.G = new Float32Array(N);       // glow: how much extra light the card gives off
    for (let i = 0; i < N; i++) {
      this.P.push(new THREE.Vector3());
      this.Q.push(new THREE.Quaternion());
      this.cards.setColorAt(i, c1.setRGB(1, 1, 1));
    }
    this.cards.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.used = 0;

    // The hero: the same card on its own, with room to carry props.
    this.heroRig = new THREE.Group();
    this.hero = new THREE.Mesh(geo, this.cardMats);
    this.hero.castShadow = true;
    this.hero.receiveShadow = true;
    this.heroRig.add(this.hero);
    this.heroRig.visible = false;
    this.world.add(this.heroRig);
    // A handle on the hero for the viewer's hand: drag to turn, let go to settle.
    this.grab = { rx: 0, ry: 0, vx: 0, vy: 0, on: false };
    this.angleName = 'cinema'; this.angleFrom = 'cinema'; this.angleT = 1;   // see ANGLES

    this.time = 0; this.el = 0;
    this.shot = null; this.shotName = null; this.pending = null; this.state = {};
    this.meter = 0;                    // 0…1: how far the current shot's count has got
    this.avg = 1 / 60; this.frames = 0;

    // Pointer, in normalised device coordinates.
    this.ptr = { x: 0, y: 0, vx: 0, vy: 0, down: false, on: false, touch: false, t: 0, px: 0, py: 0 };
    this.ray = new THREE.Ray();                      // in the set's own space (inside `world`), as the shots think
    this.caster = new THREE.Raycaster();             // …and in the room's, for anything that walks the scene graph
    this.worldInv = new THREE.Matrix4();             // the room → the set (identity unless Spatial has moved the set)
    this.inputOn = true;

    // Spatial state
    this.spatial = false;
    this.sky = null; this.caption = null; this.capSpec = null;
    this.yaw = 0; this.yawT = 0; this.pitch = 0; this.pitchT = 0;

    this.bind();
    this.resize();
  }

  // ------------------------------------------------------------ events

  on(name, fn) { (this.listeners[name] || (this.listeners[name] = [])).push(fn); }
  emit(name, data) { (this.listeners[name] || []).forEach((fn) => fn(data)); }

  bind() {
    const toNdc = (e) => {
      const r = this.canvas.getBoundingClientRect();
      const w = r.width || window.innerWidth, h = r.height || window.innerHeight;
      return [((e.clientX - r.left) / w) * 2 - 1, -(((e.clientY - r.top) / h) * 2 - 1)];
    };
    this.onMove = (e) => {
      if (!this.inputOn) return;
      const p = this.ptr;
      const [x, y] = toNdc(e);
      const now = performance.now();
      const dt = Math.max(1, now - p.t) / 1000;
      const dx = x - p.x, dy = y - p.y;
      if (p.on) { p.vx = lerp(p.vx, dx / dt, 0.5); p.vy = lerp(p.vy, dy / dt, 0.5); }
      p.x = x; p.y = y; p.px = e.clientX; p.py = e.clientY; p.t = now; p.on = true;
      p.touch = e.pointerType === 'touch';
      if (this.spatial && !this.flying) {
        // In the flat spatial preview, dragging looks around.
        if (p.down) { this.yawT += dx * 1.2; this.pitchT = clamp(this.pitchT - dy * 0.8, -1.2, 1.2); }
        return;
      }
      if (this.shot && this.shot.move) this.shot.move(this, dx, dy, e);
      if (p.down && this.shot && this.shot.drag) this.shot.drag(this, dx, dy, e);
    };
    this.onDown = (e) => {
      if (!this.inputOn) return;
      const p = this.ptr;
      [p.x, p.y] = toNdc(e);
      p.px = e.clientX; p.py = e.clientY;
      p.down = true; p.on = true; p.vx = p.vy = 0; p.t = performance.now();
      p.touch = e.pointerType === 'touch';
      this.updateRay();
      if (!this.spatial && this.shot && this.shot.down) this.shot.down(this, e);
    };
    this.onUp = (e) => {
      const p = this.ptr;
      if (!p.down) return;
      p.down = false;
      if (e.pointerType === 'touch') p.on = false;   // a lifted finger is not hovering
      if (!this.spatial && this.shot && this.shot.up) this.shot.up(this, e);
    };
    this.onLeave = () => { this.ptr.on = false; };
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerdown', this.onDown, { passive: true });
    window.addEventListener('pointerup', this.onUp, { passive: true });
    window.addEventListener('pointercancel', this.onUp, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onLeave, { passive: true });
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize, { passive: true });
  }

  /** A tap at client coordinates. Returns true when something on stage took it. */
  tapAt(cx, cy) {
    // (In Spatial too: there a drag looks round, and a tap is for the things in front of you.)
    if (this.flying || !this.shot || !this.shot.tap || this.pending) return false;
    this.rayAt(cx, cy);
    this.shot.update(this, 0, this.el);          // let the shot see where the tap landed before it answers
    if (this.shot.tap(this)) return true;
    // A tap anywhere else on the design takes it too: someone touching the globe, the tower or a card means to touch
    // it, not to go on. It answers as it can (`poke`: the globe turns a little under the finger), and the chapter
    // waits. Only a tap on the empty room goes on.
    if (!this.onDesign()) return false;
    if (this.shot.poke) this.shot.poke(this);
    return true;
  }

  /**
   * Whether the ray (`updateRay`) meets the design itself within `root` (the whole world unless told): a solid thing
   * that is showing, not the floor, the shaft of light, the dust or anything that is only glow.
   */
  onDesign(root = this.world) {
    for (const h of this.caster.intersectObject(root, true)) {
      const o = h.object, m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!o.isMesh || o === this.floor || o === this.beam || o.userData.backdrop || !m || m.visible === false) continue;
      if (m.blending === THREE.AdditiveBlending || (m.transparent && (m.opacity < 0.08 || m.depthWrite === false))) continue;
      let p = o, shown = true;
      while (p) { if (!p.visible) { shown = false; break; } p = p.parent; }
      if (shown) return true;
    }
    return false;
  }

  /** Aim the pointer's ray through a point of the window (client coordinates). */
  rayAt(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    this.ptr.x = ((cx - r.left) / (r.width || 1)) * 2 - 1;
    this.ptr.y = -(((cy - r.top) / (r.height || 1)) * 2 - 1);
    this.updateRay();
  }

  updateRay() {
    this.caster.setFromCamera(this.ptr, this.camera);
    this.ray.copy(this.caster.ray);
    // In Spatial the set is smaller and stands away from the eye (SEATS): the shots place everything in the set's own
    // units, so the ray is carried into them. (Anything that finds itself through its world matrix takes this back
    // out with `local`.) Outside Spatial the set is where the room is, and nothing changes.
    if (this.spatial) {
      this.world.updateMatrixWorld();
      this.worldInv.copy(this.world.matrixWorld).invert();
      this.ray.applyMatrix4(this.worldInv);
    } else this.worldInv.identity();
    this.hotCard = undefined;
  }

  /** A world matrix (`m`, changed in place) as it stands inside the set, the space `ray` is in. */
  local(m) { return m.premultiply(this.worldInv); }

  /** Index of the card under the pointer, or -1. Worked out once per frame. */
  pickCard() {
    if (this.hotCard !== undefined) return this.hotCard;
    let best = -1, bt = Infinity;
    if (this.ptr.on) {
      const o = this.ray.origin, d = this.ray.direction;
      const hw = CARD.w / 2, hh = CARD.h / 2;
      for (let i = 0; i < this.used; i++) {
        const s = this.S[i];
        if (s < 0.05) continue;
        q1.copy(this.Q[i]).invert();
        v1.copy(o).sub(this.P[i]).applyQuaternion(q1);
        v2.copy(d).applyQuaternion(q1);
        if (Math.abs(v2.z) < 1e-5) continue;
        const t = -v1.z / v2.z;
        if (t <= 0 || t >= bt) continue;
        const x = v1.x + v2.x * t, y = v1.y + v2.y * t;
        // A little generosity so thin, edge-on cards can still be caught.
        if (Math.abs(x) <= hw * s + 0.04 && Math.abs(y) <= hh * s + 0.04) { bt = t; best = i; }
      }
    }
    return (this.hotCard = best);
  }

  /** Where the pointer meets the hero card, in card units; null when it misses. */
  pickHero(out = v3) {
    if (!this.heroRig.visible || !this.ptr.on) return null;
    this.hero.updateWorldMatrix(true, false);
    m1.copy(this.hero.matrixWorld).premultiply(this.worldInv).invert();
    v1.copy(this.ray.origin).applyMatrix4(m1);
    v2.copy(this.ray.direction).transformDirection(m1);
    if (Math.abs(v2.z) < 1e-5) return null;
    const t = -v1.z / v2.z;
    if (t <= 0) return null;
    out.set(v1.x + v2.x * t, v1.y + v2.y * t, 0);
    return Math.abs(out.x) <= CARD.w / 2 + 0.05 && Math.abs(out.y) <= CARD.h / 2 + 0.05 ? out : null;
  }

  /** Where the pointer's ray meets a plane (world space). */
  rayPlane(normal, constant, out = v3) {
    const dn = this.ray.direction.dot(normal);
    if (Math.abs(dn) < 1e-5) return null;
    const t = -(this.ray.origin.dot(normal) + constant) / dn;
    return t > 0 ? out.copy(this.ray.direction).multiplyScalar(t).add(this.ray.origin) : null;
  }

  // ------------------------------------------------------------ set dressing

  /** What the metal reflects: see `roomEnv` in kit.js. */
  makeEnv() { return roomEnv(this.renderer); }

  makeAir() {
    // The visible shaft.
    const cone = new THREE.CylinderGeometry(0.02, 1, 1, 56, 1, true);
    cone.translate(0, -0.5, 0);                       // apex at the origin, opening downward
    this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0xcfdaf0) }, uPower: { value: 0.22 }, uTime: { value: 0 } },
      // One pass: three.js draws what is see-through and two-sided twice, back faces then front, re-resolving
      // its program between them, every frame. Light that only adds comes out the same in any order.
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, ...LIGHT_ONLY,
    }));
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 4;
    this.world.add(this.beam);

    // Dust that only exists inside the light.
    const n = 700;
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (rnd(i, 91) - 0.5) * 16;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = (rnd(i, 93) - 0.5) * 16;
      seed[i] = rnd(i, 94);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
      uniforms: {
        uMap: { value: dotTexture() }, uColor: { value: new THREE.Color(0xd9e1f0) }, uPower: { value: 1.6 },
        uTime: { value: 0 }, uSize: { value: 60 },
        uKey: { value: new THREE.Vector3() }, uAxis: { value: new THREE.Vector3(0, -1, 0) }, uCos: { value: 0.95 },
      },
      transparent: true, depthWrite: false, fog: false, ...LIGHT_ONLY,
    }));
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.world.add(this.dust);
  }

  /**
   * Aim the key light. `from` and `at` are points; `angle` is the half-angle of
   * the cone in degrees; `power` its brightness; `haze` how visible the shaft is.
   */
  light({ from = [0, 12, 2], at = [0, 0, 0], angle = 17, power = 260, haze = 1, rim = 0.9, rimFrom = [6, 3, -9], fill = 0.1 } = {}) {
    this.key.position.fromArray(from);
    this.key.target.position.fromArray(at);
    this.key.angle = rad(angle);
    this.key.intensity = power;
    this.rim.intensity = rim;
    this.rim.position.fromArray(rimFrom);
    this.fill.intensity = fill;
    this.hazeK = haze;
    // Fit the shaft to the light.
    v1.fromArray(at).sub(this.key.position);
    const len = v1.length() + 6;
    this.beam.position.copy(this.key.position);
    this.beam.quaternion.setFromUnitVectors(v2.set(0, -1, 0), v1.normalize());
    const rEnd = Math.tan(rad(angle) * 0.74) * len;        // the bright core of the cone, not its whole spread
    this.beam.scale.set(rEnd, len, rEnd);
    const u = this.dust.material.uniforms;
    u.uKey.value.copy(this.key.position);
    u.uAxis.value.copy(v1);
    u.uCos.value = Math.cos(rad(angle));
    this.dust.position.fromArray(at);
    // The floor goes as far as the light does, and a little further: centred under where the cone lands, solid
    // across the pool and gone not far beyond its edge.
    const pool = this.key.position.distanceTo(v2.fromArray(at)) * Math.tan(rad(angle));
    this.floor.position.x = at[0]; this.floor.position.z = at[2];
    this.floor.scale.setScalar(Math.max(4, pool * 1.9));
  }

  /** Put the floor at height `y`, or take it away with `null`. */
  floorAt(y) {
    this.floor.visible = y !== null;
    if (y !== null) this.floor.position.y = y;
  }

  // ------------------------------------------------------------ cards

  /** Stand card `i` somewhere. */
  put(i, x, y, z, q, s = 1) {
    this.P[i].set(x, y, z);
    this.Q[i].copy(q);
    this.S[i] = s;
  }

  /** How many cards this shot uses; the rest leave the stage. */
  use(n) {
    n = Math.min(n, this.N);
    for (let i = n; i < this.used; i++) { this.S[i] = 0; this.G[i] = 0; }
    this.used = n;
    this.cards.count = Math.max(1, n);
    return n;
  }

  flush() {
    const n = this.used;
    for (let i = 0; i < n; i++) {
      const s = this.S[i];
      sv.set(s, s, s);
      m1.compose(this.P[i], this.Q[i], sv);
      this.cards.setMatrixAt(i, m1);
      const g = 1 + this.G[i];
      this.cards.setColorAt(i, c1.setRGB(g * (1 - 0.1 * Math.min(1, this.G[i])), g * (1 - 0.05 * Math.min(1, this.G[i])), g));
    }
    this.cards.visible = n > 0;
    this.cards.instanceMatrix.needsUpdate = true;
    this.cards.instanceColor.needsUpdate = true;
  }

  /** Bring the hero card on (or take it off). */
  heroOn(on = true) {
    this.heroRig.visible = on;
    if (on) {
      this.heroRig.position.set(0, 0, 0);
      this.heroRig.quaternion.identity();
      this.heroRig.scale.setScalar(1);
      this.hero.position.set(0, 0, 0);
      this.hero.quaternion.identity();
      this.hero.scale.setScalar(1);
      this.grab.rx = this.grab.ry = this.grab.vx = this.grab.vy = 0;
    }
  }

  /**
   * The hero's response to a hand: while dragged it turns with the pointer;
   * let go and it swings back with a little overshoot. Returns the offsets.
   */
  grabStep(dt, { spring = 26, friction = 5.5, hover = 0.16 } = {}) {
    const g = this.grab;
    if (!g.on) {
      g.vx += -g.rx * spring * dt; g.vy += -g.ry * spring * dt;
      g.vx *= Math.exp(-friction * dt); g.vy *= Math.exp(-friction * dt);
      g.rx += g.vx * dt; g.ry += g.vy * dt;
    }
    // Hovering leans the card toward the pointer.
    const hx = this.ptr.on && !this.ptr.touch ? -this.ptr.y * hover : 0;
    const hy = this.ptr.on && !this.ptr.touch ? this.ptr.x * hover * 1.4 : 0;
    g.hx = lerp(g.hx || 0, hx, damp(6, dt));
    g.hy = lerp(g.hy || 0, hy, damp(6, dt));
    return g;
  }

  grabDrag(dx, dy) {
    const g = this.grab;
    if (!g.on) return;
    g.ry += dx * 2.4; g.rx -= dy * 1.6;
    g.vx = -dy * 1.6 * 30; g.vy = dx * 2.4 * 30;
    g.rx = clamp(g.rx, -1.1, 1.1);
  }

  // ------------------------------------------------------------ shots

  /**
   * Cut to a shot. The stage dips to black first if something is playing. `wait` keeps the picture up that long
   * before the dip starts (the reel: its words leave first, and the picture follows them down).
   */
  go(name, params = {}, wait = 0) {
    if (!SHOTS[name]) return;
    const fresh = !this.pending;
    this.pending = { name, params };
    if (!this.shot || this.spatial) { this.cut(); return; }
    if (fresh) {
      // (Asked again while it waits or dips, the cut keeps the countdown it has: pressing on cannot hold it up.)
      this.wait = Math.max(0, wait);
      // The dip starts from however bright the picture is now: a cut asked for while the last one is still coming
      // up goes down from there, without a step in the light.
      this.fade = 0.5 - Math.sin(Math.asin(1 - 2 * clamp(this.look.fade, 0, 1)) / 3);
    }
  }

  /**
   * The stage has been out of sight (the overview): whatever it last drew is stale. Start from black, so the
   * next shot fades up out of the dark instead of the old one flashing first.
   */
  dark() { this.fade = 0; this.look.fade = 0; }

  /**
   * Everything the stage will be asked to show, made once while the loader is up (main.js), so that no shot has
   * anything left to make the first time it comes on: each is set up, every program it can draw with is compiled
   * (side by side, where the browser can: KHR_parallel_shader_compile), every picture it carries is sent to the GPU,
   * and one frame of it is drawn in the dark. `list` is [name, params] pairs; `step(k)` hears how far it has got
   * (0 … 1). The stage is left dark with the last of them set up: the caller cuts to whatever comes first.
   * (Programs are compiled for where they will really be drawn: into the cinematic pass's buffer, in linear light
   * and without a tone map, when that pass is on. Compiled for the canvas instead, they would not be the ones used.
   * Hidden objects are compiled too (`compile` walks the whole scene); only lights must be left as they are, since
   * how many there are is part of every program.)
   */
  async warm(list, step = () => {}) {
    const r = this.renderer, target = this.post && this.post.enabled ? this.post.rtScene : null;
    const breathe = () => new Promise((ok) => { const t = setTimeout(ok, 60); requestAnimationFrame(() => { clearTimeout(t); ok(); }); });
    const weight = (n) => (n === 'rails' ? 6 : 1);                     // Story's world is most of the work
    const total = list.reduce((a, [n]) => a + weight(n), 0) || 1;
    let done = 0;
    this.warming = true;
    for (const [name, params] of list) {
      if (!SHOTS[name]) continue;
      try {
        this.pending = { name, params: { ...params, warm: true } };
        this.cut();
        if (this.shot.update) this.shot.update(this, 0, 0);      // placed, but not a moment older than made
        this.flush();
        this.camStep(0, true);
        this.applyCam();
        r.setRenderTarget(target);
        await r.compileAsync(this.scene, this.camera);
        r.setRenderTarget(null);
        const pics = new Set();
        this.scene.traverse((o) => {
          if (!o.material) return;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            for (const k in m) { const v = m[k]; if (v && v.isTexture) pics.add(v); }
            if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) pics.add(v); }
          }
        });
        // (Printed paper seen edge-on, the ground of Story above all, keeps its print sharp with some anisotropy.)
        for (const t of pics) {
          if (t.isRenderTargetTexture || !t.image || t.version <= 0) continue;
          if (t.generateMipmaps && t.anisotropy < 4) t.anisotropy = Math.min(4, r.capabilities.getMaxAnisotropy());
          r.initTexture(t);
        }
        // One frame of it in the dark, with everything in it shown and nothing left out for being off the frame: a
        // GPU makes the state it draws each thing with the first time it draws it, which on some takes as long as
        // the compile, so what is hidden for now, out of shot or not yet grown is drawn as well. Lights stay
        // exactly as they are (how many there are is part of every program).
        const lights = new Set(), shown = [], culled = [], dark = [];
        this.scene.traverseVisible((o) => { if (o.isLight) lights.add(o); });
        this.scene.traverse((o) => {
          if (o.isLight) { if (o.visible && !lights.has(o)) { o.visible = false; dark.push(o); } return; }
          if (!o.visible) { o.visible = true; shown.push(o); }
          if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
        });
        this.fade = 0; this.look.fade = 0;
        try { this.draw(); } finally {
          for (const o of shown) o.visible = false;
          for (const o of culled) o.frustumCulled = true;
          for (const o of dark) o.visible = true;
        }
      } catch (err) {
        r.setRenderTarget(null);
        console.warn('[slashed] could not make', name, 'ahead:', err);
      }
      done += weight(name);
      step(done / total);
      await breathe();
    }
    this.warming = false;
    this.fade = 0; this.look.fade = 0;
    this.lastT = 0; this.avg = 1 / 60; this.frames = 0;     // what the loader cost is not what the device can do
  }

  cut() {
    const { name, params } = this.pending;
    this.pending = null;
    if (this.shot && this.shot.exit) this.shot.exit(this);
    this.use(0);
    this.heroOn(false);
    this.floorAt(null);
    this.light();
    this.cards.receiveShadow = true;                    // a shot may turn this off for itself (the mix does)
    this.emit('probe', null);
    this.emit('focus', null);
    this.shot = SHOTS[name];
    this.shotName = name;
    this.state = {};
    this.el = 0;
    this.meter = 0;
    this.cam = null;
    this.lee = null;                                    // the new shot composes in the room its own words leave (banded)
    this.fadeIn = 0;                                    // a shot's setup may lengthen its own fade up (an arrival)
    this.lens = { ...LENS, ...(this.shot.lens || {}) };
    this.shot.setup(this, params);
    // A cut is a cut: the lens does not drift in from the last shot.
    for (const k of Object.keys(LENS)) this.look[k] = this.lens[k];
    this.par.x = this.par.y = 0;
    if (this.caption && this.spatial && this.capSpec) this.caption.set(this.capSpec, this.shot.caption || [0, 0, 0, 1]);
  }

  /**
   * Describe a camera move between two framings over `dur` seconds. A framing
   * is where to look (`at`), from which side (`az`, `el`, in degrees), and the
   * box of the set that has to fit in frame (`box`: width, height) — so the
   * same shot composes itself on a phone and on a wide screen. `shift` slides
   * the subject off-centre, as a fraction of the half-frame.
   */
  shoot(a, b = a, dur = 6, easing = ease.out) {
    this.cam = { a: { ...a }, b: { ...b }, dur, easing, t: 0 };
    this.camStep(0, true);
  }

  /**
   * On a wide screen the words take the bottom of the frame and height is what limits, so a subject framed the way
   * it is on a phone would stand in them. `above(lo, hi)` frames the band of the set between heights `lo` and `hi`
   * (world y) into the part of the screen the words leave free: `words`, fractions of the height from the top, set
   * by whoever lays the words out (story.js). Returns where to aim (`y`), the box height and the shift that do it,
   * or null on a tall screen (unless `tallToo`: a subject that must clear the words on a small phone as well) and
   * when nobody has said where the words are.
   */
  above(lo, hi, pad = 0.025, tallToo = false) {
    const r = this.words;
    if (!r || (this.aspect < 1.05 && !tallToo)) return null;
    const top = r.top + pad, bottom = r.bottom - pad;
    if (bottom - top < 0.2) return null;
    return { y: (lo + hi) / 2, h: (hi - lo) / (bottom - top), shift: 1 - (top + bottom) };
  }

  /**
   * A framing's `box` and `shift` are numbers somebody chose looking at one window; the words are sized by another
   * rule (the column, in styles.css), so on a window of another shape the subject can end up standing in them. A
   * framing that names a `band` [lo, hi, air, k] (heights on the set; `air` a fraction of the frame, 0.025 unless
   * given; `k`, for the other end of a move in or out: the stretch taken that many times its own height, about its
   * middle) is held to the room the words leave: where that stretch of the set already stands clear, the framing is
   * used as written; where it reaches into the words it is slid clear; and where the room is too short for it the
   * lens backs off until it fits, and it is centred there. It follows the words when they change (a longer line, a
   * bigger figure, a turned phone): `lee` is `words`, eased (camStep). With no words to mind, and in a frame lent
   * to a film, the framing is used as it is written.
   */
  banded(f) {
    const r = this.lee;
    if (!f.band || !r || this.lent) return f;
    const [l0, h0, air = 0.025, k = 1] = f.band;
    const rt = r.top + air, rb = r.bottom - air;
    if (rb - rt < 0.2) return f;
    const lo = (l0 + h0) / 2 - (k * (h0 - l0)) / 2, hi = lo + k * (h0 - l0);
    const sh = f.shift || [0, 0], need = (hi - lo) / (rb - rt);
    let bh = f.box[1], vis = Math.max(bh, f.box[0] / this.aspect), c = 0.5 - sh[1] / 2;   // c: how far down the frame `at` is
    if (need > vis) { bh = vis = need; c = (rt + rb) / 2 + ((lo + hi) / 2 - f.at[1]) / vis; }
    else {
      const top = c - (hi - f.at[1]) / vis, bot = c + (f.at[1] - lo) / vis;
      if (bot > rb) c += rb - bot; else if (top < rt) c += rt - top; else return f;
    }
    return { ...f, box: [f.box[0], bh], shift: [sh[0], 1 - 2 * c] };
  }

  /** Where on the set (a height, on the upright through x, z) a height on screen falls: `v` from the top, 0…1. */
  heightAt(v, x = 0, z = 0) {
    const want = v * this.h_;
    let y0 = 0, y1 = 1, s0 = this.project(x, y0, z, pa).y, s1 = this.project(x, y1, z, pa).y;
    for (let i = 0; i < 3 && Math.abs(s1 - s0) > 1e-3; i++) {     // (the lens looks a little down or up: not quite a straight rule)
      const y = y1 + ((want - s1) * (y1 - y0)) / (s1 - s0);
      y0 = y1; s0 = s1; y1 = y; s1 = this.project(x, y1, z, pa).y;
    }
    return y1;
  }

  framing(p) {
    const c = this.cam;
    const k = c.easing(clamp(p));
    const A = this.banded(c.a), B = this.banded(c.b);
    const mix = (key, d, i) => {
      const x = A[key] ?? d, y = B[key] ?? x;
      return i === undefined ? lerp(x, y, k) : lerp((A[key] || d)[i], (B[key] || A[key] || d)[i], k);
    };
    return {
      at: [mix('at', [0, 0, 0], 0), mix('at', [0, 0, 0], 1), mix('at', [0, 0, 0], 2)],
      az: mix('az', 0), el: mix('el', 0), roll: mix('roll', 0),
      box: [mix('box', [4, 6], 0), mix('box', [4, 6], 1)],
      shift: [mix('shift', [0, 0], 0), mix('shift', [0, 0], 1)],
      focus: mix('focus', 0),
    };
  }

  /** Turn a framing into a camera position. */
  place(f, out, parallax = true) {
    const par = parallax ? this.look.par : 0;
    const az = rad(f.az + this.par.x * par), el = rad(clamp(f.el - this.par.y * par * 0.6, -85, 85));
    const dir = v1.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const D = Math.max(f.box[1] / (2 * TAN), f.box[0] / (2 * TAN * this.aspect));
    const right = v2.crossVectors(AY, dir).normalize();
    const up = v3.crossVectors(dir, right);
    const half = D * TAN;
    out.look.fromArray(f.at).addScaledVector(up, -f.shift[1] * half).addScaledVector(right, -f.shift[0] * half * this.aspect);
    out.pos.copy(out.look).addScaledVector(dir, D);
    out.dist = D;
    out.roll = f.roll;
    return out;
  }

  camStep(dt, snap = false) {
    const c = this.cam;
    if (!c) return;
    c.t += dt;
    // The room the words leave follows them without a jump; a shot on its way out keeps the room it had.
    const said = this.words;
    if (!said) this.lee = null;
    else if (!this.lee) this.lee = { top: said.top, bottom: said.bottom };
    else if (!this.pending) {
      // (Sooner where the words are taking room than where they are giving it back.)
      const L = this.lee;
      L.top = lerp(L.top, said.top, damp(said.top > L.top ? 7 : 3, dt)); L.bottom = lerp(L.bottom, said.bottom, damp(said.bottom < L.bottom ? 7 : 3, dt));
    }
    let f = this.framing(c.dur > 0 ? c.t / c.dur : 1);
    if (this.angleName !== 'cinema' || this.angleT < 1) {
      // Another angle on the same shot; while one is being left for another the lens glides between the two.
      this.angleT = Math.min(1, this.angleT + dt / 1.6);
      const b = this.angled(f, this.angleName);
      if (this.angleT < 1) {
        const a = this.angled(f, this.angleFrom), k = ease.inOut(this.angleT);
        b.az = a.az + turn(b.az - a.az) * k; b.el = lerp(a.el, b.el, k); b.roll = lerp(a.roll, b.roll, k); b.focus = lerp(a.focus, b.focus, k);
        b.box = [lerp(a.box[0], b.box[0], k), lerp(a.box[1], b.box[1], k)];
        b.shift = [lerp(a.shift[0], b.shift[0], k), lerp(a.shift[1], b.shift[1], k)];
      }
      f = b;
    }
    const o = this.place(f, this.pose || (this.pose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), dist: 10, roll: 0 }));
    // A breath of handheld drift, so a locked-off frame is never quite still.
    const t = this.time, w = o.dist * 0.0016;
    o.pos.x += Math.sin(t * 0.43) * w + Math.sin(t * 0.71 + 2) * w * 0.5;
    o.pos.y += Math.sin(t * 0.37 + 1) * w + Math.sin(t * 0.83 + 4) * w * 0.4;
    this.camPos.copy(o.pos);
    this.camLook.copy(o.look);
    this.camDist = o.dist;
    this.camFocus = o.dist + f.focus;
    this.camRoll = o.roll;
    if (snap) this.applyCam();
  }

  /** The angles there are, as [id, label] pairs, for whoever offers them (story.js menuModel). */
  get angles() { return ANGLE_NAMES; }
  /** …and the seats in Spatial. */
  get seats() { return SEAT_NAMES; }

  /** Sit somewhere else in Spatial (a name from SEATS): the set glides there. */
  setSeat(name) {
    if (!SEATS[name]) return;
    this.seatName = name;
    this.pitchT = SEATS[name].pitch;
  }

  /** Look at the stage another way (a name from ANGLES); the lens glides there. */
  setAngle(name) {
    if (!(name in ANGLES) || name === this.angleName) return;
    this.angleFrom = this.angleName; this.angleName = name; this.angleT = 0;
  }

  /** A shot's framing as one of the ANGLES sees it (a copy: the shot's own is left alone). */
  angled(f, name) {
    const g = { at: f.at, az: f.az, el: f.el, roll: f.roll, box: [f.box[0], f.box[1]], shift: [f.shift[0], f.shift[1]], focus: f.focus };
    if (ANGLES[name]) ANGLES[name](g, this.time, this);
    return g;
  }

  /** The lowest the lens may look from (degrees, at most `want` below level) and still be above the floor. */
  lowest(f, want) {
    const D = Math.max(f.box[1] / (2 * TAN), f.box[0] / (2 * TAN * this.aspect));
    return Math.max(want, deg(Math.asin(clamp((0.35 - f.at[1]) / D, -1, 1))));
  }

  applyCam() {
    // Between shots the lens keeps travelling forward through the dip: in toward the subject on the way out, and
    // in from a little further back on the way in, so a cut reads as one move through the dark (`push`, see update).
    if (this.push) this.camera.position.copy(this.camLook).add(pv.copy(this.camPos).sub(this.camLook).multiplyScalar(1 - this.push));
    else this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    if (this.camRoll) this.camera.rotateZ(rad(this.camRoll));
    this.camera.updateMatrixWorld();
  }

  // ------------------------------------------------------------ frame

  update(dt) {
    this.time += dt;
    this.el += dt;
    const t = this.time;

    // If the device can't hold the frame rate, it gives up sharpness before motion: a quarter of a pixel at a time,
    // only after a couple of seconds that are all slow, and it takes it back once it has had room to spare for a
    // while. What a frame looks like is never touched (turning shadows off would rebuild every program on the
    // spot, a stall of its own), except as the very last resort on a device that cannot hold 40 a second even at
    // one pixel: the cinematic pass. Frames that build something are not counted (a cut, the first moments of a
    // shot, the loader): they say what the set cost to make, not what the device can draw.
    const now = performance.now();
    const real = (now - (this.lastT || now)) / 1000;
    this.lastT = now;
    const G = this.gov || (this.gov = { slow: 0, fast: 0, hold: 3, ceil: this.dpr, up: -1e9, low: 0 });
    if (real > 0 && real < 0.25) G.hold = Math.max(0, G.hold - real);
    if (real > 0 && real < 0.25 && !this.pending && this.el > 0.8 && !this.warming && !this.lent && !this.renderer.xr.isPresenting) {
      this.avg = this.avg * 0.94 + real * 0.06;
      this.frames++;
      G.slow = this.avg > 1 / 40 ? G.slow + 1 : 0;
      G.fast = this.avg < 1 / 56 ? G.fast + 1 : 0;
      if (G.slow > 110 && G.hold <= 0) {
        G.slow = 0; G.hold = 3;
        if (now - G.up < 30000) G.ceil = Math.max(1, this.dpr - 0.25);   // it went up and could not hold it: stay below
        if (this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.25); this.resize(); }
        else if (this.post && this.post.enabled && ++G.low >= 3) this.post.enabled = false;
      } else if (G.fast > 540 && G.hold <= 0 && this.dpr < G.ceil) {
        G.fast = 0; G.hold = 12; G.up = now;
        this.dpr = Math.min(G.ceil, this.dpr + 0.25);
        this.resize();
      }
    }

    // Cuts: down to black, swap the set, back up — and the lens moves forward the whole way through.
    const travel = !this.reduced && !this.spatial;
    if (this.pending) {
      if (this.wait > 0) this.wait -= dt; else this.fade -= dt / DIP;
      this.push = travel && this.shot ? 0.075 * ease.inOut(1 - Math.max(0, this.fade)) : 0;
      if (this.fade <= 0) { this.fade = 0; const had = !!this.shot; this.cut(); this.arriveT = had && travel ? 0 : null; }
    } else if (this.arriveT != null) {
      this.arriveT += dt;
      const a = Math.min(1, this.arriveT / 1.5);
      this.push = -0.055 * Math.pow(1 - a, 3);
      if (a >= 1) { this.arriveT = null; this.push = 0; }
    }
    if (!this.pending && this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / (this.fadeIn || (this.shot && this.shot.fadeIn) || 0.9));
    }

    const kp = damp(2.4, dt);
    const px = this.ptr.on && !this.ptr.touch && !this.lent ? this.ptr.x : 0;
    const py = this.ptr.on && !this.ptr.touch && !this.lent ? this.ptr.y : 0;
    this.par.x += (px - this.par.x) * kp;
    this.par.y += (py - this.par.y) * kp;

    if (this.spatial && !this.flying) {
      // The set glides to wherever the seat puts it.
      const seat = SEATS[this.seatName] || SEATS.front, ks = damp(2.6, dt);
      this.world.scale.setScalar(lerp(this.world.scale.x, seat.scale, ks));
      this.world.position.set(lerp(this.world.position.x, seat.origin[0], ks), lerp(this.world.position.y, seat.origin[1], ks), lerp(this.world.position.z, seat.origin[2], ks));
      this.caption.k = lerp(this.caption.k ?? 1, seat.words, ks);
      if (!this.renderer.xr.isPresenting) {
        // Once, on the way in, the view looks a little to one side and the other and comes back: that it can be
        // looked round is shown, not said. A hand on it (or a phone being moved) takes over at once.
        if (this.lookT != null) {
          this.lookT += dt;
          const k = (this.lookT - 0.9) / 3.6;
          if (k >= 1 || this.ptr.down || (this.motion && this.motion.has)) this.lookT = null;
          else if (k > 0) this.yawT = Math.sin(k * TAU) * Math.sin(k * Math.PI) * 0.26;
        }
        this.yaw += (this.yawT - this.yaw) * kp * 2;
        this.pitch += (this.pitchT - this.pitch) * kp * 2;
        this.camera.position.set(0, SPATIAL.eye, 0);
        const m = this.motion;
        if (m && m.has) {
          // A phone is a window: wherever it points, the view looks. Straight ahead is whichever way it faced when
          // the preview opened (only the heading is taken off; up and down stay true to the horizon), a drag still
          // turns the world round, and the view eases after the phone rather than snapping to every tremor.
          if (m.base == null) { mEuler.setFromQuaternion(m.q, 'YXZ'); m.base = mEuler.y; this.camera.quaternion.copy(m.q); }
          mqYaw.setFromAxisAngle(UPY, -m.base - this.yaw).multiply(m.q);
          this.camera.quaternion.slerp(mqYaw, 1 - Math.exp(-14 * dt));
        } else {
          this.camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ');
        }
        this.camera.updateMatrixWorld();
      }
      if (this.sky.visible) this.sky.userData.bake(this.renderer, t);
      this.caption.update(dt);
    } else {
      // (Flying in Spatial, flight.js: the shot flies the lens itself, under a sky of its own.)
      this.camStep(dt);
      this.applyCam();
    }
    this.applyRoom(dt);
    this.updateRay();

    if (this.shot) this.shot.update(this, dt, this.el);
    this.flush();

    // Lens and air ease toward what the shot asks for.
    const kl = damp(2.2, dt);
    const L = this.look, T = this.lens;
    const close = this.angleName === 'macro' && !this.spatial ? 0.5 : 1;   // close on it: the focus is thinner too
    for (const k of Object.keys(LENS)) L[k] += (T[k] * (k === 'range' || k === 'near' ? close : 1) - L[k]) * kl;
    L.focus = T.focus;
    // The dip is eased at both ends, both ways: the light lets go softly and reaches the dark softly, and it comes
    // back the same way with a longer tail. (`go` relies on the way down being a smoothstep: it inverts it.)
    const sm = this.fade * this.fade * (3 - 2 * this.fade);
    L.fade = this.pending ? sm : 1 - (1 - sm) * (1 - sm);
    L.time = t;
    this.scene.fog.density = this.spatial ? L.fog * 2.4 : L.fog;
    this.beam.material.uniforms.uTime.value = t;
    // Kept low: the shaft lies over the dunes behind as a veil, and too much of it flattens them.
    this.beam.material.uniforms.uPower.value = 0.055 * L.haze * (this.hazeK ?? 1);
    this.dust.material.uniforms.uTime.value = t;
    this.dust.material.uniforms.uPower.value = 1.7 * L.dust * (this.spatial ? 0.3 : 1);
    this.dust.material.uniforms.uSize.value = (this.h_ || 800) * this.dpr * 0.085;
    this.scene.environmentRotation.y = Math.sin(t * 0.06) * 0.35;
    this.scene.environmentIntensity = L.env;

    if (!this.blind) this.draw();                            // `blind`: time passes, nothing is painted
  }

  /**
   * Make room for something laid over the stage (the deep dive's panel, dive.js): the picture eases to `s` of its
   * size with its middle moved by (dx, dy) CSS pixels, dy up. `room()` gives the whole screen back. It is the lens
   * that moves (a view offset), so what the stage projects and what the pointer hits move with the picture.
   */
  room(dx = 0, dy = 0, s = 1) { this.roomT = { dx, dy, s }; }

  applyRoom(dt) {
    const T = this.roomT || { dx: 0, dy: 0, s: 1 };
    const N = this.roomNow || (this.roomNow = { dx: 0, dy: 0, s: 1 });
    const k = damp(3.4, dt);
    N.dx += (T.dx - N.dx) * k; N.dy += (T.dy - N.dy) * k; N.s += (T.s - N.s) * k;
    const W = this.w_, H = this.h_, cam = this.camera;
    if (this.lent || this.spatial || !W || !H || (Math.abs(N.dx) < 0.3 && Math.abs(N.dy) < 0.3 && Math.abs(N.s - 1) < 0.001)) {
      if (cam.view && cam.view.enabled) cam.clearViewOffset();
      return;
    }
    const FW = W * N.s, FH = H * N.s;
    cam.setViewOffset(FW, FH, FW / 2 - W / 2 - N.dx, FH / 2 - H / 2 + N.dy, W, H);
  }

  /** One frame to the canvas: through the cinematic pass when it is available. */
  draw() {
    if (this.post && this.post.enabled && !this.spatial) {
      const L = this.look;
      this.post.render(this.scene, this.camera, {
        focus: (this.camFocus || this.camDist) + L.focus, range: L.range, nearRange: L.near,
        // Bloom is a seasoning: only what is genuinely hot spills, so a lit card still reads as a card.
        bloom: L.bloom * 0.45 * HIGHLIGHTS, streak: L.streak * 0.3 * HIGHLIGHTS, shoulder: 1 - HIGHLIGHTS,
        threshold: L.threshold + 0.38, exposure: L.exposure,
        fade: L.fade, tilt: L.tilt, tiltY: L.tiltY, tiltBand: L.tiltBand, time: L.time,
      });
    } else {
      this.renderer.toneMappingExposure = 1.15 * (this.spatial ? 1 : this.look.fade);
      this.renderer.setRenderTarget(null);
      // In Spatial the set is drawn smaller or larger than the front row's (SEATS), which brings its lamps nearer
      // to it or takes them further off: their strength is corrected for the frame, by how they fall off, so a
      // tabletop set is not burnt out and one you stand inside is not left in the dark.
      // (Measured against a set a little over half life size: the front row itself was hot, its pool of light on
      // the floor burnt white from any seat that looks down on it.)
      const sk = this.spatial && !this.flying ? this.world.scale.x / 0.55 : 1;
      const k0 = this.key.intensity, s0 = this.spark.intensity;
      if (sk !== 1) { this.key.intensity = k0 * Math.pow(sk, this.key.decay); this.spark.intensity = s0 * Math.pow(sk, this.spark.decay); }
      this.renderer.render(this.scene, this.camera);
      if (sk !== 1) { this.key.intensity = k0; this.spark.intensity = s0; }
    }
  }

  /**
   * Lend the stage to something that draws it off screen at a size of its own (the share video of a chapter,
   * chapterloop.js). While it is lent the page's loop leaves it alone, it does not follow the pointer or shed
   * quality, and its own canvas is hidden: the borrower steps `update()` itself and copies the picture out.
   */
  lend(w, h) {
    if (!this.lent) { this.lent = { dpr: this.dpr }; this.canvas.style.visibility = 'hidden'; }
    this.dpr = 1;
    this.w_ = w; this.h_ = h;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    if (this.post) this.post.setSize(w, h);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  giveBack() {
    if (!this.lent) return;
    this.dpr = this.lent.dpr;
    this.lent = null;
    this.blind = false;
    this.canvas.style.visibility = '';
    this.resize();
  }

  resize() {
    if (this.renderer.xr.isPresenting) return; // the headset owns the framebuffer
    if (this.lent) return;                     // whoever has it set its size
    const w = this.canvas.clientWidth || window.innerWidth || 390;
    const h = this.canvas.clientHeight || window.innerHeight || 844;
    this.w_ = w; this.h_ = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    if (this.post) this.post.setSize(w * this.dpr, h * this.dpr);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /** A point on the set → CSS pixels, through the live camera. */
  project(x, y, z, out = {}) {
    v1.set(x, y, z).project(this.camera);
    out.x = (v1.x * 0.5 + 0.5) * this.w_;
    out.y = (-v1.y * 0.5 + 0.5) * this.h_;
    out.behind = v1.z > 1;
    return out;
  }

  // ------------------------------------------------------------ spatial

  /** Text for the floating caption panel (only shown in spatial mode). */
  setCaption(spec) {
    this.capSpec = spec;
    if (this.caption && this.spatial && this.shot) this.caption.set(spec, this.shot.caption || [0, 0, 0, 1]);
  }

  captionBig(text) {
    if (this.caption && this.spatial) this.caption.setBig(text);
  }

  /**
   * Step inside the set. With an XRSession this is a real immersive session
   * (Apple Vision Pro, Quest); with `null` it is a flat look-around preview
   * rendered from where the viewer would be standing.
   */
  async enterSpatial(session, { passthrough = false } = {}) {
    if (!this.sky) {
      const { createSky, Caption } = await import('./spatial.js');
      this.sky = createSky();
      this.scene.add(this.sky);
      this.caption = new Caption(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
      this.world.add(this.caption.mesh);
    }
    this.flatFov = this.camera.fov;
    this.spatial = true;
    this.fade = 1;
    this.seatName = 'front';
    this.world.scale.setScalar(SPATIAL.scale);
    this.world.position.fromArray(SPATIAL.origin);
    this.caption.k = 1;
    this.lookT = session ? null : 0;                           // the flat preview looks round once by itself, to show it can
    this.sky.visible = !passthrough;
    this.sky.position.set(0, SPATIAL.eye, 0);
    this.yaw = this.yawT = this.pitch = this.pitchT = 0;
    if (session) {
      this.renderer.xr.enabled = true;
      this.renderer.xr.setReferenceSpaceType('local-floor');
      await this.renderer.xr.setSession(session);
    } else {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * In the flat preview on a phone, look around by moving the phone. (On iPhone the permission has to be asked for
   * from the tap itself, before anything else: main.js does that and calls this once it is granted.)
   */
  followMotion(on) {
    if (this.motion) { removeEventListener('deviceorientation', this.motion.fn); this.motion = null; }
    if (!on) return;
    const m = (this.motion = { q: new THREE.Quaternion(), has: false, base: null, fn: null });
    const D = Math.PI / 180;
    m.fn = (e) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;   // a desk reports nulls once: nothing to follow
      const angle = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0);
      phoneQuat(m.q, e.alpha * D, e.beta * D, e.gamma * D, angle * D);
      m.has = true;
    };
    addEventListener('deviceorientation', m.fn);
  }

  exitSpatial() {
    if (!this.spatial) return;
    this.spatial = false;
    this.followMotion(false);
    this.renderer.xr.enabled = false;
    this.sky.visible = false;
    this.caption.alpha = 0;
    this.caption.mesh.visible = false;
    this.world.position.set(0, 0, 0);
    this.world.scale.setScalar(1);
    this.camera.fov = this.flatFov;
    this.camera.rotation.set(0, 0, 0);
    this.resize();
  }

  // ------------------------------------------------------------ stills

  /**
   * Render the card on its own to a 2D canvas (transparent background) for the
   * share poster. `dress(rig)` may add props to the card first and returns a
   * function that removes them again.
   */
  snapshot(w, h, { rx = -0.95, ry = 0.0, rz = -0.42, scale = 1.32, dress = null } = {}) {
    const r = this.renderer;
    if (r.xr.isPresenting) return null;
    if (!this.snap) {
      const sc = new THREE.Scene();
      sc.environment = this.env;
      sc.environmentIntensity = 1.5;
      const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
      cam.position.set(0, 0, 4.4);
      const rig = new THREE.Group();
      rig.add(new THREE.Mesh(this.geo, this.cardMats));
      const key = new THREE.DirectionalLight(0xf1f4ff, 3.2);
      key.position.set(-2, 5, 4);
      const rim = new THREE.DirectionalLight(0xc4d2ec, 2);
      rim.position.set(4, 2, -5);
      sc.add(rig, key, rim);
      this.snap = { sc, cam, rig };
    }
    const { sc, cam, rig } = this.snap;
    const undress = dress ? dress(rig) : null;
    r.setRenderTarget(null);
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    rig.rotation.set(rx, ry, rz);
    rig.scale.setScalar(scale);
    const shadows = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    r.toneMappingExposure = 1.1;
    r.render(sc, cam);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d').drawImage(r.domElement, 0, 0);
    if (undress) undress();
    // Put the stage back exactly as it was before the next paint.
    r.shadowMap.enabled = shadows;
    r.setPixelRatio(this.dpr);
    r.setSize(this.w_, this.h_, false);
    this.draw();
    return out;
  }

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    document.documentElement.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
