// A project module that ships its JavaScript with a per-format declaration twin (`lib.mjs` beside `lib.d.mts`): the
// declaration is authoritative on the targets with a JavaScript engine to bind the JS in (an island), so the program
// compiles against the declaration alone. A native page program (the browser target on the LLVM lane) has no engine:
// the twin there gave nothing to call (SC1090 "a binding form with no lowering"). It now gives way to its JS, which
// compiles, as it would in Node. Compiled to LLVM IR (no host needed); the twin sits in another package realm (its own
// package.json), as a repository's shared tools beside an app do.
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { compile } from "@scriptc/compiler";
import { instantiateWasmGc } from "../../packages/compiler/dist/backend/wasmgc/host.js";

test("a .d.mts twin gives way to its .mjs in a native page program", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "declaration-twin-")));
  for (const sub of ["app", "app/out", "tools"]) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, "app", "package.json"), JSON.stringify({ name: "app", type: "module" }));
  writeFileSync(join(dir, "tools", "package.json"), JSON.stringify({ name: "tools", type: "module" }));
  writeFileSync(join(dir, "app", "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true, module: "esnext", moduleResolution: "bundler" }, include: [".", "../tools"] }));
  writeFileSync(join(dir, "tools", "scale.mjs"), "export function scaled(values, by) {\n  return values.map((v) => v * by);\n}\n");
  writeFileSync(join(dir, "tools", "scale.d.mts"), "export function scaled(values: readonly number[], by: number): number[]\n");
  writeFileSync(join(dir, "app", "main.ts"), 'import { scaled } from "../tools/scale.mjs";\nconsole.log(scaled([1, 2, 3], 2).join(","));\n');
  const r = await compile(join(dir, "app", "main.ts"), {
    outDir: join(dir, "app", "out"), outPath: join(dir, "app", "out", "main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);

test("so does a .d.ts twin in an app's sibling folder, whose types its .js then carries", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "declaration-twin-")));
  for (const sub of ["app", "app/out", "core"]) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, "app", "package.json"), JSON.stringify({ name: "app", type: "module" }));
  writeFileSync(join(dir, "core", "package.json"), JSON.stringify({ name: "core", type: "module" }));
  writeFileSync(join(dir, "app", "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true, module: "esnext", moduleResolution: "bundler" }, include: [".", "../core"] }));
  writeFileSync(join(dir, "core", "counter.js"), "export function makeCounter(name) {\n  const it = { name, count: 0, next() { it.count += 1; return it.count; } };\n  return it;\n}\n");
  writeFileSync(join(dir, "core", "counter.d.ts"), "export interface Counter { name: string; count: number; next(): number }\nexport function makeCounter(name: string): Counter;\n");
  writeFileSync(join(dir, "app", "main.ts"), [
    'import type { Counter } from "../core/counter.js";',
    'import { makeCounter } from "../core/counter.js";',
    "const twice = (of: Counter): number => of.next() + of.next();",
    "// The declared type is the one in force: a member it lacks is an error, so the import is not `any`.",
    "// @ts-expect-error",
    "const missing = (of: Counter): unknown => of.absent;",
    'console.log(twice(makeCounter("a")), typeof missing);',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "app", "main.ts"), {
    outDir: join(dir, "app", "out"), outPath: join(dir, "app", "out", "main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);

// The app is written to the declarations, and the JavaScript's inferred types are narrower (an options object's
// destructured default names only the defaulted fields): the app's code is checked against what its author wrote.
test("code written to a hidden twin's declarations is not refused for what inference makes of the .js", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "declaration-twin-")));
  for (const sub of ["app", "app/out", "core"]) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, "app", "package.json"), JSON.stringify({ name: "app", type: "module" }));
  writeFileSync(join(dir, "core", "package.json"), JSON.stringify({ name: "core", type: "module" }));
  writeFileSync(join(dir, "app", "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true, module: "esnext", moduleResolution: "bundler" }, include: [".", "../core"] }));
  writeFileSync(join(dir, "core", "start.js"), "export function start(name, { size = 4, log } = {}) {\n  if (log) log(name);\n  return size;\n}\n");
  writeFileSync(join(dir, "core", "start.d.ts"), "export function start(name: string, options?: { size?: number; log?: (line: string) => void }): number;\n");
  writeFileSync(join(dir, "app", "main.ts"), 'import { start } from "../core/start.js";\nconsole.log(start("a", { log: (line) => console.log(line) }));\n');
  const r = await compile(join(dir, "app", "main.ts"), {
    outDir: join(dir, "app", "out"), outPath: join(dir, "app", "out", "main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);

// That second check reads legacy decorators as the first does.
test("nor is its file when it has legacy decorators", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "declaration-twin-")));
  for (const sub of ["app", "app/out", "core"]) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, "app", "package.json"), JSON.stringify({ name: "app", type: "module" }));
  writeFileSync(join(dir, "core", "package.json"), JSON.stringify({ name: "core", type: "module" }));
  writeFileSync(join(dir, "app", "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true, experimentalDecorators: true, module: "esnext", moduleResolution: "bundler" }, include: [".", "../core"] }));
  writeFileSync(join(dir, "core", "start.js"), "export function start(name, { size = 4, log } = {}) {\n  if (log) log(name);\n  return size;\n}\n");
  writeFileSync(join(dir, "core", "start.d.ts"), "export function start(name: string, options?: { size?: number; log?: (line: string) => void }): number;\n");
  writeFileSync(join(dir, "app", "main.ts"), 'import { start } from "../core/start.js";\nconst mark = (_c: unknown, _m: unknown, _i: number): void => {};\nclass Named { constructor(@mark readonly name: string) {} }\nconsole.log(start(new Named("a").name, { log: (line) => console.log(line) }));\n');
  const r = await compile(join(dir, "app", "main.ts"), {
    outDir: join(dir, "app", "out"), outPath: join(dir, "app", "out", "main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);

// The WasmGC lane has no engine either: a static import of such a module compiles it, and what it imports. One reached only
// by import() stays the page's to provide, as before.
test("a WasmGC program compiles the .mjs twins it imports statically, and leaves import() to the page", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "declaration-twin-")));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "app", type: "module" }));
  writeFileSync(join(dir, "scale.mjs"), 'import { twice } from "./twice.mjs";\nexport function scaled(values, by) {\n  return { values: values.map((v) => twice(v) * by) };\n}\n');
  writeFileSync(join(dir, "scale.d.mts"), "export interface Scaled { values: number[] }\nexport function scaled(values: readonly number[], by: number): Scaled;\n");
  writeFileSync(join(dir, "twice.mjs"), "export const twice = (v) => v * 2;\n");
  writeFileSync(join(dir, "twice.d.mts"), "export function twice(v: number): number;\n");
  writeFileSync(join(dir, "page.mjs"), "export const there = () => 7;\n");
  writeFileSync(join(dir, "page.d.mts"), "export function there(): number;\n");
  writeFileSync(join(dir, "main.ts"), [
    'import { scaled, type Scaled } from "./scale.mjs";',
    "const show = (s: Scaled): string => s.values.join();",
    "console.log(show(scaled([1, 2, 3], 2)));",
    'import("./page.mjs").then((m) => console.log(m.there()), (e) => console.log(String(e).includes("it was not provided")));',
    "",
  ].join("\n"));
  const outPath = join(dir, "main.wasm"), lines: string[] = [];
  const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native" });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
  const i = await instantiateWasmGc(readFileSync(outPath), {});
  const log = vi.spyOn(console, "log").mockImplementation((...line: unknown[]) => void lines.push(line.join(" ")));
  try {
    (i.exports as unknown as { main(): void }).main();
    await vi.waitFor(() => expect(lines.length).toBe(2), 5_000);
  } finally { log.mockRestore(); }
  expect(lines).toEqual(["4,8,12", "true"]);
}, 600_000);
