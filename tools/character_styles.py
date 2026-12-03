"""Shapes for the mix-and-match pilot. Every choice is its own drawing, in the pixelfx manner: a few flat
tones and one clean ink line. Standard library only; read by build_character.py.

Head stamps sit on an 18x16 grid whose top-left is cell x 6, six pixels above the top of the marine's head.
Row 6 is the top of the head, the visor covers columns 9-11 of rows 9-11. Capital letters are the item's
own colours (recoloured by its palette), small letters are fixed colours.
"""

FIXED = {
    "k": "160a1f", "w": "ffffff", "r": "e5383b", "d": "8f1d2c", "y": "ffd23f", "o": "f08a1d",
    "g": "5fbf4a", "v": "2f7a33", "c": "6ff0ff", "p": "ff8fbf", "s": "e8a87c", "t": "8a5a3a",
    "h": "32323e", "j": "4a4a59", "e": "cfd8e0",
}
GLASS = {"G": (150, 225, 245, 120), "W": (255, 255, 255, 210)}

# Placeholder colours of the helmet and visor layers (light, shade, third tone), replaced per choice.
HELMET_SOURCE = ["dec4b3", "caa492", "8e7068"]
VISOR_SOURCE = ["735e82", "291b34", "b9a7c6"]

HELMETS = {
    "white": {},
    "yellow": {3: (6, "CCCCC"), 4: (5, "AAAAAAA"), 5: (4, "AAwAAAAAAhh"), 6: (3, "AAwAAAAAAAhyw"),
               7: (3, "BBBBBBBBBBByw"), 8: (2, "CCCCCCCCCCCCCC")},
    "steel": {1: (5, "rrr"), 2: (3, "rrrrrr"), 3: (2, "rrrdd"), 4: (2, "rd.dd"), 5: (5, "dkk"),
              6: (5, "AAAAAAA"), 7: (4, "AAwAAAAAA"), 8: (3, "AAwAAAAAAAB"), 9: (3, "BAAAACkkkkkB"),
              10: (3, "BAAAACkkkkkB"), 11: (3, "BAAAACkkkkkB"), 12: (3, "BAAAAAAkAkAB"),
              13: (4, "BAAAAAkAkB"), 14: (4, "CBBBBBBBC")},
    "pink": {0: (3, "AA....AA"), 1: (3, "ApA...ApA"), 2: (3, "ApA...ApA"), 3: (4, "ApA.ApA"),
             4: (4, "ApA.ApA"), 5: (4, "ABA.ABA"), 6: (5, "AAAAAAA"), 7: (4, "AAwAAAAAA"),
             12: (9, "ww"), 13: (8, "pp")},
    "charcoal": {5: (6, "AAAA"), 6: (4, "AAAAAAAA"), 7: (3, "AAAAAAAAAA"), 8: (0, "drrrrrrrrrrrrr"),
                 9: (0, "r..BAAAAssssss"), 10: (1, "r.BAAAAssssss"), 11: (0, "d..BAAAABssss"),
                 12: (3, "BAAAAAAAAAB"), 13: (4, "BAAAAAAAB"), 14: (4, "CBBBBBBC")},
    "bucket": {2: (5, "CCCCCCC"), 3: (4, "BAwAAAAAB"), 4: (4, "BAwAAAAAB"), 5: (3, "BAAwAAAAAAB"),
               6: (3, "BAAwAAAAAAB"), 7: (3, "CCCCCCCCCCC"), 8: (2, "BAAAwAAAAAAAB"),
               9: (2, "CCCCCCCCCCCCC"), 10: (2, "k"), 11: (2, "k"), 12: (3, "k"), 13: (4, "kk"), 14: (6, "kkkk")},
    "pumpkin": {2: (8, "vv"), 3: (7, "vg"), 4: (5, "BAAAAAB"), 5: (3, "BAAABAAABAB"),
                6: (2, "BAAAABAAAABAB"), 7: (2, "BAwAABAAAABAB"), 8: (2, "BAwAABAAAABAB"),
                9: (2, "BAAAABAAAABAB"), 10: (2, "BAAAABAAAABAB"), 11: (2, "BAAAABAAAABAB"),
                12: (2, "BAAAAByByByAB"), 13: (2, "BAAAABkykykAB"), 14: (3, "CBAABAAABAC"),
                15: (5, "CCCCCCC")},
    "tv": {0: (4, "k.......k"), 1: (5, "k.....k"), 2: (6, "k...k"), 3: (7, "kkk"),
           4: (1, "AAAAAAAAAAAAAAA"), 5: (1, "AkkkkkkkkkkkkAB"), 6: (1, "AkhkkkkkkkkkkAB"),
           7: (1, "AkkhkkkkkkkkkAB"), 8: (1, "AkkkkkkkkkkkkAB"), 9: (1, "AkkkkkkkkkkkkAB"),
           10: (1, "AkkkkkkkkkkkkAB"), 11: (1, "AkkkkkkkkkkkkAB"), 12: (1, "AkkkkkkckkkckAB"),
           13: (1, "AkkkkkkkcccwkAB"), 14: (1, "AAAAAAAAAArAyAB"), 15: (1, "BBBBBBBBBBBBBBB")},
    "bubble": {2: (5, "GGGGGGG"), 3: (3, "GGWWW....GG"), 4: (2, "GWW........GG"), 5: (2, "GW..........G"),
               6: (1, "GW...........G"), 7: (1, "G.............G"), 8: (1, "G.............G"),
               9: (1, "G.............G"), 10: (1, "G.............G"), 11: (1, "G.............G"),
               12: (1, "G............WG"), 13: (2, "G..........WG"), 14: (2, "GG.........GG"),
               15: (3, "eeeeeeeeeee")},
}
HELMET_PALETTES = {
    "white": ["dec4b3", "caa492", "8e7068"], "yellow": ["ffd23f", "e0a41f", "9c6a12"],
    "steel": ["c3ced9", "8e9bac", "5a6678"], "pink": ["ffb3cd", "e5799f", "a84c74"],
    "charcoal": ["55586a", "3b3d4b", "252631"], "bucket": ["b9c2c7", "848f96", "525b62"],
    "pumpkin": ["ff9a2e", "e0661a", "9c3d10"], "tv": ["b5714a", "824a2c", "52291a"],
    "bubble": ["dec4b3", "caa492", "8e7068"],
}

VISORS = {
    "violet": {},
    "cyan": {9: (6, "BAAAACCw"), 10: (6, "BAAAAAAC"), 11: (6, "BBBBBBBB")},
    "red": {7: (9, "kkk"), 8: (8, "kjjjk"), 9: (7, "kjAwAjk"), 10: (7, "kjAAAjk"), 11: (7, "kjBABjk"),
            12: (8, "kjjjk"), 13: (9, "kkk")},
    "lime": {8: (5, "kkkk.kkkk"), 9: (2, "ttkkCAkkkCAk"), 10: (2, "tt.kAAktkAAk"), 11: (5, "kkkk.kkkk")},
    "gold": {9: (4, "yyyyyyyyyyyy"), 10: (8, "kwkkyhwk"), 11: (8, "khkk.kkk"), 12: (9, "kk...k")},
    "heart": {8: (7, "AA.AA"), 9: (6, "ACwAAAA"), 10: (6, "AAAAAAA"), 11: (7, "BAAAB"), 12: (8, "BAB"),
              13: (9, "B")},
    "monocle": {7: (9, "yyy"), 8: (8, "yCCAy"), 9: (7, "yCwAAAy"), 10: (7, "yCAAAAy"), 11: (8, "yABBy"),
                12: (9, "yyy"), 13: (8, "y"), 14: (7, "y"), 15: (7, "y")},
}
VISOR_PALETTES = {
    "violet": ["735e82", "291b34", "b9a7c6"], "cyan": ["6ff0ff", "117a96", "e8feff"],
    "red": ["ff4b3a", "8f1720", "ffd0c8"], "lime": ["b6ff6b", "3b7d1d", "efffd9"],
    "gold": ["ffe28a", "a56a12", "fff7d6"], "heart": ["ff5c9d", "a8245f", "ffd3e6"],
    "monocle": ["bfe6f0", "6f9aa8", "ffffff"],
}

EXTRA_SUITS = {
    "hazard": ["ffd23f", "e8b01f", "b9820f", "8a5c08", "875a08", "4a3004"],
    "skeleton": ["44445a", "383849", "2b2b3a", "20202c", "1f1f2b", "101018"],
    "hawaiian": ["3ecfc4", "23a39e", "177875", "105857", "0f5554", "072f30"],
}
SUIT_NAMES = ["orange", "blue", "green", "red", "purple", "black", "hazard", "skeleton", "hawaiian"]


def suit_pixel(name, x, y, top, tone, runs):
    """The colour of one suit pixel. `tone` is 0 (lit) to 5 (deep); returns a tone number or a hex string."""
    row = y - top
    torso = 9 <= row <= 17
    if name == "blue":                      # racer: sash, belt, cuffs
        if torso and x + row in (22, 23):
            return "f4f2ee" if tone < 3 else "bdbdcb"
        if row == 17:
            return "f4f2ee" if x % 2 else "160a1f"
        if y in (41, 42):
            return "f4f2ee"
    elif name == "green":                   # camouflage blotches
        patch = ((x // 2) * 7 + (row // 2) * 13 + (x * row) // 11) % 9
        if patch in (0, 4):
            return 5
        if patch == 2:
            return "c2a95c" if tone < 3 else "84713a"
    elif name == "red":                     # plate armour with gold trim
        steel = ["e6edf5", "b4c0ce", "8290a4", "5d687d", "5d687d", "353d4f"][tone]
        if 9 <= row <= 15 and x >= 9:
            return steel
        if row == 16:
            return "ffd23f"
        if y >= 40:
            return steel
    elif name == "purple":                  # wizard stars
        if (x, row) in ((9, 11), (13, 14), (10, 20), (14, 24), (8, 26)) or (x, row) in ((9, 10), (13, 13), (10, 19)):
            return "ffd23f"
    elif name == "black":                   # tuxedo
        if row == 9 and 11 <= x <= 15:
            return "e5383b" if x != 13 else "8f1d2c"
        if 10 <= row <= 15 and abs(x - 13) <= (15 - row) // 2:
            return "160a1f" if x == 13 and row % 2 else "f4f2ee"
        if row == 17:
            return "e5383b"
    elif name == "hazard":                  # warning stripes
        if row in (15, 16, 17) or y in (40, 41):
            return "160a1f" if (x + y) % 4 < 2 else 0
    elif name == "skeleton":                # printed bones
        bone = "f4f2ee" if tone < 4 else "a9a9b8"
        if torso and (x == 13 or row in (11, 13, 15) and 10 <= x <= 15):
            return bone
        if row > 18 and any(b - a >= 2 and x == (a + b) // 2 for a, b in runs) and y % 7:
            return bone
    elif name == "hawaiian":                # shirt flowers, bare knees
        if row <= 18:
            flower = (x * 5 + row * 3) % 13
            if flower == 0:
                return "ff8fbf"
            if flower in (1, 12):
                return "ffd23f"
        elif 26 <= row <= 29:
            return "e8a87c" if tone < 3 else "b9774f"
    return tone


# Hats: 16x12, the top of the head is row 8, the head spans columns 3-9. Each hat has one or more frames.
HAT_W, HAT_H, HAT_DX, HAT_DY = 16, 12, -3, -8


def _hat(rows):
    return {r: (0, line) for r, line in enumerate(rows) if line}


def _old(rows):
    return _hat(["", ""] + [r.replace("o", "n") for r in rows])


HAT_FIXED = dict(FIXED, n="cf9f2e", z="94a2b5", y="f4d35e", r="cf3434", d="7d1424", m="dec4b3")

# (outline?, frames)
HATS = {
    "none": (False, [{}]),
    "antenna": (False, [_old(["....c...........", "....k...........", "....k...........", "....k...........",
                              "....k...........", "....k..........."])]),
    "crown": (False, [_old(["", "", "...y..y..y..y...", "...yy.yy.yy.y...", "...yyyyyyyyyy...", "...ooroooroo...."])]),
    "horns": (False, [_old(["", "", "..m.........m...", "..mm.......mm...", "...mm.....mm....", "....k.....k....."])]),
    "mohawk": (False, [_old(["", "", ".....r.r.r......", "....rrrrrrr.....", "...drrrrrrrr....", "...ddddddddd...."])]),
    "cap": (False, [_old(["", "", "", ".....rrrrr......", "....rrrrrrrr....", "...ddddddddddddd"])]),
    "halo": (True, [
        {1: (3, "yyyyyyy"), 2: (2, "y.......y"), 3: (3, "wyyyyyy")},
        {2: (3, "yyyyyyy"), 3: (2, "y.......y"), 4: (3, "yywyyyy")},
    ]),
    "propeller": (True, [
        {2: (1, "rrrrrkccccc"), 3: (6, "k"), 4: (6, "k"), 6: (4, "rryyycc"), 7: (3, "rrryyyccc"), 8: (3, "kkkkkkkkkkkk")},
        {2: (4, "rrkcc"), 3: (6, "k"), 4: (6, "k"), 6: (4, "rryyycc"), 7: (3, "rrryyyccc"), 8: (3, "kkkkkkkkkkkk")},
        {2: (1, "ccccckrrrrr"), 3: (6, "k"), 4: (6, "k"), 6: (4, "rryyycc"), 7: (3, "rrryyyccc"), 8: (3, "kkkkkkkkkkkk")},
        {2: (5, "ckr"), 3: (6, "k"), 4: (6, "k"), 6: (4, "rryyycc"), 7: (3, "rrryyyccc"), 8: (3, "kkkkkkkkkkkk")},
    ]),
    "flame": (True, [
        {1: (4, "r"), 2: (4, "rr..r"), 3: (3, "rro.rr.r"), 4: (3, "roorroorr"), 5: (2, "rooyooyyor"), 6: (2, "royywyywyor"), 7: (3, "oywwwwyo"), 8: (4, "yyyyyy")},
        {1: (8, "r"), 2: (6, "r.rr"), 3: (3, "r.rr.orr"), 4: (3, "rroorooor"), 5: (2, "royyooyoor"), 6: (2, "roywyyywyor"), 7: (3, "oywwwwyo"), 8: (4, "yyyyyy")},
        {0: (6, "r"), 2: (5, "rr"), 3: (3, "r.ror..r"), 4: (3, "orrooorrr"), 5: (2, "rooyyoooyr"), 6: (2, "royywwyywor"), 7: (3, "oywwwwyo"), 8: (4, "yyyyyy")},
    ]),
    "duck": (True, [{2: (7, "yyy"), 3: (6, "yykyy"), 4: (6, "yyyyyoo"), 5: (2, "y...yyyoo"), 6: (2, "yy.yyyyy"),
                     7: (2, "yyynnyyyy"), 8: (3, "yyyyyyy")}]),
    "tophat": (True, [{0: (4, "hjhhhhh"), 1: (4, "hjhhhhh"), 2: (4, "hjhhhhh"), 3: (4, "hjhhhhh"), 4: (4, "hjhhhhh"),
                       5: (4, "rrrrrrr"), 6: (4, "ddddddd"), 7: (1, "hhjhhhhhhhhhh")}]),
    "party": (True, [{0: (5, "ww"), 1: (5, "ww"), 2: (6, "p"), 3: (5, "ppc"), 4: (5, "cpp"), 5: (4, "ppccp"),
                      6: (4, "cppccp"), 7: (3, "ppccppc"), 8: (3, "wywywyw")}]),
    "plunger": (True, [{0: (6, "tt"), 1: (6, "st"), 2: (6, "st"), 3: (6, "st"), 4: (6, "st"), 5: (5, "rrrr"),
                        6: (4, "rwrrrd"), 7: (3, "rwrrrrrd"), 8: (2, "dddddddddd")}]),
}


def sleeve_pixel(name, x, y, tone):
    """The colour of one suit pixel on the gun arm, which hides much of the chest. Cell rows 20-28."""
    if name == "blue":                      # twin racing stripes
        if y in (23, 25):
            return "f4f2ee" if tone < 3 else "bdbdcb"
    elif name == "green":
        patch = ((x // 2) * 5 + (y // 2) * 11 + x * y // 13) % 7
        if patch == 0:
            return 5
        if patch == 3:
            return "c2a95c" if tone < 3 else "84713a"
    elif name == "red":                     # big shoulder plate and gauntlet
        if x <= 12 or x >= 17:
            return ["e6edf5", "b4c0ce", "8290a4", "5d687d", "5d687d", "353d4f"][tone]
        if x == 13:
            return "ffd23f"
    elif name == "purple":                  # wide gold cuff, a star on the shoulder
        if x in (16, 17) or (x, y) in ((10, 23), (11, 22), (11, 23), (11, 24), (12, 23)):
            return "ffd23f"
    elif name == "black":                   # white shirt cuff
        if x == 17:
            return "f4f2ee"
    elif name == "hazard":
        if 15 <= x <= 18:
            return "160a1f" if (x + y) % 4 < 2 else 0
    elif name == "skeleton":
        if y == 24 or x in (11, 15) and 22 <= y <= 26:
            return "f4f2ee" if tone < 4 else "a9a9b8"
    elif name == "hawaiian":                # short sleeve with flowers
        if x >= 15:
            return "e8a87c" if tone < 3 else "b9774f"
        flower = (x * 5 + y * 3) % 11
        if flower == 0:
            return "ff8fbf"
        if flower == 1:
            return "ffd23f"
    return tone
