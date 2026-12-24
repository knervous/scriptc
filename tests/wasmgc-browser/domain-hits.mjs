// Fast paths merged against alone (domain-gate.mjs): does a case take the same compiled paths inside a domain program as
// it does on its own? An output-only comparison cannot tell: a program that the merge pushes onto a generic path still
// prints the right answer, and then the case no longer guards the fast path it was written for.
//
//   node domain-hits.mjs <domain-gate receipt.json> [--shard i/n] [--out result.json] [--limit N]
//   node domain-hits.mjs --pin <result.json ...>
//
// For every domain the receipt's passing cases were judged in, the domain program and each of its cases on its own (the
// fixture as the entry, as gate.mjs compiles it) are compiled (dev, the receipt's lane), every function is instrumented
// (fnprobe.mjs), and the domain's run is cut into one segment per case at the case markers. A case's segment in the merged run and in its own run give two sets of
// entered functions; names are normalized (module tags and numbering differ between programs). The result lists, per
// case, the functions entered only alone and only merged. With --pin, every case of the results whose own program
// enters compiled functions its domain program does not (lostPaths: first-use set-up of the runtime aside) is kept
// alone in those lanes (domain-alone.json beside its fixture directory), with the functions as the reason; a case
// whose domain enters only more functions is not pinned (every path it takes alone is exercised merged), and a case
// the comparison could not compile or run is listed, not pinned.
//
// As a preload (GATE_SEGMENTS_OUT set) this file records the entry counts between case markers.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const self = fileURLToPath(import.meta.url);
const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === self;

if (!isMain && process.env.GATE_SEGMENTS_OUT) {
  // Preload (after fnprobe.mjs): a segment per case marker, the counts since the previous marker.
  const MARK = "\u001e@@gate-case ";
  const segments = [];
  let current = null;
  const cut = () => { segments.push({ case: current, counts: globalThis.__fnprobeCounts?.() ?? {} }); globalThis.__fnprobeReset?.(); };
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk, ...rest) => {
    const s = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    const at = s.indexOf(MARK);
    if (at >= 0) { cut(); current = s.slice(at + MARK.length, s.indexOf("@@", at + MARK.length)); }
    return write(chunk, ...rest);
  };
  process.on("exit", () => { cut(); fs.writeFileSync(process.env.GATE_SEGMENTS_OUT, JSON.stringify(segments)); });
} else if (isMain) {
  await main();
}

/** A function name as it compares across programs: no module tag, no numbering or content hash a program assigns.
 * Returns null for the harness's own functions (the domain entry's import thunks and main). */
export function normalizeName(n) {
  const s = n.replace(/_25/g, "%").replace(/_3c/g, "<").replace(/_3e/g, ">").replace(/_3a/g, ":");
  // The harness's functions, and functions whose entry depends on a runtime cache's state rather than on the code
  // (the number formatter runs only on a miss of the small-number string cache, which earlier cases may have filled).
  if (/staticImport|%main\b|^\$module\.done$|^\$num\.fmtUint$/.test(s)) return null;
  return s
    .replace(/\.once-loop$/, "") // a release-inlining mark: run-once code of the program calls the function (emitter.ts onceLoops)
    .replace(/%m\d+\./g, "") // %m<i>. module tags of imported modules (the entry has none)
    .replace(/\bm\d+\./g, "m#.") // module-scoped globals (%g.m0.x)
    .replace(/%g\.e\./g, "%g.m#.") // the entry's globals (a case is the entry alone and an imported module merged)
    .replace(/[0-9a-f]{8,}/g, "#") // content hashes (%fn.<hash>, type names)
    .replace(/\$(arr|rec|tup|uni|obj|cls|str|map|set)\d+/g, "$$$1#") // numbered helpers of a program's types
    .replace(/\.\d+(?=$|\.)/g, ".#") // numbered instances ($lit.shape.0)
    .replace(/_[0-9a-f]{4,}(?=$|\.)/g, "_#"); // hashed suffixes (host.js.get_40d2)
}

/** Helpers a program numbers in the order it first needs them ($dynInvoke<i>, one per call signature of untyped
 * calls): a case entering as many of them merged as alone takes the same paths; only a change in their number counts. */
export function dropRenumbered(onlyAlone, onlyMerged) {
  const RENUMBERED = /^\$dynInvoke\d+$/; // (in here: main() runs before the module's later bindings are initialized)
  const count = (l) => l.filter((x) => RENUMBERED.test(x)).length;
  if (count(onlyAlone) !== count(onlyMerged)) return [onlyAlone, onlyMerged];
  return [onlyAlone.filter((x) => !RENUMBERED.test(x)), onlyMerged.filter((x) => !RENUMBERED.test(x))];
}

/** Functions the runtime enters on the first use of a table or a cache it fills lazily (the atom table, well-known
 * symbols, iterator prototypes, builtin closures made on demand, the host adapter's helpers, whose wrappers end in
 * `.cold`, and the misses of the lookup caches of $rec.find, $cls.find and $ck.find): in a domain an earlier case
 * may have filled it first, so entering one alone and not merged is the runtime's state, not another path of the case. */
export function firstUse(name) {
  return /^\$atoms\.|\.make$|^\$sym\.atom\.|^\$iter\.proto\.base\.get$|^host\.js\.(symbolKey|iteratorHelper_#)(\.cold)?$|^\$(rec|cls|ck)\.find\.cold$/.test(name);
}
/** The compiled functions a case's own program enters that its domain program does not, first-use set-up aside: paths
 * the domain does not exercise for the case (a narrowed ABI, a specialized clone, an array representation, a fast path
 * of its own program). Functions the domain enters in addition (more general dispatch, a type test for a type a
 * neighbour brings) leave every function the case enters alone exercised. */
export function lostPaths(row) {
  return row.onlyAlone.filter((x) => !firstUse(x));
}

async function main() {
  const here = path.dirname(self);
  const { compileOptions, preludeImport, runner } = await import("./gate-check.mjs");
  const { DOMAIN_PREFIX, caseMarkPath, domainOptions, syncCase, writeDomainEntry, domainEntryPath } = await import("./domain-plan.mjs");
  const { fixtureIndex } = await import("./fixture-dirs.mjs");
  const { instrument } = await import("./fnprobe.mjs");
  const { wasmNodeArgs } = await import("./node-flags.mjs");
  const argv = process.argv.slice(2);
  if (argv[0] === "--pin") return pin(argv.slice(1));
  const opt = (f, d) => { const i = argv.indexOf(f); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
  const [si, sn] = opt("--shard", "1/1").split("/").map(Number);
  const outFile = opt("--out", null), limit = Number(opt("--limit", "0"));
  const receipt = JSON.parse(fs.readFileSync(argv[0], "utf8"));
  const L = receipt.effective;
  const idx = fixtureIndex();
  process.env.SCRIPTC_SHARE_TS7_HOST = "1";
  const { compile } = await import("../../packages/compiler/dist/index.js");
  const out = path.join(here, ".out", "dh");
  fs.mkdirSync(out, { recursive: true });
  const byDomain = new Map();
  for (const r of receipt.results) if (r.domain && r.ok) { if (!byDomain.has(r.domain)) byDomain.set(r.domain, []); byDomain.get(r.domain).push(r.name); }
  let domains = [...byDomain].filter(([, cs]) => cs.length > 1).sort(([a], [b]) => (a < b ? -1 : 1)).filter((_, i) => i % sn === si - 1);
  if (limit) domains = domains.slice(0, limit);
  const env = { ...process.env, FNPROBE_MAP: "", ...(L.nativeSim ? { SCRIPTC_WASMGC_NATIVE_SIM: "1" } : {}) };
  const fnprobeImport = pathToFileURL(path.join(here, "fnprobe.mjs")).href, domainImport = pathToFileURL(path.join(here, "gate-domain.mjs")).href;

  // As domain-gate.mjs plans it: synchronous when every case is (domain-plan.mjs syncCase).
  const domainOf = (id, cases) => ({ id, lane: L.laneTag, engine: L.dynModel === "engine", sync: cases.every((n) => syncCase(idx.get(n))), dir: path.dirname(idx.get(cases[0])), cases });
  /** Compile and run `entry` (a domain entry of `cases`, or with `whole` the fixture itself as gate.mjs compiles it;
   * `batch` the roots its compile shares a TypeScript program with): Map(case -> Set of normalized entered names), or an
   * error. */
  async function segmentsOf(d, entry, batch, whole = null) {
    const { id, dir, cases } = d;
    // As domain-gate.mjs compiles it: the options its cases share, with their npmStatic lists joined.
    const extraOptions = domainOptions(cases.filter((n) => !n.startsWith(DOMAIN_PREFIX)).map((n) => fs.readFileSync(idx.get(n), "utf8")));
    {
      const wasm = path.join(out, `${id}.wasm`), probe = path.join(out, `${id}.probe.wasm`), segs = path.join(out, `${id}.segments.json`);
      const r = await compile(entry, compileOptions(L, { outDir: out, outPath: wasm, extraOptions, batch, mode: "dev" }));
      if (!r.ok) return { error: `compile: ${r.diagnostics[0]?.message.split("\n")[0]}` };
      const { bytes, names } = await instrument(fs.readFileSync(wasm));
      fs.writeFileSync(probe, bytes);
      fs.rmSync(segs, { force: true });
      const run = spawnSync(process.execPath, [...wasmNodeArgs, "--import", preludeImport, "--import", domainImport, "--import", fnprobeImport, "--import", pathToFileURL(self).href, runner, probe],
        { cwd: dir, encoding: "utf8", timeout: 60000, env: { ...env, GATE_SEGMENTS_OUT: segs } });
      if (run.status !== 0) return { error: `run exit ${run.status ?? run.signal}: ${(run.stderr ?? "").split("\n").find((l) => l.trim()) ?? ""}` };
      const sets = new Map();
      let start = new Set();
      for (const s of JSON.parse(fs.readFileSync(segs, "utf8"))) {
        const set = new Set(Object.entries(s.counts).filter(([, c]) => c > 0).map(([k]) => normalizeName(names[+k.slice(1)] ?? k)).filter((x) => x !== null));
        if (whole) { if (s.case === null) sets.set(whole, set); continue; }
        if (s.case === null) start = set; else sets.set(s.case, set);
      }
      for (const f of [wasm, probe, segs, probe + ".probe.json"]) fs.rmSync(f, { force: true });
      return { sets, start };
    }
  }

  const results = [];
  for (const [id, cases] of domains) {
    // The merged program, and each case compiled as its own entry as gate.mjs compiles it, share one TypeScript
    // program (as a worker's batch does).
    // The merged program starts with an empty case: what its frame enters is the harness's own work for a case (the
    // entry's import() and the barrier), left out of every case's comparison. A case alone also enters the program's
    // start-up (before any case runs merged), left out the same way.
    const dir = path.dirname(idx.get(cases[0]));
    const sentinel = `${DOMAIN_PREFIX}hits-empty-${process.pid}`;
    fs.writeFileSync(path.join(dir, `${sentinel}.ts`), "export {};\n");
    idx.set(sentinel, path.join(dir, `${sentinel}.ts`));
    const md = domainOf(`hits-${id}`, [sentinel, ...cases]);
    const entry = writeDomainEntry(md);
    const batch = [entry, ...cases.map((n) => idx.get(n))];
    let merged;
    const aloneOf = new Map();
    try {
      merged = await segmentsOf(md, entry, batch);
      for (const n of cases) aloneOf.set(n, await segmentsOf(domainOf(`hits1-${L.laneTag}-${n}`, [n]), idx.get(n), batch, n));
    } finally {
      // The entry, the empty case and the marker modules of a synchronous entry (each case is in one domain of a lane,
      // so another shard does not use them).
      fs.rmSync(entry, { force: true });
      fs.rmSync(path.join(dir, `${sentinel}.ts`), { force: true });
      if (md.sync) for (const n of md.cases) fs.rmSync(caseMarkPath(dir, n), { force: true });
    }
    const harness = merged.sets?.get(sentinel) ?? new Set();
    for (const n of cases) {
      const alone = aloneOf.get(n);
      const row = { lane: receipt.lane, domain: id, name: n };
      if (merged.error || alone.error) Object.assign(row, { error: merged.error ?? alone.error });
      else {
        const a = alone.sets.get(n) ?? new Set(), m = merged.sets.get(n) ?? new Set();
        const [onlyAlone, onlyMerged] = dropRenumbered([...a].filter((x) => !m.has(x) && !merged.start.has(x)).sort(), [...m].filter((x) => !a.has(x) && !harness.has(x)).sort());
        Object.assign(row, { onlyAlone, onlyMerged, entered: a.size });
      }
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(results, null, 1) + "\n");
  process.exit(0);
}

/** --pin: the cases of these results that enter, alone, a compiled function their domain does not (lostPaths), kept alone in
 * domain-alone.json in the lanes where they do; the others that differ are counted. */
async function pin(files) {
  const { fixtureIndex } = await import("./fixture-dirs.mjs");
  const idx = fixtureIndex();
  const rows = files.flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")));
  const byFile = new Map(), tally = {};
  const short = (list) => list.slice(0, 3).join(", ") + (list.length > 3 ? ` and ${list.length - 3} more` : "");
  for (const r of rows) {
    if (r.error) { console.log(`not compared: ${r.name} (${r.lane}): ${r.error}`); continue; }
    if (!r.onlyAlone.length && !r.onlyMerged.length) continue;
    const lost = lostPaths(r);
    if (!lost.length) { tally.wider = (tally.wider ?? 0) + 1; continue; }
    tally.pinned = (tally.pinned ?? 0) + 1;
    const file = path.join(path.dirname(path.dirname(idx.get(r.name))), "domain-alone.json");
    if (!byFile.has(file)) byFile.set(file, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {});
    const pins = byFile.get(file);
    const why = `enters alone compiled functions its domain program does not (domain-hits.mjs, ${r.lane}): ${short(lost)}`;
    const p = pins[r.name];
    if (!p) pins[r.name] = { lanes: [r.lane], why };
    else if (!p.lanes.includes("*") && !p.lanes.includes(r.lane)) { p.lanes.push(r.lane); if (p.why.startsWith("enters alone compiled functions")) p.why = p.why.replace(/\(domain-hits\.mjs, ([^)]*)\)/, (m, l) => `(domain-hits.mjs, ${l}, ${r.lane})`); }
    console.log(`pinned: ${r.name} (${r.lane})`);
  }
  for (const [file, pins] of byFile) fs.writeFileSync(file, JSON.stringify(pins, null, 1) + "\n");
  console.log(`pinned ${tally.pinned ?? 0} case-lanes; ${tally.wider ?? 0} case-lanes differ only by first-use set-up or by functions entered merged in addition (not pinned)`);
  process.exit(0);
}
