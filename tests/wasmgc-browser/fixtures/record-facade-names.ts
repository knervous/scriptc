// @native-only: the engine model hands the page its own objects
// The page learns the names of a typed record's fields from the module's tables (SCRIPTC_WASMGC_NO_FACADE_TABLES=1: from a text per
// record type), and reads records built from untyped data, keys of their own included, through one view for every type. Types with
// the same fields in another order, names that look like separators, optional fields, an index signature, accessors, no fields.
const page: any = globalThis;
interface Ab { a: number; b: string }
interface Ba { b: string; a: number }
interface Odd { "x,y": number; "p:q": string; "0": boolean; "": number; "é ü": string }
interface Opt { first?: number; second: string; third?: { deep: number } }
interface Open { kind: string; [key: string]: string }
interface Nested { list: Ab[]; one: Ba; none: Opt | null }

const ab: Ab = { a: 1, b: "one" }, ba: Ba = { b: "two", a: 2 };
const odd: Odd = { "x,y": 1, "p:q": "pq", "0": true, "": 0.5, "é ü": "u" };
const opt: Opt = { second: "s" }, open: Open = { kind: "k", extra: "e" }, nested: Nested = { list: [ab, { a: 3, b: "three" }], one: ba, none: null };
const got = { count: 0, get size(): number { return 7; } };
for (const [name, r] of [["ab", ab], ["ba", ba], ["odd", odd], ["opt", opt], ["open", open], ["nested", nested]] as [string, any][]) {
  console.log(name, page.auditKeys(r).split(",").sort().join(), page.JSON.stringify(r).length, page.auditIdentity(r) === r);
}
console.log(page.Reflect.get(odd, "x,y"), page.Reflect.get(odd, "p:q"), page.Reflect.get(odd, "0"), page.Reflect.get(odd, ""), page.Reflect.get(odd, "é ü"), page.Reflect.has(odd, "x"));
console.log(page.Reflect.get(ab, "a"), page.Reflect.get(ba, "a"), page.Reflect.get(ab, "b"), page.Reflect.get(ba, "b"), page.Reflect.get(got, "size"));
console.log(page.Reflect.set(ab, "b", "set"), page.Reflect.set(ba, "a", 20), ab.b, ba.a, page.Reflect.get(nested, "one") === ba, page.Reflect.get(page.Reflect.get(nested, "list"), 0) === ab);
opt.first = 4; opt.third = { deep: 5 };
console.log(page.auditKeys(opt).split(",").sort().join(), page.Reflect.get(page.Reflect.get(opt, "third"), "deep"), page.Reflect.has(opt, "first"));
open.more = "m";
console.log(page.auditKeys(open).split(",").sort().join(), page.Reflect.get(open, "more"), page.Reflect.get(open, "kind"));

/* Records built from untyped data: the source's own keys, with the fields' current values, and fields set later. */
const read = (text: string): Opt => JSON.parse(text) as Opt;
const kept = read('{"other":[1,2],"second":"kept","first":1}'), late = read('{"zero":0,"second":"late"}');
kept.first = 10; late.first = 11; late.second = "changed";
console.log(JSON.stringify(kept), JSON.stringify(late));
console.log(page.JSON.stringify(kept), page.auditKeys(kept), "|", page.auditKeys(late).split(",").sort().join());
const loose: any = page.auditIdentity(late);
console.log(loose.zero, loose.first, loose.second, Object.keys(loose).sort().join());
export {};
