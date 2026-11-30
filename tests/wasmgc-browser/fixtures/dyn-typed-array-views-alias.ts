// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// @hits(native,native-any): ^\$dyn\.rawTyped\.subarray$
// @hits(native,native-any): ^\$dyn\.rawTyped\.buffer$
// Views untyped code builds of a program's Float32Array (subarray, a Float32Array or Uint8Array over its buffer at an
// offset, an Int32Array reinterpreting its bytes, a subarray of a subarray) alias its storage: a write through any of
// them is seen by every other and by typed code, at the same offsets.
import { ints, nested, read, views, writeAt } from "./dyn-typed-array-views-alias-helper.js";

const base = new Float32Array(16);
for (const m of [base, base.subarray(4)]) {
  m.fill(0);
  const v: any = views(m);
  console.log(v.info, m[4], m[5], m[6], m[3]);
  console.log(read(v.sub), read(v.over), read(v.bytes));
  m[5] = 1.5;
  console.log(v.sub[1], v.over[1], writeAt(v.sub, 3, 0.1), m[7], writeAt(v.over, 3, 256.75), m[5]);
  console.log(ints(m), nested(m), m[2]);
}
console.log(read(base));
