// Fields that may be a number, a boolean, undefined or null, read from a union of record and class types and used where they stand: compared, defaulted,
// tested, narrowed, stored, passed on. No box is made for the reader (SCRIPTC_WASMGC_BOXED_UNION_READS=1); every answer is JavaScript's, also for
// NaN, -0, a field that was never set, one the page wrote, and arms that declare the field differently.
interface A { kind: "a"; v?: number; on?: boolean; w: number | null; name: string } interface B { kind: "b"; v: number; on: boolean; w: number | null; size: number } interface C { kind: "c"; v?: number; on?: boolean; w: number | null; at?: number }
class D { readonly kind = "d"; v: number | undefined = undefined; on: boolean | undefined = undefined; w: number | null = 0; } class F { readonly kind = "f"; v = 6; on = false; w: number | null = null; }
type Item = A | B | C; type Owner = D | F; type Any = Item | Owner;
const items: Item[] = [{ kind: "a", w: null, name: "n" }, { kind: "a", v: NaN, on: false, w: -0, name: "" }, { kind: "a", v: undefined, on: undefined, w: NaN, name: "u" }, { kind: "b", v: -0, on: true, w: 3, size: 2 }, { kind: "b", v: 0, on: false, w: null, size: 0 }, { kind: "c", w: 1, at: 1 }, { kind: "c", v: 7.5, on: true, w: 0 }];
const d = new D(), e = new D(); e.v = 4; e.on = true; e.w = null; const owners: Owner[] = [d, e, new F()], all: Any[] = [...items, ...owners];
const text = (x: unknown): string => Object.is(x, -0) ? "-0" : String(x);
function uses(x: Any, n: number): string {
  const a = x.v ?? 9, b = x.v === n, c = x.v !== undefined, f = x.on === true, g = x.on ? 1 : 2, h = x.w ?? -1, i = x.w === null, j = x.w === n, k = x.on ?? true, l = x.v ? "t" : "f", p = x.on !== undefined, q = x.v === x.w, r = !x.on, s = x.v == null, t = x.w || 5, u = x.on && x.v;
  const held = x.v, low = held === undefined ? -5 : held - 1, w2 = x.w, kept: { v?: number; w: number | null; on: boolean | undefined } = { w: x.w, on: x.on }; if (x.v !== undefined) kept.v = x.v;
  let last: number | undefined; last = x.v; const pick = n > 3 ? x.v : x.w ?? undefined, chosen = (n > 3 ? x.v : undefined) ?? 11;
  return [a, b, c, f, g, h, i, j, k, l, p, q, r, s, t, u, low, w2, kept.v, kept.w, kept.on, last, pick, chosen, typeof x.v, typeof x.w, `${x.v}/${x.on}/${x.w}`].map(text).join();
}
for (const x of all) console.log(x.kind, uses(x, 4), uses(x, 0));
const maybe = (x: Item | null | undefined, n: number): string => [x?.v ?? 1, x?.v === n, x?.v !== undefined, x?.on === true, x?.on !== false, x?.w ?? 2, x?.w === null, x?.v === items[3]!.v].map(text).join();
for (const x of [null, undefined, items[0], items[3], items[6]]) console.log(maybe(x, 7.5));
const narrowed = (x: Item): number => { if (x.kind === "a" && x.v !== undefined) return x.v + 1; if (x.kind !== "b" && x.on !== undefined) return x.on ? 100 : 200; return x.v === undefined ? -1 : x.v; }; console.log(items.map(narrowed).map(text).join());
const sum = (xs: readonly Any[]): number => { let s = 0; for (const x of xs) { s += x.v ?? 0; if (x.on) s += 1000; if (x.w !== null) s += x.w; } return s; }; console.log(sum(items.slice(3)), sum(owners));
let evaluated = 0; const next = (): Item => items[evaluated++ % items.length]!; console.log(next().v ?? next().w ?? "none", next().on === true, next().v !== undefined, evaluated);

/* Records the page has seen, changed and taken over, and a dictionary-like arm. */
const page: any = globalThis; page.__items = items; page.eval("__items[0].v = 12; __items[0].on = true; __items[1].w = null; __items[5].v = -0; delete __items[6].v; __items[3].extra = 1; __items[3].v = 8; __items[4].v = 'text'.length");
for (const x of items) console.log(x.kind, uses(x, 12)); console.log(maybe(items[3], 8), items.map(narrowed).map(text).join());
export {};
