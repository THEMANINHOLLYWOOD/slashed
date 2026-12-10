#!/usr/bin/env python3
"""Tiny static server for Wrapped. No build step, no caching.

    python3 serve.py            # http://localhost:4173
    python3 serve.py 8080       # custom port

Binds to all interfaces so a phone on the same Wi-Fi can open
http://<this-mac's-ip>:4173 for real-device testing.

It also answers POST /api/ask the way the deployed site does, with the same code (slashed/api/ask.py). That needs
the Anthropic SDK (`python3 -m pip install --user anthropic`) and a key: put ANTHROPIC_API_KEY=... in .env.local
next to this file (it is never committed), or export it before starting the server. Without either, the chat
says it isn't set up and everything else works as before.

And GET /api/sfx, which makes one of the app's sounds from its brief (slashed/api/sfx.py; tools/sfx.py is what calls
it). That needs ELEVENLABS_API_KEY in .env.local or the environment, and the caller's token; without them it refuses.
"""
import functools
import http.server
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "slashed")
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4173


def load_env(path):
    """KEY=value lines (quotes and comments allowed) into the environment, without overriding what is set."""
    if not os.path.exists(path):
        return
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip().removeprefix("export ").strip(), v.strip().strip("'\""))


def load_ask():
    """The chat endpoint, or None if the SDK isn't installed (then /api/ask says so)."""
    try:
        spec = importlib.util.spec_from_file_location("slashed_ask", os.path.join(ROOT, "api", "ask.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod
    except ImportError as e:
        sys.stderr.write(f"[slashed] /api/ask is off: {e}\n")
        return None


def load_sfx():
    """The sound endpoint (standard library only, so it always loads)."""
    spec = importlib.util.spec_from_file_location("slashed_sfx", os.path.join(ROOT, "api", "sfx.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def load_snap():
    """A shot's own link (standard library only). Here the pictures go to exports/snaps/, not the Blob store."""
    spec = importlib.util.spec_from_file_location("slashed_snap", os.path.join(ROOT, "api", "snap.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.LOCAL = os.path.join(HERE, "exports", "snaps")
    return mod


load_env(os.path.join(HERE, ".env.local"))
ASK = load_ask()
SFX = load_sfx()
SNAP = load_snap()


SOUNDS = os.path.join(HERE, "tools", "sounds")


def LOCAL_ONLY(path):
    """Where a local-only address is kept, or None. Never anything outside tools/sounds/."""
    if path == "/dev/sounds.html":
        return os.path.join(SOUNDS, "sounds.html")
    if path.startswith("/assets/sfx/old/"):
        name = os.path.basename(path)
        return os.path.join(SOUNDS, "old", name) if name else None
    return None


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

    def do_GET(self):
        # The page that plays every sound, and the set before this one, are not part of the site: they live in
        # tools/sounds/ and only this server, on this machine, answers for them.
        local = LOCAL_ONLY(self.path.split("?")[0])
        if local:
            return self.send_local(local)
        if self.path.split("?")[0] == "/api/sfx":
            return SFX.serve(self)
        if self.path.split("?")[0] == "/api/ask" and ASK is not None:
            return ASK.give_pass(self)
        if self.path.split("?")[0] == "/api/snap" or self.path.startswith("/s/"):
            return SNAP.get(self)
        super().do_GET()

    def send_local(self, path):
        if not os.path.isfile(path):
            return self.send_error(404)
        with open(path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path.split("?")[0] == "/api/snap":
            return SNAP.post(self)
        if self.path.split("?")[0] != "/api/ask":
            return self.send_error(404)
        if ASK is None:
            body = b"The chat isn't set up yet."
            self.send_response(503)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        ASK.serve(self)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("[slashed] " + fmt % args + "\n")


class Server(http.server.ThreadingHTTPServer):
    # The page asks for ~20 small files at once. The default backlog of 5
    # drops some of those connections now and then; this does not.
    request_queue_size = 128
    daemon_threads = True


if __name__ == "__main__":
    handler = functools.partial(Handler, directory=ROOT)
    with Server(("0.0.0.0", PORT), handler) as httpd:
        print(f"Wrapped running at http://localhost:{PORT}", flush=True)
        httpd.serve_forever()
