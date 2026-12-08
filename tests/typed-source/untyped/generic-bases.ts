// A generic class that hands its type parameters to a generic base: layouts, overrides, super, statics and instanceof.
class Emitter<T> {
  static made = 0;
  protected readonly listeners: ((e: T) => void)[] = [];
  last: T | undefined;
  readonly name: string;
  constructor(name: string) { this.name = name; Emitter.made++; }
  on(f: (e: T) => void): void { this.listeners.push(f); }
  fire(e: T): void { this.last = e; for (const f of this.listeners) f(e); }
  describe(): string { return `${this.name}:${this.listeners.length}`; }
}
class Pausable<T> extends Emitter<T> {
  static readonly kind: string = "pausable";
  private paused = 0;
  private readonly queue: T[] = [];
  readonly merge: ((a: T[]) => T) | undefined;
  constructor(name: string, merge?: (a: T[]) => T) { super(name); this.merge = merge; }
  pause(): void { this.paused++; }
  resume(): void {
    if (--this.paused > 0) return;
    const queue = this.queue.splice(0);
    if (this.merge && queue.length > 0) super.fire(this.merge(queue)); else for (const e of queue) super.fire(e);
  }
  override fire(e: T): void { if (this.paused > 0) this.queue.push(e); else super.fire(e); }
  override describe(): string { return `paused ${super.describe()}`; }
}
class Counting<K, V> extends Pausable<Map<K, V>> {
  count = 0;
  add(key: K, value: V): void { this.count++; this.fire(new Map([[key, value]])); }
}
class Names extends Pausable<string> { upper(): string { return (this.last ?? "").toUpperCase(); } }

const log: string[] = [];
const numbers = new Pausable<number>("numbers", (a) => a.reduce((x, y) => x + y, 0));
numbers.on((n) => { log.push(`n${n + 1}`); });
numbers.fire(1); numbers.pause(); numbers.fire(2); numbers.fire(3); numbers.resume();
const names = new Names("names");
names.on((s) => { log.push(s.length + s); });
names.pause(); names.fire("ab"); names.fire("cde"); names.resume();
const counting = new Counting<string, number>("counting");
counting.on((m) => { for (const [k, v] of m) log.push(k + v); });
counting.add("k", 5);
console.log(log.join(), numbers.describe(), names.describe(), names.upper(), counting.count, counting.describe());

const bases: Emitter<string>[] = [names, new Emitter<string>("plain")];
for (const b of bases) { b.fire("x"); console.log(b.describe(), b instanceof Pausable, b instanceof Names, b instanceof Emitter); }
const values: unknown[] = [numbers, names, counting, new Emitter<number>("n"), {}, null, 1];
console.log(values.map((v) => [v instanceof Emitter, v instanceof Pausable, v instanceof Counting, v instanceof Names].map(Number).join("")).join());
const loose: any = values[0];
console.log(loose.describe(), loose.last, loose instanceof Pausable, loose.constructor.name, Pausable.kind, Emitter.made);
const open: Pausable<any>[] = [numbers, names];
for (const p of open) { p.pause(); p.fire(p === numbers ? 7 : "seven"); p.resume(); }
console.log(numbers.last, names.last, log.join(), open[0] === numbers);
const found = values.find((v): v is Pausable<number> => v instanceof Pausable);
if (found) { found.fire(40); console.log(found.last, numbers.last, found === numbers); }
