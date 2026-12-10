"""Slashed — the sounds, made to order.

    GET /api/sfx            → JSON: every sound this can make, with its brief
    GET /api/sfx?id=blade   → audio/mpeg: that sound, made now by ElevenLabs from its brief below

Nothing on the page calls this, and nothing the app plays is made here any more. The first set of sounds was: one
take of each brief below (SOUNDS), shipped as assets/sfx/<id>.mp3. Those files are kept in assets/sfx/old/, for
dev/sounds.html to play against what replaced them: a set cut from recordings of real instruments
(tools/sfx.py build; assets/sfx/SOURCES.md). This stays for the day a generated take is wanted as one layer under
a recorded sound: `python3 tools/sfx.py layer <id> [n]` asks for takes of a brief and keeps them in exports/sfx-lab/.

Two locks, because making a sound spends credits:
  • the key is the server's own: ELEVENLABS_API_KEY, set in the Vercel project's environment variables (or in
    .env.local at the project root, for serve.py and tools/sfx.py). It never reaches a page. Without it: 503.
  • the caller sends `x-sfx-key`, a token held only by the machine that renders the sounds (.sfx-token at the
    project root, never committed). Only its SHA-256 is written here. Without it: 403.
And it only makes what is on the list: the brief is never the caller's.

One file serves both places it runs: on Vercel it is a Python function (`handler`), and the local server
(serve.py) calls `serve()` for the same path.
"""

import hashlib
import hmac
import json
import os
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

GATE = "2713ae34506c813e52220c4cd5fcf194511ad074c93dc7438d975c42bea9908f"
API = "https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128"
# The newer of the two sound models. It is the one these briefs were written against: across 150 measured takes it
# never once clipped (the older one printed several at full scale), it closes a loop on request, and the older
# model is withdrawn on March 1, 2027.
MODEL = "eleven_text_to_sound_v3"

# One voice for all of them: close, clean, metal and glass and air, nothing comic, no music under anything.
# `seconds` is the length asked for (0.5 to 30), `influence` how literally the brief is taken (0 to 1), `loop`
# asks for a sound whose end meets its beginning. `for` says where the app plays it (src/sound.js).
#
# Each brief below is, word for word, the one that made the file now in assets/sfx/old/. How they came to read this way
# (tools/sfx_lab.py makes several takes of a brief and measures them, since a take is never the same twice):
#   • Say the thing, its material and how near it is, in one short line. Long briefs came back muddier.
#   • Never say what to leave out. "No music", "nothing else", "no rumble" did nothing or drew the thing in.
#   • Name the register when it matters: "bright", "high and light", "mid-range", "a sharp crack on the attack".
#     Left to itself an impact or a whoosh is all below 150 Hz, which a phone speaker does not play at all.
#   • Words the model knows as sounds work: one-shot, close microphone, dry, riser, sting, chime, whoosh.
#   • One sound per brief. Asked for a boom and a chime together it gives one or the other, so the reveal is two
#     files played together (reveal, bloom). Events in a row ("a hiss, then a clunk") it does do.
#   • A real object beats an adjective: "a fingernail tapping a drinking glass" made the counting tick that
#     "tiny crisp metallic tick" could not; half-second sounds often come back as near silence, so take several.
#   • influence 0.35 to 0.6. Higher did not mean better; it is raised only where a take kept drifting.
SOUNDS = {
    # The opening: the pack waits, and is cut.
    "tick": {"seconds": 0.5, "influence": 0.6, "for": "The clock while the pack waits to be cut",
             "text": "Single soft mechanical clock tick, one-shot, close and dry"},
    "tock": {"seconds": 0.5, "influence": 0.6, "for": "…and its answer",
             "text": "Single soft clock tock, lower and rounder than a tick, a small wooden click, one-shot, close and dry"},
    "blade": {"seconds": 1.0, "influence": 0.45, "for": "The stroke that cuts the pack",
              "text": "Fast thin sword slash through the air, sharp metallic shing, short airy tail"},
    "tear": {"seconds": 0.9, "influence": 0.35, "for": "The film of the pack giving way under the blade",
             "text": "Clear plastic cellophane wrapper torn open in one quick pull, crisp crackling rip, close"},
    "hit": {"seconds": 2.5, "influence": 0.45, "for": "The pack lets go",
            "text": "A big cinematic impact, one-shot: a sharp crack on the attack, a punchy low drum hit and a short boomy tail"},
    "named": {"seconds": 1.2, "influence": 0.5, "for": "The card turns and their name is on it",
              "text": "High-quality interface sound: a soft magical glass chime sparkle, gentle and bright"},

    # The reel.
    "whoosh": {"seconds": 1.2, "influence": 0.6, "for": "One chapter gives way to the next",
               "text": "Bright airy swoosh passing by, a quick silky breath of air, high and light, one-shot"},
    "count": {"seconds": 0.5, "influence": 0.6, "for": "A number climbing a step (played higher as it goes)",
              "text": "Short dry tick of a fingernail tapping a drinking glass once, bright and clear, close microphone"},
    "land": {"seconds": 1.2, "influence": 0.45, "for": "A number lands",
             "text": "Soft weighty thump of a metal plate landing on a padded surface, short, close microphone"},
    "riffle": {"seconds": 1.5, "influence": 0.35, "for": "Cards issued: the stack builds",
               "text": "A deck of thin metal cards riffled quickly, crisp fluttering flicks ending in one neat tap, close and dry"},
    "ping": {"seconds": 1.5, "influence": 0.6, "for": "The globe: a payment reaches a country",
             "text": "A single soft sonar ping, one clean round tone with a short watery echo, calm"},
    "rise": {"seconds": 2.0, "influence": 0.5, "for": "The breath before their type is revealed",
             "text": "High-quality trailer sound effect: a soft white-noise riser swelling upward and ending suddenly"},
    "reveal": {"seconds": 3.0, "influence": 0.4, "for": "Their type is revealed: the low hit",
               "text": "A soft deep drum hit and a bright silver bell chord struck together, the bells ring out and fade slowly, cinematic"},
    "bloom": {"seconds": 3.0, "influence": 0.45, "for": "…and the chime that opens above it",
              "text": "A shimmering silver bell swell that blooms and fades out slowly, bright and magical, one-shot"},
    "coins": {"seconds": 3.0, "influence": 0.45, "for": "The finale: cashback comes back",
              "text": "A handful of coins cascading into a metal dish, bright jingling, settling at the end"},

    # The controls.
    "tap": {"seconds": 0.5, "influence": 0.45, "for": "Any button",
            "text": "Single soft wooden button click, short and round, interface sound, one-shot"},
    "open": {"seconds": 0.7, "influence": 0.35, "for": "The menu opens",
             "text": "A soft airy swish rising in pitch, a sheet of frosted glass sliding open, short and smooth"},
    "close": {"seconds": 0.6, "influence": 0.35, "for": "The menu closes",
              "text": "A soft airy swish falling in pitch, a sheet of frosted glass sliding shut, short and smooth"},
    "invite": {"seconds": 1.0, "influence": 0.6, "for": "Someone on Slash asks you into a party",
               "text": "A gentle notification chime, two soft bright glass taps close together, friendly"},

    # The party.
    "round": {"seconds": 1.2, "influence": 0.35, "for": "A round of the party begins",
              "text": "Short modern game-show sting: one tight soft drum hit with a bright metallic shimmer, minimal"},
    "right": {"seconds": 1.0, "influence": 0.35, "for": "You called it",
              "text": "A bright success chime, two quick rising glass bell notes, clean and short"},
    "wrong": {"seconds": 0.6, "influence": 0.65, "for": "You did not",
              "text": "One soft muted knock on a hollow wooden box, low-mid pitched, short and dull, one-shot"},
    "win": {"seconds": 3.0, "influence": 0.35, "for": "The final: the winner is named",
            "text": "An elegant win flourish: shimmering rising chimes ending in a soft warm boom, cinematic"},

    # The story: a paper train down a mountain of cards.
    "whistle": {"seconds": 2.5, "influence": 0.45, "for": "The train leaves the station",
                "text": "Far-off steam locomotive whistle, a single soft sustained toot echoing across a valley"},
    "brake": {"seconds": 1.8, "influence": 0.6, "for": "The train comes to a stop",
              "text": "A small train easing to a stop: a soft brake hiss, then one gentle metal clunk, close and calm"},
    "train": {"seconds": 8.0, "influence": 0.7, "loop": True, "for": "The train rolling, under the story",
              "text": "Steam train wheels clattering over rail joints, clear rhythmic clickety-clack at a steady tempo, mid-range, close"},

    # The room.
    "wind": {"seconds": 10.0, "influence": 0.5, "loop": True, "for": "The dunes at night, under everything",
             "text": "Soft night wind moving over desert dunes, airy and calm, a faint hiss of fine sand, constant and steady"},
}


def catalogue():
    return {k: {"text": v["text"], "seconds": v["seconds"], "loop": bool(v.get("loop")), "for": v["for"]} for k, v in SOUNDS.items()}


class Refused(Exception):
    def __init__(self, status, why):
        super().__init__(why)
        self.status, self.why = status, why


def make(sound_id):
    """The sound, as MP3 bytes, and a note when the brief had to be bent (a loop the model would not close)."""
    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not key:
        raise Refused(503, "The sounds aren't set up yet: ELEVENLABS_API_KEY is missing.")
    s = SOUNDS[sound_id]

    def ask(loop):
        body = {"text": s["text"], "duration_seconds": s["seconds"], "prompt_influence": s.get("influence", 0.45), "model_id": MODEL}
        if loop:
            body["loop"] = True
        req = urllib.request.Request(API, data=json.dumps(body).encode(), method="POST", headers={
            "xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg", "User-Agent": "sfx-render/1"})
        with urllib.request.urlopen(req, timeout=55) as r:
            return r.read()

    try:
        try:
            return ask(bool(s.get("loop"))), ""
        except urllib.error.HTTPError as e:
            if e.code == 422 and s.get("loop"):
                return ask(False), "made without loop: the model would not take it"
            raise
    except urllib.error.HTTPError as e:
        # What ElevenLabs said, shortened. (Its answer never repeats the key.)
        try:
            said = json.loads(e.read().decode("utf-8", "replace"))
            said = said.get("detail", said)
            said = said.get("message", said) if isinstance(said, dict) else said
        except Exception:
            said = e.reason
        raise Refused(502, f"ElevenLabs said {e.code}: {str(said)[:300]}")
    except (urllib.error.URLError, TimeoutError) as e:
        raise Refused(504, f"ElevenLabs did not answer: {e}")


def allowed(h):
    got = (h.headers.get("x-sfx-key") or "").strip().encode()
    return bool(got) and hmac.compare_digest(hashlib.sha256(got).hexdigest(), GATE)


def serve(h):
    def send(status, body, kind="text/plain; charset=utf-8", extra=None):
        body = body if isinstance(body, bytes) else body.encode()
        h.send_response(status)
        h.send_header("Content-Type", kind)
        h.send_header("Content-Length", str(len(body)))
        h.send_header("Cache-Control", "no-store")
        h.send_header("X-Robots-Tag", "noindex")
        for k, v in (extra or {}).items():
            h.send_header(k, v)
        h.end_headers()
        h.wfile.write(body)

    if not allowed(h):
        return send(403, "Not for you.")
    q = parse_qs(urlparse(h.path).query)
    sound_id = (q.get("id") or [""])[0]
    if not sound_id:
        return send(200, json.dumps({"sounds": catalogue(), "ready": bool(os.environ.get("ELEVENLABS_API_KEY", "").strip())}), "application/json")
    if sound_id not in SOUNDS:
        return send(404, "No such sound.")
    try:
        audio, note = make(sound_id)
    except Refused as e:
        return send(e.status, e.why)
    return send(200, audio, "audio/mpeg", {"X-Sfx-Note": note} if note else None)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        serve(self)

    def do_POST(self):
        self.send_response(405)
        self.send_header("Allow", "GET")
        self.end_headers()
