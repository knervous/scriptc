import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../../index.js";
import type { IrModule } from "../../ir/ir.js";
import { handOver, ownedBytes } from "./owned-bytes.js";

const loc = { file: "a.ts", start: 0, end: 0 }, F32 = { kind: "bytes", elem: "f32" }, F64 = { kind: "f64" }, VOID = { kind: "void" };
const num = (value: number) => ({ kind: "numLit", value, type: F64, loc });
const ref = (localId: string) => ({ kind: "varRef", localId, type: F32, loc });
const made = () => ({ kind: "bytesNew", source: num(8), type: F32, loc });
const write = (arr: object) => ({ kind: "bytesSet", arr, index: num(0), value: num(1), loc });
const call = (callee: string, arg: object) => ({ kind: "exprStmt", expr: { kind: "call", callee, args: [arg], type: VOID, loc }, loc });
const fn = (name: string, params: string[], locals: string[], body: object[]) => ({ name, params: params.map((id) => ({ localId: id, name: id, type: F32 })), returnType: VOID,
  locals: [...params, ...locals].map((id) => ({ id, name: id, type: F32, mutable: true })), body, loc });
const module = (...functions: object[]) => ({ functions, globals: [], records: [], classes: [] }) as unknown as IrModule;
const keeper = fn("keep", ["p"], [], [{ kind: "fieldSet", obj: ref("other"), field: "data", value: ref("p"), loc }]);
const reader = fn("read", ["p"], [], [write(ref("p"))]);

test("a local that is only written, read and lent is freed; one a callee keeps is not", () => {
  const user = (name: string, callee: string) => fn(name, [], ["a"], [{ kind: "varDecl", localId: "a", init: made(), loc }, write(ref("a")), call(callee, ref("a"))]);
  const owned = ownedBytes(module(keeper, reader, user("lends", "read"), user("gives", "keep")));
  expect([...(owned.untrackedLocals.get("lends") ?? [])]).toEqual(["a"]);
  expect(owned.locals.get("gives")).toBeUndefined();
});

test("a node two copies of a loop share counts with every place it stands in", () => {
  // The copies' last place only lends the array, the first one gives it away.
  const shared = ref("a");
  const f = fn("f", [], ["a"], [{ kind: "varDecl", localId: "a", init: made(), loc }, { kind: "if", cond: num(1), then: [call("keep", shared)], else_: [write(shared)], loc }]);
  expect(ownedBytes(module(keeper, reader, f)).locals.get("f")).toBeUndefined();
});

test("a temporary in code that is shared between two copies is freed after each of them", () => {
  const temporary = made(), one = call("read", temporary), two = { ...one, expr: { ...one.expr } };
  const f = fn("f", [], [], [{ kind: "if", cond: num(1), then: [one], else_: [two], loc }]);
  const owned = ownedBytes(module(reader, f));
  expect([...owned.temporaries.values()]).toEqual([[temporary], [temporary]]);
  expect(owned.untracked.size).toBe(1);
});

test("an array read only in a record literal's field or a switch's case is used there", () => {
  const start = { kind: "varDecl", localId: "a", init: made(), loc };
  const record = fn("record", [], ["a"], [start, { kind: "return", value: { kind: "recordLit", fields: [{ name: "a", value: ref("a") }], type: { kind: "record", shapeId: "r" }, loc }, loc }]);
  const cases = fn("cases", [], ["a"], [start, { kind: "switch", disc: num(1), cases: [{ test: num(1), body: [call("keep", ref("a"))] }], loc }]);
  const owned = ownedBytes(module(keeper, reader, record, cases));
  expect(owned.locals.get("record")).toBeUndefined();
  expect(owned.locals.get("cases")).toBeUndefined();
});

// A function made of `body`, whose result has type `returnType`, and its locals by name with their types.
const giving = (name: string, returnType: object, locals: Record<string, object>, body: object[], params: string[] = []) =>
  ({ ...fn(name, params, [], body), returnType, locals: [...params.map((id) => ({ id, name: id, type: F32, mutable: true })), ...Object.entries(locals).map(([id, type]) => ({ id, name: id, type, mutable: true }))] });
const decl = (localId: string, init: object) => ({ kind: "varDecl", localId, init, loc }), back = (value: object | null) => ({ kind: "return", value, loc });
const MESH = { kind: "record", shapeId: "mesh" }, shapes = [{ id: "mesh", fields: [{ name: "a", type: F32 }, { name: "n", type: F64 }] }];
const mesh = (a: object) => ({ kind: "recordLit", fields: [{ name: "a", value: a }, { name: "n", value: num(1) }], type: MESH, loc });
const calls = (callee: string, type: object, ...args: object[]) => ({ kind: "call", callee, args, type, loc });
const use = (value: object) => ({ kind: "exprStmt", expr: calls("read", VOID, value), loc });
const withShapes = (...functions: object[]) => ({ ...module(...functions), records: shapes }) as unknown as IrModule;
const handed = (m: IrModule) => { const r = handOver(m); return { handing: [...r.handing], owned: ownedBytes(r.module, r.handing), names: r.module.functions.map((f) => f.name) }; };

test("a function's new array is handed over to a caller that only borrows it, and registered for one that keeps it", () => {
  const make = giving("make", F32, { x: F32 }, [decl("x", made()), write(ref("x")), back(ref("x"))]);
  const borrows = giving("borrows", VOID, { a: F32 }, [decl("a", calls("make", F32)), use(ref("a"))]);
  const keeps = giving("keeps", VOID, { a: F32 }, [decl("a", calls("make", F32)), call("keep", ref("a"))]);
  const { handing, owned, names } = handed(module(keeper, reader, make, borrows, keeps));
  expect(handing).toEqual(["%handing.make"]);
  expect(names).toEqual(["keep", "read", "make", "borrows", "keeps", "%handing.make"]);
  expect([...owned.untrackedLocals].map(([f, ids]) => [f, [...ids]])).toEqual([["borrows", ["a"]], ["%handing.make", ["x"]]]);
  // Only the copy leaves its array unregistered.
  expect(owned.untracked.size).toBe(1);
  expect(handed(module(keeper, reader, make, keeps)).handing).toEqual([]);
});

test("the return of one of two arrays says which may go with it", () => {
  const either = giving("either", F32, { x: F32, y: F32 }, [decl("x", made()), decl("y", made()), back({ kind: "ternary", cond: num(1), then: ref("x"), else_: ref("y"), type: F32, loc })]);
  const user = giving("user", VOID, { a: F32 }, [decl("a", calls("either", F32)), use(ref("a"))]);
  const { owned } = handed(module(reader, either, user));
  expect([...owned.moves.values()].map((m) => [...m])).toEqual([[["x", false], ["y", false]]]);
});

test("a record made for a local is freed with it, unless one of its arrays is kept", () => {
  const make = giving("make", MESH, { x: F32 }, [decl("x", made()), back(mesh(ref("x")))]);
  const field = { kind: "recordGet", obj: { kind: "varRef", localId: "r", type: MESH, loc }, shapeId: "mesh", field: "a", type: F32, loc };
  const borrows = giving("borrows", VOID, { r: MESH, p: F32 }, [decl("r", calls("make", MESH)), decl("p", field), use(ref("p"))]);
  const keeps = giving("keeps", VOID, { r: MESH }, [decl("r", calls("make", MESH)), call("keep", field)]);
  const { owned } = handed(withShapes(keeper, reader, make, borrows, keeps));
  expect([...owned.untrackedLocals].map(([f, ids]) => [f, [...ids]])).toEqual([["borrows", ["r"]], ["%handing.make", ["x"]]]);
});

test("a view keeps its array: a helper that returns one hands its argument back", () => {
  const view = (of: object) => ({ kind: "libCall", fn: "arrayBuffer.viewU8", args: [{ kind: "bytesIntrinsic", method: "buffer", receiver: of, args: [], type: { kind: "dyn" }, loc }], type: F32, loc });
  const bytesOf = giving("bytesOf", F32, {}, [back(view(ref("p")))], ["p"]);
  const lends = giving("lends", VOID, { a: F32, v: F32 }, [decl("a", made()), decl("v", calls("bytesOf", F32, ref("a"))), use(ref("v"))]);
  const outlives = giving("outlives", F32, { a: F32 }, [decl("a", made()), back(calls("bytesOf", F32, ref("a")))]);
  const temporary = giving("temporary", VOID, {}, [use(calls("bytesOf", F32, made()))]);
  const owned = ownedBytes(module(reader, bytesOf, lends, outlives, temporary));
  expect(owned.parameters.get("bytesOf")).toEqual(["returns"]);
  expect([...owned.untrackedLocals].map(([f, ids]) => [f, [...ids]])).toEqual([["lends", ["a"]]]);
  expect(owned.fresh.has("outlives")).toBe(false);
  // Freed after the call of `read`, not after the view is made.
  expect([...owned.temporaries.keys()].map((e) => (e as { callee?: string }).callee)).toEqual(["read"]);
});

const given = (id: string, value: object) => ({ kind: "assignExpr", localId: id, value, type: F32, loc });

test("a local something else writes is not freed", () => {
  const LIST = { kind: "array", elem: F32 }, list = { kind: "arrayLit", elems: [made()], type: LIST, loc };
  const f = giving("f", VOID, { a: F32 }, [decl("a", made()), { kind: "forOf", localId: "a", iterable: list, body: [use(ref("a"))], loc }]);
  expect(ownedBytes(module(reader, f)).locals.get("f")).toBeUndefined();
});

test("an array given to a local inside an expression replaces one the local held alone", () => {
  const f = giving("f", VOID, { a: F32 }, [decl("a", made()), { kind: "exprStmt", expr: given("a", made()), loc }, use(ref("a"))]);
  expect([...(ownedBytes(module(reader, f)).untrackedLocals.get("f") ?? [])]).toEqual(["a"]);
  // An operand evaluated before it still is the array that would be freed; the value given may read the old one.
  const two = fn("two", ["p", "q"], [], [write(ref("p")), write(ref("q"))]), both = (first: object, second: object) => ({ kind: "exprStmt", expr: calls("two", VOID, first, second), loc });
  const g = giving("g", VOID, { a: F32 }, [decl("a", made()), both(ref("a"), given("a", made()))]);
  expect(ownedBytes(module(two, g)).locals.get("g")).toBeUndefined();
  const copy = { kind: "bytesIntrinsic", method: "slice", receiver: ref("a"), args: [], type: F32, loc };
  const h = giving("h", VOID, { a: F32 }, [decl("a", made()), use(given("a", copy))]);
  expect([...(ownedBytes(module(reader, h)).locals.get("h") ?? [])]).toEqual(["a"]);
  // What the expression goes on with is the new array: kept there, it is not the local's alone.
  const k = giving("k", VOID, { a: F32 }, [decl("a", made()), call("keep", given("a", made()))]);
  expect(ownedBytes(module(keeper, k)).locals.get("k")).toBeUndefined();
});

/** The binary with more of its functions exported, each by its name in the name section. */
function exporting(binary: Uint8Array, wanted: Readonly<Record<string, string>>): Uint8Array {
  let at = 8;
  const u32 = (): number => { let v = 0; for (let shift = 0; ; shift += 7) { const b = binary[at++]!; v |= (b & 127) << shift; if (b < 128) return v; } };
  const text = (): string => { const n = u32(); at += n; return Buffer.from(binary.subarray(at - n, at)).toString(); };
  const leb = (v: number): number[] => (v < 128 ? [v] : [(v & 127) | 128, ...leb(v >>> 7)]);
  const sections: { id: number; from: number; start: number; end: number }[] = [], index = new Map<string, number>();
  while (at < binary.length) { const from = at, id = binary[at++]!, size = u32(); sections.push({ id, from, start: at, end: at + size }); at += size; }
  for (const s of sections.filter((x) => x.id === 0)) {
    at = s.start;
    if (text() !== "name") continue;
    while (at < s.end) {
      const kind = binary[at++]!, size = u32(), end = at + size;
      if (kind === 1) for (let n = u32(); n > 0; n--) { const i = u32(); index.set(text(), i); }
      at = end;
    }
  }
  const more = Object.entries(wanted).flatMap(([as, name]) => [...leb(as.length), ...Buffer.from(as), 0, ...leb(index.get(name)!)]);
  return Buffer.concat([binary.subarray(0, 8), ...sections.map((s) => {
    if (s.id !== 7) return binary.subarray(s.from, s.end);
    at = s.start;
    const count = leb(u32() + Object.keys(wanted).length), rest = binary.subarray(at, s.end);
    return Buffer.concat([Buffer.from([7, ...leb(count.length + rest.length + more.length), ...count]), rest, Buffer.from(more)]);
  })]);
}

// The emitter clears what it frees, so no program frees an array twice; this calls the module's own functions to do it.
test("freeing an array twice, or one the finalizer has, frees nothing the second time", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptc-owned-bytes-"));
  try {
    writeFileSync(join(dir, "main.ts"), [
      "const kept: Uint8Array[] = [];",
      "function used(n: number): number { let s = 0; for (let k = 0; k < n; k++) { const a = new Uint8Array(100); a[0] = k; s += a[0]!; } return s; }",
      "export function run(n: number): number { kept.push(new Uint8Array(100)); return used(n) + kept.length; }", ""].join("\n"));
    const out = join(dir, "main.wasm");
    const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath: out, outputKind: "wasmgc", optimization: "dev", wasmLink: { namespace: "m", exports: ["run"] } });
    expect(r.ok).toBe(true);
    writeFileSync(out, exporting(readFileSync(out), { owned: "$bytes.ownu.u8", registered: "$bytes.own.u8", free: "$bytes.freeOwned", alloc: "$mem.alloc" }));
    const { instantiateLinked } = await import("./host.js");
    const linked = await instantiateLinked(readFileSync(out), { m: {} });
    const { owned, registered, free, alloc } = (linked as unknown as { instance: { exports: Record<string, (...args: unknown[]) => unknown> } }).instance.exports as Record<string, (...args: unknown[]) => unknown>;
    const a = owned!(100, 0), b = registered!(100, 0);
    free!(a); free!(a); free!(b); free!(null);
    // Every block handed out after that is another one.
    const blocks = [alloc!(100), alloc!(100), alloc!(100), alloc!(100)];
    expect(new Set(blocks).size).toBe(4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 240000);
