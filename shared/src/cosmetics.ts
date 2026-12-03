// Frozen contract. Choices must match assets/character/rig.json (a test checks this).

export const COSMETIC_CHOICES = {
  suit: ["orange", "blue", "green", "red", "purple", "black", "hazard", "skeleton", "hawaiian"],
  helmet: ["white", "yellow", "steel", "pink", "charcoal", "bucket", "pumpkin", "tv", "bubble"],
  visor: ["violet", "cyan", "red", "lime", "gold", "heart", "monocle"],
  pack: ["tan", "steel", "rust", "gold"],
  hat: ["none", "antenna", "crown", "horns", "mohawk", "cap", "halo", "propeller", "flame", "duck",
    "tophat", "party", "plunger"],
} as const;

export type CosmeticSlot = keyof typeof COSMETIC_CHOICES;
export type Cosmetics = { [K in CosmeticSlot]: (typeof COSMETIC_CHOICES)[K][number] };

export const DEFAULT_COSMETICS: Cosmetics = {
  suit: "orange", helmet: "white", visor: "violet", pack: "tan", hat: "none",
};

/** Returns a safe copy: unknown or missing values fall back to the default. Never throws. */
export function sanitizeCosmetics(input: unknown): Cosmetics {
  const source = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const out: Record<string, string> = { ...DEFAULT_COSMETICS };
  for (const slot of Object.keys(COSMETIC_CHOICES) as CosmeticSlot[]) {
    const value = source[slot];
    if (typeof value === "string" && (COSMETIC_CHOICES[slot] as readonly string[]).includes(value)) out[slot] = value;
  }
  return out as Cosmetics;
}
