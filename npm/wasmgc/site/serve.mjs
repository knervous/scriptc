#!/usr/bin/env node
// Serves dist/ locally with the headers the deployed site sends (cross-origin isolation for precise timers), on this
// machine only (localhost: WebGPU needs a secure origin, and nothing here is meant for the network).
//   node npm/wasmgc/site/serve.mjs [--port 4810]
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const at = process.argv.indexOf("--port");
const port = at === -1 ? 4810 : Number(process.argv[at + 1]);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".txt": "text/plain; charset=utf-8", ".css": "text/css", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".json": "application/json", ".gz": "application/gzip" };
http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let file = path.join(dist, decodeURIComponent(url.pathname));
  if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) file = path.join(dist, "404.html");
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
}).listen(port, "localhost", () => console.log(`scriptw site: http://localhost:${port}/`));
