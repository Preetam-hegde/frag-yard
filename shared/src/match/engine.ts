import { MATCH, MOVE, TICK_MS } from "../constants.ts";
import { loadMap } from "../map.ts";
import type { GameMap, Spawn } from "../map.ts";
import { outOfBounds, stepMovement } from "../sim/movement.ts";
import { createRng } from "../sim/rng.ts";
import type { Command, GameEvent, InputFrame, MatchOptions, MatchState, ModeId, Phase, PlayerState, Profile, Team } from "../types.ts";
import { applyWeapons, edgeActions, tickCombatTimers } from "./combat.ts";
import type { CombatEdges } from "./combat.ts";
import type { Credit } from "./damage.ts";
import { applyHazards } from "./hazards.ts";
import { PositionHistory } from "./history.ts";
import { dm } from "./modes/dm.ts";
import { tdm } from "./modes/tdm.ts";
import { collectPickups, mapPickups } from "./pickups.ts";
import { countDown, spawnBody } from "./player.ts";
import { tickProjectiles } from "./projectiles.ts";
import type { ProjectileContext } from "./projectiles.ts";
import { idleInput, validateCommand, validateInput, validateProfile } from "./validate.ts";

const modes = { dm, tdm };
const INPUT_TIMEOUT_MS = 250;
const INPUTS_PER_TICK = 2;
const noEdges: CombatEdges = { swap: false, take: false, reload: false, grenade: false, melee: false };

interface Participant {
  profile: Profile;
  held: InputFrame;
  pending: InputFrame[];
  silenceMs: number;
  rewindMs: number;
  reconnectMs: number;
}

export class Engine {
  readonly state: MatchState;
  private readonly maps = new Map<string, GameMap>();
  private readonly participants = new Map<string, Participant>();
  private readonly history = new PositionHistory();
  private readonly credit = new Map<string, Credit>();
  private readonly projectileEffects: ProjectileContext["projectileEffects"] = new Map();
  private readonly random: () => number;
  private readonly solo: boolean;
  private map: GameMap;
  private phaseMs = 0;
  private projectileId = 0;
  private events: GameEvent[] = [];

  constructor(options: MatchOptions) {
    for (const [id, data] of Object.entries(options.maps)) {
      const map = loadMap(data);
      if (!map.spawns.length) throw new Error(`map ${id}: no spawns`);
      this.maps.set(id, map);
    }
    const map = this.maps.get(options.mapId);
    if (!map?.data.modes.includes(options.mode)) throw new Error("Invalid match map or mode");
    this.map = map;
    this.solo = options.solo === true;
    this.random = createRng(options.seed);
    this.state = {
      phase: "lobby", tick: 0, mapId: options.mapId, mode: options.mode, hostId: "", timeLeftMs: 0,
      players: Object.create(null), pickups: mapPickups(map), projectiles: [], teamScore: [0, 0], winner: "",
    };
  }

  addPlayer(id: string, profile: Profile): void {
    const safe = validateProfile(profile);
    if (!safe || !id || this.participants.has(id) || this.participants.size >= MATCH.maxPlayers) return;
    const team = this.state.mode === "dm" ? 0 : this.teamDifference() <= 0 ? 1 : 2;
    const player: PlayerState = {
      id, name: safe.name, cosmetics: safe.cosmetics, team, ready: false, connected: true,
      ...spawnBody(this.map.spawns[0]!, false), alive: false, kills: 0, deaths: 0, score: 0, lastSeq: -1,
    };
    this.state.players[id] = player;
    this.updateLook(player, safe);
    this.participants.set(id, {
      profile: safe, held: idleInput(), pending: [], silenceMs: 0, rewindMs: 0, reconnectMs: 0,
    });
    if (!this.state.hostId) this.state.hostId = id;
    if (this.state.phase === "playing") player.respawnMs = MATCH.respawnMs;
    else if (this.state.phase !== "ended") this.spawn(player, false);
  }

  removePlayer(id: string): void {
    if (!this.participants.delete(id)) return;
    delete this.state.players[id];
    this.history.clear(id);
    this.credit.delete(id);
    this.state.projectiles = this.state.projectiles.filter((projectile) => {
      if (projectile.owner !== id) return true;
      this.projectileEffects.delete(projectile.id);
      return false;
    });
    if (this.state.hostId === id) this.state.hostId = this.participants.keys().next().value ?? "";
    if (!this.participants.size) this.returnToLobby();
  }

  setConnected(id: string, connected: boolean): void {
    const player = this.state.players[id];
    const participant = this.participants.get(id);
    if (!player || !participant || player.connected === connected) return;
    player.connected = connected;
    participant.reconnectMs = connected ? 0 : MATCH.reconnectMs;
    participant.held = idleInput(player.lastSeq, player.aim);
    participant.pending.length = 0;
    participant.rewindMs = 0;
    participant.silenceMs = 0;
  }

  setInput(id: string, input: InputFrame, rewindMs = 0): void {
    const player = this.state.players[id];
    const participant = this.participants.get(id);
    if (!player?.connected || !participant || participant.pending.length >= INPUTS_PER_TICK) return;
    const safe = validateInput(input);
    if (!safe || safe.seq <= (participant.pending.at(-1)?.seq ?? player.lastSeq)) return;
    participant.pending.push(safe);
    participant.rewindMs = Number.isFinite(rewindMs) ? Math.max(0, Math.min(MATCH.maxRewindMs, rewindMs)) : 0;
  }

  command(id: string, command: Command): void {
    const player = this.state.players[id];
    const participant = this.participants.get(id);
    if (!player?.connected || !participant) return;
    const safe = validateCommand(command);
    if (!safe) return;
    if (safe.kind === "setCosmetics") {
      participant.profile.cosmetics = safe.cosmetics;
      this.updateLook(player, participant.profile);
      return;
    }
    if (this.state.phase !== "lobby") return;
    const host = this.state.hostId === id;
    switch (safe.kind) {
      case "ready":
        player.ready = safe.value;
        break;
      case "setTeam":
        if (this.state.mode === "tdm" && safe.team !== player.team
            && (safe.team === 1 ? this.teamDifference() < 0 : this.teamDifference() > 0)) {
          player.team = safe.team;
          this.updateLook(player, participant.profile);
          this.spawn(player, false);
        }
        break;
      case "setMap": {
        const map = this.maps.get(safe.mapId);
        if (host && map?.data.modes.length && safe.mapId !== this.state.mapId) {
          this.map = map;
          this.state.mapId = safe.mapId;
          if (map.data.modes.includes(this.state.mode)) this.resetRound(false);
          else this.setMode(map.data.modes[0]!);
        }
        break;
      }
      case "setMode":
        if (host && this.map.data.modes.includes(safe.mode) && safe.mode !== this.state.mode) this.setMode(safe.mode);
        break;
      case "start":
        if (host && this.canStart()) {
          this.phaseMs = MATCH.countdownMs;
          this.setPhase("countdown");
        }
        break;
    }
  }

  step(): GameEvent[] {
    for (const [id, participant] of this.participants) {
      if (participant.reconnectMs > 0) {
        participant.reconnectMs = countDown(participant.reconnectMs);
        if (!participant.reconnectMs) this.removePlayer(id);
      }
    }

    if (this.advancePhase()) return this.takeEvents();
    const playing = this.state.phase === "playing";
    const players = Object.values(this.state.players);
    const ctx: ProjectileContext = {
      state: this.state, map: this.map, players, mode: modes[this.state.mode], events: this.events,
      credit: this.credit, projectileEffects: this.projectileEffects, random: this.random,
      nextProjectileId: () => this.projectileId++,
    };
    if (playing) {
      this.state.tick++;
      this.state.timeLeftMs = countDown(this.state.timeLeftMs);
      for (const pickup of this.state.pickups) pickup.availableInMs = countDown(pickup.availableInMs);
      const respawning = players.filter((player) => !player.alive && player.respawnMs > 0);
      for (const player of players) if (player.alive) tickCombatTimers(ctx, player);
      for (const player of respawning) {
        player.respawnMs = countDown(player.respawnMs);
        if (!player.respawnMs) this.spawn(player, true);
      }
    }

    const takers = new Set<string>();
    for (const player of players) {
      const participant = this.participants.get(player.id)!;
      let edges = noEdges;
      if (participant.pending.length) {
        edges = { ...noEdges };
        for (const input of participant.pending) {
          for (const action of edgeActions) edges[action] ||= input[action] && !participant.held[action];
          participant.held = input;
        }
        player.lastSeq = participant.held.seq;
        participant.pending.length = 0;
        participant.silenceMs = 0;
      } else if (participant.silenceMs < INPUT_TIMEOUT_MS) {
        participant.silenceMs += TICK_MS;
        if (participant.silenceMs >= INPUT_TIMEOUT_MS - 1e-7) {
          participant.silenceMs = INPUT_TIMEOUT_MS;
          participant.held = idleInput(player.lastSeq, participant.held.aim);
          participant.rewindMs = 0;
        }
      }
      if (!player.alive || this.state.phase === "ended") continue;
      if (edges.take) takers.add(player.id);
      player.aim = participant.held.aim;
      const beforeTeleport = player.teleportMs;
      const beforeVy = player.vy;
      stepMovement(player, participant.held, this.map);
      if (beforeTeleport === 0 && player.teleportMs > 0) {
        const from = { x: this.map.width - player.x, y: player.y };
        this.events.push({ t: "teleport", id: player.id, from, to: { x: player.x, y: player.y } });
      }
      if (beforeVy !== -MOVE.padSpeed && player.vy === -MOVE.padSpeed) {
        this.events.push({ t: "pad", id: player.id, at: { x: player.x, y: player.y } });
      }
      if (playing) {
        applyHazards(ctx, player);
        if (player.alive) applyWeapons(ctx, player, participant.held, edges, this.history, participant.rewindMs);
      } else if (outOfBounds(player, this.map)) {
        this.spawn(player, false);
      }
    }

    if (playing) {
      tickProjectiles(ctx);
      collectPickups(this.state.pickups, players, this.events, takers);
      for (const player of players) this.history.record(this.state.tick, player);
      const winner = ctx.mode.winner(this.state);
      if (winner) {
        this.state.winner = winner;
        this.phaseMs = MATCH.endScreenMs;
        this.setPhase("ended");
      }
    }
    return this.takeEvents();
  }

  private takeEvents(): GameEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  private spawn(player: PlayerState, protect: boolean): void {
    this.credit.delete(player.id);
    this.history.clear(player.id);
    const players = Object.values(this.state.players);
    const spawns = modes[this.state.mode].spawnsFor(this.map.spawns, player, players);
    const enemies = players.filter((other) => other !== player && other.alive
      && modes[this.state.mode].canDamage(player, other));
    const nearest = (spawn: Spawn) => Math.min(...enemies.map((enemy) => (spawn.x - enemy.x) ** 2 + (spawn.y - enemy.y) ** 2));
    let bestDistance = -1;
    let choices: Spawn[] = [];
    for (const spawn of spawns) {
      const distance = nearest(spawn);
      if (distance > bestDistance) {
        bestDistance = distance;
        choices = [spawn];
      } else if (distance === bestDistance) {
        choices.push(spawn);
      }
    }
    const chosen = choices[Math.floor(this.random() * choices.length)]!;
    Object.assign(player, spawnBody(chosen, protect));
    if (protect) {
      const participant = this.participants.get(player.id)!;
      player.lastSeq = participant.pending.at(-1)?.seq ?? player.lastSeq;
      participant.held = idleInput(player.lastSeq);
      participant.pending.length = 0;
      participant.silenceMs = 0;
      participant.rewindMs = 0;
    }
    this.events.push({ t: "spawn", id: player.id, at: { x: player.x, y: player.y } });
  }

  private teamDifference(): number {
    let difference = 0;
    for (const player of Object.values(this.state.players)) {
      if (player.team === 1) difference++;
      else if (player.team === 2) difference--;
    }
    return difference;
  }

  private updateLook(player: PlayerState, profile: Profile): void {
    const suit = player.team === 0 ? profile.cosmetics.suit : player.team === 1 ? "red" : "blue";
    player.cosmetics = { ...profile.cosmetics, suit };
  }

  private setMode(mode: ModeId): void {
    this.state.mode = mode;
    let team: Team = mode === "dm" ? 0 : 1;
    for (const [id, participant] of this.participants) {
      const player = this.state.players[id]!;
      player.team = team;
      if (team > 0) team = team === 1 ? 2 : 1;
      this.updateLook(player, participant.profile);
    }
    this.resetRound(false);
  }

  private canStart(): boolean {
    const players = Object.values(this.state.players);
    return players.length >= (this.solo ? 1 : MATCH.minPlayers)
      && players.every((player) => player.connected && (player.id === this.state.hostId || player.ready));
  }

  private setPhase(phase: Phase): void {
    if (this.state.phase === phase) return;
    this.state.phase = phase;
    this.events.push({ t: "phase", phase });
  }

  private advancePhase(): boolean {
    if (this.state.phase === "countdown") {
      if (!this.canStart()) {
        this.returnToLobby();
        return false;
      }
      this.phaseMs = countDown(this.phaseMs);
      if (!this.phaseMs) {
        this.resetRound(true);
        this.setPhase("playing");
        return true;
      }
    } else if (this.state.phase === "ended") {
      this.phaseMs = countDown(this.phaseMs);
      if (!this.phaseMs) this.returnToLobby();
    }
    return false;
  }

  private resetRound(playing: boolean): void {
    const players = Object.values(this.state.players);
    this.state.tick = 0;
    this.state.projectiles = [];
    this.state.pickups = mapPickups(this.map);
    this.state.teamScore = [0, 0];
    this.state.winner = "";
    this.state.timeLeftMs = playing ? MATCH[this.state.mode].timeLimitMs : 0;
    this.history.clear();
    this.credit.clear();
    this.projectileEffects.clear();
    for (const player of players) {
      player.alive = false;
      player.kills = player.deaths = player.score = 0;
    }
    for (const player of players) this.spawn(player, playing);
  }

  private returnToLobby(): void {
    this.phaseMs = 0;
    for (const player of Object.values(this.state.players)) player.ready = false;
    this.resetRound(false);
    this.setPhase("lobby");
  }
}
