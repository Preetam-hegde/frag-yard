import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH, PLAYER, TICK_MS } from "../src/constants.ts";
import { BURN, DISC, GRENADE, GUNS, HEADSHOT, MELEE, ROCKET, SELF_DAMAGE } from "../src/weapons.ts";
import { equip, event, floor, makeMatch, place, send, start, testMap, ticks } from "./match-fixture.ts";

const wall = (x: number): Array<[number, number, string]> => [5, 6, 7, 8].map((y) => [x, y, "#"]);

test("hitscan stops at the nearest solid tile even inside the barrel, and ignores one-way tiles", () => {
  for (const [data, x, hit] of [
    [testMap(wall(8)), 117, "wall"],
    [testMap(wall(8)), 80, "wall"],
    [testMap([[8, 7, "="]]), 80, "player"],
  ] as const) {
    const match = makeMatch(data);
    start(match);
    const { alpha, bravo } = match.state.players;
    place(alpha!, x);
    place(bravo!, 170);
    send(match, "alpha", { fire: true });
    const shot = event(match.step(), "shot");
    assert.equal(shot.hits[0]!.hit, hit);
    if (hit === "wall") {
      assert.equal(shot.hits[0]!.to.x, 128);
      assert.equal(bravo!.hp, PLAYER.maxHp);
    } else assert.ok(bravo!.hp < PLAYER.maxHp);
  }
});

test("sniper uses the shoulder/muzzle facing and awards headshot damage in both directions", () => {
  for (const reverse of [false, true]) {
    const match = makeMatch();
    start(match);
    const { alpha, bravo } = match.state.players;
    place(alpha!, reverse ? 190 : 100);
    place(bravo!, reverse ? 100 : 190);
    equip(alpha!, "sniper");
    const aim = reverse ? Math.PI + 0.035 : -0.035;
    send(match, "alpha", { fire: true, aim });
    const events = match.step();
    const shot = event(events, "shot");
    const dir = reverse ? -1 : 1;
    assert.equal(shot.from.x, alpha!.x + PLAYER.shoulderX * dir + GUNS.sniper.muzzle * Math.cos(aim));
    assert.equal(shot.hits[0]!.victim, "bravo");
    const damage = event(events, "damage");
    assert.equal(damage.headshot, true);
    assert.equal(damage.amount, Math.min(PLAYER.maxHp, GUNS.sniper.damage * HEADSHOT.multiplier));
    assert.equal(event(events, "death").facing, 1);
    assert.equal(alpha!.score, 1);
  }
});

test("held fire uses the gun cooldown; manual and automatic reload refill from reserve", () => {
  const match = makeMatch();
  start(match);
  const shooter = match.state.players.alpha!;
  place(shooter, 100);
  equip(shooter, "smg");
  const gun = GUNS.smg;
  const smg = shooter.slots[1]!;
  const fire = () => {
    send(match, shooter.id, { fire: true, aim: Math.PI });
    return match.step();
  };
  event(fire(), "shot");
  for (let tick = 1; tick < Math.ceil(gun.fireMs / TICK_MS); tick++) {
    assert.ok(!fire().some((entry) => entry.t === "shot"));
  }
  event(fire(), "shot");
  assert.equal(smg.mag, gun.magazine - 2);

  send(match, shooter.id, { reload: true });
  match.step();
  assert.equal(shooter.reloadMs, gun.reloadMs);
  ticks(match, Math.ceil(gun.reloadMs / TICK_MS) * TICK_MS - TICK_MS);
  assert.equal(smg.mag, gun.magazine - 2);
  match.step();
  assert.equal(smg.mag, gun.magazine);
  assert.equal(smg.reserve, gun.reserve! - 2);

  smg.mag = 1;
  event(fire(), "shot");
  assert.equal(smg.mag, 0);
  assert.equal(shooter.reloadMs, gun.reloadMs);
  ticks(match, gun.reloadMs);
  assert.equal(smg.mag, gun.magazine);
});

test("swap is edge-triggered and cancels reload; an exhausted pickup is removed and returns to rifle", () => {
  const match = makeMatch();
  start(match);
  const shooter = match.state.players.alpha!;
  equip(shooter, "sniper");
  const slot = shooter.slots[1]!;
  slot.mag = 1;
  slot.reserve = 0;
  shooter.reloadMs = GUNS.sniper.reloadMs;
  send(match, shooter.id, { swap: true });
  match.step();
  assert.equal(shooter.active, 0);
  assert.equal(shooter.reloadMs, 0);
  match.step();
  assert.equal(shooter.active, 0);
  send(match, shooter.id, {});
  match.step();
  send(match, shooter.id, { swap: true, fire: true });
  const shot = event(match.step(), "shot");
  assert.equal(shot.gun, "sniper");
  assert.equal(shooter.slots[1], null);
  assert.equal(shooter.active, 0);
});

test("a grenade tap survives a press and release queued for the same tick", () => {
  const match = makeMatch();
  start(match);
  const player = match.state.players.alpha!;
  const seq = player.lastSeq + 1;
  send(match, player.id, { seq, grenade: true });
  send(match, player.id, { seq: seq + 1, grenade: false });
  assert.equal(event(match.step(), "throw").kind, "grenade");
  assert.equal(player.lastSeq, seq + 1);
  assert.ok(!match.step().some((entry) => entry.t === "throw"));
});

test("spawn protection blocks shots, expires on its timer, and ends on shooting, throwing or swinging", () => {
  for (const action of ["fire", "grenade", "melee"] as const) {
    const match = makeMatch();
    start(match);
    const { alpha, bravo } = match.state.players;
    place(alpha!, 100);
    place(bravo!, 170);
    bravo!.protectedMs = MATCH.spawnProtectMs;
    send(match, "alpha", { fire: true });
    assert.equal(event(match.step(), "shot").hits[0]!.victim, "bravo");
    assert.equal(bravo!.hp, PLAYER.maxHp);
    send(match, "bravo", { [action]: true, aim: 0 });
    match.step();
    assert.equal(bravo!.protectedMs, 0);
  }

  const match = makeMatch();
  const alpha = match.state.players.alpha!;
  send(match, "alpha", { fire: true, grenade: true, melee: true });
  assert.ok(!match.step().some((e) => e.t === "shot" || e.t === "throw" || e.t === "melee"));
  assert.equal(alpha.slots[0].mag, GUNS.rifle.magazine);
  send(match, "alpha", {});
  start(match);
  ticks(match, MATCH.spawnProtectMs);
  assert.equal(alpha.protectedMs, 0);
});

test("laser reports every enemy in ray order followed by the wall", () => {
  const match = makeMatch(testMap(wall(18)), "dm", 4);
  start(match);
  const { alpha, bravo, charlie, delta } = match.state.players;
  place(alpha!, 100);
  place(bravo!, 220);
  place(charlie!, 170);
  place(delta!, 330);
  equip(alpha!, "laser");
  send(match, "alpha", { fire: true, aim: 0.01 });
  const shot = event(match.step(), "shot");
  assert.deepEqual(shot.hits.map((hit) => hit.victim ?? hit.hit), ["charlie", "bravo", "wall"]);
  assert.equal(bravo!.hp, PLAYER.maxHp - GUNS.laser.damage);
  assert.equal(charlie!.hp, PLAYER.maxHp - GUNS.laser.damage);
  assert.equal(delta!.hp, PLAYER.maxHp);
});

test("flamer causes creditable burn damage, never headshots, and does not stack burn damage", () => {
  const match = makeMatch();
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, 100);
  place(bravo!, 160);
  equip(alpha!, "flamer");
  send(match, "alpha", { fire: true, aim: -0.04 });
  const fired = match.step();
  assert.equal(event(fired, "damage").headshot, false);
  assert.equal(bravo!.burnMs, GUNS.flamer.burnMs);
  assert.equal(bravo!.burnBy, "alpha");
  send(match, "alpha", {});
  const hp = bravo!.hp;
  match.step();
  assert.ok(Math.abs(bravo!.hp - (hp - BURN.damagePerSecond * TICK_MS / 1000)) < 1e-9);
  bravo!.hp = 0.5;
  const death = event(ticks(match, 100), "death");
  assert.equal(death.cause, "burn");
  assert.equal(death.by, "alpha");
});

test("TDM allies do not block shots or take blade, burn, or explosion damage; own splash still hurts", () => {
  const match = makeMatch(testMap(), "tdm", 3);
  start(match);
  const { alpha, bravo, charlie } = match.state.players;
  place(alpha!, 100);
  place(bravo!, 175);
  place(charlie!, 135);
  equip(alpha!, "flamer");
  send(match, "alpha", { fire: true, melee: true });
  assert.equal(event(match.step(), "damage").victim, "bravo");
  assert.equal(bravo!.burnBy, "alpha");
  assert.equal(charlie!.hp, PLAYER.maxHp);
  assert.equal(charlie!.burnMs, 0);

  place(charlie!, 125);
  send(match, "alpha", { grenade: true, aim: Math.PI / 2 });
  event(match.step(), "throw");
  const grenade = match.state.projectiles[0]!;
  Object.assign(grenade, { x: 105, y: floor - 17, vx: 0, vy: 0, fuseMs: TICK_MS });
  match.step();
  assert.equal(charlie!.hp, PLAYER.maxHp);
  assert.ok(alpha!.hp < PLAYER.maxHp);
});

test("grenades bounce, use a fixed fuse and edge throw, block splash behind walls, and scale self damage", () => {
  const match = makeMatch(testMap(wall(10)));
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, 148);
  place(bravo!, 176);
  send(match, "alpha", { grenade: true, aim: Math.PI / 2 });
  assert.equal(event(match.step(), "throw").kind, "grenade");
  const grenade = match.state.projectiles[0]!;
  assert.equal(grenade.fuseMs, GRENADE.fuseMs - TICK_MS);
  const first = ticks(match, GRENADE.fuseMs - 2 * TICK_MS);
  assert.ok(first.some((entry) => entry.t === "bounce"));
  assert.ok(!first.some((entry) => entry.t === "explosion"));
  assert.equal(match.state.projectiles.length, 1);

  const at = event(match.step(), "explosion").at;
  const distance = Math.hypot(alpha!.x - at.x, alpha!.y - PLAYER.height / 2 - at.y);
  assert.ok(Math.abs(alpha!.hp - (PLAYER.maxHp - GRENADE.damage * (1 - distance / GRENADE.radius) * SELF_DAMAGE)) < 1e-8);
  assert.equal(bravo!.hp, PLAYER.maxHp);
  assert.equal(match.state.projectiles.length, 0);
  assert.equal(alpha!.grenades, GRENADE.start - 1);
});

test("grenades land on one-way tiles from above and pass through from below", () => {
  const match = makeMatch(testMap([[8, 5, "="]]));
  start(match);
  const player = match.state.players.alpha!;
  place(player, 100);
  send(match, player.id, { grenade: true });
  match.step();
  const grenade = match.state.projectiles[0]!;
  Object.assign(grenade, { x: 136, y: 77, vx: 0, vy: 300 });
  const bounce = event(match.step(), "bounce");
  assert.equal(bounce.at.y, 80);
  assert.ok(grenade.vy < 0);
  Object.assign(grenade, { y: 83, vy: -300 });
  assert.ok(!match.step().some((e) => e.t === "bounce"));
  assert.ok(grenade.y < 80);
});

test("rockets add direct damage, explode against walls and push living bodies away", () => {
  for (const blocked of [false, true]) {
    const match = makeMatch(testMap(blocked ? wall(10) : []));
    start(match);
    const { alpha, bravo } = match.state.players;
    place(alpha!, 100);
    place(bravo!, blocked ? 189 : 160);
    if (blocked) place(alpha!, 120);
    equip(alpha!, "rocket");
    send(match, "alpha", { fire: true });
    const launched = match.step();
    event(launched, "throw");
    assert.equal(match.state.projectiles[0]!.y, floor + PLAYER.shoulderY);
    const impact = [...launched, ...ticks(match, 200)];
    const blast = event(impact, "explosion");
    assert.equal(blast.radius, ROCKET.splashRadius);
    if (blocked) {
      assert.ok(blast.at.x < 160);
      assert.equal(bravo!.hp, PLAYER.maxHp);
      assert.ok(alpha!.hp < PLAYER.maxHp);
      assert.ok(alpha!.x < 120);
    } else {
      assert.equal(event(impact, "death").cause, "rocket");
      assert.ok(GUNS.rocket.damage + ROCKET.splashDamage > PLAYER.maxHp);
    }
  }
});

test("disc reflects, can damage its owner after a bounce, and expires after its lifetime", () => {
  const match = makeMatch(testMap(wall(11)));
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, 125);
  place(bravo!, 250);
  equip(alpha!, "disc");
  send(match, "alpha", { fire: true });
  event(match.step(), "throw");
  const disc = match.state.projectiles[0]!;
  assert.equal(disc.bouncesLeft, DISC.bounces);
  const events = ticks(match, 250);
  event(events, "bounce");
  assert.equal(disc.bouncesLeft, DISC.bounces - 1);
  assert.equal(event(events, "damage").victim, "alpha");
  assert.equal(alpha!.hp, PLAYER.maxHp - GUNS.disc.damage);
  assert.equal(match.state.projectiles.length, 0);

  const open = makeMatch();
  start(open);
  const shooter = open.state.players.alpha!;
  place(shooter, 100);
  equip(shooter, "disc");
  send(open, "alpha", { fire: true, aim: -Math.PI / 2 });
  open.step();
  assert.equal(open.state.projectiles.length, 1);
  ticks(open, DISC.lifeMs - TICK_MS);
  assert.equal(open.state.projectiles.length, 0);
});

test("disc exhausts its allowed bounces in an empty walled lane", () => {
  const match = makeMatch(testMap([...wall(8), ...wall(12)]));
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, 156);
  place(bravo!, 240);
  equip(alpha!, "disc");
  send(match, "alpha", { fire: true });
  const launched = match.step();
  place(alpha!, 100);
  const events = [...launched, ...ticks(match, DISC.lifeMs)];
  assert.equal(events.filter((entry) => entry.t === "bounce").length, DISC.bounces);
  assert.equal(match.state.projectiles.length, 0);
});

test("blade hits every visible enemy inside its arc, knocks them back, and keeps reload running", () => {
  const match = makeMatch(testMap(), "dm", 4);
  start(match);
  const { alpha, bravo, charlie, delta } = match.state.players;
  place(alpha!, 100);
  place(bravo!, 116);
  place(charlie!, 130);
  place(delta!, 80);
  alpha!.slots[0].mag--;
  send(match, "alpha", { melee: true, reload: true });
  const swing = event(match.step(), "melee");
  assert.deepEqual(swing.victims, ["bravo", "charlie"]);
  assert.equal(alpha!.swingMs, MELEE.swingMs);
  assert.equal(alpha!.reloadMs, GUNS.rifle.reloadMs);
  assert.equal(bravo!.hp, PLAYER.maxHp - MELEE.damage);
  assert.ok(bravo!.vx > 0);
  assert.equal(delta!.hp, PLAYER.maxHp);
  assert.ok(!ticks(match, MELEE.cooldownMs).some((e) => e.t === "melee"));
});

test("blade cannot cut through a wall and destroys enemy grenades and discs inside its arc", () => {
  const match = makeMatch(testMap(wall(8)));
  start(match);
  const { alpha, bravo } = match.state.players;
  place(alpha!, 120);
  place(bravo!, 151);
  send(match, "alpha", { melee: true });
  assert.deepEqual(event(match.step(), "melee").victims, []);
  assert.equal(bravo!.hp, PLAYER.maxHp);

  const open = makeMatch();
  start(open);
  const owner = open.state.players.alpha!;
  const defender = open.state.players.bravo!;
  place(owner, 100);
  place(defender, 145);
  equip(owner, "disc");
  send(open, "alpha", { fire: true, grenade: true });
  open.step();
  const [disc, grenade] = open.state.projectiles;
  assert.equal(disc?.kind, "disc");
  assert.equal(grenade?.kind, "grenade");
  Object.assign(disc!, { x: 128, y: floor - 24 });
  Object.assign(grenade!, { x: 119, y: floor - 24 });
  send(open, "alpha", {});
  send(open, "bravo", { melee: true, aim: Math.PI });
  event(open.step(), "melee");
  assert.equal(open.state.projectiles.length, 0);
});

test("hitscan rewinds other players, caps overlarge offsets, and defaults to current positions", () => {
  for (const rewind of [0, 10000]) {
    const match = makeMatch();
    start(match);
    const { alpha, bravo } = match.state.players;
    place(alpha!, 100);
    place(bravo!, 180);
    equip(alpha!, "sniper");
    match.step();
    place(bravo!, 180, floor - 60);
    ticks(match, MATCH.maxRewindMs - TICK_MS);
    send(match, "alpha", { fire: true }, rewind);
    const shot = event(match.step(), "shot");
    assert.equal(shot.hits[0]!.victim, rewind ? "bravo" : undefined);
  }
});
