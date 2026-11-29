// The intrinsics benchmarks' threaded programs (benchmarks/intrinsics/<app>/threaded.mjs): each app's threads=shared
// program, run through startWasmGcThreads on 1 and 3 worker_threads, and its JavaScript workers version on 3, print
// exactly main.ts's result lines (every line but the `time` ones).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, expect, test } from "vitest";
import { compile } from "../../packages/compiler/src/index.js";

const repo = resolve(import.meta.dirname, "../..");
const bench = join(repo, "benchmarks/intrinsics");
const host = pathToFileURL(join(repo, "packages/compiler/dist/backend/wasmgc/host.js")).href;
const APPS = ["blur", "f16-mesh", "bitset", "hash", "particles"];
const dir = mkdtempSync(join(tmpdir(), "scriptc-intrinsics-threads-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const results = (cmd: string, args: string[], cwd: string) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 240000 });
  if (r.status !== 0) throw new Error(`${args.join(" ")} exited ${r.status}: ${r.stderr.slice(0, 600)}`);
  return r.stdout.split("\n").filter((l) => l && !l.startsWith("time"));
};

test.each(APPS)("%s: the threaded programs print main.ts's result lines", async (app) => {
  const appDir = join(bench, app);
  expect(existsSync(join(appDir, "threaded.mjs"))).toBe(true);
  const { program } = await import(pathToFileURL(join(appDir, "threaded.mjs")).href);
  const outPath = join(dir, `${app}.wasm`);
  const r = await compile(join(appDir, program), { outputKind: "wasmgc", outDir: dir, outPath, release: true, capabilities: "threads=shared" });
  expect(r.ok).toBe(true);
  const reference = results(process.execPath, [join(appDir, "main.ts")], appDir);
  expect(reference.length).toBeGreaterThan(0);
  for (const workers of ["1", "3"])
    expect(results(process.execPath, [join(bench, "common/threads-run.mjs"), appDir, outPath, workers, host], appDir)).toEqual(reference);
  expect(results(process.execPath, [join(appDir, "workers.ts"), "3"], appDir)).toEqual(reference);
});
