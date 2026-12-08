// Content-addressed caches for the browser gate's process runs (domain-gate.mjs).
//
// A run is cached under the hash of everything that decides its result, and never under a name or a date:
//
//   oracle   Node running a fixture or a domain entry: the Node version and flags, the environment the run adds, the
//            working directory, the entry's path, and the content of every file in the entry's static import closure
//            (relative imports, followed recursively, with the package.json files that decide each file's module type).
//            A bare package import (other than node:*) adds the lockfile and the installed-package state, and the
//            content of every node_modules directory it can resolve through below the workspace root (a fixture's own
//            packages); a computed import() adds the content of the whole fixture directory, so nothing a static scan
//            cannot see slips by.
//   run      a compiled module's run: the module's bytes, the runner (run-wasm.mjs), the prelude and the compiler's
//            host adapter as the runner loads them (every file of their import closures), the Node version and flags,
//            the environment, the working directory, and the import closure of the fixture the module was built from.
//   hits     an instrumented @hits run: the run key, the specs and fnprobe.mjs's closure.
//
// The compiler is never part of a run key: a compiler change that alters the emitted bytes changes the key, and one
// that does not alter them cannot change the run. Runs that timed out, were killed or could not spawn are not cached.
// `--no-cache` (domain-gate.mjs) reads no result written before the run started; results are still written, and a key
// computed during the run (the same bytes in two lanes) is run once.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
export const cacheRoot = process.env.SCRIPTC_GATE_CACHE ? path.resolve(process.env.SCRIPTC_GATE_CACHE) : path.join(here, ".cache");
const sha = (s) => createHash("sha256").update(s).digest("hex");

const fileHashes = new Map();
/** The content hash of a file, once per process (the gate refuses to run on a tree that changes under it). */
export function fileHash(file) {
  let h = fileHashes.get(file);
  if (h === undefined) {
    try { h = sha(fs.readFileSync(file)); } catch { h = "missing"; }
    fileHashes.set(file, h);
  }
  return h;
}

// Every module specifier a source names: static imports and re-exports, side-effect imports, import(), require().
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bexport\s*\*\s*from\s*)["']([^"'\n]+)["']/g;
const COMPUTED_IMPORT = /\bimport\s*\(\s*[^"'\s)]/;

/** The nearest package.json above `file` (it decides the module type Node gives the file), or null. */
function nearestPackageJson(file) {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    const p = path.join(dir, "package.json");
    if (fs.existsSync(p)) return p;
    if (path.dirname(dir) === dir) return null;
  }
}

function resolveRelative(from, spec) {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, `${base}.js`, `${base}.ts`, `${base}.mjs`, `${base}.cjs`, path.join(base, "index.js"), path.join(base, "index.ts"), path.join(base, "package.json")]) {
    try { if (fs.statSync(c).isFile()) return c; } catch { /* next */ }
  }
  return null;
}

/** The prefix of an open entry naming a node_modules directory a bare import may resolve through (importClosure). */
export const LOCAL_PACKAGES = "local packages in ";
/** Whether `file` is one of the files of `entry`'s import closure, or inside a package directory it may import. */
export function closureOwns(entry, file) {
  const { files, open } = importClosure(entry);
  return files.includes(file) || open.some((o) => o.startsWith(LOCAL_PACKAGES) && file.startsWith(o.slice(LOCAL_PACKAGES.length) + path.sep));
}

const closures = new Map();
/** The static import closure of `entry`: { files: sorted absolute paths, open: reasons the scan could not close it }. */
export function importClosure(entry) {
  const cached = closures.get(entry);
  if (cached) return cached;
  const files = new Set(), open = new Set(), queue = [path.resolve(entry)];
  while (queue.length) {
    const f = queue.pop();
    if (files.has(f)) continue;
    files.add(f);
    const pj = nearestPackageJson(f);
    if (pj) files.add(pj);
    if (!/\.(m|c)?[jt]sx?$/.test(f)) continue;
    let text;
    try { text = fs.readFileSync(f, "utf8"); } catch { open.add(`unreadable ${f}`); continue; }
    if (COMPUTED_IMPORT.test(text)) open.add(`computed import() in ${f}`);
    for (const m of text.matchAll(SPECIFIER)) {
      const spec = m[1];
      if (spec.startsWith("node:")) continue;
      if (spec.startsWith(".") || spec.startsWith("/")) {
        const r = resolveRelative(f, spec);
        if (r) queue.push(r); else open.add(`unresolved ${spec}`);
      } else {
        open.add("package import");
        // The node_modules directories Node would look in below the workspace root (whose installed tree the lockfile
        // and pnpm's record stand for): a fixture's own packages.
        for (let d = path.dirname(f); !fs.existsSync(path.join(d, "pnpm-lock.yaml")) && path.dirname(d) !== d; d = path.dirname(d)) {
          const nm = path.join(d, "node_modules");
          if (fs.existsSync(nm)) open.add(`${LOCAL_PACKAGES}${nm}`);
        }
      }
    }
  }
  const result = { files: [...files].sort(), open: [...open].sort() };
  closures.set(entry, result);
  return result;
}

let worldHashCache;
/** What a bare package import can read: the lockfile and pnpm's record of the installed tree. */
function worldHash() {
  return worldHashCache ??= sha([path.join(repo, "pnpm-lock.yaml"), path.join(repo, "node_modules/.modules.yaml")].map(fileHash).join("\n"));
}
const dirHashes = new Map();
function dirContentHash(dir) {
  let h = dirHashes.get(dir);
  if (h === undefined) {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).sort((a, b) => (a.name < b.name ? -1 : 1))
      .flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [`${path.join(d, e.name)}:${fileHash(path.join(d, e.name))}`]);
    h = sha(walk(dir).join("\n"));
    dirHashes.set(dir, h);
  }
  return h;
}

/** The hash of an entry's import closure (content of every file, by path), widened where the scan stays open: a
 * package import adds the installed packages and the fixture's own node_modules directories; a computed import() adds every file of the importing file's directory
 * (unless `computedImports` is "closed": the caller knows what such an import can load); an unresolved relative import
 * adds the importing directory too. */
export function closureHash(entry, { computedImports = "widen" } = {}) {
  const { files, open } = importClosure(entry);
  const parts = files.map((f) => `${f}:${fileHash(f)}`);
  if (open.includes("package import")) parts.push(`world:${worldHash()}`);
  for (const o of open) {
    const computed = /^computed import\(\) in (.+)$/.exec(o);
    if (computed && computedImports === "widen") parts.push(`dir:${dirContentHash(path.dirname(computed[1]))}`);
    else if (o.startsWith(LOCAL_PACKAGES)) parts.push(`packages:${o}:${dirContentHash(o.slice(LOCAL_PACKAGES.length))}`);
    else if (!computed && o !== "package import") parts.push(`open:${o}:${dirContentHash(path.dirname(path.resolve(entry)))}`);
  }
  return sha(parts.join("\n"));
}

/** What the prelude can load from outside the repository: jsdom, from react-probe/profile-deps beside the checkout
 * (prelude.mjs auditRealDom). Its package.json and lockfile when it resolves there, else "absent". */
let outsideHashCache;
export function outsideHash() {
  if (outsideHashCache !== undefined) return outsideHashCache;
  const deps = path.resolve(repo, "../react-probe/profile-deps");
  let pkg = null;
  try { pkg = createRequire(path.join(deps, "package.json")).resolve("jsdom/package.json"); } catch { /* absent */ }
  return outsideHashCache = pkg ? sha([pkg, path.join(deps, "package.json"), path.join(deps, "package-lock.json"), path.join(deps, "pnpm-lock.yaml")].map((f) => `${f}:${fileHash(f)}`).join("\n")) : "absent";
}

/** The runtime a compiled run loads: the runner, the prelude, the host adapter and everything they import, and what the
 * prelude can load from outside the repository (outsideHash). The host adapter's computed import() loads the page
 * modules a module names (its bytes decide them), so it does not widen. */
export function runtimeHash(extraPreloads = []) {
  const roots = [path.join(here, "run-wasm.mjs"), path.join(here, "prelude.mjs"), path.join(here, "node-flags.mjs"), ...extraPreloads];
  return sha([...roots.map((r) => `${r}:${closureHash(r, { computedImports: "closed" })}`), `outside:${outsideHash()}`].join("\n"));
}

/** What identifies a Node run (the oracle) of `file`: Node and its flags, the fixture's own flags, the prelude's and the
 * domain preload's closures, the environment the run adds, the working directory, the entry and its closure's hash. */
export function oracleKeyParts({ nodeVersion, nodeFlags, nodeArgs = [], prelude, domainPreload = null, env = null, cwd, file, closure }) {
  return ["oracle", nodeVersion, nodeFlags, nodeArgs, prelude, domainPreload, env, cwd, file, closure];
}
/** What identifies a compiled run: the module's bytes (their hash), the runtime (runtimeHash), Node and its flags, the
 * environment, the working directory, and the closure hash of the source the module was built from. */
export function runKeyParts({ wasmHash, runtime, nodeVersion, nodeFlags, env = null, cwd, source }) {
  return ["run", wasmHash, runtime, nodeVersion, nodeFlags, env, cwd, source];
}

/** Forgets the hashes this process has taken (for tests: a gate run never sees a file change). */
export function forgetHashes() { fileHashes.clear(); closures.clear(); dirHashes.clear(); worldHashCache = undefined; outsideHashCache = undefined; }

/** A cache of JSON values by key, one file per key under cacheRoot/<kind>/. `read`: true, false, or { since: epoch ms }
 * (only entries written since then: a run that reads no earlier result still runs each key once, whichever lane or
 * worker asks first). */
export function cache(kind, { read = true } = {}) {
  const dir = path.join(cacheRoot, kind);
  fs.mkdirSync(dir, { recursive: true });
  const stats = { hits: 0, misses: 0, writes: 0 };
  return {
    stats,
    key: (parts) => sha(JSON.stringify(parts)),
    get(key) {
      if (!read) { stats.misses++; return undefined; }
      const file = path.join(dir, `${key}.json`);
      try {
        if (read !== true && fs.statSync(file).mtimeMs < read.since) { stats.misses++; return undefined; }
        const v = JSON.parse(fs.readFileSync(file, "utf8")); stats.hits++; return v;
      } catch { stats.misses++; return undefined; }
    },
    put(key, value) {
      // Written whole, then renamed: a reader never sees half a file, and concurrent writers of one key agree.
      const tmp = path.join(dir, `.${key}.${process.pid}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(value));
      fs.renameSync(tmp, path.join(dir, `${key}.json`));
      stats.writes++;
    },
  };
}

/** Whether a run's result may be cached: it ended by its own exit status (not a timeout, signal or spawn failure). */
export const cacheable = (result) => /^exit:\d+$/.test(result?.outcome ?? "");
