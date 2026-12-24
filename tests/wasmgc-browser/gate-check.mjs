// One fixture's verdict in one lane: the browser gate's judging, shared by gate.mjs (every fixture alone) and
// domain-gate.mjs (fixtures merged into domain programs, and alone where a domain cannot decide). The directives are
// documented at the top of gate.mjs; this module only judges them. Nothing here reads the command line.
//
//   const checker = createChecker(lane, { fixtureFile, out, only, batch, hooks });
//   const item = await checker.check(compile, name);
//
// `lane` is the lane's settings (laneSettings below). `hooks` may replace the three process runs (the Node oracle,
// the compiled run, and the @hits probe run) with a cached answer; each hook receives what identifies the run and a
// thunk that performs it, and must return the thunk's result shape. Without hooks every run is spawned, as gate.mjs
// always did.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { instrument } from "./fnprobe.mjs";
import { judgeKnownDefect, parseKnownDefectExpect } from "./known-defect.mjs";
import { wasmNodeArgs } from "./node-flags.mjs";

export const here = path.dirname(fileURLToPath(import.meta.url));
/** The folders a release module must not name, byte for byte: the repository's (as given and as its real path) and the
 * home folder (CompileBaseOptions.sourceTextRoot: a release build's runtime text is relative to the repository). */
const machineFolders = [...new Set([path.resolve(here, "../.."), fs.realpathSync(path.resolve(here, "../..")), os.homedir()])].map((f) => Buffer.from(f));
/** The first machine folder `wasm` names, or null. */
export const namedMachineFolder = (wasm) => {
  const bytes = fs.readFileSync(wasm);
  return machineFolders.find((f) => bytes.includes(f))?.toString() ?? null;
};
export const prelude = path.join(here, "prelude.mjs"), runner = path.join(here, "run-wasm.mjs");
// `--import` takes a module specifier: an absolute Windows path is not one (its drive letter reads as a URL scheme).
export const preludeImport = pathToFileURL(prelude).href, fnprobeImport = pathToFileURL(path.join(here, "fnprobe.mjs")).href;
export const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
// The production recipe (scripts/wasmgc/link.mjs). A fixture may not override these.
export const PRODUCTION_OPTIONS = { browser: true, dynModel: "native", experimentalTsNativeAny: true, interfaceClassArms: true, conditions: ["wasmgc"] };

/** A lane's settings from the gate's flags (gate.mjs validates the combinations before calling this). */
export function laneSettings({ production = false, nativeSim = false, dyn, nativeAny = false, full = false, strictRelease = false, specialize, i31 = false, fuseCasts = false, inlineSlots = null, devOnly = false }) {
  const dynModel = production || nativeSim || dyn === "native" ? "native" : "engine";
  if (production) { full = true; strictRelease = true; nativeAny = true; }
  if (nativeSim) nativeAny = true;
  // devOnly (domain-gate.mjs --dev, the quick gate): dev builds only, even in the production lane.
  const modes = full && !devOnly ? ["dev", "release"] : ["dev"];
  const lane = nativeSim ? "native-sim" : nativeAny ? "native-any" : dynModel === "native" ? "native" : "engine";
  const laneTag = lane + (strictRelease ? "-strict" : "") + (specialize ? "-guarded" : "") + (i31 ? "-i31" : "") + (fuseCasts ? "-fuse" : "") + (inlineSlots !== null ? `-inl${inlineSlots}` : "") + (production ? "-prod" : "");
  return { production, nativeSim, dynModel, nativeAny, full, strictRelease, specialize, i31, fuseCasts, inlineSlots, modes, lane, laneTag };
}

/** The compile options of one build: the lane's, the fixture's @options, the batch, the mode. */
export function compileOptions(L, { outDir, outPath, extraOptions = {}, batch, world, mode }) {
  const { dynModel, nativeAny, production, specialize, i31, fuseCasts, nativeSim, inlineSlots, strictRelease } = L;
  return { outDir, outPath, outputKind: "wasmgc", browser: true, dynModel, ...(nativeAny ? {experimentalTsNativeAny:true}:{}), ...(production ? { interfaceClassArms: true, conditions: ["wasmgc"] } : {}), ...(specialize ? { experimentalJsSpecialize: specialize } : {}), ...(i31 ? { experimentalDynI31: true } : {}), ...(fuseCasts ? { fuseTestCasts: true } : {}), ...(nativeSim ? { noPageFacades: true } : {}), ...(inlineSlots !== null ? { experimentalDynInlineSlots: inlineSlots } : {}), ...extraOptions, batchRoots: world === "dom-only" ? undefined : batch, ...(mode === "dev" ? { optimization: "dev" } : {}), ...(strictRelease && mode === "release" ? { release: true } : {}) };
}

/** With GATE_WASM_TOOL set to a build of vendor/wasmshake, `compile` puts every module it builds through the tool before
 * the gate runs it: decoding it and encoding it again must give the same bytes; the module split by a random half of its
 * functions (seeded by their names) must be proven to be the whole one; then every index is moved up by one and what
 * nothing reaches is taken out, and that module has to run as the compiled one would. A failure reads as a compiler crash
 * of the case. GATE_WASM_TOOL_LOG names a file that gets one line per module: its name, size, size after the tool, and
 * why it cannot be split or `proven`, the split's stubs in the first module and in the parts, and the functions with
 * several references. */
export function compileThroughTool(compile, tool = process.env.GATE_WASM_TOOL) {
  if (!tool) return compile;
  const run = (...args) => {
    const r = spawnSync(tool, args, { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`wasmshake ${args[0]}: ${(r.stderr || r.stdout || String(r.error ?? r.signal)).trim().split("\n")[0]}`);
    return r.stdout;
  };
  /** The module in a first half and two parts, checked against it; answers what the log says. */
  const prove = async (wasm) => {
    const { splitModule, functionNames, withoutNames, RAN_SCHEMA, SplitUnsupportedError } = await import("../../packages/compiler/dist/backend/wasmgc/split.js");
    const binary = new Uint8Array(fs.readFileSync(wasm)), dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-split-"));
    try {
      const names = functionNames(binary), whole = withoutNames(binary), functions = [...names.values()].filter((n) => createHash("sha1").update(n).digest()[0] & 1);
      const { first, parts } = splitModule(whole, { schema: RAN_SCHEMA, functions }, { names, file: (k) => `part${k}.wasm`, minParts: 2 });
      const files = [["whole.wasm", whole], ["first.wasm", first], ...parts.map((p) => [p.file, p.bytes])].map(([name, bytes]) => { fs.writeFileSync(path.join(dir, name), bytes); return path.join(dir, name); });
      const [, stubs, inParts, references] = /(\d+) stubs, (\d+) more in parts.*; (\d+) functions with several references/.exec(run("verify-parts", ...files));
      return `proven ${stubs} ${inParts} ${references}`;
    } catch (e) {
      if (!(e instanceof SplitUnsupportedError)) throw e;
      return `whole: ${e.message}`;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
  return async (entry, options) => {
    const r = await compile(entry, options), wasm = options.outPath;
    if (!r.ok) return r;
    const bytes = fs.statSync(wasm).size, moved = `${wasm}.moved`;
    run("roundtrip", wasm, "--quiet");
    const split = await prove(wasm);
    run("roundtrip", wasm, "--shift", "--quiet", "-o", moved);
    run("shake", moved, "--quiet", "-o", wasm);
    fs.rmSync(moved);
    if (process.env.GATE_WASM_TOOL_LOG) fs.appendFileSync(process.env.GATE_WASM_TOOL_LOG, `${path.basename(wasm)} ${bytes} ${fs.statSync(wasm).size} ${split}\n`);
    return r;
  };
}

/** Whether `list` (a directive's lane list, or undefined for every lane) includes the lane. */
export const lanesOf = (L, list) => list === undefined || list.split(",").map((x) => x.trim()).includes(L.lane) || (L.nativeSim && list.split(",").map((x) => x.trim()).includes("native-any"));

// Exact process outcome: exit status, or the signal/timeout/spawn failure that replaced it.
export const outcomeOf = (r) => r.error ? (r.error.code === "ETIMEDOUT" ? "timeout" : `spawn:${r.error.code}`) : r.signal ? `signal:${r.signal}` : `exit:${r.status}`;
// The first error line, normalized (paths and wasm offsets differ by build).
export const firstErrorLine = (stderr) => (stderr || "").split("\n").find((l) => l.trim() && !l.includes("MODULE_TYPELESS_PACKAGE_JSON") && !l.startsWith("(Use `node --trace-warnings")) ?? "";
export const normalizeError = (firstErr) => firstErr.replace(/^Uncaught /, "").replace(/\(.*\)$/, "").replace(/ at .*$/, "").trim();

/** Whether jsdom resolves where the prelude's auditRealDom loads it from (react-probe/profile-deps beside the checkout). */
let jsdomResolved;
export const jsdomResolves = () => jsdomResolved ??= (() => {
  try { createRequire(path.resolve(here, "../../../react-probe/profile-deps/package.json")).resolve("jsdom"); return true; } catch { return false; }
})();

/** Why the lane skips a fixture (counted and listed, never silently), or null. `named`: the fixture was named on the
 * command line (the native-sim lane then runs it even without the hostHandles option, to check a family by hand). */
export function skipReason(L, src, { named = false } = {}) {
  const { dynModel, nativeSim, nativeAny } = L;
  // `// @native-only: <reason>` — a native-model capability the engine model
  // lacks; the engine lane skips it (counted and listed, never silently).
  const nativeOnly = /^\/\/ @native-only: (.+)$/m.exec(src)?.[1]?.trim();
  if (nativeOnly && dynModel !== "native") return nativeOnly;
  const needsJsdom = /^\/\/ @needs-jsdom: (.+)$/m.exec(src)?.[1]?.trim();
  if (needsJsdom && !jsdomResolves()) return `needs-jsdom: ${needsJsdom} (jsdom does not resolve from ../react-probe/profile-deps)`;
  // The native-host simulation lane runs hostHandles fixtures only; one that needs a real page says why.
  if (nativeSim) {
    if (!named && !usesHostHandlesSrc(src)) return "native-sim: not a hostHandles fixture";
    const simSkip = /^\/\/ @native-sim-skip: (.+)$/m.exec(src)?.[1]?.trim();
    if (simSkip) return `native-sim-skip: ${simSkip}`;
  }
  const nativeAnyOnly = /^\/\/ @native-any-only: (.+)$/m.exec(src)?.[1]?.trim();
  if (nativeAnyOnly && !nativeAny) return `native-any-only: ${nativeAnyOnly}`;
  // @plain-native-only: the plain native lane (dyn native without native any): TS `any` is a page value there, so its crossings have
  // lane-specific answers (exact facades, or a loud TypeError naming the limitation); every other lane skips the fixture.
  const plainOnly = /^\/\/ @plain-native-only: (.+)$/m.exec(src)?.[1]?.trim();
  if (plainOnly && (dynModel !== "native" || nativeAny)) return `plain-native-only: ${plainOnly}`;
  // @not-plain-native: a crossing the plain native lane (TS `any` a page value) refuses with its loud TypeError, which every other lane has.
  const notPlain = /^\/\/ @not-plain-native: (.+)$/m.exec(src)?.[1]?.trim();
  if (notPlain && dynModel === "native" && !nativeAny && !nativeSim) return `not-plain-native: ${notPlain}`;
  return null;
}
export const usesHostHandlesSrc = (src) => /^\/\/ @options: .*"hostHandles"\s*:\s*true/m.test(src);

export function createChecker(L, { fixtureFile, out, only = [], batch, hooks = {} }) {
  const { dynModel, nativeSim, production, strictRelease, modes, laneTag, lane } = L;
  const usesHostHandles = (n) => usesHostHandlesSrc(fs.readFileSync(fixtureFile(n), "utf8"));

  // Phase timing (performance.now(), monotonic). Compile and run are accumulated
  // by every compile and every spawned run in this process.
  const acc = { compileMs: 0, runMs: 0 };
  // Each fixture runs from its own directory.
  const run = (args, env, cwd, nodeArgs = []) => {
    const t = performance.now();
    const r = spawnSync(process.execPath, [...wasmNodeArgs, ...nodeArgs, "--import", preludeImport, ...args], { cwd, encoding: "utf8", timeout: 20000, ...(env ? { env: { ...process.env, ...env } } : {}) });
    acc.runMs += performance.now() - t;
    const outcome = outcomeOf(r);
    const firstErr = firstErrorLine(r.stderr);
    const error = normalizeError(firstErr);
    return { stdout: r.stdout, outcome, error, stderr: firstErr };
  };

  /** A dom-only fixture's compile entry: the fixture through a link to its directory, beside a tsconfig.json with
   * this directory's compiler options and no `include` (so no world/*.d.ts, no Node types). The compiler finds a
   * project's tsconfig from the entry's own directory, and relative imports resolve inside the linked directory. */
  const domOnlyEntries = new Map();
  function domOnlyEntry(file) {
    const dir = path.dirname(file);
    let link = domOnlyEntries.get(dir);
    if (link === undefined) {
      const root = path.join(out, `dom-only-${sha(dir).slice(0, 12)}`);
      fs.mkdirSync(root, { recursive: true });
      const text = fs.readFileSync(path.join(here, "tsconfig.json"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"])\/\/.*$/gm, "$1").replace(/,(\s*[}\]])/g, "$1");
      const { compilerOptions } = JSON.parse(text);
      fs.writeFileSync(path.join(root, "tsconfig.json"), JSON.stringify({ compilerOptions, include: [] }, null, 2) + "\n");
      link = path.join(root, "fixtures");
      if (!fs.existsSync(link)) fs.symlinkSync(dir, link, "dir");
      domOnlyEntries.set(dir, link);
    }
    return path.join(link, path.basename(file));
  }

  /** One fixture, every requested mode. `batchRoots` replaces the checker's batch for this compile (domain-gate.mjs
   * compiles in small batches: in batch mode each compile's frontend passes scale with the whole batch program). */
  async function check(compile, name, { batchRoots = batch } = {}) {
    const acc0 = { ...acc };
    const file = fixtureFile(name), src = fs.readFileSync(file, "utf8");
    const refuse = /^\/\/ @refuse: (.+)$/m.exec(src)?.[1]?.trim();
    const skipped = skipReason(L, src, { named: only.length > 0 });
    if (skipped) return { name, input: sha(src), skipped, ok: true, builds: [] };
    const defect = /^\/\/ @known-defect\(([^)]*)\): (.+)$/m.exec(src);
    const knownDefect = defect && lanesOf(L, defect[1]) ? defect[2].trim() : undefined;
    const extraOptions = JSON.parse(/^\/\/ @options: (.+)$/m.exec(src)?.[1] ?? "{}");
    const world = /^\/\/ @world: (.+)$/m.exec(src)?.[1]?.trim();
    if (world !== undefined && world !== "dom-only") return { name, input: sha(src), ok: false, builds: [{ mode: "all", ok: false, why: `@world: ${world} is not a world (dom-only is)` }] };
    // The compiler looks for a tsconfig from the entry's directory, here the link to the fixture's own directory: a config
    // there would be found through the link and replace the dom-only one.
    if (world === "dom-only" && ["tsconfig.json", "jsconfig.json"].some((c) => fs.existsSync(path.join(path.dirname(file), c))))
      return { name, input: sha(src), ok: false, builds: [{ mode: "all", ok: false, why: "@world: dom-only needs a fixture directory without its own tsconfig.json or jsconfig.json" }] };
    const entry = world === "dom-only" ? domOnlyEntry(file) : file;
    if (production) {
      const clash = Object.keys(PRODUCTION_OPTIONS).filter((k) => k in extraOptions && JSON.stringify(extraOptions[k]) !== JSON.stringify(PRODUCTION_OPTIONS[k]));
      if (clash.length) return { name, input: sha(src), ok: false, builds: [{ mode: "all", ok: false, why: `@options overrides the production recipe (${clash.join(", ")})` }] };
    }
    const hitSpecs = [...src.matchAll(/^\/\/ @hits(?:\(([^)]*)\))?: (.+)$/gm)].filter((x) => lanesOf(L, x[1])).map((x) => x[2].trim());
    const nativeRefusal = dynModel === "native" ? /^\/\/ @native-refuses: (.+)$/m.exec(src)?.[1]?.trim() : undefined;
    const profile = /^\/\/ @profile: (.+)$/m.exec(src)?.[1]?.trim();
    const expected = profile ? [...src.matchAll(/^\/\/ @expect: ?(.*)$/gm)].map((x) => x[1] + "\n").join("")
      : nativeRefusal ? [...src.matchAll(/^\/\/ @expect-native: ?(.*)$/gm)].map((x) => x[1] + "\n").join("") : null;
    // The browser lanes' page is Node plus the prelude: a dom-only fixture's runs (the JavaScript oracle's and the build's)
    // get the browser behaviours Node lacks from the prelude (timers with number handles).
    const worldEnv = world === "dom-only" ? { SCRIPTC_GATE_WORLD: "dom-only" } : undefined;
    // A fixture that imports a .tsx or .jsx file: Node's own type stripping cannot load JSX, so its JavaScript oracle runs
    // through the tsx loader (esbuild's JSX transform, an independent compile of the same source) under the wasmgc
    // condition, which resolves packages to the sources the compiled build reads.
    const jsxOracle = /from\s+["'][^"']+\.(?:tsx|jsx)["']/.test(src) ? ["--import", "tsx", "--conditions", "wasmgc"] : [];
    const oracleThunk = () => run([file], worldEnv, path.dirname(file), jsxOracle);
    const jsRun = refuse ? null : hooks.oracle ? hooks.oracle({ name, file, env: worldEnv, cwd: path.dirname(file), nodeArgs: jsxOracle }, oracleThunk) : oracleThunk();
    // A profile divergence is judged against its declared output, never silently.
    const nativeFence = nativeRefusal ? /^\/\/ @expect-native-fence: (.+)$/m.exec(src)?.[1]?.trim() : undefined;
    // @release-refuses: <diagnostic substring>: the dev build runs and matches; a strict release build (--strict-release / --production)
    // refuses at compile time with that diagnostic (a fence the dev build defers to run time, reached only if the program uses it).
    const releaseRefuses = strictRelease ? /^\/\/ @release-refuses: (.+)$/m.exec(src)?.[1]?.trim() : undefined;
    const oracle = profile || nativeRefusal ? { stdout: expected, outcome: nativeFence ? "exit:1" : "exit:0", error: nativeFence ?? "", stderr: "" } : jsRun;
    const item = { name, input: sha(src), refuse, profile, nativeRefusal, options: extraOptions, ...(profile ? { divergence: { reason: profile, jsStdout: jsRun.stdout, expected } } : {}),
      ...(nativeRefusal ? { refusal: { reason: nativeRefusal, jsStdout: jsRun.stdout, expected } } : {}), oracle, builds: [], ok: true };
    for (const mode of modes) {
      const wasm = path.join(out, `${name}.${laneTag}.${mode}.wasm`);
      fs.rmSync(wasm, { force: true });
      let r;
      const tc = performance.now();
      try {
        r = await compile(entry, compileOptions(L, { outDir: out, outPath: wasm, extraOptions, batch: batchRoots, world, mode }));
      } catch (e) {
        // A compiler crash is a failure of this fixture, never of the gate.
        r = { ok: false, diagnostics: [{ message: `compiler crash: ${String(e?.message ?? e).split("\n")[0]}` }], crashed: true };
      }
      acc.compileMs += performance.now() - tc;
      const build = { mode, compiled: r.ok, ...(r.crashed ? { crashed: true } : {}) };
      if (!r.ok) {
        build.diagnostics = r.diagnostics.map((d) => d.message.split("\n")[0]).slice(0, 3);
        // An internal compiler error (SC9001: a verifier or lowering bug) is never an accepted outcome, whatever the fixture declares.
        const ice = r.diagnostics.some((d) => /internal compiler error/.test(d.message));
        build.ok = !r.crashed && !!refuse && r.diagnostics.some((d) => d.message.includes(refuse));
        if (!build.ok && !r.crashed && releaseRefuses && mode === "release" && r.diagnostics.some((d) => d.message.includes(releaseRefuses))) { build.ok = true; build.strictReleaseRefusal = releaseRefuses; }
        // Strict release refuses at compile time whatever would fence at run time: a
        // declared native fence's strict-release form is the compile refusal of the
        // same operation (the fence text without its runtime "yet [SC…" tail).
        if (!build.ok && !r.crashed && nativeFence && strictRelease && mode === "release") {
          const core = nativeFence.replace(/\s*(yet\s*)?\[SC\d+.*$/, "").trim();
          if (core && r.diagnostics.some((d) => d.message.includes(core))) { build.ok = true; build.strictReleaseFence = core; }
        }
        if (ice && !(refuse && refuse.includes("internal compiler error"))) { build.ok = false; build.why = "internal compiler error: never an accepted outcome"; }
      } else if (refuse || (releaseRefuses && mode === "release")) {
        build.ok = false;
        build.why = "expected a refusal";
      } else {
        build.bytes = fs.statSync(wasm).size;
        build.output = sha(fs.readFileSync(wasm));
        const runEnv = nativeSim || worldEnv ? { ...(nativeSim ? { SCRIPTC_WASMGC_NATIVE_SIM: "1" } : {}), ...worldEnv } : undefined;
        const runThunk = () => run([runner, wasm], runEnv, path.dirname(file));
        Object.assign(build, hooks.wasm ? hooks.wasm({ name, wasm, env: runEnv, cwd: path.dirname(file), mode }, runThunk) : runThunk());
        // Same stdout, the same exact outcome, and (when both fail) the same error.
        build.ok = build.stdout === oracle.stdout && build.outcome === oracle.outcome && (oracle.outcome === "exit:0" || (nativeFence ? build.error.includes(nativeFence) : build.error === oracle.error));
        // A strict release module names no folder of the machine that built it.
        if (build.ok && strictRelease && mode === "release") {
          const named = namedMachineFolder(wasm);
          if (named !== null) { build.ok = false; build.why = `the release module names a folder of the machine that built it (${named})`; }
        }
        if (build.ok && mode === "dev" && hitSpecs.length) {
          const hitsThunk = () => fastPathHits(wasm, hitSpecs, path.dirname(file), worldEnv);
          Object.assign(build, await (hooks.hits ? hooks.hits({ name, wasm, specs: hitSpecs, cwd: path.dirname(file), env: worldEnv }, hitsThunk) : hitsThunk()));
        }
      }
      item.builds.push(build);
      if (!build.ok) item.ok = false;
    }
    // A module the backend emitted but its own validator rejected is a compiler bug in every lane, whatever the fixture declares (a
    // known defect, a declared refusal): it is never an accepted outcome.
    if (item.builds.some((b) => b.crashed && (b.diagnostics ?? []).some((d) => /produced an invalid module/.test(d)))) {
      item.ok = false;
      item.builds.unshift({ mode: "all", ok: false, why: "invalid module: never an accepted outcome" });
      item.timing = { compileMs: Math.round(acc.compileMs - acc0.compileMs), runMs: Math.round(acc.runMs - acc0.runMs) };
      return item;
    }
    if (knownDefect) {
      item.knownDefect = knownDefect;
      const signature = parseKnownDefectExpect(src, lane);
      if (signature) {
        // Every build must fail with the signed failure; anything else is a verdict.
        item.knownDefectSignature = signature;
        const verdict = judgeKnownDefect(item.builds, signature, { strictRelease });
        item.ok = verdict.ok;
        if (!verdict.ok) item.builds.unshift({ mode: "all", ok: false, why: verdict.why });
      } else {
        // Unsigned (legacy): any failure satisfies it; a pass means the defect is gone (or no longer reached).
        item.knownDefectUnsigned = true;
        item.ok = !item.ok;
        if (!item.ok) item.builds.push({ mode: "all", ok: false, why: `known defect no longer reproduces in the ${lane} lane: remove its @known-defect directive` });
      }
    }
    item.timing = { compileMs: Math.round(acc.compileMs - acc0.compileMs), runMs: Math.round(acc.runMs - acc0.runMs) };
    return item;
  }

  /** Entry counts of the functions named by `specs` in one instrumented run. */
  async function fastPathHits(wasm, specs, cwd, worldEnv) {
    const probe = wasm.replace(/\.wasm$/, ".probe.wasm"), counts = probe + ".counts.json";
    const { bytes, names } = await instrument(fs.readFileSync(wasm), new RegExp(specs.map((r) => `(?:${r})`).join("|")));
    fs.writeFileSync(probe, bytes);
    fs.rmSync(counts, { force: true });
    const t = performance.now();
    const r = spawnSync(process.execPath, [...wasmNodeArgs, "--import", preludeImport, "--import", fnprobeImport, runner, probe], { cwd, encoding: "utf8", timeout: 20000,
      env: { ...process.env, ...worldEnv, FNPROBE_OUT: counts, FNPROBE_MAP: "" } });
    acc.runMs += performance.now() - t;
    let byName = {};
    try { byName = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(counts, "utf8"))).map(([k, v]) => [names[+k.slice(1)] ?? k, v])); } catch { /* no counts: every spec misses */ }
    const hits = Object.fromEntries(specs.map((re) => [re, Object.entries(byName).filter(([n]) => new RegExp(re).test(n)).reduce((a, [, c]) => a + c, 0)]));
    const missing = specs.filter((re) => !hits[re]);
    return { hits, ...(missing.length ? { ok: false, why: `fast path not taken: ${missing.join(" ; ")}${r.status ? ` (probe run exit ${r.status})` : ""}` } : {}) };
  }

  return { check, fastPathHits, run, acc, domOnlyEntry, usesHostHandles };
}

/** One console line for a result. */
export const line = (item) => {
  const b = item.builds.find((x) => !x.ok), o = item.oracle;
  if (item.skipped) return `skip ${item.name}  (${/^(native-any-only|native-sim|plain-native-only|needs-jsdom)/.test(item.skipped) ? "" : "native-only: "}${item.skipped})`;
  if (item.knownDefect && item.ok) return `xfail ${item.name}  (known defect: ${item.knownDefect})`;
  return `${item.ok ? "ok  " : "FAIL"} ${item.name}${b ? `  [${b.mode}] ${b.why ?? b.diagnostics?.[0] ?? `got ${JSON.stringify(b.stdout)} ${b.outcome}${b.error ? ` (${b.error})` : ""} want ${JSON.stringify(o?.stdout)} ${o?.outcome}${o?.error ? ` (${o.error})` : ""}`}` : ""}`;
};
