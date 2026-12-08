// What a generic class makes and hands out is the same list, record or map on both sides.
class Emitter<T> {
  private readonly listeners: ((e: T) => void)[] = [];
  on(f: (e: T) => void): () => void {
    this.listeners.push(f);
    return () => { const i = this.listeners.indexOf(f); if (i >= 0) this.listeners.splice(i, 1); };
  }
  all(): ((e: T) => void)[] { return this.listeners; }
  fire(e: T): void { for (const f of this.listeners.slice()) f(e); }
}
const log: string[] = [];
const numbers = new Emitter<number>();
const off = numbers.on((n) => { log.push(`a${n + 1}`); });
const second = (n: number): void => { log.push(`b${n * 2}`); };
numbers.on(second);
numbers.fire(1);
off();
numbers.all().push((n) => { log.push(`c${n}`); });
numbers.fire(2);
console.log(log.join(), numbers.all().length, numbers.all() === numbers.all(), numbers.all().indexOf(second));

class LinkedNode<T> {
  next: LinkedNode<T> | undefined;
  prev: LinkedNode<T> | undefined;
  readonly element: T;
  constructor(element: T) { this.element = element; }
}
class LinkedList<T> {
  private first: LinkedNode<T> | undefined;
  private last: LinkedNode<T> | undefined;
  size = 0;
  push(element: T): () => void {
    const node = new LinkedNode<T>(element);
    if (!this.last) { this.first = node; } else { this.last.next = node; node.prev = this.last; }
    this.last = node;
    this.size++;
    return () => {
      if (node.prev) { node.prev.next = node.next; } else { this.first = node.next; }
      if (node.next) { node.next.prev = node.prev; } else { this.last = node.prev; }
      this.size--;
    };
  }
  toArray(): T[] { const out: T[] = []; for (let n = this.first; n; n = n.next) out.push(n.element); return out; }
  each(f: (element: T) => void): void { for (let n = this.first; n; n = n.next) f(n.element); }
}
interface Point { x: number; y: number }
const points = new LinkedList<Point>();
const p: Point = { x: 1, y: 2 };
const remove = points.push(p);
points.push({ x: 3, y: 4 });
const listed = points.toArray();
listed[0].x = 10;
listed.push({ x: 5, y: 6 });
let sum = 0;
points.each((q) => { sum += q.x + q.y; });
remove();
console.log(p.x, listed[0] === p, listed.length, points.size, sum, points.toArray().length);

class Cache<K, V> {
  private readonly lists = new Map<K, V[]>();
  list(key: K): V[] {
    let out = this.lists.get(key);
    if (!out) { out = []; this.lists.set(key, out); }
    return out;
  }
  with(key: K, f: (list: V[]) => void): V[] { const l = this.list(key); f(l); return l; }
  total(): number { let n = 0; for (const l of this.lists.values()) n += l.length; return n; }
}
const scores = new Cache<string, number>();
const mine: number[] = scores.list("a");
mine.push(3, 1, 2);
mine.sort((a, b) => a - b);
mine[0] += 0.5;
const again = scores.list("a");
console.log(scores.total(), again === mine, again.join(), again.map((n) => n * 2).join());
const changed = scores.with("a", (list) => { list.length = 1; list.unshift(9); });
console.log(mine.join(), changed === mine, scores.total());
const records = new Cache<number, Point>();
records.list(1).push(p);
records.with(1, (list) => { list[0].y = 20; list.push({ x: 7, y: 8 }); });
console.log(p.y, records.list(1).length, records.list(1)[0] === p, records.list(1).reduce((n, q) => n + q.x, 0));

class Stack<T> {
  readonly items: T[];
  constructor(items: T[]) { this.items = items; }
  pop(): T | undefined { return this.items.pop(); }
}
const given = [1, 2, 3];
const stack = new Stack<number>(given);
const top = stack.pop();
given.push(4);
console.log(top, given.length, stack.items === given, stack.pop(), given.join());
function total(list: readonly number[]): number { let n = 0; for (let i = 0; i < list.length; i++) n += list[i]; return n; }
console.log(total(stack.items), total(scores.list("a")));
