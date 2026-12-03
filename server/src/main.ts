import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { TICK_MS } from "../../shared/src/constants.ts";
import { loadMapCatalog } from "../../shared/src/map-catalog.ts";
import type { MapData } from "../../shared/src/map.ts";
import { SOCKET_PATH } from "../../shared/src/net/wire.ts";
import { Rooms } from "./rooms.ts";
import { root, staticFiles } from "./static.ts";
import { rejectUpgrade, upgradeWebSocket } from "./websocket.ts";

async function loadMaps(): Promise<Record<string, MapData>> {
  const maps = await loadMapCatalog(async file => {
    try {
      return JSON.parse(await readFile(join(root, "maps", file), "utf8"));
    } catch (cause) {
      throw new Error(`Could not read maps/${file}. Run python3 -I tools/build_maps.py.`, { cause });
    }
  });
  return Object.fromEntries(maps.map(data => [data.id, data]));
}

export async function createGameServer(maps?: Record<string, MapData>) {
  const rooms = new Rooms(maps ?? await loadMaps());
  const server = createServer({ headersTimeout: 5000, requestTimeout: 10_000 }, await staticFiles());
  server.maxConnections = 768;
  server.on("upgrade", (request, socket, head) => {
    if (request.url !== SOCKET_PATH) return rejectUpgrade(socket, "404 Not Found");
    const { origin, host } = request.headers;
    const scheme = "encrypted" in socket && socket.encrypted === true ? "https" : "http";
    if (!host || origin?.toLowerCase() !== `${scheme}://${host.toLowerCase()}`) {
      return rejectUpgrade(socket, "403 Forbidden");
    }
    const address = request.socket.remoteAddress ?? "";
    if (!rooms.canAccept(address)) return rejectUpgrade(socket, "503 Service Unavailable");
    const peer = upgradeWebSocket(request, socket);
    if (!peer) return;
    rooms.attach(peer, address);
    peer.receive(head);
  });

  let timer: ReturnType<typeof setInterval>;
  server.on("listening", () => {
    let previous = performance.now();
    let elapsed = 0;
    timer = setInterval(() => {
      const now = performance.now();
      elapsed = Math.min(elapsed + now - previous, 5 * TICK_MS);
      previous = now;
      while (elapsed >= TICK_MS) {
        rooms.step();
        elapsed -= TICK_MS;
      }
    }, TICK_MS);
    timer.unref();
  });
  server.on("close", () => {
    clearInterval(timer);
    rooms.close();
  });

  return {
    server,
    close() {
      rooms.close();
      return new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    },
  };
}

if (import.meta.main) {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 5173);
  const { server } = await createGameServer();
  server.listen(port, host, () => {
    const address = server.address();
    const boundPort = address && typeof address === "object" ? address.port : port;
    console.log(`Frag Yard online server: http://${host.includes(":") ? `[${host}]` : host}:${boundPort}`);
  });
}
