import { describe, expect, test } from "vitest";
import type { IrExpr, IrFunction, IrStmt } from "../../ir/ir.js";
import { scopeEnvironments } from "./scope-env.js";

const loc = { file: "t.js", start: 0, end: 0 };
const DYN = { kind: "dyn" } as const, F64 = { kind: "f64" } as const, VOID = { kind: "void" } as const;
const ref = (localId: string, type: IrExpr["type"]): IrExpr => ({ kind: "varRef", localId, type, loc } as IrExpr);
const num = (v: number): IrExpr => ({ kind: "dynFrom", value: { kind: "numLit", value: v, type: F64, loc }, type: DYN, loc } as IrExpr);
const fnType = { kind: "func", params: [DYN], ret: VOID } as const;

// `function owner() { let a = 0; let b = 0; const set = (x) => { a = x; }; }`, and set's number clone.
const owner: IrFunction = {
  name: "owner", params: [], returnType: VOID, loc,
  locals: ["a.0", "b.0", "set.0"].map(id => ({ id, name: id, type: DYN, mutable: true, boxed: id !== "set.0" })),
  body: [
    { kind: "varDecl", localId: "a.0", init: num(0), loc },
    { kind: "varDecl", localId: "b.0", init: ref("a.0", DYN), loc },
    { kind: "varDecl", localId: "set.0", init: { kind: "closure", fnName: "%fn.set", captures: ["a.0", "b.0"], type: fnType, loc }, loc },
  ] as IrStmt[],
} as unknown as IrFunction;
const setter = (name: string, x: IrExpr["type"]): IrFunction => ({
  name, params: [{ localId: "x.0", name: "x", type: x }], returnType: VOID, loc,
  captures: [{ localId: "a.0", name: "a", type: DYN }, { localId: "b.0", name: "b", type: DYN }],
  locals: [{ id: "x.0", name: "x", type: x, mutable: true }],
  body: [{ kind: "assign", localId: "b.0", value: x.kind === "f64" ? { kind: "dynFrom", value: ref("x.0", F64), type: DYN, loc } : ref("x.0", DYN), loc }] as IrStmt[],
} as unknown as IrFunction);

describe("scope environments: number shadows and clones", () => {
  const fns = [owner, setter("%fn.set", DYN), setter("%fn.set%num", F64)];
  const byName = new Map(fns.map(f => [f.name, f]));
  test("a captured binding some write gives an f64 gets companions after the members", () => {
    const out = scopeEnvironments(fns, byName, undefined, true);
    const g = out.groups[0]!;
    expect(g.members).toEqual(["a.0", "b.0"]);
    // a: its declaration is a number; b: the clone's write is.
    expect([...g.shadows!.entries()]).toEqual([[0, { num: 2, st: 3 }], [1, { num: 4, st: 5 }]]);
    expect(g.types.map(t => t.kind)).toEqual(["dyn", "dyn", "f64", "bool", "f64", "bool"]);
    expect(out.layouts.get("%fn.set%num")).toBe(out.layouts.get("%fn.set"));
  });
  test("without number shadows the layout is unchanged", () => {
    const out = scopeEnvironments(fns, byName, undefined, false);
    expect(out.groups[0]!.shadows).toBeUndefined();
    expect(out.groups[0]!.types.length).toBe(2);
  });
});
