import { directionOf, wallBetween } from "../sim/raycast.ts";
import type { PlayerState, Vec2 } from "../types.ts";
import { MELEE } from "../weapons.ts";
import { canTarget, centre, damage, knockback, shoulder, weaponDamage } from "./damage.ts";
import type { ProjectileContext } from "./projectiles.ts";

export function swingBlade(ctx: ProjectileContext, player: PlayerState): void {
  if (player.meleeCooldownMs > 0) return;
  player.meleeCooldownMs = MELEE.cooldownMs;
  player.swingMs = MELEE.swingMs;
  player.protectedMs = 0;
  const from = shoulder(player);
  const aim = directionOf(player.aim);
  const event = { t: "melee" as const, by: player.id, from, aim: player.aim, victims: [] as string[] };
  ctx.events.push(event);

  const inArc = (point: Vec2): boolean => {
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    const distance = Math.hypot(dx, dy);
    return distance <= MELEE.range && dx * aim.x + dy * aim.y >= distance * Math.cos(MELEE.arc / 2)
      && !wallBetween(ctx.map, from, point);
  };
  for (const victim of ctx.players) {
    if (!canTarget(ctx, player.id, victim, false)) continue;
    const body = centre(victim);
    if (!inArc(body) || !damage(ctx, victim, player.id, MELEE.damage * weaponDamage(player), "melee")) continue;
    event.victims.push(victim.id);
    const distance = Math.hypot(body.x - from.x, body.y - from.y);
    if (victim.alive) knockback(victim, distance ? { x: (body.x - from.x) / distance, y: (body.y - from.y) / distance } : aim,
      MELEE.knockback);
  }

  if (MELEE.deflects) {
    ctx.state.projectiles = ctx.state.projectiles.filter((projectile) => {
      const owner = ctx.state.players[projectile.owner];
      if (projectile.kind === "rocket" || projectile.owner === player.id || (owner && !ctx.mode.canDamage(player, owner))
          || !inArc(projectile)) return true;
      ctx.projectileEffects.delete(projectile.id);
      return false;
    });
  }
}
