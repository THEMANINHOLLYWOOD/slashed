#!/usr/bin/env python3
"""A bench for the sound briefs: make several takes of a sound, measure them, keep one.

    python3 tools/sfx_lab.py take hit            # three new takes of `hit` from its brief in slashed/api/sfx.py
    python3 tools/sfx_lab.py take hit 5          # five
    python3 tools/sfx_lab.py gen plan.json       # takes of anything: [{id, tag, text, seconds, influence, loop}]
    python3 tools/sfx_lab.py measure [id ...]    # a table of what each take is
    python3 tools/sfx_lab.py pick hit t2         # that take becomes slashed/assets/sfx/hit.mp3

Why it exists: the same brief never gives the same sound twice, and some takes are simply wrong (near silence,
nothing above 150 Hz, three clicks where one was asked for). So a sound is chosen from several, and the choice can
be made without ears. Takes live in exports/sfx-lab/ (not committed), with a log of what each cost.

Reading the table:
    lead, body     silence before the sound, and how long it sounds (seconds)
    peak, rms      level in dB; a peak under about -35 is a take that came back as near silence
    clip%          samples at full scale: anything above 0 is a take to throw away
    onsets         separate attacks: 1 for a tick or a hit, many for coins or a riffle
    pk@            where it is loudest, 0 to 1 through the file: early for a hit, late for a riser
    loud_s         how long it stays within 20 dB of its loudest moment
    centroid, <150, 150-1k, 1-4k, >4k    where the energy is. A phone speaker plays almost nothing under 150 Hz
    tone_hz, tonal the strongest pitch, and how far it stands above the rest (over 12 is a note the app can tune)
    wobble, seam_dB   for loops: how much the level wanders, and how the end compares with the start

The key is ELEVENLABS_API_KEY, from the environment or .env.local at the project root. `pick` and `measure` need
no key. After `pick`, put the brief that made the take into slashed/api/sfx.py if it changed.
"""
import concurrent.futures as cf, json, math, os, shutil, struct, subprocess, sys, tempfile, time, urllib.error, urllib.request, wave, cmath
import importlib.util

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


def pcm(path):
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, "a.wav")
        subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@44100", "-c", "1", path, w], check=True, capture_output=True)
        with wave.open(w) as f:
            n = f.getnframes()
            raw = f.readframes(n)
    return [x / 32768.0 for x in struct.unpack("<%dh" % (len(raw) // 2), raw)], 44100


def fft(a):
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


def measure(path):
    x, sr = pcm(path)
    n = len(x)
    peak = max(abs(v) for v in x) or 1e-9
    floor = max(0.002, peak * 0.015)
    a = next((i for i, v in enumerate(x) if abs(v) > floor), 0)
    b = next((i for i in range(n - 1, -1, -1) if abs(x[i]) > floor), n - 1)
    body = x[a:b + 1]
    rms = math.sqrt(sum(v * v for v in body) / max(1, len(body)))
    clip = sum(1 for v in x if abs(v) >= 0.985) / n
    hop = sr // 100
    env = [math.sqrt(sum(v * v for v in x[i:i + hop]) / hop) for i in range(0, n - hop, hop)]
    emax = max(env) or 1e-9
    ipk = env.index(emax)
    # onsets: the envelope jumping fourfold within 30 ms to at least a fifth of its maximum
    ons, last = 0, -99
    for i in range(3, len(env)):
        if env[i] > 0.2 * emax and env[i] > 4 * max(env[i - 3], 1e-5) and i - last > 6:
            ons += 1
            last = i
    # how long it stays within 20 dB of its loudest moment
    loud = [i for i, v in enumerate(env) if v > emax * 0.1]
    span = (loud[-1] - loud[0] + 1) / 100 if loud else 0
    # averaged spectrum over the sounding part
    N = 4096
    hops = max(1, min(10, (len(body) - N) // N + 1)) if len(body) >= N else 1
    mag = [0.0] * (N // 2)
    for h in range(hops):
        st = int(h * max(0, len(body) - N) / max(1, hops - 1)) if hops > 1 else 0
        seg = body[st:st + N] + [0.0] * max(0, N - len(body[st:st + N]))
        sp = fft([complex(seg[i] * (0.5 - 0.5 * math.cos(2 * math.pi * i / (N - 1)))) for i in range(N)])
        for i in range(N // 2):
            mag[i] += abs(sp[i]) ** 2
    tot = sum(mag) or 1e-12
    hz = lambda i: i * sr / N
    band = lambda lo, hi: sum(m for i, m in enumerate(mag) if lo <= hz(i) < hi) / tot
    cen = sum(hz(i) * m for i, m in enumerate(mag)) / tot
    lo_i, hi_i = int(160 * N / sr), int(4200 * N / sr)
    am = [math.sqrt(m) for m in mag]
    top = max(range(lo_i, hi_i), key=lambda i: am[i])
    tonal = am[top] / (sum(am[lo_i:hi_i]) / (hi_i - lo_i))
    # steadiness (for loops): quarter-second levels, and how the two ends compare
    q = sr // 4
    lv = [math.sqrt(sum(v * v for v in body[i:i + q]) / q) for i in range(0, len(body) - q, q)] or [rms]
    mean = sum(lv) / len(lv)
    wob = math.sqrt(sum((v - mean) ** 2 for v in lv) / len(lv)) / (mean or 1e-9)
    seam = 20 * math.log10((lv[-1] or 1e-9) / (lv[0] or 1e-9))
    return {
        "dur": round(n / sr, 2), "lead": round(a / sr, 3), "body": round((b - a) / sr, 2), "peak": round(20 * math.log10(peak), 1), "rms": round(20 * math.log10(rms or 1e-9), 1),
        "clip%": round(100 * clip, 3), "onsets": ons, "pk@": round(ipk / max(1, len(env)), 2), "loud_s": round(span, 2), "centroid": int(cen),
        "<150": round(band(0, 150), 2), "150-1k": round(band(150, 1000), 2), "1-4k": round(band(1000, 4000), 2), ">4k": round(band(4000, 22050), 2),
        "tone_hz": int(hz(top)), "tonal": round(tonal, 1), "wobble": round(wob, 2), "seam_dB": round(seam, 1),
    }


def table(ids):
    cols = None
    for sid in sorted(os.listdir(OUT)):
        d = os.path.join(OUT, sid)
        if not os.path.isdir(d) or (ids and sid not in ids):
            continue
        for f in sorted(os.listdir(d)):
            if not f.endswith(".mp3"):
                continue
            cache = os.path.join(d, f[:-4] + ".json")
            if os.path.exists(cache):
                m = json.load(open(cache))
            else:
                m = measure(os.path.join(d, f))
                json.dump(m, open(cache, "w"))
            if cols is None:
                cols = list(m)
                print(f"{'sound':8s} {'take':22s} " + " ".join(f"{c:>8s}" for c in cols))
            print(f"{sid:8s} {f[:-4]:22s} " + " ".join(f"{str(m[c]):>8s}" for c in cols), flush=True)


def take(sid, n):
    if sid not in BRIEFS.SOUNDS:
        raise SystemExit("No such sound: " + sid)
    s, d = BRIEFS.SOUNDS[sid], os.path.join(OUT, sid)
    have = len([f for f in os.listdir(d) if f.endswith(".mp3")]) if os.path.isdir(d) else 0
    gen([{"id": sid, "tag": f"t{have + i + 1}", "text": s["text"], "seconds": s["seconds"], "influence": s.get("influence", 0.45),
          **({"loop": True} if s.get("loop") else {})} for i in range(n)])
    table({sid})


def pick(sid, tag):
    src = os.path.join(OUT, sid, tag + ".mp3")
    if sid not in BRIEFS.SOUNDS or not os.path.exists(src):
        raise SystemExit(f"No take {tag} of {sid} in exports/sfx-lab/.")
    os.makedirs(SFX, exist_ok=True)
    shutil.copyfile(src, os.path.join(SFX, sid + ".mp3"))
    have = load("sfx_tool", os.path.join(HERE, "tools", "sfx.py")).write_index(BRIEFS)
    print(f"{sid} is now take {tag}; {len(have)} of {len(BRIEFS.SOUNDS)} rendered.")


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == "take":
        take(a[1], int(a[2]) if len(a) > 2 else 3)
    elif len(a) == 2 and a[0] == "gen":
        gen(json.load(open(a[1])))
    elif a and a[0] == "measure":
        table(set(a[1:]))
    elif len(a) == 3 and a[0] == "pick":
        pick(a[1], a[2])
    else:
        print(__doc__)
