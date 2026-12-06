"""The Privateer post's diagrams and charts, drawn as inline SVG in the page's colours (both themes), and put into
index.html between <!-- fig:NAME --> and <!-- /fig:NAME --> (the text around them is never touched).

  python3 tools/figures.py [index.html]

The numbers are measurements: the arrow ramp and the near heap from capture.sh's `ramp` and `heap` runs (their logs'
lines, copied below), the frame rates and cycles from docs/privateer.md sections 19 and 21.
"""
import html, os, re, sys

ESC = html.escape


class Svg:
    def __init__(self, w, h, label, cls='dia', minw=None):
        self.w, self.h, self.label, self.cls, self.minw = w, h, label, cls, minw
        self.parts = []
        self.mid = 'm' + re.sub(r'\W', '', label)[:10] + str(len(label))

    def add(self, s): self.parts.append(s); return self

    def text(self, x, y, s, cls='t', anchor='start', lines=None, dy=17):
        a = '' if anchor == 'start' else ' text-anchor="%s"' % anchor
        if lines is None: lines = [s]
        if len(lines) == 1:
            return self.add('<text class="%s" x="%g" y="%g"%s>%s</text>' % (cls, x, y, a, ESC(lines[0])))
        spans = ''.join('<tspan x="%g" dy="%g">%s</tspan>' % (x, 0 if i == 0 else dy, ESC(l)) for i, l in enumerate(lines))
        return self.add('<text class="%s" x="%g" y="%g"%s>%s</text>' % (cls, x, y, a, spans))

    def box(self, x, y, w, h, cls='bx', rx=4):
        return self.add('<rect class="%s" x="%g" y="%g" width="%g" height="%g" rx="%g"/>' % (cls, x, y, w, h, rx))

    def line(self, x0, y0, x1, y1, cls='ln', arrow=False):
        m = ' marker-end="url(#%s)"' % self.mid if arrow else ''
        return self.add('<line class="%s" x1="%g" y1="%g" x2="%g" y2="%g"%s/>' % (cls, x0, y0, x1, y1, m))

    def path(self, d, cls='ln', arrow=False):
        m = ' marker-end="url(#%s)"' % self.mid if arrow else ''
        return self.add('<path class="%s" d="%s"%s/>' % (cls, d, m))

    def circle(self, x, y, r, cls='dot'):
        return self.add('<circle class="%s" cx="%g" cy="%g" r="%g"/>' % (cls, x, y, r))

    def render(self):
        style = ' style="min-width:%dpx"' % self.minw if self.minw else ''
        defs = ('<defs><marker id="%s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                'orient="auto-start-reverse"><path class="ah" d="M0,0 L10,5 L0,10 z"/></marker></defs>' % self.mid)
        return ('<svg class="%s" viewBox="0 0 %d %d" role="img" aria-label="%s"%s>%s%s</svg>'
                % (self.cls, self.w, self.h, ESC(self.label), style, defs, ''.join(self.parts)))


FIGS = {}


def fig(fn):
    FIGS[fn.__name__] = fn
    return fn


# ---------------------------------------------------------------------------------------------------------------- 01
@fig
def sector():
    s = Svg(720, 400, 'Four pilots in one room: two together at a nav point in Troy exchange their ships many times a '
                      'second; a third far off in Troy and a fourth in Oxford only say where they are', minw=560)
    # Troy
    s.add('<circle class="sys" cx="230" cy="170" r="140"/>').text(230, 22, 'Troy', 'th', 'middle')
    s.add('<circle class="nav" cx="180" cy="200" r="52"/>').text(180, 270, 'Nav 1 (12 km)', 'ts', 'middle')
    s.add('<circle class="sys" cx="590" cy="150" r="95"/>').text(590, 42, 'Oxford', 'th', 'middle')
    P = {'A': (160, 190), 'B': (205, 212), 'C': (300, 90), 'D': (600, 160)}
    # presence: every pair, thin
    names = list(P)
    for i in range(4):
        for j in range(i + 1, 4):
            (x0, y0), (x1, y1) = P[names[i]], P[names[j]]
            s.line(x0, y0, x1, y1, 'lnd')
    s.line(*P['A'], *P['B'], cls='lnthick')
    for n, (x, y) in P.items():
        s.circle(x, y, 11, 'pilot').text(x, y + 4.5, n, 'tpilot', 'middle')
    # legend
    s.line(40, 340, 80, 340, 'lnthick').text(92, 345, 'its ship 15 times a second, the ships its game runs 10 times a second:', 't')
    s.text(92, 363, 'only to pilots in the same system within 60 km', 'ts')
    s.line(40, 388, 80, 388, 'lnd').text(92, 393, 'presence, to everyone: at launch, landing, jump, autopilot, and every 15 s', 't')
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 02
@fig
def memory():
    s = Svg(720, 450, 'The program in memory: PRCD.EXE in the first 640 KB with its 64 KB data segment, the EMS window '
                      'at D000; the data segment enlarged: static data with the game\'s globals, the near heap with '
                      'about 17 KB free in flight, the 4 KB stack', minw=600)
    x, w, top, bot = 120, 150, 40, 400
    total = 0x100000
    def yy(a): return top + (bot - top) * a / total
    regions = [
        (0, 0x2A00, 'DOS', 'bx'),
        (0x2A00, 0x70ED0, 'PRCD.EXE: code, overlays', 'bx'),
        (0x70ED0, 0x80ED0, 'data segment', 'bxa'),
        (0x80ED0, 0xA0000, 'far heap', 'bx'),
        (0xA0000, 0xD0000, 'video, ROMs', 'bxdim'),
        (0xD0000, 0xE0000, 'EMS window', 'bxa'),
        (0xE0000, 0x100000, '', 'bxdim'),
    ]
    s.text(x, 24, '1 MB of DOS memory', 'th')
    for a, b, name, cls in regions:
        s.box(x, yy(a), w, yy(b) - yy(a), cls, 0)
        if name and yy(b) - yy(a) > 14:
            s.text(x + 8, (yy(a) + yy(b)) / 2 + 5, name, 't' if cls != 'bxdim' else 'ts')
    for a, lab in [(0, '0'), (0x70ED0, '70ED0'), (0xA0000, '640 KB  A0000'), (0xD0000, 'D0000'), (0x100000, '100000')]:
        s.text(x - 6, yy(a) + 4, lab, 'tm', 'end')
    # EMS pages
    s.text(x, bot + 24, 'EMS window: ship types, art, the AI\'s', 'ts')
    s.text(x, bot + 42, 'records, paged in from 16 MB', 'ts')
    # DGROUP enlarged
    X, W = 440, 220
    T, B = 40, 400
    def Y(a): return T + (B - T) * a / 0x10000
    s.text(X, 24, 'the data segment (64 KB)', 'th')
    s.path('M%g,%g L%g,%g M%g,%g L%g,%g' % (x + w, yy(0x70ED0), X, T, x + w, yy(0x80ED0), X, B), 'lnd')
    s.box(X, Y(0), W, Y(0x6C04) - Y(0), 'bx', 0)
    s.box(X, Y(0x6C04), W, Y(0xEFF6) - Y(0x6C04), 'bxa', 0)
    s.box(X, Y(0xEFF6), W, Y(0x10000) - Y(0xEFF6), 'bx', 0)
    s.text(X + 10, Y(0) + 22, 'static data: the game\'s globals', 't')
    for i, (a, lab) in enumerate([(0x655A, 'ds:655A credits'), (0x66B4, 'ds:66B4 the player\'s ship'),
                                  (0x66C2, 'ds:66C2 the nav spheres'), (0x66CE, 'ds:66CE the scene\'s objects')]):
        s.text(X + 18, Y(0) + 46 + 18 * i, lab, 'tm')
    s.text(X + 10, Y(0x6C04) + 24, 'the near heap: 33.8 KB', 't')
    s.text(X + 10, Y(0x6C04) + 44, 'ships, bolts, the AI\'s pilots,', 'ts')
    s.text(X + 10, Y(0x6C04) + 61, 'comm lines, cargo: ~17 KB free', 'ts')
    s.text(X + 10, Y(0x6C04) + 78, 'as a flight begins', 'ts')
    s.text(X + 10, Y(0xEFF6) + 17, 'the stack: 4 KB', 't')
    for a, lab in [(0, '0000'), (0x6C04, '6C04'), (0xEFF6, 'EFF6'), (0x10000, 'FFFF')]:
        s.text(X + W + 6, Y(a) + 4, lab, 'tm')
    return s.render()


@fig
def call():
    s = Svg(720, 360, 'A call into the game from the frame hook: the registers kept, the arguments pushed with a return '
                      'to the hook itself, the game\'s own spawn routine run, and the frame let go on', minw=600)
    L, R = 150, 520
    s.text(L, 24, 'the game', 'th', 'middle').text(R, 24, 'our layer (in the emulator)', 'th', 'middle')
    s.line(L, 34, L, 350, 'lnlane').line(R, 34, R, 350, 'lnlane')
    steps = [
        ('g', 58, ['seg088:0B2E: the player\'s controls,', 'once a frame']),
        ('r', 118, ['registers kept; the arguments written', 'on the game\'s stack; the return address', '= seg088:0B2E itself']),
        ('g', 200, ['seg099:0074 place(type, cast, appearance,', 'position, attitude): the type loaded, the', 'ship built, added to the scene']),
        ('r', 282, ['back at seg088:0B2E: the new ship taken', 'from AX, registers given back']),
        ('g', 336, ['the frame goes on as if nothing happened']),
    ]
    prev = None
    for side, y, lines in steps:
        cx = L if side == 'g' else R
        bw, bh = 300, 18 * len(lines) + 14
        s.box(cx - bw / 2, y - 12, bw, bh, 'bxa' if side == 'r' else 'bx')
        s.text(cx - bw / 2 + 10, y + 6, None, 't', lines=lines, dy=18)
        if prev:
            px, py = prev
            s.line(px + (150 if px == L else -150), py, cx + (-150 if cx == R else 150), y - 2, 'ln', True)
        prev = (cx, y + bh - 14)
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 03
@fig
def rings():
    s = Svg(720, 330, 'Distances around a pilot: another pilot\'s ship is made in our game within 30 km and parked far '
                      'off past 40 km; ship states are sent within 60 km; beyond that only presence', minw=560)
    cx, cy, k = 200, 165, 2.4
    for r, cls, lab in [(60, 'ringc', '60 km'), (40, 'ringb', '40 km'), (30, 'ringa', '30 km')]:
        s.circle(cx, cy, r * k, cls)
        s.text(cx, cy - r * k + 15, lab, 'tmb', 'middle')
    s.circle(cx, cy, 15, 'pilot').text(cx, cy + 4, 'you', 'tpilotsm', 'middle')
    for d, ang, n in [(18, 200, 'B'), (35, 330, 'C'), (50, 30, 'D'), (68, 120, 'E')]:
        import math
        x, y = cx + d * k * math.cos(math.radians(ang)), cy + d * k * math.sin(math.radians(ang))
        s.circle(x, y, 9, 'pilot' if d < 60 else 'pilotdim').text(x, y + 4, n, 'tpilotsm', 'middle')
    X = 400
    rows = [('B', '18 km', 'a ship in your game, placed every frame'),
            ('C', '35 km', 'kept if it was made; made again only inside 30'),
            ('D', '50 km', 'parked far away; its state still comes'),
            ('E', '68 km', 'presence only: where it is, every 15 s')]
    for i, (n, d, what) in enumerate(rows):
        y = 70 + 52 * i
        s.circle(X + 9, y - 5, 9, 'pilot' if n != 'E' else 'pilotdim').text(X + 9, y - 1, n, 'tpilotsm', 'middle')
        s.text(X + 28, y, d, 'th').text(X + 28, y + 18, what, 'ts')
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 04
@fig
def wing():
    s = Svg(720, 250, 'A pirate wing about to spawn in the owner\'s game with three pilots present: its list of two ships '
                      'replaced by a list of three from the game\'s own allocator; the game then makes all three as its own', minw=600)
    def wingbox(x, title, n, extra):
        s.text(x, 26, title, 'th')
        s.box(x, 40, 280, 190, 'bx')
        s.text(x + 14, 66, 'the wing', 't').text(x + 14, 88, '+0x53  count', 'tm').text(x + 150, 88, str(n), 'th')
        s.text(x + 14, 110, '+0x3B  ships (near list)', 'tm')
        for i in range(n):
            cls = 'bxa' if i >= n - extra else 'bx2'
            s.box(x + 14 + 62 * i, 124, 54, 36, cls)
            s.text(x + 41 + 62 * i, 147, 'TALON' if i < n - extra else '+1', 'tsm', 'middle')
        s.text(x + 14, 186, 'cast PIR, formation, orders:', 'ts')
        s.text(x + 14, 204, 'the encounter\'s script', 'ts')
    wingbox(30, 'as the game has it', 2, 0)
    s.line(318, 140, 392, 140, 'lna', True)
    s.text(355, 128, 'more pilots', 'tsm', 'middle')
    wingbox(400, 'three pilots present', 3, 1)
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 05
@fig
def hits():
    s = Svg(720, 380, 'A hit told by the shooter: the guest\'s bolt hits its copy of the host\'s pirate; the hit goes '
                      'to the host, whose game applies it with its own calls and reports the pirate to everyone; a '
                      'first hit also turns the pirate on the guest', minw=620)
    lanes = [(110, 'guest (the shooter)'), (360, 'host (flies the pirate)'), (610, 'a third pilot')]
    for x, t in lanes:
        s.text(x, 24, t, 'th', 'middle').line(x, 34, x, 372, 'lnlane')
    def note(x, y, lines, cls='bx'):
        w = 210
        s.box(x - w / 2, y - 14, w, 18 * len(lines) + 12, cls)
        s.text(x - w / 2 + 9, y + 3, None, 'ts', lines=lines, dy=18)
    note(110, 64, ['its bolt hits its copy', 'of the pirate (no harm there)'])
    s.line(216, 80, 254, 108, 'lna', True).text(235, 84, 'hit', 'tsm', 'middle')
    note(360, 116, ['quadrant, damage: the game\'s', 'own calls: shields, armour,', 'then whether it dies'], 'bxa')
    note(360, 202, ['a first hit: the game\'s own', 'target setter points the', 'pirate at the guest'], 'bxa')
    s.line(254, 300, 218, 300, 'lna', True)
    s.line(466, 300, 502, 300, 'lna', True)
    note(360, 292, ['its ships 10 times a second:', 'place, armour, alive'])
    note(110, 318, ['the pirate\'s copy: its', 'armour, its explosion'])
    note(610, 318, ['the pirate\'s copy: its', 'armour, its explosion'])
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 07
# capture.sh heap: merchants added one by one beside a pilot at Achilles (the log's line every 3 s: ships in the
# scene, free bytes)
HEAP = [(3, 17230), (4, 16558), (5, 16058), (6, 15558), (7, 15058), (8, 14558), (9, 14058), (10, 13558), (11, 13058),
        (12, 12558), (13, 12058), (14, 11558), (15, 11058), (16, 10558), (17, 10058), (18, 9558), (19, 9058),
        (20, 8558), (21, 8058), (22, 7412), (23, 7058), (24, 6558), (25, 6058)]


@fig
def heap():
    s = Svg(720, 360, 'Free bytes in the game\'s near heap as merchants are added one by one: from 17,230 with 3 ships '
                      'to 6,058 with 25, about 500 bytes a ship; the governor makes no more below about 8,600 and gives '
                      'back below 6,000', 'chart', minw=560)
    L, R, T, B = 70, 690, 24, 300
    def X(n): return L + (R - L) * (n - 2) / (26 - 2)
    def Y(v): return B - (B - T) * v / 18000
    for v in range(0, 18001, 3000):
        s.line(L, Y(v), R, Y(v), 'grid').text(L - 8, Y(v) + 4, '{:,}'.format(v), 'tick', 'end')
    for n in range(3, 26, 2):
        s.text(X(n), B + 20, str(n), 'tick', 'middle')
    s.text((L + R) / 2, B + 44, 'ships in the scene (the pilot, 2 of the nav point\'s, then 1 more every 3 s)', 'lab', 'middle')
    s.line(L, Y(8600), R, Y(8600), 'ref').text(L + 8, Y(8600) - 7, 'the governor makes no more ships of ours below this', 'lab')
    s.line(L, Y(6000), R, Y(6000), 'ref').text(L + 8, Y(6000) + 17, 'and gives them back below this', 'lab')
    pts = ' '.join('%g,%g' % (X(n), Y(v)) for n, v in HEAP)
    s.add('<polyline class="line s1" points="%s"/>' % pts)
    for n, v in HEAP:
        s.add('<circle class="pt s1" cx="%g" cy="%g" r="4"><title>%d ships: %s bytes free</title></circle>'
              % (X(n), Y(v), n, '{:,}'.format(v)))
    s.text(X(3) + 8, Y(17230) - 10, '17,230 free', 'val')
    s.text(X(25), Y(6058) - 12, '6,058', 'val', 'middle')
    s.text(X(3), Y(2600), 'about 500 bytes a merchant at peace; a fighting ship about 1 KB;', 'lab')
    s.text(X(3), Y(2600) + 18, 'at 0 the game stops: its error 1303', 'lab')
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 08
@fig
def mesh():
    s = Svg(720, 300, 'Two rooms of five: a star, where every message goes through the host and the room ends when the '
                      'host leaves; and the open room, where every pilot links to every other and the lowest seat '
                      'present decides the nav points\' owners', minw=600)
    import math
    def ring(cx, cy, r, n):
        return [(cx + r * math.cos(math.radians(-90 + 360 * i / n)), cy + r * math.sin(math.radians(-90 + 360 * i / n)))
                for i in range(n)]
    s.text(170, 26, 'the first rooms: a star', 'th', 'middle')
    hub, others = (170, 150), ring(170, 150, 90, 4)
    for p in others: s.line(*hub, *p, 'lnthick')
    s.circle(*hub, 16, 'pilot').text(hub[0], hub[1] + 5, '0', 'tpilot', 'middle')
    for i, p in enumerate(others):
        s.circle(*p, 16, 'pilot').text(p[0], p[1] + 5, str(i + 1), 'tpilot', 'middle')
    s.text(170, 272, 'the host relays everything and decides;', 'ts', 'middle')
    s.text(170, 290, 'when it leaves, the room is closed', 'ts', 'middle')
    s.text(530, 26, 'an open room: a mesh', 'th', 'middle')
    pts = ring(530, 150, 90, 5)
    for i in range(5):
        for j in range(i + 1, 5):
            s.line(*pts[i], *pts[j], 'ln')
    seats = [3, 7, 12, 20, 31]
    for i, p in enumerate(pts):
        s.circle(*p, 16, 'pilotdecider' if i == 0 else 'pilot').text(p[0], p[1] + 5, str(seats[i]), 'tpilot', 'middle')
    s.text(530, 272, 'nobody relays; the lowest seat present (3)', 'ts', 'middle')
    s.text(530, 290, 'decides the owners; anyone may leave', 'ts', 'middle')
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 09
@fig
def crew():
    s = Svg(720, 380, 'A gunner\'s launch and landing: as its game writes its own ship file the pilot\'s is put in its '
                      'place, so it flies the pilot\'s ship; at the landing the game\'s rebuild of the ship is turned '
                      'into a load of the gunner\'s own file', minw=620)
    L, R = 170, 530
    s.text(L, 24, 'the gunner\'s game', 'th', 'middle').text(R, 24, 'our layer', 'th', 'middle')
    s.line(L, 34, L, 372, 'lnlane').line(R, 34, R, 372, 'lnlane')
    def note(x, y, lines, cls='bx'):
        w = 300
        s.box(x - w / 2, y - 14, w, 18 * len(lines) + 12, cls)
        s.text(x - w / 2 + 10, y + 3, None, 't', lines=lines, dy=18)
    note(L, 62, ['Launch: the game writes PLAYTYPE.IFF,', 'its own ship (guns, shields, credits)'])
    note(R, 120, ['its own file kept; the hull byte and', 'the base made the pilot\'s; the pilot\'s', 'file written in its place'], 'bxa')
    note(L, 196, ['the flight reads the file:', 'the pilot\'s exact ship, every gun'])
    s.line(L + 150, 74, R - 150, 116, 'lna', True)
    s.line(R - 150, 150, L + 150, 192, 'lna', True)
    note(L, 272, ['the game rebuilds the base\'s ship', 'from the ship just flown (and its hold)'])
    note(R, 336, ['turned into a load of the gunner\'s own', 'file: its own ship and credits back'], 'bxa')
    s.line(L + 150, 286, R - 150, 330, 'lna', True)
    return s.render()


# ---------------------------------------------------------------------------------------------------------------- 11
@fig
def cycles():
    s = Svg(720, 150, 'One frame\'s emulated cycles at the page\'s speed, 1,051,000: 704,000 of them spent waiting on '
                    'an empty joystick port', 'chart', minw=520)
    L, R = 20, 700
    tot, port = 1051000, 704000
    xp = L + (R - L) * port / tot
    s.add('<rect class="bar s3" x="%g" y="40" width="%g" height="44" rx="4"/>' % (L, xp - L - 1))
    s.add('<rect class="bar s1" x="%g" y="40" width="%g" height="44" rx="4"/>' % (xp + 1, R - xp - 1))
    s.text(L + 10, 67, 'reading an empty joystick port: 704,000 (67%)', 'val in')
    s.text(xp + 10, 67, 'the rest: 347,000', 'val in')
    s.text(L, 26, 'one frame at the page\'s 30,000 cycles a millisecond: 1,051,000 cycles', 'lab')
    s.text(L, 116, 'The game asks the port for a stick 16,383 times a frame when there is none: its timeout,', 'ts')
    s.text(L, 134, 'never calibrated, because no stick was found at the start.', 'ts')
    return s.render()


FPS = [('one pilot, a fight', 21.7, 21.7, 28.57, 28.57),
       ('eight pilots together', 17.2, 19.8, 25.6, 27.9)]


@fig
def fps():
    s = Svg(720, 250, 'Frames a second before and after the empty port fix: one pilot in a fight 21.7 to 28.57; eight '
                      'pilots together 17.2 to 19.8 before, 25.6 to 27.9 after; the game\'s own cap is 28.57',
            'chart', minw=520)
    L, R, T = 190, 690, 40
    def X(v): return L + (R - L) * v / 30
    for v in range(0, 31, 5):
        s.line(X(v), T - 6, X(v), 214, 'grid').text(X(v), 232, str(v), 'tick', 'middle')
    s.line(X(28.57), T - 14, X(28.57), 214, 'ref').text(X(28.57) - 4, T - 18, 'the game\'s cap, 28.57', 'lab', 'end')
    for i, (name, a0, a1, b0, b1) in enumerate(FPS):
        y = T + 12 + 86 * i
        s.text(L - 12, y + 30, name, 'lab', 'end')
        for j, (v0, v1, cls, lab) in enumerate([(a0, a1, 's3', 'the game\'s port read'), (b0, b1, 's1', 'fixed')]):
            yy = y + 30 * j
            s.add('<rect class="bar %s" x="%g" y="%g" width="%g" height="24" rx="4"><title>%s, %s: %s</title></rect>'
                  % (cls, L, yy, X(v1) - L, ESC(name), lab, ('%g' % v0 if v0 == v1 else '%g-%g' % (v0, v1))))
            if v0 != v1:
                s.add('<rect class="bartip %s" x="%g" y="%g" width="%g" height="24"/>' % (cls, X(v0), yy, X(v1) - X(v0)))
            s.text(X(v1) - 8, yy + 17, ('%g' % v0 if v0 == v1 else '%g-%g' % (v0, v1)), 'val in', 'end')
    s.add('<rect class="bar s3" x="%g" y="244" width="12" height="0"/>' % L)
    return s.render() + legend([('s3', 'the game\'s port read'), ('s1', 'with the fix')])


def legend(items):
    return ('<div class="legend">' + ''.join('<span><i class="%s"></i>%s</span>' % (c, ESC(t)) for c, t in items)
            + '</div>')


# ---------------------------------------------------------------------------------------------------------------- 12
# capture.sh ramp: Right held 0.6 s at 28.6 frames a second, the control record's yaw each frame (the log's "arrows"
# lines: ours, and the game's own in brackets)
RAMP_OURS = [28, 28, 56, 85, 113, 142, 170, 199, 227, 256, 256, 256, 256, 256, 256, 256, 256]
RAMP_GAME = [256] * 17


@fig
def ramp():
    s = Svg(720, 330, 'An arrow held for 0.6 seconds, the turn asked each frame: the game asks the full rate from the '
                      'first frame; ours starts at a ninth and reaches it on the tenth frame', 'chart', minw=520)
    L, R, T, B = 60, 690, 30, 260
    n = len(RAMP_OURS)
    def X(i): return L + (R - L) * i / (n - 1)
    def Y(v): return B - (B - T) * v / 256
    s.add('<rect class="tapband" x="%g" y="%g" width="%g" height="%g"/>' % (X(0) - 6, T - 4, X(3) - X(0) + 12, B - T + 8))
    s.text(X(1.5), B - 8, 'a tap', 'lab', 'middle')
    for v in (0, 64, 128, 192, 256):
        s.line(L, Y(v), R, Y(v), 'grid').text(L - 8, Y(v) + 4, '%d%%' % round(100 * v / 256), 'tick', 'end')
    for i in range(0, n, 2):
        s.text(X(i), B + 20, str(i + 1), 'tick', 'middle')
    s.text((L + R) / 2, B + 44, 'frame (35 ms each) since the key went down', 'lab', 'middle')
    for data, cls, title in [(RAMP_GAME, 's3', 'the game'), (RAMP_OURS, 's1', 'ramped')]:
        pts = ' '.join('%g,%g' % (X(i), Y(v)) for i, v in enumerate(data))
        s.add('<polyline class="line %s" points="%s"/>' % (cls, pts))
        for i, v in enumerate(data):
            s.add('<circle class="pt %s" cx="%g" cy="%g" r="4"><title>%s, frame %d: %d of 256</title></circle>'
                  % (cls, X(i), Y(v), title, i + 1, v))
    s.text(X(4) + 6, Y(256) + 22, 'the game: full at once', 'lab')
    s.text(X(5) + 12, Y(142) + 22, 'ramped: a ninth more every 37 ms', 'lab')
    return s.render() + legend([('s3', 'the game\'s own arrows'), ('s1', 'ramped, as Wing Commander\'s')])


@fig
def crash():
    s = Svg(720, 470, 'The crash after a jump: the comm menu borrows a contact\'s message list; the jump frees the '
                      'contact\'s comm data; on arrival the menu draws from the freed record and the memory manager '
                      'stops the game. The fix drops the menu\'s list when the game lets go of the contact', minw=620)
    L, R = 190, 540
    def note(x, y, lines, cls='bx', w=320):
        s.box(x - w / 2, y - 14, w, 18 * len(lines) + 12, cls)
        s.text(x - w / 2 + 10, y + 3, None, 't', lines=lines, dy=18)
    s.text(L, 24, 'the game as it was', 'th', 'middle').text(R, 24, 'with the fix', 'th', 'middle')
    note(L, 56, ['the comm menu (ovr360) lists the', 'contacts; +0x14 points at the chosen', 'one\'s message list, borrowed'])
    s.line(L, 112, L, 136, 'ln', True)
    note(L, 152, ['J: the jump frees the contacts\'', 'comm data; the menu keeps its pointer'])
    s.line(L, 190, L, 214, 'ln', True)
    note(L, 230, ['arrival: the menu draws its text box', '(ovr362) from that list (ovr348)'])
    s.line(L, 268, L, 292, 'ln', True)
    note(L, 308, ['the record is someone else\'s now:', 'Origin\'s memory manager (seg134)', 'finds a handler not attached'])
    s.line(L, 364, L, 388, 'ln', True)
    note(L, 404, ['error 0403 / 0404: back to DOS,', 'about one jump in fifty'], 'bxbad')
    note(R, 152, ['every place the game lets go of a', 'contact: a death (seg083:00AD), a', 'forgetting (0121), a replacement (01AF)'], 'bxa')
    s.line(R, 208, R, 232, 'ln', True)
    note(R, 248, ['the menu\'s list dropped with it:', 'nothing left to draw from'], 'bxa')
    s.line(R, 286, R, 310, 'ln', True)
    note(R, 326, ['an hour of jumping: 411 jumps,', '0 errors'], 'bxgood')
    s.path('M%g,%g C%g,%g %g,%g %g,%g' % (L + 160, 158, L + 175, 158, R - 175, 158, R - 160, 158), 'lna', True)
    return s.render()


def build(path):
    page = open(path).read()
    for name, fn in FIGS.items():
        pat = re.compile(r'(<!-- fig:%s -->)(.*?)(<!-- /fig:%s -->)' % (name, name), re.S)
        if not pat.search(page):
            print('no place for', name); continue
        page = pat.sub(lambda m: m.group(1) + '\n' + fn() + '\n' + m.group(3), page)
    open(path, 'w').write(page)


if __name__ == '__main__':
    build(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'index.html'))
