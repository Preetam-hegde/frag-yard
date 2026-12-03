import { CHAT } from "../../../shared/src/constants.ts";
import type { ServerMessages } from "../../../shared/src/protocol.ts";
import { byId } from "./dom.ts";

export function chatScreen(send: (message: string) => void) {
  const game = byId("game-chat");
  const lobby = byId("lobby-chat");
  const panel = document.createElement("div");
  panel.className = "chat";
  const log = document.createElement("ul");
  log.className = "chat-log";
  log.setAttribute("aria-label", "Chat history");
  log.setAttribute("role", "log");
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.name = "message";
  input.setAttribute("aria-label", "Chat message");
  input.placeholder = "Say something regrettable";
  input.autocomplete = "off";
  input.maxLength = CHAT.maxLength * 2;
  const button = document.createElement("button");
  button.textContent = "Send";
  const notice = document.createElement("p");
  notice.className = "chat-status";
  notice.setAttribute("role", "status");
  form.append(input, button);
  panel.append(log, form, notice);
  form.onsubmit = event => {
    event.preventDefault();
    notice.textContent = "";
    if (!input.value.trim()) return;
    send(input.value);
    input.value = "";
  };
  return {
    inLobby() { game.hidden = true; lobby.append(panel); },
    inGame() { game.hidden = true; game.append(panel); },
    get open() { return panel.parentElement === game && !game.hidden; },
    show() { game.hidden = false; input.focus(); log.scrollTop = log.scrollHeight; },
    hide() { game.hidden = true; input.blur(); },
    clear() { input.value = notice.textContent = ""; log.replaceChildren(); },
    message({ name, text }: ServerMessages["chat"]) {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = name + ": ";
      item.append(label, document.createTextNode(text));
      log.append(item);
      if (log.childElementCount > 35) log.firstElementChild?.remove();
      log.scrollTop = log.scrollHeight;
    },
    error(message: string) { notice.textContent = message; },
  };
}
