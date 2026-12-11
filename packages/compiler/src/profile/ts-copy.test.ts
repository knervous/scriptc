// project-gen's TypeScript copies of JavaScript modules: the run's types written in, list types only where the list
// stays in the module, and the copy kept only where the program type-checks with it.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { closeSourceParser } from "../frontend/ts7/source-parser-node.js";
import { applyEdits } from "../migrate/engine.js";
import { copyEdits, copyRefusal, importersOf, planCopies, typeScriptCopyPath, type CopySite } from "./ts-copy.js";

const dirs: string[] = [];
afterAll(() => { closeSourceParser(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const LIB = `export function spread(points, x) {
  let far = 0
  for (const p of points) far = Math.max(far, Math.hypot(p[0] - x, p[1]))
  return far
}
function total(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum
}
export function scaled(input, k) {
  const out = []
  for (const v of input) out.push(v * k)
  const kept = input
  return { sum: total(out), kept: kept.length }
}
export function made(k) {
  const list = [k, k]
  return list
}
export function stored(k) {
  const list = [k]
  return { list }
}
`;
// The sites a run of the module would have decided (offsets into LIB).
function sites(file: string): CopySite[] {
  // A function's span starts at its `export`.
  const fn = (name: string) => { const start = LIB.indexOf(name === "total" ? `function ${name}` : `export function ${name}`); return { start, end: LIB.indexOf("\n}\n", start) + 2 }; };
  const local = (name: string, after: string, type: string): CopySite => { const at = LIB.indexOf(` ${name} =`, LIB.indexOf(after)) + 1; return { file, kind: "local", start: at, end: at + name.length, param: name, fn: "", type }; };
  return [
    { file, kind: "param", ...fn("spread"), index: 0, param: "points", fn: "spread", type: "numberLists" },
    { file, kind: "param", ...fn("spread"), index: 1, param: "x", fn: "spread", type: "int32" },
    { file, kind: "param", ...fn("total"), index: 0, param: "values", fn: "total", type: "numbers" },
    { file, kind: "param", ...fn("scaled"), index: 0, param: "input", fn: "scaled", type: "numbers" },
    local("out", "export function scaled", "emptyList"),
    local("kept", "export function scaled", "numbers"),
    local("list", "export function made", "numbers"),
    local("list", "export function stored", "numbers"),
  ];
}

test("list types go only where the list is the module's own and stays in it", () => {
  const file = "/virtual/lib.mjs";
  const { edits, left } = copyEdits(file, LIB, sites(file), [], false);
  const copy = applyEdits(LIB, edits);
  expect(edits.every((e) => e.file === "/virtual/lib.mts" && e.level === "assume")).toBe(true);
  // A number at an exported function's parameter, and lists made here and handed to an internal function.
  expect(copy).toContain("export function spread(points, x: number)");
  expect(copy).toContain("function total(values: number[])");
  expect(copy).toContain("const out: number[] = []");
  expect(edits.find((e) => e.summary.includes("'out'"))!.summary).toContain("as it is handed to 'total'");
  // Not: an exported function's list, a list read from an argument, a list returned or stored in an object.
  expect(left).toEqual(expect.arrayContaining([
    "'points' in 'spread' (number[][]): its function is called from outside the module",
    "'input' in 'scaled' (number[]): its function is called from outside the module",
    "'kept' in 'scaled' (number[]): it holds a list the module did not make",
    "'list' in 'made' (number[]): it is returned from 'made'",
    "'list' in 'stored' (number[]): it is stored in an object",
  ]));
  // Every importer TypeScript: the exported functions' lists are typed too.
  const across = applyEdits(LIB, copyEdits(file, LIB, sites(file), [], true).edits);
  expect(across).toContain("export function spread(points: number[][], x: number)");
  expect(across).toContain("const kept: number[] = input");
});

test("a module with mutable top-level state, or one that is not an ES module, gets no copy; importers by relative path", () => {
  expect(copyRefusal("/virtual/a.mjs", "let count = 0\nexport function f() { return count++ }\n")).toMatch(/^it has mutable top-level state \('let count = 0', line 1\)$/);
  expect(copyRefusal("/virtual/b.js", "module.exports = function f(x) { return x }\n")).toBe("it is not an ES module");
  expect(copyRefusal("/virtual/c.mjs", "const k = 2\nexport function f(x) { return x * k }\n")).toBeNull();
  expect(typeScriptCopyPath("/virtual/c.mjs")).toBe("/virtual/c.mts");
  expect(typeScriptCopyPath("/virtual/c.js")).toBe("/virtual/c.ts");
  const files = new Map([["/p/main.ts", "import { f } from './lib/c.mjs'\n"], ["/p/other.mjs", "const m = await import('./lib/c.mjs')\n"], ["/p/lib/c.mjs", ""], ["/p/x.ts", "import './y.mjs'\n"]]);
  expect(importersOf("/p/lib/c.mjs", files)).toEqual(["/p/main.ts", "/p/other.mjs"]);
});

test("the copy is checked in the program: it keeps JavaScript's leniency where it adds no types, its types must check", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  // Untyped parameters, an empty Set and an object literal that grows: what JavaScript allows, the copy allows.
  writeFileSync(join(dir, "lib.mjs"), `export function sum(values, k) {
  let total = 0
  for (const v of values) total += v * k
  const seen = new Set()
  seen.add(total)
  const entry = { total }
  entry.size = seen.size
  return entry.total
}
export function label(name) { return name.toUpperCase() }
`);
  writeFileSync(join(dir, "main.mjs"), "import { label, sum } from './lib.mjs'\nconsole.log(sum([1, 2], 3), label('a'))\n");
  const text = (await import("node:fs")).readFileSync(join(dir, "lib.mjs"), "utf8");
  const at = (s: string) => text.indexOf(s);
  const fnSpan = (name: string) => ({ start: at(`function ${name}`) - 7, end: text.indexOf("\n}", at(`function ${name}`)) + 2 });
  const lib = join(dir, "lib.mjs");
  const run: CopySite[] = [
    { file: lib, kind: "param", ...fnSpan("sum"), index: 1, param: "k", fn: "sum", type: "int32" },
    // A wrong type, as a run of other calls could decide: the check drops it.
    { file: lib, kind: "param", start: at("export function label"), end: text.indexOf("}\n", at("export function label")) + 1, index: 0, param: "name", fn: "label", type: "boolean" },
  ];
  const { copies, leftOut } = await planCopies({ entry: join(dir, "main.mjs"), root: dir, files: new Map([[lib, text], [join(dir, "main.mjs"), ""]]), sites: run, declared: [], level: "assume", log: () => {} });
  expect(leftOut).toEqual([]);
  const c = copies.get(lib)!;
  expect(c.as).toBe(join(dir, "lib.mts"));
  expect(c.text).toContain("export function sum(values, k: number)");
  expect(c.text).toContain("new Set<any>()");
  expect(c.text).toContain("const entry: any = { total }");
  expect(c.text).toContain("export function label(name)");
  expect(c.dropped.map((d) => d.edit.summary)).toEqual(["'name' in 'label' is typed boolean, from the run"]);
  expect(c.functions).toEqual(["sum"]);
}, 120_000);
