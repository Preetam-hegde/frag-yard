import { loadImage } from "./character.ts";
import { optionalJson } from "./optional-json.ts";

interface ItemManifest {
  cell: [number, number];
  names: string[];
}

export class ItemArt {
  private readonly sheet: HTMLImageElement;
  private readonly manifest: ItemManifest;

  private constructor(sheet: HTMLImageElement, manifest: ItemManifest) {
    this.sheet = sheet;
    this.manifest = manifest;
  }

  static async load(): Promise<ItemArt | undefined> {
    try {
      const manifest = await optionalJson<ItemManifest>("/assets/items/items.json");
      if (manifest) return new ItemArt(await loadImage("/assets/items/items.png"), manifest);
    } catch { /* Fallback markers remain available. */ }
  }

  /** `rim` picks the version ringed in the item's colour, used for items lying on the map. */
  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, rim = false): boolean {
    const index = this.manifest.names.indexOf(name);
    if (index < 0) return false;
    const [cw, ch] = this.manifest.cell;
    ctx.drawImage(this.sheet, index * cw, rim ? ch : 0, cw, ch, Math.round(x - cw / 2), Math.round(y - ch / 2), cw, ch);
    return true;
  }
}
