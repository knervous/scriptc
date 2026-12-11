// A lazy proxy asserted to a type parameter stands for a service: the interfaces of decorated constructor parameters, and
// those they extend, take it as the same object.
export {};
class Foo { n = 1; add(by: number): number { return this.n += by; } }
interface Adds { n: number; add(by: number): number }
interface IFoo extends Adds { readonly brand?: undefined }
function IFoo(target: unknown, key: unknown, index: number): void { console.log("asks", typeof target, key, index); }
function lazy<T>(make: () => any): T {
  let held: any = undefined;
  return new Proxy(Object.create(null), {
    get(target: any, key: PropertyKey): unknown {
      if (key in target) return target[key];
      held ??= make();
      let member = held[key];
      if (typeof member !== "function") return member;
      member = member.bind(held);
      target[key] = member;
      return member;
    },
    set(_target: T, key: PropertyKey, value: any): boolean { held ??= make(); held[key] = value; return true; },
  }) as T;
}
class User {
  static { IFoo(User, undefined, 0); } // what `constructor(@IFoo foo: IFoo, ...)` becomes
  readonly foo: IFoo;
  readonly list: Adds[];
  constructor(foo: IFoo, list: Adds[]) { this.foo = foo; this.list = list; }
  go(): number { return this.foo.add(5) + this.list[0].n; }
}
const a = lazy<IFoo>(() => new Foo());
console.log(a.n, a.add(2), a.n, typeof a.add);
a.n = 10;
console.log(a.add(1));
console.log(new User(a, [a]).go(), new User(new Foo(), [new Foo()]).go());
