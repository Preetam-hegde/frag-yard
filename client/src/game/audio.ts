import { GUNS } from "../../../shared/src/weapons.ts";
import type { GameEvent } from "../../../shared/src/types.ts";
import type { StoredProfile } from "../store/profile.ts";
import { musicBox } from "./music.ts";
import type { TrackName } from "./music.ts";
import { SOUNDS } from "./sounds.ts";
import type { SoundName } from "./sounds.ts";
import { synth } from "./synth.ts";

export interface Cue {
  sound: SoundName;
  /** 0..1 on top of the player's volume; other pilots' noise sits behind your own. */
  level: number;
  /** Heard wherever it happens, because it is about you or the whole match. */
  always?: boolean;
}

/** Which noise an event makes for the pilot `local`, if any. */
export function cueFor(event: GameEvent, local: string): Cue | undefined {
  const mine = (id: string) => id === local;
  const cue = (sound: SoundName, own: boolean): Cue => ({ sound, level: own ? 1 : 0.5, always: own });
  switch (event.t) {
    case "shot": return cue(GUNS[event.gun].sound, mine(event.by));
    case "throw": return cue(event.kind === "rocket" ? "rocket" : event.kind === "disc" ? "frisbee" : "lob", mine(event.by));
    case "melee": return cue(event.victims.length ? "bonk" : "swish", mine(event.by) || event.victims.includes(local));
    case "pad": return cue("boing", mine(event.id));
    case "teleport": return cue("bloop", mine(event.id));
    case "shield": return cue(event.broken ? "smash" : "ding", mine(event.victim));
    case "bounce": return { sound: "tink", level: 0.6 };
    case "explosion": return { sound: event.kind === "emp" ? "zap" : "kaboom", level: 0.9 };
    case "damage":
      if (mine(event.victim)) return cue("ouch", true);
      return mine(event.by) ? cue(event.headshot ? "headshot" : "tick", true) : undefined;
    case "death":
      if (mine(event.victim)) return cue(event.cause === "fall" || event.cause === "bounds" ? "plummet" : "trombone", true);
      return mine(event.by) ? cue("honk", true) : cue("squeak", false);
    case "spawn": return mine(event.id) ? cue("hello", true) : undefined;
    case "pickup": return cue(event.kind === "health" ? "gulp"
      : event.kind === "shield" || event.kind === "overdrive" || event.kind === "scanner" || event.kind === "emp" ? "sparkle"
        : "chaching", mine(event.by));
    case "phase":
      if (event.phase === "countdown") return cue("drumroll", true);
      if (event.phase === "playing") return cue("airhorn", true);
      return event.phase === "ended" ? cue("fanfare", true) : undefined;
  }
}

/** The shortest time between two plays of the same sound, in seconds. */
const gaps: Partial<Record<SoundName, number>> = { tick: 0.07, ouch: 0.3, squeak: 0.15, tink: 0.09, kaboom: 0.1, flamer: 0.1 };

export class GameAudio {
  private context?: AudioContext;
  private effects?: GainNode;
  private tunes?: GainNode;
  private box?: ReturnType<typeof musicBox>;
  private track: TrackName | null = "menu";
  private played = new Map<string, number>();
  private readonly profile: StoredProfile;

  constructor(profile: StoredProfile) { this.profile = profile; }

  /** Browsers only start sound after a tap or a key press, so this runs on the first of those. */
  async unlock(): Promise<void> {
    try {
      if (!this.context) {
        const context = new AudioContext();
        const limit = context.createDynamicsCompressor();
        limit.connect(context.destination);
        this.effects = context.createGain();
        this.tunes = context.createGain();
        this.effects.connect(limit);
        this.tunes.connect(limit);
        this.box = musicBox(context, this.tunes);
        this.context = context;
      }
      if (this.context.state === "suspended" && !globalThis.document?.hidden) await this.context.resume();
      this.refresh();
    } catch { /* Audio is optional when the browser disallows it. */ }
  }

  /** Apply the volume and mute settings. */
  refresh(): void {
    if (!this.effects || !this.tunes) return;
    const { muted, volume, music } = this.profile;
    this.effects.gain.value = muted ? 0 : volume;
    this.tunes.gain.value = muted ? 0 : music * 0.6;
    this.box?.play(muted || !music ? null : this.track);
  }

  music(track: TrackName | null): void {
    this.track = track;
    this.refresh();
  }

  /** A hidden tab goes quiet. */
  hide(hidden: boolean): void {
    void (hidden ? this.context?.suspend() : this.context?.resume())?.catch(() => {});
  }

  event(event: GameEvent, local: string, nearby: boolean): void {
    const context = this.context;
    if (!context || !this.effects || context.state !== "running" || this.profile.muted || !this.profile.volume) return;
    const cue = cueFor(event, local);
    if (!cue || !nearby && !cue.always) return;
    const time = context.currentTime;
    const key = `${cue.sound}:${cue.level}`;
    if (time - (this.played.get(key) ?? -1) < (gaps[cue.sound] ?? 0.05)) return;
    this.played.set(key, time);
    const gain = context.createGain();
    gain.gain.value = cue.level;
    gain.connect(this.effects);
    // a touch of random pitch stops repeats sounding like a machine
    SOUNDS[cue.sound](synth(context, gain, time, 0.94 + Math.random() * 0.12));
  }
}
