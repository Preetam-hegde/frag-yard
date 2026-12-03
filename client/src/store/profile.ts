import { NAME } from "../../../shared/src/constants.ts";
import type { Profile } from "../../../shared/src/types.ts";
import { ACHIEVEMENTS, wearable } from "./unlocks.ts";
import type { Achievement } from "./unlocks.ts";

const STORAGE = "frag-yard.profile.v1";
const DEFAULT_NAME = "Pilot";

export { ACHIEVEMENTS };
export type { Achievement };
/** Totals across matches, for the awards that take more than one. */
export interface Stats { matches: number; wins: number; kills: number; blasts: number }
export interface StoredProfile extends Profile { xp: number; achievements: Achievement[]; stats: Stats; volume: number; music: number; muted: boolean }

export const levelFor = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 250));
export const matchXp = (kills: number, won: boolean) => kills * 100 + 50 + (won ? 300 : 0);

const MOODS = ["Soggy", "Sneaky", "Wobbly", "Grumpy", "Turbo", "Dizzy", "Salty", "Fluffy", "Rusty", "Spicy", "Sleepy", "Cosmic"];
const BEASTS = ["Badger", "Waffle", "Pickle", "Otter", "Noodle", "Yeti", "Turnip", "Walrus", "Muffin", "Goose", "Toaster", "Llama"];

/** What a pilot is called until they choose for themselves. */
export function randomName(random: () => number = Math.random): string {
  const pick = (list: string[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;
  return `${pick(MOODS)} ${pick(BEASTS)}`;
}

function normalizeName(name: unknown): string {
  const clean = typeof name === "string" ? name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim() : "";
  const clipped = Array.from(clean).slice(0, NAME.max).join("").trimEnd();
  return Array.from(clipped).length >= NAME.min ? clipped : "";
}

export function cleanName(name: unknown): string {
  return normalizeName(name) || DEFAULT_NAME;
}

function clean(data: unknown, fallbackName = DEFAULT_NAME): StoredProfile {
  const saved = data && typeof data === "object" ? data as Partial<StoredProfile> : {};
  const achievements = Array.isArray(saved.achievements) ? saved.achievements.filter(
    id => typeof id === "string" && Object.hasOwn(ACHIEVEMENTS, id)) : [];
  const level = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  const count = (value: unknown) => Number.isSafeInteger(value) ? Math.max(0, value as number) : 0;
  const stats = saved.stats && typeof saved.stats === "object" ? saved.stats as Partial<Stats> : {};
  return {
    name: normalizeName(saved.name) || fallbackName, cosmetics: wearable(saved.cosmetics, achievements),
    stats: { matches: count(stats.matches), wins: count(stats.wins), kills: count(stats.kills), blasts: count(stats.blasts) },
    xp: count(saved.xp),
    volume: level(saved.volume, 0.55), music: level(saved.music, 0.4),
    muted: saved.muted === true, achievements: [...new Set(achievements)],
  };
}

export function loadProfile(): StoredProfile {
  let profile: StoredProfile;
  try { profile = clean(JSON.parse(localStorage.getItem(STORAGE) ?? "null"), ""); }
  catch { profile = clean(null, ""); }
  // first visit (or never named): hand out a name and keep it
  if (!profile.name) {
    profile.name = randomName();
    saveProfile(profile);
  }
  return profile;
}

export function saveProfile(profile: StoredProfile): void {
  try { localStorage.setItem(STORAGE, JSON.stringify(clean(profile))); }
  catch { /* The current session still works when storage is disabled. */ }
}
