import { GUNS, isGunId } from "../../../shared/src/weapons.ts";
import type { GameEvent, MatchState } from "../../../shared/src/types.ts";
import { ACHIEVEMENTS, levelFor, matchXp, saveProfile } from "./profile.ts";
import type { Achievement, StoredProfile } from "./profile.ts";
import type { Announcement } from "../fx/types.ts";

export class MatchProgress {
  private killsAt: number[] = [];
  private matchKills = 0;
  private headshots = 0;
  private firstKill = false;
  private awarded = false;

  constructor(
    profile: StoredProfile,
    playerId: string,
    announce: (message: Announcement) => void,
  ) {
    this.profile = profile;
    this.playerId = playerId;
    this.announce = announce;
  }

  private readonly profile: StoredProfile;
  private readonly playerId: string;
  private readonly announce: (message: Announcement) => void;

  private unlock(id: Achievement): void {
    if (this.profile.achievements.includes(id)) return;
    this.profile.achievements.push(id);
    saveProfile(this.profile);
    this.announce({ kind: "achievement", ...ACHIEVEMENTS[id] });
  }

  event(event: GameEvent, time: number): void {
    if (event.t === "phase" && event.phase === "countdown") {
      this.killsAt = [];
      this.headshots = 0;
      this.firstKill = false;
      this.awarded = false;
      this.matchKills = 0;
    }
    if (event.t === "damage" && event.by === this.playerId && event.victim !== this.playerId && event.headshot) {
      if (++this.headshots >= 3) this.unlock("headhunter");
    }
    if (event.t !== "death" || !event.by || event.by === event.victim) return;
    const first = !this.firstKill;
    this.firstKill = true;
    if (event.by !== this.playerId) return;
    if (first) this.unlock("firstBlood");
    this.killsAt = this.killsAt.filter(at => time - at <= 8000);
    this.killsAt.push(time);
    if (this.killsAt.length >= 3) this.unlock("tripleKill");
    const stats = this.profile.stats;
    stats.kills++;
    const gun = isGunId(event.cause) ? GUNS[event.cause] : undefined;
    if (event.cause === "grenade" || (gun?.kind === "projectile" && gun.projectile !== "disc")) stats.blasts++;
    if (event.cause === "melee") this.unlock("bladeRunner");
    if (++this.matchKills >= 10) this.unlock("rampage");
    if (stats.blasts >= 5) this.unlock("demolition");
    if (stats.kills >= 50) this.unlock("fragger");
    saveProfile(this.profile);
  }

  complete(state: MatchState): { won: boolean; earned: number } | undefined {
    const player = state.players[this.playerId];
    if (this.awarded || state.phase !== "ended" || !player) return;
    this.awarded = true;
    const won = state.mode === "dm" ? state.winner === player.id : state.winner === (player.team === 1 ? "red" : "blue");
    const oldLevel = levelFor(this.profile.xp);
    const earned = matchXp(player.kills, won);
    this.profile.xp += earned;
    this.profile.stats.matches++;
    if (won) this.profile.stats.wins++;
    saveProfile(this.profile);
    if (won && player.deaths === 0) this.unlock("untouchable");
    if (this.profile.stats.matches >= 3) this.unlock("regular");
    if (this.profile.stats.wins >= 5) this.unlock("champion");
    const level = levelFor(this.profile.xp);
    if (level >= 8) this.unlock("legend");
    if (level > oldLevel) this.announce({ kind: "levelUp", level });
    return { won, earned };
  }
}
