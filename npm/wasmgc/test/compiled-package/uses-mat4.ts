// smoke-mat4 compiled in, with its product replaced by scriptw/math3d's exact kernel (mat4.intrinsics.json): the
// output is Node's, digit for digit, on f32 and f64 storage and with the destination aliasing an input.
import { chain, mulInto } from "smoke-mat4";

const n = 64;
for (const f32 of [true, false]) {
  const make = (len: number) => (f32 ? new Float32Array(len) : new Float64Array(len));
  const local = make(n * 16), world = make(n * 16), parents = new Int32Array(n);
  for (let i = 0; i < n * 16; i++) local[i] = Math.sin(i * 0.37) * 3 + (i % 5 === 0 ? 1 : 0);
  for (let i = 0; i < n; i++) parents[i] = i === 0 ? -1 : (i * 7) % i;
  chain(world, local, parents);
  let h = 0;
  for (let i = 0; i < world.length; i++) h = (h * 31 + Math.round(world[i]! * 1e6)) % 1000000007;
  const a = make(16), b = make(16);
  for (let i = 0; i < 16; i++) { a[i] = i - 7.5; b[i] = 1 / (i + 1); }
  mulInto(a, 0, a, 0, b, 0);
  let row = "";
  for (let i = 0; i < 16; i++) row += (i ? "," : "") + a[i];
  console.log(f32 ? "f32" : "f64", h, row);
}
