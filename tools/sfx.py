#!/usr/bin/env python3
"""Render Slashed's sounds into slashed/assets/sfx/.

    python3 tools/sfx.py                 # make whatever is missing, through the deployed site
    python3 tools/sfx.py blade hit       # only these
    python3 tools/sfx.py --force wind    # make it again (the old take is kept beside it as wind.1.mp3, wind.2.mp3 …)
    python3 tools/sfx.py --via http://localhost:4173     # through the local server instead
    python3 tools/sfx.py --local         # no server at all: straight to ElevenLabs with the key in .env.local
    python3 tools/sfx.py --list          # only write the index (what exists, and every sound's brief)

The briefs live in slashed/api/sfx.py (SOUNDS): one list, used by the server function and by this script. Each
sound becomes slashed/assets/sfx/<id>.mp3, and slashed/assets/sfx/index.json says which are there; the page reads
that index (src/sfx.js) and plays its own synthesiser for anything not on it.

The ElevenLabs key is never here. Through a server (--via, the default) the key is that server's environment
variable and this script only proves it may ask, with the token in .sfx-token (project root, not committed).
With --local the key is read from the environment or .env.local by the same code the server runs.
"""
import argparse
import importlib.util
import json
import os
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "slashed", "assets", "sfx")
SITE = "https://slashed.inchipala.com"


def briefs():
    spec = importlib.util.spec_from_file_location("slashed_sfx", os.path.join(HERE, "slashed", "api", "sfx.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def load_env(path):
    if not os.path.exists(path):
        return
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip().replace("export ", "").strip(), v.strip().strip("'\""))


def write_index(mod):
    os.makedirs(OUT, exist_ok=True)
    have = sorted(k for k in mod.SOUNDS if os.path.exists(os.path.join(OUT, k + ".mp3")))
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump({"v": int(time.time()), "have": have, "all": mod.catalogue()}, f, indent=1, ensure_ascii=False)
        f.write("\n")
    return have


def keep_old(path):
    """A take being replaced stays beside the new one, numbered, so it can be put back by hand."""
    if not os.path.exists(path):
        return
    n = 1
    while os.path.exists(path[:-4] + f".{n}.mp3"):
        n += 1
    os.rename(path, path[:-4] + f".{n}.mp3")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--via", default=SITE)
    ap.add_argument("--local", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args()

    mod = briefs()
    if a.list:
        have = write_index(mod)
        print(f"{len(have)} of {len(mod.SOUNDS)} rendered: {', '.join(have) or 'none yet'}")
        return 0
    unknown = [i for i in a.ids if i not in mod.SOUNDS]
    if unknown:
        print("No such sound: " + ", ".join(unknown), file=sys.stderr)
        return 2
    ids = a.ids or list(mod.SOUNDS)
    todo = [i for i in ids if a.force or not os.path.exists(os.path.join(OUT, i + ".mp3"))]
    if not todo:
        write_index(mod)
        print("Nothing to make: every one of those is already rendered (--force makes it again).")
        return 0

    token = ""
    if a.local:
        load_env(os.path.join(HERE, ".env.local"))
    else:
        try:
            token = open(os.path.join(HERE, ".sfx-token")).read().strip()
        except OSError:
            print("No .sfx-token at the project root: this machine may not ask for sounds.", file=sys.stderr)
            return 2

    os.makedirs(OUT, exist_ok=True)
    made, failed = [], []
    for i in todo:
        s = mod.SOUNDS[i]
        try:
            if a.local:
                audio, note = mod.make(i)
            else:
                req = urllib.request.Request(f"{a.via.rstrip('/')}/api/sfx?id={i}", headers={"x-sfx-key": token, "User-Agent": "sfx-render/1"})
                with urllib.request.urlopen(req, timeout=90) as r:
                    audio, note = r.read(), r.headers.get("X-Sfx-Note", "")
            if len(audio) < 800:
                raise RuntimeError(f"only {len(audio)} bytes came back")
            path = os.path.join(OUT, i + ".mp3")
            keep_old(path)
            with open(path, "wb") as f:
                f.write(audio)
            made.append(i)
            print(f"  {i:8s} {s['seconds']:>4}s  {len(audio) / 1024:6.1f} kB  {note}")
        except urllib.error.HTTPError as e:
            why = e.read().decode("utf-8", "replace")[:300]
            failed.append(i)
            print(f"  {i:8s} FAILED  {e.code}: {why}", file=sys.stderr)
            if e.code in (403, 503):          # not allowed, or no key: the rest would fail the same way
                break
        except Exception as e:  # noqa: BLE001  (a refusal from make(), a network error: say which sound and go on)
            failed.append(i)
            print(f"  {i:8s} FAILED  {getattr(e, 'why', e)}", file=sys.stderr)
            if getattr(e, "status", 0) == 503:
                break
    have = write_index(mod)
    print(f"made {len(made)}, failed {len(failed)}; {len(have)} of {len(mod.SOUNDS)} rendered in all")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
