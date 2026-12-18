import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { compile } from "../index.js";
import { setBrowserTarget, setLlvmLane, setUndefinedSlots, setWasmGcLane, undefinedSlots } from "./browser-target.js";

// Undefined slots (a `number` or `string` slot holding JavaScript's undefined) are a WasmGC representation: the WasmGC
// emitter answers their libcalls (str.text, str.undefined, num.undefined, ...) and the LLVM backend has none of them.
// A page program (browser) built for the LLVM lane must lower without them, as it did before they were on by default.

describe("undefined slots by lane", () => {
  afterEach(() => {
    setBrowserTarget(false);
    setLlvmLane(false);
    setWasmGcLane(false);
    setUndefinedSlots(true);
  });

  test("a page program on the LLVM lane has no undefined slots; WasmGC builds and analysis keep them", () => {
    setUndefinedSlots(true);
    setBrowserTarget(true);
    setWasmGcLane(false);
    setLlvmLane(true);
    expect(undefinedSlots()).toBe(false);
    setLlvmLane(false);
    setWasmGcLane(true);
    expect(undefinedSlots()).toBe(true);
    setWasmGcLane(false);
    expect(undefinedSlots()).toBe(true);
  });
});

async function pageProgramLlvm(source: string): Promise<{ ok: boolean; text: string }> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-browser-llvm-"));
  try {
    const entry = join(dir, "main.ts"),
      output = join(dir, "main.ll");
    await writeFile(entry, source);
    const result = await compile(entry, {
      outDir: dir, outPath: output, outputKind: "llvm", optimization: "dev",
      browser: true, dynModel: "native", hostHandles: true, interfaceClassArms: true,
    } as never);
    if (!result.ok) return { ok: false, text: result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n") };
    return { ok: true, text: await readFile(output, "utf8") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("a page program's templates over compiled and page strings lower on the LLVM lane", async () => {
  const r = await pageProgramLlvm([
    `const el = document.createElement("div");`,
    `document.body.appendChild(el);`,
    `const name: string = ["a", "b"][Math.floor(Math.random() * 2)]!;`,
    "console.log(`local ${name}`);",
    "console.log(`page ${el.tagName} ${getComputedStyle(el).display}`);",
    "console.log(`number ${el.getBoundingClientRect().width}`);",
  ].join("\n"));
  expect(r.text).not.toMatch(/SC3001/);
  expect(r.ok).toBe(true);
}, 120_000);

// What a page's bundler answers, in a browser build: a package's stylesheet imported for its effect (as a relative one
// is), and an ES module's `require` of a JSON file (Node refuses require in an ES module; webpack, esbuild and Vite
// answer it with the document). Both stopped a WasmGC browser build at the module (SC1010, SC1013), where a partial
// build has nothing to fence.
test("a package stylesheet import and an ES module's JSON require build on the WasmGC browser lane", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-bundler-answers-"));
  try {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(join(dir, "node_modules", "gridpkg", "css"), { recursive: true });
    await writeFile(join(dir, "node_modules", "gridpkg", "package.json"), JSON.stringify({ name: "gridpkg", main: "index.js" }));
    await writeFile(join(dir, "node_modules", "gridpkg", "index.js"), "module.exports = 1;\n");
    await writeFile(join(dir, "node_modules", "gridpkg", "css", "styles.css"), ".cell { color: red }\n");
    await writeFile(join(dir, "styles.d.ts"), "declare module '*.css';\n");
    await writeFile(join(dir, "list.json"), "[\n  { \"code\": \"USD\" },\n  { \"code\": \"EUR\" }\n]\n");
    await writeFile(join(dir, "currency.js"), "const currency = require('./list.json');\n\nexport default currency;\n");
    await writeFile(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { allowJs: true, esModuleInterop: true }, include: ["*.ts", "*.js"] }));
    const entry = join(dir, "main.ts");
    await writeFile(entry, "import 'gridpkg/css/styles.css';\nimport currency from './currency.js';\nconsole.log(currency.length);\n");
    const r = await compile(entry, {
      outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"), objectIrSink: () => {},
    } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[] };
    expect(r.diagnostics ?? []).toEqual([]);
    expect(r.ok).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 120_000);

// A package the tsconfig lists in compilerOptions.types is a program root in a browser build, as tsc makes it: its global
// declarations (emscripten's `FS` namespace) are there for a module that imports nothing of it. "node" stays out of a
// page program (only a Node realm, nodeHost, has @types/node).
test("a browser build's tsconfig types are program roots, but for node", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-browser-types-"));
  try {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(join(dir, "node_modules", "@types", "fslib"), { recursive: true });
    await writeFile(join(dir, "node_modules", "@types", "fslib", "package.json"), JSON.stringify({ name: "@types/fslib", types: "index.d.ts" }));
    await writeFile(join(dir, "node_modules", "@types", "fslib", "index.d.ts"), "declare namespace FsLib { interface Entry { name: string } }\n");
    await writeFile(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, types: ["fslib", "node"] }, include: ["*.ts"] }));
    const entry = join(dir, "main.ts");
    await writeFile(entry, "let entry: FsLib.Entry | undefined;\nconsole.log(typeof entry);\n");
    const r = await compile(entry, {
      outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"), objectIrSink: () => {},
    } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[] };
    expect((r.diagnostics ?? []).map((d) => d.message)).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 120_000);
