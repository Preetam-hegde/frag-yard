import { PLAYER } from "../../../shared/src/constants.ts";
import { sanitizeCosmetics } from "../../../shared/src/cosmetics.ts";
import type { Cosmetics } from "../../../shared/src/cosmetics.ts";
import type { PlayerState } from "../../../shared/src/types.ts";
import { GUNS, MELEE } from "../../../shared/src/weapons.ts";
import { UI } from "../../../shared/src/theme.ts";

type Pair = [number, number];
type Anim = { start: number; length: number };
type Layer = "pack" | "base" | "suit" | "helmet" | "visor";
interface Rig {
  cell: number;
  pivot: Pair;
  origin: Pair;
  guns: { names: string[]; muzzle: Record<string, Pair> };
  anims: Record<string, Anim>;
  frames: { shoulder: Pair; hat: Pair }[];
  hat: { names: string[]; w: number; h: number; frames: number };
  palettes: Record<Exclude<Layer, "base">, { source: string[]; choices: Record<string, string[]> }>;
}

const layers: Layer[] = ["pack", "base", "suit", "helmet", "visor"];
type Sheet = Layer | "hats" | "arm";
const assets = "/assets/character/";

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${src}`));
    image.src = src;
  });
}

export function canvas2d(width: number, height: number, willReadFrequently = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently })!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

type Pose = Pick<PlayerState, "cosmetics" | "aim" | "vx" | "vy" | "onGround" | "swingMs"> & { gun: string; team?: "red" | "blue" };

export class CharacterArt {
  private readonly rig: Rig;
  private readonly sheets: Record<Sheet, HTMLImageElement>;
  private readonly tinted = new Map<string, HTMLCanvasElement>();
  private readonly actors = new Map<string, ReturnType<typeof canvas2d>>();

  private constructor(rig: Rig, sheets: Record<Sheet, HTMLImageElement>) {
    this.rig = rig;
    this.sheets = sheets;
  }

  static async load(): Promise<CharacterArt> {
    const names = [...layers, "hats", "arm"] as Sheet[];
    const [rig, images] = await Promise.all([
      fetch(assets + "rig.json").then(res => res.json() as Promise<Rig>),
      Promise.all(names.map(async name => [name, await loadImage(assets + name + ".png")] as const)),
    ]);
    return new CharacterArt(rig, Object.fromEntries(images) as Record<Sheet, HTMLImageElement>);
  }

  /**
   * One choice's frames in its colours. Suit, arm, helmet and visor sheets hold a row of frames per choice;
   * `colours` lets a team repaint a suit without changing its cut.
   */
  private recolor(name: Exclude<Layer, "base"> | "arm", choice: string, colours = choice): HTMLCanvasElement {
    const key = `${name}/${choice}/${colours}`;
    const cached = this.tinted.get(key);
    if (cached) return cached;
    const source = this.sheets[name];
    const pal = this.rig.palettes[name === "arm" ? "suit" : name];
    const styled = name !== "pack";
    const height = styled ? this.rig.cell : source.height;
    const top = styled ? Object.keys(pal.choices).indexOf(choice) * this.rig.cell : 0;
    const { canvas, ctx } = canvas2d(source.width, height);
    ctx.drawImage(source, 0, top, source.width, height, 0, 0, source.width, height);
    const swaps = new Map(pal.source.map((color, i) => [parseInt(color, 16), parseInt(pal.choices[colours][i], 16)]));
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < image.data.length; i += 4) {
      const d = image.data;
      if (!d[i + 3]) continue;
      const color = swaps.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      if (color === undefined) continue;
      d[i] = color >> 16;
      d[i + 1] = (color >> 8) & 255;
      d[i + 2] = color & 255;
    }
    ctx.putImageData(image, 0, 0);
    this.tinted.set(key, canvas);
    return canvas;
  }

  draw(ctx: CanvasRenderingContext2D, pose: Pose, x: number, y: number, time: number, preview = false): void {
    const { cell, origin, anims, hat, pivot, guns, frames } = this.rig;
    const cosmetics = sanitizeCosmetics(pose.cosmetics);
    const running = pose.onGround && Math.abs(pose.vx) > 12;
    const anim = pose.onGround ? (running ? anims.run : anims.idle) : anims.jump;
    const frame = anim.start + (pose.onGround ? Math.floor(time / (running ? 80 : 160)) % anim.length
      : Math.round(Math.max(0, Math.min(1, (pose.vy + 260) / 520)) * (anim.length - 1)));
    // Choose facing from the aim before applying the blade swing.
    const facing = Math.cos(pose.aim) >= 0 ? 1 : -1;
    const swing = pose.swingMs > 0;
    const angle = Math.atan2(Math.sin(pose.aim), Math.abs(Math.cos(pose.aim)));
    const gun = swing ? "blade" : pose.gun;
    const column = guns.names.indexOf(gun);

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(facing, 1);
    ctx.translate(-origin[0], -origin[1]);
    for (const name of layers) {
      const sheet = name === "base" ? this.sheets.base
        : this.recolor(name, cosmetics[name], name === "suit" ? pose.team ?? cosmetics.suit : cosmetics[name]);
      ctx.drawImage(sheet, frame * cell, 0, cell, cell, 0, 0, cell, cell);
    }
    const [hx, hy] = frames[frame].hat;
    if (cosmetics.hat !== "none") {
      const flicker = Math.floor(time / 110) % hat.frames;
      ctx.drawImage(this.sheets.hats, hat.names.indexOf(cosmetics.hat) * hat.w, flicker * hat.h, hat.w, hat.h, hx, hy, hat.w, hat.h);
    }
    if (column >= 0) {
      // The engine uses a fixed shoulder. Keep the equipped barrel on this pivot during play.
      const shoulder = preview ? frames[frame].shoulder : [origin[0] + PLAYER.shoulderX, origin[1] + PLAYER.shoulderY];
      ctx.translate(shoulder[0], shoulder[1]);
      ctx.rotate(angle + (swing ? facing * (0.5 - pose.swingMs / MELEE.swingMs) * MELEE.arc : 0));
      const [, muzzleY] = guns.muzzle[gun];
      const rise = preview ? 0 : pivot[1] - muzzleY;
      ctx.drawImage(this.recolor("arm", pose.team ?? cosmetics.suit), column * cell, 0, cell, cell, -pivot[0], rise - pivot[1], cell, cell);
    }
    ctx.restore();
  }

  player(ctx: CanvasRenderingContext2D, player: PlayerState, time: number): void {
    this.draw(ctx, poseFor(player), player.x, player.y, time);
  }

  sprite(player: PlayerState, time: number): HTMLCanvasElement {
    const { cell, origin } = this.rig;
    let actor = this.actors.get(player.id);
    if (!actor) {
      actor = canvas2d(cell, cell, true);
      this.actors.set(player.id, actor);
    }
    actor.ctx.clearRect(0, 0, cell, cell);
    this.draw(actor.ctx, poseFor(player), Math.cos(player.aim) >= 0 ? origin[0] : cell - origin[0], origin[1], time);
    return actor.canvas;
  }

  clearActors(): void { this.actors.clear(); }

  /** The raw weapon and glove, as shown on the touch switch button. */
  touchGun(ctx: CanvasRenderingContext2D, name: string): void {
    const column = this.rig.guns.names.indexOf(name);
    if (column >= 0) ctx.drawImage(this.sheets.arm, column * this.rig.cell + 3, 14, 40, 20, 0, 0, 40, 20);
  }

  /** Just the held gun, for the field guide: the weapon part of the arm art. */
  gun(ctx: CanvasRenderingContext2D, name: string): void {
    const column = this.rig.guns.names.indexOf(name);
    if (column < 0) return;
    ctx.drawImage(this.recolor("arm", "orange"), column * this.rig.cell + 12, 17, 32, 14, 2, 2, 32, 14);
  }
}

function poseFor(player: PlayerState): Pose {
  const team = player.team === 1 ? "red" : player.team === 2 ? "blue" : undefined;
  return { ...player, team, gun: player.slots[player.active]?.id ?? GUNS.rifle.id };
}

/** The pilot standing on a cabinet screen: night sky, a lit floor, nothing else. */
export function drawPreview(ctx: CanvasRenderingContext2D, art: CharacterArt, cosmetics: Cosmetics, aim: number, time: number): void {
  const { width, height } = ctx.canvas;
  const floor = height - 16;
  const sky = ctx.createLinearGradient(0, 0, 0, floor);
  sky.addColorStop(0, UI.panel);
  sky.addColorStop(1, "#4a3b46");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = UI.text;
  for (let i = 0; i < 26; i++) ctx.fillRect((i * 97) % width, (i * 53) % Math.max(1, floor - 60), 1, 1);
  ctx.fillStyle = "#c9772f";
  ctx.fillRect(0, floor, width, 5);
  ctx.fillStyle = UI.ink;
  ctx.fillRect(0, floor + 5, width, height - floor - 5);
  ctx.save();
  ctx.scale(3, 3);
  art.draw(ctx, { cosmetics, aim, vx: 0, vy: 0, onGround: true, gun: "rifle", swingMs: 0 }, width / 6, floor / 3, time, true);
  ctx.restore();
}
