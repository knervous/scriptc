// --npm-static auto judged every import and export declaration's package, `import type` included. A package the
// program names only in types (an editor's API types, say, while the editor itself is never loaded) was then compiled
// from its JavaScript: its declarations were hidden, and all of its code joined the program though nothing runs it.
// A type-only import or re-export has no runtime edge and is no longer judged; its package's declarations type it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { analyze } from "@scriptc/compiler";

function pkg(dir: string, name: string, js: string, dts: string): void {
  mkdirSync(join(dir, "node_modules", name), { recursive: true });
  writeFileSync(join(dir, "node_modules", name, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(dir, "node_modules", name, "index.js"), js);
  writeFileSync(join(dir, "node_modules", name, "index.d.ts"), dts);
}

test("a package named only by import type or export type is not compiled from its JavaScript", () => {
  const dir = mkdtempSync(join(tmpdir(), "npm-static-type-only-import-"));
  try {
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
    pkg(dir, "editor", "export function create(size) {\n  return { size }\n}\n", "export interface Editor { size: number }\nexport declare function create(size: number): Editor;\n");
    pkg(dir, "labels", "export function label(n) {\n  return `item ${n}`\n}\n", "export declare function label(n: number): string;\n");
    writeFileSync(join(dir, "main.ts"), [
      'import type { Editor } from "editor";',
      'import { label } from "labels";',
      'export type { Editor as Surface } from "editor";',
      "const held: Editor | null = null;",
      "console.log(label(held === null ? 1 : 2));",
      "",
    ].join("\n"));
    const { coverage } = analyze(join(dir, "main.ts"), { npmStatic: "auto" });
    expect(coverage.npmStatic).toEqual([{ package: "labels", status: "static" }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 600_000);
