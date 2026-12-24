// Math.hypot of listed numbers (one to six), next to the same numbers spread from an array: the same double each time,
// for ordinary values, a wide range of magnitudes, subnormals, zeros, infinities and NaN; arguments run once, in order.
const pick = [0, -0, 1, -3, 0.1, 123456.789, 1e200, -1e200, 1e-200, 5e-324, 2.2250738585072014e-308, 1.7976931348623157e308, Infinity, -Infinity, NaN, Math.PI];
const bits = new DataView(new ArrayBuffer(8));
const hex = (x: number): string => { bits.setFloat64(0, x); return x !== x ? "NaN" : bits.getUint32(0).toString(16) + ":" + bits.getUint32(4).toString(16); };
let seed = 7, sum = 0, differ = 0;
const next = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % 3 === 0 ? pick[seed % pick.length]! : (seed / 2147483648 - 0.5) * 10 ** ((seed >> 5) % 9 - 4); };
for (let i = 0; i < 20000; i++) {
  const a = next(), b = next(), c = next(), d = next(), all = [a, b, c, d];
  const listed = [Math.hypot(a), Math.hypot(a, b), Math.hypot(a, b, c), Math.hypot(a, b, c, d)];
  for (let n = 1; n <= 4; n++) if (hex(listed[n - 1]!) !== hex(Math.hypot(...all.slice(0, n)))) differ++;
  for (const x of listed) if (x < 1e100) sum += x;
}
console.log("differ", differ, hex(sum));
for (const a of pick) console.log(pick.map((b) => hex(Math.hypot(a, b))).join(" "));
console.log(hex(Math.hypot()), hex(Math.hypot(3, 4, 12)), hex(Math.hypot(1, 2, 3, 4, 5, 6)), hex(Math.hypot(NaN, Infinity, 1)));
const order: string[] = [], say = (name: string, x: number): number => { order.push(name); return x; };
console.log(Math.hypot(say("a", 3), say("b", 4)), order.join());
const sparse: number[] = [3];
console.log(Math.hypot(sparse[1]!, 4), Math.hypot(sparse[0]!, 4));
