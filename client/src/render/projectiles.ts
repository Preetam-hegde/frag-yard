import { UI } from "../../../shared/src/theme.ts";
import type { ProjectileState } from "../../../shared/src/types.ts";
import type { ItemArt } from "./items.ts";

export function drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: ProjectileState[], art?: ItemArt): void {
  for (const projectile of projectiles) {
    const x = Math.round(projectile.x);
    const y = Math.round(projectile.y);
    if (projectile.kind === "rocket") {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(projectile.vy, projectile.vx));
      ctx.fillStyle = UI.accent;
      ctx.fillRect(-7, -1, 5, 2);
      ctx.fillStyle = UI.text;
      ctx.fillRect(-3, -2, 7, 4);
      ctx.restore();
    } else if (projectile.kind === "disc") {
      ctx.fillStyle = UI.energy;
      ctx.fillRect(x - 4, y - 2, 8, 4);
      ctx.fillRect(x - 2, y - 4, 4, 8);
      ctx.fillStyle = UI.ink;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    } else {
      if (projectile.kind === "grenade" && art?.draw(ctx, "grenade", x, y)) continue;
      ctx.fillStyle = projectile.kind === "emp" ? UI.energy : UI.gold;
      ctx.fillRect(x - 3, y - 2, 6, 5);
      ctx.fillRect(x - 1, y - 4, 2, 2);
    }
  }
}
