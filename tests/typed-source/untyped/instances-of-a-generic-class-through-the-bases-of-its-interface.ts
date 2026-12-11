// A generic class that generic code makes (`new ListView(...)` in VS Code's List<T>) implements an interface that extends a plain
// one (`IListView<T> extends ISpliceable<T>, IDisposable`); the instance, held as the generic interface, goes where the plain one is
// expected (`this.disposables.add(this.view)`, with `add<T extends IDisposable>(o: T)`), beside classes that implement it directly.
export {};
interface Disposable { dispose(): void }
interface Spliceable<T> { splice(start: number, deleteCount: number, toInsert: readonly T[]): void }
interface View<T> extends Spliceable<T>, Disposable { element(index: number): T; readonly length: number }
const log: string[] = [];
class Store implements Disposable {
  private readonly items: Disposable[] = [];
  add<T extends Disposable>(o: T): T { if (!o) return o; this.items.push(o); return o; }
  dispose(): void { for (const item of this.items) item.dispose(); this.items.length = 0; }
}
class Emitter implements Disposable {
  readonly name: string;
  constructor(name: string) { this.name = name; }
  dispose(): void { log.push("emitter " + this.name); }
}
class ListView<T> implements View<T> {
  readonly items: T[] = [];
  readonly id: string;
  constructor(id: string) { this.id = id; }
  get length(): number { return this.items.length; }
  element(index: number): T { return this.items[index]!; }
  splice(start: number, deleteCount: number, elements: readonly T[]): void { this.items.splice(start, deleteCount, ...elements); }
  dispose(): void { log.push("view " + this.id + " of " + this.items.length); }
}
class List<T> {
  protected readonly view: View<T>;
  private readonly store = new Store();
  constructor(id: string) {
    this.view = this.createListView(id);
    this.store.add(this.view);
    this.store.add(new Emitter(id));
  }
  protected createListView(id: string): View<T> { return new ListView<T>(id); }
  splice(start: number, deleteCount: number, elements: readonly T[]): void { this.view.splice(start, deleteCount, elements); }
  dispose(): void { this.store.dispose(); }
}
const a = new List<string>("a");
a.splice(0, 0, ["x", "y"]);
a.dispose();
const b = new List<number>("b");
b.splice(0, 0, [1]);
b.dispose();
console.log(log.join(", "));
