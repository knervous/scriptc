// Functions compiled for size (cold-functions.ts) in a program with an async function: selectStacklessAsync rewrites the
// async function's body after the module's texts were chosen to be strings (smallCode), and compileForSize read that
// body. It was UTF-8 bytes there, and the build threw "def.replace is not a function" (todometer with smallCode).
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../../index.js";
import { nativeCodegenTarget } from "../targets.js";

const nativeTest = nativeCodegenTarget() !== null ? test : test.skip;
let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "scriptc-cold-functions-"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

nativeTest("a program with an async function builds for size and runs as it does built for speed", async () => {
  const entry = join(root, "main.ts");
  await writeFile(
    entry,
    [
      "async function later(n: number): Promise<number> {",
      "  await Promise.resolve();",
      "  return n * 2;",
      "}",
      "async function run(): Promise<void> {",
      "  let total = 0;",
      "  for (let i = 0; i < 4; i++) total += await later(i);",
      "  console.log(`total ${total}`);",
      "}",
      "void run();",
      "",
    ].join("\n"),
  );
  const outputs: string[] = [];
  for (const [name, smallCode] of [["fast", false], ["small", true]] as const) {
    const outPath = join(root, name, "program");
    const result = await compile(entry, { outPath, outDir: join(root, name), smallCode });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    outputs.push(execFileSync(outPath, { encoding: "utf8" }));
  }
  expect(outputs).toEqual(["total 12\n", "total 12\n"]);
}, 300_000);
