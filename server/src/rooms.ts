import { randomBytes, randomInt } from "node:crypto";
import { CHAT, MATCH, PATCH_RATE, ROOM_CODE, TICK_RATE } from "../../shared/src/constants.ts";
import type { MapData } from "../../shared/src/map.ts";
import { createMatch } from "../../shared/src/match/index.ts";
import {
  validateChat, validateCommand, validateCreateOptions, validateInput, validateJoinOptions, validatePing,
} from "../../shared/src/match/validate.ts";
import { HANDSHAKE_MS, ONLINE_INTERPOLATION_MS, readEnvelope, roomCode } from "../../shared/src/net/wire.ts";
import type { ErrorCode, PublicRoom, ServerPacket } from "../../shared/src/net/wire.ts";
import type { MatchState, Profile } from "../../shared/src/types.ts";
import { statePatch, wireSnapshot } from "./state-patch.ts";
import { textFrame, WebSocketPeer } from "./websocket.ts";

const MAX_ROOMS = 64;
const MAX_PEERS = MAX_ROOMS * MATCH.maxPlayers;
const MAX_PEERS_PER_ADDRESS = 24;
const CREATE_WINDOW_MS = 10_000;
const MAX_CREATES_PER_WINDOW = 3;
const MAX_CREATE_ADDRESSES = 1024;
const PING_MS = 2000;
const PONG_TIMEOUT_MS = 8000;

class Rate {
  private tokens: number;
  private last = 0;
  private readonly perSecond: number;
  private readonly burst: number;

  constructor(perSecond: number, burst: number) {
    this.perSecond = perSecond;
    this.burst = burst;
    this.tokens = burst;
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + (now - this.last) * this.perSecond / 1000);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}

function useWindow(times: number[], now: number, limit: number, ms: number): boolean {
  while (times.length && now - times[0]! >= ms) times.shift();
  if (times.length >= limit) return false;
  times.push(now);
  return true;
}

interface Session {
  peer: WebSocketPeer;
  address: string;
  opened: number;
  seat?: Seat;
  frames: Rate;
  input: Rate;
  command: Rate;
  lastLimit: number;
  nextPing: number;
  ping?: { body: Buffer; time: number };
  samples: number[];
  needsState: boolean;
}

interface Seat {
  room: Room;
  id: string;
  token: string;
  session?: Session;
  chats: number[];
}

interface Room {
  code: string;
  public: boolean;
  engine: ReturnType<typeof createMatch>;
  seats: Map<string, Seat>;
  nextPlayer: number;
  events: Buffer[];
  previous?: MatchState;
}

function frame(packet: ServerPacket): Buffer { return textFrame(JSON.stringify(packet)); }

export class Rooms {
  private readonly maps: Record<string, MapData>;
  private readonly now: () => number;
  private readonly rooms = new Map<string, Room>();
  private readonly sessions = new Set<Session>();
  private readonly addresses = new Map<string, number>();
  private readonly creates = new Map<string, number[]>();
  private ticks = 0;

  constructor(maps: Record<string, MapData>, now = () => performance.now()) {
    this.maps = maps;
    this.now = now;
  }

  canAccept(address: string): boolean {
    return this.sessions.size < MAX_PEERS && (this.addresses.get(address) ?? 0) < MAX_PEERS_PER_ADDRESS;
  }

  attach(peer: WebSocketPeer, address: string): void {
    const now = this.now();
    const session: Session = {
      peer, address, opened: now, // bursts cover a Wi-Fi stall of about five seconds, whose queued inputs then arrive at once
      frames: new Rate(180, 600), input: new Rate(90, 360),
      command: new Rate(8, 8), lastLimit: -Infinity, nextPing: now, samples: [], needsState: true,
    };
    this.sessions.add(session);
    this.addresses.set(address, (this.addresses.get(address) ?? 0) + 1);
    peer.onFrame = () => session.frames.take(this.now());
    peer.onText = text => this.message(session, text);
    peer.onPong = body => {
      if (!session.ping?.body.equals(body)) return;
      session.samples.push(this.now() - session.ping.time);
      if (session.samples.length > 3) session.samples.shift();
      session.ping = undefined;
    };
    peer.onClose = () => this.detach(session);
  }

  private detach(session: Session): void {
    this.sessions.delete(session);
    const remaining = this.addresses.get(session.address)! - 1;
    if (remaining) this.addresses.set(session.address, remaining);
    else this.addresses.delete(session.address);
    const seat = session.seat;
    if (!seat) return;
    seat.session = undefined;
    seat.room.engine.setConnected(seat.id, false);
  }

  private error(session: Session, code: ErrorCode, message: string): void {
    session.peer.send(frame({ type: "error", data: { code, message } }));
  }

  private limited(session: Session, now: number): void {
    if (now - session.lastLimit < 1000) return;
    session.lastLimit = now;
    this.error(session, "rate_limited", "You’re sending messages too quickly.");
  }

  private admit(session: Session, seat: Seat): void {
    seat.session = session;
    session.seat = seat;
    const { code, engine } = seat.room;
    session.peer.send(frame({ type: "welcome", data: {
      code, playerId: seat.id, token: seat.token, state: engine.state,
    } }));
  }

  private add(session: Session, room: Room, profile: Profile): void {
    if (room.seats.size >= MATCH.maxPlayers) return this.error(session, "room_full", "That room is full.");
    const id = `p${++room.nextPlayer}`;
    const seat: Seat = { room, id, token: randomBytes(24).toString("base64url"), chats: [] };
    room.engine.addPlayer(id, profile);
    room.seats.set(id, seat);
    this.admit(session, seat);
  }

  private handshake(session: Session, packet: NonNullable<ReturnType<typeof readEnvelope>>, now: number): void {
    const { type, data } = packet;
    if (type === "list" && data === null) {
      const rooms: PublicRoom[] = [];
      for (const room of this.rooms.values()) {
        if (!room.public || ![...room.seats.values()].some(seat => seat.session)) continue;
        const { mode, mapId, phase } = room.engine.state;
        rooms.push({ code: room.code, mode, mapId, phase, players: room.seats.size, maxPlayers: MATCH.maxPlayers });
      }
      session.peer.send(frame({ type: "rooms", data: rooms }));
      return session.peer.close();
    }
    if (type === "create") {
      const options = validateCreateOptions(data);
      const map = options && Object.hasOwn(this.maps, options.mapId) && this.maps[options.mapId];
      if (!options || !map || !map.modes.includes(options.mode)) {
        return this.error(session, "bad_request", "Choose a valid profile, mode and map.");
      }
      if (this.rooms.size >= MAX_ROOMS) return this.error(session, "rooms_full", "The server is out of rooms. Try again shortly.");
      if (!this.creates.has(session.address) && this.creates.size >= MAX_CREATE_ADDRESSES) {
        return this.error(session, "rate_limited", "The server is busy creating rooms. Try again shortly.");
      }
      const recent = this.creates.get(session.address) ?? [];
      if (!useWindow(recent, now, MAX_CREATES_PER_WINDOW, CREATE_WINDOW_MS)) {
        return this.error(session, "rate_limited", "Too many rooms created. Try again shortly.");
      }
      this.creates.set(session.address, recent);
      let code: string;
      do {
        code = Array.from({ length: ROOM_CODE.length }, () => ROOM_CODE.alphabet[randomInt(ROOM_CODE.alphabet.length)]!).join("");
      } while (this.rooms.has(code));
      const engine = createMatch({ ...options, maps: this.maps, seed: randomBytes(4).readUInt32BE() });
      const room: Room = { code, public: options.public, engine, seats: new Map(), nextPlayer: 0, events: [] };
      this.rooms.set(code, room);
      return this.add(session, room, options.profile);
    }
    if ((type === "join" || type === "reconnect") && data && typeof data === "object" && "code" in data) {
      const code = roomCode(data.code);
      if (!code) return this.error(session, "bad_request", "Enter a valid four-letter room code.");
      const room = this.rooms.get(code);
      if (type === "join") {
        const options = validateJoinOptions(data);
        if (!options) return this.error(session, "bad_request", "Choose a valid pilot profile.");
        if (!room) return this.error(session, "unknown_room", "No room has that code.");
        return this.add(session, room, options.profile);
      }
      const token = "token" in data && data.token;
      const seat = typeof token === "string" && /^[\w-]{32}$/.test(token)
        ? [...(room?.seats.values() ?? [])].find(candidate => candidate.token === token) : undefined;
      if (!seat) return this.error(session, "reservation_expired", "Your reconnect reservation has expired.");
      if (seat.session) return this.error(session, "already_connected", "That pilot is still connected. Try again shortly.");
      seat.room.engine.setConnected(seat.id, true);
      return this.admit(session, seat);
    }
    this.error(session, "bad_request", "Send a create, join, reconnect or list request first.");
  }

  private message(session: Session, text: string): void {
    const now = this.now();
    const packet = readEnvelope(text);
    if (!packet) return this.error(session, "bad_request", "Invalid message.");
    const seat = session.seat;
    if (!seat) {
      if (!session.command.take(now)) return this.limited(session, now);
      return this.handshake(session, packet, now);
    }
    const { engine } = seat.room;
    const { data } = packet;
    switch (packet.type) {
      case "input": {
        if (!session.input.take(now)) return this.limited(session, now);
        const input = validateInput(data);
        if (!input) break;
        const rtt = session.samples.length ? Math.min(...session.samples) : 0;
        engine.setInput(seat.id, input, Math.min(MATCH.maxRewindMs, ONLINE_INTERPOLATION_MS + rtt));
        return;
      }
      case "command": {
        if (!session.command.take(now)) return this.limited(session, now);
        const command = validateCommand(data);
        if (!command) break;
        const { state } = engine;
        if (["start", "setMap", "setMode"].includes(command.kind) && state.hostId !== seat.id) {
          return this.error(session, "not_host", "Only the host can do that.");
        }
        engine.command(seat.id, command);
        if (command.kind === "start" && state.phase === "lobby") {
          return this.error(session, "not_ready", "At least two pilots must be connected and all guests must be ready.");
        }
        return;
      }
      case "chat": {
        if (!useWindow(seat.chats, now, CHAT.maxPerWindow, CHAT.windowMs)) return this.limited(session, now);
        const chat = validateChat(data);
        if (!chat) break;
        const { name } = engine.state.players[seat.id]!;
        return this.broadcast(seat.room, frame({ type: "chat", data: { from: seat.id, name, text: chat.text } }));
      }
      case "ping": {
        if (!session.command.take(now)) return this.limited(session, now);
        const ping = validatePing(data);
        if (!ping) break;
        return session.peer.send(frame({ type: "pong", data: ping }));
      }
      case "leave":
        if (data !== null) break;
        session.seat = undefined;
        engine.removePlayer(seat.id);
        seat.room.seats.delete(seat.id);
        if (!seat.room.seats.size) this.rooms.delete(seat.room.code);
        return session.peer.close();
    }
    this.error(session, "bad_request", "Invalid message.");
  }

  private broadcast(room: Room, packet: Buffer): void {
    for (const seat of room.seats.values()) seat.session?.peer.send(packet);
  }

  step(): void {
    const now = this.now();
    for (const session of this.sessions) {
      if (!session.seat) {
        if (now - session.opened >= HANDSHAKE_MS) session.peer.close(1008);
      } else if (session.ping) {
        if (now - session.ping.time >= PONG_TIMEOUT_MS) session.peer.abort();
      } else if (now >= session.nextPing) {
        session.ping = { body: randomBytes(8), time: now };
        session.nextPing = now + PING_MS;
        session.peer.ping(session.ping.body);
      }
    }

    const publish = ++this.ticks % (TICK_RATE / PATCH_RATE) === 0;
    if (publish) {
      for (const [address, times] of this.creates) {
        if (now - times.at(-1)! >= CREATE_WINDOW_MS) this.creates.delete(address);
      }
    }
    for (const [code, room] of this.rooms) {
      const events = room.engine.step();
      const { state } = room.engine;
      for (const id of room.seats.keys()) if (!state.players[id]) room.seats.delete(id);
      if (!room.seats.size) {
        this.rooms.delete(code);
        continue;
      }
      if (events.length) room.events.push(frame({ type: "events", data: { tick: state.tick, events } }));
      if (publish) {
        this.publish(room);
        for (const packet of room.events) this.broadcast(room, packet);
        room.events.length = 0;
      }
    }
  }

  private publish(room: Room): void {
    if (![...room.seats.values()].some(seat => seat.session)) return;
    const state = wireSnapshot(room.engine.state);
    const delta = room.previous && frame({ type: "patch", data: statePatch(room.previous, state) });
    let full: Buffer | undefined;
    for (const { session } of room.seats.values()) {
      if (!session) continue;
      if (!delta || session.needsState) {
        full ??= frame({ type: "state", data: state });
        session.peer.send(full);
        session.needsState = false;
      } else session.peer.send(delta);
    }
    room.previous = state;
  }

  close(): void {
    for (const { peer } of this.sessions) peer.abort();
    this.rooms.clear();
    this.creates.clear();
  }
}
