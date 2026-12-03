import assert from "node:assert/strict";
import { test } from "node:test";
import { COSMETIC_CHOICES } from "../../shared/src/cosmetics.ts";
import { GUNS } from "../../shared/src/weapons.ts";
import { GUIDE } from "../src/screens/guide.ts";
import { itemName } from "../src/store/unlocks.ts";

test("the field guide covers every gun and every pickup kind", () => {
  const icons = [...GUIDE.Guns, ...GUIDE.Pickups].map(entry => "icon" in entry ? entry.icon : undefined);
  for (const id of [...Object.keys(GUNS), "blade"]) assert.ok(icons.some(icon => icon && "gun" in icon && icon.gun === id), id);
  for (const id of ["health", "grenades", "shield", "overdrive", "scanner", "emp"])
    assert.ok(icons.some(icon => icon && "item" in icon && icon.item === id), id);
});

test("items in one avatar tab never share a name", () => {
  for (const [slot, choices] of Object.entries(COSMETIC_CHOICES)) {
    const names = choices.map(choice => itemName(slot as keyof typeof COSMETIC_CHOICES, choice));
    assert.equal(new Set(names).size, names.length, slot);
  }
});
