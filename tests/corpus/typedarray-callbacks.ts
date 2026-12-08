// The callback and needle methods typed arrays declare: forEach, map (each result converted as storing it converts
// it), find, findLast, findIndex, findLastIndex, indexOf, lastIndexOf (strict equality: NaN is never found) and
// includes (SameValueZero: NaN is found), with the callback's index and array parameters and a write to a later
// element seen when it is read.
const bytes = new Uint8Array([5, 6, 7, 6]);
const seen: string[] = [];
bytes.forEach((v, i, all) => {
  if (i === 0) all[3] = 9;
  seen.push(`${i}=${v}`);
});
console.log(seen.join(","));
console.log(bytes.map((v) => v * 100).join(","), new Uint8ClampedArray([1, 200]).map((v) => v * 2).join(","));
console.log(new Float32Array([0.5, 1.25]).map((v, i) => v + i / 3).join(","), new Int8Array([1, -2]).map((v) => v * 100).join(","));
console.log(bytes.find((v) => v > 5), bytes.findLast((v) => v < 7), bytes.find((v) => v > 50));
console.log(bytes.findIndex((v) => v > 5), bytes.findLastIndex((v, i) => i < 2), bytes.findIndex((v) => v > 50));
console.log(bytes.indexOf(6), bytes.lastIndexOf(6), bytes.indexOf(256), bytes.includes(9), bytes.includes(1));
const floats = new Float64Array([1, NaN, -0, 2]);
console.log(floats.indexOf(NaN), floats.includes(NaN), floats.indexOf(0), floats.includes(0), floats.lastIndexOf(2));
