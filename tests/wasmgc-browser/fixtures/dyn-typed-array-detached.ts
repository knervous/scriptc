// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// @known-defect(native, native-any): a page ArrayBuffer is copied into compiled memory when untyped code reads it, so transferring it from untyped code throws DataCloneError instead of detaching the page's view
// @known-defect-expect: run: exit:1 DataCloneError
// A page Float32Array whose buffer untyped code transfers: the view reads as detached (length 0, undefined elements)
// and the transferred buffer has the bytes; a compiled copy taken before the transfer keeps them, and a program's
// typed array set() from it holds them.
import { copyThenDetach, detach } from "./dyn-typed-array-detached-helper.js";

console.log(detach());
const a = new Float32Array(3);
console.log(copyThenDetach(a), a[0], a[1], a[2]);
