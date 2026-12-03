import { PLAYER_NUMBERS } from "../../shared/src/net/wire.ts";
import type { PlayerPatch, StatePatch } from "../../shared/src/net/wire.ts";
import type { MatchState, PlayerState } from "../../shared/src/types.ts";

function roundFields<T extends object>(fields: T): T {
  for (const key of Object.keys(fields) as (keyof T)[]) {
    const value = fields[key];
    if (typeof value !== "number" || Number.isInteger(value)) continue;
    const scale = key === "aim" ? 10000 : 100;
    Object.assign(fields, { [key]: Math.round(value * scale) / scale || 0 });
  }
  return fields;
}

/** Keep server simulation at full precision. Round only values copied to the network. */
export function wireSnapshot(state: MatchState): MatchState {
  const snapshot = roundFields(structuredClone(state));
  for (const player of Object.values(snapshot.players)) roundFields(player);
  for (const projectile of snapshot.projectiles) roundFields(projectile);
  for (const pickup of snapshot.pickups) roundFields(pickup);
  return snapshot;
}

function differences<T extends object>(previous: T, current: T): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(current) as (keyof T)[]) {
    const value = current[key];
    if (value === previous[key]) continue;
    if (value !== null && typeof value === "object" && JSON.stringify(value) === JSON.stringify(previous[key])) continue;
    patch[key] = value;
  }
  return patch;
}

export function statePatch(previous: MatchState, current: MatchState): StatePatch {
  const { players, pickups, projectiles, ...match } = current;
  const { players: oldPlayers, pickups: oldPickups, projectiles: oldProjectiles, ...oldMatch } = previous;
  const changes: StatePatch["players"] = Object.create(null);
  for (const [id, player] of Object.entries(players)) {
    const oldPlayer = oldPlayers[id];
    if (!oldPlayer) {
      changes[id] = { fields: player };
      continue;
    }
    const fields = differences<PlayerState>(oldPlayer, player);
    const numbers: NonNullable<PlayerPatch["numbers"]> = [0];
    PLAYER_NUMBERS.forEach((field, bit) => {
      const value = fields[field];
      if (value === undefined) return;
      numbers[0] |= 1 << bit;
      numbers.push(value);
      delete fields[field];
    });
    const change: PlayerPatch = {};
    if (Object.keys(fields).length) change.fields = fields;
    if (numbers[0]) change.numbers = numbers;
    if (change.fields || change.numbers) changes[id] = change;
  }
  for (const id of Object.keys(oldPlayers)) if (!players[id]) changes[id] = null;

  const patch: StatePatch = { match: differences(oldMatch, match), players: changes };
  if ((projectiles.length || oldProjectiles.length) && JSON.stringify(projectiles) !== JSON.stringify(oldProjectiles)) {
    patch.projectiles = projectiles.map(({ id, kind, bouncesLeft, owner, x, y, vx, vy, fuseMs }) =>
      [id, kind, bouncesLeft, owner, x, y, vx, vy, fuseMs]);
  }
  if (current.mapId !== previous.mapId) patch.pickups = pickups;
  else {
    // Pickup IDs and their positions stay fixed for a map. Only availability changes.
    const timers: NonNullable<StatePatch["pickupTimers"]> = [];
    for (const [index, pickup] of pickups.entries()) {
      if (pickup.availableInMs !== oldPickups[index]!.availableInMs) timers.push([index, pickup.availableInMs]);
    }
    if (timers.length) patch.pickupTimers = timers;
  }
  return patch;
}
