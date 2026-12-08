/* A partial build whose refusal is in a package compiled from its JavaScript (--npm-static), in a file the package's
 * declarations are projected onto (here, the typedef of an interface it exports). The checker read such a file as the
 * projection of its disk text, not of the partial build's fenced text, so the fence never took effect: the same
 * refusal came back every round until the rounds ran out. The projection now starts from the fenced text. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a refusal in a projected package file is fenced", async () => {
  // Outside any node_modules: auto judges only the imports of the program's own files.
  const outDir = mkdtempSync(join(tmpdir(), "partial-fence-npm-static-"));
  const pkg = join(outDir, "node_modules", "fileio");
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(outDir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "fileio", version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(pkg, "index.d.ts"), [
    "export interface Settings { readonly root: string }",
    "export declare class FileIO {",
    "  constructor(settings: Settings);",
    "  describe(): string;",
    "  init(): Promise<void>;",
    "}",
    "",
  ].join("\n"));
  writeFileSync(join(pkg, "index.js"), [
    "export class FileIO {",
    "  constructor(settings) {",
    "    this.root = settings.root",
    "  }",
    "  describe() {",
    "    return `files under ${this.root}`",
    "  }",
    "  async init() {",
    '    return Promise.all([import("node:fs")]).then(([fs]) => {',
    "      this.fs = fs",
    "    })",
    "  }",
    "}",
    "",
  ].join("\n"));
  const file = join(outDir, "main.ts");
  writeFileSync(file, [
    'import { FileIO, type Settings } from "fileio";',
    'const settings: Settings = { root: "/data" };',
    "console.log(new FileIO(settings).describe());",
    "",
  ].join("\n"));
  const r = await compile(file, { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", experimentalUndefinedSlots: false, npmStatic: "auto", partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  // The import() in init, and the `then` callback that uses what it loads; nothing outside the package.
  const fences = (r as { partial?: { file: string; name: string; kind: string; code: string }[] }).partial ?? [];
  expect(fences.map((f) => `${f.kind} ${f.name} ${f.code}`)).toContain("function init SC2013");
  expect(fences.every((f) => f.file.endsWith(join("node_modules", "fileio", "index.js")))).toBe(true);
}, 600_000);
