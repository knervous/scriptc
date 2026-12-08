// Classes that fit an interface without `implements`, reaching its slots only through type parameters: a constrained
// argument, a generic class's type argument, and a generic class's own `this`.
interface Closable { close(): void }

const parents = new Map<Closable, Closable | null>();
function track(child: Closable, parent: Closable | null): void { parents.set(child, parent); }

class Store implements Closable {
  private items = new Set<Closable>();
  add<T extends Closable>(o: T): T {
    if ((o as unknown as Store) === this) throw new Error("a store cannot hold itself");
    track(o, this);
    this.items.add(o);
    return o;
  }
  addAll<T extends Closable>(...os: T[]): number { for (const o of os) this.add(o); return this.items.size; }
  close(): void { for (const item of this.items) item.close(); this.items.clear(); }
}

class Emitter<T> {
  listeners: ((e: T) => void)[] = [];
  fire(e: T): void { for (const listener of this.listeners) listener(e); }
  close(): void { console.log("emitter", this.listeners.length); }
}

class Timer {
  readonly ms: number;
  constructor(ms: number) { this.ms = ms; }
  close(): void { console.log("timer", this.ms); }
}

class Watch {
  close(): void { console.log("watch"); }
}

class Keyed<K, V extends Closable = Closable> implements Closable {
  private held = new Map<K, V>();
  constructor() { track(this, null); }
  set(k: K, v: V): this { this.held.set(k, v); track(v, this); return this; }
  close(): void { for (const v of this.held.values()) v.close(); }
}

interface Source<T> { read(): T }
class Boxed<T> implements Source<T> {
  private readonly value: T;
  constructor(value: T) { this.value = value; }
  read(): T { return this.value; }
}
function boxed(text: string): Source<string> { return text.length > 1 ? new Boxed(text) : { read: () => "short" }; }

const store = new Store();
store.add(new Emitter<string>()).listeners.push((e) => console.log("heard", e));
const numbers = store.add(new Emitter<number>());
numbers.listeners.push((n) => console.log(n + 1), (n) => console.log(n + 2));
numbers.fire(1);
console.log(store.add(new Timer(5)).ms);
store.add(new Keyed<string, Timer>().set("a", new Timer(7)));
store.add({ close: () => console.log("literal") });
const spare = new Timer(8);
console.log(store.addAll(spare, new Timer(9)), parents.has(spare), parents.has(new Timer(8)));
const any: Closable = new Watch();
console.log(store.add(any) === any);
try {
  store.add(store);
} catch (e) {
  console.log((e as Error).message);
}
try {
  const self: Closable = store;
  store.add(self);
} catch (e) {
  console.log((e as Error).message);
}
store.close();
console.log(parents.size, boxed("long").read(), boxed("s").read());
console.log((numbers as unknown as Store) === store, (numbers as unknown as Store) !== store);
