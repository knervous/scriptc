// A class whose type argument is untyped keeps an interface that names itself in a parameter property.
interface Observer { changed<T>(o: ObservableOf<T>): void }
interface ObservableOf<T> { get(): T; add(o: Observer): void; map<U>(fn: (v: T) => U): ObservableOf<U>; log(): ObservableOf<T>; readonly name: string }
abstract class Convenient<T> implements ObservableOf<T> {
  private readonly all = new Set<Observer>(); abstract get(): T; abstract readonly name: string;
  add(o: Observer): void { this.all.add(o); }
  map<U>(fn: (v: T) => U): ObservableOf<U> { return new Derived<U>(this.name + "'", () => fn(this.get())); }
  log(): ObservableOf<T> { return this; }
  protected tell(): void { for (const o of this.all) o.changed(this); }
}
class Derived<T> extends Convenient<T> { readonly name: string; private readonly fn: () => T; constructor(name: string, fn: () => T) { super(); this.name = name; this.fn = fn; } get(): T { return this.fn(); } }
class Value<T> extends Convenient<T> { constructor(readonly name: string, private v: T) { super(); } get(): T { return this.v; } set(v: T): void { this.v = v; this.tell(); } }
namespace Ev {
  class FromObservable<T> implements Observer {
    readonly seen: T[] = [];
    constructor(readonly observable: ObservableOf<T>, readonly listener: (v: T) => void) { observable.add(this); }
    changed<U>(o: ObservableOf<U>): void { this.seen.push(this.observable.get()); this.listener(this.observable.get()); }
  }
  export function from<T>(o: ObservableOf<T>, listener: (v: T) => void): () => number { const f = new FromObservable(o, listener); return () => f.seen.length; }
}
const a = new Value("a", 1), b = new Value("b", "x"), c = a.map((n) => n * 2);
const n = Ev.from(a, (v) => console.log("a", v + 1, c.get(), c.name)), m = Ev.from(b, (v) => console.log("b", v.length));
a.set(2); a.set(3); b.set("long"); console.log(n(), m(), a.log().get());
export {};
