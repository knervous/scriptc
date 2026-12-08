// --npm-static auto in a native page program (the browser target on the LLVM lane), which links no JavaScript engine
// to serve a package it does not compile:
// - a program module reached only through a literal import() (a page script a host loads when its page opens) is part
//   of the program, but auto detection read only the entry's static import order, so the packages that module imports
//   were never judged and their imports were refused (SC2013);
// - a package the program compiles imports another package: auto judged only the program's own imports, so the
//   second package was never judged either. With no engine, auto now closes over the compiled packages' imports, as
//   library mode does.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

function pkg(dir: string, name: string, js: string, dts: string): void {
  mkdirSync(join(dir, "node_modules", name), { recursive: true });
  writeFileSync(join(dir, "node_modules", name, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(dir, "node_modules", name, "index.js"), js);
  writeFileSync(join(dir, "node_modules", name, "index.d.ts"), dts);
}

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "npm-static-reach-"));
  mkdirSync(join(dir, "out"));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  return dir;
}

async function diagnostics(dir: string): Promise<string[]> {
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
  });
  return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
}

test("a package imported only by a module the program loads through import() compiles into a native page program", async () => {
  const dir = project({
    "main.ts": 'void import("./page.js").then((m) => m.show(3));\n',
    "page.ts": 'import { label } from "labels";\nexport function show(n: number): void { console.log(label(n)); }\n',
  });
  pkg(dir, "labels", "export function label(n) {\n  return `item ${n}`\n}\n", "export declare function label(n: number): string;\n");
  expect(await diagnostics(dir)).toEqual([]);
}, 600_000);

test("a package a compiled package imports compiles into a native page program", async () => {
  const dir = project({ "main.ts": 'import { greet } from "outer";\nconsole.log(greet("x"));\n' });
  pkg(dir, "inner", "export function wrap(s) {\n  return `[${s}]`\n}\n", "export declare function wrap(s: string): string;\n");
  pkg(dir, "outer", 'import { wrap } from "inner"\nexport function greet(name) {\n  return wrap(`hello ${name}`)\n}\n', "export declare function greet(name: string): string;\n");
  expect(await diagnostics(dir)).toEqual([]);
}, 600_000);
