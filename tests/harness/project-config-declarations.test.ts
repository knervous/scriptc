// A program compiled under another tsconfig (CompileBaseOptions.projectConfig: a native page program's worker module
// under the page program's config) takes that config's declaration files (`include`), as it takes its options: a
// global augmentation the page's config includes types the module's reads, though the config nearest the module (a
// solution-style file here) includes nothing. Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("projectConfig brings its config's declaration files", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "project-config-declarations-")));
  const outDir = join(dir, "out");
  for (const sub of ["out", "page", "worker"]) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, "page", "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true }, include: [".", "../worker"] }));
  writeFileSync(join(dir, "page", "globals.d.ts"), "declare var pageFlag: string | undefined;\n");
  writeFileSync(join(dir, "worker", "tsconfig.json"), JSON.stringify({ files: [], references: [{ path: "../page" }] }));
  writeFileSync(join(dir, "worker", "main.ts"), "const flag: string = globalThis.pageFlag ?? \"unset\";\nconsole.log(flag);\n");
  const codes = async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "worker", "main.ts"), { outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", ...opts });
    return r.ok ? [] : r.diagnostics.map((d) => d.code);
  };
  expect(await codes({ projectConfig: join(dir, "page", "tsconfig.json") })).toEqual([]);
  expect(await codes({})).toContain("SC0001");
}, 600_000);
