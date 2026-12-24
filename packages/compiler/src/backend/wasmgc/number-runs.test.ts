import { expect, test } from "vitest";
import type { IrExpr, IrStmt, IrType } from "../../ir/ir.js";
import { dirty, mayBeUndefined, planNumberRun, type NumRunHooks } from "./number-runs.js";

const loc = { file: "a.js", start: 0, end: 0 }, F64: IrType = { kind: "f64" }, DYN: IrType = { kind: "dyn" };
const num = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
const dyn = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: DYN, loc });
const get = (arr: string, i: number): IrExpr => ({ kind: "call", callee: "%dyn.class.index.get", args: [dyn(arr), num(i)], type: DYN, loc });
const op = (o: string, a: IrExpr, b: IrExpr): IrExpr => (o === "+" ? { kind: "libCall", fn: "dyn.add", args: [a, b], type: DYN, loc }
  : { kind: "libCall", fn: "dyn.arithmetic", args: [a, b, { kind: "strLit", value: o, type: { kind: "string" }, loc }], type: DYN, loc });
const decl = (id: string, init: IrExpr): IrStmt => ({ kind: "varDecl", localId: id, init, loc });
const set = (arr: string, i: number, value: IrExpr): IrStmt => ({ kind: "exprStmt", expr: { kind: "call", callee: "%dyn.class.index.set", args: [dyn(arr), num(i), value], type: { kind: "void" }, loc }, loc });
const call = (name: string): IrStmt => ({ kind: "exprStmt", expr: { kind: "call", callee: name, args: [], type: { kind: "void" }, loc }, loc });
const hooks: NumRunHooks = { dynLocal: (id) => !id.startsWith("boxed"), f64Local: () => false, optionalNumber: () => null };

test("a run takes its arrays with the largest index, and its outside values", () => {
  const list = [decl("a", get("m", 0)), decl("b", get("m", 5)), set("t", 2, op("+", op("*", dyn("a"), dyn("x")), op("*", dyn("b"), dyn("y")))), set("t", 1, op("*", dyn("a"), dyn("x"))), set("t", 0, get("m", 3))];
  const run = planNumberRun(list, 0, hooks)!;
  expect(run.length).toBe(5);
  expect([...run.arrays].map(([id, a]) => [id, a.max, a.written])).toEqual([["m", 5, false], ["t", 2, true]]);
  expect([...run.outer.keys()]).toEqual(["x", "y"]);
});

test("a run ends before a statement that can run other code, and where a local of its own would be an array", () => {
  const sum = (i: number): IrStmt => set("t", i, op("+", get("m", i), get("m", i + 1)));
  expect(planNumberRun([sum(0), sum(1), sum(2), call("f"), sum(3)], 0, hooks)!.length).toBe(3);
  expect(planNumberRun([sum(0), sum(1), decl("a", get("m", 0)), set("a", 0, get("m", 1))], 0, hooks)!.length).toBe(3);
});

test("no run for a captured receiver, a computed index, or too few accesses to pay for the guard", () => {
  expect(planNumberRun([set("boxed.t", 0, op("*", get("boxed.t", 1), get("boxed.t", 2)))], 0, hooks)).toBeNull();
  const computed: IrExpr = { kind: "call", callee: "%dyn.class.index.get", args: [dyn("m"), op("+", num(1), num(2))], type: DYN, loc };
  expect(planNumberRun([decl("a", computed)], 0, hooks)).toBeNull();
  expect(planNumberRun([set("t", 0, op("*", get("m", 0), dyn("x")))], 0, hooks)).toBeNull();
});

test("an element may be undefined, and only arithmetic over one can answer its bits", () => {
  const list = [decl("a", get("m", 0)), decl("s", op("*", dyn("a"), dyn("x"))), decl("c", op("*", dyn("x"), dyn("x"))), set("t", 0, dyn("a")), set("t", 1, dyn("s")), set("t", 2, dyn("c")), set("t", 3, get("m", 1))];
  const run = planNumberRun(list, 0, hooks)!;
  const values = run.stmts.map((s) => [mayBeUndefined(s.value, run), dirty(s.value, run)]);
  expect(values).toEqual([[true, false], [false, true], [false, false], [true, false], [false, true], [false, false], [true, false]]);
});

test("a value checked as a number is not taken from an element, which may be undefined", () => {
  const checked = (value: IrExpr): IrExpr => ({ kind: "dynCheck", value, type: F64, loc });
  const list = (value: IrExpr): IrStmt[] => [set("t", 0, op("*", get("m", 0), get("m", 1))), set("t", 1, op("*", get("m", 2), get("m", 3))), decl("n", checked(value))];
  const f64Hooks = { ...hooks, f64Local: (id: string) => id === "n", dynLocal: (id: string) => id !== "n" };
  expect(planNumberRun(list(get("m", 4)), 0, f64Hooks)!.length).toBe(2);
  expect(planNumberRun(list(op("*", get("m", 4), dyn("x"))), 0, f64Hooks)!.length).toBe(3);
});

test("a `number | undefined` local held as its f64 is taken as a value that may be undefined", () => {
  const U: IrType = { kind: "union", unionId: "u" }, k: IrExpr = { kind: "varRef", localId: "k", type: F64, loc };
  const view = (tag: number): IrExpr => ({ kind: "dynFrom", value: { kind: "unionWrap", unionId: "u", tag, value: k, type: U, loc }, type: DYN, loc });
  const optional = { ...hooks, f64Local: (id: string) => id === "k", dynLocal: (id: string) => id !== "k", optionalNumber: (t: IrType) => (t.kind === "union" ? 0 : null) };
  const list = (tag: number): IrStmt[] => [set("t", 0, view(tag)), set("t", 1, op("*", get("t", 1), get("m", 1))), set("t", 2, op("*", get("t", 2), get("m", 2)))];
  const run = planNumberRun(list(0), 0, optional)!;
  expect(run.length).toBe(3);
  expect([mayBeUndefined(run.stmts[0]!.value, run), dirty(run.stmts[0]!.value, run)]).toEqual([true, false]);
  expect(planNumberRun(list(1), 0, optional)).toBeNull();
});
