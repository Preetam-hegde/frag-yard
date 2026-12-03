import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import { loadMap } from "../../shared/src/map.ts";
import { arenaMaps } from "../../shared/test/map-catalog.ts";
import { createMoveState } from "../../shared/src/sim/movement.ts";
import type { GameEvent, MatchState, PlayerState } from "../../shared/src/types.ts";
import { CAPS, createFxEngine, createFxLayer } from "../src/fx/index.ts";
import { actorFromPixels } from "../src/fx/surface.ts";
import { paintTerrain } from "../src/render/terrain.ts";
import { placeCritters } from "../src/fx/critters.ts";
import { LOOT_SHEETS, tileGroups } from "../src/fx/world.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const map = loadMap(read("../../maps/foundry.json"));

function player(id: string, patch: Partial<PlayerState> = {}): PlayerState {
  return {
    ...createMoveState(100, 100), id, name: id, team: 0, connected: true, aim: 0, hp: 100, alive: true,
    shieldHp: 0, shieldMs: 0, overdriveMs: 0, scannerMs: 0, burnMs: 0, protectedMs: 0, swingMs: 0, ...patch,
  } as PlayerState;
}
function state(patch: Partial<MatchState> = {}): MatchState {
  return {
    phase: "playing", tick: 0, mode: "dm", mapId: "foundry", hostId: "me", timeLeftMs: 1000,
    players: { me: player("me"), foe: player("foe", { x: 900 }) }, projectiles: [], pickups: [], teamScore: [0, 0], winner: "", ...patch,
  };
}
// a stand-in for the client's sprite canvas: an 8x20 block with its feet at the rig origin
const sprite = {
  width: 48, height: 48,
  getContext: () => ({
    getImageData: () => {
      const data = new Uint8ClampedArray(48 * 48 * 4);
      for (let y = 27; y < 47; y++) for (let x = 9; x < 17; x++) data.set([224, 128, 47, 255], (y * 48 + x) * 4);
      return { data };
    },
  }),
} as unknown as HTMLCanvasElement;

const at = { x: 100, y: 100 };
const events: GameEvent[] = [
  { t: "shot", by: "me", gun: "rifle", from: at, aim: 0, hits: [{ to: { x: 200, y: 100 }, hit: "wall" }] },
  { t: "shot", by: "me", gun: "laser", from: at, aim: 0, hits: [{ to: { x: 200, y: 100 }, hit: "player", victim: "foe" }] },
  { t: "shot", by: "me", gun: "flamer", from: at, aim: 0, hits: [] },
  { t: "throw", by: "me", kind: "rocket", from: at, aim: 0 },
  { t: "melee", by: "me", from: at, aim: 0, victims: ["foe"] },
  { t: "pad", id: "me", at },
  { t: "teleport", id: "me", from: at, to: at },
  { t: "shield", victim: "foe", at, broken: false },
  { t: "shield", victim: "foe", at, broken: true },
  { t: "bounce", at },
  { t: "explosion", at, radius: 56, kind: "grenade" },
  { t: "explosion", at, radius: 64, kind: "rocket" },
  { t: "explosion", at, radius: 96, kind: "emp" },
  { t: "damage", victim: "foe", by: "me", amount: 12, at, headshot: false },
  { t: "damage", victim: "foe", by: "me", amount: 40, at, headshot: true },
  { t: "damage", victim: "me", by: "foe", amount: 12, at, headshot: false },
  { t: "death", victim: "foe", by: "me", cause: "rifle", at, facing: 1 },
  { t: "death", victim: "me", by: "foe", cause: "rifle", at, facing: -1 },
  { t: "spawn", id: "me", at },
  { t: "pickup", by: "me", kind: "shield", at },
  { t: "phase", phase: "countdown" },
  { t: "phase", phase: "ended" },
];

test("every event produces an effect", () => {
  for (const e of events) {
    const fx = createFxEngine({ actor: () => sprite });
    fx.sync(state({ winner: "me" }), "me");
    fx.event(e);
    assert.ok(fx.played().length + fx.counts().marks > 0, JSON.stringify(e));
    for (let i = 0; i < 5; i++) fx.update(16);
  }
});

test("pixelfx effects used by name", () => {
  const fx = createFxEngine({ actor: () => sprite });
  const me = player("me", { scannerMs: 1000, burnMs: 500 });
  fx.sync(state({ winner: "me", players: { me, foe: player("foe", { empMs: 900 }) }, pickups: [{ id: 1, kind: "shield", x: 0, y: 0, availableInMs: 10 }] }), "me");
  assert.ok(fx.world.hasStatus("glitch", "foe") && fx.world.hasStatus("burn", "me") && fx.world.hasStatus("scan", "foe"));
  assert.ok(fx.hidesPlayer("foe"), "glitch redraws the body");
  fx.sync(state({ winner: "me", pickups: [{ id: 1, kind: "shield", x: 0, y: 0, availableInMs: 0 }] }), "me");
  assert.ok(fx.played().includes("collectViolet"), "a power-up coming back sparkles");
  assert.ok(!fx.hidesPlayer("foe"));
  for (const e of events) fx.event(e);
  // two kills in a row make a combo (the scripted list above includes our own death, which resets it)
  for (let i = 0; i < 2; i++) fx.event({ t: "death", victim: "foe", by: "me", cause: "rifle", at, facing: 1 });
  fx.announce({ kind: "levelUp", level: 3 });
  fx.announce({ kind: "achievement", title: "First blood", text: "first kill" });
  const played = new Set(fx.played());
  for (const name of ["warpIn", "disintegrate", "levelUp", "damageNumber", "headNumber", "empBlast",
    "hud:countdown", "hud:banner", "hud:confetti", "hud:achievement", "hud:combo", "hud:hurt"]) {
    assert.ok(played.has(name), name);
  }
});

test("a spawning body is hidden for at most 0.6 s", () => {
  const fx = createFxEngine({ actor: () => sprite });
  fx.sync(state(), "me");
  fx.event({ t: "spawn", id: "me", at });
  assert.ok(fx.hidesPlayer("me"));
  let ms = 0;
  while (fx.hidesPlayer("me") && ms < 2000) { fx.update(16); ms += 16; }
  assert.ok(ms <= 600, `${ms} ms`);
});

test("caps hold under a flood and clear empties", () => {
  const fx = createFxEngine({ actor: () => sprite });
  fx.map(map);
  fx.sync(state(), "me");
  for (let i = 0; i < 40; i++) for (const e of events) fx.event(e);
  const c = fx.counts();
  assert.ok(c.sprites <= CAPS.sprites && c.lives <= CAPS.lives && c.marks <= CAPS.marks, JSON.stringify(c));
  fx.clear();
  assert.deepEqual(fx.counts(), { sprites: 0, lives: 0, marks: 0, flames: 0, statuses: 0 });
  assert.equal(fx.hud.queued, 0);
});

test("without a sprite or assets the layer still runs and hides nobody", async () => {
  const fx = createFxLayer();
  await fx.load();
  fx.map(map);
  fx.sync(state(), "me");
  for (const e of events) fx.event(e);
  assert.ok(!fx.hidesPlayer("me"));
  const ctx = new Proxy({}, { get: (target, key) => (key in target ? Reflect.get(target, key) : () => undefined), set: () => true }) as CanvasRenderingContext2D;
  for (let i = 0; i < 20; i++) {
    fx.update(16);
    fx.draw(ctx, "back");
    fx.draw(ctx, "front");
    fx.draw(ctx, "hud");
  }
});

test("map columns group into single effects", () => {
  assert.deepEqual(tileGroups(map, "lift").map((a) => [a.w, a.h]), [[2, 18], [2, 18]]);
  assert.equal(tileGroups(map, "laser").length, 2);
});

test("actor silhouette keeps the feet at the origin", () => {
  const data = new Uint8ClampedArray(48 * 48 * 4);
  data.set([10, 20, 30, 255], (46 * 48 + 13) * 4);
  const actor = actorFromPixels(data, 48, 48, 13, 47)!;
  assert.deepEqual([actor.x, actor.y, actor.pixels[0]], [0, -1, 0xff1e140a]);
});

test("every baked sheet has its image", () => {
  const manifest = read("../../assets/fx/manifest.json") as Record<string, { frames: number }>;
  for (const [name, info] of Object.entries(manifest)) {
    assert.ok(info.frames > 0 && existsSync(new URL(`../../assets/fx/${name}.png`, import.meta.url)), name);
  }
});

test("rapid hits on one enemy keep a single running number", () => {
  const fx = createFxEngine({ actor: () => sprite });
  fx.sync(state(), "me");
  for (let i = 0; i < 12; i++) {
    fx.event({ t: "damage", victim: "foe", by: "me", amount: 5, at, headshot: false });
    fx.update(100);
  }
  assert.equal(fx.counts().lives, 1);
});

test("critters sit in fixed places, clear of pickups and spawns, on every map", () => {
  for (const data of arenaMaps) {
    const id = data.id;
    const map = loadMap(data);
    const critters = placeCritters(map);
    if (["foundry", "reactor-shaft", "alien-ridge", "catacombs", "outpost"].includes(id))
      assert.ok(critters.some(c => c.air) && critters.some(c => !c.air), id);
    assert.deepEqual(placeCritters(map), critters);
    for (const c of critters) {
      assert.ok([...map.pickups, ...map.spawns].every(spot => Math.hypot(spot.x - c.x, spot.y - c.y) > 32), `${id} ${c.sheet}`);
      assert.ok(existsSync(new URL(`../../assets/fx/${c.sheet}.png`, import.meta.url)), c.sheet);
    }
  }
});

test("every pickup drawn as pixelfx loot has its sheet", () => {
  for (const sheet of [...Object.values(LOOT_SHEETS), "lootBeam", "bubbleShield"])
    assert.ok(existsSync(new URL(`../../assets/fx/${sheet}.png`, import.meta.url)), sheet);
});

test("painted ground is opaque where the tiles are solid and clear in open air, and chunks join", () => {
  for (const id of ["foundry", "reactor-shaft", "alien-ridge", "catacombs", "outpost"]) {
    const arena = loadMap(read(`../../maps/${id}.json`));
    const whole = paintTerrain(arena, 0, 0, 512, 512);
    for (let row = 0; row < 32; row++) for (let col = 0; col < 32; col++) {
      if (arena.tile(col, row) === "solid") assert.equal(whole[((row * 16 + 8) * 512 + col * 16 + 8) * 4 + 3], 255, `${id} ${col},${row}`);
    }
    assert.equal(whole[3], 0, `${id} sky`);
    const half = paintTerrain(arena, 256, 256, 256, 256);
    for (let y = 0; y < 256; y++) assert.deepEqual(half.slice(y * 1024, (y + 1) * 1024),
      whole.slice(((y + 256) * 512 + 256) * 4, ((y + 256) * 512 + 512) * 4), `${id} row ${y}`);
  }
});
