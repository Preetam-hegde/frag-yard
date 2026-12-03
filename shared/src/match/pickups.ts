import { PLAYER, POWER, TILE } from "../constants.ts";
import type { GameMap } from "../map.ts";
import type { GameEvent, GunId, PickupState, PlayerState } from "../types.ts";
import { GRENADE, GRENADE_PICKUP_RESPAWN_MS, HEALTH_PICKUP, isGunId, WEAPON_PICKUP_RESPAWN_MS } from "../weapons.ts";
import { fullSlot } from "./player.ts";

export function mapPickups(map: GameMap): PickupState[] {
  return map.pickups.map((spot, id) => ({ ...spot, id, availableInMs: 0 }));
}

function inReach(player: PlayerState, pickup: PickupState): boolean {
  return player.alive && player.connected && Math.abs(player.x - pickup.x) <= TILE
    && Math.abs(player.y - pickup.y) <= TILE;
}

/** Both guns are taken and neither is this one, so picking it up means giving one away. */
function needsTrade(player: PlayerState, gun: GunId): boolean {
  return !!player.slots[1] && !player.slots.some((slot) => slot?.id === gun);
}

/** The gun underfoot that this pilot gets only by pressing take. */
export function gunOffer(pickups: PickupState[], player: PlayerState): (PickupState & { kind: GunId }) | undefined {
  return pickups.find((pickup): pickup is PickupState & { kind: GunId } => pickup.availableInMs <= 0
    && isGunId(pickup.kind) && needsTrade(player, pickup.kind) && inReach(player, pickup));
}

/** `takers` are the pilots who pressed take this tick; one press trades for one gun. */
export function collectPickups(pickups: PickupState[], players: PlayerState[], events: GameEvent[],
  takers: Set<string> = new Set()): void {
  for (const pickup of pickups) {
    if (pickup.availableInMs > 0) continue;
    for (const player of players) {
      if (!inReach(player, pickup)) continue;
      if (isGunId(pickup.kind) && needsTrade(player, pickup.kind) && !takers.delete(player.id)) continue;
      if (!collect(player, pickup)) continue;
      events.push({ t: "pickup", by: player.id, kind: pickup.kind, at: { x: pickup.x, y: pickup.y } });
      break;
    }
  }
}

function collect(player: PlayerState, pickup: PickupState): boolean {
  switch (pickup.kind) {
    case "health":
      if (player.hp === PLAYER.maxHp) return false;
      player.hp = Math.min(PLAYER.maxHp, player.hp + HEALTH_PICKUP.heal);
      pickup.availableInMs = HEALTH_PICKUP.respawnMs;
      return true;
    case "grenades":
      if (player.grenades === GRENADE.max) return false;
      player.grenades = GRENADE.max;
      pickup.availableInMs = GRENADE_PICKUP_RESPAWN_MS;
      return true;
    case "shield":
      player.shieldHp = POWER.shield.hp;
      player.shieldMs = POWER.shield.ms;
      break;
    case "overdrive":
      player.overdriveMs = POWER.overdrive.ms;
      break;
    case "scanner":
      player.scannerMs = POWER.scanner.ms;
      break;
    case "emp":
      player.empCharges = POWER.emp.charges;
      break;
    default: {
      // Two guns, any two: refill the same gun, else fill the empty slot, else (asked for) trade the gun in hand.
      const held = player.slots.findIndex((slot) => slot?.id === pickup.kind);
      const index = held >= 0 ? held : player.slots[1] ? player.active : 1;
      player.slots[index] = fullSlot(pickup.kind);
      if (player.active === index) player.reloadMs = 0;
      pickup.availableInMs = WEAPON_PICKUP_RESPAWN_MS;
      return true;
    }
  }
  pickup.availableInMs = POWER.respawnMs;
  return true;
}
