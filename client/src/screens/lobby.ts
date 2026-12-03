import { MATCH } from "../../../shared/src/constants.ts";
import type { MapData } from "../../../shared/src/map.ts";
import type { Command, MatchState, ModeId, Team } from "../../../shared/src/types.ts";
import { byId, setText } from "./dom.ts";

export const teamName = (team: Team) => team === 1 ? "Red" : team === 2 ? "Blue" : "";
export const modeName = (mode: ModeId) => mode === "dm" ? "Deathmatch" : "Team deathmatch";

export function lobbyScreen(
  maps: MapData[], send: (command: Command) => void, changeBots: (bots: number) => void, back: () => void,
) {
  const mode = byId<HTMLSelectElement>("match-mode");
  const map = byId<HTMLSelectElement>("match-map");
  const bots = byId<HTMLSelectElement>("bot-count");
  const ready = byId<HTMLButtonElement>("ready");
  const start = byId<HTMLButtonElement>("start-btn");
  const roster = byId("roster");
  const preview = byId<HTMLImageElement>("map-preview");
  let rosterKey = "";
  let myReady = false;
  for (const item of maps) map.add(new Option(item.name, item.id));
  for (let i = 1; i < MATCH.maxPlayers; i++) bots.add(new Option(String(i), String(i)));
  bots.value = "5";
  mode.onchange = () => send({ kind: "setMode", mode: mode.value === "tdm" ? "tdm" : "dm" });
  map.onchange = () => send({ kind: "setMap", mapId: map.value });
  bots.onchange = () => changeBots(Number(bots.value));
  ready.onclick = () => send({ kind: "ready", value: !myReady });
  start.onclick = () => send({ kind: "start" });
  byId("lobby-back").onclick = back;

  return (state: MatchState, id: string) => {
    const host = id === state.hostId;
    const menu = state.phase === "lobby";
    const players = Object.values(state.players);
    myReady = state.players[id]?.ready ?? false;
    const arena = maps.find(item => item.id === state.mapId);
    map.disabled = bots.disabled = !host || !menu;
    mode.disabled = map.disabled || arena?.modes.length === 1;
    for (const option of mode.options) option.disabled = !arena?.modes.includes(option.value as ModeId);
    mode.value = state.mode;
    map.value = state.mapId;
    const src = `/assets/maps/${state.mapId}.png`;
    if (preview.getAttribute("src") !== src) preview.src = src;
    preview.alt = `${arena?.name ?? "Arena"} layout`;
    ready.disabled = !menu;
    ready.setAttribute("aria-pressed", String(myReady));
    setText(ready, myReady ? "Unready" : "Ready");
    const online = byId("room-plate").hidden === false;
    start.hidden = !host;
    start.disabled = !menu || (online && players.length < MATCH.minPlayers)
      || players.some(p => !p.connected || (!p.ready && p.id !== state.hostId));
    byId("bots-field").hidden = online;
    setText(byId("lobby-status"), online ? "Send the code to people you want to shoot." : "Bots only. Your mistakes stay between us.");
    const rows = players.map(p => ({
      name: p.id === id ? `${p.name} (you)` : p.name, team: p.team,
      detail: [teamName(p.team), p.id === state.hostId ? "Host" : "",
        !p.connected ? "Fell off the internet" : p.ready ? "Ready" : "Tying boots"].filter(Boolean).join(" / "),
    }));
    const key = JSON.stringify(rows);
    if (key === rosterKey) return;
    rosterKey = key;
    // every seat is on show, so an empty one reads as a free place
    roster.replaceChildren(...Array.from({ length: MATCH.maxPlayers }, (_, seat) => {
      const item = rows[seat];
      const row = document.createElement("li");
      const number = document.createElement("span");
      const name = document.createElement("strong");
      const detail = document.createElement("span");
      number.className = "seat";
      number.textContent = `${seat + 1}P`;
      name.textContent = item?.name ?? "Nobody";
      detail.className = item ? "detail team-" + item.team : "detail";
      detail.textContent = item?.detail ?? "Chair is free";
      row.classList.toggle("open", !item);
      row.append(number, name, detail);
      return row;
    }));
  };
}
