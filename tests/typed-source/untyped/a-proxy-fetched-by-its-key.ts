// A container that makes a service on first use answers a Proxy asserted to the type parameter of the service's key
// (`get<T>(id: Key<T>): T`): every interface the program makes a key for takes it, as the same object, even when no
// constructor asks for it by a decorated parameter.
export {};
interface Key<T> { (...args: any[]): void; readonly type: T }
function key<T>(name: string): Key<T> {
  const id = function (target: unknown, _key: unknown, index: number): void { console.log("asks", name, typeof target, index); };
  id.toString = () => name;
  return id as any;
}
interface IOutline { count(text: string): number; readonly made: number }
interface INavigation { go(line: number): string }
const IOutline = key<IOutline>("outline");
const INavigation = key<INavigation>("navigation");
class Outline implements IOutline { made = 0; count(text: string): number { this.made++; return text.split("\n").length; } }
class Navigation implements INavigation { readonly at: string; constructor(at: string) { this.at = at; } go(line: number): string { return this.at + ":" + line; } }
class Container {
  private readonly makers = new Map<Key<any>, () => unknown>();
  private readonly made = new Map<Key<any>, unknown>();
  add<T>(id: Key<T>, make: () => T): void { this.makers.set(id, make); }
  private delayed<T>(id: Key<T>): T {
    let held: any = undefined;
    const make = this.makers.get(id)!;
    return new Proxy(Object.create(null), {
      get(target: any, name: PropertyKey): unknown {
        if (name in target) return target[name];
        held ??= make();
        const member = held[name];
        if (typeof member !== "function") return member;
        return target[name] = member.bind(held);
      },
    }) as T;
  }
  get<T>(id: Key<T>): T {
    if (!this.made.has(id)) this.made.set(id, this.delayed(id));
    return this.made.get(id) as T;
  }
  invoke<R>(fn: (accessor: { get<T>(id: Key<T>): T }) => R): R { return fn({ get: (id) => this.get(id) }); }
}
const services = new Container();
services.add(IOutline, () => new Outline());
services.add(INavigation, () => new Navigation("main"));
const lines = services.invoke((accessor) => {
  const outline = accessor.get(IOutline);
  return outline.count("a\nb\nc") + outline.count("d") * 10 + outline.made * 100;
});
const here: INavigation = services.get(INavigation);
console.log(lines, here.go(4), String(IOutline), services.get(IOutline).made);
console.log(new Outline().count("x\ny"), new Navigation("side").go(2));
