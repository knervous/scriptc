/* Class bindings over FFI (tests/link-engine): wrapper classes with three.js's names, generated from a catalog
 * (scripts/bindings/generate.mjs), over a stub engine in C, which knows its objects by handle and calls the program
 * through one dispatcher. Each program prints the same under Node (the engine in JavaScript), as a WasmGC module linked
 * with the engine's wasm module, and as a native executable.
 *
 * lifetime.ts also bounds what 10,000 rounds of create, attach, render, detach leave behind, in frames of 100 rounds
 * (350 engine objects), every round a cycle through a callback: at most 1,000 engine objects at a frame's end,
 * two (the scene and the renderer) when the last cycles are gone, and after the first 1,000 rounds less than 8 MiB of process growth
 * natively and 32 MiB under Node. A build that keeps the objects ends with 35,012 of them and grows by 45 MiB or more. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterAll, describe, expect, test, vi } from "vitest";
import { compile } from "@scriptc/compiler";
import { instantiateLinked } from "../../packages/compiler/src/backend/wasmgc/host.js";
import { generate } from "../../scripts/bindings/generate.mjs";

const repoRoot = join(import.meta.dirname, "../..");
const fixture = join(repoRoot, "tests/link-engine");
const cacheRoot = join(repoRoot, "node_modules/.cache/scriptc-tests/link-engine");
const programs = ["game", "values", "lifetime", "weak-table", "canvas"];
const sanitize = process.env["SCRIPTC_SAN"] === "1";

const dir = (name: string): string => {
  const out = join(cacheRoot, name);
  mkdirSync(out, { recursive: true });
  return out;
};

/** Each program's bindings. Not under node_modules, where tsx maps no paths. */
const generated = mkdtempSync(join(tmpdir(), "link-engine-"));
afterAll(() => { rmSync(generated, { recursive: true, force: true }); });
for (const program of programs) {
  const { errors } = generate({ ts, config: join(fixture, "bindings.json"), entry: join(fixture, `${program}.ts`), out: join(generated, program) });
  if (errors.length > 0) throw new Error(errors.join("\n"));
}
// The canvas program as a page would run it: the canvas is the page's, and the engine gets its pixels.
const pageConfig = join(generated, "page.json"), from = (path: string) => join(fixture, path);
const settings = JSON.parse(readFileSync(from("bindings.json"), "utf8"));
writeFileSync(pageConfig, JSON.stringify({ ...settings, canvas: "page", catalog: from(settings.catalog), support: from(settings.support), parts: from(settings.parts), engine: { ...settings.engine, header: from(settings.engine.header) }, ffi: from(settings.ffi), link: from(settings.link),
  compilerOptions: { ...settings.compilerOptions, paths: { "scriptw/weak": [join(repoRoot, "packages/intrinsics/weak.ts")] } } }));
const pageErrors = generate({ ts, config: pageConfig, entry: from("canvas.ts"), out: join(generated, "canvas-page") }).errors;
const read = (program: string, name: string) => JSON.parse(readFileSync(join(generated, program, name), "utf8"));
const manifest = read("game", "ffi.json") as { functions: { name: string; symbol: string }[] };

interface Output { lines: string[]; errors: string[] }
const split = (text: string): string[] => text.trimEnd().split("\n");

/** The program under Node, with the engine in JavaScript (engine.mjs). */
function runNode(program: string): Output {
  const bindings = join(generated, program), options = read(program, "tsconfig.json"), config = join(bindings, "tsconfig.node.json");
  options.compilerOptions.paths["scriptw/weak"] = [join(repoRoot, "packages/intrinsics/weak.engine.mjs")];
  writeFileSync(config, JSON.stringify(options));
  const r = spawnSync(process.execPath, ["--expose-gc", "--import", "tsx", join(fixture, "engine.mjs"), bindings], {
    cwd: fixture, encoding: "utf8", env: { ...process.env, TSX_TSCONFIG_PATH: config },
  });
  expect(r.status, r.stderr).toBe(0);
  return { lines: split(r.stdout), errors: split(r.stderr) };
}

/** The engine as a wasm32 module that imports the shared memory and exports its functions, the allocator and its
 * function table; null without a clang that targets wasm32 (SCRIPTC_WASM_CC names another). */
function wasmEngine(): string | null {
  const wasm = join(dir("wasm"), "engine.wasm");
  const imports = read("game", "link.json").imports as object;
  const symbols = [...manifest.functions.filter((f) => !Object.hasOwn(imports, f.name)).map((f) => f.symbol), "bind_set_dispatcher", "lib_alloc", "lib_free"];
  const r = spawnSync(process.env["SCRIPTC_WASM_CC"] ?? "clang", [
    "--target=wasm32", "-O2", "-nostdlib", "-ffreestanding", "-matomics", "-mbulk-memory", "-I", fixture, "-Wl,--no-entry", "-Wl,--import-memory", "-Wl,--shared-memory",
    "-Wl,--max-memory=268435456", "-Wl,--export-table", "-Wl,--growable-table", ...symbols.map((name) => `-Wl,--export=${name}`),
    "-o", wasm, join(fixture, "engine.c"), join(generated, "game/shim.c"), join(repoRoot, "tests/link/alloc.c"),
  ], { encoding: "utf8" });
  return r.status === 0 ? wasm : null;
}
const engineWasm = wasmEngine();

/** `count`: the lines the program prints. Its work goes on after main() returns. */
async function runWasm(program: string, count: number): Promise<Output> {
  const out = dir(`wasmgc-${program}`), outPath = join(out, "main.wasm");
  const r = await compile(join(generated, program, "entry.ts"), {
    outDir: out, outPath, outputKind: "wasmgc", conditions: ["wasmgc"], ffiProfilePath: join(generated, program, "ffi.json"), wasmLink: read(program, "link.json"),
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc") as () => void;
  const memory = new WebAssembly.Memory({ initial: 512, maximum: 4096, shared: true });
  const engine = (await WebAssembly.instantiate(readFileSync(engineWasm!), { env: { memory } })).instance.exports as Record<string, never>;
  const lines: string[] = [], errors: string[] = [];
  const linked = await instantiateLinked(new Uint8Array(readFileSync(outPath)),
    { "": { log: (...v: unknown[]) => lines.push(v.join(" ")), error: (...v: unknown[]) => errors.push(v.join(" ")) } },
    { env: { memory }, engine, probe: { collect: gc, processBytes: () => process.memoryUsage().rss } });
  // The engine calls the program's export through its own table: wasm to wasm, with no JavaScript between.
  const table = engine["__indirect_function_table"] as WebAssembly.Table, slot = table.grow(1);
  table.set(slot, linked.instance.exports["dispatch"]);
  (engine["bind_set_dispatcher"] as (slot: number) => void)(slot);
  await linked.modules[""]!.main();
  await vi.waitFor(() => { if (lines.length < count) throw new Error(`${program} printed ${lines.length} of ${count} lines`); }, { timeout: 60_000, interval: 20 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { lines, errors };
}

async function runNative(program: string): Promise<Output> {
  const out = dir(`native-${program}`);
  const bindings = join(generated, program);
  const objects = [join(fixture, "engine.c"), join(bindings, "shim.c")].map((source, i) => {
    execFileSync("clang", ["-std=c11", "-O2", "-Wall", "-Wextra", "-Werror", "-I", fixture, ...(sanitize ? ["-fsanitize=address"] : []), "-c", source, "-o", join(out, `${i}.o`)]);
    return join(out, `${i}.o`);
  });
  execFileSync("ar", ["rcs", join(bindings, "libengine.a"), ...objects]);
  const r = await compile(join(bindings, "entry.ts"), {
    outDir: out, outPath: join(out, "main"), outputKind: "exe", backend: "llvm", conditions: ["wasmgc"], ffiProfilePath: join(bindings, "ffi.json"), sanitize,
    nativeExports: [{ name: "dispatch", symbol: "bind_dispatch", params: ["f64", "f64"], returns: "f64" }],
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
  const run = spawnSync(r.binaryPath, [], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  return { lines: split(run.stdout), errors: split(run.stderr) };
}

/** lifetime.ts's line on stderr: the most engine objects at a frame's end, and the process's growth in bytes. */
function checkChurn(errors: string[], growth: number): void {
  const at = errors.map((line) => /^most (\d+) frames \d+ grown (-?\d+)$/.exec(line)).find((m) => m !== null);
  expect(at, errors.join("\n")).toBeTruthy();
  expect(Number(at![1])).toBeLessThanOrEqual(1000);
  expect(Number(at![2])).toBeLessThan(growth);
}

const MIB = 1024 * 1024;
const expected = new Map<string, Output>();
const node = (program: string): Output => {
  if (!expected.has(program)) expected.set(program, runNode(program));
  return expected.get(program)!;
};

describe("class bindings over FFI", { timeout: 120_000 }, () => {
  test("Node: the wrappers over the engine in JavaScript", () => {
    expect(node("lifetime").lines).toEqual([
      "render 42 hits 1 x 42", "throw 42 failed 1 from the closure", "after callbacks 2", "orphan 7 5", "after the orphan 2",
      "mesh cycle 1 2", "group cycle 2 2", "churn 10000 2 wrappers 2", "values 6 no such point 2", "memory 2 0 1",
    ]);
    checkChurn(node("lifetime").errors, 32 * MIB);
    expect(node("weak-table").lines).toEqual([
      "item 3 item 1", "9 3 true node 5 node 6", "a40 a41 a50 b42 b60 6 1", "true node 2 node 2 true true true true true", "1001 499500", "WeakIds: NaN is not an id",
    ]);
    expect(node("game").lines.at(-1)).toBe("identity true true true");
    // What three.js 0.186.1 itself prints.
    expect(node("values").lines).toEqual([
      "target true 11,22,33", "in and out true 11.5,21.5,33.25", "in place 12,24,36 10,20,30", "optional 2,2,3 true 2,4,6 1,2,3", "array answer 0,0,0 4,4,6 8,8,12 6",
      "triangle 6 1,1.3333333333333333,0", "array argument true 703 1,1,0", "negative zero true", "colour 336699 0.5 ff0080 0.00025",
      "matrix 11,21,31 1 0 0 0 0 1 0 0 0 0 1 0 23 45 67 1", "look at -0.305,-0.554,-0.775 -0.150,-0.548,-0.823",
    ]);
    expect(node("canvas").lines).toEqual(["new object 300 150", "made 8 4 6", "drawn again 6 true", "updated 65542", "cleared 0", "drawn after 256", "resized 12 2 3", "offscreen 24 4 2"]);
    expect(pageErrors).toEqual([]);
    expect(node("canvas-page").lines).toEqual(node("canvas").lines);
  });

  for (const program of programs) {
    test.skipIf(engineWasm === null)(`WasmGC: ${program}`, async () => {
      const output = await runWasm(program, node(program).lines.length);
      expect(output.lines).toEqual(node(program).lines);
      // The test process's own growth says nothing about the module: only the object count is checked.
      if (program === "lifetime") checkChurn(output.errors, Infinity);
    });
    test(`native: ${program}`, async () => {
      const output = await runNative(program);
      expect(output.lines).toEqual(node(program).lines);
      // AddressSanitizer keeps freed blocks for a while, so a sanitized run checks the object count only.
      if (program === "lifetime") checkChurn(output.errors, sanitize ? Infinity : 8 * MIB);
    });
  }
});
