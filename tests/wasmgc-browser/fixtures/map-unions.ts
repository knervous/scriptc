// A Map or Set beside other data in a union: read from an array and a field, a union as a key type, and a Map in a JSON text.
class Tag { id: number; constructor(id: number) { this.id = id; } }
type Entry = Map<string, number> | number;
type Wide = Map<string, number> | string | null;
type Mixed = Map<string, number> | number | Tag;

const entries: Entry[] = [3, new Map([["a", 1], ["b", 2]]), -0.5];
for (let i = 0; i <= entries.length; i++) {
  const e = entries[i];
  console.log(i, typeof e, e === undefined ? "none" : typeof e === "number" ? e * 2 : [...e.keys()].join("+") + e.size);
}

const wide: Wide[] = [new Map([["k", 5]]), "", "text", null];
const widest = (at: number): Wide | undefined => wide[at];
for (let i = 0; i < 5; i++) {
  const w = widest(i);
  console.log(i, w === null, w === undefined, w ? "yes" : "no", typeof w === "object" && w !== null ? w.size : w);
}

// Keys whose union holds a number.
const byKey = new Map<number | undefined, string>();
byKey.set(3, "three"); byKey.set(undefined, "none"); byKey.set(NaN, "nan"); byKey.set(-0, "zero");
console.log(byKey.get(3), byKey.get(undefined), byKey.get(NaN), byKey.get(0), byKey.get(4), byKey.size);
const seen = new Set<number | string | null>([1, "1", null]); seen.add(1); seen.add(null);
console.log(seen.size, seen.has(1), seen.has("1"), seen.has(null), seen.has("null"), seen.delete(1), seen.size);

// A Map has no properties of its own, so its JSON text is `{}`.
function text(x: Mixed): string { return JSON.stringify({ x, list: [x] }); }
console.log(text(new Map([["a", 1]])), text(4), text(new Tag(7)));
console.log(JSON.stringify({ m: new Map([["a", 1]]), s: new Set([1]) }), JSON.stringify(entries), JSON.stringify({ w: widest(1) }, null, 1));
