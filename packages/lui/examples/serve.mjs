// Builds one example and serves it: node packages/lui/examples/serve.mjs <example> [--build js|wasm|stream] [--port 4400]
// Any path that is not a file answers the page, so the router's paths (the todo's /active) reload as the page.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { BUILDS, EXAMPLES, HOST_DIRS, buildExample } from "./build.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const name = args.find((a, i) => !a.startsWith("--") && (i === 0 || !args[i - 1].startsWith("--")));
const build = opt("build", "js");
const port = Number(opt("port", "4400"));
if (!name) {
  console.error(`usage: serve.mjs <${EXAMPLES.join("|")}> [--build ${BUILDS.join("|")}] [--port 4400]`);
  process.exit(1);
}
const out = fs.mkdtempSync(path.join(os.tmpdir(), `lui-${name}-`));
const t0 = performance.now();
const index = await buildExample(name, build, out);
console.log(`${name} (${build}) built in ${((performance.now() - t0) / 1000).toFixed(1)} s`);

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json" };
http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const prefix = Object.keys(HOST_DIRS).find((p) => url.pathname.startsWith(p));
  const base = prefix ? HOST_DIRS[prefix] : out;
  const file = path.resolve(base, decodeURIComponent(url.pathname.slice(prefix ? prefix.length : 1)));
  const found = file.startsWith(base + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : prefix ? null : index;
  if (found === null) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(found)] ?? "application/octet-stream" });
  fs.createReadStream(found).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}/`));
