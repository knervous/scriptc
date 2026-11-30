// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// Untyped element copies and offsets between a program's typed arrays, read and written as numbers: NaN, -0,
// Infinity and float32 rounding through Float32Array and Float64Array stores, Uint8Clamped and integer kinds as sources
// and sinks (clamping, wrapping, NaN to 0), reads past the end (undefined, so NaN, so 0 in an integer array), a page
// view as the source or the sink, a plain array as the sink, and an assignment used as a value.
import { copy, interleave, offset, pageSink, pageSource, plainSink } from "./dyn-typed-array-number-copies-helper.js";

const vals = [1.5, NaN, -0, Infinity, -Infinity, 0.1, 300.7, -129.5, 2 ** 31 + 0.5, -1];
const f64 = new Float64Array(vals), f32 = new Float32Array(vals);
const sinks = (n: number) => [new Float32Array(n), new Float64Array(n), new Uint8ClampedArray(n), new Int8Array(n), new Uint16Array(n), new Int32Array(n), new Uint32Array(n)];
for (const src of [f64, f32, new Uint8ClampedArray(vals), new Int16Array(vals), new Uint32Array(vals)]) {
  for (const d of sinks(9)) console.log(offset(d, src, 0.25, 9));
  for (const d of sinks(10)) console.log(copy(d, src, 10, 0));
  console.log(copy(new Float64Array(4), src, 4, 8), copy(new Int8Array(4), src, 4, 8));
}
console.log(interleave(new Float32Array(12), new Float64Array([1, -0, NaN]), new Float32Array([2, 3, 4, 5, 6, 7]), 3));
console.log(interleave(new Float64Array(12), new Float32Array([0.1, 0.2, 0.3]), new Float64Array([1e300, -1e300, 5, 6, 7, 8]), 3));
console.log(pageSource(new Float32Array(3)), pageSource(new Int16Array(3)), pageSink(new Float64Array([0.25, NaN, -0])), plainSink(new Float32Array([1, 2.5, -0, 4])));
