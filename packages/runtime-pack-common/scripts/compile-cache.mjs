// Content-addressed cache of the runtime pack's compiler outputs (build.mjs).
//
// An entry is keyed by everything that decides the object it holds:
//
// - the compiler's identity: its version text and the bytes of its driver
//   executable and of the LLVM libraries beside it;
// - the exact frontend job the driver runs for the compile, as `-###` prints
//   it: target, SDK version, sysroot, resource directory and every flag after
//   configuration files and the environment (SDKROOT, for one, changes the SDK
//   version a Mach-O object records without changing a preprocessed byte);
// - the preprocessed translation unit, which holds the text of every header;
// - for a unit the LLVM helper emits, the helper's bytes, its arguments, and
//   the bytes of the profile it reads.
//
// Two paths are not inputs. The build's private staging directory holds only
// outputs (a compile that reads from it is not cached), and the checkout the
// build maps to "." with -ffile-prefix-map embeds as "." in every object, so
// two checkouts whose sources preprocess to the same text share entries. Only
// the preprocessor's line markers are rewritten for that; the token text is
// keyed as it is.
//
// Direct mode skips the driver and the preprocessor for a compile seen before.
// A compile's manifest (keyed by the driver's job for its flags, probed once
// per build, and the compile's arguments) names the files the preprocessor
// read, with their digests, and the listings of every directory where one of
// the include spellings could have found another file (a new header that
// shadows one in a later search directory, or one `__has_include` would now
// see). When every file reads the same and every listing is the same, the
// preprocessed unit is the same, and so is the entry. Units that read the time
// (`__DATE__`, `__TIME__`, `__TIMESTAMP__`) or use `-imacros` are not direct.
// SCRIPTC_RUNTIME_PACK_DIRECT=0 turns it off.
//
// The cache stores the compiler's own output, before the build's in-place
// edits (the unwind tail), so those always run on what the compiler wrote.
// Entries carry a trailing SHA-256 of their contents and are published by
// rename, so a reader never sees a torn write, and a damaged entry is a miss
// that is removed and rebuilt. A compile whose source changes while it runs
// stores nothing. The directory has a least-recently-used size cap.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { createReadStream } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  unlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, extname, join, posix, relative, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Bumped whenever the key's contents or the entry layout change. */
const FORMAT = "scriptw-runtime-pack-cache-v1";
/** Direct mode's manifests and file sets (their own keys, beside the entries they name). */
const DIRECT_FORMAT = "scriptw-runtime-pack-direct-v1";
/** Manifests keep this many recent outcomes of one compile (a checkout that moves between two branches). */
const DIRECT_CANDIDATES = 4;
const DIGEST_BYTES = 32;
/** Preprocessed units reach tens of megabytes (sqlite, quickjs). */
const MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;
const DEFAULT_CAP_MB = 2048;
/** A temporary file this old belongs to a writer that died. */
const STALE_TEMPORARY_MS = 60 * 60 * 1000;

/** Where the cache lives, or null when it is off: `SCRIPTC_RUNTIME_PACK_CACHE_DIR` (empty: off),
 * `SCRIPTC_NO_CACHE=1` (off), else beside the compiler's build cache in the user's cache directory. */
export function resolveRuntimePackCacheRoot(
  env = process.env,
  platform = process.platform,
  home = homedir(),
) {
  if (env.SCRIPTC_NO_CACHE === "1") return null;
  const configured = env.SCRIPTC_RUNTIME_PACK_CACHE_DIR;
  if (configured !== undefined) return configured === "" ? null : resolve(configured);
  if (env.XDG_CACHE_HOME) return resolve(env.XDG_CACHE_HOME, "scriptc", "runtime-pack");
  if (platform === "win32" && env.LOCALAPPDATA)
    return resolve(env.LOCALAPPDATA, "scriptc", "cache", "runtime-pack");
  return platform === "darwin"
    ? resolve(home, "Library", "Caches", "scriptc", "runtime-pack")
    : resolve(home, ".cache", "scriptc", "runtime-pack");
}

/** The cache's size cap: `SCRIPTC_RUNTIME_PACK_CACHE_MAX_MB`, 2048 MB by default. */
export function runtimePackCacheCapBytes(env = process.env) {
  const text = env.SCRIPTC_RUNTIME_PACK_CACHE_MAX_MB;
  const megabytes = text === undefined || text === "" ? DEFAULT_CAP_MB : Number(text);
  if (!Number.isFinite(megabytes) || megabytes <= 0)
    throw new Error(`SCRIPTC_RUNTIME_PACK_CACHE_MAX_MB must be a positive number: ${text}`);
  return Math.floor(megabytes * 1024 * 1024);
}

async function fileDigest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** `args` without its macro definitions and removals (`-DNAME`, `-D NAME`, `-UNAME`, `-U NAME`). */
function withoutDefines(args) {
  const out = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "-D" || arg === "-U") {
      index++;
      continue;
    }
    if (/^-[DU]./.test(arg)) continue;
    out.push(arg);
  }
  return out;
}

/** clang's `-###` quoting: each argument in double quotes, with `"`, `\` and `$` escaped. */
function quoted(text) {
  return `"${text.replace(/(["\\$])/g, "\\$1")}"`;
}

/** The first argument of a `-###` job line: the executable it runs. */
function jobExecutable(line) {
  const match = /^\s*"((?:[^"\\]|\\.)*)"/.exec(line);
  return match === null ? null : match[1].replace(/\\(.)/g, "$1");
}

/** `-ffile-prefix-map=<from>=<to>` arguments, as clang splits them (at the first `=`). */
function filePrefixMaps(args) {
  const maps = [];
  for (const arg of args) {
    if (!arg.startsWith("-ffile-prefix-map=")) continue;
    const value = arg.slice("-ffile-prefix-map=".length);
    const split = value.indexOf("=");
    if (split > 0) maps.push({ from: value.slice(0, split), to: value.slice(split + 1) });
  }
  return maps;
}

function within(path, root) {
  return path === root || path.startsWith(`${root}/`) || path.startsWith(`${root}\\`);
}

/** Replace every whole-path occurrence of `from`: one that ends in a separator, or is followed by
 * one, a quote, an `=` or the end. */
function replacePathPrefix(text, from, to) {
  const endsInSeparator = from.endsWith("/") || from.endsWith("\\");
  let out = "";
  let at = 0;
  for (;;) {
    const found = text.indexOf(from, at);
    if (found === -1) return out + text.slice(at);
    const next = text[found + from.length];
    const whole =
      endsInSeparator ||
      next === undefined || next === "/" || next === "\\" || next === '"' || next === "=" || next === " ";
    out += text.slice(at, found) + (whole ? to : from);
    at = found + from.length;
  }
}

/**
 * A runtime-pack compile cache.
 *
 * `compiler`/`compilerArgs`: the compiler command build.mjs runs.
 * `stagingRoot`: the build's private output directory.
 * `checkoutRoot`: the repository root the build maps to "." (-ffile-prefix-map=<root>=.).
 */
export async function createCompileCache({
  root,
  capBytes,
  compiler,
  compilerArgs = [],
  stagingRoot,
  checkoutRoot,
  cwd,
  log = (line) => process.stdout.write(`${line}\n`),
}) {
  if (root === null) return null;
  try {
    await mkdir(root, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") await chmod(root, 0o700);
  } catch (error) {
    log(`runtime-pack cache: off (${root}: ${error?.message ?? error})`);
    return null;
  }
  const stats = {
    hits: 0, misses: 0, uncached: 0, stored: 0, storedBytes: 0, damaged: 0, changed: 0,
    // Of the hits, those direct mode found (no driver job, no preprocessing), and the manifests this build wrote.
    directHits: 0, directRecorded: 0,
  };
  const directOn = process.env.SCRIPTC_RUNTIME_PACK_DIRECT !== "0";
  const identities = new Map();
  const fileDigests = new Map();
  const listings = new Map();
  const probes = new Map();
  const validSets = new Map();
  let probeDirectory = null;

  const digestOnce = (path) => {
    let pending = fileDigests.get(path);
    if (pending === undefined) {
      pending = fileDigest(path);
      fileDigests.set(path, pending);
    }
    return pending;
  };

  /** The driver executable's bytes and those of the LLVM libraries it loads from ../lib. */
  const compilerIdentity = (executable, versionText) => {
    let pending = identities.get(executable);
    if (pending === undefined) {
      pending = (async () => {
        const real = await realpath(executable);
        const libraries = [];
        const lib = join(dirname(real), "..", "lib");
        for (const name of (await readdir(lib).catch(() => [])).sort()) {
          if (!/^lib(LLVM|clang-cpp)\b.*\.(dylib|so(\.[0-9]+)*|dll)$/.test(name)) continue;
          const path = await realpath(join(lib, name)).catch(() => null);
          if (path !== null && !libraries.includes(path)) libraries.push(path);
        }
        const parts = [versionText, real, await digestOnce(real)];
        for (const path of libraries) parts.push(path, await digestOnce(path));
        return parts.join("\0");
      })();
      identities.set(executable, pending);
    }
    return pending;
  };

  const maps = (args) => {
    const all = filePrefixMaps(args);
    // The checkout is a path no object holds only when the compile maps it to ".".
    const checkout =
      checkoutRoot !== undefined && all.some((map) => map.from === checkoutRoot && map.to === ".")
        ? checkoutRoot
        : null;
    return { checkout };
  };

  /** Normalize the paths that are not inputs, longest first: the staging root contains no input,
   * and the checkout appears in no object. */
  const normalizePaths = (text, checkout) => {
    let out = text;
    if (stagingRoot !== undefined) out = replacePathPrefix(out, stagingRoot, "<staging>");
    if (checkout !== null) out = replacePathPrefix(out, checkout, "<checkout>");
    return out;
  };

  /** The driver's job line for a compile, with its output path and non-input paths normalized,
   * plus the compiler identity; null when the compile is not one frontend job. */
  const jobKey = async (args, output) => {
    let stderr;
    try {
      ({ stderr } = await run(compiler, [...compilerArgs, "-###", ...args], {
        cwd,
        maxBuffer: 64 * 1024 * 1024,
      }));
    } catch {
      return null;
    }
    const lines = stderr.split(/\r?\n/);
    const jobs = lines.filter((line) => /^\s+"/.test(line));
    if (jobs.length !== 1 || !jobs[0].includes('"-cc1"')) return null;
    const executable = jobExecutable(jobs[0]);
    if (executable === null) return null;
    const outputArg = quoted(output);
    if (!jobs[0].includes(outputArg)) return null;
    const { checkout } = maps(args);
    const job = normalizePaths(jobs[0].split(outputArg).join('"<output>"'), checkout);
    // A file the frontend reads that preprocessing does not show: refuse it.
    if (/"-f(profile|sanitize-(ignore|black)list|xray|.*-sample-use)|"-include-pch"|"-fmodule|"-fembed-bitcode"/.test(job))
      return null;
    const version = lines.filter((line) => !/^\s+"/.test(line) && !line.startsWith("InstalledDir:")).join("\n");
    return { job, identity: await compilerIdentity(executable, version), checkout };
  };

  /** The preprocessed unit's digest, with line markers' non-input paths normalized, and the files its
   * line markers name; null when the unit reads from the staging root or does not preprocess. */
  const unitDigest = async (args, output, checkout) => {
    const preprocess = [];
    for (let index = 0; index < args.length; index++) {
      const arg = args[index];
      if (arg === "-o" && args[index + 1] === output) {
        index++;
        continue;
      }
      if (arg === "-c" || arg === "-emit-llvm") continue;
      preprocess.push(arg);
    }
    let stdout;
    try {
      ({ stdout } = await run(compiler, [...compilerArgs, ...preprocess, "-E"], {
        cwd,
        encoding: "latin1",
        maxBuffer: MAX_OUTPUT_BYTES,
      }));
    } catch {
      return null;
    }
    let readsStaging = false;
    const files = new Set();
    const text = stdout.replace(/^(#(?:line)? [0-9]+ ")((?:[^"\\\n]|\\.)*)"/gm, (_, head, path) => {
      if (stagingRoot !== undefined && within(path, stagingRoot)) readsStaging = true;
      // `<built-in>`, `<command line>` and the like are no files.
      if (!path.startsWith("<")) files.add(resolve(cwd ?? ".", path.replace(/\\(.)/g, "$1")));
      return `${head}${normalizePaths(path, checkout)}"`;
    });
    if (readsStaging) return null;
    return { digest: createHash("sha256").update(text, "latin1").digest("hex"), files };
  };

  const entryPath = (key, suffix = "entry") => join(root, key.slice(0, 2), `${key}.${suffix}`);

  /** An entry: 4-byte little-endian metadata length, metadata JSON, object bytes, then the
   * SHA-256 of all of that. Manifests (`direct`) and file sets (`set`) are entries with no object. */
  const lookup = async (key, suffix = "entry") => {
    const path = entryPath(key, suffix);
    let data;
    try {
      data = await readFile(path);
    } catch {
      return null;
    }
    const body = data.subarray(0, Math.max(0, data.length - DIGEST_BYTES));
    const digest = data.subarray(body.length);
    const valid =
      data.length > DIGEST_BYTES + 4 &&
      createHash("sha256").update(body).digest().equals(digest) &&
      body.readUInt32LE(0) <= body.length - 4;
    if (!valid) {
      stats.damaged++;
      await unlink(path).catch(() => undefined);
      return null;
    }
    const metaLength = body.readUInt32LE(0);
    let meta;
    try {
      meta = JSON.parse(body.subarray(4, 4 + metaLength).toString("utf8"));
    } catch {
      stats.damaged++;
      await unlink(path).catch(() => undefined);
      return null;
    }
    const now = new Date();
    await utimes(path, now, now).catch(() => undefined);
    return { meta, object: body.subarray(4 + metaLength) };
  };

  const store = async (key, object, meta, suffix = "entry") => {
    const path = entryPath(key, suffix);
    const temporary = join(
      dirname(path),
      `.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`,
    );
    try {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const metaBytes = Buffer.from(JSON.stringify(meta), "utf8");
      const length = Buffer.alloc(4);
      length.writeUInt32LE(metaBytes.length, 0);
      const body = Buffer.concat([length, metaBytes, object]);
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(Buffer.concat([body, createHash("sha256").update(body).digest()]));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, path);
      if (suffix === "entry") {
        stats.stored++;
        stats.storedBytes += object.length;
      }
    } catch {
      // The cache only saves work: a full or read-only one builds as before.
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  };

  /** Install cached object bytes at `output` through a private sibling and a rename. */
  const install = async (output, object) => {
    await mkdir(dirname(output), { recursive: true });
    const temporary = join(
      dirname(output),
      `.cache-install-${process.pid}-${Math.random().toString(36).slice(2)}-${basename(output)}`,
    );
    try {
      await writeFile(temporary, object);
      await rename(temporary, output);
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  };

  const keyOf = (parts) => {
    const hash = createHash("sha256");
    for (const part of [FORMAT, ...parts]) {
      const bytes = Buffer.from(part, "utf8");
      const length = Buffer.alloc(8);
      length.writeBigUInt64LE(BigInt(bytes.length), 0);
      hash.update(length).update(bytes);
    }
    return hash.digest("hex");
  };

  /** The key of a compile `<compiler> <args>` that writes `output`, or null when it cannot be
   * cached. `extra` names further inputs (a helper's identity and arguments). */
  const compileKey = async (args, output, extra = []) => {
    const job = await jobKey(args, output);
    if (job === null) return null;
    const unit = await unitDigest(args, output, job.checkout);
    if (unit === null) return null;
    return {
      key: keyOf([job.identity, job.job, unit.digest, ...extra]),
      unit: unit.digest,
      files: unit.files,
      // The files as they were when the preprocessor read them: direct mode records them only if nothing
      // changed until it has their digests (statsOf).
      fileStats: await statsOf(unit.files),
      args,
      output,
      checkout: job.checkout,
    };
  };

  /** Run `produce()` unless the cache holds the result of `key`; returns the entry's metadata.
   * `produce()` returns the metadata to keep; it must write `output`. */
  const cached = async (keyed, output, produce, direct = null) => {
    if (keyed === null) {
      stats.uncached++;
      return produce();
    }
    const hit = await lookup(keyed.key);
    let meta;
    if (hit !== null) {
      await install(output, hit.object);
      stats.hits++;
      meta = hit.meta;
    } else {
      stats.misses++;
      meta = await produce();
      if (meta === false) return meta;
    }
    // What direct mode needs to find this entry without the driver or the preprocessor next time.
    const evidence = direct === null ? null : await directEvidence(keyed, direct.probe);
    if (hit !== null && evidence === null) return meta;
    // A source that changed while the compiler ran: the object may be of either text, and the digests
    // direct mode took may be of neither.
    const after = await unitDigest(keyed.args, keyed.output, keyed.checkout);
    if (after?.digest !== keyed.unit) {
      if (hit === null) stats.changed++;
      return meta;
    }
    if (hit === null) await store(keyed.key, await readFile(output), meta ?? {});
    // Recorded only if no file the preprocessor read and no directory listed changed from its first read
    // until after the second preprocessing.
    if (evidence !== null && sameStats(keyed.fileStats, await statsOf(keyed.files)) && (await sameListings(evidence)))
      await recordDirect(direct.key, keyed.key, { files: evidence.files, dirs: evidence.dirs });
    return meta;
  };

  // ── direct mode ──

  /** Every file's identity and time stamps (a write changes one at least), or null for a file gone. */
  async function statsOf(files) {
    const out = new Map();
    for (const path of files) {
      const info = await stat(path, { bigint: true }).catch(() => null);
      out.set(path, info === null ? null : `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`);
    }
    return out;
  }
  function sameStats(before, after) {
    if (before.size !== after.size) return false;
    for (const [path, value] of before) if (value === null || after.get(path) !== value) return false;
    return true;
  }

  /** A directory's entries, each with its kind, as a digest; "missing" when it is no directory. */
  const listingOnce = (path) => {
    let pending = listings.get(path);
    if (pending === undefined) {
      pending = (async () => {
        let entries;
        try {
          entries = await readdir(path, { withFileTypes: true });
        } catch {
          return "missing";
        }
        const names = entries
          .map((entry) => `${entry.name}\0${entry.isDirectory() ? "d" : entry.isSymbolicLink() ? "l" : entry.isFile() ? "f" : "o"}`)
          .sort();
        return createHash("sha256").update(names.join("\n")).digest("hex");
      })();
      listings.set(path, pending);
    }
    return pending;
  };

  /** Tokens whose expansion is the time of the compile: such a unit never preprocesses the same twice. */
  const TIME_MACROS = /\b__(DATE|TIME|TIMESTAMP)__\b/;
  const HAS_INCLUDE = /__has_include(?:_next)?\s*\(\s*[<"]([^>"]+)[>"]/g;

  /** What the driver makes of a compile's flags (its frontend job for an empty source of the same kind) and
   * the include search list they give: shared by every unit compiled with those flags, probed once per build
   * and environment. Null when it cannot be had. */
  const probeFlags = (args, source, output) => {
    // Macro definitions reach the frontend job as written and decide nothing the driver works out from the
    // environment (the SDK, configuration files, the search list): the variants of a unit, which differ only in
    // them, share one probe. They are in the direct key all the same (directKeyOf keys every argument).
    const template = withoutDefines(args).map((arg) => (arg === source ? "\0source" : arg === output ? "\0output" : arg));
    const memo = JSON.stringify([extname(source), template, Object.entries(process.env).sort()]);
    let pending = probes.get(memo);
    if (pending === undefined) {
      pending = (async () => {
        probeDirectory ??= mkdtemp(join(tmpdir(), "scriptw-pack-probe-"));
        const directory = await probeDirectory;
        const probe = join(directory, `probe${extname(source)}`);
        const probeOutput = join(directory, "probe.o");
        await writeFile(probe, "");
        const probeArgs = template.map((arg) => (arg === "\0source" ? probe : arg === "\0output" ? probeOutput : arg));
        const job = await jobKey(probeArgs, probeOutput);
        if (job === null) return null;
        const preprocess = [];
        for (let index = 0; index < probeArgs.length; index++) {
          if (probeArgs[index] === "-o") {
            index++;
            continue;
          }
          if (probeArgs[index] === "-c" || probeArgs[index] === "-emit-llvm") continue;
          preprocess.push(probeArgs[index]);
        }
        let stderr;
        try {
          ({ stderr } = await run(compiler, [...compilerArgs, ...preprocess, "-E", "-v", "-o", "/dev/null"], { cwd }));
        } catch {
          return null;
        }
        const dirs = [];
        const frameworks = [];
        let inList = false;
        for (const line of stderr.split(/\r?\n/)) {
          if (/search starts here:$/.test(line)) inList = true;
          else if (line === "End of search list.") inList = false;
          else if (inList && line.startsWith(" ")) {
            const framework = line.endsWith(" (framework directory)");
            const dir = resolve(cwd ?? ".", (framework ? line.slice(0, -" (framework directory)".length) : line).trim());
            (framework ? frameworks : dirs).push(dir);
          }
        }
        if (dirs.length === 0 && frameworks.length === 0) return null;
        return { fingerprint: keyOf([DIRECT_FORMAT, job.identity, job.job.split(directory).join("<probe>")]), dirs, frameworks };
      })();
      probes.set(memo, pending);
    }
    return pending;
  };

  /** The paths in a manifest: the checkout and staging normalized as in keys. */
  const normal = (path, checkout) => normalizePaths(path, checkout);
  const local = (path) => {
    let out = path;
    if (checkoutRoot !== undefined) out = out.split("<checkout>").join(checkoutRoot);
    return out;
  };

  /** The files a compile read with their digests, and the directories where one of the spellings it looked up
   * could have found another file, with their listings; null when the compile is not one direct mode can stand
   * for (it reads the time, or a file it read is gone). Digests and listings are taken now, fresh. */
  async function directEvidence(keyed, probe) {
    if (keyed.args.includes("-imacros")) return null;
    const files = [];
    const spellings = new Set();
    const frameworkSpellings = new Set();
    for (const path of keyed.files) {
      let bytes;
      try {
        bytes = await readFile(path);
      } catch {
        return null;
      }
      const text = bytes.toString("latin1");
      if (TIME_MACROS.test(text)) return null;
      files.push([path, createHash("sha256").update(bytes).digest("hex")]);
      for (const match of text.matchAll(HAS_INCLUDE)) spellings.add(match[1]);
      // How the file could have been spelled from each search directory it is under.
      for (const dir of probe.dirs) if (path !== dir && within(path, dir)) spellings.add(relative(dir, path).split("\\").join("/"));
      for (const dir of probe.frameworks) {
        if (!within(path, dir)) continue;
        const inside = /^([^/]+)\.framework\/(?:Headers|PrivateHeaders)\/(.+)$/.exec(relative(dir, path).split("\\").join("/"));
        if (inside !== null) {
          spellings.add(`${inside[1]}/${inside[2]}`);
          frameworkSpellings.add(`${inside[1]}/${inside[2]}`);
        }
      }
    }
    // Every directory a lookup of one of the spellings searches: the search list, and (quoted includes) the
    // directory of each file read. A directory that does not exist is covered by its parent's listing.
    const roots = new Set([...probe.dirs, ...[...keyed.files].map((path) => dirname(path))]);
    const dirs = new Set();
    const walk = async (base, spelling) => {
      dirs.add(base);
      let at = base;
      for (const part of posix.dirname(spelling).split("/")) {
        if (part === "." || part === "") break;
        at = join(at, part);
        if ((await listingOnceFresh(at)) === "missing") break;
        dirs.add(at);
      }
    };
    for (const base of roots) for (const spelling of spellings) await walk(base, spelling);
    for (const base of probe.frameworks) {
      dirs.add(base);
      for (const spelling of frameworkSpellings) {
        const [name, ...rest] = spelling.split("/");
        for (const sub of ["Headers", "PrivateHeaders"]) await walk(join(base, `${name}.framework`, sub), rest.join("/"));
        dirs.add(join(base, `${name}.framework`));
      }
    }
    const listed = [];
    for (const dir of [...dirs].sort()) listed.push([dir, await listingOnceFresh(dir)]);
    return {
      files: files.map(([path, digest]) => [normal(path, keyed.checkout), digest]).sort(),
      dirs: listed.map(([dir, listing]) => [normal(dir, keyed.checkout), listing]),
      localDirs: listed,
    };
  }

  /** A listing taken now, for recording: one the build memoized earlier could be of a state the preprocessor
   * never saw. */
  const listingOnceFresh = async (path) => {
    let entries;
    try {
      entries = await readdir(path, { withFileTypes: true });
    } catch {
      return "missing";
    }
    const names = entries
      .map((entry) => `${entry.name}\0${entry.isDirectory() ? "d" : entry.isSymbolicLink() ? "l" : entry.isFile() ? "f" : "o"}`)
      .sort();
    return createHash("sha256").update(names.join("\n")).digest("hex");
  };
  /** Whether every directory of `evidence` still lists as it did when it was recorded. */
  const sameListings = async (evidence) => {
    for (const [dir, listing] of evidence.localDirs) if ((await listingOnceFresh(dir)) !== listing) return false;
    return true;
  };

  /** Writes the manifest of direct key `directKey`: its file set, and the entry `objectKey` first among
   * its candidates. */
  async function recordDirect(directKey, objectKey, evidence) {
    const setBody = JSON.stringify(evidence);
    const setKey = keyOf([DIRECT_FORMAT, "set", setBody]);
    if ((await lookup(setKey, "set")) === null) await store(setKey, Buffer.alloc(0), evidence, "set");
    const previous = (await lookup(directKey, "direct"))?.meta?.candidates ?? [];
    const candidates = [
      { object: objectKey, set: setKey },
      ...previous.filter((c) => !(c.object === objectKey && c.set === setKey)),
    ].slice(0, DIRECT_CANDIDATES);
    await store(directKey, Buffer.alloc(0), { candidates }, "direct");
    stats.directRecorded++;
  }

  /** Whether every file of set `setKey` reads as it did and every directory lists as it did. */
  const setValid = (setKey) => {
    let pending = validSets.get(setKey);
    if (pending === undefined) {
      pending = (async () => {
        const set = (await lookup(setKey, "set"))?.meta;
        if (set === undefined || !Array.isArray(set.files) || !Array.isArray(set.dirs)) return false;
        for (const [dir, listing] of set.dirs) if ((await listingOnce(local(dir))) !== listing) return false;
        for (const [path, digest] of set.files) {
          const now = await digestOnce(local(path)).catch(() => null);
          if (now !== digest) return false;
        }
        return true;
      })();
      validSets.set(setKey, pending);
    }
    return pending;
  };

  /** A compile direct mode can look up: its source (after the last `-c`), and its key. */
  const directKeyOf = async (args, output, extra) => {
    if (!directOn || args.includes("-imacros")) return null;
    const at = args.lastIndexOf("-c");
    const source = at < 0 ? undefined : args[at + 1];
    if (source === undefined || source === output) return null;
    const probe = await probeFlags(args, source, output);
    if (probe === null) return null;
    const { checkout } = maps(args);
    const normalized = args.map((arg) => (arg === output ? "<output>" : normalizePaths(arg, checkout)));
    return { key: keyOf([DIRECT_FORMAT, probe.fingerprint, JSON.stringify(normalized), ...extra]), probe };
  };

  /** The entry direct mode finds for `direct`, installed at `output`: its metadata, or undefined. */
  const directHit = async (direct, output) => {
    if (direct === null) return undefined;
    const manifest = (await lookup(direct.key, "direct"))?.meta;
    for (const candidate of manifest?.candidates ?? []) {
      if (typeof candidate?.object !== "string" || typeof candidate?.set !== "string") continue;
      if (!(await setValid(candidate.set))) continue;
      const hit = await lookup(candidate.object);
      if (hit === null) continue;
      await install(output, hit.object);
      stats.hits++;
      stats.directHits++;
      return hit.meta;
    }
    return undefined;
  };

  return {
    root,
    stats,
    /** `<compiler> <compilerArgs> <args>`, an ordinary compile that writes `output`. */
    async compile(args, output) {
      const direct = await directKeyOf(args, output, []);
      if ((await directHit(direct, output)) !== undefined) return;
      const keyed = await compileKey(args, output);
      await cached(keyed, output, async () => {
        await run(compiler, [...compilerArgs, ...args], { cwd });
        return {};
      }, direct);
    },
    /** A unit the LLVM helper emits from the bitcode compile `args` (which writes `bitcode`):
     * `helperArgs` are the helper's arguments besides its input and output paths, and `files`
     * the files they name. `produce()` writes `object` and returns the helper's report, or false
     * when the helper could not emit the unit. */
    async helperUnit({ args, bitcode, object, helper, helperArgs, files = [] }, produce) {
      const { checkout } = maps(args);
      const extra = [
        "helper",
        await digestOnce(await realpath(helper.path)),
        JSON.stringify(helper.features ?? []),
        JSON.stringify(helperArgs.map((arg) => normalizePaths(arg, checkout))),
        ...(await Promise.all(files.map(async (path) => `file\0${await digestOnce(path)}`))),
      ];
      const direct = await directKeyOf(args, bitcode, extra);
      const found = await directHit(direct, object);
      if (found !== undefined) return found;
      const keyed = await compileKey(args, bitcode, extra);
      return cached(keyed, object, produce, direct);
    },
    /** Trim the directory to its cap, oldest use first, and report what this build did. */
    async finish() {
      const removed = await pruneCompileCache(root, capBytes);
      const { hits, misses, uncached, stored, storedBytes, damaged, changed, directHits, directRecorded } = stats;
      if (probeDirectory !== null) await rm(await probeDirectory, { recursive: true, force: true }).catch(() => undefined);
      log(
        `runtime-pack cache: ${hits} hits (${directHits} direct), ${misses} misses, ${uncached} not cacheable` +
          `${damaged === 0 ? "" : `, ${damaged} damaged entries rebuilt`}` +
          `${changed === 0 ? "" : `, ${changed} sources changed during their compile`}` +
          `; stored ${stored} (${(storedBytes / 1048576).toFixed(1)} MB), ${directRecorded} manifests` +
          `${removed === 0 ? "" : `, evicted ${removed}`} (${root})`,
      );
    },
  };
}

/** Delete the least recently used entries until the cache is under 75% of `capBytes` once it is
 * over it, and temporary files of writers that died. Returns the entries removed. */
export async function pruneCompileCache(root, capBytes) {
  const entries = [];
  const now = Date.now();
  for (const shard of await readdir(root).catch(() => [])) {
    const directory = join(root, shard);
    for (const name of await readdir(directory).catch(() => [])) {
      const path = join(directory, name);
      const info = await stat(path).catch(() => null);
      if (info === null || !info.isFile()) continue;
      if (name.startsWith(".tmp-")) {
        if (now - info.mtimeMs > STALE_TEMPORARY_MS) await unlink(path).catch(() => undefined);
        continue;
      }
      if (/\.(entry|direct|set)$/.test(name)) entries.push({ path, size: info.size, mtimeMs: info.mtimeMs });
    }
  }
  let total = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (total <= capBytes) return 0;
  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  let removed = 0;
  for (const entry of entries) {
    if (total <= capBytes * 0.75) break;
    try {
      await unlink(entry.path);
      total -= entry.size;
      removed++;
    } catch {
      // Another build removed it first.
    }
  }
  return removed;
}
