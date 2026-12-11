// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import { ts7Executable } from "../frontend/ts7/executable.js";
import { nativeCodegenTarget, nativeHelperForTarget } from "../backend/targets.js";
import { resolveCompanionPackageJson } from "../backend/scriptw-packages.js";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface CompilerImplementationDependency {
  path: string;
  kind: "file" | "directory";
  dev: number;
  ino: number;
  size: number;
  mtimeMs: number;
  ctimeMs: number;
}

export interface CompilerImplementationIdentity {
  digest: string;
  dependencies: CompilerImplementationDependency[];
}

/** The installed compiler package whose bytes define frontend identity. The
 * startup route also uses this location to keep metadata proofs from two
 * source checkouts sharing a cache root from standing in for one another. */
export function compilerImplementationRoot(): string {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  return resolve(moduleDir, "..", "..");
}

/** The build of the compiler running now: the folder its modules load from (dist, or another build of the package beside
 * it, as a second dist a helper compares with the first). The package root holds both, so its bytes alone cannot say
 * which one ran. */
export function compilerRunningRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..");
}

function dependency(
  path: string,
  info: Awaited<ReturnType<typeof lstat>>,
): CompilerImplementationDependency | null {
  const kind = info.isFile() ? "file" : info.isDirectory() ? "directory" : null;
  return kind === null
    ? null
    : {
        path,
        kind,
        dev: Number(info.dev),
        ino: Number(info.ino),
        size: Number(info.size),
        mtimeMs: Number(info.mtimeMs),
        ctimeMs: Number(info.ctimeMs),
      };
}

/** The digest of each checker executable this process has hashed, by its real path, with the file's identity when it
 * was hashed: a file that changes in place is hashed again. */
const checkerDigests = new Map<string, { info: CompilerImplementationDependency; digest: Promise<string> }>();

async function fileDigest(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** The type checker a build runs (frontend/ts7/executable.ts, tsgo or a project's tsc-ts): its real path, the digest of
 * its bytes and the file's identity, which the startup route's proof checks. Null when it cannot be read: the build then
 * fails when it starts the checker. */
export async function checkerIdentity(): Promise<{ path: string; digest: string; dependency: CompilerImplementationDependency } | null> {
  try {
    const path = await realpath(ts7Executable());
    const info = dependency(path, await stat(path));
    if (info === null) return null;
    let known = checkerDigests.get(path);
    if (known === undefined || JSON.stringify(known.info) !== JSON.stringify(info)) {
      known = { info, digest: fileDigest(path) };
      checkerDigests.set(path, known);
    }
    return { path, digest: await known.digest, dependency: info };
  } catch {
    return null;
  }
}

/** Content identity plus a cheap replay proof for the compiler package that
 * produced an early frontend artifact. Full compiles hash every byte before
 * publication; the CLI fast path validates the captured inode/time/size
 * metadata and loads the large compiler graph only when anything changed. */
export async function compilerImplementationIdentity(
  captureDependencies = true,
  implementationRoot = compilerImplementationRoot(),
): Promise<CompilerImplementationIdentity> {
  const entries: { path: string; directory?: CompilerImplementationDependency | null }[] = [];
  const dependencies: CompilerImplementationDependency[] = [];
  const walk = async (directory: string): Promise<void> => {
    // Capture directories BEFORE enumeration: a new child arriving during
    // the scan must invalidate this proof, even if readdir did not see it.
    entries.push({
      path: directory,
      directory: captureDependencies ? dependency(directory, await lstat(directory)) : null,
    });
    const children = await readdir(directory, { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of children) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(path);
      } else if (entry.isFile()) {
        entries.push({ path });
      }
    }
  };
  await walk(implementationRoot);
  // Keep the v1 digest byte-identical: dependency metadata augments replay
  // validation without invalidating every existing library/executable entry.
  // Read bounded batches concurrently, then hash in the original sorted DFS
  // order. Serial reads spend hundreds of milliseconds in filesystem round
  // trips on every application edit; reading the entire package at once
  // would retain all its bytes and open an unbounded number of files.
  const hash = createHash("sha256").update("scriptc-frontend-implementation-v1\0");
  const batchSize = 64;
  for (let start = 0; start < entries.length; start += batchSize) {
    const batch = await Promise.all(entries.slice(start, start + batchSize).map(async (entry) => {
      if (entry.directory !== undefined) return { ...entry, info: entry.directory, bytes: null };
      const info = captureDependencies ? dependency(entry.path, await lstat(entry.path)) : null;
      return { ...entry, info, bytes: await readFile(entry.path) };
    }));
    for (const entry of batch) {
      if (entry.info !== null) dependencies.push(entry.info);
      if (entry.bytes !== null) {
        hash.update(relative(implementationRoot, entry.path)).update("\0").update(entry.bytes).update("\0");
      }
    }
  }
  return { digest: hash.digest("hex"), dependencies };
}

/** The digest of each LLVM helper file this process has hashed, by real path, with the file's identity when it was. */
const helperDigests = new Map<string, { info: CompilerImplementationDependency; digest: Promise<string> }>();

/** The LLVM helper the native lane would run (the companion package of nativeCodegenTarget's helper, as the codegen
 * resolves it): each file of its bin/ folder (the code generator, the compile-time evaluator), by real path, with its
 * digest and identity. It reaches the compiler through a node_modules link the package walk does not follow, and it
 * decides the objects a build links. Empty when no helper is installed for this host (no native build can run). */
export async function helperIdentity(
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ path: string; digest: string; dependency: CompilerImplementationDependency }[]> {
  try {
    const target = nativeCodegenTarget(env);
    const helper = target === null ? null : nativeHelperForTarget(target);
    if (helper === null) return [];
    const packageJson = resolveCompanionPackageJson(
      helper.packageName, (specifier) => createRequire(import.meta.url).resolve(specifier), env["SCRIPTW_LLVM_PACK"], join);
    const bin = await realpath(join(dirname(packageJson), "bin"));
    const names = (await readdir(bin, { withFileTypes: true })).filter((e) => e.isFile() || e.isSymbolicLink()).map((e) => e.name).sort();
    const out: { path: string; digest: string; dependency: CompilerImplementationDependency }[] = [];
    for (const name of names) {
      const path = await realpath(join(bin, name));
      const info = dependency(path, await stat(path));
      if (info === null || info.kind !== "file") continue;
      let known = helperDigests.get(path);
      if (known === undefined || JSON.stringify(known.info) !== JSON.stringify(info)) {
        known = { info, digest: fileDigest(path) };
        helperDigests.set(path, known);
      }
      out.push({ path, digest: await known.digest, dependency: info });
    }
    return out;
  } catch {
    return [];
  }
}

/** The compiler a build runs: its package (compilerImplementationIdentity), which of the package's builds is running
 * (compilerRunningRoot), the type checker that answers its frontend's questions (checkerIdentity) and the LLVM helper
 * that generates its native code (helperIdentity). Another of any is another compiler, so artifacts keyed by this
 * digest are not reused across them; the checker and helper files join the proof the startup route replays. */
export async function compilerIdentity(
  captureDependencies = true,
  implementationRoot = compilerImplementationRoot(),
  runningRoot = compilerRunningRoot(),
): Promise<CompilerImplementationIdentity> {
  const [own, checker, helper] = await Promise.all([
    compilerImplementationIdentity(captureDependencies, implementationRoot), checkerIdentity(), helperIdentity(),
  ]);
  const hash = createHash("sha256")
    .update("scriptc-compiler-v2\0")
    .update(own.digest).update("\0")
    .update(`running\0${relative(implementationRoot, runningRoot)}\0`)
    .update(checker === null ? "<no checker>" : `${checker.path}\0${checker.digest}`).update("\0");
  for (const file of helper) hash.update(`helper\0${file.path}\0${file.digest}\0`);
  return {
    digest: hash.digest("hex"),
    dependencies: captureDependencies
      ? [...own.dependencies, ...(checker !== null ? [checker.dependency] : []), ...helper.map((file) => file.dependency)]
      : own.dependencies,
  };
}

function validDependency(value: unknown): value is CompilerImplementationDependency {
  if (value === null || typeof value !== "object") return false;
  const item = value as Partial<CompilerImplementationDependency>;
  return typeof item.path === "string" &&
    (item.kind === "file" || item.kind === "directory") &&
    typeof item.dev === "number" && typeof item.ino === "number" &&
    typeof item.size === "number" && typeof item.mtimeMs === "number" &&
    typeof item.ctimeMs === "number";
}

export async function compilerImplementationDependenciesStillMatch(
  dependencies: readonly CompilerImplementationDependency[],
): Promise<boolean> {
  if (!Array.isArray(dependencies) || !dependencies.every(validDependency)) return false;
  const current = await Promise.all(dependencies.map(async (expected) => {
    const info = await lstat(expected.path).catch(() => null);
    if (info === null) return false;
    const observed = dependency(expected.path, info);
    return observed !== null && JSON.stringify(observed) === JSON.stringify(expected);
  }));
  return current.every(Boolean);
}
