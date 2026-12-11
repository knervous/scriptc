// A generic class whose key is known only as text (`Events[K]`): one compiled class for every key. Members of one type keep
// that type; members of several are untyped in it.
interface Sizes { small: { n: number }; large: { n: number } }
class Box<T> {
  private readonly held: T[] = [];
  put(value: T): void { this.held.push(value); }
  get last(): T { return this.held[this.held.length - 1]!; }
}
class Sized<K extends keyof Sizes> {
  private readonly box: Box<Sizes[K]> = new Box();
  readonly key: K;
  constructor(key: K) { this.key = key; }
  put(value: Sizes[K]): this { this.box.put(value); return this; }
  get value(): Sizes[K] { return this.box.last; }
  get whole(): Box<Sizes[K]> { return this.box; }
}
const small = new Sized("small").put({ n: 1 }), large = new Sized("large").put({ n: 2 });
small.whole.put({ n: 3 });
console.log(small.key, small.value.n, large.key, large.value.n);

interface Mixed { count: number; name: string; point: { x: number } }
class Setting<K extends keyof Mixed> {
  readonly key: K;
  private current: Mixed[K];
  constructor(key: K, start: Mixed[K]) { this.key = key; this.current = start; }
  get value(): Mixed[K] { return this.current; }
  set(value: Mixed[K]): void { this.current = value; }
}
const count = new Setting("count", 1), name = new Setting("name", "a"), point = new Setting("point", { x: 4 });
count.set(count.value + 1);
name.set(name.value.toUpperCase());
const held = point.value;
held.x++;
console.log(count.value, name.value, point.value.x, held === point.value);
