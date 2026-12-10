// The opening: a card sealed in clear film, hanging in the light, and one
// instruction. Draw a line across it — with a finger or the cursor — and the
// film is cut along exactly that line.
//
// How the cut plays, in order:
//   the blade lands   a line of light crosses the screen (src/blade.js), the cut
//                     edge of the film goes white-hot, sparks leave ahead of the
//                     blade, and the top piece slips a little along the cut
//   one held instant  nothing else moves: the eye gets to see what happened
//   it lets go        the lens is knocked, the top piece is carried off the way
//                     the hand was going and the rest drops off the card
//   the card          jumps, lies down, turns over and shows its name
//
// The cut is real geometry: each piece is the whole pouch drawn with a clipping
// plane, and the plane is the one that contains the stroke and the lens.
// Clearance: the film is modelled round the card (it sits 7 thousandths of a
// card-height off each face) and the pieces only ever leave in the plane of the
// card or away from it, so nothing passes through the card on the way out.

import * as THREE from 'three';
import { CARD, TAU, AZ, lerp, smooth, damp, ease, span, canvas2d } from './kit.js';
import { FONT, faceIn, whenFace } from './util.js';
import { GOLD } from './gold.js';
import { plasticMat, crinkleNormal, Sparks } from './plastic.js';

const PW = 1.34, PH = 2.06;
const INK = '#f5efe2', SILVER = '#dde2ea';   // the share picture's cream and silver
const CARD_S = 1.0;
const NAME_S = 1.9;                       // how big the card is once it is out
const HOLD = 0.11;                        // the held instant after the blade lands, in seconds

const va = new THREE.Vector3();
const vd = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const eu = new THREE.Euler();
const ma = new THREE.Matrix4();
const plane = new THREE.Plane();

/** Two sheets of film sealed top and bottom, drawn tight over a card standing on end. */
function packGeometry() {
  const nu = 44, nv = 68, crimp = 0.085;
  const cw = CARD.h / 2, ch = CARD.w / 2;                     // the card's half-size, on end
  const pos = [], uv = [], idx = [];
  const tri = (x) => Math.abs((x % 1) - 0.5) * 2;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        const x = (u - 0.5) * PW;
        let y = (v - 0.5) * PH;
        const e = Math.min(v, 1 - v) / crimp;                 // 0 at the sealed end, 1 where the body begins
        const body = smooth(0.7, 2.4, e);
        // Over the card the film is pulled tight; beyond it the two sheets fall together, loose and creased.
        const out = Math.hypot(Math.max(0, Math.abs(x) - cw), Math.max(0, Math.abs(y) - ch));
        const hug = 1 - smooth(0, 0.1, out);
        const loose = smooth(0.02, 0.2, out);
        const crease = 0.5 + 0.28 * Math.sin(x * 23 + y * 7 + Math.sin(y * 9) * 1.3) + 0.22 * Math.sin(x * 11 - y * 19 + 2);
        const air = 0.013 * loose * Math.pow(Math.sin(Math.PI * u), 0.6) * crease;
        const taut = 0.0008 * hug * Math.sin(x * 31 + y * 43);
        const z = side * (0.004 + body * (0.0105 * hug + air + taut));
        if (j === 0 || j === nv) y += (j === 0 ? -1 : 1) * 0.014 * tri(u * 22);   // the zig-zag edge of a sealed pouch
        pos.push(x, y, z);
        uv.push(side > 0 ? u * 0.5 : 0.5 + (1 - u) * 0.5, v);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * What is printed on the film. Everything else is clear: the sealed ends are
 * ribbed silver, a matte band across the front carries the title, and a dotted
 * line shows where to cut.
 */
/** The Slashed mark, centred on cx: the serif word, the gold stroke through it, and the year after it. */
function mark(g, cx, y, size, year) {
  const yy = `\u2019${String(year).slice(-2)}`;
  g.font = `400 ${size}px ${FONT.display}`;
  const w = g.measureText('Slashed').width;
  g.font = `italic 400 ${size * 0.62}px ${FONT.display}`;
  const wy = year ? g.measureText(yy).width + size * 0.2 : 0;
  const x = cx - (w + wy) / 2;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `400 ${size}px ${FONT.display}`;
  g.fillStyle = INK; g.fillText('Slashed', x, y);
  g.strokeStyle = GOLD; g.lineWidth = Math.max(2, size * 0.035); g.lineCap = 'round';
  g.beginPath(); g.moveTo(x - size * 0.1, y - size * 0.1); g.lineTo(x + w + size * 0.1, y - size * 0.44); g.stroke();
  if (year) {
    g.font = `italic 400 ${size * 0.62}px ${FONT.display}`;
    g.fillStyle = SILVER; g.fillText(yy, x + w + size * 0.2, y);
  }
  return w + wy;
}

/** Caps, spaced out, centred on cx. */
function caps(g, text, cx, y, size, track) {
  g.font = `500 ${size}px ${FONT.mono}`;
  g.textAlign = 'left';
  let x = cx - (g.measureText(text).width + (text.length - 1) * track) / 2;
  for (const ch of text) { g.fillText(ch, x, y); x += g.measureText(ch).width + track; }
}

/** One face's tape: a dark band with silver edges, the mark big on the front, small on the back. */
function tape(g, x0, w, b0, b1, aspect, front, year) {
  g.fillStyle = '#0b0b0d'; g.fillRect(x0, b0, w, b1 - b0);
  g.fillStyle = '#d3d8e0'; g.fillRect(x0, b0, w, 2); g.fillRect(x0, b1 - 2, w, 2);
  g.save();
  g.translate(x0 + w / 2, 0);
  g.scale(1 / aspect, 1);                  // from here on, one unit across is as long on the pack as one unit down
  const room = w * aspect;                 // the band's true width in those units
  if (front) {
    g.font = `400 100px ${FONT.display}`;
    const at100 = g.measureText('Slashed').width
      + (g.font = `italic 400 62px ${FONT.display}`, g.measureText('\u201926').width) + 20;
    const size = Math.min(132, (room - 84) / at100 * 100);
    const mid = (b0 + b1) / 2;
    mark(g, 0, mid + size * 0.22, size, year);
    g.fillStyle = 'rgba(211,216,224,.72)';
    caps(g, 'YOUR YEAR IN REVIEW', 0, b1 - 30, 15, 5);
    g.fillStyle = GOLD; g.fillRect(-18, b1 - 58, 36, 1.5);
  } else {
    mark(g, 0, (b0 + b1) / 2 + 16, 56, year);
  }
  g.restore();
}

function drawPack(g, bump, year) {
  const W = 1024, H = 1024, half = 512;
  g.clearRect(0, 0, W, H);
  // sealed ends, both faces
  for (const y0 of [0, H * 0.915]) {
    const gr = g.createLinearGradient(0, y0, 0, y0 + H * 0.085);
    gr.addColorStop(0, '#c9ccd2'); gr.addColorStop(0.5, '#8d9097'); gr.addColorStop(1, '#bfc2c8');
    g.fillStyle = gr; g.fillRect(0, y0, W, H * 0.085);
  }
  // The faces are half the texture wide but most of the pack's height, so a texture pixel is wider on the pack than
  // it is tall. Everything lettered is drawn squeezed by ASPECT, so it lands on the film in its true shape.
  const ASPECT = (PW / half) / (PH / H);
  const b0 = H * 0.52, b1 = H * 0.8;
  for (const x0 of [0, half]) tape(g, x0, half, b0, b1, ASPECT, x0 === 0, year);
  // where to cut
  g.fillStyle = '#d3d8e0';
  for (let k = 0; k <= 30; k++) {
    const t = k / 30;
    g.beginPath(); g.ellipse(lerp(46, half - 46, t), lerp(H * 0.31, H * 0.2, t), 2.6 / ASPECT, 2.6, 0, 0, TAU); g.fill();
  }

  // relief: fine ribs across the sealed ends
  bump.fillStyle = '#808080'; bump.fillRect(0, 0, W, H);
  for (let x1 = 0; x1 < W; x1 += 7) {
    bump.fillStyle = '#c4c4c4';
    bump.fillRect(x1, 0, 3, H * 0.085); bump.fillRect(x1, H * 0.915, 3, H * 0.085);
  }
}

function build(S) {
  if (S.pack) return S.pack;
  const geo = packGeometry();
  const [cc, cg] = canvas2d(1024, 1024);
  const [bc, bg] = canvas2d(1024, 1024);
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bc);
  const crinkle = (S.crinkle = S.crinkle || crinkleNormal(512, 7));
  // One piece of the pouch: the clear film, and the ink on it (a hair inside the film, under its gloss).
  const piece = (clip) => {
    const film = plasticMat({ normalMap: crinkle, normalScale: 1.5 });
    const ink = new THREE.MeshStandardMaterial({
      map, alphaTest: 0.5, bumpMap: bump, bumpScale: 2.2, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.3, side: THREE.DoubleSide,
    });
    if (clip) { film.clippingPlanes = [clip]; ink.clippingPlanes = [clip]; }
    const g = new THREE.Group();
    const a = new THREE.Mesh(geo, ink), b = new THREE.Mesh(geo, film);
    a.scale.z = 0.97;
    b.renderOrder = 2;
    g.add(a, b);
    return { g, film, ink };
  };
  const rig = new THREE.Group();
  const whole = piece(null);
  rig.add(whole.g);
  const halves = [0, 1].map(() => {
    const clip = new THREE.Plane();
    const P = piece(clip);
    P.g.visible = false;
    const g = new THREE.Group();
    g.add(P.g);
    rig.add(g);
    return { g, mesh: P.g, film: P.film, clip, local: new THREE.Plane() };
  });
  S.world.add(rig);
  const sparks = new Sparks(S.world, 132);
  S.pack = { rig, whole: whole.g, halves, sparks, cg, bg, map, bump, year: null };
  return S.pack;
}

/** A point on the screen (NDC) → the plane the pack hangs in. */
function onPackPlane(S, x, y, out) {
  S.caster.setFromCamera({ x, y }, S.camera);
  vd.copy(S.camera.position).sub(S.pack.rig.position).normalize();
  plane.setFromNormalAndCoplanarPoint(vd, S.pack.rig.position);
  return S.caster.ray.intersectPlane(plane, out);
}

const WIDE = { at: [0, 0.1, 0], az: 0, el: 0, box: [2.5, 4.5], shift: [0, 0.1] };
const OUT = { at: [0, 0.3, 0], az: -6, el: 2, box: [3.9, 5.2], shift: [0, 0.16] };

export const pack = {
  lens: { range: 2.4, near: 2.6, bloom: 0.62, streak: 0.6, fog: 0.02, haze: 1.2, par: 2.4 },
  caption: [0, -2, 0, 0.8],
  fadeIn: 1.4,
  setup(S, p) {
    const st = S.state, K = build(S);
    if (K.year !== p.year) {
      const print = () => { drawPack(K.cg, K.bg, K.year || ''); K.map.needsUpdate = true; K.bump.needsUpdate = true; };
      K.year = p.year;
      print();
      // Printed before the web fonts were in (a slow connection: the page only waits for them so long), the title is
      // set in the system's serif, a fifth wider than the pack was drawn for, and it used to stay that way for the
      // whole visit. Now it prints itself again the moment they arrive.
      if (!K.typed && !(K.typed = faceIn()) && !K.waiting) { K.waiting = true; whenFace(() => { K.typed = true; K.waiting = false; print(); }); }
    }
    st.K = K;
    st.phase = 'idle';
    st.trail = []; st.taps = 0; st.cutT = 0; st.cr = 0; st.done = false;
    st.hint = 2.6; st.shake = 0;
    K.rig.visible = true;
    K.rig.position.set(0, 0.25, 0);
    K.rig.quaternion.identity();
    K.whole.visible = true;
    K.halves.forEach((h) => { h.mesh.visible = false; h.g.position.set(0, 0, 0); h.g.quaternion.identity(); h.film.userData.u.uCurl.value = 0; h.film.userData.u.uHot.value = 0; });
    K.sparks.points.visible = false;
    // The card is in there from the first frame, standing on end.
    S.heroOn();
    S.hero.scale.setScalar(CARD_S);
    S.hero.rotation.set(0, 0, Math.PI / 2);
    S.light({ from: [-1.6, 13, 5.5], at: [0, 0.2, 0], angle: 11, power: 620, haze: 1.3, rim: 2.2, rimFrom: [6, 3, -8], fill: 0.14 });
    S.shoot({ ...WIDE, box: [2.9, 5.2] }, WIDE, 5, ease.out);
  },

  /** Cut the pack along the screen line through two NDC points. */
  slash(S, x0, y0, x1, y1) {
    const st = S.state, K = st.K;
    if (st.phase !== 'idle') return;
    const A = onPackPlane(S, x0, y0, new THREE.Vector3());
    const B = onPackPlane(S, x1, y1, new THREE.Vector3());
    if (!A || !B) return;
    // The plane that holds the stroke and the lens: everything on one side of
    // it is one piece of the pouch.
    const cut = new THREE.Plane().setFromCoplanarPoints(S.camera.position, A, B);
    K.rig.updateWorldMatrix(true, true);
    ma.copy(K.rig.matrixWorld).invert();
    const local = cut.clone().applyMatrix4(ma);
    if (local.normal.y < 0) local.negate();                    // piece 0 is always the upper one
    K.halves[0].local.copy(local);
    K.halves[1].local.copy(local).negate();
    K.halves.forEach((h) => { h.film.userData.u.uCut.value.set(h.local.normal.x, h.local.normal.y, h.local.normal.z, h.local.constant); });
    st.n = local.normal.clone();                              // which way the pieces part (pack space)
    st.along = B.clone().sub(A).normalize().transformDirection(ma);
    st.A = A.clone().addScaledVector(B.clone().sub(A), -0.35);
    st.B = B.clone().addScaledVector(B.clone().sub(A), 0.35);
    K.whole.visible = false;
    K.halves.forEach((h) => { h.mesh.visible = true; });
    st.phase = 'cut';
    st.cutT = 0; st.cr = 0;
    st.pose0 = K.rig.quaternion.clone();
    st.scale0 = K.rig.scale.x;
    // The way the hand was going, in the world: the lens is knocked that way, and the sparks fly that way.
    st.go = B.clone().sub(A).normalize();
    st.mid = A.clone().add(B).multiplyScalar(0.5);
    // Sparks leave the cut where it crosses the pouch, thrown ahead of the blade.
    {
      const a = A.clone().applyMatrix4(ma), b = B.clone().applyMatrix4(ma);
      let t0 = 0, t1 = 1;
      const d = b.clone().sub(a);
      const lim = (p, q) => { if (Math.abs(p) < 1e-9) return; const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); };
      lim(-d.x, a.x + PW / 2); lim(d.x, PW / 2 - a.x); lim(-d.y, a.y + PH / 2); lim(d.y, PH / 2 - a.y);
      if (t1 > t0) {
        const p0 = a.clone().addScaledVector(d, t0).applyMatrix4(K.rig.matrixWorld), p1 = a.clone().addScaledVector(d, t1).applyMatrix4(K.rig.matrixWorld);
        st.mid.copy(p0).add(p1).multiplyScalar(0.5);
        const fwd = S.camera.position.clone().sub(st.mid).normalize();
        K.sparks.fire(p0, p1, st.go, st.n.clone().transformDirection(K.rig.matrixWorld), fwd, 1);
      }
    }
    // Follow it out, then go in on the name.
    const nx = -CARD.name[0] * NAME_S + 0.3, ny = 0.3 + CARD.name[1] * NAME_S + 0.12;
    // On an upright screen the whole card is the close-up, so it stays centred.
    const tall = S.h_ > S.w_;
    st.close = tall
      ? { at: [0, 0.32, 0.35], az: 5, el: -3, box: [3.25, 2.1], shift: [0, 0.08] }
      : { at: [nx, ny, 0.35], az: 9, el: -4, box: [2.0, 1.5], shift: [0, 0.1] };
    S.shoot(WIDE, OUT, 1.9, ease.inOut);
    S.look.bloom += 0.22;                                      // on the look itself, so it does not ease in
    S.emit('slashed', { x0, y0, x1, y1, rect: pack.rect(S), hold: HOLD });
    if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(22);
  },

  /** For keyboards, and for anyone who taps instead of swiping. */
  auto(S) {
    const st = S.state;
    if (st.phase !== 'idle') { if (st.cutT > 1.8) st.skip = true; return; }
    const r = pack.rect(S);
    pack.slash(S, r.x0 - 0.1, lerp(r.y0, r.y1, 0.42), r.x1 + 0.1, lerp(r.y0, r.y1, 0.68));
  },

  /** The pack's bounding box on screen, in NDC. */
  rect(S) {
    const K = S.state.K;
    K.rig.updateWorldMatrix(true, false);
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      va.set((sx * PW) / 2, (sy * PH) / 2, 0).applyMatrix4(K.rig.matrixWorld).project(S.camera);
      x0 = Math.min(x0, va.x); x1 = Math.max(x1, va.x); y0 = Math.min(y0, va.y); y1 = Math.max(y1, va.y);
    }
    return { x0, y0, x1, y1 };
  },

  move(S, dx, dy, e) {
    const st = S.state;
    if (st.phase !== 'idle') return;
    if (e.pointerType === 'touch' && !S.ptr.down) return;
    const now = performance.now();
    st.trail.push({ x: S.ptr.x, y: S.ptr.y, t: now });
    while (st.trail.length > 2 && now - st.trail[0].t > 240) st.trail.shift();
    if (st.trail.length < 3) return;
    const a = st.trail[0], b = st.trail[st.trail.length - 1];
    const w = S.w_ / 2, h = S.h_ / 2;
    const len = Math.hypot((b.x - a.x) * w, (b.y - a.y) * h);
    const speed = len / Math.max(1, b.t - a.t);               // px per ms
    if (speed < 0.45) return;
    // How much of that stroke lies across the pack?
    const r = pack.rect(S);
    let t0 = 0, t1 = 1;
    const ddx = b.x - a.x, ddy = b.y - a.y;
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-9) return q >= 0;
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
      return true;
    };
    if (!(clip(-ddx, a.x - r.x0) && clip(ddx, r.x1 - a.x) && clip(-ddy, a.y - r.y0) && clip(ddy, r.y1 - a.y))) return;
    const inside = (t1 - t0) * len;
    const need = Math.min((r.x1 - r.x0) * w, (r.y1 - r.y0) * h) * 0.62;
    if (inside >= need) { st.trail = []; pack.slash(S, a.x, a.y, b.x, b.y); }
  },

  /** Show the move: a ghost of a blade crosses the pack along the dotted line (drawn by src/blade.js). */
  hint(S) {
    const r = pack.rect(S);
    S.emit('hint', { x0: r.x0 - 0.06, y0: lerp(r.y0, r.y1, 0.4), x1: r.x1 + 0.06, y1: lerp(r.y0, r.y1, 0.7) });
  },

  tap(S) {
    const st = S.state;
    if (st.phase !== 'idle') { if (st.cutT > 1.6) st.skip = true; return true; }
    // A tap is not a slash: the pack shrugs, and shows you the move.
    st.taps++;
    st.shake = 1;
    if (st.taps >= 2 || S.reduced) pack.auto(S);
    else { pack.hint(S); st.hint = 4.2; }
    return true;
  },

  update(S, dt, el) {
    const st = S.state, K = st.K, t = S.time;
    if (st.phase === 'idle') {
      // Hanging in the light, turning a little toward the hand.
      st.shake *= Math.exp(-5 * dt);
      const hx = S.ptr.on ? -S.ptr.y * 0.22 : 0, hy = S.ptr.on ? S.ptr.x * 0.4 : 0;
      st.hx = lerp(st.hx || 0, hx, damp(5, dt));
      st.hy = lerp(st.hy || 0, hy, damp(5, dt));
      eu.set(st.hx + Math.sin(t * 0.7) * 0.04, st.hy + Math.sin(t * 0.5) * 0.16 + Math.sin(t * 38) * 0.05 * st.shake, Math.sin(t * 0.6 + 1) * 0.025 + 0.02);
      K.rig.quaternion.setFromEuler(eu);
      K.rig.position.y = 0.25 + Math.sin(t * 0.9) * 0.035;
      K.rig.scale.setScalar(ease.out(span(el, 0, 1.2)) * 0.06 + 0.94);
      S.heroRig.position.copy(K.rig.position);
      S.heroRig.quaternion.copy(K.rig.quaternion);
      S.heroRig.scale.copy(K.rig.scale);

      // Left alone, it shows the move every few seconds.
      const tr = st.trail;
      const busy = tr.length > 1 && performance.now() - tr[tr.length - 1].t < 400;
      st.hint -= busy ? 0 : dt;
      if (st.hint <= 0) { st.hint = 4.2; pack.hint(S); }
      // …and if the move is never made, after the second showing it makes it itself: nobody waits at the seal.
      st.idle = busy ? 0 : (st.idle || 0) + dt;
      if (st.idle > 11.5) { st.idle = -99; pack.auto(S); }
      return;
    }

    // ---- cut
    // The blade has landed. For one held instant nothing lets go; then everything does.
    st.cr += dt;
    const held = st.cr < HOLD;
    const c = (st.cutT = held ? 0.05 * (st.cr / HOLD) : st.cr - HOLD + 0.05);
    const free = Math.max(0, c - 0.05);                       // seconds since it let go
    K.sparks.step(dt * (held ? 0.1 : 1), S.camera);
    // The frame flares the instant the blade lands, and has let go of it before the film starts to move.
    if (st.cr < 0.6) S.look.exposure = S.lens.exposure + 0.26 * Math.exp(-st.cr * 13);
    // Bare metal facing the lens wants less lamp than film did.
    S.key.intensity = lerp(620, 340, smooth(0.1, 1.3, c));
    S.lens.streak = lerp(0.6, 0.3, smooth(0.3, 1.4, c));
    // The film parts at the cut. The upper piece slips along it, is carried off
    // the way the hand was going and falls; the lower one slides straight down
    // off the card, which stays where it was.
    const slip = ease.out(span(st.cr, 0, HOLD * 0.55));       // during the held instant: the pieces no longer line up
    const way = st.along.x >= 0 ? 1 : -1;
    K.halves.forEach((h, k) => {
      const upper = k === 0;
      // Nothing else moves during the held instant; then the film lets go all at once.
      const part = ease.outQuint(span(c, 0.05, 0.57));
      const U = h.film.userData.u;
      U.uCurl.value = ease.back(span(c, 0.03, 0.34)) * (1 - 0.5 * smooth(0.5, 1.4, c));
      U.uHot.value = Math.exp(-free * 3.4) * (1 - 0.25 * span(st.cr, 0, HOLD));
      if (upper) {
        // Up and off the card first, carried the way the hand went; only then does it start to fall.
        h.g.position.copy(st.n).multiplyScalar(0.36 * part + 2.5 * free);
        h.g.position.addScaledVector(st.along, 0.045 * slip + 0.2 * part + 1.5 * free);
        h.g.position.y -= 2.7 * free * free;
        h.g.position.z += 0.5 * part - 0.7 * free;
        // Whichever way the hand went, the top edge tips away from the lens, and the blade's drag turns it.
        qa.setFromAxisAngle(st.along, -way * (0.3 * part + 2.3 * free));
        qb.setFromAxisAngle(AZ, way * (0.12 * part + 0.9 * free));
      } else {
        const fall = smooth(0.1, 0.5, c);
        h.g.position.copy(st.n).multiplyScalar(-0.06 * part);
        h.g.position.addScaledVector(st.along, -0.012 * slip - 0.03 * part);
        h.g.position.y -= 3.9 * c * c * fall;
        h.g.position.z -= 0.06 * part;
        qa.setFromAxisAngle(st.along, 0.12 * part * fall);
        qb.setFromAxisAngle(AZ, -0.1 * c * fall);
      }
      h.g.quaternion.copy(qa).multiply(qb);
      h.mesh.visible = c < 2.2;
      h.g.updateWorldMatrix(true, true);
      h.clip.copy(h.local).applyMatrix4(h.g.matrixWorld);
    });
    if (c > 2.2) K.rig.visible = false;

    // The lens is knocked the way the blade went, and rings back. (This frame only: the stage places it afresh each time.)
    if (!S.reduced && free > 0 && free < 0.7) {
      const ring = Math.exp(-free * 8.5) * Math.sin(free * 30);
      S.camera.position.addScaledVector(st.go, 0.05 * ring);
      S.camera.rotateZ(-way * 0.006 * ring);
      S.camera.updateMatrixWorld();
    }

    // The card: a small jump as the film lets go, then it lies down, turns its
    // back to the lens and comes forward, all in one move.
    const jump = ease.back(span(c, 0.1, 0.45)) * 0.07;
    const rise = ease.inOut(span(c, 0.3, 1.25));
    const turn = ease.inOut(span(c, 0.42, 1.2));
    const flip = ease.inOut(span(c, 0.75, 1.25));
    const g = S.grabStep(dt, { hover: 0.1 });
    S.heroRig.position.set(0, 0.25 + jump * (1 - rise) + rise * 0.05 + Math.sin(t * 0.8) * 0.02 * flip, rise * 0.35);
    qa.copy(st.pose0).slerp(qb.identity(), rise);
    qb.setFromEuler(eu.set(g.rx + g.hx + 0.16 * flip, g.ry + g.hy + Math.PI * flip + Math.sin(t * 0.5) * 0.05 * flip, 0));
    S.heroRig.quaternion.copy(qa).multiply(qb);
    S.hero.rotation.set(0, 0, (Math.PI / 2) * (1 - turn));
    S.heroRig.scale.setScalar(lerp(st.scale0 * CARD_S, NAME_S, ease.inOut(span(c, 0.4, 1.4))));

    if (!st.closing && c > 2.0) {
      st.closing = true;
      S.shoot(OUT, st.close, 2.6, ease.inOut);
      S.lens.range = 1.1; S.lens.near = 1.3;
      S.emit('named');
    }
    if (!st.done && (c > 5.9 || st.skip)) { st.done = true; S.emit('opened'); }
  },

  down(S) { S.state.trail = []; S.grab.on = S.state.phase !== 'idle' && !!S.pickHero(); },
  up(S) { S.grab.on = false; },
  drag(S, dx, dy) { S.grabDrag(dx, dy); },

  exit(S) {
    const K = S.pack;
    if (!K) return;
    K.rig.visible = false;
    K.sparks.points.visible = false;
  },
};
