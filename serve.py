#!/usr/bin/env python3
"""Tiny static server for Slashed. No build step, no caching.

    python3 serve.py            # http://localhost:4173
    python3 serve.py 8080       # custom port

Binds to all interfaces so a phone on the same Wi-Fi can open
http://<this-mac's-ip>:4173 for real-device testing.
"""
import functools
import http.server
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "slashed")
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4173


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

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
        print(f"Slashed running at http://localhost:{PORT}", flush=True)
        httpd.serve_forever()
