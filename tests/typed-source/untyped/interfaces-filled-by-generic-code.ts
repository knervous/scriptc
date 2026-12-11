// Generic code puts an instance of a class into a generic interface: no expression names the instantiation.
interface Filter<T> { label?: string; filter(element: T, depth: number): boolean | { visible: boolean; data: T } }
interface Options<T> { filter?: Filter<T>; wide?: boolean }
class FindFilter<T> implements Filter<T> {
  matches = 0; pattern = ""; text: (t: T) => string;
  constructor(text: (t: T) => string) { this.text = text; }
  filter(element: T, depth: number): boolean | { visible: boolean; data: T } {
    const hit = this.text(element).includes(this.pattern);
    if (hit) this.matches++;
    return depth === 0 ? hit : { visible: hit, data: element };
  }
}
class Tree<T> {
  filter: Filter<T> | undefined; find: FindFilter<T> | undefined; items: T[];
  constructor(items: T[], text: (t: T) => string, options: Options<T> = {}) {
    let filter: Filter<T> | undefined = options.filter;
    if (options.wide) { this.find = new FindFilter<T>(text); filter = this.find; }
    this.filter = filter; this.items = items;
  }
  shown(): string {
    const out: string[] = [];
    this.items.forEach((item, i) => {
      const answer = this.filter ? this.filter.filter(item, i % 2) : true;
      out.push(typeof answer === "boolean" ? String(answer) : `${answer.visible} ${JSON.stringify(answer.data)}`);
    });
    return out.join();
  }
}
const words = new Tree<string>(["one", "two", "three"], (t) => t, { wide: true });
words.find!.pattern = "o";
console.log(words.shown(), words.find!.matches, words.filter === words.find);
const numbers = new Tree<number>([1, 22, 3], (n) => String(n), { filter: { label: "big", filter: (n: number) => n > 2 } });
console.log(numbers.shown(), numbers.filter!.label, numbers.find);
console.log(new Tree<{ n: number }>([{ n: 1 }], (o) => String(o.n)).shown());
