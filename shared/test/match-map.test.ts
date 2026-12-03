import assert from "node:assert/strict";
import { test } from "node:test";
import { LASER, MATCH, MOVE, PLAYER, POWER, TICK_MS, TICK_RATE, TILE } from "../src/constants.ts";
import { lasersOn, loadMap } from "../src/map.ts";
import { createMatch } from "../src/match/index.ts";
import { gunOffer } from "../src/match/pickups.ts";
import { createRng } from "../src/sim/rng.ts";
import { blocked } from "../src/sim/movement.ts";
import { GRENADE, GRENADE_PICKUP_RESPAWN_MS, GUNS, HEALTH_PICKUP, MELEE, WEAPON_PICKUP_RESPAWN_MS } from "../src/weapons.ts";
import { equip, event, floor, ids, makeMatch, place, profile, send, start, testMap, ticks } from "./match-fixture.ts";

import { arenaMaps } from "./map-catalog.ts";

test("health and grenade pickups are taken only when needed and respawn on schedule", () => {
  for (const kind of ["health", "grenades"] as const) {
    const match = makeMatch(testMap([[8, 8, kind === "health" ? "H" : "N"]]));
    start(match);
    const player = match.state.players.alpha!;
    const pickup = match.state.pickups[0]!;
    place(player, pickup.x);
    assert.ok(!match.step().some((entry) => entry.t === "pickup"));
    player.hp = 30;
    player.grenades = 0;
    assert.equal(event(match.step(), "pickup").kind, kind);
    if (kind === "health") assert.equal(player.hp, 30 + HEALTH_PICKUP.heal);
    else assert.equal(player.grenades, GRENADE.max);
    const respawn = kind === "health" ? HEALTH_PICKUP.respawnMs : GRENADE_PICKUP_RESPAWN_MS;
    assert.equal(pickup.availableInMs, respawn);
    place(player, 300);
    ticks(match, respawn - TICK_MS);
    assert.ok(pickup.availableInMs > 0);
    match.step();
    assert.equal(pickup.availableInMs, 0);
    place(player, pickup.x);
    player.grenades = 0;
    assert.equal(event(match.step(), "pickup").kind, kind);
    if (kind === "health") assert.equal(player.hp, PLAYER.maxHp);
  }
});

test("every gun pickup takes the empty or held slot, respawns on schedule, and refills a matching active gun", () => {
  const markers = ["1", "2", "3", "4", "5", "6", "7"];
  const safeCols = [6, 9, 14, 17, 20, 26, 33];
  const match = makeMatch(testMap(markers.map((marker, index) => [safeCols[index]!, 8, marker])));
  start(match);
  const player = match.state.players.alpha!;
  place(match.state.players.bravo!, 35);
  const guns = ["shotgun", "sniper", "rocket", "smg", "laser", "flamer", "disc"] as const;
  for (const [i, gun] of guns.entries()) {
    const pickup = match.state.pickups[i]!;
    if (i > 0) {
      // full hands: standing on it changes nothing until take is pressed
      send(match, "alpha", {});
      match.step();
      place(player, pickup.x);
      assert.ok(!match.step().some((entry) => entry.t === "pickup"));
      assert.equal(pickup.availableInMs, 0);
      send(match, "alpha", { take: true });
    }
    place(player, pickup.x);
    assert.equal(event(match.step(), "pickup").kind, gun);
    const index = i === 0 ? 1 : 0;
    assert.deepEqual(player.slots[index], { id: gun, mag: GUNS[gun].magazine, reserve: GUNS[gun].reserve });
    assert.equal(player.slots[1]!.id, i === 0 ? gun : "shotgun");
    assert.equal(player.active, 0);
    assert.equal(pickup.availableInMs, WEAPON_PICKUP_RESPAWN_MS);
  }

  const disc = match.state.pickups.at(-1)!;
  place(player, 80);
  send(match, "alpha", { swap: true });
  match.step();
  assert.equal(player.active, 1);
  player.slots[0].mag = 1;
  player.slots[0].reserve = 1;
  ticks(match, WEAPON_PICKUP_RESPAWN_MS - 2 * TICK_MS);
  assert.ok(disc.availableInMs > 0);
  place(player, disc.x);
  send(match, "alpha", { take: true });
  assert.equal(event(match.step(), "pickup").kind, "disc");
  assert.equal(player.active, 1);
  assert.equal(player.slots[0].mag, GUNS.disc.magazine);
  assert.equal(player.slots[0].reserve, GUNS.disc.reserve);
  assert.equal(player.slots[1]!.id, "shotgun");
  assert.ok(match.state.pickups.slice(0, -1).every((pickup) => pickup.availableInMs === 0));
});

test("one press trades one gun, and the same gun refills without a press", () => {
  const match = makeMatch(testMap([[8, 8, "1"], [9, 8, "2"]]));
  start(match);
  const player = match.state.players.alpha!;
  place(match.state.players.bravo!, 500);
  equip(player, "smg");
  const [shotgun, sniper] = match.state.pickups;
  place(player, shotgun!.x + 8);
  assert.equal(gunOffer(match.state.pickups, player)?.kind, "shotgun");
  send(match, "alpha", { take: true });
  assert.equal(match.step().filter((entry) => entry.t === "pickup").length, 1);
  assert.equal(player.slots[1]!.id, "shotgun");
  // still held down: the neighbouring gun stays where it is
  send(match, "alpha", { take: true });
  assert.ok(!match.step().some((entry) => entry.t === "pickup"));
  assert.equal(sniper!.availableInMs, 0);
  player.slots[1]!.mag = 0;
  shotgun!.availableInMs = 0;
  place(player, shotgun!.x - 8);
  assert.equal(event(match.step(), "pickup").kind, "shotgun");
  assert.equal(player.slots[1]!.mag, GUNS.shotgun.magazine);
});

test("power pickups grant their own state, respawn, refresh on reacquisition and expire independently", () => {
  const match = makeMatch(testMap([[7, 8, "F"], [10, 8, "O"], [15, 8, "C"], [19, 8, "E"]]));
  start(match);
  const player = match.state.players.alpha!;
  place(match.state.players.bravo!, 550);
  for (const pickup of match.state.pickups) {
    place(player, pickup.x);
    assert.equal(event(match.step(), "pickup").kind, pickup.kind);
    assert.equal(pickup.availableInMs, POWER.respawnMs);
  }
  assert.equal(player.shieldHp, POWER.shield.hp);
  assert.equal(player.empCharges, POWER.emp.charges);
  assert.ok(player.overdriveMs > 0);
  assert.ok(player.scannerMs > 0);
  place(player, 360);
  ticks(match, POWER.overdrive.ms);
  assert.equal(player.overdriveMs, 0);
  assert.ok(player.shieldMs > 0);
  assert.ok(player.scannerMs > 0);
  ticks(match, POWER.scanner.ms - POWER.overdrive.ms);
  assert.equal(player.shieldMs, 0);
  assert.equal(player.shieldHp, 0);
  assert.equal(player.scannerMs, 0);
  assert.equal(player.empCharges, POWER.emp.charges);

  ticks(match, POWER.respawnMs - POWER.scanner.ms - TICK_MS);
  const emp = match.state.pickups.find((pickup) => pickup.kind === "emp")!;
  assert.ok(emp.availableInMs > 0);
  place(player, emp.x);
  player.empCharges = 1;
  assert.equal(event(match.step(), "pickup").kind, "emp");
  assert.equal(player.empCharges, POWER.emp.charges);
});

test("shield absorbs damage before health and overdrive multiplies damage", () => {
  const match = makeMatch(testMap([[6, 8, "O"], [8, 8, "F"]]));
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, 6 * TILE + TILE / 2);
  place(bravo!, 8 * TILE + TILE / 2);
  match.step();
  assert.equal(alpha!.overdriveMs, POWER.overdrive.ms);
  assert.equal(bravo!.shieldHp, POWER.shield.hp);
  send(match, "alpha", { fire: true, aim: 0.1 });
  const shot = match.step();
  assert.equal(event(shot, "shield").broken, false);
  assert.equal(bravo!.hp, PLAYER.maxHp);
  assert.equal(bravo!.shieldHp, POWER.shield.hp - GUNS.rifle.damage * POWER.overdrive.damage);

  place(bravo!, bravo!.x - 4);
  send(match, "alpha", { melee: true });
  const swing = match.step();
  assert.equal(event(swing, "shield").broken, true);
  assert.equal(bravo!.shieldMs, 0);
  const piercing = MELEE.damage * POWER.overdrive.damage - (POWER.shield.hp - GUNS.rifle.damage * POWER.overdrive.damage);
  assert.equal(event(swing, "damage").amount, piercing);
  assert.equal(bravo!.hp, PLAYER.maxHp - piercing);
});

test("two EMP grenades strip shields and disable all jets in range without damage", () => {
  const match = makeMatch(testMap([[8, 8, "E"]]), "tdm", 3);
  start(match);
  const { alpha, bravo, charlie } = match.state.players;
  place(alpha!, 8 * TILE + TILE / 2);
  match.step();
  assert.equal(alpha!.empCharges, POWER.emp.charges);
  place(alpha!, 120);
  place(bravo!, 150);
  place(charlie!, 170);
  for (let n = 0; n < POWER.emp.charges; n++) {
    for (const player of [alpha!, bravo!, charlie!]) {
      player.shieldHp = POWER.shield.hp;
      player.shieldMs = POWER.shield.ms;
    }
    send(match, "alpha", { grenade: true, aim: Math.PI / 2 });
    assert.equal(event(match.step(), "throw").kind, "emp");
    assert.equal(alpha!.empCharges, POWER.emp.charges - n - 1);
    send(match, "alpha", {});
    const blast = ticks(match, GRENADE.fuseMs - TICK_MS);
    assert.equal(event(blast, "explosion").radius, POWER.emp.radius);
    assert.equal(blast.filter((entry) => entry.t === "shield" && entry.broken).length, 3);
    for (const player of [alpha!, bravo!, charlie!]) {
      assert.equal(player.empMs, POWER.emp.disableMs);
      assert.equal(player.shieldHp, 0);
      assert.equal(player.hp, PLAYER.maxHp);
    }
  }
  send(match, "alpha", { grenade: true });
  assert.equal(event(match.step(), "throw").kind, "grenade");
  send(match, "bravo", { up: true });
  ticks(match, MOVE.jetDelayMs + TICK_MS);
  assert.equal(bravo!.jetting, false);
});

test("laser gates use the match-tick duty cycle and kill overlapping bodies only in the active part", () => {
  const match = makeMatch(testMap([[8, 7, "X"]]));
  start(match);
  const player = match.state.players.alpha!;
  place(player, 8 * TILE + TILE / 2);
  match.state.tick = LASER.onTicks - 2;
  const active = match.step();
  assert.ok(lasersOn(match.state.tick));
  assert.equal(event(active, "damage").amount, LASER.damagePerSecond / TICK_RATE);
  const off = match.step();
  assert.equal(lasersOn(match.state.tick), false);
  assert.ok(!off.some((entry) => entry.t === "damage"));
  match.state.tick = LASER.periodTicks - 1;
  player.hp = LASER.damagePerSecond / TICK_RATE;
  assert.equal(event(match.step(), "death").cause, "lasergrid");
});

test("movement integration emits one teleport until the pad is left and reports jump pads", () => {
  const match = makeMatch(testMap([[8, 8, "T"], [27, 8, "T"], [16, 8, "^"]]));
  start(match);
  const player = match.state.players.alpha!;
  place(player, 8 * TILE + TILE / 2);
  const teleport = event(match.step(), "teleport");
  assert.deepEqual(teleport.from, { x: 136, y: floor });
  assert.deepEqual(teleport.to, { x: 440, y: floor });
  assert.ok(!ticks(match, 1600).some((entry) => entry.t === "teleport"));
  place(player, 16 * TILE + TILE / 2);
  assert.equal(event(match.step(), "pad").id, "alpha");
  assert.equal(player.vy, -MOVE.padSpeed);
});

for (const data of arenaMaps) {
  test(`solo engine starts and moves on ${data.id}`, () => {
    const match = createMatch({ maps: { [data.id]: data }, mapId: data.id, mode: data.modes[0]!, solo: true, seed: 3 });
    match.addPlayer("pilot", profile);
    start(match);
    send(match, "pilot", { up: true });
    match.step();
    assert.equal(match.state.players.pilot!.lastSeq, 0);
    assert.ok(match.state.players.pilot!.vy < 0);
  });

  test(`eight players complete five simulated minutes on ${data.id} below 2 ms per tick`, (t) => {
    const map = loadMap(data);
    const match = makeMatch(data, data.modes.includes("tdm") ? "tdm" : "dm", MATCH.maxPlayers);
    const random = createRng(867);
    start(match);
    const frames = 5 * 60 * TICK_RATE;
    let elapsed = 0;
    let encounters = 0;
    const players = Object.values(match.state.players);
    for (let i = 0; i < frames; i++) {
      if (match.state.phase === "ended") {
        ticks(match, MATCH.endScreenMs);
        start(match);
      }
      for (const [j, id] of ids.entries()) {
        const player = players[j]!;
        const enemy = players[(j + 1) % players.length]!;
        const toward = Math.sign(enemy.x - player.x);
        const block = (i + 31 * j) % 300;
        const aim = Math.atan2(enemy.y - player.y + 7, enemy.x - player.x) + (random() - 0.5) * 0.2;
        send(match, id, {
          left: block > 55 ? toward < 0 : toward > 0,
          right: block > 55 ? toward > 0 : toward < 0,
          up: block < 120 || (enemy.y < player.y - TILE && block < 220),
          down: block >= 280,
          fire: block % 89 < 18,
          grenade: block === 130,
          reload: block === 240,
          swap: block === 50,
          melee: block % 59 === 0,
          aim,
        });
      }
      const startTime = performance.now();
      const events = match.step();
      elapsed += performance.now() - startTime;
      encounters += events.filter((entry) => entry.t === "shot" || entry.t === "explosion").length;
      for (const player of players) {
        assert.ok(!player.alive || !blocked(map, player.x, player.y),
          `${player.id} inside wall at (${player.x}, ${player.y}) on tick ${match.state.tick}`);
      }
    }
    assert.ok(encounters > 100);
    const average = elapsed / frames;
    t.diagnostic(`${frames} steps, ${average.toFixed(3)} ms/step (${encounters} shots or explosions)`);
    assert.ok(average < 2, `average ${average.toFixed(3)} ms`);
  });
}

test("two guns: the last dry gun brings the rifle back, and a dry first gun leaves the second", () => {
  const match = makeMatch(testMap([]));
  start(match);
  const player = match.state.players.alpha!;
  place(match.state.players.bravo!, 35);
  player.slots = [{ id: "shotgun", mag: 1, reserve: 0 }, { id: "smg", mag: 5, reserve: 0 }];
  send(match, "alpha", { fire: true });
  match.step();
  assert.deepEqual(player.slots.map((slot) => slot?.id), ["smg", undefined]);
  player.slots[0].mag = 1;
  send(match, "alpha", {});
  ticks(match, GUNS.shotgun.fireMs + TICK_MS);
  send(match, "alpha", { fire: true });
  match.step();
  assert.deepEqual(player.slots[0], { id: "rifle", mag: GUNS.rifle.magazine, reserve: GUNS.rifle.reserve });
  assert.equal(player.slots[1], null);
});
