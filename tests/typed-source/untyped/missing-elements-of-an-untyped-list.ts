// `const found = this.items[i]?.range` in a generic class whose list is untyped: the variable holds undefined past the end.
export {};
class Range { start: number; end: number; constructor(start: number, end: number) { this.start = start; this.end = end; } }
interface Item<T> { readonly range: Range; readonly value: T }
class Items<T> {
  private readonly items: Item<T>[];
  constructor(items: Item<T>[]) { this.items = items; }
  before(at: number): string {
    const found = this.items[at - 1]?.range;
    if (found && found.end > 2) return `${found.start} to ${found.end}`;
    const next = this.items[at + 1]?.range;
    return next ? "next" : `none ${found === undefined}`;
  }
}
const one = [new Range(0, 5), new Range(5, 6)];
const lists = [
  new Items<{ a: number }>(one.map((range) => ({ range, value: { a: 1 } }))), new Items<string>([]), new Items<number>([{ range: one[0]!, value: 1 }]),
  new Items<boolean>([]), new Items<string[]>([]), new Items<{ b: string }>([{ range: new Range(1, 2), value: { b: "b" } }]),
];
for (const list of lists) console.log([0, 1, 2].map((at) => list.before(at)).join(" | "));
