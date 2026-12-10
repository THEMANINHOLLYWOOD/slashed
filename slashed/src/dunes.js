// The room behind everything: silver dunes at night. A single full-screen
// fragment shader on raw WebGL (no library), rendered at low internal
// resolution and upscaled by CSS: the shapes are soft, so a phone only shades
// ~150k pixels per frame.
//
// The look: long satin swells rolling in from a hazy horizon. Each swell is one
// crest line with a face below it. A low light from one side catches the
// crests and the slopes that climb toward it; everything else falls away into
// the dark. One metal only: white at the crests, pewter on the lit faces,
// graphite in the shade. Grain rides on the light.
//
// The metal is a set of six colours (TONES): silver is the brand's, and the gold
// it replaced is still there (`new Dunes(canvas, { tone: 'gold' })`).
//
// Nothing pops: a swell is born flat, on the horizon, in the colour of the haze,
// and leaves below the bottom edge of the frame.
//
// It answers a hand. Wherever the pointer is, the swell under it stands up a
// little and catches more light, and that follows the hand late, like a wake.
// And a cut (the pack being slashed) sends one wave of light out from the line
// of the cut, both ways, through every swell it crosses.

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';

// sky, the dust over the horizon, then the metal from its shade to its crest. Silver leans a little blue, as
// polished metal does under a night sky, and is kept a stop under the gold it replaced: white type has no hue to
// stand apart from it by, only brightness.
const TONES = {
  silver: { sky: [.010, .011, .015], haze: [.150, .162, .186], shade: [.046, .051, .064], turn: [.300, .324, .372], lit: [.585, .615, .680], crest: [.900, .925, .985] },
  gold:   { sky: [.022, .012, .006], haze: [.300, .160, .030], shade: [.130, .052, .008], turn: [.680, .400, .045], lit: [1.00, .690, .120], crest: [1.00, .870, .480] },
};
const v3 = (c) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;

const frag = (C) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform float uGain;
uniform float uHorizon;
uniform float uSwell;
uniform float uSun;
uniform float uSeed;
uniform float uGrain;
uniform vec3 uHand;     // where a hand is (x: screen heights from the centre, y: 0 bottom … 1 top) and how much it counts
uniform vec3 uCutL;     // the line of a cut: unit normal, offset (same space)
uniform float uCutT;    // seconds since the cut, or < 0
uniform float uLoop;    // 0, or the length of a loop in seconds: after that long the frame is the same frame again

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}

// The line of one crest: a long swell with two smaller ones riding on it.
float crest(float x, float s, float t){
  return .62 * noise(vec2(x, s + t))
       + .27 * noise(vec2(x * 2.1 + 5.3, s * 1.7 - t * 1.3))
       + .11 * noise(vec2(x * 4.7 + 1.9, s * 2.9 + t * 1.7));
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  float x = (uv.x - .5) * max(asp, .95);                          // a phone still sees a whole swell, not a slice of one
  float y = uv.y;
  float sgn = uSun < 0. ? -1. : 1.;
  float side = (uv.x - .5) * 2. * uSun;                           // -1 far from the light, 1 next to it

  // The same point in even units (screen heights), for anything that has to be round.
  vec2 P = vec2((uv.x - .5) * asp, uv.y);
  float xk = asp / max(asp, .95);                                 // d(P.x) / d(x)
  vec2 hd = P - uHand.xy;
  float pool = uHand.z * exp(-dot(hd, hd) / .055);                // light gathers round the hand
  // The cut: one front running out from the line, both ways, widening and fading as it goes.
  float sd = dot(P, uCutL.xy) + uCutL.z;
  float run = uCutT * 1.15;
  float fw = .045 + run * .2;
  float fo = (abs(sd) - run) / fw;
  float front = uCutT < 0. ? 0. : exp(-fo * fo) * exp(-uCutT * 1.9) * smoothstep(0., .08, uCutT);
  float frontDx = front * -2. * fo / fw * sign(sd) * uCutL.x;     // how it leans, left to right

  // The metal is a ramp, not one colour: dark in the shade, deeper on the turn,
  // bright in the light, pale at the crest. (One colour dimmed down reads as fog.)
  vec3 sky    = ${v3(C.sky)};
  vec3 haze   = ${v3(C.haze)};
  vec3 bronze = ${v3(C.shade)};
  vec3 amber  = ${v3(C.turn)};
  vec3 gold   = ${v3(C.lit)};
  vec3 pale   = ${v3(C.crest)};

  // A dark room does not dim the gold, it lights less of it: the light is
  // pulled back until only the crests and a few slopes still catch it. (Gold
  // turned down evenly stops being gold and goes olive.)
  float dark = 1. - uGain;

  // Night above the horizon, with a little dust glowing just over it.
  float up = max(y - uHorizon, 0.);
  vec3 far = haze * (.8 + .2 * side) * mix(.22, 1., uGain);
  vec3 col = sky + far * .6 * exp(-up * 7.);
  // The far floor: flat, and the colour of the haze, so a new swell can rise out of it unseen.
  col = mix(col, far, smoothstep(.03, -.012, y - uHorizon));

  // Six swells, far to near. Each keeps its own shape (id) while it comes forward (z: 0 → 1).
  // Looping: one swell's width of travel per loop, and a swell's shape depends only on how far it has come
  // (never on which swell it is), so each one grows into exactly what the one ahead of it was a loop ago.
  bool loop = uLoop > 0.;
  float T = loop ? uTime / uLoop + 40. : uTime * .045 + 40.;
  float fl = floor(T), fr = T - fl;
  for (int k = 0; k < 6; k++) {
    float z = (float(k) + fr) / 6.;
    float id = float(k) - fl;
    float who = float(k) + fr;
    float s = (loop ? who * 1.15 : id * 7.31) + uSeed * 3.;
    float base = uHorizon - (uHorizon + .44) * pow(z, 1.6);       // bunched at the horizon, wide apart at our feet
    float amp = uSwell * (.004 + .30 * pow(z, 1.15));
    float fq = 1.05 / (.22 + 1.1 * z);                            // near swells are broad
    float dir = mod(id, 2.) < 1. ? 1. : -1.;
    float t = loop ? 0. : uTime * .02;
    float xx = loop ? x * fq + who * .55 : x * fq + id * 13.7 + dir * uTime * .009;
    float lean = loop ? (noise(vec2(who * .8 + 7.1, 3.7 + uSeed)) - .5) * 1.5
                      : (hash(vec2(id, 3.7 + uSeed)) - .5) * 1.5;  // each crest runs a little downhill, one way or the other
    // The swell the hand is over stands up under it.
    float oy = (uHand.y - base) / (.07 + amp * .8);
    float over = exp(-oy * oy);
    float hw = .13 + .09 * z;
    float lift = uHand.z * over * .2 * exp(-hd.x * hd.x / (hw * hw));
    float liftDx = lift * -2. * hd.x / (hw * hw);
    float h = crest(xx, s, t) + lean * x + lift + front * .16;
    float d = base + amp * (h - .42) * 2. - y;                    // > 0 below the crest
    float air = smoothstep(0., .4, z);                            // how far it has come out of the haze

    // The valley: the face behind darkens as it sinks behind this crest.
    float valley = exp(min(d, 0.) / (amp * .7 + .012));
    col *= 1. - .62 * valley * air;

    float soft = mix(.009, .0035, z);
    float cover = smoothstep(-soft, soft, d);
    if (cover <= 0.) continue;

    float dn = d / (amp * 1.7 + .035);                            // depth below the crest, in swells
    float slope = (crest(xx + .14, s, t) - crest(xx - .14, s, t)) / .28 + lean / fq + (liftDx + frontDx * .16) * xk / fq;
    // Near the crest the light follows the crest's own slope; further down the
    // face has broad soft shapes of its own, drifting slowly across.
    float body = noise(vec2(xx * .6 + dn * .34 + 3.7, dn * .62 - (loop ? who * 1.3 : id * 1.3 - uTime * .008)));
    float facing = mix(-slope * sgn * .95, (body - .5) * 2.5, smoothstep(0., 1.1, dn)) + side * .7;
    facing += pool * 1.25 + front * 1.5;
    float lit = smoothstep(-.62, .66, facing - dark * 1.3);
    // The crest keeps its full brightness in a dark room; it only gets thinner.
    float rim = exp(-dn * mix(12., 6., uGain)) * smoothstep(-1., .55, -slope * sgn + .25 + side * .4 + pool + front);
    rim = min(1.25, rim * (1. + pool * .5 + front * .7));

    vec3 face = mix(bronze, amber, smoothstep(0., .5, lit));
    face = mix(face, gold, smoothstep(.36, 1., lit));
    face = mix(face, pale, rim * .74);
    face = mix(far, face, air);
    col = mix(col, face, cover);
  }

  // The frame falls off toward its edges, and most toward the top.
  vec2 q = (uv - vec2(.5, .44)) * vec2(.9, .78);
  col *= mix(.55, 1., smoothstep(.8, .16, length(q)));

  col *= mix(.9, 1., uGain);
  // Grain rides on the light, and multiplies it: specks get lighter and darker
  // but keep their colour, so heavy grain does not wash the gold out.
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5;
  col = col * (1. + n * uGrain * 3.8) + n * uGrain * .3;
  gl_FragColor = vec4(max(col, 0.), 1.);
}`;

const KEYS = ['horizon', 'swell', 'sun', 'gain'];
const DEFAULT_MOOD = { horizon: 0.7, swell: 1, sun: 0.6, gain: 1 };

export class Dunes {
  constructor(canvas, opts = {}) {
    this.c = canvas;
    this.o = { maxPx: 560, grain: 0.022, seed: 0, preserve: false, auto: true, hand: 1, loop: 0, tone: 'silver', ...opts };
    this.cur = { ...DEFAULT_MOOD };
    this.tgt = { ...DEFAULT_MOOD };
    this.lean = 0;        // where a hand is, -1 … 1: the light leans that way
    this.leanNow = 0;
    // The hand itself: where it is (0 … 1 from the top left of the canvas), and the wake that follows it.
    this.hand = { x: 0.5, y: 0.5, on: false };
    this.wake = { x: 0.5, y: 0.5, k: 0 };
    this.cut = { nx: 0, ny: 1, c: 0, t: -1 };

    const gl = (this.gl = canvas.getContext('webgl', {
      antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'low-power', preserveDrawingBuffer: this.o.preserve,
    }));
    if (!gl) { this.dead = true; canvas.classList.add('no-gl'); return; }

    // A phone can take the GPU back (the tab put away, memory short) and later hand it back blank. Without this the
    // dunes would stay black behind everything from then on; with it they are drawn again the moment it returns.
    canvas.addEventListener('webglcontextlost', (e) => { if (this.dead) return; e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { if (this.dead) return; this.lost = false; if (this.build()) this.resize(); });
    if (!this.build()) return;

    if (this.o.auto && 'ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    if (this.o.auto) this.resize();
  }

  /** The shader and the one triangle, on the context as it is now (again after the GPU hands it back). */
  build() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag(TONES[this.o.tone] || TONES.silver)));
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
      for (const n of ['uRes', 'uTime', 'uGain', 'uHorizon', 'uSwell', 'uSun', 'uSeed', 'uGrain', 'uHand', 'uCutL', 'uCutT', 'uLoop']) {
        this.u[n] = gl.getUniformLocation(prog, n);
      }
    } catch (err) {
      console.warn('[slashed] dune shader unavailable:', err);
      this.dead = true; this.c.classList.add('no-gl');
      return false;
    }
    return true;
  }

  /** Size the drawing buffer. With no args, fits the element (capped at maxPx). */
  resize(w, h) {
    if (this.dead || this.lost) return;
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

  /**
   * Ease toward a new mood. `snap` jumps immediately.
   *   horizon  where the horizon sits, 0 (bottom) … 1 (top)
   *   swell    how tall the dunes stand (1 = as designed)
   *   sun      which side the light is on, -1 (left) … 1 (right)
   *   gain     how much of it the room lets through
   */
  mood(m, snap = false) {
    for (const k of KEYS) if (m[k] !== undefined) this.tgt[k] = m[k];
    if (snap) this.cur = { ...this.tgt };
  }

  /** A hand over the dunes, at (x, y) from the top left of the canvas, each 0 … 1. `on` false lets go. */
  pointer(x, y, on = true) {
    const h = this.hand;
    if (on) {
      // Arriving from nowhere, the wake starts where the hand is instead of sweeping in.
      if (!h.on && this.wake.k < 0.02) { this.wake.x = x; this.wake.y = y; }
      h.x = x; h.y = y;
    }
    h.on = on;
  }

  /** A cut along the line through (x0, y0) and (x1, y1), same units as `pointer`: a wave of light runs out from it. */
  pulse(x0, y0, x1, y1) {
    const asp = this.c.width / Math.max(1, this.c.height);
    const ax = (x0 - 0.5) * asp, ay = 1 - y0, bx = (x1 - 0.5) * asp, by = 1 - y1;
    let nx = -(by - ay), ny = bx - ax;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
    this.cut = { nx, ny, c: -(ax * nx + ay * ny), t: 0 };
  }

  render(t, dt = 0.016) {
    if (this.dead || this.lost) return;
    const k = 1 - Math.exp(-dt * 1.6);
    const c = this.cur, g = this.tgt;
    for (const key of KEYS) c[key] += (g[key] - c[key]) * k;
    this.leanNow += (this.lean - this.leanNow) * (1 - Math.exp(-dt * 1.1));
    const h = this.hand, w = this.wake;
    const kw = 1 - Math.exp(-dt * 4.2);
    w.x += (h.x - w.x) * kw; w.y += (h.y - w.y) * kw;
    w.k += ((h.on ? 1 : 0) - w.k) * (1 - Math.exp(-dt * (h.on ? 3.2 : 1.3)));
    if (this.cut.t >= 0) { this.cut.t += dt; if (this.cut.t > 4) this.cut.t = -1; }

    const gl = this.gl, u = this.u;
    gl.uniform2f(u.uRes, this.c.width, this.c.height);
    gl.uniform1f(u.uTime, t);
    gl.uniform1f(u.uGain, c.gain);
    gl.uniform1f(u.uHorizon, c.horizon);
    gl.uniform1f(u.uSwell, c.swell);
    gl.uniform1f(u.uSun, Math.max(-1, Math.min(1, c.sun + this.leanNow * 0.5)));
    gl.uniform1f(u.uSeed, this.o.seed);
    gl.uniform1f(u.uGrain, this.o.grain);
    const asp = this.c.width / Math.max(1, this.c.height);
    gl.uniform3f(u.uHand, (w.x - 0.5) * asp, 1 - w.y, w.k * this.o.hand);
    gl.uniform3f(u.uCutL, this.cut.nx, this.cut.ny, this.cut.c);
    gl.uniform1f(u.uCutT, this.cut.t);
    gl.uniform1f(u.uLoop, this.o.loop);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    this.ro && this.ro.disconnect();
    const was = this.dead;
    this.dead = true;                // first, so the loss below is not taken for the GPU's
    if (!was) {
      const ext = this.gl.getExtension('WEBGL_lose_context');
      ext && ext.loseContext();
    }
  }
}
