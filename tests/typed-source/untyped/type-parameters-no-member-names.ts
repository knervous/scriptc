// A type parameter that only the constructor names makes no difference to an instance: one made as Descriptor<Log> and
// kept untyped is taken back as a Descriptor of another argument.
class Id<T> { readonly name: string; of: T | undefined; constructor(name: string) { this.name = name; } }
class Descriptor<T> {
  readonly make: any;
  readonly given: unknown[];
  constructor(make: new (...args: any[]) => T, given: unknown[] = []) { this.make = make; this.given = given; }
  count(): number { return this.given.length; }
}
const registry: [Id<any>, Descriptor<any>][] = [];
function register<T>(id: Id<T>, make: (new (...args: any[]) => T) | Descriptor<any>): void {
  if (!(make instanceof Descriptor)) make = new Descriptor<T>(make as new (...args: unknown[]) => T, ["given"]);
  registry.push([id, make]);
}
class Services {
  private readonly entries = new Map<Id<any>, any>();
  constructor() { for (const [id, value] of registry) this.entries.set(id, value); }
  private find<T>(id: Id<T>): T | Descriptor<T> { return this.entries.get(id); }
  private create<T>(id: Id<T>, descriptor: Descriptor<T>): T {
    const made = new descriptor.make(...descriptor.given) as T;
    this.entries.set(id, made);
    return made;
  }
  get<T>(id: Id<T>): T {
    const thing = this.find(id);
    return thing instanceof Descriptor ? this.create(id, thing) : thing;
  }
}
interface ILog { readonly name: string; add(line: string): number }
class Log implements ILog { readonly lines: string[] = []; readonly name: string; constructor(name: string) { this.name = name; } add(line: string): number { return this.lines.push(line); } }
class Quiet implements ILog { readonly name = "quiet"; add(): number { return 0; } }
class Clock { now(): number { return 7; } }
const log = new Id<ILog>("log"), clock = new Id<Clock>("clock"), quiet = new Id<ILog>("quiet");
register(log, Log);
register(clock, new Descriptor(Clock));
register(quiet, new Descriptor(Quiet));
const services = new Services();
console.log(services.get(log).name, services.get(log).add("a"), services.get(log).add("b"), services.get(log) === services.get(log));
console.log(services.get(quiet).name, services.get(quiet).add("a"), services.get(clock).now(), registry.map(([id, d]) => `${id.name} ${d.count()}`).join());
const some: Descriptor<Clock> = new Descriptor<Clock>(Clock, [1, 2]), any: Descriptor<any> = some;
console.log(any === some, any.count(), any instanceof Descriptor);
export {};
