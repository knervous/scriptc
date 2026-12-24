import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { compile, RAN_EXPORT, recordedFunctions, type RanProfile } from "../src/index.js";
import { instantiateLinked, instantiateWasmGc } from "../src/backend/wasmgc/host.js";
import { functionNames, mergeRecordings, recordingModule, splitModule, SplitUnsupportedError, withoutNames } from "../src/backend/wasmgc/split.js";
import { splitRecord } from "../src/backend/wasmgc/split-host.js";

/* experimentalColdSplit through compile(): record, split, and run the halves in Node. What a page does with them is
 * tests/capabilities/loader.mjs; whether any split behaves as the whole module, tests/wasmgc-browser/split-check.mjs. */

const SOURCE = `
let calls = 0;
class Shape { constructor(readonly sides: number) {} area(k: number): number { calls++; return this.sides * k; } }
export function early(n: number): number { return new Shape(n).area(2); }
function helper(words: string[]): string { return words.map((w) => w + calls).join("-"); }
export function late(n: number): number { if (n < 0) throw new RangeError("negative"); return helper(["a", "b"]).length + new Shape(n).area(3) + calls; }
early(1);
`;
let dir = "", ran: RanProfile, namedRan: RanProfile;
const bytes = (name: string): Uint8Array => new Uint8Array(readFileSync(join(dir, name)));
/** The one file a build put beside its first module. */
const cold = (name: string): string => { const files = readdirSync(dir).filter((f) => f.startsWith(`${name}.cold.`)); expect(files).toHaveLength(1); return files[0]!; };
const build = async (name: string, options: Record<string, unknown> = {}) => {
  const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath: join(dir, `${name}.wasm`), outputKind: "wasmgc", browser: true, dynModel: "native", release: true,
    wasmLink: { exports: ["early", "late"] }, ...options } as Parameters<typeof compile>[1]);
  return r;
};
const ok = async (name: string, options: Record<string, unknown> = {}): Promise<void> => {
  const r = await build(name, options);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
};
type Calls = Record<"early" | "late", (n: number) => number>;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "cold-split-test-"));
  writeFileSync(join(dir, "main.ts"), SOURCE);
  await ok("whole");
  await ok("named", { release: false, optimization: "dev" });
  await ok("record", { experimentalColdSplit: "record" });
  const m = await instantiateWasmGc(bytes("record.wasm"));
  await m.main();
  // What the recorded run uses, its exports included, is what the first half keeps.
  (m.instance.exports as unknown as Calls).early(1);
  ran = recordedFunctions(bytes("record.wasm"), m.instance.exports[RAN_EXPORT] as (i: number) => number);
  writeFileSync(join(dir, "ran.json"), JSON.stringify(ran));
  // The dev build's own, whose functions are other ones (nothing is inlined).
  const recording = recordingModule(bytes("named.wasm")), n = await instantiateWasmGc(recording);
  await n.main();
  namedRan = recordedFunctions(recording, n.instance.exports[RAN_EXPORT] as (i: number) => number);
  await ok("split", { experimentalColdSplit: "ran.json" });
}, 240000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("without the option nothing is recorded, split or written beside the module", () => {
  expect(splitRecord(bytes("whole.wasm"))).toBeNull();
  expect(existsSync(join(dir, "whole.wasm.split.json"))).toBe(false);
  expect(readdirSync(dir).filter((f) => f.startsWith("whole.cold"))).toEqual([]);
});

test("the recording names what ran, and the first half is smaller by what did not", () => {
  expect(ran.functions.length).toBeGreaterThan(0);
  const report = JSON.parse(readFileSync(join(dir, "split.wasm.split.json"), "utf8")) as { split: boolean; stale: number; parts: { file: string; functions: number }[] };
  expect(report).toMatchObject({ split: true, stale: 0, parts: [{ file: expect.stringMatching(/^split\.cold\.[0-9a-f]{12}\.wasm$/) }] });
  expect(report.parts[0]!.functions).toBeGreaterThan(0);
  expect(bytes("split.wasm").length).toBeLessThan(bytes("whole.wasm").length);
  // A release keeps no function names in either half.
  for (const half of ["split.wasm", cold("split")]) expect(WebAssembly.Module.customSections(new WebAssembly.Module(bytes(half), { builtins: [] } as never), "name")).toHaveLength(0);
});

test("a call into the second half loads it once, on the spot, and both halves share the program's state", async () => {
  let loads = 0;
  const m = await instantiateWasmGc(bytes("split.wasm"), { cold: { now: () => { loads++; return bytes(cold("split")); } } });
  await m.main();
  const whole = await instantiateWasmGc(bytes("whole.wasm"));
  await whole.main();
  const a = m.instance.exports as unknown as Calls, b = whole.instance.exports as unknown as Calls;
  expect(a.early(4)).toBe(b.early(4));
  expect(loads).toBe(0);
  expect([a.late(5), a.early(1), a.late(2)]).toEqual([b.late(5), b.early(1), b.late(2)]);
  expect(loads).toBe(1);
  await m.cold;
  // An exception thrown in the second half is caught outside like any other.
  expect(() => a.late(-1)).toThrow();
});

test("the background load puts the second half in place without a synchronous one", async () => {
  const m = await instantiateWasmGc(bytes("split.wasm"), { cold: { now: () => { throw new Error("not expected"); }, later: () => Promise.resolve(bytes(cold("split"))) } });
  await m.main();
  await m.cold;
  expect((m.instance.exports as unknown as Calls).late(5)).toBeGreaterThan(0);
});

test("a failed background load is reported, and a later call still tries by itself", async () => {
  const m = await instantiateWasmGc(bytes("split.wasm"), { cold: { now: () => bytes(cold("split")), later: () => Promise.reject(new Error("offline")) } });
  await m.main();
  await expect(m.cold).rejects.toThrow("offline");
  expect((m.instance.exports as unknown as Calls).late(5)).toBeGreaterThan(0);
});

test("a page in place of a part is an error that names the file", async () => {
  const m = await instantiateWasmGc(bytes("split.wasm"), { cold: { now: () => new TextEncoder().encode("<!DOCTYPE html>") } });
  await m.main();
  expect(() => (m.instance.exports as unknown as Calls).late(5)).toThrow(/split\.cold\.[0-9a-f]+\.wasm: what the server answered is not a WebAssembly module/);
});

test("a part that cannot be read is not asked for on every call, and is had once it can be", async () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  try {
    let asked = 0, there = false;
    const m = await instantiateWasmGc(bytes("split.wasm"), { cold: { now: () => { asked++; if (!there) throw new Error("split.cold: HTTP 503"); return bytes(cold("split")); } } });
    await m.main();
    const e = m.instance.exports as unknown as Calls;
    for (let i = 0; i < 4; i++) expect(() => e.late(5)).toThrow(/HTTP 503/);
    expect(asked).toBe(1);
    there = true;
    expect(() => e.late(5)).toThrow(/HTTP 503/);
    vi.advanceTimersByTime(6000);
    expect(e.late(5)).toBeGreaterThan(0);
    expect(asked).toBe(2);
  } finally { vi.useRealTimers(); }
});

test("a first half without its second is refused by name", async () => {
  await expect(instantiateWasmGc(bytes("split.wasm"))).rejects.toThrow(/first part of a split build; the rest is split\.cold\.[0-9a-f]+\.wasm/);
});

test("a recording from another version of the program still gives a correct build", async () => {
  writeFileSync(join(dir, "stale.json"), JSON.stringify({ ...ran, functions: ["%gone.1", "%gone.2"] }));
  await ok("stale", { experimentalColdSplit: "stale.json" });
  expect(JSON.parse(readFileSync(join(dir, "stale.wasm.split.json"), "utf8"))).toMatchObject({ split: true, stale: 2 });
  const m = await instantiateWasmGc(bytes("stale.wasm"), { cold: { now: () => bytes(cold("stale")) } });
  await m.main();
  expect((m.instance.exports as unknown as Calls).late(5)).toBeGreaterThan(0);
}, 120000);

test("what is too large for a page to load at once goes into several parts, each loaded when it is called", async () => {
  const whole = bytes("named.wasm"), one = splitModule(whole, namedRan, { file: (k) => `p${k}` });
  expect(one.parts).toHaveLength(1);
  const most = Math.ceil(one.parts[0]!.bytes.length * 0.75), some = splitModule(whole, namedRan, { file: (k, b) => `p${k}-${b.length}`, maxPartBytes: most });
  expect(some.parts.length).toBeGreaterThan(1);
  for (const p of some.parts) expect(p.bytes.length).toBeLessThanOrEqual(most);
  expect(splitRecord(some.first)!.parts).toEqual(some.parts.map((p, k) => `p${k}-${p.bytes.length}`));
  expect(some.report.parts.reduce((n, p) => n + p.functions, 0)).toBe(one.report.parts[0]!.functions);
  const loaded: number[] = [], m = await instantiateWasmGc(some.first, { cold: { now: (k) => { loaded.push(k); return some.parts[k]!.bytes; } } });
  await m.main();
  expect(loaded).toEqual([]);
  const w = await instantiateWasmGc(whole);
  await w.main();
  expect((m.instance.exports as unknown as Calls).late(5)).toBe((w.instance.exports as unknown as Calls).late(5));
  expect(new Set(loaded).size).toBe(loaded.length);
  expect(loaded.length).toBeGreaterThan(0);
  // In the background, one after another, all of them.
  const order: number[] = [], b = await instantiateWasmGc(some.first, { cold: { now: () => { throw new Error("not expected"); }, later: async (k) => { order.push(k); return some.parts[k]!.bytes; } } });
  await b.cold;
  expect(order).toEqual(some.parts.map((_, k) => k));
});

test("later recordings order the parts: what a visit reaches next comes first, the rest last", async () => {
  const named = bytes("named.wasm"), recording = recordingModule(named), r = await instantiateWasmGc(recording);
  await r.main();
  (r.instance.exports as unknown as Calls).late(5);
  const next = recordedFunctions(recording, r.instance.exports[RAN_EXPORT] as (i: number) => number);
  const { first, parts } = splitModule(named, namedRan, { file: (k) => `p${k}`, then: [next], keepNames: true });
  expect(parts).toHaveLength(2);
  const loaded: number[] = [], m = await instantiateWasmGc(first, { cold: { now: (k) => { loaded.push(k); return parts[k]!.bytes; } } });
  await m.main();
  (m.instance.exports as unknown as Calls).late(5);
  expect(loaded).toEqual([0]);
  // Through the compiler: one file for each, in that order.
  writeFileSync(join(dir, "first.json"), JSON.stringify(namedRan));
  writeFileSync(join(dir, "next.json"), JSON.stringify(next));
  await ok("ordered", { release: false, optimization: "dev", experimentalColdSplit: "first.json, next.json" });
  expect(splitRecord(bytes("ordered.wasm"))!.parts.map((f) => bytes(f).length)).toEqual(parts.map((p) => p.bytes.length));
  // A build with fewer parts leaves none of the earlier one's behind.
  await ok("ordered", { release: false, optimization: "dev", experimentalColdSplit: "first.json" });
  expect(bytes(cold("ordered")).length).toBeGreaterThan(0);
}, 120000);

test("a part of another build is refused, not linked", async () => {
  const other = splitModule(bytes("record.wasm"), ran, { file: () => "x" }).parts[0]!.bytes;
  let asked = 0;
  const m = await instantiateWasmGc(bytes("split.wasm"), { cold: { now: () => { asked++; return other; } } });
  await m.main();
  for (let i = 0; i < 3; i++) expect(() => (m.instance.exports as unknown as Calls).late(5)).toThrow(/this is not part 0 of this build/);
  expect(asked).toBe(1);
});

test("a function no larger than its stub stays in the first module, though nothing recorded it", async () => {
  const { first, parts, report } = splitModule(bytes("named.wasm"), { ...ran, functions: [] }, { file: () => "x", keepNames: true });
  expect(report.first.functions).toBeGreaterThan(0);
  const kept = new Set(functionNames(first).values());
  expect(kept.size).toBeGreaterThan(report.first.functions);
  const m = await instantiateWasmGc(first, { cold: { now: () => parts[0]!.bytes } }), w = await instantiateWasmGc(bytes("named.wasm"));
  await m.main(); await w.main();
  expect((m.instance.exports as unknown as Calls).late(5)).toBe((w.instance.exports as unknown as Calls).late(5));
});

test("parts that cannot be made small enough leave the module whole", () => {
  expect(() => splitModule(bytes("named.wasm"), namedRan, { file: () => "x", maxPartBytes: 100 })).toThrow(SplitUnsupportedError);
});

test("a binary whose names were dropped is split by the names it had", () => {
  const named = bytes("named.wasm"), bare = withoutNames(named);
  expect(() => splitModule(bare, namedRan, { file: () => "x" })).toThrow(/no function names/);
  const a = splitModule(bare, namedRan, { file: () => "x", names: functionNames(named) }), b = splitModule(named, namedRan, { file: () => "x" });
  // Only the build's identity, made from the input's bytes, tells them apart.
  expect(a.first.length).toBe(b.first.length);
  expect(a.report).toEqual(b.report);
});

test("string constants the environment supplies reach the parts, together or each part's own", async () => {
  const { first, parts } = splitModule(bytes("named.wasm"), namedRan, { file: () => "x" });
  const constants = (b: Uint8Array): Record<string, unknown> => Object.fromEntries(WebAssembly.Module.imports(new WebAssembly.Module(b, { builtins: ["js-string"] } as never)).filter((i) => i.module === "'").map((i) => [i.name, i.name]));
  const longer = { ...constants(bytes("named.wasm")), a: "aaaa" }, own = parts[0]!.bytes;
  const late = async (given: Record<string, unknown>, now: () => object): Promise<number> => {
    const m = await instantiateLinked(first, { "": { cold: { now } } }, { "'": given });
    await (m.modules[""]!.exports["main"] as () => unknown)();
    return (m.instance.exports as unknown as Calls).late(5);
  };
  const w = await instantiateWasmGc(bytes("named.wasm"));
  await w.main();
  const plain = (w.instance.exports as unknown as Calls).late(5);
  expect(await late(longer, () => own)).toBe(plain + 3);
  expect(await late(constants(first), () => ({ module: own, imports: { "'": { ...constants(own), a: "aaaa" } } }))).toBe(plain + 3);
});

test("a linked piece splits: imported shared memory, a sibling's functions listed by the first module, prefixed exports", async () => {
  writeFileSync(join(dir, "piece.ts"), `
declare function twice(x: number): number;
export function early(n: number): number { return n + 1; }
export function late(n: number): number { const xs = new Float64Array(4); xs[1] = twice(n); return xs[1]! + xs.length; }
early(1);
`);
  writeFileSync(join(dir, "piece.json"), JSON.stringify({ ffi_format: 6, functions: [{ name: "twice", symbol: "lib_twice", params: ["f64"], returns: "f64" }], libraries: [], system_libraries: [] }));
  const r = await compile(join(dir, "piece.ts"), { outDir: dir, outPath: join(dir, "piece.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev", ffiProfilePath: join(dir, "piece.json"),
    wasmLink: { namespace: "piece", exports: ["early", "late"], ffiModule: "lib", memory: { module: "env", name: "memory", shared: true }, allocator: { module: "lib", alloc: "lib_alloc", free: "lib_free" } } });
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
  const whole = bytes("piece.wasm"), known = [...functionNames(whole).values()], hot = known.filter((n) => !/late|twice/.test(n));
  const { first, parts, report } = splitModule(whole, { ...ran, functions: hot }, { file: () => "piece.cold.wasm" });
  expect(report.parts[0]!.functions).toBeGreaterThan(0);
  const list = (b: Uint8Array): string[] => WebAssembly.Module.imports(new WebAssembly.Module(b, { builtins: ["js-string"], importedStringConstants: "'" } as never)).map((i) => `${i.module}.${i.name}`);
  // Only `late` calls the library's function, and a linker that reads the first module still finds it.
  expect(list(parts[0]!.bytes)).toContain("lib.lib_twice");
  expect(list(first)).toEqual(expect.arrayContaining(["lib.lib_twice", "env.memory"]));
  const run = async (module: Uint8Array, cold: object): Promise<number[]> => {
    const memory = new WebAssembly.Memory({ initial: 4, maximum: 4096, shared: true });
    let top = 131072;
    const lib = { lib_twice: (x: number) => x * 2, lib_alloc: (n: number) => { const at = top; top += (n + 15) & ~15; return at; }, lib_free: () => {} };
    const m = await instantiateLinked(module, { piece: cold }, { env: { memory }, lib });
    const e = m.modules["piece"]!.exports as unknown as Calls & { main(): unknown };
    await e.main();
    return [e.early(4), e.late(5), e.early(2)];
  };
  const answers = await run(whole, {});
  expect(answers).toEqual([5, 14, 3]);
  expect(await run(first, { cold: { now: () => parts[0]!.bytes } })).toEqual(answers);
}, 120000);

test("each module carries the types it names, and they are the same types in both", async () => {
  // Every kind of value goes both ways: a class instance and a record made on one side and tested, cast and read on the
  // other, and closures of each side called by the other (through references, and through the shared table).
  const source = `
class Base { constructor(readonly n: number) {} size(): number { return this.n; } }
class Early extends Base { size(): number { return this.n + 1; } }
class Late extends Base { constructor(n: number, readonly tag: string) { super(n); } size(): number { return this.n * 10 + this.tag.length; } }
class OnlyLate { readonly list: { deep: Map<string, number[]> }[] = []; add(k: string, v: number[]): number { this.list.push({ deep: new Map([[k, v]]) }); return this.list.length; } }
interface Pair { left: Base; right: (n: number) => number }
let held: Base[] = [], last: Pair | null = null;
const describe = (b: Base): number => b instanceof Early ? 1000 + b.size() : b instanceof Late ? 2000 + b.size() + b.tag.length : b.size();
export function early(n: number): number {
  if (last !== null) return describe(last.left) + last.right(n);
  held.push(new Early(n)); last = { left: held[0]!, right: (k) => k + held.length };
  return describe(held[0]!);
}
export function late(n: number): number {
  const got = describe(held[0]!) + last!.right(n);
  const made = new Late(n, "ab"); held.push(made); const only = new OnlyLate();
  last = { left: made, right: (k) => k * 3 + only.add("x", [k]) };
  let any: unknown = held[0]; if (!(any instanceof Early)) throw new Error("another type");
  return got + describe(made);
}
early(1);
`;
  const at = join(dir, "types"); mkdirSync(at, { recursive: true });
  writeFileSync(join(at, "main.ts"), source);
  for (const release of [false, true]) {
    const r = await compile(join(at, "main.ts"), { outDir: at, outPath: join(at, "whole.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", wasmLink: { exports: ["early", "late"] },
      ...(release ? { release: true, experimentalColdSplit: "record" } : { optimization: "dev" }) } as Parameters<typeof compile>[1]);
    if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
    const recording = release ? new Uint8Array(readFileSync(join(at, "whole.wasm"))) : recordingModule(new Uint8Array(readFileSync(join(at, "whole.wasm"))));
    const n = await instantiateWasmGc(recording);
    await n.main();
    const seen = recordedFunctions(recording, n.instance.exports[RAN_EXPORT] as (i: number) => number);
    const script = (e: Calls): number[] => [e.late(4), e.early(5), e.early(6), e.late(7), e.early(8)];
    const expected = script(n.instance.exports as unknown as Calls);
    // The recording module's own function and names do not matter to the split of it.
    const names = functionNames(recording), whole = withoutNames(recording);
    const types = (b: Uint8Array): number => { let p = 8; for (;;) { const id = b[p++]!; let size = 0, s = 0, x: number; do { x = b[p++]!; size += (x & 127) * 2 ** s; s += 7; } while (x & 128); if (id === 1) return size; p += size; } };
    for (const functions of [seen.functions, [], seen.functions.filter((_, i) => i % 2 === 0)]) {
      const options = { names, file: (k: number) => `types.cold${k}.wasm`, minParts: 2 }, split = splitModule(whole, { ...seen, functions }, options), all = splitModule(whole, { ...seen, functions }, { ...options, allTypes: true });
      const pruned = [split.first, ...split.parts.map((p) => p.bytes)];
      expect(types(all.first)).toBe(types(whole));
      for (const b of pruned) expect(types(b)).toBeLessThan(types(whole));
      const m = await instantiateWasmGc(split.first, { cold: { now: (k) => split.parts[k]!.bytes } });
      await m.main();
      expect(script(m.instance.exports as unknown as Calls)).toEqual(expected);
    }
  }
}, 240000);

describe("calls from part to part", () => {
  // Part 0 holds viaA, caught and aHelp, part 1 viaB and bInner: the parts call each other, with objects, results and
  // exceptions passed through a stub on each side.
  const source = `
let calls = 0;
class Held { constructor(readonly text: string) {} }
export function early(n: number): number { return n + calls; }
function aHelp(n: number, h: Held): number { calls++; return n * 2 + h.text.length; }
function bInner(n: number, h: Held): Held { calls += 10; if (n < 0) throw new RangeError("below " + n); return new Held(h.text + aHelp(n, h)); }
export function viaA(n: number): string { calls += 100; return bInner(n, new Held("a")).text + "/" + calls; }
export function viaB(n: number): string { return bInner(n, new Held("bb")).text + "/" + calls; }
export function caught(n: number): string { try { return viaA(n); } catch (e) { return "caught " + (e as Error).message + "/" + calls; } }
early(1);
`;
  type Both = { early(n: number): number } & Record<"viaA" | "viaB" | "caught", (n: number) => string>;
  let whole: Uint8Array, hot: RanProfile, next: RanProfile;
  const split = (options: { firstStubs?: boolean } = {}) => splitModule(whole, hot, { file: (k) => `p${k}`, then: [next], keepNames: true, ...options });
  type Split = ReturnType<typeof split>;
  /** An instance that has run main, with the parts asked for on the spot in `loaded`. */
  const start = async (made: Split, loaded: number[], now = (k: number): Uint8Array => made.parts[k]!.bytes, later?: (k: number) => Promise<Uint8Array>) => {
    const m = await instantiateWasmGc(made.first, { cold: { now: (k) => { loaded.push(k); return now(k); }, ...(later ? { later } : {}) } });
    await m.main();
    return { e: m.instance.exports as unknown as Both, settled: m.cold };
  };
  const imports = (b: Uint8Array): string[] => WebAssembly.Module.imports(new WebAssembly.Module(b, { builtins: ["js-string"], importedStringConstants: "'" } as never)).map((i) => `${i.module}.${i.name}`);
  const script = (e: Both): unknown[] => [e.viaA(5), e.viaA(5), e.viaB(1), e.caught(-3), e.early(0)];
  const answers = ["a11/111", "a11/222", "bb4/233", "caught below -3/343", 343];

  beforeAll(async () => {
    const at = join(dir, "both"); mkdirSync(at, { recursive: true });
    writeFileSync(join(at, "main.ts"), source);
    const r = await compile(join(at, "main.ts"), { outDir: at, outPath: join(at, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev", wasmLink: { exports: ["early", "viaA", "viaB", "caught"] } });
    if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
    whole = new Uint8Array(readFileSync(join(at, "main.wasm")));
    const names = [...functionNames(whole).values()], a = names.filter((n) => /viaA|caught|aHelp/.test(n)), b = names.filter((n) => /viaB|bInner/.test(n));
    hot = { ...ran, functions: names.filter((n) => !a.includes(n) && !b.includes(n)) }; next = { ...ran, functions: a };
    const w = await instantiateWasmGc(whole);
    await w.main();
    expect(script(w.instance.exports as unknown as Both)).toEqual(answers);
  }, 120000);

  test("each part has the stubs of its own calls, and the first module only those it needs itself", () => {
    const own = split(), before = split({ firstStubs: true });
    expect(own.report.parts.map((p) => p.stubs)).toEqual([1, 1]);
    expect(before.report.parts.map((p) => p.stubs)).toEqual([0, 0]);
    expect(own.report.first.stubs).toBe(before.report.first.stubs - 2);
    expect(own.first.length).toBeLessThan(before.first.length);
    // Each names the other's loader and flag, and neither its own.
    expect(own.parts.map((p) => imports(p.bytes).filter((i) => i.startsWith("split.")))).toEqual([["split.load1", "split.ready1", "split.cold"], ["split.load0", "split.ready0", "split.cold"]]);
    // The host reads both kinds, and an earlier host refuses the one it would give no loaders by its schema.
    expect([own.first, before.first].map((b) => splitRecord(b)!.schema)).toEqual(["scriptw-split/3", "scriptw-split/2"]);
  });

  test("a part loads the next from inside its own first call, once, whichever is first", async () => {
    for (const made of [split(), split({ firstStubs: true })]) {
      const loaded: number[] = [], { e } = await start(made, loaded);
      expect(e.viaA(5)).toBe(answers[0]);
      expect(loaded).toEqual([0, 1]);
      expect([e.viaA(5), e.viaB(1), e.caught(-3), e.early(0)]).toEqual(answers.slice(1));
      expect(loaded).toEqual([0, 1]);
      const other: number[] = [], b = await start(made, other);
      expect(b.e.viaB(1)).toBe("bb4/11");
      expect(other).toEqual([1, 0]);
    }
  });

  test("an exception of a part that was not loaded yet passes both stubs and is caught in the calling part", async () => {
    const loaded: number[] = [], { e } = await start(split(), loaded);
    expect(e.caught(-3)).toBe("caught below -3/110");
    expect(loaded).toEqual([0, 1]);
    expect(e.caught(-4)).toBe("caught below -4/220");
    expect(() => e.viaA(-1)).toThrow();
  });

  test("a part that cannot load the next fails that call, and goes on once the next is there", async () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    try {
      let there = false;
      const made = split(), loaded: number[] = [], { e } = await start(made, loaded, (k) => { if (k === 1 && !there) throw new Error("p1: HTTP 503"); return made.parts[k]!.bytes; });
      expect(() => e.viaA(5)).toThrow(/p1: HTTP 503/);
      expect(e.caught(5)).toBe("caught p1: HTTP 503/200");
      expect(loaded).toEqual([0, 1]);
      there = true;
      vi.advanceTimersByTime(6000);
      expect([e.viaA(5), e.viaA(5)]).toEqual(["a11/311", "a11/422"]);
      expect(loaded).toEqual([0, 1, 1]);
    } finally { vi.useRealTimers(); }
  });

  test("a part in place before the one it calls: the call loads that one, and the background load does not do it again", async () => {
    let release = (): void => {};
    const made = split(), held = new Promise<void>((resolve) => { release = resolve; }), asked: number[] = [], loaded: number[] = [];
    const { e, settled } = await start(made, loaded, undefined, async (k) => { asked.push(k); if (k === 1) await held; return made.parts[k]!.bytes; });
    await vi.waitFor(() => expect(asked).toEqual([0, 1]));
    expect(e.viaA(5)).toBe(answers[0]);
    expect(loaded).toEqual([1]);
    release();
    await settled;
    expect([e.viaA(5), e.viaB(1), e.caught(-3), e.early(0)]).toEqual(answers.slice(1));
    expect(loaded).toEqual([1]);
  });

  test("a part split by another recording of the same program is refused", async () => {
    const other = splitModule(whole, hot, { file: (k) => `p${k}`, then: [{ ...next, functions: next.functions.slice(1) }] }), { e } = await start(split(), [], (k) => other.parts[k]!.bytes);
    expect(() => e.viaA(5)).toThrow(/this is not part 0 of this build/);
  });
});

test("a module that hands function references to JavaScript is split only where each keeps one", () => {
  const names = new Map([[0, "give"], [1, "taken"], [2, "cold"]]), functions = (list: string[]): RanProfile => ({ ...ran, functions: list });
  // (func $give (export "give") (result funcref) (ref.func $taken)) (func $taken ...) (func $cold (export "cold") ...): `cold` takes a reference to $taken when it says so.
  const text = (t: string): number[] => [t.length, ...new TextEncoder().encode(t)], section = (id: number, ...b: number[]): number[] => [id, b.length, ...b];
  const nops = Array.from({ length: 40 }, () => 1);
  const module = (coldTakes: boolean, shows: boolean): Uint8Array => {
    const bodies = [[0, 0xd2, 1, ...(shows ? [] : [0x1a]), 0x0b], [0, ...nops, 0x0b], [0, ...nops, ...(coldTakes ? [0xd2, 1, 0x1a] : []), 0x0b]];
    return Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, ...section(1, 2, 0x60, 0, 0, 0x60, 0, 1, 0x70), ...section(3, 3, shows ? 1 : 0, 0, 0), ...section(7, 2, ...text("give"), 0, 0, ...text("cold"), 0, 2),
      ...section(9, 1, 3, 0, 1, 1), ...section(10, 3, ...bodies.flatMap((b) => [b.length, ...b])));
  };
  const options = { names, file: () => "x", keepNames: true };
  for (const [coldTakes, shows] of [[false, true], [true, false], [false, false]] as const) {
    const { first, parts } = splitModule(module(coldTakes, shows), functions(["give"]), options);
    for (const b of [first, parts[0]!.bytes]) expect(WebAssembly.validate(b)).toBe(true);
    expect(parts[0]!.bytes.length).toBeGreaterThan(80);
  }
  // JavaScript would get the stub from `give`, and the function itself is what the part holds.
  expect(() => splitModule(module(true, true), functions(["give"]), options)).toThrow(/function 1 would be two objects to the JavaScript/);
});

test("a module's string constant goes with the code that reads it, though its initializer runs at the start", async () => {
  const at = join(dir, "constant"); mkdirSync(at, { recursive: true });
  writeFileSync(join(at, "main.ts"), `
const SHADER = "a long text only late() reads", BOTH = "a text both read", KEY = "ready";
let made = 0;
export function early(n: number): number { made++; return n + BOTH.length + made; }
export function late(n: number): number { const o: any = {}; o[KEY] = SHADER; return n + BOTH.length + (o["rea" + "dy"] as string).length; }
early(1);
`);
  const r = await compile(join(at, "main.ts"), { outDir: at, outPath: join(at, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", release: true, experimentalColdSplit: "record", wasmLink: { exports: ["early", "late"] } } as Parameters<typeof compile>[1]);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
  const recording = new Uint8Array(readFileSync(join(at, "main.wasm"))), n = await instantiateWasmGc(recording);
  await n.main();
  (n.instance.exports as unknown as Calls).early(1);
  const { first, parts } = splitModule(recording, recordedFunctions(recording, n.instance.exports[RAN_EXPORT] as (i: number) => number), { file: () => "x" });
  const texts = (b: Uint8Array): string[] => WebAssembly.Module.imports(new WebAssembly.Module(b, { builtins: ["js-string"] } as never)).filter((i) => i.module === "'").map((i) => i.name);
  expect(texts(first)).not.toContain("a long text only late() reads");
  expect(texts(parts[0]!.bytes)).toContain("a long text only late() reads");
  expect(texts(first)).toContain("a text both read");
  const m = await instantiateWasmGc(first, { cold: { now: () => parts[0]!.bytes } });
  await m.main();
  expect((m.instance.exports as unknown as Calls).late(5)).toBe(5 + 16 + 29);
}, 120000);

test("recordings of several runs add up", () => {
  expect(mergeRecordings([{ ...ran, functions: ["a", "b"] }, { ...ran, functions: ["b", "c"] }]).functions).toEqual(["a", "b", "c"]);
  expect(() => mergeRecordings([{ schema: "other", functions: [] }])).toThrow(/not a recording/);
});

test("a file that is no recording fails the build with its name", async () => {
  writeFileSync(join(dir, "not.json"), JSON.stringify({ functions: ["a"] }));
  for (const [file, why] of [["not.json", /not\.json is no recording to split by: not a recording/], ["absent.json", /absent\.json is no recording to split by: ENOENT/]] as const) {
    const r = await build("bad", { experimentalColdSplit: file });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]!.message).toMatch(why);
  }
}, 120000);

test("a source map is refused rather than written for the wrong bytes", async () => {
  const r = await build("mapped", { experimentalColdSplit: "ran.json", sourceMap: true });
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.diagnostics[0]!.message).toMatch(/experimentalColdSplit does not carry a source map/);
}, 120000);
