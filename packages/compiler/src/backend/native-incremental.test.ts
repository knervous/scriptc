// Incremental native builds through the code caches (native-codegen.ts and the
// helper's partition cache): a cached build is the build a cold one makes, and
// an edit or a flag recompiles what it changes and nothing it does not.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../index.js";
import { nativeCodegenTarget } from "./targets.js";

const native = nativeCodegenTarget() !== null && process.env["SCRIPTC_NO_CACHE"] !== "1";
const nativeTest = native ? test : test.skip;

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "scriptc-native-incremental-"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const MODULES = 12;
const FUNCTIONS = 8;

/** A program of MODULES modules of FUNCTIONS functions each, large enough
 * that the helper divides it into partitions. `factor` is the multiplier in
 * one function of module 5. */
async function writeProgram(dir: string, factor = 6): Promise<string> {
  await mkdir(dir, { recursive: true });
  let main = "";
  for (let i = 0; i < MODULES; i++) {
    let text = `export class Box${i} { constructor(public v: number, public s: string) {}\n  twice(): number { return this.v * 2 + this.s.length; } }\n`;
    for (let j = 0; j < FUNCTIONS; j++) {
      const step = i === 5 && j === 3 ? `acc = acc * ${factor} + 7;` : `acc = acc * ${j + 3} + ${i};`;
      text +=
        `export function f${i}_${j}(n: number, tag: string): number {\n  let acc = n;\n  const parts: string[] = [];\n` +
        `  for (let q = 0; q < n % 17; q++) { ${step} parts.push(tag + q); }\n` +
        `  const b = new Box${i}(acc, parts.join(","));\n  const m = new Map<string, number>(); m.set(tag, acc);\n` +
        `  for (const p of parts) m.set(p, p.length);\n  return b.twice() + (m.get(tag) ?? 0) + parts.length + ${i * 1000 + j};\n}\n`;
    }
    await writeFile(join(dir, `m${i}.ts`), text);
    main += `import * as m${i} from "./m${i}.js";\n`;
  }
  main += "let total = 0;\n";
  for (let i = 0; i < MODULES; i++)
    for (let j = 0; j < FUNCTIONS; j++) main += `total += m${i}.f${i}_${j}(${(i + j) % 23}, "t${i}");\n`;
  main += "console.log(total % 1000000007);\n";
  await writeFile(join(dir, "main.ts"), main);
  return join(dir, "main.ts");
}

/** Build `entry` with its build cache in `cache` (the `cacheDir` option); the executable's bytes and output. */
async function build(
  entry: string,
  cache: string,
  out: string,
  options: { smallCode?: boolean } = {},
): Promise<{ bytes: Buffer; output: string }> {
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const outPath = join(root, out, "program");
  const result = await compile(entry, { outPath, outDir: join(root, out), cacheDir: cache, ...options });
  if (!result.ok)
    throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
  return {
    bytes: await readFile(outPath),
    output: execFileSync(outPath, { encoding: "utf8" }),
  };
}

/** The partition cache's summaries (.bc) and objects (.o) with their modification times. */
async function partitionEntries(cache: string): Promise<Map<string, number>> {
  const entries = new Map<string, number>();
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(bc|o)$/.test(entry.name)) entries.set(path, (await stat(path)).mtimeMs);
    }
  };
  await walk(join(cache, "native-partitions-v1"));
  return entries;
}

function added(before: Map<string, number>, after: Map<string, number>, suffix: string): number {
  return [...after.keys()].filter((path) => path.endsWith(suffix) && !before.has(path)).length;
}

nativeTest(
  "cached builds are byte for byte cold builds, and an edit recompiles one partition",
  { timeout: 600_000 },
  async () => {
    const cache = join(root, "cache");
    const entry = await writeProgram(join(root, "app"));
    const cold = await build(entry, cache, "cold");
    const first = await partitionEntries(cache);
    const summaries = [...first.keys()].filter((path) => path.endsWith(".bc")).length;
    // The program is divided, so its partitions are cached one by one.
    expect(summaries).toBeGreaterThan(1);

    // Unchanged: every artifact comes from the cache, and the executable is the cold one.
    const warm = await build(entry, cache, "warm");
    expect(warm.bytes.equals(cold.bytes)).toBe(true);
    expect(added(first, await partitionEntries(cache), ".bc")).toBe(0);

    // A damaged partition summary or object is made again, never linked.
    // Without the module-level entries the helper runs and reads the
    // partition cache.
    await rm(join(cache, "native-codegen-v1"), { recursive: true, force: true });
    const damaged = new Map<string, Buffer>();
    for (const suffix of [".bc", ".o"]) {
      const path = [...(await partitionEntries(cache)).keys()].find((p) => p.endsWith(suffix))!;
      const whole = await readFile(path);
      const bytes = Buffer.from(whole);
      const middle = Math.floor(bytes.length / 2);
      bytes[middle] = bytes[middle]! ^ 0xff;
      await writeFile(path, bytes);
      damaged.set(path, whole);
    }
    const repaired = await build(entry, cache, "repaired");
    expect(repaired.bytes.equals(cold.bytes)).toBe(true);
    // Each damaged entry was compiled again and stored whole.
    for (const [path, whole] of damaged) expect((await readFile(path)).equals(whole)).toBe(true);

    // The same program from another directory (another checkout, a copy of
    // the app) reuses every partition: the LLVM text names no directory.
    const copy = await writeProgram(join(root, "copy-of-app"));
    const beforeCopy = await partitionEntries(cache);
    await build(copy, cache, "copy");
    const afterCopy = await partitionEntries(cache);
    expect(added(beforeCopy, afterCopy, ".bc")).toBe(0);
    expect(added(beforeCopy, afterCopy, ".o")).toBe(0);

    // One function's body changes (to text of the same length, so no
    // partition's size moves): one partition's summary is made again, the
    // executable changes, and it is the executable a cold build of the edit
    // makes with an empty cache.
    await writeProgram(join(root, "app"), 7);
    const beforeEdit = await partitionEntries(cache);
    const edited = await build(entry, cache, "edited");
    const afterEdit = await partitionEntries(cache);
    expect(added(beforeEdit, afterEdit, ".bc")).toBe(1);
    expect(added(beforeEdit, afterEdit, ".o")).toBeLessThan(summaries);
    expect(edited.bytes.equals(cold.bytes)).toBe(false);
    expect(edited.output).not.toBe(cold.output);
    const editedCold = await build(entry, join(root, "cache-edited-cold"), "edited-cold");
    expect(edited.bytes.equals(editedCold.bytes)).toBe(true);
    expect(edited.output).toBe(editedCold.output);

    // A flag that changes code generation is another artifact, again the
    // cold one's. (Not --optimization=dev: a dev executable keeps a debug map
    // naming each build's private object files and their times, so two dev
    // builds differ there even without a cache; their code does not.)
    const small = await build(entry, cache, "small", { smallCode: true });
    expect(small.bytes.equals(edited.bytes)).toBe(false);
    expect(small.output).toBe(edited.output);
    const smallCold = await build(entry, join(root, "cache-small-cold"), "small-cold", { smallCode: true });
    expect(small.bytes.equals(smallCold.bytes)).toBe(true);
  },
);
