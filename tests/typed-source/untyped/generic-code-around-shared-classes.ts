// a tree made by generic statics, an observer that keeps its observable in a parameter property, options of an overloaded pick
class Tree<K, V> {
  static forStrings<E>(): Tree<string, E> { return new Tree<string, E>((k) => k); }
  static forNumbers<E>(): Tree<number, E> { return new Tree<number, E>((k) => "n" + k); }
  private readonly all = new Map<string, V>(); private readonly name: (k: K) => string;
  constructor(name: (k: K) => string) { this.name = name; }
  set(k: K, v: V): V | undefined { const n = this.name(k), old = this.all.get(n); this.all.set(n, v); return old; }
  get(k: K): V | undefined { return this.all.get(this.name(k)); }
  *[Symbol.iterator](): IterableIterator<[K, V]> { for (const [k, v] of this.all) yield [k as unknown as K, v]; }
}
const t1 = Tree.forStrings<number>(), t2 = Tree.forStrings<string>(), t3 = Tree.forStrings<{ a: number }>(), t4 = Tree.forNumbers<boolean>(), t5 = Tree.forStrings<number[]>(), t6 = Tree.forStrings<Set<string>>();
t1.set("a", 1); t2.set("a", "x"); t3.set("a", { a: 5 }); t4.set(3, true); t5.set("q", [1, 2]); t6.set("s", new Set(["z"]));
console.log(t1.get("a")! + 1, t1.set("a", 4), t2.get("a")!.length, t3.get("a")!.a, t4.get(3), t4.get(4), t5.get("q")!.length, t6.get("s")!.has("z"), [...t1].join());
interface Observable<T> { get(): T; onChange(fn: (v: T) => void): void }
class Value<T> implements Observable<T> { private v: T; private readonly fns: ((v: T) => void)[] = []; constructor(v: T) { this.v = v; } get(): T { return this.v; } set(v: T): void { this.v = v; for (const f of this.fns) f(v); } onChange(fn: (v: T) => void): void { this.fns.push(fn); } }
namespace Ev {
  class Observer<T> { readonly seen: T[] = []; constructor(readonly _observable: Observable<T>, store: string | undefined) { _observable.onChange((v) => this.seen.push(v)); if (store) this.seen.push(_observable.get()); } last(): T { return this._observable.get(); } }
  export function from<T>(o: Observable<T>, store?: string): () => string { const x = new Observer(o, store); return () => x.seen.length + String(x.last()); }
}
const v1 = new Value(1), v2 = new Value("t"), v3 = new Value<boolean>(false), v4 = new Value<string | undefined>(undefined), v5 = new Value<number[]>([]), v6 = new Value({ toString: () => "o" });
const fs = [Ev.from(v1), Ev.from(v2, "s"), Ev.from(v3), Ev.from(v4), Ev.from(v5), Ev.from(v6)]; v1.set(2); v2.set("u"); v5.set([1, 2]); console.log(fs.map((f) => f()).join(" "));
interface Item { label: string } interface Options<T extends Item> { title?: string; canPickMany?: boolean; activeItem?: T | Promise<T>; onFocus?: (t: T) => void }
interface Service { pick<T extends Item>(picks: T[], options: Options<T> & { canPickMany: true }): T[] | undefined; pick<T extends Item>(picks: T[], options?: Omit<Options<T>, "canPickMany">): T | undefined }
class Controller { pick<T extends Item, O extends Options<T>>(picks: T[], options: Options<T> = {}): (O extends { canPickMany: true } ? T[] : T) | undefined { type R = (O extends { canPickMany: true } ? T[] : T) | undefined; options.onFocus?.(picks[0]); return (options.canPickMany ? picks : picks[0]) as R; } }
class Own implements Service { private readonly c = new Controller(); pick<T extends Item, O extends Options<T>>(picks: T[], options?: O): (O extends { canPickMany: true } ? T[] : T) | undefined { return this.c.pick(picks, options); } }
const s: Service = new Own(); console.log(s.pick([{ label: "a" }, { label: "b" }])!.label, s.pick([{ label: "a" }, { label: "b" }], { canPickMany: true })!.length, s.pick([{ label: "f", n: 1 }], { onFocus: (t) => console.log("focus", t.n) })!.n);
export {};
// 29633
