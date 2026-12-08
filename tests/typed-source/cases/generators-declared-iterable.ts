// Generators declared to return Iterable, Iterator or IterableIterator, generic ones and methods.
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
class Tree<T> {
  private readonly items: T[];
  constructor(items: T[]) { this.items = items; }
  *[Symbol.iterator](): Iterator<T> { for (const item of this.items) yield item; }
  *pairs(): IterableIterator<[number, T]> { let i = 0; for (const item of this) yield [i++, item]; }
}
let sum = 0;
for (const n of plain(5)) sum += n;
console.log(sum, [...plain(3)].join(), Array.from(plain(4), (x) => x * 2).join());
for (const g of groups([1, 2, 4, 5, 7], (a, b) => b === a + 1)) console.log(g.length, g.join());
console.log([...groups(["a", "ab", "b"], (a, b) => a[0] === b[0])].map((g) => g.join("+")).join());
const tree = new Tree(["x", "y"]);
for (const item of tree) console.log(item);
for (const [i, item] of tree.pairs()) console.log(i, item);
console.log([...tree].length, new Set(tree).has("y"), [...groups(tree, () => true)][0]!.join());
const loose: Iterable<number> = plain(2);
for (const n of loose) console.log(n);
