import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_INPUT = 2048;
const MAX_PENDING = 64 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const closeCodes = new Set([1000, 1001, 1002, 1003, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014]);

export function encodeFrame(opcode: number, body: Buffer): Buffer {
  const size = body.length;
  const header = Buffer.alloc(size < 126 ? 2 : size <= 65535 ? 4 : 10);
  header[0] = 0x80 | opcode;
  if (size < 126) header[1] = size;
  else if (size <= 65535) {
    header[1] = 126;
    header.writeUInt16BE(size, 2);
  } else {
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(size), 2);
  }
  return Buffer.concat([header, body]);
}

export function textFrame(text: string): Buffer {
  return encodeFrame(1, Buffer.from(text));
}

export class WebSocketPeer {
  private readonly stream: Duplex;
  private readonly pending = Buffer.alloc(MAX_INPUT + 8);
  private used = 0;
  private stopped = false;
  onFrame: () => boolean = () => true;

  onText: (text: string) => void = () => {};
  onPong: (body: Buffer) => void = () => {};
  onClose: () => void = () => {};

  constructor(stream: Duplex) {
    this.stream = stream;
    stream.on("data", (chunk: Buffer) => this.receive(chunk));
    stream.on("error", () => this.abort());
    stream.once("end", () => this.abort());
    stream.once("close", () => this.stop());
  }

  send(frame: Buffer): void {
    if (this.stopped) return;
    if (this.stream.writableLength + frame.length > MAX_PENDING) this.abort();
    else this.stream.write(frame);
  }

  ping(body: Buffer): void { this.send(encodeFrame(9, body)); }

  close(code = 1000): void {
    const body = Buffer.alloc(2);
    body.writeUInt16BE(code);
    this.finish(body);
  }

  abort(): void {
    this.stop();
    this.stream.destroy();
  }

  private stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.onClose();
  }

  private finish(body: Buffer): void {
    this.send(encodeFrame(8, body));
    this.stop();
    this.stream.end();
    // A peer that stops reading must not keep a closing socket indefinitely.
    const timer = setTimeout(() => this.stream.destroy(), 1000);
    timer.unref();
    this.stream.once("close", () => clearTimeout(timer));
  }

  receive(chunk: Buffer): void {
    let offset = 0;
    while (offset < chunk.length && !this.stopped) {
      const copied = chunk.copy(this.pending, this.used, offset);
      this.used += copied;
      offset += copied;
      this.parsePending();
    }
  }

  private parsePending(): void {
    let offset = 0;
    while (this.used - offset >= 2 && !this.stopped) {
      const first = this.pending[offset]!;
      const second = this.pending[offset + 1]!;
      if ((first & 0xf0) !== 0x80 || !(second & 0x80)) return this.close(1002);
      const opcode = first & 0x0f;
      if (opcode === 2) return this.close(1003);
      if (opcode !== 1 && opcode !== 8 && opcode !== 9 && opcode !== 10) return this.close(1002);

      let size = second & 0x7f;
      let maskAt = offset + 2;
      if (opcode >= 8 && size > 125) return this.close(1002);
      // The configured maximum is smaller than the minimum 64-bit length.
      if (size === 127) return this.close(1009);
      if (size === 126) {
        if (this.used < maskAt + 2) break;
        size = this.pending.readUInt16BE(maskAt);
        if (size < 126) return this.close(1002);
        maskAt += 2;
      }
      if (size > MAX_INPUT) return this.close(1009);
      const start = maskAt + 4;
      if (this.used < start + size) break;
      const body = this.pending.subarray(start, start + size);
      for (let i = 0; i < size; i++) body[i] = body[i]! ^ this.pending[maskAt + i % 4]!;
      offset = start + size;
      if (!this.onFrame()) return this.close(1008);

      this.handle(opcode, body);
    }
    this.pending.copyWithin(0, offset, this.used);
    this.used -= offset;
  }

  private handle(opcode: number, body: Buffer): void {
    if (opcode === 9) return this.send(encodeFrame(10, body));
    if (opcode === 10) return this.onPong(body);
    if (opcode === 8) {
      if (body.length === 1) return this.close(1002);
      if (body.length >= 2) {
        const code = body.readUInt16BE();
        if (!closeCodes.has(code) && (code < 3000 || code > 4999)) return this.close(1002);
        try { decoder.decode(body.subarray(2)); }
        catch { return this.close(1007); }
      }
      return this.finish(body);
    }
    let text: string;
    try { text = decoder.decode(body); }
    catch { return this.close(1007); }
    this.onText(text);
  }
}

export function rejectUpgrade(stream: Duplex, status: string): void {
  stream.on("error", () => stream.destroy());
  stream.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function upgradeWebSocket(request: IncomingMessage, stream: Duplex): WebSocketPeer | null {
  const { headers } = request;
  const key = headers["sec-websocket-key"];
  if (request.method !== "GET" || headers.upgrade?.toLowerCase() !== "websocket"
      || !headers.connection?.toLowerCase().split(",").some(value => value.trim() === "upgrade")
      || headers["sec-websocket-version"] !== "13" || typeof key !== "string"
      || !/^[A-Za-z0-9+/]{22}==$/.test(key) || Buffer.from(key, "base64").toString("base64") !== key) {
    rejectUpgrade(stream, "400 Bad Request");
    return null;
  }
  const accept = createHash("sha1").update(key + GUID).digest("base64");
  const peer = new WebSocketPeer(stream);
  stream.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  return peer;
}
