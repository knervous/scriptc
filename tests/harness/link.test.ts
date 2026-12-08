/* Linking (docs/linking.md): one TypeScript program and one FFI manifest (tests/link) against one C library, built two
 * ways. The WasmGC build links the library's wasm32 module in one shared memory and takes every typed array's storage
 * from the library's allocator (link.json); the native build links the library's archive. Both print what the same
 * program prints under Node with the library written in JavaScript. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";
import { instantiateLinked } from "../../packages/compiler/src/backend/wasmgc/host.js";

const repoRoot = join(import.meta.dirname, "../..");
const fixture = join(repoRoot, "tests/link");
const cacheRoot = join(repoRoot, "node_modules/.cache/scriptc-tests/link");

const expected = ["42", "126516", "63 185 122 140", "127036", "275616311", "250008"];
const expectedSpans = ["2997", "510000 2997", "64 12", "40 40 52"];

/** The C library `source` as a wasm32 module: no libc, the shared memory imported, the functions of `manifest` and the
 * allocator exported. Needs a clang with the WebAssembly target and wasm-ld (SCRIPTC_WASM_CC names another); null when
 * there is none. */
function wasmLibrary(source: string, manifest: string): string | null {
  const out = join(cacheRoot, "wasm");
  mkdirSync(out, { recursive: true });
  const wasm = join(out, `${source}.wasm`);
  const { functions } = JSON.parse(readFileSync(join(fixture, manifest), "utf8")) as { functions: { symbol: string }[] };
  const exports = [...functions.map((f) => f.symbol), "lib_alloc", "lib_free"].map((name) => `-Wl,--export=${name}`);
  const r = spawnSync(process.env["SCRIPTC_WASM_CC"] ?? "clang", [
    "--target=wasm32", "-O2", "-nostdlib", "-ffreestanding", "-matomics", "-mbulk-memory",
    "-Wl,--no-entry", "-Wl,--import-memory", "-Wl,--shared-memory", "-Wl,--max-memory=268435456", ...exports,
    "-o", wasm, join(fixture, source), join(fixture, "alloc.c"),
  ], { encoding: "utf8" });
  return r.status === 0 ? wasm : null;
}

const library = wasmLibrary("lib.c", "ffi.json");
const link = JSON.parse(readFileSync(join(fixture, "link.json"), "utf8"));

describe.skipIf(library === null)("WasmGC linked with a C wasm module", () => {
  test("the program runs against the library in one memory, on the library's allocator", async () => {
    const out = join(cacheRoot, "wasmgc");
    mkdirSync(out, { recursive: true });
    // The manifest's libraries (a native archive) are not read for a wasm build: tests/link/build does not exist.
    const r = await compile(join(fixture, "main.ts"), {
      outDir: out, outPath: join(out, "main.wasm"), outputKind: "wasmgc", conditions: ["wasmgc"],
      ffiProfilePath: join(fixture, "ffi.json"), wasmLink: link,
    });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    const memory = new WebAssembly.Memory({ initial: 2, maximum: 4096, shared: true });
    const lib = await WebAssembly.instantiate(readFileSync(library!), { env: { memory } });
    const exports = lib.instance.exports as Record<string, (...a: number[]) => number>;
    let allocations = 0;
    const counted = { ...exports, lib_alloc: (size: number) => { allocations++; return exports["lib_alloc"]!(size); } };
    const bytes = new Uint8Array(readFileSync(join(out, "main.wasm")));
    // The compiled module imports its memory and allocator rather than defining its own.
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes, { builtins: ["js-string"], importedStringConstants: "'" } as never));
    expect(imports.filter((i) => i.kind === "memory")).toEqual([{ module: "env", name: "memory", kind: "memory" }]);
    const lines: string[] = [];
    const linked = await instantiateLinked(bytes, { "": { log: (...v: unknown[]) => lines.push(v.join(" ")) } }, { env: { memory }, lib: counted });
    expect(imports.some((i) => i.module === "lib" && i.name === "lib_alloc")).toBe(true);
    await linked.modules[""]!.main();
    expect(lines).toEqual(expected);
    // Every typed array the program made (1 + 1 + 2000) took its storage from the library's allocator.
    expect(allocations).toBeGreaterThanOrEqual(2002);
  });

  test("the library keeps a retained span, and the program works on a shared one", async () => {
    const out = join(cacheRoot, "wasmgc-spans");
    mkdirSync(out, { recursive: true });
    const r = await compile(join(fixture, "spans.ts"), {
      outDir: out, outPath: join(out, "spans.wasm"), outputKind: "wasmgc", conditions: ["wasmgc"],
      ffiProfilePath: join(fixture, "spans.json"), wasmLink: link,
    });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    const memory = new WebAssembly.Memory({ initial: 2, maximum: 4096, shared: true });
    const lib = await WebAssembly.instantiate(readFileSync(wasmLibrary("spans.c", "spans.json")!), { env: { memory } });
    const lines: string[] = [];
    const linked = await instantiateLinked(new Uint8Array(readFileSync(join(out, "spans.wasm"))), { "": { log: (...v: unknown[]) => lines.push(v.join(" ")) } }, { env: { memory }, lib: lib.instance.exports });
    await linked.modules[""]!.main();
    expect(lines).toEqual(expectedSpans);
  });

  test("a string parameter is refused on the wasm link", async () => {
    const out = join(cacheRoot, "refusal");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "main.ts"), "declare function libName(name: string): number;\nconsole.log(libName(\"x\"));\n");
    writeFileSync(join(out, "ffi.json"), JSON.stringify({ ffi_format: 6, functions: [{ name: "libName", symbol: "lib_name", params: ["string"], returns: "u32" }] }));
    const r = await compile(join(out, "main.ts"), {
      outDir: out, outPath: join(out, "main.wasm"), outputKind: "wasmgc", conditions: ["wasmgc"],
      ffiProfilePath: join(out, "ffi.json"), wasmLink: link,
    });
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.diagnostics.map((d) => d.message).join("\n")).toMatch(/FFI string parameters on wasm/);
  });
});

/** Builds `program` natively with the C source as an archive, runs it, and answers the lines it prints. */
async function runNative(program: string, source: string, manifestFile: string): Promise<string[]> {
  const out = join(cacheRoot, `native-${program}`);
  mkdirSync(out, { recursive: true });
  execFileSync("clang", ["-std=c11", "-O2", "-c", join(fixture, source), "-o", join(out, "lib.o")]);
  execFileSync("ar", ["rcs", join(out, "liblink.a"), join(out, "lib.o")]);
  const manifest = JSON.parse(readFileSync(join(fixture, manifestFile), "utf8")) as { libraries: string[] };
  manifest.libraries = [join(out, "liblink.a")];
  writeFileSync(join(out, "ffi.json"), JSON.stringify(manifest));
  const r = await compile(join(fixture, program), {
    outDir: out, outPath: join(out, "main"), outputKind: "exe", backend: "llvm", conditions: ["wasmgc"],
    ffiProfilePath: join(out, "ffi.json"),
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
  const run = spawnSync(r.binaryPath, [], { encoding: "utf8" });
  expect(run.status).toBe(0);
  return run.stdout.trimEnd().split("\n");
}

describe("the same programs linked natively with the C archive", () => {
  test("prints what the WasmGC build prints", async () => {
    expect(await runNative("main.ts", "lib.c", "ffi.json")).toEqual(expected);
  });
  test("the library keeps a retained span, and the program works on a shared one", async () => {
    expect(await runNative("spans.ts", "spans.c", "spans.json")).toEqual(expectedSpans);
  });
});
