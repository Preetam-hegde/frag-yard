import { MATCH, PLAYER, TICK_MS } from "../constants.ts";
import type { Spawn } from "../map.ts";
import { createMoveState } from "../sim/movement.ts";
import type { GunSlot, PlayerState } from "../types.ts";
import { GRENADE, GUNS } from "../weapons.ts";
import type { GunId } from "../weapons.ts";

export function countDown(ms: number): number {
  return ms > TICK_MS + 1e-7 ? ms - TICK_MS : 0;
}

export function fullSlot(id: GunId): GunSlot {
  const gun = GUNS[id];
  return { id, mag: gun.magazine, reserve: gun.reserve };
}

export function clearPowers(player: PlayerState): void {
  player.shieldHp = 0;
  player.shieldMs = 0;
  player.overdriveMs = 0;
  player.scannerMs = 0;
  player.empCharges = 0;
  player.empMs = 0;
  player.burnMs = 0;
  player.burnBy = "";
}

export function spawnBody(spawn: Spawn, protect: boolean) {
  return {
    ...createMoveState(spawn.x, spawn.y),
    aim: 0, alive: true, hp: PLAYER.maxHp,
    slots: [fullSlot("rifle"), null] as PlayerState["slots"], active: 0 as const,
    grenades: GRENADE.start, reloadMs: 0, cooldownMs: 0, grenadeCooldownMs: 0,
    meleeCooldownMs: 0, swingMs: 0, burnMs: 0, burnBy: "", shieldHp: 0,
    shieldMs: 0, overdriveMs: 0, scannerMs: 0, empCharges: 0,
    protectedMs: protect ? MATCH.spawnProtectMs : 0, respawnMs: 0,
  };
}
