/* Two builds of the compiler in one package (a second dist beside the first, as a helper comparing compiler changes
 * keeps) sharing one build cache: each is its own compiler. A build of the second must never be handed the executable
 * the first made. Here the two builds are two copies of the compiler's source in a copy of the package, run through
 * tsx, and the second refuses to lower anything: its compile must fail, not hit the first one's entry. */
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, expect, test } from "vitest";
import { nativeCodegenTarget } from "../src/backend/targets.js";

const execFileAsync = promisify(execFile);
const repoRoot = join(import.meta.dirname, "../../..");
const packageRoot = join(import.meta.dirname, "..");
const nativeTest = nativeCodegenTarget() !== null && process.platform === "darwin" ? test : test.skip;
const root = realpathSync(mkdtempSync(join(tmpdir(), "scriptc-compiler-builds-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A copy of the compiler package (copy-on-write clones) whose node_modules is the real one, with `src` and a second
 * build `src-b` whose lowering throws. */
async function twoBuilds(): Promise<string> {
  const pkg = join(root, "compiler");
  mkdirSync(pkg);
  // Everything the package holds but its tests and builds (the compiler reads ambient/, ports/, native/ at run time).
  for (const entry of ["package.json", "tsconfig.json", "surface-manifest.json", "src", "ambient", "ports", "native", "scripts"]) {
    try { await execFileAsync("/bin/cp", ["-c", "-R", join(packageRoot, entry), join(pkg, entry)]); } catch { /* absent */ }
  }
  symlinkSync(join(packageRoot, "node_modules"), join(pkg, "node_modules"));
  await execFileAsync("/bin/cp", ["-c", "-R", join(pkg, "src"), join(pkg, "src-b")]);
  const lowerer = join(pkg, "src-b", "frontend", "lowering", "lowerer.ts");
  const text = readFileSync(lowerer, "utf8");
  const at = text.indexOf("export function lowerToIr(");
  const body = text.indexOf("{", text.indexOf(")", at));
  writeFileSync(lowerer, `${text.slice(0, body + 1)}\n  throw new Error("this build refuses to lower");${text.slice(body + 1)}`);
  return pkg;
}

/** A compile of `entry` by the build `build` of `pkg`, with the cache in `cache`. */
async function compileWith(pkg: string, build: string, entry: string, cache: string): Promise<{ ok: boolean; message: string }> {
  const script = join(root, "compile.mts");
  writeFileSync(script, `
    const { compile } = await import(${JSON.stringify(pathToFileURL(join(pkg, "BUILD", "index.ts")).href)}.replace("BUILD", process.argv.at(-4)));
    const [entry, out, cache] = process.argv.slice(-3);
    try {
      const r = await compile(entry, { outPath: out, outDir: out + ".d", cacheDir: cache });
      console.log(JSON.stringify({ ok: r.ok, message: r.ok ? "" : r.diagnostics.map((d) => d.message).join("; ") }));
    } catch (e) { console.log(JSON.stringify({ ok: false, message: String(e?.message ?? e) })); }
  `);
  const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", script, build, entry, join(root, "out", "main"), cache], {
    cwd: repoRoot, timeout: 300_000, maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(stdout.trim().split("\n").at(-1)!) as { ok: boolean; message: string };
}

nativeTest("a second build of the compiler beside the first gets no executable the first one made", { timeout: 600_000 }, async () => {
  const pkg = await twoBuilds();
  const entry = join(root, "main.ts");
  writeFileSync(entry, "console.log(6 * 7);\n");
  const cache = join(root, "cache");
  mkdirSync(cache, { mode: 0o700 });
  expect(await compileWith(pkg, "src", entry, cache)).toEqual({ ok: true, message: "" });
  const second = await compileWith(pkg, "src-b", entry, cache);
  expect(second.ok).toBe(false);
  expect(second.message).toMatch(/this build refuses to lower/);
});
