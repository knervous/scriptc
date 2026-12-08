// A JavaScript class whose constructor defines its fields (`this._map = new WeakMap()`), written again by a method, in
// a native page program (the browser target on the LLVM lane). The WasmGC lane skips the field's creation bookkeeping
// until a delete has run, through a global only its runtime has ($dyn.bagDeleted); the browser target counts as that
// lane, so the LLVM backend was handed the call and refused it (SC3001 libCall:dyn.bagDeleted). Its computed-key access
// helper likewise tested for the WasmGC dyn object struct first (SC3001 dynTest:plainObject). The native page program
// now does the bookkeeping every time and takes the class chain, as the LLVM lane's other targets do. Compiled to LLVM
// IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a JavaScript class's constructor-defined field, written again, compiles in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "js-class-defined-field-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true, module: "esnext", moduleResolution: "bundler" }, include: ["."] }));
  writeFileSync(join(dir, "registry.js"), [
    "export class Registry {",
    "  constructor() {",
    "    this._map = new WeakMap();",
    "    this._ids = new Map();",
    "  }",
    "  add(item, meta) {",
    "    this._map.set(item, meta);",
    '    if (meta && typeof meta === "object" && "id" in meta) this._ids.set(meta.id, item);',
    "    return this;",
    "  }",
    "  clear() {",
    "    this._map = new WeakMap();",
    "    this._ids = new Map();",
    "    return this;",
    "  }",
    "  get(item) {",
    "    return this._map.get(item);",
    "  }",
    "}",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "main.ts"), [
    'import { Registry } from "./registry.js";',
    "const registry = new Registry();",
    'const a = { name: "a" };',
    'registry.add(a, { id: "first" });',
    "const before = JSON.stringify(registry.get(a));",
    "registry.clear();",
    "console.log(before, String(registry.get(a)));",
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
