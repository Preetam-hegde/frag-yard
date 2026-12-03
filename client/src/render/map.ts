import { TILE } from "../../../shared/src/constants.ts";
import { lasersOn } from "../../../shared/src/map.ts";
import type { GameMap } from "../../../shared/src/map.ts";
import { UI } from "../../../shared/src/theme.ts";
import { VIEW } from "../game/camera.ts";
import { canvas2d } from "./character.ts";
import { drawSky } from "./sky.ts";
import { paintTerrain } from "./terrain.ts";

const chunkTiles = 16;
const chunkSize = chunkTiles * TILE;
// A viewport intersects at most 12 chunks. Keep a few more for small camera reversals.
const maxChunks = 16;
interface TerrainChunk {
  canvas?: HTMLCanvasElement;
  lasers: { x: number; y: number }[];
}
let terrainCache: { map: GameMap; chunks: Map<number, TerrainChunk> } | undefined;

export function loadTheme(name: string): Promise<Theme | undefined> {
  const pending = themes.get(name);
  if (pending) return pending;
  const dir = `/assets/themes/${name}/`;
  const request = (async () => {
    const atlas = await optionalJson<ThemeManifest>(dir + "theme.json");
    if (!atlas || atlas.tileSize !== TILE) return;
    const [tiles, ...background] = await Promise.all([atlas.tiles, ...atlas.background].map(file => loadImage(dir + file)));
    return { tiles, background, atlas };
  })().catch(() => undefined);
  themes.set(name, request);
  return request;
}

export function drawMap(ctx: CanvasRenderingContext2D, map: GameMap, x: number, y: number, tick: number) {
  drawSky(ctx, map.data.theme, x, y, map.height, tick);
  // map geometry is fixed for the lifetime of a GameMap
  if (terrainCache?.map !== map) terrainCache = { map, chunks: new Map() };
  const chunks = terrainCache.chunks;
  const laserActive = lasersOn(tick);
  const right = Math.ceil(Math.min(map.width, x + VIEW.width) / chunkSize);
  const bottom = Math.ceil(Math.min(map.height, y + VIEW.height) / chunkSize);
  const left = Math.max(0, Math.floor(x / chunkSize));
  for (let row = Math.max(0, Math.floor(y / chunkSize)); row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const key = row * map.cols + col;
      let chunk = chunks.get(key);
      if (chunk) {
        chunks.delete(key);
      } else {
        chunk = buildTerrainChunk(map, col * chunkTiles, row * chunkTiles);
        if (chunks.size === maxChunks) chunks.delete(chunks.keys().next().value!);
      }
      chunks.set(key, chunk);
      if (chunk.canvas) ctx.drawImage(chunk.canvas, col * chunkSize, row * chunkSize);
      for (const laser of chunk.lasers) {
        ctx.fillStyle = laserActive ? UI.danger : UI.muted;
        ctx.fillRect(laser.x + 7, laser.y, 2, laserActive ? TILE : 4);
        if (laserActive) ctx.fillRect(laser.x + 4, laser.y + 6, 8, 2);
      }
    }
  }
}

function buildTerrainChunk(map: GameMap, firstCol: number, firstRow: number): TerrainChunk {
  const width = Math.min(chunkTiles, map.cols - firstCol) * TILE;
  const height = Math.min(chunkTiles, map.rows - firstRow) * TILE;
  const lasers: TerrainChunk["lasers"] = [];
  const surface = canvas2d(width, height);
  const { ctx } = surface;
  ctx.putImageData(new ImageData(paintTerrain(map, firstCol * TILE, firstRow * TILE, width, height), width, height), 0, 0);
  for (let row = firstRow; row < firstRow + height / TILE; row++) {
    for (let col = firstCol; col < firstCol + width / TILE; col++) {
      const tile = map.tile(col, row);
      const px = (col - firstCol) * TILE;
      const py = (row - firstRow) * TILE;
      if (tile === "laser") lasers.push({ x: col * TILE, y: row * TILE });
      else if (tile === "pad") {
        // a sprung plate with an arrow on it
        ctx.fillStyle = UI.ink;
        ctx.fillRect(px, py + 12, TILE, 4);
        ctx.fillStyle = UI.muted;
        ctx.fillRect(px + 3, py + 10, 2, 3);
        ctx.fillRect(px + 11, py + 10, 2, 3);
        ctx.fillStyle = UI.accent;
        ctx.fillRect(px + 1, py + 8, TILE - 2, 3);
        ctx.fillStyle = UI.gold;
        ctx.fillRect(px + 1, py + 8, TILE - 2, 1);
        ctx.fillRect(px + 7, py + 2, 2, 5);
        ctx.fillRect(px + 5, py + 4, 6, 1);
        ctx.fillRect(px + 6, py + 3, 4, 1);
      } else if (tile === "teleport") {
        ctx.fillStyle = UI.energy;
        ctx.fillRect(px + 1, py + 13, TILE - 2, 3);
      } else if (tile === "lift") {
        ctx.fillStyle = UI.edge;
        ctx.fillRect(px + 7, py, 2, 4);
      }
    }
  }
  return { canvas: surface.canvas, lasers };
}
