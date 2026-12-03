import type { MapData } from "./map.ts";

const MAP_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A single ordered arena list for browser, server and tests. */
export async function loadMapCatalog(read: (file: string) => Promise<unknown>): Promise<MapData[]> {
  const ids = await read("index.json");
  if (!Array.isArray(ids) || !ids.length || !ids.every((id): id is string =>
    typeof id === "string" && id !== "index" && MAP_ID.test(id)
  ) || new Set(ids).size !== ids.length) {
    throw new Error("maps/index.json needs a nonempty list of unique map IDs. Run python3 -I tools/build_maps.py.");
  }
  return Promise.all(ids.map(async id => {
    const data = await read(`${id}.json`) as MapData;
    if (data?.id !== id || typeof data.name !== "string" || !data.name || typeof data.theme !== "string"
      || !Array.isArray(data.rows) || !Array.isArray(data.modes)
      || !data.modes.length || new Set(data.modes).size !== data.modes.length || !data.modes.every(mode => mode === "dm" || mode === "tdm")) {
      throw new Error(`maps/${id}.json has invalid metadata. Run python3 -I tools/build_maps.py.`);
    }
    return data;
  }));
}
