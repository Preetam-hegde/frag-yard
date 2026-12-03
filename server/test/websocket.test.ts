import assert from "node:assert/strict";
import { test } from "node:test";
import { textFrame, WebSocketPeer } from "../src/websocket.ts";
import { decode, masked, MemoryWire } from "./wire-fixture.ts";

test("WebSocket accepts split headers, masks and payloads and multiple frames per chunk", () => {
  const wire = new MemoryWire();
  const peer = new WebSocketPeer(wire);
  const texts: string[] = [];
  peer.onText = text => texts.push(text);
  const long = "é".repeat(130);
  const first = masked(1, long);
  for (const byte of first.subarray(0, 25)) peer.receive(Buffer.of(byte));
  peer.receive(Buffer.concat([first.subarray(25), masked(1, "next"), masked(1, "last")]));
  assert.deepEqual(texts, [long, "next", "last"]);
  peer.abort();
});

test("WebSocket handles ping, pong and the close handshake", () => {
  const wire = new MemoryWire();
  const peer = new WebSocketPeer(wire);
  const pongs: string[] = [];
  let closed = 0;
  peer.onPong = body => pongs.push(body.toString());
  peer.onClose = () => closed++;
  const close = Buffer.from([3, 232]);
  peer.receive(Buffer.concat([masked(9, "hello"), masked(10, "echo"), masked(8, close)]));
  assert.deepEqual(wire.outgoing.map(decode), [
    { opcode: 10, body: Buffer.from("hello") }, { opcode: 8, body: close },
  ]);
  assert.deepEqual(pongs, ["echo"]);
  assert.equal(closed, 1);
  peer.abort();
});

const invalid = [
  ["unmasked", textFrame("hi"), 1002],
  ["oversized length without a payload", Buffer.from([0x81, 0xfe, 0x08, 0x01]), 1009],
  ["reserved opcode", masked(3, ""), 1002],
  ["binary", masked(2, ""), 1003],
  ["fragmented", masked(1, "hi", 0), 1002],
  ["reserved bits", masked(1, "", 0xc0), 1002],
  ["large control payload", masked(9, Buffer.alloc(126)), 1002],
  ["invalid UTF-8", masked(1, Buffer.of(0xc0, 0xaf)), 1007],
  ["invalid close length", masked(8, Buffer.of(1)), 1002],
  ["reserved close code", masked(8, Buffer.of(3, 237)), 1002],
] as const;

for (const [reason, badFrame, code] of invalid) {
  test(`WebSocket rejects ${reason}`, () => {
    const wire = new MemoryWire();
    const peer = new WebSocketPeer(wire);
    peer.onText = () => assert.fail("unexpected text");
    peer.receive(badFrame);
    const close = decode(wire.outgoing[0]!);
    assert.equal(close.opcode, 8);
    assert.equal(close.body.readUInt16BE(), code);
    peer.abort();
  });
}

test("WebSocket drops a blocked writer at the pending byte limit", () => {
  const wire = new MemoryWire();
  wire.blocked = true;
  const peer = new WebSocketPeer(wire);
  const frame = textFrame("a".repeat(4096));
  for (let i = 0; i < 100; i++) peer.send(frame);
  assert.ok(wire.destroyed);
  assert.ok(wire.writableLength <= 65536);
});
