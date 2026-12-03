// Which avatar items are free and which are earned. About half are free; the standout ones need an award.
import { COSMETIC_CHOICES, DEFAULT_COSMETICS, sanitizeCosmetics } from "../../../shared/src/cosmetics.ts";
import type { CosmeticSlot, Cosmetics } from "../../../shared/src/cosmetics.ts";

export const ACHIEVEMENTS = {
  firstBlood: { title: "First Blood", text: "Make the first kill in a match." },
  tripleKill: { title: "Triple Kill", text: "Get three kills within eight seconds." },
  headhunter: { title: "Headhunter", text: "Land three headshots in a match." },
  untouchable: { title: "Untouchable", text: "Win a match without dying." },
  regular: { title: "Regular", text: "Finish 3 matches." },
  bladeRunner: { title: "Up Close", text: "Get a kill with the blade." },
  demolition: { title: "Demolition", text: "Get 5 kills with rockets or grenades." },
  fragger: { title: "Fifty Frags", text: "Get 50 kills in total." },
  rampage: { title: "Rampage", text: "Get 10 kills in one match." },
  champion: { title: "Champion", text: "Win 5 matches." },
  legend: { title: "Legend", text: "Reach level 8." },
};

export type Achievement = keyof typeof ACHIEVEMENTS;

const LOCKS: { [S in CosmeticSlot]?: Partial<Record<Cosmetics[S], Achievement>> } = {
  suit: { red: "fragger", purple: "bladeRunner", black: "champion", skeleton: "rampage", hawaiian: "regular" },
  helmet: { pink: "demolition", charcoal: "champion", pumpkin: "tripleKill", tv: "legend" },
  visor: { red: "headhunter", gold: "rampage", heart: "firstBlood" },
  pack: { rust: "regular", gold: "legend" },
  hat: { mohawk: "firstBlood", horns: "tripleKill", crown: "untouchable", halo: "untouchable", flame: "rampage",
    duck: "fragger", tophat: "champion" },
};

// What the avatar screen calls each choice. Choices without an entry use their own name.
const NAMES: { [S in CosmeticSlot]?: Partial<Record<Cosmetics[S], string>> } = {
  suit: { orange: "Trooper", blue: "Racer", green: "Camo", red: "Knight", purple: "Wizard", black: "Tuxedo", hawaiian: "Holiday" },
  helmet: { white: "Classic", yellow: "Hard hat", steel: "Knight", pink: "Bunny", charcoal: "Ninja", tv: "Telly", bubble: "Fishbowl" },
  visor: { violet: "Classic", cyan: "Wide", red: "Cyclops", lime: "Goggles", gold: "Shades" },
  hat: { tophat: "Top hat", party: "Party cone", duck: "Rubber duck" },
};

export function itemName(slot: CosmeticSlot, choice: string): string {
  return (NAMES[slot] as Record<string, string> | undefined)?.[choice] ?? choice[0]!.toUpperCase() + choice.slice(1);
}

/** The award an item needs, or undefined when it is free. */
export function lockFor(slot: CosmeticSlot, choice: string): Achievement | undefined {
  return (LOCKS[slot] as Record<string, Achievement> | undefined)?.[choice];
}

export function owns(achievements: readonly Achievement[], slot: CosmeticSlot, choice: string): boolean {
  const needed = lockFor(slot, choice);
  return !needed || achievements.includes(needed);
}

/** A safe look made only of items this pilot has earned. */
export function wearable(input: unknown, achievements: readonly Achievement[]): Cosmetics {
  const look: Record<string, string> = sanitizeCosmetics(input);
  for (const slot of Object.keys(COSMETIC_CHOICES) as CosmeticSlot[]) {
    if (!owns(achievements, slot, look[slot]!)) look[slot] = DEFAULT_COSMETICS[slot];
  }
  return look as Cosmetics;
}
