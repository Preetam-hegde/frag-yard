import { Duplex } from "node:stream";
import { applyStatePatch } from "../../shared/src/net/wire.ts";
import type { ClientPacket, ServerPacket } from "../../shared/src/net/wire.ts";
import type { MatchState } from "../../shared/src/types.ts";
import { DEFAULT_COSMETICS } from "../../shared/src/cosmetics.ts";
import type { Rooms } from "../src/rooms.ts";
import { WebSocketPeer } from "../src/websocket.ts";

export const profile = { name: "Pilot", cosmetics: DEFAULT_COSMETICS };

export function masked(opcode: number, data: string | Buffer, flags = 0x80): Buffer {
  const body = typeof data === "string" ? Buffer.from(data) : data;
  const header = body.length < 126 ? Buffer.from([flags | opcode, 0x80 | body.length]) : Buffer.alloc(4);
  if (body.length >= 126) {
    header[0] = flags | opcode;
    header[1] = 0xfe;
    header.writeUInt16BE(body.length, 2);
  }
  const key = Buffer.from([1, 2, 3, 4]);
  return Buffer.concat([header, key, Buffer.from(body.map((byte, i) => byte ^ key[i % 4]!))]);
}

export function frameSize(frame: Buffer): number | undefined {
  if (frame.length < 2) return;
  const size = frame[1]! & 0x7f;
  if (size < 126) return 2 + size;
  if (size === 126 && frame.length >= 4) return 4 + frame.readUInt16BE(2);
  if (size === 127 && frame.length >= 10) return 10 + Number(frame.readBigUInt64BE(2));
}

export function decode(frame: Buffer): { opcode: number; body: Buffer } {
  const size = frame[1]! & 0x7f;
  return { opcode: frame[0]! & 0x0f, body: frame.subarray(size < 126 ? 2 : size === 126 ? 4 : 10) };
}

export class MemoryWire extends Duplex {
  outgoing: Buffer[] = [];
  blocked = false;
  override _read() {}
  override _write(chunk: Buffer, _encoding: BufferEncoding, done: () => void) {
    this.outgoing.push(chunk);
    if (!this.blocked) done();
  }
}

type Welcome = Extract<ServerPacket, { type: "welcome" }>["data"];

export class Pilot {
  readonly stream = new MemoryWire();
  readonly peer = new WebSocketPeer(this.stream);
  packets: ServerPacket[] = [];
  welcome?: Welcome;
  state?: MatchState;
  fullBytes = 0;
  actualBytes = 0;
  sentBytes = 0;
  answerPing = true;

  constructor(rooms: Rooms, address = "local") { rooms.attach(this.peer, address); }

  send(packet: ClientPacket): void { this.text(JSON.stringify(packet)); }
  text(value: string): void { this.sendFrame(masked(1, value)); }

  private sendFrame(frame: Buffer): void {
    this.sentBytes += frame.length;
    this.peer.receive(frame);
  }

  drain(): void {
    for (const frame of this.stream.outgoing.splice(0)) {
      const { opcode, body } = decode(frame);
      if (opcode === 9 && this.answerPing) this.sendFrame(masked(10, body));
      this.actualBytes += frame.length;
      if (opcode !== 1) {
        this.fullBytes += frame.length;
        continue;
      }
      const packet: ServerPacket = JSON.parse(body.toString());
      this.packets.push(packet);
      switch (packet.type) {
        case "welcome": this.welcome = packet.data; this.state = packet.data.state; break;
        case "state": this.state = packet.data; break;
        case "patch": this.state = applyStatePatch(this.state!, packet.data); break;
      }
      if (packet.type === "patch") {
        const length = Buffer.byteLength(JSON.stringify({ type: "state", data: this.state }));
        this.fullBytes += length + (length < 126 ? 2 : length <= 65535 ? 4 : 10);
      } else this.fullBytes += frame.length;
    }
  }
}
