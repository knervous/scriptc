import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { closeSourceParser, parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import { applyEdits, measureMigration, planMigration, writeMigration } from "./engine.js";
import { RULES } from "./rules.js";

afterAll(closeSourceParser);

const rule = (id: string) => RULES.find((r) => r.id === id)!;
const run = (id: string, source: string, name = "/virtual/m.ts") => {
  const edits = rule(id).find(parseSourceFile(name, source, name.endsWith(".js") ? "js" : "ts"), source, name);
  return { edits, exact: applyEdits(source, edits.map((e) => e.level === "assume" && e.fallback ? e.fallback : e)), assume: applyEdits(source, edits) };
};

test("arguments-rest: a function with no parameters takes a rest array, exactly; arrows inside share it", () => {
  const { edits, exact } = run("arguments-rest", "function f(): number { const g = () => arguments.length; return arguments[0] + g(); }");
  expect(edits.map((e) => e.level)).toEqual(["exact"]);
  expect(exact).toBe("function f(...args: any[]): number { const g = () => args.length; return args[0] + g(); }");
});

test("arguments-rest: plain parameters become bindings from the rest array, assuming f.length is not read", () => {
  const { edits, assume } = run("arguments-rest", "function f(a: number, b) { return a + b + arguments.length; }");
  expect(edits.map((e) => e.level)).toEqual(["assume"]);
  expect(edits[0]!.assumption).toContain("length");
  expect(assume).toBe("function f(...args: any[]) { let a: number = args[0], b = args[1]; return a + b + args.length; }");
});

test("arguments-rest: other uses, nested functions and complex parameters are left alone", () => {
  expect(run("arguments-rest", "function f() { return g(arguments); }").edits).toEqual([]);
  expect(run("arguments-rest", "function f() { return function () { return arguments[0]; }; }").edits.length).toBe(1); // the inner one only
  expect(run("arguments-rest", "function f(a = 1) { return arguments[0]; }").edits).toEqual([]);
  expect(run("arguments-rest", "function f({ a }) { return arguments[0]; }").edits).toEqual([]);
  // A JavaScript file gets no annotation; a name already used picks the next.
  expect(run("arguments-rest", "function f() { var args = 1; return arguments[0] + args; }", "/virtual/m.js").exact)
    .toBe("function f(...args1) { var args = 1; return args1[0] + args; }");
});

test("object-literal-fields: fields assigned after `{}` become one literal, every line kept, shorthand where it reads so", () => {
  const src = "function p(x: number) {\n  const o: any = {};\n  o.x = x;\n  o[\"y-y\"] = x * 2;\n  return o;\n}";
  const { edits, exact, assume } = run("object-literal-fields", src);
  expect(edits.map((e) => e.level)).toEqual(["assume"]);
  expect(exact).toBe("function p(x: number) {\n  const o: any = {\n  x,\n  \"y-y\": x * 2 };\n  return o;\n}");
  expect(assume).toBe("function p(x: number) {\n  const o = {\n  x,\n  \"y-y\": x * 2 };\n  return o;\n}");
  expect(assume.split("\n").length).toBe(src.split("\n").length);
});

test("object-literal-fields: a value that reads the object, a comment, var and export stop the run", () => {
  expect(run("object-literal-fields", "const o: any = {}; o.a = 1; o.b = o.a;").exact).toBe("const o: any = { a: 1 }; o.b = o.a;");
  expect(run("object-literal-fields", "const o: any = {};\n// note\no.a = 1;").edits).toEqual([]);
  expect(run("object-literal-fields", "var o: any = {}; o.a = 1;").edits).toEqual([]);
  expect(run("object-literal-fields", "export const o: any = {}; o.a = 1;").edits).toEqual([]);
  // A declared type that is not loose keeps the edit exact.
  expect(run("object-literal-fields", "const o: { a?: number } = {}; o.a = 1;").edits.map((e) => e.level)).toEqual(["exact"]);
});

test("the engine keeps an assume edit that type-checks, falls back to the exact form where it does not, and writes", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-migrate-"));
  try {
    const main = join(dir, "main.ts");
    writeFileSync(main, [
      "function point(x: number) { const p: any = {}; p.x = x; p.y = x; return p; }",
      "function later(x: number) { const q: any = {}; q.a = x; if (x) q.c = 1; return q; }",
      "function sum(): number { return arguments.length; }",
      "console.log(point(1).x, later(1).c, (sum as any)(1, 2));",
      "",
    ].join("\n"));
    const plan = planMigration(main, { level: "assume" });
    expect(plan.kept.map((e) => `${e.rule}:${e.level}:${e.line}`).sort()).toEqual(["arguments-rest:exact:3", "object-literal-fields:assume:1", "object-literal-fields:exact:2"]);
    expect(plan.dropped.map((d) => d.reason).join()).toContain("kept its exact form instead");
    expect(writeMigration(plan)).toEqual([main]);
    const written = readFileSync(main, "utf8");
    expect(written).toContain("const p = { x, y: x };");
    expect(written).toContain("const q: any = { a: x };");
    expect(written).toContain("function sum(...args: any[])");
    // Written once, the program has nothing left for the rules.
    expect(planMigration(main, { level: "assume" }).kept).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("drop-loose-annotation: an initialized `any` gives way to its initializer's type; a reassignment keeps it", () => {
  expect(run("drop-loose-annotation", "const k: any = 40 / 2;").assume).toBe("const k = 40 / 2;");
  expect(run("drop-loose-annotation", "let r: Record<string, any> = { a: 1 };").assume).toBe("let r = { a: 1 };");
  expect(run("drop-loose-annotation", "const e: any = {};").edits).toEqual([]); // object-literal-fields' case
  expect(run("drop-loose-annotation", "const n: number = 1;").edits).toEqual([]);
  expect(run("drop-loose-annotation", "const k: any = 1;", "/virtual/m.js").edits).toEqual([]);
});

test("param-from-callers: parameters take their callers' types; any inflow is an assume edit; escaping functions stay", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-migrate-typed-"));
  try {
    const main = join(dir, "main.ts");
    writeFileSync(main, [
      "function area(r) { return r.w * r.h; }",
      "const twice = (a) => a * 2;",
      "const raw: any = JSON.parse('{\"n\": 3}');",
      "function scaled(v) { return v * 3; }",
      "function escapes(q) { return q; }",
      "const kept = escapes;",
      "function both(x, y) { return x + y; }",
      "console.log(area({ w: 2, h: 3 }), twice(4), scaled(raw.n), scaled(5), kept(1), both(1, 2), both('a', 'b'));",
      "",
    ].join("\n"));
    const exact = planMigration(main, { level: "exact", rules: ["param-from-callers"] });
    const byLine = (p: typeof exact) => p.kept.map((e) => `${e.line}:${e.level}:${e.text}`).sort();
    expect(byLine(exact)).toEqual(["1:exact:: { w: number; h: number; }", "2:exact:: number", "7:exact:: number | string"]);
    expect(exact.dropped.some((d) => d.edit.line === 4 && d.reason.startsWith("needs --level assume"))).toBe(true);
    const assume = planMigration(main, { level: "assume", rules: ["param-from-callers"] });
    expect(byLine(assume)).toContain("4:assume:: number");
    // `both` gets one of its two parameters: typing both as `number | string` breaks `x + y`, which the check sees.
    expect(assume.kept.filter((e) => e.line === 7).length).toBe(1);
    expect(assume.kept.some((e) => e.line === 5)).toBe(false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("measureMigration: the compiler's dynamic sites drop when an `any` bag becomes a typed literal", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-migrate-measure-"));
  try {
    const main = join(dir, "main.ts");
    writeFileSync(main, "function make(x: number) { const o: any = {}; o.a = x; o.b = x * 2; return o; }\nlet s = 0; for (let i = 0; i < 3; i++) { const o = make(i); s += o.a + o.b; }\nconsole.log(s);\n");
    const plan = planMigration(main, { level: "assume" });
    const { before, after } = await measureMigration(main, plan, { browser: true, dynModel: "native" });
    expect(before.ok && after.ok).toBe(true);
    expect(after.dynamicSites).toBeLessThan(before.dynamicSites);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 120000);

test("record-literal-keys: a string-keyed record built from written-out keys takes the literal's type; computed keys keep it", () => {
  expect(run("record-literal-keys", "const w: Record<string, number> = { hp: 1, \"mp\": 0.5 };").assume).toBe("const w = { hp: 1, \"mp\": 0.5 };");
  expect(run("record-literal-keys", "const w: { [k: string]: number } = { hp: 1 };").assume).toBe("const w = { hp: 1 };");
  expect(run("record-literal-keys", "const w: Record<string, number> = { [k]: 1 };").edits).toEqual([]);
  expect(run("record-literal-keys", "const w: Record<string, number> = { ...o };").edits).toEqual([]);
  expect(run("record-literal-keys", "const w: Record<string, any> = { a: 1 };").edits).toEqual([]); // drop-loose-annotation's
  expect(run("record-literal-keys", "const w: Record<string, number> = {};").edits).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), "scriptw-migrate-record-"));
  try {
    const main = join(dir, "main.ts");
    writeFileSync(main, [
      "const fixed: Record<string, number> = { hp: 10, mp: 4 };",
      "const open: Record<string, number> = { hp: 10 };",
      "const key = String(Math.random() > 2 ? 'x' : 'mp');",
      "open[key] = 3;",
      "console.log(fixed.hp + fixed.mp, open.hp);",
      "",
    ].join("\n"));
    const plan = planMigration(main, { level: "assume", rules: ["record-literal-keys"] });
    expect(plan.kept.map((e) => e.line)).toEqual([1]);
    expect(plan.dropped.map((d) => d.edit.line)).toEqual([2]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("evolving-declaration: `let x;` takes the types its reads see; `const a = []` what is pushed or stored", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-migrate-evolving-"));
  try {
    const main = join(dir, "main.ts");
    writeFileSync(main, [
      "let total;",
      "total = 0;",
      "for (let i = 0; i < 3; i++) total += i;",
      "let label;",
      "if (total > 2) label = 'big'; else label = 3;",
      "const xs = [];",
      "xs.push(1); xs.push(2.5); xs[2] = 4;",
      "const raw: any = JSON.parse('[1]');",
      "const ys = [];",
      "ys.push(raw[0], 7);",
      "const spread = [];",
      "spread.push(...xs);",
      "let unread;",
      "console.log(total, label, xs.length, ys[0], spread.length);",
      "",
    ].join("\n"));
    const plan = planMigration(main, { level: "assume", rules: ["evolving-declaration"] });
    const kept = plan.kept.map((e) => `${e.line}:${e.level}:${e.text}`).sort();
    expect(kept).toEqual(["1:exact:: number", "4:exact:: string | number", "6:exact:: number[]", "9:assume:: number[]"]);
    expect(writeMigration(plan)).toEqual([main]);
    const written = readFileSync(main, "utf8");
    expect(written).toContain("let total: number;");
    expect(written).toContain("const xs: number[] = [];");
    expect(written).toContain("const spread = [];");
    expect(written).toContain("let unread;");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
