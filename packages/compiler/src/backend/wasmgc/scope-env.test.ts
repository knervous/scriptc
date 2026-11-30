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

// `function main() { let x = 0; const f = () => { let y = 0; const g = () => { y = x; }; }; }`: g captures f's
// local and f's own capture.
const mainFn: IrFunction = {
  name: "main", params: [], returnType: VOID, loc,
  locals: [{ id: "x.0", name: "x", type: DYN, mutable: true, boxed: true }, { id: "f.0", name: "f", type: DYN, mutable: false }],
  body: [
    { kind: "varDecl", localId: "x.0", init: num(0), loc },
    { kind: "varDecl", localId: "f.0", init: { kind: "closure", fnName: "%fn.f", captures: ["x.0"], type: fnType, loc }, loc },
  ] as IrStmt[],
} as unknown as IrFunction;
const fFn: IrFunction = {
  name: "%fn.f", params: [], returnType: VOID, loc, captures: [{ localId: "x.0", name: "x", type: DYN }],
  locals: [{ id: "y.0", name: "y", type: DYN, mutable: true, boxed: true }, { id: "g.0", name: "g", type: DYN, mutable: false }],
  body: [
    { kind: "varDecl", localId: "y.0", init: num(0), loc },
    { kind: "varDecl", localId: "g.0", init: { kind: "closure", fnName: "%fn.g", captures: ["y.0", "x.0"], type: fnType, loc }, loc },
  ] as IrStmt[],
} as unknown as IrFunction;
const gFn: IrFunction = {
  name: "%fn.g", params: [], returnType: VOID, loc,
  captures: [{ localId: "y.0", name: "y", type: DYN }, { localId: "x.0", name: "x", type: DYN }],
  locals: [], body: [{ kind: "assign", localId: "y.0", value: ref("x.0", DYN), loc }] as IrStmt[],
} as unknown as IrFunction;

describe("scope environments: chained scopes (off with SCRIPTC_NO_WASMGC_SHARED_ENVS)", () => {
  const fns = [mainFn, fFn, gFn];
  const byName = new Map(fns.map(f => [f.name, f]));
  const withShared = <T>(on: boolean, body: () => T): T => {
    const before = process.env["SCRIPTC_NO_WASMGC_SHARED_ENVS"];
    if (on) delete process.env["SCRIPTC_NO_WASMGC_SHARED_ENVS"]; else process.env["SCRIPTC_NO_WASMGC_SHARED_ENVS"] = "1";
    try { return body(); } finally { if (before === undefined) delete process.env["SCRIPTC_NO_WASMGC_SHARED_ENVS"]; else process.env["SCRIPTC_NO_WASMGC_SHARED_ENVS"] = before; }
  };
  test("off: single captures stay cells and g has an environment struct of two carriers", () => {
    const out = withShared(false, () => scopeEnvironments(fns, byName));
    expect(out.groups).toEqual([]);
    const g = out.layouts.get("%fn.g")!;
    expect(g.direct).toBe(false);
    expect(g.chain).toBeUndefined();
  });
  test("on: g runs on f's scope struct, which links to f's root (main's cell: no closure runs on main's scope)", () => {
    const out = withShared(true, () => scopeEnvironments(fns, byName));
    expect(out.groups.find(x => x.fn === "main")).toBeUndefined();
    const fGroup = out.groups.find(x => x.fn === "%fn.f")!;
    expect(fGroup.members).toEqual(["y.0"]);
    expect(fGroup.up).toEqual({ kind: "box", type: DYN });
    expect(fGroup.key).toContain(";up:");
    expect(out.layouts.get("%fn.f")!.direct).toBe(true);
    const g = out.layouts.get("%fn.g")!;
    expect(g.chain?.root).toEqual({ kind: "group", group: fGroup });
    expect(g.chain?.creator).toBe("%fn.f");
    // y: the root itself; x: through `up`, then f's one carrier (its root).
    expect(g.chain?.paths).toEqual([[], [{ kind: "up", group: fGroup }]]);
  });
});
