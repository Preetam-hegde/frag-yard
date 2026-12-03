import { PLAYER } from "../../../shared/src/constants.ts";
import type { InputFrame, Vec2 } from "../../../shared/src/types.ts";
import type { Camera } from "./camera.ts";
import type { TouchState } from "./touch.ts";

const controls = new Set(["KeyA", "KeyD", "KeyW", "KeyS", "ArrowLeft", "ArrowRight", "ArrowUp",
  "ArrowDown", "Space", "KeyR", "KeyQ", "KeyE", "KeyG", "KeyF", "Tab"]);
const mouseButtonMasks: ReadonlyArray<number | undefined> = [1, 4, 2]; // primary, middle, secondary

export function idleInput(seq = 0, aim = 0): InputFrame {
  return { seq, aim, left: false, right: false, up: false, down: false, fire: false,
    reload: false, grenade: false, melee: false, swap: false, take: false };
}

export class GameInput {
  private keys = new Set<string>();
  private taps = new Set<string>();
  private buttons = new Set<number>();
  private clicks = new Set<number>();
  private pointer?: Vec2;
  private seq = 0;
  private swappedLast = false;
  private wheel = false;
  private aim = 0;

  private readonly touch?: { read(): TouchState; clear(): void };

  constructor(canvas: HTMLCanvasElement, active: () => boolean, scoreboard: (show: boolean) => void,
    touch?: { read(): TouchState; clear(): void }) {
    this.touch = touch;
    window.addEventListener("keydown", event => {
      if (!active() || !controls.has(event.code)) return;
      event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
      this.taps.add(event.code);
      if (event.code === "Tab") scoreboard(true);
    });
    window.addEventListener("keyup", event => {
      this.keys.delete(event.code);
      if (event.code === "Tab") scoreboard(false);
    });
    window.addEventListener("blur", () => { this.clear(); scoreboard(false); });
    const point = (event: MouseEvent) => {
      const box = canvas.getBoundingClientRect();
      this.pointer = { x: (event.clientX - box.left) * canvas.width / box.width,
        y: (event.clientY - box.top) * canvas.height / box.height };
    };
    const mouse = (event: PointerEvent) => {
      // The on-screen sticks and buttons handle touch.
      if (event.pointerType === "touch") return;
      const onArena = event.target === canvas;
      if (onArena && event.type === "pointermove") point(event);

      // Changes while another button is held arrive as pointermove, with the changed button in button.
      const mask = mouseButtonMasks[event.button];
      if (mask === undefined) return;
      if (!(event.buttons & mask)) {
        this.buttons.delete(event.button);
        return;
      }
      if (!onArena || !active()) return;
      if (event.type === "pointerdown") {
        event.preventDefault();
        point(event);
      }
      this.buttons.add(event.button);
      this.clicks.add(event.button);
    };
    for (const type of ["pointerdown", "pointermove", "pointerup"] as const) window.addEventListener(type, mouse);
    window.addEventListener("pointercancel", event => { if (event.pointerType !== "touch") this.clear(); });
    canvas.addEventListener("contextmenu", event => event.preventDefault());
    canvas.addEventListener("wheel", event => {
      if (!active() || !event.deltaY) return;
      event.preventDefault();
      this.wheel = true;
    }, { passive: false });
  }

  clear(): void {
    this.keys.clear();
    this.taps.clear();
    this.buttons.clear();
    this.clicks.clear();
    this.wheel = false;
    this.swappedLast = false;
    this.touch?.clear();
  }

  frame(player: Vec2 | undefined, camera: Camera, active: boolean): InputFrame {
    if (active && player && this.pointer) {
      const { x, y } = camera.pixel;
      const dx = this.pointer.x + x - player.x;
      const dy = this.pointer.y + y - (player.y + PLAYER.shoulderY);
      const facing = dx < 0 ? -1 : 1;
      this.aim = Math.atan2(dy, facing * Math.max(0.001, Math.abs(dx) - PLAYER.shoulderX));
    }
    const touch = active ? this.touch?.read() : undefined;
    if (touch?.aim !== undefined) {
      this.aim = touch.aim;
      this.pointer = undefined;
    } else if (touch && (touch.left && Math.cos(this.aim) > 0 || touch.right && Math.cos(this.aim) < 0)) {
      // with the aim stick at rest, face the way you walk
      this.aim = Math.PI - this.aim;
    }
    const frame = idleInput(++this.seq, this.aim);
    if (active) {
      const held = (...codes: string[]) => codes.some(code => this.keys.has(code) || this.taps.has(code));
      const button = (index: number) => this.buttons.has(index) || this.clicks.has(index);
      Object.assign(frame, {
        left: held("KeyA", "ArrowLeft"), right: held("KeyD", "ArrowRight"),
        up: held("KeyW", "ArrowUp", "Space"), down: held("KeyS", "ArrowDown"),
        fire: button(0), reload: held("KeyR"), melee: held("KeyF") || button(1),
        grenade: held("KeyG") || button(2), swap: held("KeyQ") || (this.wheel && !this.swappedLast), take: held("KeyE"),
      });
      if (touch) {
        for (const key of ["left", "right", "up", "down", "fire", "reload", "melee", "grenade", "swap", "take"] as const) {
          frame[key] ||= touch[key];
        }
      }
      if (frame.swap) this.wheel = false;
      this.swappedLast = frame.swap;
    }
    this.taps.clear();
    this.clicks.clear();
    return frame;
  }
}
