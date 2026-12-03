// Frozen contract between the engine (task A), the client (task B) and effects (task C).
import type { GunId } from "./weapons.ts";
import type { Cosmetics } from "./cosmetics.ts";

export interface Vec2 { x: number; y: number }

export type ModeId = "dm" | "tdm";
/** 0 = no team (deathmatch), 1 = red, 2 = blue. */
export type Team = 0 | 1 | 2;
export type Phase = "lobby" | "countdown" | "playing" | "ended";
export type PowerKind = "shield" | "overdrive" | "scanner" | "emp";
export type PickupKind = "health" | "grenades" | PowerKind | Exclude<GunId, "rifle">;

/** One tick of player intent. The only gameplay data a client may send. */
export interface InputFrame {
  seq: number;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  reload: boolean;
  grenade: boolean;
  melee: boolean;
  swap: boolean;
  /** With both hands full, trade the gun in hand for the one underfoot. */
  take: boolean;
  /** World aim angle in radians. 0 = right, positive = down. */
  aim: number;
}

/** Everything the movement step reads or writes. (x, y) is the bottom centre of the body. */
export interface MoveState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  jetting: boolean;
  fuel: number;
  airMs: number;
  noJetMs: number;
  dropMs: number;
  upHeld: boolean;
  /** Time left in which a buffered jump press still counts. */
  jumpBufferMs: number;
  /** True from a ground jump until the apex or release: allows jump cutting. */
  jumping: boolean;
  fuelEmpty: boolean;
  /** Time spent past a side or the top of the map; 0 when inside. */
  outMs: number;
  /** Jetpack disabled while above 0. */
  empMs: number;
  /** Teleporters ignore the body while above 0; it only counts down off a pad. */
  teleportMs: number;
}

export interface GunSlot { id: GunId; mag: number; reserve: number | null }

export interface PlayerState extends MoveState {
  id: string;
  name: string;
  cosmetics: Cosmetics;
  team: Team;
  ready: boolean;
  connected: boolean;
  aim: number;
  hp: number;
  alive: boolean;
  /** Any two guns. A player spawns with the rifle in slot 0; slot 1 may be empty. */
  slots: [GunSlot, GunSlot | null];
  active: 0 | 1;
  grenades: number;
  reloadMs: number;
  cooldownMs: number;
  grenadeCooldownMs: number;
  meleeCooldownMs: number;
  /** Greater than 0 while a blade swing is showing. */
  swingMs: number;
  burnMs: number;
  burnBy: string;
  shieldHp: number;
  shieldMs: number;
  overdriveMs: number;
  scannerMs: number;
  empCharges: number;
  protectedMs: number;
  respawnMs: number;
  kills: number;
  deaths: number;
  score: number;
  /** Last input sequence number the engine applied. Used for reconciliation. */
  lastSeq: number;
}

export interface ProjectileState {
  id: number;
  kind: "grenade" | "emp" | "rocket" | "disc";
  bouncesLeft: number;
  owner: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuseMs: number;
}

export interface PickupState {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  /** 0 when it can be collected. */
  availableInMs: number;
}

export interface MatchState {
  phase: Phase;
  /** Fixed ticks since the match began. Drives laser gates. */
  tick: number;
  mode: ModeId;
  mapId: string;
  hostId: string;
  timeLeftMs: number;
  players: Record<string, PlayerState>;
  projectiles: ProjectileState[];
  pickups: PickupState[];
  /** [red, blue] */
  teamScore: [number, number];
  /** Player id in dm, "red" or "blue" in tdm, "draw", or "" while undecided. */
  winner: string;
}

/** For a piercing gun one ray reports one entry per body crossed, then where it ended. */
export interface ShotHit { to: Vec2; hit: "none" | "wall" | "player"; victim?: string }
export type DeathCause = GunId | "grenade" | "melee" | "burn" | "fall" | "bounds" | "lasergrid";

/** One-off happenings, for sound, effects and the kill feed. State never depends on them. */
export type GameEvent =
  | { t: "shot"; by: string; gun: GunId; from: Vec2; aim: number; hits: ShotHit[] }
  | { t: "throw"; by: string; kind: "grenade" | "emp" | "rocket" | "disc"; from: Vec2; aim: number }
  | { t: "melee"; by: string; from: Vec2; aim: number; victims: string[] }
  | { t: "pad"; id: string; at: Vec2 }
  | { t: "teleport"; id: string; from: Vec2; to: Vec2 }
  | { t: "shield"; victim: string; at: Vec2; broken: boolean }
  | { t: "bounce"; at: Vec2 }
  | { t: "explosion"; at: Vec2; radius: number; kind: "grenade" | "emp" | "rocket" }
  | { t: "damage"; victim: string; by: string; amount: number; at: Vec2; headshot: boolean }
  | { t: "death"; victim: string; by: string; cause: DeathCause; at: Vec2; facing: 1 | -1 }
  | { t: "spawn"; id: string; at: Vec2 }
  | { t: "pickup"; by: string; kind: PickupKind; at: Vec2 }
  | { t: "phase"; phase: Phase };

export type Command =
  | { kind: "ready"; value: boolean }
  | { kind: "setMode"; mode: ModeId }
  | { kind: "setMap"; mapId: string }
  | { kind: "setTeam"; team: 1 | 2 }
  | { kind: "setCosmetics"; cosmetics: Cosmetics }
  | { kind: "start" };

export interface Profile { name: string; cosmetics: Cosmetics }

/**
 * The authoritative game. Task A implements `createMatch` in shared/src/match/index.ts.
 * It must run unchanged in Node (server) and in the browser (offline play).
 */
export interface MatchEngine {
  readonly state: MatchState;
  addPlayer(id: string, profile: Profile): void;
  removePlayer(id: string): void;
  setConnected(id: string, connected: boolean): void;
  setInput(id: string, input: InputFrame): void;
  command(id: string, command: Command): void;
  /** Advance by one fixed tick and return what happened. */
  step(): GameEvent[];
}

export interface MatchOptions {
  maps: Record<string, import("./map.ts").MapData>;
  mapId: string;
  mode: ModeId;
  seed: number;
  /** Allow starting with one player (offline practice and tests). */
  solo?: boolean;
}
