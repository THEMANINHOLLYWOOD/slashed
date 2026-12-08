// Slashed — the slash-rift: the way into somebody else's sky, in a party in the air (skyparty.js).
//
// In the air, a rift: the slash torn open in the sky, a tall opening leaning as the slash leans, its two long edges
// bright in the colour of whoever's sky it leads to and silver-white light pouring through between them. It opens
// from a hairline, sideways, and closes back into one. One is drawn in one go and lights itself (it is light, not a
// thing: nothing hits it). three.js is fetched for it only when the first rift is made (`makeRift`).
//
// Over the screen, the passage through one: a hairline of light cuts the screen along the slash, opens, and the
// light pours through it until the screen is all light; then the light closes back into a line along the same cut,
// and where it has gone is the other sky. Drawn on a 2D canvas; no three.js.
//
//   RIFT                                    the opening: { W, H, SHEAR } in metres (x across, y up, x leans by SHEAR·y)
//   await makeRift(parent)                  one rift, hidden: { mesh, inv, c, set(p, fw, ink), open, inside(l), step(t, fog),
//                                           warm() (drawn once at nothing, to send it to the GPU), dispose() }
//   riftPassage(canvas, { ink, reduced, onCovered })   the passage; `onCovered` once the screen is all light; returns
//                                           { stop() }. It finishes on its own (about two seconds).
//
// Removable with skyparty.js (which is all that calls it).

export const RIFT = { W: 3.2, H: 9.6, SHEAR: 0.42 };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const eIn = (x) => { x = clamp(x); return x * x * x; };
const eOut = (x) => { x = 1 - clamp(x); return 1 - x * x * x; };

// ---------------------------------------------------------------- in the air

const VERT = /* glsl */`
  varying vec2 vP;
  varying float vDist;
  void main() {
    vP = position.xy;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */`
  uniform float uOpen, uTime, uFog, uGain;
  uniform vec3 uInk;
  varying vec2 vP;
  varying float vDist;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    // (across the cut, as if it stood upright; and how far along it)
    float x = vP.x - ${RIFT.SHEAR.toFixed(2)} * vP.y, y = vP.y;
    float hw = ${(RIFT.W / 2).toFixed(2)} * uOpen, hh = ${(RIFT.H / 2).toFixed(2)};
    // The tear narrows to a point at each end, as a cut in paper does (and leans, as the slash does).
    float along = clamp(abs(y) / hh, 0.0, 1.0);
    float w = hw * (1.0 - along * along) + 0.015;
    float d = abs(x) - w;                                   // < 0 inside
    float inside = smoothstep(0.05, -0.05, d) * step(abs(y), hh);
    // Light coming through: brightest down the cut, in streaks running along it, the far sky's colour in it.
    float core = exp(-abs(x) / max(0.05, w) * 2.6);
    float flow = 0.45 + 0.55 * noise(vec2(x * 3.0, y * 0.8 - uTime * 2.2));
    float body = inside * (0.18 + 0.82 * core) * flow;
    // The two edges: a fine bright line each, in the colour of whoever's sky it is, and a glow off them.
    float edge = exp(-abs(d) * 30.0) * step(abs(y), hh + 0.1) * (1.0 - along * along * 0.5);
    float glow = exp(-max(d, 0.0) * 3.6) * 0.16 * step(abs(y), hh + 1.5) * (1.0 - along);
    vec3 col = mix(vec3(0.93, 0.95, 0.99), uInk, 0.3) * body * 0.6 + mix(vec3(1.0), uInk, 0.7) * edge * 1.5 + uInk * glow;
    float fog = exp(-pow(uFog * vDist, 2.0));
    gl_FragColor = vec4(col * uGain * fog, 1.0);
  }`;

/**
 * One rift, hidden until it is set and opened. `set(p, fw, ink)`: standing at p, its face square to the way `fw`
 * points (a flyer's heading: the rift is in its wake), upright, in `ink` ([r, g, b] 0 … 255). `open` 0 … 1 is how far
 * it is torn open (0: a hairline; the mesh is hidden below a trace of it). `inside(l)`: whether a point in its own terms
 * (`inv`) is within the opening, clear of its edges. `step(t, fog)` once a frame.
 */
export async function makeRift(parent) {
  const THREE = await import('three');
  const { W, H, SHEAR } = RIFT, m = 2.2;                    // (the sheet is wider than the cut, for the glow off it)
  const geo = new THREE.BufferGeometry();
  const pos = [], idx = [];
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const y = v * (H / 2 + m); pos.push(u * (W / 2 + m) + SHEAR * y, y, 0); }
  idx.push(0, 1, 2, 0, 2, 3);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const u = { uOpen: { value: 0 }, uTime: { value: 0 }, uFog: { value: 0.0042 }, uGain: { value: 1 }, uInk: { value: new THREE.Color(1, 1, 1) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'rift';
  mesh.renderOrder = 4;
  mesh.visible = false;
  parent.add(mesh);
  const up = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3(), z = new THREE.Vector3(), M = new THREE.Matrix4();
  const R = {
    mesh, inv: new THREE.Matrix4(), open: 0, c: new THREE.Vector3(),
    set(p, fw, ink) {
      z.set(fw.x, 0, fw.z);
      if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
      z.normalize();
      x.crossVectors(up, z).normalize();
      M.makeBasis(x, up, z).setPosition(p);
      mesh.matrix.copy(M);
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldNeedsUpdate = true;
      R.inv.copy(M).invert();
      R.c.copy(p);
      if (ink) u.uInk.value.setRGB(ink[0] / 255, ink[1] / 255, ink[2] / 255);
    },
    inside(l) {
      const hw = (W / 2) * R.open, a = clamp(Math.abs(l.y) / (H / 2));
      const w = hw * (1 - a * a);
      return R.open > 0.6 && Math.abs(l.x - SHEAR * l.y) < w + 0.3 && Math.abs(l.y) < H / 2 - 0.6;   // (it is light: a wingtip may graze it)
    },
    step(t, fog) {
      u.uOpen.value = R.open; u.uTime.value = t; u.uGain.value = 1;
      if (fog != null) u.uFog.value = fog;
      mesh.visible = R.open > 0.004;
    },
    /** Drawn this one frame at nothing (it adds no light): its buffers go to the GPU now, not when it first opens. */
    warm() { mesh.visible = true; u.uGain.value = 0; },
    dispose() { parent.remove(mesh); geo.dispose(); mat.dispose(); },
  };
  return R;
}

// ---------------------------------------------------------------- over the screen

const COVER = 0.9;                       // by here the screen is all light: the other sky may be put in
const HOLD = 0.22;                       // all light this long, while it is
const END = 1.95;                        // and by here the light has closed back into its line and gone

/**
 * The passage through a rift, on `cv` (a canvas over the whole screen). `ink`: the colour of whoever's sky it leads to.
 * `onCovered` is called once the screen is all light (put the other sky in then; it shows as the light closes).
 */
export function riftPassage(cv, { ink = [226, 232, 242], reduced = false, onCovered = null } = {}) {
  const touch = matchMedia('(pointer: coarse)').matches;
  const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
  const w = innerWidth, h = innerHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  cv.style.transition = ''; cv.style.opacity = '1';
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cx = w / 2, cy = h / 2, L = Math.hypot(w, h);
  const n0 = Math.hypot(0.42, 1), dx = 0.42 / n0, dy = -1 / n0;      // along the cut: up, and leaning right
  const nx = -dy, ny = dx;                                           // across it
  const inkA = (a) => `rgba(${ink[0]},${ink[1]},${ink[2]},${clamp(a).toFixed(3)})`;
  const lite = (a) => `rgba(240,244,250,${clamp(a).toFixed(3)})`;
  // A few slashes of light thrown off the edges as it tears (made once: the same every time for the same screen).
  const bits = [];
  for (let i = 0; i < (reduced ? 0 : 26); i++) {
    const s = Math.sin(i * 91.7) * 43758.5453, r = s - Math.floor(s), q = Math.sin(i * 47.3) * 9631.17, r2 = q - Math.floor(q);
    bits.push({ at: (r - 0.5) * 1.1, side: i % 2 ? 1 : -1, v: 180 + r2 * 520, t0: 0.28 + r2 * 0.4, len: 8 + r * 16 });
  }

  /** The tear at half-width `hw` (CSS px), filled from `x0,y0` to `x1,y1` along the cut. */
  const tear = (hw, x0, y0, x1, y1) => {
    g.beginPath();
    // (narrowing to a point at each end, as a cut in paper does)
    const N = 18;
    for (let k = 0; k <= N; k++) {
      const s = k / N, e = Math.sin(s * Math.PI), px = lerp(x0, x1, s), py = lerp(y0, y1, s);
      const r = hw * Math.pow(e, 0.35);
      if (k === 0) g.moveTo(px + nx * r, py + ny * r); else g.lineTo(px + nx * r, py + ny * r);
    }
    for (let k = N; k >= 0; k--) {
      const s = k / N, e = Math.sin(s * Math.PI), px = lerp(x0, x1, s), py = lerp(y0, y1, s);
      const r = hw * Math.pow(e, 0.35);
      g.lineTo(px - nx * r, py - ny * r);
    }
    g.closePath();
  };

  const draw = (t) => {
    g.clearRect(0, 0, w, h);
    if (reduced) {
      const a = t < 0.3 ? ease(t / 0.3) : 1 - ease((t - 0.3 - HOLD) / 0.45);
      g.fillStyle = lite(a * 0.96); g.fillRect(0, 0, w, h);
      return;
    }
    const x0 = cx - dx * L * 0.62, y0 = cy - dy * L * 0.62, x1e = cx + dx * L * 0.62, y1e = cy + dy * L * 0.62;
    if (t < COVER + HOLD) {
      // Going in: the picture dims a little, a hairline cuts it, and the cut tears open into light.
      g.fillStyle = `rgba(0,0,0,${(0.32 * ease(t / 0.35)).toFixed(3)})`;
      g.fillRect(0, 0, w, h);
      const cut = eOut(t / 0.24), x1 = lerp(x0, x1e, cut), y1 = lerp(y0, y1e, cut);
      const hw = eIn((t - 0.16) / (COVER - 0.16)) * L * 0.75;
      if (hw > 0.6) {
        tear(hw, x0, y0, x1e, y1e);
        const gr = g.createLinearGradient(cx - nx * hw, cy - ny * hw, cx + nx * hw, cy + ny * hw);
        gr.addColorStop(0, lite(0.82)); gr.addColorStop(0.5, lite(1)); gr.addColorStop(1, lite(0.82));
        g.fillStyle = gr; g.fill();
        // (its edges, in their colour, with a glow off them)
        g.shadowColor = inkA(0.9); g.shadowBlur = 22;
        g.strokeStyle = inkA(0.95 * (1 - ease((t - 0.62) / 0.3))); g.lineWidth = 2;
        g.stroke();
        g.shadowBlur = 0;
      }
      // (the hairline itself, ahead of the tear)
      const la = 1 - ease((t - 0.3) / 0.25);
      if (la > 0.01) {
        g.lineCap = 'round';
        g.shadowColor = inkA(0.9 * la); g.shadowBlur = 16;
        g.strokeStyle = lite(la); g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        g.shadowBlur = 0;
      }
      // (slashes of light thrown off the edges as it goes)
      g.lineCap = 'round'; g.lineWidth = 1.6;
      for (const b of bits) {
        const u = t - b.t0;
        if (u <= 0 || u > 0.5) continue;
        const r0 = Math.max(hw, 4) + b.v * u, px = cx + dx * L * b.at * 0.8 + b.side * nx * r0, py = cy + dy * L * b.at * 0.8 + b.side * ny * r0;
        g.strokeStyle = b.side > 0 ? lite(0.9 * (1 - u / 0.5)) : inkA(0.9 * (1 - u / 0.5));
        g.beginPath(); g.moveTo(px - dx * b.len * 0.5, py - dy * b.len * 0.5); g.lineTo(px + dx * b.len * 0.5, py + dy * b.len * 0.5); g.stroke();
      }
      // (all light, at the last)
      const fl = ease((t - COVER + 0.12) / 0.14);
      if (fl > 0.001) { g.fillStyle = lite(fl); g.fillRect(0, 0, w, h); }
      return;
    }
    // Coming out: the light closes back into its line along the same cut, and the other sky is all round it.
    const u = (t - COVER - HOLD) / (END - COVER - HOLD);
    const hw = (1 - eOut(u / 0.8)) * L * 0.75;
    if (hw > 0.6) {
      tear(hw, x0, y0, x1e, y1e);
      g.fillStyle = lite(0.97); g.fill();
      g.shadowColor = inkA(0.8); g.shadowBlur = 18;
      g.strokeStyle = inkA(0.85 * ease(u / 0.3)); g.lineWidth = 1.6; g.stroke();
      g.shadowBlur = 0;
    }
    const la = ease((u - 0.55) / 0.2) * (1 - ease((u - 0.82) / 0.18));
    if (la > 0.01) {
      g.lineCap = 'round'; g.shadowColor = inkA(0.8 * la); g.shadowBlur = 14;
      g.strokeStyle = lite(la); g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1e, y1e); g.stroke();
      g.shadowBlur = 0;
    }
  };

  const t0 = performance.now(), cover = reduced ? 0.3 : COVER, end = reduced ? 0.3 + HOLD + 0.5 : END;
  let raf = 0, told = false, stopped = false;
  const frame = (now) => {
    if (stopped) return;
    const t = (now - t0) / 1000;
    draw(Math.min(t, end));
    if (!told && t >= cover) { told = true; if (onCovered) onCovered(); }
    if (t < end) raf = requestAnimationFrame(frame);
    else { g.clearRect(0, 0, w, h); stopped = true; if (R.done) R.done(); }
  };
  raf = requestAnimationFrame(frame);
  const R = {
    done: null,
    get over() { return stopped; },
    stop() { if (stopped) return; stopped = true; cancelAnimationFrame(raf); g.clearRect(0, 0, w, h); },
  };
  return R;
}
