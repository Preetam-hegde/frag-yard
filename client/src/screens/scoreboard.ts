import type { MatchState, PlayerState } from "../../../shared/src/types.ts";
import { byId } from "./dom.ts";
import { teamName } from "./lobby.ts";

export function scoreboard(state: MatchState, local: string): HTMLTableElement {
  const table = document.createElement("table");
  const home = table.createCaption();
  const ranks = Object.values(state.players).sort((a, b) => a.team - b.team || b.score - a.score || a.deaths - b.deaths);
  home.textContent = state.mode === "tdm" ? `Red ${state.teamScore[0]} / Blue ${state.teamScore[1]}` : "Who is winning, and who is trying";
  const head = table.createTHead().insertRow();
  for (const text of ["Pilot", "Kills", "Deaths", "Score"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = text;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const player of ranks) {
    const row = body.insertRow();
    const name = document.createElement("th");
    name.scope = "row";
    name.className = "team-" + player.team;
    name.textContent = label(player, local);
    row.append(name);
    for (const n of [player.kills, player.deaths, player.score]) row.insertCell().textContent = String(n);
  }
  return table;
}

function label(player: PlayerState, local: string) {
  return [teamName(player.team), player.name + (player.id === local ? " (you)" : "")].filter(Boolean).join(" / ");
}

export function scoreOverlay() {
  const overlay = byId("scoreboard");
  const button = byId("score-button");
  let held = false;
  let pinned = false;
  let last = "";

  return {
    set held(value: boolean) { held = value; },
    toggle() { pinned = !pinned; },
    reset() { held = pinned = false; overlay.hidden = true; button.setAttribute("aria-pressed", "false"); },
    draw(state: MatchState, local: string) {
      const show = state.phase === "playing" && (pinned || held);
      overlay.hidden = !show;
      button.setAttribute("aria-pressed", String(show));
      if (!show) { last = ""; return; }
      const key = JSON.stringify([state.mode, state.teamScore, Object.values(state.players).map(
        p => [p.id, p.name, p.team, p.kills, p.deaths, p.score]),
      ]);
      if (key === last) return;
      last = key;
      byId("live-scores").replaceChildren(scoreboard(state, local));
    },
  };
}
