// A native page program (the browser target on the LLVM lane) links the host island and no JavaScript engine, so a
// package it does not compile into itself has nowhere to run. Such an import embedded the package for the engine all
// the same, and the build failed at link time on the engine's symbols (scr_island_entry_module and the rest, or
// scr_jsval_import_dyn for an import()), naming no package. The import is now refused at build time (SC2013), at the
// import statement, the import() call or the createRequire call, naming the package and why it did not compile.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

// A package the bar leaves out: its JavaScript is one long line, which reads as minified, and too large for a program
// with no engine to compile all the same (over 16 KiB).
const MINIFIED = "export function sum(a){let s=0;for(let i=0;i<a.length;i++)s+=a[i];return s}export const name=\"pkg\";" +
  Array.from({ length: 700 }, (_, i) => `function q${i}(n){return n*${i + 2}}`).join("") +
  "export function twice(n){return q0(n)}\n";

function project(main: string): string {
  const dir = mkdtempSync(join(tmpdir(), "native-page-engine-import-"));
  mkdirSync(join(dir, "out"));
  mkdirSync(join(dir, "node_modules/pkg"), { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(dir, "node_modules/pkg/package.json"), JSON.stringify({ name: "pkg", version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(dir, "node_modules/pkg/index.js"), MINIFIED);
  writeFileSync(join(dir, "node_modules/pkg/index.d.ts"), "export declare function sum(a: number[]): number;\nexport declare const name: string;\nexport declare function twice(n: number): number;\n");
  writeFileSync(join(dir, "main.ts"), main);
  return dir;
}

async function diagnostics(dir: string, browser: boolean): Promise<string[]> {
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm",
    browser, ...(browser ? { dynModel: "native" as const } : { dynamic: true }), npmStatic: "auto",
  });
  return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
}

test("a static import of a package left out of a native page program is refused by name", async () => {
  const dir = project('import { sum } from "pkg";\nconsole.log(sum([1, 2, 3]));\n');
  const diags = await diagnostics(dir, true);
  // At the import and at the use of its binding, each naming the package.
  expect(diags.length).toBe(2);
  expect(diags.every((d) => d.startsWith("SC2013 importing 'pkg' needs a JavaScript engine") && d.includes("minified"))).toBe(true);
  // The ordinary native lane links the engine and embeds the package as before.
  expect(await diagnostics(dir, false)).toEqual([]);
}, 600_000);

test("an import() of a package left out of a native page program is refused by name", async () => {
  const dir = project('void import("pkg").then((m) => console.log(m.twice(2)), () => console.log("failed"));\n');
  const diags = await diagnostics(dir, true);
  expect(diags.length).toBe(1);
  expect(diags[0]!.startsWith("SC2013 importing 'pkg' needs a JavaScript engine") && diags[0]!.includes("minified")).toBe(true);
}, 600_000);

test("a small package shipped as one minified line compiles into a native page program", async () => {
  // A few kilobytes of minified JavaScript (a class-name joiner, say) cost little to compile, and with no engine there is
  // no other way to run it, so the bar's minified test gives way under 16 KiB.
  const dir = project('import { sum, twice } from "pkg";\nconsole.log(sum([1, 2, 3]), twice(2));\n');
  writeFileSync(join(dir, "node_modules/pkg/index.js"), "export function sum(a){let s=0;for(let i=0;i<a.length;i++)s+=a[i];return s}export const name=\"pkg\";export function twice(n){return n*2}\n");
  expect(await diagnostics(dir, true)).toEqual([]);
}, 600_000);
