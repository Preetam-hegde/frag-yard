// What is behind the ground: a pixelfx night sky playing live, and a far-off skyline that slides with
// the camera. Aurora over ice peaks, fireflies over a pine wood, shooting stars past a station, shafts
// of light in a great cave, leaves falling past watchtowers at sunset.
import * as aurora from "../fx/pixelfx/src/fx/weather/aurora.js";
import * as fallingLeaves from "../fx/pixelfx/src/fx/weather/falling-leaves.js";
import * as fireflies from "../fx/pixelfx/src/fx/weather/fireflies.js";
import * as godRays from "../fx/pixelfx/src/fx/weather/god-rays.js";
import * as shootingStars from "../fx/pixelfx/src/fx/weather/shooting-stars.js";
import { Live } from "../fx/surface.ts";
import type { PixelModule } from "../fx/surface.ts";
import { VIEW } from "../game/camera.ts";
import { canvas2d } from "./character.ts";

/** The weather is 320 × 180; the view is exactly twice that. */
const SCALE = 2;
/** Seconds between redraws: a sky does not need sixty frames a second. */
const STEP = 1 / 15;
const SPAN = 640, RISE = 190;

type Kind = "peaks" | "pines" | "towers" | "pillars" | "hills";
interface Sky { top: string; bottom: string; weather: unknown; skyline: Kind; far: string; near: string; trim: string; strength?: number }

const SKIES: Record<string, Sky> = {
  "sci-fi-interior": { top: "#0b0b1c", bottom: "#25335a", weather: aurora, skyline: "peaks", far: "#31446f", near: "#1a2444", trim: "#5d74a8" },
  alien: { top: "#080d12", bottom: "#1a3030", weather: fireflies, skyline: "pines", far: "#14282a", near: "#0d1a1c", trim: "#1f3b34" },
  bulkhead: { top: "#0c0a1e", bottom: "#33204a", weather: shootingStars, skyline: "towers", far: "#221a3c", near: "#17122a", trim: "#ffb048" },
  catacombs: { top: "#140e10", bottom: "#4a2f1e", weather: godRays, skyline: "pillars", far: "#2b1c17", near: "#1c120f", trim: "#33221a" },
  outpost: { top: "#2b1426", bottom: "#b4532c", weather: fallingLeaves, skyline: "hills", far: "#6e2f2c", near: "#35181e", trim: "#ffc43d", strength: 0.45 },
};

/** A repeating strip of horizon. `far` strips are lower and paler than near ones. */
function skyline(sky: Sky, near: boolean): HTMLCanvasElement {
  const { canvas, ctx } = canvas2d(SPAN, RISE);
  const colour = near ? sky.near : sky.far;
  const seed = near ? 7 : 3;
  const random = (i: number) => ((Math.imul(i + seed, 2654435761) >>> 0) % 1000) / 1000;
  ctx.fillStyle = colour;
  if (sky.skyline === "peaks") {
    // straight slopes up to a summit, with a thin cap of snow on the tall ones
    const count = near ? 5 : 4, gap = SPAN / count;
    const summits = Array.from({ length: count }, (_, i) => ({ at: (i + 0.25 + random(i) * 0.5) * gap, height: (near ? 66 : 112) + random(i + 9) * 44 }));
    for (let x = 0; x < SPAN; x += 2) {
      let height = near ? 26 : 50, summit = 0;
      for (const peak of summits) {
        const away = Math.abs(((x - peak.at + SPAN * 1.5) % SPAN) - SPAN / 2);
        const slope = peak.height - away * (near ? 0.85 : 1);
        if (slope > height) { height = slope; summit = peak.height; }
      }
      height = Math.round(height + Math.sin(x / SPAN * Math.PI * 58) * 2);
      ctx.fillStyle = colour;
      ctx.fillRect(x, RISE - height, 2, height);
      const snow = Math.round(height - summit + (near ? 14 : 22) + (x % 8 < 4 ? 3 : 0));
      if (summit && snow > 0) { ctx.fillStyle = sky.trim; ctx.fillRect(x, RISE - height, 2, snow); }
    }
  } else if (sky.skyline === "pines") {
    ctx.fillRect(0, RISE - (near ? 26 : 46), SPAN, near ? 26 : 46);
    const gap = near ? 20 : 16;
    for (let i = 0; i < SPAN / gap; i++) {
      const x = i * gap + Math.floor(random(i) * 8), height = (near ? 48 : 62) + Math.floor(random(i + 50) * 46);
      for (let k = 0; k < height; k += 3) {
        const half = 1 + Math.floor((k % 18) / 3 + k / 12);
        ctx.fillStyle = k % 18 === 0 ? sky.trim : colour;
        ctx.fillRect(x - half, RISE - height + k, half * 2, 3);
      }
    }
  } else if (sky.skyline === "pillars") {
    // columns of rock still standing in the dark, and the teeth hanging between them
    ctx.fillRect(0, RISE - (near ? 18 : 30), SPAN, near ? 18 : 30);
    const count = near ? 6 : 9;
    for (let i = 0; i < count; i++) {
      const x = Math.floor((i + random(i) * 0.6) * SPAN / count), height = (near ? 62 : 96) + Math.floor(random(i + 30) * 70);
      const waist = 5 + Math.floor(random(i + 60) * (near ? 9 : 6));
      for (let k = 0; k < height; k += 4) {
        const flare = Math.round(Math.max(0, 16 - k) * 0.8 + Math.max(0, k - height + 20) * 0.5);
        ctx.fillStyle = k % 20 === 0 ? sky.trim : colour;
        ctx.fillRect(x - waist - flare, RISE - height + k, (waist + flare) * 2, 4);
      }
    }
  } else if (sky.skyline === "hills") {
    const swell = (x: number) => Math.round((near ? 36 : 62) + Math.sin(x / SPAN * Math.PI * 4 + seed) * 18 + Math.sin(x / SPAN * Math.PI * 10) * 7);
    ctx.fillStyle = colour;
    for (let x = 0; x < SPAN; x += 2) ctx.fillRect(x, RISE - swell(x), 2, swell(x));
    for (let i = 0; i < (near ? 2 : 3); i++) {
      // a watchtower on stilts, with one lit window
      const x = Math.floor((i + 0.2 + random(i) * 0.6) * SPAN / (near ? 2 : 3)), foot = RISE - swell(x) + 6;
      const top = foot - (near ? 58 : 40);
      ctx.fillStyle = colour;
      for (let k = 0; k < foot - top; k += 2) {
        const spread = 5 + Math.floor(k / 7);
        ctx.fillRect(x - spread, top + k, 2, 2);
        ctx.fillRect(x + spread - 2, top + k, 2, 2);
        if (k % 14 === 12) ctx.fillRect(x - spread, top + k, spread * 2, 2);
      }
      ctx.fillRect(x - 10, top - 14, 20, 14);
      for (let k = 0; k < 8; k += 2) ctx.fillRect(x - 12 + k * 1.5, top - 16 - k, 24 - k * 3, 2);
      ctx.fillStyle = sky.trim;
      ctx.globalAlpha = near ? 0.8 : 0.45;
      ctx.fillRect(x - 3, top - 10, 6, 4);
      ctx.globalAlpha = 1;
    }
  } else {
    for (let i = 0; i < (near ? 9 : 13); i++) {
      const x = Math.floor(i * SPAN / (near ? 9 : 13) + random(i) * 20), width = 14 + Math.floor(random(i + 20) * 26);
      const height = (near ? 34 : 60) + Math.floor(random(i + 40) * (near ? 70 : 96));
      ctx.fillStyle = colour;
      ctx.fillRect(x, RISE - height, width, height);
      ctx.fillRect(x + width / 2 - 1, RISE - height - 14, 2, 14);
      ctx.fillStyle = sky.trim;
      ctx.globalAlpha = near ? 0.75 : 0.4;
      for (let row = RISE - height + 6; row < RISE; row += 9)
        for (let col = x + 3; col < x + width - 3; col += 6) if (random(row * 31 + col) < 0.16) ctx.fillRect(col, row, 2, 2);
      ctx.fillRect(x + width / 2 - 1, RISE - height - 16, 2, 2);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = colour;
    ctx.fillRect(0, RISE - 12, SPAN, 12);
  }
  return canvas;
}

interface Playing { sky: Sky; weather: Live; layers: HTMLCanvasElement[]; tick: number; owed: number }
const playing = new Map<string, Playing>();

/** Draw the sky behind the view whose top left corner is (x, y). The tick drives the weather. */
export function drawSky(ctx: CanvasRenderingContext2D, theme: string, x: number, y: number, mapHeight: number, tick: number): void {
  let now = playing.get(theme);
  if (!now) {
    const sky = SKIES[theme] ?? SKIES["sci-fi-interior"]!;
    now = { sky, weather: new Live(sky.weather as PixelModule, {}, 1, 2), layers: [skyline(sky, false), skyline(sky, true)], tick, owed: 0 };
    playing.set(theme, now);
  }
  now.owed += Math.max(0, Math.min(30, tick - now.tick)) / 60;
  now.tick = tick;
  if (now.owed >= STEP) { now.weather.update(now.owed); now.owed = 0; }

  const fade = ctx.createLinearGradient(0, y, 0, y + VIEW.height);
  fade.addColorStop(0, now.sky.top);
  fade.addColorStop(1, now.sky.bottom);
  ctx.fillStyle = fade;
  ctx.fillRect(x, y, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(SCALE, SCALE);
  // pulled back a little so pilots and loot stay the brightest things on screen
  ctx.globalAlpha = now.sky.strength ?? 0.8;
  now.weather.draw(ctx, now.weather.ox, now.weather.oy);
  if (now.sky.weather === fireflies) {
    // one swarm is thin across a whole arena: add its mirror image as light only
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(VIEW.width / SCALE, 0);
    ctx.scale(-1, 1);
    now.weather.draw(ctx, now.weather.ox, now.weather.oy);
  }
  ctx.restore();
  const depth = Math.min(1, Math.max(0, y / Math.max(1, mapHeight - VIEW.height)));
  now.layers.forEach((layer, i) => {
    const slide = ((Math.round(x * (0.1 + i * 0.14)) % SPAN) + SPAN) % SPAN;
    const top = y + VIEW.height - RISE + Math.round((1 - depth) * (36 + i * 30));
    for (let left = -slide; left < VIEW.width; left += SPAN) ctx.drawImage(layer, x + left, top);
  });
}
