// A program's typed arrays handed to untyped (JavaScript) code: reads and writes there happen in place on the same
// storage, out-of-range and non-index keys read undefined and write nothing, the destination may alias an input, and
// the same array comes back out (identity, instanceof, length, byteOffset).
// @native-only: typed arrays handed to untyped code are native dyn values here; the engine lane stops earlier, at `.map(String)` over the returned array
import { inspect, mul, poke, probe, same } from "./typed-array-into-js-helper.js";

const show = (x: ArrayLike<number>): string => { let s = ""; for (let i = 0; i < x.length; i++) s += (i ? "," : "") + (Object.is(x[i], -0) ? "-0" : String(x[i])); return s; };
for (const f32 of [true, false]) {
  const make = (n: number) => (f32 ? new Float32Array(n) : new Float64Array(n));
  const a = make(32), b = make(16), o = make(16);
  for (let i = 0; i < 32; i++) a[i] = (i % 7) * 0.3 - 1;
  for (let i = 0; i < 16; i++) b[i] = 1 / (i + 1);
  const back = mul(o, 0, a, 16, b, 0);
  console.log(show(o), back === o, same(o, o), same(o, a));
  mul(a, 0, a, 0, b, 0); // the destination is an input
  console.log(show(a));
  console.log(probe(a, 3).map(String).join(" "));
  poke(o, 2, 7.25);
  console.log(show(o), o.length);
  console.log(inspect(a), inspect(a.subarray(4, 12)));
}
const bytes = new Uint8Array(4), clamped = new Uint8ClampedArray(2), ints = new Int16Array(2);
poke(bytes, 1, 300); poke(clamped, 0, 300); poke(ints, 1, -40000);
console.log(show(bytes), show(clamped), show(ints));
