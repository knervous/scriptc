import { describe, expect, test } from "vitest";
import type { IrExpr, IrFunction, IrModule, IrStmt } from "./ir.js";
import { dispatcherCloneName, NUMBER_CLONE_SUFFIX, planNumberClones } from "./number-clones-wasmgc.js";

const loc = { file: "t.js", start: 0, end: 0 };
const DYN = { kind: "dyn" } as const, F64 = { kind: "f64" } as const, OBJ = { kind: "object", className: "C" } as const, VOID = { kind: "void" } as const;
const ref = (localId: string, type: IrExpr["type"]): IrExpr => ({ kind: "varRef", localId, type, loc } as IrExpr);
const method = (body: IrStmt[], extra: Partial<IrFunction> = {}): IrFunction => ({
  name: "%C.set", params: [{ localId: "this.0", name: "this", type: OBJ }, { localId: "x.0", name: "x", type: DYN }, { localId: "k.0", name: "k", type: DYN }],
  returnType: VOID, loc, paramModes: ["required", "required"], tier: "dynamic",
  locals: [{ id: "this.0", name: "this", type: OBJ, mutable: false }, { id: "x.0", name: "x", type: DYN, mutable: true }, { id: "k.0", name: "k", type: DYN, mutable: true }],
  body, ...extra,
} as IrFunction);
const store: IrStmt = { kind: "fieldSet", obj: ref("this.0", OBJ), className: "C", field: "_x", value: ref("x.0", DYN), loc } as IrStmt;
const caller = (args: IrExpr[]): IrFunction => ({
  name: "run", params: [{ localId: "v.0", name: "v", type: DYN }], returnType: VOID, loc,
  locals: [{ id: "v.0", name: "v", type: DYN, mutable: false }, { id: "c.0", name: "c", type: OBJ, mutable: false }],
  body: [{ kind: "exprStmt", expr: { kind: "call", callee: "%C.set", args: [ref("c.0", OBJ), ...args], type: VOID, loc }, loc } as IrStmt],
} as IrFunction);
const module = (fns: IrFunction[]): IrModule => ({ functions: fns, classes: [], entry: "%main" } as unknown as IrModule);

describe("number clones", () => {
  test("a field-stored dyn parameter gets an f64 clone, and the call tests the argument at run time", () => {
    const out = planNumberClones(module([method([store]), caller([ref("v.0", DYN), ref("v.0", DYN)])]));
    const clone = out.functions.find(f => f.name === "%C.set" + NUMBER_CLONE_SUFFIX)!;
    expect(clone.params.map(p => p.type.kind)).toEqual(["object", "f64", "dyn"]);
    const s = JSON.stringify(clone.body);
    expect(s).toContain('"kind":"dynFrom","value":{"kind":"varRef","localId":"x.0","type":{"kind":"f64"}');
    const run = JSON.stringify(out.functions.find(f => f.name === "run")!.body);
    expect(run).toContain('"test":"number"');
    expect(run).toContain(`"callee":"%C.set${NUMBER_CLONE_SUFFIX}"`);
    expect(run).toContain('"callee":"%C.set"');
    // the unselected parameter k is passed as it is to both
    expect((run.match(/"test":"number"/g) ?? []).length).toBe(1);
  });
  test("an argument held as an f64 calls the clone with no test", () => {
    const boxed: IrExpr = { kind: "dynFrom", value: { kind: "numLit", value: 2, type: F64, loc }, type: DYN, loc } as IrExpr;
    const out = planNumberClones(module([method([store]), caller([boxed, ref("v.0", DYN)])]));
    const run = JSON.stringify(out.functions.find(f => f.name === "run")!.body);
    expect(run).not.toContain('"test":"number"');
    expect(run).toContain(`"callee":"%C.set${NUMBER_CLONE_SUFFIX}"`);
  });
  test("a parameter that is written, or a function with a rest parameter, is left alone", () => {
    const write: IrStmt = { kind: "assign", localId: "x.0", value: ref("k.0", DYN), loc } as IrStmt;
    const m1 = module([method([write, store]), caller([ref("v.0", DYN), ref("v.0", DYN)])]);
    expect(planNumberClones(m1)).toBe(m1);
    const m2 = module([method([store], { paramModes: ["required", "rest"] } as Partial<IrFunction>), caller([ref("v.0", DYN), ref("v.0", DYN)])]);
    expect(planNumberClones(m2)).toBe(m2);
  });
});

describe("closure clones", () => {
  const cap = (localId: string) => ({ localId, name: localId, type: DYN });
  // `apply(x, y)` storing x into the captured `ex` and copying y into a local only a checked conversion reads.
  const apply = (body: IrStmt[]): IrFunction => ({
    name: "%fn.apply", tier: "dynamic", params: [{ localId: "x.0", name: "x", type: DYN }, { localId: "y.0", name: "y", type: DYN }],
    paramModes: ["required", "required"], returnType: VOID, loc, captures: [cap("ex.0")],
    locals: [{ id: "x.0", name: "x", type: DYN, mutable: true }, { id: "y.0", name: "y", type: DYN, mutable: true }, { id: "ry.0", name: "ry", type: DYN, mutable: false }],
    body,
  } as unknown as IrFunction);
  const caller = (args: IrExpr[]): IrFunction => ({
    name: "run", params: [], returnType: VOID, loc, locals: [{ id: "f.0", name: "f", type: DYN, mutable: false }],
    body: [{ kind: "exprStmt", expr: { kind: "dynCall", callee: ref("f.0", DYN), calleeName: "f", knownTarget: "%fn.apply", args, type: DYN, loc }, loc } as IrStmt],
  } as unknown as IrFunction);
  const storeEx: IrStmt = { kind: "assign", localId: "ex.0", value: ref("x.0", DYN), loc } as IrStmt;
  const copyY: IrStmt = { kind: "varDecl", localId: "ry.0", init: ref("y.0", DYN), loc } as IrStmt;
  const useRy: IrStmt = { kind: "exprStmt", expr: { kind: "dynCheck", value: ref("ry.0", DYN), type: F64, loc }, loc } as IrStmt;
  const n = (v: number): IrExpr => ({ kind: "dynFrom", value: { kind: "numLit", value: v, type: F64, loc }, type: DYN, loc } as IrExpr);

  test("a known-target closure gets a clone over the same captures, its copies of a selected parameter retyped", () => {
    const input = module([apply([storeEx, copyY, useRy]), caller([n(1), n(2)])]);
    const out = planNumberClones(input);
    const clone = out.functions.find(f => f.name === "%fn.apply" + NUMBER_CLONE_SUFFIX)!;
    expect(clone.params.map(p => p.type.kind)).toEqual(["f64", "f64"]);
    expect(clone.captures).toEqual(apply([]).captures);
    expect(clone.locals.find(l => l.id === "ry.0")!.type.kind).toBe("f64");
    const s = JSON.stringify(clone.body);
    expect(s).toContain('"kind":"assign","localId":"ex.0","value":{"kind":"dynFrom","value":{"kind":"varRef","localId":"x.0","type":{"kind":"f64"}');
    // The checked conversion of the copy is the number itself.
    expect(s).not.toContain('"kind":"dynCheck"');
    // Call sites are the backend's: the caller is unchanged.
    expect(out.functions.find(f => f.name === "run")).toBe(input.functions[1]);
  });
  test("a parameter read anywhere else is not selected; a closure that creates closures is not cloned", () => {
    const escape: IrStmt = { kind: "return", value: ref("y.0", DYN), loc } as IrStmt;
    const out = planNumberClones(module([apply([storeEx, escape]), caller([n(1), n(2)])]));
    expect(out.functions.find(f => f.name === "%fn.apply" + NUMBER_CLONE_SUFFIX)!.params.map(p => p.type.kind)).toEqual(["f64", "dyn"]);
    const nested: IrStmt = { kind: "exprStmt", expr: { kind: "closure", fnName: "%fn.inner", captures: ["ex.0"], type: { kind: "func", params: [], ret: VOID }, loc }, loc } as IrStmt;
    const m2 = module([apply([storeEx, nested]), caller([n(1), n(2)])]);
    expect(planNumberClones(m2).functions.some(f => f.name.endsWith(NUMBER_CLONE_SUFFIX))).toBe(false);
  });
});

describe("dispatcher clones", () => {
  const disp = (name: string, body: IrStmt[]): IrFunction => ({
    name, params: [{ localId: "p.0", name: "p", type: DYN }, { localId: "p.1", name: "p", type: DYN }], paramModes: ["required", "required"], returnType: VOID, loc,
    locals: [{ id: "p.0", name: "p", type: DYN, mutable: false }, { id: "p.1", name: "p", type: DYN, mutable: false }], body,
  } as unknown as IrFunction);
  const keySet: IrStmt = { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet", args: [ref("p.0", DYN), { kind: "strLit", value: "x", type: { kind: "string" }, loc }, ref("p.1", DYN)], type: VOID, loc }, loc } as IrStmt;
  const member: IrStmt = { kind: "exprStmt", expr: { kind: "call", callee: "%dyn.class.member.m", args: [ref("p.0", DYN), ref("p.1", DYN)], type: VOID, loc }, loc } as IrStmt;
  const toMethod: IrStmt = { kind: "exprStmt", expr: { kind: "call", callee: "%C.set", args: [{ kind: "dynCheck", value: ref("p.0", DYN), type: OBJ, loc } as IrExpr, ref("p.1", DYN), ref("p.0", DYN)], type: VOID, loc }, loc } as IrStmt;
  const frame = (value: IrExpr): IrFunction => ({
    name: "frame", params: [], returnType: VOID, loc, locals: [{ id: "o.0", name: "o", type: DYN, mutable: false }],
    body: [{ kind: "exprStmt", expr: { kind: "call", callee: "%dyn.class.property.x", args: [ref("o.0", DYN), value], type: VOID, loc }, loc } as IrStmt],
  } as unknown as IrFunction);
  const fns = (value: IrExpr) => [disp("%dyn.class.property.x", [member, keySet]), disp("%dyn.class.member.m", [toMethod]),
    method([store]), frame(value)];

  test("a number the caller holds as an f64 gets the dispatchers' clones, down to the setter's", () => {
    const num: IrExpr = { kind: "dynFrom", value: { kind: "numLit", value: 3, type: F64, loc }, type: DYN, loc } as IrExpr;
    const out = planNumberClones(module(fns(num)));
    const by = new Map(out.functions.map(f => [f.name, f]));
    // The call stays the dispatcher's: the backend picks the clone after its own dispatcher fast paths.
    expect(JSON.stringify(by.get("frame")!.body)).not.toContain(`"callee":"${dispatcherCloneName("%dyn.class.property.x")}"`);
    expect(by.get(dispatcherCloneName("%dyn.class.property.x"))!.params.map(p => p.type.kind)).toEqual(["dyn", "f64"]);
    expect(JSON.stringify(by.get(dispatcherCloneName("%dyn.class.property.x"))!.body)).toContain(`"callee":"${dispatcherCloneName("%dyn.class.member.m")}"`);
    expect(JSON.stringify(by.get(dispatcherCloneName("%dyn.class.member.m"))!.body)).toContain(`"callee":"%C.set${NUMBER_CLONE_SUFFIX}"`);
  });
  test("a dyn argument keeps the dispatcher (no clone, no test)", () => {
    const out = planNumberClones(module(fns(ref("o.0", DYN))));
    expect(out.functions.some(f => f.name.startsWith("%num."))).toBe(false);
  });
});
