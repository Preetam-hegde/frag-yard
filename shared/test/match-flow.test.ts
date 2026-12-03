import assert from "node:assert/strict";
import { test } from "node:test";
import { BOUNDS, CHAT, MATCH, MOVE, PLAYER, TICK_MS } from "../src/constants.ts";
import { DEFAULT_COSMETICS } from "../src/cosmetics.ts";
import { loadMap } from "../src/map.ts";
import { createMatch } from "../src/match/index.ts";
import { idleInput, validateChat, validateCommand, validateCreateOptions, validateInput, validateJoinOptions, validatePing, validateProfile } from "../src/match/validate.ts";
import type { GameEvent, InputFrame, ModeId } from "../src/types.ts";
import { GRENADE, GUNS } from "../src/weapons.ts";
import { equip, event, ids, makeMatch, place, profile, send, start, testMap, ticks } from "./match-fixture.ts";

test("lobby requires a host, player minimum and ready guests; only the host changes map and mode", () => {
  const first = testMap();
  const next = testMap([], "second");
  const match = createMatch({ maps: { test: first, second: next }, mapId: first.id, mode: "dm", seed: 0 });
  match.addPlayer("alpha", profile);
  assert.equal(match.state.hostId, "alpha");
  match.command("alpha", { kind: "start" });
  assert.equal(match.state.phase, "lobby");

  match.addPlayer("bravo", profile);
  match.command("bravo", { kind: "setMode", mode: "tdm" });
  match.command("bravo", { kind: "setMap", mapId: next.id });
  assert.equal(match.state.mode, "dm");
  assert.equal(match.state.mapId, first.id);
  match.command("alpha", { kind: "setMode", mode: "tdm" });
  match.command("alpha", { kind: "setMap", mapId: next.id });
  assert.equal(match.state.mode, "tdm");
  assert.equal(match.state.mapId, next.id);

  match.command("alpha", { kind: "start" });
  assert.equal(match.state.phase, "lobby");
  match.command("bravo", { kind: "ready", value: true });
  match.command("bravo", { kind: "start" });
  assert.equal(match.state.phase, "lobby");
  match.command("alpha", { kind: "start" });
  assert.equal(match.state.phase, "countdown");
  assert.equal(event(ticks(match, MATCH.countdownMs - TICK_MS), "phase").phase, "countdown");
  assert.equal(match.state.phase, "countdown");
  assert.equal(event(match.step(), "phase").phase, "playing");
});

test("selecting a single-mode arena switches the lobby mode and teams together", () => {
  const first = testMap();
  const next = testMap([], "teams-only");
  first.modes = ["dm"];
  next.modes = ["tdm"];
  const match = createMatch({ maps: { [first.id]: first, [next.id]: next }, mapId: first.id, mode: "dm", seed: 0 });
  match.addPlayer("alpha", profile);
  match.addPlayer("bravo", profile);
  match.command("alpha", { kind: "setMap", mapId: next.id });
  assert.equal(match.state.mapId, next.id);
  assert.equal(match.state.mode, "tdm");
  assert.deepEqual(Object.values(match.state.players).map(p => p.team), [1, 2]);
  match.command("alpha", { kind: "setMode", mode: "dm" });
  assert.equal(match.state.mode, "tdm");
  match.command("alpha", { kind: "setMap", mapId: first.id });
  assert.equal(match.state.mode, "dm");
  assert.deepEqual(Object.values(match.state.players).map(p => p.team), [0, 0]);
});

test("host migration, capacity and disconnected reservation use join order and fixed ticks", () => {
  const match = makeMatch(testMap(), "dm", MATCH.maxPlayers);
  match.addPlayer("extra", profile);
  assert.equal(Object.keys(match.state.players).length, MATCH.maxPlayers);
  match.setConnected("alpha", false);
  ticks(match, MATCH.reconnectMs - TICK_MS);
  assert.equal(match.state.hostId, "alpha");
  assert.equal(match.state.players.alpha!.connected, false);
  match.setConnected("alpha", true);
  match.step();
  assert.equal(match.state.hostId, "alpha");
  assert.equal(match.state.players.alpha!.connected, true);
  match.setConnected("alpha", false);
  ticks(match, MATCH.reconnectMs);
  assert.equal(match.state.players.alpha, undefined);
  assert.equal(match.state.hostId, "bravo");
  match.removePlayer("bravo");
  assert.equal(match.state.hostId, "charlie");
});

test("a disconnect aborts countdown and a late join waits for a protected respawn", () => {
  const match = makeMatch();
  match.command("bravo", { kind: "ready", value: true });
  match.command("alpha", { kind: "start" });
  match.setConnected("bravo", false);
  assert.equal(ticks(match, TICK_MS).filter((e) => e.t === "phase").at(-1)?.phase, "lobby");
  match.setConnected("bravo", true);
  start(match);
  match.addPlayer("charlie", profile);
  const late = match.state.players.charlie!;
  assert.equal(late.alive, false);
  ticks(match, MATCH.respawnMs - TICK_MS);
  assert.equal(late.alive, false);
  assert.equal(event(match.step(), "spawn").id, "charlie");
  assert.equal(late.hp, PLAYER.maxHp);
  assert.equal(late.protectedMs, MATCH.spawnProtectMs);
});

test("input shape, sequence, queue cap, stale release, and profile/command/message safety", () => {
  for (const invalid of [null, [], { ...idleInput(0), fire: 1 }, { ...idleInput(0), aim: NaN },
    { ...idleInput(0), aim: Infinity }, { ...idleInput(-1) }, { ...idleInput(1.1) },
    { ...idleInput(0), extra: false }, { ...idleInput(0), [Symbol()]: 0 }]) assert.equal(validateInput(invalid), null);
  assert.equal(validateCommand({ kind: "start", extra: true }), null);
  assert.equal(validateCommand({ kind: "ready", value: 1 }), null);
  assert.equal(validateCommand({ kind: "setMode", mode: "ctf" }), null);
  assert.equal(validateCommand({ kind: "setTeam", team: 0 }), null);
  assert.deepEqual(validateCommand({ kind: "setCosmetics", cosmetics: { visor: "cyan", suit: "typo" } }),
    { kind: "setCosmetics", cosmetics: { ...DEFAULT_COSMETICS, visor: "cyan" } });
  assert.equal(validateProfile({ name: " x\n" }), null);
  assert.deepEqual(validateProfile({ name: " \t<b>abcdefg\u0000hijklmn" }),
    { name: "<b>abcdefghijklm", cosmetics: DEFAULT_COSMETICS });
  assert.equal(validateCreateOptions({ profile, mode: "dm", mapId: "test", public: "yes" }), null);
  assert.deepEqual(validateJoinOptions({ profile, roomId: "ABCD" }), { profile });
  assert.equal(validatePing({ sent: Infinity }), null);
  assert.deepEqual(validatePing({ sent: 42 }), { sent: 42 });
  assert.equal(validateChat({ text: " ", sender: "spoof" }), null);
  assert.equal(validateChat({ text: "<b>" + "z".repeat(CHAT.maxLength) })?.text,
    "<b>" + "z".repeat(CHAT.maxLength - 3));

  const match = makeMatch();
  const player = match.state.players.alpha!;
  match.setInput(player.id, { ...idleInput(10), right: "yes" } as unknown as InputFrame);
  match.step();
  assert.equal(player.lastSeq, -1);
  match.setInput(player.id, { ...idleInput(3), left: true });
  match.setInput(player.id, { ...idleInput(2), left: true });
  match.setInput(player.id, { ...idleInput(4), right: true, aim: 0.2 });
  match.setInput(player.id, { ...idleInput(5), left: true });
  match.step();
  assert.equal(player.lastSeq, 4);
  assert.ok(player.vx > 0);
  match.step();
  assert.ok(player.vx > 0);
  ticks(match, 600);
  assert.equal(player.vx, 0);
  assert.equal(player.aim, 0.2);
  match.setInput(player.id, { ...idleInput(3), aim: 1 });
  match.step();
  assert.equal(player.lastSeq, 4);
});

test("DM spawn maximizes nearest enemy distance, includes team markers, and breaks ties reproducibly", () => {
  const map = testMap();
  const match = makeMatch(map);
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, loadMap(map).spawns[0]!.x);
  bravo!.alive = false;
  bravo!.respawnMs = TICK_MS;
  match.step();
  assert.equal(bravo!.x, loadMap(map).spawns.at(-1)!.x);
  assert.equal(makeMatch(map).state.players.alpha!.x, makeMatch(map).state.players.alpha!.x);
});

test("TDM balances joining players, retains cosmetics, honors valid team choices, and falls back to free S spawns", () => {
  const match = makeMatch(testMap(), "tdm", 4);
  assert.deepEqual(Object.values(match.state.players).map((player) => player.team), [1, 2, 1, 2]);
  const { alpha, bravo, charlie } = match.state.players;
  match.command("alpha", { kind: "setTeam", team: 2 });
  match.command("bravo", { kind: "setTeam", team: 1 });
  assert.equal(alpha!.team, 1);
  assert.equal(bravo!.team, 2);
  match.command("alpha", { kind: "setCosmetics", cosmetics: { ...DEFAULT_COSMETICS, suit: "purple", hat: "crown" } });
  assert.equal(alpha!.cosmetics.suit, "red");
  assert.equal(alpha!.cosmetics.hat, "crown");
  assert.equal(bravo!.cosmetics.suit, "blue");
  start(match);
  const own = 4 * 16 + 8;
  place(alpha!, own);
  charlie!.alive = false;
  charlie!.respawnMs = TICK_MS;
  match.step();
  assert.ok([12 * 16 + 8, 23 * 16 + 8].includes(charlie!.x));

  const solo = makeMatch(testMap(), "tdm", 1, true);
  solo.command("alpha", { kind: "setTeam", team: 2 });
  assert.equal(solo.state.players.alpha!.team, 2);
  solo.command("alpha", { kind: "setCosmetics", cosmetics: { ...DEFAULT_COSMETICS, suit: "purple" } });
  solo.command("alpha", { kind: "setMode", mode: "dm" });
  assert.equal(solo.state.players.alpha!.cosmetics.suit, "purple");
});

for (const mode of ["dm", "tdm"] as const) {
  test(`${mode} ends on score, returns to lobby, and draws at time when tied`, () => {
    const match = makeMatch(testMap(), mode);
    const { alpha, bravo } = match.state.players;
    start(match);
    place(alpha!, 100);
    place(bravo!, 175);
    bravo!.hp = 1;
    if (mode === "dm") alpha!.score = MATCH.dm.scoreLimit - 1;
    else match.state.teamScore[0] = MATCH.tdm.scoreLimit - 1;
    send(match, "alpha", { fire: true });
    assert.equal(event(match.step(), "death").by, "alpha");
    assert.equal(match.state.winner, mode === "dm" ? "alpha" : "red");
    assert.equal(match.state.phase, "ended");
    const ammo = alpha!.slots[0].mag;
    send(match, "alpha", { fire: true, grenade: true, melee: true });
    assert.deepEqual(match.step(), []);
    assert.equal(alpha!.slots[0].mag, ammo);
    ticks(match, MATCH.endScreenMs);
    assert.equal(match.state.phase, "lobby");
    assert.equal(match.state.winner, "");
    assert.equal(bravo!.ready, false);

    const tie = makeMatch(testMap(), mode);
    start(tie);
    ticks(tie, tie.state.timeLeftMs - TICK_MS);
    assert.equal(tie.state.phase, "playing");
    assert.equal(event(tie.step(), "phase").phase, "ended");
    assert.equal(tie.state.winner, "draw");
  });

  test(`${mode} deducts an uncredited suicide and restores a clean loadout after the respawn delay`, () => {
    const match = makeMatch(testMap(), mode);
    start(match);
    const player = match.state.players.alpha!;
    player.y = loadMap(testMap()).height + BOUNDS.fallDepth + 1;
    player.scannerMs = player.overdriveMs = player.shieldMs = player.shieldHp = player.empCharges = 5_000;
    equip(player, "sniper");
    player.fuel = player.grenades = 0;
    assert.equal(event(match.step(), "death").cause, "fall");
    assert.equal(player.score, -1);
    assert.equal(player.deaths, 1);
    assert.equal(player.kills, 0);
    assert.equal(player.shieldHp + player.scannerMs + player.overdriveMs + player.empCharges, 0);
    if (mode === "tdm") assert.deepEqual(match.state.teamScore, [-1, 0]);
    ticks(match, MATCH.respawnMs - TICK_MS);
    assert.equal(player.alive, false);
    assert.equal(event(match.step(), "spawn").id, player.id);
    assert.equal(player.hp, PLAYER.maxHp);
    assert.equal(player.fuel, MOVE.fuelMax);
    assert.equal(player.grenades, GRENADE.start);
    assert.deepEqual(player.slots, [{ id: "rifle", mag: GUNS.rifle.magazine, reserve: null }, null]);
  });
}

test("open edges award recent attacker credit for both fall and bounds; expired credit counts as suicide", () => {
  for (const cause of ["fall", "bounds", "expired"] as const) {
    const match = makeMatch();
    start(match);
    const { alpha, bravo } = match.state.players;
    place(alpha!, 100);
    place(bravo!, 160);
    send(match, "alpha", { fire: true });
    assert.equal(event(match.step(), "damage").victim, "bravo");
    send(match, "alpha", {});
    if (cause === "expired") ticks(match, BOUNDS.creditMs + TICK_MS);
    if (cause === "bounds") {
      bravo!.x = -1;
      bravo!.y = -10;
      bravo!.outMs = BOUNDS.graceMs - TICK_MS;
    } else {
      bravo!.y = loadMap(testMap()).height + BOUNDS.fallDepth + 1;
    }
    const death = event(match.step(), "death");
    assert.equal(death.cause, cause === "bounds" ? "bounds" : "fall");
    assert.equal(death.by, cause === "expired" ? "bravo" : "alpha");
  }
});

test("the same scripted match yields identical state and events for the same seed", () => {
  const run = (mode: ModeId) => {
    const match = makeMatch(testMap(), mode);
    start(match);
    const events: GameEvent[] = [];
    for (let tick = 0; tick < 240; tick++) {
      for (const [i, id] of ids.slice(0, 2).entries()) {
        send(match, id, { right: i === 0, left: i > 0, aim: i ? Math.PI : 0,
          fire: true, up: tick % 120 < 30, grenade: tick % 90 === 0 });
      }
      events.push(...match.step());
    }
    return [match.state, events];
  };
  assert.deepEqual(run("tdm"), run("tdm"));
});
