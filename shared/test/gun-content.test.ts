import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { loadMap, validateGunMarkers } from "../src/map.ts";
import { GUNS } from "../src/weapons.ts";
import { testMap } from "./match-fixture.ts";

const root = new URL("../../", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));

function sheetWidth(path: string): number {
  const url = new URL(path, root);
  assert.ok(existsSync(url), `Missing ${path}. Rebuild it using docs/GUNS.md.`);
  const png = readFileSync(url);
  assert.ok(png.length >= 24 && png.toString("ascii", 12, 16) === "IHDR", `${path} is not a PNG.`);
  return png.readUInt32BE(16);
}

test("every gun pickup has a unique map character and resolves to its gun", () => {
  validateGunMarkers();
  for (const gun of Object.values(GUNS)) {
    if (gun.id === "rifle") continue;
    const map = loadMap(testMap([[6, 8, gun.marker!]]));
    assert.equal(map.pickups[0]?.kind, gun.id, `Gun "${gun.id}" does not resolve from map character "${gun.marker}".`);
  }
});

test("every gun has held art and a muzzle, and every gun pickup has an icon", () => {
  const rig = read("assets/character/rig.json");
  const items = read("assets/items/items.json");
  const armWidth = sheetWidth("assets/character/arm.png");
  const itemWidth = sheetWidth("assets/items/items.png");
  for (const gun of Object.values(GUNS)) {
    const fix = "Rebuild using docs/GUNS.md.";
    const arm = rig.guns.names.indexOf(gun.id);
    assert.ok(arm >= 0 && (arm + 1) * rig.cell <= armWidth, `Gun "${gun.id}" is missing held art. ${fix}`);
    const muzzle = rig.guns.muzzle[gun.id];
    assert.ok(Array.isArray(muzzle) && muzzle.length === 2 && muzzle[0] === rig.pivot[0] + gun.muzzle
      && muzzle.every(pixel => Number.isInteger(pixel) && pixel >= 0 && pixel < rig.cell),
      `Gun "${gun.id}" is missing a valid muzzle. ${fix}`);
    if (gun.id === "rifle") continue;
    const item = items.names.indexOf(gun.id);
    assert.ok(item >= 0 && (item + 1) * items.cell[0] <= itemWidth && items.size[gun.id]?.every(side => side > 0),
      `Gun "${gun.id}" is missing its pickup icon. ${fix}`);
  }
});
