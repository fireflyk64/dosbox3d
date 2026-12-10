#!/bin/bash
# The Privateer post's captures: native machines (scripts/privnet.sh, scripts/privrun.sh, scripts/privtests/crew.sh)
# at the page's settings (30,000 cycles, the 640 x 400 picture at its first level), each recording every picture by
# emulated time (WCLAB=<dir>: rec.bin, src/cpu/wcnet_lab.h), so the clips drop nothing however busy the machine is.
# Needs the game as GOG's installer unpacks it in privgame/ (PRCD.EXE, GAME.GOG) and the saves in privsaves/.
#
#   tools/capture.sh OUT [hello|duo|fight|crew|hires|land|ships|ramp|heap|all]
#
#   hello  two pilots launched together from Achilles, each turned to face the other: a chat line each way
#   duo    two pilots from Achilles: each turned to face the other, a chat line each way (their faces on the comm
#          screen), the guest's cargo ejected and the host's tractor beam drawing it in
#   fight  three pilots gather outside a nav point and enter it together: one owner's pirate wing, extended for three
#   crew   a Galaxy crewed: the host flies, the guest mans turret 1 (on the pilot's target), pirates come
#   hires  one pilot (the Oxford save's Centurion) in a fight: the game's own 320 x 200 picture (!privvga) and ours
#          (!frame) at the same instants
#   ramp   an arrow held and tapped, the game's own keyboard and ours (the control record's yaw in the log)
#   heap   merchants spawned one by one beside us: the near heap's free bytes in the log
set -e
OUT=$(realpath -m "${1:?usage: capture.sh OUT [hello|duo|fight|crew|hires|land|ships|ramp|heap|all]}"); WHAT=${2:-all}
ROOT=$(cd "$(dirname "$0")" && git rev-parse --show-toplevel)
export DOSBOX=${DOSBOX:-$ROOT/build-native/src/dosbox}
want() { [ "$WHAT" = all ] || [ "$WHAT" = "$1" ]; }
# the rig's pilot in the clips' takes (duo, fight, crew): the steady one (eased turns, the stick let go near the aim, its
# aim and lead smoothed: wcnet_priv.cpp steady_turn); STEADY= for the plain one (the snap turn the tests fly)
STEADY=${STEADY-:steady}; GUNNER=${GUNNER-=assist}
# (the fight's host flies guest 1's wing as a chase camera -- 400 m behind it, 80 m to its left, 15 m below, our nose along its nose: it shows left of the middle, the pirate it chases near the middle --
# so the host's picture has the other Tarsus firing; the crew's gunner takes the pilot's target, the turret turned forward
# so its bolts fly in the pilot's picture: wcnet_priv.cpp g_wing, wcnet_priv_crew.cpp GunBot.assist); WING= for none
WING=${WING-1:400:-80:-15:chase}
click() { awk -v t="$1" -v x="$2" -v y="$3" 'BEGIN { printf "%g:!mouse=%s:%s,%g:!button=0:1,%g:!button=0:0", t, x, y, t + 1, t + 1.3 }'; }
# a new pilot: the opening skipped, NEW, "joe" / "ace"
NEWPILOT="4:esc,8:!mouse=0.14:0.94,8.3:!button=0:1,8.6:!button=0:0,10:j,10.3:o,10.6:e,11:enter,11.5:a,11.8:c,12.1:e,12.5:enter"

if want hello; then
  # privrun.sh's route (in flight ~22 s); the guest stopped and put 400 m from the host; both turned to face each other
  R=$OUT/hello; rm -rf "$R"; mkdir -p "$R/host/lab" "$R/guest1/lab"
  OUT=$R PORT=${PORT0:-13563} GUEST_LAG=2 LINES_EACH=0 \
    HOSTENV="WCLAB=$R/host/lab WCPRIVHIRES=1 WCPRIVFACE=CON_SA:33" GUESTENV="WCLAB=$R/guest1/lab WCPRIVHIRES=1 WCPRIVFACE=BOU_AA:-1" \
    "$ROOT/scripts/privnet.sh" ${HELLO_DUR:-50} "26:backspace,28:!privturn=ship:60:${HTURN:-6}$STEADY,${HSAY:-38}:!say=WELCOME_TO_TROY_HUNTER" \
    "26:backspace,27:!privgopilot=0:400,27.3:!privturn=ship:60:${HTURN:-6}$STEADY,${GSAY:-30}:!say=HELLO_THERE_HOST"
fi

if want duo; then
  # the host: the concourse, the dealer's Repair and Upgrade, its Shield Generator sold, a Tractor Beam bought, the pad
  H="$NEWPILOT,$(click 15 0.93 0.50),$(click 19 0.50 0.45),$(click 23 0.60 0.22),$(click 26.5 0.15 0.96)"
  H="$H,$(click 28 0.43 0.80),29.8:!button=0:1,30.1:!button=0:0,$(click 31 0.18 0.72),$(click 33 0.30 0.96)"
  for i in 0 1 2 3 4 5 6; do H="$H,$(click $((35 + i)) 0.43 0.80)"; done
  H="$H,$(click 43 0.18 0.72),$(click 45 0.04 0.29),$(click 48 0.39 0.08),$(click 51 0.15 0.45),$(click 55 0.45 0.60)"
  # in flight ~61: stopped, the tractor beam picked; turned to the guest; a line; then to the guest's pod, holding Enter
  H="$H,63:backspace,66:!privturn=ship:60:6$STEADY,74:!say=WELCOME_TO_TROY_HUNTER,79.5:w,80:!privturn=pod:40:24$STEADY"
  H="$H,81:equals,81.3:equals,81.6:equals,82:+enter,104:-enter"
  # the guest: the Commodity Exchange, three iron bought, the pad (later, to launch with the host)
  G="$NEWPILOT,$(click 15 0.93 0.50),$(click 19 0.90 0.50),$(click 23 0.25 0.40),$(click 25 0.18 0.22)"
  G="$G,27.8:!button=0:1,28.1:!button=0:0,28.8:!button=0:1,29.1:!button=0:0,$(click 30 0.50 0.96)"
  G="$G,$(click 48 0.15 0.45),$(click 53 0.45 0.60)"
  # in flight ~59: stopped, put 400 m from the host, turned to it; a line; the hold ejected
  G="$G,61:backspace,62:!privgopilot=0:400,62.3:!privturn=ship:60:6$STEADY,68:!say=HELLO_THERE_HOST,78:x"
  R=$OUT/duo; rm -rf "$R"; mkdir -p "$R/host/lab" "$R/guest1/lab"
  OUT=$R NOROUTE=1 PORT=${PORT:-13561} GUEST_LAG=2 LINES_EACH=0 \
    HOSTENV="WCLAB=$R/host/lab WCPRIVHIRES=1 WCPRIVFACE=CON_SA:33 WCNET_BOOTCLOCK=12:00:00" \
    GUESTENV="WCLAB=$R/guest1/lab WCPRIVHIRES=1 WCPRIVFACE=BOU_AA:-1 WCNET_BOOTCLOCK=12:00:00" \
    "$ROOT/scripts/privnet.sh" 112 "$H" "$G"
fi

if want fight; then
  # three pilots (privrun.sh's route, in flight ~22 s), the host and guest 1 recorded; seat n starts 2n s late, so its
  # key script's times are moved back by as much (everyone acts at the same moment): they gather 13.5 km out from Troy's
  # nav 4, enter its sphere together at 11 km (one owner, one pirate wing, extended for three), are put among the
  # ships, and each hunts the nearest pirate (the rig's fighter pilot: turned, led, guns held, missiles when lined up)
  NAV=${NAV:-4}; T0=${T0:-56}; LAG=2
  mk() {
    local d=$(( LAG * $1 ))
    at() { echo $(( $1 - d )); }
    local w=""; [ "$1" = 0 ] && [ -n "$WING" ] && w="$(at $((T0 + 3))):!privwing=$WING,"   # (a second after the sphere: put on the wing as it entered, the host's game left itself out of those present and the two games each gave nav 4 to the other)
    echo "$(at $((T0 - 8))):!privgonav=$NAV:$(( 13500 + 150 * $1 )),$(at $T0):!privgonav=$NAV:$(( 11000 + 150 * $1 )),$(at $((T0 + 2))):!privgonav=$NAV:$(( 900 + 300 * $1 )),$w$(at $((T0 + 3))):!privturn=hunt:90:60$STEADY"
  }
  R=$OUT/fight; rm -rf "$R"; mkdir -p "$R/host/lab" "$R/guest1/lab"
  OUT=$R PLAYERS=3 PORT=${PORT2:-13571} GUEST_LAG=$LAG LINES_EACH=0 GUEST2X="$(mk 2)" \
    HOSTENV="WCLAB=$R/host/lab WCPRIVHIRES=1 WCPRIVFACE=CON_SA:33" GUEST1ENV="WCLAB=$R/guest1/lab WCPRIVHIRES=1 WCPRIVFACE=BOU_AA:-1" \
    GUEST2ENV="WCPRIVHIRES=1 WCPRIVFACE=MIL_AA:33" "$ROOT/scripts/privnet.sh" ${FIGHT_DUR:-130} "$(mk 0)" "$(mk 1)"
fi

if want hires; then
  # one pilot: the Oxford save's Centurion (privsaves/OXFORD01.SAV) loaded and launched (in flight ~56 s), three pirate
  # Talons put 2-3 km ahead, the rig's fighter pilot after them; at each PAIRS instant both pictures: the window's
  # (ours, 640 x 400: !frame) and the game's own in video memory (320 x 200: !privvga); then the ` key: the space alone
  # (the cockpit as the game drew it), then off
  PAIRS=${PAIRS:-$(seq 60 0.5 99)}
  X="4:esc,7:!mouse=0.38:0.94,7.5:!button=0:1,7.8:!button=0:0,10:!mouse=0.31:0.405,10.5:!button=0:1,10.8:!button=0:0"
  X="$X,12:!mouse=0.31:0.345,12.5:!button=0:1,12.8:!button=0:0,15:!mouse=0.85:0.345,15.5:!button=0:1,15.8:!button=0:0"
  X="$X,50:!mouse=0.60:0.72,50.5:!button=0:1,50.8:!button=0:0"
  X="$X,58:!privspawn=TALNWIMP:TALPIR:PIR_DA:-120000:600000:20000,58.5:!privspawn=TALNWIMP:TALPIR:PIR_DA:150000:700000:-30000"
  X="$X,59:!privspawn=TALNTYPE:TALPIR:PIR_DA:0:800000:60000,60:!privturn=hunt:90:${HUNT:-60}"
  for t in $PAIRS; do X="$X,$t:!frame=h$t,$t:!privvga=g$t"; done
  X="$X,${LEVELS_AT:-100}:grave,$(awk -v a=${LEVELS_AT:-100} 'BEGIN{print a+2}'):!frame=level1,$(awk -v a=${LEVELS_AT:-100} 'BEGIN{print a+2}'):!privvga=level1g"
  X="$X,$(awk -v a=${LEVELS_AT:-100} 'BEGIN{print a+3}'):grave,$(awk -v a=${LEVELS_AT:-100} 'BEGIN{print a+5}'):!frame=level0"
  R=$OUT/${HIRES_NAME:-hires}; rm -rf "$R"; mkdir -p "$R/lab"
  OUT=$R COPY=1 NOROUTE=1 SAVE=$ROOT/privsaves/OXFORD01.SAV ENV="WCLAB=$R/lab WCPRIVHIRES=1 WCNET_BOOTCLOCK=12:00:00" \
    "$ROOT/scripts/privrun.sh" ${HIRES_DUR:-112} "$X" > /dev/null
fi

if want crew; then
  # a Galaxy crewed (scripts/privtests/crew.sh, the crew's own program): the host loads privsaves/GALAXY01.SAV (a Galaxy
  # docked at Oxford) and launches at 50 s; guest 1 registers a new pilot and clicks Launch at 62 s: taken to its pilot,
  # aboard in turret 1.  The pilot is put 4 km from Oxford's sphere 0 (the jump point: the rig's gunner fires only in a
  # jump area), three pirate Talons put round the ship, the pilot hunts them; the gunner is the soak's (aims at the
  # ship nearest its sight, fires when lined up)
  R=$OUT/crew; L=$OUT/crewlab; rm -rf "$R" "$L"; mkdir -p "$L/host" "$L/guest1"   # (crew.sh empties R itself)
  HX="58:!privgonav=0:4000,61:!privspawn=TALNWIMP:TALPIR:PIR_DA:-150000:-500000:30000"
  HX="$HX,61.5:!privspawn=TALNWIMP:TALPIR:PIR_DA:200000:-650000:-20000,62:!privspawn=TALNTYPE:TALPIR:PIR_DA:0:700000:80000"
  HX="$HX,63:g,64:!privturn=hunt:90:70$STEADY"   # (G: the pilot's guns on -- the save's Galaxy has them off)
  OUT=$R PLAYERS=2 SAVE=${CREWSAVE:-$ROOT/privsaves/GALAXY01.SAV} HOSTX="$HX" GUESTX="20:!privsoakgunner$GUNNER" \
    HOSTENV="WCLAB=$L/host WCPRIVHIRES=1 WCPRIVFACE=CON_SA:33" GUESTENV="WCLAB=$L/guest1 WCPRIVHIRES=1 WCPRIVFACE=BOU_AA:-1" \
    "$ROOT/scripts/privtests/crew.sh" ${CREW_DUR:-150}
fi

if want land; then
  # a new pilot launched from Achilles (privrun.sh's route, in flight ~22 s) and put back at its base sphere (1): the
  # landing scene at a mining base, both pictures (ours, the game's own) every half second through it
  X="26:!privgonav=1:0"
  for t in $(seq 26.5 0.5 40); do X="$X,$t:!frame=h$t,$t:!privvga=g$t"; done
  R=$OUT/land; rm -rf "$R"; mkdir -p "$R"
  OUT=$R COPY=1 ENV="WCPRIVHIRES=1 WCNET_BOOTCLOCK=12:00:00" "$ROOT/scripts/privrun.sh" 46 "$X" > /dev/null
fi

if want ships; then
  # the added ships: privsaves/STILETTO.SAV and DEMON.SAV loaded and launched (the pad's ship at 0.60, 0.72), the cockpit
  # seen from 58 s, a pirate put ahead for the target screen
  for ship in STILETTO DEMON; do
    X="4:esc,7:!mouse=0.38:0.94,7.5:!button=0:1,7.8:!button=0:0,10:!mouse=0.31:0.405,10.5:!button=0:1,10.8:!button=0:0"
    X="$X,12:!mouse=0.31:0.345,12.5:!button=0:1,12.8:!button=0:0,15:!mouse=0.85:0.345,15.5:!button=0:1,15.8:!button=0:0"
    X="$X,40:!frame=pad,50:!mouse=0.60:0.72,50.5:!button=0:1,50.8:!button=0:0,57:!privspawn=TALNWIMP:TALPIR:PIR_DA:0:500000:0"
    X="$X,58:!privturn=pirate:60:10,60:!frame=c60,62:!frame=c62,64:!frame=c64,66:!frame=c66"
    R=$OUT/ships/$ship; rm -rf "$R"; mkdir -p "$R"
    OUT=$R COPY=1 NOROUTE=1 SAVE=$ROOT/privsaves/$ship.SAV ENV="WCPRIVHIRES=1 WCNET_BOOTCLOCK=12:00:00" \
      "$ROOT/scripts/privrun.sh" 70 "$X" > /dev/null
  done
fi
