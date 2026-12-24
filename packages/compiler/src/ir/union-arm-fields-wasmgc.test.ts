import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile, deserializeModule, serializeModule } from "../index.js";
import { splitUnionFieldReads } from "./union-arm-fields-wasmgc.js";
import type { IrExpr, IrFunction, IrModule, IrStmt } from "./ir.js";
import { everyStmt, everyStmtList } from "./traverse.js";

async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-union-fields-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", objectIrSink: (m: IrModule) => { lowered = m; } });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    return deserializeModule(serializeModule(lowered!));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const CLASSES = `
  class A { x: number; y: number; constructor(x: number, y: number) { this.x = x; this.y = y; } }
  class B { x: number; y: number; name = "b"; constructor(x: number, y: number) { this.x = x; this.y = y; } }
  type V = A | B;
  const a = new A(1, 2), b = new B(3, 4);
`;

const count = (list: IrStmt[], match: (node: IrExpr | IrStmt) => boolean): number => {
  let found = 0;
  everyStmtList(list, { stmt: (s) => (match(s) && found++, true), expr: (e) => (match(e) && found++, true) });
  return found;
};
const fn = (mod: IrModule, name: string): IrFunction => mod.functions.find((f) => f.name === name)!;
/** Reads that dispatch on the arms of `id`. */
const dispatches = (f: IrFunction, id: string): number => count(f.body, (n) => n.kind === "unionDisc" && n.value.kind === "varRef" && n.value.localId === id);
const tests = (f: IrFunction, id: string): number => count(f.body, (n) => n.kind === "unionIsTag" && n.value.kind === "varRef" && n.value.localId === id);
const direct = (f: IrFunction): number => count(f.body, (n) => n.kind === "fieldGet");

test("a body reading two fields of a union of classes tests the arm once", async () => {
  const before = await lower(`${CLASSES}
    function sum(v: V): number { return v.x + v.y; }
    function one(v: V): number { return v.x; }
    console.log(sum(a), sum(b), one(a), one(b));
  `), mod = splitUnionFieldReads(before);
  expect(dispatches(fn(before, "sum"), "v.0")).toBe(2);
  expect([dispatches(fn(mod, "sum"), "v.0"), tests(fn(mod, "sum"), "v.0"), direct(fn(mod, "sum"))]).toEqual([0, 1, 4]);
  // One read keeps its dispatch.
  expect(fn(mod, "one")).toBe(fn(before, "one"));
});

test("null needs no copy where a test before the reads rules it out, and keeps the statements where none does", async () => {
  const mod = splitUnionFieldReads(await lower(`${CLASSES}
    function early(v: V | null): number { if (!v) return -1; return v.x + v.y; }
    function inside(v: V | null): number { let n = 0; if (v !== null) { n = v.x + v.y; } return n; }
    console.log(early(a), early(b), early(null), inside(a), inside(b), inside(null));
  `));
  for (const name of ["early", "inside"]) {
    const f = fn(mod, name);
    // The two arms and nothing else: one test beside the one the program wrote.
    expect([name, direct(f), tests(f, "v.0") <= 2]).toEqual([name, 4, true]);
  }
});

test("a value declared in a loop is split in the loop's body, after its declaration", async () => {
  const mod = splitUnionFieldReads(await lower(`${CLASSES}
    function total(vs: V[]): number { let n = 0; for (const v of vs) n += v.x * v.y; return n; }
    console.log(total([a, b]));
  `)), f = fn(mod, "total");
  const declared = new Set<string>();
  // Every test of a local comes after a declaration of it.
  everyStmtList(f.body, {
    stmt: (s) => (s.kind === "varDecl" && declared.add(s.localId), true),
    expr: (e) => { if (e.kind === "unionIsTag" && e.value.kind === "varRef") expect(f.params.some((p) => p.localId === (e.value as { localId: string }).localId) || declared.has(e.value.localId)).toBe(true); return true; },
  });
  expect(direct(f)).toBe(4);
  const loop = f.body.flatMap((s) => { const found: IrStmt[] = []; everyStmt(s, { expr: () => true, stmt: (n) => (n.kind === "for" && found.push(n), true) }); return found; });
  expect(loop.length).toBe(1);
});

test("a value assigned again, and statements holding a closure or a try, keep their dispatch", async () => {
  const before = await lower(`${CLASSES}
    function again(v: V): number { let n = v.x + v.y; v = b; n += v.x + v.y; return n; }
    function shared(v: V): () => number { return () => v.x + v.y; }
    function guarded(v: V): number { try { return v.x + v.y; } catch { return v.x - v.y; } }
    console.log(again(a), shared(a)(), guarded(b));
  `), mod = splitUnionFieldReads(before);
  for (const name of ["again", "shared", "guarded"]) expect(fn(mod, name)).toBe(fn(before, name));
});

test("a value read out of the copies is declared in them and read after them", async () => {
  const mod = splitUnionFieldReads(await lower(`${CLASSES}
    function length(v: V): number { const xx = v.x * v.x, yy = v.y * v.y; return Math.sqrt(xx + yy); }
    console.log(length(a), length(b));
  `)), f = fn(mod, "length");
  // The statement that reads the products is in the copies too, so each product has one declaration.
  const names = new Map<string, number>();
  everyStmtList(f.body, { expr: () => true, stmt: (s) => (s.kind === "varDecl" && names.set(s.localId, (names.get(s.localId) ?? 0) + 1), true) });
  expect([...names.values()].every((n) => n === 1)).toBe(true);
  expect(count(f.body, (n) => n.kind === "return")).toBe(2);
});
