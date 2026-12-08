// Generic functions, methods and classes used as values: each is its untyped instance.
function first<T>(list: readonly T[], or?: T): T | undefined { return list.length ? list[0] : or; }
function isString(x: unknown): x is string { return typeof x === "string"; }
const api = { first, isString, pick: first };
const l = [3, 4];
console.log(api.first(l), api.pick(["a"]), api.first([], 9));
let keep: <T>(list: readonly T[], or?: T) => T | undefined = first;
console.log(keep(l), keep === (first as unknown), [l, [5]].map(first as any).join());
interface Service { get<T>(key: { make(): T }): T; has(x: number): boolean }
class Impl implements Service { n = 0; get<T>(key: { make(): T }): T { this.n++; return key.make(); } has(x: number): boolean { return x === this.n; } }
const impl = new Impl();
const svc: Service = impl;
class Thing { v = 7; }
const t = svc.get({ make: () => new Thing() });
console.log(t.v, t instanceof Thing, svc.has(1), impl.n);
function run(use: (s: Service) => number): number { return use(svc) + use({ get: (k) => k.make(), has: () => true }); }
console.log(run((s) => s.get({ make: () => 5 })), impl.n);
class Holder<T> { static made = 0; held: T; constructor(held: T) { this.held = held; Holder.made++; } get(): T { return this.held; } }
class Named<T extends { name: string }> extends Holder<T> { title(): string { return this.get().name + "!"; } }
const kinds: any = { Holder, Named };
const made = new kinds.Named({ name: "n" });
console.log(made.title(), made.get().name, kinds.Holder.made, made instanceof Holder, made instanceof Named);
function build<A, R>(make: new (a: A) => R, a: A): R { return new make(a); }
console.log(build(Holder, 4).get(), build(Named, { name: "q" }).title(), Holder.made);
