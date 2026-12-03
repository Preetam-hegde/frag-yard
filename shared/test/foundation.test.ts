import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BOUNDS, COSMETIC_CHOICES, MOVE, TICK_RATE, blocked, createMoveState, loadMap, outOfBounds, sanitizeCosmetics, stepMovement,
} from "../src/index.ts";
import type { GameMap, InputFrame, MoveState } from "../src/index.ts";

import { arenaMaps } from "./map-catalog.ts";

const root = new URL("../../", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const maps: GameMap[] = arenaMaps.map(loadMap);
const idle: InputFrame = { seq: 0, left: false, right: false, up: false, down: false, fire: false, reload: false, grenade: false, melee: false, swap: false, take: false, aim: 0 };
const run = (s: MoveState, map: GameMap, input: Partial<InputFrame>, seconds: number) => {
  for (let i = 0; i < seconds * TICK_RATE; i++) stepMovement(s, { ...idle, ...input }, map);
};

test("every map loads and every spawn stands still", () => {
  for (const map of maps) {
    if (map.data.modes.includes("tdm")) assert.ok(map.spawns.filter((s) => s.team === 1).length >= 4);
    for (const spawn of map.spawns) {
      const s = createMoveState(spawn.x, spawn.y);
      assert.equal(blocked(map, s.x, s.y), false, `${map.data.id} spawn in a wall`);
      run(s, map, {}, 1);
      assert.equal(s.y, spawn.y, `${map.data.id} spawn at ${spawn.x},${spawn.y} falls`);
      assert.equal(s.onGround, true);
    }
  }
});

const arena = (rows: string[]) => loadMap({ id: "t", name: "t", theme: "t", tileSize: 16, modes: ["dm"], rows });
const floor = "#".repeat(20);
const air = ".".repeat(20);

test("one-tile steps are walked up, two-tile walls are not", () => {
  const map = arena([air, air, air, air, air, "..........##########", "........############", floor]);
  const s = createMoveState(40, 112);
  run(s, map, { right: true }, 1.4);
  assert.ok(s.x > 180, `walked up the steps, x=${s.x}`);
  assert.equal(s.y, 80);
  const wall = arena([air, air, air, air, air, "..........##........", "..........##........", floor]);
  const w = createMoveState(40, 112);
  run(w, wall, { right: true }, 2);
  assert.equal(w.x, 153);
});

test("open edges: falling off kills, staying outside kills after the grace time", () => {
  const map = arena([air, air, air, air, "#####..............."]);
  const s = createMoveState(300, 40);
  run(s, map, {}, 1);
  assert.equal(outOfBounds(s, map), "fall");
  const side = createMoveState(40, 64);
  run(side, map, { left: true, up: true }, 0.8);
  assert.ok(side.x < 0 && side.outMs > 0);
  assert.equal(outOfBounds(side, map), null);
  side.outMs = BOUNDS.graceMs;
  assert.ok(outOfBounds(side, map));
});

test("empty tank locks the jet until partly refilled; EMP disables it", () => {
  const map = maps.find((m) => m.data.id === "foundry")!;
  const spawn = map.spawns[0]!;
  const s = createMoveState(spawn.x, spawn.y);
  s.fuel = 0.1; s.onGround = false; s.airMs = 500; s.y -= 4; s.noJetMs = 0;
  stepMovement(s, { ...idle, up: true }, map);
  assert.equal(s.fuelEmpty, true);
  stepMovement(s, { ...idle, up: true }, map);
  assert.equal(s.jetting, false);
  const e = createMoveState(spawn.x, spawn.y);
  e.empMs = 3000;
  run(e, map, { up: true }, 1);
  assert.equal(e.fuel, MOVE.fuelMax);
});

test("jump pads launch, lifts raise, teleporters mirror once", () => {
  const pad = arena([air, air, air, air, air, air, air, air, air, air, air, air, "..^.................", floor]);
  const p = createMoveState(40, 208);
  let top = p.y;
  for (let i = 0; i < 60; i++) { stepMovement(p, idle, pad); top = Math.min(top, p.y); }
  assert.ok(208 - top > 120, `pad height ${208 - top}`);
  const lift = arena([...Array(8).fill("..L................."), floor]);
  const l = createMoveState(40, 128);
  run(l, lift, {}, 0.4);
  assert.ok(l.y < 90, `lifted to ${l.y}`);
  const gate = arena([air, air, air, "..T..............T..", floor]);
  const t = createMoveState(40, 64);
  run(t, gate, {}, 0.5);
  assert.equal(t.x, 280, "teleported to the mirror pad and stayed there");
});

test("jetpack climbs, burns fuel and refills", () => {
  const map = arena([...Array(30).fill(air), floor]);
  const spawn = { x: 100, y: 480 };
  const s = createMoveState(spawn.x, spawn.y);
  run(s, map, { up: true }, 1);
  assert.ok(s.y < spawn.y - 80, "should be well above the floor");
  assert.ok(s.fuel < MOVE.fuelMax);
  run(s, map, {}, 8);
  assert.equal(s.onGround, true);
  assert.equal(s.fuel, MOVE.fuelMax);
});

test("holding any direction never puts a player inside a wall", () => {
  for (const map of maps)
    for (const input of [{ left: true }, { right: true }, { left: true, up: true }, { right: true, up: true }, { down: true }])
      for (const spawn of map.spawns) {
        const s = createMoveState(spawn.x, spawn.y);
        for (let i = 0; i < 4 * TICK_RATE; i++) {
          stepMovement(s, { ...idle, ...input }, map);
          assert.equal(blocked(map, s.x, s.y), false, `${map.data.id} ${JSON.stringify(input)}`);
        }
      }
});

test("same inputs give the same result", () => {
  const map = maps[0]!;
  const a = createMoveState(map.spawns[0]!.x, map.spawns[0]!.y);
  const b = structuredClone(a);
  run(a, map, { right: true, up: true }, 2);
  run(b, map, { right: true, up: true }, 2);
  assert.deepEqual(a, b);
});

test("cosmetics match the character rig", () => {
  const rig = read("assets/character/rig.json");
  for (const slot of ["suit", "helmet", "visor", "pack"] as const)
    assert.deepEqual([...COSMETIC_CHOICES[slot]], Object.keys(rig.palettes[slot].choices));
  assert.deepEqual([...COSMETIC_CHOICES.hat], rig.hat.names);
  assert.equal(sanitizeCosmetics({ suit: "blue", hat: "<script>" }).hat, "none");
});
