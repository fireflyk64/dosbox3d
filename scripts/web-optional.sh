#!/bin/bash
# The optional games off by default and on where a site names them (scripts/web-optional.mjs), on the page as built
# (web/dist) with a local lobby server.  Ends "OPTIONAL OK".  docs/optional-games.md.
#
#   scripts/web-optional.sh
#   env: PORT, LOBBY_PORT, OUT, DOOM_ZIP (doom19s.zip; default ~/dev/doom-dl/doom19s.zip)
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT=${OUT:-/tmp/web-optional}; mkdir -p $OUT
PORT=${PORT:-8881}; LOBBY_PORT=${LOBBY_PORT:-8882}
PW="${PLAYWRIGHT_DIR:-$HOME/dev/beauty}"
LOBBY_BIN=${LOBBY_BIN:-$ROOT/build-web/p2p-lobby-server}
[ -x "$LOBBY_BIN" ] || LOBBY_BIN=$HOME/dev/priv/build-web/p2p-lobby-server
for p in $PORT $LOBBY_PORT; do (echo > /dev/tcp/127.0.0.1/$p) 2>/dev/null && { echo "port $p is taken (PORT, LOBBY_PORT)"; exit 2; }; done
# (the build must hold no archive of an optional game: a default site's has none)
ls "$ROOT"/web/dist/demos | grep -E '^(doom19s|1wolf14)\.zip$' && { echo "web/dist/demos holds an optional game's archive: OPTIONAL FAILED"; exit 1; }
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
PLAYWRIGHT_DIR="$PW" timeout -s KILL 600 node "$ROOT/scripts/web-optional.mjs" "http://localhost:$PORT/" "http://127.0.0.1:$LOBBY_PORT" 2>&1 | tee $OUT/run.log
exit ${PIPESTATUS[0]}
