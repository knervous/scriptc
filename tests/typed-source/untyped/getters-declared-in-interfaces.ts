// members an interface declares as getters, given as plain data; getters in a literal for a plain data member
interface Store { n: number }
interface Reader { get store(): Store; get later(): Store | undefined; read(n: number): number }
interface WithDispose extends Reader { dispose(): void }
class Impl implements Reader { reads = 0; get store(): Store { this.reads++; return { n: this.reads }; } get later() { return undefined; } read(n: number): number { return n + this.reads; } }
function use(fn: (r: WithDispose) => void): void {
  const impl: Reader = new Impl();
  fn({ later: impl.later, store: impl.store, read: impl.read.bind(impl), dispose: () => console.log("disposed") });
}
use((r) => { console.log(r.store === r.store, r.store.n, r.later, r.read(3)); r.dispose(); });
interface Inspect<T> { readonly value?: T; readonly merged?: T; readonly overrides?: { readonly ids: string[]; readonly value: T }[] }
class Model {
  private readonly contents: Record<string, any>; reads = 0;
  constructor(contents: Record<string, any>) { this.contents = contents; }
  get<V>(key: string): V | undefined { this.reads++; return this.contents[key]; }
  inspect<V>(key: string): Inspect<V> {
    const that = this;
    return {
      get value() { return that.get<V>(key); },
      get merged() { return that.get<V>(key); },
      get overrides() { const list: { readonly ids: string[]; readonly value: V }[] = []; const value = that.get<V>(key); if (value !== undefined) list.push({ ids: [key], value }); return list.length ? list : undefined; },
    };
  }
}
const model = new Model({ a: "text", b: 4 });
const a = model.inspect<string>("a"), none = model.inspect<number>("none");
console.log(model.reads, a.value!.length, a.overrides![0].ids.join(), model.reads, none.value, none.overrides, model.inspect<number>("b").merged! + 1, model.reads);
const copy: Inspect<string> = { ...a };
console.log(copy.value, copy.merged, model.reads, Object.keys(a).join());
export {};
