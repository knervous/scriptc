// A utility type over a type a declaration file describes, on the browser target: `Pick<Instance, "exports" |
// "memory">` behind the program's own alias, where Instance is the interface a `.d.ts` declares for the JavaScript
// beside it (an Emscripten or wasm-bindgen factory's instance). The declared type is a page value, and so is the
// utility type over it (the members it keeps are the page object's own); it was refused as a shape whose members a
// declaration file declares. Compiled as far as its IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a utility type over a declared page type compiles as the page object", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pick-of-declared-type-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler" } }));
  writeFileSync(join(dir, "instance.js"), "export function makeInstance() { return { exports: { add: (a, b) => a + b }, memory: { size: 3 }, extra: 7 }; }\n");
  writeFileSync(join(dir, "instance.d.ts"), [
    "export interface Instance {",
    "  exports: Record<string, (...args: number[]) => number>;",
    "  memory: { size: number };",
    "  extra: number;",
    "}",
    "export function makeInstance(): Instance;",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "main.ts"), [
    'import type { Instance } from "./instance.js";',
    'type Core = Pick<Instance, "exports" | "memory">;',
    "let core: Core | null = null;",
    "export function install(c: Core): void { core = c; }",
    "export function size(): number { return core ? core.memory.size : -1; }",
    "console.log(size());",
    "",
  ].join("\n"));
  for (const outputKind of ["wasmgc", "ir"] as const) {
    const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, `main.${outputKind}`), outputKind, browser: true, dynModel: "native", ...(outputKind === "ir" ? { backend: "llvm" as const } : {}) });
    expect((r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${d.message}`)).toEqual([]);
  }
}, 600_000);
