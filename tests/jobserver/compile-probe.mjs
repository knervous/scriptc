// Counts the compiler's compile() calls in flight across the processes of a run, for gate-jobserver.test.mjs. Loaded
// into every Node process (NODE_OPTIONS=--import=<this file>) with JOBSERVER_COMPILE_PROBE=<dir>: each process's
// outermost compile() keeps a file in <dir>/flight while it runs, and the most files a process saw there (its own
// included) goes to <dir>/peak-<pid>. Without JOBSERVER_COMPILE_PROBE it does nothing.
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";

const dir = process.env.JOBSERVER_COMPILE_PROBE;
if (dir) {
  const flight = path.join(dir, "flight");
  fs.mkdirSync(flight, { recursive: true });
  let depth = 0, seq = 0, peak = 0;
  globalThis[Symbol.for("jobserver.compileProbe")] = {
    enter() {
      if (depth++ > 0) return null;
      const file = path.join(flight, `${process.pid}-${seq++}`);
      fs.writeFileSync(file, "");
      const n = fs.readdirSync(flight).length;
      if (n > peak) fs.writeFileSync(path.join(dir, `peak-${process.pid}`), String((peak = n)));
      return file;
    },
    leave(file) {
      depth--;
      if (file) fs.rmSync(file, { force: true });
    },
  };
  // The compiler's entry is served wrapped: its own module (under a query) re-exported, compile() counted.
  registerHooks({
    load(url, context, nextLoad) {
      if (!/\/packages\/compiler\/dist\/index\.js$/.test(url)) return nextLoad(url, context);
      const real = JSON.stringify(`${url}?compile-probe=real`);
      return {
        format: "module", shortCircuit: true,
        source: `export * from ${real};
import { compile as real } from ${real};
const probe = globalThis[Symbol.for("jobserver.compileProbe")];
export async function compile(...args) { const file = probe.enter(); try { return await real(...args); } finally { probe.leave(file); } }
`,
      };
    },
  });
}
