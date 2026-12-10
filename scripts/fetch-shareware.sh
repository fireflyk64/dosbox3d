#!/bin/bash
# The optional games' shareware (docs/optional-games.md), fetched for a site that turns them on: the archives exactly
# as their publishers released them, checked by their SHA-256, put into web/demos where scripts/build-web.sh copies
# them to the page (dist/demos).  They are not part of this repository (.gitignore names them).
#
#   scripts/fetch-shareware.sh              both
#   scripts/fetch-shareware.sh doom         DOOM 1.9's shareware, doom19s.zip (id Software; 2,450,688 bytes)
#   scripts/fetch-shareware.sh wolf         Wolfenstein 3-D 1.4's, 1wolf14.zip (id Software, Apogee; 765,063 bytes)
#
# A copy you have already: put it into web/demos under that name; this script then only checks it.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=$ROOT/web/demos
mkdir -p "$OUT"

fetch() {   # name sha256 url...
    local name=$1 sum=$2; shift 2
    local to=$OUT/$name
    if [ -f "$to" ]; then
        if echo "$sum  $to" | sha256sum -c --quiet - 2>/dev/null; then echo "$name: here already, checked"; return 0; fi
        echo "$name: web/demos has another file of this name (not the publisher's archive): move it away" >&2; return 1
    fi
    local url
    for url in "$@"; do
        echo "$name: from $url"
        if curl -fsSL --max-time 300 -o "$to.part" "$url" && echo "$sum  $to.part" | sha256sum -c --quiet - 2>/dev/null; then
            mv "$to.part" "$to"; echo "$name: fetched, checked"; return 0
        fi
        rm -f "$to.part"
    done
    echo "$name: not fetched from any address (or not the archive expected: sha256 $sum)" >&2; return 1
}

[ $# -gt 0 ] || set -- doom wolf
for game in "$@"; do
    case $game in
        doom) fetch doom19s.zip cacf0142b31ca1af00796b4a0339e07992ac5f21bc3f81e7532fe1b5e1b486e6 \
                  https://youfailit.net/pub/idgames/idstuff/doom/doom19s.zip \
                  https://ftp.fu-berlin.de/pc/games/idgames/idstuff/doom/doom19s.zip ;;
        wolf) fetch 1wolf14.zip 309eaa5dffd8d00452b5002ff991768bd7f097ab665227571e3b5f95fb61302d \
                  https://image.dosgamesarchive.com/games/1wolf14.zip ;;
        *) echo "unknown game: $game (doom, wolf)" >&2; exit 2 ;;
    esac
done
