// The interactive sandbox: http://localhost:3800 (development React, rebuilt on change). ?build=wasm or ?build=wasm-stream
// loads the compiled lui lane (bench/build-wasm.mjs builds it; built here first when missing or stale).
//   npm --prefix benchmarks/lui-sandbox run dev
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { esbuild, options, pkg } from "./build.mjs";
import { COMPILED_BUILDS, compilerDist, ensureCompiled, wasmOut } from "./build-wasm.mjs";

const TYPES = { ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".html": "text/html" };
const port = Number(process.env.PORT ?? 3800);
const serveDir = path.join(pkg, "results/.serve");

await ensureCompiled(COMPILED_BUILDS);
const ctx = await esbuild.context({ ...options({ dev: true }), outfile: path.join(serveDir, "sandbox.js"), write: true, sourcemap: "inline" });
// The first build before the server answers, then rebuilt on every change.
await ctx.rebuild();
await ctx.watch();

/** `rest` inside `dir`, or null for a path that leaves it. */
const under = (dir, rest) => {
  const f = path.resolve(dir, decodeURIComponent(rest));
  return f.startsWith(dir + path.sep) ? f : null;
};

http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const file = url.pathname === "/sandbox.js" ? path.join(serveDir, "sandbox.js")
    // The compiled modules, and the host of the compiler that built them.
    : url.pathname.startsWith("/wasm/") ? under(wasmOut, url.pathname.slice("/wasm/".length))
    : url.pathname.startsWith("/c/") ? under(compilerDist, url.pathname.slice("/c/".length))
    : path.join(pkg, "index.html");
  // Cross-origin isolated, as the harness's pages are, so performance.now() resolves to 5 µs rather than 100 µs.
  const headers = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cache-control": "no-store" };
  if (file === null || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, headers);
    res.end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", ...headers });
  res.end(fs.readFileSync(file));
}).listen(port, () => console.log(`LUI sandbox: http://localhost:${port} (?build=js, wasm or wasm-stream)`));
