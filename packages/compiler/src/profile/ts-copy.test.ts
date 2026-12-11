// project-gen's TypeScript copies of JavaScript modules: the run's types written in, list types only where the list
// stays in the module, and the copy kept only where the program type-checks with it.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { closeSourceParser } from "../frontend/ts7/source-parser-node.js";
import { applyEdits } from "../migrate/engine.js";
import { copyEdits, copyRefusal, importersOf, planCopies, typeScriptCopyPath, type CopySite } from "./ts-copy.js";

const dirs: string[] = [];
afterAll(() => { closeSourceParser(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const LIB = `export function spread(points, x) {
  let far = 0
  for (const p of points) far = Math.max(far, Math.hypot(p[0] - x, p[1]))
  return far
}
function total(values) {
  let sum = 0
  for (const v of values) sum += v
  return sum
}
export function scaled(input, k) {
  const out = []
  for (const v of input) out.push(v * k)
  const kept = input
  return { sum: total(out), kept: kept.length }
}
export function made(k) {
  const list = [k, k]
  return list
}
export function stored(k) {
  const list = [k]
  return { list }
}
`;
// The sites a run of the module would have decided (offsets into LIB).
function sites(file: string): CopySite[] {
  // A function's span starts at its `export`.
  const fn = (name: string) => { const start = LIB.indexOf(name === "total" ? `function ${name}` : `export function ${name}`); return { start, end: LIB.indexOf("\n}\n", start) + 2 }; };
  const local = (name: string, after: string, type: string): CopySite => { const at = LIB.indexOf(` ${name} =`, LIB.indexOf(after)) + 1; return { file, kind: "local", start: at, end: at + name.length, param: name, fn: "", type }; };
  return [
    { file, kind: "param", ...fn("spread"), index: 0, param: "points", fn: "spread", type: "numberLists" },
    { file, kind: "param", ...fn("spread"), index: 1, param: "x", fn: "spread", type: "int32" },
    { file, kind: "param", ...fn("total"), index: 0, param: "values", fn: "total", type: "numbers" },
    { file, kind: "param", ...fn("scaled"), index: 0, param: "input", fn: "scaled", type: "numbers" },
    local("out", "export function scaled", "emptyList"),
    local("kept", "export function scaled", "numbers"),
    local("list", "export function made", "numbers"),
    local("list", "export function stored", "numbers"),
  ];
}

test("list types go only where the list is the module's own and stays in it", () => {
  const file = "/virtual/lib.mjs";
  const { edits, left } = copyEdits(file, LIB, sites(file), [], false);
  const copy = applyEdits(LIB, edits);
  expect(edits.every((e) => e.file === "/virtual/lib.mts" && e.level === "assume")).toBe(true);
  // A number at an exported function's parameter, and lists made here and handed to an internal function.
  expect(copy).toContain("export function spread(points, x: number)");
  expect(copy).toContain("function total(values: number[])");
  expect(copy).toContain("const out: number[] = []");
  expect(edits.find((e) => e.summary.includes("'out'"))!.summary).toContain("as it is handed to 'total'");
  // Not: an exported function's list, a list read from an argument, a list returned or stored in an object.
  expect(left).toEqual(expect.arrayContaining([
    "'points' in 'spread' (number[][]): its function is called from outside the module",
    "'input' in 'scaled' (number[]): its function is called from outside the module",
    "'kept' in 'scaled' (number[]): it holds a list the module did not make",
    "'list' in 'made' (number[]): it is returned from 'made'",
    "'list' in 'stored' (number[]): it is stored in an object",
  ]));
  // Every importer TypeScript: the exported functions' lists are typed too.
  const across = applyEdits(LIB, copyEdits(file, LIB, sites(file), [], true).edits);
  expect(across).toContain("export function spread(points: number[][], x: number)");
  expect(across).toContain("const kept: number[] = input");
});

test("a module that is not an ES module gets no copy; one with top-level state does; importers by relative path", () => {
  expect(copyRefusal("/virtual/a.mjs", "let count = 0\nexport function f() { return count++ }\n")).toBeNull();
  expect(copyRefusal("/virtual/b.js", "module.exports = function f(x) { return x }\n")).toBe("it is not an ES module");
  expect(copyRefusal("/virtual/c.mjs", "const k = 2\nexport function f(x) { return x * k }\n")).toBeNull();
  expect(typeScriptCopyPath("/virtual/c.mjs")).toBe("/virtual/c.mts");
  expect(typeScriptCopyPath("/virtual/c.js")).toBe("/virtual/c.ts");
  const files = new Map([["/p/main.ts", "import { f } from './lib/c.mjs'\n"], ["/p/other.mjs", "const m = await import('./lib/c.mjs')\n"], ["/p/lib/c.mjs", ""], ["/p/x.ts", "import './y.mjs'\n"]]);
  expect(importersOf("/p/lib/c.mjs", files)).toEqual(["/p/main.ts", "/p/other.mjs"]);
});

test("the copy is checked in the program: it keeps JavaScript's leniency where it adds no types, its types must check", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  // Untyped parameters, an empty Set and an object literal that grows: what JavaScript allows, the copy allows.
  writeFileSync(join(dir, "lib.mjs"), `export function sum(values, k) {
  let total = 0
  for (const v of values) total += v * k
  const seen = new Set()
  seen.add(total)
  const entry = { total }
  entry.size = seen.size
  return entry.total
}
export function label(name) { return name.toUpperCase() }
`);
  writeFileSync(join(dir, "main.mjs"), "import { label, sum } from './lib.mjs'\nconsole.log(sum([1, 2], 3), label('a'))\n");
  const text = (await import("node:fs")).readFileSync(join(dir, "lib.mjs"), "utf8");
  const at = (s: string) => text.indexOf(s);
  const fnSpan = (name: string) => ({ start: at(`function ${name}`) - 7, end: text.indexOf("\n}", at(`function ${name}`)) + 2 });
  const lib = join(dir, "lib.mjs");
  const run: CopySite[] = [
    { file: lib, kind: "param", ...fnSpan("sum"), index: 1, param: "k", fn: "sum", type: "int32" },
    // A wrong type, as a run of other calls could decide: the check drops it.
    { file: lib, kind: "param", start: at("export function label"), end: text.indexOf("}\n", at("export function label")) + 1, index: 0, param: "name", fn: "label", type: "boolean" },
  ];
  const { copies, leftOut } = await planCopies({ entry: join(dir, "main.mjs"), root: dir, files: new Map([[lib, text], [join(dir, "main.mjs"), ""]]), sites: run, declared: [], level: "assume", log: () => {} });
  expect(leftOut).toEqual([]);
  const c = copies.get(lib)!;
  expect(c.as).toBe(join(dir, "lib.mts"));
  expect(c.text).toContain("export function sum(values, k: number)");
  expect(c.text).toContain("new Set<any>()");
  expect(c.text).toContain("const entry: any = { total }");
  expect(c.text).toContain("export function label(name)");
  expect(c.dropped.map((d) => d.edit.summary)).toEqual(["'name' in 'label' is typed boolean, from the run"]);
  expect(c.functions).toEqual(["sum"]);
}, 120_000);

test("an ES5 program's modules, the entry included, are shaped as TypeScript reads them and checked together", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const files = new Map<string, string>([
    [join(dir, "util.js"), `export function toNumber(value, fallback) {
  if (typeof value === "string" && value !== "" && !isNaN(value)) return parseFloat(value);
  return typeof value === "number" ? value : fallback === undefined ? 0 : fallback;
}
export function extend(target) {
  for (var i = 1; i < arguments.length; i++) for (var k in arguments[i]) target[k] = arguments[i][k];
  return target;
}
`],
    [join(dir, "hub.js"), `var made = 0;
function Hub(name) {
  this.name = name;
  this.handlers = {};
  this.fired = 0;
  made++;
}
Hub.prototype.on = function (event, fn, context) {
  (this.handlers[event] || (this.handlers[event] = [])).push({ fn: fn, context: context || null });
  return this;
};
Hub.prototype.emit = function (event) {
  var args = Array.prototype.slice.call(arguments, 1), list = this.handlers[event] || [];
  for (var i = 0; i < list.length; i++) { list[i].fn.apply(list[i].context, args); this.fired++; }
  return list.length;
};
Hub.prototype.counts = function () {
  var byName = {};
  for (var k in this.handlers) byName[k] = this.handlers[k].length;
  return byName;
};
export default Hub;
`],
    [join(dir, "main.js"), `import Hub from "./hub.js";
import { toNumber, extend } from "./util.js";
function run(label) {
  var hub = new Hub(label), seen = [];
  hub.on("n", function (x) { seen.push(toNumber(x)); });
  hub.on("n", function (x) { seen.push(toNumber(x, -1)); }, null);
  hub.emit("n", "4", 5);
  return extend({}, { seen: seen.join(",") }, hub.counts());
}
console.log(JSON.stringify(run("a")));
`],
  ]);
  for (const [f, t] of files) writeFileSync(f, t);
  const util = join(dir, "util.js"), hub = join(dir, "hub.js"), main = join(dir, "main.js");
  const span = (f: string, from: string) => { const t = files.get(f)!, start = t.indexOf(from); return { start, end: t.indexOf("\n}", start) + 2 }; };
  const fnSpan = (f: string, from: string) => { const t = files.get(f)!, start = t.indexOf(from); return { start, end: t.indexOf("\n};", start) + 2 }; };
  const run: CopySite[] = [
    { file: util, kind: "param", ...span(util, "export function toNumber"), index: 1, param: "fallback", fn: "toNumber", kinds: ["int32", "undefined"] },
    { file: util, kind: "return", start: files.get(util)!.indexOf("parseFloat(value)"), end: files.get(util)!.indexOf("parseFloat(value)") + 17, fn: "toNumber", type: "number" },
    { file: hub, kind: "param", ...span(hub, "function Hub"), index: 0, param: "name", fn: "Hub", type: "string" },
    { file: hub, kind: "param", ...fnSpan(hub, "function (event, fn, context)"), index: 0, param: "event", fn: "on", type: "string" },
    { file: hub, kind: "param", ...fnSpan(hub, "function (event, fn, context)"), index: 2, param: "context", fn: "on", type: "undefined" },
    { file: main, kind: "param", ...span(main, "function run"), index: 0, param: "label", fn: "run", type: "string" },
  ];
  const { copies, leftOut } = await planCopies({ entry: main, root: dir, files, sites: run, declared: [], level: "assume", log: () => {} });
  expect(leftOut).toEqual([]);
  const h = copies.get(hub)!.text, u = copies.get(util)!.text, m = copies.get(main)!.text;
  // The class, its fields typed from what it assigns them, the run's types, an optional parameter, the rest array.
  expect(h).toContain("class Hub {\n  name!: string;\n  handlers!: Record<string, any>;\n  fired!: number;\n\n  constructor(name: string) {");
  expect(h).toContain("on(event: string, fn, context?) {");
  // The rest array's bindings on their own line, at the body's indentation (a method's: one step in).
  expect(h).toContain("emit(...args1: any[]) {\n    let event = args1[0];\n    var args = args1.slice(1)");
  expect(h).toContain("var byName: Record<string, any> = {};");
  expect(h).toContain("var made = 0;");
  expect(u).toContain("export function toNumber(value, fallback?: number): number {");
  expect(u).toContain("!isNaN(Number(value))");
  expect(u).toContain("export function extend(...args: any[]) {\n  let target = args[0];");
  // The entry has a copy too, checked as the program's root.
  expect(copies.get(main)!.as).toBe(join(dir, "main.ts"));
  expect(m).toContain("function run(label: string) {");
  expect(copies.get(hub)!.classes.map((c) => c.name)).toEqual(["Hub"]);
}, 180_000);

test("objects the run saw made by one class are typed by it, named as the module can name it; null and left-out stay possible", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const shapes = join(dir, "shapes.js"), shop = join(dir, "shop.js"), main = join(dir, "main.js");
  const files = new Map<string, string>([
    [shapes, `function Plant(sku, price) {
  this.sku = sku;
  this.price = price;
}
Plant.prototype.label = function () { return this.sku; };
function Pot(size) {
  this.size = size;
}
Pot.prototype.big = function () { return this.size > 2; };
export { Plant, Pot };
`],
    [shop, `import * as shapes from "./shapes.js";
export function find(list, sku, fallback) {
  var hit = null;
  for (var i = 0; i < list.length; i++) if (list[i].sku === sku) hit = list[i];
  return hit ? hit.price : fallback === undefined ? 0 : fallback;
}
export function show(plant) { return plant.label(); }
export function make(sku) { return new shapes.Plant(sku, 1); }
export function pot(size) { return new shapes.Pot(size); }
`],
    [main, `import { find, show, make, pot } from "./shop.js";
function total(plant, n) { return plant.price * n; }
function fits(pot) { return pot.big(); }
var p = make("a");
console.log(find([p], "a"), find([p], "b", 2), show(p), total(p, 3), fits(pot(3)));
`],
  ]);
  for (const [f, t] of files) writeFileSync(f, t);
  const t = (f: string) => files.get(f)!;
  const span = (f: string, from: string) => { const start = t(f).indexOf(from); return { start, end: t(f).indexOf("\n}", start) + 2 }; };
  const plant = { kind: "function" as const, name: "Plant", file: "shapes.js", start: t(shapes).indexOf("function Plant") };
  const potClass = { kind: "function" as const, name: "Pot", file: "shapes.js", start: t(shapes).indexOf("function Pot") };
  const hit = t(shop).indexOf("hit = null") ;
  const run: CopySite[] = [
    { file: shapes, kind: "param", ...span(shapes, "function Plant"), index: 0, param: "sku", fn: "Plant", type: "string" },
    { file: shapes, kind: "field", start: t(shapes).indexOf("this.price"), end: t(shapes).indexOf("this.price") + 18, fn: "Plant", type: "int32" },
    { file: shop, kind: "param", ...span(shop, "export function find"), index: 2, param: "fallback", fn: "find", kinds: ["int32", "undefined"] },
    { file: shop, kind: "local", start: hit, end: hit + 3, param: "hit", fn: "find", kinds: ["null", "object"], classes: [plant] },
    { file: shop, kind: "param", start: t(shop).indexOf("export function show"), end: t(shop).indexOf("plant.label(); }") + 16, index: 0, param: "plant", fn: "show", type: "object", classes: [plant] },
    { file: main, kind: "param", start: t(main).indexOf("function total"), end: t(main).indexOf("n; }") + 4, index: 0, param: "plant", fn: "total", type: "object", classes: [plant] },
    { file: main, kind: "param", start: t(main).indexOf("function fits"), end: t(main).indexOf("pot.big(); }") + 12, index: 0, param: "pot", fn: "fits", type: "object", classes: [potClass] },
  ];
  const { copies, leftOut } = await planCopies({ entry: main, root: dir, files, sites: run, declared: [], level: "assume", log: () => {} });
  expect(leftOut).toEqual([]);
  const s = copies.get(shop)!.text, m = copies.get(main)!.text, sh = copies.get(shapes)!.text;
  // The run's field type, on the class the copy writes.
  expect(sh).toContain("price!: number;");
  // A namespace import names the class; an optional parameter keeps its type; a local that held null may still.
  expect(s).toContain("export function show(plant: shapes.Plant) {");
  expect(s).toContain("export function find(list, sku, fallback?: number) {");
  expect(s).toContain("var hit: shapes.Plant | null = null;");
  // A module that does not import the classes gets one type-only import of them per module, on its own line after its
  // last import.
  expect(m.split("\n").slice(0, 3)).toEqual([`import { find, show, make, pot } from "./shop.js";`, `import type { Plant, Pot } from "./shapes.js";`, "function total(plant: Plant, n) { return plant.price * n; }"]);
  expect(m).toContain("function fits(pot: Pot) {");
  expect(m).toContain("function total(plant: Plant, n) {");
  // The assumptions read as sentences.
  const said = [...copies.values()].flatMap((c) => c.kept.map((e) => e.assumption ?? ""));
  expect(said).toEqual(expect.arrayContaining(["'hit' in 'find' holds only shapes.Plant or null values (the run saw nothing else)",
    "every call of 'total' passes a Plant to 'plant' (the run saw nothing else)", "nothing outside the class stores anything but a number in 'Plant.price' (the run saw nothing else)"]));
}, 180_000);

test("a class's map is typed by the values the run saw stored by key; a lookup that always found one, and its readers, say so", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const shop = join(dir, "shop.js"), main = join(dir, "main.js");
  const files = new Map<string, string>([
    [shop, `function Plant(sku, price) {
  this.sku = sku;
  this.price = price;
}
Plant.prototype.label = function () { return this.sku; };
function Shop() {
  this.items = {};
  this.count = 0;
}
Shop.prototype.add = function (plant) {
  if (!this.items[plant.sku]) this.count++;
  this.items[plant.sku] = plant;
};
Shop.prototype.find = function (sku) {
  return Object.prototype.hasOwnProperty.call(this.items, sku) ? this.items[sku] : null;
};
Shop.prototype.cost = function (sku) { return this.items[sku].price; };
export { Plant, Shop };
`],
    [main, `import { Plant, Shop } from "./shop.js";
var shop = new Shop();
shop.add(new Plant("a", 2));
function total(sku, n) { var plant = shop.find(sku); return plant.price * n; }
console.log(total("a", 3), shop.find("b"), shop.find("a").price, shop.cost("a"));
`],
  ]);
  for (const [f, t] of files) writeFileSync(f, t);
  const t = (f: string) => files.get(f)!;
  const at = (f: string, from: string, length = from.length) => ({ start: t(f).indexOf(from), end: t(f).indexOf(from) + length });
  const plant = { kind: "function" as const, name: "Plant", file: "shop.js", start: t(shop).indexOf("function Plant") };
  const add = { start: t(shop).indexOf("function (plant)"), end: t(shop).indexOf("\n};", t(shop).indexOf("function (plant)")) + 2 };
  const run: CopySite[] = [
    { file: shop, kind: "param", ...add, index: 0, param: "plant", fn: "Shop.add", type: "object", classes: [plant] },
    { file: shop, kind: "element", ...at(shop, "this.items[plant.sku] = plant"), fn: "Shop.add", type: "object", classes: [plant] },
    // The test before the store missed (the key was new); the reads after found a Plant each time.
    { file: shop, kind: "lookup", ...at(shop, "this.items[plant.sku]"), fn: "Shop.add", type: "undefined" },
    { file: shop, kind: "lookup", ...at(shop, "this.items[sku] :", 15), fn: "Shop.find", type: "object", classes: [plant] },
    { file: shop, kind: "lookup", ...at(shop, "this.items[sku].price", 15), fn: "Shop.cost", type: "object", classes: [plant] },
    { file: main, kind: "local", ...at(main, "plant = shop", 5), param: "plant", fn: "total", type: "object", classes: [plant] },
  ];
  const { copies, leftOut } = await planCopies({ entry: main, root: dir, files, sites: run, declared: [], level: "assume", log: () => {} });
  expect(leftOut).toEqual([]);
  const s = copies.get(shop)!.text, m = copies.get(main)!.text;
  expect(s).toContain("items!: Record<string, Plant | undefined>;");
  // A lookup that always found its value says so where the value is used; one that missed, and a test, stay as they are.
  expect(s).toContain("? this.items[sku]! : null;");
  expect(s).toContain("return this.items[sku]!.price;");
  expect(s).toContain("if (!this.items[plant.sku]) this.count++;");
  // The readers: a variable the run typed Plant takes find's `Plant | null` with a `!`; a read from it, as JavaScript reads.
  expect(m).toContain("var plant: Plant = shop.find(sku)!;");
  expect(m).toContain('shop.find("a")!.price');
  const kept = [...copies.values()].flatMap((c) => c.kept);
  expect(kept.filter((e) => e.rule === "non-null").map((e) => e.level).sort()).toEqual(["assume", "exact"]);
  expect(kept.map((e) => e.assumption ?? "")).toEqual(expect.arrayContaining(["nothing stores anything but a Plant in the map 'Shop.items' (the run saw nothing else)",
    "the 'Shop.items' lookup at line 15 finds a value (every one the run made there did)", "'plant' in 'total' holds only Plant values (the run saw nothing else)"]));
}, 180_000);

test("a map's lookups lose their `!` when its type does not check (code the run did not reach stores something else)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const shop = join(dir, "shop.js"), main = join(dir, "main.js");
  const files = new Map<string, string>([
    [shop, `function Shop() {
  this.names = {};
}
Shop.prototype.add = function (sku, name) { this.names[sku] = name; };
Shop.prototype.name = function (sku) { return this.names[sku].toUpperCase(); };
Shop.prototype.clear = function () { this.names.none = 0; };
export { Shop };
`],
    [main, `import { Shop } from "./shop.js";
var shop = new Shop();
shop.add("a", "Rose");
console.log(shop.name("a"));
`],
  ]);
  for (const [f, t] of files) writeFileSync(f, t);
  const t = (f: string) => files.get(f)!;
  const at = (f: string, from: string, length = from.length) => ({ start: t(f).indexOf(from), end: t(f).indexOf(from) + length });
  const run: CopySite[] = [
    { file: shop, kind: "element", ...at(shop, "this.names[sku] = name"), fn: "Shop.add", type: "string" },
    { file: shop, kind: "lookup", ...at(shop, "this.names[sku].", 15), fn: "Shop.name", type: "string" },
    { file: shop, kind: "param", ...at(shop, "function (sku, name) { this.names[sku] = name; }"), index: 1, param: "name", fn: "Shop.add", type: "string" },
  ];
  const { copies } = await planCopies({ entry: main, root: dir, files, sites: run, declared: [], level: "assume", log: () => {} });
  const c = copies.get(shop)!;
  expect(c.text).toContain("names!: any;");
  expect(c.text).toContain("return this.names[sku].toUpperCase();");
  expect(c.dropped.map((d) => d.reason)).toEqual(expect.arrayContaining([expect.stringMatching(/^it goes with 'Shop.names' is a map of strings, from the run, which was dropped$/)]));
}, 180_000);

test("a field set to a merge over defaults (an extend of the program's, Object.assign) is typed by the defaults", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const util = join(dir, "util.js"), desk = join(dir, "desk.js"), main = join(dir, "main.js");
  const files = new Map<string, string>([
    [util, `/** Copies the own fields of every later argument onto the first. */
function extend(target) {
  for (var i = 1; i < arguments.length; i++) {
    var source = arguments[i];
    for (var key in source) if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
  }
  return target;
}
function first(target) { for (var key in target) return key; return target; }
export { extend, first };
`],
    [desk, `import * as util from "./util.js";
function Desk(options) {
  this.options = util.extend({}, { lowStock: 3, currency: "EUR" }, options);
  this.style = Object.assign({}, { wide: false }, options && options.style);
  this.first = util.first({ a: 1 });
}
Desk.prototype.low = function (n) { return n < this.options.lowStock; };
export { Desk };
`],
    [main, `import { Desk } from "./desk.js";
var desk = new Desk({ lowStock: 4 });
console.log(desk.low(2), desk.options.currency.length, desk.style.wide);
`],
  ]);
  for (const [f, t] of files) writeFileSync(f, t);
  const t = (f: string) => files.get(f)!;
  const run: CopySite[] = [
    { file: desk, kind: "param", start: t(desk).indexOf("function (n)"), end: t(desk).indexOf("lowStock; }") + 11, index: 0, param: "n", fn: "Desk.low", type: "int32" },
  ];
  const { copies } = await planCopies({ entry: main, root: dir, files, sites: run, declared: [], level: "assume", log: () => {} });
  const d = copies.get(desk)!;
  expect(d.text).toContain("options!: { lowStock: number; currency: string };");
  expect(d.text).toContain("style!: { wide: boolean };");
  // A function that does not return its first argument whole is no merge.
  expect(d.text).toContain("first!: any;");
  expect(d.kept.map((e) => e.assumption ?? "")).toEqual(expect.arrayContaining([
    "what 'util.extend' merges over the defaults of 'Desk.options' holds only their keys, each of its default's type; nothing outside the class stores anything else in it"]));
}, 180_000);

test("an object literal's variable is typed by what the run saw at its keys, and a list the class pushes it into by it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-ts-copy-")); dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const orders = join(dir, "orders.js"), main = join(dir, "main.js");
  const files = new Map<string, string>([
    [orders, `function Order(id) {
  this.id = id;
  this.lines = [];
}
Order.prototype.add = function (sku, qty) {
  var line = { sku: sku, qty: Number(qty), gift: false };
  this.lines.push(line);
  return line;
};
Order.prototype.count = function () {
  var n = 0;
  for (var i = 0; i < this.lines.length; i++) n += this.lines[i].qty;
  return n;
};
export { Order };
`],
    [main, `import { Order } from "./orders.js";
var o = new Order("a");
o.add("x", 2); o.add("y", "3");
console.log(o.count());
`],
  ]);
  for (const [f, t] of files) writeFileSync(f, t);
  const t = files.get(orders)!;
  const prop = (key: string, value: string, type: string): CopySite => { const at = t.indexOf(`${key}: ${value}`) + key.length + 2; return { file: orders, kind: "property", start: at, end: at + value.length, param: key, fn: "add", type }; };
  const run: CopySite[] = [
    { file: orders, kind: "param", start: t.indexOf("function Order"), end: t.indexOf("\n}\n") + 2, index: 0, param: "id", fn: "Order", type: "string" },
    prop("sku", "sku", "string"), prop("qty", "Number(qty)", "int32"), prop("gift", "false", "boolean"),
  ];
  const { copies, leftOut } = await planCopies({ entry: main, root: dir, files, sites: run, declared: [], level: "assume", log: () => {} });
  expect(leftOut).toEqual([]);
  const c = copies.get(orders)!.text;
  expect(c).toContain("var line: { sku: string; qty: number; gift: boolean } = { sku: sku, qty: Number(qty), gift: false };");
  expect(c).toContain("lines!: { sku: string; qty: number; gift: boolean }[];");
}, 180_000);
