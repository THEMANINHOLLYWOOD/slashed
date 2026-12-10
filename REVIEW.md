# Reviewing a change to Wrapped (Slashed)

What a review of this repository should flag, and what it should leave alone. Written from the breaks this site has
actually shipped. A finding is worth raising when someone would act on it: it breaks something that worked, opens a
hole, doesn't do what the change says it does, or goes against a rule below. Wording, naming and taste are not
findings.

## Always flag

- **The owner's approval for anything public.** A new page, route, `api/` function or `vercel.json` rewrite that the
  world can open needs Andres's yes first. Test pages stay private. (Dec 10: a sound test page went public.)
  `node tools/review-checks.mjs` fails on one that isn't on its list.
- **Keys.** The repository is public. No key, token or secret in any file, ever (the checks look).
- **The start.** The import map comes before every module and modulepreload (8cfb153: older Chrome and Samsung
  Internet lost 3D). The bundle's entry must not import three.js or any other site's module: three comes in through
  the chunks, so a phone with no CDN or no import maps still gets the 2D year (build.mjs refuses otherwise).
- **Phones first.** Most visits are iPhones in Safari:
  - the WebGL context can be dropped; every renderer comes back from `webglcontextlost` (02bb46b: black dunes);
  - the keyboard shrinks the page, and orientation is read from the phone, not the page's shape (e174766);
  - a tap that opens something must not also land on it (faf708f, 975debf), and a second finger moves nothing;
  - controls are 44pt under a finger; `svh` where Safari's bars cut `vh`;
  - canvases are sized to nothing when done (Safari caps canvas memory: a loop video held ~80 MB);
  - nothing is allocated, compiled or disposed-and-rebuilt every frame or every stop (a material disposed is a
    shader compiled again).
- **The party.** Lines drop on phones all the time. Anything that changes who hosts, who leads, who is in which group,
  or what a dropped-and-back person keeps: check the reconnect path (5f6b34c, e6298f9), that only the owner leads
  (750957d), that a per-device setting ("Who you see") never changes shared state like who keeps the ball, and that
  a message batched for later can't arrive older than one sent after it. `tools/party-test.mjs` plays it out.
- **Failure paths.** A `busy` flag, a promise or a retry that a throw leaves stuck or spinning every frame.

## After a fix

Review what the fix changed, not the whole change again. When a bug is found, look for the same kind across the
change before reporting, so it is fixed in one go.

## Skip

Style, formatting, comments, naming, copy choices (the owner writes the words), and anything in `docs/` or `dev/`.
