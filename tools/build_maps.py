#!/usr/bin/env python3
"""Build, validate and preview the Frag Yard maps. Standard library only.

Usage:  python3 -I tools/build_maps.py
Writes: maps/<id>.json, assets/maps/<id>.png and maps/index.json.
To add a text map, see docs/MAPS.md.

Maps have open edges: no outer walls. Falling off the bottom kills.
Design the left half (and the centre); mirror() copies it to the right.
"""
import json, math, os, re, struct, sys, zlib
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from content_catalog import gun_catalog

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE = 16
SOLID, ONEWAY, PAD, TELE, LIFT, LASER, EMPTY = "#", "=", "^", "T", "L", "X", "."
TERRAIN = (SOLID, ONEWAY, PAD, TELE, LIFT, LASER)
SPAWNS = "SRB"
SUPPLIES = "HNFOCE"


def noise(x, seed):
    """Smooth repeatable value in -1..1."""
    return 0.6 * math.sin(x * 0.37 + seed * 1.7) + 0.4 * math.sin(x * 0.91 + seed * 4.3)


class Grid:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.g = [[EMPTY] * w for _ in range(h)]

    def rect(self, x, y, w, h, ch=SOLID):
        for j in range(max(0, y), min(self.h, y + h)):
            for i in range(max(0, x), min(self.w, x + w)):
                self.g[j][i] = ch

    def clear(self, x, y, w, h):
        self.rect(x, y, w, h, EMPTY)

    def ledge(self, x, y, w):
        self.rect(x, y, w, 1, ONEWAY)

    def column(self, ch, x, y0, y1, w=1):
        """Fill only empty cells: used for lifts and laser gates."""
        for y in range(y0, y1 + 1):
            for i in range(x, x + w):
                if self.g[y][i] == EMPTY:
                    self.g[y][i] = ch

    def island(self, cx, top, half, depth, seed=0, rough=1):
        """Floating rock: gently uneven top, ragged tapered underside."""
        for x in range(self.w):
            u = abs(x - cx) / (half + 0.5)
            if u >= 1:
                continue
            surface = top + round(noise(abs(x - cx), seed) * rough * 0.8)
            thick = max(1, round(depth * (1 - u ** 1.7) + noise(abs(x - cx) * 2.3, seed + 9) * 1.4))
            self.rect(x, surface, 1, thick)

    def ground(self, points, thick, seed=0, rough=1):
        """A ridge following (x, y) control points."""
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            for x in range(x0, x1 + 1):
                t = (x - x0) / max(1, x1 - x0)
                y = round(y0 + (y1 - y0) * t + noise(x, seed) * rough * 0.7)
                edge = min(x - points[0][0], points[-1][0] - x)
                deep = max(2, min(thick, 2 + edge) + round(noise(x * 2.1, seed + 5) * 1.5))
                self.rect(x, y, 1, deep)

    def flat(self, x, y, w, clearance=5, depth=3):
        """Level a floor at row y and clear the air above it."""
        self.clear(x, y - clearance, w, clearance)
        self.rect(x, y, w, depth)

    def cave(self, cx, cy, rx, ry):
        for y in range(self.h):
            for x in range(self.w):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                    self.g[y][x] = EMPTY

    def fits(self, x, y):
        """A standing player covers one column and three rows, (x, y) being the bottom one."""
        return 0 <= x < self.w and y - 2 >= 0 and y < self.h and all(self.g[y - k][x] != SOLID for k in range(3))

    def put(self, ch, x, from_y):
        """Drop a marker from row from_y onto the first floor below it."""
        for y in range(from_y, self.h - 1):
            if self.g[y][x] == EMPTY and self.g[y + 1][x] in (SOLID, ONEWAY) and self.fits(x, y):
                self.g[y][x] = ch
                return y
        raise ValueError(f"no floor for {ch} in column {x} below row {from_y}")

    def pad(self, x, from_y):
        y = self.put(PAD, x, from_y)
        if x + 1 < self.w and self.g[y][x + 1] == EMPTY and self.g[y + 1][x + 1] == SOLID:
            self.g[y][x + 1] = PAD

    def mirror(self):
        swap = {"R": "B", "B": "R"}
        for row in self.g:
            for x in range(self.w // 2):
                row[self.w - 1 - x] = swap.get(row[x], row[x])

    def rows(self):
        return ["".join(r) for r in self.g]


def foundry():
    """Two fortified home islands, a hollow central mountain, a ring of sky rocks."""
    m = Grid(128, 64)
    m.island(19, 45, 17, 13, seed=1)                  # home island
    m.island(63.5, 41, 21, 20, seed=2, rough=2)       # central mountain
    m.island(37, 28, 7, 5, seed=3)
    m.island(14, 20, 9, 5, seed=4)
    m.island(50, 15, 6, 4, seed=5)
    m.island(63.5, 26, 8, 4, seed=6, rough=0)
    m.island(33, 58, 6, 4, seed=7)
    m.flat(7, 45, 20, clearance=9)                    # bunker
    m.rect(7, 37, 18, 2)
    m.rect(7, 39, 2, 3)
    m.rect(24, 39, 1, 3)
    m.ledge(12, 41, 8)
    m.clear(36, 47, 56, 4)                            # tunnel through the mountain
    m.rect(42, 51, 44, 2)
    m.cave(63.5, 49, 9, 5)
    m.flat(57, 53, 14, clearance=1, depth=2)
    m.cave(52, 45, 3, 4)                              # shaft from tunnel to surface
    m.ledge(49, 45, 7)
    m.ledge(24, 33, 7)
    m.ledge(5, 31, 7)
    m.ledge(41, 21, 5)
    m.ledge(24, 14, 7)
    m.ledge(60, 9, 8)
    for x, y in ((10, 41), (14, 42), (21, 41), (4, 36), (10, 12), (18, 12)):
        m.put("R", x, y)
    m.put("4", 17, 33)
    m.put("1", 33, 50)
    m.put("7", 37, 20)
    m.put("2", 50, 8)
    m.put("H", 13, 12)
    m.put("N", 28, 28)
    m.put("F", 8, 26)
    m.put("C", 27, 8)
    m.put("E", 6, 12)
    m.put("S", 41, 16)
    m.put("S", 46, 33)
    m.put("S", 29, 8)
    m.pad(30, 36)
    m.pad(36, 50)
    m.put(TELE, 3, 36)                                # home islands link to each other
    m.column(LIFT, 38, 38, 55, w=2)                   # tractor beam up the gap
    m.column(LASER, 46, 47, 50)                       # gate in the tunnel
    m.mirror()
    m.put("5", 63, 18)                                # laser gun on the middle sky rock
    m.put("3", 63, 33)                                # rocket on the summit
    m.put("O", 66, 33)                                # overdrive core beside it
    m.put("6", 63, 49)                                # flamer deep in the tunnel
    m.put("H", 60, 49)
    m.put("N", 63, 3)
    return m


def reactor_shaft():
    """A tall broken reactor open to sky and void. Height is power, fuel is life."""
    m = Grid(72, 88)
    m.rect(32, 30, 8, 44)                             # reactor column
    m.cave(36, 42, 3, 4)
    m.cave(36, 62, 3, 4)
    m.clear(28, 41, 16, 4)                            # corridors through the column
    m.clear(28, 61, 16, 4)
    m.rect(28, 45, 16, 2)
    m.rect(28, 65, 16, 2)
    m.island(35.5, 76, 14, 9, seed=11, rough=0)
    m.island(11, 72, 8, 6, seed=12)
    m.island(19, 58, 7, 4, seed=13)
    m.island(7, 47, 6, 5, seed=14)
    m.island(18, 34, 8, 4, seed=15)
    m.island(8, 22, 6, 4, seed=16)
    m.island(35.5, 20, 9, 5, seed=17, rough=0)
    m.island(20, 11, 5, 3, seed=18)
    m.ledge(22, 68, 7)
    m.ledge(3, 62, 6)
    m.ledge(22, 51, 6)
    m.ledge(25, 30, 7)
    m.ledge(16, 43, 8)
    m.ledge(3, 34, 6)
    m.ledge(18, 24, 7)
    m.ledge(31, 8, 10)
    for x, y in ((8, 65), (14, 65), (18, 52), (6, 40), (15, 28), (8, 16)):
        m.put("R", x, y)
    m.put("4", 24, 70)
    m.put("1", 21, 52)
    m.put("N", 6, 58)
    m.put("7", 20, 41)
    m.put("H", 20, 28)
    m.put("F", 5, 58)
    m.put("C", 21, 5)
    m.put("E", 23, 48)
    m.put("S", 5, 30)
    m.put("S", 19, 5)
    m.put("S", 25, 70)
    m.pad(5, 65)
    m.pad(28, 70)
    m.pad(22, 29)
    m.put(TELE, 4, 42)                                # side rocks link across the shaft
    m.column(LIFT, 26, 52, 74, w=2)                   # tractor beam beside the column
    m.column(LASER, 29, 41, 44)                       # gates on the upper corridor
    m.column(LASER, 29, 61, 64)
    m.mirror()
    m.put("2", 35, 14)                                # sniper on the crown
    m.put("5", 35, 3)
    m.put("3", 35, 43)
    m.put("6", 35, 63)
    m.put("O", 38, 14)
    m.put("H", 35, 25)
    return m


def alien_ridge():
    """A wide broken ridge: hills, chasms, caves below and rocks drifting above."""
    m = Grid(176, 60)
    m.ground([(6, 40), (22, 38), (34, 43), (42, 43)], 14, seed=21)
    m.ground([(49, 46), (58, 40), (66, 40), (73, 47)], 12, seed=22)
    m.ground([(79, 44), (87, 34), (88, 34)], 20, seed=23)
    m.flat(8, 40, 16, clearance=7)
    m.clear(12, 44, 28, 4)                            # home cave
    m.rect(12, 48, 28, 2)
    m.clear(14, 38, 4, 8)
    m.cave(62, 47, 6, 3)
    m.rect(55, 50, 15, 2)
    m.clear(66, 46, 12, 4)                            # cave opens into the chasm
    m.clear(78, 46, 20, 4)                            # tunnel under the summit
    m.rect(78, 50, 20, 3)
    m.island(24, 24, 8, 4, seed=24)
    m.island(46, 30, 5, 3, seed=25)
    m.island(60, 19, 8, 4, seed=26)
    m.island(87.5, 18, 8, 4, seed=27, rough=0)
    m.island(9, 12, 6, 3, seed=28)
    m.island(76, 56, 4, 3, seed=29)
    m.island(45, 54, 4, 3, seed=30)
    m.ledge(5, 30, 8)
    m.ledge(33, 33, 7)
    m.ledge(35, 16, 8)
    m.ledge(70, 29, 8)
    m.ledge(72, 11, 7)
    m.ledge(40, 39, 8)
    for x, y in ((8, 33), (11, 33), (20, 33), (30, 33), (8, 6), (22, 16)):
        m.put("R", x, y)
    m.put("4", 26, 45)
    m.put("1", 62, 33)
    m.put("2", 60, 12)
    m.put("7", 46, 24)
    m.put("N", 36, 10)
    m.put("H", 62, 47)
    m.put("H", 25, 18)
    m.put("F", 66, 46)
    m.put("C", 38, 10)
    m.put("E", 73, 23)
    m.put("S", 53, 34)
    m.put("S", 74, 5)
    m.put("S", 76, 50)
    m.pad(36, 36)
    m.pad(44, 50)
    m.pad(71, 40)
    m.put(TELE, 11, 6)                                # far sky rocks link to each other
    m.column(LIFT, 47, 33, 55, w=2)                   # tractor beam out of the chasm
    m.column(LASER, 21, 44, 47)                       # gate in the home cave
    m.column(LASER, 81, 46, 49)                       # gate in the summit tunnel
    m.mirror()
    m.put("3", 87, 26)
    m.put("O", 90, 26)
    m.put("5", 87, 10)
    m.put("6", 87, 47)
    m.put("H", 84, 10)
    return m


def catacombs():
    """One great block of sandstone, hollowed into galleries around a sunlit hall."""
    m = Grid(112, 64)
    for x in range(6, 56):
        edge = x - 6
        top = 16 + round(noise(x, 41) * 2) + max(0, 6 - edge)
        bottom = 52 + round(noise(x * 1.4, 43) * 2) - max(0, 10 - edge)
        m.rect(x, top, 1, bottom - top)
    m.clear(4, 23, 36, 5)                             # upper gallery, open to the sides
    m.rect(4, 28, 14, 2)
    m.clear(3, 40, 52, 5)                             # long lower tunnel
    m.rect(3, 45, 20, 2)
    m.cave(55.5, 32, 15, 9)                           # the great hall
    m.cave(25, 34, 7, 8)                              # west chamber joins the two levels
    m.clear(40, 12, 4, 28)                            # shaft from the surface
    m.clear(52, 10, 4, 18)                            # skylight over the hall
    m.rect(23, 45, 33, 2)
    m.rect(51, 34, 5, 2)                              # altar in the middle of the hall
    m.ledge(45, 29, 5)
    m.ledge(41, 37, 6)
    m.ledge(19, 35, 8)
    m.ledge(28, 31, 5)
    m.ledge(40, 22, 4)
    m.island(17, 7, 6, 3, seed=44)                    # rocks outside, above the roof
    m.island(36, 5, 5, 3, seed=45)
    m.island(55.5, 5, 6, 3, seed=46, rough=0)
    m.ledge(26, 10, 7)
    m.ledge(2, 12, 6)
    m.ledge(2, 34, 5)
    m.ledge(30, 56, 7)
    for x, y in ((11, 42), (19, 42), (13, 24), (21, 24), (11, 9), (30, 11)):
        m.put("R", x, y)
    m.put("S", 46, 12)
    m.put("S", 16, 2)
    m.put("S", 47, 38)
    m.put("1", 30, 42)
    m.put("4", 31, 24)
    m.put("2", 36, 2)
    m.put("7", 21, 33)
    m.put("H", 49, 42)
    m.put("H", 25, 12)
    m.put("N", 35, 24)
    m.put("F", 28, 38)
    m.put("C", 4, 9)
    m.put("E", 3, 31)
    m.pad(9, 11)
    m.pad(25, 42)
    m.pad(48, 42)
    m.put(TELE, 8, 24)                                # the two ends of the upper gallery
    m.column(LIFT, 40, 18, 44, w=2)                   # tractor beam up the shaft
    m.column(LASER, 34, 40, 44)                       # gate in the lower tunnel
    m.mirror()
    m.put("3", 53, 28)                                # rocket on the altar, under the open sky
    m.put("O", 58, 28)                                # overdrive core beside it
    m.put("5", 55, 1)                                 # laser gun on the top rock
    m.put("6", 55, 40)                                # flamer under the altar
    return m


def outpost():
    """Two timber watchtowers on their own hills, a yard bunker and a high crow's nest between."""
    m = Grid(128, 72)
    m.island(20, 56, 18, 12, seed=51, rough=0)        # home hill
    m.island(63.5, 60, 16, 9, seed=52, rough=0)       # the yard
    m.flat(4, 56, 33, clearance=6)
    m.flat(50, 60, 28, clearance=6)
    for floor in (48, 40):                            # tower storeys, with a hatch in each
        m.rect(12, floor, 15, 1)
        m.ledge(17, floor, 5)
    m.rect(10, 32, 19, 1)                             # fighting deck
    m.ledge(17, 32, 5)
    for x in (12, 26):                                # walls, with a doorway on every storey
        for top, h in ((33, 4), (41, 4), (49, 4)):
            m.rect(x, top, 1, h)
    m.rect(14, 24, 11, 1)                             # roof on two posts
    m.rect(15, 25, 1, 4)
    m.rect(23, 25, 1, 4)
    m.ledge(27, 40, 13)                               # rope bridge out of the second storey
    m.ledge(47, 33, 12)                               # high bridge to the crow's nest
    m.rect(57, 26, 7, 1)
    m.ledge(60, 17, 4)
    m.rect(57, 53, 7, 2)                              # bunker roof in the yard
    m.island(63.5, 44, 8, 4, seed=53, rough=0)        # rock between yard and bridge
    m.island(7, 14, 6, 4, seed=54)
    m.island(37, 19, 7, 4, seed=55)
    m.ledge(2, 41, 7)
    m.ledge(24, 12, 6)
    m.ledge(33, 30, 7)
    m.ledge(46, 49, 6)
    m.ledge(33, 65, 8)
    m.ledge(48, 13, 6)
    for x, y in ((16, 50), (22, 50), (15, 42), (22, 34), (14, 28), (8, 8)):
        m.put("R", x, y)
    m.put("S", 34, 14)
    m.put("S", 53, 54)
    m.put("S", 36, 60)
    m.put("4", 8, 50)
    m.put("1", 23, 42)
    m.put("2", 19, 18)
    m.put("7", 40, 14)
    m.put("H", 16, 34)
    m.put("N", 5, 8)
    m.put("F", 38, 60)
    m.put("C", 26, 8)
    m.put("E", 48, 45)
    m.pad(31, 50)
    m.pad(52, 55)
    m.pad(11, 25)
    m.put(TELE, 5, 50)                                # behind each home tower
    m.column(LIFT, 42, 30, 66, w=2)                   # tractor beam in the gap
    m.column(LASER, 58, 55, 59)                       # gates of the yard bunker
    m.mirror()
    m.put("3", 63, 20)                                # rocket in the crow's nest
    m.put("O", 61, 20)                                # overdrive core beside it
    m.put("5", 63, 10)                                # laser gun above it
    m.put("6", 63, 56)                                # flamer inside the bunker
    m.put("H", 63, 38)
    return m


MAPS = {
    "foundry": ("Aurora Foundry", "sci-fi-interior", foundry),
    "reactor-shaft": ("Starfall Shaft", "bulkhead", reactor_shaft),
    "alien-ridge": ("Firefly Ridge", "alien", alien_ridge),
    "catacombs": ("Sunbeam Catacombs", "catacombs", catacombs),
    "outpost": ("Maple Outpost", "outpost", outpost),
}


THEMES = {  # sky top, sky bottom, rock, rock deep, surface
    "sci-fi-interior": ((11, 11, 28), (37, 51, 90), (96, 110, 146), (46, 54, 86), (214, 236, 255)),   # aurora, ice
    "bulkhead": ((12, 10, 30), (51, 32, 74), (96, 104, 128), (50, 52, 76), (255, 176, 72)),           # falling stars, station
    "alien": ((8, 13, 18), (26, 48, 48), (104, 78, 66), (58, 42, 44), (120, 196, 86)),                # fireflies, moss
    "catacombs": ((20, 14, 16), (74, 47, 30), (166, 116, 74), (88, 56, 42), (250, 222, 160)),         # god rays, sandstone
    "outpost": ((43, 20, 38), (180, 83, 44), (108, 92, 80), (62, 48, 46), (244, 214, 112)),           # falling leaves, timber
}


def read_text_map(path):
    headers = {}
    lines = path.read_text(encoding="utf-8").splitlines()
    for index, line in enumerate(lines):
        if line == "---":
            first_row = index + 1
            break
        key, sep, value = line.partition(":")
        if not sep or key not in ("name", "theme", "modes", "mirror") or key in headers:
            raise ValueError(f"{path}:{index + 1}:1: invalid header. Use name, theme, modes and optional mirror once each.")
        headers[key] = (value.strip(), index + 1)
    else:
        raise ValueError(f"{path}:{len(lines) + 1}:1: missing row separator. Add --- after the headers.")

    def header(key, default=""):
        return headers.get(key, (default, first_row))

    name, line = header("name")
    if not name:
        raise ValueError(f"{path}:{line}:1: missing map name. Add a name: header with a display name.")
    theme, line = header("theme")
    if theme not in THEMES:
        raise ValueError(f"{path}:{line}:1: invalid theme. Use {', '.join(THEMES)}.")
    value, line = header("modes")
    modes = [mode.strip() for mode in value.split(",")]
    if set(modes) - {"dm", "tdm"} or len(modes) != len(set(modes)):
        raise ValueError(f"{path}:{line}:1: invalid modes. Use dm, tdm or dm, tdm together, without repeats.")
    mirror, line = header("mirror", "no")
    if mirror not in ("yes", "no"):
        raise ValueError(f"{path}:{line}:1: invalid mirror setting. Use yes for half-width rows or no for full rows.")
    rows = lines[first_row:]
    if not rows or not rows[0]:
        raise ValueError(f"{path}:{first_row + 1}:1: missing map rows. Draw tiles directly below ---.")
    width = len(rows[0])
    for y, row in enumerate(rows):
        if len(row) != width:
            col = min(width, len(row)) + 1
            raise ValueError(f"{path}:{first_row + y + 1}:{col}: row {y + 1} has {len(row)} tiles. Draw exactly {width} tiles.")
    m = Grid(width * (2 if mirror == "yes" else 1), len(rows))
    for y, row in enumerate(rows):
        m.g[y][:width] = row
    if mirror == "yes":
        m.mirror()
    return name, theme, modes, m, first_row, width


def validate(m, modes, pickup_symbols):
    errors = []

    def issue(x, y, rule, fix):
        errors.append((x, y, rule, fix))

    known = set(TERRAIN) | set(EMPTY + SPAWNS + pickup_symbols)
    marks = []
    for y, row in enumerate(m.g):
        for x, ch in enumerate(row):
            if ch not in known:
                issue(x, y, f"unknown tile {ch!r}", "use a symbol from docs/MAPS.md or a registered gun marker")
            if ch in SPAWNS + pickup_symbols:
                marks.append((ch, x, y))
            if ch in SPAWNS + pickup_symbols + PAD + TELE:
                if not m.fits(x, y):
                    issue(x, y, f"{ch} lacks standing room", "clear the two tiles above the marker")
                if y + 1 >= m.h or m.g[y + 1][x] not in (SOLID, ONEWAY):
                    issue(x, y, f"{ch} has no floor", "put # or = directly below the marker")
            if ch == PAD and any(m.g[y - k][x] == SOLID for k in range(1, min(9, y + 1))):
                issue(x, y, "jump pad launches into a ceiling", "clear solid tiles in the eight tiles above ^")
            if ch == TELE and x == m.w - 1 - x:
                issue(x, y, "teleporter has no distinct mirror partner", "move T away from the centre column")
            if x < m.w // 2:
                other = m.g[y][m.w - 1 - x]
                if (ch if ch in TERRAIN else EMPTY) != (other if other in TERRAIN else EMPTY):
                    issue(x, y, "geometry is not mirrored", f"match the terrain in column {m.w - x}")
    count = {c: sum(ch == c for ch, _, _ in marks) for c in SPAWNS}
    if "tdm" in modes and (count["R"] != count["B"] or count["R"] < 4):
        issue(0, 0, f"team spawns R={count['R']} B={count['B']}", "add equal numbers of R and B, at least four of each")
    if sum(count.values()) < 8:
        issue(0, 0, "fewer than eight spawn points", "add S, R or B markers until there are eight")
    rows = m.rows()
    for ch, name in ((PAD, "jump pad"), (TELE, "teleporter"), (LIFT, "tractor beam"), (LASER, "laser gate")):
        if not any(ch in row for row in rows):
            issue(0, 0, f"map has no {name}", f"place a mirrored pair of {ch} tiles")
    if marks:
        start = (marks[0][1], marks[0][2])
        seen, todo = {start}, [start]
        while todo:
            x, y = todo.pop()
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if n not in seen and m.fits(*n):
                    seen.add(n)
                    todo.append(n)
        for ch, x, y in marks:
            if (x, y) not in seen:
                issue(x, y, f"{ch} is unreachable", "open a connected passage at least three tiles high to the other markers")
    return errors, count


def preview(m, theme, path, gun_marks, s=6):
    sky0, sky1, rock, deep, top = THEMES[theme]
    marks = {"S": (255, 255, 255), "R": (255, 78, 66), "B": (80, 160, 255), "H": (90, 235, 120),
             "N": (50, 130, 60), "F": (40, 170, 255), "O": (255, 60, 255), "C": (80, 255, 150),
             "E": (120, 120, 255), **gun_marks}
    img = []
    for y in range(m.h * s):
        t = y / (m.h * s)
        sky = tuple(round(a + (b - a) * t) for a, b in zip(sky0, sky1))
        img.append([sky] * (m.w * s))

    def fill(x, y, w, h, c, alpha=1.0):
        for j in range(max(0, y), min(len(img), y + h)):
            for i in range(max(0, x), min(len(img[0]), x + w)):
                img[j][i] = c if alpha == 1.0 else tuple(round(a + (b - a) * alpha) for a, b in zip(img[j][i], c))

    if theme == "sci-fi-interior":                     # curtains of aurora
        for x in range(0, m.w * s):
            hem = int(m.h * s * (0.26 + 0.07 * math.sin(x / 55) + 0.03 * math.sin(x / 17)))
            ray = 28 + (x * 37 % 23) + int(18 * math.sin(x / 31))
            for k in range(ray):
                fill(x, hem - k, 1, 1, (63, 216, 142) if k < ray // 2 else (122, 84, 200), 0.55 * (1 - k / ray))
    if theme == "catacombs":                           # shafts of light from high on the left
        for y in range(m.h * s):
            for x in range(0, m.w * s):
                if (x - y // 2) % 170 < 34:
                    fill(x, y, 1, 1, (232, 194, 120), 0.14 * (1 - y / (m.h * s)))
    light = {"alien": (214, 255, 90), "catacombs": (250, 222, 160), "outpost": (232, 140, 60)}.get(theme, (200, 210, 235))
    for star in range(m.w * m.h // (30 if theme == "alien" else 40)):    # stars, or fireflies
        sx, sy = (star * 191) % (m.w * s), (star * 83 + star * star) % (m.h * s * 2 // 3)
        fill(sx, sy, 2 if theme == "alien" else 1, 2 if theme == "alien" else 1, light)
        if theme == "bulkhead" and star % 17 == 0:     # a falling star
            for k in range(22):
                fill(sx + k, sy - k // 2, 1, 1, (255, 190, 120), 1 - k / 22)
    for y in range(m.h):
        for x in range(m.w):
            c = m.g[y][x]
            if c == SOLID:
                above = sum(1 for k in range(1, 4) if y - k >= 0 and m.g[y - k][x] == SOLID)
                base = rock if above < 3 else deep
                shade = ((x * 7 + y * 13) % 5 - 2) * 4
                fill(x * s, y * s, s, s, tuple(max(0, min(255, v + shade)) for v in base))
                if y == 0 or m.g[y - 1][x] != SOLID:
                    fill(x * s, y * s, s, 2, top)
                if y + 1 < m.h and m.g[y + 1][x] != SOLID:
                    fill(x * s, y * s + s - 1, s, 1, deep)
            elif c == ONEWAY:
                fill(x * s, y * s, s, 2, top)
                if x % 3 == 0:
                    fill(x * s, y * s + 2, 1, 3, rock)
            elif c == PAD:
                fill(x * s, y * s + s - 3, s, 3, (90, 255, 230))
                fill(x * s + 2, y * s, 2, 2, (90, 255, 230))
            elif c == TELE:
                fill(x * s - 2, y * s - 8, s + 4, s + 8, (170, 100, 255), 0.55)
                fill(x * s - 3, y * s + s - 2, s + 6, 2, (220, 180, 255))
            elif c == LIFT:
                fill(x * s, y * s, s, s, (60, 255, 220), 0.22)
                if y % 3 == 0:
                    fill(x * s + 1, y * s, s - 2, 1, (150, 255, 235))
            elif c == LASER:
                fill(x * s + 2, y * s, 2, s, (255, 50, 70))
            elif c in marks:
                fill(x * s + 1, y * s - 1, s - 2, s + 1, (10, 8, 20))
                fill(x * s + 2, y * s, s - 4, s - 1, marks[c])
    raw = b"".join(b"\0" + bytes(v for p in r for v in p) for r in img)

    def chunk(k, d):
        return struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))

    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", len(img[0]), len(img), 8, 2, 0, 0, 0))
                 + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def main():
    root = Path(ROOT)
    guns = gun_catalog()
    gun_marks = {}
    for gun in guns.values():
        if gun["id"] == "rifle":
            continue
        colour = gun.get("previewColor", gun["pickupColor"])
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", colour):
            raise ValueError(f'Gun "{gun["id"]}" needs a #rrggbb preview colour in shared/src/weapons.ts.')
        gun_marks[gun["marker"]] = tuple(bytes.fromhex(colour[1:]))
    pickup_symbols = SUPPLIES + "".join(gun_marks)

    def check(source, m, modes, offset=0, source_width=None):
        errors, count = validate(m, modes, pickup_symbols)
        reported = set()
        for x, y, rule, fix in errors:
            col = m.w - x if source_width is not None and x >= source_width else x + 1
            location = f"{source}:{offset + y + 1}:{col}" if source_width is not None else f"{source}:row {y + 1}, column {x + 1}"
            message = f"{location}: {rule}. Fix: {fix}."
            if message not in reported:
                print(message, file=sys.stderr)
                reported.add(message)
        return not errors, count

    entries = []
    valid = True
    for map_id, (name, theme, build) in MAPS.items():
        entries.append((map_id, name, theme, ["dm", "tdm"], build(), f"tools/build_maps.py ({map_id})", 0, None))
    template = Path("docs/map-template.txt")
    sources = root / "tools/map_sources"
    ids = set(MAPS) | {"index"}
    for path in [template, *(file.relative_to(root) for file in sorted(sources.glob("*.txt")))]:
        try:
            if path != template and (not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", path.stem) or path.stem in ids):
                raise ValueError(f"{path}:1:1: invalid or reserved map ID. Use a unique lowercase, hyphenated filename.")
            name, theme, modes, m, offset, width = read_text_map(path)
            if path == template:
                ok, _ = check(path, m, modes, offset, width)
                valid = valid and ok
            else:
                entries.append((path.stem, name, theme, modes, m, path, offset, width))
        except (OSError, ValueError) as error:
            print(error, file=sys.stderr)
            valid = False
    for map_id, _, _, modes, m, source, offset, width in entries:
        ok, count = check(source, m, modes, offset, width)
        valid = valid and ok
        print(f"{map_id}: {m.w}x{m.h} tiles, spawns R{count['R']} B{count['B']} S{count['S']}, "
              f"{'OK' if ok else 'invalid'}")
    if not valid:
        return 1

    maps = root / "maps"
    previews = root / "assets/maps"
    maps.mkdir(exist_ok=True)
    previews.mkdir(parents=True, exist_ok=True)
    for map_id, name, theme, modes, m, *_ in entries:
        preview(m, theme, previews / f"{map_id}.png", gun_marks)
        data = {"id": map_id, "name": name, "theme": theme, "tileSize": TILE, "modes": modes, "rows": m.rows()}
        (maps / f"{map_id}.json").write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
    (maps / "index.json").write_text(json.dumps([entry[0] for entry in entries], indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    os.chdir(ROOT)
    try:
        sys.exit(main())
    except ValueError as error:
        sys.exit(str(error))
