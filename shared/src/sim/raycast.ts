import { PLAYER, TILE } from "../constants.ts";
import type { GameMap } from "../map.ts";
import type { Vec2 } from "../types.ts";

export interface Intersection {
  distance: number;
  normal: Vec2;
}

export function pointOnRay(from: Vec2, direction: Vec2, distance: number): Vec2 {
  return { x: from.x + direction.x * distance, y: from.y + direction.y * distance };
}

export function directionOf(aim: number): Vec2 {
  return { x: Math.cos(aim), y: Math.sin(aim) };
}

/** Ray vs axis-aligned box, with a normal on the face the ray enters. */
function box(
  from: Vec2, direction: Vec2, limit: number, left: number, top: number, right: number, bottom: number,
): Intersection | null {
  const x = axis(from.x, direction.x, left, right);
  const y = axis(from.y, direction.y, top, bottom);
  if (!x || !y) return null;
  const enter = Math.max(x.near, y.near);
  const exit = Math.min(x.far, y.far);
  if (exit <= 0 || enter > exit || enter > limit) return null;
  const normal = { x: x.near >= y.near ? -Math.sign(direction.x) : 0,
    y: y.near >= x.near ? -Math.sign(direction.y) : 0 };
  return { distance: Math.max(0, enter), normal };
}

function axis(origin: number, direction: number, low: number, high: number) {
  if (direction === 0) return origin >= low && origin <= high ? { near: -Infinity, far: Infinity } : null;
  return direction > 0
    ? { near: (low - origin) / direction, far: (high - origin) / direction }
    : { near: (high - origin) / direction, far: (low - origin) / direction };
}

export function rayBody(from: Vec2, direction: Vec2, limit: number, feet: Vec2, radius = 0): Intersection | null {
  return box(from, direction, limit, feet.x - PLAYER.width / 2 - radius, feet.y - PLAYER.height - radius,
    feet.x + PLAYER.width / 2 + radius, feet.y + radius);
}

/** Visit tile boundaries in order. Thin platforms only intercept a downward grenade crossing their top. */
export function rayWall(
  map: GameMap, from: Vec2, direction: Vec2, limit: number, platforms = false,
): Intersection | null {
  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  let col = Math.floor(from.x / TILE);
  let row = Math.floor(from.y / TILE);
  if (stepX < 0 && from.x === col * TILE) col--;
  if (stepY < 0 && from.y === row * TILE) row--;
  let nextX = stepX ? ((col + Number(stepX > 0)) * TILE - from.x) / direction.x : Infinity;
  let nextY = stepY ? ((row + Number(stepY > 0)) * TILE - from.y) / direction.y : Infinity;
  const deltaX = stepX ? TILE / Math.abs(direction.x) : Infinity;
  const deltaY = stepY ? TILE / Math.abs(direction.y) : Infinity;
  let distance = 0;
  let normal = { x: 0, y: 0 };
  while (distance <= limit) {
    const tile = map.tile(col, row);
    if (tile === "solid" || (platforms && tile === "oneway" && stepY > 0
        && (normal.y < 0 || (distance === 0 && from.y === row * TILE)))) {
      return { distance, normal: tile === "oneway" ? { x: 0, y: -1 } : normal };
    }
    const crossesX = nextX <= nextY;
    const crossesY = nextY <= nextX;
    distance = Math.min(nextX, nextY);
    normal = { x: crossesX ? -stepX : 0, y: crossesY ? -stepY : 0 };
    if (crossesX) {
      col += stepX;
      nextX += deltaX;
    }
    if (crossesY) {
      row += stepY;
      nextY += deltaY;
    }
  }
  return null;
}

/** Sweep the disc's collision box through nearby solid tiles. */
export function sweepWalls(
  map: GameMap, from: Vec2, direction: Vec2, limit: number, radius: number,
): Intersection | null {
  const to = pointOnRay(from, direction, limit);
  const fromCol = Math.floor((Math.min(from.x, to.x) - radius) / TILE);
  const toCol = Math.floor((Math.max(from.x, to.x) + radius) / TILE);
  const fromRow = Math.floor((Math.min(from.y, to.y) - radius) / TILE);
  const toRow = Math.floor((Math.max(from.y, to.y) + radius) / TILE);
  let first: Intersection | null = null;
  for (let row = fromRow; row <= toRow; row++) {
    for (let col = fromCol; col <= toCol; col++) {
      if (map.tile(col, row) !== "solid") continue;
      const hit = box(from, direction, limit, col * TILE - radius, row * TILE - radius,
        (col + 1) * TILE + radius, (row + 1) * TILE + radius);
      if (!hit) continue;
      if (!first || hit.distance < first.distance) first = hit;
      else if (hit.distance === first.distance) {
        first.normal.x ||= hit.normal.x;
        first.normal.y ||= hit.normal.y;
      }
    }
  }
  return first;
}

export function wallBetween(map: GameMap, from: Vec2, to: Vec2): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return length > 0 && rayWall(map, from, { x: dx / length, y: dy / length }, length) !== null;
}
