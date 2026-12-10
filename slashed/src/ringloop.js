// The year, as something to post: the card in its wreath of the year's cards (wreath.js, drawn by the live
// 3D stage, borrowed while the share sheet is open), the type over silver dunes, and "Wrapped" signed above it.
//
// One class draws all of it, so the picture and the video are the same thing:
//   · `still(fmt)`  the picture, Story 1080×1920 or Square 1080×1080: the first frame of the round
//   · `draw(t)`     the ten-second loop, 1080×1920, on the share score (loop.js LOOP): the wreath breathes and
//                   ripples, lets go before the hit, and on the hit a line of light crosses the frame, a wave runs
//                   out through the dunes, the card is knocked round, the wreath closes on it again with a ring of
//                   light, and a sheen crosses the name. By ten seconds it is the first frame again.
//
// The stage is asked for the wreath at any moment of its round (`S.state.tau`): nothing on it keeps a clock, and
// what drifts with the stage's own time (the dust, the room's reflections) is held still for the film, so the last
// frame hands over to the first.
//
// The words keep to what Reels, TikTok and Stories leave uncovered (loop.js SAFE); the wreath keeps to the room
// between the wordmark and the type, with the picture fading out before either. Merchant names and wire amounts
// never appear: the words are posterFacts() (chapters.js), as on the poster.

import { Dunes } from './dunes.js';
import { LOOP } from './loop.js';
import { WREATH } from './wreath.js';
import { OUT, OPEN } from './finale.js';
const REACHES = 2 * (OUT + OPEN);                   // fully open
import { wordmark, typeBlock, footer, font, SERIF } from './share.js';
import { GLOW_HI } from './gold.js';

const SLASH = 60 * Math.PI / 180;
const STEP = 1 / 30;
const STILL_T = 30;                       // the stage's own clock, held here for the film
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Each frame: where the wordmark and the type stand. The wreath takes the room between them.
export const RING_FRAMES = {
  story: {
    w: 1080, h: 1920, M: 84, right: 120, word: 92, wordY: 336, typeBottom: 1490, foot: 22, footY: 1836, gap: [56, 50],
    type: { maxOne: 230, maxTwo: 176, kicker: 25, kickerGap: 26, chip: 25, chipGap: 28 },
  },
  square: {
    w: 1080, h: 1080, M: 72, right: 72, word: 70, wordY: 132, typeBottom: 958, foot: 18, footY: 1032, gap: [40, 34],
    type: { maxOne: 150, maxTwo: 116, kicker: 20, kickerGap: 20, chip: 20, chipGap: 22 },
  },
};

// The wreath closed and struck (its widest while it is whole), in the stage's units: the frame keeps it in the room.
// Opening as it lets go it reaches a little further, OPEN - 0.26 each side, into the air left above and below.
const SPAN = 2 * (OUT + 0.26) + 0.15;

function layer(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  return c;
}

export class RingLoop {
  /**
   * @param facts   from posterFacts()
   * @param stage   the CardScene, lent for as long as this lives
   * @param dress   optional (rig) => undo: the type's word cut into the card (types.js dressType)
   * @param fmt     'story' | 'square'
   * @param scale   1 renders the frame at full size; the live preview asks for less
   * @param onRelease  called when the stage has been given back
   */
  constructor({ facts, stage, dress = null, fmt = 'story', scale = 1, onRelease = null }) {
    this.facts = facts;
    this.stage = stage;
    this.dress = dress;
    this.onRelease = onRelease;
    this.plain = false;
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d', { alpha: false });
    this.dc = document.createElement('canvas');
    this.dunes = new Dunes(this.dc, { auto: false, preserve: true, grain: 0, seed: (facts.year % 7) + 0.3, loop: LOOP.T, hand: 0 });
    this.dunes.mood({ horizon: 0.72, swell: 1.05, sun: 0.6, gain: 0.56 }, true);
    this.on = false;                       // the stage has been cut to the wreath
    this.format(fmt, scale);
  }

  /** Switch frame and working resolution. */
  format(fmt, scale) {
    this.fmt = RING_FRAMES[fmt] ? fmt : 'story';
    this.F = RING_FRAMES[this.fmt];
    this.resize(scale);
  }

  resize(scale) {
    const s = (this.s = scale), F = this.F, { w: W, h: H } = F;
    const cw = Math.round(W * s), ch = Math.round(H * s);
    this.canvas.width = cw; this.canvas.height = ch;

    // The words, set once: the wordmark over the wreath, the type under it, the footer at the foot.
    this.words = layer(cw, ch);
    const tg = this.words.getContext('2d');
    tg.scale(s, s);
    tg.save();
    tg.shadowColor = 'rgba(0,0,0,.6)'; tg.shadowBlur = 24; tg.shadowOffsetY = 3;
    wordmark(tg, F.M, F.wordY, F.word, this.facts.year);
    tg.restore();
    const name = {};
    const top = typeBlock(tg, this.facts, F.M, F.typeBottom, W - F.M - F.right, F.type, name);
    footer(tg, W, H, F.M, this.facts, F.foot, F.footY);

    // The room the wreath has, and the size it is drawn at there (pixels to the stage's unit).
    const r0 = F.wordY + F.gap[0], r1 = top - F.gap[1];
    const room = Math.max(160, r1 - r0);
    this.cy = r0 + room / 2;
    this.k = Math.min(room, W * 0.9) / SPAN;
    // The picture's box: the full width, as tall as it is wide, its middle on the wreath's.
    const P = (this.P = { x: 0, y: this.cy - W / 2, w: W, h: W });
    this.pw = Math.round(P.w * s); this.ph = Math.round(P.h * s);
    this.frame = { box: [P.w / this.k, P.h / this.k], shift: [0, 0], az: -6, el: 2 };
    this.stage.lend(this.pw, this.ph);
    this.on = false;                       // a new size: the wreath is set up again for it
    this.pic = layer(this.pw, this.ph);
    this.pg = this.pic.getContext('2d');

    // The picture ends the way a pool of light does: in a circle, eased, well clear of the words above and below.
    const mask = (this.mask = layer(this.pw, this.ph));
    const mg = mask.getContext('2d');
    const rIn = (REACHES / 2 + 0.15) * this.k * s, rOut = Math.min(this.pw / 2, rIn + Math.min(room * 0.5, 260) * s);
    const gr = mg.createRadialGradient(this.pw / 2, this.ph / 2, rIn, this.pw / 2, this.ph / 2, Math.max(rIn + 1, rOut));
    for (let i = 0; i <= 8; i++) { const q = i / 8; gr.addColorStop(q, `rgba(0,0,0,${(1 - q * q * (3 - 2 * q)).toFixed(3)})`); }
    mg.fillStyle = gr; mg.fillRect(0, 0, this.pw, this.ph);

    // The sheen the hit sends across the name: the name once more, pale.
    const pad = name.size * 0.3;
    this.nameBox = { x: name.x - pad, y: name.y - pad, w: W - name.x + pad, h: name.h + pad * 2 };
    const hi = (this.nameHi = layer(this.nameBox.w * s, this.nameBox.h * s));
    const hg = hi.getContext('2d');
    hg.scale(s, s);
    hg.textAlign = 'left'; hg.textBaseline = 'top';
    font(hg, 400, name.size, SERIF, 'italic');
    hg.fillStyle = '#fff3cc';                                    // pale gold, over the gold name
    name.lines.forEach((l, i) => hg.fillText(l, pad, pad + i * name.lh));
    this.sheen = layer(hi.width, hi.height);

    // The frame's falloff round the wreath, and the wash the words are set on.
    const shade = (this.shade = layer(cw, ch));
    const vg = shade.getContext('2d');
    vg.scale(s, s);
    const v = vg.createRadialGradient(W / 2, this.cy, Math.min(W, H) * 0.14, W / 2, this.cy, Math.max(W, H) * 0.78);
    v.addColorStop(0, 'rgba(6,5,4,0)'); v.addColorStop(0.5, 'rgba(6,5,4,.55)'); v.addColorStop(1, 'rgba(6,5,4,.96)');
    vg.fillStyle = v; vg.fillRect(0, 0, W, H);
    this.wash = layer(cw, ch);
    const wg = this.wash.getContext('2d');
    const wash = wg.createLinearGradient(0, 0, 0, H);
    const t0 = top / H;
    wash.addColorStop(0, 'rgba(6,5,4,.4)'); wash.addColorStop(Math.max(0.01, (F.wordY + 40) / H), 'rgba(6,5,4,0)');
    wash.addColorStop(Math.max(0.02, t0 - 0.08), 'rgba(6,5,4,0)'); wash.addColorStop(Math.min(0.98, t0 + 0.05), 'rgba(6,5,4,.6)');
    wash.addColorStop(1, 'rgba(6,5,4,.94)');
    wg.fillStyle = wash; wg.setTransform(s, 0, 0, s, 0, 0); wg.fillRect(0, 0, W, H);

    // Dunes are soft: above 720 px wide nothing more is gained.
    const dk = Math.min(1, 720 / cw);
    this.dunes.resize(Math.round(cw * dk), Math.round(ch * dk));

    // The line of the hit runs through the middle of the wreath, from below the frame to above it.
    const cx = W / 2, cy = this.cy, dx = Math.cos(SLASH), dy = -Math.sin(SLASH);
    const back = (H + 80 - cy) / -dy, fwd = (cy + 80) / -dy;
    this.cutA = [cx - dx * back, cy - dy * back];
    this.cutB = [cx + dx * fwd, cy + dy * fwd];
    this.dunes.pulse(this.cutA[0] / W, this.cutA[1] / H, this.cutB[0] / W, this.cutB[1] / H);
    this.dunes.cut.t = -1;

    const tile = layer(192, 192);
    const ng = tile.getContext('2d');
    const id = ng.createImageData(192, 192);
    let seed = 2468135;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < id.data.length; i += 4) {
      const q = rand(), white = q > 0.5;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = white ? 255 : 0;
      id.data[i + 3] = Math.round(Math.abs(q - 0.5) * 2 * (white ? 17 : 26));
    }
    ng.putImageData(id, 0, 0);
    this.grain = this.g.createPattern(tile, 'repeat');
  }

  /** Pose the stage at `tau` seconds into the round, and paint it. */
  seek(tau) {
    const S = this.stage;
    if (!this.on) {
      S.pending = { name: 'wreath', params: { frame: this.frame, dress: this.dress } };
      S.cut();
      this.on = true;
    }
    S.pending = null; S.arriveT = null; S.push = 0; S.fade = 1;
    S.state.tau = tau;
    // Twice: the lens is placed from the frame the shot asks for on the step before.
    for (let i = 0; i < 2; i++) {
      S.time = STILL_T;
      S.lastT = 0;
      S.blind = i === 0;
      S.update(STEP);
    }
    S.blind = false;
  }

  /** The light, the room and the sheen at time t (seconds, already wrapped into the loop). */
  at(t) {
    const { T, cut } = LOOP;
    const tc = t - cut;
    const gone = 1 - smooth(T - 0.9, T, t);
    const before = tc < 0 ? smooth(cut - 1.5, cut - 0.06, t) : 0;
    return {
      tc, gone,
      gain: 0.56 * (1 - 0.2 * (tc < 0 ? before : Math.exp(-tc * 7)) + (tc < 0 ? 0 : 0.5 * Math.exp(-tc * 1.5) * smooth(0, 0.1, tc) * gone)),
    };
  }

  draw(time) {
    const { T } = LOOP;
    const t = ((time % T) + T) % T;
    const m = this.at(t);
    const g = this.g, s = this.s, P = this.P;
    const frame = Math.round(t * 60);

    // The room.
    const d = this.dunes;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    if (!d.dead) {
      d.cur.gain = d.tgt.gain = m.gain;
      d.cut.t = m.tc >= 0 ? m.tc : -1;
      d.render(t, 0);
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.dc, 0, 0, this.canvas.width, this.canvas.height);
    } else {
      g.fillStyle = '#060504';
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    g.drawImage(this.shade, 0, 0);
    g.setTransform(s, 0, 0, s, 0, 0);
    if (m.tc >= 0) this.slash(g, m);
    g.setTransform(1, 0, 0, 1, 0, 0);

    // The wreath, from the stage.
    this.seek(t * (WREATH.T / T));
    const pg = this.pg;
    pg.globalCompositeOperation = 'copy';
    pg.drawImage(this.stage.canvas, 0, 0, this.pw, this.ph);
    pg.globalCompositeOperation = 'destination-in';
    pg.drawImage(this.mask, 0, 0);
    g.drawImage(this.pic, Math.round(P.x * s), Math.round(P.y * s));
    g.drawImage(this.wash, 0, 0);

    // The words, and the sheen the hit sends across the name.
    g.drawImage(this.words, 0, 0);
    const u = clamp((m.tc - 0.1) / 1.15);
    if (m.tc >= 0.1 && u < 1) {
      const b = this.nameBox, sh = this.sheen, sg = sh.getContext('2d');
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.globalCompositeOperation = 'source-over';
      sg.clearRect(0, 0, sh.width, sh.height);
      sg.drawImage(this.nameHi, 0, 0);
      const e = u * u * (3 - 2 * u);
      const bw = 260 * s, x = -bw + (b.w * s + 2 * bw) * e, lean = (b.h * s) / Math.tan(SLASH);
      const band = sg.createLinearGradient(x - bw, sh.height, x + bw + lean, 0);
      band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,1)'); band.addColorStop(1, 'rgba(255,255,255,0)');
      sg.globalCompositeOperation = 'destination-in';
      sg.fillStyle = band; sg.fillRect(0, 0, sh.width, sh.height);
      g.globalAlpha = 0.9 * Math.sin(Math.PI * u) * m.gone;
      g.drawImage(sh, Math.round(b.x * s), Math.round(b.y * s));
      g.globalAlpha = 1;
    }

    if (this.plain) return;
    g.save();
    g.translate(-((frame * 73) % 192), -((frame * 151) % 192));
    g.fillStyle = this.grain;
    g.fillRect(0, 0, this.canvas.width + 192, this.canvas.height + 192);
    g.restore();
  }

  /** The hit: a stroke of light that runs the length of its line and leaves a trail that follows it out. */
  slash(g, m) {
    const tc = m.tc;
    const head = Math.pow(clamp(tc / 0.15), 3);
    const tail = smooth(0.08, 0.95, tc);
    if (tail >= 0.999 || head <= tail) return;
    const a = (tc < 0.15 ? 1 : Math.exp(-(tc - 0.15) * 3.2)) * m.gone;
    const [ax, ay] = this.cutA, [bx, by] = this.cutB;
    const x0 = ax + (bx - ax) * tail, y0 = ay + (by - ay) * tail;
    const x1 = ax + (bx - ax) * head, y1 = ay + (by - ay) * head;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const stroke = (w, col) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    stroke(110, `rgba(232,168,40,${0.045 * a})`);                 // gold, as the blade's own cut is
    stroke(34, `rgba(226,173,85,${0.11 * a})`);
    stroke(8, `rgba(${GLOW_HI},${0.42 * a})`);
    stroke(2.4, `rgba(255,246,226,${0.95 * a})`);
    g.restore();
  }

  /** The picture: the round's first frame, at full size, in the frame asked for. */
  still(fmt) {
    const keep = [this.fmt, this.s];
    this.format(fmt, 1);
    this.draw(0);
    const out = layer(this.canvas.width, this.canvas.height);
    out.getContext('2d').drawImage(this.canvas, 0, 0);
    this.format(...keep);
    return out;
  }

  destroy() {
    const S = this.stage;
    if (S.shot && S.shotName === 'wreath' && S.shot.exit) S.shot.exit(S);   // the card's word comes off, its lights go back
    this.dunes.destroy();
    S.giveBack();
    if (this.onRelease) { const f = this.onRelease; this.onRelease = null; f(); }
  }
}

