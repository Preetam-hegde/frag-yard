// On-screen controls for phones: a movement stick, an aim-and-fire stick and thumb buttons.
import type { GunId, PlayerState } from "../../../shared/src/types.ts";
import { GUNS } from "../../../shared/src/weapons.ts";

import type { CharacterArt } from "../render/character.ts";

export interface TouchState {
  left: boolean; right: boolean; up: boolean; down: boolean; fire: boolean;
  /** Set only while the aim stick is pushed. */
  aim?: number;
  grenade: boolean; melee: boolean; reload: boolean; swap: boolean; take: boolean;
}

/** Movement from a stick offset, in fractions of its radius. Up is jump and jetpack, down drops. */
export function moveStick(x: number, y: number) {
  return { left: x < -0.3, right: x > 0.3, up: y < -0.4, down: y > 0.65 };
}

/** A light push aims; pushing out past the ring's middle fires. */
export function aimStick(x: number, y: number): { aim?: number; fire: boolean } {
  const reach = Math.hypot(x, y);
  return reach < 0.18 ? { fire: false } : { aim: Math.atan2(y, x), fire: reach > 0.62 };
}

const actions = ["grenade", "melee", "reload", "swap", "take"] as const;
type Action = typeof actions[number];

interface Stick { x: number; y: number; release(): void }

function stick(zone: HTMLElement): Stick {
  const ring = zone.querySelector<HTMLElement>(".ring")!;
  const knob = zone.querySelector<HTMLElement>(".knob")!;
  let owner: number | undefined;
  let origin = { x: 0, y: 0 };
  const state: Stick = {
    x: 0, y: 0,
    release() {
      owner = undefined;
      state.x = state.y = 0;
      ring.style.translate = knob.style.translate = "";
      zone.classList.remove("held");
    },
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== owner) return;
    const radius = ring.offsetWidth / 2;
    let dx = event.clientX - origin.x, dy = event.clientY - origin.y;
    const length = Math.hypot(dx, dy);
    if (length > radius) { dx *= radius / length; dy *= radius / length; }
    state.x = dx / radius;
    state.y = dy / radius;
    knob.style.translate = `${dx}px ${dy}px`;
  };
  zone.addEventListener("pointerdown", event => {
    if (owner !== undefined) return;
    event.preventDefault();
    owner = event.pointerId;
    try { zone.setPointerCapture(owner); } catch { /* A pointer that already lifted cannot be captured. */ }
    // the ring comes to the thumb, kept far enough inside the zone to stay on screen
    const box = zone.getBoundingClientRect(), rest = ring.getBoundingClientRect(), radius = rest.width / 2;
    origin = {
      x: Math.min(box.right - radius, Math.max(box.left + radius, event.clientX)),
      y: Math.min(box.bottom - radius, Math.max(box.top + radius, event.clientY)),
    };
    ring.style.translate = `${origin.x - rest.left - radius}px ${origin.y - rest.top - radius}px`;
    zone.classList.add("held");
    move(event);
  });
  zone.addEventListener("pointermove", move);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    zone.addEventListener(type, event => { if (event.pointerId === owner) state.release(); });
  }
  return state;
}

export function touchControls(root: HTMLElement, character: () => CharacterArt | undefined) {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const move = stick(find("#stick-move"));
  const aim = stick(find("#stick-aim"));
  const held = new Map<number, Action>();
  const taps = new Set<Action>();
  for (const action of actions) {
    const button = find<HTMLButtonElement>(`[data-action="${action}"]`);
    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      held.set(event.pointerId, action);
      taps.add(action);
      try { button.setPointerCapture(event.pointerId); } catch { /* see above */ }
    });
    // keyboard and switch access arrive as clicks without a pointer
    button.addEventListener("click", event => { if (event.detail === 0) taps.add(action); });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      button.addEventListener(type, event => held.delete(event.pointerId));
    }
  }
  root.addEventListener("contextmenu", event => event.preventDefault());

  const icons = ["#gun-held", "#gun-other", "#gun-offer"].map(id => find<HTMLCanvasElement>(id));
  const drawn = ["", "", ""];
  function icon(index: number, name: string): void {
    const art = character();
    if (drawn[index] === name || !art) return;
    drawn[index] = name;
    const ctx = icons[index]!.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 40, 20);
    art.touchGun(ctx, name);
  }
  const ammo = find("#gun-ammo"), grenades = find("#grenade-count");
  const swap = find<HTMLButtonElement>('[data-action="swap"]');
  const take = find<HTMLButtonElement>('[data-action="take"]');
  let key = "";

  return {
    read(): TouchState {
      const down = (action: Action) => taps.has(action) || [...held.values()].includes(action);
      const state: TouchState = {
        ...moveStick(move.x, move.y), ...aimStick(aim.x, aim.y),
        grenade: down("grenade"), melee: down("melee"), reload: down("reload"), swap: down("swap"), take: down("take"),
      };
      taps.clear();
      return state;
    },
    clear(): void {
      move.release();
      aim.release();
      held.clear();
      taps.clear();
    },
    /** Show the two guns, ammo and grenades on the buttons, and the take button when a gun is offered. */
    update(player: PlayerState, offer?: GunId): void {
      take.hidden = !offer;
      if (offer) {
        icon(2, offer);
        take.setAttribute("aria-label", `Take ${offer}, drop ${(player.slots[player.active] ?? player.slots[0]).id}`);
      }
      const gun = player.slots[player.active] ?? player.slots[0];
      const other = player.slots[1] ? player.slots[player.active ? 0 : 1] : null;
      icon(0, gun.id);
      icon(1, other?.id ?? "");
      const text = player.reloadMs > 0 ? "Reloading" : `${gun.mag} / ${gun.reserve ?? "∞"}`;
      const next = `${gun.id}|${other?.id}|${text}|${player.grenades}`;
      if (next === key) return;
      key = next;
      ammo.textContent = text;
      grenades.textContent = String(player.grenades);
      swap.disabled = !other;
      swap.dataset.low = String(gun.mag <= GUNS[gun.id].magazine / 4);
      swap.setAttribute("aria-label", other ? `Switch from ${gun.id} to ${other.id}` : `Holding ${gun.id}, no second gun`);
    },
  };
}
