// The Solid port on the DOM stream releases what it removes: after the table app creates 1,000 rows and clears them, the page's
// node table (dom-host liveHandles: entered nodes and clone members not yet entered) is back to its size before the rows. The
// compiled side's table frees each handle with the same command (dom.ts release), so this pins both. Before the port released
// every child of a cleared parent, a clear left 999 of 1,000 rows in both tables.
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { afterAll, beforeAll, expect, test } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");
const wasm = "benchmarks/frameworks/out/solid.stream.release-test.wasm";

let server: Server, url = "", browser: import("playwright").Browser;
beforeAll(async () => {
  execFileSync(process.execPath, [join(root, "benchmarks/frameworks/build-wasm.mjs"), "solid", "stream", wasm], { cwd: root, stdio: "ignore" });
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
}, 300000);
afterAll(async () => { await browser?.close(); server?.close(); });

test("a cleared table leaves no row in the node tables", async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  const counts = await page.evaluate(`(async () => {
    const { instantiateLinked } = await import("/packages/compiler/dist/backend/wasmgc/host.js");
    const { createDomHost } = await import("/packages/dom-stream/src/dom-host.js");
    let memory;
    const host = createDomHost({ memory: () => memory });
    const bytes = new Uint8Array(await (await fetch("/${wasm}")).arrayBuffer());
    const linked = await instantiateLinked(bytes, { "": {} }, host.imports);
    memory = linked.instance.exports.memory;
    await linked.modules[""].main();
    linked.instance.exports.mount("main");
    const rows = () => document.querySelectorAll("tbody tr").length;
    const before = host.liveHandles();
    document.getElementById("run").click();
    const made = [rows(), host.liveHandles()];
    document.getElementById("clear").click();
    const cleared = [rows(), host.liveHandles()];
    document.getElementById("run").click();
    document.getElementById("run").click();
    const replaced = [rows(), host.liveHandles()];
    document.getElementById("clear").click();
    return { before, made, cleared, replaced, after: host.liveHandles() };
  })()`) as { before: number; made: number[]; cleared: number[]; replaced: number[]; after: number };
  await page.close();
  expect(errors).toEqual([]);
  expect(counts.made[0]).toBe(1000);
  expect(counts.made[1]).toBeGreaterThan(counts.before + 9000);
  expect(counts.cleared).toEqual([0, counts.before]);
  // A replace releases the 1,000 rows it replaces: about one table of rows lives, not two.
  expect(counts.replaced[0]).toBe(1000);
  expect(counts.replaced[1]).toBe(counts.made[1]);
  expect(counts.after).toBe(counts.before);
}, 300000);
