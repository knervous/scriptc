// Page workers compiled as one program (CompileBaseOptions.pageWorkers) choose the packages to compile (--npm-static
// auto) from every worker's module graph. The scout walked the entry's graph only, so a package that only a later
// worker imports stayed out and its import was refused (SC2013, no engine in a native page program); the joint build
// then fell back to one piece per worker without a word, and the shared modules compiled once per worker.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a package only a later page worker imports compiles into the joint program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-workers-npm-static-"));
  mkdirSync(join(dir, "out"));
  mkdirSync(join(dir, "node_modules/pkg"), { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["esnext", "webworker"] } }));
  writeFileSync(join(dir, "node_modules/pkg/package.json"), JSON.stringify({ name: "pkg", version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(dir, "node_modules/pkg/index.js"), "export function twice(n) { return n * 2 }\n");
  writeFileSync(join(dir, "node_modules/pkg/index.d.ts"), "export declare function twice(n: number): number;\n");
  writeFileSync(join(dir, "shared.ts"), "export let count = 0;\nexport function bump(): number { return ++count; }\n");
  writeFileSync(join(dir, "left.ts"), 'import { bump } from "./shared";\nself.onmessage = () => { self.postMessage(bump()); };\n');
  writeFileSync(join(dir, "right.ts"), 'import { bump } from "./shared";\nimport { twice } from "pkg";\nself.onmessage = () => { self.postMessage(twice(bump())); };\n');
  const r = await compile(join(dir, "left.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/page-workers.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
    nativeEntry: { symbol: "sc_page_workers_start", runsLoop: false }, threadInstances: true, workerPieces: [],
    pageWorkers: [{ source: join(dir, "left.ts"), entry: "worker_left_main" }, { source: join(dir, "right.ts"), entry: "worker_right_main" }],
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
