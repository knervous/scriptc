// @native-only: engine dyn refuses function replacement values (SC1120)
// A global regular expression's replace collects every match before calling the replacer, so a replacer that runs
// another replace through the same regular expression (which resets its lastIndex) leaves the outer matches as they were.
// An untyped replacement that is no function at run time (a number) is a template.
import { defines, resolveIncludes, untyped } from "./regex-replace-recursive-helper.js";
console.log(JSON.stringify(resolveIncludes("a\n#include <lights>\nb\n  #include <normal>\n#include <empty>")));
console.log(JSON.stringify(untyped("#include <normal>\n#include <normal>")));
try { resolveIncludes("#include <missing>"); } catch (e) { console.log((e as Error).message); }
const marks = /-/g;
const nested = (s: string): string => s.replace(marks, (m: string, at: number) => (at === 1 ? `[${"p-q-r".replace(marks, "_")}${m}]` : "+"));
console.log(nested("a-b-c-d"), "xyz".replace(/(?:)/g, () => "."), "aaa".replace(/a/, (m) => m.toUpperCase()));
console.log(defines("#define N NUM_PLANES\n#define H HALF_PLANES NUM_PLANES", 6));
