// The typed port's For → insert path (For's accessor read as nodes, no per-item normalization) keeps Solid's keyed order: the table
// app on the stream and per-call port lanes, through swap, a remove from the middle, an append, and clear then refill, must show the
// row ids a model of the operations predicts. The app has no reverse; a reorder of every row is the swap's reconcile plus the
// replace's. And For's typed children refuse a child that answers text or an array (a type error, not a silent divergence).
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import ts from "typescript";
import { afterAll, beforeAll, expect, test } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as typeof import("playwright");
const LANES = { stream: "benchmarks/frameworks/out/solid.stream.for-test.wasm", port: "benchmarks/frameworks/out/solid.port.for-test.wasm" };

let server: Server, url = "", browser: import("playwright").Browser;
beforeAll(async () => {
  for (const [variant, out] of Object.entries(LANES))
    execFileSync(process.execPath, [join(root, "benchmarks/frameworks/build-wasm.mjs"), "solid", variant, out], { cwd: root, stdio: "ignore" });
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    if (path === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end('<!doctype html><body><div id="main"></div></body>'); return; }
    const file = join(root, path);
    if (!file.startsWith(root)) { res.writeHead(404); res.end(); return; }
    try { res.writeHead(200, { "content-type": file.endsWith(".wasm") ? "application/wasm" : "text/javascript" }); res.end(readFileSync(file)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  browser = await chromium.launch();
}, 600000);
afterAll(async () => { await browser?.close(); server?.close(); });

const PAGE = (wasm: string, bridge: boolean) => `(async () => {
  const host = await import("/packages/compiler/dist/backend/wasmgc/host.js");
  const bytes = new Uint8Array(await (await fetch("/${wasm}")).arrayBuffer());
  let exports;
  if (${bridge}) {
    const { createDomHost } = await import("/packages/dom-stream/src/dom-host.js");
    let memory;
    const dom = createDomHost({ memory: () => memory });
    const linked = await host.instantiateLinked(bytes, { "": {} }, dom.imports);
    memory = linked.instance.exports.memory;
    await linked.modules[""].main();
    exports = linked.instance.exports;
  } else {
    const m = await host.instantiateWasmGc(bytes, {});
    await m.main();
    exports = m.instance.exports;
  }
  exports.mount("main");
  const ids = () => [...document.querySelectorAll("tbody tr")].map((tr) => Number(tr.firstChild.textContent));
  const click = (id) => document.getElementById(id).click();
  const out = {};
  click("run"); out.run = ids();
  click("swaprows"); out.swap = ids();
  const middle = document.querySelectorAll("tbody tr")[500];
  middle.querySelector("td:nth-child(3) a").click(); out.remove = ids();
  click("add"); out.add = ids();
  click("swaprows"); out.swap2 = ids();
  click("clear"); out.clear = ids();
  click("run"); out.refill = ids();
  return out;
})()`;

/** The ids the operations above predict, from the first id the run made. */
function model(first: number): Record<string, number[]> {
  const range = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
  const swap = (l: number[]) => { const n = l.slice(); if (n.length > 998) [n[1], n[998]] = [n[998]!, n[1]!]; return n; };
  const run = range(first, 1000), s = swap(run), r = s.filter((_, i) => i !== 500), a = r.concat(range(first + 1000, 1000));
  return { run, swap: s, remove: r, add: a, swap2: swap(a), clear: [], refill: range(first + 2000, 1000) };
}

for (const [lane, wasm] of Object.entries(LANES)) {
  test(`For keeps keyed order: ${lane}`, async () => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    const got = await page.evaluate(PAGE(wasm, lane === "stream")) as Record<string, number[]>;
    await page.close();
    expect(errors).toEqual([]);
    expect(got).toEqual(model(got.run![0]!));
  }, 300000);
}

test("For's children must answer a node", () => {
  const dir = join(here, ".for-types");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const port = relative(dir, join(root, "benchmarks/frameworks/solid/port"));
  writeFileSync(join(dir, "check.ts"), [
    `import { For } from "${port}/solid-js.ts";`,
    `For({ get each() { return [1, 2]; }, children: (n: number) => String(n) });`,
    `For({ get each() { return [1, 2]; }, children: (n: number) => [n] });`, ""].join("\n"));
  const program = ts.createProgram([join(dir, "check.ts")], {
    strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true, skipLibCheck: true, lib: ["lib.es2022.d.ts", "lib.dom.d.ts"], types: [],
    baseUrl: dir, paths: { "solid-port-dom": [join(root, "benchmarks/frameworks/solid/port/dom-stream.ts")], "dom-stream/*": [join(root, "packages/dom-stream/src") + "/*"] },
  });
  const errors = ts.getPreEmitDiagnostics(program).filter((d) => d.file?.fileName.endsWith("check.ts")).map((d) => d.start !== undefined ? d.file!.getLineAndCharacterOfPosition(d.start).line + 1 : 0);
  rmSync(dir, { recursive: true, force: true });
  expect([...new Set(errors)].sort()).toEqual([2, 3]);
});
