# Terminal Velocity split screen: where it stands, and how to finish it

Written 2026-12-09, at the end of two days of work (2026-12-08/09). The aim: someone coming back to this in a couple of
months can pick one of the approaches in section 6 and finish it without re-deriving anything. Everything named here is in
the repository (branch `retrovega`, commit `54a107ff` or later) unless it says otherwise.

**Status in one paragraph.** Split screen is live on the site but hidden: it shows only at
`https://fireflyk64.github.io/tv/?split`, on desktops (never on phones or tablets). It runs **two whole copies of the game
side by side, one per pilot**, in two frames of the /tv page, and every control the user asked for works and is tested.
But the user called it "an unmitigated catastrophe": about **5 fps, choppy and unpredictable**, because both copies share
the page's single main thread. The left pilot's ship also **"suddenly started flipping and spinning out of control"**;
this is not yet explained, though a likely cause is known (section 5.2). A first design (one game drawing both views) was
abandoned earlier as "very buggy". Three ways forward are written out in section 6. The recommended one is **A: load each
game's frame from a different site**, so the browser runs the two games in separate processes, on two CPU cores.

---

## 1. What the user asked for (the requirements)

The user's own words where they matter; the dates are 2026-12-08/09.

* Split-screen co-op for Terminal Velocity on the /tv page, a button beside the others ("a button next to play solo be
  play splitscreen").
* **Built into the game, side by side.** The game has no split screen of its own (checked: the shareware's and GOG's
  `GAME.EXE` have network play only, `COMMIT.EXE` with Dogfight / Team Dogfight / Base Defender on `multi%d.lvl`, one view
  a machine). The user picked side by side over one above the other, because the game draws only 240 rows and a top/bottom
  split leaves each pilot 120 ("terminal velocity has so few horizontal lines ... vertical split may be better").
* **It must be completely bug-free** ("it needs to be completely bug free--- can we come up with a design that isn't so
  bug prone as this one?").
* **Offline must work with static files only**: "one requirement is that it works on a completely isolated computer static
  file serving only...that means no webrtc or anything like that", "that way if pqrstuvw.xyz is down the splitscreen
  works". **Online** (others can join): "in non-offline mode they should talk through pqrstuvw.xyz as usual". Online is
  the default; offline is a choice in a drop-down arrow beside the button ("make it on by default but have ... a dropdown
  arrow play splitscreen/dropdown offline").
* The split machine was to be **one seat** of the room ("split machine is just one seat"). The current design (two games)
  takes two seats; the user has not ruled on that since.
* **Hidden until ready**: "hide the button unless you pass ?split into the browser bar--it's not ready yet". **Hidden on
  phones**: "ensure we hide this mode on mobile which could otherwise be very confusing".
* **Controls** (the layout the user gave, then the changes they asked for):
  * Left pilot: the game's own keys (arrows, Home/PgUp roll, Alt afterburner, 1-7 weapons, A/Z speed), plus "an
    additional key to afterburn to avoid hand blocking maybe y". Speed moved to = and - because A became the right pilot's.
  * Right pilot: the mouse by default, else W A S D, Q E roll, Tab afterburner, T G speed. "the drag to turn is very
    cumbersome...can we make a cursor like in wing commander and it flies to the cursor", "people probably want the mouse
    to always go towards the cursor without flipping control" (no inverted pitch: cursor up = nose up). Mouse: left fires,
    right afterburner, middle click next weapon, middle drag (or the wheel) speed.
  * Fire keys: Shift fired "a single shot...then a huge burst" (not reproducible headless, where Shift fired exactly like
    Space); "maybe cntrl to fire could work", "player 2 may be more comfortable with keypad and/or main enter to fire...then
    we can decide who uses spacebar based on a pref". Now: right pilot left Ctrl; left pilot Enter, keypad Enter, keypad 0,
    right Ctrl; Space for either, by a "Space fires: left pilot / right pilot" preference.
  * "send y and n to both and esc? and pause/unpause": Y, N, Esc and P go to both games (a "(Y/N)" question in the game
    reads the typed letter, so whichever game asks gets its answer; P is the game's pause key).
  * A second controller flies the right pilot.
* Smoothness: "are we able to get a glassy smooth 60fps in both" — the target.

## 2. History: two designs, both live at some point, both with a fatal flaw

### 2.1 Design 1: one game, its player swapped every frame (abandoned)

`src/cpu/wcnet_tv_split.cpp` (still in the tree, used only natively with `WCTVSPLIT=1`; the page no longer turns it on).
One emulated game flew both pilots. At each frame's top the state of the pilot whose frame ended was saved and the other's
loaded into the game's own memory (`kPilotState`: place and attitude at 0x7CA78, shield/spin/velocity 0x7CEC0-0x7CF0C, the
float attitude and keys' ramps 0x81C90.., mouse-button actions 0x81C28.., weapons 0xA7980.. and 0xAD8B4.., throttle 0x64C94
and 0x7CE3C, controls 0x64C88 / 0x64DD4.., view 0x64CD0, look 0x64CE8.., camera 0x64C7C, death timer 0x64D10). The game's
screen was set to 320x240 and the frame buffer's row pointers (0x81CE8) and start (0x7CF44) moved to the pilot's half; the
HUD's picture copy (0x2FA40) and font (0x14A90) were redrawn natively because they step rows by the screen width. The
pilot's own calls got two frames' time; enemies were updated in the frames of the nearer pilot. Deaths, tunnels, keys,
mouse, online (`TvState.second`, proto field 14) all worked in tests. Documented in `docs/terminalvelocity.md` section 10
(its last paragraph) and the commits from `d60e395a` to `76a0f3d2`.

**Why it was abandoned** (the user, after playing it): "sometimes I don't see stuff on the ground for player two. when I hold
a button it doesn't release well all the time especially the left player pitch...it seemed like sometimes a force was
applied to the wrong player. I couldn't see the other player's ship and it was very hard to see what was going on with the
distance set so low". The root cause is the design: every piece of per-player state the game keeps that was not found and
swapped is a bug, and there is no way to prove all of it was found. Its one strength: it costs about one game's CPU.

### 2.2 Design 2: two whole games side by side (live now, behind ?split)

Each pilot gets an ordinary copy of the game, full SVGA detail, its own keys, HUD, view distance and partner markers. The
two copies are joined by the existing co-op netcode (`docs/terminalvelocity.md` section 5). Nothing is shared or swapped
between them, so the bugs of design 1 cannot happen. Its flaw: **two copies need twice the CPU, and they share one thread**
(section 4).

## 3. How design 2 works today (the code map)

### 3.1 The pieces

| Piece | Where | What it does |
|---|---|---|
| Buttons | `scripts/make-quick-pages.py` (`"split": True` on the tv page; the `split` block; CSS `#splitView`, `body.splitpilot`, `#splitCursor`) | "Play split screen" with a ▾ arrow (menu: "Play split screen offline"), "Right pilot: mouse / W A S D or a 2nd controller", "Space fires: left / right". The quick pages are generated by `scripts/build-web.sh` into `web/dist/quick/<name>/` (tests) and `web/dist/site/<name>/` (Pages). |
| Hiding | `web/wc.js`, the `if (QUICK)` start-up block | Hidden unless `?split`, and always on a phone or tablet (`PHONE`). |
| The split view | `web/wc.js` `openSplitView(local)` | A full-window overlay `#splitView` with a bar and two iframes `#splitA` (left) and `#splitB` (right), each the /tv page itself with `?splitpilot=1|2&splitnet=online|local&p2=mouse|keys&callsign=…` (plus the test's `env.*`, `server`, `hall`). Offline adds `lobby=off`. The left frame has `pointer-events: none` (keyboard pilot); the right one takes the mouse when its pilot flies by it. |
| A pilot's frame | `web/wc.js` constants `SPLIT_PILOT`, `SPLIT_LOCAL`, `SPLIT_P2`, `SPLIT_CURSOR`, `SPLIT_TAG`; `splitPilotStart()` | Loads the game as Play does (the user's copy, else the free shareware), then: offline `joinRoom` into room `TV-SPLIT` through `localGame`; online pilot 1 `hostRoom()` and posts `{t:"split-room", code}` to the parent, which passes it to pilot 2 (`{t:"split-join"}` -> `splitJoin`). The quick page's own auto-start (`quickTick`: the lowest seat flies when the others' hellos are in) starts both. `quickMerge` is off in pilot frames. Its log lines are prefixed `[P1]`/`[P2]`. |
| Offline room | `web/wc.js` `localGame(code)` | Implements the room object the page and the game's network layer use (`code, selfId, maxPlayers, players[{id, occupied, connected}], onEvent, sendReliable, sendBestEffort, close, closedFlag`; events `player-joined`, `peer-state connected`, `message {from, kind, data}`, `player-left`) over a `MessageChannel` the parent hands the two frames once both said `split-ready`. Seat 0 = pilot 1. Each says `hi`; the other is then in the room. `src/wclobby_web.js` adopts it like any room (`Module.lobbyGame`). |
| Per-frame storage | `SPLIT_TAG` (`#1`/`#2`) | The two frames share their tab's `sessionStorage`; without a suffix the second game found the first's room token (`wclobby-<code>`) and took the same seat. Also the controller choice (`gamepad.js` `host.storageSuffix`). |
| Keyboard | `web/wc.js` `splitKey`, `SPLIT_RIGHT`, `SPLIT_LEFT`, `SPLIT_BOTH`, `splitKeyName`, `window.tvSplitKey` | The parent owns the keyboard wherever the focus is: its own capture-phase `keydown`/`keyup`, and each frame's capture handler calls `window.parent.tvSplitKey(code, down, repeat)` (same origin). Keys are routed by `KeyboardEvent.code` and sent with the frame's `DOSBox._wc_web_key(KEY[name], 1|0)`; repeats are ignored; a key comes up in the game(s) it went down in (reference counts per game and key); everything is let go when the page loses the focus (`blur` + `document.hasFocus()`, `visibilitychange`). `?splitkeylog=1` logs every send (the tests use it). |
| Right pilot's cursor | `web/wc.js` `splitCursor()` | Overlay crosshair over the right picture; the mouse moves it (pointer-locked movement, else the pointer's own place). Each animation frame the game port's stick is set from it: `DOSBox._wc_web_joystick(1)` then `_wc_web_joy(x, y, buttons)` (x right positive, y "back" = nose up positive), all the way at 70% of the way to the edge, dead within 4%. The launch puts the game port in (`joystickPort = … || SPLIT_CURSOR`) and `web/gamefiles.js`'s TV `prepare` writes VOX.INI's `joystickActive` 2 with centres 64 (the same path as a "Built in" pad). Left button = stick button 1 (fire), right = button 2 (afterburner), wheel = A/Z taps (speed), middle click = next weapon, middle drag = speed. |
| Next weapon | `src/cpu/wcnet_tv.cpp` `tv_next_weapon()`, `src/cpu/wcnet_hooks.cpp` `wc_web_tv_next_weapon` | The game has only number keys; this presses the number key of the next slot with ammunition at the next frame's top (weapon chosen at `[0xAD8E4]`, ammunition at `0xA7984 + 8*slot`, scan code = slot + 1). |
| Controllers | `web/gamepad.js` (`host.autoPad`, `host.storageSuffix`); `web/wc.js` `splitPad` | Each frame's own gamepad.js drives its own game. `splitPad` assigns automatically: the first pad to the left pilot, the second to the right; one pad alone goes to the right pilot when it flies by keys, else to the left. **Suspected cause of the spin; see 5.2.** |
| Mouse for the game | `web/gamefiles.js` TV `prepare`, `opts.mouse` | Sets VOX.INI `mouseControl`; split frames now pass `false` (the cursor drives the joystick instead). |

### 3.2 The tests

* `scripts/web-tv-split.mjs`, run by `MJS=web-tv-split.mjs GAME=tv scripts/web-quick.sh 60` (a local lobby server and the
  built `web/dist`), or directly against any page: `node scripts/web-tv-split.mjs <page>/quick/tv/ <lobby URL>`.
  `OFFLINE=1` takes the arrow's offline choice (run it with a lobby URL that is not there, e.g. `http://127.0.0.1:1`, to
  prove no server is needed); `SECOND=1` (online) adds a third page that presses Play and must hear both pilots;
  `P2=mouse` tests the cursor. It checks: both games fly and hear each other; A turns the right game and is sent only to
  it; the left arrow the same for the left game; every key sent down comes back up; the second pad turns the right game
  (pad 0 assigned to the left, pad 1 to the right); left Ctrl fires the right game only, Enter the left only; P pauses
  both and P again resumes both; the cursor right of the middle turns the right game and the middle flies it straight.
  Ends `TV SPLIT OK`. It also prints each game's frames a second and its pictures as shown.
* `scripts/tv-split-perf.mjs`: one game alone against the split view's two, Chrome's CPU slowed `RATE` times.
* `scripts/tv-split-oopif.mjs`: counts out-of-process frames (needs the approach-A patch, 6.1).
* `scripts/reap.py`: runs a command as a child subreaper (Chrome's helper processes otherwise pile up as zombies here:
  this machine has a 1024-process limit and PID 1 does not reap). Use `python3 scripts/reap.py <seconds> <command…>`.
* Test traps learned the hard way:
  * A level's first seconds (its GET READY, and a game that joined the other's level being placed) ignore steering; the
    tests wait 10 s after both fly.
  * Ships left flying unattended turn on their own (hit, or bouncing off a hill), and both start on the same line so they
    bounce alike. "The other game did not turn" is therefore not a routing test; the tests check where keys were sent
    (`?splitkeylog`) and which pad each frame took.
  * A key pressed and released in the same millisecond is missed by the game (it reads its key table once a frame); hold
    keys at least ~100 ms (the pause test holds P 150 ms).
  * A ship banked by a hard turn keeps turning while it levels; the tests hold keys 1.5 s and settle 12 s between tests.
  * The `!tvgod` key-script aid broke steering in the split test; don't use it there.
  * Performance numbers are meaningless while other jobs load the machine (`uptime`); it was at load 9-26 on 5 cores on
    2026-12-09.

### 3.3 Build, deploy, where things live

* Worktree used: `~/dev/tvsplit` (branch `tvsplit-online`, pushed to `origin/retrovega`); the shared main tree
  `~/dev/dosbox3d` is only ever fast-forwarded. `build-web/deps` is a symlink to `~/dev/quickplay/build-web/deps`, and
  `lobbylink/clients` to `~/dev/dosbox3d/lobbylink/clients`.
* Native: `cd build-native && make -j6` (autogen/configure done once). Web: `SKIP_RETROVEGA=1 JOBS=4 scripts/build-web.sh`
  (~10 min; writes `web/dist`).
* A local lobby server for tests: `~/dev/priv/build-web/p2p-lobby-server --config lobby.toml --listen-http 127.0.0.1:PORT
  --allowed-origin http://localhost:WEBPORT --public-url http://127.0.0.1:PORT --allow-no-origin` (lobby.toml:
  `[rooms]\nmax_players_hard = 8`). `web/serve.py PORT` serves `web/dist` (or `WEB_ROOT=dir`).
* Deploy (Pages repo `~/dev/fireflyk64.github.io`): copy the changed files of `web/dist` (never `wc.tar.gz`) into `dosbox/`,
  and `web/dist/site/{raptor,tv,vega}/index.html` to `raptor/`, `tv/`, `vega/`; commit, push `main`; check the live
  `dosbox.wasm` byte for byte; run the tests against `https://fireflyk64.github.io/tv/` (with `HALL=SPLITTEST-<n>` online).
  Live now: Pages `c17081c`.
* The public lobby server (`https://pqrstuvw.xyz/lobbylink`, the user's) accepts WebSocket connections only from listed
  origins, `https://fireflyk64.github.io` among them. **A new origin (approach A) must be added there**, or online split
  cannot connect from it.

## 4. Measurements (why design 2 is slow)

On this machine (i7-6800K, headless Chrome, no GPU), 2026-12-08 when it was idle and 2026-12-09 when it was not:

| Setup | Frames a second, each game | Emulated time vs real |
|---|---|---|
| 2026-12-08 idle: two games in one tab (before split view) | 60 (the cap) | — |
| 2026-12-08: split view, offline | 59.8 / 60 (fewest 59) | — |
| 2026-12-09 loaded: one game alone | 32.6 | 54% |
| 2026-12-09 loaded: split view | 10.3 / 10.4 | 18% / 18% |
| 2026-12-09, CPU slowed 2x: one game alone | 16.1 | 27% |
| 2026-12-09, CPU slowed 2x: split view | 6.3 / 6.2 | 10% / 10% |
| 2026-12-09, CPU slowed 3x: one game alone | 9.3 | 16% |
| 2026-12-09 loaded: split view, frames from the same site | 11.9 / 12.3 | 20% / 21% |
| 2026-12-09 loaded: split view, frames from another site | 14.0 / 14.1 | 24% / 24% |

Reading it:

* **Each split game gets less than half of what one game alone gets** (10.3 against 32.6 / 2 = 16.3; 6.3 against 8):
  running two copies on one thread costs about a third more than the halving. The user's ~5 fps is this on their machine.
* "Pictures shown" in the test counts the emulated VGA's 70 Hz refreshes the canvas receives: one game alone 69 a second,
  each split game 53-59 (idle machine); the longest gap ~40-47 ms either way (likely headless).
* **The cost is the emulation itself**; the message passing between the games is a ship report ~15 times a second plus
  shots, negligible. The user's idea of "cooperative multitasking ... an extra wide framebuffer that they both wrote to"
  would save some of the extra third at most: two games need two games' emulated CPU however they take turns.
* Each emulator yields to the browser every ~10 ms of emulation (`src/dosbox.cpp` `Normal_Loop`, `emscripten_sleep(0)`),
  both on the same main thread; when the thread cannot serve both, each falls behind real time and the game slows.
* **Frames from another site run in their own processes**: `scripts/tv-split-oopif.mjs` counted 0 out-of-process frames
  with the games from the page's own site and 2 with the games from another (localhost page, games from 127.0.0.1). The
  14-against-12 above was measured on a machine with every core busy, so it says nothing about the gain; measure on an
  idle machine (expected: each game close to one game alone).

## 5. Open problems besides speed

### 5.1 Shift's "single shot then a huge burst"

Reported by the user with Shift as the right pilot's fire. Headless, Shift and Space fired alike (23 and 24 shots held 4 s)
and the routing log was clean. Suspects: the OS (Windows Sticky Keys or Filter Keys act on Shift; X11 autorepeat). Shift is
no longer a fire key; left Ctrl is. If Ctrl shows the same, look at how key repeats arrive in the real browser (log
`e.repeat` and the timing of `keydown`s in `splitKey`).

### 5.2 The left pilot's sudden spin

"the left pilot usign the arrows suddenly started flipping and spinning out of control for no reason ... was flying along
then suddenly massive spin". Not reproduced. The likely cause is `splitPad` (3.1): it gives the **first controller the
browser lists to the left pilot automatically**, and browsers list a controller only after one of its buttons is pressed.
So a pad on the desk (the user has a Logitech; memory: an F310/F510/F710 in D or X mode on a Mac) or any HID device that
reports as a gamepad takes over the left ship the moment it appears, and an axis resting off-centre (a trigger at -1, a
hat switch reported as an axis) holds a turn or a roll. The user was asked whether a controller was connected; no answer
yet. Planned fix either way: **no automatic assignment**. The split bar gets a controller choice per pilot (default none),
showing live axes so a misbehaving device is visible. In the probe of 2026-12-09, with only pad 1 moving, the left game's
emulator received no input at all, so key routing is not the cause.

### 5.3 Seats

Design 2 takes two seats; the user asked for one. The room cap for TV is 4 (`kMaxSeats` in `wcnet_tv_session.cpp`), so a
room holds two split pairs, or one pair and two single players. Raising the cap is possible (the TIE session went to 8).

## 6. The ways forward

### 6.1 Approach A (recommended): load the two games from another site

Browsers with site isolation (Chrome, Edge and Firefox on desktop) run frames from a different site in their own process,
with its own main thread. Two such frames = two CPU cores. "Site" = scheme + registrable domain: `localhost` and
`127.0.0.1` are different sites; every `*.github.io` name is its own site (`github.io` is on the public suffix list); a
custom domain is its own.

**What to build:**

1. **Where the frames come from.** In `openSplitView`, the frame's `src` today is `location.pathname + "?" + q`. Make it
   `SPLIT_ORIGIN + location.pathname + "?" + q`, where `SPLIT_ORIGIN` is:
   * on the live site, the second site's origin (a constant, e.g. `https://<second>.github.io`), serving the same files at
     the same paths;
   * on `http://localhost:PORT`, `http://127.0.0.1:PORT` (and the other way round): the offline/static case needs no
     setup at all;
   * a `?splitorigin=` override for tests.
   The experiment of 2026-12-09 did exactly this in a patched copy of `wc.js` (the `src` line above plus the
   `postMessage` change in step 2).
2. **Messages between the page and the frames must name the other origin.** Today every `postMessage` uses
   `location.origin` as the target: `split-port` (with the MessageChannel ports), `split-join`, `split-ready`,
   `split-room`, `split-said`. Use the frame's origin from the page and `document.referrer`'s origin (or a `?parent=`
   parameter) from the frame; check `e.origin` on receipt. Transferring `MessagePort`s across origins works, so the
   offline room (`localGame`) is unchanged.
3. **The keyboard must cross by message.** Cross-origin, the page cannot touch `frame.contentWindow.DOSBox`, and a frame
   cannot call `window.parent.tvSplitKey`. Replace them:
   * `splitSend(frame, name, down)` -> `frame.contentWindow.postMessage({t: "split-key", name, down}, origin)`; the frame
     calls `DOSBox._wc_web_key(KEY[name], down)` on receipt (only if `e.origin` is the page's).
   * the R key's `_wc_web_tv_next_weapon` likewise (`{t: "split-next-weapon"}`).
   * a frame's own `keydown`/`keyup` handler posts `{t: "split-keyboard", code, down, repeat}` up instead of calling the
     parent; the page feeds it to `splitKey`.
   * The added latency is under a millisecond; the order of messages is kept.
4. **Permissions for a cross-origin frame.** Keep `allow="gamepad; fullscreen; autoplay; pointer-lock"` on both
   iframes: a cross-origin frame needs `gamepad` to see controllers at all (permissions policy) and `autoplay` for its
   sound. Full screen stays the page's (`#splitView.requestFullscreen`).
5. **The game's files.** A frame on another site has its own storage, so it does not see a game the user dropped on the
   main site (the page's saved copies: `holderOf`, `useSavedCopy`, `web/savezip.js`). Two options: (a) the frames fetch
   the free shareware from their own site, as Play does (`demoOf(QUICK)`, `getGame`), which covers the shareware; (b) for
   the user's own copy (the registered game), the page reads its saved copy and transfers the bytes to each frame with
   `postMessage(…, [buffer])`; the frame then loads them as if dropped (`web/gamefiles.js`). Do (a) first.
6. **Online needs the lobby server to accept the second origin.** The public lobby only accepts listed origins (3.3); add
   the second site's origin there. Locally, give the test lobby both `--allowed-origin` values.
7. **Deploying the second site.** For GitHub Pages: a second repository published at `https://<second>.github.io` (e.g. a
   free GitHub organisation's own Pages site), holding a copy of `dosbox/` and `tv/` (the same paths). The deploy step
   copies the build into both repositories. Mixed content: both must be https.
8. **Settings and names.** Each frame's `localStorage` is its own site's: the call sign, Low detail and the controller
   choices are passed in the URL (`callsign`, `p2`) or by message, not read from storage.
9. **Test.** `scripts/tv-split-oopif.mjs` (expect 2 out-of-process frames), `scripts/tv-split-perf.mjs` on an **idle**
   machine (expect each split game close to one game alone), then `scripts/web-tv-split.mjs` offline and online, locally
   (page on localhost, frames on 127.0.0.1) and live.

**Cost and risk:** small code change (the split view only; nothing in the games). Memory: each frame is a renderer process
(~200-300 MB). Needs the user's decision on the second site's name. Browsers without site isolation for the user's setup
(rare on desktop) would fall back to today's speed.

### 6.2 Approach B: each emulator in its own Web Worker

Same site, no second domain; each game on its own thread. A large change to how the page runs every game.

**What it takes** (each item is a real piece of work):

1. **Build**: emit the emulator for a worker (`-sENVIRONMENT=web,worker`; the page today loads `dosbox.js` with a global
   `Module`/`window.DOSBox`). Asyncify works in a worker.
2. **Picture**: emscripten's SDL2 video needs the DOM. Replace it: the page transfers an `OffscreenCanvas`
   (`canvas.transferControlToOffscreen()`) and the emulator draws each frame with a 2D `putImageData` from its own
   output (where `GFX_EndUpdate` finishes a frame, `src/gui/sdlmain.cpp`); or post the RGBA frame (640x480x4) to the page
   as a transferable buffer.
3. **Sound**: SDL audio uses WebAudio on the main thread. Replace it: the worker posts PCM chunks to an `AudioWorklet` on
   the page (or a `SharedArrayBuffer` ring, which needs COOP/COEP headers that GitHub Pages cannot set).
4. **Input**: keys, mouse and pointer lock live on the page; post them to the worker, which calls the existing
   `wc_web_key`, `wc_web_mouse_button` and the mouse motion path. The Gamepad API does not exist in workers: the page's
   `gamepad.js` polls and posts.
5. **The page's calls into the emulator**: `web/wc.js` and `web/gamepad.js` call `window.DOSBox._wc_web_*` directly in
   dozens of places, some reading return values synchronously (`_wc_web_perf`, `_wc_web_in_flight`,
   `_wc_web_tv_in_flight`, `_wc_web_joystick`). A proxy object on the page would forward calls and serve cached values
   the worker posts each frame.
6. **Network**: WebRTC (`RTCPeerConnection`) is not available in workers. `src/wclobby_web.js` (the emulator's network
   shim, with Asyncify waiters) must forward its sends to the page, which owns the lobby connection (`P2PGame`), and
   receive events back. Offline split could connect the two workers with a `MessageChannel` directly.
7. **Files**: the game files are unpacked into the emulator's file system by `web/gamefiles.js` on the page; move that
   into the worker or transfer the files in. IndexedDB/OPFS are available in workers.
8. Every game on the site goes through this path afterwards, so every game's tests must pass again (WC1, WC2, Privateer,
   RetroVega, TIE, X-Wing, Raptor, TV...). Alternatively build a worker variant used only by the split view.

**Cost and risk:** days of work; touches the whole site. Benefit beyond split screen: the page's own UI stops competing
with the emulator.

### 6.3 Approach C: one game, two views (design 1, finished)

The cheapest on CPU (about one game's cost, each view at half the game's frame rate), but every hidden per-player piece of
the game's state is a bug, and the user called it "very buggy". To finish it, each reported symptom needs its cause found:

* **Ground objects missing for pilot 2**: likely a visibility or "awake" cache the game keeps for its one player (objects
  are woken and listed near the player; an object updated only in the other pilot's frames may stay asleep or unlisted).
  Look at the objects' loop (0x241E0), the near list (0xBD720, `[0xDAFD0]`) and the `+0x20` idle flag; with
  `WCTVSPLIT_DIFF=1` record which data each step of a frame writes (`split-diff.txt`).
* **Keys not letting go / force on the wrong pilot**: the key table (0x7CDB8, 0x80 bytes) is shared with the keyboard
  interrupt; the swap and the merge of real keyboard events (`wc_net_key_scan`) are fragile. Inputs should bypass the
  game's table for pilot 2 entirely.
* **The partner's ship not seen, the short view distance**: the 320-wide mode the halves used draws less far than the
  640-wide game. A 640x480 picture (the game's own 640x480 setting draws the terrain broken) would be needed for a
  top/bottom split at full detail.
* Then a soak test that compares each pilot's state against a single-player run.

**Cost and risk:** unbounded reverse engineering with no proof of completeness. Not recommended unless A and B are ruled out.

## 7. Decisions waiting on the user

1. Which approach (A recommended; B if a second site is not wanted; C not recommended).
2. For A: the second site's name (a `*.github.io` of a second account or organisation, or a custom domain), and adding its
   origin to the lobby server at pqrstuvw.xyz.
3. Controllers: switch from automatic assignment to an explicit choice per pilot (recommended; likely fixes the spin).
4. Whether two seats per split pair is acceptable (it is what A and B give), or the TV room cap should go above 4.

## 8. Where to read more

* `docs/terminalvelocity.md`: the game's memory map (section 3), the co-op design (section 5), the quick page (section 8),
  open rooms (section 9), split screen (section 10).
* `docs/quickplay.md`: the one-game pages.
* Commits on `retrovega` from `d60e395a` (design 1's first steps) to `54a107ff` (the last test change), with the user's
  words quoted in their messages.

---

## 9. Wing Commander 1 and 2 (2026-12-10): the same design, and it is fast

The user, 2026-12-10: "side by side split screen wing commander 1 and 2 using similar techniques as terminal velocity.
Basically if no mobile then the split screen button shows up. And then 2 640x400 windows show side by side ... one to
use mouse and the other keyboard with a few keys the mouse player can use (maybe wheel helps cycle guns and missile)";
then "Put behind split flag".

**Why it works here when Terminal Velocity's did not:** the cost is the emulated CPU. Terminal Velocity wants ~55,000
cycles a millisecond per game (30,000 in its lighter split settings); Wing Commander flies at 16,000 (its 20 fps page
default; WC2 caps itself at 15 fps), so two games fit in the one thread's ~70,000. Measured headless on this machine
(scripts/web-wc-split.mjs; each game at 640 x 400; "alone" = the left game after the right frame is emptied, same run):

| Game, CPU | Split: frames a wall second, each (fewest) | Real time | Left game alone |
|---|---|---|---|
| WC1 Gimle 1, full speed | 20.9 / 20.6 (16, 15) | 99% / 98% | 21.1, 100% |
| WC1 Gimle 1, CPU slowed 2x | 16.4 / 15.7 (10, 10) | 77% / 85% | 20.7, 100% |
| WC2 1/0, full speed | 16.2 / 15.6 (15, 15) | 100% / 100% | 15.6, 100% |

A first WC2 run read 9 fps at 58% of real time while another session's ffmpeg held three of the machine's cores: the
alone measure was added so a run compares both on the same machine at the same moment.

**Where:** `/dosbox/?split`, a computer only (never a phone or a tablet). A **Split screen** button beside Fly Alone,
for Wing Commander 1 or 2 (The Secret Missions 2 and the Special Operations too), where Fly Alone would be: no room, or
a room this page hosts alone, whose mission and settings the pair then flies (else the first mission). Offline only:
a room has two seats and the pair takes both (the two frames' own room over a MessageChannel, `localGame`, as TV's
offline mode).

**Code (web/wc.js):** `openWcSplitView` (the parent), `splitFrames` (the frames and the bar, shared with TV's
`openSplitView`), `wcSplitStart` (a frame: its game from the browser's saved copies, the room, the left pilot hosts and
flies once the right pilot is in, the right follows as a guest), `splitWcMouse`, the key tables `WC_SPLIT_LEFT`,
`WC_SPLIT_RIGHT`, `WC_SPLIT_BOTH` in `splitKey` (`splitView.kind` "wc"). A frame is the /dosbox page with
`?splitgame=<id>&splitpilot=1|2&splitnet=local&lobby=off&game=<id>` (+ the room's `mission`, `rocks`, `bumps`,
`latency`, `fps`, `caphull`); `body.splitwc` shows its picture alone (index.html).

**Controls:**
* Left pilot (keyboard, left half): W A S D steer, Q E roll, Space guns, F missile, Tab afterburner, R V speed, G next
  gun, X next missile, T target, Z lock, C comms (answers 1-5), B nav map, ` autopilot (the host's: a guest's
  autopilot is locked out, so the left pilot's).
* Right pilot (mouse + the keyboard's right half): the game's own mouse steering (locked in its frame), left button
  guns; in flight the right button a missile, the wheel the next gun (up) or missile (down), the middle button the next
  target. Keys: I K speed, J L roll, H or right Shift afterburner, U target, O lock, ; comms (answers 6-0 as 1-5),
  Enter missile, the arrows (up/down speed, left/right roll), the keypad (+ - speed, 0 afterburner, Enter missile,
  . lock, / target, * comms, digits).
* Both: Esc, P (pause), Y N.
* The left game's mouse: never locked (`[sdl] autolock=false`, the pointer where it is) for the menus and WC2's
  barracks door; in flight none of it reaches the game (it would steer). The right game is silent (one game's AdLib:
  two scores at once would be noise).

**Test:** `GAME_FILE=<GOG WC1 installer> node scripts/web-wc-split.mjs http://HOST/dosbox/ 30` (WC2: its installer,
`MISSION=1/0 DOOR=0.48,0.55`): keys to the right game only, mouse mappings, 640 x 400, silence, frames per wall
second; ends "WC SPLIT OK".

### 9.1 Privateer, and the second game on a second core (2026-12-10)

The user: "Does the same strategy also work for privateer both gun crew and hop in hop out mode?", then "Can we do that
too", then (of a second site) "We could push it using the special other ssh pub key to wolf3d59.github.io and use it
from there ... Might mean an extra copy of the gog version unless we could send it from ours", "Ideally we wouldn't need
to keep it up to date somehow".

**Privateer in the split screen:** the same button for Privateer (and Righteous Fire), its open room (each pilot a ship
of their own) and its crewed programs (the left pilot flies, the right pilot's game is the gunner of turret 1). Keys as
Wing Commander's, plus: roll on the keypad's 7 / 9 (`splitGameKey`), Y / N jump (left / right), M nav and / autopilot
for the right pilot, Esc the left pilot's and Backspace the right's (each career apart: no Esc to both), and an Alt
held sends the key as it is to its side's game (left Alt the left game, right Alt the right: Alt+O for the options,
where the right pilot picks mouse flying). A key of the keyboard's right half that is in no table goes nowhere (it used
to fall to the left game).

**Why a second site:** Privateer wants 30,000 cycles; in one tab the two games got 36% of real time (left) while the
left game alone had 100%. Measured with a busy loop in two frames: same site 157 + 158 (thousand turns/ms, one
thread), two sandboxed frames 162 + 162 (Chrome groups them in one process), one frame of another site 263 + 407 (two
processes). So the right pilot's frame comes from another site, `web/site.js` SPLIT_SITE =
`https://wolf3d59.github.io/splitframe/` (`?splitsite=` for tests; `?splitsite=off` none).

**Nothing to keep up to date there:** `web/splitframe/index.html` (deployed once at that address) fetches the page
that frames it (`?splitfrom=`, which must be its parent's origin: `location.ancestorOrigins`, else the referrer), puts a
`<base>` to that page's folder before anything in its head and that page's origin beside `'self'` in its Content
Security Policy, and writes it: the page and its build are always the framing site's, today's. GitHub Pages serves every
file with `access-control-allow-origin: *`. The page's build and site compare equal (build.js PAGE_SITE is the base's
folder).

**Everything between the page and the frames is a message** (`splitPost`, `toParent`, origins checked both ways):
keys (`split-key` / `split-keyev`), the room's channel port, and, for the frame of another site, its game:
`split-need-game` -> `splitSendGame` posts the parent's loaded copy (Privateer's 13 files, 158 MB, in about a second)
and this browser's saved games (`wcsave:`, up to 8 MB) -> `splitGameCame`; a save made there comes back (`split-save`
-> `splitTakeSave`, the newer kept). No second copy of the game anywhere. If the other site says nothing in 20 s
(offline, down) the right frame is loaded from this site instead (both on one thread).

**Measured (headless, this machine, the frame page served as 127.0.0.1 for a page as localhost):**

| Run | Left | Right | Left alone |
|---|---|---|---|
| Privateer open room, one tab | 36% of real time | (options screen) | 100% |
| Privateer open room, both firing, second site | 100% | 100% | 100% |
| Privateer crew, gunner firing, second site | 100% (28.6 fps) | 100% | 100% |
| WC1 Gimle 1, second site | 21.0 fps, fewest 20 | 21.1, fewest 20 | 21.0 |

(a run while another session's ffmpeg held four of five cores read 54% / 83%: measure on a quiet machine.)

**Tests:** scripts/web-priv-split.mjs (MODE=open|crew, SAVE=OXFORD01.SAV / GALAXY01.SAV, FIRE=1, SPLITSITE=...): PRIV
SPLIT OK both; scripts/web-wc-split.mjs SPLITSITE=...: WC SPLIT OK (and with the site unreachable: the fallback);
TV SPLIT OK (its keys by messages now; its right frame stays on its own site); SMOKE OK. web/serve.py now sends
`access-control-allow-origin: *` as GitHub Pages does.

### 9.2 Terminal Velocity on the second site too, and the setting per game (2026-12-10)

The user: "Sure improve tv too then. Can we make it configurable so that we could load from this site instead for wc1
and tv to make it self contained in case we need to get back to single domain."

**Terminal Velocity:** /tv's split screen (online and offline) now has its right pilot's game from SPLIT_SITE as well.
Its page has not loaded the game itself (its frames do), so on `split-need-game` the parent loads it first -- this
browser's copy (the registered game) or the site's shareware -- and posts it (the shareware: 44 files, 9.8 MB). The
frame of another site no longer fetches the shareware on its own at start (`initSources`: nothing while `SPLIT_REMOTE`).
The frame page needed one change, so wolf3d59's copy was pushed again: a one-game page has a `<base>` of its own
("../dosbox/"), which the injected base used to override (its scripts then came from /tv/ and failed); now that base is
taken out and made whole against the page's address.

**The setting (web/site.js):** `SPLIT_SITE_GAMES = ["wc1", "wc2", "priv", "tv"]`, the games whose right frame comes from
SPLIT_SITE. A game left out has both frames from this site, as before; `SPLIT_SITE = ""` does that for every game. A
link's `?splitsite=self` has every game from this site for that visit, `?splitsite=<address>` every game from there.
Checked with site.js variants: TV left out -> localhost; left out but ?splitsite=<address> -> 127.0.0.1; listed ->
127.0.0.1; listed but ?splitsite=self -> localhost; the game installed in the right frame each time.

**Tests:** web-tv-split.mjs gains SPLITSITE (checks the right frame's origin and that its game was sent over; the mock
pads of a frame of another site are its own): offline TV SPLIT OK, online with a third page TV SPLIT OK (both games ~69
pictures a second); WC SPLIT OK again (fewest 20 fps each, 100% of real time). One offline run failed its pad check (the
right ship turned 8 degrees, against a hill: the left arrow's run beside it had the right ship turning 84 on its own);
the pad is read as often in either frame (125 reads a second), the rerun passed.
