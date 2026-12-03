import { MOVE, PLAYER, POWER, TILE, TICK_RATE } from "../../../shared/src/constants.ts";
import { GRENADE, GUNS, isGunId, MELEE, ROCKET } from "../../../shared/src/weapons.ts";
import type { Gun } from "../../../shared/src/weapons.ts";
import { stepMovement } from "../../../shared/src/sim/movement.ts";
import { directionOf, rayWall, wallBetween } from "../../../shared/src/sim/raycast.ts";
import type { GameMap, PickupSpot } from "../../../shared/src/map.ts";
import type { InputFrame, MoveState, PlayerState, Vec2 } from "../../../shared/src/types.ts";
import { idleInput } from "../game/input.ts";

type Steering = Pick<InputFrame, "left" | "right" | "up" | "down">;
const plans: Steering[] = [-1, 0, 1].flatMap(direction => [0, 1, -1].map(vertical => ({
  left: direction < 0, right: direction > 0, up: vertical > 0, down: vertical < 0,
})));
const coast = plans[3]!;
const replanTicks = 8;
const lookaheadTicks = 42;
const fuelReserve = MOVE.fuelRestart + MOVE.fuelDrain / 2;

function safeRange(gun: Gun): number {
  if (gun.bot?.minRange !== undefined) return gun.bot.minRange;
  if (gun.kind !== "projectile" || gun.projectile === "disc") return 0;
  return (gun.projectile === "rocket" ? ROCKET.splashRadius : GRENADE.radius) + TILE;
}

function bodyCentre(player: PlayerState): Vec2 {
  return { x: player.x, y: player.y - PLAYER.height / 2 };
}

function shoulder(player: PlayerState, facing: number): Vec2 {
  return { x: player.x + PLAYER.shoulderX * facing, y: player.y + PLAYER.shoulderY };
}

function touchesGate(map: GameMap, state: MoveState): boolean {
  const left = Math.floor((state.x - PLAYER.width / 2) / TILE);
  const right = Math.ceil((state.x + PLAYER.width / 2) / TILE) - 1;
  const bottom = Math.ceil(state.y / TILE) - 1;
  for (let row = Math.floor((state.y - PLAYER.height) / TILE); row <= bottom; row++) {
    for (let col = left; col <= right; col++) if (map.tile(col, row) === "laser") return true;
  }
  return false;
}

function landingDepth(map: GameMap, x: number, y: number): number {
  const col = Math.floor(x / TILE);
  for (let row = Math.max(0, Math.ceil(y / TILE)); row < map.rows; row++) {
    const tile = map.tile(col, row);
    if (tile === "solid" || tile === "oneway") return row * TILE - y;
  }
  return Infinity;
}

function landingRisk(map: GameMap, state: MoveState): number {
  if (state.onGround) return 0;
  const depth = landingDepth(map, state.x, state.y);
  if (Number.isFinite(depth)) return Math.min(70, depth / 6);
  const usableFuel = state.empMs > 0 || state.fuelEmpty ? 0 : Math.max(0, state.fuel - MOVE.fuelRestart);
  const reach = Math.min(TILE * 10, TILE * 2 + usableFuel * MOVE.runSpeed / MOVE.fuelDrain);
  for (let offset = TILE; offset <= reach; offset += TILE) {
    if (Number.isFinite(landingDepth(map, state.x - offset, state.y))
        || Number.isFinite(landingDepth(map, state.x + offset, state.y))) {
      return 28 + offset * (state.vy > 0 ? 1.4 : 0.4);
    }
  }
  return 390 + Math.max(0, state.vy) + Math.max(0, state.y - map.height) * 3;
}

function steer(player: PlayerState, map: GameMap, goal: Vec2, previous: Steering): Steering {
  let winner = coast;
  let best = Infinity;
  const trial = idleInput(0, 0);
  for (const plan of plans) {
    const state: MoveState = { ...player };
    Object.assign(trial, plan);
    let risk = 0;
    let approach = Infinity;
    for (let step = 0; step < lookaheadTicks; step++) {
      stepMovement(state, trial, map);
      if (touchesGate(map, state)) risk += 28;
      if (state.x < TILE || state.x > map.width - TILE || state.y < TILE) risk += 10;
      if (state.y > map.height) risk += 8;
      const distance = Math.abs(state.x - goal.x) + Math.abs(state.y - goal.y) * 1.15;
      approach = Math.min(approach, distance);
    }
    const remaining = Math.abs(state.x - goal.x) + Math.abs(state.y - goal.y) * 1.15;
    const fuelCost = Math.max(0, player.fuel - state.fuel) * 0.65;
    const reserveCost = plan.up ? Math.max(0, fuelReserve - state.fuel) * 2.5 : 0;
    const score = approach * 0.55 + remaining * 0.45 + risk + landingRisk(map, state)
      + fuelCost + reserveCost + (plan === previous ? 0 : 2);
    if (score < best) {
      best = score;
      winner = plan;
    }
  }
  return winner;
}

export class Bot {
  private aim = 0;
  private map?: GameMap;
  private lastTick = -Infinity;
  private steering = coast;
  private nextPlan = 0;
  private pickup?: PickupSpot;
  private pickupUntil = 0;
  private readonly visited = new Map<PickupSpot, number>();
  private lastPosition?: Vec2;
  private nextProgressCheck = 0;
  private detour?: Vec2;
  private detourUntil = 0;
  private nextSwap = 0;
  private refuelling = false;

  constructor(index: number) {
    this.index = index;
  }

  private readonly index: number;

  frame(player: PlayerState, everyone: PlayerState[], map: GameMap, tick: number): InputFrame {
    if (map !== this.map || tick !== this.lastTick + 1) {
      this.map = map;
      this.visited.clear();
      this.pickup = this.detour = this.lastPosition = undefined;
      this.steering = coast;
      this.nextPlan = this.nextProgressCheck = this.nextSwap = tick;
      this.refuelling = false;
    }
    this.lastTick = tick;
    const phase = tick + this.index * 31;
    const input = idleInput(tick, this.aim);
    let target: PlayerState | undefined;
    let targetDistance = Infinity;
    let targetScore = Infinity;
    let clear = false;
    for (const enemy of everyone) {
      if (!enemy.connected || !enemy.alive || enemy.id === player.id || (player.team && enemy.team === player.team)) continue;
      const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (distance >= targetScore) continue;
      const visible = !wallBetween(map, shoulder(player, Math.sign(enemy.x - player.x) || 1), bodyCentre(enemy));
      const score = distance + (visible ? 0 : 100);
      if (score >= targetScore) continue;
      target = enemy;
      targetDistance = distance;
      targetScore = score;
      clear = visible;
    }

    const held = player.slots[player.active] ?? player.slots[0];
    const backup = player.slots[1 - player.active];
    const gun = GUNS[held.id];
    const minimum = safeRange(gun);
    const backupGun = backup && GUNS[backup.id];
    const backupMinimum = backupGun && safeRange(backupGun);
    const backupUseful = backup && backupGun && backup.mag > 0 && targetDistance < backupGun.range * 0.9
      && (!backupMinimum || targetDistance > backupMinimum);
    if (backup?.mag && tick >= this.nextSwap && (held.mag === 0 || (target && backupUseful && (
        targetDistance < minimum
        || (player.active === 0 && targetDistance < GUNS[backup.id].range * 0.7)
        || targetDistance > gun.range * 0.9)))) {
      input.swap = true;
      this.nextSwap = tick + TICK_RATE;
    }
    input.reload = !input.swap && !clear && held.mag < gun.magazine / 2 && held.reserve !== 0;

    if (tick >= this.nextPlan) {
      this.nextPlan = tick + replanTicks;
      const pickup = this.pickupGoal(player, map, tick);
      const preferred = phase % 300 < 80 ? 12 : Math.min(96, gun.range * 0.42);
      const facing = target && target.x < player.x ? -1 : 1;
      let goal: Vec2 = pickup ? { x: pickup.x, y: pickup.y + TILE / 2 }
        : target ? { x: target.x - (clear && Math.abs(target.y - player.y) < 64 ? facing * preferred : 0), y: target.y }
        : player;
      if (tick >= this.nextProgressCheck) {
        this.nextProgressCheck = tick + Math.round(TICK_RATE * 1.2);
        if (this.lastPosition && Math.hypot(player.x - goal.x, player.y - goal.y) > 75
            && Math.hypot(player.x - this.lastPosition.x, player.y - this.lastPosition.y) < TILE) {
          const side = Math.floor(phase / TICK_RATE) % 2 ? facing : -facing;
          this.detour = { x: player.x + side * TILE * 7, y: player.y - TILE * 6 };
          this.detourUntil = tick + TICK_RATE * 2;
        }
        this.lastPosition = { x: player.x, y: player.y };
      }
      if (this.detour && tick < this.detourUntil) goal = this.detour;
      if (player.fuel <= MOVE.fuelRestart && player.onGround) this.refuelling = true;
      if (player.fuel >= fuelReserve || !player.onGround) this.refuelling = false;
      if (this.refuelling) goal = player;
      goal = { x: Math.max(TILE * 2, Math.min(map.width - TILE * 2, goal.x)), y: Math.max(TILE * 2, goal.y) };
      this.steering = steer(player, map, goal, this.steering);
    }
    Object.assign(input, this.steering);
    if (!target) return input;

    const from = shoulder(player, target.x < player.x ? -1 : 1);
    const centre = bodyCentre(target);
    const leadSpeed = gun.bot?.leadSpeed ?? (gun.kind === "projectile" && gun.projectile === "rocket" ? ROCKET.speed : 0);
    const lead = leadSpeed > 0 ? Math.min(0.45, targetDistance / leadSpeed) : 0;
    const aim = Math.atan2(centre.y - from.y + target.vy * lead, centre.x - from.x + target.vx * lead);
    this.aim = input.aim = aim + 0.13 * Math.sin(phase / 16) + 0.055 * Math.sin(phase / 7);
    const canAttack = clear && !input.swap;
    const direction = directionOf(input.aim);
    const shotSafe = !minimum || (targetDistance > minimum && !rayWall(map, from, direction, minimum));
    input.fire = canAttack && shotSafe && targetDistance < gun.range * 0.9 && phase % 90 < 54;
    input.melee = clear && Math.hypot(centre.x - from.x, centre.y - from.y) < MELEE.range - 2
      && player.meleeCooldownMs === 0;
    const radius = player.empCharges ? POWER.emp.radius : GRENADE.radius;
    input.grenade = clear && targetDistance > radius + TILE && targetDistance < 215 && phase % 181 === 0
      && !!player.grenades && !rayWall(map, from, direction, radius + TILE / 2);
    return input;
  }

  private pickupGoal(player: PlayerState, map: GameMap, tick: number): PickupSpot | undefined {
    const wants = (spot: PickupSpot) => spot.kind === "health" ? player.hp <= PLAYER.maxHp - 30
      : !player.slots[1] && isGunId(spot.kind) && player.slots[0].id !== spot.kind;
    if (this.pickup && (tick >= this.pickupUntil || !wants(this.pickup)
        || (Math.abs(player.x - this.pickup.x) <= TILE && Math.abs(player.y - this.pickup.y) <= TILE))) {
      this.visited.set(this.pickup, tick + TICK_RATE * 10);
      this.pickup = undefined;
    }
    if (!this.pickup || (this.pickup.kind !== "health" && player.hp <= 50)) {
      const onlyHealth = !!this.pickup;
      let best = onlyHealth ? 230 : 400;
      for (const spot of map.pickups) {
        if (!wants(spot) || (this.visited.get(spot) ?? 0) > tick) continue;
        if (onlyHealth && spot.kind !== "health") continue;
        const cost = Math.abs(spot.x - player.x) + Math.abs(spot.y - player.y) * 1.5
          + (wallBetween(map, bodyCentre(player), { x: spot.x, y: spot.y - TILE }) ? 65 : 0)
          - (spot.kind === "health" ? (PLAYER.maxHp - player.hp) * 1.1 : 0);
        if (cost >= best) continue;
        best = cost;
        this.pickup = spot;
        this.pickupUntil = tick + TICK_RATE * 3;
      }
    }
    return this.pickup;
  }
}
