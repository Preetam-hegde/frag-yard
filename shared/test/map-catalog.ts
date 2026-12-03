import { readFile } from "node:fs/promises";
import { loadMapCatalog } from "../src/map-catalog.ts";

export const arenaMaps = await loadMapCatalog(async file =>
  JSON.parse(await readFile(new URL(`../../maps/${file}`, import.meta.url), "utf8")),
);
