// Canvases, baked sprite sheets and live pixelfx instances. Everything tolerates a missing DOM or
// a missing asset: the effect is then simply not drawn.
import { clearFrame, composite, createFrame, createFx } from "./pixelfx/src/core/index.js";

export interface Surface { canvas: CanvasImageSource & { width: number; height: number }; ctx: CanvasRenderingContext2D }

export function createSurface(width: number, height: number): Surface | null {
  let canvas: HTMLCanvasElement | OffscreenCanvas;
  if (typeof OffscreenCanvas !== "undefined") canvas = new OffscreenCanvas(width, height);
  else if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
  } else return null;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  return ctx ? { canvas, ctx } : null;
}

export interface SheetInfo {
  fw: number; fh: number; cols: number; frames: number; fps: number; loop: boolean; ox: number; oy: number;
}
export interface Sheet extends SheetInfo { image: CanvasImageSource | null }

export async function loadSheets(base: URL): Promise<Map<string, Sheet>> {
  const sheets = new Map<string, Sheet>();
  try {
    const response = await fetch(new URL("manifest.json", base));
    if (!response.ok) return sheets;
    const manifest = (await response.json()) as Record<string, SheetInfo>;
    await Promise.all(Object.entries(manifest).map(([name, info]) => new Promise<void>((done) => {
      if (typeof Image === "undefined") return done();
      const image = new Image();
      image.onload = () => { sheets.set(name, { ...info, image }); done(); };
      image.onerror = () => done();
      image.src = new URL(`${name}.png`, base).href;
    })));
  } catch {
    // no assets: the game still runs
  }
  return sheets;
}

/** Blit one frame with the sheet's anchor at (x, y). */
export function blit(
  ctx: CanvasRenderingContext2D, sheet: Sheet, frame: number, x: number, y: number,
  o: { angle?: number; flip?: boolean; alpha?: number; scale?: number } = {},
): void {
  if (!sheet.image) return;
  const n = Math.max(0, Math.min(sheet.frames - 1, frame | 0));
  const sx = (n % sheet.cols) * sheet.fw;
  const sy = Math.floor(n / sheet.cols) * sheet.fh;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  let angle = o.angle ?? 0;
  // an angle pointing left mirrors vertically, so lit sides stay on top
  const upsideDown = o.angle !== undefined && Math.cos(angle) < 0;
  if (angle) ctx.rotate(angle);
  if (upsideDown) ctx.scale(1, -1);
  if (o.flip) ctx.scale(-1, 1);
  if (o.scale) ctx.scale(o.scale, o.scale);
  if (o.alpha !== undefined) ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));
  ctx.drawImage(sheet.image, sx, sy, sheet.fw, sheet.fh, -sheet.ox, -sheet.oy, sheet.fw, sheet.fh);
  ctx.restore();
}

export interface PixelActor {
  mask: { w: number; h: number; data: Uint8Array };
  pixels: Uint32Array;
  x: number; y: number; w: number; h: number; k: 2;
  head: [number, number]; chest: [number, number];
}

/** Turn RGBA pixels of a player sprite into the silhouette pixelfx effects read. */
export function actorFromPixels(data: Uint8ClampedArray, width: number, height: number, originX: number, originY: number): PixelActor | null {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]! > 32) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const mask = new Uint8Array(w * h), pixels = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * width + x0 + x) * 4;
      if (data[i + 3]! <= 32) continue;
      mask[y * w + x] = 1;
      pixels[y * w + x] = (0xff000000 | (data[i + 2]! << 16) | (data[i + 1]! << 8) | data[i]!) >>> 0;
    }
  const x = x0 - originX, y = y0 - originY;
  return { mask: { w, h, data: mask }, pixels, x, y, w, h, k: 2, head: [0, y], chest: [0, Math.round(y + h * 0.45)] };
}

export interface PixelModule {
  meta: { size: number[]; origin: number[]; duration: number; loop: boolean };
  actorAlpha?: (t: number) => number;
}

interface Instance { readonly t: number; update(dt: number): void; draw(frame: unknown): void; done(): boolean }

/** One pixelfx effect running live on its own canvas. */
export class Live {
  readonly module: PixelModule;
  readonly width: number;
  readonly height: number;
  readonly ox: number;
  readonly oy: number;
  speed: number;
  private instance: Instance;
  private frame: unknown = null;
  private surface: Surface | null = null;
  private image: ImageData | null = null;
  private dirty = true;

  constructor(module: PixelModule, options: Record<string, unknown> = {}, speed = 1, skip = 0) {
    this.module = module;
    [this.width, this.height] = module.meta.size as [number, number];
    [this.ox, this.oy] = module.meta.origin as [number, number];
    this.speed = speed;
    this.instance = createFx(module, { ...options, x: this.ox, y: this.oy }) as Instance;
    if (skip > 0) this.instance.update(skip);
  }

  get time(): number { return this.instance.t; }
  /** 0 while the effect wants the body hidden because it draws it itself. */
  get actorVisible(): boolean { return this.module.actorAlpha ? this.module.actorAlpha(this.instance.t) >= 1 : true; }
  done(): boolean { return this.instance.done(); }

  update(dt: number): void {
    if (dt <= 0) return;
    this.instance.update(dt * this.speed);
    this.dirty = true;
  }

  /** Draw with the effect's anchor at (x, y). */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    if (!this.surface) {
      this.surface = createSurface(this.width, this.height);
      if (!this.surface) return;
      this.frame = createFrame(this.width, this.height);
      this.image = this.surface.ctx.createImageData(this.width, this.height);
      this.dirty = true;
    }
    if (this.dirty) {
      clearFrame(this.frame);
      this.instance.draw(this.frame);
      composite(this.frame, this.image!.data, null);
      this.surface.ctx.putImageData(this.image!, 0, 0);
      this.dirty = false;
    }
    ctx.drawImage(this.surface.canvas, Math.round(x - this.ox), Math.round(y - this.oy));
  }
}
