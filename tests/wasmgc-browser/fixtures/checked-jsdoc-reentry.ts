// @options: {"npmStatic": ["cjreentry"], "experimentalCheckedJsdoc": true}
// @hits: _25t$
// Checked JSDoc, reentrancy: recursion and mutual recursion that alternate between the typed clone and the untyped body (a package compiled in).
import { main } from "./checked-jsdoc-reentry-lib/entry.ts";
main();
