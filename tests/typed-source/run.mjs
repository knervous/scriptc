// TypeScript sources as native page programs with native any (`experimentalTsNativeAny` with
// SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY=1): each file in cases/ is compiled to an executable, run, and its output compared
// with the same file under Node (which strips the types, so no enums or parameter properties), or with the .out file
// beside it. Files in partial/ are compiled with `experimentalTsFences`: they hold refused code that never runs. Files in
// untyped/ are compiled with `experimentalTsUntyped`, and the lists and objects they copy between untyped and typed code
// (SCRIPTC_TRACE_COPIES=1) have to be the ones in the .copies file beside them: without one, none. Files in assigned-fields/ have `useDefineForClassFields: false`, which Node's type stripping ignores. Exits 1 on a difference, a refusal, or (cases/) a statement put off until run time.
//
// usage: node tests/typed-source/run.mjs [--small] [--jobs N] [case ...]   (after pnpm build)
//   --small: compiled for size (`smallCode`), so on Linux equal functions fold where clang finds lld.
//   --jobs N: N cases at once, each in a worker process and a job slot of the pool the environment names
//   (tests/harness/case-pool.mjs); 0 for every core. The output is the serial run's.
//   The host archive, the LLVM pack and the runtime pack as for any native page program (SCRIPTW_HOST_PACK,
//   SCRIPTW_LLVM_PACK, SCRIPTW_RUNTIME_PACK).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isCaseWorker, jobsArgument, runCases, serveCases, withoutJobs } from "../harness/case-pool.mjs";
import { requirePinnedNode } from "../../scripts/node-pin.mjs";

// The expected output is Node's own: the Node .node-version pins, as CI runs it (scripts/node-pin.mjs).
if (!isCaseWorker()) requirePinnedNode("typed-source");
process.env.SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY = "1";
const here = dirname(fileURLToPath(import.meta.url));
const { compile } = await import(pathToFileURL(join(here, "../../packages/compiler/dist/index.js")).href);
const args = withoutJobs(process.argv.slice(2));
const small = args.includes("--small"), wanted = args.filter((a) => a !== "--small");
const cases = ["cases", "partial", "assigned-fields", "untyped", "untyped-partial"].flatMap((dir) => readdirSync(join(here, dir)).filter((f) => f.endsWith(".ts") && (wanted.length === 0 || wanted.includes(f.slice(0, -3)))).map((f) => [dir, f]));
const work = mkdtempSync(join(tmpdir(), "scriptw-typed-source-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

/** One case: compiled, run and compared; its report lines, the first `ok` or `FAIL`. */
async function runCase([dir, file]) {
  const entry = join(here, dir, file), exe = join(work, file.slice(0, -3));
  const recorded = entry.replace(/\.ts$/, ".out");
  const want = existsSync(recorded) ? readFileSync(recorded, "utf8") : spawnSync(process.execPath, ["--no-warnings", entry], { encoding: "utf8", timeout: 60_000 }).stdout;
  const deferred = [];
  const r = await compile(entry, {
    outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true, nodeBuiltins: "native", npmStatic: "auto",
    projectLib: true, smallCode: small, experimentalTsNativeAny: true, experimentalTsFences: dir.endsWith("partial"), experimentalTsUntyped: dir.startsWith("untyped"), outPath: exe, outDir: work, onDeferred: (d) => deferred.push(...d),
  });
  const problems = [...(r.diagnostics ?? []), ...deferred].map((d) => `${d.code} ${d.message}`);
  const untyped = dir === "untyped", listed = entry.replace(/\.ts$/, ".copies");
  const got = r.ok ? spawnSync(exe, [], { encoding: "utf8", timeout: 60_000, env: untyped ? { ...process.env, SCRIPTC_TRACE_COPIES: "1" } : process.env }) : null;
  const same = got !== null && got.stdout === want;
  const copies = untyped && got ? (got.stderr.match(/^copy: .*\n/gm) ?? []).join("").replace(/(record|array):\w+/g, "$1") : "";
  const wantCopies = untyped && existsSync(listed) ? readFileSync(listed, "utf8") : "";
  if (same && copies === wantCopies && (deferred.length > 0) === dir.endsWith("partial")) return { ok: true, lines: [`ok   ${file}`] };
  const lines = [`FAIL ${file}`];
  for (const p of problems.slice(0, 8)) lines.push(`  ${p}`);
  if (got && copies !== wantCopies) lines.push(`  copies, want:\n${wantCopies}  got:\n${copies}`);
  if (got && !same) {
    const a = want.split("\n"), b = got.stdout.split("\n");
    for (let i = 0, shown = 0; i < Math.max(a.length, b.length) && shown < 8; i++) if (a[i] !== b[i]) { shown++; lines.push(`  line ${i + 1}: want ${JSON.stringify(a[i])}, got ${JSON.stringify(b[i])}`); }
    if (got.stderr || got.error) lines.push(`  ${String(got.error ?? got.stderr).slice(0, 600)}`);
  }
  return { ok: false, lines };
}

const caseName = ([, file]) => file;
if (isCaseWorker()) serveCases(runCase, caseName);
else {
  const failed = await runCases({ items: cases, jobs: jobsArgument(process.argv.slice(2)), runCase, script: fileURLToPath(import.meta.url), args, name: caseName });
  console.log(`${cases.length - failed} of ${cases.length} cases match Node`);
  process.exit(failed ? 1 : 0);
}
