import { expect, test } from "vitest";
import { BOOL, DYN, F64, STRING, type IrExpr, type IrFunction, type IrType, type SrcLoc } from "../../ir/ir.js";
import { entryCheck, rewriteCheckedJsdocCalls, typedCloneFits, type TypedClone } from "./checked-jsdoc.js";

const loc: SrcLoc = { file: "a.js", start: 0, end: 0 };
const fn = (name: string, params: IrType[], returnType: IrType, body: IrFunction["body"] = []): IrFunction => ({
  name, params: params.map((type, i) => ({ localId: `p${i}`, name: `p${i}`, type })),
  returnType, locals: params.map((type, i) => ({ id: `p${i}`, name: `p${i}`, type, mutable: false })), body, loc,
});
const call = (callee: string, args: IrExpr[], type: IrType = DYN): IrExpr => ({ kind: "call", callee, args, type, loc });
const num = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
const boxed = (value: IrExpr): IrExpr => ({ kind: "dynFrom", value, type: DYN, loc });
const dynRef = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: DYN, loc });

test("the clone fits only with its trusted parameters at scalar types and a return F's return holds", () => {
  const f = fn("f", [DYN, DYN], DYN);
  expect(typedCloneFits(f, fn("f%t", [F64, DYN], F64), [0], ["number"])).toBe(true);
  expect(typedCloneFits(f, fn("f%t", [F64, STRING], DYN), [0, 1], ["number", "string"])).toBe(true);
  // An untrusted parameter must stay what F takes; a non-scalar trusted parameter does not fit.
  expect(typedCloneFits(f, fn("f%t", [F64, F64], F64), [0], ["number"])).toBe(false);
  expect(typedCloneFits(f, fn("f%t", [{ kind: "array", elem: F64 }, DYN], DYN), [0], ["number"])).toBe(false);
  // A void clone of a value-returning F would lose the value.
  expect(typedCloneFits(f, fn("f%t", [F64, DYN], { kind: "void" }), [0], ["number"])).toBe(false);
});

test("a class parameter fits as an instance of its class, and only where its kind says class", () => {
  const f = fn("f", [DYN, DYN], DYN), vec: IrType = { kind: "object", className: "Vec" };
  expect(typedCloneFits(f, fn("f%t", [vec, DYN], DYN), [0], ["class"])).toBe(true);
  // The clone may answer the instance where F answers it untyped.
  expect(typedCloneFits(f, fn("f%t", [vec, DYN], vec), [0], ["class"])).toBe(true);
  expect(typedCloneFits(f, fn("f%t", [vec, DYN], DYN), [0], ["number"])).toBe(false);
  expect(typedCloneFits(f, fn("f%t", [F64, DYN], DYN), [0], ["class"])).toBe(false);
});

test("the entry check of a class parameter is one subtype test, and the clone takes the instance at its class", () => {
  const vec: IrType = { kind: "object", className: "Vec" };
  const f = fn("f", [DYN, DYN], DYN), clone = fn("f%t", [vec, F64], DYN);
  const s = entryCheck(f, clone, [0, 1], ["class", "number"]) as Extract<IrFunction["body"][number], { kind: "if" }>;
  expect(s.cond).toMatchObject({ kind: "logical", op: "&&",
    left: { kind: "libCall", fn: "dyn.classInstanceOf", args: [{ localId: "p0" }, { kind: "strLit", value: "object:Vec" }] },
    right: { kind: "dynTest", test: "number", value: { localId: "p1" } } });
  expect(s.then).toMatchObject([{ kind: "return", value: { kind: "call", callee: "f%t", args: [{ kind: "dynCheck", type: vec }, { kind: "dynCheck", type: F64 }] } }]);
});

test("the entry check tests every trusted argument without converting it, and returns the clone's result as F's", () => {
  const f = fn("f", [DYN, DYN, DYN], DYN), clone = fn("f%t", [F64, DYN, STRING], F64);
  const stmt = entryCheck(f, clone, [0, 2], ["number", "string"]);
  expect(stmt.kind).toBe("if");
  const s = stmt as Extract<typeof stmt, { kind: "if" }>;
  expect(s.cond).toMatchObject({ kind: "logical", op: "&&", type: BOOL,
    left: { kind: "dynTest", test: "number", value: { localId: "p0" } }, right: { kind: "dynTest", test: "string", value: { localId: "p2" } } });
  expect(s.else_).toEqual([]);
  expect(s.then).toMatchObject([{ kind: "return", value: { kind: "dynFrom", type: DYN, value: { kind: "call", callee: "f%t",
    args: [{ kind: "dynCheck", type: F64 }, { kind: "varRef", localId: "p1" }, { kind: "dynCheck", type: STRING }] } } }]);
});

test("a call whose trusted arguments are held at their types calls the clone; any other call stays F's", () => {
  const record: TypedClone = { fn: "f", clone: "f%t", trustedAt: [0], cloneParams: [F64, DYN], fnReturn: DYN, cloneReturn: F64 };
  const typed = call("f", [boxed(num(2)), dynRef("x")]);
  const untyped = call("f", [dynRef("x"), dynRef("y")]);
  const checked = call("f", [boxed({ kind: "dynCheck", value: dynRef("x"), type: F64, loc }), dynRef("y")]);
  const caller = fn("g", [DYN, DYN], { kind: "void" }, [typed, untyped, checked].map((expr) => ({ kind: "exprStmt", expr, loc })));
  rewriteCheckedJsdocCalls([caller], new Map([["f", record]]));
  const exprs = caller.body.map((s) => (s as { expr: IrExpr }).expr);
  expect(exprs[0]).toMatchObject({ kind: "dynFrom", type: DYN, value: { kind: "call", callee: "f%t", type: F64, args: [{ kind: "numLit", value: 2 }, { kind: "varRef", localId: "x" }] } });
  expect(exprs[1]).toMatchObject({ kind: "call", callee: "f" });
  // A value checked into a number is not one the compiler holds as a number: that call keeps F's entry check.
  expect(exprs[2]).toMatchObject({ kind: "call", callee: "f" });
});
