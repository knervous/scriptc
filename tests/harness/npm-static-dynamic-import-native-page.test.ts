// A package loaded on first use through a literal `import("pkg/sub")` in a native page program (the browser target on
// the LLVM lane) with --npm-static auto. Auto detection judged only the program's import and export declarations, so a
// package reached only by import() was never considered: it went to the embedded engine, and the page program called
// the engine's dynamic import (scr_jsval_import_dyn), which a native page program with no JavaScript engine does not
// link (undefined symbols at link time). The import() now counts as an edge, judged by the same bar as a static import,
// and the package compiles into the program.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a package reached only by a literal import() compiles into a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "npm-static-dynamic-import-"));
  mkdirSync(join(dir, "out"));
  mkdirSync(join(dir, "node_modules/pkg"), { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler" } }));
  writeFileSync(join(dir, "node_modules/pkg/package.json"), JSON.stringify({
    name: "pkg", version: "1.0.0", type: "module",
    exports: {
      ".": { types: "./index.d.ts", import: "./index.js" },
      "./decoder": { types: "./decoder.d.ts", import: "./decoder.js" },
    },
  }));
  writeFileSync(join(dir, "node_modules/pkg/index.js"), "export const version = 1;\n");
  writeFileSync(join(dir, "node_modules/pkg/index.d.ts"), "export declare const version: number;\n");
  writeFileSync(join(dir, "node_modules/pkg/decoder.js"), [
    "export const Decoder = {",
    "  ready: Promise.resolve(),",
    "  decode(bytes) { let sum = 0; for (let i = 0; i < bytes.length; i++) sum += bytes[i]; return sum; },",
    "};",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "node_modules/pkg/decoder.d.ts"), "export declare const Decoder: { ready: Promise<void>; decode(bytes: Uint8Array): number };\n");
  writeFileSync(join(dir, "main.ts"), [
    "let loaded: Promise<number> | null = null;",
    "function decodeLater(bytes: Uint8Array): Promise<number> {",
    '  loaded ??= import("pkg/decoder").then(async ({ Decoder }) => { await Decoder.ready; return Decoder.decode(bytes); });',
    "  return loaded;",
    "}",
    "void decodeLater(new Uint8Array([1, 2, 3])).then((n) => console.log(n));",
    "",
  ].join("\n"));
  const outPath = join(dir, "out/main.ll");
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath, outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
  const ir = readFileSync(outPath, "utf8");
  expect(ir.includes("scr_jsval_import_dyn")).toBe(false);
  expect(ir.includes("scr_island_entry_module")).toBe(false);
}, 600_000);
