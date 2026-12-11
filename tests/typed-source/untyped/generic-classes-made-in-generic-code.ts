// `new Post<T>(value)` in a Manager<T>: no text of the program names Post<number>, which goes into interfaces all the same.
interface Widget { getId(): string; size: number }
class Plain implements Widget { size = 1; getId(): string { return "plain"; } }
class Host { readonly all: Widget[] = []; add(widget: Widget): void { this.all.push(widget); } }
class Post<T> implements Widget {
  size = 3; readonly value: T;
  constructor(value: T, host: Host) { this.value = value; host.add(this); }
  getId(): string { return `post ${String(this.value)}`; }
}
class Manager<T> {
  current: Post<T> | undefined; private readonly host: Host;
  constructor(host: Host) { this.host = host; }
  show(value: T): Widget { this.current = new Post<T>(value, this.host); return this.current; }
}
const host = new Host();
host.add(new Plain());
const five = new Manager<number>(host).show(5), x = new Manager<string>(host).show("x");
five.size += 4;
console.log(host.all.map((w) => `${w.getId()}:${w.size}`).join(), host.all[1] === five, host.all.indexOf(x));

// Into a generic interface whose type parameter has a bound.
type Value = null | undefined | boolean | number | string | Array<null | undefined | boolean | number | string>;
interface IKey<T extends Value = Value> { set(value: T): void; reset(): void; get(): T | undefined }
class Key<T extends Value> implements IKey<T> {
  private readonly service: Service; private readonly name: string; private readonly initial: T | undefined;
  constructor(service: Service, name: string, initial: T | undefined) { this.service = service; this.name = name; this.initial = initial; this.reset(); }
  set(value: T): void { this.service.values.set(this.name, value); }
  reset(): void { if (this.initial === undefined) this.service.values.delete(this.name); else this.service.values.set(this.name, this.initial); }
  get(): T | undefined { return this.service.values.get(this.name) as T | undefined; }
}
class Service {
  readonly values = new Map<string, any>();
  createKey<T extends Value>(name: string, initial: T | undefined): IKey<T> { return new Key(this, name, initial); }
}
class Raw<T extends Value> {
  readonly name: string; readonly initial: T | undefined;
  constructor(name: string, initial: T | undefined) { this.name = name; this.initial = initial; }
  bindTo(service: Service): IKey<T> { return service.createKey(this.name, this.initial); }
}
const service = new Service();
const a = service.createKey("a", 1), b = service.createKey<boolean>("b", false), c = new Raw<string>("c", undefined).bindTo(service);
const d: IKey = service.createKey<any>("d", "x"), e = new Raw<string[]>("e", ["q"]).bindTo(service);
a.set(5 as any); b.set(true); c.set("text"); e.set(["r", "s"]);
console.log(a.get(), b.get(), c.get(), d.get(), e.get()!.join(), [...service.values.keys()].join());
c.reset();
console.log(c.get() === undefined, service.values.size);
export {};
