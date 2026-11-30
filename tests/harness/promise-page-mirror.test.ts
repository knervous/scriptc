// A compiled promise that crossed to the page has a page Promise mirroring it, and the page tracks unhandled rejections
// on that mirror. Compiled code handling the promise handles the mirror too (npm-async-return-rejected-page covers the
// handled cases through the gate); this test covers the other side, which the gate cannot compare (Node's stderr for an
// unhandled rejection starts with the source line): a rejection nothing handles is reported, once, and ends the process.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";
import { wasmNodeArgs } from "../wasmgc-browser/node-flags.mjs";

const repo = join(import.meta.dirname, "../..");

describe("page mirrors of compiled promises", () => {
  for (const dynModel of ["native"] as const) {
    test(`an unhandled rejection through an async function with a page-value result is reported once (${dynModel})`, async () => {
      const dir = mkdtempSync(join(tmpdir(), "promise-mirror-"));
      mkdirSync(join(dir, "node_modules", "unh"), { recursive: true });
      writeFileSync(join(dir, "node_modules", "unh", "package.json"), JSON.stringify({ name: "unh", version: "1.0.0", type: "module", main: "index.js" }));
      writeFileSync(join(dir, "node_modules", "unh", "index.js"), `async function call(op) { return op(); }
export function run() {
  console.log("before");
  void call(() => Promise.reject(new Error("nobody handles this")));
}
`);
      writeFileSync(join(dir, "main.ts"), `// @ts-ignore: an untyped package\nimport { run } from "unh";\nrun();\n`);
      const r = await compile(join(dir, "main.ts"), { outputKind: "wasmgc", outDir: dir, outPath: join(dir, "main.wasm"), browser: true, dynModel, npmStatic: ["unh"] });
      if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
      const run = spawnSync(process.execPath, [...wasmNodeArgs, join(repo, "tests/wasmgc-browser/run-wasm.mjs"), join(dir, "main.wasm")], { encoding: "utf8", timeout: 60_000 });
      expect([run.stdout, run.status]).toEqual(["before\n", 1]);
      expect(run.stderr.split("nobody handles this").length - 1).toBe(1);
    }, 120_000);
  }
});
