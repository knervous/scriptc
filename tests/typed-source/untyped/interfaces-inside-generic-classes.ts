// `Renderer<T>` inside a `List<number>` is the `Renderer<number>` its caller passes: the same classes, the same objects.
interface Renderer<T> { calls: number; render(item: T, into: string[]): void }
interface Delegate<T> { height(item: T): number }
interface Options<T> { renderers: Renderer<T>[]; delegate: Delegate<T>; title?: string }
class NumberRenderer implements Renderer<number> { calls = 0; render(n: number, into: string[]): void { this.calls++; into.push(`n${n}`); } }
class TextRenderer implements Renderer<string> { calls = 0; render(s: string, into: string[]): void { this.calls++; into.push(`"${s}"`); } }
class Rows<T> {
  total = 0; options: Options<T>;
  constructor(options: Options<T>) { this.options = options; }
  draw(items: T[]): string { const out: string[] = []; for (const item of items) { for (const r of this.options.renderers) r.render(item, out); this.total += this.options.delegate.height(item); } return out.join(); }
}
class List<T> implements Delegate<T> {
  rows: Rows<T>; first: Renderer<T>; measure: (item: T) => number;
  constructor(renderers: Renderer<T>[], measure: (item: T) => number) { this.measure = measure; this.rows = new Rows<T>({ renderers, delegate: this }); this.first = renderers[0]; }
  height(item: T): number { return this.measure(item); }
  draw(items: T[]): string { return `${this.rows.draw(items)} ${this.rows.total} ${this.first.calls}`; }
}
const numbers = new NumberRenderer(), list = new List<number>([numbers], (n) => n * 2);
console.log(list.draw([1, 2, 3]), numbers.calls, list.first === numbers);
numbers.calls = 10;
console.log(list.draw([4]), list.rows.options.renderers[0] === numbers);
const texts = new List<string>([new TextRenderer(), { calls: 0, render(s: string, into: string[]): void { into.push(s.toUpperCase()); } }], (s) => s.length);
console.log(texts.draw(["a", "bc"]), texts.first instanceof TextRenderer);
const pairs: Renderer<{ a: number }>[] = [{ calls: 1, render: (p, into) => { into.push(String(p.a)); } }];
console.log(new List<{ a: number }>(pairs, (p) => p.a).draw([{ a: 5 }]), new List(pairs, () => 1).first === pairs[0]);
