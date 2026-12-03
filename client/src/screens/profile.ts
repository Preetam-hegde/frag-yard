import { NAME } from "../../../shared/src/constants.ts";
import { COSMETIC_CHOICES } from "../../../shared/src/cosmetics.ts";
import type { CosmeticSlot, Cosmetics } from "../../../shared/src/cosmetics.ts";
import { canvas2d, drawPreview } from "../render/character.ts";
import type { CharacterArt } from "../render/character.ts";
import { cleanName, levelFor, saveProfile } from "../store/profile.ts";
import type { StoredProfile } from "../store/profile.ts";
import { ACHIEVEMENTS, itemName, lockFor, owns, wearable } from "../store/unlocks.ts";
import type { Achievement } from "../store/unlocks.ts";
import { byId, setText } from "./dom.ts";

type Tab = CosmeticSlot | "awards";
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

export function profileScreen(profile: StoredProfile, back: () => void) {
  const name = byId<HTMLInputElement>("pilot-name");
  const form = byId<HTMLFormElement>("profile-form");
  // The final limit is counted in code points, including non-BMP characters.
  name.maxLength = NAME.max * 2;
  const { canvas, ctx } = canvas2d(240, 180);
  byId("preview-frame").append(canvas);
  let aim = -0.1;
  canvas.addEventListener("pointermove", event => {
    const box = canvas.getBoundingClientRect();
    aim = Math.atan2((event.clientY - box.top) / box.height - 0.48, (event.clientX - box.left) / box.width - 0.5);
  });

  let look: Cosmetics = { ...profile.cosmetics };
  let tab: Tab = "suit";
  // item tiles are painted once the character art has loaded, and again after any change
  let stale = true;
  let tiles: { ctx: CanvasRenderingContext2D; look: Cosmetics }[] = [];
  const tabs = byId("cosmetic-tabs");
  const grid = byId("cosmetic-grid");
  const awards = byId("achievements");
  const note = byId("item-note");

  const tabButtons = ([...Object.keys(COSMETIC_CHOICES), "awards"] as Tab[]).map(id => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = capital(id);
    button.onclick = () => { tab = id; render(); };
    tabs.append(button);
    return { id, button };
  });

  function render(): void {
    for (const { id, button } of tabButtons) button.setAttribute("aria-pressed", String(id === tab));
    awards.hidden = tab !== "awards";
    grid.hidden = tab === "awards";
    setText(note, "");
    tiles = [];
    stale = true;
    if (tab === "awards") {
      grid.replaceChildren();
      awards.replaceChildren(...Object.entries(ACHIEVEMENTS).map(([id, item]) => {
        const row = document.createElement("li");
        const locked = !profile.achievements.includes(id as Achievement);
        row.dataset.locked = String(locked);
        const title = document.createElement("strong");
        title.textContent = item.title;
        const detail = document.createElement("span");
        detail.textContent = locked ? item.text : "Unlocked";
        row.append(title, detail);
        return row;
      }));
      return;
    }
    const slot = tab;
    grid.replaceChildren(...COSMETIC_CHOICES[slot].map(choice => {
      const open = owns(profile.achievements, slot, choice);
      const award = lockFor(slot, choice);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "item";
      button.dataset.locked = String(!open);
      button.setAttribute("aria-pressed", String(look[slot] === choice));
      const art = canvas2d(72, 100);
      const label = document.createElement("span");
      label.textContent = itemName(slot, choice);
      button.append(art.canvas, label);
      if (!open) {
        const lock = document.createElement("small");
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", "#i-lock");
        icon.setAttribute("aria-hidden", "true");
        icon.append(use);
        lock.append(icon, ACHIEVEMENTS[award!].title);
        button.append(lock);
      }
      tiles.push({ ctx: art.ctx, look: { ...look, [slot]: choice } as Cosmetics });
      button.onclick = () => {
        if (!open) {
          setText(note, `${itemName(slot, choice)} ${slot} is locked. ${ACHIEVEMENTS[award!].text}`);
          return;
        }
        look = { ...look, [slot]: choice } as Cosmetics;
        render();
        (grid.querySelector('[aria-pressed="true"]') as HTMLButtonElement | null)?.focus();
      };
      return button;
    }));
  }

  byId("profile-back").onclick = back;
  byId("random-look").onclick = () => {
    look = wearable(Object.fromEntries(Object.entries(COSMETIC_CHOICES).map(([slot, choices]) => {
      const mine = choices.filter(choice => owns(profile.achievements, slot as CosmeticSlot, choice));
      return [slot, mine[Math.floor(Math.random() * mine.length)]];
    })), profile.achievements);
    render();
  };
  form.onsubmit = event => {
    event.preventDefault();
    profile.name = cleanName(name.value);
    profile.cosmetics = wearable(look, profile.achievements);
    saveProfile(profile);
    back();
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  return {
    open() {
      name.value = profile.name;
      look = { ...profile.cosmetics };
      setText(byId("progress"), `Level ${levelFor(profile.xp)} / ${profile.xp} XP / ${profile.achievements.length} of ${Object.keys(ACHIEVEMENTS).length} awards`);
      render();
    },
    draw(art: CharacterArt, time: number) {
      drawPreview(ctx, art, look, aim, still.matches ? 0 : time);
      if (!stale) return;
      stale = false;
      for (const tile of tiles) {
        tile.ctx.clearRect(0, 0, 72, 100);
        tile.ctx.save();
        // head items are small, so their tiles move in close
        const close = tab === "helmet" || tab === "visor" || tab === "hat";
        tile.ctx.scale(close ? 4 : 2, close ? 4 : 2);
        art.draw(tile.ctx, { cosmetics: tile.look, aim: 0, vx: 0, vy: 0, onGround: true, gun: "rifle", swingMs: 0 },
          close ? 8 : 16, close ? 47 : 49, 0, true);
        tile.ctx.restore();
      }
    },
  };
}
