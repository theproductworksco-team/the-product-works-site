// Minimal static server for dist/, mounted under a sub-path to mimic GitHub Pages.
//   node scripts/serve.mjs            -> http://localhost:4173/the-product-works-site/
//   BASE=/ PORT=8080 node scripts/serve.mjs
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const BASE = process.env.BASE || "/the-product-works-site/";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp",
  ".ico": "image/x-icon", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain",
};

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(BASE)) {
    res.writeHead(302, { Location: BASE }); return res.end();
  }
  let rel = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (rel.endsWith("/")) rel += "index.html";
  const file = normalize(join(DIST, rel));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  try {
    if ((await stat(file)).isFile()) {
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
      return res.end(await readFile(file));
    }
  } catch {}
  res.writeHead(404, { "Content-Type": TYPES[".html"] });
  res.end(await readFile(join(DIST, "404.html")));
}).listen(PORT, () => console.log(`Serving dist/ at http://localhost:${PORT}${BASE}`));
