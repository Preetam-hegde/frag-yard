// Wildlife that lives in the arenas. Scenery only: it never touches the fight.
import { TILE } from "../../../shared/src/constants.ts";
import type { GameMap } from "../../../shared/src/map.ts";

/** `air` critters drift about; the others sit on the floor. Sheets are baked by tools/build_fx.mjs. */
const WILDLIFE: Record<string, { floor: string[]; air: string[] }> = {
  "sci-fi-interior": { floor: ["slime"], air: ["butterfly", "bat"] },
  bulkhead: { floor: ["frog"], air: ["bat", "jellyfish"] },
  alien: { floor: ["slime", "frog"], air: ["butterfly", "jellyfish"] },
  catacombs: { floor: ["slime"], air: ["bat"] },
  outpost: { floor: ["frog"], air: ["butterfly"] },
};

const PER_KIND = 5;
/** Tiles kept between two critters, and between a critter and anything you can pick up or spawn on. */
const APART = 14, CLEAR_OF = 4;

export interface Critter { sheet: string; x: number; y: number; air: boolean; phase: number }

/** A fixed shuffle, so every player sees the same animals in the same places. */
const hash = (col: number, row: number) => (Math.imul(col, 73856093) ^ Math.imul(row, 19349663)) >>> 0;

export function placeCritters(map: GameMap): Critter[] {
  const wildlife = WILDLIFE[map.data.theme];
  if (!wildlife) return [];
  const taken = [...map.pickups, ...map.spawns].map(spot => ({ col: spot.x / TILE, row: spot.y / TILE, gap: CLEAR_OF }));
  const open = (col: number, row: number, wide: number, tall: number) => {
    for (let dy = 0; dy < tall; dy++)
      for (let dx = -wide; dx <= wide; dx++) if (map.tile(col + dx, row - dy) !== "empty") return false;
    return true;
  };
  const floor: [number, number][] = [], air: [number, number][] = [];
  for (let row = 5; row < map.rows - 1; row++)
    for (let col = 3; col < map.cols - 3; col++) {
      const under = map.tile(col, row + 1);
      if ((under === "solid" || under === "oneway") && open(col, row, 2, 4)) floor.push([col, row]);
      // in open sky, but with ground not far below, so it is seen from where people fight
      else if (open(col, row, 3, 5) && [3, 4, 5, 6].some(d => map.tile(col, row + d) === "solid")) air.push([col, row]);
    }
  const out: Critter[] = [];
  for (const [spots, sheets, flies] of [[floor, wildlife.floor, false], [air, wildlife.air, true]] as const) {
    let count = 0;
    for (const [col, row] of [...spots].sort((a, b) => hash(...a) - hash(...b))) {
      if (count >= PER_KIND) break;
      if (taken.some(t => Math.hypot(t.col - col, t.row - row) < t.gap)) continue;
      taken.push({ col, row, gap: APART });
      out.push({ sheet: sheets[count % sheets.length]!, x: (col + 0.5) * TILE, y: flies ? (row - 2) * TILE : (row + 1) * TILE,
        air: flies, phase: (hash(col, row) % 1000) / 100 });
      count++;
    }
  }
  return out;
}
