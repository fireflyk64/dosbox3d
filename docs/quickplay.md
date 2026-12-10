# The one-game pages: /raptor, /tv, /vega

The user, 2026-12-05:

> For https://fireflyk64.github.io/raptor and https://fireflyk64.github.io/tv users are saying it's too hard to navigate
> this very complex interface. I want those to use roughly the same code as the dosbox url but be tuned to the specific
> games: the only game you can drag in is raptor (or TV) respectively...the box is small and it's mostly demo. Maybe we
> can do something similar for /vega as well. In these games there's just a play button which tries to find a game to
> join and if none is available hosts one. as soon as there are 2 players or more the game auto launches. ideally in
> this version of the game for at least raptor and tv we can sidestep the menu screens and go right into flight for the
> first level with the callsign set to whatever was typed in the webpage instead of making the player go through
> things. The player should be ok to fly early. This should hopefully get people especially on mobile to be able to
> play without navigating confusing menus. These sub pages should have prominent links to "More DOS games here" so
> people can click over...but we need to streamline visitation to flight

and: "the overall dosbox/ game page must stay the same".

## 1. What a visitor sees

* The game's name, a **More DOS games here** button (to /dosbox/), a call sign box (the given callsign as its
  placeholder, the last one typed remembered: the same as /dosbox/'s Callsign), **Play**, a line saying what is
  happening, the pilots in the room, a row of two links under it (more games, /dosbox/; how it works, the game's
  making-of post, /makingtv/ or /makingraptor/: the user, 2026-12-07, "small/med links for people to click while
  waiting or to learn more"), a few lines of keys, a small box for the full game's files (Raptor, TV), the
  shareware's credit (Apogee named, as its VENDOR.DOC asks) and its archive.
* Play:
  1. the game: the copy this browser holds (the full game if it was dropped here or on /dosbox/), else the free one,
     fetched (the site's shareware zip; RetroVega built in);
  2. an open room of this game from the public lobby (the same WC-LOBBY as /dosbox/, so the pilots of both pages
     find each other); else a room of its own, the game's most seats, offered in the lobby as Host offers one;
  3. the game starts by itself 2 s after a second pilot's page has said who it is (its build this one's): the lowest
     seat present starts it (an open room's maker may have gone); every other pilot's starts as soon as one in the
     room flies (a late one joins the flight: Raptor's wave caught up with, docs/raptor.md section 11).
* **Start now**, while alone in its room: the host flies at once; the room stays offered, and whoever comes joins
  (Raptor: at the next wave; Terminal Velocity: the level as it stands).
* **Start alone**, after 30 s in a room with others whose game has not started (2026-12-06, the user: "if the player
  has waited for a while ... an option to start alone should make itself present"): the room's lowest seat starts the
  game, and one whose page froze or closed as the pilot came in (its seat held 120 s), or a /dosbox/ host who never
  presses Fly, left the newcomer waiting with nothing to press.  The same button as Start now; any seat may fly in these
  open rooms, and the others' pages join whoever flies.  `scripts/web-quick.sh` with STUCK=1 (GAME=tv or rap) stops the
  first page in the debugger as the second comes in: nothing offered for 30 s, then Start alone, which flies.
* Two pilots who pressed Play at the same moment and found nothing are each alone in a room: every 15 s a host alone
  asks the lobby and moves into an open room of this game with fewer seats free, or as many and a lower code (the other
  host, asking the same, stays).
* In flight: the picture as large as the window allows, Full screen, the room and its pilots, the keys.  On a phone
  the touch controls are the game's own (Raptor: Fire Ctrl, Special Alt, Next special Space, Mega bomb the right
  Shift, the pad its arrow keys; the Wing Commander buttons it has no use for not shown).
* Raptor's page has the room's rule for a pilot shot down ("Shot down: only that pilot is out", the default, or "the
  wave ends for everybody"; /dosbox/'s room panel has the same menu): docs/raptor.md section 11.
* A room started here is /dosbox/'s lobby's too (one lobby, WC-LOBBY): its lowest seat tells a pilot coming into the
  lobby of it (its code a link in the chat), and Join open game there finds it; /dosbox/'s page then says who is
  flying and to press Fly (a /dosbox/ pilot flies the game's own menus, then joins the wave: Raptor's caught up with,
  Terminal Velocity's level as it stands).
* A dropped file of another game is refused: "This page plays Raptor only: the other games are on the page More DOS
  games here links".

## 2. How it is made

* `scripts/make-quick-pages.py web/index.html OUT BASE` writes `OUT/<raptor|tv|vega>/index.html`: /dosbox/'s page
  itself with a `<base>` (BASE: `../dosbox/` on the site, so every script, the wasm, the demos and the room links'
  page are /dosbox/'s), `data-quick="<game>"` on its body, the panel `#quick` and its style; the rest of the page is
  in the document as before, not shown (`body.quick`).  Its policy allows the `<base>` (base-uri 'self').
* `scripts/build-web.sh` makes them into `web/dist/quick/` (base `../../`: served beside the build, the page tests')
  and `web/dist/site/` (the site's: copied to the Pages repo's top, beside /dosbox/).
* `web/wc.js`: `QUICK` is the body's `data-quick`, "" on /dosbox/, where none of it does anything.  It makes
  `askedGame` the page's game, refuses other games' files (`useFiles`), lets `joinOpenGame` keep to one game (`only`),
  and its section "the one-game page" drives Play, the start, Start now and the merge from the page's own functions
  (joinOpenGame, hostRoom, fly, start).  `fly(fromGesture)` is the Fly button's handler, made a function.
* `web/build.js`: a page's site is its base's folder, so a one-game page is /dosbox/'s (rooms compare the pages' sites:
  a /raptor pilot and a /dosbox pilot fly together).
* The registry's `quickStart` (Raptor, Terminal Velocity): the launch gets `WCQUICK=1` and `WCCALLSIGN` (the typed call
  sign, else the given one).  Raptor: docs/raptor.md section 10; Terminal Velocity:
  docs/terminalvelocity.md section 8.
* The registry's `quickArgs` (RetroVega: `/fly 0`): the game's own command line for it, on every pilot's game, when no
  mission was picked: straight into the first mission's flight, the rooms skipped (as scripts/rvnet-duo.sh flies two).
* The touch controls (retrovega/web/touch.js): `remap(id)` now covers the held buttons (Fire, Boost, Speed -, Speed +)
  as well as the taps, and `{ hidden: true }` hides one; web/wc.js's `RAP_TOUCH` is Raptor's, and its pad holds the
  arrow keys past 30% (`touchArrows`).  This is /dosbox/'s Raptor on a phone too (it fired with Space, Raptor's next
  special, and the pad moved a pointer the wave does not read).
* `?quickhost=1`: Play hosts without looking for a room (the tests' two lone hosts).

## 3. Tests

* `scripts/web-quick.sh [seconds]` (two pages, a local lobby: "QUICK PAGE OK"; 2026-12-05: Raptor from Play to the
  wave together in 11 s): the first hosts and waits, the second
  joins, both start by themselves, the call signs are the pilots', the first wave flown together, each draws the
  other's ship.  `RACE=1`: two lone hosts merge.  `PHONE=1`: the second is a phone (Pixel 7): Raptor's touch
  buttons, the pad flies the ship, Fire fires.  `GAME=tv|rv`: the other pages.
* `DROPIN=1`: three pages come and go (docs/raptor.md section 11).  `SHOTDOWN=one|all`: a pilot shot down.  `DOSBOX=1`: the
  one-game page flies, a /dosbox/ page is told of its room in the lobby's chat, clicks it, flies, and is in its wave.
* `scripts/web-quick-stress.sh` (the user, 2026-12-05: "a stress test for the nothing-for-2-minutes"): pilots come one
  after another and press Play (ARRIVALS, two at once every fifth), the oldest of more than LIVE pages leaves -- closed,
  crashed or frozen as a phone's background tab -- and each Play is timed to a room and to flying; one with no room,
  no game and no word after PLAY_LIMIT_S s is STUCK, dumped (its log, the others', a picture) to OUT/stuck-<n>.*.
  `LIVE_SITE=1`: the live /raptor/ against the public server, in a lobby of the test's own.  Ends "QUICK STRESS OK".
* /dosbox/ is the same page as before, with Raptor's "Shot down" menu in its room panel (Raptor rooms only).
