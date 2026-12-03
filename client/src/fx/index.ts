// The effects layer: pixelfx sheets baked by tools/build_fx.mjs for repeated effects, and the
// pixelfx sources run live for effects that carry text or numbers or redraw a body.
import { MATCH, PLAYER } from "../../../shared/src/constants.ts";
import { RAMPS } from "../../../shared/src/theme.ts";
import type { GameEvent, MatchState, PlayerState, Vec2 } from "../../../shared/src/types.ts";
import { GUNS, MELEE } from "../../../shared/src/weapons.ts";
import { Hud } from "./hud.ts";
import * as warpIn from "./pixelfx/src/fx/scifi/warp-in.js";
import * as disintegrate from "./pixelfx/src/fx/spawn/disintegrate.js";
import * as damageNumber from "./pixelfx/src/fx/ui/damage-number.js";
import * as levelUp from "./pixelfx/src/fx/ui/level-up.js";
import { actorFromPixels, blit, Live, loadSheets } from "./surface.ts";
import type { PixelActor, PixelModule, Sheet } from "./surface.ts";
import type { Announcement, FxLayer, FxOptions } from "./types.ts";
import { pixelRing, World } from "./world.ts";

export type { Announcement, FxLayer, FxOptions } from "./types.ts";

export const CAPS = { sprites: 96, lives: 32, numbers: 14, marks: 64 } as const;
const COMBO_MS = 4000;
/** Hits on one enemy within this many seconds add up into one number. */
const MERGE_SECONDS = 0.45;
/** Where the feet are in the actor canvas (assets/character/rig.json); x mirrors when facing left. */
const ACTOR = { originX: 13, originY: 47 };

interface Sprite { name: string; x: number; y: number; age: number; angle?: number }
interface Mark {
  kind: "tracer" | "beam" | "swing" | "ring";
  from: Vec2; to: Vec2; age: number; life: number; color: string; core: string; angle: number;
}
interface LiveFx {
  live: Live; x: number; y: number; number: boolean;
  /** Stick to this player while they are alive. */
  follow?: string;
  /** This effect draws that player's body until it shows it again. */
  body?: string;
}

/** How long a sheet plays when its file is missing (tests, broken install). */
const FALLBACK_SECONDS = 0.5;
const FLAME_HOLD = 0.16;
/** Sheets that would hide the fight at full strength. */
const SOFT: Record<string, number> = { padDust: 0.45 };

export interface FxDebug extends FxLayer {
  counts(): { sprites: number; lives: number; marks: number; flames: number; statuses: number };
  played(): string[];
  readonly hud: Hud;
  readonly world: World;
}

export function createFxEngine(options: FxOptions = {}): FxDebug {
  let sheets = new Map<string, Sheet>();
  let sprites: Sprite[] = [];
  let lives: LiveFx[] = [];
  let marks: Mark[] = [];
  const flames = new Map<string, { x: number; y: number; angle: number; hold: number; age: number; muzzle: number }>();
  const history: string[] = [];
  const hud = new Hud();
  let time = 0;
  let seed = 1;
  let state: MatchState | null = null;
  let localId = "";
  let streak = { count: 0, at: -Infinity };
  const totals = new Map<string, { amount: number; at: number; head: boolean; entry?: LiveFx }>();
  const lastPickups = new Map<number, boolean>();

  const actorOf = (player: PlayerState): PixelActor | null => {
    const canvas = options.actor?.(player);
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const originX = Math.cos(player.aim) >= 0 ? ACTOR.originX : canvas.width - ACTOR.originX;
    return actorFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, originX, ACTOR.originY);
  };
  const world = new World(actorOf);

  const note = (name: string) => {
    history.push(name);
    if (history.length > 200) history.shift();
  };
  function sprite(name: string, x: number, y: number, angle?: number): void {
    note(name);
    sprites.push({ name, x, y, age: 0, angle });
    if (sprites.length > CAPS.sprites) sprites.shift();
  }
  function mark(m: Omit<Mark, "age">): void {
    marks.push({ ...m, age: 0 });
    if (marks.length > CAPS.marks) marks.shift();
  }
  function live(
    name: string, module: object, x: number, y: number, opts: Record<string, unknown>,
    extra: { speed?: number; skip?: number; follow?: string; body?: string; number?: boolean } = {},
  ): void {
    note(name);
    lives.push({
      live: new Live(module as PixelModule, { seed: seed++, ...opts }, extra.speed ?? 1, extra.skip ?? 0),
      x, y, number: !!extra.number, follow: extra.follow, body: extra.body,
    });
    if (extra.number) {
      const numbers = lives.filter((l) => l.number);
      if (numbers.length > CAPS.numbers) lives.splice(lives.indexOf(numbers[0]!), 1);
    }
    if (lives.length > CAPS.lives) lives.shift();
  }
  const playHud: Hud["play"] = (slot, opts, at) => {
    note(`hud:${slot}`);
    hud.play(slot, opts, at);
  };

  function shot(e: Extract<GameEvent, { t: "shot" }>): void {
    const gun = GUNS[e.gun];
    if (gun.muzzleFx === "flame") {
      const old = flames.get(e.by);
      if (!old) note("flamethrower");
      flames.set(e.by, { x: e.from.x, y: e.from.y, angle: e.aim, hold: FLAME_HOLD, age: old?.age ?? 0.2, muzzle: gun.muzzle });
      return;
    }
    if (gun.kind === "hitscan") {
      if (gun.tracer === "beam") {
        const end = e.hits[e.hits.length - 1]?.to;
        if (end) mark({ kind: "beam", from: e.from, to: end, life: gun.tracerSeconds ?? 0.1, color: RAMPS.cyan[4]!, core: RAMPS.cyan[7]!, angle: e.aim });
      } else {
        const ramp = RAMPS[gun.tracer ?? "gold"];
        for (const hit of e.hits) {
          mark({ kind: "tracer", from: e.from, to: hit.to, life: gun.tracerSeconds ?? 0.07, color: ramp[4]!, core: ramp[7]!, angle: e.aim });
        }
      }
      let impacts = 0;
      for (const hit of e.hits) {
        if (hit.hit === "none" || impacts >= 3) continue;
        impacts++;
        sprite(hit.hit === "wall" ? "bulletImpact" : "hitSpark", hit.to.x, hit.to.y, e.aim);
      }
    }
    if (gun.muzzleFx !== "none") sprite(gun.muzzleFx, e.from.x, e.from.y, e.aim);
  }

  function death(e: Extract<GameEvent, { t: "death" }>): void {
    const victim = state?.players[e.victim];
    const actor = victim ? actorOf({ ...victim, aim: e.facing > 0 ? 0 : Math.PI }) : null;
    // the body breaks into pixels where it stood, blown away from the killing hit
    if (actor) live("disintegrate", disintegrate, e.at.x, e.at.y, { palette: [...RAMPS.orange], wind: -e.facing, actor }, { speed: 1.8, skip: 0.2 });
    else sprite("collectViolet", e.at.x, e.at.y);
    if (e.victim === localId) streak = { count: 0, at: -Infinity };
    if (e.by === localId && e.victim !== localId) {
      streak = { count: time * 1000 - streak.at <= COMBO_MS ? streak.count + 1 : 1, at: time * 1000 };
      if (streak.count >= 2) playHud("combo", { count: streak.count, label: "COMBO" });
    }
  }

  function damage(e: Extract<GameEvent, { t: "damage" }>): void {
    const amount = Math.max(1, Math.round(e.amount));
    if (e.by === localId && e.victim !== localId) {
      // one running total per enemy, gold with a "!" once a headshot is in it: automatic fire stays readable
      const last = totals.get(e.victim);
      const run = last && time - last.at <= MERGE_SECONDS ? last : undefined;
      if (run?.entry) lives = lives.filter((l) => l !== run.entry);
      const sum = amount + (run?.amount ?? 0), head = e.headshot || !!run?.head;
      live(head ? "headNumber" : "damageNumber", damageNumber, e.at.x, e.at.y - 8,
        { palette: [...(head ? RAMPS.gold : RAMPS.orange)], text: head ? `-${sum}!` : `-${sum}` }, { speed: 1.3, number: true });
      totals.set(e.victim, { amount: sum, at: time, head, entry: lives[lives.length - 1] });
      return;
    }
    if (e.victim !== localId) return;
    // the HUD already shows health; what the player needs here is where the hit came from
    const me = state?.players[localId];
    const attacker = state?.players[e.by];
    const from = attacker && e.by !== localId ? attacker : e.at;
    note("hud:hurt");
    hud.hurt(me ? Math.atan2(from.y - me.y, from.x - me.x) : -Math.PI / 2);
  }

  function event(e: GameEvent): void {
    switch (e.t) {
      case "shot": return shot(e);
      case "throw":
        if (e.kind === "rocket") sprite("muzzleShotgun", e.from.x, e.from.y, e.aim);
        else if (e.kind === "disc") sprite("collectViolet", e.from.x, e.from.y + 30);
        // grenades leave the hand without a flash; the projectile itself is the effect
        return;
      case "melee": {
        note("swing");
        mark({ kind: "swing", from: e.from, to: e.from, life: MELEE.swingMs / 1000 + 0.08, color: RAMPS.cyan[5]!, core: RAMPS.cyan[7]!, angle: e.aim });
        for (const id of e.victims) {
          const v = state?.players[id];
          if (v) sprite("hitSpark", v.x, v.y - 20, e.aim);
        }
        return;
      }
      case "pad": return sprite("padDust", e.at.x, e.at.y);
      case "teleport":
        sprite("collectViolet", e.from.x, e.from.y);
        return sprite("collectViolet", e.to.x, e.to.y);
      case "shield":
        if (e.broken) return sprite("shieldBreak", e.at.x, e.at.y);
        note("shieldHit");
        return mark({ kind: "ring", from: e.at, to: e.at, life: 0.18, color: RAMPS.cyan[5]!, core: RAMPS.cyan[7]!, angle: 0 });
      case "bounce": return sprite("ricochet", e.at.x, e.at.y);
      case "explosion":
        if (e.kind === "emp") return sprite("empBlast", e.at.x, e.at.y);
        return sprite(e.kind === "rocket" ? "smallExplosion" : "grenadeExplosion", e.at.x, e.at.y);
      case "damage": return damage(e);
      case "death": return death(e);
      case "spawn": {
        const player = state?.players[e.id];
        const actor = player ? actorOf(player) : null;
        // Only your own arrival gets the beam, so it points you out; a beam per respawn buries the fight.
        // It starts at the slam and plays fast, so the body is back within 0.6 s.
        if (actor && e.id === localId) live("warpIn", warpIn, e.at.x, e.at.y, { palette: [...RAMPS.cyan], width: 9, actor }, { speed: 3, skip: 0.34, follow: e.id, body: e.id });
        else sprite("collectViolet", e.at.x, e.at.y);
        return;
      }
      case "pickup": {
        const power = e.kind === "shield" || e.kind === "overdrive" || e.kind === "scanner" || e.kind === "emp";
        return sprite(power ? "collectViolet" : "collect", e.at.x, e.at.y);
      }
      case "phase":
        if (e.phase === "countdown") {
          streak = { count: 0, at: -Infinity };
          playHud("countdown", { from: Math.round(MATCH.countdownMs / 1000), word: "FIGHT" });
        } else if (e.phase === "ended") ended();
        return;
    }
  }

  function ended(): void {
    const winner = state?.winner ?? "";
    const me = state?.players[localId];
    const won = !!me && (winner === localId || (winner === "red" && me.team === 1) || (winner === "blue" && me.team === 2));
    const draw = winner === "draw" || winner === "";
    playHud("banner", { text: draw ? "DRAW" : won ? "VICTORY" : "DEFEAT", palette: [...(draw ? RAMPS.cyan : won ? RAMPS.gold : RAMPS.red)] });
    if (won) playHud("confetti");
  }

  function sync(next: MatchState, local: string): void {
    state = next;
    localId = local;
    world.sync(next, local);
    // a power-up coming back gets a "!" over it
    for (const item of next.pickups) {
      const ready = item.availableInMs <= 0;
      const before = lastPickups.get(item.id);
      lastPickups.set(item.id, ready);
      if (before !== false || !ready) continue;
      if (item.kind === "shield" || item.kind === "overdrive" || item.kind === "scanner" || item.kind === "emp") {
        sprite("collectViolet", item.x, item.y);
      }
    }
  }

  function announce(a: Announcement): void {
    if (a.kind === "achievement") {
      note("hud:achievement");
      hud.achievement(a.title, a.text);
      return;
    }
    const me = state?.players[localId];
    const actor = me ? actorOf(me) : null;
    if (me && actor) live("levelUp", levelUp, me.x, me.y, { palette: [...RAMPS.cyan], text: `LEVEL ${a.level}!`, actor }, { follow: localId });
    else hud.achievement("LEVEL UP", `LEVEL ${a.level}`);
  }

  function update(dtMs: number): void {
    const dt = Math.min(0.1, Math.max(0, dtMs / 1000));
    time += dt;
    for (const s of sprites) s.age += dt;
    sprites = sprites.filter((s) => {
      const sheet = sheets.get(s.name);
      return s.age < (sheet ? sheet.frames / sheet.fps : FALLBACK_SECONDS);
    });
    for (const m of marks) m.age += dt;
    marks = marks.filter((m) => m.age < m.life);
    for (const [id, f] of flames) {
      f.hold -= dt;
      f.age += dt;
      const p = state?.players[id];
      if (p?.alive) {
        f.angle = p.aim;
        f.x = p.x + PLAYER.shoulderX + Math.cos(p.aim) * f.muzzle;
        f.y = p.y + PLAYER.shoulderY + Math.sin(p.aim) * f.muzzle;
      }
      if (f.hold <= 0 || (p && !p.alive)) flames.delete(id);
    }
    for (const l of lives) {
      l.live.update(dt);
      const p = l.follow ? state?.players[l.follow] : undefined;
      if (p?.alive) { l.x = p.x; l.y = p.y; }
    }
    lives = lives.filter((l) => !l.live.done());
    world.update(dt);
    hud.update(dt);
  }

  function viewTest(ctx: CanvasRenderingContext2D): (x: number, y: number, r: number) => boolean {
    const m = ctx.getTransform?.();
    if (!m || !ctx.canvas) return () => true;
    const { width, height } = ctx.canvas;
    return (x, y, r) => {
      const sx = m.a * x + m.c * y + m.e, sy = m.b * x + m.d * y + m.f, k = Math.abs(m.a) || 1;
      return sx > -r * k && sx < width + r * k && sy > -r * k && sy < height + r * k;
    };
  }

  function drawMark(ctx: CanvasRenderingContext2D, m: Mark): void {
    const k = m.age / m.life;
    if (m.kind === "ring") return pixelRing(ctx, m.from.x, m.from.y, 6 + 16 * k, m.color, 1 - k);
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    if (m.kind === "swing") {
      const p = Math.min(1, m.age / (MELEE.swingMs / 1000));
      const side = Math.cos(m.angle) >= 0 ? 1 : -1;
      const start = m.angle - side * (MELEE.arc / 2);
      const head = start + side * MELEE.arc * p;
      for (let a = 0; a <= 1; a += 0.03) {
        const angle = head - side * MELEE.arc * 0.75 * a * p;
        const thick = Math.max(1, Math.round(7 * (1 - a)));
        for (let r = 0; r < thick; r++) {
          ctx.fillStyle = r === 0 && a < 0.5 ? m.core : r < 3 ? m.color : RAMPS.cyan[3]!;
          ctx.fillRect(Math.round(m.from.x + Math.cos(angle) * (MELEE.range - r)), Math.round(m.from.y + Math.sin(angle) * (MELEE.range - r)), 2, 2);
        }
      }
    } else {
      const dx = m.to.x - m.from.x, dy = m.to.y - m.from.y, length = Math.hypot(dx, dy);
      ctx.translate(m.from.x, m.from.y);
      ctx.rotate(Math.atan2(dy, dx));
      if (m.kind === "beam") {
        ctx.fillStyle = m.color;
        ctx.fillRect(0, -2, length, 5);
        ctx.fillStyle = m.core;
        ctx.fillRect(0, -1, length, 2);
      } else {
        // a streak that runs from the muzzle to the hit
        const head = length * Math.min(1, 0.4 + k * 2), tail = Math.max(0, head - 70);
        ctx.fillStyle = m.color;
        ctx.fillRect(tail, 0, head - tail, 1);
        ctx.fillStyle = m.core;
        ctx.fillRect(Math.max(tail, head - 16), 0, Math.min(16, head - tail), 1);
      }
    }
    ctx.restore();
  }

  function draw(ctx: CanvasRenderingContext2D, layer: "back" | "front" | "hud"): void {
    ctx.imageSmoothingEnabled = false;
    if (layer === "hud") return hud.draw(ctx);
    const seen = viewTest(ctx);
    if (layer === "back") return world.drawBack(ctx, sheets, seen);
    world.drawFront(ctx, sheets, seen);
    for (const m of marks) drawMark(ctx, m);
    const flame = sheets.get("flamethrower");
    if (flame) {
      for (const f of flames.values()) {
        // skip the ignition and loop the burning part
        blit(ctx, flame, 8 + (Math.floor(f.age * flame.fps) % (flame.frames - 8)), f.x, f.y, { angle: f.angle });
      }
    }
    for (const s of sprites) {
      const sheet = sheets.get(s.name);
      if (!sheet || !seen(s.x, s.y, 200)) continue;
      const total = sheet.frames / sheet.fps;
      blit(ctx, sheet, Math.floor(s.age * sheet.fps), s.x, s.y, { angle: s.angle, alpha: (SOFT[s.name] ?? 1) * Math.min(1, (total - s.age) / (total * 0.25)) });
    }
    for (const l of lives) if (seen(l.x, l.y, 200)) l.live.draw(ctx, l.x, l.y);
  }

  return {
    async load() {
      sheets = await loadSheets(new URL("../../../assets/fx/", import.meta.url));
    },
    event,
    map: (map) => world.setMap(map),
    sync,
    hidesPlayer: (id) => world.hides(id) || lives.some((l) => l.body === id && !l.live.actorVisible),
    update,
    announce,
    draw,
    clear() {
      sprites = [];
      lives = [];
      marks = [];
      flames.clear();
      lastPickups.clear();
      totals.clear();
      history.length = 0;
      state = null;
      streak = { count: 0, at: -Infinity };
      world.clear();
      hud.clear();
    },
    counts: () => ({ sprites: sprites.length, lives: lives.length, marks: marks.length, flames: flames.size, statuses: world.statusCount }),
    played: () => [...history],
    hud,
    world,
  };
}

export function createFxLayer(options: FxOptions = {}): FxLayer {
  return createFxEngine(options);
}
