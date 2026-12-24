import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../../index.js";
import { instantiateWasmGc } from "./host.js";

/* What one read of a field allocates in the module, counted by SCRIPTC_WASMGC_ALLOC_COUNTS=1 (alloc-counts.ts). The readers every record type
 * and class shares answer a field as a plain number or string, so the page reads one without a box, and untyped code makes one box
 * at most: for a number no shared box covers. Typed code makes none for a field of a union of record types it uses where it reads it. */
const SOURCE = `
class Thing { x = 1000.5; name = "a"; note = ["n", "o"].join(""); next: Thing | null = null; size?: number; }
class Other { y = 1; x = 2000.5; }
interface Rec { x: number; name: string; inner: { z: number }; size?: number }
interface Rec2 { id: string; x: number }
const page: any = globalThis, thing = new Thing(), rec: Rec = { x: 1000.5, name: "r", inner: { z: 0.5 }, size: 2.5 }, rec2: Rec2 = { id: "i", x: 3000.5 };
thing.next = new Thing(); thing.size = 1.5;
page.__fields = { thing, rec };
const js = (body: string): (() => number) => page.eval("(() => { const { thing, rec } = __fields; return () => { let t = 0; for (let i = 0; i < 100; i++) t += " + body + "; return t; }; })()");
type Shape = { kind: "a"; v?: number; on?: boolean; w: number | null; name: string } | { kind: "b"; v: number; on: boolean; w: number | null; size: number } | { kind: "c"; v?: number; on?: boolean; w: number | null; at: number };
const shapes: Shape[] = Array.from({ length: 100 }, (_, i): Shape => i % 3 === 0 ? { kind: "a", v: 1000.5 + i, on: true, w: 2000.5, name: "n" } : i % 3 === 1 ? { kind: "b", v: 1000.5, on: false, w: null, size: 1 } : { kind: "c", w: i + 0.5, at: 1 });
const count = (f: (x: Shape, i: number) => boolean): (() => number) => () => { let n = 0; for (let i = 0; i < 100; i++) if (f(shapes[i]!, i)) n++; return n; };
const total = (f: (x: Shape) => number): (() => number) => () => { let n = 0; for (let i = 0; i < 100; i++) n += f(shapes[i]!); return n; };
const things: any[] = [thing, new Other()], recs: any[] = [rec, rec2], keys = ["x", "x"];
const loop = (f: (i: number) => unknown) => (): number => { let n = 0; for (let i = 0; i < 100; i++) if (f(i) !== undefined) n++; return n; };
const cases: [string, () => number][] = [
  ["page: instance number", js("thing.x")], ["page: instance literal string", js("thing.name.length")], ["page: instance string", js("thing.note.length")],
  ["page: instance optional number", js("thing.size")], ["page: nested instance number", js("thing.next.x")],
  ["page: record number", js("rec.x")], ["page: record string", js("rec.name.length")], ["page: nested record number", js("rec.inner.z")], ["page: record optional number", js("rec.size")],
  ["untyped: instance number", loop((i) => things[i & 1].x)], ["untyped: record number", loop((i) => recs[i & 1].x)],
  ["untyped: instance number by key", loop((i) => things[i & 1][keys[i & 1]!])], ["untyped: record number by key", loop((i) => recs[i & 1][keys[i & 1]!])],
  ["untyped: literal string", loop(() => things[0].name)], ["untyped: optional number", loop(() => things[0].size)], ["untyped: record key test", loop((i) => "size" in recs[0])],
  ["typed union: default", total((x) => x.v ?? 0)], ["typed union: default of null", total((x) => x.w ?? 0)], ["typed union: compared", count((x, i) => x.v === i + 1000.5)], ["typed union: set", count((x) => x.v !== undefined)],
  ["typed union: null", count((x) => x.w === null)], ["typed union: boolean", count((x) => x.on === true)], ["typed union: truth", count((x) => !!x.on)], ["typed union: kept", total((x) => { const v = x.v; return v === undefined ? 1 : v; })],
];
for (const [name, run] of cases) { for (let w = 0; w < 3; w++) run(); page.__mark(null); run(); page.__mark(name); }
`;
const perRead = new Map<string, number>(), perRun = new Map<string, number>();
const dir = mkdtempSync(join(tmpdir(), "field-allocations-"));
beforeAll(async () => {
  const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm"), was = process.env["SCRIPTC_WASMGC_ALLOC_COUNTS"], page = globalThis as Record<string, unknown>;
  writeFileSync(entry, SOURCE);
  process.env["SCRIPTC_WASMGC_ALLOC_COUNTS"] = "1";
  try {
    const built = await compile(entry, { outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, interfaceClassArms: true, outDir: dir, outPath });
    if (!built.ok) throw new Error(built.diagnostics.map((d) => d.message).join("\n"));
  } finally { if (was === undefined) delete process.env["SCRIPTC_WASMGC_ALLOC_COUNTS"]; else process.env["SCRIPTC_WASMGC_ALLOC_COUNTS"] = was; }
  type Exports = Record<string, { value: number }>;
  const wasm = (globalThis as unknown as { WebAssembly: { instantiate: (...args: unknown[]) => Promise<{ exports?: Exports; instance?: { exports: Exports } }> } }).WebAssembly;
  const instantiate = wasm.instantiate;
  let counters: { value: number }[] = [], before = 0;
  const total = (): number => counters.reduce((n, g) => n + g.value, 0);
  // (a run is a hundred reads; the call of the kernel itself boxes its result)
  page["__mark"] = (name: string | null) => { if (name !== null) { perRun.set(name, total() - before); perRead.set(name, Math.floor((total() - before) / 100)); } before = total(); };
  // The counters are exports of the module, caught as WebAssembly hands them over.
  wasm.instantiate = async (...args) => {
    const made = await instantiate(...args), exports = made.instance?.exports ?? made.exports!;
    counters = Object.entries(exports).filter(([name]) => name.startsWith("__alloc.")).map(([, g]) => g);
    return made;
  };
  try { await (await instantiateWasmGc(new Uint8Array(readFileSync(outPath)), { log: () => {} })).main(); }
  finally { wasm.instantiate = instantiate; delete page["__mark"]; delete page["__fields"]; }
}, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("the page reads a field without an allocation in the module", () => {
  const page = [...perRead].filter(([name]) => name.startsWith("page:"));
  expect(page.length).toBe(9);
  expect(page.filter(([, n]) => n > 0)).toEqual([]);
});

test("untyped code reads a field with one box at most, and none for a string of the program or a key test", () => {
  const untyped = [...perRead].filter(([name]) => name.startsWith("untyped:"));
  expect(untyped.length).toBe(7);
  expect(untyped.filter(([, n]) => n > 1)).toEqual([]);
  expect(perRead.get("untyped: literal string")).toBe(0);
  expect(perRead.get("untyped: record key test")).toBe(0);
});

test("typed code uses an optional field of a union of record types without a box", () => {
  const typed = [...perRun].filter(([name]) => name.startsWith("typed union:"));
  expect(typed.length).toBe(8);
  // (of a hundred reads; a run boxes its result)
  expect(typed.filter(([, n]) => n > 3)).toEqual([]);
});
