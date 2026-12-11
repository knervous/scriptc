// Object.prototype.hasOwnProperty.call / propertyIsEnumerable.call on a record whose key is a union of strings and
// numbers, or a string a parameter's unchecked argument widened to string | undefined (`find(cells[0])`): the record's
// own lookup answers the key's string form, as JavaScript's ToPropertyKey gives it (frontend/lowering/lower-calls.ts).
class Item { declare n: number; constructor(n: number) { this.n = n; } }
class Store {
  declare items: Record<string, Item | undefined>;
  constructor() { this.items = {}; }
  find(sku: string) { return Object.prototype.hasOwnProperty.call(this.items, sku) ? this.items[sku]! : null; }
}
const s = new Store();
s.items["a"] = new Item(1); s.items["2"] = new Item(2); s.items["true"] = new Item(3);
const cells = "a;b".split(";");
const found = (x: Item | null) => (x === null ? "none" : String(x.n));
console.log(found(s.find(cells[0])), found(s.find(cells[1])), found(s.find(cells[7])));
s.items["undefined"] = new Item(4);
console.log(found(s.find(cells[7])));
const keys: (string | number)[] = ["a", 2, "true", "zz", 2.5, -0, "null"];
const counts: Record<string, number> = { null: 1, "2.5": 2, "0": 3 };
for (const k of keys) {
  console.log(String(k), Object.prototype.hasOwnProperty.call(s.items, k), Object.prototype.propertyIsEnumerable.call(counts, k));
}
