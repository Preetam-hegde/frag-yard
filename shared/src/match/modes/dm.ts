import { MATCH } from "../../constants.ts";
import { isFree, scoreDeath } from "./mode.ts";
import type { Mode } from "./mode.ts";

export const dm: Mode = {
  canDamage: () => true,
  onDeath(_state, victim, killer) {
    scoreDeath(victim, killer);
  },
  spawnsFor(spawns, player, players) {
    const free = spawns.filter((spawn) => isFree(spawn, player, players));
    return free.length ? free : spawns;
  },
  winner(state) {
    const players = Object.values(state.players);
    const top = Math.max(...players.map((player) => player.score));
    if (state.timeLeftMs > 0 && top < MATCH.dm.scoreLimit) return "";
    const leaders = players.filter((player) => player.score === top);
    return leaders.length === 1 ? leaders[0]!.id : "draw";
  },
};
