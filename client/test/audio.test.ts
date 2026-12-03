import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameEvent } from "../../shared/src/types.ts";
import { cueFor } from "../src/game/audio.ts";
import { TRACKS } from "../src/game/music.ts";
import { SOUNDS } from "../src/game/sounds.ts";

const at = { x: 0, y: 0 };
const death = (victim: string, by: string, cause: "rifle" | "fall" = "rifle"): GameEvent => ({ t: "death", victim, by, cause, at, facing: 1 });

test("the joke fits who it happened to", () => {
  assert.equal(cueFor(death("me", "bot"), "me")?.sound, "trombone");
  assert.equal(cueFor(death("me", "me", "fall"), "me")?.sound, "plummet");
  assert.deepEqual(cueFor(death("bot", "me"), "me"), { sound: "honk", level: 1, always: true });
  assert.equal(cueFor(death("bot", "other"), "me")?.sound, "squeak");
});

test("hits are heard only by the two pilots involved", () => {
  const hit: GameEvent = { t: "damage", victim: "bot", by: "other", amount: 5, at, headshot: false };
  assert.equal(cueFor(hit, "me"), undefined);
  assert.equal(cueFor({ ...hit, by: "me" }, "me")?.sound, "tick");
  assert.equal(cueFor({ ...hit, by: "me", headshot: true }, "me")?.sound, "headshot");
  assert.equal(cueFor({ ...hit, victim: "me" }, "me")?.sound, "ouch");
});

test("every gun has a shot sound, and other pilots sit behind your own", () => {
  for (const gun of ["rifle", "smg", "shotgun", "sniper", "laser", "flamer", "rocket", "disc"] as const) {
    const cue = cueFor({ t: "shot", by: "bot", gun, from: at, aim: 0, hits: [] }, "me");
    assert.ok(cue && cue.sound in SOUNDS, gun);
    assert.equal(cue.level, 0.5);
  }
});

test("each tune fills whole bars", () => {
  for (const track of Object.values(TRACKS)) assert.equal(track.melody.length, track.bars.length * 8);
});
