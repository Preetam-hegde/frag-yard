#!/usr/bin/env python3
"""Pickup icons. Standard library only; needs art-source/ (CC0 Ansimuz art) for the guns.

Usage:  python3 tools/build_art.py
Writes: assets/items/{items.png,items.json}
"""
import json, os, sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_character import CLEAR, GUN_COLOURS, blank, gun_art, png_bytes, rgb  # noqa: E402

from content_catalog import gun_catalog

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CW, CH = 32, 16

COLOURS = dict(GUN_COLOURS, k="160a1f", w="f2e6dc", p="c183e0", P="74399a", n="9ccf4a", N="4a7a24",
               a="ffd35c", A="a56a12", e="2fd6e8", E="117a96", x="f2635a", X="a11f2b")

ICONS = {
    "health": ["....kkkkkk....", "....k....k....", ".kkkkkkkkkkkk.", "kwwwwwxxwwwwwk", "kwwwwwxxwwwwwk",
               "kwwxxxxxxxxwwk", "kwwxxxxxxxxwwk", "kwwwwwxxwwwwwk", "kwwwwwxxwwwwwk", ".kkkkkkkkkkkk."],
    "grenades": ["...kk...kk...", "..kaak.kaak..", ".kkkkk.kkkkk.", "knnnnnkknnnnk", "knnnNNkknnnNk",
                 "knnNNNkknnNNk", "knNNNNkknNNNk", ".kNNNk..kNNk.", "..kkk....kk.."],
    "shield": [".kkkkkkkkkk.", "keeeeeeeeeEk", "keewwwwwwEEk", "keewweeeeEEk", "keeweeeeeEEk",
               "keeeeeeeeEEk", ".keeeeeeEEk.", "..keeeeEEk..", "...keeEEk...", "....kkkk...."],
    "overdrive": [".....kkk....", "....kaaAk...", "...kaaAk....", "..kaaAk.....", ".kaaaaaakk..",
                  "..kkkwaaAk..", "....kaaAk...", "...kaAk.....", "..kaAk......", "..kkk......."],
    "scanner": ["ee........ee", "e..........e", "....kkkk....", "..kknnnnkk..", ".knnnkknnnk.",
                ".knnkwwknnk.", "..kknnnnkk..", "....kkkk....", "e..........e", "ee........ee"],
    "emp": ["....kkkk....", "...keeeek...", "..kkkkkkkk..", ".kpppwpppPk.", "kppppweppPPk",
            "kpppwwwpPPPk", "kppppwppPPPk", ".kPPwPPPPPk.", "..kPPPPPPk..", "...kkkkkk..."],
    "grenade": ["..kaak..", ".kkkkk..", "knnnnNk.", "knnnNNk.", "knnNNNk.", ".kNNNk..", "..kkk..."],
}


def art_pixels(rows, colours):
    width = max(len(r) for r in rows)
    return [[rgb(colours[ch]) if ch != "." else CLEAR for ch in r.ljust(width, ".")] for r in rows]


def trim(img):
    rows = [y for y, r in enumerate(img) if any(p != CLEAR for p in r)]
    cols = [x for x in range(len(img[0])) if any(r[x] != CLEAR for r in img)]
    return [r[cols[0]:cols[-1] + 1] for r in img[rows[0]:rows[-1] + 1]]


def outline(img):
    h, w = len(img), len(img[0])
    out = blank(w + 2, h + 2)
    for y in range(h):
        for x in range(w):
            if img[y][x] != CLEAR:
                out[y + 1][x + 1] = img[y][x]
    for y in range(h + 2):
        for x in range(w + 2):
            if out[y][x] == CLEAR and any(
                    0 <= y + dy < h + 2 and 0 <= x + dx < w + 2 and out[y + dy][x + dx] not in (CLEAR, rgb("160a1f"))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out[y][x] = rgb("160a1f")
    return out


# The ring of colour that makes each item stand out where it lies on the map.
RIMS = {"health": "6fe08a", "grenades": "ffc53d", "shield": "7ff0ff", "overdrive": "ffc53d", "scanner": "a8e85a",
        "emp": "d9a0f5", "grenade": "ffc53d"}


def ring(img, colour):
    h, w = len(img), len(img[0])
    out = blank(w + 2, h + 2)
    for y in range(h + 2):
        for x in range(w + 2):
            if 0 < y <= h and 0 < x <= w and img[y - 1][x - 1] != CLEAR:
                out[y][x] = img[y - 1][x - 1]
            elif any(0 < y + dy <= h and 0 < x + dx <= w and img[y + dy - 1][x + dx - 1] != CLEAR
                     for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out[y][x] = rgb(colour)
    return out


def build_items():
    icons = {name: trim(art_pixels(rows, COLOURS)) for name, rows in ICONS.items()}
    catalog = gun_catalog()
    guns = gun_art(catalog)
    rims = dict(RIMS)
    for name, gun in catalog.items():
        if name == "rifle":
            continue
        icons[name] = outline(trim(art_pixels(guns[name][1], GUN_COLOURS)))
        rims[name] = gun["pickupColor"].removeprefix("#")
    sheet = blank(CW * len(icons), CH * 2)  # second row: the same icons with a coloured ring
    meta = {"cell": [CW, CH], "names": list(icons), "size": {}}
    for i, (name, img) in enumerate(icons.items()):
        for row, art in enumerate((img, ring(img, rims[name]))):
            h, w = len(art), len(art[0])
            if w > CW or h > CH:
                raise SystemExit(f"icon {name} is {w}x{h}, larger than the cell")
            ox, oy = (CW - w) // 2, row * CH + (CH - h) // 2
            for y in range(h):
                sheet[oy + y][i * CW + ox:i * CW + ox + w] = art[y]
        meta["size"][name] = [len(img[0]), len(img)]
    out = os.path.join(ROOT, "assets", "items")
    os.makedirs(out, exist_ok=True)
    open(os.path.join(out, "items.png"), "wb").write(png_bytes(sheet))
    json.dump(meta, open(os.path.join(out, "items.json"), "w"), indent=1)
    print(f"{len(icons)} item icons")


if __name__ == "__main__":
    try:
        build_items()
    except ValueError as error:
        sys.exit(str(error))
