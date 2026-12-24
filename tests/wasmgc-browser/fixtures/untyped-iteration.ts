// @native-any-only: the plain native lane has no `this` in an object literal and iterates page values
// Loops, spreads and patterns over untyped values that hold the program's own lists, Maps, Sets, strings and iterators: a step makes no result object
// and a list needs no iterator (SCRIPTC_WASMGC_NO_ITERATOR_STEPS=1: each step calls `next`). Changes made meanwhile, early exits, iterators
// resumed by hand and replaced `next` methods as in JavaScript.
interface Item { id: number; tag?: string }
const walk = (x: any): string => { const out: string[] = []; for (const v of x) out.push(Array.isArray(v) ? `[${v.join(":")}]` : typeof v === "object" && v !== null ? `#${v.id}` : String(v)); return out.join(); };
const second = (x: any): string => { const out: string[] = []; for (const [k, v = "none", w] of x) out.push(`${k}=${v}${w === undefined ? "" : w}`); return out.join(); };
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return `${(e as Error).name}: ${(e as Error).message}`; } };

const items: Item[] = [{ id: 1 }, { id: 2, tag: "b" }], numbers: number[] = [1.5, 0, -2], words: string[] = ["a", "", "é𝒳"], pairs: [string, number][] = [["p", 1], ["q", 2]], tuple: [number, string, boolean] = [7, "seven", true], none: Item[] = [], optional: (number | undefined)[] = [1, undefined, 3];
const typedMap = new Map<string, number>([["a", 1], ["b", 2]]), typedSet = new Set<number>([3, 1, 2]), map: any = new Map<any, any>([["a", 1], [2, "two"], [null, undefined]]), set: any = new Set<any>(["x", 1, null]), list: any = [1, "two", null]; list[4] = 5;
for (const [name, x] of [["items", items], ["numbers", numbers], ["words", words], ["pairs", pairs], ["tuple", tuple], ["none", none], ["optional", optional], ["typedMap", typedMap], ["typedSet", typedSet], ["map", map], ["set", set], ["list", list], ["string", "aé𝒳\ud835z"]] as [string, any][])
  console.log(name, walk(x), [...x].length, Array.from(x).length, attempt(() => { for (const [a, , c = "dflt"] of [x] as any) return `${typeof a}/${typeof c}`; }));
console.log(second(pairs as any), second(typedMap as any), second(map), second([[1], [2, 3, 4], "xyz"] as any), second(list.entries()), second(new Map(pairs) as any));
for (const c of [map, set, typedMap, typedSet, list, numbers, words] as any[]) console.log(walk(c.keys()), walk(c.values()), walk(c.entries()), c.values().next().value, Object.prototype.toString.call(c.entries().next()), typeof c.values()[Symbol.iterator]);

/* An iterator taken by hand, handed to a loop, left early, and resumed. */
const it: any = map.values(); it.next(); const seen: unknown[] = []; for (const v of it) { seen.push(v); break; } for (const v of it) seen.push(v); console.log(seen.map(String).join(), it.next().done, it.next().value, walk(it));
const over: any = (numbers as any).values(); console.log(over.next().value, walk(over), over.next().done, [...over].length); const r1 = (list as any).values().next(), r2 = (list as any).values().next(); console.log(r1 !== r2, JSON.stringify(r1), Object.keys(r1).join());

/* Changes while a loop runs. */
const grow: any = [1, 2, 3]; let steps = 0; for (const v of grow) { if (steps++ < 3) grow.push(v * 10); } console.log(steps, grow.join());
const shrink: number[] = [1, 2, 3, 4], left: number[] = []; for (const v of shrink as any) { left.push(v); shrink.length = 2; } console.log(left.join());
const live: any = new Map<any, any>([["a", 1], ["b", 2], ["c", 3]]), order: string[] = []; for (const [k, v] of live) { order.push(k + v); if (k === "a") { live.delete("b"); live.set("d", 4); } if (k === "d") live.set("a", 9); } console.log(order.join(), live.size);
const again: any = new Set<any>([1, 2]), hits: number[] = []; for (const v of again) { hits.push(v); again.delete(v); if (hits.length < 5) again.add(v); } console.log(hits.join(), again.size); for (const v of live.keys()) { live.clear(); order.push(v); } console.log(order.length, live.size);

/* Leaving a loop: a built-in iterator has nothing to close, the program's own is closed once. */
const log: string[] = []; const own: any = (n: number): any => { let i = 0; return { [Symbol.iterator]() { return this; }, next() { log.push("n" + i); return { value: i, done: i++ >= n }; }, return() { log.push("closed"); return {}; } }; };
const find = (x: any, want: unknown): unknown => { for (const v of x) if (v === want) return `found ${String(v)}`; return "absent"; };
console.log(find(map.keys(), 2), find(own(5), 2), find(own(2), 9), find(set, "nope"), log.join()); log.length = 0;
console.log(attempt(() => { for (const v of own(3)) throw new Error("body " + v); }), log.join()); log.length = 0; const [h1, h2] = own(9); console.log(h1, h2, log.join());
const refused = (run: () => unknown): string => { try { return String(run()); } catch (e) { return (e as Error).name; } };
console.log(refused(() => { for (const v of { next: 1 } as any) return v; }), refused(() => { for (const [z] of [5] as any) return z; }), refused(() => { for (const v of null as any) return v; }));

/* A replaced `next`, a replaced iterator, and defaults that run code. */
const strange: any = [1, 2, 3]; strange[Symbol.iterator] = function* () { yield "own"; yield "iterator"; }; console.log(walk(strange), [...strange].join());
const patched: any = map.values(); let calls = 0; const plainNext = patched.next; patched.next = function () { calls++; return plainNext.call(this); }; console.log(walk(patched), calls);
const turned: any = [1, 2, 3], poke = (): string => { turned[1] = "poked"; return "x"; }; delete turned.nothing; const rows: any = [[undefined, 2], ["k", 3]]; for (const [k = poke(), v] of rows) console.log(k, v); for (const [p = poke(), q] of [[undefined, 0], turned] as any) console.log(p, q);
function* count(n: number): Generator<number> { for (let i = 0; i < n; i++) yield i; } const made: any = count; console.log(walk(made(4)), [...made(3)].length, second([...made(2)].map((x: number) => [x, x * 2]) as any));

/* Collections made from iterables, and one the page takes over in the middle of a loop. */
console.log(new Map<any, any>(map).size, new Set<any>(words as any).size, new Map<any, any>(map.entries()).size, JSON.stringify(Object.fromEntries(pairs as any)), Math.max(...(numbers as any)));
const page: any = globalThis, shared: any = new Map<any, any>([["a", 1], ["b", 2], ["c", 3]]), crossed: string[] = []; for (const [k, v] of shared) { crossed.push(k + v); if (k === "a") { page.__shared = shared; page.eval("__shared.delete('b'); __shared.set('z', 26)"); } } console.log(crossed.join(), shared.size);
export {};
