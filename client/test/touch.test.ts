import assert from "node:assert/strict";
import { test } from "node:test";
import { aimStick, moveStick } from "../src/game/touch.ts";

test("the move stick walks, jets upward and drops only when pushed well down", () => {
  assert.deepEqual(moveStick(0.1, -0.1), { left: false, right: false, up: false, down: false });
  assert.deepEqual(moveStick(-0.8, -0.8), { left: true, right: false, up: true, down: false });
  assert.deepEqual(moveStick(0.9, 0.4), { left: false, right: true, up: false, down: false });
  assert.equal(moveStick(0, 0.9).down, true);
});

test("the aim stick aims on a light push and fires on a hard one", () => {
  assert.deepEqual(aimStick(0.05, 0.05), { fire: false });
  assert.deepEqual(aimStick(0.4, 0), { aim: 0, fire: false });
  assert.deepEqual(aimStick(0, -0.9), { aim: -Math.PI / 2, fire: true });
});
