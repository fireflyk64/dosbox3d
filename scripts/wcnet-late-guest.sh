#!/bin/bash
# Wing Commander 1's barracks mode in a room: two native DOSBoxes in one room of a local lobby server, each waking a
# saved game's pilot in the barracks and walking to the Mission Hangar, the briefing and the flight, the guest's game
# started GUEST_DELAY seconds after the host's.  With a delay of 60 the guest introduces itself from its barracks
# while the host is at its briefing; with 120 while the host flies.  Both games must fly the mission together.
#
#   scripts/wcnet-late-guest.sh [GUEST_DELAY]       (default 60)
#
# Before the fix (the user, 2026-12-11, of neuromancer/wc1-re#66) the host sent the start state to a guest still
# in its barracks, which threw it away at its briefing: the host's flight stood at frame 1 ("Waiting for GUESTPILOT
# to launch..."), the guest's at "Waiting for the host to launch...", for good.
#
#   DOSPATH   a Wing Commander 1 folder with a saved game whose pilot sleeps in the front left bunk (default ./wc);
#             each game gets its own copy, which is written to
#   SECONDS_RUN  how long each game runs (default GUEST_DELAY + 200)
#   LOBBY_PORT   the local lobby server's port (default 13971)
#   DOSBOX    the emulator (default build-native/src/dosbox, which needs lobbylink: cargo at configure time)
#   OUT       logs and screenshots (default /tmp/wcnet-late-guest)
#
# Prints LATE GUEST OK, or what failed.  Run one two-game test at a time on a small machine.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DELAY=${1:-60}
DOSPATH=${DOSPATH:-$ROOT/wc}
RUN=${SECONDS_RUN:-$((DELAY + 200))}
LOBBY_PORT=${LOBBY_PORT:-13971}
DOSBOX=${DOSBOX:-$ROOT/build-native/src/dosbox}
OUT=${OUT:-/tmp/wcnet-late-guest}
rm -rf "$OUT"
mkdir -p "$OUT/host" "$OUT/guest"
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

LOBBY="$ROOT/build-web/p2p-lobby-server"
[ -x "$LOBBY" ] || (cd "$ROOT/lobbylink" && PATH="$PATH:/usr/local/go/bin" CGO_ENABLED=0 go build -trimpath -o "$LOBBY" ./cmd/p2p-lobby-server)
printf '[rooms]\nmax_players_hard = 256\n' > "$OUT/lobby.toml"
"$LOBBY" --config "$OUT/lobby.toml" --listen-http "127.0.0.1:$LOBBY_PORT" --public-url "http://127.0.0.1:$LOBBY_PORT" \
    --allow-no-origin > "$OUT/lobby.log" 2>&1 &
PIDS+=($!)
sleep 1
CODE="WC1-$((RANDOM % 9000 + 1000))"

# From the title: Esc ends the intro, Continue Campaign, the front left bunk ("Awaken <pilot>? Y"), the Mission
# Hangar door, Enter through the briefing (waitkey: until the flight's first frame, where the clock restarts);
# then screenshots in flight.  (The pointer is slow to follow while the game loads: hence the pauses.)
WALK="6:esc,10:!mouse=0.5:0.48,11:enter,14:!mouse=0.38:0.76,16:!button=0:1,16.3:!button=0:0,18:y"
WALK="$WALK,24:!mouse=0.95:0.30,26:!mouse=0.95:0.31,28:!shot=hangar,29:!button=0:1,29.3:!button=0:0,33:waitkey=enter"
FLY="2:!shot=f02,30:!shot=f30,60:!shot=f60,90:!shot=f90"

start() {   # who seconds callsign
    local dir="$OUT/$1"
    cp -r "$DOSPATH" "$dir/game"
    (cd "$dir" && env WCROOM="$CODE" WCLOBBY="http://127.0.0.1:$LOBBY_PORT" WCLOBBY_ORIGIN= WCPLAYERS=2 WCCALLSIGN="$3" \
        WCNET_KEYSCRIPT="$WALK,$FLY" WCNET_KEYSCRIPT_FROM=boot WCNET_DUMP_DIR="$dir" WCNET_LOG=2 \
        SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy \
        timeout -s KILL "$2" "$DOSBOX" -c "mount c $dir/game" -c "c:" -c "wc" > "$dir/dosbox.log" 2> "$dir/wcnet.log") &
    PIDS+=($!)
}
echo "wcnet-late-guest: room $CODE, the guest $DELAY s after the host, $RUN s"
start host "$RUN" HOSTPILOT
sleep "$DELAY"
start guest "$((RUN - DELAY))" GUESTPILOT
wait "${PIDS[1]}" "${PIDS[2]}"

fail=0
check() { if eval "$2"; then echo "  ok: $1"; else echo "  FAILED: $1"; fail=1; fi; }
H="$OUT/host/wcnet.log"; G="$OUT/guest/wcnet.log"
frames=$(grep -o 'frame [0-9]*' "$H" | tail -1 | cut -d' ' -f2)
check "the guest's game joined the host's room second" "grep -q 'GUESTPILOT connected as player 1' '$H'"
check "the guest was brought in at its briefing" "grep -q 'player 1 joins the mission in progress' '$H'"
check "the guest had its start state" "grep -q 'we are player 1' '$G'"
lastwait=$(grep -E 'the wait: |the wait is over' "$H" | tail -1)
check "no wait left standing on the host" "[ -z \"\$lastwait\" ] || [ \"\$lastwait\" = 'wcnet: the wait is over' ]"
check "the host flew on (frame ${frames:-none})" "[ \"\${frames:-0}\" -gt 1000 ]"
for who in host guest; do
    check "the $who's pictures moved on" "[ -f '$OUT/$who/f02.ppm' ] && [ -f '$OUT/$who/f90.ppm' ] && ! cmp -s '$OUT/$who/f02.ppm' '$OUT/$who/f90.ppm'"
done
[ $fail = 0 ] && echo "LATE GUEST OK" || echo "LATE GUEST FAILED (logs in $OUT)"
exit $fail
