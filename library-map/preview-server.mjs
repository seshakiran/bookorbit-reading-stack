import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { normalizeBook } from "./core.mjs";
const root = new URL("./", import.meta.url),
  port = Number(process.env.LIBRARY_MAP_PORT || 4187);
const files = new Set([
  "app.mjs",
  "widget.mjs",
  "styles.mjs",
  "core.mjs",
  "demo-catalog.mjs",
]);
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Library Map · BookOrbit preview</title><style>html,body{margin:0;min-height:100%;background:#f7f7f2}body{font-family:system-ui}</style></head><body><div id="app"></div><script type="module" src="/app.mjs"></script></body></html>';
export function previewServer() {
  return createServer(async (req, res) => {
    const host = String(req.headers.host || "");
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
      res.writeHead(403);
      res.end("Local preview only");
      return;
    }
    const url = new URL(req.url, "http://localhost");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    try {
      let body, type;
      if (url.pathname === "/") {
        body = html;
        type = "text/html";
      } else if (url.pathname === "/health") {
        body = '{"ok":true}';
        type = "application/json";
      } else if (
        url.pathname === "/local-catalogue" &&
        process.env.LIBRARY_MAP_CATALOG
      ) {
        const raw = JSON.parse(
          await readFile(process.env.LIBRARY_MAP_CATALOG, "utf8"),
        );
        body = JSON.stringify({
          books: raw.books.slice(0, 180).map(normalizeBook).filter(Boolean),
          limited: raw.limited,
        });
        type = "application/json";
      } else if (files.has(url.pathname.slice(1))) {
        body = await readFile(new URL(url.pathname.slice(1), root));
        type = "text/javascript";
      } else {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(503);
      res.end("Preview data is not available.");
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  previewServer().listen(port, "127.0.0.1", () =>
    console.log(`Library Map preview: http://127.0.0.1:${port}`),
  );
}
