import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  createCompileCache,
  pruneCompileCache,
  resolveRuntimePackCacheRoot,
  runtimePackCacheCapBytes,
} from "../scripts/compile-cache.mjs";

const run = promisify(execFile);
const compiler = process.env["CC"] ?? "clang";
const hasClang = await run(compiler, ["--version"]).then(
  (result) => /clang/i.test(result.stdout),
  () => false,
);
const clangTest = hasClang ? test : test.skip;

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "scriptw-runtime-pack-cache-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A checkout with a unit whose function body lives in a header. */
async function checkout(name: string, body = "return x * 3;"): Promise<string> {
  const repo = join(root, name);
  await mkdir(join(repo, "src"), { recursive: true });
  // The package directory build.mjs compiles from.
  await mkdir(join(repo, "package"), { recursive: true });
  await writeFile(join(repo, "src", "unit.h"), `static inline int scale(int x) { ${body} }\n`);
  await writeFile(
    join(repo, "src", "unit.c"),
    '#include "unit.h"\nint unit_entry(int x) { return scale(x) + 1; }\n' +
      "const char *unit_file(void) { return __FILE__; }\n",
  );
  return repo;
}

function compileArgs(repo: string, staging: string, flags: string[] = ["-O2"]): string[] {
  return [
    `-ffile-prefix-map=${staging}=${repo}/package`,
    `-ffile-prefix-map=${repo}/=.`,
    "-g0",
    ...flags,
    "-I",
    join(repo, "src"),
    "-c",
    join(repo, "src", "unit.c"),
    "-o",
    join(staging, "unit.o"),
  ];
}

async function cacheFor(repo: string, staging: string, cacheRoot = join(root, "cache")) {
  await mkdir(staging, { recursive: true });
  const cache = await createCompileCache({
    root: cacheRoot,
    capBytes: 64 * 1024 * 1024,
    compiler,
    stagingRoot: staging,
    checkoutRoot: `${repo}/`,
    cwd: join(repo, "package"),
    log: () => undefined,
  });
  if (cache === null) throw new Error("the cache did not open");
  return cache;
}

/** What the compiler writes for `args` with no cache involved. */
async function direct(repo: string, args: string[]): Promise<Buffer> {
  const output = args[args.indexOf("-o") + 1]!;
  await mkdir(join(output, ".."), { recursive: true });
  await run(compiler, args, { cwd: join(repo, "package") });
  const bytes = await readFile(output);
  await rm(output);
  return bytes;
}

async function entries(cacheRoot: string): Promise<string[]> {
  const found: string[] = [];
  for (const shard of await readdir(cacheRoot).catch(() => []))
    for (const name of await readdir(join(cacheRoot, shard)).catch(() => []))
      if (name.endsWith(".entry")) found.push(join(cacheRoot, shard, name));
  return found.sort();
}

clangTest("a hit installs the same bytes a cold compile writes", async () => {
  const repo = await checkout("a");
  const staging = join(root, "staging-1");
  const args = compileArgs(repo, staging);
  const cold = await direct(repo, args);

  const first = await cacheFor(repo, staging);
  await first.compile(args, join(staging, "unit.o"));
  expect(first.stats).toMatchObject({ hits: 0, misses: 1, stored: 1 });
  expect(await readFile(join(staging, "unit.o"))).toEqual(cold);

  // A later build stages elsewhere and still hits.
  const laterStaging = join(root, "staging-2");
  const later = await cacheFor(repo, laterStaging);
  const laterArgs = compileArgs(repo, laterStaging);
  await later.compile(laterArgs, join(laterStaging, "unit.o"));
  expect(later.stats).toMatchObject({ hits: 1, misses: 0 });
  expect(await readFile(join(laterStaging, "unit.o"))).toEqual(cold);
});

clangTest("a changed function body, a changed flag or a changed environment misses", async () => {
  const repo = await checkout("a");
  const staging = join(root, "staging");
  const output = join(staging, "unit.o");
  const cache = await cacheFor(repo, staging);
  await cache.compile(compileArgs(repo, staging), output);
  const original = await readFile(output);

  // The body is in a header: only preprocessing sees it.
  await writeFile(join(repo, "src", "unit.h"), "static inline int scale(int x) { return x * 5; }\n");
  await cache.compile(compileArgs(repo, staging), output);
  const edited = await readFile(output);
  expect(edited).not.toEqual(original);
  expect(edited).toEqual(await direct(repo, compileArgs(repo, staging)));

  // A flag that changes code generation and no preprocessed byte.
  const aligned = compileArgs(repo, staging, ["-O2", "-falign-functions=256"]);
  await cache.compile(aligned, output);
  const alignedObject = await readFile(output);
  expect(alignedObject).toEqual(await direct(repo, aligned));

  // An environment variable the driver reads, which no argument and no
  // preprocessed byte shows: a key of flags and preprocessed text alone would
  // hand back the unaligned object of the same arguments here. The frontend
  // job it makes is the aligned compile's, so that is the entry it reuses.
  const previous = process.env["CCC_OVERRIDE_OPTIONS"];
  process.env["CCC_OVERRIDE_OPTIONS"] = "+-falign-functions=256";
  try {
    await cache.compile(compileArgs(repo, staging), output);
    expect(await readFile(output)).toEqual(alignedObject);
  } finally {
    if (previous === undefined) delete process.env["CCC_OVERRIDE_OPTIONS"];
    else process.env["CCC_OVERRIDE_OPTIONS"] = previous;
  }
  expect(alignedObject).not.toEqual(edited);
  expect(cache.stats).toMatchObject({ hits: 1, misses: 3 });
});

clangTest("two checkouts of the same source share an entry and get identical objects", async () => {
  const a = await checkout("a");
  const b = await checkout("b");
  const stagingA = join(root, "staging-a");
  const stagingB = join(root, "staging-b");
  const cacheA = await cacheFor(a, stagingA);
  await cacheA.compile(compileArgs(a, stagingA), join(stagingA, "unit.o"));
  const cacheB = await cacheFor(b, stagingB);
  await cacheB.compile(compileArgs(b, stagingB), join(stagingB, "unit.o"));
  expect(cacheB.stats).toMatchObject({ hits: 1, misses: 0 });
  // The checkout is mapped to "." in every object, so B's own compile writes A's bytes.
  expect(await readFile(join(stagingB, "unit.o"))).toEqual(
    await direct(b, compileArgs(b, stagingB)),
  );

  // A checkout the build does not map to "." keys by its path.
  const unmapped = compileArgs(b, stagingB).filter((arg) => !arg.startsWith(`-ffile-prefix-map=${b}/`));
  await cacheB.compile(unmapped, join(stagingB, "unit.o"));
  expect(cacheB.stats).toMatchObject({ hits: 1, misses: 1 });
});

clangTest("a damaged entry is rebuilt and never installed", async () => {
  const repo = await checkout("a");
  const staging = join(root, "staging");
  const output = join(staging, "unit.o");
  const cacheRoot = join(root, "cache");
  const cold = await direct(repo, compileArgs(repo, staging));
  const first = await cacheFor(repo, staging, cacheRoot);
  await first.compile(compileArgs(repo, staging), output);
  const [entry] = await entries(cacheRoot);
  const bytes = await readFile(entry!);
  // Flip one byte inside the object.
  bytes[bytes.length - 64] = bytes[bytes.length - 64]! ^ 0xff;
  await writeFile(entry!, bytes);
  await rm(output);

  const second = await cacheFor(repo, staging, cacheRoot);
  await second.compile(compileArgs(repo, staging), output);
  expect(second.stats).toMatchObject({ hits: 0, misses: 1, damaged: 1, stored: 1 });
  expect(await readFile(output)).toEqual(cold);
  // The rebuilt entry is whole again.
  const third = await cacheFor(repo, staging, cacheRoot);
  await third.compile(compileArgs(repo, staging), output);
  expect(third.stats).toMatchObject({ hits: 1, damaged: 0 });
  expect(await readFile(output)).toEqual(cold);

  // A truncated entry is a miss too.
  await writeFile(entry!, bytes.subarray(0, 10));
  const fourth = await cacheFor(repo, staging, cacheRoot);
  await fourth.compile(compileArgs(repo, staging), output);
  expect(fourth.stats).toMatchObject({ hits: 0, damaged: 1 });
  expect(await readFile(output)).toEqual(cold);
});

clangTest("a source that changes while it compiles is not stored", async () => {
  const repo = await checkout("a");
  const staging = join(root, "staging");
  const output = join(staging, "unit.o");
  // A compiler that edits the header as the real compile starts, after the cache keyed it.
  const wrapper = join(root, "cc-edits.sh");
  await writeFile(
    wrapper,
    `#!/bin/sh\ncase " $* " in *" -c "*) case " $* " in *" -### "*) ;; *) printf 'static inline int scale(int x) { return x * 7; }\\n' > '${join(repo, "src", "unit.h")}' ;; esac ;; esac\nexec ${compiler} "$@"\n`,
  );
  await chmod(wrapper, 0o755);
  await mkdir(staging, { recursive: true });
  const cache = await createCompileCache({
    root: join(root, "cache"),
    capBytes: 64 * 1024 * 1024,
    compiler: wrapper,
    stagingRoot: staging,
    checkoutRoot: `${repo}/`,
    cwd: repo,
    log: () => undefined,
  });
  await cache!.compile(compileArgs(repo, staging), output);
  expect(cache!.stats).toMatchObject({ misses: 1, changed: 1, stored: 0 });
  expect(await entries(join(root, "cache"))).toEqual([]);
});

clangTest("a unit that reads from the staging directory is not cached", async () => {
  const repo = await checkout("a");
  const staging = join(root, "staging");
  await mkdir(staging, { recursive: true });
  await writeFile(join(staging, "unit.h"), "static inline int scale(int x) { return x; }\n");
  await rm(join(repo, "src", "unit.h"));
  const args = compileArgs(repo, staging);
  args.splice(args.indexOf("-I"), 2, "-I", staging);
  const cache = await cacheFor(repo, staging);
  await cache.compile(args, join(staging, "unit.o"));
  expect(cache.stats).toMatchObject({ uncached: 1, stored: 0 });
});

clangTest("concurrent builds of one unit leave one whole entry", async () => {
  const repo = await checkout("a");
  const cacheRoot = join(root, "cache");
  await mkdir(join(root, "staging-cold"), { recursive: true });
  const cold = await direct(repo, compileArgs(repo, join(root, "staging-cold")));
  const builds = await Promise.all(
    Array.from({ length: 6 }, async (_, index) => {
      const staging = join(root, `staging-${index}`);
      const cache = await cacheFor(repo, staging, cacheRoot);
      await cache.compile(compileArgs(repo, staging), join(staging, "unit.o"));
      return readFile(join(staging, "unit.o"));
    }),
  );
  for (const object of builds) expect(object).toEqual(cold);
  expect(await entries(cacheRoot)).toHaveLength(1);
  const after = await cacheFor(repo, join(root, "staging-after"), cacheRoot);
  await after.compile(
    compileArgs(repo, join(root, "staging-after")),
    join(root, "staging-after", "unit.o"),
  );
  expect(after.stats).toMatchObject({ hits: 1, damaged: 0 });
});

test("the cap evicts the least recently used entries and stale temporaries", async () => {
  const cacheRoot = join(root, "cache");
  await mkdir(join(cacheRoot, "aa"), { recursive: true });
  const old = Date.now() / 1000 - 3 * 3600;
  for (let index = 0; index < 4; index++) {
    const path = join(cacheRoot, "aa", `aa${index}.entry`);
    await writeFile(path, Buffer.alloc(1024));
    await utimes(path, old + index, old + index);
  }
  const temporary = join(cacheRoot, "aa", ".tmp-1-x");
  await writeFile(temporary, "partial");
  await utimes(temporary, old, old);
  const fresh = join(cacheRoot, "aa", ".tmp-2-y");
  await writeFile(fresh, "in flight");
  // 4 KiB of entries under a 3 KiB cap: trimmed to 2.25 KiB, oldest first.
  expect(await pruneCompileCache(cacheRoot, 3 * 1024)).toBe(2);
  expect((await readdir(join(cacheRoot, "aa"))).sort()).toEqual([".tmp-2-y", "aa2.entry", "aa3.entry"]);
  expect(await stat(fresh).then(() => true)).toBe(true);
});

test("the cache's location and cap follow the environment", () => {
  expect(resolveRuntimePackCacheRoot({ SCRIPTC_NO_CACHE: "1" }, "darwin", "/h")).toBeNull();
  expect(resolveRuntimePackCacheRoot({ SCRIPTC_RUNTIME_PACK_CACHE_DIR: "" }, "darwin", "/h")).toBeNull();
  expect(resolveRuntimePackCacheRoot({ SCRIPTC_RUNTIME_PACK_CACHE_DIR: "/c" }, "darwin", "/h")).toBe("/c");
  expect(resolveRuntimePackCacheRoot({}, "darwin", "/h")).toBe("/h/Library/Caches/scriptc/runtime-pack");
  expect(resolveRuntimePackCacheRoot({}, "linux", "/h")).toBe("/h/.cache/scriptc/runtime-pack");
  expect(resolveRuntimePackCacheRoot({ XDG_CACHE_HOME: "/x" }, "linux", "/h")).toBe("/x/scriptc/runtime-pack");
  expect(runtimePackCacheCapBytes({})).toBe(2048 * 1024 * 1024);
  expect(runtimePackCacheCapBytes({ SCRIPTC_RUNTIME_PACK_CACHE_MAX_MB: "10" })).toBe(10 * 1024 * 1024);
  expect(() => runtimePackCacheCapBytes({ SCRIPTC_RUNTIME_PACK_CACHE_MAX_MB: "0" })).toThrow();
});

// ── direct mode ──

/** A compiler that logs each invocation's arguments, one line each, before it runs clang. */
async function loggingCompiler(): Promise<{ path: string; log: string; calls: () => Promise<string[]> }> {
  const log = join(root, "calls.log");
  const path = join(root, "cc-log.sh");
  await writeFile(path, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec ${compiler} "$@"\n`);
  await chmod(path, 0o755);
  return { path, log, calls: async () => (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean) };
}

/** A checkout whose unit includes <shadow.h> from the second of two search directories, a header in its
 * own directory, and one header only when __has_include finds it. */
async function searchCheckout(name: string): Promise<string> {
  const repo = join(root, name);
  for (const dir of ["src", "first", "second", "package"]) await mkdir(join(repo, dir), { recursive: true });
  await writeFile(join(repo, "second", "shadow.h"), "#define SHADOW 2\n");
  await writeFile(join(repo, "second", "near.h"), "#define NEAR 20\n");
  await writeFile(
    join(repo, "src", "unit.c"),
    '#include <shadow.h>\n#include "near.h"\n#if __has_include(<extra.h>)\n#include <extra.h>\n#else\n#define EXTRA 0\n#endif\n' +
      "int unit_entry(void) { return SHADOW + NEAR + EXTRA; }\n",
  );
  return repo;
}

function searchArgs(repo: string, staging: string): string[] {
  return [
    `-ffile-prefix-map=${staging}=${repo}/package`,
    `-ffile-prefix-map=${repo}/=.`,
    "-g0",
    "-O2",
    "-I",
    join(repo, "first"),
    "-I",
    join(repo, "second"),
    "-c",
    join(repo, "src", "unit.c"),
    "-o",
    join(staging, "unit.o"),
  ];
}

async function directCache(repo: string, staging: string, cc: string, cacheRoot = join(root, "cache")) {
  await mkdir(staging, { recursive: true });
  const cache = await createCompileCache({
    root: cacheRoot,
    capBytes: 64 * 1024 * 1024,
    compiler: cc,
    stagingRoot: staging,
    checkoutRoot: `${repo}/`,
    cwd: join(repo, "package"),
    log: () => undefined,
  });
  if (cache === null) throw new Error("the cache did not open");
  return cache;
}

/** One build of the unit: the stats, the object, and the unit's own compiler runs (the probes of its flags
 * aside). */
async function directBuild(repo: string, cc: { path: string; calls: () => Promise<string[]> }, n: number) {
  const staging = join(root, `staging-${n}`);
  const before = (await cc.calls()).length;
  const cache = await directCache(repo, staging, cc.path);
  await cache.compile(searchArgs(repo, staging), join(staging, "unit.o"));
  await cache.finish();
  const unitCalls = (await cc.calls()).slice(before).filter((line) => line.includes(join(repo, "src", "unit.c")));
  return { stats: cache.stats, object: await readFile(join(staging, "unit.o")), unitCalls };
}

clangTest("a direct hit runs neither the driver's job nor the preprocessor for the unit", async () => {
  const repo = await searchCheckout("a");
  const cc = await loggingCompiler();
  const first = await directBuild(repo, cc, 1);
  expect(first.stats).toMatchObject({ misses: 1, stored: 1, directRecorded: 1 });
  const second = await directBuild(repo, cc, 2);
  expect(second.stats).toMatchObject({ hits: 1, directHits: 1, misses: 0 });
  expect(second.unitCalls).toEqual([]);
  expect(second.object).toEqual(first.object);
  expect(second.object).toEqual(await direct(repo, searchArgs(repo, join(root, "staging-2"))));
});

clangTest("a header that shadows one in a later search directory, or beside the includer, misses", async () => {
  const repo = await searchCheckout("a");
  const cc = await loggingCompiler();
  await directBuild(repo, cc, 1);
  // <shadow.h> now resolves in the first directory: the digests of the files read are all the same.
  await writeFile(join(repo, "first", "shadow.h"), "#define SHADOW 1\n");
  const shadowed = await directBuild(repo, cc, 2);
  expect(shadowed.stats).toMatchObject({ directHits: 0, misses: 1 });
  expect(shadowed.object).toEqual(await direct(repo, searchArgs(repo, join(root, "staging-2"))));
  // A quoted include looks beside the file that includes it first.
  await directBuild(repo, cc, 3);
  await writeFile(join(repo, "src", "near.h"), "#define NEAR 30\n");
  const beside = await directBuild(repo, cc, 4);
  expect(beside.stats).toMatchObject({ directHits: 0, misses: 1 });
  expect(beside.object).toEqual(await direct(repo, searchArgs(repo, join(root, "staging-4"))));
});

clangTest("a header __has_include now finds misses", async () => {
  const repo = await searchCheckout("a");
  const cc = await loggingCompiler();
  const before = await directBuild(repo, cc, 1);
  await writeFile(join(repo, "second", "extra.h"), "#define EXTRA 300\n");
  const after = await directBuild(repo, cc, 2);
  expect(after.stats).toMatchObject({ directHits: 0, misses: 1 });
  expect(after.object).not.toEqual(before.object);
  expect(after.object).toEqual(await direct(repo, searchArgs(repo, join(root, "staging-2"))));
});

clangTest("an edited header misses, and the edit's own manifest hits next", async () => {
  const repo = await searchCheckout("a");
  const cc = await loggingCompiler();
  const original = await directBuild(repo, cc, 1);
  await writeFile(join(repo, "second", "shadow.h"), "#define SHADOW 5\n");
  const edited = await directBuild(repo, cc, 2);
  expect(edited.stats).toMatchObject({ directHits: 0, misses: 1 });
  expect(edited.object).not.toEqual(original.object);
  expect((await directBuild(repo, cc, 3)).stats).toMatchObject({ directHits: 1 });
  // Back to the first text: its manifest still lists the first entry.
  await writeFile(join(repo, "second", "shadow.h"), "#define SHADOW 2\n");
  const back = await directBuild(repo, cc, 4);
  expect(back.stats).toMatchObject({ directHits: 1 });
  expect(back.object).toEqual(original.object);
});

clangTest("a unit that reads the time is never direct, and the driver's environment keys the rest", async () => {
  const repo = await searchCheckout("a");
  const cc = await loggingCompiler();
  await writeFile(join(repo, "second", "near.h"), "#define NEAR 20\nstatic const char *built = __DATE__;\n");
  await directBuild(repo, cc, 1);
  const timed = await directBuild(repo, cc, 2);
  expect(timed.stats).toMatchObject({ directHits: 0, directRecorded: 0 });
  expect(timed.unitCalls.length).toBeGreaterThan(0);

  await writeFile(join(repo, "second", "near.h"), "#define NEAR 20\n");
  const plain = await directBuild(repo, cc, 3);
  // An option the driver reads from the environment: no argument and no file shows it.
  const previous = process.env["CCC_OVERRIDE_OPTIONS"];
  process.env["CCC_OVERRIDE_OPTIONS"] = "+-falign-functions=256";
  try {
    const aligned = await directBuild(repo, cc, 4);
    expect(aligned.stats).toMatchObject({ directHits: 0 });
    expect(aligned.object).not.toEqual(plain.object);
    expect(aligned.object).toEqual(await direct(repo, searchArgs(repo, join(root, "staging-4"))));
  } finally {
    if (previous === undefined) delete process.env["CCC_OVERRIDE_OPTIONS"];
    else process.env["CCC_OVERRIDE_OPTIONS"] = previous;
  }
});

clangTest("SCRIPTC_RUNTIME_PACK_DIRECT=0 preprocesses every unit", async () => {
  const repo = await searchCheckout("a");
  const cc = await loggingCompiler();
  await directBuild(repo, cc, 1);
  process.env["SCRIPTC_RUNTIME_PACK_DIRECT"] = "0";
  try {
    const off = await directBuild(repo, cc, 2);
    expect(off.stats).toMatchObject({ hits: 1, directHits: 0 });
    expect(off.unitCalls.length).toBeGreaterThan(0);
  } finally {
    delete process.env["SCRIPTC_RUNTIME_PACK_DIRECT"];
  }
});

clangTest("variants of a unit that differ only in macro definitions share one driver probe, and each gets its own object", async () => {
  const repo = join(root, "variants");
  for (const dir of ["src", "package"]) await mkdir(join(repo, dir), { recursive: true });
  await writeFile(join(repo, "src", "v.c"), "#ifndef BONUS\n#define BONUS 0\n#endif\nint v(void) { return 40 + BONUS; }\n");
  const cc = await loggingCompiler();
  const argsFor = (staging: string, defines: string[]) => [
    `-ffile-prefix-map=${staging}=${repo}/package`, `-ffile-prefix-map=${repo}/=.`, "-g0", "-O2", ...defines,
    "-c", join(repo, "src", "v.c"), "-o", join(staging, "v.o"),
  ];
  const build = async (n: number) => {
    const staging = join(root, `variants-${n}`);
    const cache = await directCache(repo, staging, cc.path);
    const objects: Buffer[] = [];
    for (const defines of [[], ["-DBONUS=2"], ["-D", "BONUS=3"]]) {
      await cache.compile(argsFor(staging, defines), join(staging, "v.o"));
      objects.push(await readFile(join(staging, "v.o")));
    }
    return { stats: cache.stats, objects };
  };
  const before = (await cc.calls()).length;
  const first = await build(1);
  const probes = (await cc.calls()).slice(before).filter((line) => / -E -v /.test(` ${line} `));
  expect(probes).toHaveLength(1);
  expect(new Set(first.objects.map((o) => o.toString("hex"))).size).toBe(3);
  const second = await build(2);
  expect(second.stats).toMatchObject({ directHits: 3, misses: 0 });
  expect(second.objects).toEqual(first.objects);
});
