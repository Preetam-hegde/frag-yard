import { TICK_MS } from "../../../shared/src/constants.ts";

export function startLoop(step: (now: number) => void, draw: (now: number, dt: number) => void) {
  let last = performance.now();
  let remaining = 0;
  let now = 0;
  let manuallyStepped = false;

  function advance(dt: number) {
    remaining += dt;
    while (remaining + 1e-8 >= TICK_MS) {
      remaining -= TICK_MS;
      now += TICK_MS;
      step(now);
    }
    draw(now + remaining, dt);
  }

  function frame(time: number) {
    if (!manuallyStepped) advance(Math.min(100, Math.max(0, time - last)));
    last = time;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
  return (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0) return;
    manuallyStepped = true;
    advance(ms);
  };
}
