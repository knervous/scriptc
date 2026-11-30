// @options: {"inModuleIntStrings": false}
// The same conversions with inModuleIntStrings off (every number's text from the host): the boundaries of the small table,
// the int cache and 2^53, -0, negatives, radix 2-36, and the forms that reach it (String(n), n + "",
// template literals, toString). Non-integers, huge values, NaN and the infinities keep the host path.
const values: number[] = [0, -0, 1, 7, 9, 10, 11, 99, 100, 101, 999, 1000, 1023, 1024, 1025, 4095, 4096, 9999, 10000, 65535,
  123456, 1000000, 2 ** 31 - 1, 2 ** 31, 2 ** 31 + 1, 2 ** 32, 1e15, 1e16 - 2, 2 ** 53 - 1, 2 ** 53, 2 ** 53 + 2, 1e21, 1e22, 123e20,
  -1, -9, -10, -99, -100, -1023, -1024, -(2 ** 31), -(2 ** 53 - 1), -(2 ** 53), 0.5, -0.5, 1.5, 3.14159, 1e-7, 5e-324,
  Number.MAX_VALUE, -Number.MAX_VALUE, NaN, Infinity, -Infinity, 1 / 3, 100.25, 4294967295.5];
const radixes = [2, 3, 7, 8, 10, 16, 20, 32, 36];
let line = "";
for (const v of values) {
  const a = String(v), b = v + "", c = `${v}`, d = v.toString(), e = "<" + v + ">";
  line = `${a}|${b}|${c}|${d}|${e}`;
  console.log(line);
}
for (const v of values) {
  const parts: string[] = [];
  for (const r of radixes) parts.push(v.toString(r));
  console.log(parts.join(" "));
}
// Repeated conversions of the same values hit the caches; fresh ones miss.
let total = 0;
for (let i = 0; i < 3000; i += 7) total += String(i).length + String(i * 1009).length + String(-i).length;
console.log(total);
let joined = "";
for (let i = 990; i < 1040; i++) joined += i;
console.log(joined);
const ids: number[] = [];
for (let i = 1; i <= 5; i++) ids.push(i * 100003);
console.log(ids.map(n => `row-${n}`).join(","));
// Radix from a computed value; a non-integer radix truncates; out-of-range radixes throw the host's RangeError.
const r2 = 16.9;
console.log((255).toString(r2), (-255).toString(2.5), (2 ** 53 - 1).toString(36), (-(2 ** 52)).toString(16));
for (const bad of [1, 37, 0]) {
  try { console.log((10).toString(bad)); } catch (err) { console.log((err as Error).name, (err as Error).message); }
}
