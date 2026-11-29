// The blur app's thread lanes (RESULTS.md, Threads), all running the same kernel and printing the same image hash:
//   js (median), js+fallback (median)  baseline.ts and main.ts again: the table's single-threaded references
//   js 4 workers                   node workers.ts 4: worker_threads over SharedArrayBuffers
//   js threads=off (task ring)     node threads.ts: createTaskRing's owner-thread drain
//   wasmgc threads=shared N        shared.ts built with capabilities threads=shared and run by startWasmGcThreads,
//                                  one instance per worker_thread on one shared memory (threaded.mjs and
//                                  ../common/threads.mjs), N = 1, 2, 4
//   wasmgc threads=shared chromium N  the same module in headless Chromium, cross-origin isolated, one module
//                                  Worker per thread (../common/threads-browser.mjs; needs Playwright)
//   native threads N               shared.ts built as a thread-instanced library (native-shared.json), driven by
//                                  native-host.c: N pthreads, one runtime instance each, N = 1, 2, 4 (needs clang)
// Thread timings vary more than single-threaded ones: each lane runs RUNS times and records the median.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { COUNTS, RUNS, medianRun, threadedLanes } from "../common/threads.mjs";
import { jsReference } from "./threaded.mjs";

export default async function ({ repo, dir, noNative }) {
  const dist = path.join(repo, "packages/compiler/dist");
  const { compileLibrary } = await import(pathToFileURL(path.join(dist, "index.js")).href);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "intrinsics-blur-threads-"));
  const run = (cmd, argv, note, extra = {}) => medianRun(cmd, argv, { cwd: dir, runs: RUNS, note, extra });
  const lanes = {};
  // The Threads table's single-threaded references, with the same runs and median as the thread lanes.
  lanes["js (median)"] = run(process.execPath, [path.join(dir, "baseline.ts")], "baseline.ts, the js lane's program");
  lanes["js+fallback (median)"] = run(process.execPath, [path.join(dir, "main.ts")], "main.ts, the js+fallback lane's program: the thread lanes' kernel");
  lanes[jsReference.name] = run(process.execPath, jsReference.argv.map((a, i) => i === 0 ? path.join(dir, a) : a), jsReference.note);
  lanes["js threads=off (task ring)"] = run(process.execPath, [path.join(dir, "threads.ts")], "createTaskRing threads=off: each band published and drained on the owner thread");

  // WasmGC: shared.ts built threads=shared (an imported shared memory, its exported functions the calls) and run by
  // the host loader on worker_threads and in Chromium.
  Object.assign(lanes, await threadedLanes({ repo, dir }));

  if (!noNative) {
    // shared.ts as a thread-instanced library (native-shared.json) and native-host.c, its pthreads host.
    const t = performance.now();
    const profile = JSON.parse(fs.readFileSync(path.join(dir, "native-shared.json"), "utf8"));
    profile.entry = path.join(dir, profile.entry);
    fs.writeFileSync(path.join(work, "profile.json"), JSON.stringify(profile));
    const lib = await compileLibrary({ profilePath: path.join(work, "profile.json"), outDir: work });
    const exe = path.join(work, "native-host");
    const cc = lib.ok ? spawnSync(process.env.CC ?? "clang", ["-std=c11", "-O2", "-pthread", path.join(dir, "native-host.c"), lib.archivePath, "-lm", "-o", exe], { encoding: "utf8" }) : null;
    const error = !lib.ok ? lib.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ").slice(0, 400) : cc.status !== 0 ? `cc: ${cc.stderr.slice(0, 300)}` : null;
    for (const c of COUNTS) lanes[`native threads ${c}`] = error ? { error }
      : run(exe, [String(c)], `shared.ts as a thread-instanced library: ${c} pthreads, one runtime instance each, on this host's buffers`, { bytes: fs.statSync(exe).size, compileMs: performance.now() - t });
  }
  fs.rmSync(work, { recursive: true, force: true });
  return lanes;
}
