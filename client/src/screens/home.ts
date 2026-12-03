import type { MapData } from "../../../shared/src/map.ts";
import type { ModeId } from "../../../shared/src/types.ts";
import { drawPreview } from "../render/character.ts";
import type { CharacterArt } from "../render/character.ts";
import { levelFor } from "../store/profile.ts";
import type { StoredProfile } from "../store/profile.ts";
import { byId, setText } from "./dom.ts";
import { modeName } from "./lobby.ts";

export interface Pick { mapId: string; mode: ModeId }

/** The pilot standing on the home screen. */
export function homeAvatar(profile: StoredProfile) {
  const ctx = byId<HTMLCanvasElement>("home-avatar").getContext("2d")!;
  const label = byId("home-name");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  return (art: CharacterArt, time: number) => {
    ctx.imageSmoothingEnabled = false;
    drawPreview(ctx, art, profile.cosmetics, -0.1, still.matches ? 0 : time);
    setText(label, `${profile.name} · Level ${levelFor(profile.xp)}`);
  };
}

/** The control panel: pick the next match, battle bots, change avatar or bring in a friend. */
export function home(actions: { play(pick: Pick): void; edit(): void; rooms(): void }) {
  const status = byId("home-status");
  const mapName = byId("home-map");
  const modeButton = byId<HTMLButtonElement>("home-mode");
  const buttons = ["offline", "edit-profile", "open-rooms"].map(id => byId<HTMLButtonElement>(id));
  const pick: Pick = { mapId: "", mode: "dm" };
  let maps: MapData[] = [];
  function select(map: MapData): void {
    pick.mapId = map.id;
    if (!map.modes.includes(pick.mode)) pick.mode = map.modes[0]!;
    modeButton.disabled = map.modes.length < 2;
    show(map.name);
  }
  function show(name: string): void {
    setText(mapName, name);
    setText(modeButton, modeName(pick.mode));
    modeButton.setAttribute("aria-label", `Mode: ${modeName(pick.mode)}. Change mode`);
  }
  function turn(by: number): void {
    if (!maps.length) return;
    const at = maps.findIndex(map => map.id === pick.mapId);
    select(maps[(at + by + maps.length) % maps.length]!);
  }
  byId("map-prev").onclick = () => turn(-1);
  byId("map-next").onclick = () => turn(1);
  modeButton.onclick = () => {
    const map = maps.find(item => item.id === pick.mapId);
    if (!map || map.modes.length < 2) return;
    pick.mode = pick.mode === "dm" ? "tdm" : "dm";
    show(map.name);
  };
  byId("offline").onclick = () => actions.play(pick);
  byId("edit-profile").onclick = actions.edit;
  byId("open-rooms").onclick = actions.rooms;
  return {
    pick,
    ready(loaded: MapData[]): void {
      maps = loaded;
      select(maps[0]!);
      status.textContent = "";
      for (const button of buttons) button.disabled = false;
    },
    fail(message: string): void { status.textContent = message; },
  };
}
