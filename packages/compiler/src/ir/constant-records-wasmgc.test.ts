import { expect, test } from "vitest";
import { foldConstantRecords } from "./constant-globals-wasmgc.js";
import { F64, STRING, type IrExpr, type IrFunction, type IrGlobal, type IrModule, type IrStmt, type IrType } from "./ir.js";

const loc = { file: "records.ts", start: 0, end: 0 }, OP: IrType = { kind: "record", shapeId: "r" };
const num = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
const op: IrExpr = { kind: "varRef", localId: "op", type: OP, loc };
const get = (field: string, type: IrType = F64): IrExpr => ({ kind: "recordGet", obj: { ...op } as IrExpr, shapeId: "r", field, type, loc });
const literal: IrExpr = { kind: "recordLit", fields: [{ name: "a", value: num(41) }, { name: "b", value: { kind: "strLit", value: "text", type: STRING, loc } }, { name: "c", value: { kind: "call", callee: "f", args: [], type: F64, loc } }], type: OP, loc };
const store: IrStmt = { kind: "assign", localId: "op", value: literal, loc };
const run = (expr: IrExpr): IrStmt => ({ kind: "exprStmt", expr, loc });
const fn = (name: string, body: IrStmt[]): IrFunction => ({ name, params: [], returnType: { kind: "void" }, body, locals: [], loc });
const mod = (functions: IrFunction[], global: Partial<IrGlobal> = {}, more: Record<string, unknown> = {}): IrModule => ({ irVersion: 1, sourceFile: "records.ts", functions, entry: "main",
  globals: [{ id: "op", name: "op", type: OP, mutable: false, ...global }], ...more }) as unknown as IrModule;
const reads = [run(get("a")), run(get("b", STRING)), run(get("c"))];
/** What the reads in `f` became. */
const kinds = (m: IrModule): string[] => (foldConstantRecords(m).functions.find((f) => f.name === "f")!.body.slice(0, 3) as (IrStmt & { kind: "exprStmt" })[]).map((s) => s.expr.kind);

test("fields of a constant object nothing else touches read as their literals", () => {
  expect(kinds(mod([fn("main", [store]), fn("f", reads)]))).toEqual(["numLit", "strLit", "recordGet"]);
  // Reads by key leave the object as it is.
  expect(kinds(mod([fn("main", [store]), fn("f", [...reads, run({ kind: "recordKeyGet", obj: { ...op }, shapeId: "r", key: num(0), type: F64, loc } as unknown as IrExpr)])]))).toEqual(["numLit", "strLit", "recordGet"]);
});

test("an object that anything may write, replace, name elsewhere or read too early is read as it stands", () => {
  const kept = ["recordGet", "recordGet", "recordGet"], main = fn("main", [store]);
  expect(kinds(mod([main, fn("f", [...reads, run({ kind: "call", callee: "g", args: [{ ...op } as IrExpr], type: F64, loc })])]))).toEqual(kept);
  expect(kinds(mod([main, fn("f", [...reads, { kind: "recordSet", obj: { ...op } as IrExpr, shapeId: "r", field: "a", value: num(1), loc }])]))).toEqual(kept);
  expect(kinds(mod([fn("main", [store, store]), fn("f", reads)]))).toEqual(kept);
  expect(kinds(mod([main, fn("f", reads)], { mutable: true }))).toEqual(kept);
  expect(kinds(mod([main, fn("f", reads)], { tdz: true }))).toEqual(kept);
  expect(kinds(mod([main, fn("f", reads)], {}, { namespaces: [{ exports: [{ name: "Op", global: "op" }] }] }))).toEqual(kept);
  expect(kinds(mod([main, fn("f", reads)], {}, { lib: { exports: [] } }))).toEqual(kept);
});

test("a local that stands for the object, and a function that only reads it, leave it constant", () => {
  const main = fn("main", [store]), folded = ["numLit", "strLit", "recordGet"], kept = ["recordGet", "recordGet", "recordGet"];
  const o = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: OP, loc }), of = (id: string, field: string, type: IrType = F64): IrExpr => ({ kind: "recordGet", obj: o(id), shapeId: "r", field, type, loc });
  const local = (more: IrStmt[] = [], captures: string[] = []): IrFunction => ({ ...fn("f", [run(of("o", "a")), run(of("o", "b", STRING)), run(of("o", "c")), { kind: "varDecl", localId: "o", init: { ...op } as IrExpr, loc } as unknown as IrStmt, ...more]),
    locals: [{ id: "o", name: "o", type: OP, mutable: false, boxed: captures.length > 0 }] } as unknown as IrFunction);
  expect(kinds(mod([main, local()]))).toEqual(folded);
  expect(kinds(mod([main, local([{ kind: "assign", localId: "o", value: { ...op } as IrExpr, loc } as IrStmt])]))).toEqual(kept);
  expect(kinds(mod([main, local([], ["o"])]))).toEqual(kept);
  expect(kinds(mod([main, local([run({ kind: "call", callee: "g", args: [o("o")], type: F64, loc })])]))).toEqual(kept);
  const g = (body: IrStmt[]): IrFunction => ({ ...fn("g", body), params: [{ localId: "p", name: "p", type: OP }] } as unknown as IrFunction);
  const call = run({ kind: "call", callee: "g", args: [{ ...op } as IrExpr], type: F64, loc });
  expect(kinds(mod([main, g([run(of("p", "a"))]), fn("f", [...reads, call])]))).toEqual(folded);
  expect(kinds(mod([main, g([{ kind: "recordSet", obj: o("p"), shapeId: "r", field: "a", value: num(1), loc }]), fn("f", [...reads, call])]))).toEqual(kept);
  expect(kinds(mod([main, g([{ kind: "return", value: o("p"), loc }]), fn("f", [...reads, call])]))).toEqual(kept);
});
