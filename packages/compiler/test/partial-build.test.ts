// Partial builds (CompileOptions.partial, src/partial/partial.ts): a refusal fences the smallest function or top-level
// declaration that holds it, and the build runs again. buildPartial is driven here by a stand-in build that refuses at
// chosen offsets, so each fencing rule is checked without depending on what the compiler refuses today (the real case,
// Babylon Lite's three async module loaders, is a 10 MB bundle).
import { describe, expect, test } from "vitest";
import { buildPartial } from "../src/partial/partial.js";
import type { ScrDiagnostic } from "../src/diagnostics/diagnostic.js";

const FILE = "/virtual/node_modules/pkg/index.js";

/** A build that refuses each `@@name` marker still present in the file's current text (code SC2001), and passes once
 * none is left. Answers the fences, the final text, and the rounds. */
async function run(source: string, code = "SC2001") {
  let current = source;
  const out = await buildPartial(async (rewrite) => {
    current = rewrite?.(FILE, source) ?? source;
    const diagnostics: ScrDiagnostic[] = [];
    for (const m of current.matchAll(/@@\w+/g)) diagnostics.push({ code, message: `refused ${m[0]}`, loc: { file: FILE, start: m.index!, end: m.index! + m[0].length } } as ScrDiagnostic);
    return { ok: diagnostics.length === 0, diagnostics };
  }, () => source);
  return { ...out, text: current };
}

describe("partial builds", () => {
  test("a refusal inside a function fences that function's body; the rest is untouched", async () => {
    const src = `function keep(n) { return n * 2; }\nasync function load() {\n  const m = "@@inner";\n  return m;\n}\nexport { keep, load };\n`;
    const r = await run(src);
    expect(r.result.ok).toBe(true);
    expect(r.rounds).toBe(2);
    expect(r.fences).toEqual([{ file: FILE, line: 3, name: "load", kind: "function", code: "SC2001", message: "refused @@inner" }]);
    expect(r.text).toContain("function keep(n) { return n * 2; }");
    // The full message does not fit the three-line body, so the short form takes its place.
    expect(r.text).toMatch(/async function load\(\) \{throw new Error\("SC2001 fenced"\)\}\n\n\n +\nexport/);
  });

  test("a fence keeps the file's length and lines, so offsets after it still match the source", async () => {
    const body = Array.from({ length: 12 }, (_, k) => `  const v${k} = ${k} * ${k} + ${k};`).join("\n");
    const src = `function big() {\n${body}\n  return "@@deep";\n}\nfunction after() { return 1; }\n`;
    const r = await run(src);
    expect(r.text.length).toBe(src.length);
    expect(r.text.split("\n").length).toBe(src.split("\n").length);
    expect(r.text.indexOf("function after()")).toBe(src.indexOf("function after()"));
    expect(r.text).toContain('{ throw new Error("SC2001: fenced by a partial build (pkg/index.js:14); the compiler refused this code"); }');
    expect(r.fences[0]!.line).toBe(14);
  });

  test("the innermost function is fenced, not the one around it", async () => {
    const src = `function outer() {\n  const ok = 1;\n  const f = (x) => x + "@@arrow";\n  return ok;\n}\n`;
    const r = await run(src);
    expect(r.fences.map((f) => f.kind)).toEqual(["function"]);
    expect(r.text).toContain("const ok = 1;");
    expect(r.text).toMatch(/const f = \(x\) => \(\(\) => \{ throw new Error\(/);
  });

  test("methods and accessors are fenced by name", async () => {
    const src = `class A {\n  get v() { return "@@getter"; }\n  m() { return "@@method"; }\n  n() { return 1; }\n}\n`;
    const r = await run(src);
    expect(r.fences.map((f) => `${f.kind} ${f.name}`).sort()).toEqual(["function m", "function v"]);
    expect(r.text).toContain("n() { return 1; }");
  });

  test("outside any function: a variable keeps its names, a class keeps its name, any other statement goes", async () => {
    // (The class's fence fits neither form here, so it is the one place the text grows.)
    const src = `export const table = ["@@init"], other = 2;\nclass Holder { static x = "@@static"; }\nconsole.log("@@stmt");\nconst after = 3;\n`;
    const r = await run(src);
    expect(r.result.ok).toBe(true);
    expect(r.fences.map((f) => `${f.kind} ${f.name}`).sort()).toEqual(["class Holder", "statement console.log(\"@@stmt\");", "variable table, other"]);
    expect(r.text).toMatch(/^export let table, other; +\n/);
    expect(r.text).toMatch(/class Holder \{ constructor\(\) \{ throw new Error\(/);
    expect(r.text).toMatch(/\n; +\nconst after = 3;/);
    expect(r.text).toContain("const after = 3;");
  });

  test("two refusals in one body make one fence", async () => {
    const r = await run(`function f() {\n  "@@a";\n  "@@b";\n}\n`);
    expect(r.fences).toHaveLength(1);
  });

  test("in a bundle, a fence names the module esbuild marked", async () => {
    const r = await run(`// node_modules/a/index.js\nfunction a() { return 1; }\n\n// node_modules/b/lib/load.js\nasync function load() { return "@@x" + 1; }\n`);
    expect(r.fences[0]!.module).toBe("node_modules/b/lib/load.js");
  });

  test("only refusals are fenced: a TypeScript error, a toolchain failure or an internal error fails the build", async () => {
    for (const code of ["SC0001", "SC3003", "SC9001"]) {
      const r = await run(`function f() { return "@@x"; }\n`, code);
      expect(r.result.ok, code).toBe(false);
      expect(r.fences, code).toEqual([]);
      expect(r.rounds, code).toBe(1);
    }
  });
});
