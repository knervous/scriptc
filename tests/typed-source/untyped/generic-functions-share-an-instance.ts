// A generic function with more type arguments than the compiler makes typed copies for: the other calls share one copy, at the
// type parameter's constraint or untyped, and get their own object back.
interface IDisposable { dispose(): void }
const log: string[] = [];
class Store implements IDisposable { private readonly all = new Set<IDisposable>(); add<T extends IDisposable>(o: T): T { if ((o as unknown as Store) === this) throw new Error("self"); this.all.add(o); return o; } dispose(): void { for (const d of this.all) d.dispose(); this.all.clear(); } get size(): number { return this.all.size; } }
class A implements IDisposable { n = 1; dispose(): void { log.push("A" + this.n); } }
class B implements IDisposable { s = "b"; dispose(): void { log.push("B" + this.s); } }
class C extends B { override s = "c"; more(): string { return this.s + "!"; } }
class D implements IDisposable { list = [1, 2]; dispose(): void { log.push("D" + this.list.length); } }
class E<T> implements IDisposable { v: T; constructor(v: T) { this.v = v; } dispose(): void { log.push("E" + String(this.v)); } }
class F implements IDisposable { dispose(): void { log.push("F"); } }
const store = new Store();
const a = store.add(new A()), b = store.add(new B()), c = store.add(new C()), d = store.add(new D()), e = store.add(new E(5)), e2 = store.add(new E("t")), f = store.add(new F()), inner = store.add(new Store());
a.n = 7; b.s = "bb"; d.list.push(3); e.v++; e2.v += "!";
const lit = store.add({ dispose() { log.push("lit"); }, count: 4 }); lit.count++;
const maybe: A | B = log.length > 100 ? new A() : new B(), m = store.add(maybe); if (m instanceof B) m.s = "m";
inner.add(f);
console.log(c.more(), store.size, inner.size, lit.count, m === maybe);
store.dispose(); console.log(log.join());
function last<T>(list: readonly T[], pick?: (item: T) => boolean): T | undefined { for (let i = list.length - 1; i >= 0; i--) if (!pick || pick(list[i])) return list[i]; return undefined; }
console.log(last([1, 2, 3], (n) => n < 3)! + 1, last(["a", "bc"])!.length, last([a, new A()], (x) => x.n === 7) === a, last([b, c]) === c, last([d])!.list.length, last([{ x: 1, y: "q" }], (p) => p.x === 1)!.y, last([[1, 2], [3]])![0], last([new F()]) instanceof F, last([e], (x) => x.v > 5)?.v, last<B>([]));
function tap<T>(x: T, f: (x: T) => void): T { f(x); return x; }
console.log(tap(a, (x) => { x.n = 1; }).n, tap(b, (x) => { x.s = "t"; }).s, tap(d, (x) => x.list.pop()).list.length, tap(e, (x) => { x.v = 9; }).v, tap({ k: 1 }, (x) => { x.k++; }).k, tap([1], (x) => x.push(2)).length, tap(new Map([["a", 1]]), (x) => x.set("b", 2)).size, tap(4, () => {}) + 1);
export {};
