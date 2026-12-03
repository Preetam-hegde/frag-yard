import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH, TICK_MS } from "../../shared/src/constants.ts";
import { idleInput } from "../../shared/src/match/validate.ts";
import { testMap } from "../../shared/test/match-fixture.ts";
import { Rooms } from "../src/rooms.ts";
import { Pilot, profile } from "./wire-fixture.ts";

function fixture() {
  let now = 0;
  const rooms = new Rooms({ arena: testMap([], "arena") }, () => now);
  const pilots: Pilot[] = [];
  return {
    rooms,
    pilot(address?: string) {
      const pilot = new Pilot(rooms, address);
      pilots.push(pilot);
      return pilot;
    },
    step(ticks = 2) {
      for (let i = 0; i < ticks; i++) {
        now += TICK_MS;
        rooms.step();
        for (const pilot of pilots) pilot.drain();
      }
    },
  };
}

function create(pilot: Pilot, visible = true) {
  pilot.send({ type: "create", data: { profile, mode: "dm", mapId: "arena", public: visible } });
  pilot.drain();
}

test("room create, list, join, ready, start and movement reach both pilots", () => {
  const f = fixture();
  const host = f.pilot();
  create(host);
  const code = host.welcome!.code;
  assert.match(code, /^[A-HJ-NP-Z]{4}$/);
  const hidden = f.pilot();
  create(hidden, false);
  const list = f.pilot();
  list.send({ type: "list", data: null });
  list.drain();
  assert.deepEqual(list.packets, [{ type: "rooms", data: [
    { code, mode: "dm", mapId: "arena", phase: "lobby", players: 1, maxPlayers: MATCH.maxPlayers },
  ] }]);
  const guest = f.pilot();
  guest.send({ type: "join", data: { profile: { ...profile, name: "<Guest>" }, code: code.toLowerCase() } });
  guest.drain();
  const id = guest.welcome!.playerId;
  const hostId = host.welcome!.playerId;
  guest.send({ type: "command", data: { kind: "start" } });
  host.send({ type: "command", data: { kind: "start" } });
  f.step();
  assert.ok(guest.packets.some(p => p.type === "error" && p.data.code === "not_host"));
  assert.ok(host.packets.some(p => p.type === "error" && p.data.code === "not_ready"));
  guest.send({ type: "command", data: { kind: "ready", value: true } });
  host.send({ type: "command", data: { kind: "start" } });
  f.step();
  assert.equal(host.state!.phase, "countdown");
  f.step(Math.ceil(MATCH.countdownMs / TICK_MS));
  assert.equal(guest.state!.phase, "playing");
  const before = guest.state!.players[id]!.y;
  guest.send({ type: "input", data: { ...idleInput(1), up: true } });
  f.step(12);
  assert.ok(host.state!.players[id]!.y < before);
  assert.equal(host.state!.players[id]!.lastSeq, 1);
  assert.equal(guest.state!.players[hostId]!.name, "Pilot");
  assert.deepEqual(guest.state, host.state);
  guest.send({ type: "chat", data: { text: " <b>hello</b> " } });
  host.drain();
  assert.deepEqual(host.packets.at(-1), { type: "chat", data: { from: id, name: "<Guest>", text: "<b>hello</b>" } });
  f.rooms.close();
});

test("the ninth seat is refused, reconnect restores the same seat, and host migrates on leave", () => {
  const f = fixture();
  const host = f.pilot();
  create(host, false);
  const { code, token, playerId } = host.welcome!;
  const guests = Array.from({ length: MATCH.maxPlayers }, () => {
    const pilot = f.pilot();
    pilot.send({ type: "join", data: { profile, code } });
    pilot.drain();
    return pilot;
  });
  assert.equal(guests.at(-1)!.welcome, undefined);
  assert.ok(guests.at(-1)!.packets.some(p => p.type === "error" && p.data.code === "room_full"));
  const duplicate = f.pilot();
  duplicate.send({ type: "reconnect", data: { code, token } });
  duplicate.drain();
  assert.ok(duplicate.packets.some(p => p.type === "error" && p.data.code === "already_connected"));
  host.peer.abort();
  f.step();
  assert.equal(guests[0]!.state!.players[playerId]!.connected, false);
  duplicate.send({ type: "reconnect", data: { code, token: "x".repeat(32) } });
  duplicate.drain();
  assert.equal(duplicate.welcome, undefined);
  const restored = f.pilot();
  restored.send({ type: "reconnect", data: { code, token } });
  restored.drain();
  assert.equal(restored.welcome!.playerId, playerId);
  assert.equal(restored.state!.hostId, playerId);
  restored.send({ type: "leave", data: null });
  f.step();
  assert.equal(guests[0]!.state!.hostId, guests[0]!.welcome!.playerId);
  for (const guest of guests.slice(0, -1)) guest.send({ type: "leave", data: null });
  duplicate.send({ type: "join", data: { code, profile } });
  duplicate.drain();
  assert.ok(duplicate.packets.some(p => p.type === "error" && p.data.code === "unknown_room"));
  f.rooms.close();
});

test("unanswered pings disconnect stale sockets and reserved rooms expire", () => {
  const f = fixture();
  const host = f.pilot();
  create(host);
  host.answerPing = false;
  const { code, token } = host.welcome!;
  f.step(Math.ceil((8000 + MATCH.reconnectMs) / TICK_MS) + 4);
  assert.ok(host.stream.destroyed);
  const guest = f.pilot();
  guest.send({ type: "reconnect", data: { code, token } });
  guest.drain();
  assert.ok(guest.packets.some(p => p.type === "error" && p.data.code === "reservation_expired"));
});

test("invalid values are rejected and input, commands, chat and creation are limited", () => {
  const f = fixture();
  const host = f.pilot();
  create(host);
  host.text(JSON.stringify({ type: "input", data: { ...idleInput(100), aim: "0" } }));
  host.text(JSON.stringify({ type: "input", data: { ...idleInput(100), rewindMs: 250 } }));
  for (let seq = 0; seq < 400; seq++) host.send({ type: "input", data: idleInput(seq) });
  f.step();
  assert.equal(host.state!.players[host.welcome!.playerId]!.lastSeq, 1);
  assert.equal(host.packets.filter(p => p.type === "error" && p.data.code === "bad_request").length, 2);
  assert.ok(host.packets.some(p => p.type === "error" && p.data.code === "rate_limited"));

  const guest = f.pilot();
  guest.send({ type: "join", data: { code: host.welcome!.code, profile } });
  guest.drain();
  for (let n = 0; n < 8; n++) guest.send({ type: "command", data: { kind: "ready", value: true } });
  guest.send({ type: "command", data: { kind: "ready", value: false } });
  for (let n = 0; n < 4; n++) guest.send({ type: "chat", data: { text: "hi" } });
  f.step();
  assert.ok(guest.state!.players[guest.welcome!.playerId]!.ready);
  assert.ok(guest.packets.some(p => p.type === "error" && p.data.code === "rate_limited"));
  assert.equal(guest.packets.filter(p => p.type === "chat").length, 3);

  create(f.pilot());
  create(f.pilot());
  const blocked = f.pilot();
  create(blocked);
  assert.ok(blocked.packets.some(p => p.type === "error" && p.data.code === "rate_limited"));
  f.rooms.close();
});

test("room capacity is bounded across source addresses", () => {
  const f = fixture();
  for (let i = 0; i < 64; i++) {
    const pilot = f.pilot(`address-${i}`);
    create(pilot);
    assert.ok(pilot.welcome);
  }
  const blocked = f.pilot("extra");
  create(blocked);
  assert.ok(blocked.packets.some(p => p.type === "error" && p.data.code === "rooms_full"));
  f.rooms.close();
});

test("a stalled phone that delivers five seconds of input at once keeps its seat", () => {
  const f = fixture();
  const host = f.pilot();
  create(host);
  for (let seq = 0; seq < 300; seq++) host.send({ type: "input", data: idleInput(seq) });
  f.step();
  host.drain();
  assert.ok(!host.stream.destroyed);
  assert.ok(!host.packets.some(p => p.type === "error"));
  f.rooms.close();
});
