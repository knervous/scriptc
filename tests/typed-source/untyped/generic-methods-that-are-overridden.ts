// A generic method that a class below answers: one body over untyped values, reached through the class like any other.
class Context {
  protected value: Record<string, any> = {}; protected readonly parent: Context | null;
  constructor(parent: Context | null) { this.parent = parent; }
  setValue(key: string, value: any): void { this.value[key] = value; }
  getValue<T>(key: string): T | undefined {
    const own = this.value[key];
    return typeof own === "undefined" && this.parent ? this.parent.getValue<T>(key) : own;
  }
}
class Config extends Context {
  static readonly prefix = "config.";
  private readonly values = new Map<string, any>([["config.a", 7]]);
  override getValue(key: string): any { return key.indexOf(Config.prefix) === 0 && this.values.has(key) ? this.values.get(key) : super.getValue(key); }
}
const base = new Config(null), child = new Context(base);
base.setValue("x", "ex");
child.setValue("y", 2);
console.log(child.getValue<string>("x")!.length, child.getValue<number>("y")! + 1, child.getValue<number>("config.a"), child.getValue("config.b"), base.getValue("config.a"), (base as Context).getValue<string>("x"));
// Over an abstract one, by a generic one, and in a generic class.
abstract class Store<K> {
  readonly keys: K[] = [];
  abstract read<T>(key: K, fallback: T): T;
  first<T>(fallback: T): T { return this.read(this.keys[0]!, fallback); }
}
class Numbers extends Store<string> { override read<T>(key: string, fallback: T): T { return key === "one" ? 1 as T : fallback; } }
class Logged extends Numbers { override read<T>(key: string, fallback: T): T { console.log("read", key); return super.read(key, fallback); } }
for (const store of [new Numbers(), new Logged()] as Store<string>[]) {
  store.keys.push("one");
  const list = [5];
  console.log(store.first(3) + 1, store.read("two", list) === list, store.read("three", "text").toUpperCase());
}
export {};
