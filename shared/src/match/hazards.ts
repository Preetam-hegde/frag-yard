import { LASER, PLAYER, TICK_RATE, TILE } from "../constants.ts";
import { lasersOn } from "../map.ts";
import { outOfBounds } from "../sim/movement.ts";
import type { PlayerState } from "../types.ts";
import { damage, edgeDeath } from "./damage.ts";
import type { DamageContext } from "./damage.ts";

export function applyHazards(ctx: DamageContext, player: PlayerState): void {
  const cause = outOfBounds(player, ctx.map);
  if (cause) {
    edgeDeath(ctx, player, cause);
    return;
  }
  if (!lasersOn(ctx.state.tick)) return;
  const right = (player.x + PLAYER.width / 2) / TILE;
  const bottom = player.y / TILE;
  for (let row = Math.floor((player.y - PLAYER.height) / TILE); row < bottom; row++) {
    for (let col = Math.floor((player.x - PLAYER.width / 2) / TILE); col < right; col++) {
      if (ctx.map.tile(col, row) === "laser") {
        damage(ctx, player, "", LASER.damagePerSecond / TICK_RATE, "lasergrid");
        return;
      }
    }
  }
}
