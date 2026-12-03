import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { TILE } from "../../shared/src/constants.ts";
import { loadMap } from "../../shared/src/map.ts";
import { paintTerrain } from "../src/render/terrain.ts";

test("terrain preserves the original RGBA pixels in all three themes", () => {
  // A thick ledge at the map edge, an enclosed pocket of air, a separate island and a thin platform.
  const rows = Array.from({ length: 16 }, (_, row) => Array.from({ length: 16 }, (_, col) => {
    const cave = row >= 6 && row <= 7 && col >= 5 && col <= 6;
    if (row >= 2 && row < 12 && col < 13 && !cave) return "#";
    if (col === 15 && row >= 3 && row <= 5) return "#";
    if (row === 13 && col >= 1 && col <= 5) return "=";
    return ".";
  }).join(""));
  // Captured before changing the distance calculation. The crop crosses the map edges and tile grid.
  const expected = {
    "sci-fi-interior": "fb9df6ab20ced0e7d45f920fee0973569dc46aa7e9a2a0db19a3ba650c58a53d",
    alien: "70be0c99a634cf284d5f35360bfdf6b003959d678216d27ee1169be871708cf7",
    bulkhead: "8b6b38576b3e2c62fe9d36ef5913678d7c8ad345f31c0796fa8fecb9689ac218",
  };
  for (const [theme, digest] of Object.entries(expected)) {
    const map = loadMap({ id: "terrain-fixture", name: "Terrain fixture", theme, tileSize: TILE, modes: ["dm"], rows });
    const pixels = paintTerrain(map, -7, -5, 270, 249);
    assert.equal(createHash("sha256").update(pixels).digest("hex"), digest, theme);
  }
});
