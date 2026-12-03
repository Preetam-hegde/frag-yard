import type { ServerMessages } from "../../../shared/src/protocol.ts";
import type { Command, GameEvent, InputFrame, MatchState } from "../../../shared/src/types.ts";

export interface ConnectionListener {
  snapshot(state: MatchState, receivedMs: number): void;
  events(events: GameEvent[]): void;
  chat(message: ServerMessages["chat"]): void;
  error(message: string): void;
}

export interface Connection {
  readonly playerId: string;
  listen(listener: ConnectionListener): void;
  sendInput(input: InputFrame): void;
  sendCommand(command: Command): void;
  sendChat(text: string): void;
  /** Local transports use the client's fixed clock. Online transports receive server patches. */
  tick(nowMs: number): void;
  close(): void;
}

/** An online transport can reclaim its seat after an unexpected disconnect. */
export interface RoomConnection extends Connection {
  readonly roomCode: string;
  reconnect(): Promise<void>;
}
