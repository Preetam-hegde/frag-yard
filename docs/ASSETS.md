# Assets and credits

| Asset | Author | License | Location |
|---|---|---|---|
| Sideview Sci-Fi collection: marine, environments, explosion, music | Luis Zuno (ansimuz) | public domain, credit optional | `art-source/ansimuz-scifi/` (not in git) |
| Character layers, hats, extra guns | derived from the marine by `tools/build_character.py` | same | `assets/character/` |
| Maps | ours | n/a | `maps/` |
| pixelfx (commit 5294518) | Patch, Hugo Duprez, parts from Hollow Crown | MIT, keep the notices; the gallery font is not covered and is not copied | `client/src/fx/pixelfx/` (live sources), `assets/fx/` (baked sheets), built by `tools/build_fx.mjs` |
| Critters, map loot, shield bubble, screen dissolve, map skies (aurora, fireflies, shooting stars, god rays, falling leaves) | pixelfx, baked or run live by `tools/build_fx.mjs` | MIT | `assets/fx/`, `client/src/fx/pixelfx/` |
| `client/src/fx/custom/` | ours, after pixelfx laser-grid and tractor-beam | MIT | tall laser gate and tractor beam |
| Pickup icons | ours (`tools/build_art.py`) | n/a | `assets/items/` |
| Map ground and skylines | ours, painted in the browser | n/a | `client/src/render/{terrain,sky}.ts` |

Add a row before committing any new third-party file. Do not use assets whose terms forbid
redistribution in a public repository.

## Character

`rig.json` gives frame ranges, shoulder
position per frame, hat anchor per frame, arm pivot, muzzle per gun and colour palettes.

Drawing one player, in cell coordinates (48×48, feet at `rig.origin`):

1. Layers `pack`, `base`, `suit`, `helmet`, `visor`: same frame index, each recoloured by
   replacing `palettes.<name>.source[i]` with `choices[pick][i]`. `base` is not recoloured.
   `suit.png`, `helmet.png` and `visor.png` hold one row of frames per choice, in palette order: every
   choice has its own shape (`tools/character_styles.py`). Team modes keep the suit row and swap in the
   red or blue palette.
2. Hat from `hats.png` at `frames[n].hat`; animated hats use the rows, `hat.frames` of them.
3. Arm from `arm.png`, row = suit, column = index in `rig.guns.names` (the last is `blade`), recoloured with the suit palette, rotated about
   `rig.pivot` placed at `frames[n].shoulder`.
4. Facing left: mirror the whole drawing around the origin x.
