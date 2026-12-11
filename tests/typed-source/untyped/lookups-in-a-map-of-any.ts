// `return map.get(key)` from a Map<K, any> answers undefined where the declared result has none.
interface Id<T> { readonly name: string; readonly of?: T }
class Later<T> { readonly make: () => T; constructor(make: () => T) { this.make = make; } }
class Services {
  private readonly entries = new Map<Id<any>, any>();
  set<T>(id: Id<T>, value: T | Later<T>): T | Later<T> { const result = this.entries.get(id); this.entries.set(id, value); return result; }
  get<T>(id: Id<T>): T | Later<T> { return this.entries.get(id); }
  text(id: Id<string>): string { return this.entries.get(id); }
}
class Log { readonly lines: string[] = []; add(line: string): number { return this.lines.push(line); } }
const log: Id<Log> = { name: "log" }, title: Id<string> = { name: "title" }, services = new Services(), own = new Log();
services.set(log, own);
console.log(services.set(title, "one"), services.set(title, "two"), services.text(title), services.text({ name: "none" }));
const held = services.get(log);
console.log(held === own, held instanceof Later, services.get({ name: "other" }) === undefined);
services.set(log, new Later(() => own));
const later = services.get(log);
console.log(later instanceof Later && later.make() === own, later instanceof Later && later.make().add("x"));
export {};
