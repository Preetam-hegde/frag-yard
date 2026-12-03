import { MATCH } from "../../constants.ts";
import { isFree, scoreDeath } from "./mode.ts";
import type { Mode } from "./mode.ts";

export const tdm: Mode = {
  canDamage(attacker, victim) {
    return attacker === victim || attacker.team !== victim.team;
  },
  onDeath(state, victim, killer) {
    const scorer = scoreDeath(victim, killer);
    if (scorer.team) state.teamScore[scorer.team === 1 ? 0 : 1] += scorer === victim ? -1 : 1;
  },
  spawnsFor(spawns, player, players) {
    const own = spawns.filter((spawn) => spawn.team === player.team);
    const neutral = spawns.filter((spawn) => spawn.team === 0);
    const free = own.filter((spawn) => isFree(spawn, player, players));
    if (free.length) return free;
    const freeNeutral = neutral.filter((spawn) => isFree(spawn, player, players));
    if (freeNeutral.length) return freeNeutral;
    if (neutral.length) return neutral;
    return own.length ? own : spawns;
  },
  winner(state) {
    const [red, blue] = state.teamScore;
    if (state.timeLeftMs > 0 && Math.max(red, blue) < MATCH.tdm.scoreLimit) return "";
    return red === blue ? "draw" : red > blue ? "red" : "blue";
  },
};
