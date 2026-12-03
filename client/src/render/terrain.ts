// The ground, painted pixel by pixel from the map's solid tiles so that islands have lit tops, dark
// cores and ragged undersides instead of a grid of squares. Each theme is a place: aurora ice, a
// firefly meadow, a station under shooting stars, sandstone caves, a timber outpost. Everything is a function of world pixels, so the
// chunks join without seams. Only drawing: collision stays with the tiles.
import { TILE } from "../../../shared/src/constants.ts";
import type { GameMap } from "../../../shared/src/map.ts";

type Rgb = readonly [number, number, number];
const INK: Rgb = [14, 10, 22];
const WHITE: Rgb = [255, 255, 255];
/** How far around a chunk the ground is looked at: deeper than any shading reaches. */
const MARGIN = 32;

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function noise(x: number, y: number, cell: number, seed: number): number {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
  const ease = (v: number) => v * v * (3 - 2 * v);
  const fx = ease(x / cell - gx), fy = ease(y / cell - gy);
  const at = (i: number, j: number) => (hash(i, j, seed) % 1000) / 1000;
  return (at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx) * (1 - fy) + (at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx) * fy;
}

/** One solid pixel: how deep it sits and where its nearest air is. */
interface Spot {
  x: number; y: number;
  /** Pixels to the nearest air. */
  depth: number;
  /** Pixels up to air, 0 if there is none close above. */
  top: number;
  left: boolean; right: boolean; below: boolean;
  /** Part of a built wall or floor, one tile thick. */
  thin: boolean;
}
type Put = (x: number, y: number, colour: Rgb, alpha?: number) => void;

interface Style {
  solid(s: Spot): Rgb;
  /** Dressing in the air: `up` pixels above ground, or `down` pixels under it. */
  above?(x: number, row: number, up: number): { colour: Rgb; alpha: number } | undefined;
  under?(x: number, row: number, down: number): { colour: Rgb; alpha: number } | undefined;
  ledge(put: Put, x: number, y: number, worldX: number, open: { left: boolean; right: boolean; worldY: number }): void;
}

/** Cobbled stone: cells of a jittered grid, dark in the cracks, lit from the upper left. */
function stone(s: Spot, base: Rgb, deep: Rgb, shine: Rgb): Rgb {
  const gx = Math.floor(s.x / 13), gy = Math.floor(s.y / 11);
  let first = 1e9, second = 1e9, cell = 0, dx = 0, dy = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const i = gx + a, j = gy + b;
    const ox = s.x - (i * 13 + (hash(i, j, 1) % 12)), oy = s.y - (j * 11 + (hash(i, j, 2) % 10));
    const d = Math.hypot(ox, oy * 1.25);
    if (d < first) { second = first; first = d; cell = hash(i, j, 3); dx = ox; dy = oy; }
    else if (d < second) second = d;
  }
  let colour = mix(deep, base, 0.35 + 0.65 * ((cell % 100) / 100));
  if (second - first < 1.3) colour = mix(colour, INK, 0.5);
  else if (dx + dy < -4) colour = mix(colour, shine, 0.16);
  else if (dx + dy > 5) colour = mix(colour, INK, 0.18);
  const fall = Math.min(1, Math.max(0, (s.depth - 5) / 22 + (noise(s.x, s.y, 9, 5) - 0.5) * 0.35));
  return mix(colour, mix(deep, INK, 0.72), fall * 0.9);
}

/** Rock under a soft cap (snow, or turf) of `thick` pixels. */
function capped(s: Spot, base: Rgb, deep: Rgb, cap: Rgb, light: Rgb, thick: number): Rgb {
  const lip = thick + Math.floor(noise(s.x, 0, 6, 9) * 4);
  if (s.depth === 1) return INK;
  if (s.top && s.top <= lip) return s.top <= 3 ? light : s.top <= lip - 2 ? cap : mix(cap, base, 0.55);
  const colour = stone(s, base, deep, light);
  if (s.depth <= 2 && s.left) return mix(colour, cap, 0.45);
  if (s.depth <= 3 && s.right) return mix(colour, INK, 0.45);
  return colour;
}

function bands(put: Put, x: number, y: number, colours: readonly Rgb[]): void {
  for (let i = 0; i < TILE; i++) colours.forEach((colour, j) => put(x + i, y + j, colour));
}

const ICE_BASE: Rgb = [96, 110, 146], ICE_DEEP: Rgb = [38, 44, 72], SNOW: Rgb = [176, 206, 240], FROST: Rgb = [236, 248, 255];
const ice: Style = {
  solid: s => capped(s, ICE_BASE, ICE_DEEP, SNOW, FROST, 6),
  under(x, row, down) {
    const column = Math.floor(x / 3), seed = hash(column, row, 12);
    const length = seed % 13 < 4 ? 4 + (seed % 11) : 0;
    const wide = down <= length / 2 ? 3 : 1;
    if (down > length || (wide === 1 && x % 3 !== 1)) return;
    return { colour: down < 3 || x % 3 === 0 ? FROST : SNOW, alpha: 0.85 };
  },
  ledge(put, x, y, worldX, open) {
    bands(put, x, y, [INK, FROST, FROST, SNOW, ICE_BASE, ICE_DEEP, INK]);
    for (let i = 0; i < TILE; i++) {
      const drop = hash(Math.floor((worldX + i) / 3), y, 15) % 9;
      if (drop < 4 && (worldX + i) % 3 === 1) for (let k = 0; k <= drop + 1; k++) put(x + i, y + 7 + k, SNOW, 0.8);
    }
    if (open.left) put(x, y + 1, INK);
    if (open.right) put(x + TILE - 1, y + 1, INK);
  },
};

const SOIL: Rgb = [104, 78, 66], SOIL_DEEP: Rgb = [40, 28, 34], TURF: Rgb = [86, 160, 70], LEAF: Rgb = [176, 228, 108];
const WOOD: Rgb = [150, 100, 62], BARK: Rgb = [86, 54, 42];
/** Heights of a tuft of grass, by pixel across it. */
const TUFT: Record<number, number> = { 8: 3, 9: 5, 10: 3, 11: 7, 12: 4, 13: 2 };
const moss: Style = {
  solid: s => capped(s, SOIL, SOIL_DEEP, TURF, LEAF, 6),
  above(x, row, up) {
    if (hash(Math.floor(x / 20), row, 11) % 3 !== 0 || up > (TUFT[((x % 20) + 20) % 20] ?? 0)) return;
    return { colour: up < 3 ? TURF : LEAF, alpha: 1 };
  },
  under(x, row, down) {
    const seed = hash(Math.floor(x / 2), row, 12);
    if (seed % 23 > 4 || down > 3 + (seed % 17)) return;
    const leaf = down % 4 === 0 && x % 2 === 0;
    return { colour: leaf ? LEAF : mix(TURF, INK, 0.35), alpha: leaf ? 0.95 : 0.85 };
  },
  ledge(put, x, y, worldX, open) {
    bands(put, x, y, [INK, LEAF, TURF, WOOD, WOOD, BARK, INK]);
    for (let i = 0; i < TILE; i++) {
      if ((worldX + i) % 12 === 0) for (let j = 3; j < 6; j++) put(x + i, y + j, INK);
      if ((worldX + i) % 12 === 5) put(x + i, y + 4, BARK);
      if (hash(worldX + i, y, 16) % 7 === 0) put(x + i, y + 3, TURF);
    }
    if (open.left || open.right) for (let j = 7; j < 11; j++) for (let i = 0; i < 3; i++) put(x + (open.left ? 2 : 11) + i, y + j, BARK);
  },
};

const STEEL: Rgb = [96, 104, 128], HULL: Rgb = [36, 38, 58], GLINT: Rgb = [186, 198, 224], AMBER: Rgb = [255, 176, 72];
const station: Style = {
  solid(s) {
    if (s.depth === 1) return INK;
    if (s.top && s.top <= 9) return s.top <= 3 ? GLINT : s.top <= 5 ? STEEL : s.top <= 7 ? (Math.floor(s.x / 6) % 4 ? AMBER : INK) : INK;
    const row = Math.floor(s.y / 32), shifted = s.x + (row % 2 ? 16 : 0), panel = Math.floor(shifted / 48);
    const x = ((shifted % 48) + 48) % 48, y = ((s.y % 32) + 32) % 32, kind = hash(panel, row, 21) % 10;
    let colour = mix(HULL, STEEL, 0.4 + (hash(panel, row, 22) % 40) / 100);
    if (x === 0 || y === 0) colour = mix(colour, INK, 0.7);
    else if (x === 1 || y === 1) colour = mix(colour, WHITE, 0.16);
    else if (x === 47 || y === 31) colour = mix(colour, INK, 0.35);
    if ((x === 4 || x === 5 || x === 43 || x === 44) && (y === 4 || y === 5 || y === 26 || y === 27))
      colour = y === 4 || y === 26 ? mix(STEEL, WHITE, 0.35) : mix(colour, INK, 0.5);
    if (kind === 0 && x >= 10 && x < 38 && y >= 9 && y < 23) colour = y % 4 < 2 ? mix(HULL, INK, 0.6) : mix(STEEL, INK, 0.2);
    if (kind === 1 && x >= 18 && x < 30 && y >= 14 && y < 17) colour = y === 14 ? WHITE : [120, 232, 255];
    colour = mix(colour, mix(HULL, INK, 0.6), Math.min(1, Math.max(0, (s.depth - 14) / 24)) * 0.85);
    if (s.depth <= 3 && (s.left || s.right || s.below)) return s.depth === 2 ? mix(STEEL, WHITE, 0.2) : mix(STEEL, INK, 0.2);
    return colour;
  },
  under(x, row, down) {
    const across = ((x % 48) + 48) % 48;
    // a lamp now and then, and the light under it
    if (hash(Math.floor(x / 48), row, 32) % 3 === 0 && Math.abs(across - 24) <= 8) {
      const off = Math.abs(across - 24);
      if (down <= 6 && off <= 2) return { colour: off === 2 ? INK : STEEL, alpha: 1 };
      if (down <= 8 && off <= 1) return { colour: [255, 226, 160], alpha: 1 };
      if (down > 8 && down < 26 && off <= down / 3) return { colour: AMBER, alpha: 0.12 * (1 - down / 27) };
      return;
    }
    // and cables slung between brackets
    if (hash(Math.floor(x / 40), row, 31) % 3 !== 0) return;
    const sag = Math.round(9 * (1 - (((((x % 40) + 40) % 40) - 20) / 20) ** 2)) + 2;
    if (down === sag) return { colour: INK, alpha: 1 };
    if (down === sag + 1) return { colour: STEEL, alpha: 1 };
  },
  ledge(put, x, y, worldX, open) {
    bands(put, x, y, [INK, GLINT, STEEL, AMBER, HULL, INK]);
    for (let i = 0; i < TILE; i++) {
      const at = (worldX + i) % 8;
      if (at < 2) for (let j = 3; j < 5; j++) put(x + i, y + j, INK);
      put(x + i, y + 6 + Math.floor(Math.abs(at - 4) / 2), STEEL);
      put(x + i, y + 9, mix(STEEL, INK, 0.4));
    }
    if (open.left) put(x, y + 3, GLINT);
    if (open.right) put(x + TILE - 1, y + 3, GLINT);
  },
};

const SANDSTONE: Rgb = [166, 116, 74], UMBER: Rgb = [72, 44, 36], SAND: Rgb = [226, 180, 112], PALE: Rgb = [250, 222, 160];
const catacomb: Style = {
  solid(s) {
    const colour = capped(s, SANDSTONE, UMBER, SAND, PALE, 3);
    if (s.depth > 1 && s.below && s.depth <= 4) return mix(colour, INK, 0.35);
    // courses of old masonry showing through the rock
    const band = Math.floor(s.y / 48), course = ((s.y % 48) + 48) % 48;
    if (s.depth > 7 && hash(Math.floor(s.x / 64), band, 41) % 4 === 0 && course < 20) {
      const shifted = s.x + (course < 10 ? 0 : 11);
      if (course % 10 === 0 || ((shifted % 22) + 22) % 22 === 0) return mix(UMBER, INK, 0.6);
      return mix(UMBER, SANDSTONE, course % 10 === 1 ? 0.75 : 0.5);
    }
    return colour;
  },
  under(x, row, down) {
    const column = Math.floor(x / 5), seed = hash(column, row, 42);
    const length = seed % 11 < 3 ? 5 + (seed % 13) : 0;
    const across = ((x % 5) + 5) % 5, half = 2.5 * (1 - down / (length + 1));
    if (down > length || Math.abs(across - 2) > half) return;
    return { colour: across < 2 ? SANDSTONE : UMBER, alpha: 1 };
  },
  ledge(put, x, y, worldX, open) {
    bands(put, x, y, [INK, PALE, SAND, SANDSTONE, UMBER, INK]);
    for (let i = 0; i < TILE; i++) {
      if (((worldX + i) % 24 + 24) % 24 === 0) for (let j = 1; j < 5; j++) put(x + i, y + j, INK);
      if (hash(worldX + i, open.worldY, 43) % 9 === 0) put(x + i, y + 6, UMBER, 0.9);
    }
    if (open.left) put(x, y + 1, INK);
    if (open.right) put(x + TILE - 1, y + 1, INK);
  },
};

const TIMBER: Rgb = [158, 106, 62], RESIN: Rgb = [214, 160, 92], PITCH: Rgb = [90, 56, 40];
const CLAY: Rgb = [108, 92, 80], CLAY_DEEP: Rgb = [42, 34, 38], STRAW: Rgb = [196, 158, 62], WHEAT: Rgb = [244, 214, 112];
const NAIL: Rgb = [64, 62, 70], TIN: Rgb = [150, 150, 150], RUST: Rgb = [178, 86, 48];
/** Logs eight pixels high, with joints and a nail by each. */
function planks(x: number, y: number): Rgb {
  const row = Math.floor(y / 8), line = ((y % 8) + 8) % 8, along = (((x + hash(row, 0, 51) % 40) % 40) + 40) % 40;
  if (line === 0 || along === 0) return PITCH;
  if (line === 4 && (along === 3 || along === 37)) return NAIL;
  if (line === 1) return RESIN;
  return line === 7 || hash(Math.floor(x / 5), y, 52) % 6 === 0 ? mix(TIMBER, PITCH, 0.55) : TIMBER;
}
const timber: Style = {
  solid(s) {
    if (s.depth === 1) return INK;
    if (s.thin) return planks(s.x, s.y);
    return capped(s, CLAY, CLAY_DEEP, STRAW, WHEAT, 5);
  },
  above(x, row, up) {
    if (hash(Math.floor(x / 26), row, 53) % 4 !== 0 || up > (TUFT[((x % 26) + 26) % 26] ?? 0)) return;
    return { colour: up < 3 ? STRAW : WHEAT, alpha: 1 };
  },
  ledge(put, x, y, worldX, open) {
    bands(put, x, y, [INK, TIN, TIN, RUST, PITCH, INK]);
    for (let i = 0; i < TILE; i++) {
      const at = (((worldX + i) % 6) + 6) % 6;
      if (at < 2) for (let j = 1; j < 4; j++) put(x + i, y + j, at === 0 ? WHITE : RUST, at === 0 ? 0.35 : 0.8);
      if (at === 4) put(x + i, y + 6, INK);
    }
    if (open.left || open.right) for (let j = 6; j < 11; j++) for (let i = 0; i < 3; i++) put(x + (open.left ? 1 : 12) + i, y + j, i === 1 ? TIMBER : PITCH);
  },
};

const STYLES: Record<string, Style> = { "sci-fi-interior": ice, alien: moss, bulkhead: station, catacombs: catacomb, outpost: timber };

/** Four-way pixel distance to air. Solid pixels deeper than MARGIN keep the value 255. */
function terrainDepths(map: GameMap, left: number, top: number, wide: number, tall: number): Uint8Array {
  const deep = 255;
  const depths = new Uint8Array(wide * tall);
  const firstX = Math.floor(left);

  // Visit whole tile spans and pull distances from the top and left.
  for (let y = 0; y < tall; y++) {
    const row = Math.floor((top + y) / TILE);
    const start = y * wide;
    for (let x = 0; x < wide;) {
      const col = Math.floor((firstX + x) / TILE);
      const end = Math.min(wide, (col + 1) * TILE - firstX);
      if (map.tile(col, row) !== "solid") {
        x = end;
        continue;
      }
      for (; x < end; x++) {
        const i = start + x;
        const above = depths[i - wide] ?? deep;
        const before = x === 0 ? deep : depths[i - 1]!;
        const distance = Math.min(above, before) + 1;
        depths[i] = distance <= MARGIN ? distance : deep;
      }
    }
  }

  // Sweep back from the bottom and right to finish the distance in every direction.
  for (let y = tall - 1; y >= 0; y--) {
    const start = y * wide;
    for (let x = wide - 1; x >= 0; x--) {
      const i = start + x;
      if (depths[i]! <= 1) continue;
      const below = depths[i + wide] ?? deep;
      const after = x === wide - 1 ? deep : depths[i + 1]!;
      const distance = Math.min(below, after) + 1;
      if (distance <= MARGIN && distance < depths[i]!) depths[i] = distance;
    }
  }
  return depths;
}

/** RGBA pixels of the ground in the world rectangle at (left, top); air stays clear. */
export function paintTerrain(map: GameMap, left: number, top: number, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const style = STYLES[map.data.theme] ?? ice;
  const out = new Uint8ClampedArray(width * height * 4);
  const put: Put = (x, y, colour, alpha = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4, under = out[i + 3]! / 255, total = alpha + under * (1 - alpha);
    for (let c = 0; c < 3; c++) out[i + c] = (colour[c]! * alpha + out[i + c]! * under * (1 - alpha)) / total;
    out[i + 3] = total * 255;
  };

  const wide = width + MARGIN * 2;
  const depth = terrainDepths(map, left - MARGIN, top - MARGIN, wide, height + MARGIN * 2);
  const solid = (x: number, y: number) => depth[(y + MARGIN) * wide + x + MARGIN]! > 0;

  const rock = (c: number, r: number) => map.tile(c, r) === "solid";
  const thick = (c: number, r: number) => [-1, 1].some(i => [-1, 1].some(j => rock(c + i, r) && rock(c, r + j) && rock(c + i, r + j)));
  // built things: four or more thin tiles in a line. The odd rocky drip under an island stays rock.
  const slim = (c: number, r: number) => rock(c, r) && !thick(c, r);
  const line = (c: number, r: number, dc: number, dr: number) => {
    let length = 1;
    for (const way of [1, -1]) for (let k = 1; length < 4 && slim(c + dc * k * way, r + dr * k * way); k++) length++;
    return length >= 4;
  };
  const built = (c: number, r: number) => !thick(c, r) && (line(c, r, 1, 0) || line(c, r, 0, 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const wx = left + x, wy = top + y;
    if (solid(x, y)) {
      let up = 0;
      for (let k = 1; k <= 12 && !up; k++) if (!solid(x, y - k)) up = k;
      put(x, y, style.solid({ x: wx, y: wy, depth: depth[(y + MARGIN) * wide + x + MARGIN]!, top: up,
        left: !solid(x - 3, y), right: !solid(x + 3, y), below: !solid(x, y + 3),
        thin: built(Math.floor(wx / TILE), Math.floor(wy / TILE)) }));
      continue;
    }
    for (let k = 1; k <= 8 && style.above; k++) if (solid(x, y + k)) {
      const dress = style.above(wx, Math.floor((wy + k) / TILE), k);
      if (dress) put(x, y, dress.colour, dress.alpha);
      break;
    }
    for (let k = 1; k <= 26 && style.under; k++) if (solid(x, y - k)) {
      const dress = style.under(wx, Math.floor((wy - k) / TILE), k);
      if (dress) put(x, y, dress.colour, dress.alpha);
      break;
    }
  }

  // thin platforms, with a row of tiles above the rectangle in case something of theirs hangs into it
  for (let row = Math.floor(top / TILE) - 1; row * TILE < top + height; row++) {
    for (let col = Math.floor(left / TILE); col * TILE < left + width; col++) {
      if (map.tile(col, row) !== "oneway") continue;
      style.ledge(put, col * TILE - left, row * TILE - top, col * TILE,
        { left: map.tile(col - 1, row) !== "oneway", right: map.tile(col + 1, row) !== "oneway", worldY: row * TILE });
    }
  }
  return out;
}
