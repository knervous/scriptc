// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* What else an executable depends on, for the early executable cache (executable-cache.ts): every compile option the
 * cache key does not name in a field of its own, and the compiler's own environment switches.
 *
 * The key used to name an allowlist of options (a page program's lane, its modules, its defines). An option outside it
 * (strictFrontend, experimentalTsFences, hostHandles, optimization: "speed", ...) and every SCRIPTC_* switch the
 * lowering reads (SCRIPTC_ARENAS, SCRIPTC_NO_TUPLE_INLINE, ...) left the key as it was, so a second build of the same
 * program to the same output with another setting restored the first one's executable. Now every option is in the key
 * unless the key names it already or it cannot change the output, and so is every SCRIPTC_* and SCRIPTW_* variable but
 * the ones that only place, size or time the build. When nothing beyond the named fields is set, the identity is empty
 * and the key is the one the CLI's startup route computes from its arguments alone.
 *
 * Kept small: the CLI's startup route (packages/cli/src/bootstrap.ts) imports it through startup-cache.ts. */
import { createHash } from "node:crypto";

/** Options the cache key names in fields of its own (EarlyExecutableCacheOptions, the target string, the host and
 * worker-piece identities, the function profile). `optimization` is named only as "dev": its other values are below. */
const KEYED_OPTIONS = new Set([
  "outputKind", "emitIr", "sanitize", "dynamic", "backend", "strip", "windowsSubsystem", "npmStatic", "ffiProfilePath",
  "host", "hostFeatures", "hostLib", "hostLibWasm", "hostLibNet", "wasmJit", "hostLinkArgs",
  "workerPieces", "threadInstances", "profileRecord", "profileRoot", "functionProfile", "smallCode",
  "cpuDispatch", "targetCpu", "nativeOutput", "nativeProgramObject",
]);

/** Options that cannot change the output: where it goes and where the cache is (the output path is named apart), the
 * callbacks a build reports to, and a flag that no longer does anything. */
const NOT_OUTPUT_OPTIONS = new Set([
  "outPath", "outDir", "cacheDir", "cacheMaxMb", "defaultOutputPath", "onDeferred", "onLowered", "objectIrSink",
]);

/** Variables that only place, size or time a build, or trace it to a file. */
const NOT_OUTPUT_VARIABLES = new Set([
  "SCRIPTC_CACHE_DIR", "SCRIPTC_CACHE_MAX_MB", "SCRIPTC_NO_CACHE", "SCRIPTC_STATE_DIR", "SCRIPTC_TIMING",
  "SCRIPTC_CODEGEN_JOBS", "SCRIPTC_LLVM_TRACE_LANES", "SCRIPTC_RUNTIME_PACK_CACHE_DIR",
  "SCRIPTC_RUNTIME_PACK_CACHE_MAX_MB", "SCRIPTC_TEST_WORKERS",
]);

/** A value as plain data with sorted object keys, or undefined when it is not plain data (a function, a Map, a class
 * instance) and so cannot name what it holds. */
function plain(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (Array.isArray(value)) {
    const items = value.map(plain);
    return items.includes(undefined) ? undefined : items;
  }
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item === undefined) continue;
      const data = plain(item);
      if (data === undefined) return undefined;
      out[key] = data;
    }
    return out;
  }
  return undefined;
}

/** The SCRIPTC_* and SCRIPTW_* variables that may change what a build makes, sorted. */
export function executableEnvironmentSwitches(env: NodeJS.ProcessEnv = process.env): [string, string][] {
  return Object.keys(env)
    .filter((name) => /^SCRIPT[CW]_/.test(name) && !NOT_OUTPUT_VARIABLES.has(name) && env[name] !== undefined)
    .sort()
    .map((name) => [name, env[name]!]);
}

/** The suffix the early cache's target takes for what its other fields do not name: "" when nothing is set, else
 * `:lane-<digest>`. Null when an option holds something other than plain data: such a build is not cached. */
export function executableLaneIdentity(
  opts: object,
  sourceRewrite: string | null,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const options: [string, unknown][] = [];
  for (const name of Object.keys(opts).sort()) {
    const value = (opts as Record<string, unknown>)[name];
    if (value === undefined || NOT_OUTPUT_OPTIONS.has(name) || KEYED_OPTIONS.has(name)) continue;
    if (name === "optimization" && (value === "release" || value === "dev")) continue;
    const data = plain(value);
    if (data === undefined) return null;
    options.push([name, data]);
  }
  const switches = executableEnvironmentSwitches(env);
  if (options.length === 0 && !sourceRewrite && switches.length === 0) return "";
  const digest = createHash("sha256")
    .update(JSON.stringify({ options, sourceRewrite: sourceRewrite || null, switches }))
    .digest("hex")
    .slice(0, 16);
  return `:lane-${digest}`;
}
