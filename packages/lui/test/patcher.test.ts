// The patcher's scenarios (patcher.ts) in three lanes, in headless Chromium: bundled as JavaScript over the page DOM
// (dom.ts), and compiled to WasmGC by this repository's compiler, per call (dom.ts) and over the DOM stream
// (dom-stream.ts). Every lane must give the same findings, and the findings must be the expected ones.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, "..");
const repo = path.resolve(pkg, "../..");
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx/package.json"))("esbuild");
const { chromium } = require("playwright");

const EXPECTED = [
  "keyedRounds(num): rounds bad=0 made=0 removed=0 total=",
  "keyedRounds(str): rounds bad=0 made=0 removed=0 total=",
  "keyedMoves: ok ok ok ok ok made=1000 removed=0",
  "clears: ok ok ok ok ok ok ok ok made=132 removed=131 after=132",
  "adoptedForeign: 2:1,2,3, 2:3,2,1, 2:3,2,1,4,5, 2: 2:6,7, 2:7,6, 2: removed=7",
  "namespaces: .dot:3:ok .cell:3:ok .swap:1:ok .html:1:ok .swap:1:ok .dot:4:ok",
  "oddKeys: 1,1,2,3, 2,1,:2 3,2,1,:3 5,5,4,:3 4,:1",
  "lazyRows: first:40 same:0:ok apart5:0:ok apart30:1:ok none:1:ok remove:0:ok insert:1:ok change:1:ok reverse:0:ok back:0:ok twice:1:ok twiceAgain:0:ok",
  "templatedCards: same clones=some unfit=some hooks=20/3 clicks=64 mounts=3 after=4",
  "untemplated: same clones=0",
  "events: nested[inner0:ct,outer0:ct] stop[inner1:ct] stopImmediate[inner2:ct] textTarget[inner3:ct,outer3:ct] unbubbled[inner3:ct] input[input,input] focus[focus,blur] removeOuter[inner4:ct,outerGone:true,outer4:no-ct] addAndClick[inner5:ct,added,outer6:ct,outer6:ct] changeOuter[inner6:ct,outer16:ct] after[inner16:ct,outer16:ct] capture[capture7,inner7:ct,outer7:ct] captureStops[capture8] captureGone[inner9:ct,outer9:ct]",
  "nullChildren: same first=0",
  "embeddedRemoval: <div ><div ><section ><span class=p>'7'</></></></> <div ><div ></></> stopped=1 <div ><div ><section ><span class=p>'7'</></></></> stopped=2 left=0",
];

let browser: { newPage(): Promise<any>; close(): Promise<void> };
let server: http.Server;
let origin = "";
const stage = fs.mkdtempSync(path.join(os.tmpdir(), "lui-patcher-"));

beforeAll(async () => {
  browser = await chromium.launch();
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const roots = url.pathname.startsWith("/stage/") ? [stage, url.pathname.slice("/stage/".length)] : [repo, url.pathname.slice(1)];
    const file = path.join(roots[0]!, decodeURIComponent(roots[1]!));
    // An icon of its own, so the page asks the server for no /favicon.ico (a 404 the console would report).
    if (url.pathname === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end('<!doctype html><link rel="icon" href="data:,"><body></body>'); return; }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  origin = `http://127.0.0.1:${typeof addr === "object" && addr !== null ? addr.port : 0}`;
}, 60000);

afterAll(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(stage, { recursive: true, force: true });
});

function check(found: string): void {
  const lines = found.split("\n");
  expect(lines.length).toBe(EXPECTED.length);
  for (let i = 0; i < EXPECTED.length; i++) {
    if (EXPECTED[i]!.endsWith("total=")) expect(lines[i]!.startsWith(EXPECTED[i]!)).toBe(true);
    else expect(lines[i]).toBe(EXPECTED[i]);
  }
}

/** Runs `script` (an async function body, as text: vitest rewrites functions it sees) in a fresh page; `bundle` first. */
async function inPage(script: string, bundle: string | null = null): Promise<string> {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e: Error) => errors.push(String(e)));
  page.on("console", (m: { type(): string; text(): string }) => { if (m.type() === "error") errors.push(m.text()); });
  try {
    await page.goto(`${origin}/`);
    if (bundle !== null) await page.addScriptTag({ content: bundle });
    return await page.evaluate(`(async () => { ${script} })()`);
  } finally {
    await page.close();
    if (errors.length) throw new Error(errors.join("\n"));
  }
}

let jsFindings = "";

/** Compiles patcher.ts to WasmGC with the benchmark's browser options, `dom` the #dom module. */
async function compileLane(name: string, dom: string): Promise<string> {
  const dir = path.join(stage, name);
  fs.mkdirSync(dir, { recursive: true });
  const rel = (p: string) => path.relative(dir, p).split(path.sep).join("/");
  fs.writeFileSync(path.join(dir, "entry.ts"), `import { runAll } from "${rel(path.join(here, "patcher.ts"))}";\nexport function run(): string { return runAll(); }\n`);
  fs.writeFileSync(path.join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: {
    target: "es2022", module: "esnext", moduleResolution: "bundler", strict: true, allowImportingTsExtensions: true,
    noEmit: true, lib: ["es2022", "dom", "dom.iterable"], skipLibCheck: true, types: [],
    paths: { "#dom": [rel(path.join(pkg, "src", dom))] } } }));
  const { compile } = await import(path.join(repo, "packages/compiler/dist/index.js"));
  const out = path.join(dir, "patcher.wasm");
  const r = await compile(path.join(dir, "entry.ts"), {
    experimentalDynI31: true, experimentalDynInlineSlots: 6, outDir: dir, outPath: out, outputKind: "wasmgc", browser: true,
    dynModel: "native", experimentalTsNativeAny: true, interfaceClassArms: true, wasmLink: { exports: ["run"] },
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d: { message: string }) => d.message).join("\n"));
  return `/stage/${name}/patcher.wasm`;
}

describe("the patcher in three lanes", () => {
  test("JavaScript over the page DOM", async () => {
    const out = await esbuild.build({
      entryPoints: [path.join(here, "patcher.ts")], bundle: true, write: false, format: "iife", globalName: "Patcher",
      platform: "browser", logLevel: "silent", absWorkingDir: pkg, conditions: ["wasmgc"],
    });
    const bundle = out.outputFiles[0].text;
    jsFindings = await inPage("return Patcher.runAll();", bundle);
    check(jsFindings);
  }, 60000);

  test("compiled to WasmGC, per call", async () => {
    const wasm = await compileLane("port", "dom.ts");
    const found = await inPage(`
      const { instantiateWasmGc } = await import("/packages/compiler/dist/backend/wasmgc/host.js");
      const bytes = new Uint8Array(await (await fetch("${wasm}")).arrayBuffer());
      const m = await instantiateWasmGc(bytes, { error: (...x) => console.error(...x) });
      await m.main();
      return m.instance.exports.run();`);
    check(found);
    if (jsFindings) expect(found).toBe(jsFindings);
  }, 180000);

  test("compiled to WasmGC, over the DOM stream", async () => {
    const wasm = await compileLane("stream", "dom-stream.ts");
    const found = await inPage(`
      const { instantiateLinked } = await import("/packages/compiler/dist/backend/wasmgc/host.js");
      const { createDomHost } = await import("/packages/lui/src/stream/dom-stream/src/dom-host.js");
      const bytes = new Uint8Array(await (await fetch("${wasm}")).arrayBuffer());
      let memory;
      const domHost = createDomHost({ memory: () => memory });
      const linked = await instantiateLinked(bytes, { "": { error: (...x) => console.error(...x) } }, domHost.imports);
      memory = linked.instance.exports.memory;
      await linked.modules[""].main();
      return linked.instance.exports.run();`);
    check(found);
    if (jsFindings) expect(found).toBe(jsFindings);
  }, 180000);
});
