import { expect, test } from "vitest";
import { callClosuresDirectly } from "./direct-closures-wasmgc.js";
import { F64, funcOf, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt } from "./ir.js";

const loc = { file: "direct.ts", start: 0, end: 0 };
const FN = funcOf([F64], F64);
const num = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: F64, loc });
const lit = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
const fnRef = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: FN, loc });
const closure = (fnName: string, captures: string[]): IrExpr => ({ kind: "closure", fnName, captures, type: FN, loc });
const callValue = (id: string, x: IrExpr): IrExpr => ({ kind: "callValue", callee: fnRef(id), args: [x], type: F64, loc });
const ret = (value: IrExpr): IrStmt => ({ kind: "return", value, loc });
const decl = (localId: string, init: IrExpr): IrStmt => ({ kind: "varDecl", localId, init, loc });
const local = (id: string, extra: Partial<IrLocal> = {}): IrLocal => ({ id, name: id.split(".")[0]!, type: F64, mutable: false, ...extra });
const param = (l: IrLocal): IrFunction["params"][number] => ({ localId: l.id, name: l.name, type: l.type });
const fn = (name: string, params: IrLocal[], locals: IrLocal[], body: IrStmt[], captures: IrLocal[] = []): IrFunction => ({
  name, params: params.map(param), returnType: F64, locals: [...captures, ...params, ...locals], body, loc, ...(captures.length ? { captures: captures.map(param) } : {}),
});
const mod = (functions: IrFunction[]): IrModule => ({ irVersion: 1, sourceFile: "direct.ts", functions, classes: [], records: [], unions: [], globals: [], entry: "main" } as unknown as IrModule);
const run = (functions: IrFunction[]): Map<string, IrFunction> => new Map(callClosuresDirectly(mod(functions), new WeakMap()).functions.map((f) => [f.name, f]));
/** The closures a function makes and the functions it calls, in order. */
const made = (f: IrFunction): string[] => {
  const out: string[] = [];
  JSON.stringify(f.body, (_, v: unknown) => {
    const n = v as { kind?: string; fnName?: string; callee?: unknown } | null;
    if (n?.kind === "closure") out.push("new " + n.fnName);
    if (n?.kind === "call") out.push(n.callee as string);
    if (n?.kind === "callValue") out.push("value");
    return v;
  });
  return out;
};
const boxed = { boxed: true as const };
const plus = (captures: IrLocal[], body: IrStmt[] = [ret({ kind: "bin", op: "+", left: num("k.0"), right: num("x.0"), type: F64, loc })]): IrFunction => fn("%plus", [local("x.0")], [], body, captures);

test("a local function that is only called takes its captured values as parameters", () => {
  const out = run([fn("main", [local("k.0", boxed)], [local("f.0", { type: FN })], [decl("f.0", closure("%plus", ["k.0"])), ret(callValue("f.0", lit(1)))]), plus([local("k.0", boxed)])]);
  const main = out.get("main")!, direct = out.get("%plus.direct")!;
  expect(made(main)).toEqual(["%plus.direct"]);
  expect(main.locals.map((l) => [l.id, l.boxed])).toEqual([["k.0", undefined]]);
  expect(direct.params.map((p) => p.localId)).toEqual(["k.0", "x.0"]);
  expect(direct.captures).toBeUndefined();
});

test("a function value read any other way stays one", () => {
  const give = fn("give", [local("f.0", { type: FN })], [], [ret(callValue("f.0", lit(2)))]);
  const main = fn("main", [local("k.0", boxed)], [local("f.0", { type: FN }), local("g.0", { type: FN })],
    [decl("f.0", closure("%plus", ["k.0"])), decl("g.0", fnRef("f.0")), ret(callValue("f.0", lit(1)))]);
  expect(made(run([main, give, plus([local("k.0", boxed)])]).get("main")!)).toEqual(["new %plus", "value"]);
});

test("a closure that writes its capture, or whose neighbour does, is left alone; a write by the function that waits in the call is not in its way", () => {
  const write = (id: string): IrStmt => ({ kind: "assign", localId: id, value: lit(5), loc });
  const main = (extra: IrStmt[] = []): IrFunction => fn("main", [local("k.0", boxed)], [local("f.0", { type: FN }), local("g.0", { type: FN })],
    [decl("f.0", closure("%plus", ["k.0"])), ...extra, ret(callValue("f.0", lit(1)))]);
  expect(made(run([main(), plus([local("k.0", boxed)], [write("k.0"), ret(num("k.0"))])]).get("main")!)).toEqual(["new %plus", "value"]);
  const other = fn("%other", [local("x.0")], [], [write("k.0"), ret(num("x.0"))], [local("k.0", boxed)]);
  expect(made(run([main([decl("g.0", closure("%other", ["k.0"]))]), plus([local("k.0", boxed)]), other]).get("main")!)).toEqual(["new %plus", "new %other", "value"]);
  expect(made(run([main([write("k.0")]), plus([local("k.0", boxed)])]).get("main")!)).toEqual(["%plus.direct"]);
});

test("a capture the body makes a closure over must keep its value for good", () => {
  const keep: IrStmt = { kind: "exprStmt", expr: { kind: "call", callee: "store", args: [closure("%inner", ["k.0"])], type: F64, loc }, loc };
  const inner = fn("%inner", [local("x.0")], [], [ret(num("k.0"))], [local("k.0", boxed)]), store = fn("store", [local("g.0", { type: FN })], [], [ret(lit(0))]);
  const main = (extra: IrStmt[]): IrFunction => fn("main", [local("k.0", boxed)], [local("f.0", { type: FN })], [decl("f.0", closure("%plus", ["k.0"])), ...extra, ret(callValue("f.0", lit(1)))]);
  const first = (extra: IrStmt[]): string | undefined => made(run([main(extra), plus([local("k.0", boxed)], [keep, ret(num("k.0"))]), inner, store]).get("main")!)[0];
  expect(first([])).toBe("%plus.direct");
  expect(first([{ kind: "assign", localId: "k.0", value: lit(5), loc }])).toBe("new %plus");
});

test("a closure passed to a function that only calls it goes to a copy; one the function keeps on a path is made on that path", () => {
  const pass = (callee: string): IrFunction => fn("main", [local("k.0", boxed)], [], [ret({ kind: "call", callee, args: [closure("%plus", ["k.0"]), lit(3)], type: F64, loc })]);
  const twice = fn("twice", [local("f.0", { type: FN }), local("n.0")], [], [ret({ kind: "bin", op: "+", left: callValue("f.0", num("n.0")), right: callValue("f.0", lit(1)), type: F64, loc })]);
  const once = run([pass("twice"), twice, plus([local("k.0", boxed)])]);
  expect(made(once.get("main")!)).toEqual(["twice.with"]);
  expect(made(once.get("twice.with")!)).toEqual(["%plus.direct", "%plus.direct"]);
  expect(made(once.get("twice")!)).toEqual(["value", "value"]);
  const keep: IrStmt = { kind: "exprStmt", expr: { kind: "call", callee: "store", args: [fnRef("f.0")], type: F64, loc }, loc };
  const some = fn("some", [local("f.0", { type: FN }), local("n.0")], [], [
    { kind: "if", cond: { kind: "bin", op: "<", left: num("n.0"), right: lit(0), type: { kind: "bool" }, loc }, then: [keep, ret(lit(0))], else_: null, loc }, ret(callValue("f.0", num("n.0")))]);
  const store = fn("store", [local("g.0", { type: FN })], [], [ret(lit(0))]);
  const kept = run([pass("some"), some, store, plus([local("k.0", boxed)])]);
  expect(made(kept.get("main")!)).toEqual(["some.with"]);
  expect(made(kept.get("some.with")!)).toEqual(["store", "new %plus", "%plus.direct"]);
  expect(kept.get("some.with")!.body[0]).toMatchObject({ kind: "if", then: [{ kind: "block", body: [{ kind: "varDecl" }, { kind: "exprStmt" }] }, { kind: "return" }] });
  // Two places that keep it would make two functions where the program made one.
  const both = fn("some", some.params.map((p) => local(p.localId, { type: p.type })), [], [keep, keep, ret(callValue("f.0", num("n.0")))]);
  expect(made(run([pass("some"), both, store, plus([local("k.0", boxed)])]).get("main")!)).toEqual(["some", "new %plus"]);
});

test("closures made after an early return capture copies declared once, before the first of them", () => {
  const push = (name: string): IrStmt => ({ kind: "exprStmt", expr: { kind: "call", callee: "store", args: [closure(name, ["k.0"])], type: F64, loc }, loc });
  const early: IrStmt = { kind: "if", cond: { kind: "bin", op: "<", left: num("k.0"), right: lit(0), type: { kind: "bool" }, loc }, then: [ret(lit(0))], else_: null, loc };
  const k = local("k.0", boxed), store = fn("store", [local("g.0", { type: FN })], [], [ret(lit(0))]), one = plus([k]), two = { ...plus([k]), name: "%two" };
  const run2 = (body: IrStmt[]): IrFunction => run([fn("main", [k], [], body), store, one, two]).get("main")!;
  const main = run2([early, push("%plus"), push("%two"), ret(num("k.0"))]);
  expect(main.body).toMatchObject([{ kind: "if" }, { kind: "block", body: [{ kind: "varDecl", localId: "k.0%kept" }, { expr: { args: [{ captures: ["k.0%kept"] }] } }, { expr: { args: [{ captures: ["k.0%kept"] }] } }, { kind: "return" }] }]);
  expect(main.locals.map((l) => [l.id, l.boxed])).toEqual([["k.0", undefined], ["k.0%kept", true]]);
  // Nothing leaves before them, or the binding changes: they stay as they were.
  expect(run2([push("%plus"), push("%two"), ret(num("k.0"))]).locals).toMatchObject([{ id: "k.0", boxed: true }]);
  expect(run2([early, push("%plus"), { kind: "assign", localId: "k.0", value: lit(1), loc }, ret(num("k.0"))]).locals).toMatchObject([{ id: "k.0", boxed: true }]);
});
