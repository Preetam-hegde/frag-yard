import assert from "node:assert/strict";
import { MATCH, TICK_MS, TILE } from "../src/constants.ts";
import { DEFAULT_COSMETICS } from "../src/cosmetics.ts";
import type { MapData } from "../src/map.ts";
import { createMatch } from "../src/match/index.ts";
import type { RewindMatchEngine } from "../src/match/index.ts";
import { fullSlot } from "../src/match/player.ts";
import { idleInput } from "../src/match/validate.ts";
import { createMoveState } from "../src/sim/movement.ts";
import type { GameEvent, InputFrame, ModeId, PlayerState } from "../src/types.ts";
import type { GunId } from "../src/weapons.ts";

export const floor = 9 * TILE;
export const profile = { name: "Pilot", cosmetics: DEFAULT_COSMETICS };
export const ids = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"];

export function testMap(markers: Array<[number, number, string]> = [], mapId = "test"): MapData {
  const cols = 36;
  const rows = Array.from({ length: 13 }, (_, r) => Array<string>(cols).fill(r === 9 ? "#" : "."));
  for (const [x, value] of [[4, "R"], [30, "B"], [12, "S"], [23, "S"]] as const) rows[8]![x] = value;
  for (const [x, y, value] of markers) rows[y]![x] = value;
  return { id: mapId, name: "Test arena", theme: "bulkhead", tileSize: TILE, modes: ["dm", "tdm"],
    rows: rows.map((row) => row.join("")) };
}

export function makeMatch(map = testMap(), mode: ModeId = "dm", count = 2, solo = false): RewindMatchEngine {
  const match = createMatch({ maps: { [map.id]: map }, mapId: map.id, mode, seed: 123, solo });
  ids.slice(0, count).forEach((id) => match.addPlayer(id, profile));
  return match;
}

export function ticks(match: RewindMatchEngine, ms: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.ceil(ms / TICK_MS - 1e-9); i++) events.push(...match.step());
  return events;
}

export function start(match: RewindMatchEngine): void {
  const host = match.state.hostId;
  for (const id of Object.keys(match.state.players)) {
    if (id !== host) match.command(id, { kind: "ready", value: true });
  }
  match.command(host, { kind: "start" });
  assert.equal(match.state.phase, "countdown");
  ticks(match, MATCH.countdownMs);
  assert.equal(match.state.phase, "playing");
}

export function place(player: PlayerState, x: number, y = floor): void {
  Object.assign(player, createMoveState(x, y), { protectedMs: 0 });
}

export function equip(player: PlayerState, gun: Exclude<GunId, "rifle">): void {
  player.slots[1] = fullSlot(gun);
  player.active = 1;
}

export function send(match: RewindMatchEngine, id: string, input: Partial<InputFrame>, rewind = 0): void {
  match.setInput(id, { ...idleInput(match.state.players[id]!.lastSeq + 1), ...input }, rewind);
}

export function event<K extends GameEvent["t"]>(events: GameEvent[], type: K): Extract<GameEvent, { t: K }> {
  const found = events.find((entry) => entry.t === type);
  assert.ok(found, `expected ${type} in ${JSON.stringify(events)}`);
  return found as Extract<GameEvent, { t: K }>;
}
