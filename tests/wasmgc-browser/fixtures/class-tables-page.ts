// The page reaches the fields of every compiled class through one pair of exports, and its methods and accessors by number
// (SCRIPTC_WASMGC_NO_CLASS_TABLES=1 makes a pair per class and an export per method): classes that name a field alike at
// different places, inherited and redeclared fields, a class without fields, a method called with another instance's
// receiver, and instances the page keeps while others cross.
const page: any = globalThis;

class Point {
  x = 1;
  y = 2;
  label = "p";
  #own = 4;
  get sum(): number { return this.x + this.y; }
  set sum(v: number) { this.x = v; this.y = 0; }
  scale(by: number): Point { this.x *= by; this.y *= by; return this; }
  name(): string { return `${this.label}:${this.x}`; }
  own(): number { return this.#own; }
}
class Tall extends Point {
  z = 3;
  label = "t";
  list: number[] = [1, 2];
  name(): string { return `tall ${super.name()}`; }
}
class Swapped { label = "s"; y = 20; x = 10; flag = true; name(): string { return "swapped"; } }
class Empty { name(): string { return "empty"; } }

const point = new Point(), tall = new Tall(), swapped = new Swapped(), empty = new Empty();
const all: any[] = [point, tall, swapped, empty];
for (const o of all) {
  console.log(page.auditKeys(o), "|", page.JSON.stringify(o), "|", page.Reflect.has(o, "x"), page.Reflect.has(o, "name"), page.Reflect.has(o, "none"));
  for (const k of ["x", "label", "flag", "sum", "none"]) console.log("", k, page.Reflect.get(o, k));
}
for (const o of [point, tall, swapped] as any[]) console.log(page.Reflect.set(o, "x", 7), page.Reflect.set(o, "label", "page"));
console.log(point.x, point.label, tall.x, tall.label, swapped.x, swapped.label);
console.log(page.Reflect.set(tall, "sum", 9), tall.x, tall.y, tall.sum, page.Reflect.get(tall, "sum"), page.Reflect.get(tall, "list").length);
const names = all.map((o) => page.Reflect.get(o, "name"));
console.log(names.map((f, i) => page.auditCallWith(f, all[i])).join(" "));
console.log(page.auditCallWith(names[0], tall), "|", page.auditCallWith(page.Reflect.get(point, "scale"), tall, 2) === tall, tall.x);
const own = page.Reflect.get(point, "own");
console.log(page.auditCallWith(own, tall));
try { console.log(page.auditCallWith(own, swapped)); } catch (e) { console.log((e as Error).name); }
page.auditKeep(point);
point.x = 99;
for (let i = 0; i < 3; i++) console.log(page.Reflect.get(all[i % 4], "x"), page.auditKept() === point, page.Reflect.get(page.auditKept(), "x"));
export {};
