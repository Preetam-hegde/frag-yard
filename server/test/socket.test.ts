import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { OnlineConnection } from "../../client/src/net/online.ts";
import { idleInput } from "../../shared/src/match/validate.ts";
import { applyStatePatch } from "../../shared/src/net/wire.ts";
import type { MatchState } from "../../shared/src/types.ts";
import { createGameServer } from "../src/main.ts";
import { testMap } from "../../shared/test/match-fixture.ts";
import { decode, frameSize, masked, profile } from "./wire-fixture.ts";

test("one listening HTTP server serves game files and exchanges online room frames", { timeout: 9000 }, async t => {
  const game = await createGameServer({ arena: testMap([], "arena") });
  try {
    await new Promise<void>((resolve, reject) => {
      game.server.once("error", reject);
      game.server.listen(0, "127.0.0.1", resolve);
    });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "EPERM" || code === "EACCES") return t.skip(`Sandbox refused socket listen (${code}).`);
    throw error;
  }
  t.after(() => game.close());
  const { port } = game.server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  const redirect = await fetch(`${base}/?room=ABCD`, { redirect: "manual" });
  assert.equal(redirect.headers.get("location"), "/client/index.html?room=ABCD");
  assert.equal((await fetch(`${base}/client/index.html`)).status, 200);
  const script = await fetch(`${base}/client/src/net/online.ts`);
  assert.equal(script.status, 200);
  assert.ok(!(await script.text()).includes("import type"));
  for (const path of ["/server/src/main.ts", "/client/%2e%2e%2fserver/src/main.ts", "/client/.git", "/client/%5c..%5cAGENTS.md"]) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }

  const upgrade = (origin?: string) => request(`${base}/online`, {
    headers: {
      connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13",
      "sec-websocket-key": randomBytes(16).toString("base64"), ...(origin ? { origin } : {}),
    },
  });
  for (const origin of ["http://other.example", undefined]) {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      upgrade(origin).once("error", reject).once("response", response => {
        response.resume();
        resolve(response.statusCode);
      }).end();
    });
    assert.equal(status, 403);
  }

  await new Promise<void>((resolve, reject) => {
    upgrade(base).once("error", reject).once("response", response => {
      response.resume();
      reject(new Error(`Unexpected HTTP status ${response.statusCode}`));
    }).once("upgrade", (_response, socket, head) => {
      let pending = Buffer.from(head);
      let state: MatchState | undefined;
      socket.on("error", reject);
      socket.on("close", () => reject(new Error("Socket closed before the snapshot")));
      socket.on("data", (chunk: Buffer) => {
        pending = Buffer.concat([pending, chunk]);
        try {
          for (let length = frameSize(pending); length !== undefined && pending.length >= length; length = frameSize(pending)) {
            const { body, opcode } = decode(pending.subarray(0, length));
            pending = pending.subarray(length);
            if (opcode === 9) socket.write(masked(10, body));
            if (opcode !== 1) continue;
            const packet = JSON.parse(body.toString());
            if (packet.type === "welcome") {
              state = packet.data.state;
              assert.equal(state!.players[packet.data.playerId]!.name, profile.name);
              socket.write(masked(1, JSON.stringify({
                type: "command", data: { kind: "ready", value: true },
              })));
            } else if (packet.type === "state") state = packet.data;
            else if (packet.type === "patch") state = applyStatePatch(state!, packet.data);
            if (state?.players[state.hostId]?.ready) {
              resolve();
              socket.end(masked(1, '{"type":"leave","data":null}'));
              break;
            }
          }
        } catch (error) { reject(error); }
      });
      socket.write(masked(1, JSON.stringify({
        type: "create", data: { profile, mapId: "arena", mode: "dm", public: true },
      })));
    }).end();
  });

  // Node's native WebSocket supports an explicit Origin header. Browsers set this themselves.
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "WebSocket")!;
  const sockets: WebSocket[] = [];
  const sameOriginSocket = new Proxy(WebSocket, {
    construct(target, [url]) {
      const socket: WebSocket = Reflect.construct(target, [url, { headers: { origin: base } }]);
      sockets.push(socket);
      return socket;
    },
  });
  Object.defineProperty(globalThis, "WebSocket", {
    configurable: true, writable: true, value: sameOriginSocket,
  });
  t.after(() => Object.defineProperty(globalThis, "WebSocket", descriptor));
  const url = `ws://127.0.0.1:${port}/online`;
  const host = await OnlineConnection.create({ profile, mapId: "arena", mode: "dm", public: true }, url);
  t.after(() => host.close());
  assert.ok((await OnlineConnection.list(url)).some(room => room.code === host.roomCode));
  const guest = await OnlineConnection.join(host.roomCode, { profile }, url);
  t.after(() => guest.close());
  let hostState: MatchState | undefined;
  let guestState: MatchState | undefined;
  let lost: string | undefined;
  const noop = () => {};
  host.listen({ snapshot: state => { hostState = state; }, events: noop, chat: noop, error: noop });
  guest.listen({ snapshot: state => { guestState = state; }, events: noop, chat: noop, error: error => { lost = error; } });
  const waitFor = async (condition: () => boolean) => {
    for (let i = 0; i < 220; i++) {
      if (condition()) return;
      await delay(20);
    }
    assert.fail("Timed out waiting for the room state");
  };
  guest.sendCommand({ kind: "ready", value: true });
  await waitFor(() => hostState?.players[guest.playerId]?.ready === true);
  host.sendCommand({ kind: "start" });
  await waitFor(() => hostState?.phase === "playing" && guestState?.phase === "playing");
  const y = hostState!.players[guest.playerId]!.y;
  guest.sendInput({ ...idleInput(1), up: true });
  await waitFor(() => (hostState?.players[guest.playerId]?.y ?? y) < y);
  assert.equal(hostState!.players[guest.playerId]!.lastSeq, 1);
  sockets.at(-1)!.close();
  await waitFor(() => Boolean(lost && hostState?.players[guest.playerId]?.connected === false));
  assert.match(lost!, /Lost connection/);
  await guest.reconnect();
  assert.equal(guestState!.players[guest.playerId]!.lastSeq, 1);
  await waitFor(() => hostState?.players[guest.playerId]?.connected === true);
});
