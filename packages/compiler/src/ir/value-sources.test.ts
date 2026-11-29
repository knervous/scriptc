import { expect, test } from "vitest";
import { valueSources } from "./value-sources.js";
import { DYN, funcOf, type IrExpr, type IrFunction, type IrModule, type IrStmt } from "./ir.js";

const loc = { file: "sources.js", start: 0, end: 0 };
const FN = funcOf([], DYN);
const ref = (localId: string): IrExpr => ({ kind: "varRef", localId, type: DYN, loc });
const str = (value: string): IrExpr => ({ kind: "strLit", value, type: { kind: "string" }, loc } as IrExpr);
const num = (value: number): IrExpr => ({ kind: "numLit", value, type: { kind: "f64" }, loc } as IrExpr);
const obj = (fields: Record<string, IrExpr>): IrExpr =>
  ({ kind: "dynObjLit", fields: Object.entries(fields).map(([k, value]) => ({ key: str(k), value })), type: DYN, loc } as IrExpr);
const arr = (): IrExpr => ({ kind: "dynArrLit", elems: [], type: DYN, loc } as IrExpr);
const closure = (fnName: string): IrExpr => ({ kind: "dynFrom", value: { kind: "closure", fnName, captures: [], type: FN, loc }, type: DYN, loc } as IrExpr);
const call = (callee: string, args: IrExpr[]): IrExpr => ({ kind: "call", callee, args, type: DYN, loc } as IrExpr);
const invoke = (recv: IrExpr, method: string, args: IrExpr[]): IrExpr => ({ kind: "dynInvoke", recv, method, calleeName: method, args, type: DYN, loc } as IrExpr);
const decl = (localId: string, init: IrExpr): IrStmt => ({ kind: "varDecl", localId, init, loc } as IrStmt);
const stmt = (expr: IrExpr): IrStmt => ({ kind: "exprStmt", expr, loc } as IrStmt);
const ret = (value: IrExpr): IrStmt => ({ kind: "return", value, loc } as IrStmt);
const fn = (name: string, params: string[], body: IrStmt[]): IrFunction => ({
  name, params: params.map((id) => ({ localId: id, name: id, type: DYN })), returnType: DYN,
  locals: [], body, loc,
} as unknown as IrFunction);
const mod = (functions: IrFunction[]): IrModule =>
  ({ irVersion: 1, sourceFile: "sources.js", functions, classes: [], records: [], unions: [], globals: [], entry: "main" } as unknown as IrModule);
/** A dispatcher of the kind the lowering emits for `recv.<method>(arg)` on an untyped receiver. */
const dispatcher = (name: string, method: string): IrFunction =>
  fn(name, ["p.0", "p.1", "p.calleeName"], [ret(invoke(ref("p.0"), method, [ref("p.1")]))]);
/** The varRef of a function's first parameter as some expression in its body reads it. */
const firstParam = (m: IrModule, name: string): [string, IrExpr] => [name, ref(m.functions.find((f) => f.name === name)!.params[0]!.localId)];

test("a sort callback's parameter comes from the elements pushed through a method dispatcher", () => {
  // const list = []; list.push({ id: 1, z: 2 }); other.push({ q: 1 }); list.sort(byZ)  (pushes and sort through dispatchers)
  const m = mod([
    dispatcher("%dyn.class.protoCall.push", "push"),
    dispatcher("%dyn.class.protoCall.sort", "sort"),
    fn("byZ", ["a", "b"], [ret(num(0))]),
    fn("main", [], [
      decl("list", arr()),
      decl("other", arr()),
      stmt(call("%dyn.class.protoCall.push", [ref("list"), obj({ id: num(1), z: num(2) }), str("list.push")])),
      stmt(call("%dyn.class.protoCall.push", [ref("other"), obj({ q: num(1) }), str("other.push")])),
      stmt(call("%dyn.class.protoCall.sort", [ref("list"), closure("byZ"), str("list.sort")])),
    ]),
  ]);
  const vs = valueSources(m);
  const got = [...vs.of(...firstParam(m, "byZ"))];
  expect(got).toHaveLength(1);
  expect(vs.literal(got[0]!)?.fields?.map((f) => (f.key as IrExpr & { value: string }).value)).toEqual(["id", "z"]);
});

test("a field read sees only the writes through receivers that can be its object", () => {
  // const a = { x: {} }, b = { x: [] }; b.x = []; return a.x  (writes through dispatchers that set key x)
  const write = fn("%dyn.class.property.setX", ["p.0", "p.1"], [stmt({ kind: "libCall", fn: "dyn.keySet", args: [ref("p.0"), str("x"), ref("p.1")], type: DYN, loc } as IrExpr)]);
  const read = fn("%dyn.class.property.getX", ["p.0"], [ret({ kind: "dynKeyGet", obj: ref("p.0"), key: str("x"), type: DYN, loc } as unknown as IrExpr)]);
  const readA = call("%dyn.class.property.getX", [ref("a")]);
  const m = mod([write, read, fn("main", [], [
    decl("a", obj({ x: obj({}) })),
    decl("b", obj({ x: arr() })),
    stmt(call("%dyn.class.property.setX", [ref("b"), arr()])),
    ret(readA),
  ])]);
  const got = [...valueSources(m).of("main", readA)];
  expect(got).toHaveLength(1);
  expect(got[0]).toMatch(/^lit:/);
});

test("a parameter of a function nothing calls may hold anything", () => {
  const m = mod([fn("handler", ["e"], [ret(ref("e"))]), fn("main", [], [ret(num(0))])]);
  expect([...valueSources(m).of(...firstParam(m, "handler"))]).toEqual(["U"]);
});

test("a long chain of definitions needs no stack", () => {
  const body: IrStmt[] = [decl("v0", obj({ k: num(0) }))];
  for (let i = 1; i < 50_000; i++) body.push(decl(`v${i}`, ref(`v${i - 1}`)));
  const last = ref("v49999");
  body.push(ret(last));
  const vs = valueSources(mod([fn("main", [], body)]));
  expect([...vs.of("main", last)]).toHaveLength(1);
  expect(vs.stats().cut).toBe(false);
});

test("a weak map's get gives the values its set stored", () => {
  // const cache = new WeakMap(); cache.set(key, { a: 1 }); return cache.get(key)  (through method dispatchers)
  const get = call("%dyn.class.protoCall.get", [ref("cache"), ref("key"), str("cache.get")]);
  const m = mod([
    dispatcher("%dyn.class.protoCall.get", "get"),
    fn("%dyn.class.protoCall.set", ["p.0", "p.1", "p.2", "p.calleeName"], [ret(invoke(ref("p.0"), "set", [ref("p.1"), ref("p.2")]))]),
    fn("main", [], [
      decl("cache", { kind: "libCall", fn: "weakMap.new", args: [], type: DYN, loc } as IrExpr),
      decl("key", obj({})),
      stmt(call("%dyn.class.protoCall.set", [ref("cache"), ref("key"), obj({ a: num(1) }), str("cache.set")])),
      ret(get),
    ]),
  ]);
  const vs = valueSources(m), got = [...vs.of("main", get)].sort();
  expect(got).toHaveLength(2);
  expect(got).toContain("undef");
  expect(vs.literal(got.find((s) => s.startsWith("lit:"))!)?.fields?.map((f) => (f.key as IrExpr & { value: string }).value)).toEqual(["a"]);
});

test("a constructed object's field is its constructor's write through this, unless an unknown key reaches it", () => {
  // class Box { constructor() { this.items = []; } }  const b = new Box(); b.items  (and Object.assign(b2, src) on another)
  const ctor = fn("%%C.Box.constructor", ["this.0"], [{ kind: "fieldSet", obj: ref("this.0"), className: "%C.Box", field: "items", value: arr(), loc } as unknown as IrStmt]);
  const read = (local: string): IrExpr => ({ kind: "fieldGet", obj: ref(local), className: "%C.Box", field: "items", type: DYN, loc } as unknown as IrExpr);
  const ra = read("b"), rb = read("b2");
  const m = mod([ctor, fn("main", [], [
    decl("b", { kind: "new", className: "%C.Box", args: [], type: DYN, loc } as unknown as IrExpr),
    decl("b2", { kind: "new", className: "%C.Other", args: [], type: DYN, loc } as unknown as IrExpr),
    stmt({ kind: "libCall", fn: "dyn.assign", args: [ref("b2"), obj({})], type: DYN, loc } as IrExpr),
    stmt(ra), ret(rb),
  ])]);
  (m as unknown as { classes: unknown[] }).classes = [{ name: "%C.Box", fields: [] }, { name: "%C.Other", base: "%C.Box", fields: [] }];
  const vs = valueSources(m);
  expect([...vs.of("main", ra)]).toEqual([expect.stringMatching(/^arr:/)]);
  expect([...vs.of("main", rb)]).toContain("U");
});
