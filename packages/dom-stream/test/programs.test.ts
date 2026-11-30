// Programs on dom.ts, compiled and run in Chromium on the page host (src/dom-host.js), in three lanes (engine dyn, native dyn, and a
// native release build with native any, as the stream benchmarks build); every lane must give the program's expected log, with no
// page error.
// - delegated-handlers: a node with a handler for one delegated type and an empty slot for another, and a removed handler.
// - release-tree: releaseTree (freeNodes) over created nodes and a template clone, a node moved out first, and reused handles.
import { createServer, type Server } from "node:http";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../../compiler/src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");
const stage = join(here, ".stage");
const PROGRAMS: Record<string, string> = {
  "delegated-handlers": "outer ta,inner tb,outer tb,inner tb,outer tb,done",
  "release-tree": "DIV P B I|UL LI EM LI|- - - I|- - - -|true:Q true:S true:Q true:S true:Q true:S|<i></i><q></q><s></s><q></q><s></s><q></q><s></s>",
};

const LANES: Record<string, Record<string, unknown>> = {
  engine: { optimization: "dev" },
  native: { optimization: "dev", dynModel: "native" },
  "native release": { dynModel: "native", experimentalTsNativeAny: true, interfaceClassArms: true },
};

let server: Server, url = "", browser: import("playwright").Browser;
beforeAll(async () => {
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  for (const program of Object.keys(PROGRAMS))
    writeFileSync(join(stage, `${program}.ts`), `import { run as runProgram } from "${relative(stage, join(here, `programs/${program}.ts`))}";\nexport function run(): string { return runProgram(); }\n`);
  writeFileSync(join(stage, "tsconfig.json"), JSON.stringify({ compilerOptions: {
    target: "es2022", module: "esnext", moduleResolution: "bundler", strict: true, allowImportingTsExtensions: true, noEmit: true,
    lib: ["es2022", "dom", "dom.iterable"], skipLibCheck: true, types: [],
    paths: { "dom-stream/*": [relative(stage, join(root, "packages/dom-stream/src")) + "/*"] } } }));
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    if (path === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end("<!doctype html><body></body>"); return; }
    const file = join(root, path);
    if (!file.startsWith(root)) { res.writeHead(404); res.end(); return; }
    try { res.writeHead(200, { "content-type": file.endsWith(".wasm") ? "application/wasm" : "text/javascript" }); res.end(readFileSync(file)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  browser = await chromium.launch();
}, 60000);
afterAll(async () => { await browser?.close(); server?.close(); rmSync(stage, { recursive: true, force: true }); });

const PAGE = `async ({ wasm }) => {
  const { instantiateLinked } = await import("/packages/compiler/dist/backend/wasmgc/host.js");
  const { createDomHost } = await import("/packages/dom-stream/src/dom-host.js");
  let memory;
  const domHost = createDomHost({ memory: () => memory });
  const bytes = new Uint8Array(await (await fetch(wasm)).arrayBuffer());
  const linked = await instantiateLinked(bytes, { "": {} }, domHost.imports);
  memory = linked.instance.exports.memory;
  const m = linked.modules[""];
  await m.main();
  try { return String(linked.instance.exports.run()); } catch (e) { return "threw: " + (e && e.message); }
}`;

for (const [program, expected] of Object.entries(PROGRAMS)) for (const [lane, options] of Object.entries(LANES)) {
  test(`${program}: ${lane}`, async () => {
    const out = join(stage, `${program}.${lane.replace(/ /g, "-")}.wasm`);
    const r = await compile(join(stage, `${program}.ts`), { ...options, outDir: stage, outPath: out, outputKind: "wasmgc", browser: true, wasmLink: { exports: ["run"] } });
    if (!r.ok) console.error(r.diagnostics?.map((d: { message: string }) => d.message).join("\n"));
    expect(r.ok).toBe(true);
    const page = await browser.newPage();
    // An exception in a delegated listener is reported by the page, not thrown to the caller: collect them.
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    const log = await page.evaluate(`(${PAGE})(${JSON.stringify({ wasm: "/" + relative(root, out) })})`);
    await page.close();
    expect(errors).toEqual([]);
    expect(log).toBe(expected);
  }, 180000);
}
