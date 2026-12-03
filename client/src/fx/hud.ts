// Screen-space pixelfx UI effects, drawn in the 640x360 logical view with our palette.
import { RAMPS, UI } from "../../../shared/src/theme.ts";
import * as achievement from "./pixelfx/src/fx/ui/achievement.js";
import * as comboCounter from "./pixelfx/src/fx/ui/combo-counter.js";
import * as confetti from "./pixelfx/src/fx/ui/confetti.js";
import * as countdown from "./pixelfx/src/fx/ui/countdown.js";
import * as questComplete from "./pixelfx/src/fx/ui/quest-complete.js";
import { Live } from "./surface.ts";
import type { PixelModule } from "./surface.ts";

export type HudSlot = "countdown" | "banner" | "confetti" | "achievement" | "combo";

const CONFETTI = [UI.ink, UI.accentDark, UI.accent, UI.gold, UI.good, UI.energy, UI.teamBlue, UI.teamRed, UI.text];

const SPOTS: Record<HudSlot, { module: PixelModule; x: number; y: number; palette: readonly string[]; speed?: number }> = {
  countdown: { module: countdown as PixelModule, x: 320, y: 150, palette: RAMPS.orange },
  banner: { module: questComplete as PixelModule, x: 320, y: 112, palette: RAMPS.gold },
  confetti: { module: confetti as PixelModule, x: 320, y: 250, palette: CONFETTI },
  achievement: { module: achievement as PixelModule, x: 320, y: 96, palette: RAMPS.gold },
  combo: { module: comboCounter as PixelModule, x: 560, y: 132, palette: RAMPS.orange },
};

const HURT_SECONDS = 0.7;

export class Hud {
  private slots = new Map<HudSlot, { live: Live; x: number; y: number }>();
  private hits: { angle: number; age: number }[] = [];
  private queue: { title: string; text: string }[] = [];

  /** Start (or restart) the effect in a slot. */
  play(slot: HudSlot, options: Record<string, unknown> = {}, at?: { x: number; y: number }): void {
    const spot = SPOTS[slot];
    const live = new Live(spot.module, { palette: [...spot.palette], ...options }, spot.speed ?? 1);
    this.slots.set(slot, { live, x: at?.x ?? spot.x, y: at?.y ?? spot.y });
  }

  achievement(title: string, text: string): void {
    if (this.queue.length < 8) this.queue.push({ title: title.toUpperCase().slice(0, 16), text: text.toUpperCase().slice(0, 22) });
  }

  /** Mark the direction a hit came from, as a short red arc around the middle of the view. */
  hurt(angle: number): void {
    this.hits.push({ angle, age: 0 });
    if (this.hits.length > 4) this.hits.shift();
  }

  get hurts(): number { return this.hits.length; }

  has(slot: HudSlot): boolean { return this.slots.has(slot); }
  get queued(): number { return this.queue.length; }

  update(dt: number): void {
    for (const hit of this.hits) hit.age += dt;
    this.hits = this.hits.filter((hit) => hit.age < HURT_SECONDS);
    for (const [slot, entry] of this.slots) {
      entry.live.update(dt);
      if (entry.live.done()) this.slots.delete(slot);
    }
    if (!this.slots.has("achievement") && this.queue.length) this.play("achievement", this.queue.shift());
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const hit of this.hits) {
      ctx.save();
      ctx.globalAlpha = 1 - hit.age / HURT_SECONDS;
      ctx.fillStyle = UI.danger;
      for (let a = -0.3; a <= 0.3; a += 0.025) {
        const x = 320 + Math.cos(hit.angle + a) * 120, y = 180 + Math.sin(hit.angle + a) * 120;
        ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, Math.abs(a) < 0.15 ? 4 : 2, Math.abs(a) < 0.15 ? 4 : 2);
      }
      ctx.restore();
    }
    for (const { live, x, y } of this.slots.values()) live.draw(ctx, x, y);
  }

  clear(): void {
    this.slots.clear();
    this.queue = [];
    this.hits = [];
  }
}
