// Frozen contract: what crosses the network. Server (task A) and client (task B) both follow it.
import type { Command, GameEvent, InputFrame, ModeId, Profile } from "./types.ts";

export const ROOM_NAME = "match";

export interface CreateOptions { profile: Profile; mode: ModeId; mapId: string; public: boolean }
export interface JoinOptions { profile: Profile }

/** Client to server message types and payloads. */
export interface ClientMessages {
  input: InputFrame;
  command: Command;
  chat: { text: string };
  ping: { sent: number };
}

/** Server to client message types and payloads. Match state itself is synced by Colyseus. */
export interface ServerMessages {
  events: { tick: number; events: GameEvent[] };
  chat: { from: string; name: string; text: string };
  pong: { sent: number };
  error: { code: "not_host" | "not_ready" | "bad_request" | "rate_limited"; message: string };
}
