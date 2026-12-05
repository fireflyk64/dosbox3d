#!/bin/bash
# Raptor, two machines over TCP on this one (each its own copy of the game): the host and a guest both routed through
# New Mission into the Bravo sector's first wave (the launch held for the one first there), each with its own extra key
# script.  The logs in $OUT/host and $OUT/guest (run.err), pictures there too.  docs/raptor.md.
#
#   scripts/rapnet-duo.sh [seconds] [the host's extra key script] [the guest's]
#
#   PORT=        the TCP port (default 7481)
#   SECTOR=tango  the host's and the guest's routes choose the Tango sector (the registered game); GUEST_SECTOR=
#                 the guest's own choice (empty: Bravo, a shareware guest)
#   PLAYERS=3|4  one or two more guests (guest2, guest3: $OUT/guest2, $OUT/guest3), a room of that many seats;
#                G2X= and G3X= their extra key scripts
#   GUEST_LATE=  seconds the guest starts after the host (default 2)
#   CYCLES=      (default 60000)
#   QUICK=1      no menus: the quick start (WCQUICK=1) on every machine, the host's first launch waiting for PLAYERS
#                pilots (QUICK_PILOTS= another count: 1 is the host's Start now)
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# RAPDIR= the game both fly (default ~/dev/rap); HOST_RAPDIR= / GUEST_RAPDIR= each one's (the registered game against the shareware)
OUT=${OUT:-/tmp/rapduo}; mkdir -p $OUT/host $OUT/guest
DUR=${1:-110}; HX=${2:-}; GX=${3:-}
PORT=${PORT:-7481}
BIN=$OUT/dosbox
cp -f ${DOSBOX:-$ROOT/build-native/src/dosbox} $BIN
# New Mission, the name and call sign, the difficulty (as offered), the hangar's Fly Mission, the Bravo sector
# (SECTOR=tango: the registered game's second sector, two downs at the ship computer)
route="41:enter,45:a,45.3:c,45.6:e,46:enter,49:a,49.3:c,49.6:e,50:enter,53:enter,57:down,59:enter"
sector() { if [ "$1" = tango ]; then echo "$route,62:down,63:down,65:enter"; else echo "$route,63:enter"; fi; }
hroute=$(sector "${SECTOR:-}"); groute=$(sector "${GUEST_SECTOR-${SECTOR:-}}")
# QUICK=1: no route, the games' menus passed by (WCQUICK=1, the one-game page's quick start: docs/quickplay.md)
if [ -n "${QUICK:-}" ]; then hroute=""; groute=""; HOSTENV="WCQUICK=1 WCQUICKPILOTS=${QUICK_PILOTS:-${PLAYERS:-2}} ${HOSTENV:-}"; GUESTENV="WCQUICK=1 ${GUESTENV:-}"; fi
PLAYERS=${PLAYERS:-2}
RAPDIR=${HOST_RAPDIR:-${RAPDIR:-}} OUT=$OUT/host DOSBOX=$BIN CYCLES=${CYCLES:-60000} ENV="WCPORT=$PORT WCPLAYERS=$PLAYERS WCCALLSIGN=HOST ${HOSTENV:-}" SHOW=0 \
    $ROOT/scripts/raprun.sh $DUR "$hroute${HX:+${hroute:+,}$HX}" &
HPID=$!
sleep ${GUEST_LATE:-2}
RAPDIR=${GUEST_RAPDIR:-${RAPDIR:-}} OUT=$OUT/guest DOSBOX=$BIN CYCLES=${CYCLES:-60000} ENV="WCHOST=127.0.0.1 WCPORT=$PORT WCCALLSIGN=GUEST ${GUESTENV:-}" SHOW=0 \
    $ROOT/scripts/raprun.sh $DUR "$groute${GX:+${groute:+,}$GX}" &
GPID=$!
who="host guest"
for n in 2 3; do
  [ $PLAYERS -gt $n ] || continue
  mkdir -p $OUT/guest$n; x=G${n}X
  RAPDIR=${GUEST_RAPDIR:-${RAPDIR:-}} OUT=$OUT/guest$n DOSBOX=$BIN CYCLES=${CYCLES:-60000} ENV="WCHOST=127.0.0.1 WCPORT=$PORT WCCALLSIGN=GUEST$n ${GUESTENV:-}" SHOW=0 \
      $ROOT/scripts/raprun.sh $DUR "$groute${!x:+${groute:+,}${!x}}" &
  GPID="$GPID $!"; who="$who guest$n"
done
wait $HPID $GPID
for w in $who; do
  echo "== $w"
  grep -a "Raptor" $OUT/$w/run.err | grep -v ": [0-9.]*s: " | cut -c1-200 | tail -12
  grep -a "Raptor: [0-9.]*s: " $OUT/$w/run.err | tail -3 | cut -c1-240
done
