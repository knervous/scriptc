// `const next = queue.take()!` where null or undefined arrives, and goes on to a parameter that takes it or to a test.
export {};
class Data { id: number; constructor(id: number) { this.id = id; } get next(): number { return this.id + 1; } }
class Queue<T> {
  private readonly items: T[];
  private at = 0;
  constructor(items: T[]) { this.items = items; }
  take(): T | undefined { return this.items[this.at++]; }
}
function show(data: Data | null): string { return data ? `data ${data.id}` : `none ${data === null}`; }
function need(data: Data): number { return data.next; }

const queue = new Queue<Data | null>([new Data(1), null, new Data(3), null]), map = new Map<string, Data>([["a", new Data(5)]]);
function pass(): string {
  const changed = queue.take()!;
  return show(changed);
}
function test(key: string): string {
  const found = map.get(key)!;
  if (!found) return `no ${key}`;
  return `${found.id} ${found.next} ${need(found)}`;
}
function use(key: string): string {
  const found = map.get(key)!;
  return found.id + " " + found.next;
}
console.log(pass(), pass(), pass(), pass());
console.log(test("a"), test("b"), use("a"));
try { use("b"); } catch (error) { console.log(error instanceof TypeError); }
try { const last = queue.take()!; console.log(last === undefined, last == null, need(last)); } catch (error) { console.log(error instanceof TypeError); }
