import { PLAYER } from "../../constants.ts";
import type { Spawn } from "../../map.ts";
import type { MatchState, PlayerState } from "../../types.ts";

export interface Mode {
  canDamage(attacker: PlayerState, victim: PlayerState): boolean;
  onDeath(state: MatchState, victim: PlayerState, killer: PlayerState | undefined): void;
  spawnsFor(spawns: Spawn[], player: PlayerState, players: PlayerState[]): Spawn[];
  winner(state: MatchState): string;
}

export function scoreDeath(victim: PlayerState, killer: PlayerState | undefined): PlayerState {
  victim.deaths++;
  if (!killer || killer === victim) {
    victim.score--;
    return victim;
  }
  killer.kills++;
  killer.score++;
  return killer;
}

export function isFree(spawn: Spawn, player: PlayerState, players: PlayerState[]): boolean {
  return players.every((other) => other === player || !other.alive
    || Math.abs(spawn.x - other.x) >= PLAYER.width || Math.abs(spawn.y - other.y) >= PLAYER.height);
}

