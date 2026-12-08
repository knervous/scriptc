// reduce and reduceRight on typed arrays: with and without an initial value, an accumulator of another type, the
// callback's index and array parameters, a write to a later element seen when it is read, and the empty-array error.
const bytes = new Uint8Array([1, 200, 3, 90]);
const count = bytes.reduce((total: number, v: number) => total + (v >= 89 ? 1 : 0), 0);
const sum = bytes.reduce((a, b) => a + b);
console.log(count, sum);

const floats = new Float32Array([1.5, 2, 3]);
const order = floats.reduceRight((s: string, v: number, i: number) => s + `${i}:${v};`, "");
const last = floats.reduceRight((a, b) => a * 10 + b);
console.log(order, last);

const words = new Int16Array([-3, 4, -5]);
const seen = words.reduce((list: string[], v: number, i: number, all: Int16Array) => {
  if (i === 0) all[2] = 7;
  list.push(`${v}/${all.length}`);
  return list;
}, []);
console.log(seen.join(" "));

function empties(empty: Uint16Array): void {
  try {
    empty.reduce((a, b) => a + b);
    console.log("no throw");
  } catch (e) {
    console.log((e as Error).name, (e as Error).message);
  }
  console.log(empty.reduceRight((a, b) => a + b, 42));
}
empties(new Uint16Array(0));
empties(new Uint16Array([5]));
