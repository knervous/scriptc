// A declared object in untyped code: its fields, of every kind of slot, read, listed, written, deleted and copied there.
type Kind = "a" | "b";
interface Inner { n: number; list?: number[] }
interface All {
  num: number; flag: boolean; text: string; kind: Kind; nothing: null; inner: Inner; list: string[]; made: Map<string, number>; call: (x: number) => number; any: any;
  scalar: number | string; either: number | boolean; maybeNumber?: number; maybeFlag?: boolean; maybeText?: string; maybeInner?: Inner; maybeAny?: any; orNull: Inner | null; orUndefined: number | undefined;
  mixed: number | Inner | string[]; big: bigint;
}
const id = (x: any): any => x;
const make = (n: number): All => ({
  num: n, flag: n > 1, text: "t" + n, kind: "a", nothing: null, inner: { n }, list: ["x", "y"], made: new Map([["k", n]]), call: (x) => x + n, any: { free: n },
  scalar: n, either: true, orNull: null, orUndefined: undefined, mixed: n, big: 10n,
});
const full = (n: number): All => ({ ...make(n), maybeNumber: 0, maybeFlag: false, maybeText: "", maybeInner: { n, list: [n] }, maybeAny: [n], orNull: { n: 9 }, orUndefined: 5, mixed: ["m"], scalar: "s" });
const out = (name: string, f: () => unknown): void => {
  let r: string;
  try { const v = f(); r = JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x + "n" : typeof x === "symbol" ? String(x) : typeof x === "function" ? "fn" : x instanceof Map ? [...x] : x)) ?? "undefined"; } catch (e) { r = "threw " + (e as Error).name; }
  console.log(name, r);
};
const one = make(1), two = full(2);
const loose: any[] = [one, two];
const names = ["num", "flag", "text", "kind", "nothing", "inner", "list", "made", "call", "any", "scalar", "either", "maybeNumber", "maybeFlag", "maybeText", "maybeInner", "maybeAny", "orNull", "orUndefined", "mixed", "big", "missing"];
for (const v of loose) {
  out("keys", () => Object.keys(v).filter((k) => k !== "orUndefined").sort());
  for (const name of names) out(name, () => [typeof v[name], v[name], name in v || name === "orUndefined"]);
  out("walk", () => { const seen: string[] = []; for (const k in v) if (k !== "orUndefined") seen.push(k + ":" + typeof v[k]); return seen.sort().join(); });
  out("values", () => Object.values(v).length > 14);
  out("assigned to a new one", () => { const c = Object.assign({}, v); return [c.num, c.text, c.kind, c.inner, c.list === v.list, "maybeText" in c]; });
  out("copy", () => { const c = { ...v, num: 50 }; return [c.num, c.text, c.inner === v.inner, v.num]; });
  out("call", () => v.call(1));
}
// Written in untyped code, read as declared.
const write = (name: string, value: any): void => { for (const v of loose) out("write " + name, () => { v[name] = value; return v[name]; }); };
write("num", 7); write("flag", true); write("text", "new"); write("inner", { n: 70 }); write("list", ["l"]); write("made", new Map([["z", 26]])); write("any", "anything");
write("scalar", "word"); write("scalar", 8); write("either", 5); write("either", false); write("maybeNumber", 1.5); write("maybeText", "given"); write("maybeInner", { n: 71, list: [1, 2] }); write("maybeAny", null); write("orNull", { n: 72 }); write("orNull", null); write("orUndefined", 73); write("mixed", { n: 74 }); write("mixed", ["m2"]); write("big", 11n);
for (const r of [one, two]) out("declared", () => [r.num, r.flag, r.text, r.inner.n, r.list, r.made, r.any, r.scalar, r.either, r.maybeNumber, r.maybeText, r.maybeInner?.list, r.maybeAny, r.orNull, r.orUndefined, r.mixed, r.big]);
one.num = 100; one.maybeText = undefined; one.inner.n = 101; out("written as declared", () => [loose[0].num, loose[0].maybeText, loose[0].inner.n]);
// Assigned from another, and in one go.
out("assign", () => { Object.assign(loose[0], { num: 3, text: "assigned", maybeFlag: true }); return [one.num, one.text, one.maybeFlag]; });
out("assign from a record", () => { const from: any = { n: 12, list: [4] } as Inner; Object.assign(loose[0].inner, from); return [one.inner, one.inner.list]; });
out("same object", () => [loose[0] === one, loose[0].inner === one.inner, loose.indexOf(two)]);
// More properties than declared, and fewer.
out("added", () => { const r = id(make(5)); r.extra = 1; r.num = 6; return [r.extra, r.num, Object.keys(r).includes("extra")]; });
out("deleted", () => { const r = id(full(5)); delete r.maybeNumber; return ["maybeNumber" in r, r.maybeNumber, r.num]; });
out("frozen", () => { const r = id(Object.freeze({ n: 1 } as Inner)); try { r.n = 2; } catch (e) { return [(e as Error).name, r.n, Object.isFrozen(r)]; } return r.n; });
// Keys in another order.
const order = (first: boolean): Inner => { const r: Inner = first ? { list: [1], n: 1 } : { n: 1 }; if (!first) r.list = [2]; return r; };
for (const v of [order(true), order(false)] as any[]) out("order", () => [Object.keys(v).sort(), JSON.stringify(v).length]);
out("cloned", () => { const c: any = structuredClone(({ n: 1, list: [1, 2] }) as Inner as any); return [c, c.list.length]; });
const symbol = Symbol("s"); interface Named { tag: symbol; on: boolean | null }
out("symbol", () => { const r: Named = { tag: symbol, on: null }, v = id(r); const before = [v.tag === symbol, v.on]; v.on = true; return [...before, r.on, v.on, Object.keys(v)]; });
