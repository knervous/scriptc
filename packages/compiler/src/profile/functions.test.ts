import { describe, expect, it } from "vitest";
import type { IrFunction, IrModule, IrStmt } from "../ir/ir.js";
import { coldFunctions, countFunctions, decideFunctions, readFunctionCounts } from "./functions.js";

const text = "function a() { while (x) {} }\nfunction b() {}\nfunction b() {}\n";
const loc = (start: number, end: number) => ({ file: "/p/src/m.js", start, end });
const fn = (name: string, start: number, body: IrStmt[] = []): IrFunction =>
  ({ name, sourceName: name, params: [], returnType: { kind: "void" }, locals: [], body, loc: loc(start, text.indexOf("\n", start)) }) as unknown as IrFunction;
const loop = { kind: "while", cond: { kind: "boolLit", value: true, type: { kind: "bool" }, loc: loc(15, 26) }, body: [], loc: loc(15, 26) } as unknown as IrStmt;
const second = text.indexOf("function b"), third = text.lastIndexOf("function b");
const mod = (functions: IrFunction[]): IrModule => ({ functions }) as unknown as IrModule;
const program = mod([fn("a", 0, [loop]), fn("b", second), fn("b.1", third), fn("a%copy", 0), fn("%dyn.class.call.x", 0)]);
const textOf = () => text, relative = (f: string) => f.slice("/p/".length);

describe("countFunctions", () => {
  it("gives a source function one counter, bumped on entry and on every turn", () => {
    const { module, functions } = countFunctions(program, textOf, relative);
    expect(functions.map((f) => [f.file, f.fn])).toEqual([["src/m.js", "a"], ["src/m.js", "b"], ["src/m.js", "b.1"]]);
    expect(functions[2]!.text).toBe(`${functions[1]!.text}#1`);
    const counters = (f: IrFunction) => [...JSON.stringify(f.body).matchAll(/"kind":"numLit","value":(\d+)/g)].map((m) => Number(m[1]));
    expect(module.functions.map(counters)).toEqual([[0, 0], [1], [2], [0], []]);
  });
});

describe("decideFunctions", () => {
  const ids = ["a", "b", "c", "d"].map((f) => ({ file: "m.js", fn: f, text: f }));
  const hot = (...counts: number[][]) => decideFunctions(counts.map((c) => ({ program: "m.js", functions: ids, counts: c }))).filter((f) => f.hot).map((f) => f.fn);
  it("keeps the functions that make up 99% of a run's counts", () => expect(hot([980_000, 15_000, 5_000, 0])).toEqual(["a", "b"]));
  it("does so for each run", () => expect(hot([1e9, 0, 0, 0], [0, 0, 5_000, 10])).toEqual(["a", "c"]));
  it("keeps none that hardly ran", () => expect(hot([900, 10, 0, 0])).toEqual([]));
  it("reads what a counted program writes", () => {
    const [run] = readFunctionCounts(`${JSON.stringify({ program: "m.js", functions: ids })}\n1 2 3 4\n`);
    expect(run!.counts).toEqual([1, 2, 3, 4]);
    expect(() => readFunctionCounts(`${JSON.stringify({ program: "m.js", functions: ids })}\n1 2\n`)).toThrow("2 counts for 4 functions");
  });
});

describe("coldFunctions", () => {
  const { functions } = countFunctions(program, textOf, relative);
  it("finds a function by its text after code around it moved", () => {
    const profile = functions.map((f) => (f.fn === "a" ? { ...f, hot: true as const } : f));
    const at = (f: IrFunction) => ({ ...f, loc: loc(f.loc.start + 3, f.loc.end + 3) }) as IrFunction;
    expect([...coldFunctions(mod([at(fn("a", 0)), at(fn("b", second))]), profile, () => `// ${text}`, relative)]).toEqual(["b"]);
  });
  it("leaves a function it does not know as it is", () => expect(coldFunctions(program, [], textOf, relative).size).toBe(0));
  it("takes every function but the hot ones when the build is for size", () => {
    const hot = functions.filter((f) => f.fn === "a").map((f) => ({ ...f, hot: true as const }));
    expect([...coldFunctions(program, hot, textOf, relative, true)]).toEqual(["b", "b.1", "%dyn.class.call.x"]);
    expect([...coldFunctions(program, [], textOf, relative, true)]).toEqual(["a", "b", "b.1", "a%copy", "%dyn.class.call.x"]);
  });
  it("takes the helpers no hot function calls when the build is for size", () => {
    const calls = (name: string, ...callees: string[]) => ({ name, body: callees.map((callee) => ({ kind: "exprStmt", expr: { kind: "call", callee, args: [] } })) }) as unknown as IrFunction;
    const helpers = [calls("%dyn.class.call.1", "%dyn.class.call.2"), calls("%dyn.class.call.2", "b"), calls("%dyn.class.call.3"), calls("%init.4"), calls("%main", "%dyn.class.call.3")];
    const hot = functions.filter((f) => f.fn === "a").map((f) => ({ ...f, hot: true as const }));
    const a = { ...fn("a", 0), body: calls("", "%dyn.class.call.1").body } as IrFunction;
    expect([...coldFunctions(mod([a, fn("b", second), ...helpers]), hot, textOf, relative, true)]).toEqual(["b", "%dyn.class.call.3"]);
  });
});
