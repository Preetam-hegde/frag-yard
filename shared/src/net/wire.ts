import { ROOM_CODE } from "../constants.ts";
import type { ClientMessages, CreateOptions, JoinOptions, ServerMessages } from "../protocol.ts";
import type { MatchState, PlayerState, ProjectileState } from "../types.ts";

type Messages<T> = { [K in keyof T]: { type: K; data: T[K] } }[keyof T];

export const SOCKET_PATH = "/online";
// The browser renders other players 100 ms behind the latest state.
export const ONLINE_INTERPOLATION_MS = 100;
export const HANDSHAKE_MS = 5000;

export interface PublicRoom {
  code: string;
  mode: MatchState["mode"];
  mapId: string;
  phase: MatchState["phase"];
  players: number;
  maxPlayers: number;
}

export type ClientPacket = Messages<ClientMessages & {
  create: CreateOptions;
  join: JoinOptions & { code: string };
  reconnect: { code: string; token: string };
  list: null;
  leave: null;
}>;

export type ErrorCode = ServerMessages["error"]["code"] | "room_full" | "unknown_room"
  | "rooms_full" | "reservation_expired" | "already_connected";

export interface StatePatch {
  match: Partial<Omit<MatchState, "players" | "pickups" | "projectiles">>;
  players: Record<string, PlayerPatch | null>;
  pickups?: MatchState["pickups"];
  pickupTimers?: [index: number, remainingMs: number][];
  projectiles?: ProjectileRow[];
}

// Keep this order stable. A set bit identifies the next value in the motion array.
export const PLAYER_NUMBERS = [
  "x", "y", "vx", "vy", "aim", "lastSeq", "airMs", "fuel", "noJetMs", "dropMs",
  "jumpBufferMs", "outMs", "empMs", "teleportMs", "reloadMs", "cooldownMs",
  "grenadeCooldownMs", "meleeCooldownMs", "swingMs", "burnMs", "shieldMs",
  "overdriveMs", "scannerMs", "protectedMs", "respawnMs",
] as const satisfies readonly (keyof PlayerState)[];

export interface PlayerPatch {
  fields?: Partial<PlayerState>;
  numbers?: [mask: number, ...values: number[]];
}

export type ProjectileRow = [id: number, kind: ProjectileState["kind"], bouncesLeft: number,
  owner: string, x: number, y: number, vx: number, vy: number, fuseMs: number];

export type ServerPacket = Messages<Omit<ServerMessages, "error"> & {
  error: { code: ErrorCode; message: string };
  welcome: { code: string; playerId: string; token: string; state: MatchState };
  rooms: PublicRoom[];
  state: MatchState;
  patch: StatePatch;
}>;

export function roomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^[a-z]+$/i.test(trimmed)) return null;
  const code = trimmed.toUpperCase();
  return code.length === ROOM_CODE.length && [...code].every(letter => ROOM_CODE.alphabet.includes(letter))
    ? code : null;
}

/** Parse the envelope before dispatching each payload to its validator. */
export function readEnvelope(text: string): { type: string; data: unknown } | null {
  try {
    const packet = JSON.parse(text);
    return packet && typeof packet === "object" && !Array.isArray(packet)
      && Object.keys(packet).length === 2 && Object.hasOwn(packet, "data")
      && Object.hasOwn(packet, "type") && typeof packet.type === "string" ? packet : null;
  } catch {
    return null;
  }
}

export function applyStatePatch(previous: MatchState, patch: StatePatch): MatchState {
  const players = { ...previous.players };
  for (const [id, change] of Object.entries(patch.players)) {
    if (change === null) delete players[id];
    else {
      const player = { ...players[id], ...change.fields };
      if (change.numbers) {
        const [mask, ...values] = change.numbers;
        let next = 0;
        PLAYER_NUMBERS.forEach((field, bit) => {
          if (mask & (1 << bit)) player[field] = values[next++]!;
        });
      }
      players[id] = player;
    }
  }
  let pickups = patch.pickups ?? previous.pickups;
  if (patch.pickupTimers?.length) {
    pickups = pickups.slice();
    for (const [index, availableInMs] of patch.pickupTimers) {
      pickups[index] = { ...pickups[index]!, availableInMs };
    }
  }
  const projectiles = patch.projectiles?.map(([id, kind, bouncesLeft, owner, x, y, vx, vy, fuseMs]) =>
    ({ id, kind, bouncesLeft, owner, x, y, vx, vy, fuseMs })) ?? previous.projectiles;
  return { ...previous, ...patch.match, players, pickups, projectiles };
}
