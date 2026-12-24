// @native-any-only: symbol keys and enumeration of class instances in untyped code
// Untyped code and the page reach class instances through shared functions over a table of each class's members
// (SCRIPTC_WASMGC_NO_CLASS_TABLES=1 spells every member of every class out again): reads, writes, `in`, own keys, copies,
// enumeration, method calls and accessors answer as JavaScript's do for classes that name a member alike at different places,
// a class of many fields, one without fields, inherited and redeclared members, and values no class knows.
const page: any = globalThis;
const sym = Symbol("mark");
const other = Symbol("other");

class Point {
  x = 1;
  y = 2;
  label = "p";
  #secret = 5;
  get sum(): number { return this.x + this.y; }
  set sum(v: number) { this.x = v; this.y = 0; }
  scale(by: number): Point { this.x *= by; this.y *= by; return this; }
  secret(): number { return this.#secret; }
}
class Tall extends Point {
  z: number | undefined = undefined;
  label = "t";
  tags: string[] = ["a", "b"];
  scale(by: number): Point { super.scale(by); this.z = by; return this; }
  get only(): string { return `only ${this.label}`; }
}
class Wide {
  label: string | null = null;
  a = 1; b = "two"; c = true; d: number[] = [4]; e: { n: number } = { n: 5 };
  f = (n: number): number => n + this.a;
  g: Map<string, number> = new Map([["k", 7]]);
  h: number | string = 8; i = 9n; j: Point = new Point(); y = "why";
  sum = 10;
}
class Empty {
  hello(): string { return "hello"; }
  static make(): Empty { return new Empty(); }
}
class Same { x = 10; y = 20; label = "s"; get sum(): number { return -1; } }
class Marked { [sym] = "symbol field"; x = 3; [Symbol.toPrimitive](hint: string): string { return `prim ${hint}`; } }
class Box<T> { value: T; label = "box"; constructor(value: T) { this.value = value; } get(): T { return this.value; } }

const typeOf = (v: any): string => v === null ? "null" : Array.isArray(v) ? `[${v.length}]` : typeof v;
const makers: [string, () => any][] = [
  ["Point", () => new Point()], ["Tall", () => new Tall()], ["Wide", () => new Wide()], ["Empty", () => Empty.make()],
  ["Same", () => new Same()], ["Box number", () => new Box(4)], ["Box text", () => new Box("text")], ["Marked", () => new Marked()],
];
const keys = ["x", "y", "z", "label", "sum", "scale", "secret", "a", "f", "g", "i", "value", "get", "hello", "only", "constructor", "toString", "missing"];

/* Untyped code, every class at the same sites. */
for (const [name, make] of makers) {
  const o: any = make();
  console.log(name, keys.map((k) => typeOf(o[k])).join());
  console.log(" in", keys.map((k) => Number(k in o)).join(""), "own", keys.map((k) => Number(Object.hasOwn(o, k))).join(""));
  console.log(" keys", Object.keys(o).join(), "| entries", Object.entries(o).length, "| values", Object.values(o).map(typeOf).join());
  const seen: string[] = [];
  for (const k in o) seen.push(k);
  console.log(" for-in", seen.join(), "| spread", Object.keys({ ...o }).join(), "| assign", Object.keys(Object.assign({ first: 1 } as any, o)).join());
  console.log(" rest", (({ label, ...rest }: any) => `${typeOf(label)} ${Object.keys(rest).join()}`)(o));
  console.log(" symbols", typeOf(o[sym]), typeOf(o[other]), typeOf(o[Symbol.iterator]), typeOf(o[Symbol.toPrimitive]), sym in o, other in o);
}

/* Writes land in the typed fields, whichever way they come. */
const point = new Point(), tall = new Tall(), wide = new Wide(), same = new Same();
for (const o of [point, tall, wide, same] as any[]) { o.y = o.y; o["label"] = `${o.label}!`; o.label += "?"; }
console.log(point.label, tall.label, wide.label, same.label, wide.y);
for (const o of [point, tall, same] as any[]) { o.x = 7; o.y++; Object.assign(o, { x: o.x + 1 }); }
console.log(point.x, point.y, tall.x, tall.y, same.x, same.y);
for (const o of [point, tall] as any[]) { o.sum = 30; console.log(o.x, o.y, o.sum, o.scale(2) === o, o.sum, o.secret()); }
console.log(point.x, tall.x, tall.z, (tall as any).only);
(tall as any).z = undefined;
(tall as any).tags = ["c"];
(wide as any).h = "eight";
console.log(tall.z, tall.tags.join(), wide.h, (wide as any).f(1), (wide as any).g.get("k"), (wide as any).e.n, (wide as any).j.sum, (wide as any).sum);

/* The page: reads, writes, keys, methods with their receiver, accessors, identity. */
for (const [name, make] of makers) {
  const o: any = make();
  console.log(name, page.auditKeys(o), page.auditIdentity(o) === o, page.Reflect.has(o, "label"), page.Reflect.has(o, "constructor"), page.Reflect.has(o, "missing"));
  console.log("", keys.filter((k) => k !== "constructor" && k !== "toString").map((k) => typeOf(page.Reflect.get(o, k))).join());
}
const onPage = new Tall();
console.log(page.Reflect.set(onPage, "x", 40), page.Reflect.set(onPage, "label", "from the page"), page.Reflect.set(onPage, "sum", 12), onPage.x, onPage.y, onPage.label);
console.log(page.auditCallWith(page.Reflect.get(onPage, "scale"), onPage, 3) === onPage, onPage.x, onPage.z, page.Reflect.get(onPage, "only"), page.Reflect.get(onPage, "sum"));
console.log(page.auditCallWith(page.Reflect.get(onPage, "secret"), onPage), page.JSON.stringify(new Same()), page.JSON.stringify(new Point()));
console.log(page.Reflect.get(new Box("inside"), "value"), page.auditCallWith(page.Reflect.get(new Box(1), "get"), new Box(2)), page.Reflect.get(wide, "e").n, page.Reflect.get(wide, "i"));
try { page.auditCallWith(page.Reflect.get(point, "secret"), same); console.log("called"); } catch (e) { console.log((e as Error).name); }

/* A key that comes and goes between classes at one site. */
const mixed: any[] = [new Point(), new Same(), new Wide(), new Tall(), new Empty(), new Box(1), { y: "record" }, [1], "str", 5];
let out = "";
for (let round = 0; round < 3; round++) for (const o of mixed) out += `${o.y},`;
console.log(out);
export {};
