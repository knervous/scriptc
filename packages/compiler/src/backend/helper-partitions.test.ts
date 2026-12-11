// The LLVM helper's partition cache with the real helper: a module that lists a constructor (@llvm.global_ctors, as a
// program with a host initializer does) is divided by its text, so an edit of one function compiles one partition's
// summary again, and the linked program runs its constructor once.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const helper = join(root, "packages", "llvm-darwin-arm64", "bin", "scriptc-llvm-codegen");
const triple = "arm64-apple-macosx14.0.0";
const available = process.platform === "darwin" && process.arch === "arm64" && existsSync(helper);
const helperTest = available ? test : test.skip;
const PARTITIONS = 8;

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "scriptc-helper-partitions-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** 64 functions, a constructor that counts its runs, and a main that prints the count and the functions' sum.
 * `factor` is the multiplier in f5 (one digit, so no function's size changes). */
function moduleText(factor: number): string {
  let text = `target triple = "${triple}"\n\n@runs = internal global i32 0\n@format = private constant [7 x i8] c"%d %d\\0A\\00"\n`;
  text += "@llvm.global_ctors = appending global [1 x { i32, ptr, ptr }] [{ i32, ptr, ptr } { i32 65535, ptr @count_run, ptr null }]\n\n";
  text += "declare i32 @printf(ptr, ...)\n\n";
  text += "define internal void @count_run() {\nentry:\n  %v = load i32, ptr @runs\n  %w = add i32 %v, 1\n  store i32 %w, ptr @runs\n  ret void\n}\n\n";
  let calls = "";
  for (let i = 0; i < 64; i++) {
    const multiplier = i === 5 ? factor : 3;
    text += `define i64 @f${i}(i64 %n) noinline {\nentry:\n  br label %loop\nloop:\n  %i = phi i64 [0, %entry], [%i1, %loop]\n  %a = phi i64 [${i}, %entry], [%a2, %loop]\n  %a1 = mul i64 %a, ${multiplier}\n  %a2 = add i64 %a1, %i\n  %i1 = add i64 %i, 1\n  %c = icmp slt i64 %i1, %n\n  br i1 %c, label %loop, label %exit\nexit:\n  ret i64 %a2\n}\n\n`;
    calls += `  %r${i} = call i64 @f${i}(i64 5)\n  %s${i + 1} = add i64 %s${i}, %r${i}\n`;
  }
  text += `define i32 @main() {\nentry:\n  %s0 = add i64 0, 0\n${calls}  %runs = load i32, ptr @runs\n  %p = call i32 (ptr, ...) @printf(ptr @format, i32 %runs, i64 %s64)\n  ret i32 0\n}\n`;
  return text;
}

/** Emits `text` in PARTITIONS partitions with the partition cache in `cache`, links them and runs the program. */
async function build(text: string, cache: string, name: string): Promise<string> {
  const out = join(dir, name);
  await mkdir(out, { recursive: true });
  await mkdir(cache, { recursive: true, mode: 0o700 });
  await writeFile(join(out, "m.ll"), text);
  const objects = Array.from({ length: PARTITIONS }, (_, i) => join(out, i === 0 ? "m.o" : `m.part${i}.o`));
  execFileSync(helper, [
    "emit", "--input", join(out, "m.ll"), ...objects.flatMap((o) => ["--output", o]), "--filetype", "obj", "--target", triple,
    "--opt-level", "2", "--relocation-model", "pic", "--diagnostic-format", "json", "--source-path", "m.ts", "--jobs", "4",
    "--cache-dir", cache,
  ], { env: { ...process.env, MAKEFLAGS: "", CARGO_MAKEFLAGS: "", MFLAGS: "" } });
  execFileSync("clang", ["-target", triple, "-o", join(out, "program"), ...objects]);
  return execFileSync(join(out, "program"), { encoding: "utf8" }).trim();
}

/** The summaries (.bc) in the partition cache. */
async function summaries(cache: string): Promise<Set<string>> {
  const found = new Set<string>();
  for (const shard of await readdir(cache).catch(() => []))
    for (const name of await readdir(join(cache, shard)).catch(() => []))
      if (name.endsWith(".bc")) found.add(join(shard, name));
  return found;
}

helperTest("a module that lists a constructor is divided by its text: an edit compiles one partition again", { timeout: 300_000 }, async () => {
  const cache = join(dir, "cache");
  const [runs, sum] = (await build(moduleText(3), cache, "first")).split(" ");
  // The constructor ran once, whichever partition holds the list.
  expect(runs).toBe("1");
  const before = await summaries(cache);
  expect(before.size).toBe(PARTITIONS);

  const edited = (await build(moduleText(7), cache, "edited")).split(" ");
  expect(edited[0]).toBe("1");
  expect(edited[1]).not.toBe(sum);
  // LLVM's own splitter, which a module outside the text grammar falls back to, writes every partition anew after any
  // edit: all eight summaries would be new.
  const after = await summaries(cache);
  expect([...after].filter((name) => !before.has(name))).toHaveLength(1);

  // The same edit from an empty cache gives the same program.
  expect((await build(moduleText(7), join(dir, "cold"), "cold")).split(" ")).toEqual(edited);
});
