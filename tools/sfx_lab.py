#!/usr/bin/env python3
"""The bench the sounds of Slashed are made on: read a recording, shape it, measure it, write it.

    python3 tools/sfx_lab.py measure              # a table of every file the app ships (assets/sfx, assets/music)
    python3 tools/sfx_lab.py measure a.wav b.m4a  # the same table for any files
    python3 tools/sfx_lab.py loops                # every file that goes round: does it come back to where it began?
    python3 tools/sfx_lab.py takes [id ...]       # the same table for text-to-sound takes kept in exports/sfx-lab/
    python3 tools/sfx_lab.py probe a.wav [hz]     # what a source recording is: its attacks, its pitch, how it dies away
    python3 tools/sfx_lab.py gen plan.json        # text-to-sound takes of anything: [{id, tag, text, seconds, influence, loop}]

Nobody who works on these sounds from a terminal can hear them, so every choice here is made from numbers and the
person who can hear judges the result (slashed/dev/sounds.html). This file is the numbers and the tools; the
recipes, one per sound, are in tools/sfx.py.

It needs nothing but Python's standard library and macOS's `afconvert` (which decodes anything and encodes AAC).
Everything is a plain list of floats at 44.1 kHz, one channel: slow, and simple enough to trust.

Reading the table:
    len            the whole file, seconds
    lead           silence before the sound (a cue that is late is wrong: this should be 0)
    peak, rms      level in dB below full scale
    loud           how loud it is to an ear: the loudest twentieth of a second, A-weighted. The family is matched on this
    clip%          samples at full scale: anything above 0 is wrong
    edge           the level of the very first and very last sample: a file that does not start and end at silence clicks
    onsets         separate attacks: 1 for a tick, 2 for a two-note figure, 0 for something that swells
    pk@            where it is loudest, 0 to 1 through the file
    centroid, <150, 150-1k, 1-4k, >4k    where the energy is. A phone speaker plays almost nothing under 150 Hz,
                   and a lot above 4 kHz is what makes a small sound harsh
    tone, note     the strongest pitch and the note it is nearest (with how many cents off), when it has one
and for loops (they are written with a little of themselves before and after, so they have no silent edge to measure):
    unlike         how different the file is one turn on, dB under its own level
    click          the sharpest corner at the join against the sharpest anywhere else: under 1, there is no click
    level, swing   its A-weighted average, and how far its loudness moves through the turn (dB)
"""
import array
import cmath
import concurrent.futures as cf
import importlib.util
import json
import math
import os
import random
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

# What follows, down to `gen`, is the bench's oldest part and is as it was: asking ElevenLabs for takes of a brief
# directly, on a machine that holds a key. (tools/sfx.py layer asks the deployed site instead.) Takes are a layer
# at most now, never a sound as it comes.

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "exports", "sfx-lab")
SFX = os.path.join(HERE, "slashed", "assets", "sfx")
API = "https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


BRIEFS = load("slashed_sfx", os.path.join(HERE, "slashed", "api", "sfx.py"))
MODEL = BRIEFS.MODEL


def key():
    k = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    path = os.path.join(HERE, ".env.local")
    if not k and os.path.exists(path):
        for line in open(path):
            if line.strip().replace("export ", "").startswith("ELEVENLABS_API_KEY="):
                k = line.split("=", 1)[1].strip().strip("'\"")
    if not k:
        raise SystemExit("No ELEVENLABS_API_KEY in the environment or in .env.local.")
    return k


def make(job, k):
    path = os.path.join(OUT, job["id"], job["tag"] + ".mp3")
    if os.path.exists(path):
        return job, "have", 0
    os.makedirs(os.path.dirname(path), exist_ok=True)
    body = {"text": job["text"], "duration_seconds": job["seconds"], "prompt_influence": job.get("influence", 0.3), "model_id": job.get("model", MODEL)}
    if job.get("loop"):
        body["loop"] = True
    for attempt in range(4):
        req = urllib.request.Request(API, data=json.dumps(body).encode(), method="POST", headers={"xi-api-key": k, "Content-Type": "application/json", "Accept": "audio/mpeg", "User-Agent": "sfx-render/1"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                audio, cost = r.read(), r.headers.get("character-cost", "?")
            with open(path, "wb") as f:
                f.write(audio)
            with open(os.path.join(OUT, "log.jsonl"), "a") as f:
                f.write(json.dumps({**job, "cost": cost, "bytes": len(audio), "at": int(time.time())}) + "\n")
            return job, "made", cost
        except urllib.error.HTTPError as e:
            said = e.read().decode("utf-8", "replace")[:400]
            if e.code == 429 and attempt < 3:
                time.sleep(4 + 4 * attempt)
                continue
            return job, f"FAILED {e.code}: {said}", 0
        except Exception as e:  # noqa
            if attempt < 3:
                time.sleep(3)
                continue
            return job, f"FAILED {e}", 0


def gen(jobs):
    k, total = key(), 0
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        for job, what, cost in ex.map(lambda j: make(j, k), jobs):
            try:
                total += int(cost)
            except (TypeError, ValueError):
                pass
            print(f"{job['id']:8s} {job['tag']:22s} {what} {cost if what == 'made' else ''}", flush=True)
    print("credits spent in this run:", total)


SR = 44100
ASSETS = os.path.join(HERE, "slashed", "assets")
MUSIC = os.path.join(ASSETS, "music")
TAKES = OUT
NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

db = lambda v: 20 * math.log10(max(v, 1e-9))
lin = lambda d: 10 ** (d / 20)
st = lambda semitones: 2 ** (semitones / 12)
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)


def note_of(f):
    """'D5 +3': the nearest note and how many cents sharp of it."""
    m = 69 + 12 * math.log2(f / 440)
    n = round(m)
    return f"{NAMES[n % 12]}{n // 12 - 1} {round((m - n) * 100):+d}"


# ---------------------------------------------------------------- files

def read(path, chan="mix", sr=SR):
    """Any audio file CoreAudio can read, as floats at `sr`. `chan`: 'L', 'R', or 'mix' (the two averaged)."""
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, "a.wav")
        subprocess.run(["afconvert", "-f", "WAVE", "-d", f"LEF32@{sr}", path, w], check=True, capture_output=True)
        with open(w, "rb") as f:
            data = f.read()
    i, ch, pcm = 12, 1, b""
    while i + 8 <= len(data):
        cid, n = data[i:i + 4], struct.unpack("<I", data[i + 4:i + 8])[0]
        if cid == b"fmt ":
            ch = struct.unpack("<H", data[i + 10:i + 12])[0]
        elif cid == b"data":
            pcm = data[i + 8:i + 8 + n]
            break
        i += 8 + n + (n & 1)
    a = array.array("f")
    a.frombytes(pcm[:len(pcm) // 4 * 4])
    if ch == 1:
        return list(a)
    if chan == "L":
        return list(a[0::ch])
    if chan == "R":
        return list(a[1::ch])
    return [(l + r) * 0.5 for l, r in zip(a[0::ch], a[1::ch])]


def write_wav(path, x, sr=SR, seed=7):
    """Sixteen bits, one channel, with a whisper of dither so a long tail does not turn to steps."""
    rnd = random.Random(seed)
    out = array.array("h", bytes(2 * len(x)))
    for i, v in enumerate(x):
        s = v * 32767.0 + (rnd.random() - rnd.random()) * 0.5
        out[i] = 32767 if s > 32767 else -32768 if s < -32768 else int(round(s))
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as f:
        n = len(out) * 2
        f.write(b"RIFF" + struct.pack("<I", 36 + n) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, sr, sr * 2, 2, 16) + b"data" + struct.pack("<I", n))
        f.write(out.tobytes())


def write(path, x, sr=SR, kbps=72):
    """By its extension: .wav as it is, .m4a as AAC (afconvert's best quality at `kbps`)."""
    if path.endswith(".wav"):
        return write_wav(path, x, sr)
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, "a.wav")
        write_wav(w, x, sr)
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", str(kbps * 1000), "-q", "127", "-s", "0", w, path], check=True, capture_output=True)


# ---------------------------------------------------------------- shaping

def gain(x, g):
    return [v * g for v in x]


def cut(x, a=0.0, b=None, sr=SR):
    """The part between `a` and `b` seconds."""
    return x[int(a * sr):(None if b is None else int(b * sr))]


def pad(x, before=0.0, after=0.0, sr=SR):
    return [0.0] * int(before * sr) + list(x) + [0.0] * int(after * sr)


def reverse(x):
    return x[::-1]


def fade(x, a=0.002, b=0.02, sr=SR):
    """In over `a` seconds and out over `b`, on a raised cosine: no file starts or ends on a step."""
    out, n = list(x), len(x)
    na, nb = min(n, int(a * sr)), min(n, int(b * sr))
    for i in range(na):
        out[i] *= 0.5 - 0.5 * math.cos(math.pi * i / na)
    for i in range(nb):
        out[n - 1 - i] *= 0.5 - 0.5 * math.cos(math.pi * i / nb)
    return out


def decay(x, tau, start=0.0, sr=SR):
    """Make it die away faster: multiplied by e^(-t/tau) from `start` on. How a long ring becomes a short one."""
    out, s, k = list(x), int(start * sr), math.exp(-1.0 / (tau * sr))
    g = 1.0
    for i in range(s, len(out)):
        out[i] *= g
        g *= k
    return out


def shape(x, points, sr=SR):
    """Multiply by an envelope drawn through (seconds, level) points, straight lines between them."""
    out, pts = list(x), sorted(points)
    j = 0
    for i in range(len(out)):
        t = i / sr
        while j + 1 < len(pts) and pts[j + 1][0] <= t:
            j += 1
        if t <= pts[0][0]:
            g = pts[0][1]
        elif j + 1 >= len(pts):
            g = pts[-1][1]
        else:
            (t0, g0), (t1, g1) = pts[j], pts[j + 1]
            g = g0 + (g1 - g0) * (t - t0) / (t1 - t0)
        out[i] *= g
    return out


def mix(parts, sr=SR):
    """Lay sounds over each other: [(samples, at_seconds, gain), ...]."""
    n = max(int(at * sr) + len(x) for x, at, g in parts)
    out = [0.0] * n
    for x, at, g in parts:
        o = int(at * sr)
        for i, v in enumerate(x):
            out[o + i] += v * g
    return out


def biquad(x, c):
    b0, b1, b2, a1, a2 = c
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(x)
    for i, v in enumerate(x):
        y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1, y2, y1 = x1, v, y1, y
        out[i] = y
    return out


def coef(kind, f, q=0.7071, gain_db=0.0, sr=SR):
    """The cookbook filters: lp, hp, bp (peak at 0 dB), pk (a bell), ls and hs (shelves)."""
    w = 2 * math.pi * min(f, sr * 0.49) / sr
    cs, al, A = math.cos(w), math.sin(w) / (2 * q), 10 ** (gain_db / 40)
    if kind == "lp":
        b, a = [(1 - cs) / 2, 1 - cs, (1 - cs) / 2], [1 + al, -2 * cs, 1 - al]
    elif kind == "hp":
        b, a = [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2], [1 + al, -2 * cs, 1 - al]
    elif kind == "bp":
        b, a = [al, 0.0, -al], [1 + al, -2 * cs, 1 - al]
    elif kind == "pk":
        b, a = [1 + al * A, -2 * cs, 1 - al * A], [1 + al / A, -2 * cs, 1 - al / A]
    else:
        s = 2 * math.sqrt(A) * al
        if kind == "ls":
            b = [A * ((A + 1) - (A - 1) * cs + s), 2 * A * ((A - 1) - (A + 1) * cs), A * ((A + 1) - (A - 1) * cs - s)]
            a = [(A + 1) + (A - 1) * cs + s, -2 * ((A - 1) + (A + 1) * cs), (A + 1) + (A - 1) * cs - s]
        else:
            b = [A * ((A + 1) + (A - 1) * cs + s), -2 * A * ((A - 1) + (A + 1) * cs), A * ((A + 1) + (A - 1) * cs - s)]
            a = [(A + 1) - (A - 1) * cs + s, 2 * ((A - 1) - (A + 1) * cs), (A + 1) - (A - 1) * cs - s]
    return (b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0])


def lowpass(x, f, q=0.7071, poles=2):
    for _ in range(poles // 2):
        x = biquad(x, coef("lp", f, q))
    return x


def highpass(x, f, q=0.7071, poles=2):
    for _ in range(poles // 2):
        x = biquad(x, coef("hp", f, q))
    return x


def bandpass(x, f, q=1.0):
    return biquad(x, coef("bp", f, q))


def bell(x, f, gain_db, q=1.0):
    return biquad(x, coef("pk", f, q, gain_db))


def shelf(x, f, gain_db, high=True):
    return biquad(x, coef("hs" if high else "ls", f, 0.7071, gain_db))


def sweep(x, f, q=1.0, kind="bp", sr=SR):
    """A filter that moves: `f(p)` gives its frequency for p from 0 to 1 through the sound. For air that passes by."""
    n, out = len(x), [0.0] * len(x)
    ic1 = ic2 = 0.0
    k = 1.0 / q
    a1 = a2 = a3 = 0.0
    for i, v in enumerate(x):
        if i % 16 == 0:
            g = math.tan(math.pi * min(f(i / n), sr * 0.45) / sr)
            a1 = 1.0 / (1.0 + g * (g + k))
            a2 = g * a1
            a3 = g * a2
        v3 = v - ic2
        v1 = a1 * ic1 + a2 * v3
        v2 = ic2 + a2 * ic1 + a3 * v3
        ic1 = 2 * v1 - ic1
        ic2 = 2 * v2 - ic2
        out[i] = k * v1 if kind == "bp" else v2 if kind == "lp" else v - k * v1 - v2
    return out


def resample(x, rate):
    """Played `rate` times faster, so that much higher and shorter (a tape, not a time-stretch). Four-point cubic."""
    if rate > 1.02:
        x = lowpass(x, 0.45 * SR / rate, 0.7071, 4)             # nothing left to fold back
    x = [x[0]] + list(x) + [x[-1], x[-1]]
    m = int((len(x) - 3) / rate)
    out = [0.0] * m
    for j in range(m):
        p = j * rate + 1
        i = int(p)
        t = p - i
        a, b, c, d = x[i - 1], x[i], x[i + 1], x[i + 2]
        out[j] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    return out


def drive(x, amount):
    """Gentle saturation: a tanh curve, level kept. It adds the overtones a small speaker needs to hear a low note."""
    k = 1.0 / math.tanh(amount)
    return [math.tanh(v * amount) * k for v in x]


def noise(seconds, seed=1, pink=False, sr=SR):
    rnd = random.Random(seed)
    n = int(seconds * sr)
    if not pink:
        return [rnd.uniform(-1, 1) for _ in range(n)]
    b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0
    out = [0.0] * n
    for i in range(n):                                          # Paul Kellet's filter: minus three decibels an octave
        w = rnd.uniform(-1, 1)
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.96900 * b2 + w * 0.1538520
        b3 = 0.86650 * b3 + w * 0.3104856
        b4 = 0.55000 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.0168980
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
    return out


def onset(x, floor_db=-45.0, sr=SR):
    """The index where the sound begins: the first sample within `floor_db` of the peak, a millisecond early."""
    pk = max(abs(v) for v in x) or 1e-9
    th = pk * lin(floor_db)
    i = next((i for i, v in enumerate(x) if abs(v) > th), 0)
    return max(0, i - int(0.001 * sr))


def trim(x, floor_db=-45.0, sr=SR):
    return x[onset(x, floor_db, sr):]


def peak(x):
    return max(abs(v) for v in x) if x else 0.0


def rms(x):
    return math.sqrt(sum(v * v for v in x) / max(1, len(x)))


def aweight(x, sr=SR):
    """The ear's own curve at a quiet level (the A curve, near enough): bass counts for little, 1 to 5 kHz for most."""
    out = list(x)
    for f in (107.7, 737.9):                                    # two one-pole high-passes
        a = 1.0 / (1.0 + 2 * math.pi * f / sr)
        y = px = 0.0
        for i, v in enumerate(out):
            y = a * (y + v - px)
            px = v
            out[i] = y
    out = highpass(out, 20.6, 0.5)
    a = 1 - math.exp(-2 * math.pi * 12194 / sr)
    for _ in range(2):
        y = 0.0
        for i, v in enumerate(out):
            y += a * (v - y)
            out[i] = y
    return gain(out, 1.309)                                     # 0 dB at 1 kHz


def loud(x, window=0.05, sr=SR):
    """dB: the loudest `window` seconds, A-weighted. What a short sound is matched on."""
    w = aweight(x, sr)
    n, hop = int(window * sr), int(window * sr / 4)
    if len(w) <= n:
        return db(math.sqrt(sum(v * v for v in w) / n))
    sq = [v * v for v in w]
    best = 0.0
    for i in range(0, len(sq) - n, hop):
        s = sum(sq[i:i + n])
        if s > best:
            best = s
    return db(math.sqrt(best / n))


def level(x, sr=SR):
    """dB: the A-weighted average of the whole thing. What something that goes on (wind, a pad) is matched on."""
    return db(rms(aweight(x, sr)))


def master(x, loud_db, ceiling_db=-3.0, long=False, sr=SR):
    """Bring it to the family's loudness. If its peak would pass the ceiling, the ceiling wins and it stays quieter."""
    now = level(x, sr) if long else loud(x, sr=sr)
    g = lin(loud_db - now)
    pk = peak(x) * g
    if pk > lin(ceiling_db):
        g *= lin(ceiling_db) / pk
    return gain(x, g)


def tone(x, near, cents=130, sr=SR, at=0.06, span=0.5):
    """The pitch of a note, looked for within `cents` of `near` Hz, in the half second after its attack."""
    seg = x[int(at * sr):int((at + span) * sr)]
    n = len(seg)
    if n < 2048:
        return near
    win = [0.5 - 0.5 * math.cos(2 * math.pi * i / (n - 1)) for i in range(n)]
    seg = [v * w for v, w in zip(seg, win)]

    def power(f):
        w = cmath.exp(-2j * math.pi * f / sr)
        acc, ph = 0j, 1 + 0j
        for v in seg:
            acc += v * ph
            ph *= w
        return abs(acc)

    best, top = near, -1.0
    for step, width in ((6.0, cents), (1.0, 6.0), (0.2, 1.2)):
        c0 = best
        k = int(width / step)
        for j in range(-k, k + 1):
            f = c0 * 2 ** (j * step / 1200)
            p = power(f)
            if p > top:
                top, best = p, f
    return best


def fft(a):
    """In place, radix two, on a list of complex numbers."""
    n = len(a)
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            a[i], a[j] = a[j], a[i]
    m = 2
    while m <= n:
        w = cmath.exp(-2j * math.pi / m)
        for i in range(0, n, m):
            x = 1 + 0j
            for k in range(m // 2):
                t = x * a[i + k + m // 2]
                u = a[i + k]
                a[i + k] = u + t
                a[i + k + m // 2] = u - t
                x *= w
        m <<= 1
    return a


def periodic(x, length, blend, sr=SR):
    """
    A stretch of something that goes on (wind, a held note), made to come round: `length` seconds whose end runs
    into its beginning over `blend` seconds. `x` must be at least length + blend long.
    """
    n, m = int(round(length * sr)), int(blend * sr)
    out = list(x[:n])
    for i in range(m):
        k = (i / m) * math.pi / 2                               # equal power: the two ends are strangers to each other
        out[i] = x[i] * math.sin(k) + x[n + i] * math.cos(k)
    return out


def around(loop, fn, wrap=0.1, sr=SR):
    """Run `fn` over a loop without breaking its join: over the loop with its own ends wrapped round it, then cut back."""
    k = int(wrap * sr)
    return fn(loop[-k:] + loop + loop[:k])[k:k + len(loop)]


def wrapped(loop, lead, sr=SR):
    """
    A loop as it is written to a file: the last `lead` seconds of it in front and the first `lead` behind, so the file
    is the same going round wherever a decoder decides it starts. The player loops any `length` seconds inside it.
    """
    m = int(lead * sr)
    return loop[-m:] + loop + loop[:m]


# ---------------------------------------------------------------- measuring

def measure(path, x=None):
    x = x if x is not None else read(path)
    sr, n = SR, len(x)
    pk = peak(x) or 1e-9
    floor = max(0.002, pk * 0.015)
    a = next((i for i, v in enumerate(x) if abs(v) > floor), 0)
    b = next((i for i in range(n - 1, -1, -1) if abs(x[i]) > floor), n - 1)
    body = x[a:b + 1]
    clip = sum(1 for v in x if abs(v) >= 0.985) / n
    hop = sr // 100
    env = [math.sqrt(sum(v * v for v in x[i:i + hop]) / hop) for i in range(0, n - hop, hop)] or [pk]
    emax = max(env) or 1e-9
    ons, last, before = 0, -99, [0.0, 0.0, 0.0] + env
    for i in range(len(env)):                                   # the level jumping fourfold within 30 ms
        if env[i] > 0.2 * emax and env[i] > 4 * max(before[i], 1e-5) and i - last > 6:
            ons += 1
            last = i
    N = 4096
    hops = max(1, min(10, (len(body) - N) // N + 1)) if len(body) >= N else 1
    mag = [0.0] * (N // 2)
    for h in range(hops):
        s0 = int(h * max(0, len(body) - N) / max(1, hops - 1)) if hops > 1 else 0
        seg = body[s0:s0 + N] + [0.0] * max(0, N - len(body[s0:s0 + N]))
        sp = fft([complex(seg[i] * (0.5 - 0.5 * math.cos(2 * math.pi * i / (N - 1)))) for i in range(N)])
        for i in range(N // 2):
            mag[i] += abs(sp[i]) ** 2
    tot = sum(mag) or 1e-12
    f_of = lambda i: i * sr / N
    band = lambda lo, hi: sum(m for i, m in enumerate(mag) if lo <= f_of(i) < hi) / tot
    lo_i, hi_i = int(100 * N / sr), int(4200 * N / sr)
    am = [math.sqrt(m) for m in mag]
    top = max(range(lo_i, hi_i), key=lambda i: am[i])
    tonal = am[top] / (sum(am[lo_i:hi_i]) / (hi_i - lo_i))
    f = tone(body, f_of(top), 60, at=0.02, span=min(0.5, len(body) / sr - 0.03)) if tonal > 12 and len(body) > 4096 else 0
    return {
        "len": round(n / sr, 2), "lead": round(a / sr, 3), "peak": round(db(pk), 1), "rms": round(db(rms(body)), 1),
        "loud": round(loud(x), 1), "clip%": round(100 * clip, 3), "edge": round(db(max(abs(x[0]), abs(x[-1]))), 0),
        "onsets": ons, "pk@": round(env.index(emax) / max(1, len(env)), 2), "centroid": int(sum(f_of(i) * m for i, m in enumerate(mag)) / tot),
        "<150": round(band(0, 150), 2), "150-1k": round(band(150, 1000), 2), "1-4k": round(band(1000, 4000), 2), ">4k": round(band(4000, 22050), 2),
        "tone": int(f), "note": note_of(f) if f else "",
    }


def table(paths, names=None):
    with cf.ProcessPoolExecutor() as ex:
        rows = list(ex.map(measure, paths))
    cols = list(rows[0])
    names = names or [os.path.relpath(p, ASSETS) if p.startswith(ASSETS) else os.path.basename(p) for p in paths]
    w = max(len(s) for s in names)
    print(f"{'file':{w}s} {'kB':>6s} " + " ".join(f"{c:>8s}" for c in cols))
    for p, name, m in zip(paths, names, rows):
        print(f"{name:{w}s} {os.path.getsize(p) / 1024:6.1f} " + " ".join(f"{str(m[c]):>8s}" for c in cols), flush=True)
    return rows


def shipped():
    """Every sound file the app ships, in the order of the index."""
    out = []
    try:
        idx = json.load(open(os.path.join(SFX, "index.json")))
        for part in ("sounds", "music"):
            out += [os.path.normpath(os.path.join(SFX, s["file"])) for s in idx.get(part, {}).values()]
    except (OSError, ValueError):
        pass
    return [p for p in out if os.path.exists(p)]


def seam(path, length, lead):
    """
    A loop file, played the way the app plays it (any `length` seconds inside it, round and round): how unlike itself
    it is one turn on (dB under its own level; the encoder alone leaves about -25), and whether the join clicks: the
    sharpest corner within a millisecond of the join against the sharpest anywhere else (under 1 is no click at all).
    """
    x = read(path)
    n, s = int(round(length * SR)), int(lead / 2 * SR)
    m = min(int(lead * SR), len(x) - n - s)
    a, b = x[s:s + m], x[s + n:s + n + m]
    off = db(rms([p - q for p, q in zip(a, b)]) / (rms(a) or 1e-9))
    y = x[s:s + n]
    y = y + y
    bend = [abs(y[i - 1] - 2 * y[i] + y[i + 1]) for i in range(1, len(y) - 1)]
    k = int(0.001 * SR)
    at = max(bend[n - k:n + k])
    rest = max(bend[k:n - k])
    lvl = [rms(y[i:i + SR // 4]) for i in range(0, n - SR // 4, SR // 8)]
    return {"len": round(len(x) / SR, 3), "loop": length, "unlike": round(off, 1), "click": round(at / (rest or 1e-9), 2),
            "level": round(level(x[s:s + n]), 1), "swing": round(db(max(lvl) / (min(lvl) or 1e-9)), 1)}


def loops():
    idx = json.load(open(os.path.join(SFX, "index.json")))
    rows = [(k, v) for part in ("sounds", "music") for k, v in idx.get(part, {}).items() if v.get("loop")]
    print(f"{'loop':10s} {'len':>7s} {'loop':>6s} {'unlike':>7s} {'click':>6s} {'level':>6s} {'swing':>6s}")
    for k, v in rows:
        m = seam(os.path.normpath(os.path.join(SFX, v["file"])), v["loop"], v["lead"])
        print(f"{k:10s} {m['len']:7.3f} {m['loop']:6.1f} {m['unlike']:7.1f} {m['click']:6.2f} {m['level']:6.1f} {m['swing']:6.1f}")


def probe(path, near=0.0):
    """A source recording, read for its use: where its attacks are, what note it is, how long it takes to die away."""
    for chan in ("L", "R"):
        x = read(path, chan)
        sr, pk = SR, peak(x) or 1e-9
        hop = sr // 200
        env = [max(abs(v) for v in x[i:i + hop]) for i in range(0, len(x) - hop, hop)]
        i0 = next((i for i, v in enumerate(env) if v > pk * 0.05), 0)
        ipk = env.index(max(env))

        def until(d):
            th = pk * lin(d)
            j = next((j for j in range(len(env) - 1, ipk, -1) if env[j] > th), ipk)
            return round((j - ipk) / 200, 2)

        tail = x[-int(0.2 * sr):]
        head = x[:max(64, onset(x, -40))]
        f = tone(x[onset(x):], near) if near else 0
        print(f"  {chan}: len {len(x) / sr:6.2f}s  onset {i0 / 200:5.3f}s  peak {db(pk):6.1f} dB at {ipk / 200:5.3f}s  -20dB after {until(-20):5.2f}s  -40dB after {until(-40):5.2f}s"
              f"  floor(before) {db(rms(head)):6.1f}  floor(end) {db(rms(tail)):6.1f}" + (f"  tone {f:8.2f} Hz = {note_of(f)}" if f else ""))


# ---------------------------------------------------------------- text-to-sound takes (a layer, when one is wanted)

def brief_module():
    """The briefs (slashed/api/sfx.py): what a take is asked for in words."""
    return BRIEFS


def takes(ids):
    paths, names = [], []
    for sid in sorted(os.listdir(TAKES)) if os.path.isdir(TAKES) else []:
        d = os.path.join(TAKES, sid)
        if os.path.isdir(d) and (not ids or sid in ids):
            for f in sorted(os.listdir(d)):
                if f.endswith(".mp3"):
                    paths.append(os.path.join(d, f))
                    names.append(f"{sid}/{f[:-4]}")
    if paths:
        table(paths, names)
    else:
        print("No takes in exports/sfx-lab/.")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "measure":
        paths = a[1:] or shipped()
        table(paths) if paths else print("Nothing to measure: python3 tools/sfx.py build makes the files.")
    elif a and a[0] == "loops":
        loops()
    elif a and a[0] == "takes":
        takes(set(a[1:]))
    elif len(a) >= 2 and a[0] == "probe":
        print(a[1])
        probe(a[1], float(a[2]) if len(a) > 2 else 0.0)
    elif len(a) == 2 and a[0] == "gen":
        gen(json.load(open(a[1])))
    else:
        print(__doc__)
