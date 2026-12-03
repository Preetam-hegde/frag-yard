import { POWER, TICK_MS } from "../constants.ts";
import { directionOf, pointOnRay, rayBody, rayWall, sweepWalls, wallBetween } from "../sim/raycast.ts";
import type { GameEvent, PlayerState, ProjectileState, Vec2 } from "../types.ts";
import { DISC, GRENADE, GUNS, ROCKET, SELF_DAMAGE } from "../weapons.ts";
import type { ProjectileGun } from "../weapons.ts";
import { breakShield, canTarget, centre, damage, knockback, shoulder, weaponDamage } from "./damage.ts";
import type { DamageContext } from "./damage.ts";
import { countDown } from "./player.ts";

const DT = TICK_MS / 1000;
const SURFACE_GAP = 0.001;

interface ProjectileEffect {
  multiplier: number;
  gun?: ProjectileGun;
}

export interface ProjectileContext extends DamageContext {
  projectileEffects: Map<number, ProjectileEffect>;
}

type Explosive = Extract<GameEvent, { t: "explosion" }>["kind"];

export function explode(
  ctx: ProjectileContext, at: Vec2, kind: Explosive, by: string, multiplier: number,
  gun?: ProjectileGun, direct?: PlayerState,
): void {
  const radius = kind === "rocket" ? ROCKET.splashRadius : kind === "emp" ? POWER.emp.radius : GRENADE.radius;
  const splashDamage = kind === "rocket" ? ROCKET.splashDamage : gun?.damage ?? GRENADE.damage;
  ctx.events.push({ t: "explosion", at, radius, kind });
  for (const player of ctx.players) {
    if (!player.alive) continue;
    const body = centre(player);
    const dx = body.x - at.x;
    const dy = body.y - at.y;
    const distance = Math.hypot(dx, dy);
    if (kind === "emp") {
      if (distance <= radius) {
        player.empMs = POWER.emp.disableMs;
        player.jetting = false;
        breakShield(ctx, player);
      }
      continue;
    }
    const scale = distance < radius && !wallBetween(ctx.map, at, body) ? 1 - distance / radius : 0;
    const splash = splashDamage * scale;
    const directDamage = player === direct ? (gun?.damage ?? GUNS.rocket.damage) : 0;
    const amount = (splash + directDamage) * multiplier * (by === player.id ? SELF_DAMAGE : 1);
    if (damage(ctx, player, by, amount, gun?.id ?? kind) && player.alive && distance > 0) {
      knockback(player, { x: dx / distance, y: dy / distance },
        scale * (kind === "rocket" ? ROCKET.knockback : GRENADE.knockback));
    }
  }
}

export function spawnProjectile(
  ctx: ProjectileContext, player: PlayerState, kind: ProjectileState["kind"], from: Vec2, gun?: ProjectileGun,
): void {
  const speed = kind === "rocket" ? ROCKET.speed : kind === "disc" ? DISC.speed : GRENADE.speed;
  const fuseMs = kind === "rocket" ? (gun?.range ?? GUNS.rocket.range) / ROCKET.speed * 1000
    : kind === "disc" ? DISC.lifeMs : GRENADE.fuseMs;
  const direction = directionOf(player.aim);
  const id = ctx.nextProjectileId();
  ctx.state.projectiles.push({
    id, kind, owner: player.id, ...from, vx: speed * direction.x, vy: speed * direction.y,
    fuseMs, bouncesLeft: kind === "disc" ? DISC.bounces : 0,
  });
  ctx.projectileEffects.set(id, { multiplier: weaponDamage(player), gun });
  ctx.events.push({ t: "throw", by: player.id, kind, from, aim: player.aim });
}

export function throwGrenade(ctx: ProjectileContext, player: PlayerState): void {
  if (player.grenadeCooldownMs > 0 || player.grenades === 0) return;
  player.grenades--;
  player.grenadeCooldownMs = GRENADE.cooldownMs;
  player.protectedMs = 0;
  const kind = player.empCharges > 0 ? "emp" : "grenade";
  if (kind === "emp") player.empCharges--;
  spawnProjectile(ctx, player, kind, shoulder(player));
}

export function tickProjectiles(ctx: ProjectileContext): void {
  ctx.state.projectiles = ctx.state.projectiles.filter((projectile) => {
    const effect = ctx.projectileEffects.get(projectile.id);
    if (advance(ctx, projectile, effect)) return true;
    ctx.projectileEffects.delete(projectile.id);
    return false;
  });
}

function advance(ctx: ProjectileContext, projectile: ProjectileState, effect?: ProjectileEffect): boolean {
  const { multiplier = 1, gun } = effect ?? {};
  const { kind, owner } = projectile;
  const thrown = kind === "grenade" || kind === "emp";
  const seconds = Math.min(projectile.fuseMs, TICK_MS) / 1000;
  projectile.fuseMs = countDown(projectile.fuseMs);
  if (thrown) projectile.vy += GRENADE.gravity * seconds;

  let remaining = Math.min(seconds, DT);
  while (remaining > 0) {
    const speed = Math.hypot(projectile.vx, projectile.vy);
    if (speed === 0) break;
    const direction = { x: projectile.vx / speed, y: projectile.vy / speed };
    const limit = speed * remaining;
    const wall = kind === "disc" ? sweepWalls(ctx.map, projectile, direction, limit, DISC.radius)
      : rayWall(ctx.map, projectile, direction, limit, thrown);
    const bodyLimit = wall?.distance ?? limit;
    let distance = bodyLimit;
    let victim: PlayerState | undefined;
    if (!thrown) {
      const canHitOwner = kind === "disc" && projectile.bouncesLeft < DISC.bounces;
      for (const player of ctx.players) {
        if (!canTarget(ctx, owner, player, canHitOwner)) continue;
        const hit = rayBody(projectile, direction, bodyLimit, player, kind === "disc" ? DISC.radius : 0);
        if (hit && (hit.distance < distance || (!wall && !victim && hit.distance === distance))) {
          distance = hit.distance;
          victim = player;
        }
      }
    }
    const at = pointOnRay(projectile, direction, distance);
    projectile.x = at.x;
    projectile.y = at.y;
    if (victim) {
      if (kind === "rocket") explode(ctx, at, kind, owner, multiplier, gun, victim);
      else damage(ctx, victim, owner, (gun?.damage ?? GUNS.disc.damage) * multiplier, gun?.id ?? "disc");
      return false;
    }
    if (!wall) break;

    projectile.x += wall.normal.x * SURFACE_GAP;
    projectile.y += wall.normal.y * SURFACE_GAP;
    if (kind === "rocket") {
      explode(ctx, { x: projectile.x, y: projectile.y }, kind, owner, multiplier, gun);
      return false;
    }
    if (!wall.normal.x && !wall.normal.y) break;
    if (kind === "disc") {
      if (projectile.bouncesLeft === 0) return false;
      projectile.bouncesLeft--;
    }
    const restitution = thrown ? GRENADE.bounce : 1;
    projectile.vx *= (wall.normal.x ? -1 : 1) * restitution;
    projectile.vy *= (wall.normal.y ? -1 : 1) * restitution;
    ctx.events.push({ t: "bounce", at });
    remaining -= distance / speed;
  }
  if (projectile.fuseMs > 0) return true;
  if (thrown) explode(ctx, { x: projectile.x, y: projectile.y }, kind, owner, multiplier, gun);
  return false;
}
