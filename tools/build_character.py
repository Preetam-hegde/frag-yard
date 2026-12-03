#!/usr/bin/env python3
"""Split the CC0 Ansimuz space marine into mix-and-match layers. Standard library only.

Usage:  python3 tools/build_character.py
Writes: assets/character/{base,suit,helmet,visor,pack,arm,hats}.png, rig.json
"""
import json, os, struct, sys, zlib

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character_styles as styles
from content_catalog import gun_catalog

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "art-source", "ansimuz-scifi", "Sprites", "space-marine", "PNG")
OUT = os.path.join(ROOT, "assets", "character")
CELL = 48
CLEAR = (0, 0, 0, 0)


def rgb(h):
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


# Source colours of the marine.
LIGHT, WHITE = rgb("caa492"), rgb("dec4b3")
INK = rgb("160a1f")
VIS_DARK, VIS_LITE = rgb("291b34"), rgb("735e82")
TAN_DARK, TAN = rgb("613e39"), rgb("93675b")
GUN = {rgb(c) for c in ("7f7458", "4f442d", "b19f77", "302111")}
S1, S2, S3, S4, S5, S6 = (rgb(c) for c in ("e0802f", "c45b1e", "9b3813", "7d230e", "7c220d", "460c1f"))
SUIT = [S1, S2, S3, S4, S5, S6]

# Cosmetic colour choices. Each list matches the source list of its layer, light to dark.
PALETTES = {
    "suit": {"source": ["e0802f", "c45b1e", "9b3813", "7d230e", "7c220d", "460c1f"], "choices": {
        "orange": ["e0802f", "c45b1e", "9b3813", "7d230e", "7c220d", "460c1f"],
        "blue":   ["5fb4e8", "2f86c9", "1f5f9c", "17457a", "164275", "0d2246"],
        "green":  ["9ccf4a", "6ea32f", "4a7a24", "33591d", "31551c", "172d16"],
        "red":    ["f2635a", "cf3434", "a11f2b", "7d1424", "781323", "430a1a"],
        "purple": ["c183e0", "9a54c2", "74399a", "572a77", "532872", "2d1345"],
        "black":  ["6d6f7d", "52545f", "3c3d48", "2c2d36", "2a2b33", "15151d"],
        **styles.EXTRA_SUITS}},
    "helmet": {"source": styles.HELMET_SOURCE, "choices": styles.HELMET_PALETTES},
    "visor": {"source": styles.VISOR_SOURCE, "choices": styles.VISOR_PALETTES},
    "pack": {"source": ["dec4b3", "caa492", "93675b", "613e39"], "choices": {
        "tan": ["dec4b3", "caa492", "93675b", "613e39"],
        "steel": ["c7d2de", "94a2b5", "5f6b80", "3a4356"],
        "rust": ["e8a06a", "bd6a3d", "874127", "56261b"],
        "gold": ["fff0a8", "e8c14a", "a9801f", "6e4f12"]}},
}


def read_png(path):
    b = open(path, "rb").read()
    o, idat, pal, trns = 8, b"", b"", b""
    while o < len(b):
        n = struct.unpack(">I", b[o:o + 4])[0]
        kind, data = b[o + 4:o + 8], b[o + 8:o + 8 + n]
        o += 12 + n
        if kind == b"IHDR":
            w, h, depth, ctype, _, _, interlace = struct.unpack(">IIBBBBB", data)
        elif kind == b"PLTE":
            pal = data
        elif kind == b"tRNS":
            trns = data
        elif kind == b"IDAT":
            idat += data
    if interlace or (depth != 8 and ctype != 3):
        raise ValueError("unsupported PNG: " + path)
    bpp = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    stride = (w * bpp * depth + 7) // 8
    raw = zlib.decompress(idat)
    prev, rows, i = bytearray(stride), [], 0
    for _ in range(h):
        f, line = raw[i], bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            u = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + u) & 255
            elif f == 3:
                line[x] = (line[x] + (a + u) // 2) & 255
            elif f == 4:
                q = a + u - c
                pa, pb, pc = abs(q - a), abs(q - u), abs(q - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else u if pb <= pc else c)) & 255
        prev, px = line, []
        for x in range(w):
            if ctype == 6:
                p = tuple(line[4 * x:4 * x + 4])
            elif ctype == 3:
                v = (line[x * depth // 8] >> (8 - depth - x * depth % 8)) & ((1 << depth) - 1)
                p = (*pal[3 * v:3 * v + 3], trns[v] if v < len(trns) else 255)
            elif ctype == 2:
                p = (*line[3 * x:3 * x + 3], 255)
                if len(trns) == 6 and p[:3] == (trns[1], trns[3], trns[5]):
                    p = CLEAR
            else:
                raise ValueError("unsupported colour type: " + path)
            px.append(p if p[3] else CLEAR)
        rows.append(px)
    return rows


def png_bytes(rows):
    h, w = len(rows), len(rows[0])
    raw = b"".join(b"\0" + bytes(c for p in r for c in p) for r in rows)

    def chunk(k, d):
        return struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def blank(w, h):
    return [[CLEAR] * w for _ in range(h)]


def frames(name, width, yoff=0):
    rows = read_png(os.path.join(SRC, f"space-marine-{name}.png"))
    out = []
    for f in range(len(rows[0]) // width):
        cell = blank(CELL, CELL)
        for y, r in enumerate(rows):
            for x in range(width):
                cell[y + yoff][x] = r[f * width + x]
        out.append(cell)
    return out


def gun_origin(cell):
    pts = [(x, y) for y in range(CELL) for x in range(CELL) if cell[y][x] in GUN]
    return min(p[0] for p in pts), min(p[1] for p in pts)


def head_top(cell):
    return min(y for y in range(CELL) for x in range(10, 20) if cell[y][x] in (LIGHT, WHITE))


# Arm area in idle frame 0: row -> first column that belongs to the arm.
ARM_FROM = {20: 19, 21: 12, 22: 12, 23: 10, 24: 9, 25: 8, 26: 9, 27: 9, 28: 18}
SHOULDER = (11, 23)   # rotation point of the arm, in idle frame 0


def is_arm(cell, x, y, dx, dy):
    p = cell[y][x]
    if p == CLEAR:
        return False
    if p in GUN:
        return True
    start = ARM_FROM.get(y - dy)
    return start is not None and x - dx >= start


def torso_fill(x):
    """Suit shading for chest pixels that were hidden behind the arm."""
    if x <= 8:
        return S6
    if x <= 10:
        return S3
    if x <= 13:
        return S2
    if x == 14:
        return S3
    if x == 15:
        return S6
    return INK


def split(cell, ref):
    gx, gy = gun_origin(cell)
    dx, dy = gx - ref[0], gy - ref[1]
    body = [row[:] for row in cell]
    for y in range(CELL):
        for x in range(CELL):
            if is_arm(cell, x, y, dx, dy):
                body[y][x] = torso_fill(x) if x <= 16 else CLEAR
    top = head_top(cell)
    # Close the chest between the chin and the waist so lowered-arm frames have no gaps.
    for y in range(top + 8, top + 17):
        for x in range(10, 17):
            if body[y][x] == CLEAR:
                body[y][x] = torso_fill(x)
    return body, (SHOULDER[0] + dx, SHOULDER[1] + dy), top


def layer_of(p, x, y, top):
    if p in (LIGHT, WHITE) and top <= y <= top + 8 and x >= 9:
        return "helmet"
    if p in (VIS_DARK, VIS_LITE) and top <= y <= top + 7:
        return "visor"
    if p in (LIGHT, WHITE, TAN, TAN_DARK) and x <= 9:
        return "pack"
    if p in SUIT:
        return "suit"
    return "base"


def outline(layer, painted, occupied):
    """One ink pixel wherever a new shape meets empty space."""
    for x, y in painted:
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= ny < len(layer) and 0 <= nx < len(layer[0]) and (nx, ny) not in occupied and layer[ny][nx] == CLEAR:
                layer[ny][nx] = INK


def paint(layer, stamp, ox, oy, source, fixed):
    painted = []
    for row, (col, line) in stamp.items():
        for i, ch in enumerate(line):
            if ch == ".":
                continue
            x, y = ox + col + i, oy + row
            if ch in "ABC":
                colour = rgb(source["ABC".index(ch)])
            elif ch in styles.GLASS:
                colour = styles.GLASS[ch]
            else:
                colour = rgb(fixed[ch])
            layer[y][x] = colour
            painted.append((x, y))
    return painted


def hat_sheet():
    """One column per hat, one row per animation frame."""
    count = max(len(frames) for _, frames in styles.HATS.values())
    sheet = blank(styles.HAT_W * len(styles.HATS), styles.HAT_H * count)
    for i, (inked, frames) in enumerate(styles.HATS.values()):
        for f in range(count):
            tile = blank(styles.HAT_W, styles.HAT_H)
            painted = paint(tile, frames[f % len(frames)], 0, 0, [], styles.HAT_FIXED)
            if inked:
                outline(tile, painted, set(painted))
            for y in range(styles.HAT_H):
                sheet[f * styles.HAT_H + y][i * styles.HAT_W:(i + 1) * styles.HAT_W] = tile[y]
    return sheet


def styled_suit(name, suit, top):
    """One frame of the suit layer, patterned for `name`."""
    tones = {colour: i for i, colour in enumerate(SUIT)}
    out = [row[:] for row in suit]
    if name == "purple":                    # the robe falls to the ankles
        for y in range(top + 18, min(CELL - 5, top + 29)):
            xs = [x for x in range(CELL) if suit[y][x] in tones]
            if xs:
                for x in range(min(xs), max(xs) + 1):
                    if out[y][x] == CLEAR:
                        out[y][x] = SUIT[1 if x > (min(xs) + max(xs)) // 2 else 2]
                if y >= min(CELL - 6, top + 28):
                    for x in range(min(xs), max(xs) + 1):
                        out[y][x] = rgb("ffd23f")
    for y in range(CELL):
        runs, start = [], None
        for x in range(CELL + 1):
            inside = x < CELL and out[y][x] in tones
            if inside and start is None:
                start = x
            elif not inside and start is not None:
                runs.append((start, x - 1))
                start = None
        for a, b in runs:
            for x in range(a, b + 1):
                value = styles.suit_pixel(name, x, y, top, tones[out[y][x]], runs)
                out[y][x] = SUIT[value] if isinstance(value, int) else rgb(value)
    return out


def styled_arm(name, arm):
    """All the gun arms, with the sleeve patterned for suit `name`."""
    tones = {colour: i for i, colour in enumerate(SUIT)}
    out = [row[:] for row in arm]
    for y, row in enumerate(arm):
        for x, p in enumerate(row):
            if p in tones:
                value = styles.sleeve_pixel(name, x % CELL, y, tones[p])
                out[y][x] = SUIT[value] if isinstance(value, int) else rgb(value)
    return out


def styled_head(table, name, layer, others, top, source):
    """One frame of the helmet or visor layer: the marine's own pixels plus the stamp for `name`."""
    out = [row[:] for row in layer]
    stamp = table[name]
    painted = paint(out, stamp, 6, top - 6, source, styles.FIXED)
    if painted:
        occupied = set(painted) | {(x, y) for y in range(CELL) for x in range(CELL)
                                   if any(o[y][x] != CLEAR for o in others)}
        outline(out, painted, occupied)
    return out


# Guns drawn over the original arm, top-left at cell (GUN_X, GUN_Y). The rifle is the original art.
GUN_X, GUN_Y = 14, 19
GUN_COLOURS = {"G": "7f7458", "D": "4f442d", "L": "b19f77", "K": "302111", "W": "ffffff", "B": "874127",
               "g": "7fbf35", "d": "3d6b1f", "r": "cf3434",
               "S": "94a2b5", "c": "2fd6e8", "C": "9ff6ff", "R": "f2635a", "o": "ff8a3d", "y": "ffe28a",
               "T": "d3deec", "t": "6c7d99", "w": "d98a42", "m": "8f4c20", "Y": "ffc53d"}
# Muzzle row in the arm cell, followed by the pixel rows. The stats set the muzzle distance.
GUN_ART = {
    "rifle": (23, None),
    "smg": (22, ["", "", "..KTTTTTTK", "KttTYYTTTTKKK", "KtKttTTtttK", "KK....KYK", "......KYK", "......KK"]),
    "shotgun": (22, ["", "", "tttTTTTTTTTTTTTTTTTTTK", "mwwttttttttttttttttttK", "mmKKKtttwwwwwwKKKKKKK",
                "mK"]),
    "sniper": (22, ["......KggggggK", "......KCcccccK", "........K..K", "ttggggggggggggttttttttttttTT",
               "mwwddgggddKKKKKKKKKKKKKKKKKK", "mmK....KK", "mK"]),
    "laser": (22, ["", "......KKKKKKKK", "..KKKKTTTTTTTTKKKKKKKKKK", ".KTTTccccccccTTTccccccCW",
              ".KttKKttttttKKKKKKKKKKKK", "..KK..KKKKKK", "......KtK"]),
    "flamer": (22, ["", "", "..rrrrKKKKKKKKKK", ".rRWRrTTTTTTTTTTKKKKKoy", ".rRRRrttKKKKKKKKttttKyo",
               "..rrrrKK......KKKKKK", "......KtK", "......KK"]),
    "disc": (22, ["", ".........KKKKK", "..KKKKKKKTcccTK", ".KTTTTTTtcCWCcK", ".KtKKKttKTcccTK",
             "..KK..KKKKKKKK", "......KtK"]),
    "rocket": (22, ["", "KKKKKKKKKKKKKKKKKKKKKKK", "KdggggggggggggggrrgYRRK", "KdgggWggggggggggrrgRRrK",
               "KddddddddddddddddddddKK", "KKKKKKKKKKKKKKKKKKKKKKK", "......KtK"]),
    "blade": (23, ["", "", "", "..KKKccccccccccccccc", ".KSSKCWWWWWWWWWWWWCCc", "..KKKccccccccccccccc"]),
}


def gun_art(catalog):
    for gun_id in catalog:
        entry = GUN_ART.get(gun_id)
        if entry is None:
            raise ValueError(f'Gun "{gun_id}" needs held art in tools/build_character.py (GUN_ART).')
        muzzle_y, art = entry
        muzzle_x = SHOULDER[0] + catalog[gun_id]["muzzle"]
        if not isinstance(muzzle_y, int) or not (0 <= muzzle_y < CELL and 0 <= muzzle_x < CELL):
            raise ValueError(f'Gun "{gun_id}" needs a muzzle inside the {CELL}×{CELL} arm cell.')
        if gun_id == "rifle":
            continue
        if not art or not any(ch != "." for row in art for ch in row):
            raise ValueError(f'Gun "{gun_id}" needs visible held art to build its pickup icon.')
        if (len(art) > CELL - GUN_Y or any(len(row) > CELL - GUN_X for row in art)
                or set("".join(art)) - (set(GUN_COLOURS) | {"."})):
            raise ValueError(f'Gun "{gun_id}" has invalid held art. Use GUN_COLOURS or . and keep it inside the arm cell.')
    return {name: entry for name, entry in GUN_ART.items() if name in catalog or name == "blade"}


def arm_sheet(arm, guns):
    sheet = blank(CELL * len(guns), CELL)
    for i, (_, art) in enumerate(guns.values()):
        cell = [row[:] for row in arm]
        if art is not None:
            for row in cell:
                for x in range(CELL):
                    if row[x] in GUN:
                        row[x] = CLEAR
            for dy, line in enumerate(art):
                for dx, ch in enumerate(line):
                    if ch != ".":
                        cell[GUN_Y + dy][GUN_X + dx] = rgb(GUN_COLOURS[ch])
            for y in range(CELL):            # hands stay on top of the new gun
                for x in range(15, CELL):
                    if arm[y][x] in (TAN, TAN_DARK, LIGHT):
                        cell[y][x] = arm[y][x]
        for y in range(CELL):
            sheet[y][i * CELL:(i + 1) * CELL] = cell[y]
    return sheet


def main():
    catalog = gun_catalog()
    guns = gun_art(catalog)
    muzzles = {name: [SHOULDER[0] + gun["muzzle"], guns[name][0]] for name, gun in catalog.items()}
    muzzles["blade"] = [34, guns["blade"][0]]
    idle = frames("idle", 48)
    anims = {"idle": idle, "run": frames("run", 48), "jump": frames("jump", 36, yoff=14)}
    ref = gun_origin(idle[0])

    arm = blank(CELL, CELL)
    for y in range(CELL):
        for x in range(CELL):
            if is_arm(idle[0], x, y, 0, 0):
                arm[y][x] = idle[0][y][x]
    for y in range(21, 24):      # shoulder cap, so the joint stays covered while rotating
        for x in range(9, 13):
            if idle[0][y][x] in SUIT:
                arm[y][x] = idle[0][y][x]

    count = sum(len(v) for v in anims.values())
    layers = {n: blank(CELL * count, CELL) for n in ("base", "suit", "helmet", "visor", "pack")}
    rig = {"cell": CELL, "pivot": list(SHOULDER), "origin": [13, 47],
           "guns": {"names": list(guns), "muzzle": muzzles}, "anims": {}, "frames": [],
           "hat": {"w": styles.HAT_W, "h": styles.HAT_H, "names": list(styles.HATS),
                   "frames": max(len(f) for _, f in styles.HATS.values())}, "palettes": PALETTES}
    tops = []
    index = 0
    for name, cells in anims.items():
        rig["anims"][name] = {"start": index, "length": len(cells)}
        for cell in cells:
            body, shoulder, top = split(cell, ref)
            for y in range(CELL):
                for x in range(CELL):
                    p = body[y][x]
                    if p != CLEAR:
                        layers[layer_of(p, x, y, top)][y][index * CELL + x] = p
            rig["frames"].append({"shoulder": list(shoulder), "hat": [11 + styles.HAT_DX, top + styles.HAT_DY]})
            tops.append(top)
            index += 1

    os.makedirs(OUT, exist_ok=True)
    # suit, helmet and visor sheets get one row of frames per choice
    def cut(sheet, i):
        return [row[i * CELL:(i + 1) * CELL] for row in sheet]

    rows = {"suit": styles.SUIT_NAMES, "helmet": list(styles.HELMETS), "visor": list(styles.VISORS)}
    styled = {slot: blank(CELL * count, CELL * len(names)) for slot, names in rows.items()}
    for slot, names in rows.items():
        assert names == list(PALETTES[slot]["choices"]), slot
        for r, name in enumerate(names):
            for i, top in enumerate(tops):
                if slot == "suit":
                    cell = styled_suit(name, cut(layers["suit"], i), top)
                else:
                    table = styles.HELMETS if slot == "helmet" else styles.VISORS
                    others = [cut(layers[n], i) for n in layers if n != slot]
                    cell = styled_head(table, name, cut(layers[slot], i), others, top, PALETTES[slot]["source"])
                for y in range(CELL):
                    styled[slot][r * CELL + y][i * CELL:(i + 1) * CELL] = cell[y]
    sleeves = arm_sheet(arm, guns)
    sleeves = [row for name in styles.SUIT_NAMES for row in styled_arm(name, sleeves)]
    images = dict(layers, **styled, arm=sleeves, hats=hat_sheet())
    for name, rows in images.items():
        with open(os.path.join(OUT, name + ".png"), "wb") as fh:
            fh.write(png_bytes(rows))
    with open(os.path.join(OUT, "rig.json"), "w") as fh:
        json.dump(rig, fh, indent=1)
    print(f"{count} body frames, {len(styles.HATS)} hats -> {OUT}")


if __name__ == "__main__":
    try:
        main()
    except ValueError as error:
        sys.exit(str(error))
