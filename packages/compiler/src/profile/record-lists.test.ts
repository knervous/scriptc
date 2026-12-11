// project-gen's record build on a module's own tests: lists of numbers and lists of such lists, at parameters, results
// and locals, with node:test taken from the record build's runner. And an overlay's TypeScript copy of a JavaScript
// module, which a build reads in place of the module.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { compile } from "../index.js";
import { instantiateWasmGc } from "../backend/wasmgc/host.js";
import { withNodeTestRunner } from "./project-gen.js";
import { readOverlay } from "./overlay.js";

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const fresh = (): string => { const d = mkdtempSync(join(tmpdir(), "scriptw-record-lists-")); dirs.push(d); return d; };

const LIB = `export function spread(points, x) {
  let far = 0
  for (const [px, pz] of points) far = Math.max(far, Math.hypot(px - x, pz))
  return far
}
export function finish(values) {
  const scaled = []
  for (const v of values) scaled.push(v * 2)
  const first = values.length ? values[0] : null
  return scaled
}
export function rows() {
  return [[1, 2], 'x']
}
`;
const TESTS = `import test from 'node:test'
import { finish, rows, spread } from './lib.mjs'
test('lists', () => {
  if (spread([[0, 1], [3, 4]], 1) <= 0) throw new Error('spread')
  if (finish([1, 2, 3]).length !== 3 || finish([]).length !== 0) throw new Error('finish')
  if (rows().length !== 2) throw new Error('rows')
})
`;

test("the record build of a test file sees lists of numbers and lists of such lists", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), LIB);
  writeFileSync(join(dir, "lib.test.mjs"), TESTS);
  mkdirSync(out, { recursive: true });
  const r = await withNodeTestRunner(out, () => compile(join(dir, "lib.test.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never));
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  await mod.main();
  await new Promise((ok) => setTimeout(ok, 20));
  const ex = mod.instance.exports as Record<string, (i?: number) => number>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; slots: number; sites: { kind: string; file: string; fn: string; name?: string; param?: string }[] };
  const slots = table.slots;
  const saw = (kind: string, fn: string, param = ""): string => table.sites.flatMap((s, k) => s.kind === kind && s.file === join(dir, "lib.mjs") && (s.name ?? s.fn) === fn && (s.param ?? "") === param
    ? [table.kinds.filter((_, j) => ex["__prof_get"]!(k * slots + 1 + j) > 0).join(",")] : []).join(" ");
  expect(saw("param", "spread", "points")).toBe("numberLists");
  expect(saw("param", "finish", "values")).toBe("emptyList,numbers");
  expect(saw("return", "finish")).toBe("emptyList,numbers");
  expect(saw("local", "finish", "scaled")).toBe("emptyList");
  expect(saw("local", "finish", "first")).toBe("null,int32");
  expect(saw("return", "rows")).toBe("array");
}, 120_000);

test("an overlay's TypeScript copy of a JavaScript module is read in its place while the module is unchanged", async () => {
  const dir = fresh(), out = join(dir, "gen"), copy = `export function spread(points: number[][], x: number): number {
  let far = 0
  for (const p of points) far = Math.max(far, Math.hypot(p[0]! - x, p[1]!))
  return far
}
`;
  writeFileSync(join(dir, "lib.mjs"), "export function spread(points, x) { return points.length + x }\n");
  writeFileSync(join(dir, "main.ts"), "import { spread } from './lib.mjs'\nconsole.log(spread([[0, 1]], 2))\n");
  mkdirSync(join(out, "src"), { recursive: true });
  writeFileSync(join(out, "src", "lib.mts"), copy);
  const base = createHash("sha256").update(readFileSync(join(dir, "lib.mjs"), "utf8")).digest("hex");
  writeFileSync(join(out, "overlay.json"), JSON.stringify({ schema: "scriptw-overlay/1", root: "..", files: [{ path: "lib.mjs", copy: "src/lib.mts", base, edits: 1, fences: 0, as: "lib.mts" }] }));
  expect([...readOverlay(out)!.virtual.keys()]).toEqual([join(dir, "lib.mts")]);
  const ir = (await compile(join(dir, "main.ts"), { outputKind: "ir", outPath: join(dir, "main.ir"), outDir: dir, profile: out } as never)) as { ok: boolean; overlay?: { used: string[]; stale: string[] } };
  expect(ir.ok).toBe(true);
  expect(ir.overlay).toEqual({ used: [join(dir, "lib.mjs")], stale: [] });
  expect(readFileSync(join(dir, "main.ir"), "utf8")).toContain("hypot");
  writeFileSync(join(dir, "lib.mjs"), "export function spread(points, x) { return points.length * x }\n");
  expect(readOverlay(out)!.virtual.size).toBe(0);
}, 120_000);

const CLASSES = `function Plant(sku, price) { this.sku = sku; this.price = price; }
Plant.prototype.label = function () { return this.sku; };
function Seedling(sku, price, weeks) { Plant.call(this, sku, price); this.weeks = weeks; }
Seedling.prototype = Object.create(Plant.prototype);
Seedling.prototype.constructor = Seedling;
class Shelf { constructor(name) { this.name = name; this.plants = []; } put(plant) { this.plants.push(plant); return this; } }
function describe(plant) { var shelf; shelf = new Shelf("front"); shelf.put(plant); return plant.label(); }
function both(thing) { return thing.name || thing.sku; }
function wrap(x) { var box = { value: x, size: 1 }; return box.value; }
wrap("s"); wrap(2);
var out = [];
out.push(describe(new Plant("a", 1)), describe(new Seedling("b", 2, 6)), describe(new Plant("c", "3")));
out.push(both(new Shelf("back")), both(new Plant("d", 4)), both({ name: "plain" }));
console.log(out.join(" "));
export {};
`;

test("the record build tells which class made each object: ES5 constructors, classes, and stores into this", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), CLASSES);
  mkdirSync(out, { recursive: true });
  const r = await compile(join(dir, "lib.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never);
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  await mod.main();
  const ex = mod.instance.exports as Record<string, (i?: number) => number | string>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; slots: number; sites: { kind: string; fn: string; name?: string; param?: string; start: number }[] };
  const keys = Array.from({ length: ex["__prof_cls_n"]!() as number }, (_, c) => JSON.parse(String(ex["__prof_cls_key"]!(c + 1))) as { kind: string; name: string });
  const classes = (k: number): string => [0, 1].map((j) => ex["__prof_cls"]!(k * 2 + j) as number).filter((c) => c > 0).map((c) => `${keys[c - 1]!.kind}:${keys[c - 1]!.name}`).join(",");
  const counts = (k: number): number[] => [0, 1, 2].map((j) => ex["__prof_get"]!(k * table.slots + 1 + table.kinds.length + j) as number);
  const at = (kind: string, fn: string, param = ""): number => table.sites.findIndex((s) => s.kind === kind && (s.name ?? s.fn) === fn && (s.param ?? "") === param);
  // A parameter that saw Plants and a Seedling: two classes, nothing else.
  expect(classes(at("param", "describe", "plant"))).toBe("function:Plant,function:Seedling");
  expect(counts(at("param", "describe", "plant"))).toEqual([2, 1, 0]);
  // A class instance, an ES5 instance and a plain object: two classes and one object of none.
  expect(classes(at("param", "both", "thing"))).toBe("class:Shelf,function:Plant");
  expect(counts(at("param", "both", "thing"))).toEqual([1, 1, 1]);
  // A hoisted var's undefined before its first store is not recorded; the store is.
  const shelf = at("local", "describe", "shelf");
  expect(table.kinds.filter((_, j) => (ex["__prof_get"]!(shelf * table.slots + 1 + j) as number) > 0)).toEqual(["instance"]);
  expect(classes(shelf)).toBe("class:Shelf");
  // An object literal's keys: what each held.
  const key = (name: string) => table.kinds.filter((_, j) => (ex["__prof_get"]!(table.sites.findIndex((s) => s.kind === "property" && s.param === name) * table.slots + 1 + j) as number) > 0).join(",");
  expect(key("value")).toBe("int32,string");
  // Stores into this: one field site per store, here a number and, once, a string.
  const price = table.sites.flatMap((s, k) => (s.kind === "field" && s.start === CLASSES.indexOf("this.price") ? [k] : []))[0]!;
  expect(table.kinds.filter((_, j) => (ex["__prof_get"]!(price * table.slots + 1 + j) as number) > 0)).toEqual(["int32", "string"]);
}, 120_000);

const MAPS = `function Plant(sku) { this.sku = sku; }
function Shop() { this.items = {}; }
Shop.prototype.add = function (plant) { if (!this.items[plant.sku]) this.items[plant.sku] = plant; };
Shop.prototype.find = function (sku) { return Object.prototype.hasOwnProperty.call(this.items, sku) ? this.items[sku] : null; };
var shop = new Shop(), skus = ["a", "b", "a"];
for (var i = 0; i < skus.length; i++) shop.add(new Plant(skus[i]));
var counts = {};
skus.forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
console.log(shop.find("a").sku, shop.find("z"), counts.a);
export {};
`;

test("the record build sees each value stored by a computed key and each one read so, a miss as undefined", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), MAPS);
  mkdirSync(out, { recursive: true });
  const r = await compile(join(dir, "lib.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never);
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  await mod.main();
  const ex = mod.instance.exports as Record<string, (i?: number) => number>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; slots: number; sites: { kind: string; start: number; end: number }[] };
  const saw = (kind: string, text: string, from = 0): string => {
    const start = MAPS.indexOf(text, from), k = table.sites.findIndex((s) => s.kind === kind && s.start === start && s.end === start + text.length);
    return k < 0 ? "(no site)" : table.kinds.filter((_, j) => ex["__prof_get"]!(k * table.slots + 1 + j) > 0).join(",") + ` x${ex["__prof_get"]!(k * table.slots)}`;
  };
  // A store by key: the values; a read by key: what it found, undefined where it found nothing.
  expect(saw("element", "this.items[plant.sku] = plant")).toBe("object x2");
  expect(saw("lookup", "this.items[plant.sku]")).toBe("undefined,object x3");
  expect(saw("lookup", "this.items[sku]", MAPS.indexOf("?"))).toBe("object x1");
  expect(saw("element", "counts[k] = (counts[k] || 0) + 1")).toBe("int32 x3");
  expect(saw("lookup", "counts[k]", MAPS.indexOf("(counts[k]"))).toBe("undefined,int32 x3");
  // A list read by index and a hasOwnProperty probe are not lookups.
  expect(table.sites.filter((s) => s.kind === "lookup").length).toBe(3);
}, 120_000);

test("a TypeScript copy of a module that reassigns an exported let: importers read the live value", async () => {
  const dir = fresh(), out = join(dir, "gen"), base = "export let count = 0\nexport function bump(n) { count += n; return count }\n";
  writeFileSync(join(dir, "lib.mjs"), base);
  writeFileSync(join(dir, "main.mjs"), "import { count, bump } from './lib.mjs'\nconsole.log('before', count)\nbump(5)\nbump(2)\nconsole.log('after', count)\n");
  const { writeOverlay } = await import("./overlay.js");
  writeOverlay(out, dir, new Map([[join(dir, "lib.mjs"), { base, text: "export let count: number = 0\nexport function bump(n: number): number { count += n; return count }\n", edits: 2, fences: 0, as: join(dir, "lib.mts") }]]));
  const r = await compile(join(dir, "main.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], experimentalTsNativeAny: true,
    outPath: join(dir, "app.wasm"), outDir: join(dir, "build"), profile: out } as never) as { ok: boolean; overlay?: { used: string[] } };
  expect(r.ok).toBe(true);
  expect(r.overlay?.used).toEqual([join(dir, "lib.mjs")]);
  const lines: string[] = [], log = console.log;
  console.log = (...a: unknown[]) => { lines.push(a.join(" ")); };
  try { await (await instantiateWasmGc(new Uint8Array(readFileSync(join(dir, "app.wasm"))), { error: () => {} })).main(); } finally { console.log = log; }
  expect(lines).toEqual(["before 0", "after 7"]);
}, 120_000);

test("a hoisted var's undefined before its first store is not one of its values", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), `function pick(x) {
  var chosen;
  chosen = x.name;
  var later = chosen + "!";
  return later;
}
console.log(pick({ name: "a" }) + pick({ name: "b" }));
`);
  mkdirSync(out, { recursive: true });
  const r = await compile(join(dir, "lib.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never);
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  await mod.main();
  const ex = mod.instance.exports as Record<string, (i?: number) => number>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; slots: number; sites: { kind: string; fn: string; name?: string; param?: string }[] };
  const saw = (param: string): string => table.sites.flatMap((s, k) => s.kind === "local" && (s.param ?? "") === param
    ? [table.kinds.filter((_, j) => ex["__prof_get"]!(k * table.slots + 1 + j) > 0).join(",")] : []).join(" ");
  // Before: "undefined,string", the hoisted binding's initial value counted as a value it holds.
  expect(saw("chosen")).toBe("string");
}, 120_000);
