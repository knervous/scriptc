// @native-only: engine dyn has no typed call of a page function that answers an interface
// @known-defect(native, native-any): a page's typed array enters typed code as a copy, read again only when the array enters again and after a call that was given it: an element the page writes in between reads as it was
// @known-defect-expect: stdout: held 0
// What typed code reads from a page's typed array it holds after the page wrote an element of it.
import type { Source } from "./page-array-writes-lib/entry.ts";
declare function auditArraySource(): Source;
const s = auditArraySource(), held = s.bytes;
s.change(1, 2, 9);
console.log("held", held[2]);
console.log("again", s.bytes[2]);
