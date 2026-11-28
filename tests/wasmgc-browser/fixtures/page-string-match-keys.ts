// @native-only: engine dyn cannot marshal the helper module's class value in its key enumeration (SC3002)
// Keys taken from a regular-expression match on a string the page made (a uniform's name): computed reads and writes
// through them, and through their integer conversions, on a compiled object tree. A group that did not take part reads
// undefined, though the checker types the match's elements as strings.
import { groups, run } from "./page-string-match-keys-helper.js";
const page: any = globalThis;
console.log(run(page.auditAction("lights[0].color", 1), page.auditAction("lights[0].pos", 1), page.auditAction("plain", 1)));
console.log(groups(page.auditAction("a", 0).kind), groups(page.auditAction("abc", 0).kind), groups("ac"));
