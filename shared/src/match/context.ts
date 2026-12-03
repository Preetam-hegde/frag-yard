import type { GameMap } from "../map.ts";
import type { GameEvent, MatchState, PlayerState } from "../types.ts";
import type { Mode } from "./modes/mode.ts";

export interface CombatContext {
  state: MatchState;
  map: GameMap;
  players: PlayerState[];
  mode: Mode;
  events: GameEvent[];
  random(): number;
  nextProjectileId(): number;
}
