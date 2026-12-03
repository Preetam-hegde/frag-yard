import { stepMovement } from "../../../shared/src/sim/movement.ts";
import type { GameMap } from "../../../shared/src/map.ts";
import type { InputFrame, PlayerState, Vec2 } from "../../../shared/src/types.ts";

const SNAP_DISTANCE = 24;
const CORRECTION_MS = 85;
const MAX_PENDING = 240;

export function replayInputs(player: PlayerState, inputs: readonly InputFrame[], map: GameMap): PlayerState {
  const replayed = { ...player };
  if (replayed.alive) for (const input of inputs) {
    if (input.seq <= player.lastSeq) continue;
    stepMovement(replayed, input, map);
    replayed.aim = input.aim;
  }
  return replayed;
}

export class Prediction {
  private pending: InputFrame[] = [];
  private offset: Vec2 = { x: 0, y: 0 };
  player: PlayerState | undefined;

  input(input: InputFrame, map: GameMap): void {
    if (!this.player?.alive) return;
    this.pending.push(input);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    stepMovement(this.player, input, map);
    this.player.aim = input.aim;
  }

  reconcile(player: PlayerState, map: GameMap): void {
    const previous = this.player;
    this.pending = previous?.alive && player.alive
      ? this.pending.filter(input => input.seq > player.lastSeq)
      : [];
    this.player = replayInputs(player, this.pending, map);
    const dx = previous ? previous.x + this.offset.x - this.player.x : 0;
    const dy = previous ? previous.y + this.offset.y - this.player.y : 0;
    const smooth = previous?.alive && player.alive && Math.hypot(dx, dy) < SNAP_DISTANCE;
    this.offset = smooth ? { x: dx, y: dy } : { x: 0, y: 0 };
  }

  render(elapsedMs: number): PlayerState | undefined {
    const decay = Math.exp(-elapsedMs / CORRECTION_MS);
    this.offset.x *= decay;
    this.offset.y *= decay;
    if (this.player) return { ...this.player, x: this.player.x + this.offset.x, y: this.player.y + this.offset.y };
  }
}
