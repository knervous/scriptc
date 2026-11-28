// Page workers natively (packages/compiler/src/index.ts buildWorkerPieces): a `--browser` program that constructs a
// dedicated Worker, by `new Worker(new URL(...))` or a `?worker` import, builds as one executable whose worker modules
// are pieces the host's workers.rs starts, each on a thread of its own in a runtime instance of its own. The oracle is
// Node with tests/page-workers/node-page-worker-shim.mjs, a page Worker over node:worker_threads.
//
// The pieces run on the host's workers, so this lane links the generic host's archive: SCRIPTC_HOST_LIB (with
// SCRIPTC_HOST_LINK_ARGS) or a host pack (SCRIPTW_HOST_PACK). Without one, it is skipped.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const repo = join(import.meta.dirname, "../..");
const programs = join(repo, "tests/page-workers");
const host = Boolean(process.env["SCRIPTC_HOST_LIB"] || process.env["SCRIPTW_HOST_PACK"]);
const supported = host && process.platform === "linux" && process.env["SCRIPTC_SAN"] !== "1";

function oracle(main: string) {
  const r = spawnSync(process.execPath, ["--no-warnings", "--import", join(programs, "node-page-worker-shim.mjs"), main], { encoding: "utf8", timeout: 60_000 });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
}

describe.skipIf(!supported)("page workers in a native page program", () => {
  for (const name of ["square", "counter"]) {
    test(name, async () => {
      const main = join(programs, name, "main.ts");
      const outDir = mkdtempSync(join(tmpdir(), `page-workers-${name}-`));
      const result = await compile(main, { outDir, outPath: join(outDir, name), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev" });
      if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
      const native = spawnSync(result.binaryPath, [], { encoding: "utf8", timeout: 60_000 });
      const node = oracle(main);
      expect(node.status).toBe(0);
      expect({ stdout: native.stdout, stderr: native.stderr, status: native.status }).toEqual(node);
    }, 600_000);
  }
});
