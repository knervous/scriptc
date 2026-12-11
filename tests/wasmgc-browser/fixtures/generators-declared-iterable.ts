// @native-only: an engine-dyn slot cannot hold a generator
// Generators declared to return Iterable, Iterator or IterableIterator, generic ones too.
function* plain(n: number): Iterable<number> { for (let i = 0; i < n; i++) yield i; }
function* groups<T>(items: Iterable<T>, same: (a: T, b: T) => boolean): Iterable<T[]> {
  let group: T[] | undefined, last: T | undefined;
  for (const item of items) {
    if (last !== undefined && same(last, item)) group!.push(item);
    else { if (group) yield group; group = [item]; }
    last = item;
  }
  if (group) yield group;
}
let sum = 0;
for (const n of plain(5)) sum += n;
console.log(sum, [...plain(3)].join());
for (const g of groups([1, 2, 4, 5, 7], (a, b) => b === a + 1)) console.log(g.length, g.join());
console.log([...groups(["a", "ab", "b"], (a, b) => a[0] === b[0])].map((g) => g.join("+")).join());
const loose: Iterable<number> = plain(2);
for (const n of loose) console.log(n);
// The iterator types of the collections.
class Table<V> {
  private readonly rows = new Map<string, V>();
  set(key: string, value: V): this { this.rows.set(key, value); return this; }
  *keys(): MapIterator<string> { for (const [key] of this.rows) yield key; }
  *values(): MapIterator<V> { for (const value of this.rows.values()) yield value; }
  *unique(): SetIterator<V> { for (const value of new Set(this.values())) yield value; }
}
const table = new Table<number>().set("a", 1).set("b", 1).set("c", 3);
for (const key of table.keys()) console.log(key);
console.log([...table.values()].join(), [...table.unique()].length);
