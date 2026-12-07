// The picture a link to Slashed shows when it is pasted somewhere (Open Graph):
// 1200×630, the wordmark and the card over the dunes, nobody's figures on it.
// Open the app with ?debug=1, then:
//
//   const { og } = await import('/dev/og.js?v=' + Date.now());
//   const canvas = await og();          // also laid over the page so it can be looked at
//   const { blob } = await ogFilm();    // the same picture as six seconds of film: the card turns and comes back
//
// Save them as slashed/assets/og.jpg and og.mp4 (index.html points there).
//
// Every kind of link has a picture of its own, so what unfurls says what the link is for:
//
//   await ogParty()            "Let's Slash": a party invite (party/index.html)
//   await ogType('rocket')     one per type (t/<type>/index.html)
//   await ogChapter('volume')  one per chapter of the reel (c/<chapter>/index.html)
//   await ogPartyFilm()        the invite as six seconds of film: the lamp crosses the card and comes back
//   await ogTypeFilm('rocket') / ogChapterFilm('volume')    the same for a type or a chapter, five seconds
//   await save(canvas, 'og-party')    POSTs it to a local receiver, if one is running (see README, link previews)
//   await ogAll()              every one of them, saved: stills and films
//
// The pages those pictures belong to are written by dev/pages.py, from the same list of names.
//
// The card in these is struck by the mint (src/mint.js), the same engraved card the overview shows. Nobody's
// name or figures are on any of them: a crawler fetches these files, so they are the same for everyone.
import { background, wordmark, kicker, font, SERIF, GOLD } from '/src/share.js';
import { fontsReady, FONT } from '/src/util.js';
import { TYPES, TYPE_IDS } from '/src/data.js';
import { Mint } from '/src/mint.js';
import { TYPE_MARK, CHAPTER_MARK } from '/src/marks.js';

const W = 1200, H = 630, INK = '#f5efe2', INK2 = 'rgba(245,239,226,.62)';
// Where save() sends a file unless told otherwise: the local receiver (README, link previews).
const RECEIVER = 'http://127.0.0.1:4174/';
let mint = null;

/** The engraved card, `w` pixels wide. */
async function struck(spec, w, light) {
  if (!mint) { mint = new Mint(); await mint.ready; }
  return mint.strike(spec, w, Math.round(w / (85.6 / 53.98)), light);
}

/** The dunes at night with the left taken down toward black for the words. */
function stageFor(seed) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(background(W, H, seed, [0.24, 0.02]), 0, 0);
  const wash = g.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, 'rgba(6,5,4,.82)'); wash.addColorStop(0.5, 'rgba(6,5,4,.3)'); wash.addColorStop(1, 'rgba(6,5,4,0)');
  g.fillStyle = wash; g.fillRect(0, 0, W, H);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  return [c, g];
}

/** A card set down on the right: a pool of light under it, a long shadow, a few degrees off square. */
function setDown(g, card, cx, cy, w, turn) {
  const h = w * (card.height / card.width);
  const pool = g.createRadialGradient(cx, cy + 30, 0, cx, cy + 30, w * 0.8);
  pool.addColorStop(0, 'rgba(214,222,234,.10)'); pool.addColorStop(1, 'rgba(214,222,234,0)');
  g.fillStyle = pool; g.fillRect(cx - w, cy - w, w * 2, w * 2);
  g.save();
  g.translate(cx, cy); g.rotate(turn);
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 46; g.shadowOffsetY = 26;
  g.drawImage(card, -w / 2, -h / 2, w, h);
  g.restore();
}

function lookAt(c) {
  document.getElementById('ogdbg')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'ogdbg';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;display:flex;align-items:center;justify-content:center';
  c.style.cssText = 'max-width:100vw;max-height:100vh;display:block';
  wrap.appendChild(c);
  document.body.appendChild(wrap);
  return c;
}

// A link picture is a scene: what is behind the card, the card, and the words. The still and the film are both
// drawn from one, so a film opens on its still.
//   { stage: canvas, words: canvas (clear but for the type), spec (the card's), light: { x, y }, at: [cx, cy, w, turn] }
const LIGHT = { x: -0.25, y: 0.5 };
const CARD_W = 1100, CARD_H = Math.round(CARD_W / (85.6 / 53.98));

/** The words of a scene, on a sheet of their own. */
function sheet(write) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  write(g);
  return c;
}

/** A name set as large as the column allows. Leaves the font set. */
function fitted(g, text) {
  let size = 132;
  font(g, 400, size, SERIF, 'italic');
  while (size > 60 && g.measureText(text).width > 462) { size -= 4; font(g, 400, size, SERIF, 'italic'); }
}

const INVITE = { n: '01', kicker: 'Slashed Party', big: 'Let’s Slash', left: 'You’re invited', right: '26', rightSmall: 'FY' };

/** A party invite: the dunes, one card of the table behind, "Let's Slash", and the card that says so. */
async function inviteScene() {
  const [stage, g] = stageFor(4.3);
  const back = await struck({ n: '02', kicker: 'Party', big: 'You’re in', left: 'Ten seconds each', right: '26', rightSmall: 'FY' }, 720, { x: 0.5, y: 0.5 });
  const copy = document.createElement('canvas'); copy.width = back.width; copy.height = back.height; copy.getContext('2d').drawImage(back, 0, 0);
  g.globalAlpha = 0.55; setDown(g, copy, 960, 236, 500, 0.16); g.globalAlpha = 1;
  const words = sheet((t) => {
    kicker(t, 'Slashed Party', 84, 196, 21);
    font(t, 400, 150, SERIF); t.fillStyle = INK; t.fillText('Let’s', 78, 340);
    font(t, 400, 150, SERIF, 'italic'); t.fillStyle = GOLD; t.fillText('Slash.', 78, 478);
    font(t, 400, 25, FONT.sans); t.fillStyle = INK2; t.fillText('Five questions. Ten seconds each.', 84, 538);
  });
  return { stage, words, spec: INVITE, light: LIGHT, at: [872, 352, 560, -0.07] };
}

/** One of the six types: its name, and the card that carries it. */
function typeScene(id) {
  const T = TYPES[id];
  if (!T) throw new Error('no such type: ' + id);
  const k = TYPE_IDS.indexOf(id);
  const [stage] = stageFor(1.3 + k * 1.7);
  const words = sheet((t) => {
    kicker(t, 'Slashed · One of six types', 84, 210, 21);
    fitted(t, T.name);
    t.fillStyle = GOLD; t.fillText(T.name, 80, 366);
    font(t, 400, 44, SERIF); t.fillStyle = INK; t.fillText('Which are you?', 84, 440);
    font(t, 400, 24, FONT.sans); t.fillStyle = INK2; t.fillText(T.rule + '.', 84, 494);
  });
  const spec = { n: String(k + 1).padStart(2, '0'), kicker: 'Slashed type', big: T.name, left: 'One of six', right: '26', rightSmall: 'FY', mark: TYPE_MARK[id] };
  return { stage, words, spec, light: LIGHT, at: [876, 330, 560, -0.06] };
}

// The chapters a link can open at (?at=<id>): what each is called, and what its picture asks. No figures: the
// answer is the visitor's own year. ("standing", the type, has the six type pictures instead.)
export const CHAPTERS = {
  volume: ['Volume', 'How much moved?'],
  spike: ['Biggest day', 'When was yours?'],
  issued: ['Cards', 'How many did you issue?'],
  vendors: ['Top vendors', 'Who got the most?'],
  mix: ['Spend mix', 'Where did it go?'],
  clock: ['Peak hour', 'When do you spend?'],
  map: ['Countries', 'How far did it travel?'],
  agents: ['Agents', 'How much ran itself?'],
  hours: ['Time on Slash', 'How long were you in?'],
  field: ['The field', 'Where do you stand?'],
  twin: ['Slashed twin', 'Who spends like you?'],
  thanks: ['A thank you', 'One came with your year.'],
  returned: ['Cashback', 'How much came back?'],
};

/** One chapter of the reel: its name, the question it answers, and the card with the name cut into it. */
function chapterScene(id) {
  const C = CHAPTERS[id];
  if (!C) throw new Error('no such chapter: ' + id);
  const k = Object.keys(CHAPTERS).indexOf(id);
  const [stage] = stageFor(2.1 + k * 1.3);
  const words = sheet((t) => {
    kicker(t, 'Slashed · Your year on Slash', 84, 226, 21);
    fitted(t, C[0]);
    t.fillStyle = GOLD; t.fillText(C[0], 80, 382);
    font(t, 400, 44, SERIF); t.fillStyle = INK; t.fillText(C[1], 84, 456);
  });
  const spec = { kicker: 'Slashed ’26', big: C[0], left: 'Your year on Slash', right: '26', rightSmall: 'FY', mark: CHAPTER_MARK[id] };
  return { stage, words, spec, light: LIGHT, at: [876, 330, 560, k % 2 ? -0.06 : -0.045] };
}

/** A scene as one picture. */
async function still(sc) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(sc.stage, 0, 0);
  setDown(g, await struck(sc.spec, CARD_W, sc.light), ...sc.at);
  g.drawImage(sc.words, 0, 0);
  return lookAt(c);
}

/**
 * Frames to a short silent film (H.264 in MP4). `draw(g, a)` paints one frame on a 1200×630 canvas; `a` runs
 * once round the circle (0 to 2π) over the film, so anything written in sines and cosines of it closes on
 * itself and the film loops without a seam. Resolves to { blob, frames }.
 */
async function encode(draw, { T = 6, fps = 30, bitrate = 1_600_000 } = {}) {
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  let cfg = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42E028']) {
    const c = { codec, width: W, height: H, bitrate, framerate: fps, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { cfg = c; break; } } catch (_) { /* try the next */ }
  }
  if (!cfg) throw new Error('This browser cannot encode video.');
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d');
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
  let failed = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = failed || e; } });
  enc.configure(cfg);
  // A turn of the event loop that a hidden tab does not slow down.
  const breathe = () => new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = () => res(); ch.port2.postMessage(0); });
  const frames = Math.round(T * fps), dur = Math.round(1e6 / fps);
  try {
    for (let i = 0; i < frames; i++) {
      if (failed) throw failed;
      draw(g, (i / frames) * Math.PI * 2);
      const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / fps), duration: dur });
      enc.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();
      await breathe();
      while (enc.encodeQueueSize > 3) await breathe();
    }
    await enc.flush();
    if (failed) throw failed;
    muxer.finalize();
  } finally {
    try { if (enc.state !== 'closed') enc.close(); } catch (_) { /* already gone */ }
  }
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), frames };
}

/**
 * A scene as a short film, for the places that play one where a link is pasted (Messages plays an `og:video`
 * that points straight at an MP4). It closes on itself: the lamp crosses the card and comes back, the card rides
 * a few pixels on the air, and the first frame is the still. No sound. Only the card moves, which is also what
 * keeps the file small: everything round it is the same from frame to frame.
 */
async function film(sc, opts) {
  await struck(sc.spec, CARD_W, sc.light);           // the mint is up, and this card's maps are cut
  const face = document.createElement('canvas');
  const [cx, cy, w, turn] = sc.at;
  return encode((g, a) => {
    // The lamp: across to the middle and back, slow at both ends (a sine is its own ease), and a little lower as
    // it crosses. No further: with the lamp right over on the far side the face goes dull and the small print sinks.
    mint.strike(sc.spec, CARD_W, CARD_H, { x: sc.light.x + 0.22 * (1 - Math.cos(a)), y: sc.light.y - 0.05 * (1 - Math.cos(a)) }, face);
    g.drawImage(sc.stage, 0, 0);
    setDown(g, face, cx, cy - 5 * Math.sin(a), w, turn + 0.008 * Math.sin(a));
    g.drawImage(sc.words, 0, 0);
  }, opts);
}

// The invite's film is the long one. A type's or a chapter's is shorter and lighter: there are nineteen of them,
// and with only the card moving, 600 kbit/s shows no marks of its own beside a film at twice that.
const SHORT = { T: 5, bitrate: 600_000 };

export async function ogParty() { await fontsReady(); return still(await inviteScene()); }
export async function ogType(id) { await fontsReady(); return still(typeScene(id)); }
export async function ogChapter(id) { await fontsReady(); return still(chapterScene(id)); }
export async function ogPartyFilm(o) { await fontsReady(); return film(await inviteScene(), o); }
export async function ogTypeFilm(id, o) { await fontsReady(); return film(typeScene(id), { ...SHORT, ...o }); }
export async function ogChapterFilm(id, o) { await fontsReady(); return film(chapterScene(id), { ...SHORT, ...o }); }

/** Hand a picture to the local receiver (dev only). Resolves to what the receiver said, or throws if none is up. */
export async function save(what, name, to = RECEIVER) {
  const film = what instanceof Blob;
  const blob = film ? what : await new Promise((r) => what.toBlob(r, 'image/jpeg', 0.9));
  const res = await fetch(to + name + (film ? '.mp4' : '.jpg'), { method: 'POST', body: blob, headers: { 'content-type': blob.type } });
  if (!res.ok) throw new Error('receiver said ' + res.status);
  return res.text();
}

/**
 * All of them, saved under the names assets/ keeps them by: the site's own, the party invite, the six types and the chapters,
 * each as a still (.jpg) and, unless `films` is false, as a film (.mp4). `to` is the receiver's address.
 */
export async function ogAll({ to, films = true } = {}) {
  const put = (what, name) => save(what, name, to);
  const out = [await put(await og(), 'og'), await put(await ogParty(), 'og-party')];
  for (const id of TYPE_IDS) out.push(await put(await ogType(id), 'og-type-' + id));
  for (const id of Object.keys(CHAPTERS)) out.push(await put(await ogChapter(id), 'og-ch-' + id));
  document.getElementById('ogdbg')?.remove();
  if (films) {
    out.push(await put((await ogFilm()).blob, 'og'));
    out.push(await put((await ogPartyFilm()).blob, 'og-party'));
    for (const id of TYPE_IDS) out.push(await put((await ogTypeFilm(id)).blob, 'og-type-' + id));
    for (const id of Object.keys(CHAPTERS)) out.push(await put((await ogChapterFilm(id)).blob, 'og-ch-' + id));
  }
  return out;
}

/** The site's own picture: the wordmark, and the real card (the stage's own model) turned on the dunes. */
function mainScene() {
  const S = window.slashed;
  if (!S) throw new Error('open the app with ?debug=1 first');
  const year = S.year().year;
  const stage = document.createElement('canvas');
  stage.width = W; stage.height = H;
  const g = stage.getContext('2d');
  g.drawImage(background(W, H, (year % 7) + 0.3, [0.24, 0.02]), 0, 0);
  // the left third carries the type: take it down toward black
  const wash = g.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, 'rgba(6,5,4,.78)'); wash.addColorStop(0.45, 'rgba(6,5,4,.25)'); wash.addColorStop(1, 'rgba(6,5,4,0)');
  g.fillStyle = wash; g.fillRect(0, 0, W, H);
  // the card, on the right: its pool of light
  const cw = 640, ch = 500, cx = 884, cy = 318;
  const pool = g.createRadialGradient(cx, cy + 40, 0, cx, cy + 40, 400);
  pool.addColorStop(0, 'rgba(214,222,234,.12)'); pool.addColorStop(1, 'rgba(214,222,234,0)');
  g.fillStyle = pool; g.fillRect(cx - 500, cy - 400, 1000, 800);
  const words = sheet((t) => {
    kicker(t, 'Your year on Slash', 84, 236, 22);
    wordmark(t, 84, 368, 138, year);
    font(t, 400, 44, SERIF, 'italic');
    t.fillStyle = 'rgba(245,239,226,.62)';
    t.fillText('Replayed.', 84, 446);
  });
  /** One frame: `a` once round the circle. At 0 it is the still. The card turns a little toward the lens and back. */
  const paint = (t, a) => {
    const c = (1 - Math.cos(a)) / 2, s = Math.sin(a);
    t.drawImage(stage, 0, 0);
    const card = S.stage.snapshot(cw, ch, { rx: -0.3 + 0.035 * s, ry: 0.42 - 0.2 * c, rz: 0.08 - 0.012 * s, scale: 1.2 });
    if (card) {
      t.save();
      t.shadowColor = 'rgba(0,0,0,.6)'; t.shadowBlur = 40; t.shadowOffsetY = 22;
      t.drawImage(card, cx - cw / 2, cy - ch / 2 - 5 * s);
      t.restore();
    }
    t.drawImage(words, 0, 0);
  };
  return { paint };
}

export async function og() {
  await fontsReady();
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  mainScene().paint(c.getContext('2d'), 0);
  return lookAt(c);
}

/** The site's own picture as six seconds of film: the card turns a little toward the lens and back. */
export async function ogFilm(o) {
  await fontsReady();
  return encode(mainScene().paint, o);
}
