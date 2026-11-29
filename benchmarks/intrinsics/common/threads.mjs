// The threaded lanes of an intrinsics app (run.mjs --threads, and blur/lanes.mjs): an app with a threaded program has
// <app>/threaded.mjs, which names the program and drives it:
//   export const program = "shared.ts";       the threads=shared program: its exported functions are the calls
//   export const memory = { initial, maximum, shared: true };   optional: the shared memory's descriptor
//   export const jsReference = { name, argv, note };            optional: the threaded JavaScript reference lane
//   export const timeKey = "time.crc32";                        optional: the time line the lanes compare (default time)
//   export async function run(threads) { ... return "<result lines>\ntime <ms>\n"; }
// `threads` is what startWasmGcThreads (the compiler's host loader) answers. The program is built with
// compile(entry, { capabilities: "threads=shared" }), the switch `scriptw build --capabilities threads=shared` passes,
// and run by threads-run.mjs under Node's worker_threads and by threads-browser.mjs in headless Chromium, cross-origin
// isolated, one module Worker per thread. Every lane runs `runs` times and records the median.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const RUNS = 3, COUNTS = [1, 2, 4];

/** Runs `cmd argv` `runs` times; the lane is the median run by its `timeKey` line (default `time`). */
export function medianRun(cmd, argv, { cwd, runs = RUNS, note, extra = {}, timeKey = "time" }) {
  const outs = [];
  let said = "";
  for (let i = 0; i < runs; i++) {
    const r = spawnSync(cmd, argv, { encoding: "utf8", cwd, maxBuffer: 1 << 26 });
    if (r.status !== 0) return { error: (r.stderr || r.stdout).slice(0, 300) };
    outs.push(r.stdout);
    said = r.stderr.trim();
  }
  if (said) note = `${note} (${said})`;
  const time = (o) => Number(o.match(new RegExp(`^${timeKey.replace(".", "\\.")} (\\S+)`, "m"))[1]);
  const sorted = [...outs].sort((a, b) => time(a) - time(b));
  return { stdout: sorted[Math.floor(runs / 2)], note, runs: outs.map(time), ...extra };
}

/** Whether the app has a threaded program. */
export const hasThreads = (dir) => fs.existsSync(path.join(dir, "threaded.mjs"));

/** The app's WasmGC threads=shared lanes: `wasmgc threads=shared N` under Node and `wasmgc threads=shared chromium N`
 * in Chromium (when Playwright resolves), N in `counts`. */
export async function threadedLanes({ repo, dir, runs = RUNS, counts = COUNTS, browser = true }) {
  const dist = path.join(repo, "packages/compiler/dist");
  const { compile } = await import(pathToFileURL(path.join(dist, "index.js")).href);
  const driver = await import(pathToFileURL(path.join(dir, "threaded.mjs")).href);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `intrinsics-${path.basename(dir)}-threads-`));
  const lanes = {};
  try {
    const wasm = path.join(work, `${path.basename(driver.program, ".ts")}.wasm`);
    const t = performance.now();
    const r = await compile(path.join(dir, driver.program), { outputKind: "wasmgc", outDir: work, outPath: wasm, release: true, capabilities: "threads=shared" });
    if (!r.ok) {
      const error = r.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ").slice(0, 400);
      for (const n of counts) lanes[`wasmgc threads=shared ${n}`] = { error };
      return lanes;
    }
    const built = { bytes: fs.statSync(wasm).size, compileMs: performance.now() - t, capabilities: r.artifact.capabilities.key, explainCapabilities: r.artifact.explainCapabilities };
    const host = pathToFileURL(path.join(dist, "backend/wasmgc/host.js")).href;
    for (const n of counts) lanes[`wasmgc threads=shared ${n}`] = medianRun(process.execPath, [path.join(here, "threads-run.mjs"), dir, wasm, String(n), host],
      { cwd: dir, runs, timeKey: driver.timeKey, note: `${n} worker_threads, one instance each on one shared WebAssembly.Memory (startWasmGcThreads)`, extra: built });
    if (!browser) return lanes;
    let playwright = true;
    try { createRequire(path.join(here, "threads-browser.mjs")).resolve("playwright"); } catch { playwright = false; }
    for (const n of counts) lanes[`wasmgc threads=shared chromium ${n}`] = playwright
      ? medianRun(process.execPath, [path.join(here, "threads-browser.mjs"), dir, wasm, String(n), dist],
        { cwd: dir, runs, timeKey: driver.timeKey, note: `headless Chromium, cross-origin isolated, ${n} module Workers (startWasmGcThreads)`, extra: built })
      : { error: "Playwright is not resolvable (NODE_PATH)" };
    return lanes;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
