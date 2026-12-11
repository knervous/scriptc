// `type Strict = Required<Item>` of a class, and a list of it: the same instances.
export {};
class Item { word?: string; idx?: number; score: number = 0; name: string; constructor(name: string) { this.name = name; } get label(): string { return this.name + this.idx; } }
type Strict = Required<Item>;
class Model {
  private _items?: Strict[];
  private readonly all: Item[]; constructor(all: Item[]) { this.all = all; }
  get items(): Strict[] { if (!this._items) { this._create(); } return this._items!; }
  private _create(): void {
    const target: Strict[] = []; const source = this.all;
    for (let i = 0; i < source.length; i++) { const item = source[i]; item.idx = i; item.word = 'w'; item.score = 5 - i; target.push(item as Strict); }
    this._items = target.sort(Model.compare); this.all.map(i => i.name);
  }
  private static compare(a: Strict, b: Strict): number { return a.score - b.score; }
}
const list = [new Item('a'), new Item('b'), new Item('c')], m = new Model(list);
console.log(m.items.map(i => i.label + i.word + i.idx).join(), m.items[0] === list[2], m.items.length);
