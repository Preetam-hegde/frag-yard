import { UI } from "../../../shared/src/theme.ts";
import { GUNS } from "../../../shared/src/weapons.ts";
import type { GunId } from "../../../shared/src/weapons.ts";
import type { PickupKind, PickupState } from "../../../shared/src/types.ts";
import type { ItemArt } from "./items.ts";

type Style = "gun" | "supply" | "loot";

interface PickupLook { name: string; color: string; style: Style }

const supplies: Record<Exclude<PickupKind, GunId>, PickupLook> = {
  health: { name: "MEDKIT", color: "#ff6b72", style: "loot" },
  grenades: { name: "GRENADES", color: "#ffc53d", style: "supply" },
  shield: { name: "SHIELD", color: "#7ff0ff", style: "loot" },
  overdrive: { name: "OVERDRIVE", color: "#ffc53d", style: "loot" },
  scanner: { name: "SCANNER", color: "#a8e85a", style: "loot" },
  emp: { name: "EMP", color: "#ff86e6", style: "loot" },
};

/** The gun colour also sets the ring baked by tools/build_art.py. */
export const PICKUP_LOOKS = { ...supplies } as Record<PickupKind, PickupLook>;
for (const gun of Object.values(GUNS)) {
  if (gun.id !== "rifle") PICKUP_LOOKS[gun.id] = { name: gun.pickupName, color: gun.pickupColor, style: "gun" };
}

/** The name shows once your pilot is this close. */
const NEAR = { x: 72, y: 56 } as const;

/** Guns and grenades sit like the pixelfx loot around them: floating in their own glow, over a shadow. */
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, floor: number, color: string): void {
  const light = ctx.createRadialGradient(x, y, 2, x, y, 22);
  light.addColorStop(0, `${color}70`);
  light.addColorStop(0.5, `${color}28`);
  light.addColorStop(1, `${color}00`);
  ctx.fillStyle = light;
  ctx.fillRect(x - 22, y - 22, 44, 44);
  ctx.fillStyle = UI.panel;
  for (let i = -8; i < 8; i += 2) ctx.fillRect(x + i, floor - 2, 1, 1), ctx.fillRect(x + i + 1, floor - 1, 1, 1);
}

/** A glint that swells and dies on a corner of the item now and then. */
function glint(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  if (phase > 0.28) return;
  const arm = Math.round(Math.sin(phase / 0.28 * Math.PI) * 3);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - arm, y, arm * 2 + 1, 1);
  ctx.fillRect(x, y - arm, 1, arm * 2 + 1);
}

/** Guns, grenades and every item's name. The "loot" items themselves are pixelfx loops (fx/world.ts). */
export function drawPickups(ctx: CanvasRenderingContext2D, pickups: PickupState[], art?: ItemArt,
  time = 0, viewer?: { x: number; y: number; alive: boolean }): void {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const item of pickups) {
    if (item.availableInMs > 0) continue;
    const look = PICKUP_LOOKS[item.kind];
    const x = Math.round(item.x);
    const y = Math.round(item.y);
    const float = y - 16 + Math.round(Math.sin(time / 330 + item.id * 1.7) * 2);
    if (look.style !== "loot") {
      glow(ctx, x, float, y, look.color);
      if (!art?.draw(ctx, item.kind, x, float, true)) {
        ctx.fillStyle = look.color;
        ctx.fillRect(x - 6, float - 5, 12, 10);
      }
      glint(ctx, x + (item.id % 2 ? 11 : -11), float - 6, (time / 1400 + item.id * 0.37) % 1);
    }
    if (viewer?.alive && Math.abs(viewer.x - item.x) < NEAR.x && Math.abs(viewer.y - item.y) < NEAR.y) {
      ctx.font = '800 11px "Barlow Condensed", system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.strokeStyle = UI.panel;
      ctx.strokeText(look.name, x, y - 38);
      ctx.fillStyle = look.color;
      ctx.fillText(look.name, x, y - 38);
    }
  }
}
