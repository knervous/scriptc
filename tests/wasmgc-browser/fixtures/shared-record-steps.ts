// The JSON text of a record and its writes of undeclared keys, one step at a time in functions every record type shares
// (SCRIPTC_WASMGC_NO_SHARED_RECORD_STEPS=1 spells each step out in place): members left out at the start, in the middle and at the
// end, names that need quoting, indentation, and an index signature's map, made by the first key it takes.
interface Loose { a?: number; "b\"q"?: string; c: boolean | undefined; d?: { e?: number }; f: (() => void) | undefined; g: number[] }
interface Counts { total: number; [word: string]: number }
interface Bag { [key: string]: string }
const values: Loose[] = [
  { c: undefined, f: undefined, g: [] }, { a: 1, c: undefined, f: undefined, g: [] }, { a: undefined, c: false, d: undefined, f: undefined, g: [] },
  { a: 0, "b\"q": "\n\u0001\"", c: undefined, d: {}, f: () => {}, g: [1, 2] }, { c: undefined, d: { e: 5 }, f: () => {}, g: [3] },
];
for (const v of values) {
  console.log(JSON.stringify(v));
  console.log(JSON.stringify(v, null, 2));
}
console.log(JSON.stringify([{}, { x: undefined }, { x: null }, { x: NaN, y: -0 }]), JSON.stringify({ when: new Date(0), t: { toJSON: () => "own" } }, null, "--"));

const counts: Counts = { total: 0 };
for (const word of "the cat and the dog and the bird".split(" ")) { counts[word] = (counts[word] ?? 0) + 1; counts.total++; }
console.log(counts.total, counts.the, counts["and"], counts["none"], JSON.stringify(counts), JSON.stringify(counts, null, 1));
const bag: Bag = { first: "1", "se cond": "2" };
bag.third = "3"; bag.first = "one"; bag[""] = "empty"; delete bag["se cond"];
console.log(Object.keys(bag).join("|"), JSON.stringify(bag), "third" in bag, "se cond" in bag, JSON.stringify({} as Bag));
const bags: Bag[] = ["x", "y"].map((k) => { const b: Bag = {}; b[k] = k; return b; });
console.log(JSON.stringify(bags), bags[0]!["y"], bags[1]!["y"]);
export {};
