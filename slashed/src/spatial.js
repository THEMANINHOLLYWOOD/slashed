// Spatial presentation pieces, loaded only when someone steps "into" the reel
// (WebXR on Apple Vision Pro, or the flat look-around preview elsewhere).
//
// In an immersive session the DOM is not visible, so the two things the DOM
// normally provides have to live inside the 3D scene instead:
//   • the background       → a 360° sky dome of slow gold wax (the flat dunes do not wrap a sphere)
//   • the chapter text     → a floating caption panel drawn to a canvas

import * as THREE from 'three';
import { FONT } from './util.js';

const SANS = FONT.sans;
const SERIF = FONT.display;
const MONO = FONT.mono;

// ---------------------------------------------------------------- sky dome

// The wax shader is too expensive to run on every pixel of a headset display,
// and it is soft anyway. So it is baked each frame into a small equirectangular
// texture, and the dome just samples that: one texture read per pixel.
const BAKE_W = 512;
const BAKE_H = 256;

const BAKE_VERT = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

// Wax and smoke in the same golds as dunes.js, but as blobs that live on a sphere and are
// measured in 3D, so there is no seam anywhere you turn your head.
const BAKE_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uGain;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 3; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; }
  return s;
}

void main(){
  // Texel → direction, matching THREE.SphereGeometry's own UV layout.
  float phi = vUv.x * 6.2831853;
  float theta = (1. - vUv.y) * 3.14159265;
  vec3 d = vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));

  float t = uTime * .05;
  vec2 q = vec2(d.x + d.z * .7, d.y * 1.3 + d.z * .4);
  vec3 w = d + .08 * vec3(fbm(q * 1.5 + t) - .5, fbm(q * 1.5 + vec2(4.7, -t)) - .5, 0.);

  float f = 0.;
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float az = fi * 2.399 + sin(t * (.5 + fi * .07) + fi) * .9;
    float el = sin(t * (.8 + fi * .11) + fi * 1.7) * .95;
    vec3 c = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
    float r = .27 + .1 * sin(fi * 3.1 + t * 1.3);
    vec3 dd = w - c;
    dd.y *= .84;
    f += r * r / (dot(dd, dd) + .004);
  }

  float glow = smoothstep(.1, .95, f);
  float edge = smoothstep(.88, 1.06, f);
  float depth = smoothstep(1., 3.4, f);
  float smoke = fbm(q * 2.4 + vec2(1.7, t * 1.2));

  vec3 col = vec3(.014, .016, .022);
  col += vec3(.20, .22, .27) * glow * glow * glow * .5;
  vec3 wax = mix(vec3(.19, .21, .25), vec3(.68, .72, .80), depth);
  wax += vec3(.92, .95, 1.) * smoothstep(3., 8., f) * .22;
  wax *= mix(.72, 1.1, smoke);
  col = mix(col, wax, edge);
  col *= mix(.7, 1.1, smoke);
  col *= mix(.38, 1., smoothstep(-.9, .2, d.y));   // the room gets darker toward the floor
  gl_FragColor = vec4(col * uGain, 1.);
}`;

const DOME_VERT = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Writes the baked colour straight through (it is already display-referred),
// with a whisper of dither so dark gradients don't band.
const DOME_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uMap;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec3 col = texture2D(uMap, vUv).rgb;
  col += (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

/**
 * A 360° gold wax sky. Returns the dome mesh; call `mesh.userData.bake(renderer, t)`
 * once per frame before rendering the scene.
 */
export function createSky() {
  const target = new THREE.WebGLRenderTarget(BAKE_W, BAKE_H, {
    depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  target.texture.wrapS = THREE.RepeatWrapping;

  const bakeMat = new THREE.ShaderMaterial({
    vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG,
    uniforms: { uTime: { value: 0 }, uGain: { value: 0.2 } },   // kept dim, like the flat version
    depthTest: false, depthWrite: false,
  });
  const bakeScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat);
  quad.frustumCulled = false;
  bakeScene.add(quad);
  const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(60, 48, 24),
    new THREE.ShaderMaterial({
      vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
      uniforms: { uMap: { value: target.texture } },
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    }),
  );
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  mesh.userData.bake = (renderer, t) => {
    bakeMat.uniforms.uTime.value = t;
    // Render-to-texture has to happen outside the headset's stereo camera.
    const xrOn = renderer.xr.enabled;
    const prev = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    renderer.setRenderTarget(target);
    renderer.render(bakeScene, bakeCam);
    renderer.setRenderTarget(prev);
    renderer.xr.enabled = xrOn;
  };
  return mesh;
}

// ---------------------------------------------------------------- caption

const CW = 1280;
const CH = 800;

function font(g, weight, size, fam = SANS, style = '') {
  g.font = `${style ? style + ' ' : ''}${weight} ${Math.round(size)}px ${fam}`;
}

function fit(g, text, maxW, size, weight, fam, style) {
  let s = size;
  for (;;) {
    font(g, weight, s, fam, style);
    if (g.measureText(text).width <= maxW || s <= 20) return s;
    s -= 4;
  }
}

function trackedCentered(g, text, cx, y, sp) {
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width);
  let x = cx - (widths.reduce((a, b) => a + b, 0) + sp * (chars.length - 1)) / 2;
  g.textAlign = 'left';
  chars.forEach((ch, i) => { g.fillText(ch, x, y); x += widths[i] + sp; });
  g.textAlign = 'center';
}

function wrapCentered(g, text, cx, y, maxW, lh, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => g.fillText(l, cx, y + i * lh));
}

function drawCaption(g, s, bigOverride) {
  g.clearRect(0, 0, CW, CH);
  const pool = g.createRadialGradient(CW / 2, CH / 2, 0, CW / 2, CH / 2, CW * 0.56);
  pool.addColorStop(0, 'rgba(6,5,4,.6)');
  pool.addColorStop(0.6, 'rgba(6,5,4,.3)');
  pool.addColorStop(1, 'rgba(6,5,4,0)');
  g.fillStyle = pool;
  g.fillRect(0, 0, CW, CH);

  g.textAlign = 'center';
  g.textBaseline = 'top';
  font(g, 500, 28, MONO);
  g.fillStyle = '#d3d8e0';
  trackedCentered(g, `/ ${s.kicker.toUpperCase()}`, CW / 2, 112, 5);

  const big = bigOverride || s.big;
  const style = s.bigSerif ? 'italic' : '';
  // Size against the final value so the number doesn't change size as it counts.
  const size = fit(g, s.big, CW * 0.86, s.bigSerif ? 210 : 300, 400, SERIF, style);
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 34; g.shadowOffsetY = 10;
  g.fillStyle = '#d3d8e0';
  g.fillText(big, CW / 2, 168);
  g.restore();

  let y = 168 + size * 0.98;
  font(g, 400, 70, SERIF, 'italic');
  g.fillStyle = '#f5efe2';
  g.fillText(s.bigLabel, CW / 2, y);
  y += 70 + 40;
  font(g, 400, 34, SANS);
  g.fillStyle = 'rgba(245,239,226,.66)';
  wrapCentered(g, s.quote || '', CW / 2, y, CW * 0.78, 48, 2);
}

/** A floating text panel that cross-fades whenever the chapter changes. */
export class Caption {
  constructor(aniso = 8) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CW;
    this.canvas.height = CH;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = aniso;
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.125), this.mat);
    this.mesh.renderOrder = 10;
    this.alpha = 0;
    this.spec = null;
    this.pending = null;
  }

  /** Queue new text at a new place: [x, y, z, scale] in design units. */
  set(spec, place) {
    this.pending = { spec, place };
  }

  /** Update just the headline value (used while a number is counting up). */
  setBig(text) {
    if (!this.spec || this.pending) return;
    drawCaption(this.g, this.spec, text);
    this.tex.needsUpdate = true;
  }

  update(dt) {
    if (this.pending) {
      this.alpha -= dt * 4.5;
      if (this.alpha <= 0) {
        const { spec, place } = this.pending;
        this.pending = null;
        this.spec = spec;
        this.alpha = 0;
        drawCaption(this.g, spec);
        this.tex.needsUpdate = true;
        this.mesh.position.set(place[0], place[1], place[2]);
        this.base = place[3] || 1;
      }
    } else if (this.alpha < 1) {
      this.alpha = Math.min(1, this.alpha + dt * 1.5);
    }
    // `k`: the stage may ask for the words larger or smaller (a small set seen from close still needs words that read).
    this.mesh.scale.setScalar((this.base ?? this.mesh.scale.x) * (this.k ?? 1));
    this.mat.opacity = Math.max(0, this.alpha);
    this.mesh.visible = this.alpha > 0.01;
  }
}
