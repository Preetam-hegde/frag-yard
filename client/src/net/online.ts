import { CHAT } from "../../../shared/src/constants.ts";
import { HANDSHAKE_MS, SOCKET_PATH, applyStatePatch, readEnvelope, roomCode } from "../../../shared/src/net/wire.ts";
import type { ClientPacket, ErrorCode, PublicRoom, ServerPacket } from "../../../shared/src/net/wire.ts";
import type { CreateOptions, JoinOptions } from "../../../shared/src/protocol.ts";
import type { Command, InputFrame, MatchState } from "../../../shared/src/types.ts";
import type { ConnectionListener, RoomConnection } from "./connection.ts";

const LOST_SERVER = "Lost connection to the game server.";
const MAX_PENDING = 32 * 1024;
type Welcome = Extract<ServerPacket, { type: "welcome" }>["data"];
type HandshakeData = { welcome: Welcome; rooms: PublicRoom[] };

export class OnlineError extends Error {
  readonly code: ErrorCode | "connection_lost";
  constructor(code: OnlineError["code"], message: string) {
    super(message);
    this.name = "OnlineError";
    this.code = code;
  }
}

function endpoint(url?: string): string {
  if (url) return url;
  const { protocol, host } = location;
  return `${protocol === "https:" ? "wss:" : "ws:"}//${host}${SOCKET_PATH}`;
}

function handshake<T extends "welcome" | "rooms">(
  url: string, request: ClientPacket, expected: T,
): Promise<{ socket: WebSocket; data: HandshakeData[T] }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const cleanup = () => {
      clearTimeout(timer);
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
    };
    const fail = (error: OnlineError) => {
      cleanup();
      socket.close();
      reject(error);
    };
    const lost = () => fail(new OnlineError("connection_lost", "Couldn’t reach the game server. Check the address and try again."));
    const timer = setTimeout(lost, HANDSHAKE_MS);
    socket.onclose = socket.onerror = lost;
    socket.onopen = () => socket.send(JSON.stringify(request));
    socket.onmessage = event => {
      const packet = typeof event.data === "string" ? readEnvelope(event.data) as ServerPacket | null : null;
      if (packet?.type === "error") return fail(new OnlineError(packet.data.code, packet.data.message));
      if (packet?.type !== expected) return fail(new OnlineError("bad_request", "Unexpected response from the game server."));
      cleanup();
      resolve({ socket, data: packet.data as HandshakeData[T] });
    };
  });
}

export class OnlineConnection implements RoomConnection {
  readonly playerId: string;
  readonly roomCode: string;
  private readonly url: string;
  private readonly token: string;
  private socket?: WebSocket;
  private state: MatchState;
  private listener?: ConnectionListener;
  private reconnecting?: Promise<void>;
  private closed = false;
  private clock = 0;

  private constructor(url: string, socket: WebSocket, welcome: Welcome) {
    this.url = url;
    this.token = welcome.token;
    this.roomCode = welcome.code;
    this.playerId = welcome.playerId;
    this.state = welcome.state;
    this.bind(socket);
  }

  static async create(options: CreateOptions, url?: string): Promise<OnlineConnection> {
    const address = endpoint(url);
    const { socket, data } = await handshake(address, { type: "create", data: options }, "welcome");
    return new OnlineConnection(address, socket, data);
  }

  static async join(code: string, options: JoinOptions, url?: string): Promise<OnlineConnection> {
    const normalized = roomCode(code);
    if (!normalized) throw new OnlineError("bad_request", "Enter a valid four-letter room code.");
    const address = endpoint(url);
    const { socket, data } = await handshake(address, { type: "join", data: { ...options, code: normalized } }, "welcome");
    return new OnlineConnection(address, socket, data);
  }

  static async list(url?: string): Promise<PublicRoom[]> {
    const { socket, data } = await handshake(endpoint(url), { type: "list", data: null }, "rooms");
    socket.close();
    return data;
  }

  get connected(): boolean { return this.socket?.readyState === WebSocket.OPEN; }

  listen(listener: ConnectionListener): void {
    this.listener = listener;
    listener.snapshot(this.state, this.clock);
    if (!this.socket) listener.error(LOST_SERVER);
  }

  tick(nowMs: number): void { this.clock = nowMs; }

  sendInput(data: InputFrame): void { this.send({ type: "input", data }); }
  sendCommand(data: Command): void { this.send({ type: "command", data }); }
  sendChat(text: string): void {
    text = Array.from(text.trim()).slice(0, CHAT.maxLength).join("");
    if (text) this.send({ type: "chat", data: { text } });
  }

  private send(packet: ClientPacket): void {
    const socket = this.socket;
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > MAX_PENDING) socket.close(4000, "Connection too slow");
    else socket.send(JSON.stringify(packet));
  }

  private bind(socket: WebSocket): void {
    this.socket = socket;
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.listener?.error(LOST_SERVER);
    };
    socket.onmessage = event => {
      if (this.socket !== socket || typeof event.data !== "string") return;
      const packet = readEnvelope(event.data) as ServerPacket | null;
      switch (packet?.type) {
        case "state": this.snapshot(packet.data); break;
        case "patch": this.snapshot(applyStatePatch(this.state, packet.data)); break;
        case "events": this.listener?.events(packet.data.events); break;
        case "chat": this.listener?.chat(packet.data); break;
        case "error": this.listener?.error(packet.data.message); break;
      }
    };
  }

  private snapshot(state: MatchState): void {
    this.state = state;
    this.listener?.snapshot(state, this.clock);
  }

  reconnect(): Promise<void> {
    if (this.closed) return Promise.reject(new OnlineError("connection_lost", "This connection has been closed."));
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    this.reconnecting ??= handshake(this.url, {
      type: "reconnect", data: { code: this.roomCode, token: this.token },
    }, "welcome").then(({ socket, data }) => {
      this.bind(socket);
      if (this.closed) {
        this.send({ type: "leave", data: null });
        this.socket = undefined;
        socket.close();
        throw new OnlineError("connection_lost", "This connection has been closed.");
      }
      this.snapshot(data.state);
    }).finally(() => { this.reconnecting = undefined; });
    return this.reconnecting;
  }

  close(): void {
    this.closed = true;
    this.send({ type: "leave", data: null });
    const socket = this.socket;
    this.socket = undefined;
    this.listener = undefined;
    socket?.close();
  }
}
