import assert from "node:assert/strict";
import { test } from "node:test";
import { BOUNDS, MATCH, MOVE, PLAYER, POWER, TICK_MS, TILE } from "../src/constants.ts";
import { GRENADE, GUNS } from "../src/weapons.ts";
import { equip, event, floor, makeMatch, place, send, start, testMap, ticks } from "./match-fixture.ts";

test("a fatal point-blank rocket does not restart a reload or alter a dead pilot's loadout", () => {
  const match = makeMatch(testMap([[8, 7, "#"], [8, 8, "#"]]));
  start(match);
  const { alpha: pilot, bravo: target } = match.state.players;
  place(pilot!, 8 * TILE - PLAYER.width / 2);
  place(target!, 300);
  equip(pilot!, "rocket");
  pilot!.hp = 1;
  send(match, pilot!.id, { fire: true, grenade: true, melee: true });
  const events = match.step();
  assert.equal(event(events, "death").cause, "rocket");
  assert.equal(pilot!.reloadMs, 0);
  assert.equal(pilot!.slots[1]!.mag, 0);
  assert.equal(pilot!.grenades, GRENADE.start);
  assert.ok(!events.some(entry => entry.t === "throw" || entry.t === "melee"));
});

test("respawn acknowledges pre-spawn input without spending protection or ammo", () => {
  const match = makeMatch();
  start(match);
  const pilot = match.state.players.alpha!;
  pilot.alive = false;
  pilot.respawnMs = 2 * TICK_MS;
  send(match, pilot.id, { fire: true });
  match.step();
  assert.equal(pilot.alive, false);
  const pendingSeq = pilot.lastSeq + 1;
  send(match, pilot.id, { seq: pendingSeq, grenade: true, fire: true });
  const events = match.step();
  assert.equal(event(events, "spawn").id, pilot.id);
  assert.equal(pilot.lastSeq, pendingSeq);
  assert.equal(pilot.protectedMs, MATCH.spawnProtectMs);
  assert.equal(pilot.slots[0].mag, GUNS.rifle.magazine);
  assert.equal(pilot.grenades, GRENADE.start);
  send(match, pilot.id, { fire: true, grenade: true });
  const next = match.step();
  assert.equal(event(next, "shot").by, pilot.id);
  assert.equal(event(next, "throw").by, pilot.id);
  assert.equal(pilot.protectedMs, 0);
});

test("the bounds countdown kills after exactly the grace ticks outside", () => {
  const match = makeMatch();
  start(match);
  const pilot = match.state.players.alpha!;
  place(pilot, -1, floor);
  ticks(match, BOUNDS.graceMs - TICK_MS);
  assert.equal(pilot.alive, true);
  assert.equal(event(match.step(), "death").cause, "bounds");
});

test("EMP ends on its scheduled tick and permits jet thrust on that tick", () => {
  const match = makeMatch();
  start(match);
  const pilot = match.state.players.alpha!;
  place(pilot, 200);
  pilot.empMs = POWER.emp.disableMs;
  ticks(match, POWER.emp.disableMs - TICK_MS);
  assert.ok(pilot.empMs > 0);
  Object.assign(pilot, { y: floor - TILE, onGround: false, airMs: MOVE.jetDelayMs, upHeld: true });
  send(match, pilot.id, { up: true });
  match.step();
  assert.equal(pilot.empMs, 0);
  assert.equal(pilot.jetting, true);
});

for (const mode of ["dm", "tdm"] as const) {
  test(`${mode} starts with the full match clock and counts combat on its last tick`, () => {
    const match = makeMatch(testMap(), mode);
    const { alpha: pilot, bravo: target } = match.state.players;
    match.command(target!.id, { kind: "ready", value: true });
    match.command(pilot!.id, { kind: "start" });
    ticks(match, MATCH.countdownMs - TICK_MS);
    send(match, pilot!.id, { fire: true });
    const startEvents = match.step();
    assert.equal(event(startEvents, "phase").phase, "playing");
    assert.equal(match.state.timeLeftMs, MATCH[mode].timeLimitMs);
    assert.equal(match.state.tick, 0);
    assert.equal(pilot!.protectedMs, MATCH.spawnProtectMs);
    assert.ok(!startEvents.some(entry => entry.t === "shot"));
    assert.ok(!match.step().some(entry => entry.t === "shot"));

    place(pilot!, 100);
    place(target!, 170);
    target!.hp = 1;
    match.state.timeLeftMs = TICK_MS;
    send(match, pilot!.id, { fire: true });
    const final = match.step();
    assert.equal(event(final, "death").by, pilot!.id);
    assert.equal(event(final, "phase").phase, "ended");
    assert.equal(match.state.winner, mode === "dm" ? pilot!.id : "red");
  });
}

test("swapping cancels reload; refilling the stowed gun does not cancel the new reload", () => {
  const match = makeMatch(testMap([[9, 8, "4"]]));
  start(match);
  const pilot = match.state.players.alpha!;
  const pickup = match.state.pickups[0]!;
  place(pilot, 200);
  place(match.state.players.bravo!, 450);
  equip(pilot, "smg");
  const stowed = pilot.slots[1]!;
  stowed.mag--;
  pilot.slots[0].mag--;
  send(match, pilot.id, { reload: true });
  match.step();
  assert.equal(pilot.reloadMs, GUNS.smg.reloadMs);
  send(match, pilot.id, { swap: true });
  match.step();
  assert.equal(pilot.active, 0);
  assert.equal(pilot.reloadMs, 0);
  place(pilot, pickup.x);
  send(match, pilot.id, { reload: true });
  assert.equal(event(match.step(), "pickup").kind, "smg");
  assert.equal(pilot.reloadMs, GUNS.rifle.reloadMs);
  assert.equal(pilot.slots[1]!.mag, GUNS.smg.magazine);
  assert.equal(pilot.slots[0].mag, GUNS.rifle.magazine - 1);
  ticks(match, GUNS.rifle.reloadMs);
  assert.equal(pilot.slots[0].mag, GUNS.rifle.magazine);
});
