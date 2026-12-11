#!/usr/bin/env node
// Which checks a tip needs, from the files it changes against the main branch.
//
//   node scripts/gate-select.mjs [--base REF] [--json]
//
// The files: those changed between the merge base of REF and HEAD, and those changed in the working tree (staged,
// unstaged, untracked). REF defaults to the branch the current one tracks (its upstream), else the remote's default
// branch (origin/HEAD). Each file names the checks it needs:
//   gate           pnpm gate: the WasmGC browser lanes, the gate's own tests, the Electron host's method lists
//   native-suites  node tests/typed-source/run.mjs and node tests/untyped-js/run.mjs: native page programs, compiled by
//                  the LLVM lane, run against the runtime pack and the host
// A change under the C runtime, the native host or the LLVM backend alone needs the native suites, not the gate; one
// under the WasmGC backend or the gate's own files needs the gate. The front end, the IR and the compiler's other shared
// parts reach both lanes, and any file this script does not know needs both: when unsure, run everything. Text that no
// build reads (Markdown, the docs site) needs nothing. A change to the runtime, the LLVM helper or the host also says
// what to rebuild before the native suites.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The rules, first match wins: a path pattern, the checks, what to rebuild first, and why. */
const RULES = [
  { test: /\.md$|^docs\//, checks: [], why: "text no build reads" },
  { test: /^packages\/runtime\/|^packages\/runtime-[^/]+\//, checks: ["native-suites"], rebuild: "runtime pack", why: "the C runtime" },
  { test: /^native\/host\//, checks: ["native-suites"], rebuild: "native host", why: "the native host" },
  { test: /^native\/llvm-codegen\/|^packages\/llvm-[^/]+\//, checks: ["native-suites"], rebuild: "LLVM helper", why: "the LLVM helper" },
  { test: /^packages\/compiler\/src\/backend\/llvm\//, checks: ["native-suites"], why: "the LLVM backend" },
  { test: /^tests\/(?:typed-source|untyped-js)\/|^tests\/harness\/case-pool\.mjs$/, checks: ["native-suites"], why: "the native suites" },
  { test: /^packages\/compiler\/src\/backend\/wasmgc\//, checks: ["gate"], why: "the WasmGC backend" },
  { test: /^tests\/wasmgc-browser\/|^tests\/jobserver\/|^tests\/gate-select\/|^scripts\/(?:gate|gate-select|jobserver|node-pin|release-candidate)\.mjs$|^tests\/electron-gen\/(?:host-methods|notes|notes\.test)\.mjs$|^tests\/provenance\.mjs$/, checks: ["gate"], why: "the gate's own files" },
  { test: /^packages\/compiler\//, checks: ["gate", "native-suites"], why: "the compiler's shared parts reach both lanes" },
];

/** The checks `files` need: { checks: { gate: [file…], "native-suites": [file…] }, rebuild: [what…], files: [{ file, checks, why }] }. */
export function selectChecks(files) {
  const checks = { gate: [], "native-suites": [] };
  const rebuild = new Set();
  const decided = [];
  for (const file of files) {
    const rule = RULES.find((r) => r.test.test(file)) ?? { checks: ["gate", "native-suites"], why: "not a path this script knows: everything" };
    for (const check of rule.checks) checks[check].push(file);
    if (rule.rebuild) rebuild.add(rule.rebuild);
    decided.push({ file, checks: rule.checks, why: rule.why });
  }
  return { checks, rebuild: [...rebuild], files: decided };
}

/** The files HEAD and the working tree change against the merge base of `base`. */
export function changedFiles(base, cwd = process.cwd()) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
  const mergeBase = git("merge-base", base, "HEAD").trim();
  const committed = git("diff", "--name-only", mergeBase, "HEAD").split("\n");
  // -z: paths as they are (no quoting), each NUL-terminated; a rename's old path follows its new one.
  const status = git("status", "--porcelain", "-z", "--untracked-files=all").split("\0");
  const working = [];
  for (let i = 0; i < status.length; i++) {
    const entry = status[i];
    if (entry.length < 4) continue;
    working.push(entry.slice(3));
    if (entry[0] === "R" || entry[0] === "C") working.push(status[++i]);
  }
  return [...new Set([...committed, ...working].filter(Boolean))].sort();
}

const COMMANDS = {
  gate: "pnpm gate",
  "native-suites": "node tests/typed-source/run.mjs --jobs 6 && node tests/untyped-js/run.mjs --jobs 6",
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--base");
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const ref = (name) => { try { return execFileSync("git", ["rev-parse", "--abbrev-ref", name], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };
  const base = at >= 0 ? argv[at + 1] : (argv.find((a) => a.startsWith("--base="))?.slice("--base=".length) ?? ref("@{upstream}") ?? ref("origin/HEAD"));
  if (!base) {
    console.error("gate-select: this branch tracks no upstream and origin/HEAD is not set: name the base with --base REF");
    process.exit(2);
  }
  const files = changedFiles(base, root);
  const result = selectChecks(files);
  if (argv.includes("--json")) {
    console.log(JSON.stringify({ base, ...result }, null, 2));
  } else {
    console.log(`${files.length} file${files.length === 1 ? "" : "s"} changed against ${base}`);
    for (const [check, by] of Object.entries(result.checks)) {
      console.log(by.length ? `${check}: run (${by.length} file${by.length === 1 ? "" : "s"}, first ${by[0]})` : `${check}: not needed`);
    }
    if (result.rebuild.length) console.log(`rebuild first: ${result.rebuild.join(", ")}`);
    for (const [check, by] of Object.entries(result.checks)) if (by.length) console.log(`  ${COMMANDS[check]}`);
    for (const { file, checks, why } of result.files) console.log(`  ${checks.length ? checks.join("+") : "none"}\t${file}\t(${why})`);
  }
}
