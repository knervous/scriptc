// threads=shared end to end (docs/capabilities.md §4.4): compile() with `capabilities: "threads=shared"` and no link
// contract of its own builds a module on a shared env.memory whose calls are the entry's exported functions, and
// startWasmGcThreads runs it on Node worker_threads. Each fixture under tests/wasmgc-threads must print the same
// stdout, with empty stderr and exit status 0, under Node, as one compiled instance, and on 1 and 4 workers.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { compile } from "../../packages/compiler/src/index.js";

const repo = resolve(import.meta.dirname, "../..");
const fixtures = join(repo, "tests/wasmgc-threads");
const hostTs = join(repo, "packages/compiler/src/backend/wasmgc/host.ts");
// The workers load the built loader (thread-worker.js beside thread-pool.js), as a package does.
const hostJs = pathToFileURL(join(repo, "packages/compiler/dist/backend/wasmgc/host.js")).href;
const FIXTURES = ["sum", "histogram"] as const;

let dir = "";
const built: Record<string, string> = {};
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "scriptc-wasmgc-threads-"));
  for (const name of FIXTURES) {
    const outPath = join(dir, `${name}.wasm`);
    const r = await compile(join(fixtures, `${name}.ts`), { outputKind: "wasmgc", outDir: dir, outPath, release: true, capabilities: "threads=shared" });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("; "));
    built[name] = outPath;
  }
}, 240000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

const drive = (...args: string[]) => {
  const r = spawnSync(process.execPath, [join(fixtures, "drive.mjs"), ...args], { encoding: "utf8", timeout: 120000 });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
};

describe.each(FIXTURES)("%s", (name) => {
  test("Node, one compiled instance and 1 or 4 workers print the same", () => {
    const node = drive("node", name);
    expect(node.status).toBe(0);
    expect(node.stdout.length).toBeGreaterThan(0);
    for (const run of [drive("wasm", name, built[name]!, hostJs), drive("threads", name, built[name]!, hostJs, "1"), drive("threads", name, built[name]!, hostJs, "4")]) {
      expect(run).toEqual({ stdout: node.stdout, stderr: "", status: 0 });
    }
  });
});

test("the build records threads=shared, imports a shared env.memory and exports the entry's functions", async () => {
  const { memoryImports } = await import(hostTs);
  const bytes = new Uint8Array(readFileSync(built["histogram"]!));
  expect(memoryImports(bytes)).toEqual([{ module: "env", name: "memory", initial: 1, maximum: 65536, shared: true }]);
  const caps = JSON.parse(readFileSync(`${built["histogram"]}.capabilities.json`, "utf8"));
  expect(caps.key).toBe("wgc-cap/1;eh=exnref;views=resizable;relaxed=0;threads=shared");
  expect(caps.requires).toEqual(expect.arrayContaining(["shared-memory", "cross-origin-isolation"]));
  const module = await WebAssembly.compile(bytes, { builtins: ["js-string"], importedStringConstants: "'" } as never);
  expect(WebAssembly.Module.exports(module).map((e) => e.name)).toEqual(expect.arrayContaining(["main", "fill", "reset", "count", "report"]));
});

test("a default build is unchanged: no shared memory, threads=off", async () => {
  const outPath = join(dir, "sum-default.wasm");
  const r = await compile(join(fixtures, "sum.ts"), { outputKind: "wasmgc", outDir: dir, outPath, release: true, capabilities: "auto" });
  expect(r.ok).toBe(true);
  const { memoryImports } = await import(hostTs);
  expect(memoryImports(new Uint8Array(readFileSync(outPath)))).toEqual([]);
  expect(JSON.parse(readFileSync(`${outPath}.capabilities.json`, "utf8")).mode.threads).toBe("off");
});

test("the loader refuses a mismatched threads mode, naming the fix", async () => {
  const host = await import(hostTs);
  const threaded = readFileSync(built["sum"]!);
  await expect(host.instantiateWasmGc(threaded, { threads: "off" })).rejects.toThrow(/built threads=shared .*threads: "off" refuses it/);
  const plain = join(dir, "sum-plain.wasm");
  expect((await compile(join(fixtures, "sum.ts"), { outputKind: "wasmgc", outDir: dir, outPath: plain, release: true })).ok).toBe(true);
  await expect(host.instantiateWasmGc(readFileSync(plain), { threads: "shared" })).rejects.toThrow(/built without threads: build it with --capabilities threads=shared/);
  await expect(host.startWasmGcThreads(readFileSync(plain), { workers: 2 })).rejects.toThrow(/built without threads/);
  await expect(host.startWasmGcThreads(threaded, { workers: 0 })).rejects.toThrow(/workers must be a positive integer/);
});

test("a page that is not cross-origin isolated is refused with what it needs", async () => {
  const { requireThreads } = await import("../../packages/compiler/src/backend/wasmgc/threads.js");
  const { detectCapabilities } = await import("../../packages/compiler/src/backend/wasmgc/capabilities.js");
  const page = { ...detectCapabilities(), "cross-origin-isolation": false };
  expect(() => requireThreads(page)).toThrow(/threads=shared, which requires cross-origin isolation \(serve the page with "Cross-Origin-Opener-Policy: same-origin" and "Cross-Origin-Embedder-Policy: require-corp"\)/);
  expect(() => requireThreads({ ...page, "shared-memory": false })).toThrow(/a shared WebAssembly.Memory \(Chrome 74/);
  expect(() => requireThreads(detectCapabilities())).not.toThrow();
});

test("the build refuses threads=auto, a page program and targets without shared memory", async () => {
  const entry = join(fixtures, "sum.ts"), outPath = join(dir, "refused.wasm");
  const message = async (o: object) => {
    const r = await compile(entry, { outputKind: "wasmgc", outDir: dir, outPath, ...o });
    return r.ok ? "built" : r.diagnostics.map((d) => d.message).join("; ");
  };
  expect(await message({ capabilities: "threads=auto" })).toMatch(/^threads=auto is not available yet/);
  expect(await message({ capabilities: "threads=shared", browser: true })).toMatch(/a page program \(--browser\) is not/);
  expect(await message({ capabilities: "threads=shared", targets: "safari>=15" })).toMatch(/threads=shared needs a shared WebAssembly.Memory .*targets safari>=15 lack it/);
});
