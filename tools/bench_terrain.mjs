import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { paintTerrain } from "../client/src/render/terrain.ts";
import { TILE } from "../shared/src/constants.ts";
import { loadMap } from "../shared/src/map.ts";
import { arenaMaps } from "../shared/test/map-catalog.ts";

const chunkSize = 16 * TILE;
for (const data of arenaMaps) {
  const map = loadMap(data);
  const chunks = [];
  for (let y = 0; y < map.height; y += chunkSize) {
    for (let x = 0; x < map.width; x += chunkSize) {
      chunks.push([x, y, Math.min(chunkSize, map.width - x), Math.min(chunkSize, map.height - y)]);
    }
  }
  const pixels = createHash("sha256");
  for (const chunk of chunks) pixels.update(paintTerrain(map, ...chunk));
  const runs = [];
  const timings = [];
  for (let run = 0; run < 7; run++) {
    let total = 0;
    for (const chunk of chunks) {
      const start = performance.now();
      paintTerrain(map, ...chunk);
      const elapsed = performance.now() - start;
      timings.push(elapsed);
      total += elapsed;
    }
    runs.push(total);
  }
  runs.sort((a, b) => a - b);
  timings.sort((a, b) => a - b);
  const median = runs[Math.floor(runs.length / 2)];
  const p95 = timings[Math.ceil(timings.length * 0.95) - 1];
  console.log(`${map.data.id}: ${chunks.length} chunks, ${median.toFixed(2)} ms median sweep, ${p95.toFixed(2)} ms p95 chunk, ${pixels.digest("hex")}`);
}
