// Frozen contract between the client (task B, caller) and effects (task C, implementer).
import type { GameEvent, GameMap, MatchState, PlayerState } from "../../../shared/src/index.ts";

export interface FxOptions {
  /**
   * The player's current sprite on its own canvas (rig cell size, facing applied). Needed by
   * effects that redraw the body: warp in, warp out, glitch.
   */
  actor?: (player: PlayerState) => HTMLCanvasElement | null;
}

/** Things only the client knows about, shown as HUD effects. */
export type Announcement =
  | { kind: "levelUp"; level: number }
  | { kind: "achievement"; title: string; text: string };

export interface FxLayer {
  /** Load images. Resolves even if an asset is missing. */
  load(): Promise<void>;
  /** Pass every game event once. */
  event(event: GameEvent): void;
  /** Call when a map is chosen: teleporters, lifts and laser gates are drawn from it. */
  map(map: GameMap): void;
  /**
   * Call once per rendered frame, before update. Drives everything continuous: jet flames,
   * shields, scanner, EMP glitch, pickups, laser gates.
   */
  sync(state: MatchState, localPlayerId: string): void;
  /** True while an effect is drawing this player's body itself; the client must not draw it. */
  hidesPlayer(id: string): boolean;
  update(dtMs: number): void;
  announce(announcement: Announcement): void;
  /**
   * "back" (behind players) and "front" are drawn in world coordinates: the caller has already
   * applied the camera transform. "hud" is drawn last in the 640x360 logical screen.
   */
  draw(ctx: CanvasRenderingContext2D, layer: "back" | "front" | "hud"): void;
  clear(): void;
}
