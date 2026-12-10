// Turning the share loop into a file someone can post: H.264 video and AAC
// sound in an MP4, made in the browser. The frames are drawn one at a time
// from the loop's own `draw(t)` (so the file is exact whatever the device's
// frame rate), encoded with WebCodecs, and put together by mp4-muxer, loaded
// only when a video is actually asked for.
//
// The settings are the ones the social apps re-encode least: 1080×1920,
// 30 frames a second, 8 Mbps, a keyframe every half second, the index at the
// front of the file, 48 kHz stereo sound.

import { LOOP } from './loop.js';

const VIDEO = { bitrate: 8_000_000, keyEvery: 15 };
const AUDIO = { codec: 'mp4a.40.2', bitrate: 192_000 };
// High profile first; the others are for encoders that only offer less.
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42002a', 'avc1.42E028'];

// A turn of the event loop that a hidden tab does not slow down (timers there fire once a second).
const breathe = () => new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = () => res(); c.port2.postMessage(0); });

async function videoConfig(w = LOOP.w, h = LOOP.h, fps = LOOP.fps, bitrate = VIDEO.bitrate) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  for (const codec of CODECS) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: fps, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (_) { /* try the next */ }
  }
  return null;
}

async function audioConfig(sampleRate, channels) {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null;
  const cfg = { codec: AUDIO.codec, sampleRate, numberOfChannels: channels, bitrate: AUDIO.bitrate };
  try { return (await AudioEncoder.isConfigSupported(cfg)).supported ? cfg : null; } catch (_) { return null; }
}

/** Encode `count` samples of `score` from `from` on, faded in and out over a few milliseconds, into `sink`. */
async function encodeAudio(cfg, score, from, count, sink, fail = () => {}) {
  const enc = new AudioEncoder({ output: sink, error: fail });
  try {
    enc.configure(cfg);
    const sr = score.sampleRate, ch = score.numberOfChannels, block = 4096, fade = Math.round(sr * 0.004);
    const planes = [];
    for (let c = 0; c < ch; c++) planes.push(score.getChannelData(c));
    for (let at = 0; at < count; at += block) {
      const n = Math.min(block, count - at);
      const data = new Float32Array(n * ch);
      for (let c = 0; c < ch; c++) {
        const part = data.subarray(c * n, (c + 1) * n);
        part.set(planes[c].subarray(from + at, from + at + n));
        for (let i = 0; i < n; i++) {
          const k = Math.min(1, (at + i) / fade, (count - 1 - at - i) / fade);
          if (k < 1) part[i] *= Math.max(0, k);
        }
      }
      const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round((at / sr) * 1e6), data });
      enc.encode(ad);
      ad.close();
    }
    await enc.flush();
  } finally {
    try { if (enc.state !== 'closed') enc.close(); } catch (_) { /* already gone */ }
  }
}

/**
 * An AAC encoder puts a short stretch of nothing in front of the sound (its
 * "priming": 2112 samples from Apple's, other amounts from others), and a
 * plain MP4 plays it, so the sound would land that much after the picture.
 * This measures it: encode a moment of the score, decode it again, and find
 * where the sound actually starts. Returns samples; 0 if it cannot tell.
 */
async function priming(cfg, score, Muxer, ArrayBufferTarget) {
  try {
    const target = new ArrayBufferTarget();
    const mux = new Muxer({ target, audio: { codec: 'aac', numberOfChannels: cfg.numberOfChannels, sampleRate: cfg.sampleRate }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    // No fade here: the test is where a sound that starts at once comes out.
    const enc = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: () => {} });
    enc.configure(cfg);
    const n = Math.min(score.length, 16384), ch = score.numberOfChannels;
    const data = new Float32Array(n * ch);
    for (let c = 0; c < ch; c++) data.set(score.getChannelData(c).subarray(0, n), c * n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: score.sampleRate, numberOfFrames: n, numberOfChannels: ch, timestamp: 0, data });
    enc.encode(ad); ad.close();
    await enc.flush(); enc.close();
    mux.finalize();
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const dec = await new Ctx(1, 1, score.sampleRate).decodeAudioData(target.buffer);
    const d = dec.getChannelData(0), ref = score.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(ref[i]));
    const floor = peak * 0.03;
    for (let i = 0; i < d.length; i++) {
      if (Math.abs(d[i]) <= floor) continue;
      // No AAC encoder has none. If none shows, the decoder is hiding it, which is what Apple's does with the
      // 2112 samples its own encoder makes.
      return i < 512 ? 2112 : i <= 8192 ? i : 0;
    }
  } catch (_) { /* fall through */ }
  return 0;
}

/**
 * Tell players to skip the encoder's priming: add an edit list to the sound
 * track of a finished MP4 (mp4-muxer does not write one). With it the sound
 * starts with the picture in every player that reads edit lists, which is all
 * of the ones that matter; without it some play the silence and some guess.
 * The file must have its index (moov) before its media, as `film` makes it.
 * Returns a new buffer, or the one given if there is nothing to do.
 */
export function skipPriming(buffer, lead) {
  if (!(lead > 0)) return buffer;
  try {
    const src = new Uint8Array(buffer), v = new DataView(buffer);
    const name = (p) => String.fromCharCode(src[p], src[p + 1], src[p + 2], src[p + 3]);
    const kids = (from, to) => {
      const out = [];
      for (let p = from; p + 8 <= to;) {
        let size = v.getUint32(p), head = 8;
        if (size === 1) { size = Number(v.getBigUint64(p + 8)); head = 16; } else if (size === 0) size = to - p;
        if (size < head || p + size > to) break;
        out.push({ type: name(p + 4), at: p, size, body: p + head, end: p + size });
        p += size;
      }
      return out;
    };
    const top = kids(0, src.length);
    const moov = top.find((b) => b.type === 'moov'), mdat = top.find((b) => b.type === 'mdat');
    if (!moov || !mdat || mdat.at < moov.at) return buffer;
    const inMoov = kids(moov.body, moov.end);
    const mvhd = inMoov.find((b) => b.type === 'mvhd');
    const movieScale = v.getUint32(mvhd.body + (src[mvhd.body] === 1 ? 20 : 12));

    const ADD = 36;                                         // edts (8) + elst (28)
    const out0 = src.slice();                               // edited in place first, at the old positions
    const o = new DataView(out0.buffer);
    let sound = null, longest = 0;
    for (const trak of inMoov.filter((b) => b.type === 'trak')) {
      const tk = kids(trak.body, trak.end);
      const tkhd = tk.find((b) => b.type === 'tkhd'), mdia = tk.find((b) => b.type === 'mdia');
      if (!tkhd || !mdia) return buffer;
      const md = kids(mdia.body, mdia.end);
      const hdlr = md.find((b) => b.type === 'hdlr'), mdhd = md.find((b) => b.type === 'mdhd'), minf = md.find((b) => b.type === 'minf');
      const wide = src[tkhd.body] === 1;
      let shown = wide ? Number(v.getBigUint64(tkhd.body + 28)) : v.getUint32(tkhd.body + 20);
      if (name(hdlr.body + 8) === 'soun' && !sound) {
        if (tk.some((b) => b.type === 'edts')) return buffer;
        const long = src[mdhd.body] === 1;
        const scale = v.getUint32(mdhd.body + (long ? 20 : 12));
        const dur = long ? Number(v.getBigUint64(mdhd.body + 24)) : v.getUint32(mdhd.body + 16);
        shown = Math.round((Math.max(0, dur - lead) / scale) * movieScale);
        if (wide) o.setBigUint64(tkhd.body + 28, BigInt(shown)); else o.setUint32(tkhd.body + 20, shown);
        sound = { trak, cut: tkhd.end, shown };
      }
      longest = Math.max(longest, shown);
      // The media moves down the file by the size of what is added, so every chunk's address does too.
      const stbl = kids(minf.body, minf.end).find((b) => b.type === 'stbl');
      for (const b of kids(stbl.body, stbl.end)) {
        if (b.type !== 'stco' && b.type !== 'co64') continue;
        const n = v.getUint32(b.body + 4);
        for (let i = 0; i < n; i++) {
          if (b.type === 'stco') o.setUint32(b.body + 8 + i * 4, v.getUint32(b.body + 8 + i * 4) + ADD);
          else o.setBigUint64(b.body + 8 + i * 8, v.getBigUint64(b.body + 8 + i * 8) + BigInt(ADD));
        }
      }
    }
    if (!sound) return buffer;
    // The film is as long as its longest track, now that the sound is the length it plays for.
    if (src[mvhd.body] === 1) o.setBigUint64(mvhd.body + 24, BigInt(longest)); else o.setUint32(mvhd.body + 16, longest);
    o.setUint32(moov.at, moov.size + ADD);
    o.setUint32(sound.trak.at, sound.trak.size + ADD);

    const edit = new Uint8Array(ADD), e = new DataView(edit.buffer);
    e.setUint32(0, ADD); edit.set([0x65, 0x64, 0x74, 0x73], 4);        // 'edts'
    e.setUint32(8, 28); edit.set([0x65, 0x6c, 0x73, 0x74], 12);        // 'elst', version 0
    e.setUint32(20, 1);                                                // one edit:
    e.setUint32(24, sound.shown);                                      //   plays for this long (movie time)
    e.setInt32(28, lead);                                              //   starting this far into the media
    e.setUint16(32, 1);                                                //   at normal speed
    const out = new Uint8Array(src.length + ADD);
    out.set(out0.subarray(0, sound.cut), 0);
    out.set(edit, sound.cut);
    out.set(out0.subarray(sound.cut), sound.cut + ADD);
    return out.buffer;
  } catch (err) {
    console.warn('[slashed] could not add the edit list:', err);
    return buffer;
  }
}

/** Can this browser make the video at all? (Sound is checked separately when the film is made.) */
export async function canFilm() {
  return !!(await videoConfig());
}

/**
 * Render the loop to an MP4.
 * @param loop        a Loop (loop.js), already at scale 1
 * @param score       an AudioBuffer exactly one loop long, or null for a silent film
 * @param onProgress  called with 0 … 1
 * @param signal      an AbortSignal: stops the work and rejects with an AbortError
 * @param frames, fps how many frames and how fast (the loop's own by default); a loop with `w` and `h` of its own
 *                    is filmed at that size (the camera's wide shots, camera.js)
 * @param small       { w, h, bitrate }: a second, small, silent copy made from the same frames as they are drawn (the
 *                    one a party is sent, album.js), or null
 * @returns { blob, sound, small }  `sound` is false when the browser could not encode the audio; `small`, the copy
 */
export async function film({ loop, score = null, onProgress = () => {}, signal = null, frames: count = 0, fps = LOOP.fps, small = null }) {
  const W = loop.w || LOOP.w, H = loop.h || LOOP.h;
  const vcfg = await videoConfig(W, H, fps);
  if (!vcfg) throw new Error('This browser cannot encode video.');
  const acfg = score ? await audioConfig(score.sampleRate, score.numberOfChannels) : null;
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: W, height: H, frameRate: fps },
    audio: acfg ? { codec: 'aac', numberOfChannels: acfg.numberOfChannels, sampleRate: acfg.sampleRate } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let failed = null, lead = 0;
  const fail = (e) => { failed = failed || e; };
  const stopped = () => {
    if (failed) throw failed;
    if (signal && signal.aborted) throw new DOMException('Stopped', 'AbortError');
  };

  const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: fail });
  venc.configure(vcfg);
  // The small copy: its own encoder and file, fed a scaled copy of each frame. If it cannot be made, the film still is.
  let sm = null;
  const scfg = small ? await videoConfig(small.w, small.h, fps, small.bitrate || 400_000) : null;
  if (scfg) {
    try {
      const t = new ArrayBufferTarget(), mx = new Muxer({ target: t, video: { codec: 'avc', width: small.w, height: small.h, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
      const c = document.createElement('canvas'); c.width = small.w; c.height = small.h;
      const e = new VideoEncoder({ output: (chunk, meta) => mx.addVideoChunk(chunk, meta), error: () => { sm = null; } });
      e.configure(scfg);
      sm = { t, mx, c, g: c.getContext('2d', { alpha: false }), e };
    } catch (_) { sm = null; }
  }
  try {
    // Sound first: it is quick, and if it fails the film is not worth starting. The encoder will put its priming
    // in front (skipped on playback by the edit list added at the end), so the feed stops early enough that what
    // is left of the sound track is no longer than the picture.
    if (acfg) {
      lead = await priming(acfg, score, Muxer, ArrayBufferTarget);
      const count = Math.min(score.length, (Math.floor((score.length + lead) / 1024) - 1) * 1024 - lead);
      await encodeAudio(acfg, score, 0, count, (chunk, meta) => muxer.addAudioChunk(chunk, meta), fail);
      stopped();
    }

    const frames = count || Math.round(LOOP.T * fps), dur = Math.round(1e6 / fps);
    for (let i = 0; i < frames; i++) {
      stopped();
      loop.draw(i / fps);
      const frame = new VideoFrame(loop.canvas, { timestamp: Math.round((i * 1e6) / fps), duration: dur });
      venc.encode(frame, { keyFrame: i % VIDEO.keyEvery === 0 });
      frame.close();
      if (sm) {
        try {
          sm.g.imageSmoothingQuality = 'high';
          sm.g.drawImage(loop.canvas, 0, 0, small.w, small.h);
          const f = new VideoFrame(sm.c, { timestamp: Math.round((i * 1e6) / fps), duration: dur });
          sm.e.encode(f, { keyFrame: i % (VIDEO.keyEvery * 4) === 0 });
          f.close();
        } catch (_) { sm = null; }
      }
      onProgress((i + 1) / frames);
      // Let the encoder hand its work over, and keep it from falling behind.
      await breathe();
      while (venc.encodeQueueSize > 3 || (sm && sm.e.encodeQueueSize > 3)) { await breathe(); stopped(); }
    }
    await venc.flush();
    stopped();
    muxer.finalize();
    if (sm) { try { await sm.e.flush(); sm.mx.finalize(); sm.blob = new Blob([sm.t.buffer], { type: 'video/mp4' }); } catch (_) { sm = null; } }
  } finally {
    try { if (venc.state !== 'closed') venc.close(); } catch (_) { /* already gone */ }
    try { if (sm && sm.e.state !== 'closed') sm.e.close(); } catch (_) { /* already gone */ }
  }
  return { blob: new Blob([skipPriming(target.buffer, lead)], { type: 'video/mp4' }), sound: !!acfg, priming: lead, small: sm && sm.blob ? sm.blob : null };
}
