// Shared weapon data and balance. See docs/GUNS.md.

export type ProjectileBehaviour = "rocket" | "disc" | "grenade";
type ShotSound = "rifle" | "smg" | "shotgun" | "sniper" | "laser" | "flamer" | "lob" | "rocket" | "frisbee";

interface GunStats {
  /** Damage per pellet, rocket direct hit, disc hit or grenade-style blast. */
  damage: number;
  pellets: number;
  fireMs: number;
  magazine: number;
  /** Spare rounds when picked up. null means unlimited. */
  reserve: number | null;
  reloadMs: number;
  /** Total cone angle in radians. */
  spread: number;
  range: number;
  /** Distance from shoulder to muzzle. Matches assets/character/rig.json. */
  muzzle: number;
  /** A unique map symbol for every gun pickup. The starting rifle has none. */
  marker?: string;
  name?: string;
  pickupName?: string;
  pickupColor?: string;
  previewColor?: string;
  pickupBeam?: boolean;
  sound?: ShotSound;
  muzzleFx?: "muzzlePistol" | "muzzleSmg" | "muzzleShotgun" | "flame" | "none";
  tracer?: "gold" | "orange" | "beam";
  tracerSeconds?: number;
  guide?: { joke?: string; note?: string };
  bot?: { minRange?: number; leadSpeed?: number };
}

type GunDefinition = GunStats & (
  | { kind: "hitscan"; pierce?: boolean; burnMs?: number }
  | { kind: "projectile"; projectile: ProjectileBehaviour }
);

// Stats and optional presentation overrides. See docs/GUNS.md.
const gunStats = {
  rifle: {
    kind: "hitscan", damage: 12, pellets: 1, fireMs: 125, magazine: 30, reserve: null,
    reloadMs: 1500, spread: 0.035, range: 520, muzzle: 23,
    guide: { joke: "The one you are born with. Dependable and slightly boring." },
  },
  smg: {
    kind: "hitscan", marker: "4", damage: 8, pellets: 1, fireMs: 70, magazine: 40, reserve: 120,
    reloadMs: 1400, spread: 0.12, range: 340, muzzle: 16,
    name: "SMG", previewColor: "#f0f096", sound: "smg", muzzleFx: "muzzleSmg",
    guide: { joke: "Sprays opinions at close range.", note: "Fires very fast" },
  },
  shotgun: {
    kind: "hitscan", marker: "1", damage: 9, pellets: 7, fireMs: 900, magazine: 6, reserve: 18,
    reloadMs: 2000, spread: 0.21, range: 220, muzzle: 25,
    previewColor: "#facd3c", sound: "shotgun", muzzleFx: "muzzleShotgun", tracer: "orange",
    guide: { joke: "Settles arguments in small rooms.", note: "Short range" },
  },
  sniper: {
    kind: "hitscan", marker: "2", damage: 70, pellets: 1, fireMs: 1250, magazine: 4, reserve: 8,
    reloadMs: 2200, spread: 0, range: 900, muzzle: 31,
    pickupColor: "#ff8a3d", previewColor: "#cd69f0", pickupBeam: true, sound: "sniper", tracerSeconds: 0.2,
    guide: { joke: "For people who enjoy waiting.", note: "Longest range" },
  },
  rocket: {
    kind: "projectile", projectile: "rocket", marker: "3", damage: 40, pellets: 1, fireMs: 1100,
    magazine: 1, reserve: 4, reloadMs: 1800, spread: 0, range: 900, muzzle: 26,
    name: "Rocket launcher", pickupName: "ROCKET", pickupColor: "#ff8a3d", previewColor: "#ff7814",
    pickupBeam: true, muzzleFx: "muzzleShotgun", guide: { joke: "Do not stand next to your own mail." },
  },
  laser: {
    kind: "hitscan", pierce: true, marker: "5", damage: 7, pellets: 1, fireMs: 90, magazine: 50, reserve: 100,
    reloadMs: 1800, spread: 0, range: 600, muzzle: 27,
    pickupColor: "#7ff0ff", previewColor: "#3cf0ff", sound: "laser", muzzleFx: "none", tracer: "beam",
    guide: { joke: "Goes through everyone in a queue." },
  },
  flamer: {
    kind: "hitscan", burnMs: 1500, marker: "6", damage: 3, pellets: 3, fireMs: 80, magazine: 60, reserve: 120,
    reloadMs: 2200, spread: 0.45, range: 96, muzzle: 24,
    pickupColor: "#ff8a3d", previewColor: "#ff3c8c", sound: "flamer", muzzleFx: "flame",
    guide: { joke: "Warm hugs from very close." },
  },
  disc: {
    kind: "projectile", projectile: "disc", marker: "7", damage: 45, pellets: 1, fireMs: 600, magazine: 5,
    reserve: 10, reloadMs: 1700, spread: 0, range: 900, muzzle: 22,
    name: "Ricochet disc", pickupName: "DISC", pickupColor: "#7ff0ff", previewColor: "#aabed2",
    guide: { joke: "Comes back. Sometimes for you." },
  },
} satisfies Record<string, GunDefinition>;

export type GunId = keyof typeof gunStats;
export type Gun = GunDefinition & {
  id: GunId;
  name: string;
  pickupName: string;
  pickupColor: string;
  sound: ShotSound;
  muzzleFx: NonNullable<GunStats["muzzleFx"]>;
};
export type ProjectileGun = Extract<Gun, { kind: "projectile" }>;

type GunCatalog = { [Id in GunId]: Extract<Gun, { kind: (typeof gunStats)[Id]["kind"] }> & { id: Id } };

export const GUNS = Object.fromEntries(
  (Object.entries(gunStats) as [GunId, GunDefinition][]).map(([id, stats]): [GunId, Gun] => {
    const name = stats.name ?? id.replace(/(^|-)([a-z])/g, (_, prefix, letter) => (prefix ? " " : "") + letter.toUpperCase());
    return [id, {
      ...stats, id, name, pickupName: stats.pickupName ?? name.toUpperCase(),
      pickupColor: stats.pickupColor ?? "#ffc53d",
      sound: stats.sound ?? (stats.kind === "projectile" ? "lob" : "rifle"),
      muzzleFx: stats.muzzleFx ?? "muzzlePistol",
    }];
  }),
) as GunCatalog;

export function isGunId(id: string): id is GunId {
  return Object.hasOwn(GUNS, id);
}

export const ROCKET = { speed: 420, splashRadius: 64, splashDamage: 80, knockback: 360 } as const;

/** Fire: damage over time, credited to whoever lit it. Does not stack; a new hit restarts it. */
export const BURN = { damagePerSecond: 8 } as const;

/** Ricochet disc: bounces off solid tiles; after the first bounce it can hit its owner too. */
export const DISC = { speed: 360, bounces: 4, lifeMs: 3000, radius: 4 } as const;

/** Energy blade, always carried. A swing hits every enemy in the arc, walls block it. */
export const MELEE = {
  damage: 55,
  /** Reach from the shoulder. */
  range: 34,
  /** Total arc around the aim angle, radians. */
  arc: 2.1,
  cooldownMs: 550,
  swingMs: 180,
  knockback: 260,
  /** A swing destroys enemy discs and grenades it touches. */
  deflects: true,
} as const;

export const GRENADE = {
  start: 3,
  max: 3,
  cooldownMs: 800,
  speed: 380,
  gravity: 720,
  bounce: 0.5,
  fuseMs: 2000,
  radius: 56,
  damage: 90,
  knockback: 320,
} as const;

/** Hits in the top part of the body do more damage (hitscan only). */
export const HEADSHOT = { height: 10, multiplier: 1.5 } as const;
/** Fraction of explosion damage a player takes from their own blast. */
export const SELF_DAMAGE = 0.5;

export const HEALTH_PICKUP = { heal: 50, respawnMs: 15000 } as const;
export const WEAPON_PICKUP_RESPAWN_MS = 20000;
export const GRENADE_PICKUP_RESPAWN_MS = 20000;
