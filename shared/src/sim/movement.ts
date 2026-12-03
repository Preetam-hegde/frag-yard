// Deterministic movement, shared by the server and client prediction. No time, random or I/O here.
import { BOUNDS, LIFT, MOVE, PLAYER, TELEPORT, TILE, TICK_MS } from "../constants.ts";
import type { GameMap, Tile } from "../map.ts";
import type { InputFrame, MoveState } from "../types.ts";

const EPS = 0.001;
const TIMER_EPSILON_MS = 1e-7;

export function createMoveState(x: number, y: number): MoveState {
  return {
    x, y, vx: 0, vy: 0, onGround: true, jetting: false,
    fuel: MOVE.fuelMax, airMs: 0, noJetMs: MOVE.fuelRefillDelayMs, dropMs: 0, upHeld: false,
    jumpBufferMs: 0, jumping: false, fuelEmpty: false, outMs: 0, empMs: 0, teleportMs: 0,
  };
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(value + step, target) : Math.max(value - step, target);
}

/** Does the body box with its bottom centre at (x, y) overlap a solid tile? */
export function blocked(map: GameMap, x: number, y: number): boolean {
  const left = Math.floor((x - PLAYER.width / 2) / TILE);
  const right = Math.floor((x + PLAYER.width / 2 - EPS) / TILE);
  const top = Math.floor((y - PLAYER.height) / TILE);
  const bottom = Math.floor((y - EPS) / TILE);
  for (let row = top; row <= bottom; row++)
    for (let col = left; col <= right; col++)
      if (map.tile(col, row) === "solid") return true;
  return false;
}

/** Top edge of a one-way platform crossed while falling from y0 to y1, or null. */
function platformCrossed(map: GameMap, x: number, y0: number, y1: number): number | null {
  const left = Math.floor((x - PLAYER.width / 2) / TILE);
  const right = Math.floor((x + PLAYER.width / 2 - EPS) / TILE);
  for (let row = Math.ceil((y0 - EPS) / TILE); row * TILE < y1; row++)
    for (let col = left; col <= right; col++)
      if (map.tile(col, row) === "oneway") return row * TILE;
  return null;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Does any tile of this kind sit in the row at height y under the body? */
function touches(map: GameMap, kind: Tile, x: number, y: number): boolean {
  const row = Math.floor((y - EPS) / TILE);
  const left = Math.floor((x - PLAYER.width / 2) / TILE);
  const right = Math.floor((x + PLAYER.width / 2 - EPS) / TILE);
  for (let col = left; col <= right; col++) if (map.tile(col, row) === kind) return true;
  return false;
}

function moveX(s: MoveState, map: GameMap, dt: number): void {
  const nextX = s.x + s.vx * dt;
  if (!blocked(map, nextX, s.y)) {
    s.x = nextX;
    return;
  }
  if (s.onGround) {
    const stepped = Math.floor((s.y - MOVE.stepHeight) / TILE + 1) * TILE;
    for (const y of [stepped, s.y - MOVE.stepHeight]) {
      if (y < s.y && s.y - y <= MOVE.stepHeight + EPS && !blocked(map, s.x, y) && !blocked(map, nextX, y)) {
        s.x = nextX;
        s.y = y;
        return;
      }
    }
  }
  const snapped = s.vx > 0
    ? Math.floor((nextX + PLAYER.width / 2) / TILE) * TILE - PLAYER.width / 2
    : Math.ceil((nextX - PLAYER.width / 2) / TILE) * TILE + PLAYER.width / 2;
  if (!blocked(map, snapped, s.y)) s.x = snapped;
  s.vx = 0;
}

function moveY(s: MoveState, map: GameMap, dt: number): boolean {
  const nextY = s.y + s.vy * dt;
  if (s.vy >= 0) {
    const platform = s.dropMs > 0 ? null : platformCrossed(map, s.x, s.y, nextY);
    if (blocked(map, s.x, nextY)) {
      const floor = Math.floor(nextY / TILE) * TILE;
      s.y = platform !== null ? Math.min(platform, floor) : floor;
    } else if (platform !== null) {
      s.y = platform;
    } else {
      s.y = nextY;
      return false;
    }
    s.vy = 0;
    return true;
  }
  if (!blocked(map, s.x, nextY)) {
    s.y = nextY;
    return false;
  }
  for (let n = 1; n <= MOVE.cornerNudge; n++) {
    for (const x of [s.x - n, s.x + n]) {
      if (!blocked(map, x, nextY) && !blocked(map, x, s.y)) {
        s.x = x;
        s.y = nextY;
        return false;
      }
    }
  }
  s.y = Math.ceil((nextY - PLAYER.height) / TILE) * TILE + PLAYER.height;
  s.vy = 0;
  s.jumping = false;
  return false;
}

/** Advance one fixed tick, changing `s` in place. */
export function stepMovement(s: MoveState, input: InputFrame, map: GameMap): void {
  const dt = TICK_MS / 1000;
  const pressedUp = input.up && !s.upHeld;
  s.upHeld = input.up;
  s.dropMs = Math.max(0, s.dropMs - TICK_MS);
  s.jumpBufferMs = pressedUp ? MOVE.jumpBufferMs : Math.max(0, s.jumpBufferMs - TICK_MS);

  // Run. Speed above the run limit (knockback, pads) bleeds off gently instead of snapping.
  const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const fast = Math.abs(s.vx) > MOVE.runSpeed && (direction === 0 || Math.sign(s.vx) === direction);
  if (s.onGround) {
    s.vx = approach(s.vx, direction * MOVE.runSpeed, MOVE.groundAccel * dt);
  } else if (fast) {
    s.vx = approach(s.vx, Math.sign(s.vx) * MOVE.runSpeed, MOVE.airDrag * dt);
  } else {
    s.vx = approach(s.vx, direction * MOVE.runSpeed, (direction === 0 ? MOVE.airDrag : MOVE.airAccel) * dt);
  }

  // Jump, with buffered presses and a short grace period after leaving a ledge.
  const canJump = s.onGround || (s.airMs <= MOVE.coyoteMs && !s.jumping && s.vy >= 0);
  if (canJump && s.jumpBufferMs > 0) {
    s.vy = -MOVE.jumpSpeed;
    s.onGround = false;
    s.jumping = true;
    s.jumpBufferMs = 0;
    s.airMs = 0;
  }
  if (s.jumping && !input.up && s.vy < 0) {
    s.vy *= MOVE.jumpCut;
    s.jumping = false;
  }
  if (s.onGround && input.down) s.dropMs = MOVE.dropThroughMs;

  // Jetpack and fuel.
  s.empMs = s.empMs > TICK_MS + TIMER_EPSILON_MS ? s.empMs - TICK_MS : 0;
  const lifted = !input.down && touches(map, "lift", s.x, s.y - PLAYER.height / 2);
  if (s.fuelEmpty && s.fuel >= MOVE.fuelRestart) s.fuelEmpty = false;
  s.jetting = !lifted && s.empMs === 0 && input.up && !s.onGround && s.airMs >= MOVE.jetDelayMs && !s.fuelEmpty && s.fuel > 0;
  s.vy += lifted ? 0 : MOVE.gravity * dt;
  if (lifted) {
    s.jumping = false;
    s.onGround = false;
    s.vy = approach(s.vy, -LIFT.riseSpeed, LIFT.accel * dt);
    s.fuel = Math.min(MOVE.fuelMax, s.fuel + LIFT.fuelRefill * dt);
  } else if (s.jetting) {
    s.jumping = false;
    // Thrust never slows a faster rise (a jump or pad); it only caps what the jet itself adds.
    const before = s.vy;
    s.vy = Math.max(s.vy - MOVE.jetThrust * dt, Math.min(before, -MOVE.jetMaxRise));
    s.fuel = Math.max(0, s.fuel - MOVE.fuelDrain * dt);
    if (s.fuel === 0) s.fuelEmpty = true;
    s.noJetMs = 0;
  } else {
    s.noJetMs += TICK_MS;
    if (s.noJetMs >= MOVE.fuelRefillDelayMs) {
      const rate = s.onGround ? MOVE.fuelRefillGround : MOVE.fuelRefillAir;
      s.fuel = Math.min(MOVE.fuelMax, s.fuel + rate * dt);
    }
  }
  if (s.vy >= 0) s.jumping = false;
  s.vx = clamp(s.vx, -MOVE.maxSpeed, MOVE.maxSpeed);
  s.vy = clamp(s.vy, -MOVE.maxSpeed, MOVE.maxFall);

  moveX(s, map, dt);
  const wasOnGround = s.onGround;
  let grounded = moveY(s, map, dt);
  // Stay glued to the ground when walking down a step.
  if (!grounded && wasOnGround && s.vy >= 0 && s.dropMs === 0 && direction !== 0) {
    const below = Math.floor(s.y / TILE + 1) * TILE;
    if (below - s.y <= MOVE.stepHeight + EPS && !blocked(map, s.x, below)
        && (blocked(map, s.x, below + 1) || platformCrossed(map, s.x, below, below + 1) !== null)) {
      s.y = below;
      s.vy = 0;
      grounded = true;
    }
  }
  s.onGround = grounded;
  s.airMs = grounded ? 0 : s.airMs + TICK_MS;

  if (touches(map, "pad", s.x, s.y) && s.vy >= 0) {
    s.vy = -MOVE.padSpeed;
    s.onGround = false;
    s.jumping = false;
    s.airMs = MOVE.coyoteMs + TICK_MS;
  }

  if (touches(map, "teleport", s.x, s.y)) {
    if (s.teleportMs === 0) s.x = map.width - s.x;
    s.teleportMs = TELEPORT.cooldownMs;
  } else {
    s.teleportMs = Math.max(0, s.teleportMs - TICK_MS);
  }

  // Open edges: a hard invisible wall, and a timer the engine turns into death.
  const minX = -BOUNDS.hardMargin;
  const maxX = map.width + BOUNDS.hardMargin;
  const minY = -BOUNDS.hardMargin;
  if (s.x < minX || s.x > maxX) { s.x = clamp(s.x, minX, maxX); s.vx = 0; }
  if (s.y < minY) { s.y = minY; s.vy = Math.max(0, s.vy); }
  const outside = s.x < 0 || s.x > map.width || s.y < 0;
  s.outMs = outside ? s.outMs + TICK_MS : 0;
}

/** Should the engine kill a body in this state because of the map edges? */
export function outOfBounds(s: MoveState, map: GameMap): "fall" | "bounds" | null {
  if (s.y > map.height + BOUNDS.fallDepth) return "fall";
  return s.outMs >= BOUNDS.graceMs - TIMER_EPSILON_MS ? "bounds" : null;
}
