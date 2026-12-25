// Vorschau von docs/ unter http://localhost:8123
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const wurzel = fileURLToPath(new URL("../docs/", import.meta.url));
const ART = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const port = Number(process.env.PORT ?? 8123);

createServer(async (anfrage, antwort) => {
  try {
    const pfad = normalize(decodeURIComponent(new URL(anfrage.url, "http://localhost").pathname));
    const datei = join(wurzel, pfad.endsWith("/") ? pfad + "index.html" : pfad);
    const inhalt = await readFile(datei);
    const art = ART[extname(datei)];
    antwort.writeHead(200, { "Content-Type": art ? `${art}; charset=utf-8` : "application/octet-stream" }).end(inhalt);
  } catch {
    antwort.writeHead(404).end();
  }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
