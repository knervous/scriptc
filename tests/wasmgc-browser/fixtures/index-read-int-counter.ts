// `xs[i]!` in a counted loop over a number array, the index an int32 counter: the element read straight from the backing
// store once the index is tested below the length. Counters that go negative, run past the length, step down, or are
// unsigned past 2^31 read undefined there (NaN in a sum), as a hole does.
const xs: number[] = [];
for (let i = 0; i < 12; i++) xs.push(i * 1.5 - 4);
function sumRange(a: number[], from: number, to: number): number { let s = 0; for (let i = from; i < to; i++) s += a[i]!; return s; }
function sumDown(a: number[]): number { let s = 0; for (let i = a.length; i >= -2; i--) { const v = a[i]!; s += v === undefined ? 1000 : v; } return s; }
function sumKnown(a: number[], from: number, to: number): number { let s = 0; for (let i = from; i < to; i++) { const v = a[i]!; s += v === undefined ? 100 : v; } return s; }
function countMiss(a: number[], k: number): number { let n = 0; for (let i = 0; i < k; i++) if (a[(i * 7) | 0]! === undefined) n++; return n; }
function sumUnsigned(a: number[], n: number): number { let s = 0; for (let i = 0; i < n; i++) { const j = (i - 2) >>> 0; const v = a[j]!; s += v === undefined ? 0.25 : v; } return s; }
console.log("in range", sumRange(xs, 0, xs.length), sumRange(xs, 3, 7));
console.log("negative start", sumRange(xs, -3, 4), sumKnown(xs, -3, 4), "past end", sumRange(xs, 8, 15), sumKnown(xs, 8, 15), "empty", sumRange(xs, 5, 5));
console.log("down", sumDown(xs));
console.log("misses", countMiss(xs, 5), countMiss([], 3));
console.log("unsigned", sumUnsigned(xs, 6));
const holes: number[] = [1, 2];
holes[3] = 4; holes[4] = 5; holes[5] = 6; // index 2 is a hole
holes.length = 9;
console.log("holes", sumRange(holes, 0, 2), sumKnown(holes, 0, 6), sumKnown(holes, 0, 9), countMiss(holes, 2));
