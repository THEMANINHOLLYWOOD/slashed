#!/usr/bin/env python3
"""The pages a shared link lands on, so that each kind of link shows its own picture when it is pasted.

    python3 dev/pages.py            # from slashed/: writes party/, t/<type>/ and c/<chapter>/

What a link shows in Messages, Slack, X or WhatsApp is read from the page's own tags by a crawler that does
not run scripts and does not look at the query. So a link that should show something of its own needs a page
of its own. Each of these is a few tags and one line of script: the crawler stops at the tags, a person is
sent straight on to the app with the link's own query kept (a party invite carries who asked in ?join=).

    party/            "Let's play": a party invite          -> ../?join=...   (or ../?view=party)
    ride/             "Ride with me": a shared Story          -> ../?room=...&view=story
    t/<type>/         one of the six types                   -> ../../?type=<type>&at=standing
    c/<chapter>/      one chapter of the reel                -> ../../?at=<chapter>

The pictures are drawn by dev/og.js (ogAll) and live in assets/. Each has a short silent film beside it under
the same name (.mp4), for the places that play one where a link is pasted; a page only points at its film if
the file is there. The names come from the same two places the pictures take them from: TYPES in src/data.js
and CHAPTERS in dev/og.js. Nobody's name or figures are in any of it: a crawler fetches these files, so they
are the same for everyone.

The addresses in the tags have to be absolute. If the site moves, change SITE and run this again.
"""
import html
import os
import re

SITE = "https://slashed.inchipala.com"
YEAR = "’26"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# Fetchers that build previews. None of the big ones runs scripts, so this is for the few that do: they stay on
# the page and read its tags. The names are exact so that no ordinary browser is caught by one.
BOTS = (
    r"facebookexternalhit|Facebot|Twitterbot|Slackbot|Slack-ImgProxy|WhatsApp\/|Discordbot|TelegramBot|"
    r"LinkedInBot|Pinterestbot|SkypeUriPreview|redditbot|Embedly|Iframely|Googlebot|bingbot|Applebot"
)

PAGE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#070402">
  <meta name="color-scheme" content="dark">
  <meta name="robots" content="noindex">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <link rel="icon" href="{up}assets/icon.svg" type="image/svg+xml">

  <!-- Written by dev/pages.py: change that and run it again, not this file. This page is here for what its
       link shows when it is pasted somewhere; a person who opens it is sent straight on to the app. -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Wrapped">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="{site}/{path}/">
  <meta property="og:image" content="{site}/assets/{image}.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{alt}">{video}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{desc}">
  <meta name="twitter:image" content="{site}/assets/{image}.jpg">

  <style>
    html {{ background: #070402; }}
    body {{ margin: 0; min-height: 100vh; display: grid; place-items: center; font: 500 15px/1.4 -apple-system, system-ui, sans-serif; }}
    a {{ color: #d3d8e0; text-decoration: none; visibility: hidden; }}
    .stay a {{ visibility: visible; }}
  </style>
  <noscript><style>a {{ visibility: visible; }}</style></noscript>
  <script>
    (function () {{
      if (/{bots}/i.test(navigator.userAgent)) {{ document.documentElement.className = 'stay'; return; }}
      var q = new URLSearchParams(location.search);
      {send}
      location.replace('{up}?' + q.toString() + location.hash);
    }})();
  </script>
</head>
<body><a href="{up}?{plain}">{open}</a></body>
</html>
"""

VIDEO = """
  <meta property="og:video" content="{site}/assets/{film}.mp4">
  <meta property="og:video:secure_url" content="{site}/assets/{film}.mp4">
  <meta property="og:video:type" content="video/mp4">
  <meta property="og:video:width" content="1200">
  <meta property="og:video:height" content="630">"""


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


def types():
    """{id: (name, rule)} from src/data.js."""
    found = re.findall(r"^\s*(\w+): \{ name: '([^']+)', rule: '([^']+)' \}", read("src", "data.js"), re.M)
    assert len(found) == 6, f"expected six types in src/data.js, found {len(found)}"
    return {i: (n, r) for i, n, r in found}


def chapters():
    """{id: (name, question)} from dev/og.js."""
    block = re.search(r"export const CHAPTERS = \{(.*?)\n\};", read("dev", "og.js"), re.S)
    assert block, "CHAPTERS not found in dev/og.js"
    found = re.findall(r"^\s*(\w+): \['([^']+)', '([^']+)'\]", block.group(1), re.M)
    assert found, "no chapters in CHAPTERS"
    return {i: (n, q) for i, n, q in found}


def write(path, **k):
    depth = path.count("/") + 1
    # A page whose own picture has not been drawn yet shows the site's own (assets/og.jpg).
    if not os.path.exists(os.path.join(ROOT, "assets", k["image"] + ".jpg")):
        k["image"] = "og"
    k = {key: (html.escape(v, quote=True) if key in ("title", "desc", "alt", "open") else v) for key, v in k.items()}
    # The film has its picture's name. A page whose film has not been drawn yet simply has no film.
    film = k["image"] if os.path.exists(os.path.join(ROOT, "assets", k["image"] + ".mp4")) else None
    out = PAGE.format(site=SITE, path=path, up="../" * depth, bots=BOTS,
                      video=VIDEO.format(site=SITE, film=film) if film else "", **k)
    folder = os.path.join(ROOT, *path.split("/"))
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "index.html"), "w", encoding="utf-8") as f:
        f.write(out)
    if not os.path.exists(os.path.join(ROOT, "assets", k["image"] + ".jpg")):
        print(f"  missing assets/{k['image']}.jpg: draw it with dev/og.js")
    if not film:
        print(f"  no film for {path}/ (assets/{k['image']}.mp4): draw it with dev/og.js")
    return path


def main():
    made = [write(
        "party", image="og-party",
        title="Let’s play",
        desc="You’re invited to a Wrapped Party. Five questions, ten seconds each.",
        alt="Let’s play: a card engraved with a party invitation.",
        send="if (!q.has('join')) q.set('view', 'party');", plain="view=party", open="Open the party",
    )]
    made.append(write(
        "ride", image="og",
        title="Ride with me",
        desc="My year, by train. Ride it beside me: your numbers on your own track.",
        alt="Wrapped: a card on a dark page.",
        send="q.set('view', 'story');", plain="view=story", open="Open the ride",
    ))
    for i, (name, rule) in types().items():
        made.append(write(
            f"t/{i}", image=f"og-type-{i}",
            title=f"{name} — Wrapped {YEAR}",
            desc=f"{rule}. One of six Wrapped types. Which are you?",
            alt=f"{name}, one of six Wrapped types, engraved on a card.",
            send=f"q.set('type', '{i}'); q.set('at', 'standing');", plain=f"type={i}&amp;at=standing", open="Open Wrapped",
        ))
    for i, (name, ask) in chapters().items():
        made.append(write(
            f"c/{i}", image=f"og-ch-{i}",
            title=f"{name} — Wrapped {YEAR}",
            desc=f"{ask} Your year, replayed.",
            alt=f"{name}: a chapter of Wrapped, engraved on a card.",
            send=f"q.set('at', '{i}');", plain=f"at={i}", open="Open Wrapped",
        ))
    print(f"{len(made)} pages: " + " ".join(made))


if __name__ == "__main__":
    main()
