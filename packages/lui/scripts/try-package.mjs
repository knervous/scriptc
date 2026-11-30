// Tries @scriptw/lui as it would be published, before publishing it: packs it (assemble.mjs) and the scriptw compiler
// (npm/wasmgc/scripts/assemble.mjs), installs both tarballs into a fresh project, and builds the three examples there
// the way a user of the packages would:
//   js      bundled with esbuild from the installed package (its default condition: dist/ JavaScript)
//   wasm    `scriptw build main.ts --browser` (the compiler reads the package's `wasmgc` condition: its sources)
//   stream  the same with `--conditions dom-stream`, the page giving it the DOM host from `@scriptw/lui/dom-host`
// The pages load `scriptw/host` and `@scriptw/lui/dom-host` from the project's node_modules through an import map.
// Then it serves the project with an index of all nine pages.
//
//   node packages/lui/scripts/try-package.mjs [--dir <project>] [--port 4410] [--check] [--no-serve] [--no-assemble]
//
// --check opens every page in headless Chromium (Playwright, as the repository's tests use it), clicks through each
// example once, and fails on a page error. --no-assemble reuses the tarballs of the last run.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const lui = path.resolve(here, "..");
const repo = path.resolve(lui, "../..");
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const dir = path.resolve(opt("dir", path.join(os.tmpdir(), "lui-try-package")));
const port = Number(opt("port", "4410"));
const run = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, stdio: ["ignore", "inherit", "inherit"] });
const EXAMPLES = ["counter", "todo", "clock"];
const BUILDS = ["js", "wasm", "stream"];

// 1. The tarballs.
const packs = path.join(dir, ".packs");
if (!args.includes("--no-assemble")) {
  fs.rmSync(packs, { recursive: true, force: true });
  fs.mkdirSync(packs, { recursive: true });
  run(process.execPath, [path.join(lui, "scripts/assemble.mjs"), "--stage", path.join(packs, "lui")], repo);
  run(process.execPath, [path.join(repo, "npm/wasmgc/scripts/assemble.mjs"), `--out=${path.join(packs, "scriptw")}`], repo);
}
const tarball = (sub) => {
  const d = path.join(packs, sub);
  const t = fs.existsSync(d) ? fs.readdirSync(d).find((f) => f.endsWith(".tgz")) : undefined;
  if (!t) throw new Error(`try-package: no tarball in ${d} (run without --no-assemble)`);
  return path.join(d, t);
};
const luiTgz = tarball("lui"), scriptwTgz = tarball("scriptw");

// 2. A fresh project with both installed.
for (const e of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (e !== ".packs") fs.rmSync(path.join(dir, e), { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "lui-try", private: true, type: "module" }, null, 2) + "\n");
run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error", luiTgz, scriptwTgz], dir);
const installed = (name) => JSON.parse(fs.readFileSync(path.join(dir, "node_modules", name, "package.json"), "utf8")).version;
console.log(`try-package: @scriptw/lui ${installed("@scriptw/lui")} and scriptw ${installed("scriptw")} installed in ${dir}`);

// 3. The examples, built there.
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx/package.json", { paths: [repo] }))("esbuild");
const IMPORTS = { "scriptw/host": "/node_modules/scriptw/lib/host.mjs", "@scriptw/lui/dom-host": "/node_modules/@scriptw/lui/src/stream/dom-stream/src/dom-host.js" };
const LOADERS = {
  js: `import "./app.js";`,
  wasm: `import { loadWasmGc } from "scriptw/host";
const app = await loadWasmGc(new URL("app.wasm", import.meta.url));
await app.main();`,
  stream: `import { loadWasmGc } from "scriptw/host";
import { createDomHost } from "@scriptw/lui/dom-host";
let memory;
const dom = createDomHost({ memory: () => memory });
const app = await loadWasmGc(new URL("app.wasm", import.meta.url), { modules: dom.imports });
memory = app.instance.exports.memory;
await app.main();`,
};
const page = (title, script) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" href="data:,">
<title>${title}</title>
<link rel="stylesheet" href="/style.css">
<script type="importmap">${JSON.stringify({ imports: IMPORTS })}</script>
</head>
<body>
<p><a href="/">all examples</a></p>
<div id="app"></div>
<script type="module">
${script}
</script>
</body>
</html>
`;
fs.copyFileSync(path.join(lui, "examples/style.css"), path.join(dir, "style.css"));
const cli = path.join(dir, "node_modules/scriptw/bin/cli.mjs");
const rows = [];
for (const name of EXAMPLES) {
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  fs.copyFileSync(path.join(lui, "examples", name, "main.ts"), path.join(dir, name, "main.ts"));
  const cells = [];
  for (const build of BUILDS) {
    const out = path.join(dir, "out", name, build);
    fs.mkdirSync(out, { recursive: true });
    const t0 = performance.now();
    if (build === "js") {
      await esbuild.build({ entryPoints: [path.join(dir, name, "main.ts")], outfile: path.join(out, "app.js"), bundle: true, format: "esm",
        platform: "browser", target: "es2022", minify: true, logLevel: "warning", absWorkingDir: dir });
    } else {
      run(process.execPath, [cli, "build", path.join(name, "main.ts"), "--browser", ...(build === "stream" ? ["--conditions", "dom-stream"] : []),
        "-o", path.relative(dir, path.join(out, "app.wasm"))], dir);
    }
    const file = path.join(out, build === "js" ? "app.js" : "app.wasm");
    const kb = (fs.statSync(file).size / 1024).toFixed(1);
    console.log(`try-package: ${name} ${build}: ${kb} KB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    fs.writeFileSync(path.join(out, "index.html"), page(`${name} (${build})`, LOADERS[build]));
    cells.push(`<td><a href="/out/${name}/${build}/">${build}</a> <small>${kb} KB</small></td>`);
  }
  rows.push(`<tr><th>${name}</th>${cells.join("")}</tr>`);
}
fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>@scriptw/lui ${installed("@scriptw/lui")}</title><link rel="stylesheet" href="/style.css"></head>
<body><main><h1>@scriptw/lui ${installed("@scriptw/lui")} with scriptw ${installed("scriptw")}</h1>
<p>Each example built from the installed packages: as JavaScript, compiled to WasmGC, and compiled over the DOM stream.</p>
<table>${rows.join("\n")}</table></main></body></html>
`);

// 4. Serve it (and, with --check, click through every page first).
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let file = path.resolve(dir, decodeURIComponent(url.pathname.slice(1)));
  if (file.startsWith(dir) && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(port, r));
const origin = `http://localhost:${port}`;

if (args.includes("--check")) {
  const { chromium } = createRequire(path.join(repo, "package.json"))("playwright");
  const browser = await chromium.launch();
  const clicks = {
    counter: async (p) => { await p.click('[aria-label="increment"]'); return p.textContent('[data-id="count"]'); },
    todo: async (p) => { await p.evaluate("localStorage.clear()"); await p.fill("#draft", "spot check"); await p.press("#draft", "Enter"); return p.textContent(".items li span"); },
    clock: async (p) => { await p.click('button:has-text("Lap")'); return p.textContent(".laps li"); },
  };
  let failed = 0;
  for (const name of EXAMPLES) for (const build of BUILDS) {
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    let saw = "";
    try {
      await p.goto(`${origin}/out/${name}/${build}/`);
      await p.waitForSelector("main", { timeout: 15000 });
      saw = String(await clicks[name](p));
    } catch (e) { errors.push(String(e)); }
    await p.close();
    if (errors.length) failed++;
    console.log(`${errors.length ? "FAIL" : "ok  "} ${name} ${build}: ${saw}${errors.length ? ` (${errors.join("; ").slice(0, 300)})` : ""}`);
  }
  await browser.close();
  if (failed) { server.close(); process.exit(1); }
}
if (args.includes("--no-serve")) server.close();
else console.log(`try-package: ${origin}/`);
