// `{ ...o }` and `f(...xs)` in untyped code copy compiled values inside the module; every result
// is JavaScript's, whichever side copies. (A replaced array iterator is iter-replaced-call-spread's.)
// @native-only: engine dyn's untyped objects are the page's, which copies them
// @hits(native,native-any): ^\$(dyn\.spreadOwn|obj\.spreadInto|arr\.spreadInto)$
import { attributes, calls, objects, otherSources, reducer, seenByPage } from "./js-native-spread-helper.js";
console.log(objects());
console.log(attributes());
console.log(otherSources());
const kept: unknown[] = [];
console.log(seenByPage((o: unknown) => { kept.push(o); return o; }));
console.log(calls());
console.log(reducer(1001));
