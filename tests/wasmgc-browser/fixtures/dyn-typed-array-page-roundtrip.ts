// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// @hits(native,native-any): ^\$dyn\.rawTyped\.view$
// A program's typed arrays that untyped code hands to the page: the page's writes are the program's elements, the
// page's kept array is the same array (writes after keeping are seen there), it comes back as the same array, and
// all of it holds across memory growth between handing the array out and using it again.
import { grow, pageBack, pageKeep, pageList, pageWrite } from "./dyn-typed-array-page-roundtrip-helper.js";

const f = new Float32Array(8), i = new Int32Array(4), d = new Float64Array(16).subarray(4, 12);
for (const a of [f, i, d] as const) {
  console.log(pageWrite(a), a[1], pageKeep(a), pageBack(a), a[0], pageList(a, f));
}
console.log(grow(f, 40), f[1], f[3]);
const later = new Float32Array(4);
console.log(grow(later, 8), later[1], later[3], f.length);
