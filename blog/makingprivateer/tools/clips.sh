#!/bin/bash
# The Privateer post's clips and stills from capture.sh's recordings (CAP, default ~/.cache/privblog), into the post's
# folder: each clip wide (two screens side by side) and tall (one above the other, for phones), its poster beside it.
#   tools/clips.sh [comm|pod|fight|crew|hires|land|ships|all]
set -e
cd "$(dirname "$0")/.."
CAP=${CAP:-$HOME/.cache/privblog}; WHAT=${1:-all}
CREWAT=${CREWAT:-83 97.5 83.85}   # (the crew clip's window and poster: both on one Talon at 590 m, the pilot's Ion bolts in the turret's view at 90, the turret's in the pilot's at 97)
C="python3 ../makingtv/tools/clips.py"
want() { [ "$WHAT" = all ] || [ "$WHAT" = "$1" ]; }
pair() {   # name from to poster-at label1=dir1 label2=dir2 [more clips.py options]
  local n=$1 a=$2 b=$3 p=$4 l1=$5 l2=$6; shift 6
  $C video $n-wide.mp4 wide $a $b "$l1" "$l2" --nomarks --fps 30 "$@"
  $C video $n-tall.mp4 tall $a $b "$l1" "$l2" --nomarks --fps 30 --scale 0.75 "$@"
  $C still /tmp/$n-w.png wide $p "$l1" "$l2" --nomarks "$@" && python3 -c "from PIL import Image; Image.open('/tmp/$n-w.png').convert('RGB').save('$n-wide.jpg', quality=82)"
  $C still /tmp/$n-t.png tall $p "$l1" "$l2" --nomarks --scale 0.75 "$@" && python3 -c "from PIL import Image; Image.open('/tmp/$n-t.png').convert('RGB').save('$n-tall.jpg', quality=82)"
  rm -f $n-wide.jpg.tmp /tmp/$n-w.png /tmp/$n-t.png
}
want comm && pair comm 29.5 41.5 33.5 "Host's screen=$CAP/hello/host/lab" "Guest's screen=$CAP/hello/guest1/lab"
want pod && pair pod 76.5 87.5 83 "Host's screen=$CAP/duo/host/lab" "Guest's screen=$CAP/duo/guest1/lab"
want fight && pair hero 70 83 67.0 "Host's screen=$CAP/fight/host/lab" "Guest 1's screen=$CAP/fight/guest1/lab"
want fight && pair wing 86 98.5 89.6 "Host's screen=$CAP/fight/host/lab" "Guest 1's screen=$CAP/fight/guest1/lab"
if want hires; then
  # the 320 / 640 pictures of one instant of the Oxford fight (capture.sh hires), a Talon at 751 m
  python3 tools/hires.py flip $CAP/hires 99.0 hires-flip.gif
  python3 tools/hires.py zoom $CAP/hires 99.0 hires-zoom.png 290,112,460,206 256,222,406,352 444,228,574,342
  python3 tools/levels.py $CAP/hires 99.0 hires-levels.png
fi
want crew && pair crew $CREWAT "The pilot's screen=$CAP/crewlab/host" "The gunner's screen (turret 1)=$CAP/crewlab/guest1"
# the landing scene at Achilles (capture.sh land): the mining base, the game's small copy and ours from the flight's art
want land && python3 tools/hires.py pair $CAP/land 28.5 land-base.png 380,140,560,270 3
if want ships; then
  # the added ships on Oxford's pad and in flight (capture.sh ships)
  python3 - "$CAP/ships" <<'PY'
import sys
from PIL import Image
d = sys.argv[1]
c = Image.new('RGB', (2 * 640 + 10, 2 * 400 + 10), (16, 20, 18))
for r, ship in enumerate(('STILETTO', 'DEMON')):
    for k, n in enumerate(('pad', 'c64')):
        c.paste(Image.open('%s/%s/%s.ppm' % (d, ship, n)).convert('RGB'), (k * 650, r * 410))
c.save('ships.png')
PY
fi
exit 0
