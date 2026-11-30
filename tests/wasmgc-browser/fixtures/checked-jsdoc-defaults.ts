// @options: {"npmStatic": ["cjdefaults"], "experimentalCheckedJsdoc": true}
// Checked JSDoc, optional, defaulted, rest and untyped parameters beside typed ones: none of these is verified yet, and each keeps JavaScript's behavior (a package compiled in).
// A package function with an untyped parameter is monomorphized per call (implicit-any instances), which this mode does not clone yet.
import { main } from "./checked-jsdoc-defaults-lib/entry.ts";
main();
