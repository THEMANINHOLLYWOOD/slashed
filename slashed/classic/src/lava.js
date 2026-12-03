// Gold lava lamp. A single full-screen fragment shader on raw WebGL (no
// library), rendered at low internal resolution and upscaled by CSS: the
// blobs are soft, so a phone only shades ~100k pixels per frame.
//
// The look: metaballs drifting through smoke, graded black → bronze → gold,
// with a heavy vignette so it stays dark and moody rather than cheerful.

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform float uGain;
uniform vec2 uFocus;
uniform vec2 uSpread;
uniform float uSize;
uniform float uSeed;
uniform float uGrain;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; }
  return s;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - .5) * vec2(asp, 1.);
  float t = uTime * .05 + uSeed * 10.;

  // A gentle warp so the blobs wobble like wax instead of being perfect circles.
  vec2 w = p + .1 * vec2(fbm(p * 1.5 + vec2(t, 0.)) - .5, fbm(p * 1.5 + vec2(4.7, -t)) - .5);

  float f = 0.;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec2 c = uFocus * vec2(asp, 1.) + vec2(
      sin(t * (.7 + fi * .13) + fi * 2.4 + uSeed) * .46 * uSpread.x * asp,
      sin(t * (.9 + fi * .17) + fi * 1.7 + uSeed * 2.) * .5 * uSpread.y);
    float r = uSize * (.115 + .055 * sin(fi * 3.1 + t * 1.3));
    vec2 d = (w - c) * vec2(1., .84);                    // wax stretches as it rises
    f += r * r / (dot(d, d) + .002);
  }

  float glow = smoothstep(.1, .95, f);                    // light spilling off the wax
  float edge = smoothstep(.88, 1.06, f);                  // the wax silhouette
  float depth = smoothstep(1., 3.4, f);                   // hotter toward the middle
  float smoke = fbm(p * 2.4 + vec2(1.7, t * 1.2));

  vec3 col = vec3(.022, .018, .014);
  col += vec3(.44, .21, .03) * glow * glow * glow * .5;
  vec3 wax = mix(vec3(.40, .21, .03), vec3(.98, .70, .20), depth);
  wax += vec3(1., .9, .6) * smoothstep(3., 8., f) * .22;
  wax *= mix(.72, 1.1, smoke);
  col = mix(col, wax, edge);
  col *= mix(.7, 1.1, smoke);

  float v = smoothstep(1.2, .2, length(p * vec2(.9, .75)));
  col *= mix(.28, 1., v);

  col *= uGain;
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * uGrain;
  gl_FragColor = vec4(col, 1.);
}`;

const DEFAULT_MOOD = { focus: [0, 0], spread: [1, 1.15], size: 1, gain: 1 };

export class Lava {
  constructor(canvas, opts = {}) {
    this.c = canvas;
    this.o = { maxPx: 520, grain: 0.045, seed: 0, preserve: false, auto: true, ...opts };
    this.cur = structuredCloneSafe(DEFAULT_MOOD);
    this.tgt = structuredCloneSafe(DEFAULT_MOOD);

    const gl = (this.gl = canvas.getContext('webgl', {
      antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'low-power', preserveDrawingBuffer: this.o.preserve,
    }));
    if (!gl) { this.dead = true; canvas.classList.add('no-gl'); return; }

    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {};
      for (const n of ['uRes', 'uTime', 'uGain', 'uFocus', 'uSpread', 'uSize', 'uSeed', 'uGrain']) {
        this.u[n] = gl.getUniformLocation(prog, n);
      }
    } catch (err) {
      console.warn('[slashed] lava shader unavailable:', err);
      this.dead = true; canvas.classList.add('no-gl');
      return;
    }

    if (this.o.auto && 'ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    if (this.o.auto) this.resize();
  }

  /** Size the drawing buffer. With no args, fits the element (capped at maxPx). */
  resize(w, h) {
    if (this.dead) return;
    if (!w || !h) {
      const cw = this.c.clientWidth, ch = this.c.clientHeight;
      if (!cw || !ch) return;
      const k = Math.min(1, this.o.maxPx / Math.max(cw, ch));
      w = Math.max(2, Math.round(cw * k));
      h = Math.max(2, Math.round(ch * k));
    }
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    this.gl.viewport(0, 0, w, h);
  }

  /** Ease toward a new mood. `snap` jumps immediately. */
  mood(m, snap = false) {
    for (const k of Object.keys(m)) this.tgt[k] = Array.isArray(m[k]) ? [...m[k]] : m[k];
    if (snap) this.cur = structuredCloneSafe(this.tgt);
  }

  render(t, dt = 0.016) {
    if (this.dead) return;
    const k = 1 - Math.exp(-dt * 1.6);
    const c = this.cur, g = this.tgt;
    for (const key of ['focus', 'spread']) {
      c[key][0] += (g[key][0] - c[key][0]) * k;
      c[key][1] += (g[key][1] - c[key][1]) * k;
    }
    c.size += (g.size - c.size) * k;
    c.gain += (g.gain - c.gain) * k;

    const gl = this.gl, u = this.u;
    gl.uniform2f(u.uRes, this.c.width, this.c.height);
    gl.uniform1f(u.uTime, t);
    gl.uniform1f(u.uGain, c.gain);
    gl.uniform2f(u.uFocus, c.focus[0], c.focus[1]);
    gl.uniform2f(u.uSpread, c.spread[0], c.spread[1]);
    gl.uniform1f(u.uSize, c.size);
    gl.uniform1f(u.uSeed, this.o.seed);
    gl.uniform1f(u.uGrain, this.o.grain);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    this.ro && this.ro.disconnect();
    if (!this.dead) {
      const ext = this.gl.getExtension('WEBGL_lose_context');
      ext && ext.loseContext();
    }
    this.dead = true;
  }
}

function structuredCloneSafe(m) {
  return { focus: [...m.focus], spread: [...m.spread], size: m.size, gain: m.gain };
}
