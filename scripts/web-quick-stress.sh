#!/bin/bash
# The one-game page's Play under stress (scripts/web-quick-stress.mjs): pilots come and go (closed, crashed, frozen),
# every Play timed, a Play stuck past PLAY_LIMIT_S seconds dumped to OUT/stuck-<n>.*.  Ends "QUICK STRESS OK".
#
#   scripts/web-quick-stress.sh                  the build in web/dist, a local lobby server
#   LIVE_SITE=1 scripts/web-quick-stress.sh      https://fireflyk64.github.io/raptor/ against the public server, in a
#                                                lobby of the test's own (HALL)
#   env: ARRIVALS, LIVE, GAP_MS, PLAY_LIMIT_S, PORT, LOBBY_PORT, OUT
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT=${OUT:-/tmp/web-quick-stress}; mkdir -p $OUT; rm -f $OUT/*.png $OUT/*.log $OUT/*.json
PW="${PLAYWRIGHT_DIR:-$HOME/dev/beauty}"
if [ -n "${LIVE_SITE:-}" ]; then
  export HALL=${HALL:-QPSTRESS-$RANDOM}
  PLAYWRIGHT_DIR="$PW" SHOT_DIR=$OUT timeout -s KILL 3600 node "$ROOT/scripts/web-quick-stress.mjs" \
      "https://fireflyk64.github.io/raptor/" "https://pqrstuvw.xyz/lobbylink" 2>&1 | tee $OUT/run.log
  exit ${PIPESTATUS[0]}
fi
PORT=${PORT:-8883}; LOBBY_PORT=${LOBBY_PORT:-8884}
LOBBY_BIN=${LOBBY_BIN:-$ROOT/build-web/p2p-lobby-server}
[ -x "$LOBBY_BIN" ] || LOBBY_BIN=$HOME/dev/priv/build-web/p2p-lobby-server
printf '[rooms]\nmax_players_hard = 8\n' > $OUT/lobby.toml
"$LOBBY_BIN" --config $OUT/lobby.toml --listen-http 127.0.0.1:$LOBBY_PORT --allowed-origin "http://localhost:$PORT,http://127.0.0.1:$PORT" \
    --public-url http://127.0.0.1:$LOBBY_PORT --allow-no-origin > $OUT/lobby.log 2>&1 &
LPID=$!
export WEB_ROOT="$OUT/dist"
rm -rf "$WEB_ROOT" && mkdir -p "$WEB_ROOT"
for f in "$ROOT"/web/dist/*; do [ "$(basename "$f")" = wc.tar.gz ] || ln -s "$f" "$WEB_ROOT/"; done
python3 "$ROOT/web/serve.py" $PORT > $OUT/http.log 2>&1 &
HPID=$!
trap 'kill $LPID $HPID 2>/dev/null' EXIT
sleep 1
PLAYWRIGHT_DIR="$PW" SHOT_DIR=$OUT timeout -s KILL 3600 node "$ROOT/scripts/web-quick-stress.mjs" \
    "http://localhost:$PORT/quick/raptor/" "http://127.0.0.1:$LOBBY_PORT" 2>&1 | tee $OUT/run.log
exit ${PIPESTATUS[0]}
