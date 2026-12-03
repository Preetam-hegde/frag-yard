import { readFile, realpath } from "node:fs/promises";
import type { RequestListener } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));
const allowed = new Set(["client", "shared", "maps", "assets"]);
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".ts": "text/javascript",
  ".css": "text/css", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".json": "application/json", ".png": "image/png", ".ogg": "audio/ogg", ".mp3": "audio/mpeg",
  ".wav": "audio/wav", ".woff2": "font/woff2",
};

function publicPath(parts: string[]): boolean {
  return parts.length > 1 && allowed.has(parts[0]!) && parts.every(part => part && !part.startsWith("."));
}

export async function staticFiles(base = root): Promise<RequestListener> {
  const canonicalRoot = await realpath(base);
  return async (req, res) => {
    const notFound = () => res.writeHead(404).end("not found");
    const raw = req.url ?? "/";
    const queryAt = raw.indexOf("?");
    let pathname: string;
    try { pathname = decodeURIComponent(queryAt === -1 ? raw : raw.slice(0, queryAt)); }
    catch { return void notFound(); }
    if (req.method !== "HEAD" && req.method !== "GET") return void res.writeHead(405, { allow: "GET, HEAD" }).end();
    if (pathname.includes("\\") || pathname.includes("\0") || !pathname.startsWith("/")) return void notFound();
    if (pathname === "/") {
      const search = queryAt === -1 ? "" : raw.slice(queryAt);
      return void res.writeHead(302, { location: `/client/index.html${search}` }).end();
    }
    const parts = pathname.slice(1).split("/");
    if (!publicPath(parts)) return void notFound();
    try {
      const file = await realpath(join(canonicalRoot, ...parts));
      if (!publicPath(relative(canonicalRoot, file).split(sep))) return void notFound();
      const extension = extname(file);
      const data = await readFile(file);
      const body = extension === ".ts" ? stripTypeScriptTypes(data.toString("utf8")) : data;
      res.writeHead(200, {
        "content-type": types[extension] ?? "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      }).end(req.method === "HEAD" ? undefined : body);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") return void notFound();
      res.writeHead(500, { "content-type": "text/plain" }).end("Could not read the game file.");
    }
  };
}
