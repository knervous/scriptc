// Untyped JavaScript as native page programs (native any: `experimentalTsNativeAny` with
// SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY=1): each file in cases/ is compiled to an executable, run, and its output compared
// with the same file under Node. Exits 1 on a difference, a refusal, or a statement put off until run time.
//
// usage: node tests/untyped-js/run.mjs [--small] [--jobs N] [case ...]   (after pnpm build)
//   --small: compiled for size (`smallCode`), so on Linux equal functions fold where clang finds lld.
//   --jobs N: N cases at once, each in a worker process and a job slot of the pool the environment names
//   (tests/harness/case-pool.mjs); 0 for every core. The output is the serial run's.
//   The host archive, the LLVM pack and the runtime pack as for any native page program (SCRIPTW_HOST_PACK,
//   SCRIPTW_LLVM_PACK, SCRIPTW_RUNTIME_PACK).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isCaseWorker, jobsArgument, runCases, serveCases, withoutJobs } from "../harness/case-pool.mjs";
import { requirePinnedNode } from "../../scripts/node-pin.mjs";

// The expected output is Node's own: the Node .node-version pins, as CI runs it (scripts/node-pin.mjs).
if (!isCaseWorker()) requirePinnedNode("untyped-js");
process.env.SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY = "1";
const here = dirname(fileURLToPath(import.meta.url));
const { compile } = await import(pathToFileURL(join(here, "../../packages/compiler/dist/index.js")).href);
const args = withoutJobs(process.argv.slice(2));
const small = args.includes("--small"), wanted = args.filter((a) => a !== "--small");
const cases = readdirSync(join(here, "cases")).filter((f) => f.endsWith(".js") && (wanted.length === 0 || wanted.includes(f.slice(0, -3))));
const work = mkdtempSync(join(tmpdir(), "scriptw-untyped-js-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

/** One case: compiled, run and compared; its report lines, the first `ok` or `FAIL`. */
async function runCase(file) {
  const entry = join(here, "cases", file), exe = join(work, file.slice(0, -3));
  const want = spawnSync(process.execPath, [entry], { encoding: "utf8", timeout: 60_000 }).stdout;
  const deferred = [];
  let r;
  try {
    r = await compile(entry, {
      outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true, nodeBuiltins: "native", npmStatic: "auto",
      projectLib: true, smallCode: small, experimentalTsNativeAny: true, outPath: exe, outDir: work, onDeferred: (d) => deferred.push(...d),
    });
  } catch (e) {
    // A compile that throws (a link failure, a host archive out of step with the runtime) fails this case, not the run.
    const lines = String(e?.message ?? e).split("\n").filter((l) => !/^ld: warning|^\s*$/.test(l));
    return { ok: false, lines: [`FAIL ${file}`, ...lines.slice(0, 8).map((l) => `  ${l.slice(0, 300)}`)] };
  }
  const problems = [...(r.diagnostics ?? []), ...deferred].map((d) => `${d.code} ${d.message}`);
  const got = r.ok ? spawnSync(exe, [], { encoding: "utf8", timeout: 60_000 }) : null;
  const same = got !== null && got.stdout === want;
  if (same && deferred.length === 0) return { ok: true, lines: [`ok   ${file}`] };
  const lines = [`FAIL ${file}`];
  for (const p of problems.slice(0, 8)) lines.push(`  ${p}`);
  if (got && !same) {
    const a = want.split("\n"), b = got.stdout.split("\n");
    for (let i = 0, shown = 0; i < Math.max(a.length, b.length) && shown < 8; i++) if (a[i] !== b[i]) { shown++; lines.push(`  line ${i + 1}: want ${JSON.stringify(a[i])}, got ${JSON.stringify(b[i])}`); }
    if (got.stderr || got.error) lines.push(`  ${String(got.error ?? got.stderr).slice(0, 600)}`);
  }
  return { ok: false, lines };
}

if (isCaseWorker()) serveCases(runCase);
else {
  const failed = await runCases({ items: cases, jobs: jobsArgument(process.argv.slice(2)), runCase, script: fileURLToPath(import.meta.url), args });
  console.log(`${cases.length - failed} of ${cases.length} cases match Node`);
  process.exit(failed ? 1 : 0);
}
