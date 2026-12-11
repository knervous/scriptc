// A generic class whose field takes `T | Promise<T>`, which has no layout: mapping it for one instance must not decide that
// the type being mapped around it has none either.
class Deferred<T> {
  complete!: (value: T | Promise<T>) => void;
  readonly promise: Promise<T>;
  constructor() { this.promise = new Promise<T>((resolve) => { this.complete = resolve; }); }
}
class Queue<T> {
  private readonly waiting: Deferred<IteratorResult<T>>[] = [];
  next(): Promise<IteratorResult<T>> {
    const one = new Deferred<IteratorResult<T>>();
    this.waiting.push(one);
    return one.promise;
  }
  put(value: T): void { this.waiting.shift()!.complete({ done: false, value }); }
}
const a = new Deferred<{ a: number }>();
a.complete({ a: 1 });
a.promise.then((v) => console.log(v.a));
const b = new Deferred<IteratorResult<string, any>>();
b.complete({ done: true, value: "q" });
b.promise.then((v) => console.log(v.done, v.value));
const queue = new Queue<number>();
const first = queue.next();
queue.put(7);
first.then((v) => console.log(v.done, v.value));
