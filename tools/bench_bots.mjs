import { pathToFileURL } from "node:url";
import { Bot } from "../client/src/net/bots.ts";
import { MATCH, TICK_RATE } from "../shared/src/constants.ts";
import { loadMap } from "../shared/src/map.ts";
import { GUNS } from "../shared/src/weapons.ts";
import { makeMatch, start, ticks } from "../shared/test/match-fixture.ts";

import { arenaMaps } from "../shared/test/map-catalog.ts";

export const arenas = arenaMaps.map(data => data.id);

export function simulateBots(mapId, minutes = 5) {
  const data = arenaMaps.find(arena => arena.id === mapId);
  if (!data) throw new Error(`Unknown arena: ${mapId}`);
  const map = loadMap(data);
  const match = makeMatch(data, data.modes.includes("dm") ? "dm" : "tdm", MATCH.maxPlayers);
  const bots = Object.keys(match.state.players).map((id, index) => [id, new Bot(index + 1)]);
  /** @type {Partial<Record<import("../shared/src/types.ts").DeathCause, number>>} */
  const deaths = {};
  const result = { ticks: 0, deaths, self: 0, bounds: 0, selfCombat: 0, jetTicks: 0,
    dryJetTicks: 0, gunPickups: 0, secondGuns: 0, health: 0, meleeHits: 0, shots: 0, misses: 0 };
  start(match);
  let tick = MATCH.countdownMs * TICK_RATE / 1000;
  const count = minutes * 60 * TICK_RATE;
  while (result.ticks < count) {
    if (match.state.phase === "ended") {
      ticks(match, MATCH.endScreenMs);
      start(match);
      tick += (MATCH.endScreenMs + MATCH.countdownMs) * TICK_RATE / 1000;
    }
    const players = Object.values(match.state.players);
    const singleGun = new Set(players.filter(player => player.alive && !player.slots[1]).map(player => player.id));
    for (const [id, bot] of bots) {
      const player = match.state.players[id];
      if (player.alive) match.setInput(id, bot.frame(player, players, map, tick + 1));
    }
    for (const event of match.step()) {
      switch (event.t) {
        case "death":
          deaths[event.cause] = (deaths[event.cause] ?? 0) + 1;
          if (event.by === event.victim) result.self++;
          if (event.cause === "bounds" || event.cause === "fall") result.bounds++;
          if (event.by === event.victim && (event.cause in GUNS || event.cause === "grenade")) result.selfCombat++;
          break;
        case "pickup":
          if (event.kind in GUNS) {
            result.gunPickups++;
            if (singleGun.delete(event.by) && match.state.players[event.by].slots[1]) result.secondGuns++;
          }
          if (event.kind === "health") result.health++;
          break;
        case "melee":
          result.meleeHits += event.victims.length;
          break;
        case "shot":
          if (GUNS[event.gun].kind === "projectile") break;
          result.shots++;
          if (!event.hits.some(hit => hit.victim)) result.misses++;
          break;
      }
    }
    for (const player of players) {
      if (!player.alive) continue;
      if (player.jetting) result.jetTicks++;
      if (player.fuelEmpty) result.dryJetTicks++;
    }
    result.ticks++;
    tick++;
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const map of arenas) console.log(`${map} ${JSON.stringify(simulateBots(map))}`);
}
