// A generic class that implements the interface its type parameter stands for: `V | undefined` is one type of the checker
// for every instance, and is asked for while the classes behind the interface are still being found.
interface Closable { close(): string }
class Leaf implements Closable {
  readonly name: string;
  constructor(name: string) { this.name = name; }
  close(): string { return `closed ${this.name}`; }
}
class Holder<K, V extends Closable = Closable> implements Closable {
  private readonly items = new Map<K, V>();
  set(key: K, value: V): this { this.items.set(key, value); return this; }
  get(key: K): V | undefined { return this.items.get(key); }
  take(key: K): V | undefined {
    const value = this.items.get(key);
    this.items.delete(key);
    return value;
  }
  close(): string { return [...this.items.values()].map((item) => item.close()).join(", "); }
}
const any = new Holder<string>().set("leaf", new Leaf("a")).set("literal", { close: () => "closed a literal" });
const leaves = new Holder<string, Leaf>().set("x", new Leaf("x"));
const nested = new Holder<number, Holder<string, Leaf>>().set(1, leaves);
any.set("nested", nested);
console.log(any.close());
console.log(any.get("leaf")?.close(), any.get("none") === undefined, any.take("literal")?.close(), any.take("literal")?.close());
console.log(leaves.get("x")!.name, leaves.get("y")?.name, nested.get(1)?.get("x")?.name, nested.take(1) === leaves, nested.get(1));
console.log(any.close());
