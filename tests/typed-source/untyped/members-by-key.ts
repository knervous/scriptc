// Members of typed class instances by a computed key, in untyped code: reads, `in`, own and enumerable tests, stores, Reflect.
class Point { x = 1; y = 2; }
class Base {
  name: string;
  readonly id: number = 7;
  private secret = "s";
  #hidden = 5;
  count = 1;
  static made = 0;
  constructor(name: string) { this.name = name; Base.made++; }
  get label(): string { return this.name + "!"; }
  get width(): number { return this.count; }
  set width(v: number) { this.count = v * 2; }
  get kind(): string { return "base"; }
  grow(by: number): number { return this.count += by; }
  peek(): string { return this.secret + this.#hidden; }
}
class Item extends Base {
  tags: string[] = ["t"];
  at: { px: number; py: number } = { px: 1, py: 2 };
  next: Item | null = null;
  on = true;
  note?: string;
  size: number | string = 3;
  big = 2 ** 40;
  point: Point | undefined = new Point();
  run: (n: number) => number = (n) => n + 1;
  when: Map<string, number> = new Map([["a", 1]]);
  loose: any = { z: 1 };
  set only(v: string) { this.name = v; }
  grow(by: number): number { return super.grow(by * 10); }
  extra(): string { return "extra"; }
}
// Its field hides the accessor of its base's base.
class Leaf extends Item {
  // @ts-expect-error TypeScript refuses the pair
  readonly kind = "leaf";
  depth = 3;
}
class Empty {}

const any = (v: any): any => v;
const say = (v: any): string => typeof v === "function" ? "function" : v instanceof Map ? "map" + v.size : typeof v === "object" ? JSON.stringify(v) : String(v);
const attempt = (f: () => any): string => { try { return say(f()); } catch (e) { return (e as Error).name; } };
const KEYS = ["name", "id", "secret", "#hidden", "count", "label", "width", "kind", "grow", "peek", "tags", "at", "next", "on", "note", "size", "big", "point", "run", "when", "loose", "only", "extra", "depth", "missing", "0"];

const objects: any[] = [any(new Base("b")), any(new Item("i")), any(new Leaf("l")), any(new Empty()), { name: "plain", 0: "zero" }];
for (const o of objects) {
  console.log("==", o.constructor.name, Object.keys(o).join());
  for (const key of KEYS) console.log(key, key === "point" || key === "at" || key === "loose" || key === "tags" || key === "when" ? typeof o[key] : say(o[key]), key in o, Object.prototype.hasOwnProperty.call(o, key), Object.prototype.propertyIsEnumerable.call(o, key), Reflect.has(o, key));
}

// Lists and objects are the fields' own, not copies.
const item = new Item("i"), o = any(item);
for (const key of ["tags"]) o[key].push("u");
for (const key of ["at"]) o[key].px = 9;
for (const key of ["when"]) o[key].set("b", 2);
console.log(item.tags.join(), item.at.px, item.when.size, o["po" + "int"] === item.point);

// Stores of values the fields take.
const stores: [string, any][] = [["name", "n2"], ["id", 8], ["secret", "t"], ["count", 4], ["width", 5], ["on", false], ["note", "hi"], ["size", "wide"], ["size", 12], ["big", 1.5], ["next", any(new Item("second"))], ["next", null],
  ["point", undefined], ["point", any(new Point())], ["run", (n: number) => n * 3], ["loose", [1, 2]], ["only", "via setter"], ["added", 1], ["tags", any(["x", "y"])]];
for (const [key, value] of stores) {
  o[key] = value;
  console.log("set", key, key === "only" ? item.name : key === "next" ? item.next?.name : key === "point" ? item.point?.x : say(o[key]));
}
console.log(item.name, item.id, item.peek(), item.count, item.on, item.note, item.size, item.big, item.run(5), item.tags.length);
// A name with a getter alone.
console.log(attempt(() => { o["la" + "bel"] = "no"; }));
// Reflect.
for (const key of ["name", "width", "label", "count", "missing"]) console.log("reflect", key, say(Reflect.get(o, key)), key === "label" ? "" : Reflect.set(o, key, key === "name" ? "r" : 6), say(Reflect.get(o, key)));
// A compound store and a counter by key.
for (const key of ["count", "big"]) { o[key] += 2; o[key]++; }
console.log(item.count, item.big);
// Every key with a loop, and a copy.
const seen: string[] = [];
for (const key in o) seen.push(key);
console.log(seen.join());
console.log(Object.keys({ ...o }).join());
console.log(Object.entries(any(new Leaf("e"))).map(([k]) => k).join());
// Many reads and stores: what a slot held is let go once.
for (let i = 0; i < 2000; i++) { o["name"] = "n" + i; o["tags"] = any([String(i)]); o["next"] = i % 2 ? any(new Item("x" + i)) : null; o["point"] = i % 3 ? any(new Point()) : undefined; }
console.log(item.name, item.tags[0], item.next?.name, item.point === undefined, Base.made);
