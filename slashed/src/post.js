// Cinematic finishing for the card stage.
//
// The cards are rendered once into a floating-point buffer, then a short chain
// of full-screen passes turns that into something that feels photographed:
//
//   1. Depth of field — cards away from the focal distance go soft, so the
//      stack of cards reads as deep space instead of a flat collage.
//   2. Bloom          — the light in this film comes off the cards: every
//      highlight spills, and the hottest ones throw a wide anamorphic streak.
//   3. Grade          — vignette, filmic tone curve, lens fringing, grain.
//
// It also owns the cut between chapters (`fade`), and a tilt-shift band for
// the miniature scenes that play out on a single card.
//
// The stage canvas stays transparent, so the dunes behind keep showing
// through and the glow adds light on top of it.
//
// Everything here is skipped inside a headset (the runtime owns the frame) and
// on devices without float render targets.

import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

// Shared: turn a depth-buffer value into a distance, and a distance into a
// blur amount (0 = in focus, 1 = fully soft).
const FOCUS = /* glsl */ `
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
uniform float uFocus;      // distance that is sharp
uniform float uRange;      // how quickly things soften behind it
uniform float uNearRange;  // ...and in front of it
float viewDist(vec2 uv){
  float d = texture2D(tDepth, uv).x;
  return (uNear * uFar) / (uFar - d * (uFar - uNear));
}
uniform float uTilt;       // 0 = lens blur only, 1 = strong tilt-shift
uniform float uTiltY;      // centre of the sharp band, 0 (bottom) … 1 (top)
uniform float uTiltBand;   // half-height of the sharp band
float softness(float dist){
  float far = smoothstep(uFocus + uRange * .35, uFocus + uRange * 1.7, dist);
  float near = 1. - smoothstep(uFocus - uNearRange * 1.6, uFocus - uNearRange * .4, dist);
  return max(far, near * .8);
}
float softAt(vec2 uv){
  float band = smoothstep(uTiltBand, uTiltBand + .24, abs(uv.y - uTiltY)) * uTilt;
  return max(softness(viewDist(uv)), band);
}`;

// Gathers a disc of samples. Each sample is weighted by how out-of-focus IT
// is, so sharp cards never smear into their surroundings; empty sky counts as
// fully soft, so blurred cards fade out naturally at their edges.
const BLUR_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uTexel;
uniform float uRadius;
${FOCUS}
#define TAPS 36
void main(){
  vec4 acc = vec4(0.);
  float wsum = 0.;
  for (int i = 0; i < TAPS; i++) {
    float fi = float(i);
    float r = sqrt((fi + .5) / float(TAPS));
    float a = fi * 2.39996323;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uRadius * uTexel;
    float w = softAt(uv) + .0005;
    vec4 c = texture2D(tColor, uv);
    // A glint off a card's polished edge can be thousands of times brighter than the card around it.
    // Along a silhouette, where a sample's colour is part card and its depth already sky, that one
    // sample is enough to print the whole disc of taps into the sky beside the card as a cluster of
    // dots. Nothing brighter than white is needed here (the glow is made from the sharp image), so a
    // sample is held to a little over it, keeping its colour.
    c.rgb *= min(1., 2.4 / max(max(c.r, max(c.g, c.b)), 1e-4));
    acc += c * w;
    wsum += w;
  }
  gl_FragColor = acc / wsum;
}`;

// A disc sampled at a few dozen points leaves a faint dot pattern on small
// bright details. One small tent filter over the result melts it away.
const SMOOTH_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uTexel;
void main(){
  vec2 o = uTexel * 1.35;
  vec4 c = texture2D(tColor, vUv) * 4.;
  c += (texture2D(tColor, vUv + vec2(o.x, 0.)) + texture2D(tColor, vUv - vec2(o.x, 0.))
      + texture2D(tColor, vUv + vec2(0., o.y)) + texture2D(tColor, vUv - vec2(0., o.y))) * 2.;
  c += texture2D(tColor, vUv + o) + texture2D(tColor, vUv - o)
     + texture2D(tColor, vUv + vec2(o.x, -o.y)) + texture2D(tColor, vUv + vec2(-o.x, o.y));
  gl_FragColor = c / 16.;
}`;

// Bloom, as a small pyramid: threshold while halving, halve twice more, then
// walk back up adding each level. Wide and smooth for very few samples.
const BRIGHT_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
void main(){
  vec3 c = texture2D(tColor, vUv).rgb * 4.;
  c += texture2D(tColor, vUv + uTexel * vec2(-1., -1.)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2( 1., -1.)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2(-1.,  1.)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2( 1.,  1.)).rgb;
  c /= 8.;
  float l = max(c.r, max(c.g, c.b));
  float soft = clamp(l - uThreshold + uKnee, 0., 2. * uKnee);
  soft = soft * soft / (4. * uKnee + 1e-4);
  float k = max(soft, l - uThreshold) / max(l, 1e-4);
  gl_FragColor = vec4(min(c * k, vec3(8.)), 1.);
}`;

const DOWN_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uTexel;
void main(){
  vec3 c = texture2D(tColor, vUv).rgb * 4.;
  c += texture2D(tColor, vUv + uTexel * vec2(-1., -1.)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2( 1., -1.)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2(-1.,  1.)).rgb;
  c += texture2D(tColor, vUv + uTexel * vec2( 1.,  1.)).rgb;
  gl_FragColor = vec4(c / 8., 1.);
}`;

const UP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;   // the smaller, blurrier level
uniform sampler2D tAdd;     // the level being rebuilt
uniform vec2 uTexel;        // texel of the smaller level
void main(){
  vec2 h = uTexel * .5;
  vec3 c = texture2D(tColor, vUv + vec2(-h.x * 2., 0.)).rgb;
  c += texture2D(tColor, vUv + vec2(-h.x, h.y)).rgb * 2.;
  c += texture2D(tColor, vUv + vec2(0., h.y * 2.)).rgb;
  c += texture2D(tColor, vUv + vec2(h.x, h.y)).rgb * 2.;
  c += texture2D(tColor, vUv + vec2(h.x * 2., 0.)).rgb;
  c += texture2D(tColor, vUv + vec2(h.x, -h.y)).rgb * 2.;
  c += texture2D(tColor, vUv + vec2(0., -h.y * 2.)).rgb;
  c += texture2D(tColor, vUv + vec2(-h.x, -h.y)).rgb * 2.;
  gl_FragColor = vec4(c / 12. + texture2D(tAdd, vUv).rgb, 1.);
}`;

// A wide horizontal smear of the highlights: the streak an anamorphic lens
// throws off a bright point. Run twice, the second pass much wider.
const STREAK_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uTexel;
uniform float uStep;
void main(){
  vec3 c = texture2D(tColor, vUv).rgb * .16;
  for (int i = 1; i <= 7; i++) {
    float f = float(i);
    float w = .16 * exp(-f * f / 18.);
    vec2 o = vec2(f * uStep * uTexel.x, 0.);
    c += (texture2D(tColor, vUv + o).rgb + texture2D(tColor, vUv - o).rgb) * w;
  }
  gl_FragColor = vec4(c, 1.);
}`;

// Puts it together and writes display-ready colour to the (transparent) canvas.
const FINAL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tBlur;
uniform sampler2D tBloom;
uniform sampler2D tStreak;
uniform float uBloom;
uniform float uStreak;
uniform float uShoulder;
uniform float uVignette;
uniform float uExposure;
uniform float uDof;
uniform float uFade;
uniform float uGrain;
uniform float uFringe;
uniform float uTime;
${FOCUS}
vec3 filmic(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 toDisplay(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// How soft a pixel is drawn is read off the nearest depth in a small cross around it. A pixel on the edge of a sharp
// card against a soft background is part card (multisampling smoothed its colour) but its depth is one sample,
// often the background's; read alone, that sent a ragged line of pixels along every such edge to the blurred
// picture, and the card's outline stepped. (The background gains a pixel of sharpness against the card instead,
// which reads as the edge's own smoothing.)
uniform vec2 uPix;
float softEdge(vec2 uv){
  float d = texture2D(tDepth, uv).x;
  d = min(d, texture2D(tDepth, uv + vec2(uPix.x, 0.)).x);
  d = min(d, texture2D(tDepth, uv - vec2(uPix.x, 0.)).x);
  d = min(d, texture2D(tDepth, uv + vec2(0., uPix.y)).x);
  d = min(d, texture2D(tDepth, uv - vec2(0., uPix.y)).x);
  float band = smoothstep(uTiltBand, uTiltBand + .24, abs(uv.y - uTiltY)) * uTilt;
  return max(softness((uNear * uFar) / (uFar - d * (uFar - uNear))), band);
}
vec4 lens(vec2 uv){ return mix(texture2D(tColor, uv), texture2D(tBlur, uv), softEdge(uv) * uDof); }
void main(){
  vec2 q = vUv - .5;
  float r2 = dot(q, q);
  // Red and blue part company toward the corners, as through real glass.
  vec4 col = lens(vUv);
#ifdef FRINGE
  vec2 ca = q * r2 * uFringe;
  col.r = lens(vUv + ca).r;
  col.b = lens(vUv - ca).b;
#endif

  // Light above the knee is turned down, so a lit card keeps its surface instead of going to white.
  float top = max(col.r, max(col.g, col.b));
  col.rgb *= 1. - uShoulder * max(top - .62, 0.) / max(top, 1e-4);

  // Glow is gold. It lies over the dunes behind as a veil, and a white veil
  // would wash their colour out; a gold one only adds to it.
  vec3 bloom = texture2D(tBloom, vUv).rgb * uBloom * vec3(.86, .91, 1.)
             + texture2D(tStreak, vUv).rgb * uStreak * vec3(.84, .90, 1.);
  float vig = 1. - uVignette * r2 * 2.4;

  vec3 lit = (col.rgb + bloom) * uExposure * max(vig, 0.);
  vec3 outc = toDisplay(filmic(lit));
  // Glow has no coverage of its own: let it add light over whatever is behind.
  float glow = dot(toDisplay(filmic(bloom * uExposure)), vec3(.3333));
  // Haze and dust carry no coverage either, and a browser will not show colour
  // brighter than its alpha: so alpha is never less than the light itself.
  float a = clamp(max(col.a + glow * .6, max(outc.r, max(outc.g, outc.b))), 0., 1.);
  outc += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * uGrain * a;
  gl_FragColor = vec4(max(outc, 0.) * uFade, a * uFade);
}`;

function target(opts = {}) {
  return new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    ...opts,
  });
}

export class Post {
  /** Throws if the device can't render to float targets; the caller falls back to a direct render. */
  /**
   * `lite` is the phone path: fewer depth-of-field samples and no lens
   * fringing, which between them take about a third off the cost of the pass.
   */
  constructor(renderer, { samples = 4, lite = false } = {}) {
    const ext = renderer.extensions;
    if (!renderer.capabilities.isWebGL2 || !(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))) {
      throw new Error('float render targets unavailable');
    }
    this.renderer = renderer;
    this.enabled = true;

    this.rtScene = target({ depthBuffer: true, samples });
    this.rtScene.depthTexture = new THREE.DepthTexture(2, 2);
    this.rtBlur = target();
    this.rtSoft = target();
    this.rtB1 = target(); this.rtB2 = target(); this.rtB3 = target();
    this.rtU2 = target(); this.rtU1 = target();
    this.rtS1 = target(); this.rtS2 = target();

    const focus = () => ({
      tDepth: { value: this.rtScene.depthTexture },
      uNear: { value: 0.1 }, uFar: { value: 90 },
      uFocus: { value: 10 }, uRange: { value: 5 }, uNearRange: { value: 4 },
      uTilt: { value: 0 }, uTiltY: { value: 0.5 }, uTiltBand: { value: 0.12 },
    });
    const mat = (frag, uniforms) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: frag, uniforms,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    const tex = (t) => ({ value: t });
    const v2 = () => ({ value: new THREE.Vector2() });

    this.mBlur = mat(lite ? BLUR_FRAG.replace('#define TAPS 36', '#define TAPS 22') : BLUR_FRAG, { tColor: tex(this.rtScene.texture), uTexel: v2(), uRadius: { value: 16 }, ...focus() });
    this.mSmooth = mat(SMOOTH_FRAG, { tColor: tex(this.rtBlur.texture), uTexel: v2() });
    this.mBright = mat(BRIGHT_FRAG, { tColor: tex(this.rtScene.texture), uTexel: v2(), uThreshold: { value: 0.8 }, uKnee: { value: 0.5 } });
    this.mStreak = mat(STREAK_FRAG, { tColor: tex(null), uTexel: v2(), uStep: { value: 2 } });
    this.mDown = mat(DOWN_FRAG, { tColor: tex(null), uTexel: v2() });
    this.mUp = mat(UP_FRAG, { tColor: tex(null), tAdd: tex(null), uTexel: v2() });
    this.mFinal = mat(lite ? FINAL_FRAG : FINAL_FRAG.replace('precision highp float;', 'precision highp float;\n#define FRINGE'), {
      tColor: tex(this.rtScene.texture), tBlur: tex(this.rtSoft.texture), tBloom: tex(this.rtU1.texture),
      tStreak: tex(this.rtS2.texture),
      uBloom: { value: 0.55 }, uStreak: { value: 0.4 }, uShoulder: { value: 0 }, uVignette: { value: 0.8 }, uExposure: { value: 1.0 }, uDof: { value: 1 },
      uFade: { value: 1 }, uGrain: { value: 0.032 }, uFringe: { value: 0.012 }, uTime: { value: 0 }, uPix: v2(),
      ...focus(),
    });

    // One big triangle covers the screen with no diagonal seam.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.tri = new THREE.Mesh(geo, this.mFinal);
    this.tri.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.tri);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.w = 2; this.h = 2;
  }

  /** `w`, `h` are drawing-buffer pixels. */
  setSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const half = (n, d) => Math.max(2, Math.ceil(n / d));
    this.rtScene.setSize(w, h);
    this.rtBlur.setSize(half(w, 2), half(h, 2));
    this.rtSoft.setSize(half(w, 2), half(h, 2));
    this.rtB1.setSize(half(w, 2), half(h, 2));
    this.rtB2.setSize(half(w, 4), half(h, 4));
    this.rtB3.setSize(half(w, 8), half(h, 8));
    this.rtU2.setSize(half(w, 4), half(h, 4));
    this.rtU1.setSize(half(w, 2), half(h, 2));
    this.rtS1.setSize(half(w, 4), half(h, 4));
    this.rtS2.setSize(half(w, 4), half(h, 4));
  }

  pass(material, rt) {
    this.tri.material = material;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /**
   * @param look { focus, range, nearRange, bloom, streak, threshold, exposure,
   *               fade, tilt, tiltY, tiltBand, time } — eased by the caller.
   */
  render(scene, camera, look) {
    const r = this.renderer;
    const texel = (u, rt) => u.value.set(1 / rt.width, 1 / rt.height);

    // 1. the cards, in linear light, with depth
    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(scene, camera);

    for (const m of [this.mBlur, this.mFinal]) {
      const u = m.uniforms;
      u.uNear.value = camera.near; u.uFar.value = camera.far;
      u.uFocus.value = look.focus; u.uRange.value = look.range; u.uNearRange.value = look.nearRange;
      u.uTilt.value = look.tilt || 0; u.uTiltY.value = look.tiltY ?? 0.5; u.uTiltBand.value = look.tiltBand ?? 0.12;
    }

    // 2. depth of field, at half size
    texel(this.mBlur.uniforms.uTexel, this.rtScene);
    this.mBlur.uniforms.uRadius.value = this.h * 0.013;
    this.pass(this.mBlur, this.rtBlur);
    texel(this.mSmooth.uniforms.uTexel, this.rtBlur);
    this.pass(this.mSmooth, this.rtSoft);

    // 3. bloom pyramid
    texel(this.mBright.uniforms.uTexel, this.rtScene);
    this.mBright.uniforms.uThreshold.value = look.threshold ?? 0.8;
    this.pass(this.mBright, this.rtB1);
    this.mDown.uniforms.tColor.value = this.rtB1.texture; texel(this.mDown.uniforms.uTexel, this.rtB1);
    this.pass(this.mDown, this.rtB2);
    this.mDown.uniforms.tColor.value = this.rtB2.texture; texel(this.mDown.uniforms.uTexel, this.rtB2);
    this.pass(this.mDown, this.rtB3);
    this.mUp.uniforms.tColor.value = this.rtB3.texture; this.mUp.uniforms.tAdd.value = this.rtB2.texture; texel(this.mUp.uniforms.uTexel, this.rtB3);
    this.pass(this.mUp, this.rtU2);
    this.mUp.uniforms.tColor.value = this.rtU2.texture; this.mUp.uniforms.tAdd.value = this.rtB1.texture; texel(this.mUp.uniforms.uTexel, this.rtU2);
    this.pass(this.mUp, this.rtU1);

    // 4. anamorphic streak, from the quarter-size highlights
    const st = this.mStreak.uniforms;
    st.tColor.value = this.rtB2.texture; texel(st.uTexel, this.rtB2); st.uStep.value = 1.6;
    this.pass(this.mStreak, this.rtS1);
    st.tColor.value = this.rtS1.texture; st.uStep.value = 5.5;
    this.pass(this.mStreak, this.rtS2);

    // 5. grade and present
    const f = this.mFinal.uniforms;
    texel(f.uPix, this.rtScene);
    f.uBloom.value = look.bloom;
    f.uStreak.value = look.streak ?? 0.4;
    f.uShoulder.value = look.shoulder ?? 0;
    f.uExposure.value = look.exposure;
    f.uFade.value = look.fade ?? 1;
    f.uTime.value = look.time || 0;
    this.pass(this.mFinal, null);
  }

  dispose() {
    for (const rt of [this.rtScene, this.rtBlur, this.rtSoft, this.rtB1, this.rtB2, this.rtB3, this.rtU2, this.rtU1, this.rtS1, this.rtS2]) rt.dispose();
    for (const m of [this.mBlur, this.mSmooth, this.mBright, this.mStreak, this.mDown, this.mUp, this.mFinal]) m.dispose();
  }
}
