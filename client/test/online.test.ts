import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { DEFAULT_COSMETICS } from "../../shared/src/cosmetics.ts";
import { idleInput } from "../../shared/src/match/validate.ts";
import type { ClientPacket, ServerPacket } from "../../shared/src/net/wire.ts";
import type { MatchState } from "../../shared/src/types.ts";
import { OnlineConnection, OnlineError } from "../src/net/online.ts";
import { makeMatch } from "../../shared/test/match-fixture.ts";

class TestSocket {
  static readonly OPEN = 1;
  static opened?: (socket: TestSocket) => void;

  readyState = 0;
  bufferedAmount = 0;
  sent: ClientPacket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  readonly url: string;

  constructor(url: string) {
    this.url = url;
    queueMicrotask(() => {
      this.readyState = TestSocket.OPEN;
      this.onopen?.();
      TestSocket.opened?.(this);
    });
  }

  send(text: string) { this.sent.push(JSON.parse(text)); }
  receive(packet: ServerPacket) { this.onmessage?.({ data: JSON.stringify(packet) }); }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}

function useTestSockets(t: TestContext): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "WebSocket")!;
  Object.defineProperty(globalThis, "WebSocket", { configurable: true, writable: true, value: TestSocket });
  t.after(() => {
    TestSocket.opened = undefined;
    Object.defineProperty(globalThis, "WebSocket", original);
  });
}

const url = "ws://example.test/online";
const profile = { name: "Browser Pilot", cosmetics: DEFAULT_COSMETICS };

test("OnlineConnection resolves on welcome, forwards game messages, and reconnects with the same ID", async t => {
  useTestSockets(t);
  const state = makeMatch().state;
  const playerId = state.hostId;
  const match = (state: MatchState) => ({ type: "welcome" as const, data: { state, playerId, code: "ABCD", token: "secret" } });
  let first!: TestSocket;
  let opened!: () => void;
  const open = new Promise<void>(resolve => { opened = resolve; });
  TestSocket.opened = socket => { first = socket; opened(); };
  const pending = OnlineConnection.create({ profile, mode: "dm", mapId: state.mapId, public: true }, url);
  let ready = false;
  void pending.then(() => { ready = true; });
  await open;
  assert.equal(ready, false);
  assert.equal(first.url, url);
  assert.deepEqual(first.sent, [{ type: "create", data: { profile, mode: "dm", mapId: state.mapId, public: true } }]);
  first.receive(match(state));
  const connection = await pending;
  assert.equal(connection.roomCode, "ABCD");
  assert.equal(connection.playerId, playerId);

  const snapshots: [MatchState, number][] = [];
  const messages: unknown[] = [];
  const errors: string[] = [];
  connection.listen({
    snapshot: (snapshot, now) => snapshots.push([snapshot, now]),
    events: events => messages.push(events),
    chat: chat => messages.push(chat),
    error: message => errors.push(message),
  });
  assert.equal(snapshots[0]![0].phase, "lobby");
  connection.tick(50);
  connection.sendInput(idleInput(1));
  connection.sendCommand({ kind: "ready", value: true });
  connection.sendChat("  hello  ");
  assert.deepEqual(first.sent.slice(1), [
    { type: "input", data: idleInput(1) },
    { type: "command", data: { kind: "ready", value: true } },
    { type: "chat", data: { text: "hello" } },
  ]);
  first.receive({ type: "patch", data: { match: { phase: "countdown" }, players: { [playerId]: { fields: { ready: true } } } } });
  first.receive({ type: "events", data: { tick: 0, events: [{ t: "phase", phase: "countdown" }] } });
  first.receive({ type: "chat", data: { from: playerId, name: profile.name, text: "hello" } });
  assert.equal(snapshots[0]![0].players[playerId]!.ready, false);
  assert.equal(snapshots[1]![0].players[playerId]!.ready, true);
  assert.equal(snapshots[1]![1], 50);
  assert.equal(messages.length, 2);

  first.close();
  assert.match(errors[0]!, /Lost connection/);
  let replacement!: TestSocket;
  TestSocket.opened = socket => {
    replacement = socket;
    assert.deepEqual(socket.sent, [{ type: "reconnect", data: { code: "ABCD", token: "secret" } }]);
    socket.receive(match({ ...state, phase: "playing" }));
  };
  const retry = connection.reconnect();
  assert.equal(connection.reconnect(), retry);
  await retry;
  assert.equal(snapshots.at(-1)![0].phase, "playing");
  connection.close();
  assert.deepEqual(replacement.sent.at(-1), { type: "leave", data: null });
  assert.equal(errors.length, 1);
});

test("OnlineConnection lists public rooms and reports join and connection failures", async t => {
  useTestSockets(t);
  const listing = [{ code: "ABCD", mode: "dm", mapId: "foundry", phase: "lobby", players: 1, maxPlayers: 8 }] as const;
  TestSocket.opened = socket => {
    assert.deepEqual(socket.sent, [{ type: "list", data: null }]);
    socket.receive({ type: "rooms", data: [...listing] });
  };
  assert.deepEqual(await OnlineConnection.list(url), listing);
  for (const [code, message] of [["room_full", "That room is full."], ["unknown_room", "No room has that code."]] as const) {
    TestSocket.opened = socket => {
      assert.deepEqual(socket.sent, [{ type: "join", data: { profile, code: "ABCD" } }]);
      socket.receive({ type: "error", data: { code, message } });
    };
    await assert.rejects(OnlineConnection.join(" abcd ", { profile }, url),
      error => error instanceof OnlineError && error.code === code && error.message === message);
  }
  TestSocket.opened = socket => socket.close();
  await assert.rejects(OnlineConnection.join("ABCD", { profile }, url), /Couldn’t reach the game server/);
});
