import type { GameMap } from "../../../shared/src/map.ts";
import { PLAYER } from "../../../shared/src/constants.ts";
import type { Vec2 } from "../../../shared/src/types.ts";

export const VIEW = { width: 640, height: 360 };

export class Camera {
  x = 0;
  y = 0;
  private initialized = false;

  get pixel(): Vec2 { return { x: Math.round(this.x), y: Math.round(this.y) }; }

  follow(point: Vec2, aim: number, map: GameMap, dt: number): void {
    const x = Math.max(-80, Math.min(map.width - VIEW.width + 80, point.x + Math.cos(aim) * 66 - VIEW.width / 2));
    const y = Math.max(-84, Math.min(map.height - VIEW.height + 84, point.y - PLAYER.height / 2 + Math.sin(aim) * 40 - VIEW.height / 2));
    const reset = !this.initialized || Math.hypot(x - this.x, y - this.y) > VIEW.width / 2;
    const mix = reset ? 1 : 1 - Math.exp(-dt / 120);
    this.x += (x - this.x) * mix;
    this.y += (y - this.y) * mix;
    this.initialized = true;
  }
}
