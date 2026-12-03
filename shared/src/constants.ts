// Frozen contract. See AGENTS.md before changing. Units: pixels, seconds, radians.

export const TICK_RATE = 60;
export const TICK_MS = 1000 / TICK_RATE;
export const PATCH_RATE = 30;

export const TILE = 16;

export const PLAYER = {
  width: 14,
  height: 34,
  maxHp: 100,
  /** Shoulder position relative to the feet, facing right. Mirror x when facing left. */
  shoulderX: -2,
  shoulderY: -24,
} as const;

export const MOVE = {
  runSpeed: 130,
  groundAccel: 1200,
  airAccel: 700,
  gravity: 900,
  jumpSpeed: 300,
  maxFall: 420,
  jetThrust: 1500,
  jetMaxRise: 220,
  /** Holding up this long after leaving the ground starts the jetpack. */
  jetDelayMs: 120,
  /** Horizontal slowdown in the air with no key held. Low, so momentum carries. */
  airDrag: 220,
  fuelMax: 100,
  fuelDrain: 34,
  fuelRefillGround: 45,
  fuelRefillAir: 14,
  fuelRefillDelayMs: 350,
  /** After the tank runs dry the jet stays off until fuel is back to this. Stops sputtering. */
  fuelRestart: 20,
  dropThroughMs: 220,
  /** Jump still works this long after walking off a ledge. */
  coyoteMs: 90,
  /** A jump pressed this long before landing happens on landing. */
  jumpBufferMs: 110,
  /** Releasing jump while rising keeps this share of upward speed. */
  jumpCut: 0.55,
  /** Walls this tall are walked up without jumping. */
  stepHeight: 16,
  /** A head clipping a ceiling corner by up to this many pixels slides past it. */
  cornerNudge: 5,
  padSpeed: 560,
  /** Knockback can exceed run speed but never this. Below TILE per tick, so nothing tunnels. */
  maxSpeed: 600,
} as const;

/** Maps have open edges. Positions are relative to the map rectangle. */
export const BOUNDS = {
  /** Past a side or the top for this long and you die. */
  graceMs: 3000,
  /** Invisible hard wall this far past the sides and top. */
  hardMargin: 192,
  /** Falling this far below the map kills at once. */
  fallDepth: 96,
  /** A kill is credited to the last attacker within this time. */
  creditMs: 5000,
} as const;

/** Power-up pickups. Each has a pixelfx sci-fi effect (see client/src/fx/world.ts). */
export const POWER = {
  respawnMs: 30000,
  shield: { hp: 60, ms: 10000 },
  overdrive: { ms: 8000, damage: 1.5 },
  scanner: { ms: 12000 },
  /** Your next thrown grenades are EMP: no damage, jetpacks off, shields destroyed. */
  emp: { charges: 2, radius: 96, disableMs: 3000 },
} as const;

/** Tractor beam columns lift anyone inside unless they hold down. */
export const LIFT = { riseSpeed: 200, accel: 2200, fuelRefill: 45 } as const;
/** Teleporter pads link each pad to its mirror image across the map. */
export const TELEPORT = { cooldownMs: 1500 } as const;
/** Laser gates switch on and off on a fixed cycle of match ticks. */
export const LASER = { periodTicks: 360, onTicks: 180, damagePerSecond: 60 } as const;

export const MATCH = {
  maxPlayers: 8,
  minPlayers: 2,
  countdownMs: 3000,
  endScreenMs: 10000,
  respawnMs: 3000,
  spawnProtectMs: 1500,
  reconnectMs: 20000,
  maxRewindMs: 250,
  dm: { scoreLimit: 20, timeLimitMs: 8 * 60_000 },
  tdm: { scoreLimit: 40, timeLimitMs: 10 * 60_000 },
} as const;

export const ROOM_CODE = { length: 4, alphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ" } as const;

export const CHAT = { maxLength: 120, maxPerWindow: 3, windowMs: 2000 } as const;

export const NAME = { min: 2, max: 16 } as const;
