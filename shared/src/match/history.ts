import { MATCH, TICK_MS } from "../constants.ts";
import type { PlayerState, Vec2 } from "../types.ts";

const frames = Math.ceil(MATCH.maxRewindMs / TICK_MS) + 1;

export class PositionHistory {
  private readonly samples = new Map<string, Array<(Vec2 & { tick: number }) | undefined>>();

  record(tick: number, player: PlayerState): void {
    if (!player.alive) return;
    let ring = this.samples.get(player.id);
    if (!ring) {
      ring = new Array(frames);
      this.samples.set(player.id, ring);
    }
    ring[tick % frames] = { tick, x: player.x, y: player.y };
  }

  position(tick: number, player: PlayerState, rewindMs: number): Vec2 {
    const ticks = Math.round(rewindMs / TICK_MS);
    const ring = this.samples.get(player.id);
    const past = tick - ticks;
    const sample = ticks > 0 && past >= 0 ? ring?.[past % frames] : undefined;
    return sample?.tick === past ? sample : player;
  }

  clear(id?: string): void {
    if (id === undefined) this.samples.clear();
    else this.samples.delete(id);
  }
}
