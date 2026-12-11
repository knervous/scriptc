// A generic method of a generic class (Monaco's observables: `map<N>(fn: (value: T, reader) => N)` in ConvenientObservable<T>), called
// through an untyped value: its erased instance reads the class's T as the instance binds it.
export {};
interface Reader { tick: number }
interface Obs<T> { get(): T; map<N>(fn: (value: T, r: Reader) => N): Obs<N>; map<N>(owner: object, fn: (value: T, r: Reader) => N): Obs<N> }
abstract class Convenient<T, C> implements Obs<T> {
  abstract get(): T;
  public map<N>(fn: (value: T, r: Reader) => N): Obs<N>;
  public map<N>(owner: object, fn: (value: T, r: Reader) => N): Obs<N>;
  public map<N>(fnOrOwner: object | ((value: T, r: Reader) => N), fnOrUndefined?: (value: T, r: Reader) => N, at: number = 3): Obs<N> {
    const fn = fnOrUndefined === undefined ? fnOrOwner as (value: T, r: Reader) => N : fnOrUndefined;
    return new Derived(() => fn(this.get(), { tick: at }));
  }
}
abstract class Base<T, C = void> extends Convenient<T, C> { kind = "base"; }
class Derived<T> extends Base<T> { private readonly make: () => T; constructor(make: () => T) { super(); this.make = make; } get(): T { return this.make(); } }
class FromEvent<T> extends Base<T> { value: T; constructor(value: T) { super(); this.value = value; } get(): T { return this.value; } }
function fromEvent<T>(get: () => T): Obs<T> { return new FromEvent(get()); }
interface Layout { width: number; height: number }
class Editor {
  public readonly layout;
  public readonly width: Obs<number>;
  public readonly height: Obs<number>;
  constructor(size: Layout) {
    this.layout = fromEvent(() => size);
    this.width = this.layout.map((l) => l.width);
    this.height = this.layout.map(this, (l) => l.height * 2);
  }
}
const e = new Editor({ width: 3, height: 4 });
console.log(e.width.get(), e.height.get(), e.layout.get().width);
