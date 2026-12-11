// Classes declared inside a function reach an interface: by the class they extend, or by their own.
interface IDisposable { dispose(): void }
interface IRenderer { name: string; render(n: number): string }
class Store { items: IDisposable[] = []; add<T extends IDisposable>(o: T): T { this.items.push(o); return o; } clear() { for (const i of this.items) i.dispose(); this.items = []; } }
class Service { kids = new Set<Service>(); log: string[]; constructor(log: string[]) { this.log = log; } dispose(): void { this.log.push("service"); }
  child(store?: Store): Service {
    const that = this;
    const result = new class extends Service { dispose(): void { that.kids.delete(result); that.log.push("child"); super.dispose(); } }(this.log);
    this.kids.add(result); store?.add(result); return result;
  } }
const log: string[] = [], store = new Store(), s = new Service(log); s.child(store); s.child(store); console.log(s.kids.size); store.clear(); console.log(s.kids.size, log.join());
function show(r: IRenderer, n: number) { return r.name + r.render(n); }
function make(prefix: string): IRenderer[] {
  const a = new class implements IRenderer { name = "a"; render(n: number) { return prefix + n; } };
  class B implements IRenderer { name = "b"; render(n: number) { return prefix + n * 2; } }
  return [a, new B(), { name: "c", render: (n) => prefix + n * 3 }];
}
console.log(make("<").map((r) => show(r, 4)).join(" "));
