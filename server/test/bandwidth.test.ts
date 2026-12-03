import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH, TICK_MS, TICK_RATE } from "../../shared/src/constants.ts";
import { arenaMaps } from "../../shared/test/map-catalog.ts";
import { idleInput } from "../../shared/src/match/validate.ts";
import { Rooms } from "../src/rooms.ts";
import { Pilot, profile } from "./wire-fixture.ts";

for (const map of arenaMaps) {
  const mapId = map.id;
  test(`eight-player wire bandwidth on ${mapId}`, async t => {
    let now = 0;
    const rooms = new Rooms({ [mapId]: map }, () => now);
    t.after(() => rooms.close());
    const pilots = Array.from({ length: MATCH.maxPlayers }, () => new Pilot(rooms));
    const host = pilots[0]!;
    host.send({ type: "create", data: { profile, mode: map.modes.includes("tdm") ? "tdm" : "dm", public: false, mapId } });
    host.drain();
    for (const pilot of pilots.slice(1)) {
      pilot.send({ type: "join", data: { profile, code: host.welcome!.code } });
      pilot.send({ type: "command", data: { kind: "ready", value: true } });
    }
    host.send({ type: "command", data: { kind: "start" } });

    const advance = () => {
      now += TICK_MS;
      rooms.step();
      for (const pilot of pilots) {
        pilot.drain();
        pilot.packets.length = 0;
      }
    };
    for (let tick = 0; tick < Math.ceil(MATCH.countdownMs / TICK_MS); tick++) advance();
    assert.equal(host.state!.phase, "playing");
    host.actualBytes = host.fullBytes = host.sentBytes = 0;
    const seconds = 60;
    let peak = 0;
    let previousBytes = 0;
    for (let tick = 0; tick < seconds * TICK_RATE; tick++) {
      for (const [index, pilot] of pilots.entries()) {
        const cycle = tick + index * 34;
        const right = Math.floor(cycle / 80) % 2 === 0;
        pilot.send({ type: "input", data: {
          ...idleInput(tick, (right ? 0 : Math.PI) + 0.4 * Math.sin(cycle / 38)), right, left: !right,
          up: cycle % 150 < 70, down: cycle % 181 < 15, fire: true,
          grenade: cycle % 108 === 0, melee: cycle % 45 === 0, swap: cycle % 173 === 0, take: cycle % 91 === 0,
        } });
      }
      advance();
      if ((tick + 1) % TICK_RATE === 0) {
        peak = Math.max(peak, host.actualBytes - previousBytes);
        previousBytes = host.actualBytes;
      }
    }
    const full = host.fullBytes / seconds;
    const actual = host.actualBytes / seconds;
    const upstream = host.sentBytes / seconds;
    t.diagnostic(`WebSocket bytes per client/s: full down ${Math.round(full)}, patched down ${Math.round(actual)}, up ${Math.round(upstream)}, patched total ${Math.round(actual + upstream)}, peak 1 s patched down ${peak}`);
    assert.ok(actual + upstream < 60_000, `average ${actual + upstream} B/s exceeds the room budget`);
  });
}
