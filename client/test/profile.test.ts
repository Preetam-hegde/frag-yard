import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import type { GameEvent, MatchState } from "../../shared/src/types.ts";
import { cleanName, levelFor, loadProfile, matchXp, randomName, saveProfile } from "../src/store/profile.ts";
import { MatchProgress } from "../src/store/progress.ts";
import { lockFor, wearable } from "../src/store/unlocks.ts";
import { COSMETIC_CHOICES, DEFAULT_COSMETICS } from "../../shared/src/cosmetics.ts";
import type { CosmeticSlot } from "../../shared/src/cosmetics.ts";
import type { Announcement } from "../src/fx/types.ts";

type ProfileStorage = Pick<Storage, "getItem" | "setItem">;

function profileStorage(raw?: string): ProfileStorage {
  const records = new Map<string, string>();
  if (raw !== undefined) records.set("frag-yard.profile.v1", raw);
  return {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => { records.set(key, value); },
  };
}

function mockProfileStorage(context: TestContext, get: () => ProfileStorage): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
}

test("pilot names retain literal markup and levels follow the XP curve", () => {
  assert.equal(cleanName("  <b>Pilot\r\n  "), "<b>Pilot");
  assert.equal(cleanName("A"), "Pilot");
  assert.equal(Array.from(cleanName("👾".repeat(17))).length, 16);
  assert.deepEqual([0, 249, 250, 999, 1000, 2250].map(levelFor), [1, 1, 2, 2, 3, 4]);
  assert.equal(matchXp(3, true), 650);
  assert.equal(matchXp(0, false), 50);
});

test("a first visit gets a random pilot name that fits and survives a reload", context => {
  for (const roll of [0, 0.35, 0.7, 0.999999]) {
    const name = randomName(() => roll);
    assert.equal(cleanName(name), name);
  }
  const storage = profileStorage();
  mockProfileStorage(context, () => storage);
  let roll = 0;
  context.mock.method(Math, "random", () => roll);
  const firstVisit = loadProfile();
  assert.equal(firstVisit.name, randomName(() => 0));
  roll = 0.9;
  assert.deepEqual(loadProfile(), firstVisit);
});

test("a player can save the name Pilot and still have it after a reload", context => {
  const storage = profileStorage();
  mockProfileStorage(context, () => storage);
  context.mock.method(Math, "random", () => 0);
  const profile = loadProfile();
  profile.name = "Pilot";
  saveProfile(profile);
  assert.deepEqual(loadProfile(), profile);
});

test("an older profile keeps its progress and earned gear while missing settings get defaults", context => {
  const storage = profileStorage(JSON.stringify({
    name: "Old Pilot", xp: 1250, stats: { matches: 4, kills: 8 }, volume: 0.25,
    achievements: ["untouchable"], cosmetics: { hat: "crown", suit: "black" },
  }));
  mockProfileStorage(context, () => storage);
  const profile = loadProfile();
  assert.deepEqual(profile, {
    name: "Old Pilot", xp: 1250, stats: { matches: 4, wins: 0, kills: 8, blasts: 0 },
    volume: 0.25, music: 0.4, muted: false,
    achievements: ["untouchable"], cosmetics: { ...DEFAULT_COSMETICS, hat: "crown" },
  });
  saveProfile(profile);
  assert.deepEqual(loadProfile(), profile);
});

test("damaged profile storage recovers a usable name without discarding readable XP", context => {
  let storage = profileStorage("{unfinished");
  let roll = 0;
  mockProfileStorage(context, () => storage);
  context.mock.method(Math, "random", () => roll);
  const recovered = loadProfile();
  assert.equal(recovered.name, randomName(() => 0));
  assert.equal(recovered.xp, 0);
  roll = 0.9;
  assert.deepEqual(loadProfile(), recovered);

  storage = profileStorage(JSON.stringify({ name: " ", xp: 550 }));
  const renamed = loadProfile();
  assert.equal(renamed.name, randomName(() => 0.9));
  assert.equal(renamed.xp, 550);
  roll = 0;
  assert.deepEqual(loadProfile(), renamed);
});

test("blocked browser storage still lets a player use and update their profile", context => {
  mockProfileStorage(context, () => {
    throw new DOMException("Storage is blocked", "SecurityError");
  });
  context.mock.method(Math, "random", () => 0);
  const profile = loadProfile();
  assert.equal(profile.name, randomName(() => 0));
  profile.name = "Offline Pilot";
  assert.doesNotThrow(() => saveProfile(profile));
  assert.equal(profile.name, "Offline Pilot");
});

test("match progress counts streaks, awards XP once and retains unlocked achievements", () => {
  const profile = loadProfile();
  const announced: Announcement[] = [];
  const progress = new MatchProgress(profile, "local", message => announced.push(message));
  const kill: GameEvent = { t: "death", at: { x: 0, y: 0 }, by: "local", victim: "bot", cause: "rifle", facing: 1 };
  progress.event({ t: "phase", phase: "countdown" }, 0);
  for (const time of [0, 4000, 8000]) {
    progress.event({ t: "damage", at: kill.at, by: kill.by, victim: kill.victim, amount: 10, headshot: true }, time);
    progress.event(kill, time);
  }
  const result = { phase: "ended", winner: "blue", mode: "tdm",
    players: { local: { team: 2, id: "local", kills: 3, deaths: 0 } } } as unknown as MatchState;
  assert.deepEqual(progress.complete(result), { won: true, earned: 650 });
  assert.equal(progress.complete(result), undefined);
  assert.equal(profile.xp, 650);
  assert.deepEqual(profile.achievements, ["firstBlood", "headhunter", "tripleKill", "untouchable"]);
  assert.deepEqual(announced.at(-1), { kind: "levelUp", level: 2 });
});

test("about half the items are free; the rest need their award and are removed without it", () => {
  const all = Object.entries(COSMETIC_CHOICES).flatMap(([slot, choices]) => choices.map(choice => [slot as CosmeticSlot, choice] as const));
  const locked = all.filter(([slot, choice]) => lockFor(slot, choice));
  assert.ok(locked.length >= all.length * 0.4 && locked.length <= all.length * 0.55, `${locked.length} of ${all.length}`);
  for (const [slot] of locked) assert.equal(lockFor(slot, DEFAULT_COSMETICS[slot]), undefined);
  const look = { ...DEFAULT_COSMETICS, hat: "crown", suit: "black" };
  assert.deepEqual(wearable(look, []), DEFAULT_COSMETICS);
  assert.equal(wearable(look, ["untouchable"]).hat, "crown");
  assert.equal(wearable(look, ["untouchable"]).suit, DEFAULT_COSMETICS.suit);
});

test("a blade kill and a third finished match unlock their awards", () => {
  const profile = loadProfile();
  const progress = new MatchProgress(profile, "local", () => {});
  progress.event({ t: "death", at: { x: 0, y: 0 }, by: "local", victim: "bot", cause: "melee", facing: 1 }, 0);
  assert.ok(profile.achievements.includes("bladeRunner"));
  profile.stats.matches = 2;
  progress.complete({ phase: "ended", winner: "bot", mode: "dm", players: { local: { id: "local", team: 0, kills: 1, deaths: 2 } } } as unknown as MatchState);
  assert.ok(profile.achievements.includes("regular"));
  assert.ok(!profile.achievements.includes("champion"));
});
