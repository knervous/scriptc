// A getter whose type is a type parameter bound to void still answers a value.
interface Obs<T, C> { readonly TChange: C; get(): T }
abstract class Conv<T, C = void> implements Obs<T, C> {
  get TChange(): C { return null!; }
  abstract get(): T;
  last(x: T): T { return x; }
  wrap(): { value: T } { return { value: this.get() }; }
}
class Val<T, C = void> extends Conv<T, C> { v: T; heard: ((c: C) => void)[] = []; constructor(v: T) { super(); this.v = v; } get(): T { return this.v; }
  set(v: T, c: C): void { this.v = v; for (const f of this.heard) f(c); } }
const a = new Val<number>(3); let n = 0; a.heard.push(() => { n++; }); a.set(5, undefined);
const b = new Val<string, { by: number }>("x"); b.heard.push((c) => { n += c.by; }); b.set("y", { by: 4 });
const c = new Val<void>(undefined); c.last(undefined); c.set(undefined, undefined);
console.log(a.get(), b.get(), c.get(), n, a.last(4), a.wrap().value, c.wrap().value, a.TChange ?? "none");
const o: Obs<number, void> = a; console.log(o.get());
