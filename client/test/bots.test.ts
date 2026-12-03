import assert from "node:assert/strict";
import { test } from "node:test";
import { arenas, simulateBots } from "../../tools/bench_bots.mjs";
import { LASER, MOVE, PLAYER, TILE, TICK_RATE } from "../../shared/src/constants.ts";
import { loadMap } from "../../shared/src/map.ts";
import { fullSlot } from "../../shared/src/match/player.ts";
import { rayWall } from "../../shared/src/sim/raycast.ts";
import { makeMatch, place, start, testMap } from "../../shared/test/match-fixture.ts";
import { Bot } from "../src/net/bots.ts";

const cases = [
  { name: "an open lane allows", markers: [], attacks: true },
  { name: "a one-way platform allows", markers: [[7, 6, "="]], attacks: true },
  { name: "a solid wall blocks", markers: [[7, 6, "#"]], attacks: false },
  { name: "clipping the corner of a solid tile blocks", markers: [[6, 6, "#"]], attacks: false },
] satisfies { name: string; markers: Parameters<typeof testMap>[0]; attacks: boolean }[];

for (const { name, markers, attacks } of cases) {
  test(`${name} bot fire and grenade throws`, () => {
    const arena = testMap(markers);
    const { alpha: pilot, bravo: target } = makeMatch(arena).state.players;
    const shoulder = { x: 4 * TILE + 9, y: 6 * TILE - 8 };
    place(pilot!, shoulder.x, shoulder.y - PLAYER.shoulderY);
    place(target!, shoulder.x + 100, shoulder.y + 21 + PLAYER.height / 2);

    const map = loadMap(arena);
    if (markers[0]?.[0] === 6) {
      const from = { x: shoulder.x + PLAYER.shoulderX, y: shoulder.y };
      const length = Math.hypot(100 - PLAYER.shoulderX, 21);
      const hit = rayWall(map, from, { x: (100 - PLAYER.shoulderX) / length, y: 21 / length }, length);
      assert.ok(hit);
      assert.deepEqual(hit.normal, { x: 0, y: -1 });
      assert.ok(hit.distance / length < (7 * TILE - from.x) / (100 - PLAYER.shoulderX));
    }
    const input = new Bot(1).frame(pilot!, [pilot!, target!], map, 150);
    assert.equal(input.fire, attacks, "rifle fire");
    assert.equal(input.grenade, attacks, "grenade throw");
  });
}

test("a bot switches from an empty magazine to a loaded backup", () => {
  const arena = testMap();
  const { alpha: pilot, bravo: target } = makeMatch(arena).state.players;
  pilot!.slots[1] = fullSlot("smg");
  pilot!.slots[0].mag = 0;
  place(pilot!, 100);
  place(target!, 200);
  const map = loadMap(arena);
  const bot = new Bot(1);
  assert.equal(bot.frame(pilot!, [pilot!, target!], map, 1).swap, true);
  assert.equal(bot.frame(pilot!, [pilot!, target!], map, 2).swap, false);
});

test("a bot moving toward an enemy brakes before entering an active gate", () => {
  const arena = testMap([[9, 6, "X"], [9, 7, "X"], [9, 8, "X"]]);
  const map = loadMap(arena);
  const match = makeMatch(arena);
  start(match);
  const { alpha: pilot, bravo: target } = match.state.players;
  place(pilot!, 9 * TILE - PLAYER.width / 2 - TILE / 2);
  pilot!.vx = MOVE.runSpeed;
  place(target!, 12 * TILE);
  const bot = new Bot(1);
  for (let tick = 1; tick < LASER.onTicks; tick++) {
    match.setInput(pilot!.id, bot.frame(pilot!, [pilot!, target!], map, tick));
    match.step();
    assert.equal(pilot!.hp, PLAYER.maxHp, `active gate contacts on tick ${tick}`);
  }
});

for (const arena of arenas) {
  test(`eight bots play five simulated minutes on ${arena}`, context => {
    const result = simulateBots(arena);
    context.diagnostic(JSON.stringify(result));
    assert.equal(result.ticks, 5 * 60 * TICK_RATE);
    // The strict combat targets hold on every built-in arena; a map dropped in as text only has to run.
    if (!["foundry", "reactor-shaft", "alien-ridge", "catacombs", "outpost"].includes(arena)) return;
    const deaths = Object.values(result.deaths).reduce((total, count) => total + Number(count), 0);
    assert.ok(deaths >= 25, "bots find fights");
    assert.ok(result.bounds <= 2, "falls and bounds deaths are rare, even when credited to an enemy");
    assert.ok(result.self / deaths < 0.05, "self-credited deaths are rare");
    assert.equal(result.deaths.lasergrid ?? 0, 0);
    assert.ok(result.jetTicks > 0 && result.dryJetTicks / result.jetTicks < 0.02);
    assert.ok(result.secondGuns > 0 && result.health > 0 && result.meleeHits > 0);
    assert.ok(result.misses / result.shots > 0.15 && result.misses / result.shots < 0.85);
  });
}
