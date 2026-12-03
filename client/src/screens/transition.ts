// The pixelfx pixel dissolve, played over the whole window as one screen gives way to the next.
import { RAMPS } from "../../../shared/src/theme.ts";
import * as dissolve from "../fx/pixelfx/src/fx/transitions/pixel-dissolve.js";
import { Live } from "../fx/surface.ts";
import type { PixelModule } from "../fx/surface.ts";

const WIDTH = 320, HEIGHT = 180;
/** The effect covers the window and then uncovers it. The screen has already changed, so start covered. */
const COVERED = 1.05;
const SPEED = 1.5;

export function screenDissolve(): () => void {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.className = "dissolve";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let live: Live | undefined;
  let before = 0;
  let frame = 0;

  const stop = () => { cancelAnimationFrame(frame); live = undefined; canvas.hidden = true; };
  const step = (now: number) => {
    if (!live || !ctx) return stop();
    live.update(Math.min(0.05, Math.max(0, (now - before) / 1000)));
    before = now;
    if (live.done()) return stop();
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    live.draw(ctx, 0, 0);
    frame = requestAnimationFrame(step);
  };

  return () => {
    stop();
    if (!ctx || still.matches || document.hidden) return;
    live = new Live(dissolve as unknown as PixelModule, { palette: [...RAMPS.orange] }, SPEED, COVERED);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    live.draw(ctx, 0, 0);
    canvas.hidden = false;
    before = performance.now();
    frame = requestAnimationFrame(step);
  };
}
