import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { makeMatch, profile, testMap } from "../../shared/test/match-fixture.ts";
import { lobbyScreen } from "../src/screens/lobby.ts";

function lobbyFixture(t: TestContext, online: boolean) {
  class OptionStub {
    disabled = false;
    value: string;

    constructor(_label: string, value: string) { this.value = value; }
  }
  const element = () => ({
    disabled: false,
    hidden: false,
    options: [] as OptionStub[],
    add(option: OptionStub) { this.options.push(option); },
    getAttribute() { return null; },
    setAttribute() {},
    replaceChildren() {},
    append() {},
    classList: { toggle() {} },
  });
  const elements = new Map<string, ReturnType<typeof element>>();
  const document = {
    getElementById(id: string) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id)!;
    },
    createElement: element,
  };
  for (const [key, value] of Object.entries({ document, Option: OptionStub })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  document.getElementById("room-plate").hidden = !online;
  const map = testMap();
  const match = makeMatch(map, "dm", 1, !online);
  const lobby = lobbyScreen([map], () => {}, () => {}, () => {});
  return {
    match,
    render: (id = match.state.hostId) => lobby(match.state, id),
    start: document.getElementById("start-btn"),
  };
}

test("Start match follows the online room's player minimum and readiness", t => {
  const { match, render, start } = lobbyFixture(t, true);
  render();
  assert.equal(start.hidden, false);
  assert.equal(start.disabled, true, "the host alone cannot start an online match");

  match.addPlayer("bravo", profile);
  render();
  assert.equal(start.disabled, true, "the guest must ready up");
  match.command("bravo", { kind: "ready", value: true });
  render();
  assert.equal(start.disabled, false);
  render("bravo");
  assert.equal(start.hidden, true, "only the host can see Start match");

  match.setConnected("bravo", false);
  render();
  assert.equal(start.disabled, true, "a reserved seat cannot start a match");
  match.setConnected("bravo", true);
  render();
  assert.equal(start.disabled, false);
  match.removePlayer("bravo");
  render();
  assert.equal(start.disabled, true, "the host is alone again");
});

test("a solo lobby can start with one pilot", t => {
  const { render, start } = lobbyFixture(t, false);
  render();
  assert.equal(start.hidden, false);
  assert.equal(start.disabled, false);
});
