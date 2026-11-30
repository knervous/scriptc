// Kernel discovery (discover.ts) on small programs written for these tests: the loops it accepts, one refusal per
// reason, untyped JavaScript as a compiled-in package lowers it, and the count mode's trips under Node.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compile, deserializeModule } from "../../index.js";
import { instantiateWasmGc } from "../wasmgc/host.js";
import { discoverKernelLoops, type DiscoveredLoop } from "./discover.js";

/** The program's loops, by function name; `js` is an untyped module the entry imports as ./lib.js. */
async function loops(source: string, js = ""): Promise<Map<string, DiscoveredLoop[]>> {
  const dir = await mkdtemp(join(tmpdir(), "scriptw-discover-"));
  try {
    await writeFile(join(dir, "main.ts"), source);
    if (js) await writeFile(join(dir, "lib.js"), js);
    const outPath = join(dir, "main.ir.json");
    const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath, outputKind: "ir", browser: true, dynModel: "native" });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
    const report = discoverKernelLoops(deserializeModule(await readFile(outPath, "utf8")));
    const by = new Map<string, DiscoveredLoop[]>();
    for (const l of report.loops) by.set(l.function, [...(by.get(l.function) ?? []), l]);
    return by;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/** As loops, from the report a browser WasmGC build writes (`experimentalKernelDiscovery: "report"`), with more
 * compile options (some, such as experimentalPageBuffersStayPage, need a native WasmGC build). */
async function reported(source: string, js: string, options: Record<string, unknown>): Promise<Map<string, DiscoveredLoop[]>> {
  const dir = await mkdtemp(join(tmpdir(), "scriptw-discover-"));
  try {
    await writeFile(join(dir, "main.ts"), source);
    await writeFile(join(dir, "lib.js"), js);
    const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath: join(dir, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", experimentalKernelDiscovery: "report", ...options });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
    const report = JSON.parse(await readFile(join(dir, "main.kernel-discovery.json"), "utf8")) as { loops: DiscoveredLoop[] };
    const by = new Map<string, DiscoveredLoop[]>();
    for (const l of report.loops) by.set(l.function, [...(by.get(l.function) ?? []), l]);
    return by;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const first = (m: Map<string, DiscoveredLoop[]>, fn: string): DiscoveredLoop => {
  const l = m.get(fn)?.[0];
  if (!l) throw new Error(`no loop in ${fn}: ${[...m.keys()].join(", ")}`);
  return l;
};

const ACCEPTED = `
export function saxpy(out: Float32Array, a: Float32Array, b: Float32Array, k: number, n: number): void {
  for (let i = 0; i < n; i++) out[i] = a[i]! * k + Math.sqrt(b[i * 2 + 1]!);
}
export function copyInts(out: Uint32Array, a: Uint32Array, n: number): void { for (let i = 0; i < n; i++) out[i] = a[i + 1]! | 0; }
export function records(out: Float32Array, src: Float64Array, ox: number, n: number): void {
  for (let i = 0; i < n; i++) { const b = i * 4, a = i * 3; out[b] = src[a]! - ox; out[b + 1] = src[a + 1]!; out[b + 2] = src[a + 2]!; out[b + 3] = 1; }
}
export function strided(out: Float32Array, p: Float32Array): void {
  for (let i = 0; i < p.length; i += 3) { out[i] = p[i]! * 2; out[i + 1] = p[i + 1]!; out[i + 2] = p[i + 2]!; }
}
export function lanes(out: Float32Array, m: Float32Array, n: number): void { for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = m[i * 4 + k]! * 2; }
console.log(saxpy, copyInts, records, strided, lanes);
`;

describe("kernel discovery: accepted loops", () => {
  test("a map over typed arrays, a copy, records, a stride and lanes of an inner loop", async () => {
    const m = await loops(ACCEPTED);
    expect(first(m, "saxpy")).toMatchObject({ verdict: "accept", precision: "relaxed", reads: ["a", "b"], writes: ["out"], counted: "entry" });
    expect(first(m, "saxpy").uniforms.sort()).toEqual(["k", "n"]);
    expect(first(m, "copyInts")).toMatchObject({ verdict: "accept", precision: "exact" });
    expect(first(m, "records")).toMatchObject({ verdict: "accept", precision: "relaxed", reads: ["src"], writes: ["out"] });
    expect(first(m, "strided")).toMatchObject({ verdict: "accept" });
    expect(first(m, "lanes")).toMatchObject({ verdict: "accept", depth: 0 });
  });
});

const REFUSED: [string, string, string, string][] = [
  ["a recurrence", "carried", "carries 's' from one iteration to the next (each iteration needs the last one's value", "let s = 0; for (let i = 0; i < a.length; i++) s = s * 2 + a[i]!; out[0] = s;"],
  ["a gather", "gather", "reads 'a' at 'idx[i]'", "for (let i = 0; i < idx.length; i++) out[i] = a[idx[i]!]!;"],
  ["a scatter", "scatter", "writes 'out' at 'idx[i]'", "for (let i = 0; i < idx.length; i++) out[idx[i]!] = a[i]!;"],
  ["a call", "call", "calls 'clamped'", "for (let i = 0; i < n; i++) out[i] = clamped(a[i]!);"],
  ["a JS array", "js-array", "writes the JS array 'list'", "for (let i = 0; i < n; i++) list[i] = a[i]!;"],
  ["a write another iteration reads", "dependence", "reads 'out[i + 1]'", "for (let i = 0; i < n; i++) out[i] = out[i + 1]!;"],
  ["8-bit writes", "storage", "writes u8 elements", "for (let i = 0; i < n; i++) bytes[i] = i;"],
  ["an overlapping stride", "scatter", "iterations overlap", "for (let i = 0; i < n; i += 2) { out[i] = 1; out[i + 2] = 2; }"],
  ["a while loop", "shape", "a while loop", "let i = 0; while (i < n) { out[i] = 0; i++; }"],
  ["a break", "control", "leaves the loop early", "for (let i = 0; i < n; i++) { if (a[i]! < 0) break; out[i] = a[i]!; }"],
  ["a step that is not a constant", "shape", "is not 'i++' or 'i += k' with a constant k", "for (let i = 0; i < n; i += Math.floor(a[0]!)) out[i] = 0;"],
  // An inner loop's literal range bounds its indexes only for integer literals: `k < 2.5` reaches 2, past [0, 1.5].
  ["an inner loop with a non-integer literal bound", "shape", "is bounded at the non-integer 2.5", "for (let i = 0; i < n; i++) for (let k = 0; k < 2.5; k++) out[i * 3 + k] = a[i * 3 + k]!;"],
  ["an inner loop with a non-integer literal start", "shape", "starts at the non-integer 0.5", "for (let i = 0; i < n; i++) for (let k = 0.5; k < 3; k++) out[i] = a[i * 3 + k]!;"],
  // An inner induction its body writes leaves its range behind.
  ["an inner induction the body writes", "shape", "writes the inner loop's induction variable 'k'", "for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { out[i * 3 + k] = a[i * 3 + k]!; k = k + 1; }"],
  // The analyzed loop itself: a non-integer literal start (every index a non-index) or bound (the host's int32 guard).
  ["a non-integer literal start", "shape", "the induction variable 'i' starts at the non-integer 0.5", "for (let i = 0.5; i < n; i++) out[0] = a[i]!;"],
  ["a non-integer literal bound", "shape", "the induction variable 'i' is bounded at the non-integer 2.5", "for (let i = 0; i < 2.5; i++) out[i] = a[i]!;"],
];

describe("kernel discovery: one refusal per reason", () => {
  for (const [name, category, reason, body] of REFUSED) {
    test(name, async () => {
      const m = await loops(`function twice(x: number): number { return x * 2; }
function clamped(x: number): number { if (x < 0) return 0; return x; }
export function f(out: Float32Array, a: Float32Array, idx: Uint32Array, bytes: Uint8Array, list: number[], n: number): void { ${body} }
console.log(f, twice, clamped);`);
      const l = first(m, "f");
      expect(l.verdict).toBe("refuse");
      expect(l.category).toBe(category);
      expect(l.reason).toContain(reason);
    });
  }
});

describe("kernel discovery: untyped JavaScript, as a compiled-in package lowers it", () => {
  test("an untyped bound, an untyped element read, an untyped for…of, and a local typed array", async () => {
    const m = await loops(`import { jsaxpy, fill, total, sumOf } from "./lib.js";\nconsole.log(jsaxpy, fill, total, sumOf);`, `
export function jsaxpy(out, a, k, n) { for (let i = 0; i < n; i++) out[i] = a[i] * k; }
export function fill(n) { const out = new Float32Array(n); for (let i = 0; i < out.length; i++) out[i] = i * 0.5; return out; }
export function total(a) { let s = 0; for (let i = 0, l = a.length; i < l; i++) s += a[i]; return s; }
export function sumOf(xs) { let s = 0; for (const x of xs) s += x; return s; }
`);
    // Parameters: nothing in the program says which typed array they hold.
    expect(first(m, "jsaxpy")).toMatchObject({ verdict: "refuse", category: "untyped", counted: "entry" });
    expect(first(m, "jsaxpy").reason).toContain("the array written 'out' is untyped and the program stores no single typed-array kind in it");
    expect(first(m, "fill")).toMatchObject({ verdict: "accept", writes: ["out"] });
    // A sum of an untyped parameter's elements: no caller says which typed array it is.
    expect(first(m, "total")).toMatchObject({ verdict: "refuse", category: "untyped", counted: "entry" });
    expect(first(m, "sumOf")).toMatchObject({ verdict: "refuse", category: "shape", reason: "a for…of loop over an untyped iterable (the iterator protocol)" });
  });
});

/** A billboard-like upload in untyped code: arrays held in properties, each stored with one kind, and an untyped bound. */
const GUARDED = `
var F32 = Float32Array;
export function make(n) { return { count: n, _data: new F32(n * 16), _anchor: new Float64Array(n * 3) }; }
export function scratch(n) { return { _sorted: new F32(n * 16), _mixed: new F32(4) }; }
export function grow(s, n) { s._mixed = new Int32Array(n); }
export function upload(sys, sc, foX, foY, foZ) {
  const count = sys.count, src = sys._data, anchors = sys._anchor, dest = sc._sorted;
  for (let index = 0; index < count; index++) {
    const base = index * 16, a = index * 3;
    dest[base] = anchors[a] - foX;
    dest[base + 1] = anchors[a + 1] - foY;
    dest[base + 2] = anchors[a + 2] - foZ;
    for (let field = 3; field < 16; field++) dest[base + field] = src[base + field];
  }
}
export function mixed(sys, sc) { const count = sys.count, m = sc._mixed, src = sys._data; for (let i = 0; i < count; i++) m[i] = src[i]; }
`;

describe("kernel discovery: untyped loops under run-time guards", () => {
  test("a billboard-like upload is accepted, with the checks a run makes", async () => {
    const m = await loops(`import { make, scratch, grow, upload, mixed } from "./lib.js";\nconsole.log(make, scratch, grow, upload, mixed);`, GUARDED);
    const l = first(m, "upload");
    expect(l).toMatchObject({ verdict: "accept", precision: "relaxed", reads: ["anchors", "src"], writes: ["dest"] });
    expect(l.guards).toEqual(["'count' is an int32 number", "'dest' is a Float32Array", "'anchors' is a Float64Array", "'foX' is a number", "'foY' is a number",
      "'foZ' is a number", "'src' is a Float32Array", "'dest' does not overlap 'anchors'", "'dest' does not overlap 'src'"]);
    // The inner loop alone is a copy.
    expect(m.get("upload")![1]).toMatchObject({ verdict: "accept", precision: "exact", depth: 1 });
  });
  test("a property stored from a local the function never reassigns has its initializer's kind", async () => {
    // With experimentalPageBuffersStayPage an untyped \`new Float64Array(n)\` is an untyped value: the store through
    // \`next\` is judged by the local's initializer, and the upload keeps its 'anchors' guard.
    const regrow = `${GUARDED}\nexport function regrow(s, n) { const next = new Float64Array(n * 3); next.set(s._anchor); s._anchor = next; }\n`;
    const names = "make, scratch, grow, upload, mixed, regrow";
    for (const options of [{}, { experimentalPageBuffersStayPage: true }]) {
      const m = await reported(`import { ${names} } from "./lib.js";\nconsole.log(${names});`, regrow, options);
      expect([options, first(m, "upload").verdict, first(m, "upload").guards]).toEqual([options, "accept", expect.arrayContaining(["'anchors' is a Float64Array"])]);
    }
    // A local assigned again may hold anything by the store: no kind.
    const reassigned = `${GUARDED}\nexport function regrow(s, n, old) { let next = new Float64Array(n * 3); if (n > 9) next = old; s._anchor = next; }\n`;
    const m = await reported(`import { ${names} } from "./lib.js";\nconsole.log(${names});`, reassigned, { experimentalPageBuffersStayPage: true });
    expect(first(m, "upload")).toMatchObject({ verdict: "refuse", category: "untyped" });
  });
  test("a property stored with two kinds has no kind to compile for", async () => {
    const m = await loops(`import { make, scratch, grow, upload, mixed } from "./lib.js";\nconsole.log(make, scratch, grow, upload, mixed);`, GUARDED);
    expect(first(m, "mixed")).toMatchObject({ verdict: "refuse", category: "untyped" });
    expect(first(m, "mixed").reason).toContain("'m' is untyped and the program stores no single typed-array kind in it");
  });
});

describe("kernel discovery: through small calls, DataView records, inner loops", () => {
  test("view accessors, wrappers and an inner loop with an invariant bound", async () => {
    const m = await loops(`
class Rec {
  readonly view: DataView;
  constructor(bytes: Uint8Array) { this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  getA(i: number): number { return this.view.getFloat32(i * 16 + 4, true); }
  setA(i: number, v: number): void { this.view.setFloat32(i * 16 + 4, v, true); }
  getB(i: number): number { return this.view.getUint32(i * 16, true); }
  setOdd(i: number, v: number): void { this.view.setFloat32(i * 16 + 2, v, true); }
  setNext(i: number, v: number): void { this.view.setFloat32(i * 16 + 20, v, true); }
}
function twice(x: number): number { return x * 2; }
const W = 64;
export function records(r: Rec, n: number): void { for (let i = 0; i < n; i++) { const a = Math.fround(r.getA(i) + 0.5); r.setA(i, twice(a)); } }
export function words(r: Rec, out: Uint32Array, n: number): void { for (let i = 0; i < n; i++) out[i] = r.getB(i); }
export function odd(r: Rec, n: number): void { for (let i = 0; i < n; i++) r.setOdd(i, 1); }
export function next(r: Rec, n: number): void { for (let i = 0; i < n; i++) r.setNext(i, r.getA(i)); }
export function rows(src: Float32Array, out: Float32Array, n: number): void { for (let y = 0; y < n; y++) { let s = 0; for (let k = 0; k < W; k++) s += src[y * W + k]!; out[y] = s; } }
export function cols(out: Float32Array, n: number): void { for (let y = 0; y < n; y++) for (let x = 0; x < W; x++) out[y * W + x] = x; }
console.log(records, words, odd, next, rows, cols, new Rec(new Uint8Array(64)));`);
    expect(first(m, "records")).toMatchObject({ verdict: "accept", precision: "relaxed", reads: ["r.view"], writes: ["r.view"] });
    expect(first(m, "words")).toMatchObject({ verdict: "accept", precision: "exact", reads: ["r.view"], writes: ["out"] });
    expect(first(m, "odd")).toMatchObject({ verdict: "refuse", category: "storage" });
    expect(first(m, "odd").reason).toContain("not a multiple of 4");
    expect(first(m, "next")).toMatchObject({ verdict: "refuse", category: "dependence" });
    // An inner loop over an invariant bound: each invocation runs it; its sum is the invocation's own.
    expect(first(m, "rows")).toMatchObject({ verdict: "accept", reads: ["src"], writes: ["out"] });
    // A write the inner variable moves, at a stride a value sets: not proven per iteration.
    expect(first(m, "cols")).toMatchObject({ verdict: "refuse", category: "scatter" });
  });
});

describe("kernel discovery: reductions", () => {
  test("sums, int32 sums, bitwise folds and min/max, each with its precision; a recurrence stays refused", async () => {
    const m = await loops(`
export function sum(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; }
export function sum32(a: Int32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s = (s + a[i]!) | 0; return s; }
export function bits(a: Uint32Array): number { let o = 0, x = 0; for (let i = 0; i < a.length; i++) { o = o | a[i]!; x = x ^ a[i]!; } return o + x; }
export function aabb(p: Float32Array): number {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const x = p[i]!; if (x < lo) lo = x; if (x > hi) hi = x; }
  return hi - lo;
}
export function scaled(p: Float32Array, k: number): number { let lo = Infinity; for (let i = 0; i < p.length; i++) lo = Math.min(lo, p[i]! * k); return lo; }
export function mixed(a: Float32Array, out: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) { out[i] = a[i]! * 2; s += a[i]!; } return s; }
export function crc(b: Uint8Array, t: Int32Array): number { let c = -1; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]!) & 0xff]! ^ (c >>> 8); return c; }
export function read(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]!; a[i] = s; } return s; }
function popcnt(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
export function count(w: Int32Array): number { let n = 0; for (let i = 0; i < w.length; i++) n += popcnt(w[i]!); return n; }
export function worst(a: Float32Array, b: Float32Array, n: number): number { let e = 0; for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) e = Math.max(e, Math.abs(a[v * 3 + k]! - b[v * 3 + k]!)); return e; }
console.log(sum, sum32, bits, aabb, scaled, mixed, crc, read, count, worst);`);
    expect(first(m, "sum")).toMatchObject({ verdict: "accept", precision: "relaxed", reductions: [{ name: "s", op: "sum", precision: "relaxed" }] });
    expect(first(m, "sum32")).toMatchObject({ verdict: "accept", precision: "exact", reductions: [{ name: "s", op: "sum", precision: "exact" }] });
    expect(first(m, "bits")).toMatchObject({ verdict: "accept", precision: "exact", reductions: [{ name: "o", op: "or", precision: "exact" }, { name: "x", op: "xor", precision: "exact" }] });
    // Comparisons of the array's own f32 values, as JavaScript compares them: exact.
    expect(first(m, "aabb")).toMatchObject({ verdict: "accept", precision: "exact", reductions: [{ name: "lo", op: "min", precision: "exact" }, { name: "hi", op: "max", precision: "exact" }] });
    // A min of values computed in f64 (the GPU computes them in f32): relaxed.
    expect(first(m, "scaled")).toMatchObject({ verdict: "accept", precision: "relaxed", reductions: [{ name: "lo", op: "min", precision: "relaxed" }] });
    expect(first(m, "mixed")).toMatchObject({ verdict: "accept", writes: ["out"], reductions: [{ name: "s", op: "sum" }] });
    // A count through a multi-statement helper (popcount reassigns its parameter): an integer sum, exact.
    expect(first(m, "count")).toMatchObject({ verdict: "accept", precision: "exact", reductions: [{ name: "n", op: "sum", precision: "exact" }] });
    // A max folded inside an inner loop.
    expect(first(m, "worst")).toMatchObject({ verdict: "accept", reductions: [{ name: "e", op: "max" }] });
    // crc32's register: each step indexes the table with the last one's value.
    expect(first(m, "crc")).toMatchObject({ verdict: "refuse", category: "carried" });
    // A scan: the running value is read by a store, not only folded.
    expect(first(m, "read")).toMatchObject({ verdict: "refuse", category: "carried" });
  });
});

describe("kernel discovery: count mode", () => {
  test("each loop reports its trips: per entry for a counted loop, per iteration otherwise", async () => {
    const dir = await mkdtemp(join(tmpdir(), "scriptw-discover-count-"));
    try {
      await writeFile(join(dir, "main.ts"), `${ACCEPTED}
const n = 100, out = new Float32Array(n * 4), a = new Float32Array(n * 4), b = new Float32Array(n * 2), u = new Uint32Array(n + 1), o2 = new Uint32Array(n);
for (let f = 0; f < 3; f++) { saxpy(out, a, b, 2, n); copyInts(o2, u, n); lanes(out, a, n); strided(out, new Float32Array(30)); }
let w = 0;
while (w < 7) w++;
console.log(w);
`);
      const outPath = join(dir, "main.wasm");
      const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath, outputKind: "wasmgc", experimentalKernelDiscovery: "count" });
      if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
      const report = JSON.parse(await readFile(join(dir, "main.kernel-discovery.json"), "utf8")) as { mode: string; loops: DiscoveredLoop[] };
      expect(report.mode).toBe("count");
      const trips = new Map<number, number>(), entries = new Map<number, number>();
      (globalThis as { __kernelDiscovery?: unknown }).__kernelDiscovery = {
        enter(site: number, bound: number, start: number, inclusive: boolean, step: number) {
          trips.set(site, (trips.get(site) ?? 0) + Math.max(0, Math.ceil((Number(bound) - start + (inclusive ? 1 : 0)) / step)));
          entries.set(site, (entries.get(site) ?? 0) + 1);
        },
        step(site: number) { trips.set(site, (trips.get(site) ?? 0) + 1); },
      };
      const inst = await instantiateWasmGc(await readFile(outPath));
      await inst.main();
      const at = (fn: string, k = 0) => report.loops.filter((l) => l.function === fn)[k]!;
      const tripsOf = (l: DiscoveredLoop) => trips.get(l.site) ?? 0;
      expect([tripsOf(at("saxpy")), entries.get(at("saxpy").site)]).toEqual([300, 3]);
      expect(tripsOf(at("copyInts"))).toBe(300);
      expect([tripsOf(at("lanes")), tripsOf(at("lanes", 1)), entries.get(at("lanes", 1).site)]).toEqual([300, 1200, 300]);
      expect(tripsOf(at("strided"))).toBe(30);
      const whileLoop = report.loops.find((l) => l.form === "while")!;
      expect([whileLoop.counted, tripsOf(whileLoop)]).toEqual(["iteration", 7]);
    } finally {
      delete (globalThis as { __kernelDiscovery?: unknown }).__kernelDiscovery;
      await rm(dir, { recursive: true, force: true });
    }
  }, 60000);
});
