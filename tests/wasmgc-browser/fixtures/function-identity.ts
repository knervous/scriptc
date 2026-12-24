// A function kept in a slot with another signature is held through an adapter, one per conversion, and is still one function:
// a handler added through one variable is removed through another. Every place that compares or hashes a function value asks
// for the function behind the adapter: ===, ==, switch, Object.is, the list searches, the keys of Map, Set, WeakMap and WeakSet,
// alone and in unions (optional, nullable, with strings, with strings and numbers), typed and untyped, and the page.
// @native-only: the engine lane keeps an adapter per conversion, and each counts as a function of its own, === included
// @hits: ^\$fn\.(same|keyHash)$
type Listener = (event: string, count: number) => void; type Handler = { on: Listener; off?: Listener };
let log = ""; const beep = (): void => { log += "b"; }, counted = (event: string): number => { log += event; return event.length; };
function maker(n: number): () => void { return () => { log += n; }; }
class Panel { hits = 0; readonly press = (): void => { this.hits++; }; }
const panel = new Panel(), held = maker(1);
const cases: [string, Listener, Listener, Listener][] = [["plain", beep, beep, held], ["result dropped", counted, counted, beep], ["with captures", held, held, maker(1)], ["class field", panel.press, panel.press, new Panel().press]];
const yes = (...v: unknown[]): string => v.map((x) => (x === true ? "1" : x === false ? "0" : String(x))).join("");
for (const [name, a, b, other] of cases) {
  const list: Listener[] = [other, a], optional: (Listener | undefined)[] = [undefined, a], mixed: (Listener | string)[] = ["x", a], handlers: Handler[] = [{ on: a }];
  console.log(name, "list", list.indexOf(b), list.lastIndexOf(b), yes(list.includes(b), list[1] === b, list[1]! === b, list[0] === b), "optional", optional.indexOf(b), yes(optional.includes(b), optional[1] === b), "mixed", yes(mixed[1] === b), "field", yes(handlers[0]!.on === b, handlers[0]!.off === b));
  console.log(" find", list.findIndex((f) => f === b), list.filter((f) => f !== b).length, yes(list.some((f) => f === b)), "is", yes(Object.is(a, b), Object.is(a, other)), "switch", ((f: Listener): string => { switch (f) { case other: return "other"; case b: return "same"; default: return "none"; } })(a));
  const set = new Set<Listener>([a]); const had = set.has(b); set.add(b); const size = set.size, gone = set.delete(b);
  const map = new Map<Listener, number>(); map.set(a, 1); map.set(b, (map.get(b) ?? 0) + 1); map.set(other, 5);
  console.log(" set", yes(had, size, gone, set.size), "map", yes(map.get(a), map.get(b), map.size, map.has(other), map.delete(b), map.size));
  const weak = new WeakMap<Listener, string>(); weak.set(a, "w"); const weakSet = new WeakSet<Listener>(); weakSet.add(a);
  console.log(" weak", String(weak.get(b)), yes(weak.has(b), weakSet.has(b), weakSet.has(other)));
  const keyed = new Map<Listener | string, number>(); keyed.set(a, 1); keyed.set("a", 2); console.log(" union key", String(keyed.get(b)), yes(keyed.has(b), keyed.size));
  const open: any = a, openB: any = b, openList: any[] = [other, a], openSet = new Set<any>([a]), openMap = new Map<any, number>([[a, 1]]); const unknownList: unknown[] = [a];
  console.log(" any", yes(open === openB, open === b, openList.includes(openB), openSet.has(openB), openMap.get(openB), unknownList.includes(b), new WeakSet<any>([a]).has(openB), Object.is(open, openB)), openList.indexOf(openB));
}
class Registry { private readonly all: Listener[] = []; add(f: Listener): void { if (!this.all.includes(f)) this.all.push(f); } remove(f: Listener): boolean { const i = this.all.indexOf(f); if (i < 0) return false; this.all.splice(i, 1); return true; } get size(): number { return this.all.length; } }
const registry = new Registry(); registry.add(beep); registry.add(beep); registry.add(counted); console.log("registry", registry.size, registry.remove(beep), registry.remove(beep), registry.remove(counted), registry.size);

// Given to the page twice: one listener.
{
  const steps: [string, () => number | void, () => number | void][] = [["plain", beep, beep], ["captures", held, held], ["class field", panel.press, panel.press]];
  for (const [name, a, b] of steps) {
    const target = new EventTarget(), first: (event: Event) => void = a, second: (event: Event) => void = b; log = ""; panel.hits = 0;
    target.addEventListener("tick", first); target.addEventListener("tick", second); target.dispatchEvent(new Event("tick")); const once = log.length + panel.hits;
    target.removeEventListener("tick", second); target.dispatchEvent(new Event("tick")); console.log("page", name, once, log.length + panel.hits);
  }
}
{
  // More forms: generic lists, a nullable slot, an emitter, set operations, boxed unions.
  let log = ""; const beep = (): void => { log += "b"; }, boop = (event: string): void => { log += event; };
  const a: Listener = beep, b: Listener = beep, c: Listener = boop;
  function without<T>(list: T[], x: T): T[] { return list.filter((y) => y !== x); }
  function at<T>(list: readonly T[], x: T): number { return list.indexOf(x); }
  console.log("generic", without([a, c], b).length, at([c, a], b), without<Listener | null>([a, null, c], b).length);
  let current: Listener | null = null; console.log("null", current === b); current = a; console.log(current === b, current == b, current !== b, Object.is(current, b));
  class Emitter {
    private readonly by = new Map<string, Set<Listener>>();
    on(name: string, f: Listener): () => void { let s = this.by.get(name); if (s === undefined) { s = new Set(); this.by.set(name, s); } s.add(f); return () => { this.by.get(name)?.delete(f); }; }
    off(name: string, f: Listener): boolean { return this.by.get(name)?.delete(f) ?? false; }
    emit(name: string): number { let n = 0; for (const f of this.by.get(name) ?? []) { f(name, n++); } return n; }
  }
  const emitter = new Emitter(); emitter.on("x", beep); emitter.on("x", beep); const stop = emitter.on("x", boop);
  console.log("emitter", emitter.emit("x"), emitter.off("x", beep), emitter.emit("x"), emitter.off("x", beep), (stop(), emitter.emit("x")), log);
  const held: unknown = new Set<Listener>([a]); console.log("crossed", (held as Set<Listener>).has(b), held instanceof Set);
  const unique = [...new Set<Listener>([a, b, c])]; console.log("unique", unique.length, Array.from(new Set([a, b])).length, unique[0] === b);
  const one = new Set<Listener>([a]), two = new Set<Listener>([b, c]);
  console.log("sets", one.union(two).size, one.intersection(two).size, one.isSubsetOf(two), two.difference(one).size, one.isDisjointFrom(two));
  const pair: [Listener, Listener] = [a, b]; console.log("pair", pair[0] === pair[1], pair.indexOf(b), pair.lastIndexOf(a));
  const bound: Listener = beep.bind(null); console.log("bound", bound === a, new Set<Listener>([bound, a]).size);
  const triple: (Listener | string | number | undefined)[] = ["x", 1, a]; const v = triple[2], w: Listener | string | number | undefined = b; console.log("box", v === w, triple[1] === w, Object.is(v, w));
  const boxKeys = new Map<Listener | string | number | undefined, number>(); boxKeys.set(v, 1); boxKeys.set(w, 2); boxKeys.set(1, 3); boxKeys.set(undefined, 4); console.log("box keys", boxKeys.size, boxKeys.get(b), boxKeys.get(1), boxKeys.get(undefined), boxKeys.get("x"));
  const nullKeys = new Set<Listener | null>([null, a]); console.log("null keys", nullKeys.has(b), nullKeys.has(null), nullKeys.has(c), nullKeys.size);
  const weak = new WeakMap<Listener, number>([[a, 1]]); weak.set(b, 2); console.log("weak", weak.get(a), weak.delete(b), weak.has(a));
  interface Slots { on: Listener; off?: Listener | null } const slots: Slots = { on: a, off: b }; console.log("slots", slots.on === slots.off, slots.off === c);
  const counts = new Map<Listener, number>(); for (const f of [a, b, c, a]) counts.set(f, (counts.get(f) ?? 0) + 1); console.log("counts", [...counts.values()].join());
}
{
  // A page function held in typed slots of two signatures.
  type Narrow = (a: string) => string; type Wide = (a: string, b: number) => string;
  const page = globalThis as unknown as { encodeURIComponent: Narrow; decodeURIComponent: Narrow };
  const a: Narrow = page.encodeURIComponent, b: Narrow = page.encodeURIComponent, wide: Wide = a, wider: Wide = b, other: Wide = page.decodeURIComponent;
  console.log("page fn", a === b, wide === wider, wide === other, [other, wide].indexOf(wider), [other, wide].includes(wider));
  const optional: (Wide | undefined)[] = [undefined, wide]; console.log(optional.indexOf(wider), optional[1] === wider, optional[0] === wider);
  const set = new Set<Wide>([wide]); set.add(wider); set.add(other); console.log(set.size, set.has(wider), set.delete(wider), set.size);
  const map = new Map<Wide | string, number>([[wide, 1], ["k", 2]]); map.set(wider, 3); console.log(map.size, map.get(wide), map.get("k"), map.get(other));
  console.log(a("a b"), wide("a b", 1), other("a%20b", 2));
}
