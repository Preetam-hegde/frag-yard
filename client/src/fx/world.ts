// Everything continuous: map features, pickup stands, and what hangs on players and projectiles.
import { LASER, MATCH, TILE } from "../../../shared/src/constants.ts";
import { lasersOn } from "../../../shared/src/map.ts";
import type { GameMap, Tile } from "../../../shared/src/map.ts";
import { RAMPS } from "../../../shared/src/theme.ts";
import type { MatchState, PickupKind, PlayerState } from "../../../shared/src/types.ts";
import { GUNS, isGunId } from "../../../shared/src/weapons.ts";
import { placeCritters } from "./critters.ts";
import type { Critter } from "./critters.ts";
import { beam } from "./custom/beam.js";
import { gate } from "./custom/gate.js";
import * as burning from "./pixelfx/src/fx/status/burning.js";
import * as glitch from "./pixelfx/src/fx/scifi/glitch.js";
import * as scanner from "./pixelfx/src/fx/scifi/scanner.js";
import { blit, Live } from "./surface.ts";
import type { PixelActor, PixelModule, Sheet } from "./surface.ts";

export interface Area { x: number; y: number; w: number; h: number }
const METAL = ["#0e0d14", "#1e1c27", "#312e3e", "#4b4759", "#6f6a82", "#9d98b0"];
/** Pickups drawn as pixelfx loot. The rest are drawn by render/pickups.ts. */
export const LOOT_SHEETS: Partial<Record<PickupKind, string>> = {
  health: "lootHealth", shield: "lootShield", overdrive: "lootOverdrive", scanner: "lootScanner", emp: "lootEmp",
};

/** Bounding boxes, in tiles, of each connected group of one tile type. */
export function tileGroups(map: GameMap, kind: Tile): Area[] {
  const seen = new Set<number>(), out: Area[] = [];
  for (let row = 0; row < map.rows; row++)
    for (let col = 0; col < map.cols; col++) {
      if (map.tile(col, row) !== kind || seen.has(row * map.cols + col)) continue;
      let x0 = col, y0 = row, x1 = col, y1 = row;
      const queue = [[col, row]];
      seen.add(row * map.cols + col);
      while (queue.length) {
        const [c, r] = queue.pop()!;
        x0 = Math.min(x0, c!); y0 = Math.min(y0, r!); x1 = Math.max(x1, c!); y1 = Math.max(y1, r!);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = c! + dc!, nr = r! + dr!;
          if (map.tile(nc, nr) !== kind || seen.has(nr * map.cols + nc)) continue;
          seen.add(nr * map.cols + nc);
          queue.push([nc, nr]);
        }
      }
      out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
  return out;
}

type Status = "glitch" | "burn" | "scan";
const STATUS: Record<Status, { module: PixelModule; palette: readonly string[] }> = {
  glitch: { module: glitch as PixelModule, palette: RAMPS.violet },
  burn: { module: burning as PixelModule, palette: RAMPS.orange },
  scan: { module: scanner as PixelModule, palette: RAMPS.green },
};

export class World {
  state: MatchState | null = null;
  localId = "";
  private time = 0;
  private teleporters: { x: number; y: number }[] = [];
  private critters: Critter[] = [];
  private lifts: { x: number; y: number; live: Live }[] = [];
  private gates: { x: number; y: number; height: number; lives: Partial<Record<"on" | "warn" | "off", Live>> }[] = [];
  private statuses = new Map<string, Live>();
  private actor: (p: PlayerState) => PixelActor | null;

  constructor(actor: (p: PlayerState) => PixelActor | null) {
    this.actor = actor;
  }

  setMap(map: GameMap): void {
    this.critters = placeCritters(map);
    this.teleporters = tileGroups(map, "teleport").map((a) => ({ x: (a.x + a.w / 2) * TILE, y: (a.y + a.h) * TILE }));
    this.lifts = tileGroups(map, "lift").map((a) => ({
      x: (a.x + a.w / 2) * TILE, y: (a.y + a.h) * TILE,
      live: new Live(beam(a.w * TILE, a.h * TILE, [...RAMPS.cyan]) as unknown as PixelModule),
    }));
    this.gates = tileGroups(map, "laser").map((a) => ({ x: (a.x + a.w / 2) * TILE, y: (a.y + a.h) * TILE, height: a.h * TILE, lives: {} }));
  }

  gateState(): "on" | "warn" | "off" {
    const tick = this.state?.tick ?? 0;
    if (lasersOn(tick)) return "on";
    return LASER.periodTicks - (tick % LASER.periodTicks) <= 45 ? "warn" : "off";
  }

  private gateLive(g: World["gates"][number]): Live {
    const state = this.gateState();
    return (g.lives[state] ??= new Live(gate(g.height, state, [...RAMPS.red], METAL) as unknown as PixelModule));
  }

  sync(state: MatchState, localId: string): void {
    this.state = state;
    this.localId = localId;
    const wanted = new Set<string>();
    const local = state.players[localId];
    const scanning = !!local && local.alive && local.scannerMs > 0;
    for (const player of Object.values(state.players)) {
      if (!player.alive) continue;
      const need: Status[] = [];
      if (player.empMs > 0 || !player.connected) need.push("glitch");
      if (player.burnMs > 0) need.push("burn");
      if (scanning && player.id !== localId && (state.mode === "dm" || player.team !== local.team)) need.push("scan");
      for (const kind of need) {
        const key = `${kind}:${player.id}`;
        wanted.add(key);
        if (this.statuses.has(key)) continue;
        const actor = this.actor(player);
        // without the sprite there is nothing to redraw; leave the body to the client
        if (!actor && kind !== "burn") continue;
        this.statuses.set(key, new Live(STATUS[kind].module, { palette: [...STATUS[kind].palette], ...(actor ? { actor } : {}) }));
      }
    }
    for (const key of this.statuses.keys()) if (!wanted.has(key)) this.statuses.delete(key);
  }

  hides(id: string): boolean {
    return this.statuses.has(`glitch:${id}`);
  }

  get statusCount(): number { return this.statuses.size; }
  hasStatus(kind: Status, id: string): boolean { return this.statuses.has(`${kind}:${id}`); }

  update(dt: number): void {
    this.time += dt;
    for (const live of this.statuses.values()) live.update(dt);
    for (const lift of this.lifts) lift.live.update(dt);
    for (const g of this.gates) this.gateLive(g).update(dt);
  }

  drawBack(ctx: CanvasRenderingContext2D, sheets: Map<string, Sheet>, seen: (x: number, y: number, r: number) => boolean): void {
    const loop = (name: string, x: number, y: number, offset = 0, o: { alpha?: number; angle?: number; flip?: boolean; scale?: number } = {}) => {
      const sheet = sheets.get(name);
      if (sheet) blit(ctx, sheet, Math.floor((this.time + offset) * sheet.fps) % sheet.frames, x, y, o);
    };
    for (const c of this.critters) {
      const t = this.time + c.phase;
      const x = c.air ? c.x + Math.sin(t * 0.45) * 34 : c.x;
      const y = c.air ? c.y + Math.sin(t * 0.9) * 10 : c.y;
      // flyers face the way they drift
      if (seen(x, y, 70)) loop(c.sheet, x, y, c.phase, { alpha: 0.85, scale: 0.5, flip: c.air && Math.cos(t * 0.45) < 0 });
    }
    for (const lift of this.lifts) {
      if (!seen(lift.x, lift.y - lift.live.height / 2, lift.live.height)) continue;
      lift.live.draw(ctx, lift.x, lift.y);
      loop("saucer", lift.x, lift.y - (lift.live.height - 24) - 6);
    }
    for (const t of this.teleporters) if (seen(t.x, t.y - 40, 80)) loop("teleporter", t.x, t.y, 0, { alpha: 0.7 });
    const state = this.state;
    if (!state) return;
    for (const item of state.pickups) {
      if (item.availableInMs > 0 || !seen(item.x, item.y - 40, 80)) continue;
      const loot = LOOT_SHEETS[item.kind];
      if (loot) loop(loot, item.x, item.y, item.id * 0.37);
      else if (isGunId(item.kind) && GUNS[item.kind].pickupBeam) loop("lootBeam", item.x, item.y, item.id * 0.37, { alpha: 0.5 });
    }
    for (const p of Object.values(state.players)) {
      if (!p.alive || !p.jetting || !seen(p.x, p.y, 80)) continue;
      const facing = Math.cos(p.aim) >= 0 ? 1 : -1;
      loop("jetFlame", p.x - facing * 7, p.y - 13, p.id.length * 0.13 + p.x * 0.0001, { flip: facing < 0 });
    }
  }

  drawFront(ctx: CanvasRenderingContext2D, sheets: Map<string, Sheet>, seen: (x: number, y: number, r: number) => boolean): void {
    for (const g of this.gates) if (seen(g.x, g.y - g.height / 2, g.height)) this.gateLive(g).draw(ctx, g.x, g.y);
    const state = this.state;
    if (!state) return;
    for (const p of Object.values(state.players)) {
      if (!p.alive || !seen(p.x, p.y, 80)) continue;
      this.statuses.get(`glitch:${p.id}`)?.draw(ctx, p.x, p.y);
      this.statuses.get(`burn:${p.id}`)?.draw(ctx, p.x, p.y);
      this.statuses.get(`scan:${p.id}`)?.draw(ctx, p.x, p.y);
      const dome = sheets.get("bubbleShield");
      if (dome && p.shieldHp > 0 && p.shieldMs > 0) {
        // blink during the last second and a half
        const alpha = p.shieldMs < 1500 && Math.floor(this.time * 8) % 2 === 0 ? 0.25 : 0.7;
        blit(ctx, dome, Math.floor(this.time * dome.fps) % dome.frames, p.x, p.y + 4, { alpha });
      }
      if (p.protectedMs > 0 && p.protectedMs <= MATCH.spawnProtectMs && Math.floor(this.time * 10) % 2 === 0) pixelRing(ctx, p.x, p.y - 18, 22, RAMPS.cyan[6]!, 0.5);
      if (p.overdriveMs > 0) {
        for (let i = 0; i < 5; i++) {
          const k = (this.time * 1.6 + i / 5) % 1;
          ctx.fillStyle = k < 0.5 ? RAMPS.gold[6]! : RAMPS.gold[4]!;
          ctx.fillRect(Math.round(p.x + Math.sin(i * 2.4 + this.time * 3) * 9), Math.round(p.y - k * 38), 1, 3);
        }
      }
    }
    for (const q of state.projectiles) {
      if (!seen(q.x, q.y, 100)) continue;
      if (q.kind === "rocket" || q.kind === "disc") {
        const sheet = sheets.get(q.kind);
        if (sheet) blit(ctx, sheet, Math.floor(this.time * sheet.fps) % sheet.frames, q.x, q.y, { angle: Math.atan2(q.vy, q.vx) });
      } else if (q.kind === "emp") {
        pixelRing(ctx, q.x, q.y, 5 + ((this.time * 12) % 4), RAMPS.cyan[5]!, 0.8);
      } else if (q.fuseMs < 600 && Math.floor(this.time * 14) % 2 === 0) {
        pixelRing(ctx, q.x, q.y, 5, RAMPS.red[5]!, 0.9);
      }
    }
  }

  clear(): void {
    this.state = null;
    this.teleporters = [];
    this.lifts = [];
    this.gates = [];
    this.statuses.clear();
  }
}

/** A circle drawn as whole pixels. */
export function pixelRing(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const n = Math.max(8, Math.round(radius * 3));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ctx.fillRect(Math.round(x + Math.cos(a) * radius), Math.round(y + Math.sin(a) * radius), 1, 1);
  }
  ctx.restore();
}
