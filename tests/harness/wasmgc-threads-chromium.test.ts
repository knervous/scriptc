// threads=shared in headless Chromium: the tests/wasmgc-threads fixtures through startWasmGcThreads with module
// Workers in a cross-origin-isolated page print what Node prints, and a page that is not isolated is refused with the
// headers it needs. Skipped when Playwright does not resolve (from here or through NODE_PATH).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../../packages/compiler/src/index.js";

const repo = path.resolve(import.meta.dirname, "../..");
const fixtures = path.join(repo, "tests/wasmgc-threads");
const DIST = path.join(repo, "packages/compiler/dist");
const FIXTURES = ["sum", "histogram"];
let playwright: { chromium: { launch(): Promise<any> } } | null = null;
try { playwright = createRequire(import.meta.url)("playwright"); } catch { /* skipped below */ }

let out = "";
const servers: http.Server[] = [];
const serve = (coi: boolean) => new Promise<number>((resolve) => {
  const types: Record<string, string> = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".wasm": "application/wasm" };
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    const file = p.startsWith("/dist/") ? path.join(DIST, p.slice(6)) : p.startsWith("/out/") ? path.join(out, p.slice(5))
      : p.startsWith("/fixtures/") ? path.join(fixtures, p.slice(10)) : path.join(fixtures, "web", p === "/" ? "index.html" : p);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store",
      ...(coi ? { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" } : {}) });
    fs.createReadStream(file).pipe(res);
  }).listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  servers.push(server);
});

beforeAll(async () => {
  if (!playwright) return;
  out = fs.mkdtempSync(path.join(tmpdir(), "scriptc-wasmgc-threads-web-"));
  for (const name of FIXTURES) {
    const r = await compile(path.join(fixtures, `${name}.ts`), { outputKind: "wasmgc", outDir: out, outPath: path.join(out, `${name}.wasm`), release: true, capabilities: "threads=shared" });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
  }
}, 240000);
afterAll(() => { for (const s of servers) s.close(); if (out) fs.rmSync(out, { recursive: true, force: true }); });

const pageResult = async (coi: boolean) => {
  const port = await serve(coi);
  const browser = await playwright!.chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/?workers=3&fixtures=${FIXTURES.join(",")}`);
    return await page.waitForFunction(() => (window as unknown as { __result?: unknown }).__result, null, { timeout: 120000 }).then((h: { jsonValue(): unknown }) => h.jsonValue()) as
      { error?: string; crossOriginIsolated: boolean; fixtures: Record<string, { stdout?: string; refused?: string }> };
  } finally {
    await browser.close();
  }
};

test.skipIf(!playwright)("a cross-origin-isolated page runs each fixture on 3 module Workers and prints what Node prints", async () => {
  const r = await pageResult(true);
  expect(r.error).toBeUndefined();
  expect(r.crossOriginIsolated).toBe(true);
  for (const name of FIXTURES) {
    const node = spawnSync(process.execPath, [path.join(fixtures, "drive.mjs"), "node", name], { encoding: "utf8" });
    expect(node.status).toBe(0);
    expect(r.fixtures[name]).toEqual({ stdout: node.stdout });
  }
});

test.skipIf(!playwright)("a page that is not cross-origin isolated is refused, naming the headers", async () => {
  const r = await pageResult(false);
  expect(r.error).toBeUndefined();
  expect(r.crossOriginIsolated).toBe(false);
  for (const name of FIXTURES)
    // Chromium also withholds the shared WebAssembly.Memory from such a page, so both are named.
    expect(r.fixtures[name]!.refused).toMatch(/^this module is built threads=shared, which requires (a shared WebAssembly.Memory \(Chrome 74[^)]*\); )?cross-origin isolation \(serve the page with "Cross-Origin-Opener-Policy: same-origin" and "Cross-Origin-Embedder-Policy: require-corp"\); this engine lacks it$/);
});
