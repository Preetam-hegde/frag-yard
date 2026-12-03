import assert from "node:assert/strict";
import { test } from "node:test";
import { applyStatePatch } from "../../shared/src/net/wire.ts";
import { makeMatch, profile, testMap } from "../../shared/test/match-fixture.ts";
import { statePatch, wireSnapshot } from "../src/state-patch.ts";

test("compact patches reconstruct state across updates, entity removals and a map change", () => {
  const arena = testMap([[6, 8, "H"]], "arena");
  const match = makeMatch(arena);
  const original = wireSnapshot(match.state);
  const authoritative = match.state;
  const player = authoritative.players[authoritative.hostId]!;
  player.x = 101.2374;
  player.aim = -0.00034;
  player.ready = true;
  player.lastSeq = 123;
  authoritative.pickups[0]!.availableInMs = 490.016;
  authoritative.projectiles.push({
    id: 4, kind: "grenade", bouncesLeft: 2, owner: player.id, x: 12.5, y: 33.2, vx: 4, vy: 10, fuseMs: 15,
  });
  match.removePlayer("bravo");
  match.addPlayer("charlie", profile);
  const updated = wireSnapshot(authoritative);
  assert.equal(player.x, 101.2374);
  assert.equal(updated.players[player.id]!.x, 101.24);
  assert.equal(updated.players[player.id]!.aim, -0.0003);
  const patch = statePatch(original, updated);
  assert.deepEqual(applyStatePatch(JSON.parse(JSON.stringify(original)), JSON.parse(JSON.stringify(patch))),
    JSON.parse(JSON.stringify(updated)));

  const swapped = { ...updated, mapId: "other", pickups: [], projectiles: [] };
  assert.deepEqual(applyStatePatch(applyStatePatch(original, patch), statePatch(updated, swapped)),
    { ...swapped, players: { ...swapped.players } });
});
