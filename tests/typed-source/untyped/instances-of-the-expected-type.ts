// `const all: Box<Shape> = new Box(circle)` infers a Box<Circle>; what it makes is the Box<Shape> everything else sees.
interface INode { readonly n: number }
class Leaf implements INode { readonly n: number; constructor(n: number) { this.n = n; } }
class Wrapper implements INode { readonly inner: INode; constructor(inner: INode) { this.inner = inner; } get n(): number { return this.inner.n + 1; } }
class Mapper<K extends object, V> {
  private readonly known = new WeakMap<K, V>(); private readonly make: (key: K) => V;
  constructor(make: (key: K) => V) { this.make = make; }
  map(key: K): V {
    let value = this.known.get(key);
    if (!value) { value = this.make(key); this.known.set(key, value); }
    return value;
  }
}
class Delayer<T> { last: T | undefined; trigger(task: () => T): T { return this.last = task(); } }
class Tree<T extends INode> {
  readonly mapper: Mapper<T, INode> = new Mapper((node) => new Wrapper(node));
  protected delayer: Delayer<string | null> | null = null;
  start(): string | null { this.delayer = new Delayer<string>(); return this.delayer.trigger(() => null); }
}
const tree = new Tree<Leaf>(), one = new Leaf(4);
console.log(tree.mapper.map(one).n, tree.mapper.map(one) === tree.mapper.map(one), tree.start());
const own = new Delayer<number>(), any: Delayer<any> = new Delayer<string>();
console.log(own.trigger(() => 3) + own.last!, any.trigger(() => "text"), any.last);
export {};
