"""Slashed — a shot's own link (the camera, src/camera.js).

    POST /api/snap   body: the shot's preview, a JPEG of 1200 × 630 (at most MAX_BODY bytes)
                     → {"id": "<id>"}; the link to hand out is /s/<id>
    GET  /s/<id>     (vercel.json sends it to /api/snap?id=<id>) a small page whose link preview is that picture,
                     with the picture itself for whoever opens it and a way into Slashed

The pictures are kept in the Vercel project's Blob store (public, under snaps/). Its key is the server's own:
BLOB_READ_WRITE_TOKEN, which Vercel sets on the project once a Blob store is connected to it (Storage > Blob).
Without it the POST answers 503, the page shares the site's own link instead, and /s/<id> goes to the site.

Run by serve.py, the pictures go to exports/snaps/ beside it instead (`LOCAL`), and /s/<id>.jpg serves them, so
the whole round can be tried without a store.

Kept small because the endpoint is public: JPEG only, a size cap, requests from other sites turned away, ids made
here and nowhere else.
"""

import html
import json
import os
import re
import secrets
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

MAX_BODY = 1_500_000
ID = re.compile(r"^[A-Za-z0-9_-]{8,32}$")
API = "https://vercel.com/api/blob/"
API_VERSION = "13"
LOCAL = None             # serve.py: a folder to keep pictures in instead of the Blob store

TITLE = "A shot from Slashed"
LINE = "Taken in Slashed, the year on Slash. Open it and find your own angle."


def token():
    return os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()


def store_id(tok):
    """vercel_blob_rw_<store>_<secret>: the store's id is the fourth part."""
    parts = tok.split("_")
    return parts[3].lower() if len(parts) > 4 else ""


def host_of(h):
    return (h.headers.get("X-Forwarded-Host") or h.headers.get("Host") or "").split(",")[0].strip()


def same_site(h):
    """From this site's own pages: by Origin where the browser sends one, else by the browser's own Sec-Fetch-Site."""
    origin = h.headers.get("Origin")
    if origin:
        return urlparse(origin).netloc == host_of(h)
    return h.headers.get("Sec-Fetch-Site") == "same-origin"


def send(h, status, body, kind="text/plain; charset=utf-8", cache="no-store"):
    data = body if isinstance(body, bytes) else body.encode("utf-8")
    h.send_response(status)
    h.send_header("Content-Type", kind)
    h.send_header("Content-Length", str(len(data)))
    h.send_header("Cache-Control", cache)
    h.end_headers()
    h.wfile.write(data)


def put(pid, data):
    """Keep the picture; True once it is kept."""
    if LOCAL:
        os.makedirs(LOCAL, exist_ok=True)
        with open(os.path.join(LOCAL, f"{pid}.jpg"), "wb") as f:
            f.write(data)
        return True
    tok = token()
    if not tok:
        return False
    req = urllib.request.Request(f"{API}?pathname=snaps/{pid}.jpg", data=data, method="PUT", headers={
        "authorization": f"Bearer {tok}",
        "x-api-version": API_VERSION,
        "x-vercel-blob-access": "public",
        "x-content-type": "image/jpeg",
        "x-add-random-suffix": "0",
        "x-cache-control-max-age": "31536000",
        "x-vercel-blob-store-id": store_id(tok),
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return 200 <= r.status < 300


def picture(h, pid):
    """Where the picture can be fetched from, or None where nothing is kept."""
    if LOCAL:
        return f"http://{host_of(h)}/s/{pid}.jpg"
    sid = store_id(token())
    return f"https://{sid}.public.blob.vercel-storage.com/snaps/{pid}.jpg" if sid else None


def post(h):
    if not same_site(h):
        return send(h, 403, "Not from here.")
    if not LOCAL and not token():
        return send(h, 503, json.dumps({"ready": False}), "application/json")
    try:
        size = int(h.headers.get("Content-Length") or 0)
    except ValueError:
        size = 0
    if size <= 0 or size > MAX_BODY:
        return send(h, 413 if size > MAX_BODY else 400, "That picture can't be kept.")
    data = h.rfile.read(size)
    if not data.startswith(b"\xff\xd8\xff"):
        return send(h, 415, "Only a JPEG.")
    pid = secrets.token_urlsafe(9)
    try:
        if not put(pid, data):
            return send(h, 503, json.dumps({"ready": False}), "application/json")
    except Exception:  # noqa: BLE001 — the store said no, or could not be reached: the page shares the site instead
        return send(h, 502, "The picture could not be kept just now.")
    return send(h, 200, json.dumps({"id": pid}), "application/json")


PAGE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#070402">
  <meta name="color-scheme" content="dark">
  <meta name="robots" content="noindex">
  <title>{title}</title>
  <meta name="description" content="{line}">
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Slashed">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{line}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="A shot taken in Slashed.">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{line}">
  <meta name="twitter:image" content="{img}">
  <style>
    html {{ background: #070402; color: #f5efe2; }}
    body {{ margin: 0; min-height: 100svh; display: grid; place-items: center; gap: 22px; padding: 24px; box-sizing: border-box;
      font: 500 15px/1.4 Inter, -apple-system, system-ui, sans-serif; }}
    img {{ display: block; max-width: min(100%, 900px); max-height: 72svh; border-radius: 14px;
      box-shadow: 0 0 0 .5px rgba(242,246,255,.2), 0 30px 70px -20px rgba(0,0,0,.9); }}
    a {{ color: #e2ad55; text-decoration: none; padding: 12px 20px; border-radius: 999px;
      box-shadow: inset 0 0 0 .5px rgba(242,246,255,.3); background: rgba(242,246,255,.05); }}
  </style>
</head>
<body>
  <img src="{img}" alt="A shot taken in Slashed.">
  <a href="/">Open Slashed</a>
</body>
</html>
"""


def get(h):
    path = urlparse(h.path)
    q = parse_qs(path.query)
    pid = (q.get("id") or [""])[0] or path.path.rstrip("/").rsplit("/", 1)[-1]
    # serve.py: the picture itself
    if LOCAL and pid.endswith(".jpg") and ID.match(pid[:-4]):
        f = os.path.join(LOCAL, pid)
        if os.path.exists(f):
            with open(f, "rb") as fh:
                return send(h, 200, fh.read(), "image/jpeg")
        return send(h, 404, "Not here.")
    img = picture(h, pid) if ID.match(pid) else None
    if not img:
        h.send_response(302)
        h.send_header("Location", "/")
        h.send_header("Content-Length", "0")
        h.end_headers()
        return None
    url = f"https://{host_of(h)}/s/{pid}" if not LOCAL else f"http://{host_of(h)}/s/{pid}"
    page = PAGE.format(title=html.escape(TITLE), line=html.escape(LINE), url=html.escape(url), img=html.escape(img))
    return send(h, 200, page, "text/html; charset=utf-8", "public, max-age=300, s-maxage=86400")


class handler(BaseHTTPRequestHandler):
    """Vercel's Python runtime calls this class for /api/snap."""

    def do_POST(self):
        post(self)

    def do_GET(self):
        get(self)
