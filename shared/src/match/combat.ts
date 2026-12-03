import { PLAYER } from "../constants.ts";
import { directionOf, pointOnRay, rayBody, rayWall, sweepWalls } from "../sim/raycast.ts";
import type { GunSlot, InputFrame, PlayerState, ShotHit, Vec2 } from "../types.ts";
import { DISC, GUNS, HEADSHOT } from "../weapons.ts";
import type { Gun } from "../weapons.ts";
import { canTarget, damage, shoulder, tickPowers, weaponDamage } from "./damage.ts";
import type { DamageContext } from "./damage.ts";
import type { PositionHistory } from "./history.ts";
import { swingBlade } from "./melee.ts";
import { countDown, fullSlot } from "./player.ts";
import { explode, spawnProjectile, throwGrenade } from "./projectiles.ts";
import type { ProjectileContext } from "./projectiles.ts";

export function tickCombatTimers(ctx: DamageContext, player: PlayerState): void {
  player.protectedMs = countDown(player.protectedMs);
  player.cooldownMs = countDown(player.cooldownMs);
  player.grenadeCooldownMs = countDown(player.grenadeCooldownMs);
  player.meleeCooldownMs = countDown(player.meleeCooldownMs);
  player.swingMs = countDown(player.swingMs);
  if (player.reloadMs > 0) {
    player.reloadMs = countDown(player.reloadMs);
    const slot = player.slots[player.active];
    if (!player.reloadMs && slot) {
      const missing = GUNS[slot.id].magazine - slot.mag;
      const loaded = slot.reserve === null ? missing : Math.min(missing, slot.reserve);
      slot.mag += loaded;
      if (slot.reserve !== null) slot.reserve -= loaded;
    }
  }
  tickPowers(ctx, player);
}

export const edgeActions = ["swap", "take", "reload", "grenade", "melee"] as const;
export type CombatEdges = Record<typeof edgeActions[number], boolean>;

function reload(player: PlayerState, slot: GunSlot): void {
  if (!player.reloadMs && slot.mag < GUNS[slot.id].magazine && slot.reserve !== 0) {
    player.reloadMs = GUNS[slot.id].reloadMs;
  }
}

/** Drops the dry gun in hand. A player is never left without one: the last falls back to the rifle. */
function discard(player: PlayerState): void {
  if (player.active === 0) player.slots[0] = player.slots[1] ?? fullSlot("rifle");
  player.slots[1] = null;
  player.active = 0;
  player.reloadMs = 0;
}

export function applyWeapons(
  ctx: ProjectileContext, player: PlayerState, input: InputFrame, edges: CombatEdges,
  history: PositionHistory, rewindMs: number,
): void {
  if (edges.swap && player.slots[1]) {
    player.active = player.active === 0 ? 1 : 0;
    player.reloadMs = 0;
  }
  const slot = player.slots[player.active] ?? player.slots[0];
  if (edges.reload) reload(player, slot);
  if (input.fire && player.cooldownMs === 0 && player.reloadMs === 0 && slot.mag > 0) {
    player.protectedMs = 0;
    player.cooldownMs = GUNS[slot.id].fireMs;
    slot.mag--;
    shoot(ctx, player, GUNS[slot.id], history, rewindMs);
    if (!player.alive) return;
  }
  if (!slot.mag) {
    if (slot.reserve === 0) discard(player);
    else reload(player, slot);
  }
  if (edges.grenade) throwGrenade(ctx, player);
  if (edges.melee) swingBlade(ctx, player);
}

function shoot(ctx: ProjectileContext, player: PlayerState, gun: Gun, history: PositionHistory, rewindMs: number): void {
  const from = shoulder(player);
  const aim = directionOf(player.aim);
  const projectile = gun.kind === "projectile" ? gun.projectile : undefined;
  const blocked = projectile === "disc" ? sweepWalls(ctx.map, from, aim, gun.muzzle, DISC.radius)
    : rayWall(ctx.map, from, aim, gun.muzzle);
  const muzzle = pointOnRay(from, aim, blocked?.distance ?? gun.muzzle);
  const hits: ShotHit[] = [];
  ctx.events.push({ t: "shot", by: player.id, gun: gun.id, from: blocked ? from : muzzle, aim: player.aim, hits });
  if (blocked) {
    hits.push({ hit: "wall", to: muzzle });
    if (gun.kind === "projectile" && gun.projectile === "rocket") {
      explode(ctx, pointOnRay(from, aim, Math.max(0, blocked.distance - 0.001)), "rocket", player.id, weaponDamage(player), gun);
    }
  } else if (gun.kind === "projectile") {
    spawnProjectile(ctx, player, gun.projectile, muzzle, gun);
  } else {
    for (let pellet = 0; pellet < gun.pellets; pellet++) {
      const direction = directionOf(player.aim + (ctx.random() - 0.5) * gun.spread);
      hitscan(ctx, player, gun, muzzle, direction, history, rewindMs, hits);
    }
  }
}

function hitscan(
  ctx: ProjectileContext, attacker: PlayerState, gun: Extract<Gun, { kind: "hitscan" }>, from: Vec2, direction: Vec2,
  history: PositionHistory, rewindMs: number, hits: ShotHit[],
): void {
  const wall = rayWall(ctx.map, from, direction, gun.range);
  const limit = wall?.distance ?? gun.range;
  const crossed: Array<{ victim: PlayerState; distance: number; top: number }> = [];
  for (const victim of ctx.players) {
    if (!canTarget(ctx, attacker.id, victim, false)) continue;
    const feet = history.position(ctx.state.tick, victim, rewindMs);
    const hit = rayBody(from, direction, limit, feet);
    if (!hit || (wall && hit.distance >= limit)) continue;
    crossed.push({ victim, distance: hit.distance, top: feet.y - PLAYER.height });
  }
  crossed.sort((a, b) => a.distance - b.distance);
  for (const { victim, distance, top } of crossed) {
    const point = pointOnRay(from, direction, distance);
    hits.push({ hit: "player", to: point, victim: victim.id });
    const headshot = gun.burnMs === undefined && point.y - top <= HEADSHOT.height;
    const amount = gun.damage * weaponDamage(attacker) * (headshot ? HEADSHOT.multiplier : 1);
    if (damage(ctx, victim, attacker.id, amount, gun.id, headshot) && victim.alive && gun.burnMs) {
      victim.burnMs = gun.burnMs;
      victim.burnBy = attacker.id;
    }
    if (!gun.pierce) return;
  }
  hits.push({ hit: wall ? "wall" : "none", to: pointOnRay(from, direction, limit) });
}
