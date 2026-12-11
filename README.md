# Wrapped

A year in review. You open a sealed pack, your card comes out
with your name on it, and a reel of up to fourteen chapters plays on a dark 3D
stage built around a metal card. Each figure says where it puts you among
everyone else here. It ends on a shelf of cards in clear cases, one per
chapter, to pick from. There is also an overview page with the last chapter's
wreath of cards playing at its head and its chapters and the six types on
shelves of those same cases, a share picture and ten-second looping video of
your card in that wreath, a score that plays under the whole thing, and Wrapped
Party: your year against other people's, played as a short game.

The version before the party, the setup sentences and the three newer chapters
(`classic/`) was retired on Dec 10, 2026. It is in the repository's history at
commit `3459fe2` (`slashed/classic/`), and `/classic/` on the site now opens the
current version.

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

The live site is built, though you never have to build it yourself. On every push
Vercel runs `slashed/build.mjs` (`node build.mjs`, from `slashed/`), which copies
the site into `dist/`, links `src/main.js` and what the first screen needs into one minified file
(`b/app-<hash>.js`) and what loads later into chunks (`b/c-<hash>.js`, the first screen's preloaded; three.js is
only ever imported by a chunk, so the 2D year still starts without it), joins the stylesheets `index.html` names into one, and
points the page at both. Nothing in the source changes, and the plain files are
still served beside the bundle (`/src/…`, `/dev/…`). `/build.json` on the site
says what is live: `"mode": "bundle"` and the commit, or `"mode": "plain"` with
the reason if the bundle could not be made (the site then goes out file by file,
as it did before Dec 10, 2026). To take the build out again, revert the commit
that added it: `slashed/vercel.json` then serves the folder as it is.

The server listens on all interfaces, so a phone on the same Wi-Fi can open
`http://<this-mac's-ip>:4173`.

## Deploy

A push to `main` on GitHub deploys the site: the Vercel project `slashed` is
connected to this repository, with its Root Directory set to `slashed/` (so
`slashed/vercel.json` and `slashed/api/` are what Vercel sees). It goes live on
https://slashed-tau.vercel.app and https://slashed.inchipala.com about a minute
later. Vercel reports each deploy back as a commit status, so
`gh api repos/THEMANINHOLLYWOOD/slashed/commits/<sha>/status` says when it is
up (or why it failed). This repository is public: never commit a key.

## Before a push

`REVIEW.md` says what a review of a change here should flag (and skip), from the breaks this site has shipped.
`node tools/review-checks.mjs` checks the ones a script can (import map first, no unapproved public page or route,
no keys, every start module preloaded), `tools/party-test.mjs` plays a party out with simulated phones, and
`tools/court-test.mjs` plays the court games out with several (see their headers for how to run them).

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
  moving forward through the dip to black (`push` in `scene.js`), and the words
  hand over in turn (see **One chapter gives way to the next**, below). Keys: → ↓ D S
  or space on, ← ↑ A W back, a number goes straight to that chapter (type two
  digits quickly for 10 and up), Esc leaves. A quick flick down also leaves.
- **One control.** Every screen, the overview too, has one glass disc at the
  top right with a silver slash in it (`src/menu.js`, `menu.css`). Tap it and
  it opens into a small panel that shows only what is wanted first: share,
  your stats, ask about your year. A long list (the chapters, the stops) is
  one line naming where you are, and opens in place when tapped (`list.fold`);
  what is seldom wanted (Invite people, a file of your own, Add a bot, Make
  your own stop) is under one quiet line, More (`more`, sorted in `placed()`).
  In Story the first row is **Explore**: it opens into nine small icons in the
  site's own line style, Train, Drive, Walk, Gondola, Balloon, Plane, Buggy,
  Scooter, Skate, with the way you are going lit (`ways` in the model,
  `waysKey()` in `journey.js`, `withRide()` in `main.js`). The ones that wait
  for the train to stop are dimmed, and a tap on one says so under them. A
  ride you are on is set down before the next is taken (`want()` / `grant()`
  in `vehicles.js`). In a party, your slash colour and your card are folded
  under "Your look". Every panel ends the same way: one row
  of the five places, Overview · Reel · Story · Spatial · Party, with the one
  you are in lit (`placed()` and `goPlace()` in `main.js`), and under it the
  way out of where you are (Leave Spatial, Leave the party). That row is the
  one way to each place. Ask opens as a page of the same panel: the rows fade
  out, Ask takes their place, and Back (or Esc) brings them back (`enter()`
  and `back()` in `menu.js`). Along the bottom a thin glass rail with a silver
  fill shows how far through you are; a tap on it goes to that part of the
  year.
- **Angle.** On the reel the panel keeps one quiet line for the lens,
  "Angle · Default +". Pressed, it opens in place into the angles as plain
  words: Default (the reel as it was cut), Orbit, Overhead, Low, Macro, Tilt,
  and Spatial last, after a slash. The lit angle pressed again goes back to
  Default, and so does Default. Inside Spatial the same line is the seat, with
  Leave Spatial last. An angle lasts one sitting: closing the reel puts the lens
  back, so it opens on Default the next time. Ask understands "default",
  "reset", "normal" and "how it was" (`ANGLE_NAMES` in `scene.js`, `menuModel`
  in `story.js`).
- **Going into Spatial and out of it** fades through black: the window goes
  dark, the stage changes over under it, and the picture comes back up on the
  same chapter. A second press while it changes is ignored. On the overview,
  Spatial is one of the glass buttons under the hero.
- **Flying, in Spatial.** In the flat preview, Fly (a glass pill at the foot of
  the screen, or "Fly the plane" among the seats) puts you in the plane: the
  figure from Story, dressed as the year's type, in the open cockpit of a paper
  biplane cut from the train's stock. Ten slash rings stand on a loop round the
  map and catch silver fire when flown through; the year's cards circle in six
  flights of four and can be shot down (or flown into: nothing passes through
  them). Steer with the pointer or the arrows, click or Space to fire, Shift for
  speed, Esc or Land to come down; on a phone, drag to steer and tap or hold the
  button to fire. Landing, or leaving Spatial, puts the map back, so every flight
  starts fresh. Not in a headset. It lives in `src/fly.js` (the button, small,
  loaded with the page), `src/flight.js` (the shot and the controls, fetched on
  the first take-off) and `flight.css`; the lines marked "flight" in `main.js`
  and `story.js` are all that call it.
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
- **The overview's chapters, parties and types are shelves**, the reel's last screen
  in a box on the page: each a card sealed in a clear case on an arc,
  its label giving the chapter, the figure and its grade (its rank, or with no
  rank its pictogram). The types' shelf has this business's own type in the
  middle, graded with its rank, and the other five either side with their
  marks. Under each shelf are the words for the case in the middle, a slash for
  each case (tap one to bring it round) and how to use it. Drag or swipe runs
  along it, a flick goes four cases at most, a tap on a side case brings it to
  the middle, and a tap on the middle one (or on its big words) brings it
  forward out of the arc and opens it: the chapter, or the reel told as that
  type. Arrow keys and Enter do the same. Both shelves are endless rounds that
  never stop turning: left alone they drift along, easing as each case passes
  the middle (`caseDrift` in `cases.js`, `SPIN` in `hubring.js`), slower under
  a cursor and starting again 2.4 s after a hand lets go. A short shelf is
  repeated round the arc so it can go round.
- **Type cards.** In the types' shelf each case holds that type's own card, an
  original design: a foil mosaic (a globe of tiles for the Globetrotter, a
  crescent and a lit skyline for Night Shift, and so on) set in dark metal, the
  tiles catching the light in shifting colour as the card turns (thin-film
  iridescence, `typecards.js`). A tap on a type holds its card: the case comes
  forward, leans with the cursor or finger, "Turn it over" shows the back
  (how far your year got toward that type's bar), "Watch as …" plays the reel
  as that type, and × or Escape puts it back. The reel's type chapter stands
  the same card on end and turns it over on its beat. A finger moving
  sideways turns a shelf, one moving up or down scrolls the page. Without a 3D
  stage they are the engraved metal cards and the list of types they were
  (`.flat-3d`). Code: `shelfData` and the shelf methods in `hub.js`, the
  stage's side in `hubring.js`, the cases in `cases.js` (`frame`, `back`,
  `loop`).
- **A month opens in place.** Picking a month in the overview does not go to
  another page that has to be come back from. Under the row of months the hero
  turns into that month (its figure, the change on the month before, day by
  day, its biggest day, its top merchants); under the year's bars it unfolds
  beneath them. Picking another month fills the same panel in again: the
  figure counts across, the thirty-one day strokes travel to their new
  heights, the words go and come. What leaves goes first, a piece at a time,
  and what arrives waits for it; the box's height travels. The same tap, the
  year, Close or Escape folds it away, and a change of mind half-way runs the
  change backwards from where it had got to (`pick` in `hub.js`).
  `slashed/dev/hub-step.js` holds the overview's clock so this can be looked
  at a moment at a time.
- **Story from the overview** is an arrival: the page falls away into the dark
  and the ride fades up with the lens craning down from high over the summit
  onto the opening shot (`ARRIVAL` in `rails.js`).
- **Liquid glass.** The controls (back, share, play, Exit, Ride again, the
  overview's actions, the share sheet's buttons) are glass: frosted and lit in
  every browser, and in Chromium the page behind bends at the rim through a
  displacement map made for each control's size. It all lives in `glass.css`
  and `src/glass.js`. The overview's dock is one capsule of it, a heavier
  frost that squashes a hair when the page is flung and springs back when it
  stops (`dockTick` in `hub.js`). Delete the line `import './glass.js';` in `src/main.js`
  and the controls are plain type again. (It is also its own commit, so
  `git revert` takes it out alone.)
- **Spatial preview on a phone** follows the phone: hold it up and turn, and the
  view turns with it (iPhone asks for permission on the tap that opens it).
  Dragging still works, and is all there is on a desk.
- **Everything on stage can be touched.** Hover or drag to play with it, tap it
  for its own reaction (see the table below). **A tap on the design never skips
  ahead**: the stage asks what is under the finger (`onDesign` in `scene.js`),
  and a tap on the design itself (the globe, the tower, a card) is the design's.
  The shot answers as it can, the globe turns a little under the finger, and the
  chapter waits. Only a tap on the empty room moves the reel on; the floor, the
  shaft of light, dust, glow and the agents' code wall count as room. In Spatial
  not even that: a hand on the room is someone looking about, so nothing is
  skipped there (the pointer's ray is carried into the set's own scale, so what
  is touched is what is under the finger). A card that is being touched is asked for by where
  it rests, not where it has moved to (`overStream`, `overSheets` in
  `shots.js`), so it stays held instead of flickering as it turns or slides.
- **The last screen** is a shelf: one card per chapter, each sealed in a
  clear case with a printed label (chapter, figure, and its rank). Swipe along
  it; press the middle one, for any length of time, to open that chapter. The
  case comes forward toward the lens while its neighbours slide aside along the
  arc, and the picture dissolves into the chapter, which starts on its own clock
  (it is not held as if a hand were still on it, and a double click does not
  skip past it). Any jump through the year moves the slashes and the line there
  instead of snapping (`cases.js`, `story.js`).
- **The overview's hero** has the last chapter's wreath playing in its head:
  your card turning in its ring of the year's cards, a ripple running round it
  every two beats, then letting go and closing again with a ring of light
  (`src/hubring.js` plays `wreath.js` on the live stage, set into the page).
  On a phone it stands above the hero's words, on a wide screen beside them;
  its box has a feathered edge, so the light round it has none. It is still
  while it is scrolled out of sight or a month is open, holds its first frame
  for anyone who has asked for less motion, and lends the stage to the share
  sheet and takes it back. Any other view gets the stage back from black.
  Without a 3D stage the hero is words over the dunes, as before. Remove
  `hubring.js`, its lines in `main.js` (`HubRing`, `hubRing`, `ring:` on the
  Hub) and the `.ring-art` box in `hub.js` and `hub.css` to go back to that.
- **One stage, three boxes.** The wreath and the two shelves are all the same
  live stage: its canvas is set into whichever box is most in sight and drawn
  at that box's size. The box it leaves keeps a picture of the frame it left
  on (copied in the same moment it was drawn), and coming back the stage picks
  up exactly there, the wreath at the same moment of its round and a shelf on
  the same case, so a box never goes blank or jumps. A shelf seen for the
  first time arrives instead, its arc turning into place out of the dark, and
  keeps the stage for 2.8 s while it does. A cursor over a shelf, a finger on
  it or keyboard focus wakes it at once. Moving the stage between the two
  shelves costs about 2 ms (they are the same size); between the hero and a
  shelf about 10 ms on a laptop, once, as the box changes size.
- **Sound** is on. It starts with the first tap, swipe or key (a browser will
  not play a note before that) and there is no switch on screen. The M key
  mutes it and brings it back, and that choice is remembered. See "Sound"
  below.

## The chapters

Copy and rules live in `src/chapters.js`; the shot behind each is in `src/shots.js`.

| # | Chapter | On stage | Touch it, and the words change |
| - | --- | --- | --- |
| 1 | Volume | A ribbon of cards crossing the light | Each card is a month: touch one and the figure becomes that month's volume |
| 2 | Biggest day | A calendar of 365 bars; the figure lands on the tallest | Touch any day: the figure moves onto it and reads that day. Drag to slide the view along the year, so every day comes within reach on a phone; rest a finger, then slide, to read days as it passes |
| 3 | Cards | Every card issued dropped onto one twisting tower | Run a hand up it: the figure is that card's number and the month it was issued. Drag winds it, tap sends a twist |
| 4 | Top vendors | Twelve cards, one per month; months the vendor was not paid stand back | **Pick a card:** the figure, line and ranked list become that month. Pick it again for the year |
| 5 | Spend mix | One bar made of a cascade of cards, a run per category | Touch a run: its label becomes the headline, with its share and amount |
| 6 | Peak hour | A 24-hour dial made of cards: 24 thin lines that each turn out to be a card seen edge-on. A wave runs round, every card rolls once and lands open by as much as its hour was busy; the busiest steps out | Point at an hour: its card steps out and the middle of the dial counts round to it. Tap: one more roll runs round both ways from there |
| 7 | Countries | A globe; arcs to every country; the card flies the longest | Point at a landing: the figure becomes the miles. Drag to turn the globe |
| 8 | Agents | A wall of requests scrolling by | Press "API" or "MCP": the wall shows only those calls and the figure follows |
| 9 | Your type | One card, with the type cut into the metal where the wordmark normally is | Tap the card: it flips and says one more fact. Drag to turn it |
| 10 | Returned | The card turns out of the dark; a wreath of 44 of the year's cards closes round it from the top, both ways at once, while coins come home to it; the ends meet under the card as the count lands and a ring of light goes out (`finale.js`) | Tap the card: it flips, and the total splits into cashback, then yield |

While a hand is on something the chapter waits (up to 12 seconds; a picked
month holds for up to a minute), so nobody is moved on mid-look.

Three more chapters sit between Agents and the end:

| Chapter | On stage | Touch it |
| --- | --- | --- |
| Time signed in | The same dial, with a card for each of the 52 weeks | Point at a week: the figure counts to the hours spent in it |
| Your Wrapped twin | Two cards moving as mirror images, each standing on a stack of cards with its figure under it | One fact at a time: what you share (the stacks stand level, "18%" and "18%"), then where you part (the stacks part, "1,284" and "10"). Tap a card: both flip and the next fact comes up |
| A thank you | A letter, written out in a hand and signed | Each line is written as if by a pen, one after the other, then the signature in silver. Tap to finish it at once |

**The twin** is found, not written down (`twinOf()` in `data.js`). Every
business here that year is compared on how its money moved: the split of
spend across ads, software, travel and inventory, peak hour, late-night share,
cards, volume and countries. The twin is the business of the same type that
comes closest on everything except its one biggest difference (volume is never
the one let off), so it matches on nearly everything and parts on one thing,
which the chapter says out loud. It is shown only as a city, a vertical and a
headcount, with a match percentage; below 85% there is no twin and the chapter
drops out. The facts come from the comparison (`twinFacts()` in
`chapters.js`): the closest matches, the most striking first, the type, the
difference, and how long the twin has been here. In this demo the crowd is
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
| Against the field | A silver symbol vacuum-sealed in a crinkled clear pouch, turning. It starts as the account's vertical (a bag for e-commerce, a megaphone for marketing, brackets for software, a plane for travel) and turns into each thing they ranked highest for: a card, a bolt, a pin, a flame, a coin, a clock | Tap for the next one. The words follow: "Top 4%", then what it is for |

**How they rank.** `PROFILE[year].ranks` in `data.js` holds, per figure, the
account's percentile across everyone and inside its own vertical.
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

## Wrapped Party

From the last screen of the reel or the overview. Code: `src/party.js`, shot
`podium` in `src/shots.js`.

1. **A name.** The first time, it asks what you want to be called (18 letters
   at most). It is kept on the device (`slashed.me`); tap your name in the
   lobby to change it.
2. **The lobby.** One card per player in a row, and under the headline each
   player's name with their emblems.
3. **Five rounds.** Each asks a question (who moved the most, issued the most
   cards, sent money furthest, spent longest in the app, got the most back), with
   ten seconds to answer: a line under the question drains, and the seconds sit
   at its end. Pick a player by their name or by their card. **Locking in**: your
   card steps out of the row toward you (`picked()` on the shot), four brackets
   snap round it and follow it, and your disc in the strip at the top pops and
   rings. When the votes are in, the host says **"Unwrap it."**: a stroke across
   the row, by finger or mouse, draws the pack's blade through it (`blade.cut`);
   nobody has to, since after three seconds the host makes the cut. The others'
   slashes follow a beat apart, fainter (`blade.strike`), every card is knocked
   once round (`knock()`), the dunes take the wave, and only then do the
   numbers count and the winner light. Each round answers with a move of its
   own, and in all of them the highest card is the winner: the cards **rise**;
   a pile of cards is dealt under each and **stacks** it up; they lie back and
   **glide**; they **wind** round as they climb; they **flip** to show their
   backs.
4. **Awards.** Everyone leaves with a title, and you get a score for your
   guesses. Again, Share, Done.

**Reactions** go up the way they do on a live stream: one column over the last
button of the bar (above Next while Next shows), each on a narrow wave, gone
before the lowest word in its path (`lane()` in `party.js`, `react()` in
`partyfx.js`). The same one sent again and again builds a count at the foot of
the column ("🔥×5"). Someone else's pops out of the top right corner of their
disc in the strip, clear of the initials (`badge()`); in the lobby and the
Final, where there is no strip, theirs go up the same column with their name
under it. The stand-ins say hello in the lobby and send a few reactions while
you wait (`mingle()`).

**Emblems.** Small dark-metal plates with a silver mark, the same metal as the
overview's cards: the player's type (silver-edged), and two more from their year
(their rank, the hour they work, how far their money went, agents, the year
they joined). In the lobby they carry a label; under a card and in the awards
they are the mark alone. `badges()` in `party.js`, `.bdg` in `styles.css`.

**Every player's year is made up for now.** No account has real data in this
build, so `spoof(Y, seed)` in `party.js` gives each player plausible figures
around the demo account's, a type and three emblems, the same every time for
the same seed. That one function is what real data replaces: it should return
the five totals (`spend`, `cards`, `miles`, `hours`, `returned`), `type` and
`badges` for an account.

**A party is a live room.** Opening the party opens a room on your device
(`src/room.js`), and "Invite" copies its link (`/party/?room=<name>`). Whoever
opens the link sits down at your table from their own phone or computer, and
everyone sees the same round at once: the same question, each other's picks
locking in, the same cut, the same points. Six at a table at most. The devices
talk to each other directly (WebRTC data channels, through PeerJS); PeerJS's
free public server only introduces them, and relays the encrypted traffic when
two phones cannot reach each other directly. That is the whole backend until
the platform runs a room server of its own (`LIB` and the `Peer` options in
`room.js`).

- **The host runs the game.** The device that opened the room keeps the
  clock: it starts each round, closes the vote ("All in." or "Time.") and sends
  what everyone had locked in by then, so every device scores the same picks.
  Anyone at the table can press Start or Again; it reaches the host. Ties go to
  the same player everywhere (`most()` in `party.js`).
- **Bots are for testing.** An empty table gets made-up businesses
  (`friends()` in `data.js`). Anyone at the table can add one ("Add a bot") or
  take one away (the ✕ by "Bot"). The moment a real person sits down, the bots
  get up. Someone who opens the link mid-game waits and sits down for the next
  one.
- **A bot in a party follows you.** "Add a bot" in the menu (in the Party
  section, or under "On Wrapped now", which starts a party for it) brings one
  in where you are. It goes where you go, and is announced like a person.
  Tap its row for its page: Follow me or Stay here, send it to a place, have
  it take everyone to a place (it proposes the trip as a person would), have
  it say a line or react, or send it away. Anyone in the party can direct it;
  the host's page carries it out (`botDo()` and `botPage()` in
  `together.js`).
- **Leaving.** Both sides send a heartbeat every two seconds; a line silent for
  twelve is taken as gone, and a page that is closed says goodbye first. Mid-game
  a seat that empties stays empty until the game ends. A guest whose line drops
  without a goodbye knocks again three times before giving up. When the host
  leaves, each guest's table becomes a table of its own.
- **Opening an invite.** The link names who sent it (`by=`), so the page says
  "Joining Maya's party…" and keeps trying for two minutes if the host's page
  is still loading. Someone with no name yet sits down at once as Guest, and
  typing a name later only changes the name (their seat is the party's own
  seed). A guest the host took for gone between games (a quiet phone) knocks
  again as soon as it is back, and gets its seat back.
- **Arriving mid-game.** Whoever opens the link during a game is seen at once on
  every device: their card rises into the end of the row of players, marked
  "Next game", and sits down when the next game starts (the host's `bench`
  message; `drawStrip` in `party.js`).
- **One known limit:** a phone that locks or switches app stops its page, so a
  host's phone in a pocket stops the game for everyone (a computer in another
  tab carries on). The room keeps the same name on the same device
  (`slashed.room`), so a link sent yesterday finds the same host when they are
  back.

**Who else is on Wrapped is real.** The menu's "On Wrapped now" (shown only when someone else is here) lists everyone
who has the site open, with the place they are in, and two words beside each:
Join (you go into their party; if they have none, their page opens one) and
Bring (your party opens and their page joins it). Neither asks the other
person first: it is there so that a party of real people is one tap away while
parties are being tested. The party table's lobby shows the same people in a
row. It is PeerJS rooms that the pages join, twenty-five people to a room: one
visitor's page holds each, and whoever finds one full goes on to the next, so
with a hundred people on there are four or five rooms and each person sees the
others in theirs (`src/presence.js`; no server of the brand's own). A page
gives its name and the place it is in, nothing else. It is off while someone's own data is on screen. Delete the
`new Presence(...)` statement in `main.js` and it is gone. Nobody is made up
any more: the stand-ins that used to invite you are deleted, and `crowd.js`
only lends the bots their names and lines.

**Friends.** Anyone you have been in a party with is kept on your device as a friend (`slashed.met`, by their
device's seed, the newest first). The menu shows up to six of them as small cards, and the overview a row of up to
twelve: each card gives their name, their type (Globetrotter, Night Shift and so on) and where they are, "On now ·
Story", "In a party", or when you were last together. Each page answers a quiet question from a friend's page
("where are you?") on its own line, `slashed-me-<seed>`, so a friend is found without a server or a crowd room of
the brand's own. A tap on a card takes you to them: into their party, or, if they have none, their page opens one and
you join it (`src/met.js`). Delete the `new Met(...)` statement in `main.js` and it is gone.

**Games are kept.** A finished game is saved on the device (`slashed.parties`,
the newest twelve): who played, their figures, what you picked each round. The
overview shows them under "Parties" as a third shelf, like the chapters: each
game a card in a clear case, its label printed with the day, how many
you called, and where you placed among how many players (PLACED 4th, where a
chapter has TOP 4%). It turns by itself like the others; a tap on the middle
case brings it forward and opens that game, and Done there comes back to the
shelf where it was (`partyShelf` and `keepPlace` in `hub.js`, the label in
`cases.js`). Without a 3D stage they are the engraved cards, four at first and
"All 11" for the rest. A card opens that game on its Final (`open(Y, { watch, final })`
in `party.js`): the ranking, the points, the chat that was kept. "Watch" there
plays the whole game back on the same stage; Next skips ahead.

**Where the row stands.** With words under it (the name, the lobby, the
awards) the row of cards stands higher in the frame; in a round it comes down
to the middle. It is one camera move (`park()` on the shot), so nothing cuts.
With five or six players the cards are smaller, the lobby is one line per
player, and the awards drop their second line; when one name under the cards
needs two lines, every name gets two, so the marks under them stay in a row.

The list under the row never runs under the cards. `fit()` in `party.js`
measures what the screen has to show and tells the shot where it begins
(`parkFor()` in `shots.js`); the row goes up to clear it, as far as the bar
along the top. If that is not enough, in this order: the Final's ranked cards
climb less; the screen is set tighter (`#party.tight`); on a short wide
window the names go in two columns (`#party.cols`); and only then does the
list scroll inside itself, fading at the edge. Checked with three and six
players from 320×568 to 1920×1080: only at 320×568 does a list scroll.

**What a card wears.** Each player's card can wear a hat, a spray-paint
design and a sticker (six, five and five; the list is `src/wearlist.js`). The
menu's "Your card" block picks them (`src/wearmenu.js`, `wear.css`): three
tiles, one strip of choices, and the pick is on your card at once. A choice is
`{ h, p, s }`, kept on the device (`slashed.wear`) and sent to the party like
the slash colour; until someone picks, their card wears a look dealt from
their seed, and a stand-in's from its id. Paint and hat trim take the wearer's
slash colour. `src/wear.js` draws it all on the row (one rig per player,
following their card through every move) and gives a newcomer their arrival: a
beam in their colour, then paint, sticker and hat in turn. A row with hats is
taller, and `parkFor()` allows for it. The files are in `assets/wear/` (hats as
GLB, paint and stickers as a picture and its relief) and `tools/wear/` remakes
them with Blender and Python; change one after it has been served and bump
`WEAR_V`. To try looks without a party: `?debug=1&view=party`, then
`dev/wear-check.js` (its header says how).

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

**Its size** (`hillsize.js`) can grow from the base, never below it: a test
setting, off for every visitor. `rails.js` builds the base exactly as before;
with a size set, the track between stops, the turns, the height and the summit
scale together (`whole`), the height leads (`taller`) or the footprint does
(`wider`), from 1× to 2×, and every size passes `rails.audit(S)`. A leg's ride
time grows with the square root of its length, driving keeps that pace, and the
ride opens on the same stretch of track. The size comes from the year's spend,
rank, cards issued or a blend. It is set only on a device given the private key
(`?lab=<key>` once, `?lab=off` to give it up; only the key's SHA-256 is in
`main.js`), which also loads the test panel (`hilllab.js`). In a party every
mountain is the base.

**The air** (`air()` in `rails.js`) is light only, added to the picture and
faded out close to the lens: three drifting sheets of mist round the foot and
two thinner bands part of the way up, streaks of cloud beyond the summit, a
dusk glow that always sits on the far side of the mountain from the lens, a
soft glow on each stop (brighter once the train has been there), and a string
of lamps along the line that come on as the train passes. From far off the key
light cools to silver, the fog pales with it, and the dark ground thins out
into the page's dunes.

**The camera is cut like film** (`direct()` in `rails.js`). It picks its shot
from where the train is, so a jump to any stop composes itself:

- a super-wide from the mountain's knees to open, rising and coming round as
  the train rolls in under the summit;
- a composed shot for each stop, with a slow push-in; the caption arrives on
  the cut;
- then the lens goes in (`close()` and the `CLOSE` table in `rails.js`). 4.2 s
  after a stop's shot comes on the camera leaves the composed shot and, over
  2.1 s, comes down to a little over the train's height a few units off, on a
  wider lens, looking across the train into the set from up the line, and
  drifts there until the train pulls out. The words leave first: they are sent
  off 0.8 s before the lens moves, so the set never rises under type that is
  still on screen. A tall screen shows half as much across, so each stop has a
  second framing for it (`tall`): the lens looks at the building the stop is
  about, and down the length of the long sets (the street, the runway);
- a different travelling shot for each leg, in turn: low beside the engine,
  over the train's shoulder down the fall of the mountain, a long lens from
  below with the terraces stacked above the train, straight down from above,
  low from under the girder, the super-wide going round with the train, a
  crane up from behind the last coach;
- a slow pull-back from the last stop to the super-wide to end on, the whole
  way down now lit.

**It can be taken hold of** (`journey.js`, and `gaze` in `rails.js`). Drag
anywhere and the camera goes round what it is looking at: up to 58° either way
at a stop, high enough to look down on it and low enough to look along the
track, a little on a travelling shot, wider on the two super-wides. Two fingers
or the wheel come nearer or step back. Once the lens has gone in at a stop the
hand gets more: 84° either way, from the ground to nearly overhead, and near
enough to read a signpost. The lens never goes into the cards: it gives ground
when it gets within reach of the stack under it, or of a standing card or the
train (`paper()`). While a hand is
on the picture, and for four seconds after at a stop (1.2 s on the line), the
train waits: on the line it draws to a halt and its sound with it, at a stop the
dwell stands still. Then the lens eases back to the shot and the ride goes on.
The caption steps aside while someone looks, and the first stop says "Tap what
glints · Drag to look around" once.

**Pressing on cannot skip a page.** A tap on the right goes on by one page and
never more, and after a stop's last page by one stop: while the train is
already on its way, more taps only hurry it (up to 2.2 times); at a stop the
first tap lands a figure that is still counting, and neither the page nor the
train moves until the words have had 0.9 s on screen. A tap on the set that
misses every marked piece is answered by the nearest one within a thumb's
reach or, with none near, marks what can be touched and holds the train
(`journey.js`, `rails.js`). A tap on the sky still turns the page.
Jumping is still there for anyone who means it: the slashes at the top, the
number keys and the list in the menu go straight to a stop.

**On a phone a tap on the picture never turns the page.** It is a hand on the
set: the nearest thing that glints (within about a thumb and a half) answers
and shows its fact, or, with nothing near, what can be touched is marked and
the train waits. It never sends the train on, so reaching for something cannot
skip a stop. The page is turned by the **page tab**: a tall capsule of the
menu's glass by the right edge, with a gold arrow over the word Flip and the
page count (`.jy-flip`, `flip()` in `journey.js`). Its arrow leans on every
few seconds so it reads as something that turns; a press turns one page (and only one), and after a
stop's last page it says "Next stop" and goes on. A flick up or down still
turns pages too. With a mouse, the right and left of the picture still turn
the page as before.

**The foot of a stop** (`foot()` in `journey.js`, `.jy-bar` in
`journey.css`). The buttons are the same liquid glass as the menu, with the
activity's words in gold. Aboard at a stop there is one, Get out. Out of the train there are two: the page's **activity** and **Get back
on** (back aboard and the ride carries on by itself; driving is in the menu,
under Explore, Drive). Nothing else stands at the foot: making a stop of your own
is in the menu (More, Make your own stop), and its surface opens at the foot with a
Done to put it away.

**Every page has an activity** (`ACTIVITY` in `journey.js`): the one thing on
it made to be played with, named on the button and marked on the set with a
larger gold light and its name. Pressed, the figure goes over to it and has a
proper go, three moves running into one another (its own signature, a jump at
it, a kick), the piece answering every hit and the last throwing the page's
notes into the air (`play()` and `chain()` in `walker.js`, `st.play` in
`rails.js`); the caption gives its fact.

| Stop | Page 1 | Page 2 | Page 3 |
| --- | --- | --- | --- |
| Departure | Drop the signal | Flip the departures | Run the belt |
| Volume | Raise the sun | Launch the balloon | Ride the cable car |
| Biggest day | Spin the wheel | Ring the bell | Light the stars |
| Main street | Knock at the shop | Shop a stall | Light the lamps |
| Airfield | Climb the tower | Spin the globe | Turn the radar |
| The works | Throw the cogs | Spin the reels | Run the robot arm |
| Peak hour | Wind the clock | Tip the dominoes | Light the office |
| Terminus | Stack the coins | Run the mint | Shake a tree |

(A page swapped for another by the year's figures takes the first piece on its
list that is on it.)

**Each stop performs.** A stop is not a still pop-up: while the train stands
at it, it plays a short act of its own, timed from the cut to its shot
(`act`, `on`, `climb` and the `after` of a hinge in `rails.js`; the clock is
`S.state.act[i]`, seconds since stop i's shot came on, and it runs back to
zero once the train is well away, so a stop plays again on a second visit):

| Stop | What it does |
| --- | --- |
| Stop | What it does | What flies |
| --- | --- | --- |
| Departure | The hall's five windows come on down its length, then the starting signal drops, lamp lit | The cards themselves leave: a stream of them up from behind the hall, over its roof and away down the line |
| Volume | The twelve towers light from the foot, a month at a time; the best month goes brightest and raises its pennant; the sun comes up behind | A ribbon of banknotes runs along the towers, riding each month's height |
| Biggest day | Footlights catch, the pinwheels stand up and are spun, and sparks go off behind the board: two rounds close together, then one every 2.3 s for as long as the train stands there | With every round a salvo of notes goes up from behind the board and turns over down in front of it |
| Main street | The shopfronts stand up one after another and light; the two blocks behind them rise and fill with windows | Three lines of notes arc from the train's coaches over the street lamps and in at the shop doors, the most to the shop that took the most |
| Airfield | A terminal ("Arrivals"), a control tower, a hangar and a windsock stand up; the terminal's windows catch down its length, the beacon turns over, the runway lights run | Three paper planes come home with banknotes streaming off them: two land on the printed runway, one after the other, flare, roll out and park in front of the terminal; the third comes down the runway low, goes round, and keeps coming round |
| The works | Windows come on, the cogs are thrown into gear together, the stacks stand up, and pulses start down the telegraph wire | Small paper darts leave from behind the roof, one every seventh of a second, on five headings |
| Peak hour | The houses stand up round the clock and light; the tower lights last | On the hour the notes go up round the tower like birds off a belfry and wheel about it |
| Terminus | The bank lights, seven stacks of coins stand up along its front, and the moon rises behind it | A long line of notes comes back in over the end of the line and in at the bank's door |

Nothing in an act moves a card through another: lights are planes behind a
cut-out, a late card is the same hinge standing up later, and the audit
measures every piece at the size it is drawn. With reduced motion everything
is simply standing and lit, the lens stays on the composed shot, and nothing
flies: the two planes are parked on the runway.

**What flies** (`flock`, `airway`, `course`, `flow` and `wake` in `rails.js`)
is loose paper, one instanced mesh per kind per stop: a banknote, a card, a
folded dart. Each stop places its pieces from its act's clock alone, so the
air is the same on every visit and can be stepped. A `course` is a smooth path
through keyed points in the stop's own terms (a key can bring it to rest, or
take only the sink out of it for a touchdown); `flow` sends pieces down a
course one behind another and can loop so a stream never runs dry; `wake` is
what a plane sheds: notes let go behind its tail, carried on a little, then
left to turn over and sink. Every course is registered as an `airway` with the
room it needs, and `rails.audit(S)` flies each one against the ground, the
train and every standing card of its stop (`auditAir`). Pieces grow from
nothing and shrink to nothing; when the train leaves, what is in the air goes
on flying behind it and is grown small before it is put away.

**Each stop is a book** (`book()` in `rails.js`; the further pages are built
in `src/spreads.js`). A stop has up to three pages. The first is the stop's own
set; the others are bound behind it on leaves hinged along a spine that runs
beside the line (`SPINE`). A leaf goes over away from the viewer in 1.25 s: the
standing cards fold flat first, the leaf turns, and the next page's cards,
which were lying on its underside, stand up. Each page has its own caption (the
kicker shows "2/3"), its own act and its own things in the air.

| Stop | Page 2 | Page 3 |
| --- | --- | --- |
| Departure | Busiest month: the ticket hall, a ticket for every month under the departures board | Every day: the card works, a press and a belt of cards |
| Volume | On last year: two towers, steps and a balloon (first year: After June) | By wire: a cableway across the front of the bank, and a vault (no wires: Best quarter) |
| Biggest day | Against a normal day: the fairground, a high striker, a tent and the big wheel | Of its month: the month's calendar with the day ringed, and the week around it |
| Main street | Where it went: the market, a stall for each kind of spend (no kinds on file: The top five) | The regular: one shopfront, and a lamp for each month it was paid |
| Airfield | Abroad: a finger-post for each of the three places most went, and a globe | Top destination: its name on the arrivals board, a radar dish, that city's skyline |
| The works | Through the API: the exchange, a switchboard, two desks of reels and a mast | Ran itself: two arms picking and placing, pallets, racks and a crane (no such figure: Every week) |
| Peak hour | Longest streak: a run of dominoes, the tally, a sundial and an hourglass (no streak: Hardest quarter) | Busiest week: an office lit late, two towers and the moon |
| Terminus | Cashback: the mint, coins down a rail from its press | Treasury yield: an orchard and a glasshouse (no yield: On every dollar) |

A page whose figure the year does not have is replaced by another, or left
out, by the same rules as stops (`stopsFor()` in `journey.js`). `spreads.js`
can be taken out again: delete its import in `rails.js` and every stop has one
page. Its pieces keep the rule every card keeps (a strip of its own, nothing
across the spine), and `rails.audit(S)` checks every page as built.

**Things on a page can be touched.** Once a page's words have been up 2.4 s,
whatever on it has something to say glints (a small light on each, `K.touch`
in `rails.js`). Tap one and it does something of its own (a ticket tips
and springs back, a tower lights, the wheel turns, an awning shakes, lights
go up off a mast) and the
caption gives its fact for 4.6 s in the same three lines: a kicker, a figure
that counts, a line. There are about 110 of them across the eight stops
(`facts` on each page in `stopsFor()`). The lens comes back out to the
composed shot while a fact is read, so the words always have their room, and
the page holds at least 3.6 s longer after one.

**Getting out of the train** (`getOut()` / `swap()` in `journey.js`, the figure
in `walker.js`, its cast in `cast.js`). At a stop the Get out button at the
foot (or the menu) sends a paper figure down from the cab and the lens follows
it; Get back on walks it back and it gets in, and the ride goes on (Drive the
train, Drive under Explore in the menu, puts it at the controls; key G gets out and back in).
Out there:

- a tap on the ground walks there (twice runs); on a computer W A S D or the
  arrows walk, Shift runs, the space bar jumps and E goes to whatever is
  nearest. It never walks through a card, it stands on whichever paper floor
  is under it and casts a soft shadow;
- a tap on a cut-out sends it over to have a go: a push, a jump or a kick, and
  every other go its own signature move. The piece answers and shows its fact;
- left alone it is never still: its weight shifts, it blinks, and after a
  moment it does something of its own while the lens comes in close and to the
  side to watch;
- the page can still be turned, and drag still looks round;
- it is not kept to the page: the whole mountain is its to run about
  (`terrain.js`, `st.ground`, from what `rails.js` built). It walks off an
  edge and drops, and a ledge it walks into (a stack, the line's deck, the
  train's roof) it goes up in one leap if it is no taller than `LEAP_MAX`;
  the space bar or a tap on it sized to the ledge in front. A tap anywhere it
  can see sends it there, up and down as it must. Off the page the lens
  follows from behind and rises over whatever would come between them
  (`roamFrame` in `rails.js`). Get back on runs it back if it is near, and
  puts it back in the cab at once if it is far off;
- a big drop (more than about two figures' height under it, falling) opens
  the wing it flies in on as a parachute (`CHUTE` in `walker.js`): it comes
  out of a bundle on its back and fills, it sinks slowly (faster from high
  up) and drifts on ahead, steered like walking, flares near the ground and
  lands soft, and the wing falls on ahead of it and folds away. A drop too
  short for it lands hard: deep, arms out, a hand to the ground, and running
  it rolls out of it once over (`HARD`, `TUMBLE`). Every landing shakes the
  cards standing near it;
- run onto another stop's page and it is that stop's (`rehome`): its cards
  stand up for it (`st.roamAt` in `rails.js`), are solid and answer a touch,
  its game is laid out and the lens follows it there. It is not put back
  aboard while its own stop waits;
- each stop has a game (`court.js`: hoops, soccer, mini golf or bowling). Two
  or more of a party out at one is a match: it starts on its own from nil
  ("Match on", and which side you are on), and the score hangs over the game
  in 3D (`makeSigns`): Gold against Silver over the hoop's board or both
  goals, the best three over the pins or the cup. It pops as a point lands,
  and fades when you are left alone for a few seconds;
- at the hoop everyone has their own basketball, ringed in their colour and
  waiting on a rack under the board (`own`, `rack`): you pick up and shoot
  yours, a basket counts for whoever shot it, and nobody can take it. A ball
  goes when its player leaves (`unown`). Soccer keeps one ball for both sides;
- the first time someone steps off the train they are walked through it with
  no words (`tour.js`, once per phone): a fingertip taps their basketball and
  shoots it, flicks the page forward and back (alone, not on a shared ride),
  opens the menu and runs along the vehicles under Explore, then rings "Get
  back on". Any touch or key ends it at once;
- everyone in the party sees all of it (`beat` and `others` in `court.js`):
  where each of the others is, at whichever stop they have roamed to and as
  high or low as they are; while they do more than walk (a jump, a fall, a
  parachute, a landing, a roll, a game's move) how they are posed, ten times
  a second; their parachute opening, flaring and folding; their landings
  shaking the cards and scattering the balls; the cards they brush past and
  the cards they touch answering; and the cards standing up for them at a
  stop they have walked to (`st.roamOthers`, `st.crowd`);
- steel balls lie about each stop and wherever it roams (`marbles.js`): they
  roll off what they lie on, drop and bounce, glance off stacks and cards,
  knock into each other, are pushed and kicked by its feet (harder from
  anything it rides) and scattered by its landings, and the train shoves
  aside or carries off any in its way;
- a minute with no hand on anything (and it standing still) and it is brought
  back aboard, so the ride never waits on a tap. An invite to a party is held
  until it is back in.

**Who gets out** depends on the year's type (`CAST` in `cast.js`; `?type=` to
preview another). Each has its own walk, gear, idle habits and signature:

| Type | Wears and carries | Left alone | Signature |
|---|---|---|---|
| Globetrotter | Sun helmet, a pack that swings, a folding map | Reads the map; shades its eyes on tiptoe | Stamps the cut-out like a passport |
| Ad Machine | Sandwich boards, a cap, a megaphone | Shouts rings of paper; thumbs at its own board | A blast through the megaphone |
| SaaS Collector | Headphones, a hood, app tiles orbiting its head | Sorts the tiles into a grid; juggles them | Deploys a tile into the cut-out |
| Night Shift | A long nightcap, striped coat, a steaming mug | Yawns and sips; dozes off in Zs | Sleepwalks into the cut-out |
| Rocket | Helmet and goggles, a jetpack | Bounces and hovers on a puff of flame; stretches | Lunges on the jet |
| Operator | Hard hat with a lamp, vest, a cog on its back, clipboard and wrench | Ticks the list and taps its hat; checks its watch | Three taps of the wrench |

**Driving.** Drive (under Explore in the menu): the figure is at the controls: hold
↑ (W, or the space bar; on a phone, hold anywhere) to open the regulator, let
go and the train draws up. Ten seconds at a stop with no hand on it and the
ride takes itself back over.

With reduced motion getting out and back in are cuts.

**A short phone** has little room between the words and the set. On a tall
screen the set first sinks towards the foot of the frame (`st.drop`), and where
that is not enough the lens backs off, by up to 42% (`st.fit` in `rails.js`):
on a 320 × 568 screen the big wheel is drawn about 7% smaller, and on
375 × 812 nothing changes. The hint is one line on every phone.

Cuts fall on the beats (the train drawing in, the train pulling out); inside a
shot every move is eased. A jump of more than a stop and a half plays as one
wide following shot. With reduced motion the legs are the wide shot only.

The train moves on by itself (seven seconds a leg; at a stop 8.6 s on the
first page and 7.6 s on each page after it, long enough to read the figure and
then be inside the set for a few seconds; about four and a half minutes for
eight stops of three pages), and is never dragged: the line runs itself, page
to page and stop to stop. Tap the right side to go on and the left to go back,
flick sideways to turn a page, or tap a slash at the top to ride straight to
that stop. Keys: → D or space turn the page on and ← A turn it back (past a
stop's last page, or its first, the train moves); W ↑ go straight on to the
next stop and S ↓ back to the last; 1–9 straight to that stop; G out of the
train and back in; Esc out. Each page has one caption: a label, a figure that
counts up, one line. With reduced motion nothing moves on by itself.

Code: `src/journey.js` (the ride and its words), `src/rails.js` (the set, the
mountain and the camera; shot `rails`), `src/spreads.js` (pages two and
three), `journey.css`.

## Links

| URL | Opens |
| --- | --- |
| `/` | The pack, then the reel |
| `/?view=reel` | Straight into the reel |
| `/?at=issued` | The reel, at one chapter (`volume` `spike` `issued` `vendors` `mix` `clock` `map` `agents` `hours` `standing` `field` `twin` `thanks` `returned`) |
| `/?type=rocket` | Preview another type (`globetrotter` `admachine` `saas` `nightshift` `rocket` `operator`) |
| `/?view=hub` | The overview |
| `/?view=party` | Wrapped Party |
| `/party/?room=…` | A party invite: shows "Let's play" where it is pasted, then sits you down at that live table (an old `?join=` link opens the party) |
| `/t/rocket/` | A shared type: shows that type's picture, then opens the reel at it |
| `/c/returned/` | A shared chapter: shows that chapter's picture, then opens the reel there |
| `/?view=story` | Story: the year by train |
| `/classic/` | Retired: opens the current version |
| `/?view=space` | Spatial look-around preview |
| `/?year=2025` | A different year (2024–2026) |
| `/?fx=0` | Cinematic pass off |
| `/?sfx=0` | The synthesiser only, without the made sounds |
| `/dev/sounds.html` | Every sound, to play and to read. Only on your own machine (`python3 serve.py`): the page is kept in `tools/sounds/` and is not on the site |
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
- **One accent.** Ink on black; silver only for the thing that matters.
- **The room is silver dunes at night.** Behind everything, long satin swells
  roll in from a hazy horizon (`dunes.js`): white at the crests, pewter on the
  lit faces, graphite in the shade, with a little film grain over the whole page.
  They answer the hand: the swell under the pointer lifts and catches light,
  and the slash sends two fronts running out from the cut. Each view
  sets the horizon, the light's side and how much of it shows; a darker view
  lights less of the dunes instead of dimming them, because dimmed metal goes
  to mud. No screen covers them: the overview lays only a light veil over
  them, and the floor a reel chapter stands on gives out just past its pool of
  light (`light()` in `scene.js` sizes it to the cone), the way Story's ground
  thins into them. Nothing on the page is orange, blue or gold: glow, light shafts, the
  paper set in Story and the overlays under type are all in the one silver
  family. The gold it replaced is one word away: the accent is still the
  variable `--gold` in `styles.css` (it holds silver now), Story's papers keep
  the names they were cut under, and `new Dunes(canvas, { tone: 'gold' })`
  brings the old room back.
- **Highlights are one dial.** `HIGHLIGHTS` at the top of `scene.js` scales the
  glow, the streaks and how far a lit surface may climb toward white, for every
  shot at once. It sits at 0.7: hot enough to glint, never blown out.
- **Nothing pops.** Three curves do all the moving: `--ease` arrives and
  settles with a long tail, `--ease-io` travels between two places, `--spring`
  lands with one small overshoot. Words leave before the next ones arrive, a
  group arrives a few hundredths of a second apart, and a figure that changes
  counts or cross-fades. Cuts dip through black on eased curves.
- **One chapter gives way to the next** in three moves, each begun before the
  last has ended (`leave` and `HAND` in `story.js`, the dip in `scene.js`). The
  words on screen let go a piece at a time, top to bottom, each lifting 10 px
  and going soft over 0.58 s on `--ease-io`, 45 ms apart: no block exit and no
  run-up. The picture stays up while they go, then follows them down (0.55 s,
  eased at both ends, and from whatever brightness it had if it was still
  coming up). The next chapter's sentence waits 0.46 s for the old words, and
  comes in on the same curve it will leave on. Words that change inside a
  chapter take the same exit, shorter (0.28 s). Whatever a chapter was doing is
  held where it was while it leaves, so nothing jumps to its last frame, and
  pressing on quickly cannot hold the cut up or leave two chapters showing.

### Fonts

the brand's site sets headlines in **Ivy Presto** (a licensed face) and everything
else in **Inter**; the dashboard adds **IBM Plex Mono**. Ivy Presto can't be
shipped here, so **Instrument Serif** stands in. `--display` in `styles.css`
(and `FONT.display` in `util.js`) lists Ivy Presto first: add its kit `<link>`
to `index.html` and it takes over everywhere, including the pack and the poster.

## The card

Every card on stage is the brand's real one: a bead-blasted silver CR80 metal card
with the debossed wordmark, chip, flowing lines and VISA Business on the
front, and the stripe, number, EXP, CVV, contactless mark, hologram and
cardholder name (MASON WARNER) on the back.

Nothing on it is drawn by hand. `tools/bake_card.py` opens the Blender asset
and bakes each face into three maps in `slashed/assets/card/`. To re-bake after
the model changes (a different name, a new design):

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec "$HOME/Desktop/the platform/Blender_Files/Card/card_asset_v10_maps_d_packed.blend" --python tools/bake_card.py -- slashed/assets/card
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

### The mint: any words, engraved

The overview's party cards (and its chapter cards where there is no 3D stage
for the shelves) and the share pictures are struck
by `src/mint.js`, so their words are cut into the metal the way the wordmark and
"VISA" are on the real card instead of lying on top of it. It writes a card's
words as a stencil, turns that into the same three maps the real card has
(colour, normal, and occlusion/roughness/metalness, with the values measured
from `assets/card/`), and renders it under the stage's room and lamp in a
small renderer of its own. The wordmark is a bare cut, as on the card; the big
figure and the pictogram are cut and filled with dark ink, the way a card's
number is, because a bare cut at this size reads only as a hairline round each
letter; the small print is inked and a little sunk, as on the card's back. `strike(spec, w, h,
light)` returns a canvas; about 18 ms a card. In the overview the lamp follows
the pointer over a card, and a card that opens is struck again at full size
as it travels. Without WebGL the cards fall back to their CSS faces.

**Every card has a mark of its own.** Where a bank card carries its
contactless waves, a chapter's card has that chapter's pictogram cut into it
(bars for volume, a pin for countries, an hourglass for time signed in), and
the type card has the mark of the type. The marks live in `src/marks.js` as
path data on a 12-unit square; the same six type marks are the plates beside a
player's name in the party, and the pictures a shared link shows carry the
mark of what was shared. Pass one as `spec.mark`; a card with none keeps the
waves.

## Sharing

The year is shared as the reel's last picture: your card, with your type cut
into it, in its wreath of the year's cards, as a 9:16 image, a 1:1 image and a
ten-second loop with the score. Under the ring: the type, the rank (only inside
the top quarter), cards issued, top category and cashback. Merchant names and
wire amounts never reach it (`posterFacts()` in `chapters.js`).

### The year: your card in its wreath

- **How it is made** (`src/ringloop.js`): the stage is lent to the sheet, as
  for a chapter, and plays `wreath` (`src/wreath.js`), the finale made into a
  round. The card breathes in its wreath; every two beats a ripple runs down
  both halves like a hand along a harp, and twice the card turns over and back,
  while the wreath turns slowly as one. At 6.1 s it lets go: it opens a little
  and the two halves run back up to the top. On the hit (7.5 s) the card is
  knocked once round, the halves race out both ways, meet under the card at
  8.75 s and send out a ring of light. By ten seconds it is the first frame
  again. Every frame is a pure function of where it is in the round
  (`wreathAt`), so the film asks for any frame and the still is the first one.
- **The frame**: the wordmark at the top, the ring in the room between it and
  the words, the type block and the footer at the bottom, inside the part of
  the frame the apps leave uncovered (`LOOP` in `loop.js`). Nothing is laid over
  the ring. The same wreath stands at the head of the overview.
- **Closing the sheet** gives the stage back to the view that lent it: the reel
  plays its chapter again, Story's ride picks up where it was, the overview's
  wreath comes back up.
- **Without a 3D stage** the year is the poster (`renderPoster()` in
  `share.js`), stills only. Remove `ringloop.js` and its lines in `share.js`
  (`ring`, `rg`) and `main.js` (`ring:`) and the year is the poster and its
  card over dunes (`loop.js`) again.

### A chapter of its own

Every chapter of the reel has a share control at the top right, beside the
slashes. It opens the same sheet on that chapter alone: its picture, its
figure, its line, signed "Wrapped ’26", as a 9:16 image, a 1:1 image, and a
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

### Sharing from the overview: what is in front of you

The overview's share buttons (top right, and in the dock) share whatever is
on screen (`sharePiece` in `hub.js`, `shareFrom` in `main.js`). Over the hero
or the months it is the year, as before. With a shelf taking up most of the
screen it is the case in its middle (or the card in the hand):

- **Chapters:** that chapter's own piece, the same one the reel shares. The
  type chapter shares the type's piece.
- **Parties:** that game's poster (who called what, everyone's title).
- **Types:** that type's piece (`typePiece` in `hub.js`). Its collector card
  stands on end and turns, then the lens goes in on its mosaic (the reel's
  type shot). It carries the type's name and its line about this year. Your
  own type gets its rank; any other gets how far your year got toward its bar.
  It comes as a 9:16, a 1:1 and the ten-second loop. The card stands taller
  than a chapter's subject, so the piece brings its own picture boxes
  (`frames`).

While the sheet has the stage, the overview's box keeps the frame it was left
on and the live canvas is hidden behind the sheet. Closing gives the stage
back, and the shelf carries on from where it was.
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

### A stop of Story

At a stop the menu offers "Share this stop": the same sheet (9:16, 1:1, the
ten-second loop) for the page that is open. The picture is the stop itself,
posed for the frame (`posed()` in `rails.js`: fitted to the tallest card
standing on that page), with the page's kicker, figure and line. The loop does
not rebuild the ride each time round: the stop's act starts again in place
(`again` on the piece, `chapterloop.js`). A page that names a vendor or a wire
amount (`priv` in `stopsFor()`: Main street, The regular, By wire) is never
shared: the stop's first page that names neither goes instead. The link goes
to the matching chapter's page (`LINKS` in `journey.js`). Closing the sheet
puts the ride back where it was, on the same page.

Sharing one stop sends a picture or a film of it. Riding the same train
together, live, would need the party's rooms (`room.js`) to carry the ride as
well.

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

The year's share and a chapter's each have a third format, a ten-second video
that ends on the frame it starts on: 1080×1920, 30 frames a second, with a score. The year's is the
wreath (above). `src/loop.js` is the earlier one, the poster's card over dunes,
kept for when the wreath is taken out; its `LOOP` still sets the size, the rate,
the safe area and the hit that every loop keeps to.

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

**Every kind of shared link has a picture of its own.** What a pasted link
shows is read from that page's tags by a crawler that runs no script and
ignores the query, so each kind of link has a small page of its own: `party/`
(an invite: "Let's play"), `t/<type>/` (six) and `c/<chapter>/` (thirteen).
Each is a few tags and one line of script that sends a person straight on to
the app with the query kept. `inviteLink()` in `party.js` and `shareLink()`
in `share.js` hand those addresses out; a chapter with no page goes out as
the site itself.

- The pictures: `assets/og-party.jpg`, `og-type-<id>.jpg`, `og-ch-<id>.jpg`,
  each with the engraved card (the mint, below) as its subject. Nobody's name
  or figures are on any of them: one file serves everyone.
- Every picture has a short film beside it under the same name (`.mp4`,
  1200×630, H.264, no sound) that opens on the still and closes on itself:
  the lamp crosses the card and comes back. The invite's is six seconds
  (1.3 MB); a type's or a chapter's is five (about 0.4 MB each). The site's
  own link has one too, `assets/og.mp4` (six seconds, 1.3 MB): the real card
  turns toward the lens, catches the light and turns back. 9.6 MB for all
  twenty-one. Messages plays an `og:video` that points straight at an MP4;
  Slack, X, WhatsApp and LinkedIn show the still.
- To redraw them: open the app with `?debug=1`, run a receiver that writes
  what is POSTed to `127.0.0.1:4174` into a folder, then in the console
  `(await import('/dev/og.js')).ogAll()` (stills and films; pass
  `{ films: false }` for the stills alone), and copy the files into `assets/`.
  To rewrite the pages (a new domain, a new chapter): `python3 dev/pages.py`
  from `slashed/`. The names come from `TYPES` in `data.js` and `CHAPTERS` in
  `dev/og.js`; add a chapter there and to `PAGES` in `share.js`.
- Not done: a picture with the sender's own numbers. That needs an image
  drawn per link on a server; these are static files.
- A shot from the camera (below) does carry its own picture: `/s/<id>`.

### The camera

The camera icon beside the slash (menu open, in the reel, Story and Party)
opens `src/camera.js`: the world without words, a free lens over it. Drag to
orbit, pinch or scroll to move in, two fingers or a right-drag to slide,
double-tap to come home. Photo keeps the frame (1080×1920 upright, 1920×1080
on a wide screen); Video records five seconds of the move and makes a ten-
second loop that goes out and comes back, its last frames dissolved into its
first, with the score (`film.js`). The result: Share (the phone's own sheet:
Instagram, X, Messages) or Save.

Along the foot, shots that frame themselves in one tap: Free, Top down, Hero,
Orbit, Push in, Crane, Dutch, Vertigo and Macro. Each sets a lens and, for a
video, a move. Under them the lens, each a dial on a tape: focal length
(14–200 mm), aperture (f/1.2–16: how thin the focus is), ISO (100–6400:
brightness and grain) and a look (Natural, Gold, Noir, Frost, Bleach, Ember).
A tap on the world focuses there; AF puts it back on the subject. The kept
picture is drawn as the whole screen and cut to the frame, so it is exactly
what was framed.

Every photo and loop also goes into the album on the overview (`src/album.js`,
`album.css`), kept in IndexedDB. In a party, each one is sent to everyone in
it (a 720-wide photo, or a small silent 288×512 copy of a loop made from the
same frames), in pieces over the reel's channel, and theirs arrive the same
way, with their names.

Each shot gets its own link: its preview (1200×630 JPEG) is POSTed to
`/api/snap` (`api/snap.py`), kept in the Vercel project's Blob store under
`snaps/`, and `/s/<id>` is a page whose link preview is that picture. It
needs `BLOB_READ_WRITE_TOKEN`, which Vercel sets once a Blob store is
connected to the project (Storage > Blob); until then the shot goes out with
the site's own link. `serve.py` keeps them in `exports/snaps/` instead.

The share sheet opens on the Loop wherever there is one (silent until a tap
on the picture), and on the stills for someone who asked for less motion.

## Sound

On, with no switch on screen (`src/sound.js`). A browser plays nothing until
the page has been touched, so it wakes on the first press, lift of a finger or
key, which is usually the stroke that cuts the pack. M mutes it and brings it
back; the choice is kept in `localStorage` (`slashed.sound`).

**One palette, in D.** What the story says is cut from a recording of a real
thing; what a hand does is made on the spot (below). Nothing is generated from
a prompt.

| Material | What was recorded | Where it is heard |
| --- | --- | --- |
| Felt | an upright piano played as quietly as it goes; a soft beater on a bass drum, a muted frame drum | the piano's notes, `hit`, `reveal` |
| Wood | one small woodblock, a marimba, a slit drum | `tick`, `tock`, `count`, `tap`, `close`; `wrong`; the rails |
| Metal | a vibraphone, struck with soft mallets and bowed; one glockenspiel note | the chimes (`named`, `invite`, `right`, `win`), `ping`; the pad, `rise`; the blade's glint |
| Air | shaped noise; a real playing card; a real page | `whoosh`, `blade`, `open`, `wind`; `riffle`; `page` |

The notes are only D and A, so any cue sits over any chord. The recordings are
all CC0: 25 from the Versilian Community Sample Library and 2 from Freesound.
`slashed/assets/sfx/SOURCES.md` lists each file with what it was cut from, its
address and its author.

**The music** is a low D that never stops and one slow chord over it, held on
bowed vibraphone bars, which changes with the chapter. A chapter that opens on
a line of its own gets a question first (a chord with no third) and its answer
when the figure arrives. The piano plays one note as a chapter arrives and one
when a number lands; the type is the one chapter in D major, with the third
arriving on the piano. All of it is four piano notes and two held bars
(`assets/music/`), played faster or slower for the other notes. The share
loop's score plays on the same files.

| Where | Sounds |
| --- | --- |
| The opening | `tick` and `tock` while the pack waits, `blade` and `hit` on the cut, `named` when the card turns |
| The reel | `whoosh` between chapters, `count` for each step a number climbs (played higher as it goes), `riffle` (cards issued), `ping` (the globe), `rise` then `reveal` (the type) |
| The controls | `tap` on any button, `open` and `close` for the menu, `invite` when someone joins you or brings you into a party |
| The party | `right`, `wrong`, `win` |
| Story | `train` (a loop) while it rolls, `page` when a page goes over |
| The room | `wind` (a loop) under everything except the overview |

Seven sounds of the set before are gone, each for a reason written under `cut`
in `assets/sfx/index.json`: `tear`, `land`, `coins`, `bloom`, `round`,
`whistle` and `brake`. A chapter says itself with its chord and one piano
note.

`src/sfx.js` fetches and decodes the files before anyone has touched the page.
They arrive finished (in key, starting on their attack, all at one loudness),
so it only steps over any silence a decoder leaves in front, closes the loops
on themselves, and plays the piano's other notes from the nearest of its four.
The short wooden ones are `.wav` (an exact attack, and smaller than AAC at
that length); the rest are `.m4a`. The whole set is about 570 kB. With no
files (`/?sfx=0`, or none could be fetched) the synthesiser in `score.js`
plays the visit instead. `/?mute=1` is a visit with no sound at all, for a
browser driven by a script.

**Touch.** Every control answers a hand, and no view has to say so. One
listener (`src/hands.js`) hears any press on a button, link, tab, switch or
slider and plays the sound of what that control is, read from its role, state,
class and label: a tap, a pick, back, go, send, on and off, a detent for each
step of a slider, a soft "no" for one that is disabled. A view that knows
better is heard instead: it plays its own sound while the press is handled
(`fx(kind)` from `src/sound.js`), or the control carries `data-sfx` (a kind,
or `none`). Things that are not controls call `fx` too: footsteps, a jump and
its landing, a ball off the floor, a ring flown through, a shutter, a message
sent and one received.

The sounds themselves are the touch instrument (`src/touch.js`): 35 kinds, in
the same key and the same room as everything else, synthesised live from a
struck bar, a noise grain, a thump and a breath of air. No files, so no
licence, and no two alike: pitch and mallet vary a little every time, a thing
done fast gets quieter, and a run of rings or points climbs the scale. Weight
follows meaning (tick, tap, pick, go), direction follows sense (open, forward,
on, sent and joined rise; close, back, off, received and left fall), a fifth
is a plain answer, an octave a finish, a fourth "kept", and the one tritone
"no". Flying has air past the ears that rises with speed and dies away by
itself when nothing says it is flying. All of it goes through the one sound
switch.

Checked without a browser: `node tools/sounds/measure.mjs` reads every kind's
level next to the recordings (a tap was set as loud as the woodblock it
replaced), `node tools/sounds/check.mjs` runs the rules above and the
listener, and `node tools/sounds/imports.mjs` checks every module's imports.
As with the rest, nobody has listened to it yet.

**Hearing them.** `/dev/sounds.html` plays every sound the way the app does,
old against new. It is a private tool: the page and the set before this one
(ElevenLabs text-to-sound) are kept in `tools/sounds/`, outside the folder
the site is made from, and only `serve.py` on your own machine answers for
them. Nothing new goes on the public site without being approved first.

**Making them.**

```bash
python3 tools/sfx.py fetch          # download the recordings (CC0, about 60 MB, into exports/sfx-src/, not committed)
python3 tools/sfx.py build          # make every sound, write index.json and SOURCES.md, print the measurements
python3 tools/sfx.py build tap hit  # only these
python3 tools/sfx_lab.py measure    # size, length, peak, loudness, top and bottom of every file
python3 tools/sfx_lab.py loops      # whether each loop comes round without a click
```

No dependencies: Python's standard library and macOS's `afconvert`. Every
one-shot is brought to one loudness (its loudest 50 ms, A-weighted), so the
levels in `sound.js` are plain gains.

The overview is silent (nothing is playing there). The share sheet quiets it
while open, since the loop has a score of its own: opening the Loop tab starts
that score with the picture, and a tap on the picture stops it and brings it
back. Someone who has asked their device for less motion gets the first frame
and a Play control instead. Everything stops when the tab is hidden.

Levels are set by measurement: `dev/sound-check.js` plays a scripted visit
through an offline context and reports each part, the set before against this
one. The new mix was matched to the old above 150 Hz (what a phone plays), with
peaks a few decibels lower. **Nobody has listened to any of it yet**: every
choice was made from measurements, which say nothing clips, nothing is silent,
the loops close and every sound has energy a phone can play, not that it
sounds good.

The views do not know about sound. They report what happens (`onChapter`,
`onStep`, `onLand` on the reel; `onStop` on Story; `onRound` and `onVerdict` on
Party) and `main.js` passes it on.

## Layout

```
serve.py            local server (no caching); also answers /api/ask and /api/sfx with the functions in slashed/api/
tools/
  bake_card.py      Blender script: bakes the card asset into texture maps
  sfx.py            makes every sound from the recordings it downloads (fetch, build, list)
  sfx_lab.py        the tools it is made with, and the measurements (measure, loops)
  perf_trace.py     every mode traced in headless Chrome on this machine's GPU (see Performance)
slashed/
  index.html
  api/ask.py        the chat's server side (a Vercel Python function; serve.py runs it locally)
  api/sfx.py        text-to-sound through the deployed site (nothing shipped uses it now)
  vercel.json       gives that function a minute to answer
  requirements.txt  what that function needs (the anthropic SDK)
  styles.css        tokens, the pack screen, the reel, the chapter cards
  menu.css          the slash in the corner, its panel, the rail along the bottom
  ask.css           Ask about your year
  dive.css          the deep dive
  glass.css         liquid glass on the controls
  hub.css           the overview page and the share sheet
  party.css         Wrapped Party: the live show (strip, clock, chat, who is here)
  party/            where a party invite lands (written by dev/pages.py)
  t/<type>/         where a shared type lands (same)
  c/<chapter>/      where a shared chapter lands (same)
  journey.css       Story: the caption, the progress slashes, the way out
  assets/card/      baked card maps: color.png, normal.png, orm.png
  assets/sfx/       the sounds, index.json saying which are there, SOURCES.md saying what each was cut from
  assets/music/     the notes the music is played on: four of a piano, two bowed bars
  assets/og.jpg     the picture a pasted link shows
  assets/og-*.jpg   the same for a party invite, each type and each chapter; og-*.mp4 are their films
  assets/icon.svg   the tab icon (apple-touch-icon.png is the same, for home screens)
  dev/audit.js      sweep for text that runs off screen or is cut off
  dev/loop-check.js   look at any frame of the share loop, and at its loop point
  dev/share-check.js  every chapter's share picture side by side, and frames of its loop
  dev/score-check.js  measure the loop's score
  dev/sound-check.js  measure the app's own sound
  ../tools/sounds/  every sound, to play old against new and to read (sounds.html, old/): local only, not on the site
                    and the checks that need no browser (measure.mjs, check.mjs, imports.mjs, webaudio.mjs)
  dev/reel-step.js  step the reel by hand and measure one chapter giving way to the next
  dev/ride-step.js  step Story by hand, go to any moment of any stop, and measure what is under its words
  dev/hub-step.js   hold the overview's clock and put a month opening in place at any moment
  dev/og.js         draws assets/og.jpg and the per-link pictures, and films the invite
  dev/pages.py      writes party/, t/ and c/ (the pages shared links land on)
  src/
    main.js         app shell: views, frame loop, WebXR session
    data.js         seeded demo data, in the shape of the spec's "data to pull"
    chapters.js     what each chapter says, and whether it appears
    story.js        the reel: layouts, gestures, the index
    party.js        Wrapped Party: names, emblems, rounds, awards, invite links, saved games
    partyfx.js      the party's air: votes, reactions, the host's words, confetti
    crowd.js        the names and lines the bots go by
    presence.js     who else is on Wrapped now: everyone with the site open, to join or bring
    met.js          friends: anyone you were in a party with, where they are now, one tap to join them
    dragscroll.js   rows that slide sideways drag with a mouse
    mint.js         strikes any words into the card's metal (overview cards, share pictures)
    marks.js        one pictogram per type and per chapter: cut into the cards, set beside names in the party
    scene.js        the stage: light, haze, floor, cards, camera, cuts, input
    shots.js        one shot per chapter
    pack.js         the opening: the pack and the slash
    blade.js        the blade cursor, its trail, the hint and the cut's line of light
    plastic.js      clear film and hard plastic, crinkle map, slab, sparks
    sealed.js       the vacuum-sealed pouch and its symbols
    cases.js        cards in clear cases on an arc: the reel's last screen, the overview's shelves
    typecards.js    the six type cards: foil mosaics on dark metal, front and back
    journey.js      Story: where the train is, and what each stop says
    rails.js        Story: the viaduct, the train and the pop-up stops
    menu.js         the one control: the slash in the corner and its panel
    ask.js          Ask about your year: the panel, and the year written out for it
    dive.js         the deep dive: every figure behind the chapter on screen
    glass.js        liquid glass, applied to the controls by selector (and the overview's dock)
    globe.js        the globe
    types.js        the type chapter: the type engraved on the card
    kit.js          the card geometry and small 3D helpers
    post.js         cinematic pass: depth of field, bloom, streaks, grain, tilt-shift
    dunes.js        the room behind everything: silver dunes rolling in from the horizon
    hub.js          the overview page
    share.js        the share poster and sheet
    chapterloop.js  one chapter as a share: its still and its ten-second loop, from the live stage
    loop.js         the share loop: ten seconds of the poster, any frame on demand
    finale.js       the last chapter: the card, its wreath of the year's cards, the coins
    wreath.js       the finale as a ten-second round that loops (the year's share, the overview)
    ringloop.js     the year as a share: the card in its wreath, still and loop, from the live stage
    hubring.js      the overview's stage: the wreath in the hero and the two shelves, one live canvas moved between them
    score.js        the loop's score, and the instruments the app's sound plays
    film.js         the loop as an MP4, encoded in the browser
    sound.js        the app's own sound: the music, and when each sound plays
    sfx.js          loads the sound files and plays them
    touch.js        the touch instrument: 35 sounds for what a hand does, made on the spot
    hands.js        hears every control on the page and plays what it is
    spatial.js      360° sky + floating captions for spatial mode
    fly.js          the Fly button in Spatial, and handing the stage to the plane and back
    flight.js       flying in Spatial: the plane, the slash rings and their silver fire, the cards to shoot down
    util.js         formatting, easing, fonts, icons
    over.js         whether the menu, a sheet, Ask or the deep dive is up: as classes on the body, and for the frame
    boxes.js        where an element is and how big, kept between frames until something moves it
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

## Asking the overview

The dock's name ("Highlight Reel 2026") is also where you ask. Tap it and its
letters evaporate into a box, "Ask your 2026 anything", with a few things to
ask above it; play becomes send and share becomes close. An answer is not a
chat message: the overview reshapes itself round it, in place.

- **The hero says it.** What was asked stands where "Highlight Reel" did, the
  figure that answers it is set large, a sentence is written in under it, and
  its play becomes "Watch" the chapter the answer is about.
- **The month chart becomes what was asked.** "Track cards issued by month",
  "spend abroad, month by month", "Japan over the year", "biggest day of each
  month": the bars turn into that, one by one, and "against 2025" stands last
  year faintly behind each bar. An answer that isn't by month (vendors,
  weekdays, countries) puts its own picture there instead.
- **The parts move.** Chapters, parties, the months, your type and the actions
  reorder so what the answer is about comes first. "Hide the parties", "put my
  type first", "just the numbers" and "start over" arrange them as asked.
- The page eases so the answer and its picture sit together above the dock
  (on a low window the chart gives up a little height to fit), and the
  suggestions over the box lead on from the answer.
- Close (the × or Escape): the letters condense back and the page goes back to
  its own order.

How it is built:

- `slashed/src/lens.js` and `slashed/lens.css`: the box, a record of what has
  been asked, and the page drawn from that record. Each ask is numbered, so a
  newer one drops whatever is still arriving for an older one.
- `slashed/src/track.js`: the twelve monthly figures for everything that can
  be followed, read from the year's own data (nothing is estimated), and the
  same twelve for the year before when there is one.
- Asks go to `/api/ask` with `"surface": "overview"`, which gives the model two
  more tools, `track` and `layout` (see `slashed/api/ask.py`). "Track …" and
  layout words are understood on the page first, so they never wait on the
  server. Without a key (locally, or before one is set) the page answers from
  the year itself (`asklocal.js`), so the box always works. A quiz, or a line to
  send to someone, opens the Ask panel, which has the means for those.
- The deployed site needs a redeploy before the model can use `track` and
  `layout`. Until then the live endpoint ignores `surface` and answers as the
  Ask panel does, which the overview also understands.

To take it out, delete the `Lens` line in `slashed/src/main.js`, its import
and `lens.leave()` in `show()`. The dock's name then plays the reel again, and
the `data-part` wrappers in `hub.js` are just the page in its own order. With
`?debug=1` the lens is `window.lens`, for checks in the console.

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

Story's picture moves under its words, so it is measured off the drawn frame
instead (`slashed/dev/ride-step.js`). Open `/?debug=1&view=story` and run:

```js
const k = await import('/dev/ride-step.js'); k.install();
__sweep();     // every stop, from its shot coming on until its words leave
```

For each page of each stop it gives the largest share of the picture behind
each line of type that was ever bright. A few thousandths is dust in the air; a
card or a flying note behind the type shows as several hundredths or more. The
lit side of the mountain behind the first stop can read 0.02 to 0.06 on a phone
at the default threshold: `__under(120)` tells paper (200 and up) from that.
`__stop(4, 7.5)` goes to a stop and a moment of its act, `__page(1, 3)` turns
its book, `__ride(2)` runs on from there, `__facts()` touches everything that
glints on every page and measures the same way, `__out()`, `__walk(x, y)` and
`__turn(az, el)` get out, walk and look round, `__audit()` is `rails.audit`,
and `__thaw()` gives the page its own clock back (the share sheet steps the
stage itself, so thaw before opening it). On a big window sweep a few stops at
a time: `__sweep(5.4, 0.3, 0, 4)`.

The reel has the same rule and its own check (`slashed/dev/fit-check.js`): no
type over the subject at any window shape. A framing that names a `band` (the
heights of the set that matter) is held to the room the words leave
(`banded()` in `scene.js`): used as written where it already stands clear,
slid clear where it reaches into the words, and backed off where the room is
too short. Open `/?debug=1&view=reel` and run:

```js
const { fit } = await import('/dev/fit-check.js'); const r = await fit(); r.hits
```

## Phone and desktop

The pack, the reel and the party are one centred column at any size; Story
fills the window. Every shot frames itself from a box (`S.shoot`): the camera
backs off until the box fits, whichever of width or height runs out first, so
a shot needs no second layout. Three shots do adjust for a wide screen, where
height is what limits: the globe's box is tall enough to keep the whole globe
in frame, the type chapter's close-up holds the card higher so its chip clears
the headline, and the agents wall stands beside the figure instead of behind
it. The overview is the one page with a second layout: from 1000 px wide the
hero runs across the page with the wreath beside its words, chapter cards go
four to a row, and the types and a month's merchants sit in two columns.

## Performance

Phones (coarse pointers) get a lighter path from the start: fewer cards, a
smaller shadow map, fewer depth-of-field samples and no lens fringing. A
laptop the browser says has 4 GB of memory or less (a Chromebook, an old
notebook) takes the same path. On top
of that the stage gives up sharpness if a device can't hold 40 frames a
second for a couple of seconds: a quarter of a pixel at a time, down to one,
and takes it back after a while with room to spare. It never turns shadows off
mid-show (that rebuilds every program on the spot); only a device that still
cannot keep up at one pixel loses the cinematic pass. Frames that build
something (a cut, a shot's first moments) are not counted.
The pass is skipped where float render targets aren't available, and inside a
headset. Every edge is multisampled four times (twice on a device short of
memory), and the focus blend reads the nearest depth around each pixel so a
sharp card's outline does not step against a soft background.

**The loader.** Eight slashes over the dunes, drawn by `index.html` itself so
they are up at the first paint. They fill as the visit's files land and its
scenes are made, and only then lift away (`warm` in `scene.js`, called from
`main.js`): the card's maps are loaded and sent to the GPU, and every shot the
visit can show is set up once in the dark, its programs compiled (side by side
where the browser can) for the buffer they will really be drawn into, its
pictures uploaded, and one frame of it drawn with everything in it shown, so
nothing has anything left to make when it first comes on. Story's world, the
biggest of them, is kept as made for its first opening (`rails.js`, `kept`).
The overview's two shelves are set up then too, so their labels are printed
before anyone scrolls to them (`cases.js` keeps three label sheets: the reel's
last screen and the two shelves; one needed again is reprinted into the
oldest, never thrown away). The sounds (fetched all at once) and the
overview's mint get up to 2.5 s more,
not for ever. On a laptop it takes about two to three seconds.

Two rules keep it that way. A material that will be made again (the globe's
routes, Story's paper) is dropped rather than disposed when its set is taken
down, so its program stays compiled (`disposeTree(obj, true)` in `kit.js`).
And anything see-through and two-sided that only adds light, or is flat, is
drawn in one pass (`forceSinglePass`): three.js otherwise draws it twice a
frame and re-resolves its program between the two.

**The page round the stage.** Measured on a real GPU with the CPU held back four
and six times (Chrome's mobile emulation), most of a slow phone's frame outside
Story is not the picture but the page: so the page is asked as little as
possible while a frame is made.

- *The loop draws by the clock* (`pacer` in `main.js`). On a 120 Hz screen it
  lets every other frame go; a phone falling behind used to read as a slower
  screen, stop letting frames go and draw flat out (78 a second in Story at 6×).
- *No `:has()` on the body.* `body:has(.sheet-backdrop)` makes the browser look
  at every element again whenever anything is added or taken away anywhere, and
  something is on most frames: it was the largest single cost on a slow phone,
  more than the drawing. `over.js` watches for the menu, a sheet, Ask and the
  deep dive and says so in classes (`body.ov`, `body.ov-menu`, …): style
  against those. Written twice (`body.ov.ov`) a class weighs what the `:has()`
  it replaced weighed, so nothing else in the cascade moves. The frame asks
  the same module whether something stands over the stage (`over()`), where it
  used to search the page for it sixty times a second.
- *Figures that count are written a digit at a time* (`setDigits` in
  `util.js`), not as new markup: new markup every frame is new elements every
  frame (and the glass, `glass.js`, does not look the page over again for a
  change that is only digits).
- *Nothing is measured twice.* `measure(el)` in `boxes.js` gives an element's
  place and size, and keeps the answer until something that could change it
  happens: a resize, a scroll, a font arriving, a class or an element changing
  anywhere, a style written to it or to anything it sits in, a transition or
  an animation running on it. Use it instead of `getBoundingClientRect()`,
  `offsetWidth` and `clientWidth` in anything a frame calls (a read like that
  makes the browser lay the page out in the middle of the frame), and write a
  class, `hidden` or a `className` only when it changes: a write of the same
  value still counts as a change, and throws the memory away. Open any view
  with `?boxes=check` and every kept answer is compared with the page's own:
  `(await import('/dev/boxes-check.js')).check()` should say `ok`, with most of
  the asking saved.
- *A view that has faded out rests* (`.view.rest`, a moment after `show` in
  `main.js`): the streak round the reel's edge and the ride's glints stop where
  they are until their view is back. A CSS animation that cannot be seen still
  has its style worked out at every frame of the screen.

Shadows of what is drawn as instances have depth materials of their own
(`scene.js`, at the top), and what is drawn as instances has its own copy of the
paper's white edge (`edgeI` in `rails.js`): a material shared between plain and
instanced meshes has its program worked out again each time the renderer goes
from one kind to the other, fourteen times a frame on the ride.

The ratio the stage settles on is kept for the next visit
(`slashed.ratio.v1`, two weeks), so a phone that cannot hold the full ratio
starts where it ended up; and far short of the frame rate it steps down by as
much as the shortfall says, not a quarter at a time.

**Measuring.** `tools/perf_trace.py` plays every mode (the reel, Story, Spatial,
the gondola, the vehicles, the party, the court, the camera) in headless Chrome
on this machine's GPU, as a phone, with the processor slowed four and six
times, and writes what a frame cost: frame times, the page's own work per
frame, long tasks, draw calls, memory over three minutes, the GPU's time per
frame, and the processor time the page and the GPU process used. `--root`
serves another checkout (to measure `main` beside a branch) and `--compare`
sets two runs side by side:

```
python3 tools/perf_trace.py --soak 180 --label after
python3 tools/perf_trace.py --compare exports/perf/before exports/perf/after
```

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

## Your own data

Anyone can play their own year: **Use your own data** in the overview's year
menu (or the reel's slash menu) takes a CSV from any bank or card, an .xlsx, or
a Wrapped summary, shows how it read each column, says which chapters it can
make and which drop out, and plays the same reel from it. The file is read in
the browser and sent nowhere; Party, Story and Ask are off while it is on
screen; it is kept on the device only if they turn that on, and **Forget my
data** clears it. `src/own.js` reads files and makes the year,
`src/ownsheet.js` is the sheet, and `assets/own-rules.json` holds the merchant
and country rules the page and the MCP server share. Try it with
`docs/sample-transactions.csv`.

The full account, with the security model, the "Wrapped summary v1" format and
what drops out with a thin file, is in `docs/own-data.md`.

### Through an agent

`mcp/slashed_mcp.py` is an MCP server (Python 3 standard library, nothing to
install) that loads a file you name, lets an agent look at it and tidy it, and
hands the result to the site. It runs locally over stdio and makes no network
calls.

Claude Code:

```bash
claude mcp add slashed -- python3 /abs/path/to/repo/slashed/mcp/slashed_mcp.py
```

Claude Desktop, in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "slashed": {
      "command": "python3",
      "args": ["/abs/path/to/repo/slashed/mcp/slashed_mcp.py"]
    }
  }
}
```

Add `"env": { "SLASHED_DATA_DIR": "/path/to/statements" }` to confine it to
one folder. Its tools: `load_transactions`, `describe`, `set_mapping`, `query`,
`edit`, `summary`, `save_summary` (a file only you can read, to open with Use
your own data), `open_reel` (a one-time link served from 127.0.0.1 for 60
seconds), `reel_link` (a link with the data inside it: not for sharing) and
`forget`.
