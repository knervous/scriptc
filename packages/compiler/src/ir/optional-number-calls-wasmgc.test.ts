import { expect, test } from "vitest";
import { F64, funcOf, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt, type IrType } from "./ir.js";
import { passOptionalNumbers } from "./optional-number-calls-wasmgc.js";

const loc = { file: "optional.ts", start: 0, end: 0 };
const OPT: IrType = { kind: "union", unionId: "u" }, UNDEF: IrType = { kind: "undefinedT" }, C: IrType = { kind: "object", className: "C" }, VOID: IrType = { kind: "void" };
const ref = (localId: string, type: IrType): IrExpr => ({ kind: "varRef", localId, type, loc });
const lit = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
const some = (value: IrExpr): IrExpr => ({ kind: "unionWrap", unionId: "u", tag: 0, value, type: OPT, loc });
const none: IrExpr = { kind: "unionWrap", unionId: "u", tag: 1, value: { kind: "unitLit", unit: "undefined", type: UNDEF, loc }, type: OPT, loc };
const call = (callee: string, args: IrExpr[], type: IrType): IrExpr => ({ kind: "call", callee, args, type, loc });
const ret = (value: IrExpr | null): IrStmt => ({ kind: "return", value, loc });
const run = (e: IrExpr): IrStmt => ({ kind: "exprStmt", expr: e, loc });
const fn = (name: string, params: [string, IrType][], returnType: IrType, body: IrStmt[], extra: Partial<IrFunction> = {}): IrFunction => ({
  name, params: params.map(([localId, type]) => ({ localId, name: localId, type })), returnType, body, loc,
  locals: params.map(([id, type]): IrLocal => ({ id, name: id, type, mutable: true })), ...extra });
const mod = (functions: IrFunction[], classes: unknown[] = []): IrModule => ({ irVersion: 1, sourceFile: "optional.ts", functions, classes, records: [], globals: [], entry: "main",
  unions: [{ id: "u", arms: [F64, UNDEF] }, { id: "w", arms: [F64, { kind: "string" }, UNDEF] }] } as unknown as IrModule);
const after = (functions: IrFunction[], classes?: unknown[], exported?: string[]): Map<string, IrFunction> => new Map(passOptionalNumbers(mod(functions, classes), exported).functions.map((f) => [f.name, f]));
const sig = (f: IrFunction | undefined): string => f === undefined ? "none" : `${f.params.map((p) => p.type.kind).join()}:${f.returnType.kind}`;

test("a function only direct calls name takes and answers doubles", () => {
  const f = fn("f", [["x", OPT], ["k", F64]], OPT, [ret(ref("x", OPT))]);
  const out = after([fn("main", [], VOID, [run(call("f", [some(lit(2)), lit(1)], OPT)), run(call("g", [call("f", [none, lit(1)], OPT)], VOID))]), f, fn("g", [["y", OPT]], VOID, [])]);
  expect(sig(out.get("f"))).toBe("f64,f64:f64");
  const [first, second] = out.get("main")!.body as (IrStmt & { kind: "exprStmt" })[];
  // The number itself, an answer nobody reads left a double, and an answer passed on without a union between.
  expect(first!.expr).toMatchObject({ kind: "call", callee: "f", type: F64, args: [{ kind: "numLit", value: 2 }, { kind: "numLit" }] });
  expect(second!.expr).toMatchObject({ kind: "call", callee: "g", args: [{ kind: "call", callee: "f", type: F64, args: [{ kind: "unionNarrow", value: { tag: 1 } }, {}] }] });
  // Inside, the parameter's binding is made from the double, and the body cannot fall off its end with a number.
  expect(out.get("f")!.body).toMatchObject([{ kind: "varDecl", localId: "x", init: { kind: "unionWrap", tag: 0, value: { localId: "x%n" } } }, { kind: "return", value: { kind: "unionNarrow" } }, { kind: "return", value: { kind: "unionNarrow", value: { tag: 1 } } }]);
});

test("a function something else reaches keeps its signature and calls the changed one", () => {
  const body = [ret(ref("x", OPT))], FN = funcOf([OPT], OPT), value: IrExpr = { kind: "closure", fnName: "f", captures: [], type: FN, loc };
  const main = fn("main", [], VOID, [run(value), run(call("f", [none], OPT)), run(call("%C.m", [ref("c", C), none], VOID)), run(call("h", [none], VOID))]);
  const out = after([main, fn("f", [["x", OPT]], OPT, body), fn("%C.m", [["this", C], ["x", OPT]], VOID, []), fn("h", [["x", OPT]], VOID, [])], [{ name: "C", fields: [], methods: ["m"] }], ["h"]);
  for (const [name, before, now] of [["f", "union:union", "f64:f64"], ["%C.m", "object,union:void", "object,f64:void"], ["h", "union:void", "f64:void"]] as const) {
    expect([sig(out.get(name)), sig(out.get(name + "$opt"))]).toEqual([before, now]);
    expect(JSON.stringify(out.get(name)!.body)).toContain(`"callee":"${name}$opt"`);
  }
  expect(out.get("main")!.body.slice(1).map((s) => (s as { expr: { callee: string } }).expr.callee)).toEqual(["f$opt", "%C.m$opt", "h$opt"]);
});

test("constructors change in place, all or none; other unions, async functions and closures' bodies do not change", () => {
  const classes = [{ name: "C", fields: [], methods: [] }, { name: "D", base: "C", fields: [], methods: [] }];
  const ctor = (name: string, body: IrStmt[] = []): IrFunction => fn(`%${name}.constructor`, [["this", C], ["x", OPT]], VOID, body);
  const make: IrExpr = { kind: "new", className: "D", args: [some(lit(3))], type: C, loc };
  const main = (extra: IrStmt[] = []): IrFunction => fn("main", [], VOID, [run(make), ...extra]);
  const out = after([main(), ctor("C"), ctor("D", [run(call("%C.constructor", [ref("this", C), ref("x", OPT)], VOID))])], classes);
  expect([sig(out.get("%C.constructor")), sig(out.get("%D.constructor"))]).toEqual(["object,f64:void", "object,f64:void"]);
  expect(out.get("main")!.body).toMatchObject([{ expr: { kind: "new", args: [{ kind: "numLit", value: 3 }] } }]);
  const named: IrExpr = { kind: "closure", fnName: "%C.constructor", captures: [], type: funcOf([OPT], VOID), loc };
  expect(sig(after([main([run(named)]), ctor("C"), ctor("D")], classes).get("%D.constructor"))).toBe("object,union:void");
  const W: IrType = { kind: "union", unionId: "w" };
  const kept = [fn("a", [["x", OPT]], OPT, [], { async: true }), fn("b", [["x", W]], VOID, []), fn("%fn.1", [["x", OPT]], VOID, [], { captures: [{ localId: "c", name: "c", type: F64 }] }), fn("%arr.idxOr.1", [["x", OPT]], OPT, [])];
  const same = after([fn("main", [], VOID, []), ...kept]);
  for (const f of kept) expect(sig(same.get(f.name))).toBe(sig(f));
});
