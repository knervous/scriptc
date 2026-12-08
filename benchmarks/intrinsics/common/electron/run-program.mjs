// One intrinsics program in this realm (electron.mjs): the same code in Node, Electron's main and utility processes,
// worker_threads, renderer pages and their Workers. A job is
//   { kind: "js", url }                          a program's TypeScript (baseline.ts or main.ts), run by importing it
//   { kind: "wasm", url }                        the program compiled to WasmGC, through instantiateWasmGc
//   { kind: "threads", url, driver, workers }    a threads=shared program through startWasmGcThreads, driven by the
//                                                app's threaded.mjs (common/threads.mjs)
// and answers { stdout, instantiateMs?, environment? }. Programs print result lines and `time ...` lines, timed inside
// the program around the work only, so a layer's start-up is not in them.
export async function runProgram(job, { host, read }) {
  const out = [];
  const push = (...a) => out.push(a.map(String).join(" "));
  if (job.kind === "js") {
    const log = console.log;
    console.log = push;
    // A fresh module instance per run, in a realm that runs more than one (the main process).
    try { await import(`${job.url}?run=${job.run ?? 0}`); } finally { console.log = log; }
    return { stdout: out.join("\n") + "\n" };
  }
  const bytes = await read(job.url);
  if (job.kind === "wasm") {
    const t0 = performance.now();
    const m = await host.instantiateWasmGc(bytes, { log: push, error: push });
    const instantiateMs = performance.now() - t0;
    await m.main();
    await new Promise((r) => setTimeout(r, 0));
    while (m.pendingTimers() > 0) await new Promise((r) => setTimeout(r, 2));
    m.stopTimers();
    return { stdout: out.join("\n") + "\n", instantiateMs };
  }
  if (job.kind === "threads") {
    const driver = await import(job.driver);
    const threads = await host.startWasmGcThreads(bytes, { workers: job.workers, ...(driver.memory ? { memory: new WebAssembly.Memory(driver.memory) } : {}) });
    try { return { stdout: await driver.run(threads), environment: threads.environment }; } finally { await threads.terminate(); }
  }
  throw new Error(`run-program: unknown job kind ${job.kind}`);
}
