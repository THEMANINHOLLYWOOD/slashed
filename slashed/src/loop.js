// The loop: the share poster, alive for ten seconds, and then the same frame
// again. 1080×1920, made to be posted as a video.
//
// It is the poster's own type (share.js), set inside the part of a 9:16 frame
// that Reels, TikTok and Stories leave uncovered, so any frame of it works as
// the still and nothing that matters sits under an app's buttons. The three
// figures at the foot of the poster are left off: a video is watched, not read.
// What moves:
//   · the dunes, rolling in (their looping mode: one swell's width per loop,
//     so the last frame hands over to the first with nothing to hide);
//   · the card, floating, every part of its motion a whole number of turns
//     per loop;
//   · one cut. At 7.5 s (the downbeat of the last bar of the score) a line of
//     light is drawn across the frame behind the card, a wave of light runs
//     out through the dunes from it, the card is knocked once round, and a
//     sheen crosses the name. Everything the cut starts has died away before
//     the loop point.
//
// `draw(t)` paints the frame for any time t; nothing here keeps a clock, so
// the same code plays live in the share sheet and renders the video frames.

import * as THREE from 'three';
import { Dunes } from './dunes.js';
import { roomEnv } from './kit.js';
import { storyType, storyFacts, font, SERIF } from './share.js';

export const LOOP = {
  T: 10,            // seconds
  fps: 30,
  w: 1080, h: 1920,
  bpm: 96,          // sixteen beats to the loop
  cut: 7.5,         // beat 13
};

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// From rest to 1 with no kick at the start and a long tail: a critically damped spring let go.
const settle = (t, rate) => (t <= 0 ? 0 : 1 - Math.exp(-rate * t) * (1 + rate * t));

// What the apps put over a 9:16 video, in pixels of 1080×1920. Reels covers the most at the top (220) and the
// bottom (420); TikTok's buttons take the most on the right (120). The type and the card stay inside.
const SAFE = { top: 250, bottom: 420, right: 120 };

// The resting lamp: where it stands and how strong it is. Standing in the mirror of the resting face it needs very
// little: at 0.12 the card's mean brightness swings between about 110 and 165 of 255 as it sways, with nothing
// near white (at 0.6 an eighth of the face was). Measured with dev/loop-check.js `card()`.
const REST = { from: [4, 3, 3], level: 0.12 };

// The line of the cut, as an angle above the horizontal: a slash.
const SLASH = 60 * Math.PI / 180;

function layer(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  return c;
}

export class Loop {
  /**
   * @param facts  from posterFacts()
   * @param stage  the CardScene: lends the card's geometry and materials
   * @param dress  optional (rig) => undo, puts the type's word on the card (types.js `dressType`)
   * @param scale  1 renders 1080×1920; the live preview asks for less
   */
  constructor({ facts, stage, dress = null, scale = 1 }) {
    this.facts = facts;
    this.stage = stage;
    this.dress = dress;
    this.plain = false;                 // true leaves the grain off (for measuring)
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d', { alpha: false });

    // The room behind: the poster's dunes, in their looping mode.
    this.dc = document.createElement('canvas');
    this.dunes = new Dunes(this.dc, { auto: false, preserve: true, grain: 0, seed: (facts.year % 7) + 0.3, loop: LOOP.T, hand: 0 });
    this.dunes.mood({ horizon: 0.72, swell: 1.05, sun: 0.6, gain: 0.56 }, true);

    // The card: the stage's own slab and maps, on a renderer of its own so the stage is left alone.
    const r = (this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }));
    r.setClearColor(0x000000, 0);
    r.setPixelRatio(1);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.16;
    const sc = (this.scene = new THREE.Scene());
    this.env = roomEnv(r);
    sc.environment = this.env;
    sc.environmentIntensity = 1.7;
    this.cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
    this.cam.position.set(0, 0, 4.4);
    this.rig = new THREE.Group();
    this.rig.add(new THREE.Mesh(stage.geo, stage.cardMats));
    // A weak key and a strong room: the key is one broad lamp, and a metal face turned to it goes flat white.
    // The room's strips give the same card a streak that travels instead.
    const key = new THREE.DirectionalLight(0xf1f4ff, 0.8);   // lower than the still's: here the card turns through it
    key.position.set(-2, 5, 4);
    const rim = new THREE.DirectionalLight(0xc4d2ec, 2);
    rim.position.set(4, 2, -5);
    // The lamp the card rests in. It sits where the resting face mirrors it into the lens, so for the nine seconds
    // the card is not turning it reads as metal and not as a dark slab, and its sway moves the light across it.
    // It goes out for the turn (a face swung through it would go white) and comes back as the card comes home.
    this.rest = new THREE.DirectionalLight(0xf3f5ff, 0);
    this.rest.position.set(...REST.from);
    // The light of the cut: it comes from where the line starts, low and to the left.
    this.flash = new THREE.DirectionalLight(0xc8d5ee, 0);
    this.flash.position.set(-3.5, -3, 5);
    sc.add(this.rig, key, rim, this.rest, this.flash);
    this.undress = dress ? dress(this.rig) : null;

    this.resize(scale);
  }

  /** Change the working resolution (1 = 1080×1920). Everything cached is redrawn. */
  resize(scale) {
    const s = (this.s = scale);
    const { w: W, h: H } = LOOP;
    const cw = Math.round(W * s), ch = Math.round(H * s);
    this.canvas.width = cw; this.canvas.height = ch;

    // Type: set once, the poster's own layout.
    const type = (this.type = layer(cw, ch));
    const tg = type.getContext('2d');
    tg.scale(s, s);
    const L = (this.L = storyType(tg, W, H, this.facts, { wordY: SAFE.top + 86, bottom: H - SAFE.bottom - 10, right: SAFE.right }));
    storyFacts(tg, W, H, this.facts, L, { rows: false });

    // The name once more, pale, for the sheen that crosses it.
    const n = L.name, pad = n.size * 0.3;
    this.nameBox = { x: n.x - pad, y: n.y - pad, w: W - n.x + pad, h: n.h + pad * 2 };
    const hi = (this.nameHi = layer(this.nameBox.w * s, this.nameBox.h * s));
    const hg = hi.getContext('2d');
    hg.scale(s, s);
    hg.textAlign = 'left'; hg.textBaseline = 'top';
    font(hg, 400, n.size, SERIF, 'italic');
    hg.fillStyle = '#eef2fa';
    n.lines.forEach((l, i) => hg.fillText(l, pad, pad + i * n.lh));
    this.sheen = layer(hi.width, hi.height);

    // The frame's falloff and the wash under the type: the poster's, in one layer.
    const shade = (this.shade = layer(cw, ch));
    const vg = shade.getContext('2d');
    vg.scale(s, s);
    const vx = W * 0.52, vy = H * 0.3;
    const v = vg.createRadialGradient(vx, vy, Math.min(W, H) * 0.12, vx, vy, Math.max(W, H) * 0.74);
    v.addColorStop(0, 'rgba(6,5,4,0)'); v.addColorStop(0.5, 'rgba(6,5,4,.6)'); v.addColorStop(1, 'rgba(6,5,4,.97)');
    vg.fillStyle = v; vg.fillRect(0, 0, W, H);
    const wash = vg.createLinearGradient(0, 0, 0, H);
    wash.addColorStop(0, 'rgba(6,5,4,.35)'); wash.addColorStop(0.32, 'rgba(6,5,4,0)');
    wash.addColorStop(0.6, 'rgba(6,5,4,.55)'); wash.addColorStop(1, 'rgba(6,5,4,.94)');
    vg.fillStyle = wash; vg.fillRect(0, 0, W, H);

    // Dunes are soft: above 720 px wide nothing more is gained.
    const dk = Math.min(1, 720 / cw);
    this.dunes.resize(Math.round(cw * dk), Math.round(ch * dk));

    // The card's own picture.
    const c = L.card;
    this.renderer.setSize(Math.round(c.w * s), Math.round(c.h * s), false);
    this.cam.aspect = c.w / c.h;
    this.cam.updateProjectionMatrix();

    // The line of the cut runs through the middle of the card, from below the frame to above it.
    const dx = Math.cos(SLASH), dy = -Math.sin(SLASH);
    const back = (H + 80 - c.cy) / -dy, fwd = (c.cy + 80) / -dy;
    this.cutA = [c.cx - dx * back, c.cy - dy * back];
    this.cutB = [c.cx + dx * fwd, c.cy + dy * fwd];
    this.dunes.pulse(this.cutA[0] / W, this.cutA[1] / H, this.cutB[0] / W, this.cutB[1] / H);
    this.dunes.cut.t = -1;

    // Grain: one tile of specks, laid down at a new offset each frame.
    const tile = layer(192, 192);
    const ng = tile.getContext('2d');
    const id = ng.createImageData(192, 192);
    let seed = 1234567;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < id.data.length; i += 4) {
      const k = rand();
      const white = k > 0.5;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = white ? 255 : 0;
      id.data[i + 3] = Math.round(Math.abs(k - 0.5) * 2 * (white ? 17 : 26));   // light: grain costs a video encoder bits
    }
    ng.putImageData(id, 0, 0);
    this.grain = this.g.createPattern(tile, 'repeat');
  }

  /** Everything that moves, at time t (seconds, already wrapped into the loop). */
  at(t) {
    const { T, cut } = LOOP;
    const p = (t / T) * TAU;
    const tc = t - cut;                                   // since the cut; negative before it
    const gone = 1 - smooth(T - 0.9, T, t);               // whatever the cut started is over by the loop point
    const before = tc < 0 ? smooth(cut - 1.5, cut - 0.06, t) : 0;

    // The card draws back a little before the cut, and is let go by it: once round, then a long settle.
    const wind = tc < 0 ? before : 1 - settle(tc, 16);
    const turn = tc < 0 ? 0 : 1 - (1 - settle(tc, 5.4)) * gone;
    return {
      tc, gone,
      ry: 0.42 + 0.15 * Math.sin(p) + 0.04 * Math.sin(2 * p + 1.1) - 0.13 * wind + TAU * turn,
      rx: -0.3 + 0.05 * Math.sin(p + 0.9) + 0.04 * wind,
      rz: 0.08 + 0.018 * Math.sin(2 * p),
      y: 14 * Math.sin(2 * p + 0.4),
      flash: tc < 0 ? 0 : Math.exp(-tc * 3) * smooth(0, 0.05, tc) * gone,
      // The resting lamp dims as the card draws back, is out for the turn, and is home by the loop point.
      rest: tc < 0 ? 1 - 0.45 * before : Math.max(0.55 * (1 - smooth(0, 0.08, tc)), 1 - (1 - settle(tc - 0.9, 4)) * gone),
      // The room dims as the card draws back, and the cut lights it.
      gain: 0.56 * (1 - 0.2 * (tc < 0 ? before : Math.exp(-tc * 7)) + (tc < 0 ? 0 : 0.5 * Math.exp(-tc * 1.5) * smooth(0, 0.1, tc) * gone)),
    };
  }

  draw(time) {
    const { T, w: W, h: H } = LOOP;
    const t = ((time % T) + T) % T;
    const m = this.at(t);
    const g = this.g, s = this.s;
    const frame = Math.round(t * 60);

    // The room.
    const d = this.dunes;
    if (!d.dead) {
      d.cur.gain = d.tgt.gain = m.gain;
      d.cut.t = m.tc >= 0 ? m.tc : -1;
      d.render(t, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.dc, 0, 0, this.canvas.width, this.canvas.height);
    } else {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#060504';
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    g.drawImage(this.shade, 0, 0);

    g.setTransform(s, 0, 0, s, 0, 0);
    if (m.tc >= 0) this.slash(g, m);

    // The card.
    const c = this.L.card;
    this.rig.rotation.set(m.rx, m.ry, m.rz);
    this.rig.scale.setScalar(1.2);
    this.flash.intensity = 2.2 * m.flash;
    this.rest.intensity = (this.restLevel ?? REST.level) * m.rest;
    this.renderer.render(this.scene, this.cam);
    const pool = g.createRadialGradient(c.cx, c.cy + c.h * 0.08, 0, c.cx, c.cy + c.h * 0.08, c.w * 0.6);
    const pk = 0.1 + 0.16 * m.flash;
    pool.addColorStop(0, `rgba(214,222,234,${pk})`); pool.addColorStop(1, 'rgba(214,222,234,0)');
    g.fillStyle = pool; g.fillRect(c.cx - c.w, c.cy - c.h, c.w * 2, c.h * 2);
    g.save();
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = c.w * 0.06 * s; g.shadowOffsetY = c.w * 0.035 * s;
    g.drawImage(this.renderer.domElement, c.cx - c.w / 2, c.cy - c.h / 2 + m.y, c.w, c.h);
    g.restore();

    // The type, and the sheen the cut sends across the name.
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.type, 0, 0);
    const u = clamp((m.tc - 0.1) / 1.15);
    if (m.tc >= 0.1 && u < 1) {
      const b = this.nameBox, sh = this.sheen, sg = sh.getContext('2d');
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.globalCompositeOperation = 'source-over';
      sg.clearRect(0, 0, sh.width, sh.height);
      sg.drawImage(this.nameHi, 0, 0);
      // A band leaning the way the cut leans, crossing left to right.
      const e = u * u * (3 - 2 * u);
      const bw = 260 * s, x = (-bw + (b.w * s + 2 * bw) * e), lean = (b.h * s) / Math.tan(SLASH);
      const band = sg.createLinearGradient(x - bw, sh.height, x + bw + lean, 0);
      band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,1)'); band.addColorStop(1, 'rgba(255,255,255,0)');
      sg.globalCompositeOperation = 'destination-in';
      sg.fillStyle = band; sg.fillRect(0, 0, sh.width, sh.height);
      g.globalAlpha = 0.9 * Math.sin(Math.PI * u) * m.gone;
      g.drawImage(sh, Math.round(b.x * s), Math.round(b.y * s));
      g.globalAlpha = 1;
    }

    // Grain over everything, so the dark gradients do not band once a video encoder has been at them.
    if (this.plain) return;
    g.save();
    g.translate(-((frame * 73) % 192), -((frame * 151) % 192));
    g.fillStyle = this.grain;
    g.fillRect(0, 0, this.canvas.width + 192, this.canvas.height + 192);
    g.restore();
  }

  /** The cut: a stroke of light that runs the length of its line and leaves a trail that follows it out. */
  slash(g, m) {
    const tc = m.tc;
    const head = Math.pow(clamp(tc / 0.15), 3);           // held for an instant, then gone all at once
    const tail = smooth(0.08, 0.95, tc);
    if (tail >= 0.999) return;
    const a = (tc < 0.15 ? 1 : Math.exp(-(tc - 0.15) * 3.2)) * m.gone;
    const [ax, ay] = this.cutA, [bx, by] = this.cutB;
    const x0 = ax + (bx - ax) * tail, y0 = ay + (by - ay) * tail;
    const x1 = ax + (bx - ax) * head, y1 = ay + (by - ay) * head;
    if (head <= tail) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const stroke = (w, col) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    stroke(110, `rgba(150,168,200,${0.045 * a})`);
    stroke(34, `rgba(190,204,228,${0.11 * a})`);
    stroke(8, `rgba(222,230,244,${0.42 * a})`);
    stroke(2.4, `rgba(246,249,255,${0.95 * a})`);
    g.restore();
  }

  destroy() {
    if (this.undress) this.undress();
    this.dunes.destroy();
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
