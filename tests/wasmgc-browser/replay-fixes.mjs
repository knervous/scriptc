// Replays past compiler fixes against the browser gates: does the domain gate (domain-gate.mjs) catch each bug the way
// the fixture-by-fixture gate (gate.mjs) does?
//
//   node tests/wasmgc-browser/replay-fixes.mjs --tree <checkout> --neighbours <dir of domain-gate receipts>
//        [--lanes engine,native,production] [--old-gate <path in tree>] [--out <results.jsonl>]
//        [--old-from <earlier results.jsonl>] <commit ...>
//
// --old-from takes the old gate's verdicts from an earlier replay of the same commit on the same tree (same fixtures,
// same old gate, same reversal), so that a changed domain gate is replayed without running the old gate again.
//
// For each commit: the fixtures it added (and that still exist), its change to packages/compiler/src undone on <tree>'s
// HEAD (where later commits touched the same lines, the compiler source of the fix's parent instead, the rest of the
// tree HEAD), the compiler rebuilt, then per lane the old gate on those fixtures, and the domain gate in the first lane and
// in every lane where the old gate fails (there it must fail too). The domain gate also gets each fixture's neighbours (the other cases of the domain
// a full domain-gate run judged it in, from that run's receipts), so the fixture is judged inside its usual domain
// program and not alone. <tree> must be a clean checkout with its dependencies installed; it is restored and rebuilt
// at the end. Nothing here changes the compiler under test except the reversal.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const argv = process.argv.slice(2);
const opt = (f, d) => { const i = argv.indexOf(f); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const tree = path.resolve(opt("--tree", ""));
const neighbourDir = opt("--neighbours", null);
const lanes = opt("--lanes", "engine,native,production").split(",");
const outFile = opt("--out", null);
// The fixture-by-fixture gate to compare with: a path inside <tree> (default its gate.mjs; a copy of an earlier gate.mjs
// beside it works the same way).
const oldGate = opt("--old-gate", "tests/wasmgc-browser/gate.mjs");
const oldFrom = opt("--old-from", null);
const earlier = new Map(oldFrom ? fs.readFileSync(oldFrom, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.lanes).map((r) => [r.commit, r]) : []);
const commits = argv;
if (!fs.existsSync(path.join(tree, "tests/wasmgc-browser/domain-gate.mjs")) || !commits.length) {
  console.error("usage: replay-fixes.mjs --tree <checkout> [--neighbours <receipts dir>] [--lanes a,b] [--out file] <commit ...>");
  process.exit(2);
}
const FIXTURE_DIRS = ["tests/wasmgc-browser/fixtures", "private/tests/wasmgc-browser/fixtures"];
const OLD_FLAGS = { engine: [], native: ["--dyn", "native"], "native-any": ["--dyn", "native", "--native-any"], production: ["--production"], "native-sim": ["--native-sim"] };
const git = (...a) => spawnSync("git", ["-C", tree, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });
const head = git("rev-parse", "HEAD").stdout.trim();
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "replay-"));
const env = { ...process.env, GATE_ANY_ARCH: "1", SCRIPTC_EXTRA_FIXTURES: path.join(tree, "private/tests/wasmgc-browser/fixtures") };

// The domain each case was judged in, per lane, from a full run's receipts.
const neighbours = new Map(); // `${lane}:${name}` -> cases of its domain
if (neighbourDir) for (const f of fs.readdirSync(neighbourDir).filter((f) => /-domain-[a-z-]+-[a-z0-9]+-\d+\.json$/.test(f) && !f.includes("-partial-"))) {
  const r = JSON.parse(fs.readFileSync(path.join(neighbourDir, f), "utf8"));
  const byDomain = new Map();
  for (const x of r.results) if (x.domain) { if (!byDomain.has(x.domain)) byDomain.set(x.domain, []); byDomain.get(x.domain).push(x.name); }
  for (const cases of byDomain.values()) for (const n of cases) neighbours.set(`${r.lane}:${n}`, cases);
}

function build() {
  const t = performance.now();
  const r = spawnSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"], { cwd: path.join(tree, "packages/compiler"), encoding: "utf8" });
  return { ok: r.status === 0, ms: Math.round(performance.now() - t), error: r.status === 0 ? null : (r.stdout + r.stderr).split("\n").slice(0, 3).join(" | ") };
}
function receiptOf(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  return files.length ? JSON.parse(fs.readFileSync(path.join(dir, files.sort().at(-1)), "utf8")) : null;
}
function runGate(kind, lane, names) {
  const reports = fs.mkdtempSync(path.join(scratch, `${kind}-`));
  const args = kind === "old" ? [oldGate, ...OLD_FLAGS[lane], "--jobs", "2", ...names]
    : ["tests/wasmgc-browser/domain-gate.mjs", "--lanes", lane, "--jobs", "2", "--no-cache", ...names];
  const t = performance.now();
  const r = spawnSync(process.execPath, args, { cwd: tree, encoding: "utf8", env: { ...env, SCRIPTC_GATE_REPORTS: reports, SCRIPTC_GATE_CACHE: path.join(scratch, "cache") }, maxBuffer: 1 << 28 });
  const receipt = receiptOf(reports);
  const verdicts = Object.fromEntries((receipt?.results ?? []).map((x) => [x.name, x.ok ? (x.skipped ? "skip" : "ok") : "FAIL"]));
  // How the domain gate reached each verdict: inside a domain program, sent alone by one, or planned alone.
  const how = {};
  for (const a of receipt?.alone ?? []) how[a.name] = `planned alone: ${a.why}`;
  for (const s of receipt?.sentAlone ?? []) how[s.name] = `sent alone by ${s.domain}: ${s.why}`;
  for (const x of receipt?.results ?? []) if (x.domain) how[x.name] = `judged in ${x.domain}`;
  return { verdicts, how, ms: Math.round(performance.now() - t), exit: r.status, error: receipt ? null : (r.stderr || r.stdout).split("\n").filter(Boolean).slice(-2).join(" | ") };
}

const rows = [];
for (const c of commits) {
  const subject = git("log", "-1", "--format=%s", c).stdout.trim();
  const added = git("show", "--format=", "--diff-filter=A", "--name-only", c, "--", ...FIXTURE_DIRS).stdout.split("\n").filter((f) => /\.(ts|js)$/.test(f) && !f.endsWith(".d.ts"));
  // A fixture is a .ts file directly in a fixture directory (fixture-dirs.mjs fixtureIndex); a .js file there is a helper.
  const fixtures = added.filter((f) => fs.existsSync(path.join(tree, f)) && path.dirname(f).endsWith("fixtures") && f.endsWith(".ts") && !path.basename(f).startsWith(".")).map((f) => path.basename(f).slice(0, -3));
  const row = { commit: c, subject, fixtures };
  rows.push(row);
  if (!fixtures.length) { row.skipped = "no fixture it added is still a top-level fixture"; report(row); continue; }
  const patch = git("show", "--format=", c, "--", "packages/compiler/src", ":(exclude)*.test.ts").stdout;
  if (!patch.trim()) { row.skipped = "no compiler source change"; report(row); continue; }
  const patchFile = path.join(scratch, `${c}.patch`);
  fs.writeFileSync(patchFile, patch);
  if (git("apply", "-R", "--check", patchFile).status === 0) { git("apply", "-R", patchFile); row.undo = "the fix's change reversed on HEAD"; }
  else {
    // Later commits touched the same lines: the compiler source as it was before the fix (its parent), the rest HEAD.
    // Only files that differ are rewritten (an untouched file keeps its time, and the incremental build its output).
    const atParent = new Set(git("ls-tree", "-r", "--name-only", `${c}^`, "--", "packages/compiler/src").stdout.split("\n").filter(Boolean));
    for (const f of git("ls-files", "--", "packages/compiler/src").stdout.split("\n").filter(Boolean)) if (!atParent.has(f)) fs.rmSync(path.join(tree, f), { force: true });
    git("checkout", `${c}^`, "--", "packages/compiler/src");
    row.undo = "the compiler source at the fix's parent (the change does not reverse cleanly at HEAD)";
  }
  try {
    const b = build();
    row.buildMs = b.ms;
    if (!b.ok) { row.skipped = `the reversed compiler does not build: ${b.error}`; report(row); continue; }
    row.lanes = {};
    for (const [li, lane] of lanes.entries()) {
      const prior = earlier.get(c);
      const priorLane = prior && prior.fixtures.join(",") === fixtures.join(",") && prior.undo === row.undo ? prior.lanes[lane] : null;
      const old = priorLane && fixtures.every((n) => priorLane.per[n] && priorLane.per[n].old !== "none")
        ? { verdicts: Object.fromEntries(fixtures.map((n) => [n, priorLane.per[n].old])), ms: priorLane.oldMs, reused: true }
        : runGate("old", lane, fixtures);
      // The domain gate runs in the first lane, and in every lane where the old gate fails (where it must fail too).
      if (li > 0 && !Object.values(old.verdicts).includes("FAIL")) {
        row.lanes[lane] = { per: Object.fromEntries(fixtures.map((n) => [n, { old: old.verdicts[n] ?? "none", new: "not run" }])), oldMs: old.ms };
        continue;
      }
      const extra = [...new Set(fixtures.flatMap((n) => neighbours.get(`${lane}:${n}`) ?? []))].filter((n) => !fixtures.includes(n));
      const neu = runGate("new", lane, [...fixtures, ...extra]);
      const per = Object.fromEntries(fixtures.map((n) => [n, { old: old.verdicts[n] ?? "none", new: neu.verdicts[n] ?? "none", how: neu.how?.[n] ?? null }]));
      row.lanes[lane] = { per, neighbours: extra.length, neighbourFailures: extra.filter((n) => neu.verdicts[n] === "FAIL"), oldMs: old.ms, ...(old.reused ? { oldReused: oldFrom } : {}), newMs: neu.ms, ...(old.error || neu.error ? { error: old.error ?? neu.error } : {}) };
    }
    const anyOld = Object.values(row.lanes).some((l) => Object.values(l.per).some((v) => v.old === "FAIL"));
    const anyNew = Object.values(row.lanes).some((l) => Object.values(l.per).some((v) => v.new === "FAIL"));
    const same = Object.values(row.lanes).every((l) => Object.values(l.per).every((v) => v.new === "not run" || v.old === v.new));
    row.verdict = !anyOld ? (anyNew ? "new gate fails, old does not" : "neither gate fails (the fixture does not reproduce the bug at HEAD)") : anyNew ? (same ? "caught by both, same verdicts" : "caught by both, verdicts differ in some lane") : "MISSED by the new gate";
    report(row);
  } finally {
    git("reset", "-q", "--", "packages/compiler/src");
    git("checkout", "--", "packages/compiler/src");
    git("clean", "-fdq", "--", "packages/compiler/src");
  }
}
const restored = build();
console.log(`\nrestored ${head.slice(0, 12)} and rebuilt (${restored.ok ? "ok" : restored.error})`);
const tally = {};
for (const r of rows) { const k = r.skipped ? `skipped: ${r.skipped.replace(/:.*/, "")}` : r.verdict; tally[k] = (tally[k] ?? 0) + 1; }
console.log(JSON.stringify(tally, null, 1));
fs.rmSync(scratch, { recursive: true, force: true });

function report(row) {
  console.log(JSON.stringify(row));
  if (outFile) fs.appendFileSync(outFile, JSON.stringify(row) + "\n");
}
