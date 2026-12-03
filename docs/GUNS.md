# Add a gun

1. Add an entry to `gunStats` in [shared/src/weapons.ts](../shared/src/weapons.ts). Use a unique
   lowercase ID and a free printable ASCII `marker`. Check [MAPS.md](MAPS.md) for reserved symbols.
2. Add the same ID to `GUN_ART` in [tools/build_character.py](../tools/build_character.py).
   Each entry is `(muzzle_y, pixel_rows)`. Use letters from `GUN_COLOURS` and `.` for
   transparency. The rows start at cell (14, 19). The game uses `muzzle` pixels from the
   shoulder, so the builder puts the muzzle at cell x = 11 + `muzzle`.
   The item builder crops and outlines the held art to make its pickup icon. Keep the visible
   drawing within 28 × 12 pixels so the icon and its ring fit.
3. With Node 24 on PATH and the source art from [ASSETS.md](ASSETS.md) in place, rebuild and test.

   ```sh
   python3 -I tools/build_character.py
   python3 -I tools/build_art.py
   node --test "shared/test/*.test.ts" "server/test/*.test.ts" "client/test/*.test.ts"
   ```

   Place the marker in a text arena if you want the gun to appear there. Rebuild maps with
   `python3 -I tools/build_maps.py` after editing the arena, then restart the server and reload.

## Worked example

Add this entry to `gunStats`. Its ID supplies the display name **Test Lobber**.

```ts
"test-lobber": {
  kind: "projectile", projectile: "grenade", marker: "8",
  damage: 65, pellets: 1, fireMs: 750, magazine: 4, reserve: 12,
  reloadMs: 1600, spread: 0, range: 320, muzzle: 16,
},
```

Add its art to `GUN_ART`. The muzzle sits at (27, 22), at the right edge of the fourth art row.

```python
"test-lobber": (22, [
    "",
    "..KKKKKKK",
    ".KTTTYYYTTKK",
    "KttTTTTTTcCCCK",
    "KKKKttttKKKK",
    "....KK.KK",
]),
```

Rebuild both sprite sheets and run the tests. In a copy of the map template, replace the `1`
with `8` to place a Test Lobber on each half. Build maps, choose that arena, walk over the gun
and press Q to switch to it. Check the **Guns** tab of the field guide for the new entry.

## Behaviours and overrides

- `kind: "hitscan"` uses `pellets` rays per shot across `spread` radians. Use `pierce: true`
  to pass through pilots or `burnMs` to apply the existing burn effect.
- `kind: "projectile"` requires `projectile: "rocket"`, `"disc"` or `"grenade"`. Rocket and
  disc `damage` is direct-hit damage. Rockets share the existing splash stats and use `range`
  for their flight lifetime. Discs share the existing radius, lifetime and bounce count.
  Grenade-style rounds share grenade gravity, fuse, bounce, radius and knockback, and use
  the gun's `damage` for the blast. For discs and grenade-style rounds, `range` guides the bots.
  Projectile entries use `pellets: 1` and `spread: 0`.
- Optional overrides live on the same entry. Set `name` and `pickupName`, `pickupColor`
  (default `#ffc53d`), `previewColor` or `pickupBeam` as needed. Stats and behaviour generate
  the guide entry, with optional `guide.joke` and `guide.note`.
- `sound` selects an existing shot cue, defaulting to `rifle` for hitscan or `lob` for
  projectiles. `muzzleFx` defaults to `muzzlePistol`. Hitscan tracers default to gold and
  0.07 seconds, with `tracer` and `tracerSeconds` overrides. Projectile flight and impact effects
  follow the chosen behaviour.
- Bots use `range` and keep clear of rocket and grenade-style blasts. `bot.minRange` sets a
  different safety distance. `bot.leadSpeed` overrides target leading in pixels per second,
  which defaults to rocket speed for rockets and zero for everything else.
