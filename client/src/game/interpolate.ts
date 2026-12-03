import type { MatchState, PlayerState } from "../../../shared/src/types.ts";

export const INTERPOLATION_MS = 100;
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

function playerAt(from: PlayerState, to: PlayerState, t: number): PlayerState {
  if (!from.alive || !to.alive || Math.hypot(from.x - to.x, from.y - to.y) > 64) return from;
  const angle = Math.atan2(Math.sin(to.aim - from.aim), Math.cos(to.aim - from.aim));
  return { ...from, x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), aim: from.aim + angle * t };
}

export function interpolateState(from: MatchState, to: MatchState, fraction: number): MatchState {
  if (fraction <= 0) return from;
  if (fraction >= 1) return to;
  const players = Object.fromEntries(Object.values(from.players).map(player => [
    player.id, to.players[player.id] ? playerAt(player, to.players[player.id], fraction) : player,
  ]));
  const later = new Map(to.projectiles.map(projectile => [projectile.id, projectile]));
  const projectiles = from.projectiles.map(projectile => {
    const next = later.get(projectile.id);
    return next ? { ...projectile, x: lerp(projectile.x, next.x, fraction), y: lerp(projectile.y, next.y, fraction) } : projectile;
  });
  return { ...from, players, projectiles };
}

export class SnapshotBuffer {
  private frames: { state: MatchState; at: number }[] = [];

  push(state: MatchState, at: number): void {
    const last = this.frames.at(-1);
    if (last && at < last.at) return;
    if (last?.at === at) this.frames.pop();
    this.frames.push({ state, at });
    if (this.frames.length > 32) this.frames.shift();
  }

  read(now: number): MatchState | undefined {
    const time = now - INTERPOLATION_MS;
    while (this.frames.length > 1 && this.frames[1].at <= time) this.frames.shift();
    const [from, to] = this.frames;
    if (!from || !to) return from?.state;
    return interpolateState(from.state, to.state, (time - from.at) / (to.at - from.at));
  }
}
