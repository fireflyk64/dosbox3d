#!/bin/bash
# The teaser's frames (teaser.py): one machine (scripts/tvrun.sh) on artic.lvl in the HIGH chase camera (one B), at the
# page's settings, flying the route into the snowy valley (heading 200, 250, then 170 from 90 s, 220 from 105 s), a
# !tvspanmap frame every half second from 100 s (NAME-pic.ppm, NAME-ids.pgm: each pixel's drawing routine).  Needs a
# native build with !tvspanmap.  The published picture is s104.0; s106.0 has the ship banked 8 degrees.
#   tools/teaser.sh OUT
set -e
OUT=$(realpath -m "${1:?usage: teaser.sh OUT}")/cap3h
ROOT=$(cd "$(dirname "$0")" && git rev-parse --show-toplevel)
mkdir -p "$OUT"
X="62.5:!tvgod=1,63:!tvfly=head:200:0,66:b,75:!tvfly=head:250:0,90:!tvfly=head:170:0,105:!tvfly=head:220:0"
for t in $(seq 100 0.5 108); do X="$X,$t:!tvspanmap=s$(printf %05.1f $t)"; done
DOSBOX=${DOSBOX:-$ROOT/build-native/src/dosbox} OUT=$OUT COPY=1 SVGA=1 CYCLES=55000 DETAIL=debrisnormal \
  TVDIR=${TVDIR:-$HOME/dev/tv/tvgame} ENV="WCNET_DUMP_DIR=$OUT" "$ROOT/scripts/tvrun.sh" 110 "$X"
echo "frames in $OUT"
