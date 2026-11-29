import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile, deserializeModule } from "../../index.js";
import type { IrFunction, IrModule, IrStmt } from "../../ir/ir.js";
import { inertFunction, planI32Clone, returnRange, type I32ClonePlan } from "./loop-i32.js";

const SOURCE = `
export function cursor(data: Uint8Array, end: number): number {
  let p = 0, h = 0;
  while (p < end) { const b = data[p++]!; h = (h + b + data[p++]!) | 0; }
  return h + p;
}
export function product(n: number): number { let x = 1; for (let i = 0; i < n; i++) x = x * 3 + 1; return x; }
export function unsigned(u: Uint32Array): number { let x = 0; for (let i = 0; i < u.length; i++) x = u[i]!; return x; }
export function halves(n: number): number { let x = n; for (let i = 0; i < 10; i++) x = x / 2; return x; }
let ext = new Uint8Array(4);
function replace(): void { ext = new Uint8Array(1); }
export function impure(n: number): number { let s = 0; for (let i = 0; i < n; i++) { s = (s + ext[i]!) | 0; replace(); } return s; }
function tag(a: number): number { return (a * 7) & 15; }
export function pure(t: Uint8Array, n: number): number { let s = 0; for (let i = 0; i < n; i++) s = (s + t[tag(i)]!) | 0; return s; }
export function labelled(n: number): number { let s = 0; outer: for (let j = 0; j < 2; j++) { for (let i = 0; i < n; i++) { if (i === 3) continue outer; s = (s + i) | 0; } } return s; }
export function guarded(a: Int32Array): number { let i = 0; try { for (; i < a.length; i++) if (a[i]! < 0) throw new Error("x"); } catch { return -i; } return i; }
export function strided(px: Uint8Array, n: number): number { for (let i = 0; i < n; i += 4) { px[i] = 1; px[i + 3] = 2; } return n; }
export function step(start: number, end: number, by: number): number { let q = start; for (; q < end; q += by) {} return q; }
const u8 = new Uint8Array(32);
console.log(cursor(u8, 9), product(4), unsigned(new Uint32Array(3)), halves(5), impure(3), pure(u8, 4), labelled(5),
  guarded(new Int32Array(2)), strided(u8, 8), step(0, 5, 2));
`;

let mod: IrModule;
let dir: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "loop-i32-"));
  writeFileSync(join(dir, "m.ts"), SOURCE);
  const r = await compile(join(dir, "m.ts"), { outDir: dir, outPath: join(dir, "m.ir.json"), outputKind: "ir" });
  expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => d.message).join("\n")).toBe(true);
  mod = deserializeModule(readFileSync(join(dir, "m.ir.json"), "utf8"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const fnNamed = (name: string): IrFunction => {
  const f = mod.functions.find((g) => g.name === name || g.name.endsWith(`.${name}`));
  if (!f) throw new Error(`no function ${name} in ${mod.functions.map((g) => g.name).join(" ")}`);
  return f;
};
/** The innermost for/while loops of a function, in order. */
function loopsOf(f: IrFunction): IrStmt[] {
  const out: IrStmt[] = [];
  const visit = (v: any, inTry: boolean): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) visit(x, inTry); return; }
    if (v.kind === "for" || v.kind === "while") out.push(v);
    for (const [k, x] of Object.entries(v)) if (k !== "type" && k !== "loc") visit(x, inTry);
  };
  visit(f.body, false);
  return out;
}
function inTry(f: IrFunction, loop: IrStmt): boolean {
  let found = false;
  const visit = (v: any, inside: boolean): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) visit(x, inside); return; }
    if (v === loop && inside) found = true;
    for (const [k, x] of Object.entries(v)) if (k !== "type" && k !== "loc") visit(x, inside || v.kind === "tryCatch");
  };
  visit(f.body, false);
  return found;
}
function plan(name: string, which = -1): I32ClonePlan | null {
  const f = fnNamed(name), loops = loopsOf(f), loop = loops.at(which)!;
  const functions = new Map(mod.functions.map((g) => [g.name, g]));
  const cache = new Map<string, boolean>();
  const numbers = new Set([...f.locals.filter((l) => l.type.kind === "f64" && !l.boxed).map((l) => l.id), ...f.params.filter((p) => p.type.kind === "f64").map((p) => p.localId)]);
  return planI32Clone(loop, {
    candidate: (id) => numbers.has(id),
    fixed: () => null,
    base: () => null,
    inBounds: () => false,
    globalInt: () => false,
    readable: () => true,
    inertValueCall: () => false,
    inertCall: (call) => inertFunction(call.callee, functions, cache),
    callRange: (call) => returnRange(functions.get(call.callee)),
  }, inTry(f, loop));
}
const ids = (p: I32ClonePlan | null): string[] => [...(p?.narrowed.keys() ?? [])].map((id) => id.replace(/\.\d+$/, "")).sort();

test("a cursor advanced twice under one comparison is a non-negative int32 with in-bounds reads", () => {
  const p = plan("cursor")!;
  expect(ids(p)).toEqual(["b", "end", "h", "p"]);
  expect([...p.narrowed].find(([id]) => id.startsWith("p."))![1]).toEqual({ min: 0, max: 2 ** 31 - 1 });
  expect(p.inBounds.size).toBe(2);
  // The second read is at most end: the entry test is end + 0 < data.length.
  expect(p.bounds.map((b) => [b.sym.replace(/\.\d+$/, ""), b.k])).toEqual([["local:end", 0]]);
});

test("values that may leave int32 or are not integers are not narrowed", () => {
  expect(ids(plan("product"))).toEqual(["i", "n"]);
  expect(ids(plan("unsigned"))).toEqual(["i"]);
  expect(ids(plan("halves"))).not.toContain("x");
});

test("a call that may replace an array keeps every access checked; an inert one does not", () => {
  const impure = plan("impure")!;
  expect(impure.inBounds.size).toBe(0);
  const pure = plan("pure")!;
  expect(pure.inBounds.size).toBe(1);
  expect(pure.bounds.map((b) => [b.sym, b.k])).toEqual([["const", 15]]);
});

test("loops left by a labelled jump or inside a try statement are not copied", () => {
  expect(plan("labelled")).toBeNull();
  expect(plan("guarded")).toBeNull();
});

test("a strided counter is bounded by its last value", () => {
  const p = plan("strided")!;
  expect(p.stride?.step).toBe(4);
  expect(p.bounds.map((b) => [b.sym.replace(/\.\d+$/, ""), b.k])).toEqual([["last:i", 3]]);
});

test("a step read from a local is tested non-negative", () => {
  const p = plan("step")!;
  const by = [...p.narrowed].find(([id]) => id.startsWith("by."))!;
  expect(by[1]).toEqual({ min: 0, max: 2 ** 30 });
});
