# Maps

1. Set up Node 24 as shown in [README.md](../README.md). Copy [map-template.txt](map-template.txt)
   to `tools/map_sources/my-arena.txt` (create the directory if needed). The filename without
   `.txt` becomes the map ID. Use lowercase letters, numbers and hyphens, and pick an unused ID.
2. Set `name`, `theme` (`sci-fi-interior`, `bulkhead`, `alien`, `catacombs` or `outpost`) and `modes` (`dm`, `tdm` or
   `dm, tdm`). Below `---`, use the tile characters in the table. Keep rows the same width.
   With `mirror: yes`, draw only the left half. The builder doubles the width, mirrors the rows
   and swaps red and blue spawns on the right. Use `mirror: no` or omit the header to draw both halves.
3. Run `python3 -I tools/build_maps.py`. Fix any reported file, line and column, then run it again.
   It generates the map, preview and `maps/index.json`. Restart the server and reload the browser.
   Use the home arrows or the lobby map picker to select your arena.

The starter template passes validation and stays outside the arena list. The five built-in maps
are drawn in `tools/build_maps.py`. To remove a text map from the game, remove its source and
rebuild the list. Its old JSON and preview can then be deleted. Run the test command in the README.

## Format

`maps/<id>.json`: `{ id, name, theme, tileSize: 16, modes, rows }`. Each row is a string.

| Char | Meaning |
|---|---|
| `#` | solid block |
| `=` | thin platform: land from above, jump through, drop with Down |
| `.` | empty |
| `^` | jump pad (feet tile, on a floor) |
| `T` | teleporter pad, linked to its mirror image |
| `L` | tractor beam column |
| `X` | laser gate |
| `S` `R` `B` | spawn: anyone, red, blue |
| `H` | health |
| `N` | grenades |
| `1` `2` `3` `4` | shotgun, sniper, rocket, smg |
| `5` `6` `7` | laser gun, flamer, disc |
| Other registered gun symbols | see [GUNS.md](GUNS.md) |
| `F` `O` `C` `E` | shield, overdrive core, scanner, EMP |

A marker sits in the tile where the feet are. Load maps with `loadMap` from `shared/src/map.ts`.

## The five maps

All have open edges: floating land, sky on the sides, death below.

| Map | Size (tiles) | Plays like | Features | Preview |
|---|---|---|---|---|
| Aurora Foundry | 128×64 | two bunker islands and a hollow central mountain | tunnel with laser gate, tractor beams, teleporter between homes | `assets/maps/foundry.png` |
| Starfall Shaft | 72×88 | vertical, fuel is life | reactor column with gated corridors, long tractor beams | `assets/maps/reactor-shaft.png` |
| Firefly Ridge | 176×60 | huge, long sight lines | hills, chasms, caves, drifting rocks | `assets/maps/alien-ridge.png` |
| Sunbeam Catacombs | 112×64 | tight tunnels around a sunlit hall, close fights | two galleries, side openings, lift shaft, laser gate in the low tunnel | `assets/maps/catacombs.png` |
| Maple Outpost | 128×72 | two timber watchtowers facing off across a gap | tower storeys with hatches and doorways, bridges, crow's nest, yard bunker | `assets/maps/outpost.png` |

The overdrive core sits in the most exposed middle spot of each map.

## Rules the script checks

- Mirrored geometry and at least eight spawns. Maps that support `tdm` need equal numbers of
  red and blue spawns, at least four per team.
- Spawns and pickups need a floor directly below, two clear tiles above and connected airspace.
  Jump pads and teleporters also need a floor and standing room. Pair each teleporter with a distinct
  mirror pad and keep the eight tiles above each jump pad free of solid blocks.
- Every map has a jump pad, a teleporter, a tractor beam and a laser gate.

It does not check jetpack fuel range or play balance. Playtest for those.

## Art themes

`theme` picks the place. The ground is painted in the browser (`client/src/render/terrain.ts`) and
the sky is a live pixelfx weather loop with a skyline (`client/src/render/sky.ts`).

| Theme | Sky | Ground |
|---|---|---|
| `sci-fi-interior` | aurora over ice peaks | snow-capped rock, icicles, ice ledges |
| `alien` | fireflies over a pine wood | turf and soil, vines, wooden ledges |
| `bulkhead` | shooting stars past a station | steel decks, lamps and cables, grated catwalks |
| `catacombs` | shafts of light among rock columns | sandstone, old masonry, stalactites, stone slabs |
| `outpost` | falling leaves at sunset, watchtowers on the hills | timber walls, dry grass over rock, tin walkways |
