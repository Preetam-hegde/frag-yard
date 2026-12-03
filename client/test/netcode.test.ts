import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH, TICK_MS } from "../../shared/src/constants.ts";
import { DEFAULT_COSMETICS } from "../../shared/src/cosmetics.ts";
import { loadMap } from "../../shared/src/map.ts";
import { createMatch } from "../../shared/src/match/index.ts";
import { stepMovement } from "../../shared/src/sim/movement.ts";
import type { MatchState, PlayerState } from "../../shared/src/types.ts";
import { idleInput } from "../src/game/input.ts";
import { interpolateState, SnapshotBuffer } from "../src/game/interpolate.ts";
import { Prediction, replayInputs } from "../src/game/predict.ts";
import { LocalConnection } from "../src/net/local.ts";

import { arenaMaps } from "../../shared/test/map-catalog.ts";

const maps = Object.fromEntries(arenaMaps.map(data => [data.id, data]));
const options = { maps, mapId: "foundry", mode: "dm", solo: true, seed: 22 } as const;
const profile = { name: "<b>Pilot", cosmetics: DEFAULT_COSMETICS };
const map = loadMap(maps.foundry);

function fixture() {
  const engine = createMatch(options);
  engine.addPlayer("local", profile);
  return structuredClone(engine.state);
}

test("replay reapplies only unacknowledged movement without mutating the snapshot", () => {
  const player = { ...fixture().players.local, lastSeq: 4 };
  const input = { ...idleInput(5, 1), right: true, up: true };
  const expected = { ...player, aim: 1 };
  stepMovement(expected, input, map);
  assert.deepEqual(replayInputs(player, [{ ...idleInput(4), left: true }, input], map), expected);
  assert.equal(player.aim, 0);
});

test("reconciliation smooths small errors and snaps teleports and respawns", () => {
  const prediction = new Prediction();
  const player = fixture().players.local;
  prediction.reconcile(player, map);
  prediction.reconcile({ ...player, x: player.x + 10 }, map);
  assert.equal(prediction.render(0)?.x, player.x);
  const eased = prediction.render(85)!.x;
  assert.ok(eased > player.x && eased < player.x + 10);
  prediction.reconcile({ ...player, x: player.x + 100 }, map);
  assert.equal(prediction.render(0)?.x, player.x + 100);
  prediction.reconcile({ ...player, alive: false }, map);
  prediction.input({ ...idleInput(10), right: true }, map);
  prediction.reconcile({ ...player, x: player.x + 4 }, map);
  assert.equal(prediction.render(0)?.x, player.x + 4);
});

test("remote snapshots interpolate movement, projectile positions and the shortest aim arc", () => {
  const from = fixture();
  const player = from.players.local;
  from.projectiles = [{ id: 4, kind: "disc", owner: "local", x: 10, y: 10, vx: 60, vy: 0, fuseMs: 100, bouncesLeft: 3 }];
  player.aim = Math.PI - 0.2;
  const to = structuredClone(from);
  Object.assign(to.players.local, { x: player.x + 20, aim: -Math.PI + 0.2 });
  to.projectiles[0].x = 20;
  const buffer = new SnapshotBuffer();
  buffer.push(from, 100);
  buffer.push(to, 200);
  const half = buffer.read(250)!;
  assert.equal(half.players.local.x, player.x + 10);
  assert.ok(Math.abs(half.players.local.aim - Math.PI) < 1e-9);
  assert.equal(half.projectiles[0].x, 15);

  to.players.local.x += 200;
  assert.equal(interpolateState(from, to, 0.9).players.local.x, player.x);
  assert.equal(interpolateState(from, to, 1).players.local.x, to.players.local.x);
  to.players.local.alive = false;
  assert.equal(interpolateState(from, to, 0.9).players.local.alive, true);
  assert.equal(interpolateState(from, to, 1).players.local.alive, false);
});

test("the local transport sends snapshots and events, re-readies bots, and applies fake lag", () => {
  let now = 0;
  let state: MatchState;
  let chat = "";
  let error = "";
  let phase = "";
  const local = new LocalConnection(options, profile, 3, 150);
  local.listen({
    snapshot(value) { state = value; },
    events(events) { for (const event of events) if (event.t === "phase") phase = event.phase; },
    chat(message) { chat = `${message.name}: ${message.text}`; },
    error(message) { error = message; },
  });
  function step(count: number) { for (let i = 0; i < count; i++) local.tick(now += TICK_MS); }
  local.sendChat("<b>hello</b>");
  assert.equal(chat, "<b>Pilot: <b>hello</b>");
  for (let i = 0; i < 3; i++) local.sendChat("chat");
  assert.match(error, /quickly/);
  local.sendCommand({ kind: "setMap", mapId: "alien-ridge" });
  local.sendCommand({ kind: "setMode", mode: "tdm" });
  step(7);
  assert.equal(state!.mode, "tdm");
  assert.equal(state!.mapId, "alien-ridge");
  assert.equal(Object.values(state!.players).filter(p => p.ready).length, 3);
  local.sendCommand({ kind: "start" });
  step(Math.ceil(MATCH.countdownMs / TICK_MS) + 7);
  assert.equal(phase, "playing");
  local.sendInput({ ...idleInput(50, Math.PI), left: true });
  step(4);
  assert.notEqual(state!.players.local.lastSeq, 50);
  step(10);
  assert.equal(state!.players.local.lastSeq, 50);
  assert.equal(state!.players.local.aim, Math.PI);
  local.close();
});

test("local prediction remains in front of the 150ms delayed engine", () => {
  let now = 0;
  let authority!: PlayerState;
  let state!: MatchState;
  const prediction = new Prediction();
  const local = new LocalConnection(options, profile, 2, 150);
  local.listen({
    snapshot(value) {
      state = value;
      authority = value.players.local;
      prediction.reconcile(authority, map);
    },
    events() {}, chat() {}, error() {},
  });
  local.sendCommand({ kind: "start" });
  while (state.phase !== "playing" && now < 4000) local.tick(now += TICK_MS);
  assert.equal(state.phase, "playing");
  const start = authority.y;
  let last = start;
  for (let seq = 1; seq <= 20; seq++) {
    const input = { ...idleInput(seq), up: true };
    prediction.input(input, map);
    local.sendInput(input);
    local.tick(now += TICK_MS);
    const drawn = prediction.render(TICK_MS)!;
    assert.ok(drawn.y <= last + 0.01);
    last = drawn.y;
  }
  assert.ok(last < start - 10);
  assert.ok(last < authority.y - 10);
});
