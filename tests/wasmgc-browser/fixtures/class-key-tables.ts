// @native-any-only: computed keys of class instances in untyped code
// A computed key of a class instance is looked up in a table of the names its class has and what each does, with one function per
// operation for every class (SCRIPTC_WASMGC_NO_KEY_TABLES=1: functions per class that test each name). Reads, writes, `in`,
// own-key tests and Reflect over fields, methods, accessors with one side or both, inherited and overridden members, names the
// class lacks, and what the instance itself holds under a member's name.
class Shape {
  id = 1;
  label = "shape";
  size: number | undefined = undefined;
  log: string[] = [];
  extra: any = null;
  #hidden = "h";
  get area(): number { return this.id * 100; }
  set area(v: number) { this.log.push(`area ${v}`); this.id = v / 100; }
  get kind(): string { return `kind ${this.label}`; }
  set note(v: string) { this.log.push(`note ${v}`); }
  describe(prefix = "a"): string { return `${prefix} ${this.label} ${this.id}`; }
  hidden(): string { return this.#hidden; }
}
class Circle extends Shape {
  radius = 2;
  label = "circle";
  get area(): number { return 3 * this.radius; }
  set area(v: number) { this.radius = v / 3; }
  describe(prefix = "c"): string { return `${super.describe(prefix)} r${this.radius}`; }
  grow(by: number): number { return this.radius += by; }
}
class Square extends Shape { side = 3; get area(): number { return this.side ** 2; } }
class Plain { x = 1; y = "two"; z = true; }
class Methods { a(): string { return "a"; } b(): string { return "b"; } c(): string { return "c"; } d(): string { return "d"; } }
class Nothing {}
class Twin { y = "TWO"; x = 10; z = false; w = [1]; describe(): string { return "twin"; } }

const makers: [string, () => any][] = [["Shape", () => new Shape()], ["Circle", () => new Circle()], ["Square", () => new Square()],
  ["Plain", () => new Plain()], ["Methods", () => new Methods()], ["Nothing", () => new Nothing()], ["Twin", () => new Twin()]];
const names = ["id", "label", "size", "log", "extra", "area", "kind", "note", "describe", "hidden", "radius", "grow", "side", "x", "y", "z", "w", "a", "d",
  "constructor", "toString", "hasOwnProperty", "none", "", "0"];
const show = (v: any): string => typeof v === "function" ? "fn" : Array.isArray(v) ? `[${v}]` : String(v);
const attempt = (run: () => unknown): string => { try { return show(run()); } catch (e) { return (e as Error).name; } };

/* Every operation with every name on every class, at the same sites. */
for (const [cls, make] of makers) {
  const o = make();
  console.log(cls, names.filter((n) => n !== "toString" && n !== "hasOwnProperty" && n !== "constructor").map((n) => show(o[n])).join("|"));
  console.log(" in", names.map((n) => Number(n in o)).join(""), "own", names.map((n) => Number(Object.hasOwn(o, n))).join(""),
    "own2", names.map((n) => Number(o.hasOwnProperty(n))).join(""), "has", names.map((n) => Number(Reflect.has(o, n))).join(""));
  console.log(" get", names.filter((n) => o[n] !== undefined).map((n) => Number(Reflect.get(o, n) === o[n])).join(""));
}

/* Writes: fields by type, both kinds of accessor, an inherited setter, a getter alone. */
for (const [cls, make] of makers.slice(0, 3)) {
  const o = make(), typed = o as Shape;
  for (const [n, v] of [["id", 5], ["label", "new"], ["size", 4], ["size", undefined], ["extra", { deep: 1 }], ["log", ["w"]], ["note", "n"]] as [string, any][]) o[n] = v;
  console.log(cls, typed.id, typed.label, typed.size, typed.extra.deep, typed.log.join());
  if (cls !== "Square") { const k = "area"; o[k] = 600; console.log("", typed.id, o[k], typed.area, o["radius"]); }
  console.log("", attempt(() => { o[["ki", "nd"].join("")] = 1; return "wrote"; }), o.kind);
  let n = "id";
  o[n]++; o[n] += 2; n = "label"; o[n] += "!";
  console.log("", typed.id, typed.label);
}

/* Methods by name: called on the instance, the same value each time, one per class that defines it. */
const circle: any = new Circle(), shape: any = new Shape();
for (const [m, arg] of [["describe", "p"], ["hidden", undefined], ["grow", 2]] as [string, any][]) console.log(m, attempt(() => circle[m](arg)), circle[m] === circle[m], circle[m] === shape[m]);
console.log(["a", "b", "c", "d"].map((m) => (new Methods() as any)[m]()).join(""), attempt(() => shape["grow"](1)));

/* Reflect.get with another receiver: a getter runs on it, a field is the target's. */
const other = new Circle(); other.radius = 50; other.label = "other";
for (const n of ["area", "kind", "label", "radius"]) console.log(n, show(Reflect.get(circle, n)), show(Reflect.get(circle, n, other)));

/* Keys that arrive as numbers, strings built at run time, and one key over all classes. */
const mixed = makers.map(([, make]) => make());
for (const k of ["la" + "bel", "x", "describe", "z", 0, "y"]) console.log(String(k), mixed.map((o) => typeof o[k]).join());
export {};
