import { CHAT, MATCH, PATCH_RATE, TICK_RATE } from "../../../shared/src/constants.ts";
import { DEFAULT_COSMETICS } from "../../../shared/src/cosmetics.ts";
import { loadMap } from "../../../shared/src/map.ts";
import { createMatch } from "../../../shared/src/match/index.ts";
import type { RewindMatchEngine } from "../../../shared/src/match/index.ts";
import type { ServerMessages } from "../../../shared/src/protocol.ts";
import type { Command, GameEvent, InputFrame, MatchOptions, MatchState, Profile } from "../../../shared/src/types.ts";
import { INTERPOLATION_MS } from "../game/interpolate.ts";
import { Bot } from "./bots.ts";
import type { Connection, ConnectionListener } from "./connection.ts";

interface InputPacket { at: number; input: InputFrame }
interface StatePacket { at: number; state?: MatchState; events: GameEvent[] }

export class LocalConnection implements Connection {
  readonly playerId = "local";
  private readonly engine: RewindMatchEngine;
  private readonly options: MatchOptions;
  private readonly halfLag: number;
  private readonly bots = new Map<string, Bot>();
  private readonly inputs: InputPacket[] = [];
  private readonly patches: StatePacket[] = [];
  private readonly chats: number[] = [];
  private map: ReturnType<typeof loadMap>;
  private now = 0;
  private ticks = 0;
  private listener?: ConnectionListener;
  private dirty = false;

  constructor(options: MatchOptions, profile: Profile, bots: number, lag = 0) {
    this.options = options;
    this.engine = createMatch({ ...options, solo: true });
    this.map = loadMap(options.maps[options.mapId]);
    this.halfLag = lag / 2;
    this.engine.addPlayer(this.playerId, profile);
    for (let i = 1; i <= Math.max(1, Math.min(bots, MATCH.maxPlayers - 1)); i++) {
      const id = `bot-${i}`;
      this.bots.set(id, new Bot(i));
      this.engine.addPlayer(id, { name: `Bot ${i}`, cosmetics: DEFAULT_COSMETICS });
      this.engine.command(id, { kind: "ready", value: true });
    }
  }

  listen(listener: ConnectionListener): void {
    this.listener = listener;
    listener.snapshot(structuredClone(this.engine.state), this.now);
  }

  sendInput(input: InputFrame): void { this.inputs.push({ at: this.now + this.halfLag, input }); }

  sendCommand(command: Command): void {
    this.engine.command(this.playerId, command);
    this.dirty = true;
  }

  sendChat(text: string): void {
    text = Array.from(text.trim()).slice(0, CHAT.maxLength).join("");
    if (!text) return;
    while (this.chats.length && this.now - this.chats[0] >= CHAT.windowMs) this.chats.shift();
    if (this.chats.length >= CHAT.maxPerWindow) {
      this.listener?.error("You’re sending messages too quickly.");
      return;
    }
    this.chats.push(this.now);
    const message: ServerMessages["chat"] = { from: this.playerId, name: this.engine.state.players[this.playerId].name, text };
    this.listener?.chat(message);
  }

  tick(now: number): void {
    this.now = now;
    const rewind = INTERPOLATION_MS + this.halfLag * 2;
    while (this.inputs.length && this.inputs[0].at <= now) {
      this.engine.setInput(this.playerId, this.inputs.shift()!.input, rewind);
    }
    const state = this.engine.state;
    if (this.map.data.id !== state.mapId) this.map = loadMap(this.options.maps[state.mapId]);
    if (state.phase === "lobby") {
      for (const id of this.bots.keys()) {
        if (!state.players[id]?.ready) this.engine.command(id, { kind: "ready", value: true });
      }
    }
    if (state.phase === "playing") {
      const players = Object.values(state.players);
      for (const [id, bot] of this.bots) {
        const player = state.players[id];
        if (player?.alive) this.engine.setInput(id, bot.frame(player, players, this.map, this.ticks + 1));
      }
    }

    const events = this.engine.step();
    const urgent = events.some(e => e.t === "phase" || e.t === "spawn" || e.t === "death");
    const patch = ++this.ticks % (TICK_RATE / PATCH_RATE) === 0 || urgent || this.dirty;
    this.dirty = false;
    if (patch || events.length) this.patches.push({
      at: now + this.halfLag, state: patch ? structuredClone(state) : undefined, events,
    });
    while (this.patches.length && this.patches[0].at <= now) {
      const packet = this.patches.shift()!;
      if (packet.state) this.listener?.snapshot(packet.state, packet.at);
      if (packet.events.length) this.listener?.events(packet.events);
    }
  }

  close(): void {
    this.listener = undefined;
    this.patches.length = this.inputs.length = 0;
  }
}
