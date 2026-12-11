// The native suites' runner loop (tests/typed-source/run.mjs, tests/untyped-js/run.mjs): each case compiled, run and
// judged by the suite's `runCase`, serially or, with `--jobs N`, in up to N worker processes at once.
//
// A compile keeps its settings in module state, so two cannot share a process: each worker is the suite's own script,
// forked with SCRIPTW_CASE_WORKER=1, and runs one case at a time. Under a GNU make jobserver (`tools/jobs run`, make,
// cargo: scripts/jobserver.mjs) every case in flight holds a job slot, the first one this process's own, so the suite
// takes no more of the machine than the pool lends it; without one, N cases run at once. The output is the serial
// run's: each case's lines in case order, printed as soon as every case before it has finished, then the count.
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { jobserver } from "../../scripts/jobserver.mjs";

/** `--jobs N` (`--jobs=N`) in `argv`: N, 0 for the machine's cores; 1 when absent. Throws on a value that is not a count. */
export function jobsArgument(argv) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = a === "--jobs" ? argv[i + 1] : a.startsWith("--jobs=") ? a.slice("--jobs=".length) : undefined;
    if (value === undefined) continue;
    if (!/^\d+$/.test(value)) throw new Error(`--jobs takes a count, not ${JSON.stringify(value)}`);
    return Number(value) === 0 ? availableParallelism() : Number(value);
  }
  return 1;
}

/** `argv` without `--jobs N`. */
export function withoutJobs(argv) {
  const out = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--jobs") { i++; continue; }
    if (argv[i].startsWith("--jobs=")) continue;
    out.push(argv[i]);
  }
  return out;
}

export const isCaseWorker = () => process.env.SCRIPTW_CASE_WORKER === "1";

/** `runCase(item)`, with an exception it throws reported as the case's failure. */
async function guarded(runCase, item, name) {
  try { return await runCase(item); }
  catch (e) { return { ok: false, lines: [`FAIL ${name(item)}`, `  ${String(e?.stack ?? e).slice(0, 600)}`] }; }
}

/** In a worker: answers each case the parent sends with what `runCase` made of it, until the parent disconnects. */
export function serveCases(runCase, name = String) {
  process.on("message", async ({ index, item }) => {
    const { ok, lines } = await guarded(runCase, item, name);
    process.send({ index, ok, lines });
  });
  process.on("disconnect", () => process.exit(0));
}

/** Runs every one of `items` (`name(item)` names it in a crash report), `jobs` at once, and prints each one's lines in
 * order. With one job they run in this process through `runCase`; with more, in workers forked from `script` with
 * `args`. Answers how many failed. */
export async function runCases({ items, jobs, runCase, script, args, name = String }) {
  if (jobs <= 1 || items.length <= 1) {
    let failed = 0;
    for (const item of items) {
      const { ok, lines } = await guarded(runCase, item, name);
      for (const line of lines) console.log(line);
      if (!ok) failed++;
    }
    return failed;
  }
  const slots = jobserver();
  const results = new Array(items.length);
  let printed = 0, failed = 0, next = 0;
  const flush = () => {
    while (printed < items.length && results[printed] !== undefined) {
      const { ok, lines } = results[printed++];
      for (const line of lines) console.log(line);
      if (!ok) failed++;
    }
  };
  const idle = [];
  const workers = new Set();
  let done;
  const finished = new Promise((resolve) => { done = resolve; });
  const settle = (index, result) => { results[index] = result; flush(); if (printed === items.length) done(); };
  const spawnWorker = () => {
    const child = fork(script, args, { env: { ...process.env, SCRIPTW_CASE_WORKER: "1" }, stdio: ["ignore", "inherit", "inherit", "ipc"] });
    const worker = { child, index: -1, slot: null };
    workers.add(worker);
    child.on("message", ({ index, ok, lines }) => {
      const slot = worker.slot;
      worker.index = -1; worker.slot = null;
      if (slot) slots?.release(slot);
      idle.push(worker);
      settle(index, { ok, lines });
      dispatch();
    });
    child.on("exit", (code, signal) => {
      workers.delete(worker);
      const at = idle.indexOf(worker);
      if (at >= 0) idle.splice(at, 1);
      if (worker.index < 0) return;
      // A worker that dies in a case (a crash in the compiler or the runtime it loaded) fails that case alone.
      const index = worker.index;
      if (worker.slot) slots?.release(worker.slot);
      settle(index, { ok: false, lines: [`FAIL ${name(items[index])}`, `  the worker running it exited (${signal ?? `code ${code}`})`] });
      if (printed < items.length) { idle.push(spawnWorker()); dispatch(); }
    });
    return worker;
  };
  let dispatching = false;
  const dispatch = async () => {
    if (dispatching) return;
    dispatching = true;
    try {
      while (next < items.length && idle.length > 0) {
        const slot = slots ? await slots.acquire() : null;
        const worker = idle.shift();
        if (!worker) { if (slot) slots.release(slot); break; }
        const index = next++;
        worker.index = index; worker.slot = slot;
        worker.child.send({ index, item: items[index] });
      }
    } finally { dispatching = false; }
  };
  for (let i = 0; i < Math.min(jobs, items.length); i++) idle.push(spawnWorker());
  await dispatch();
  await finished;
  for (const w of workers) w.child.disconnect?.();
  return failed;
}
