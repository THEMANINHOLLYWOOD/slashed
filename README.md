# Slashed

A year-in-review for Slash. You slash a sealed pack open, your card comes out
with your name on it, and a reel of up to fourteen chapters plays on a dark 3D
stage built around Slash's real card. Each figure says where it puts you among
everyone else on Slash. It ends on a shelf of cards in clear cases, one per
chapter, to pick from. There is also an overview page, a share poster with a
ten-second looping video of it, a score that plays under the whole thing, and Slashed
Party: your year against other people's, played as a short game.

The version before the party, the setup sentences and the three newer chapters
is kept, untouched, in `slashed/classic/` (http://localhost:4173/classic/).

Dark first: the room is black, one light comes from above, and what glows is
the cards. Mobile first.

## Run

```bash
python3 serve.py
```

Then open http://localhost:4173. No build step and nothing to install; three.js,
the web fonts and the globe's land mask load from CDNs, so the machine needs to
be online. (`exports/` beside this file is for rendered videos and is not
tracked.)

The server listens on all interfaces, so a phone on the same Wi-Fi can open
`http://<this-mac's-ip>:4173`.

## Using it

- **The pack.** Draw a quick line across it with a finger or the cursor. It is
  cut along that line. (Two taps, or Enter, also open it.) With a mouse the
  cursor is a blade of light that leans the way it is moving and leaves a short
  trail; the dunes behind lift and brighten under it, and the cut sends a
  ripple out across them.
- **The pack opens itself** if nobody cuts it: after its second showing of the
  move (about 11 seconds) it makes the cut on its own.
- **The reel.** It moves on by itself, chapter after chapter: nobody has to tap.
  Tap the right side to go on sooner, the left to go back, hold to pause. A
  cursor resting on the stage never stops it; a finger on something holds it
  for four seconds (a picked month for seven). Between chapters the lens keeps
  moving forward through the dip to black (`push` in `scene.js`). Keys: → ↓ D S
  or space on, ← ↑ A W back, a number goes straight to that chapter (type two
  digits quickly for 10 and up), Esc leaves. A quick flick down also leaves.
- **One control.** The reel, Story and the party show the year and one glass
  disc at the top right with a gold slash in it (`src/menu.js`, `menu.css`).
  Tap it and it opens into a small panel: share, your stats, ask about your
  year, every chapter (or stop) to go straight to, the other ways through the
  year and the way out. Along the bottom a thin glass rail with a gold fill
  shows how far through you are; a tap on it goes to that part of the year.
- **Ask about your year.** From the slash menu: a question in, the answer
  written in as it comes (`src/ask.js`, `ask.css`, and the server side in
  `api/ask.py`). It answers only from the year on screen, which the page sends
  as plain text with each question; the server asks Claude with its own key, which
  never reaches the page. See "The chat" below to switch it on.
- **The deep dive.** "Your stats" in the slash menu opens the books
  behind the chapter on screen ("All 11 countries", "Every month", "Top ten
  days", "Every hour"…): its headline figures, then one row per country, month,
  vendor, hour or week. A row opens into its own facts (a country: what went
  there and in its own money, payments, biggest and first payment, months
  active, time difference, how much landed while HQ slept), the stage points at
  it and the reel's words say what it is. The reel waits while it is open; a tap
  beside it, its ✕ or Esc shuts it, and ↑ ↓ step through the rows. On a phone it
  is a sheet with the stage lifted into the space above (`room` in `scene.js`);
  on a wide screen a panel down the right. On the globe, a tap on a landing opens
  that country. All of it is `src/dive.js` and `dive.css`: delete the two marked
  lines in `story.js` and it is gone.
- **The globe.** Payments keep flowing along each route once it is drawn
  (beads of light from HQ, a ripple where each lands); naming a place, by a
  beat or a row, turns the globe to it, lights its route and dims the rest.
- **No still screens.** Once a chapter's figure lands, it keeps going: about
  every two seconds the figure counts on to another number with new words
  (Volume: average month, biggest month, biggest wire in), and the thing on
  stage it is about steps forward — the month's card runs into the middle and
  turns to the lens, the figure hops to another day on the calendar, the tower
  opens at a month, a run of cards fans out, a card steps out of the dial and a
  roll runs round it, a landing lights on the globe, the wall filters, the card
  turns over. The last beat brings the year's figure back, and only then its
  rank. These are `beats` in `VIEW` (`story.js`) and `cue` on each shot; a
  chapter's length follows from its beats. A hand on the stage has the words
  while it is there; letting go puts back the beat the reel is on.
- **The slashes at the top** are the chapters: tap one to jump to it. (Centred
  on a wide screen, at the left on a phone.) On a desk, pointing at them shows
  each one's number.
- **The overview's chapter cards** are black metal Slash cards with the chapter
  etched into them (number, label, figure, the holder's name, the year). Under a
  cursor a card leans toward it, lifts, and the light runs across the metal and
  the etching; every number is a critically damped spring (`tiltCards` in
  `chapters.js`). Tap one and it lifts off the page to the middle of the screen
  while the page falls away, and the chapter opens behind it (`hub.launch`).
- **Story from the overview** is an arrival: the page falls away into the dark
  and the ride fades up with the lens craning down from high over the summit
  onto the opening shot (`ARRIVAL` in `rails.js`).
- **Liquid glass.** The controls (back, share, play, Exit, Ride again, the
  overview's actions, the share sheet's buttons) are glass: frosted and lit in
  every browser, and in Chromium the page behind bends at the rim through a
  displacement map made for each control's size. It all lives in `glass.css`
  and `src/glass.js`; delete the line `import './glass.js';` in `src/main.js`
  and the controls are plain type again. (It is also its own commit, so
  `git revert` takes it out alone.)
- **Spatial preview on a phone** follows the phone: hold it up and turn, and the
  view turns with it (iPhone asks for permission on the tap that opens it).
  Dragging still works, and is all there is on a desk.
- **Everything on stage can be touched.** Hover or drag to play with it, tap it
  for its own reaction (see the table below). A tap that lands on nothing moves
  the reel on. A card that is being touched is asked for by where
  it rests, not where it has moved to (`overStream`, `overSheets` in
  `shots.js`), so it stays held instead of flickering as it turns or slides.
- **The last screen** is a shelf: one Slash card per chapter, each sealed in a
  clear case with a printed label (chapter, figure, and its rank). Swipe along
  it; tap the middle one to open that chapter.
- **Sound** is on. It starts with the first tap, swipe or key (a browser will
  not play a note before that) and there is no switch on screen. The M key
  mutes it and brings it back, and that choice is remembered. See "Sound"
  below.

## The chapters

Copy and rules live in `src/chapters.js`; the shot behind each is in `src/shots.js`.

| # | Chapter | On stage | Touch it, and the words change |
| - | --- | --- | --- |
| 1 | Volume | A ribbon of cards crossing the light | Each card is a month: touch one and the figure becomes that month's volume |
| 2 | Biggest day | A calendar of 365 bars; the figure lands on the tallest | Touch any day: the figure moves onto it and reads that day |
| 3 | Cards | Every card issued dropped onto one twisting tower | Run a hand up it: the figure is that card's number and the month it was issued. Drag winds it, tap sends a twist |
| 4 | Top vendors | Twelve cards, one per month; months the vendor was not paid stand back | **Pick a card:** the figure, line and ranked list become that month. Pick it again for the year |
| 5 | Spend mix | One bar made of a cascade of cards, a run per category | Touch a run: its label becomes the headline, with its share and amount |
| 6 | Peak hour | A 24-hour dial made of cards: 24 thin lines that each turn out to be a card seen edge-on. A wave runs round, every card rolls once and lands open by as much as its hour was busy; the busiest steps out | Point at an hour: its card steps out and the middle of the dial counts round to it. Tap: one more roll runs round both ways from there |
| 7 | Countries | A globe; arcs to every country; the card flies the longest | Point at a landing: the figure becomes the miles. Drag to turn the globe |
| 8 | Agents | A wall of requests scrolling by | Press "API" or "MCP": the wall shows only those calls and the figure follows |
| 9 | Your type | One card, with the type cut into the metal where the Slash wordmark normally is | Tap the card: it flips and says one more fact. Drag to turn it |
| 10 | Returned | Coins spiralling back into the card, then the wordmark | Tap the card: it flips, and the total splits into cashback, then yield |

While a hand is on something the chapter waits (up to 12 seconds; a picked
month holds for up to a minute), so nobody is moved on mid-look.

Three more chapters sit between Agents and the end:

| Chapter | On stage | Touch it |
| --- | --- | --- |
| Time on Slash | The same dial, with a card for each of the 52 weeks | Point at a week: the figure counts to the hours spent in it |
| Your Slashed twin | Two cards moving as mirror images, each standing on a stack of cards with its figure under it | One fact at a time: what you share (the stacks stand level, "18%" and "18%"), then where you part (the stacks part, "1,284" and "10"). Tap a card: both flip and the next fact comes up |
| A thank you | A letter, written out in a hand and signed | Each line is written as if by a pen, one after the other, then the signature in gold. Tap to finish it at once |

**The twin** is found, not written down (`twinOf()` in `data.js`). Every
business on Slash that year is compared on how its money moved: the split of
spend across ads, software, travel and inventory, peak hour, late-night share,
cards, volume and countries. The twin is the business of the same type that
comes closest on everything except its one biggest difference (volume is never
the one let off), so it matches on nearly everything and parts on one thing,
which the chapter says out loud. It is shown only as a city, a vertical and a
headcount, with a match percentage; below 85% there is no twin and the chapter
drops out. The facts come from the comparison (`twinFacts()` in
`chapters.js`): the closest matches, the most striking first, the type, the
difference, and how long the twin has been on Slash. In this demo the crowd is
4,000 seeded made-up businesses per year; with real data it is every other
account's same year, and nothing else changes.

**The letter.** Its words are in `data.js`, `account.contact.letter`: a list of
paragraphs, each a list of lines. A line is never broken across two, so keep
each under about 27 letters. `contact.name` signs it, and the greeting uses the
cardholder's first name. Code: `penLine()` and `writeLetter()` in `story.js`.
**The words there now are a draft** written for the layout, not by the person
whose name is under them, and the signature is a handwriting font (La Belle
Aurore), not his own: he reads and approves or rewrites it before a customer
sees it. To play a clip instead, set `contact.video` to a file (say
`assets/thanks.mp4`); the chapter plays it and moves on when it ends.

One more sits after Your type:

| Chapter | On stage | Touch it |
| --- | --- | --- |
| Against the field | A gold symbol vacuum-sealed in a crinkled clear pouch, turning. It starts as the account's vertical (a bag for e-commerce, a megaphone for marketing, brackets for software, a plane for travel) and turns into each thing they ranked highest for: a card, a bolt, a pin, a flame, a coin, a clock | Tap for the next one. The words follow: "Top 4%", then what it is for |

**How they rank.** `PROFILE[year].ranks` in `data.js` holds, per figure, the
account's percentile across all of Slash and inside its own vertical.
`rankOf()` in `chapters.js` picks the better one that is honest to show: the
vertical when it has at least 50 businesses, and nothing at all outside the top
quarter. Volume, biggest day, cards, countries, agents, hours and returned each
carry that line under the figure ("Top 2% in e-commerce"). Try `?year=2024`:
no ranks are inside the top quarter, so none are shown and the chapter drops
out.

**How a chapter is told.** Each one opens with a single sentence alone on screen
("You issued a few cards. We stacked them."), then the figure arrives. Figures
never snap to a new value: they count there.

Chapters drop out when their data does not exist: the clock when no hour stands
out, the map under 3 countries, agents under 50 calls. Try `?year=2024` (8
chapters, a 38-card stack) and `?year=2025` (9).

### The six types

Globetrotter, Ad Machine, SaaS Collector, Night Shift, Rocket, Operator. Each
has a score built from the data (`build()` in `src/data.js`); the highest wins.
The thresholds there are placeholders: replace them with the real rules table.

The type is engraved on the card at run time (`src/types.js`): the baked
wordmark is covered with clean metal from beside it and the type's name is sunk
into the same maps. The share poster uses the same card.

## Slashed Party

From the last screen of the reel or the overview. Code: `src/party.js`, shot
`podium` in `src/shots.js`.

1. **A name.** The first time, it asks what you want to be called (18 letters
   at most). It is kept on the device (`slashed.me`); tap your name in the
   lobby to change it.
2. **The lobby.** One card per player in a row, and under the headline each
   player's name with their emblems.
3. **Five rounds.** Each asks a question (who moved the most, issued the most
   cards, sent money furthest, spent longest in Slash, got the most back). Pick
   a player by their name or by their card, then Reveal: the numbers count up
   and the winner lights. Each round answers with a move of its own, and in
   all of them the highest card is the winner: the cards **rise**; a pile of
   cards is dealt under each and **stacks** it up; they lie back and **glide**;
   they **wind** round as they climb; they **flip** to show their backs.
4. **Awards.** Everyone leaves with a title, and you get a score for your
   guesses. Again, Share, Done.

**Emblems.** Small dark-metal plates with a gold mark, the same metal as the
overview's cards: the player's type (gold-edged), and two more from their year
(their rank, the hour they work, how far their money went, agents, the year
they joined). In the lobby they carry a label; under a card and in the awards
they are the mark alone. `badges()` in `party.js`, `.bdg` in `styles.css`.

**Every player's year is made up for now.** No account has real data in this
build, so `spoof(Y, seed)` in `party.js` gives each player plausible figures
around the demo account's, a type and three emblems, the same every time for
the same seed. That one function is what real data replaces: it should return
the five totals (`spend`, `cards`, `miles`, `hours`, `returned`), `type` and
`badges` for an account.

**Joining is done with links, because there is no server here.** "Invite"
copies a link that carries your name, type, five totals and emblems
(`encodePlayer()`). Whoever opens it gets you as a player in their party, kept
in `slashed.party` (five at most, so six at the table). Until two people have
joined, made-up businesses (`friends()` in `data.js`) fill the seats. A live,
shared room where everyone sees the same round at once needs a small backend:
a room id, a roster, and each account's five numbers.

**Games are kept.** A finished game is saved on the device (`slashed.parties`,
the newest twelve): who played, their figures, what you picked each round. The
overview lists them under "Parties" as cards (the date, how many you called,
who was there). Opening one plays it back on the same stage: your pick is
shown, the round reveals itself and moves on, through to the awards. Next
skips ahead.

**Where the row stands.** With words under it (the name, the lobby, the
awards) the row of cards stands higher in the frame; in a round it comes down
to the middle. It is one camera move (`park()` on the shot), so nothing cuts.
With five or six players the cards are smaller, the lobby is one line per
player, and the awards drop their second line.

## Story

From the overview or the reel's last screen. The year as a train ride down a
mountain made of the cardholder's own cards. A paper train leaves from just
under the summit on a single line that spirals down and outwards, and each
part of the year is a pop-up stop on a terrace of its own, folded up out of
the ground as the train reaches it. Departure (cards issued), Volume, Biggest
day, Main street (vendors), Airfield (countries), The works (agents), Peak
hour, Terminus (what came back). Stops drop out by the same rules as chapters
do.

**The mountain.** Between two stops the line comes down 286 card thicknesses
(four card-heights) and runs further out from the axis, so the spiral opens as
it falls: the first leg turns 78°, the last 37°, a little over one turn for
eight stops. The cards are what hold it up: about 3,200 stacks of the real
card for eight stops (2,200 for six), drawn as one instanced mesh. The slope
follows the line, cut by four deep gullies and stepped into treads, with a
needle on a broad shoulder standing over the first stop. Each stack owns one
cell of a brick-bond grid and stays below every terrace and below the track,
so nothing touches (`rails.audit(S)` checks the set that was actually built
and returns an empty list). The gullies and treads only ever lower the slope,
so they cannot put a card in front of a lens.

**The line** is a railway on a viaduct, not a stripe laid on the cards: a
plate-girder deck with riveted webs and edge beams, a ballast bed with timber
sleepers and steel rails (polished heads, rusted webs), canted into the curves,
carried on braced steel trestles that stand on the card stacks below (`land()`
and `piers()` in `rails.js`). Lamps sit on the edge beams. The train's wheels sit
on both rails, its coupling and connecting rods turn with them, the cars take up
slack between them, knock over rail joints and lean into the cant, and the
engine puffs soft smoke in time with its beat. `rails.audit(S)` also checks
the sleepers clear the deck and every trestle leg reaches the ground.

**The air** (`air()` in `rails.js`) is light only, added to the picture and
faded out close to the lens: three drifting sheets of mist round the foot and
two thinner bands part of the way up, streaks of cloud beyond the summit, a
dusk glow that always sits on the far side of the mountain from the lens, a
soft glow on each stop (brighter once the train has been there), and a string
of lamps along the line that come on as the train passes. From far off the key
light turns gold, the fog takes a warm colour, and the dark ground thins out
into the page's dunes.

**The camera is cut like film** (`direct()` in `rails.js`). It picks its shot
from where the train is, so a jump to any stop composes itself:

- a super-wide from the mountain's knees to open, rising and coming round as
  the train rolls in under the summit;
- a composed shot for each stop, with a slow push-in; the caption arrives on
  the cut and leaves as the train pulls out;
- a different travelling shot for each leg, in turn: low beside the engine,
  over the train's shoulder down the fall of the mountain, a long lens from
  below with the terraces stacked above the train, straight down from above,
  low from under the girder, the super-wide going round with the train, a
  crane up from behind the last coach;
- a slow pull-back from the last stop to the super-wide to end on, the whole
  way down now lit.

Cuts fall on the beats (the train drawing in, the train pulling out); inside a
shot every move is eased. A jump of more than a stop and a half plays as one
wide following shot. With reduced motion the legs are the wide shot only.

The train moves on by itself (seven seconds a leg, five at a stop; about a
minute and a half for eight stops), and is never dragged: the line runs
itself, stop to stop. Tap the right side to go on and the left to go back, or
tap a slash at the top to ride straight to that stop. Keys: W ↑ → D or space
forward, S ↓ ← A back, 1–9 straight to that stop, Esc out. Each stop has one caption: a label, a figure
that counts up, one line. Code: `src/journey.js` (the ride and its words),
`src/rails.js` (the set, the mountain and the camera; shot `rails`),
`journey.css`.

## Links

| URL | Opens |
| --- | --- |
| `/` | The pack, then the reel |
| `/?view=reel` | Straight into the reel |
| `/?at=issued` | The reel, at one chapter (`volume` `spike` `issued` `vendors` `mix` `clock` `map` `agents` `hours` `standing` `field` `twin` `thanks` `returned`) |
| `/?type=rocket` | Preview another type (`globetrotter` `admachine` `saas` `nightshift` `rocket` `operator`) |
| `/?view=hub` | The overview |
| `/?view=party` | Slashed Party |
| `/?view=story` | Story: the year by train |
| `/classic/` | The previous version |
| `/?view=space` | Spatial look-around preview |
| `/?year=2025` | A different year (2024–2026) |
| `/?fx=0` | Cinematic pass off |
| `/?debug=1` | Exposes `window.slashed` for poking at the stage |

## Design rules

- **Dark.** The page gives off almost no light; the cards do. Bloom is kept low
  enough that a lit card still reads as a card.
- **Cards never pass through each other.** Every arrangement has clearance
  built into its geometry, including while it moves; the note above each shot
  in `shots.js` says how. Chapters cut through black instead of morphing.
- **The type is the graphic.** One label, one figure, one line, at most one
  line of detail. Several figures are pinned to the thing they describe.
- **No two chapters share a layout.**
- **One accent.** Ink on black; gold only for the thing that matters.
- **The room is gold dunes at night.** Behind everything, long satin swells
  roll in from a hazy horizon (`dunes.js`): pale at the crests, gold on the lit
  faces, bronze in the shade, with a little film grain over the whole page.
  They answer the hand: the swell under the pointer lifts and catches light,
  and the slash sends two fronts running out from the cut. Each view
  sets the horizon, the light's side and how much of it shows; a darker view
  lights less of the dunes instead of dimming them, because dimmed gold goes
  olive. Nothing on the page is orange or blue: glow, light shafts, the paper
  set in Story and the overlays under type are all in the gold family.
- **Highlights are one dial.** `HIGHLIGHTS` at the top of `scene.js` scales the
  glow, the streaks and how far a lit surface may climb toward white, for every
  shot at once. It sits at 0.7: hot enough to glint, never blown out.
- **Nothing pops.** Three curves do all the moving: `--ease` arrives and
  settles with a long tail, `--ease-io` travels between two places, `--spring`
  lands with one small overshoot. Words leave before the next ones arrive, a
  group arrives a few hundredths of a second apart, and a figure that changes
  counts or cross-fades. Cuts dip through black on eased curves.

### Fonts

Slash's site sets headlines in **Ivy Presto** (a licensed face) and everything
else in **Inter**; the dashboard adds **IBM Plex Mono**. Ivy Presto can't be
shipped here, so **Instrument Serif** stands in. `--display` in `styles.css`
(and `FONT.display` in `util.js`) lists Ivy Presto first: add its kit `<link>`
to `index.html` and it takes over everywhere, including the pack and the poster.

## The card

Every card on stage is Slash's real one: a bead-blasted silver CR80 metal card
with the debossed Slash wordmark, chip, flowing lines and VISA Business on the
front, and the stripe, number, EXP, CVV, contactless mark, hologram and
cardholder name (MASON WARNER) on the back.

Nothing on it is drawn by hand. `tools/bake_card.py` opens the Blender asset
and bakes each face into three maps in `slashed/assets/card/`. To re-bake after
the model changes (a different name, a new design):

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec "$HOME/Desktop/Slash/Blender_Files/Card/card_asset_v10_maps_d_packed.blend" --python tools/bake_card.py -- slashed/assets/card
```

It takes about a minute and a half and never saves the `.blend`. The number,
expiry and CVV on the back are the model's own placeholders (all zeros).

The card's edge is satin, not polished (`roughness: 0.6` on the edge material
in `scene.js`). A polished edge mirrors the key lamp along a line a hair thick
and thousands of times brighter than the face, and its glow then sits in the
air above the card instead of on it. For the same reason the depth-of-field
pass in `post.js` clamps each sample it gathers: one over-bright pixel on a
silhouette otherwise prints the whole ring of taps into the sky as dots.

The pack is not from an asset: it is modelled and printed in `src/pack.js`, a
clear crinkled sleeve with crimped ends and a printed band. The cut has an
order: the blade lands as a line of light (`src/blade.js`, a 2D layer over the
stage) while the film's cut edge glows and sparks come off it; everything holds
for about a tenth of a second; then the lens kicks, the top piece is thrown the
way the hand was going, the rest drops, and the card comes out and turns to
show the name. The same clear plastic
(`src/plastic.js`) makes the sealed pouch and the cases on the last screen.

## Sharing

One poster, in 9:16 and 1:1: the type, the rank (only inside the top quarter),
cards issued, top category and cashback, with the card and its scene. Merchant
names and wire amounts never reach it (`posterFacts()` in `chapters.js`).

### A chapter of its own

Every chapter of the reel has a share control at the top right, beside the
slashes. It opens the same sheet on that chapter alone: its picture, its
figure, its line, signed "Slashed ’26", as a 9:16 image, a 1:1 image, and a
ten-second loop with the score.

- **How it is made** (`src/chapterloop.js`): the stage is lent to the sheet
  (`lend()` / `giveBack()` in `scene.js`). The sheet steps the chapter's own
  shot itself, thirty frames a second, and copies it into a flat frame with the
  dunes, the words and the grain. So the picture in the share is the chapter,
  not a drawing of it. The loop's first frame is the finished picture (it is
  also the still); at 7.5 s the chapter leaves, a slash of light crosses, and
  it plays in again, figure counting, to end where it began.
- **Which fact** : the chapter that shows several facts in turn (your rank by
  field) shares the one on screen when the control was pressed.
- **What is left out**: the top-vendors chapter (merchant names), the type
  chapter (it already has the poster) and the thank-you open the type poster
  instead.
- **While the sheet is open** the reel waits (`story.frozen`); closing it gives
  the stage back and the chapter plays again from its start.
- **Post on X / Instagram**: on a phone both open the system share sheet with
  the file attached, which is the only way a web page can hand a picture or a
  video to another app. On a desktop, X gets the image on the clipboard (or
  the video saved) and its post window opened with a caption; Instagram gets
  the file saved and the site opened, since Instagram takes no posts from
  links.
- **Link previews are not per chapter.** A pasted link still shows the one
  picture described below. A static site cannot draw a visitor's own numbers
  into a link preview; that needs a server.

Checking it: `dev/share-check.js` (every chapter's still side by side, any
frame of one chapter's loop).

### A party's result

"Share" on the awards screen (of a game just played, or one being watched
again) opens the same sheet with a poster of that game, in 9:16 and 1:1: each
player's own card standing as high as the rounds they won, "I called 3 of 5.",
and every player's title with the figure behind it. `partyFacts()` in
`party.js` decides what goes on it and `renderPartyPoster()` in `share.js`
draws it. It is drawn on the device and only leaves it when the person saves
or posts it. What it shows: names as typed, types, titles and the five totals.
No merchant names or wire amounts exist in a party at all. There is no video
of a party.

### The loop

The type poster's third format is a ten-second video of the poster that ends
on the frame it starts on: 1080×1920, 30 frames a second, with a score.

- **Picture** (`src/loop.js`): the poster's own type, set inside the part of a
  9:16 frame that Reels, TikTok and Stories leave uncovered (250 px at the top,
  420 at the bottom, 120 on the right), so nothing that matters sits under an
  app's buttons. The dunes roll in their looping mode (`loop` option of
  `dunes.js`: one swell's width per loop, so the last frame hands over to the
  first), the card floats, and at 7.5 s one cut: a line of light, a wave out
  through the dunes, the card knocked once round, a sheen across the name.
  `draw(t)` paints any frame; nothing in it keeps a clock.
- **Score** (`src/score.js`): sixteen beats at 96 in D minor, written in code
  and synthesised with Web Audio. No samples. It is rendered twice and the
  second pass kept, so whatever is still ringing at the end is already under
  the start. Cinematic in manner, and an original piece.
- **Video** (`src/film.js`): encoded in the browser with WebCodecs (H.264 and
  AAC) and written to MP4 by `mp4-muxer`, which is loaded only when someone
  asks for the video. The AAC encoder puts 2112 samples of silence ahead of
  the sound; the file carries an edit list that skips them, so picture and
  sound line up in every player. Where WebCodecs is missing the Loop still
  plays in the sheet and "Make video" is not offered.
- **With reduced motion** the sheet shows the loop's first frame and a Play
  control instead of starting it.

Checking it without watching it: `dev/loop-check.js` (any frame, a contact
sheet, how the last frame meets the first, how bright the card is) and
`dev/score-check.js` (levels beat by beat, the jump at the loop point).
Instructions are at the top of each.

### Link previews

`index.html` carries Open Graph and Twitter tags; the picture is
`assets/og.jpg` (1200×630), drawn by `dev/og.js`. The addresses in those tags
are absolute, so change the domain there if the site moves.

## Sound

On, with no switch on screen (`src/sound.js`). A browser plays nothing until
the page has been touched, so it wakes on the first press, lift of a finger or
key, which is usually the stroke that cuts the pack. M mutes it and brings it
back; the choice is kept in `localStorage` (`slashed.sound`). It plays the
loop's instruments live:

- a low D that never stops and one slow chord over it, which changes with the
  chapter. A chapter that opens on a line of its own gets a question first (a
  chord with no third) and its answer when the figure arrives;
- a clock while the pack waits to be cut; the blade as the stroke lands and the
  hit as the pack lets go; two piano notes when the name comes up;
- a tick each time a counting number climbs a step, higher as it goes, and a
  piano note when the figure stops changing;
- the type is the one chapter in D major: a rise through its opening line, a
  soft hit, and the third arriving on the piano.

The overview is silent (nothing is playing there). The share sheet quiets it
while open, since the loop has a score of its own: opening the Loop tab starts
that score with the picture, and a tap on the picture stops it and brings it
back. Someone who has asked their device for less motion gets the first frame
and a Play control instead. Everything stops when the tab is hidden.

Levels are set by measurement: `dev/sound-check.js` plays a scripted visit
through an offline context and reports each part (bed about −28 dB RMS, the cut
peaking near −6, the type near −10, ticks about ten decibels over the bed's
top end). It can also hand back that visit as a WAV. **Nobody has listened to
it yet**: the numbers say nothing clips or clicks, not that it sounds good.

The views do not know about sound. They report what happens (`onChapter`,
`onStep`, `onLand` on the reel; `onStop` on Story; `onRound` on Party) and
`main.js` passes it on.

## Layout

```
serve.py            local server (no caching); also answers /api/ask with slashed/api/ask.py
tools/
  bake_card.py      Blender script: bakes the card asset into texture maps
slashed/
  index.html
  api/ask.py        the chat's server side (a Vercel Python function; serve.py runs it locally)
  requirements.txt  what that function needs (the anthropic SDK)
  styles.css        tokens, the pack screen, the reel, the chapter cards
  menu.css          the slash in the corner, its panel, the rail along the bottom
  ask.css           Ask about your year
  dive.css          the deep dive
  glass.css         liquid glass on the controls
  hub.css           the overview page and the share sheet
  journey.css       Story: the caption, the progress slashes, the way out
  assets/card/      baked card maps: color.png, normal.png, orm.png
  assets/og.jpg     the picture a pasted link shows
  assets/icon.svg   the tab icon (apple-touch-icon.png is the same, for home screens)
  classic/          the previous version, kept as it was
  dev/audit.js      sweep for text that runs off screen or is cut off
  dev/loop-check.js   look at any frame of the share loop, and at its loop point
  dev/share-check.js  every chapter's share picture side by side, and frames of its loop
  dev/score-check.js  measure the loop's score
  dev/sound-check.js  measure the app's own sound
  dev/og.js         draws assets/og.jpg
  src/
    main.js         app shell: views, frame loop, WebXR session
    data.js         seeded demo data, in the shape of the spec's "data to pull"
    chapters.js     what each chapter says, and whether it appears
    story.js        the reel: layouts, gestures, the index
    party.js        Slashed Party: names, emblems, rounds, awards, invite links, saved games
    scene.js        the stage: light, haze, floor, cards, camera, cuts, input
    shots.js        one shot per chapter
    pack.js         the opening: the pack and the slash
    blade.js        the blade cursor, its trail, the hint and the cut's line of light
    plastic.js      clear film and hard plastic, crinkle map, slab, sparks
    sealed.js       the vacuum-sealed pouch and its symbols
    cases.js        the last screen: cards in clear cases
    journey.js      Story: where the train is, and what each stop says
    rails.js        Story: the viaduct, the train and the pop-up stops
    menu.js         the one control: the slash in the corner and its panel
    ask.js          Ask about your year: the panel, and the year written out for it
    dive.js         the deep dive: every figure behind the chapter on screen
    glass.js        liquid glass, applied to the controls by selector
    globe.js        the globe
    types.js        the type chapter: the type engraved on the card
    kit.js          the card geometry and small 3D helpers
    post.js         cinematic pass: depth of field, bloom, streaks, grain, tilt-shift
    dunes.js        the room behind everything: gold dunes rolling in from the horizon
    hub.js          the overview page
    share.js        the share poster and sheet
    chapterloop.js  one chapter as a share: its still and its ten-second loop, from the live stage
    loop.js         the share loop: ten seconds of the poster, any frame on demand
    score.js        the loop's score, and the instruments the app's sound plays
    film.js         the loop as an MP4, encoded in the browser
    sound.js        the app's own sound: bed, clock, cut, counting
    spatial.js      360° sky + floating captions for spatial mode
    util.js         formatting, easing, fonts, icons
```

## The chat

"Ask about your year" needs an Anthropic API key on the server. The page never
sees it.

- **Live (Vercel):** in the project's Settings → Environment Variables, add
  `ANTHROPIC_API_KEY`, then redeploy. The function is `slashed/api/ask.py`
  (deployed as `/api/ask`, since the deploy's root is `slashed/`).
- **Locally:** put `ANTHROPIC_API_KEY=...` in `.env.local` beside `serve.py`
  (it is git-ignored) and restart `python3 serve.py`. It needs the SDK:
  `python3 -m pip install --user anthropic`.

Without a key the panel opens and says the chat isn't set up yet. It uses
`claude-opus-5-5` at low effort, streams the answer, caches the year between
questions, and refuses requests from other sites, long questions and long
histories. The endpoint is public and has no rate limit of its own, so give the
key a monthly spend limit in the Anthropic console.

## Checking that nothing runs off screen

`slashed/dev/audit.js` walks every chapter (all three years, all six types),
every state a touch can put a chapter in, every case on the last screen, the party with three and
with six players, the overview and the opening, and reports any text that
leaves the screen or is cut off by its box. Open the app with `?debug=1` and
run in the console:

```js
const { audit } = await import('/dev/audit.js'); console.table(await audit());
```

Run it at each window size you care about; it takes about 5 seconds. A phone
held sideways gets a "turn your phone upright" screen instead of the reel.

## Phone and desktop

The pack, the reel and the party are one centred column at any size; Story
fills the window. Every shot frames itself from a box (`S.shoot`): the camera
backs off until the box fits, whichever of width or height runs out first, so
a shot needs no second layout. Three shots do adjust for a wide screen, where
height is what limits: the globe's box is tall enough to keep the whole globe
in frame, the type chapter's close-up holds the card higher so its chip clears
the headline, and the agents wall stands beside the figure instead of behind
it. The overview is the one page with a second layout: from 1000 px wide the
hero runs across the page, chapter cards go four to a row, and the types and a
month's merchants sit in two columns.

## Performance

Phones (coarse pointers) get a lighter path from the start: fewer cards, a
smaller shadow map, fewer depth-of-field samples and no lens fringing. On top
of that the stage sheds quality on its own if a device can't hold the frame
rate: resolution first, then shadows, then the cinematic pass, then resolution
again.
The pass is skipped where float render targets aren't available, and inside a
headset.

**Loading.** With no build step the browser would find each module only after
reading the one that imports it (four round trips deep for the stage), so
`index.html` names them all in `modulepreload` links and they come down
together, along with the card's three maps. If a module is added or renamed,
update that list: a missing entry only costs time, a wrong one costs a wasted
request. The modules behind the share video and the spatial view are left out
on purpose; they load when someone asks for them.

## Real devices

- **Native share sheet and Vision Pro immersion both need HTTPS.** Browsers only
  expose Web Share and WebXR on secure origins. `localhost` counts; a LAN IP
  over plain http does not. Over http the Share control falls back to copying
  or saving the image, and "View in space" falls back to the flat look-around
  preview. Put the `slashed/` folder on any static host to try the real thing.
- **Sound on an iPhone.** A page's sound is normally silenced by the ring
  switch. As the sound wakes, the app asks the browser to treat it as
  playback (`asPlayback()` in `util.js`), which Safari 16.4 and later should
  honour. This has not been tried on a phone yet.
- **The first touch on a phone.** A phone's browser unlocks sound when a
  finger lifts, not when it lands. If the very first touch is the stroke that
  cuts the pack, the cut has already happened by then: the hit still plays if
  the finger lifts within a quarter of a second of it, and otherwise the sound
  comes in with the chord under the name. Also untried on a phone.
- **Vision Pro:** the overview shows "View in space" when the browser offers an
  immersive session. Pinch moves to the next chapter; the Digital Crown exits.

## Data

Everything in `data.js` is generated from a seed so the numbers are stable and
add up. That includes the vertical and every percentile rank: they are written
by hand per demo year, not measured. The returned object follows the spec's "data to pull" list; a value
that does not exist is `null` and its line or chapter drops out. To wire up
real data, replace `build()` and keep the shape.
