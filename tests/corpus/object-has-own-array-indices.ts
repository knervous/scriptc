// Object.hasOwn over an array with a number key answers whether that index
// is a present slot: holes, past-the-end, negative, fractional and NaN keys
// are not own. The receiver evaluates before the key, once each.

const sparse: string[] = ["x"];
sparse[3] = "y";
const keys = [0, 1, 3, 4, -1, 1.5, NaN, 2 ** 32];
console.log(keys.map((k) => Object.hasOwn(sparse, k)).join(","));

class Cache {
  entries: number[] = [];
  get(i: number): number {
    if (Object.hasOwn(this.entries, i)) return this.entries[i]!;
    this.entries[i] = i * 2;
    return -1;
  }
}
const cache = new Cache();
console.log(cache.get(2), cache.get(2), cache.entries.length, Object.hasOwn(cache.entries, 0));

let calls = 0;
const receiver = (): string[] => {
  calls++;
  return sparse;
};
console.log(Object.hasOwn(receiver(), calls), calls);
const cleared = [1, 2, 3];
cleared.length = 1;
console.log(Object.hasOwn(cleared, 0), Object.hasOwn(cleared, 2));
