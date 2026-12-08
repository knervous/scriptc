/* `define` (CompileBaseOptions, the bundlers' constant definitions) on names a program declares itself (`declare const
 * X: T` in a .ts file, as Vite apps do), with object and array values: such a name is free (it has no runtime binding),
 * and an object or array value compiles as JSON.parse of its text, checked into the declared type. Not in the
 * differential corpus: Node, the oracle, has no define. */
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const execFileAsync = promisify(execFile);
const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/define");

const PROGRAM = `declare const BUILD: { commit: string; at: number; tags: string[]; extra: { on: boolean } };
declare const WEIGHTS: number[];
declare const LABEL: string;
console.log(BUILD.commit, BUILD.at, BUILD.tags.join("+"), BUILD.extra.on);
console.log(WEIGHTS.length, WEIGHTS.reduce((a, b) => a + b, 0));
console.log(LABEL.toUpperCase());
const copy = { ...BUILD, commit: "changed" };
console.log(copy.commit, BUILD.commit);
console.log(typeof BUILD, typeof LABEL, typeof WEIGHTS[0]);
`;

test("object and array define values read as the declared types", async () => {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "main.ts");
  writeFileSync(file, PROGRAM);
  const exe = join(outDir, process.platform === "win32" ? "main.exe" : "main");
  const r = await compile(file, {
    outPath: exe, outDir, backend: "llvm",
    define: { BUILD: '{ "commit": "abc", "at": 7, "tags": ["x", "y"], "extra": { "on": true } }', WEIGHTS: "[1, 2, 3.5]", LABEL: '"tag"' },
  });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  const { stdout } = await execFileAsync(exe);
  expect(stdout).toBe("abc 7 x+y true\n3 6.5\nTAG\nchanged abc\nobject string number\n");
});

test("a define value that is not JSON is refused up front", async () => {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "bad.ts");
  writeFileSync(file, "declare const X: number;\nconsole.log(X);\n");
  const r = await compile(file, { outPath: join(outDir, "bad"), outDir, backend: "llvm", define: { X: "{ not json" } });
  expect(r.ok).toBe(false);
  expect(r.diagnostics.map((d) => d.message)).toEqual(["define: 'X' must be a dotted name mapped to JSON text"]);
});
