import { BOUNDS, LASER, LIFT, POWER, TELEPORT } from "../../../shared/src/constants.ts";
import { UI } from "../../../shared/src/theme.ts";
import type { PickupKind } from "../../../shared/src/types.ts";
import { BURN, DISC, GRENADE, GRENADE_PICKUP_RESPAWN_MS, GUNS, HEADSHOT, HEALTH_PICKUP, MELEE, ROCKET, WEAPON_PICKUP_RESPAWN_MS } from "../../../shared/src/weapons.ts";
import type { Gun, GunId } from "../../../shared/src/weapons.ts";
import { blit, loadSheets } from "../fx/surface.ts";
import { LOOT_SHEETS } from "../fx/world.ts";
import { canvas2d } from "../render/character.ts";
import type { CharacterArt } from "../render/character.ts";
import type { ItemArt } from "../render/items.ts";
import { byId, setText } from "./dom.ts";

type Scene = "pad" | "lift" | "teleport" | "laser" | "edge";
type Fact = [label: string, value: string];

export interface Entry {
  name: string;
  joke: string;
  facts: Fact[];
  note?: string;
  icon: { gun: GunId | "blade" } | { item: PickupKind } | { scene: Scene };
}

const seconds = (ms: number) => `${ms / 1000} s`;

function gun(stats: Gun): Entry {
  const hit = stats.pellets > 1 ? `${stats.damage} × ${stats.pellets} pellets` : String(stats.damage);
  let note = stats.guide?.note;
  if (!note) {
    if (stats.kind === "projectile") {
      note = stats.projectile === "rocket" ? `Blast ${ROCKET.splashDamage}, throws pilots around`
        : stats.projectile === "disc" ? `Bounces ${DISC.bounces} times` : `Bounces and explodes after ${seconds(GRENADE.fuseMs)}`;
    } else if (stats.burnMs) {
      note = `Burns ${BURN.damagePerSecond} a second for ${seconds(stats.burnMs)}`;
    } else if (stats.pierce) {
      note = "Pierces pilots";
    } else {
      note = `Headshots × ${HEADSHOT.multiplier}`;
    }
  }
  return {
    name: stats.name, joke: stats.guide?.joke ?? "", icon: { gun: stats.id }, note,
    facts: [
      ["Damage", hit], ["Magazine", String(stats.magazine)],
      ["Reserve", stats.reserve === null ? "Unlimited" : String(stats.reserve)], ["Reload", seconds(stats.reloadMs)],
    ],
  };
}

// Every number comes from the same tables the game itself uses.
export const GUIDE = {
  Guns: [
    ...Object.values(GUNS).map(gun),
    { name: "Energy blade", joke: "Always in your pocket. Bonk.", icon: { gun: "blade" },
      facts: [["Damage", String(MELEE.damage)], ["Control", "F or the blade button"]],
      note: "Knocks back enemies and destroys enemy discs and grenades." },
  ],
  Pickups: [
    { name: "Health", joke: "A heart, lightly used.", icon: { item: "health" },
      facts: [["Healing", `+${HEALTH_PICKUP.heal} HP`], ["Respawn", seconds(HEALTH_PICKUP.respawnMs)]] },
    { name: "Grenades", joke: "A small bag of bad ideas.", icon: { item: "grenades" },
      facts: [["Refill", `Up to ${GRENADE.max}`], ["Blast damage", `Up to ${GRENADE.damage}`], ["Respawn", seconds(GRENADE_PICKUP_RESPAWN_MS)]] },
    { name: "Shield", joke: "A bubble with trust issues.", icon: { item: "shield" },
      facts: [["Absorbs", `${POWER.shield.hp} damage`], ["Duration", seconds(POWER.shield.ms)]] },
    { name: "Overdrive", joke: "Angry juice.", icon: { item: "overdrive" },
      facts: [["Damage", `× ${POWER.overdrive.damage}`], ["Duration", seconds(POWER.overdrive.ms)]] },
    { name: "Scanner", joke: "Nosy neighbour mode.", icon: { item: "scanner" },
      facts: [["Duration", seconds(POWER.scanner.ms)]], note: "Arrows point at off-screen enemies." },
    { name: "EMP grenades", joke: "Turns jetpacks into backpacks.", icon: { item: "emp" },
      facts: [["Charges", `Next ${POWER.emp.charges} grenades`], ["Jetpack disabled", seconds(POWER.emp.disableMs)], ["Damage", "None"]],
      note: "The blast destroys shields in range." },
    { name: "A gun on the floor", joke: "Finders keepers.", icon: { item: "shotgun" },
      facts: [["Empty hand", "Picks up automatically"], ["Hands full", "Press E or Take"], ["Respawn", seconds(WEAPON_PICKUP_RESPAWN_MS)]],
      note: "Taking a new gun with both hands full replaces the one you’re holding." },
  ],
  Arena: [
    { name: "Jump pad", joke: "Free flight, no snacks.", icon: { scene: "pad" },
      facts: [["Effect", "Launches you upward"]] },
    { name: "Tractor beam", joke: "An elevator with no buttons.", icon: { scene: "lift" },
      facts: [["Fuel restored", `+${LIFT.fuelRefill} per second`], ["Bypass", "Hold Down"]], note: "Lifts you while refilling your fuel." },
    { name: "Teleporter", joke: "Arrive on the other side, mildly confused.", icon: { scene: "teleport" },
      facts: [["Destination", "The mirror pad"], ["Cooldown", seconds(TELEPORT.cooldownMs)]] },
    { name: "Laser gate", joke: "Wait for the blink.", icon: { scene: "laser" },
      facts: [["Damage while on", `${LASER.damagePerSecond} per second`]], note: "Switches on and off." },
    { name: "Open edges", joke: "There are no walls and nobody is coming.", icon: { scene: "edge" },
      facts: [["Beyond a side or the top", `${seconds(BOUNDS.graceMs)} to return`], ["Below the arena", "Fatal fall"]] },
  ],
} satisfies Record<string, Entry[]>;

type Tab = keyof typeof GUIDE;

function arenaPicture(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const block = (x: number, y: number, width: number, height: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  function platform(x: number, y: number, width: number): void {
    block(x, y, width, 5, UI.edge);
    block(x, y, width, 1, UI.muted);
  }
  function arrow(x: number, y: number, color: string, down = false): void {
    const step = down ? -1 : 1;
    block(x, y, 2, 2, color);
    block(x - 2, y + step * 2, 6, 2, color);
    block(x - 4, y + step * 4, 10, 2, color);
    block(x, down ? y - 10 : y + 4, 2, 8, color);
  }

  switch (scene) {
    case "pad":
      platform(10, 26, 28);
      block(17, 23, 14, 3, UI.accent);
      arrow(23, 7, UI.gold);
      break;
    case "lift":
      block(16, 9, 16, 22, UI.panel);
      block(16, 9, 1, 22, UI.energy);
      block(31, 9, 1, 22, UI.energy);
      block(12, 6, 24, 3, UI.muted);
      arrow(23, 13, UI.energy);
      break;
    case "teleport":
      for (const x of [6, 32]) {
        platform(x, 26, 10);
        block(x + 1, 13, 8, 13, UI.panel);
        block(x + 1, 12, 8, 2, UI.energy);
        block(x + 2, 23, 6, 3, UI.energy);
      }
      block(18, 18, 10, 1, UI.energy);
      block(25, 16, 2, 5, UI.energy);
      block(27, 17, 2, 3, UI.energy);
      break;
    case "laser":
      platform(12, 5, 24);
      platform(12, 27, 24);
      for (const x of [18, 23, 28]) block(x, 10, 2, 17, UI.danger);
      block(23, 11, 1, 15, UI.gold);
      break;
    case "edge":
      platform(5, 15, 23);
      block(5, 20, 19, 4, UI.panel);
      block(5, 24, 13, 4, UI.panel);
      arrow(36, 28, UI.danger, true);
      break;
  }
}

export function guideScreen() {
  const tabs = byId("guide-tabs");
  const list = byId("guide-list");
  const detail = byId("guide-detail");
  const title = byId("guide-entry-title");
  const joke = byId("guide-entry-joke");
  const picture = byId("guide-art");
  const facts = byId("guide-facts");
  const status = byId("guide-selection");
  const previous = byId<HTMLButtonElement>("guide-prev");
  const next = byId<HTMLButtonElement>("guide-next");
  let tab: Tab = "Guns";
  let selected = 0;
  let art: CharacterArt | undefined;
  let items: ItemArt | undefined;
  let sheets: ReturnType<typeof loadSheets> | undefined;
  let entries: HTMLButtonElement[] = [];

  const sections = (Object.keys(GUIDE) as Tab[]).map(id => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = id;
    button.setAttribute("aria-controls", "guide-list");
    button.onclick = () => {
      if (tab === id) return;
      tab = id;
      selected = 0;
      showIndex();
      select(0, true);
    };
    tabs.append(button);
    return { id, button };
  });

  function showIndex(): void {
    for (const { id, button } of sections) button.setAttribute("aria-pressed", String(id === tab));
    entries = GUIDE[tab].map((entry, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = entry.name;
      button.setAttribute("aria-controls", "guide-detail");
      button.onclick = () => select(index, true);
      return button;
    });
    list.replaceChildren(...entries.map(button => {
      const item = document.createElement("li");
      item.append(button);
      return item;
    }));
  }

  function drawIcon(icon: Entry["icon"]): HTMLCanvasElement {
    const { canvas, ctx } = canvas2d(48, 36);
    if ("gun" in icon) {
      canvas.className = "guide-gun";
      ctx.translate(6, 9);
      art?.gun(ctx, icon.gun);
    } else if ("scene" in icon) {
      arenaPicture(ctx, icon.scene);
    } else {
      items?.draw(ctx, icon.item, 24, 18);
      const loot = LOOT_SHEETS[icon.item];
      if (loot) void sheets?.then(all => {
        const sheet = all.get(loot);
        if (!sheet) return;
        const scale = Math.min(1, 44 / sheet.fw, 34 / sheet.fh);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        blit(ctx, sheet, 0, 24 + (sheet.ox - sheet.fw / 2) * scale, 18 + (sheet.oy - sheet.fh / 2) * scale, { scale });
      });
    }
    return canvas;
  }

  function select(index: number, announce = false): void {
    const entry: Entry | undefined = GUIDE[tab][index];
    if (!entry) return;
    selected = index;
    entries.forEach((button, index) => button.setAttribute("aria-pressed", String(index === selected)));
    setText(title, entry.name);
    setText(joke, entry.joke);
    joke.hidden = !entry.joke;
    picture.replaceChildren(drawIcon(entry.icon));
    const rows = entry.note ? [...entry.facts, ["Field note", entry.note] as Fact] : entry.facts;
    facts.replaceChildren(...rows.map(([label, value]) => {
      const pair = document.createElement("div");
      const term = document.createElement("dt");
      const description = document.createElement("dd");
      term.textContent = label;
      description.textContent = value;
      pair.classList.toggle("guide-note", label === "Field note");
      pair.append(term, description);
      return pair;
    }));
    previous.setAttribute("aria-disabled", String(index === 0));
    next.setAttribute("aria-disabled", String(index === GUIDE[tab].length - 1));
    detail.scrollTop = 0;
    if (announce) setText(status, entry.name);
  }

  function browse(by: number): void {
    if (!entries[selected + by]) return;
    select(selected + by, true);
    entries[selected]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  previous.onclick = () => browse(-1);
  next.onclick = () => browse(1);

  return {
    open(characters: CharacterArt | undefined, pickups: ItemArt | undefined) {
      art = characters;
      items = pickups;
      sheets ??= loadSheets(new URL("/assets/fx/", location.href));
      showIndex();
      select(selected);
      entries[selected]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
  };
}
