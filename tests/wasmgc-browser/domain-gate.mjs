// The browser gate with domain programs: the verdicts of gate.mjs, every lane in one run, in a fraction of the time.
//
//   node domain-gate.mjs --all [--lanes engine,native,native-any,production,native-sim] [--full] [--jobs N]
//   node domain-gate.mjs --domain classes,records    a slice: every fixture of these domains (--list-domains names them)
//   node domain-gate.mjs --grep REGEX                a slice: every fixture whose name or source matches
//   node domain-gate.mjs <fixture ...>               named fixtures, every selected lane
//                   (--domain, --grep and names add up; a whole domain runs in the same programs as with --all)
//   --dev           dev builds only, in every lane (the production lane too: the quick gate); not with --full
//   --fuse-casts    every lane with fuseTestCasts, as gate.mjs --fuse-casts
//   --solo          every case alone (no domain programs; the caches and the shared pool still apply)
//   --no-cache      read no run cached before this one (every Node and compiled run happens, a run two lanes share
//                   once; results are still recorded)
//   --max-domain N  cases per domain program (default 48)
//   --keep          keep the generated domain entries beside the fixtures after the run
//   --summary-json F  also write the summary as JSON to F (scripts/gate.mjs reads it)
//
// Under a GNU make jobserver (MAKEFLAGS: make, cargo, a machine-wide pool; scripts/jobserver.mjs) every Node run of the
// oracle phase and every worker's task takes a job slot first, so --jobs is the most at once and the jobserver may
// allow fewer; without one, --jobs alone decides. The summary says how many ran at once at most and how long tasks
// waited for a slot.
//
// What it does (the directives are gate.mjs's, judged by gate-check.mjs, the same code gate.mjs runs):
//
// 1. Node runs every selected fixture once, alone, for all lanes (the oracle; cached by content, gate-cache.mjs).
// 2. Each lane's fixtures are split into cases judged alone (a reason is recorded for each: domain-plan.mjs soloReason)
//    and cases that share domain programs (domain-plan.mjs planDomains). Synchronous cases (no source in their import
//    closure can leave work for later) share synchronous domains, whose entry imports them statically, so the program
//    holds nothing its cases do not bring; the others share domains whose entry awaits each case's import().
// 3. A pool of workers takes tasks as they free up: a domain program (compile every mode, one Node run and one compiled
//    run, compared frame by frame) or a chunk of cases alone (gate-check.mjs). Each worker keeps its TypeScript host
//    warm across tasks; a domain is its own small batch program, a chunk of cases alone shares one, and a worker that
//    has made PROGRAMS_PER_WORKER programs is replaced (memory stays bounded).
// 4. A domain that cannot decide a case sends it alone, and that verdict is final:
//    - a compile failure: the cases its diagnostics name go alone and the rest is compiled again as a domain; one with
//      no case to name is split in halves, again and again (such a failure usually comes from two cases together,
//      which end in different halves and are both still judged in a domain; a case that fails by itself ends alone);
//    - a compiled run that stops early: the case whose frame was open goes alone, the cases after it form a new domain;
//    - a frame that differs from Node's: that case goes alone; if it then passes alone (the merged program behaved
//      differently from the case alone), every case of that domain is judged alone, and the case is noted;
//    - a Node frame that differs from the case's own Node output: that case goes alone (its output depends on its
//      neighbours) and is remembered, so later runs plan it alone.
//    A case sent alone that passes alone is remembered (learned.json beside the caches, while its source is unchanged),
//    and so are the parts a split domain compiled in (splits.json, while its cases and their sources are unchanged): a
//    later run plans the case alone and the domain as those parts. --no-cache plans without either.
// 5. Per lane, a receipt in gate.mjs's shape (reports/, by compiler revision) with the domain of every passing case,
//    and one summary: what ran, what was judged alone and why, failures, the caches, and the time of each phase.
//
// Cached runs never stand in for a changed input: a compiled run is keyed by the module's bytes, the runner, the
// prelude, the host adapter, the Node version and the environment; a Node run by the fixture's import closure, the
// prelude and the Node version (gate-cache.mjs). Compiles are never cached.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import module from "node:module";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compilerProvenance, staleDist } from "../provenance.mjs";
import { compileOptions, compileThroughTool, createChecker, firstErrorLine, here, laneSettings, line, namedMachineFolder, normalizeError, outcomeOf, preludeImport, prelude, runner, sha, skipReason, usesHostHandlesSrc } from "./gate-check.mjs";
import { cache, cacheable, cacheRoot, closureHash, closureOwns, importClosure, oracleKeyParts, outsideHash, runKeyParts, runtimeHash } from "./gate-cache.mjs";
import { DOMAIN_NAMES, applySplits, cleanDomainEntries, domainInput, domainOf, optionsKeyOf, pinFor, pinnedAlone, planDomains, soloReason, splitFrames, syncCase, writeDomainEntry } from "./domain-plan.mjs";
import { fixtureDirs, fixtureIndex, reportsDir } from "./fixture-dirs.mjs";
import { rerunWithWasmFlags, wasmNodeArgs } from "./node-flags.mjs";
import { jobserver, withJobSlot } from "../../scripts/jobserver.mjs";

const started = performance.now();
rerunWithWasmFlags();
if (typeof WebAssembly.Memory.prototype.toResizableBuffer !== "function") {
  console.error(`domain-gate: this Node (${process.version}) lacks WebAssembly.Memory.prototype.toResizableBuffer; run the gate with Node 24 or later`);
  process.exit(2);
}
if (process.arch !== "arm64" && !process.env.GATE_ANY_ARCH) {
  console.error(`domain-gate: node is ${process.arch}; put /opt/homebrew/bin first on PATH (or set GATE_ANY_ARCH=1)`);
  process.exit(2);
}

// Cases alone per batch program, and batch programs a worker makes before it is replaced (each stays in its TypeScript
// server until the worker exits).
// A domain whose compile fails with no case to blame is split in halves until it compiles.
const SOLO_CHUNK = 40, PROGRAMS_PER_WORKER = 24;
// A task's expected time when the last run left none (ms: a case alone, a case's share of a domain), as measured on a
// 4-core machine; only their ratios matter, since they decide no more than the order of the tasks.
const DEFAULT_MS = { engine: [1050, 310], native: [1210, 390], "native-any": [980, 390], production: [5470, 1370], "native-sim": [1290, 450] };
const LANES = {
  engine: { dyn: "engine" },
  native: { dyn: "native" },
  "native-any": { dyn: "native", nativeAny: true },
  production: { production: true },
  "native-sim": { nativeSim: true },
};
const out = path.join(here, ".out", "dg");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(reportsDir, { recursive: true });
const domainImport = pathToFileURL(path.join(here, "gate-domain.mjs")).href;
const fixtureFiles = fixtureIndex();
const fixtureFile = (n) => fixtureFiles.get(n);

const argv = process.argv.slice(2);
const flag = (f) => { const i = argv.indexOf(f); if (i < 0) return false; argv.splice(i, 1); return true; };
const option = (f, dflt) => { const i = argv.indexOf(f); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const worker = flag("--worker");

// ─── shared: spawning Node, cached ───────────────────────────────────────────────────────────────────────────────────

function nodeArgv(args, { nodeArgs = [], domain = false } = {}) {
  return [...wasmNodeArgs, ...nodeArgs, "--import", preludeImport, ...(domain ? ["--import", domainImport] : []), ...args];
}
const shape = (r) => {
  const firstErr = firstErrorLine(r.stderr);
  return { stdout: r.stdout ?? "", outcome: outcomeOf(r), error: normalizeError(firstErr), stderr: firstErr };
};
function runNodeSync(args, { env, cwd, nodeArgs, domain }) {
  return shape(spawnSync(process.execPath, nodeArgv(args, { nodeArgs, domain }), { cwd, encoding: "utf8", timeout: 20000, ...(env ? { env: { ...process.env, ...env } } : {}) }));
}
function runNodeAsync(args, { env, cwd, nodeArgs, domain }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, nodeArgv(args, { nodeArgs, domain }), { cwd, ...(env ? { env: { ...process.env, ...env } } : {}) });
    let stdout = "", stderr = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, 20000);
    child.stdout.setEncoding("utf8").on("data", (d) => { stdout += d; });
    child.stderr.setEncoding("utf8").on("data", (d) => { stderr += d; });
    child.on("error", (error) => { clearTimeout(timer); resolve(shape({ error, stdout, stderr })); });
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      resolve(shape(timedOut ? { error: { code: "ETIMEDOUT" }, stdout, stderr } : { status, signal, stdout, stderr }));
    });
  });
}

// The prelude, with what it can load from outside the repository (gate-cache.mjs outsideHash).
const preludeKey = () => `${closureHash(prelude)}:${outsideHash()}`;
const domainPreloadKey = () => closureHash(fileURLToPath(domainImport));
/** What identifies a Node run of `file` (gate-cache.mjs). */
function oracleKey(file, { env, cwd, nodeArgs = [], domain = false }) {
  return oracleKeyParts({ nodeVersion: process.version, nodeFlags: wasmNodeArgs, nodeArgs, prelude: preludeKey(), domainPreload: domain ? domainPreloadKey() : null, env: env ?? null, cwd, file, closure: closureHash(file) });
}
/** What identifies a compiled run of `wasm` built from `source` (gate-cache.mjs). */
function runKey(wasm, source, { env, cwd, domain = false }) {
  return runKeyParts({ wasmHash: sha(fs.readFileSync(wasm)), runtime: runtimeHash(domain ? [fileURLToPath(domainImport)] : []), nodeVersion: process.version, nodeFlags: wasmNodeArgs, env: env ?? null, cwd, source: closureHash(source) });
}
/** The oracle's own flags for a fixture: the tsx loader when it imports JSX (gate-check.mjs's rule). */
const jsxArgs = (src) => /from\s+["'][^"']+\.(?:tsx|jsx)["']/.test(src) ? ["--import", "tsx", "--conditions", "wasmgc"] : [];
const worldEnvOf = (src) => /^\/\/ @world: dom-only\s*$/m.test(src) ? { SCRIPTC_GATE_WORLD: "dom-only" } : undefined;

// ─── coordinator ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function coordinatorMain() {
  const selectAll = flag("--all"), full = flag("--full"), solo = flag("--solo"), noCache = flag("--no-cache"), keep = flag("--keep"), devOnly = flag("--dev"), listDomains = flag("--list-domains"), fuseCasts = flag("--fuse-casts");
  if (full && devOnly) { console.error("domain-gate: --full and --dev exclude each other"); process.exit(2); }
  const jobs = Number(option("--jobs", String(os.availableParallelism())));
  const maxDomain = Number(option("--max-domain", "48"));
  const summaryJson = option("--summary-json", null);
  const domainNames = (option("--domain", "") ?? "").split(",").map((s) => s.trim()).filter(Boolean), grep = option("--grep", null);
  if (listDomains) {
    const n = new Map(DOMAIN_NAMES.map((d) => [d, 0]));
    for (const [name, file] of fixtureFiles) { const d = domainOf(name, fs.readFileSync(file, "utf8")); n.set(d, n.get(d) + 1); }
    for (const [d, count] of n) console.log(`${d.padEnd(12)} ${count} fixtures`);
    process.exit(0);
  }
  const laneNames = option("--lanes", "engine,native,native-any,production,native-sim").split(",").map((s) => s.trim()).filter(Boolean);
  const only = argv.filter((a) => !a.startsWith("--"));
  const problems = [];
  for (const a of argv.filter((a) => a.startsWith("--"))) problems.push(`unknown option ${a}`);
  for (const l of laneNames) if (!LANES[l]) problems.push(`unknown lane ${l} (lanes: ${Object.keys(LANES).join(", ")})`);
  if (!Number.isInteger(jobs) || jobs < 1) problems.push("--jobs must be a positive integer");
  if (!Number.isInteger(maxDomain) || maxDomain < 2) problems.push("--max-domain must be an integer of at least 2");
  const unknown = only.filter((n) => !fixtureFiles.has(n));
  if (unknown.length) problems.push(`unknown fixture${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}`);
  for (const d of domainNames) if (!DOMAIN_NAMES.includes(d)) problems.push(`unknown domain ${d} (domains: ${DOMAIN_NAMES.join(", ")})`);
  const sliced = domainNames.length > 0 || grep !== null;
  if (selectAll && (only.length || sliced)) problems.push("--all excludes fixture names, --domain and --grep");
  if (!selectAll && !only.length && !sliced) problems.push(`no fixtures selected: name fixtures, pass --domain or --grep, or --all (${fixtureFiles.size} fixtures)`);
  // A fresh worktree lacks the native wasm-opt (gitignored); without it every case of a lane that runs it would fail alone.
  const wasmOpt = path.resolve(here, "../../vendor/binaryen-133/arm64-macos/binaryen-version_133/bin/wasm-opt");
  if (process.platform === "darwin" && process.arch === "arm64" && process.env.SCRIPTC_WASMOPT_TOOL !== "js" && (full || laneNames.includes("production")) && !fs.existsSync(wasmOpt)) problems.push("the native wasm-opt 133 is missing: run vendor/binaryen-133/fetch-wasm-merge.sh, or copy vendor/binaryen-133/arm64-macos from another checkout");
  if (!problems.length) {
    const stale = staleDist();
    if (stale.length) problems.push(`compiler dist is older than its source (${stale.slice(0, 3).join(", ")}${stale.length > 3 ? `, +${stale.length - 3}` : ""}): rebuild packages/compiler`);
  }
  if (problems.length) { console.error(`domain-gate: REFUSED: ${problems.join("; ")}`); process.exit(2); }

  const lanes = laneNames.map((name) => ({ name, L: laneSettings({ ...LANES[name], ...(full && !LANES[name].production ? { full: true } : {}), ...(devOnly ? { devOnly } : {}), ...(fuseCasts ? { fuseCasts } : {}) }) }));
  const picked = new Set(only), match = grep === null ? null : new RegExp(grep);
  if (sliced) for (const [n, file] of fixtureFiles) {
    const s = fs.readFileSync(file, "utf8");
    if (domainNames.includes(domainOf(n, s)) || match?.test(n) || match?.test(s)) picked.add(n);
  }
  const names = selectAll ? [...fixtureFiles.keys()] : [...fixtureFiles.keys()].filter((n) => picked.has(n));
  if (!names.length) { console.error(`domain-gate: REFUSED: no fixture matches /${grep}/`); process.exit(2); }
  // Fixtures named for one lane alone run even where that lane would not select them (skipReason); else a lane selects as with --all.
  const named = only.length > 0 && !sliced && laneNames.length === 1;
  const selection = selectAll ? "all" : sliced ? { domains: domainNames, grep, fixtures: only } : only;
  const src = new Map(names.map((n) => [n, fs.readFileSync(fixtureFile(n), "utf8")]));
  const provenanceBefore = compilerProvenance();
  const phases = {};
  const mark = (k, t0) => { phases[k] = Math.round(performance.now() - t0); };
  // The jobserver, if this run has one: each oracle run and each task takes a slot (scripts/jobserver.mjs).
  const slots = jobserver();
  console.log(`domain-gate: ${names.length} fixture${names.length === 1 ? "" : "s"} (${selectAll ? "--all" : [domainNames.length ? `domains ${domainNames.join(", ")}` : "", grep === null ? "" : `grep /${grep}/`, only.length ? `${only.length} named` : ""].filter(Boolean).join(", ")}), lanes ${lanes.map((l) => `${l.name}(${l.L.modes.join("+")})`).join(" ")}, ${jobs} jobs${slots ? ` under the jobserver ${slots.auth}` : ""}${solo ? ", every case alone" : `, domains of up to ${maxDomain}`}${noCache ? ", no cache" : ""}`);
  cleanDomainEntries(fixtureDirs);

  // Workers start now (importing the compiler takes a moment) and wait for their batch.
  // Workers inherit the run's start: under --no-cache they read only results this run wrote.
  process.env.GATE_RUN_STARTED = String(Math.floor(Date.now() - performance.now() + started));
  // Jobs (oracle runs, tasks) running at once, and the most there were.
  const running = { now: 0, peak: 0 };
  const job = (fn) => withJobSlot(slots, fn);
  const counted = async (fn) => {
    running.peak = Math.max(running.peak, ++running.now);
    try { return await fn(); } finally { running.now--; }
  };
  const pool = startPool(jobs, { noCache, job, counted });

  // 1. Oracles: every fixture some lane runs, once.
  let t0 = performance.now();
  const oracleCache = cache("oracle", { read: !noCache });
  const oracles = new Map();
  const wanted = names.filter((n) => !/^\/\/ @refuse: /m.test(src.get(n)) && lanes.some(({ L }) => !skipReason(L, src.get(n), { named })));
  let oracleSpawns = 0;
  await mapLimit(wanted, jobs, async (n) => {
    const file = fixtureFile(n), opts = { env: worldEnvOf(src.get(n)), cwd: path.dirname(file), nodeArgs: jsxArgs(src.get(n)) };
    const key = oracleCache.key(oracleKey(file, opts));
    let r = oracleCache.get(key);
    if (!r) { oracleSpawns++; r = await job(() => counted(() => runNodeAsync([file], opts))); if (cacheable(r)) oracleCache.put(key, r); }
    oracles.set(n, r);
  });
  mark("oracles", t0);

  // 2. Plan each lane: skipped, alone (with the reason), in a domain.
  t0 = performance.now();
  // Cases learned alone by earlier runs (a domain could not hold them; see below). --no-cache plans without them.
  const learned = noCache ? {} : readJson(learnedFile(), {});
  // Domains earlier runs had to split (a merge effect in the compiler): planned as the parts that compiled then, while
  // their cases and sources are the same. --no-cache plans every domain whole.
  const splits = noCache ? {} : readJson(splitsFile(), {});
  const hashOf = (n) => sha(src.get(n));
  const rootInputs = new Map();
  let reusedSplits = 0;
  const pins = pinnedAlone(fixtureDirs);
  const plans = lanes.map(({ name, L }) => {
    const skipped = [], alone = [], eligible = [];
    // As gate.mjs selects: with --all, the native-sim lane is the hostHandles fixtures alone.
    const laneNames = L.nativeSim && !named ? names.filter((n) => usesHostHandlesSrc(src.get(n))) : names;
    for (const n of laneNames) {
      const s = src.get(n);
      const skip = skipReason(L, s, { named });
      if (skip) { skipped.push({ name: n, why: skip }); continue; }
      const closure = importClosure(fixtureFile(n)).files;
      const helpers = closure.filter((f) => f !== fixtureFile(n) && /\.[cm]?[jt]sx?$/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
      // Intrinsic libraries are recognized by their pragma (packages/compiler/src/ir/intrinsic-libraries.ts).
      const libraries = [...new Set(closure.filter((f) => f !== fixtureFile(n) && /\.[cm]?[jt]sx?$/.test(f)).flatMap((f) => [...fs.readFileSync(f, "utf8").matchAll(/@scriptc-intrinsics\s+([a-z][a-z0-9-]*)\/\d+\b/g)].map((m) => m[1])))].sort();
      const l = learned[`${L.laneTag}:${n}`];
      const why = solo ? "every case alone (--solo)" : soloReason(L, n, s, { oracle: oracles.get(n), helpers, pinned: pinFor(pins.get(n), L), libraries, learned: l && l.input === sha(s) ? `learned: ${l.why}` : null });
      if (why) alone.push({ name: n, why });
      else eligible.push({ name: n, file: fixtureFile(n), src: s, optionsKey: optionsKeyOf(s), sync: syncCase(fixtureFile(n)) });
    }
    const planned = planDomains(L, eligible, { maxSize: maxDomain, dirTag: (dir) => { const i = fixtureDirs.indexOf(dir); return i > 0 ? `d${i}-` : ""; } }).filter((d) => {
      if (d.cases.length > 1) return true;
      alone.push({ name: d.cases[0], why: "the only case of its domain" });
      return false;
    });
    for (const d of planned) rootInputs.set(d.id, domainInput(d, hashOf));
    const reuse = applySplits(planned, splits, hashOf);
    alone.push(...reuse.alone);
    reusedSplits += reuse.reused;
    const domains = reuse.domains;
    for (const d of domains) d.entry = writeDomainEntry(d);
    const ids = new Set(domains.map((d) => d.id));
    if (ids.size !== domains.length) throw new Error(`domain-gate: duplicate domain ids in the ${name} lane`);
    return { name, L, skipped, alone, domains, names: laneNames };
  });
  mark("plan", t0);

  // 3. Tasks.
  t0 = performance.now();
  const results = new Map(lanes.map(({ name }) => [name, new Map()]));
  const domainOfCase = new Map(); // `${lane}:${name}` -> domain id it passed in
  const notes = [];
  const sentAlone = new Map(lanes.map(({ name }) => [name, []])); // cases a domain sent alone, with why
  // Tasks run longest first, so that no long task starts last: each is expected to take what it took in the last run
  // (task-costs.json beside the caches, read even under --no-cache: the order decides no verdict), else DEFAULT_MS.
  const costs = readJson(costsFile(), {});
  const soloMs = (lane, n) => costs.solo?.[`${lane}:${n}`] ?? DEFAULT_MS[lane]?.[0] ?? 1500;
  const domainMs = (lane, d) => d.cases.length * (costs.domainCase?.[lane] ?? DEFAULT_MS[lane]?.[1] ?? 400);
  const costsNow = { solo: {}, domain: {} };
  const queue = [];
  const enqueue = (tasks) => { queue.push(...tasks); queue.sort((a, b) => b.est - a.est); };
  const domainById = new Map();
  for (const p of plans) for (const d of p.domains) domainById.set(d.id, d);
  enqueue(plans.flatMap((p) => p.domains.map((d) => ({ op: "domain", lane: p.name, domain: d, est: domainMs(p.name, d) }))));
  // Cases alone travel in chunks of one directory and lane, of at most SOLO_CHUNK cases and about chunkMs of expected
  // work: a chunk's fixtures are the batch program its compiles share (small batches: in batch mode each compile's
  // frontend passes scale with the whole program), and a chunk no longer than a sixth of each worker's share keeps the
  // last tasks short.
  const expected = plans.reduce((a, p) => a + p.domains.reduce((b, d) => b + domainMs(p.name, d), 0) + p.alone.reduce((b, x) => b + soloMs(p.name, x.name), 0), 0);
  const chunkMs = Math.min(120000, Math.max(20000, expected / jobs / 6));
  const pushAlone = (lane, list) => {
    const byDir = new Map(), tasks = [];
    for (const x of list) { const dir = path.dirname(fixtureFile(x.name)); if (!byDir.has(dir)) byDir.set(dir, []); byDir.get(dir).push(x); }
    const close = (chunk, est) => tasks.push({ op: "solos", lane, names: chunk.map((x) => x.name), from: Object.fromEntries(chunk.filter((x) => x.from).map((x) => [x.name, x.from])), est });
    for (const group of byDir.values()) {
      let chunk = [], est = 0;
      for (const x of group) {
        chunk.push(x);
        est += soloMs(lane, x.name);
        if (chunk.length >= SOLO_CHUNK || est >= chunkMs) { close(chunk, est); chunk = []; est = 0; }
      }
      if (chunk.length) close(chunk, est);
    }
    enqueue(tasks);
  };
  for (const p of plans) pushAlone(p.name, p.alone.map((a) => ({ name: a.name })));
  for (const p of plans) for (const s of p.skipped) results.get(p.name).set(s.name, { name: s.name, input: sha(src.get(s.name)), skipped: s.why, ok: true, builds: [] });
  const laneSpec = Object.fromEntries(lanes.map(({ name, L }) => [name, { ...LANES[name], ...(L.full && !LANES[name].production ? { full: true } : {}), ...(devOnly ? { devOnly } : {}), ...(fuseCasts ? { fuseCasts } : {}) }]));
  const stats = { domainsRun: 0, domainCompiles: 0, soloRuns: 0, compileMs: 0, runMs: 0, oracleMs: 0, cache: {}, interactions: 0, learnedNow: 0 };
  const learnedNow = {};
  // The parts of each planned domain that compiled and ran this run (by its planned id), and the planned domains that
  // were split (now, or by an earlier run's split).
  const partsNow = new Map(), splitNow = new Set();

  await pool.init({ laneSpec, only: named ? only : [], noCache });
  await pool.drain(queue, (task, res) => {
    for (const [k, v] of Object.entries(res.stats ?? {})) {
      if (k === "cache") for (const [c, s] of Object.entries(v)) { stats.cache[c] ??= { hits: 0, misses: 0 }; stats.cache[c].hits += s.hits; stats.cache[c].misses += s.misses; }
      else stats[k] = (stats[k] ?? 0) + v;
    }
    const laneResults = results.get(task.lane);
    if (task.op === "solos") for (const [n, ms] of res.per ?? []) costsNow.solo[`${task.lane}:${n}`] = ms;
    else if (res.ms) { const a = (costsNow.domain[task.lane] ??= { ms: 0, n: 0 }); a.ms += res.ms; a.n += task.domain.cases.length; }
    if (task.op === "solos") {
      const later = [];
      for (const item of res.items) {
      const from = task.from?.[item.name];
      laneResults.set(item.name, item);
      console.log(`${line(item)}${from ? `  (alone: ${from.why} in ${from.domain})` : ""}`);
      // A case its domain judged different that passes alone: the merged program behaved differently from the case
      // alone. Every case that passed in that domain is judged alone instead.
      // A case a domain could not compile or run, or whose frame differed, that passes alone: planned alone from now on
      // (while its source is unchanged), so the next run spends no domain compile on it.
      if (["differs", "compile", "unreached"].includes(from?.kind) && item.ok && !item.skipped) {
        const laneTag = lanes.find((l) => l.name === task.lane).L.laneTag;
        learnedNow[`${laneTag}:${item.name}`] = { why: from.kind === "differs" ? "differed beside other cases, passes alone" : "could not be compiled or run beside other cases, passes alone", input: sha(src.get(item.name)) };
        stats.learnedNow++;
      }
      if (from?.kind === "differs" && item.ok && !item.skipped) {
        stats.interactions++;
        notes.push(`${task.lane}: ${item.name} differed in ${from.domain} but passes alone: every case of that domain is judged alone`);
        const d = domainById.get(from.domain);
        for (const n of d?.cases ?? []) if (domainOfCase.get(`${task.lane}:${n}`) === d.id) {
          domainOfCase.delete(`${task.lane}:${n}`);
          laneResults.delete(n);
          later.push({ name: n, from: { kind: "interaction", why: `${item.name} interacted`, domain: d.id } });
        }
      }
      }
      if (later.length) pushAlone(task.lane, later);
      return;
    }
    // A domain's answer.
    stats.domainsRun++;
    const root = task.domain.root ?? task.domain.id;
    if (res.passed.length) { if (!partsNow.has(root)) partsNow.set(root, []); partsNow.get(root).push(res.passed.map((i) => i.name)); }
    if (task.domain.id !== root || res.domains.length || res.alone.some((a) => a.kind === "compile")) splitNow.add(root);
    for (const item of res.passed) {
      laneResults.set(item.name, item);
      domainOfCase.set(`${task.lane}:${item.name}`, task.domain.id);
      console.log(`${line(item)}  [${task.domain.id}]`);
    }
    for (const s of res.alone) {
      sentAlone.get(task.lane).push({ name: s.name, why: s.why, kind: s.kind, domain: task.domain.id });
      if (s.learn) { learnedNow[`${lanes.find((l) => l.name === task.lane).L.laneTag}:${s.name}`] = { why: s.learn, input: sha(src.get(s.name)) }; stats.learnedNow++; }
    }
    pushAlone(task.lane, res.alone.map((s) => ({ name: s.name, from: { kind: s.kind, why: s.why, domain: task.domain.id } })));
    for (const d of res.domains) { d.entry = writeDomainEntry(d); domainById.set(d.id, d); }
    enqueue(res.domains.map((d) => ({ op: "domain", lane: task.lane, domain: d, est: domainMs(task.lane, d) })));
    for (const n of res.notes ?? []) notes.push(`${task.lane}: ${n}`);
  });
  mark("tasks", t0);
  await pool.close();
  if (!keep) cleanDomainEntries(fixtureDirs);
  if (Object.keys(learnedNow).length) writeJson(learnedFile(), { ...readJson(learnedFile(), {}), ...learnedNow });
  const splitsNow = Object.fromEntries([...splitNow].filter((r) => rootInputs.has(r)).map((r) => [r, { input: rootInputs.get(r), parts: partsNow.get(r) ?? [] }]));
  if (Object.keys(splitsNow).length) writeJson(splitsFile(), { ...readJson(splitsFile(), {}), ...splitsNow });
  if (reusedSplits) notes.push(`${reusedSplits} planned domain${reusedSplits === 1 ? " was" : "s were"} compiled as the parts an earlier run's split found (splits.json beside the caches; --no-cache plans them whole)`);
  const before = readJson(costsFile(), {});
  writeJson(costsFile(), {
    solo: { ...before.solo, ...costsNow.solo },
    domainCase: { ...before.domainCase, ...Object.fromEntries(Object.entries(costsNow.domain).map(([lane, a]) => [lane, Math.round(a.ms / a.n)])) },
  });

  // 4. Receipts and the summary.
  const provenanceAfter = compilerProvenance();
  const changed = Object.keys(provenanceBefore).filter((k) => JSON.stringify(provenanceBefore[k]) !== JSON.stringify(provenanceAfter[k]));
  const wallMs = Math.round(performance.now() - started);
  let anyFailed = !!changed.length;
  const summary = [];
  for (const p of plans) {
    const laneResults = [...results.get(p.name).values()].sort((a, b) => a.name.localeCompare(b.name));
    const missing = p.names.filter((n) => !results.get(p.name).has(n));
    for (const n of missing) laneResults.push({ name: n, ok: false, builds: [{ mode: "all", ok: false, why: "no verdict (worker lost)" }] });
    const failed = laneResults.filter((r) => !r.ok);
    if (failed.length) anyFailed = true;
    const inDomain = laneResults.filter((r) => r.domain).length;
    const count = {
      passed: laneResults.filter((r) => r.ok && !r.skipped && !r.knownDefect && !r.profile && !r.nativeRefusal).length,
      failed: failed.length, skipped: laneResults.filter((r) => r.skipped).length,
      knownDefectXfail: laneResults.filter((r) => r.knownDefect && r.ok).length,
      declaredDivergence: laneResults.filter((r) => r.profile).length, nativeRefused: laneResults.filter((r) => r.nativeRefusal).length,
      total: laneResults.length,
    };
    const aloneWhy = {};
    for (const a of p.alone) { const k = a.why.replace(/^learned: .*/, "learned").replace(/^(kept alone \(domain-alone\.json\)): .*/, "$1"); aloneWhy[k] = (aloneWhy[k] ?? 0) + 1; }
    const receipt = {
      ok: failed.length === 0 && !changed.length, gate: "domain-gate", lane: p.name, effective: { ...p.L }, modes: p.L.modes,
      compiler: provenanceBefore.rev, dirty: provenanceBefore.dirty, node: process.version, arch: process.arch, date: new Date().toISOString(),
      provenance: provenanceBefore, ...(changed.length ? { unsuccessful: `compiler changed during the run (${changed.join(", ")})` } : {}),
      selection, counts: count,
      domains: p.domains.map((d) => ({ id: d.id, cases: d.cases })), alone: p.alone, sentAlone: sentAlone.get(p.name),
      results: laneResults,
    };
    const name = `${provenanceBefore.rev.slice(0, 12)}${provenanceBefore.dirty ? `-dirty-${provenanceBefore.srcDiff}` : ""}-domain-${p.name}${selectAll ? "" : `-partial-${sha(names.join(","))}`}-${Date.now().toString(36)}-${process.pid}.json`;
    fs.writeFileSync(path.join(reportsDir, name), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
    summary.push({ lane: p.name, count, inDomain, domains: p.domains.length, alone: p.alone.length, aloneWhy, sentAlone: sentAlone.get(p.name).length, failed, receipt: path.relative(here, path.join(reportsDir, name)) });
  }

  console.log("\n── domain-gate summary " + "─".repeat(60));
  for (const s of summary) {
    console.log(`${s.lane.padEnd(11)} ${s.count.total - s.count.failed}/${s.count.total} ok: passed ${s.count.passed}, failed ${s.count.failed}, skipped ${s.count.skipped}, xfail ${s.count.knownDefectXfail}, divergence ${s.count.declaredDivergence}, native refusal ${s.count.nativeRefused}`);
    console.log(`${"".padEnd(11)} ${s.inDomain} judged in ${s.domains} domain programs, ${s.alone} planned alone, ${s.sentAlone} sent alone by their domain  (receipt ${s.receipt})`);
    for (const f of s.failed) console.log(`  ${line(f)}`);
  }
  const aloneAll = {};
  for (const s of summary) for (const [k, v] of Object.entries(s.aloneWhy)) aloneAll[k] = (aloneAll[k] ?? 0) + v;
  console.log(`alone, by reason (all lanes): ${Object.entries(aloneAll).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join("; ")}`);
  for (const n of notes) console.log(`note: ${n}`);
  const c = Object.entries(stats.cache).map(([k, v]) => `${k} ${v.hits} hit/${v.misses} miss`).join(", ");
  console.log(`caches: oracle ${oracleCache.stats.hits} hit/${oracleCache.stats.misses} miss (${oracleSpawns} Node runs)${c ? `, ${c}` : ""}${noCache ? " (reads off: --no-cache)" : ""}`);
  console.log(`work: ${stats.domainsRun} domain programs (${stats.domainCompiles} compiles), ${stats.soloRuns} cases alone, ${stats.interactions} interactions; compile ${Math.round(stats.compileMs / 1000)} s, run ${Math.round(stats.runMs / 1000)} s, oracle ${Math.round(stats.oracleMs / 1000)} s (summed over ${jobs} workers)`);
  console.log(`phases (s): oracles ${(phases.oracles / 1000).toFixed(1)}, plan ${(phases.plan / 1000).toFixed(1)}, tasks ${(phases.tasks / 1000).toFixed(1)}; wall ${(wallMs / 1000).toFixed(1)} on ${os.availableParallelism()} cores`);
  const concurrency = { peak: running.peak, jobs, jobserver: slots ? { auth: slots.auth, waits: slots.stats.waits, waitedMs: Math.round(slots.stats.waitedMs) } : null };
  console.log(`jobs at once: at most ${running.peak} of ${jobs}${slots ? `; jobserver ${slots.auth}: ${slots.stats.waits} waits for a slot, ${(slots.stats.waitedMs / 1000).toFixed(1)} s waited in all` : " (no jobserver)"}`);
  if (summaryJson) {
    const caches = { oracle: { ...oracleCache.stats }, ...Object.fromEntries(Object.entries(stats.cache).map(([k, v]) => [k === "oracle" ? "oracle-worker" : k, v])) };
    writeJson(summaryJson, {
      lanes: summary.map((s) => ({ lane: s.lane, count: s.count, inDomain: s.inDomain, domains: s.domains, alone: s.alone, aloneWhy: s.aloneWhy, sentAlone: s.sentAlone, receipt: s.receipt, failed: s.failed.map((f) => ({ name: f.name, why: line(f).replace(/^FAIL \S+\s+/, "") })) })),
      notes, caches, noCache, phases, wallMs, jobs, cores: os.availableParallelism(), concurrency,
      work: { domainsRun: stats.domainsRun, domainCompiles: stats.domainCompiles, soloRuns: stats.soloRuns, interactions: stats.interactions, compileMs: stats.compileMs, runMs: stats.runMs, oracleMs: stats.oracleMs, oracleSpawns },
      ...(changed.length ? { unsuccessful: `compiler changed during the run (${changed.join(", ")})` } : {}),
    });
  }
  if (changed.length) console.error(`domain-gate: UNSUCCESSFUL: compiler changed during the run (${changed.join(", ")})`);
  process.exit(anyFailed ? 1 : 0);

  function learnedFile() { return path.join(cacheRoot, "learned.json"); }
  function splitsFile() { return path.join(cacheRoot, "splits.json"); }
  function costsFile() { return path.join(cacheRoot, "task-costs.json"); }
}

/** The first line where two outputs differ, quoted short: `line 3: got "…" want "…"`. */
function firstDifference(got = "", want = "") {
  const a = got.split("\n"), b = want.split("\n");
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const q = (s) => (s === undefined ? "end of output" : JSON.stringify(s.length > 80 ? `${s.slice(0, 77)}...` : s));
  return `line ${i + 1}: got ${q(a[i])} want ${q(b[i])}`;
}

function readJson(file, dflt) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return dflt; } }
function writeJson(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 1) + "\n"); }

async function mapLimit(items, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

/** Workers that pull tasks: each answers one task at a time on its stdout. A worker that exits between tasks (it made
 * its share of programs) is replaced by a fresh one. `job` runs each task in a job slot (the jobserver's, when the run
 * has one): a worker takes its next task once it has a slot. `counted` counts the tasks running. */
function startPool(n, { noCache, job, counted }) {
  const stallMs = Number(process.env.GATE_STALL_MS ?? 600000);
  let initMsg = null;
  const spawnWorker = (i) => {
    // Answers come on fd 3, a pipe only the worker holds: nothing the worker starts (or prints) can split a line.
    const child = spawn("nice", ["-n", "10", process.execPath, ...wasmNodeArgs, fileURLToPath(import.meta.url), "--worker", ...(noCache ? ["--no-cache"] : [])], { cwd: here, stdio: ["pipe", "pipe", "pipe", "pipe"] });
    const w = { i, child, busy: null, dead: false, err: "", waiters: [], exited: null };
    w.exited = new Promise((resolve) => child.on("exit", (code, signal) => {
      w.dead = true;
      for (const waiter of w.waiters.splice(0)) waiter({ error: `worker exited ${code ?? signal}: ${w.err.trim().split("\n").pop()}` });
      resolve();
    }));
    readline.createInterface({ input: child.stdio[3] }).on("line", (l) => {
      if (!l.startsWith("GATE ")) return;
      let msg;
      try { msg = JSON.parse(l.slice(5)); } catch (e) { msg = { error: `unreadable answer from the worker (${e.message}): ${l.slice(0, 200)}` }; }
      w.waiters.shift()?.(msg);
    });
    // The worker's own output (and anything its children print) is kept only as context for a lost worker.
    const keep = (d) => { w.err = (w.err + d).slice(-4000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    return w;
  };
  const workers = Array.from({ length: n }, (_, i) => spawnWorker(i));
  const send = (w, msg) => new Promise((resolve) => {
    if (w.dead) return resolve({ error: `worker exited: ${w.err.trim().split("\n").pop()}` });
    let timer;
    w.waiters.push((m) => { clearTimeout(timer); resolve(m); });
    timer = setTimeout(() => { w.err += `\nstalled: no answer in ${stallMs / 1000} s`; w.child.kill("SIGKILL"); }, stallMs);
    w.child.stdin.write(JSON.stringify(msg) + "\n");
  });
  /** The worker in slot i, replaced (and initialized) if it has exited. */
  const live = async (i) => {
    let w = workers[i];
    if (w.dead || w.child.exitCode !== null) {
      w = workers[i] = spawnWorker(i);
      if (initMsg) await send(w, initMsg);
    }
    return w;
  };
  return {
    init: (msg) => { initMsg = { op: "init", ...msg }; return Promise.all(workers.map((w) => send(w, initMsg))); },
    async drain(queue, onResult) {
      await Promise.all(workers.map(async (_, i) => {
        for (;;) {
          if (!queue.length) {
            // Another worker may still add tasks (a domain's cases sent alone): wait while any is busy.
            if (workers.some((x) => x.busy)) { await new Promise((r) => setTimeout(r, 50)); continue; }
            return;
          }
          // The slot first, then the task: a worker waiting for a slot holds none (another may take it, or have
          // taken the last task by then).
          let task = null, w = null;
          const res = await job(async () => {
            task = queue.shift();
            if (!task) return null;
            return counted(async () => {
              w = await live(i);
              w.busy = task;
              try { return await send(w, task); } finally { w.busy = null; }
            });
          });
          if (!task) continue;
          if (res.error) {
            // A lost worker fails what it held; a fresh one takes the next task.
            if (task.op === "solos") onResult(task, { items: task.names.map((name) => ({ name, ok: false, builds: [{ mode: "all", ok: false, why: res.error }] })) });
            else onResult(task, { passed: [], alone: task.domain.cases.map((name) => ({ name, why: res.error, kind: "lost" })), domains: [] });
          } else onResult(task, res);
          // A worker that made its share of programs exits after answering: wait for it, so the next task goes to a fresh one.
          if (res.recycle) await w.exited;
        }
      }));
    },
    close: () => Promise.all(workers.map((w) => { if (w.dead) return; w.child.stdin.end(); return w.exited; })),
  };
}

// ─── worker ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function workerMain() {
  const noCache = flag("--no-cache");
  process.env.SCRIPTC_SHARE_TS7_HOST = "1";
  // Node's on-disk code cache: loading the compiler takes 0.8 s instead of 1.4 s, for every worker after the first.
  module.enableCompileCache?.();
  const compile = compileThroughTool((await import("../../packages/compiler/dist/index.js")).compile);
  // --no-cache: only what this run wrote (the coordinator's start time, GATE_RUN_STARTED).
  const read = !noCache ? true : process.env.GATE_RUN_STARTED ? { since: Number(process.env.GATE_RUN_STARTED) } : false;
  const caches = { oracle: cache("oracle", { read }), run: cache("run", { read }), hits: cache("hits", { read }) };
  let laneSpec, only, programs = 0;
  const batchesSeen = new Set();
  // Each distinct batch is one program in this worker's TypeScript servers; past PROGRAMS_PER_WORKER the worker answers
  // and exits, and the pool starts a fresh one (memory stays bounded).
  const useBatch = (roots) => { const k = roots.join("\n"); if (!batchesSeen.has(k)) { batchesSeen.add(k); programs++; } return roots; };
  const checkers = new Map();
  const timing = { compileMs: 0, runMs: 0, oracleMs: 0 };

  const cached = (kind, keyParts, thunk, timeKey) => {
    const c = caches[kind], key = c.key(keyParts);
    const hit = c.get(key);
    if (hit) return hit;
    const t = performance.now();
    const r = thunk();
    timing[timeKey] += performance.now() - t;
    if (cacheable(r)) c.put(key, r);
    return r;
  };
  const cachedAsync = async (kind, keyParts, thunk, timeKey) => {
    const c = caches[kind], key = c.key(keyParts);
    const hit = c.get(key);
    if (hit) return hit;
    const t = performance.now();
    const r = await thunk();
    timing[timeKey] += performance.now() - t;
    if (!/probe run exit/.test(r.why ?? "")) c.put(key, r);
    return r;
  };

  const checkerFor = (lane) => {
    let c = checkers.get(lane);
    if (!c) {
      const L = laneSettings(laneSpec[lane]);
      const hooks = {
        oracle: ({ file, env, cwd, nodeArgs }, thunk) => cached("oracle", oracleKey(file, { env, cwd, nodeArgs }), thunk, "oracleMs"),
        wasm: ({ name, wasm, env, cwd }, thunk) => cached("run", runKey(wasm, fixtureFile(name), { env, cwd }), thunk, "runMs"),
        hits: ({ name, wasm, specs, cwd, env }, thunk) => cachedAsync("hits", ["hits", runKey(wasm, fixtureFile(name), { env, cwd }), specs, closureHash(path.join(here, "fnprobe.mjs"))], thunk, "runMs"),
      };
      const checker = createChecker(L, { fixtureFile, out, only, batch: undefined, hooks });
      c = { L, checker };
      checkers.set(lane, c);
    }
    return c;
  };

  const answer = (msg) => {
    // Synchronous and whole: the coordinator reads fd 3 line by line, and a worker may exit right after answering.
    // JSON leaves U+2028 and U+2029 unescaped, and readline ends a line at either: escape them.
    const bytes = Buffer.from(`GATE ${JSON.stringify(msg).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)}\n`);
    for (let off = 0; off < bytes.length;) {
      try { off += fs.writeSync(3, bytes, off); } catch (e) { if (e.code !== "EAGAIN") throw e; }
    }
  };
  // GATE_TRACE=<file>: one JSON line per task with its times (for measuring the gate itself).
  // `at`: when the task ended, in ms since the run started.
  const trace = process.env.GATE_TRACE ? (o) => fs.appendFileSync(process.env.GATE_TRACE, JSON.stringify({ pid: process.pid, programs, at: Date.now() - Number(process.env.GATE_RUN_STARTED ?? Date.now()), ...o }) + "\n") : () => {};
  const statsOf = () => {
    const s = { compileMs: Math.round(timing.compileMs), runMs: Math.round(timing.runMs), oracleMs: Math.round(timing.oracleMs), cache: Object.fromEntries(Object.entries(caches).map(([k, c]) => [k, { ...c.stats }])) };
    timing.compileMs = timing.runMs = timing.oracleMs = 0;
    for (const c of Object.values(caches)) { c.stats.hits = c.stats.misses = 0; }
    return s;
  };

  const rl = readline.createInterface({ input: process.stdin });
  for await (const l of rl) {
    const task = JSON.parse(l);
    if (task.op === "init") { ({ laneSpec, only } = task); answer({ ok: true }); continue; }
    try {
      if (task.op === "solos") {
        const { checker } = checkerFor(task.lane);
        const before = { ...checker.acc };
        const batchRoots = useBatch(task.names.map(fixtureFile));
        const items = [], t0 = performance.now(), per = [];
        for (const name of task.names) {
          const c0 = checker.acc.compileMs, w0 = performance.now();
          items.push(await checker.check(compile, name, { batchRoots }));
          per.push([name, Math.round(checker.acc.compileMs - c0), Math.round(performance.now() - w0)]);
        }
        timing.compileMs += checker.acc.compileMs - before.compileMs;
        trace({ op: "solos", lane: task.lane, n: task.names.length, ms: Math.round(performance.now() - t0), compileMs: Math.round(checker.acc.compileMs - before.compileMs), per });
        answer({ items, per: per.map(([n, , ms]) => [n, ms]), recycle: programs >= PROGRAMS_PER_WORKER, stats: { ...statsOf(), soloRuns: items.length } });
      } else if (task.op === "domain") {
        const t0 = performance.now();
        const r = await runDomain(task.lane, task.domain);
        const ms = Math.round(performance.now() - t0);
        trace({ op: "domain", lane: task.lane, id: task.domain.id, n: task.domain.cases.length, ms, phases: r.phases, passed: r.passed.length, alone: r.alone.length });
        answer({ ...r, ms, recycle: programs >= PROGRAMS_PER_WORKER, stats: { ...statsOf(), domainCompiles: r.compiles } });
      }
    } catch (e) {
      answer({ error: `worker error: ${String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ")}`, recycle: programs >= PROGRAMS_PER_WORKER });
    }
    if (programs >= PROGRAMS_PER_WORKER) process.exit(0);
  }
  process.exit(0);

  /** One domain program in every mode of the lane: the cases it decides, and what it sends alone or on. */
  async function runDomain(lane, d) {
    const { L } = checkerFor(lane);
    const src = new Map(d.cases.map((n) => [n, fs.readFileSync(fixtureFile(n), "utf8")]));
    const res = { passed: [], alone: [], domains: [], notes: [], compiles: 0, phases: [] };
    let tp = performance.now();
    const phase = (k) => { const now = performance.now(); res.phases.push([k, Math.round(now - tp)]); tp = now; };
    const cwd = d.dir, env = L.nativeSim ? { SCRIPTC_WASMGC_NATIVE_SIM: "1" } : undefined;
    // Every case's own Node output (the oracle phase cached it), and the domain's Node run.
    const own = new Map(d.cases.map((n) => {
      const file = fixtureFile(n), opts = { env: undefined, cwd: path.dirname(file), nodeArgs: [] };
      return [n, cached("oracle", oracleKey(file, opts), () => runNodeSync([file], opts), "oracleMs")];
    }));
    const nodeOpts = { env: undefined, cwd, nodeArgs: [], domain: true };
    phase("own");
    const node = cached("oracle", oracleKey(d.entry, nodeOpts), () => runNodeSync([d.entry], nodeOpts), "oracleMs");
    phase("node");
    const nodeFrames = splitFrames(node.stdout);
    if (node.outcome !== "exit:0" || nodeFrames.before !== "") {
      for (const n of d.cases) res.alone.push({ name: n, why: `the domain's Node run ended ${node.outcome}${node.error ? ` (${node.error})` : ""}`, kind: "node" });
      return res;
    }
    let live = [];
    for (const n of d.cases) {
      if (nodeFrames.frames.get(n) === own.get(n).stdout) live.push(n);
      else res.alone.push({ name: n, why: "its Node output beside other cases differs from its own", kind: "context", learn: "its output depends on the cases beside it" });
    }
    const builds = new Map(live.map((n) => [n, []]));
    for (const mode of L.modes) {
      if (!live.length) break;
      const wasm = path.join(out, `${d.id}.${mode}.${process.pid}.wasm`);
      fs.rmSync(wasm, { force: true });
      let r;
      const tc = performance.now();
      try { r = await compile(d.entry, compileOptions(L, { outDir: out, outPath: wasm, extraOptions: d.extraOptions, batch: useBatch([d.entry]), mode })); }
      catch (e) { r = { ok: false, diagnostics: [{ message: `compiler crash: ${String(e?.message ?? e).split("\n")[0]}` }], crashed: true }; }
      timing.compileMs += performance.now() - tc;
      res.compiles++;
      phase(`compile.${mode}`);
      if (!r.ok) {
        // The cases the diagnostics name (a diagnostic in a file of the case's import closure) go alone; the rest
        // is compiled again as a domain. A failure that names no case (or a retried domain that fails again) splits.
        const named = new Set();
        let unnamed = false;
        // A diagnostic placed in the generated entry names no case: a merge effect (a helper the program shares) or the harness.
        for (const diag of r.diagnostics) {
          // Its location, else a source position the message names (the backend's "(in %init @ <file>:<line>)").
          const at = /@ (\/[^\s:()]+\.[cm]?[jt]sx?):\d+/.exec(diag.message ?? "")?.[1];
          const file = diag.loc?.file ? path.resolve(diag.loc.file) : at ? path.resolve(at) : null;
          const owners = file ? live.filter((n) => closureOwns(fixtureFile(n), file)) : [];
          if (owners.length) owners.forEach((n) => named.add(n)); else unnamed = true;
        }
        const first = r.diagnostics[0]?.message.split("\n")[0] ?? "no diagnostic";
        if (!unnamed && named.size && named.size < live.length && !d.retried) {
          for (const n of named) res.alone.push({ name: n, why: `the domain's ${mode} compile names it: ${first}`, kind: "compile" });
          res.domains.push(subDomain(d, live.filter((n) => !named.has(n)), "r", true));
        } else split(d, live, `the domain's ${mode} compile failed: ${first}`, res);
        return res;
      }
      // A strict release module that names a folder of the machine that built it: its cases are judged alone, where
      // gate-check.mjs fails the one that does.
      if (L.strictRelease && mode === "release" && namedMachineFolder(wasm) !== null) {
        for (const n of live) res.alone.push({ name: n, why: "the domain's release module names a folder of the machine that built it", kind: "compile" });
        return res;
      }
      const run = cached("run", runKey(wasm, d.entry, { env, cwd, domain: true }), () => runNodeSync([runner, wasm], { env, cwd, domain: true }), "runMs");
      phase(`run.${mode}`);
      const frames = splitFrames(run.stdout);
      const stopped = run.outcome !== "exit:0" || frames.before !== "";
      if (stopped && !frames.order.length) { split(d, live, `the domain's ${mode} run ended ${run.outcome} before its first case${run.error ? ` (${run.error})` : ""}`, res); return res; }
      // The frame open when a run stopped, and every case it never reached, are not decided here.
      const open = stopped ? frames.order.at(-1) : null;
      const reached = new Set(frames.order);
      const next = [];
      const unreached = [];
      for (const n of live) {
        if (!reached.has(n)) { unreached.push(n); continue; }
        if (n === open) { res.alone.push({ name: n, why: `the domain's ${mode} run stopped in it (${run.outcome}${run.error ? `: ${run.error}` : ""})`, kind: "differs" }); continue; }
        if (frames.frames.get(n) !== nodeFrames.frames.get(n)) { res.alone.push({ name: n, why: `its ${mode} frame differs from Node's (${firstDifference(frames.frames.get(n), nodeFrames.frames.get(n))})`, kind: "differs" }); continue; }
        builds.get(n).push({ mode, compiled: true, domain: d.id, bytes: fs.statSync(wasm).size, output: sha(fs.readFileSync(wasm)), stdout: frames.frames.get(n), outcome: "exit:0", error: "", stderr: "", ok: true });
        next.push(n);
      }
      if (unreached.length) {
        if (unreached.length === 1) res.alone.push({ name: unreached[0], why: `the domain's ${mode} run stopped before it`, kind: "unreached" });
        else res.domains.push(subDomain(d, unreached, "u", d.retried));
      }
      live = next;
    }
    for (const n of live) {
      const s = src.get(n);
      const extraOptions = JSON.parse(/^\/\/ @options: (.+)$/m.exec(s)?.[1] ?? "{}");
      res.passed.push({ name: n, input: sha(s), options: extraOptions, oracle: own.get(n), builds: builds.get(n), ok: true, domain: d.id });
    }
    return res;
  }

  function subDomain(d, cases, tagChar, retried) {
    const id = `${d.id}-${tagChar}${sha(cases.join(",")).slice(0, 6)}`;
    return { ...d, id, cases, retried, entry: undefined };
  }
  function split(d, live, why, res) {
    // In halves, again and again: two cases that fail only together end in different halves (both still judged in a
    // domain), and a case that fails by itself ends alone.
    const half = Math.ceil(live.length / 2);
    for (const part of live.length > 1 ? [live.slice(0, half), live.slice(half)] : [live]) {
      if (part.length === 1) res.alone.push({ name: part[0], why, kind: "compile" });
      else res.domains.push(subDomain(d, part, "h", false));
    }
    if (live.length > 1) res.notes.push(`${d.id}: ${why}; split in halves`);
  }
}

// Last, after every module-level binding above is initialized.
if (worker) await workerMain();
else await coordinatorMain();
