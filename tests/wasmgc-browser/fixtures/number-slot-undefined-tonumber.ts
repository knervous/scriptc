// A number slot can hold JavaScript's undefined on the WasmGC lanes (a missing key of a number dictionary, a typed
// array read past its end). ToNumber (unary +) makes it NaN, and JSON.stringify serializes it to nothing: undefined at
// the root, a dropped member in an object, null in an array.
function read(target: unknown): void {
  const record = target as Record<string, number>;
  const v = record["v"]!;
  console.log(String(+v), String(-v), String(v), typeof v);
  console.log(String(JSON.stringify(v)), JSON.stringify({ k: v, j: 1 }), JSON.stringify([v, 2]));
}
read({ v: 7 });
read({});
const ta = new Float64Array(2);
ta[0] = 1.5;
console.log(String(+ta[0]), String(+ta[5]), String(JSON.stringify(ta[5])), JSON.stringify({ a: ta[5], b: ta[0] }));
const n = 3;
console.log(+n, JSON.stringify(n), JSON.stringify(n * 2));
