// Bakes repeated pixelfx effects into sprite sheets with our palette, and copies the pixelfx sources
// the game runs live. Needs the pixelfx copy in vendor/pixelfx.
// Usage: node tools/build_fx.mjs
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RAMPS } from "../shared/src/theme.ts";
import { POWER } from "../shared/src/constants.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const vendor = join(root, "vendor/pixelfx");
const out = join(root, "assets/fx");
const live = join(root, "client/src/fx/pixelfx");
const { loadEffect, renderFrames } = await import(join(vendor, "tools/lib/fxlib.mjs"));
const { encodePNG } = await import(join(vendor, "tools/lib/png.mjs"));
const commit = readFileSync(join(vendor, "COMMIT"), "utf8").trim();

// The shield bubble without its seal and pool of light on the floor: pilots wear it mid-air too.
const quiet = join(vendor, "src/fx/holy/zz-quiet-shield.js");
const FLOOR = /^ *(oval\(p, 0, 0, rf,|for \(let i = -2; i <= 2; i\+\+\) p\.glow\()[^\n]*\n/gm;
const shield = readFileSync(join(vendor, "src/fx/holy/divine-shield.js"), "utf8");
if (shield.match(FLOOR)?.length !== 3) throw new Error("divine-shield: pixelfx changed, update this patch");
writeFileSync(quiet, shield.replace(FLOOR, ""));

// The loot beam without the sword lying in it: the game lays its own gun there.
const bare = join(vendor, "src/fx/pickups/zz-bare-beam.js");
const SWORD = /^ *(blobShadow\(p, OX|sword\(p, C, ph\);)[^\n]*\n/gm;
const beam = readFileSync(join(vendor, "src/fx/pickups/loot-beam.js"), "utf8");
if (beam.match(SWORD)?.length !== 2) throw new Error("loot-beam: pixelfx changed, update this patch");
writeFileSync(bare, beam.replace(SWORD, ""));

// anchor: the point of the effect (local pixels) the game positions. crop: [x0, y0, x1, y1] local.
// from/to: seconds kept. fade: pixels over which the top of the crop dies away.
const SHEETS = {
  muzzlePistol: { id: "projectiles/muzzle-pistol", to: 0.14, anchor: [0, -26], crop: [-30, -50, 50, -4] },
  muzzleSmg: { id: "projectiles/muzzle-smg", to: 0.1, anchor: [0, -26], crop: [-30, -50, 54, -4] },
  muzzleShotgun: { id: "projectiles/muzzle-shotgun", to: 0.3, anchor: [0, -26], crop: [-30, -66, 110, 2] },
  hitSpark: { id: "impacts/hit-spark", to: 0.35, anchor: [0, -20] },
  bulletImpact: { id: "impacts/bullet-impact", to: 0.45, anchor: [0, -24] },
  ricochet: { id: "impacts/ricochet", from: 0.08, to: 0.45, anchor: [4, -6] },
  shieldBreak: { id: "impacts/shield-block", ramp: "cyan", to: 0.9, anchor: [16, -26] },
  smallExplosion: { id: "explosions/small-explosion", to: 0.9, anchor: [0, -18] },
  // from the blast: the lob before it is drawn by the game's own projectile
  grenadeExplosion: { id: "explosions/grenade", from: 1.62, to: 2.6, anchor: [0, -18] },
  empBlast: { id: "scifi/emp-blast", ramp: "cyan", options: { radius: POWER.emp.radius }, margin: 64, from: 0.42, to: 1.8, anchor: [0, -24] },
  rocket: { id: "projectiles/rocket", anchor: [0, 0], crop: [-96, -24, 36, 24] },
  disc: { id: "projectiles/energy-disc", ramp: "cyan", options: { size: 6, teeth: 8 }, anchor: [0, 0], crop: [-40, -18, 14, 18] },
  flamethrower: { id: "fire/flamethrower", options: { reach: 92 }, anchor: [0, 0] },
  jetFlame: { id: "scifi/jetpack", options: { length: 14 }, anchor: [8, 0], crop: [0, 0, 26, 66] },
  collect: { id: "pickups/collect-burst", ramp: "gold", to: 1.0, anchor: [0, -30] },
  collectViolet: { id: "pickups/collect-burst", ramp: "violet", to: 0.8, anchor: [0, -30] },
  padDust: { id: "spawn/poof", to: 0.9, anchor: [0, -14] },
  teleporter: { id: "scifi/teleporter-pad", ramp: "violet", anchor: [0, 0] },
  // what lies on the map: the pixelfx pickups, and a beam of light under the heavy guns
  lootHealth: { id: "pickups/heart-pickup", anchor: [0, 0] },
  lootShield: { id: "pickups/gem-spin", ramp: "cyan", anchor: [0, 0] },
  lootOverdrive: { id: "pickups/power-star", anchor: [0, 0] },
  lootScanner: { id: "pickups/xp-orb", anchor: [0, 0] },
  lootEmp: { id: "pickups/potion", anchor: [0, 0] },
  lootBeam: { id: "pickups/zz-bare-beam", ramp: "gold", anchor: [0, 0], crop: [-26, -72, 26, 8], fade: 40 },
  // arena wildlife
  bat: { id: "critters/bat", anchor: [0, 0] },
  butterfly: { id: "critters/butterfly", anchor: [0, 0] },
  jellyfish: { id: "critters/jellyfish", anchor: [0, 24] },
  slime: { id: "critters/slime", anchor: [0, 0] },
  frog: { id: "critters/frog", anchor: [0, 0] },
  saucer: { id: "scifi/tractor-beam", ramp: "cyan", anchor: [0, -84], crop: [-30, -104, 30, -80] },
  bubbleShield: { id: "holy/zz-quiet-shield", ramp: "cyan", options: { radius: 25 }, anchor: [0, -3], crop: [-36, -56, 36, 10] },
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const manifest = {};
try {
  for (const [name, s] of Object.entries(SHEETS)) {
    const fx = await loadEffect(s.id);
    const margin = s.margin ?? 0;
    const options = { ...(s.ramp ? { palette: [...RAMPS[s.ramp]] } : {}), ...s.options };
    const r = renderFrames(fx, { bg: "none", actor: false, fps: 30, margin, options });
    const [ox, oy] = [fx.meta.origin[0] + margin, fx.meta.origin[1] + margin];
    const first = Math.round((s.from ?? 0) * 30);
    const frames = r.frames.slice(first, s.to === undefined ? r.n : Math.min(r.n, Math.round(s.to * 30)));

    // trim every frame to the union of what is visible, inside the crop
    const c = s.crop ? [ox + s.crop[0], oy + s.crop[1], ox + s.crop[2], oy + s.crop[3]] : [0, 0, r.w, r.h];
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const f of frames)
      for (let y = Math.max(0, c[1]); y < Math.min(r.h, c[3]); y++)
        for (let x = Math.max(0, c[0]); x < Math.min(r.w, c[2]); x++)
          if (f.clear[(y * r.w + x) * 4 + 3] > 6) {
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
    if (x1 < 0) throw new Error(`${name}: nothing visible`);
    const fw = x1 - x0 + 1, fh = y1 - y0 + 1;
    const cols = Math.max(1, Math.min(frames.length, Math.floor(2048 / fw)));
    const rows = Math.ceil(frames.length / cols);
    const sheet = new Uint8ClampedArray(cols * fw * rows * fh * 4);
    frames.forEach((f, i) => {
      for (let y = 0; y < fh; y++) {
        const from = ((y0 + y) * r.w + x0) * 4;
        const to = ((Math.floor(i / cols) * fh + y) * cols * fw + (i % cols) * fw) * 4;
        sheet.set(f.clear.subarray(from, from + fw * 4), to);
        const k = s.fade ? Math.min(1, (y0 + y - c[1]) / s.fade) : 1;
        if (k < 1) for (let a = to + 3; a < to + fw * 4; a += 4) sheet[a] *= Math.max(0, k);
      }
    });
    writeFileSync(join(out, `${name}.png`), encodePNG(cols * fw, rows * fh, sheet));
    manifest[name] = {
      source: s.id.replace("holy/zz-quiet-shield", "holy/divine-shield").replace("zz-bare-beam", "loot-beam"), fw, fh, cols, frames: frames.length, fps: 30,
      loop: s.to === undefined && fx.meta.loop, ox: ox + s.anchor[0] - x0, oy: oy + s.anchor[1] - y0,
    };
    console.log(name.padEnd(18), `${fw}x${fh} x${frames.length}`);
  }
} finally {
  rmSync(quiet, { force: true });
  rmSync(bare, { force: true });
}
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
cpSync(join(vendor, "LICENSE"), join(out, "LICENSE-pixelfx.txt"));
cpSync(join(vendor, "NOTICE.md"), join(out, "NOTICE-pixelfx.md"));

// the sources run live in the game, copied unchanged
rmSync(live, { recursive: true, force: true });
for (const dir of ["core", "fx/ui"]) cpSync(join(vendor, "src", dir), join(live, "src", dir), { recursive: true });
mkdirSync(join(live, "src/fx/scifi"), { recursive: true });
mkdirSync(join(live, "src/fx/status"), { recursive: true });
mkdirSync(join(live, "src/fx/spawn"), { recursive: true });
mkdirSync(join(live, "src/fx/transitions"), { recursive: true });
mkdirSync(join(live, "src/fx/weather"), { recursive: true });
for (const file of ["scifi/_lib.js", "scifi/glitch.js", "scifi/warp-in.js", "scifi/scanner.js", "status/_lib.js", "status/burning.js", "spawn/_lib.js", "spawn/disintegrate.js", "transitions/_lib.js", "transitions/pixel-dissolve.js", "weather/_lib.js", "weather/aurora.js", "weather/shooting-stars.js"])
  cpSync(join(vendor, "src/fx", file), join(live, "src/fx", file));
// The fireflies without their meadow: here they fly behind floating ground, and grass along the bottom
// of the screen would look like a floor.
const meadow = readFileSync(join(vendor, "src/fx/weather/fireflies.js"), "utf8");
const MEADOW = /^ *grass\(q, t, S, G, C, flies, (false|true)\);\n/gm;
if (meadow.match(MEADOW)?.length !== 2) throw new Error("fireflies: pixelfx changed, update this patch");
writeFileSync(join(live, "src/fx/weather/fireflies.js"), meadow.replace(MEADOW, ""));
// The same for the other two skies: no leaves lying along the bottom, and no floor under the light.
for (const [name, found, instead] of [
  ["falling-leaves", /^ *litter\(q, S, R3\);\n/m, ""],
  ["god-rays", /const floor = y > 0,/, "const floor = false,"],
]) {
  const source = readFileSync(join(vendor, `src/fx/weather/${name}.js`), "utf8");
  if (!found.test(source)) throw new Error(`${name}: pixelfx changed, update this patch`);
  writeFileSync(join(live, `src/fx/weather/${name}.js`), source.replace(found, instead));
}
cpSync(join(vendor, "LICENSE"), join(live, "LICENSE"));
cpSync(join(vendor, "NOTICE.md"), join(live, "NOTICE.md"));
writeFileSync(join(live, "COMMIT"), `https://github.com/patch-gg/pixelfx\n${commit}\ncopied by tools/build_fx.mjs (fireflies without grass, falling leaves without litter, god rays without a floor)\n`);
console.log("pixelfx", commit.slice(0, 7));
