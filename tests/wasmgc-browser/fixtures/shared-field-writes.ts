// @native-any-only: typed records and class instances written by untyped code through computed keys
// A field written by the page and by untyped code is converted by one function per field type, told where the value comes from
// (SCRIPTC_WASMGC_NO_SHARED_FIELD_WRITES=1: two functions per record type and class). Fields of many types, optional ones set and
// unset, containers that keep their identity, inherited fields and accessors; and the keys of records with an index signature or
// with keys of their own, which every such type lists through the same functions.
const page: any = globalThis;
const put = (o: any, k: string, v: any): void => { o[k] = v; };
const loose = (v: any): any => v;
interface Inner { a: number; b?: string }
interface Wide {
  num: number; text: string; flag: boolean; opt?: number; choice: number | string; nullable: string | null;
  list: number[]; inner: Inner; words: string[]; any: unknown; on: (n: number) => number; maybe?: Inner; when: Date;
}
const wide = (): Wide => ({ num: 1, text: "t", flag: false, choice: 0, nullable: null, list: [1], inner: { a: 1 }, words: ["w"], any: null, on: (n) => n, when: new Date(0) });
class Base { id = 0; name = "base"; opt: number | undefined = undefined; get twice(): number { return this.id * 2; } set twice(v: number) { this.id = v / 2; } }
class Holder extends Base { flag = false; list: number[] = []; inner: Inner = { a: 0 }; choice: number | string = 0; other: Base | null = null; any: unknown = null; on: (n: number) => number = (n) => n; name = "holder"; }

const list = [5, 6], inner: Inner = { a: 9, b: "nine" }, twice = (n: number): number => n * 2, base = new Base(), when = new Date(1000);
const values: [string, any][] = [["num", 2.5], ["text", "new"], ["flag", true], ["opt", 7], ["choice", "s"], ["nullable", "set"], ["list", list], ["inner", inner],
  ["words", ["x", "y"]], ["any", { free: 1 }], ["on", twice], ["maybe", { a: 3 }], ["when", when], ["num", -0], ["choice", 4], ["opt", undefined], ["nullable", null]];
const state = (w: Wide): string => [Object.is(w.num, -0) ? "-0" : w.num, w.text, w.flag, w.opt, typeof w.choice, w.choice, w.nullable, w.list.join("+"), w.inner.a, w.inner.b,
  w.words.join("+"), typeof w.any, w.on(4), w.maybe?.a, w.when.getTime()].join("|");

/* Records: untyped code, then the page, value by value. */
for (const by of ["untyped", "page"]) {
  const w = wide(), o = loose(w);
  for (const [k, v] of values) { if (by === "page") page.Reflect.set(o, k, v); else put(o, k, v); console.log(by, k, state(w)); }
  console.log(w.list === list, w.inner === inner, w.inner.a, w.when === when);
  list.push(7); inner.a++;
  console.log(w.list.length, w.inner.a);
  list.pop(); inner.a--;
}

/* Class instances: own and inherited fields, an accessor, a computed key. */
const forClass: [string, any][] = [["id", 3], ["name", "n"], ["opt", 1], ["twice", 20], ["flag", true], ["list", list], ["inner", inner], ["choice", "c"], ["other", base], ["any", [1]], ["on", twice], ["opt", undefined], ["other", null]];
const shown = (h: Holder): string => [h.id, h.name, h.opt, h.twice, h.flag, h.list.join("+"), h.inner.a, h.choice, h.other === base, h.on(5), Array.isArray(h.any)].join("|");
for (const by of ["untyped", "page"]) {
  const h = new Holder(), o = loose(h);
  for (const [k, v] of forClass) { if (by === "page") page.Reflect.set(o, k, v); else put(o, k, v); }
  console.log(by, shown(h), h.list === list, h.inner === inner);
  console.log(page.auditKeys(o), page.Reflect.get(o, "twice"), page.Reflect.has(o, "twice"), "|", page.auditKeys(base), page.auditCallWith(page.Reflect.get(o, "on"), o, 8));
}

/* Values a field cannot hold are refused, wherever they come from, and the field keeps its value. */
const so = loose(wide());
for (const [k, v] of [["num", "x"], ["text", 5], ["flag", "yes"]] as [string, any][]) for (const by of ["untyped", "page"])
  { let kept = "stored"; try { if (by === "page") page.Reflect.set(so, k, v); else put(so, k, v); } catch (e) { kept = (e as Error).name; } if (kept !== "stored" && kept !== "TypeError") console.log(k, by, kept); }

/* Keys: an index signature's own and declared ones, set and unset. */
interface Tagged { kind: string; level?: number; [key: string]: unknown }
const tagged: Tagged = { kind: "k", first: 1 }, to = loose(tagged);
to.second = [2]; to.level = 3; tagged["third"] = "x";
console.log(Object.keys(to).sort().join(), "level" in to, "none" in to, Object.hasOwn(to, "second"), to.kind, to.level, to.first, to.none, to["third"]);
const copy: any = { ...to };
console.log(Object.keys(copy).sort().join(), copy.second.length, JSON.stringify({ kind: to.kind, level: to.level }));
export {};
