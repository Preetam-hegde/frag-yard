import { BOUNDS, MATCH, MOVE, PLAYER, POWER, TICK_MS } from "../constants.ts";
import type { DeathCause, PlayerState, Vec2 } from "../types.ts";
import { BURN } from "../weapons.ts";
import type { CombatContext } from "./context.ts";
import { clearPowers, countDown } from "./player.ts";

export interface Credit {
  attacker: string;
  tick: number;
}

export interface DamageContext extends CombatContext {
  credit: Map<string, Credit>;
}

export function facing(aim: number): 1 | -1 {
  return Math.cos(aim) >= 0 ? 1 : -1;
}

export function shoulder(player: PlayerState): Vec2 {
  return { x: player.x + PLAYER.shoulderX * facing(player.aim), y: player.y + PLAYER.shoulderY };
}

export function centre(player: Vec2): Vec2 {
  return { x: player.x, y: player.y - PLAYER.height / 2 };
}

export function knockback(player: PlayerState, direction: Vec2, force: number): void {
  player.vx = Math.min(MOVE.maxSpeed, Math.max(-MOVE.maxSpeed, player.vx + direction.x * force));
  player.vy = Math.min(MOVE.maxFall, Math.max(-MOVE.maxSpeed, player.vy + direction.y * force));
  if (player.vy < 0) player.onGround = false;
}

export function canTarget(ctx: CombatContext, by: string, player: PlayerState, self: boolean): boolean {
  if (!player.alive) return false;
  if (by === player.id) return self;
  const attacker = ctx.state.players[by];
  return !attacker || ctx.mode.canDamage(attacker, player);
}

export function breakShield(ctx: CombatContext, player: PlayerState): void {
  if (player.shieldHp <= 0) return;
  player.shieldHp = player.shieldMs = 0;
  ctx.events.push({ t: "shield", victim: player.id, at: centre(player), broken: true });
}

export function damage(
  ctx: DamageContext, player: PlayerState, by: string, amount: number, cause: DeathCause, headshot = false,
): boolean {
  if (!(amount > 0) || player.protectedMs > 0 || !canTarget(ctx, by, player, true)) return false;
  if (by && by !== player.id) ctx.credit.set(player.id, { attacker: by, tick: ctx.state.tick });
  if (player.shieldHp > 0) {
    const absorbed = Math.min(player.shieldHp, amount);
    if (absorbed === player.shieldHp) breakShield(ctx, player);
    else {
      player.shieldHp -= absorbed;
      ctx.events.push({ t: "shield", victim: player.id, at: centre(player), broken: false });
    }
    amount -= absorbed;
  }
  if (amount > 0) {
    const hpLost = Math.min(player.hp, amount);
    player.hp = Math.max(0, player.hp - amount);
    if (player.hp < 1e-9) player.hp = 0;
    ctx.events.push({ t: "damage", victim: player.id, by, amount: hpLost, at: centre(player), headshot });
    if (!player.hp) kill(ctx, player, by, cause);
  }
  return true;
}

export function weaponDamage(player: PlayerState): number {
  return player.overdriveMs > 0 ? POWER.overdrive.damage : 1;
}

export function tickPowers(ctx: DamageContext, player: PlayerState): void {
  player.shieldMs = countDown(player.shieldMs);
  if (player.shieldMs === 0) player.shieldHp = 0;
  player.overdriveMs = countDown(player.overdriveMs);
  player.scannerMs = countDown(player.scannerMs);
  if (player.burnMs > 0) {
    const amount = BURN.damagePerSecond * Math.min(TICK_MS, player.burnMs) / 1000;
    player.burnMs = countDown(player.burnMs);
    const igniter = player.burnBy;
    if (!player.burnMs) player.burnBy = "";
    damage(ctx, player, igniter, amount, "burn");
  }
}

export function kill(ctx: DamageContext, player: PlayerState, by: string, cause: DeathCause): void {
  player.alive = false;
  player.jetting = false;
  player.hp = player.protectedMs = player.reloadMs = player.swingMs = 0;
  player.respawnMs = MATCH.respawnMs;
  clearPowers(player);
  ctx.credit.delete(player.id);
  const killer = ctx.state.players[by];
  ctx.mode.onDeath(ctx.state, player, killer);
  ctx.events.push({ t: "death", victim: player.id, by: killer?.id ?? player.id, cause,
    at: { x: player.x, y: player.y }, facing: facing(player.aim) });
}

export function edgeDeath(ctx: DamageContext, player: PlayerState, cause: "fall" | "bounds"): void {
  const last = ctx.credit.get(player.id);
  const credited = last && (ctx.state.tick - last.tick) * TICK_MS <= BOUNDS.creditMs;
  kill(ctx, player, credited ? last.attacker : player.id, cause);
}
