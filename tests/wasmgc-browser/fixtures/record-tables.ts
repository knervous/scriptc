// @native-only: the engine model has no typed views of records; untyped code reads its facade
// Untyped code and the page reach typed records through shared functions over a table of each shape's fields
// (SCRIPTC_WASMGC_NO_RECORD_TABLES=1 makes one function per field and shape again): reads, writes, `in`, own keys, copies and
// enumeration answer as JavaScript's do for shapes that name a key alike at different places, a shape of many fields, fields
// that may be unset, keys no shape has, and shapes with accessors or an index signature, before and after the page reshapes one.
const page: any = globalThis;
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return `${(e as Error).name}: ${(e as Error).message}`; } };

interface A { x: number; name: string; tag?: string }
interface B { name: string; list: number[]; x: string; tag: string | null }
interface C { deep: { x: number }; tag?: number; "a:b": number; name: string }
interface D { flag: boolean; x: number | string; run: (n: number) => number; when: Map<string, number>; name: string }
const a: A = { x: 1, name: "a" }, b: B = { name: "b", list: [1, 2], x: "bx", tag: null }, c: C = { deep: { x: 5 }, "a:b": 7, name: "c" };
const d: D = { flag: true, x: "dx", run: (n) => n + 1, when: new Map([["k", 1]]), name: "d" };
const all: any[] = [a, b, c, d];

/* A key several shapes have, one some have, one none has; written, then read by its type. */
for (const o of all) console.log(o.name, String(o.x), String(o.tag), o.nothing, "tag" in o, "x" in o, "nothing" in o, "toString" in o, Object.keys(o).join());
for (const o of all) { o.name = `${o.name}!`; console.log(o.name, Object.hasOwn(o, "tag"), Object.hasOwn(o, "toString"), o["na" + "me"]); }
console.log(a.name, b.name, c.name, d.name, all[2]["a:b"], all[3].run(2), all[3].when.get("k"), all[1].list.length, all[2].deep.x);
all[0].x = 3;
all[3].x = 4;
all[3].x += "!";
console.log(a.x, d.x);

/* A field that may be unset: absent above, set here, and unset again (the record holds no more than its value). */
all[0].tag = "t";
console.log(a.tag, "tag" in all[0], Object.keys(all[0]).join(), JSON.stringify(all[0]));
all[0].tag = undefined;
console.log(a.tag, all[0].tag, JSON.stringify(all[0]));
all[0].tag = "u";
console.log(JSON.stringify({ ...all[0], more: 1 }), JSON.stringify(Object.assign({ z: 0 }, all[0], { name: "over" })));

/* Many keys over many shapes, again and again: each answer is its own shape's, whatever was asked before. */
interface Wide { f0: number; f1: number; f2: number; f3: number; f4: number; f5: number; f6: number; f7: number; f8: number; f9: number; f10: number; f11: number; f12: number; f13: number; f14: number; f15: number; f16: number; f17: number; f18: number; f19: number; f20: string; f21: number; f22: number; f23: number; f24: number; f25: number; f26: number; f27: number; f28: number; f29: number; f30: number; f31: number; f32: number; f33?: number }
const wide: Wide = { f0: 0, f1: 1, f2: 2, f3: 3, f4: 4, f5: 5, f6: 6, f7: 7, f8: 8, f9: 9, f10: 10, f11: 11, f12: 12, f13: 13, f14: 14, f15: 15, f16: 16, f17: 17, f18: 18, f19: 19, f20: "20", f21: 21, f22: 22, f23: 23, f24: 24, f25: 25, f26: 26, f27: 27, f28: 28, f29: 29, f30: 30, f31: 31, f32: 32 };
interface Half { f31: number; f5: number; f1: string }
const half: Half = { f31: 310, f5: 50, f1: "one" };
const mixed: any[] = [wide, half, a, wide, b];
let sum = 0, misses = 0;
for (let pass = 0; pass < 3; pass++) for (let k = 0; k < 3000; k++) {
  const o = mixed[(k + pass) % mixed.length], v = o[`f${(k * 7) % 40}`];
  if (v === undefined) misses++; else sum += Number(v) || 0;
}
/* (more shapes and keys than the shared lookup remembers: 1,500 keys another object has, asked of two shapes between reads of their own) */
const others: any = {};
for (let k = 0; k < 1500; k++) others[`q${k}`] = k;
let own = 0, none = 0;
for (let pass = 0; pass < 3; pass++) for (let k = 0; k < 1500; k++) {
  const key = `q${k}`, o = mixed[k & 1];
  if (o[key] === undefined && !(key in mixed[1 - (k & 1)])) none++;
  own += (wide as any)[`f${5 + (k & 1)}`] + (half as any).f5 + (o.f31 as number) + others[key];
}
console.log(own, none);
console.log(sum, misses, Object.keys(wide as any).length, (wide as any).f20, (half as any).f1, (wide as any).f1);
for (const key in half as any) console.log(key, (half as any)[key]);

/* Shapes the shared functions leave alone. */
const seen: string[] = [];
let half2 = 1;
const withAccessor = { plain: 1, get twice() { seen.push("get"); return half2 * 2; }, set twice(v: number) { seen.push("set"); half2 = v / 2; } };
const accessor: any = withAccessor;
accessor.twice = 10;
console.log(accessor.twice, accessor.plain, withAccessor.plain, seen.join());
const open: { [key: string]: number } = { one: 1, 5: 5, 2: 2 };
const anyOpen: any = open;
anyOpen.later = 9;
console.log(Object.keys(anyOpen).join(), anyOpen.later, anyOpen.gone, "one" in anyOpen, open.later);

/* A frozen record refuses a write by key and a new key, and still reads. */
const frozen: any = Object.freeze({ id: 1, label: "f" });
console.log(attempt(() => { frozen.id = 2; }), "|", attempt(() => { frozen["lab" + "el"] = "g"; }), "|", frozen.id, frozen.label, Object.isFrozen(frozen));

/* The page's side: reads, writes and keys, and values converted by their field's type. */
page.__records = all;
const js = (text: string): any => page.eval(text);
console.log(js("__records.map((o) => Object.keys(o).join('+') + '/' + ('tag' in o) + '/' + typeof o.x).join(' ')"));
console.log(js("(() => { const [a, b, c, d] = __records; a.x = 41; b.list.push(3); c['a:b'] += 1; c.deep.x = 6; d.x = 12; return [a.x, b.list.length, c['a:b'], d.run(4), d.x, b.tag, JSON.stringify(b)].join(); })()"));
console.log(a.x, b.list.join(), c["a:b"], c.deep.x, d.x);
console.log(a.x, all[0] === page.__records[0], js("__records[2].deep") === c.deep);

/* Reshaped by the page: every operation answers from the page object from then on. */
js("(() => { const a = __records[0]; a.fresh = 'new'; Object.defineProperty(a, 'x', { get() { return this.name.length; }, configurable: true, enumerable: true }); })()");
console.log(a.x, all[0].x, all[0].fresh, "fresh" in all[0], Object.keys(all[0]).join(), Object.hasOwn(all[0], "fresh"));
a.name = "longer name";
all[0].fresh = "again";
console.log(a.x, js("__records[0].fresh"), JSON.stringify({ ...all[0] }), b.name, js("Object.keys(__records[1]).join()"));
js("delete __records[1].list");
console.log("list" in all[1], Object.keys(all[1]).join(), all[1].name, attempt(() => (all[1].list as unknown) === undefined));
export {};
