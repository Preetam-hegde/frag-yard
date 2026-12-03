import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { Camera } from "../src/game/camera.ts";
import { GameInput } from "../src/game/input.ts";

function mouseInput(t: TestContext) {
  const win = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    width: 640,
    height: 360,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }),
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: win });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });

  const input = new GameInput(canvas as unknown as HTMLCanvasElement, () => true, () => {});
  const camera = new Camera();
  return {
    frame: () => input.frame({ x: 100, y: 100 }, camera, true),
    pointer(type: string, button: number, buttons: number, target: EventTarget = canvas, pointerType = "mouse") {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        pointerType, button, buttons, clientX: 200, clientY: 120,
      });
      Object.defineProperty(event, "target", { value: target });
      target.dispatchEvent(event);
      win.dispatchEvent(event);
    },
  };
}

test("a grenade press registers while primary fire stays held", t => {
  const mouse = mouseInput(t);
  mouse.pointer("pointerdown", 0, 1);
  assert.equal(mouse.frame().fire, true);

  // Further button changes on the same pointer arrive as pointermove.
  mouse.pointer("pointermove", 2, 3);
  const chord = mouse.frame();
  assert.equal(chord.fire, true);
  assert.equal(chord.grenade, true);
});

test("releasing primary fire outside the canvas stops it while another button stays held", t => {
  const mouse = mouseInput(t);
  const outside = new EventTarget();
  mouse.pointer("pointerdown", 0, 1);
  mouse.pointer("pointermove", 1, 5);
  assert.equal(mouse.frame().fire, true);

  mouse.pointer("pointermove", 0, 4, outside);
  const released = mouse.frame();
  assert.equal(released.fire, false);
  assert.equal(released.melee, true);

  mouse.pointer("pointerup", 1, 0, outside);
  assert.equal(mouse.frame().melee, false);
});

test("chorded taps survive between frames, while presses outside the arena and touch are ignored", t => {
  const mouse = mouseInput(t);
  mouse.pointer("pointerdown", 0, 1);
  mouse.pointer("pointermove", 2, 3, new EventTarget());
  mouse.pointer("pointermove", -1, 3);
  assert.equal(mouse.frame().grenade, false);
  mouse.pointer("pointermove", 2, 1);

  mouse.pointer("pointermove", 2, 3, undefined, "touch");
  assert.equal(mouse.frame().grenade, false);

  mouse.pointer("pointermove", 1, 5);
  mouse.pointer("pointermove", 1, 1);
  assert.equal(mouse.frame().melee, true);
  assert.equal(mouse.frame().melee, false);
});
