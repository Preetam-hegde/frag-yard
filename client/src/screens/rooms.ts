import type { MapData } from "../../../shared/src/map.ts";
import { roomCode } from "../../../shared/src/net/wire.ts";
import type { PublicRoom } from "../../../shared/src/net/wire.ts";
import { byId, setText } from "./dom.ts";
import { modeName } from "./lobby.ts";

interface Actions {
  create(isPublic: boolean): Promise<void>;
  join(code: string): Promise<void>;
  list(): Promise<PublicRoom[]>;
  back(): void;
}

const NO_SERVER = "Start the online server on the host computer: node server/src/main.ts";
const reason = (error: unknown) => error instanceof Error ? error.message : String(error);

/** Create or join: join a friend by code, open your own room or pick an open one. */
export function roomsScreen(actions: Actions) {
  const status = byId("rooms-status");
  const list = byId("room-list");
  const code = byId<HTMLInputElement>("room-code");
  const create = byId<HTMLButtonElement>("create-room");
  const refresh = byId<HTMLButtonElement>("rooms-refresh");
  let maps: MapData[] = [];
  let busy = false;

  async function run(message: string, task: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    create.disabled = refresh.disabled = true;
    setText(status, message);
    try {
      await task();
      setText(status, "");
    } catch (error) {
      const lost = (error as { code?: string }).code === "connection_lost";
      setText(status, lost ? `${reason(error)} ${NO_SERVER}` : reason(error));
    } finally {
      busy = false;
      create.disabled = refresh.disabled = false;
    }
  }

  function empty(text: string): void {
    const row = document.createElement("li");
    row.className = "empty";
    row.textContent = text;
    list.replaceChildren(row);
  }

  const join = (value: string) => run("Letting yourself in…", () => actions.join(value));

  function show(rooms: PublicRoom[]): void {
    if (!rooms.length) return empty("No open rooms. Everyone is outside, apparently. Make one and tick “Let strangers in too”.");
    list.replaceChildren(...rooms.map(room => {
      const row = document.createElement("li");
      const text = document.createElement("span");
      const tag = document.createElement("b");
      const button = document.createElement("button");
      tag.textContent = room.code;
      const map = maps.find(item => item.id === room.mapId)?.name ?? room.mapId;
      text.append(tag, ` ${map} · ${modeName(room.mode)} · ${room.players}/${room.maxPlayers}`);
      button.type = "button";
      button.className = "slab";
      button.textContent = "Join";
      button.disabled = room.players >= room.maxPlayers;
      button.onclick = () => void join(room.code);
      row.append(text, button);
      return row;
    }));
  }

  const reload = () => run("Knocking on doors…", async () => {
    try {
      show(await actions.list());
    } catch (error) {
      empty("The room list wandered off. Try Refresh.");
      throw error;
    }
  });

  refresh.onclick = () => void reload();
  create.onclick = () => void run("Building your room. Mind the paint…", () => actions.create(byId<HTMLInputElement>("room-public").checked));
  byId<HTMLFormElement>("join-room").onsubmit = event => {
    event.preventDefault();
    const value = roomCode(code.value);
    if (!value) { setText(status, "Four letters, please. Your friend has them."); code.focus(); return; }
    void join(value);
  };
  byId("rooms-back").onclick = actions.back;

  return {
    open(loaded: MapData[], pick: string, invite?: string): void {
      maps = loaded;
      setText(byId("rooms-pick"), pick);
      setText(status, "");
      if (invite) code.value = invite.slice(0, 4).toUpperCase();
      empty("Knocking on doors…");
      void reload();
    },
  };
}
