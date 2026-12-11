// for-in over an index-signature record checks each key is still present with the record's own lookup
// (frontend/lowering/lower-stmts.ts): a key deleted before its turn is skipped, a key added during the walk is not
// visited, and `in` / hasOwnProperty answer the same lookup.
class Item { declare n: number; constructor(n: number) { this.n = n; } }
const items: Record<string, Item | undefined> = {};
for (let i = 0; i < 12; i++) items["k" + i] = new Item(i);
items["3"] = new Item(30); items["1"] = new Item(10);
const seen: string[] = [];
for (const k in items) {
  seen.push(k + ":" + items[k]!.n);
  if (k === "k2") { delete items["k5"]; delete items["k9"]; items["late"] = new Item(99); }
}
const counts: Record<string, number> = {};
for (const w of "a b a c b a".split(" ")) counts[w] = (counts[w] ?? 0) + 1;
let total = 0;
for (const k in counts) total += counts[k]!;
console.log(seen.join(" "));
console.log(Object.keys(items).length, "late" in items, "k5" in items, Object.prototype.hasOwnProperty.call(items, "k9"), Object.prototype.hasOwnProperty.call(items, "k3"), total, JSON.stringify(counts));
