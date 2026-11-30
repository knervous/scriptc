// What the bag answers about configurable, non-writable defined properties before and after a redefinition and a
// delete: descriptors, key lists, JSON, spread, for-in and the probes.
export class Card {
  constructor() {
    this.first = 1;
    Object.defineProperties(this, {
      suit: { configurable: true, enumerable: true, value: "hearts" },
      rank: { configurable: true, value: 7 },
    });
    this.last = 2;
  }
}
const snapshot = (o) => {
  const keys = []; for (const k in o) keys.push(k);
  return [JSON.stringify(Object.getOwnPropertyDescriptors(o)), Object.keys(o).join(","), Object.getOwnPropertyNames(o).join(","), JSON.stringify(o),
    Object.keys({ ...o }).join(","), keys.join(","), Object.hasOwn(o, "suit"), Object.prototype.propertyIsEnumerable.call(o, "suit"), "rank" in o, o.suit, o.rank].join(" | ");
};
export function run() {
  const a = new Card(), b = new Card(), out = [];
  for (let i = 0; i < 1000; i++) { a.suit; b.rank; }
  out.push(`start ${snapshot(a)}`);
  Object.defineProperty(a, "suit", { value: "spades", enumerable: false });
  Object.defineProperty(a, "rank", { value: 9, enumerable: true });
  out.push(`redefined ${snapshot(a)}`);
  delete a.suit;
  out.push(`deleted ${snapshot(a)}`);
  out.push(`other ${snapshot(b)}`);
  return out.join("\n");
}
