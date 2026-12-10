// A chapter of the reel as something to post: the chapter's own picture (the
// live 3D stage, borrowed while the share sheet is open), its figure counting
// up, its one line, and "Wrapped" signed underneath.
//
// One class draws all of it, so the image and the video are the same thing:
//   · `still(fmt)`  the image, Story 1080×1920 or Square 1080×1080
//   · `draw(t)`     the ten-second loop, 1080×1920, cut to the share loop's score
//
// The loop is the chapter playing once. On the score's hit (7.5 s) a line of
// light crosses the frame and the chapter comes in again: its picture builds,
// its figure counts. It then holds until just before the next hit, when it
// lets go. The video starts 2.5 s after the entrance, so its first frame, the
// one apps show as the cover, is the finished picture with the figure landed,
// and that same frame is the still.
//
// The stage is not a film: it only runs forward. `seek()` steps it a thirtieth
// of a second at a time from its entrance, the same steps whether it is being
// watched or rendered to a file, so the last frame hands over to the first.
//
// The words stay inside what Reels, TikTok and Stories leave uncovered at the
// bottom and the right. The picture runs to the edges.

import { Dunes } from './dunes.js';
import { LOOP } from './loop.js';
import { wordmark, kicker, font, tracked, trackedWidth, SERIF, GOLD } from './share.js';
import { FONT, ease } from './util.js';
import { GLOW_HI } from './gold.js';

const MONO = FONT.mono;
const INK = '#f5efe2';
const INK2 = 'rgba(245,239,226,.62)';
const STEP = 1 / 30;
const SLASH = 60 * Math.PI / 180;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Each frame: its size, where the words sit, and where the stage's picture is laid (`pic`). The picture runs the
// full width wherever it can, so a lit floor reaches the edges of the frame as it does in the app, and its box
// is squatter than the frame: the stage then fits its subject by height, which leaves the foot for the words.
export const FRAMES = {
  story: {
    w: 1080, h: 1920, M: 84, right: 120, sign: 1494, word: 62, site: 21,
    line: 43, lh: 54, fig: 214, kick: 25, chip: 23,
    pic: { x: 0, y: -110, w: 1080, h: 1400 }, focus: [540, 520],
  },
  square: {
    w: 1080, h: 1080, M: 72, right: 72, sign: 1020, word: 44, site: 18,
    line: 33, lh: 42, fig: 148, kick: 20, chip: 19,
    pic: { x: -10, y: -75, w: 1100, h: 1100 }, focus: [540, 380],
  },
};

// A subject that stands taller than a frame's box allows gets its own box there: the globe, in the square, would
// otherwise touch the top edge with its halo. (Lower and a little smaller; still the full width, so the floor
// reaches both edges.)
const OWN = {
  map: { square: { pic: { x: -10, y: -20, w: 1100, h: 1000 } } },
};

function layer(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  return c;
}

function wrap(g, text, maxW) {
  const out = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > maxW) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export class ChapterLoop {
  /**
   * @param spec   what the chapter says: { id, kicker, big, line, chip?, unit?, count?: (p) => string, shot: [name, params] }
   *               (and for a stop of Story: `again(stage)`, which starts the shot over without a cut, and `link`, the
   *               chapter whose page the shared link goes to)
   * @param year   for the wordmark
   * @param stage  the CardScene, lent for as long as this lives
   * @param fmt    'story' | 'square'
   * @param scale  1 renders the frame at full size; the live preview asks for less
   * @param onRelease  called when the stage has been given back
   */
  constructor({ spec, year, stage, fmt = 'story', scale = 1, onRelease = null }) {
    this.spec = spec;
    this.year = year;
    this.stage = stage;
    this.onRelease = onRelease;
    this.plain = false;
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d', { alpha: false });
    this.dc = document.createElement('canvas');
    this.dunes = new Dunes(this.dc, { auto: false, preserve: true, grain: 0, seed: (year % 7) + 0.3, loop: LOOP.T, hand: 0 });
    this.dunes.mood({ horizon: 0.72, swell: 1.05, sun: 0.6, gain: 0.56 }, true);
    this.now = null;                    // how long since the stage's picture came in; null: not started
    this.format(fmt, scale);
  }

  /** Switch frame and working resolution. The stage starts again at the next draw. */
  format(fmt, scale) {
    this.fmt = FRAMES[fmt] ? fmt : 'story';
    const own = (this.spec && this.spec.frames) || OWN[this.spec && this.spec.id];   // a piece may bring its own boxes
    this.F = own && own[this.fmt] ? { ...FRAMES[this.fmt], ...own[this.fmt] } : FRAMES[this.fmt];
    this.resize(scale);
  }

  resize(scale) {
    const s = (this.s = scale), F = this.F;
    const { w: W, h: H } = F;
    const cw = Math.round(W * s), ch = Math.round(H * s);
    this.canvas.width = cw; this.canvas.height = ch;
    this.now = null;

    // The stage draws at the size of the picture's own box.
    const P = F.pic;
    this.pw = Math.round(P.w * s); this.ph = Math.round(P.h * s);
    this.stage.lend(this.pw, this.ph);
    this.pic = layer(this.pw, this.ph);
    this.pg = this.pic.getContext('2d');

    // Where the picture's box ends inside the frame it is feathered, so no edge of it shows.
    const mask = (this.mask = layer(this.pw, this.ph));
    const mg = mask.getContext('2d');
    mg.fillStyle = '#000'; mg.fillRect(0, 0, this.pw, this.ph);
    mg.globalCompositeOperation = 'destination-out';
    // Eased, not linear: a lit floor fading out must read as the light ending, never as the edge of a box.
    const edge = (x0, y0, x1, y1) => {
      const gr = mg.createLinearGradient(x0, y0, x1, y1);
      for (let i = 0; i <= 8; i++) { const k = i / 8; gr.addColorStop(k, `rgba(0,0,0,${(1 - k * k * (3 - 2 * k)).toFixed(3)})`); }
      mg.fillStyle = gr; mg.fillRect(0, 0, this.pw, this.ph);
    };
    if (P.x > 0 || P.x + P.w < W) {
      // A picture set inside the frame ends the way a pool of light does, in an ellipse: never along its box.
      mg.globalCompositeOperation = 'destination-in';
      const rx = this.pw * 0.5, ry = this.ph * 0.6;
      mg.save();
      mg.translate(this.pw / 2, this.ph * 0.44);
      mg.scale(1, ry / rx);
      const gr = mg.createRadialGradient(0, 0, rx * 0.55, 0, 0, rx);
      for (let i = 0; i <= 8; i++) { const k = i / 8; gr.addColorStop(k, `rgba(0,0,0,${(1 - k * k * (3 - 2 * k)).toFixed(3)})`); }
      mg.fillStyle = gr;
      mg.fillRect(-rx * 3, -rx * 3, rx * 6, rx * 6);
      mg.restore();
      mg.globalCompositeOperation = 'destination-out';
    }
    if (P.y > 0) edge(0, 0, 0, P.h * 0.2 * s);
    // The foot: the picture has gone by the time the words begin, whatever in it reaches that far down.
    const end = (Math.min(P.y + P.h, this.layout().top - 8 * (H / 1920)) - P.y) * s;
    const run = 170 * (H / 1920) * s;
    if (end < this.ph) { mg.fillStyle = '#000'; mg.fillRect(0, end, this.pw, this.ph - end); }
    edge(0, end, 0, end - run);

    // Behind the picture: the frame's falloff. Over it: the wash the words are set on.
    const shade = (this.shade = layer(cw, ch));
    const vg = shade.getContext('2d');
    vg.scale(s, s);
    const [fx, fy] = F.focus;
    const v = vg.createRadialGradient(fx, fy, Math.min(W, H) * 0.14, fx, fy, Math.max(W, H) * 0.78);
    v.addColorStop(0, 'rgba(6,5,4,0)'); v.addColorStop(0.5, 'rgba(6,5,4,.55)'); v.addColorStop(1, 'rgba(6,5,4,.96)');
    vg.fillStyle = v; vg.fillRect(0, 0, W, H);
    const wash = (this.wash = layer(cw, ch));
    const wg = wash.getContext('2d');
    wg.scale(s, s);
    const top = this.layout().top / H;
    const gr = wg.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(6,5,4,0)'); gr.addColorStop(Math.max(0, top - 0.12), 'rgba(6,5,4,0)');
    gr.addColorStop(Math.min(0.98, top + 0.06), 'rgba(6,5,4,.62)'); gr.addColorStop(1, 'rgba(6,5,4,.94)');
    wg.fillStyle = gr; wg.fillRect(0, 0, W, H);

    // Dunes are soft: above 720 px wide nothing more is gained.
    const dk = Math.min(1, 720 / cw);
    this.dunes.resize(Math.round(cw * dk), Math.round(ch * dk));

    // The line of the cut runs through the middle of the picture, from below the frame to above it.
    const dx = Math.cos(SLASH), dy = -Math.sin(SLASH);
    const back = (H + 80 - fy) / -dy, fwd = (fy + 80) / -dy;
    this.cutA = [fx - dx * back, fy - dy * back];
    this.cutB = [fx + dx * fwd, fy + dy * fwd];
    this.dunes.pulse(this.cutA[0] / W, this.cutA[1] / H, this.cutB[0] / W, this.cutB[1] / H);
    this.dunes.cut.t = -1;

    // The words as they stand once everything has arrived, and the signature, which never moves.
    this.sign = layer(cw, ch);
    const sg = this.sign.getContext('2d');
    sg.scale(s, s);
    this.signature(sg);
    this.words = layer(cw, ch);
    const tg = this.words.getContext('2d');
    tg.scale(s, s);
    this.type(tg, { kick: 1, fig: 1, line: 1, chip: 1, p: 1 });

    const tile = layer(192, 192);
    const ng = tile.getContext('2d');
    const id = ng.createImageData(192, 192);
    let seed = 7654321;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < id.data.length; i += 4) {
      const k = rand(), white = k > 0.5;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = white ? 255 : 0;
      id.data[i + 3] = Math.round(Math.abs(k - 0.5) * 2 * (white ? 17 : 26));
    }
    ng.putImageData(id, 0, 0);
    this.grain = this.g.createPattern(tile, 'repeat');
  }

  /** Where each piece of type sits, worked out from the signature upwards. Cached per frame. */
  layout() {
    if (this.L && this.L.fmt === this.fmt) return this.L;
    const F = this.F, c = this.spec;
    const g = document.createElement('canvas').getContext('2d');
    const maxW = F.w - F.M - F.right;
    const L = { fmt: this.fmt, maxW };
    let y = F.sign - F.word * 0.74 - F.line * 1.05;          // the foot of the words
    if (c.chip) { L.chipY = y - F.chip; y = L.chipY - F.chip * 1.15; }
    font(g, 400, F.line, SERIF);
    L.lines = wrap(g, c.line, maxW).slice(0, 4);
    L.lineY = y - L.lines.length * F.lh;
    // The figure, as big as the line allows. A counting figure is set in cells a digit wide, so it does not shake.
    const full = c.big;
    let size = F.fig;
    for (;;) {
      if (this.figWidth(g, full, size) + (c.unit ? size * 0.62 : 0) <= maxW || size <= 40) break;
      size -= 2;
    }
    L.figSize = size;
    // A figure in words (a type's name) can hang a tail below its line, as figures in digits never do: it stands
    // that much higher, so a "g" does not land on the words under it.
    const tail = !c.count && /[gjpqy]/.test(full) ? size * 0.2 : 0;
    L.figBase = L.lineY - F.line * 0.62 - tail;
    L.kickY = L.figBase - size * 0.76 - F.kick * 2.1;
    L.top = L.kickY;
    return (this.L = L);
  }

  figWidth(g, text, size) {
    font(g, 400, size, SERIF);
    if (!this.spec.count) return g.measureText(text).width;
    let cell = 0, w = 0;
    for (let d = 0; d < 10; d++) cell = Math.max(cell, g.measureText(String(d)).width);
    for (const ch of text) w += ch >= '0' && ch <= '9' ? cell : g.measureText(ch).width;
    return w;
  }

  figure(g, text, x, base, size) {
    font(g, 400, size, SERIF);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    if (!this.spec.count) { g.fillText(text, x, base); return g.measureText(text).width; }
    let cell = 0, cx = x;
    for (let d = 0; d < 10; d++) cell = Math.max(cell, g.measureText(String(d)).width);
    for (const ch of text) {
      const w = g.measureText(ch).width;
      if (ch >= '0' && ch <= '9') { g.fillText(ch, cx + (cell - w) / 2, base); cx += cell; } else { g.fillText(ch, cx, base); cx += w; }
    }
    return cx - x;
  }

  /** "Wrapped ’26" on the left, slash.com on the right: the same on every frame of every chapter. */
  signature(g) {
    const F = this.F;
    wordmark(g, F.M, F.sign, F.word, this.year);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    font(g, 500, F.site, MONO);
    g.fillStyle = INK2;
    const site = '';
    tracked(g, site, F.w - F.right - trackedWidth(g, site, F.site * 0.14), F.sign, F.site * 0.14);
  }

  /** The chapter's words. `a` says how far each has arrived (0…1) and how far the figure has counted (`p`). */
  type(g, a) {
    const F = this.F, c = this.spec, L = this.layout();
    const rise = (k) => (1 - k) * 18;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 22; g.shadowOffsetY = 3;
    if (a.kick > 0) {
      g.globalAlpha = a.kick;
      g.textBaseline = 'top'; g.textAlign = 'left';
      kicker(g, c.kicker, F.M, L.kickY + rise(a.kick), F.kick);
    }
    if (a.fig > 0) {
      g.globalAlpha = a.fig;
      g.fillStyle = GOLD;
      const text = c.count && a.p < 1 ? c.count(a.p) : c.big;
      const w = this.figure(g, text, F.M - L.figSize * 0.02, L.figBase + rise(a.fig), L.figSize);
      if (c.unit) {
        font(g, 400, L.figSize * 0.36, SERIF, 'italic');
        g.fillStyle = INK;
        g.fillText(c.unit, F.M + w + L.figSize * 0.1, L.figBase + rise(a.fig));
      }
    }
    if (a.line > 0) {
      g.globalAlpha = a.line;
      font(g, 400, F.line, SERIF);
      g.fillStyle = INK;
      g.textBaseline = 'top'; g.textAlign = 'left';
      L.lines.forEach((l, i) => g.fillText(l, F.M, L.lineY + i * F.lh + rise(a.line)));
    }
    if (c.chip && a.chip > 0) {
      g.globalAlpha = a.chip;
      font(g, 500, F.chip, MONO);
      g.fillStyle = INK;
      g.textBaseline = 'top'; g.textAlign = 'left';
      tracked(g, c.chip.toUpperCase(), F.M, L.chipY + rise(a.chip), F.chip * 0.14);
    }
    g.restore();
  }

  /** Put the stage `to` seconds after its entrance. It only runs forward: going back is starting again. */
  seek(to) {
    const S = this.stage;
    if (this.now == null || to < this.now - 1e-4) {
      // (A shot that can begin again by itself does: `again` on the spec. Story's stops, where a cut would build the
      // whole ride anew on every round of the loop.)
      if (this.now == null || !this.spec.again || !this.spec.again(S)) {
        S.pending = { name: this.spec.shot[0], params: this.spec.shot[1] };
        S.cut();
      }
      S.fade = 0;
      S.time = 0;                       // so everything that drifts with the stage's clock is where it was a loop ago
      this.now = 0;
    }
    let d = to - this.now;
    while (d > 1e-5) {
      const k = Math.min(STEP, d);
      d -= k;
      S.blind = d > 1e-5;               // only the last step is painted
      S.lastT = 0;                      // not a frame it should time
      S.update(k);
    }
    S.blind = false;
    this.now = to;
  }

  /** Everything that moves, at time t (seconds, already wrapped into the loop). */
  at(t) {
    const { T, cut } = LOOP;
    const tc = t - cut;                                     // since the cut; negative before it
    const s = (t + T - cut) % T;                            // since the picture last came in
    const gone = 1 - smooth(T - 0.9, T, t);                 // the light of the cut is over by the loop point
    const before = tc < 0 ? smooth(cut - 0.85, cut - 0.06, t) : 0;
    const out = 1 - before;                                 // the chapter lets go just before the cut
    const inn = tc >= 0;                                    // …and is arriving after it
    return {
      tc, s, gone, out,
      kick: inn ? smooth(0.25, 0.8, s) : 1,
      fig: inn ? smooth(0.35, 0.85, s) : 1,
      p: inn ? ease.outExpo(clamp((s - 0.4) / 1.6)) : 1,
      line: inn ? smooth(0.9, 1.5, s) : 1,
      chip: inn ? smooth(1.3, 1.9, s) : 1,
      gain: 0.56 * (1 - 0.2 * (tc < 0 ? before : Math.exp(-tc * 7)) + (tc < 0 ? 0 : 0.5 * Math.exp(-tc * 1.5) * smooth(0, 0.1, tc) * gone)),
    };
  }

  draw(time) {
    const { T } = LOOP;
    const t = ((time % T) + T) % T;
    const m = this.at(t);
    const g = this.g, s = this.s, F = this.F;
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

    // The chapter's picture, from the stage.
    this.seek(m.s);
    if (m.s > 1e-4 && m.out > 0.002) {
      const pg = this.pg;
      pg.globalCompositeOperation = 'copy';
      pg.drawImage(this.stage.canvas, 0, 0, this.pw, this.ph);
      pg.globalCompositeOperation = 'destination-in';
      pg.drawImage(this.mask, 0, 0);
      g.globalAlpha = m.out;
      g.drawImage(this.pic, Math.round(F.pic.x * s), Math.round(F.pic.y * s));
      g.globalAlpha = 1;
    }
    g.drawImage(this.wash, 0, 0);

    // The words.
    g.drawImage(this.sign, 0, 0);
    if (m.tc < 0 || m.s >= 2.2) {
      g.globalAlpha = m.out;
      g.drawImage(this.words, 0, 0);
      g.globalAlpha = 1;
    } else {
      g.setTransform(s, 0, 0, s, 0, 0);
      this.type(g, m);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }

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

  /** The image: the loop's first frame, at full size, in the frame asked for. */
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
    this.dunes.destroy();
    this.stage.giveBack();
    if (this.onRelease) { const f = this.onRelease; this.onRelease = null; f(); }
  }
}
