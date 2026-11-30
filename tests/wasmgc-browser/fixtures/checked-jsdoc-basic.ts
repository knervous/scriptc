// @options: {"npmStatic": ["cjbasic"], "experimentalCheckedJsdoc": true}
// @hits: ^_25m0\.(scale|show|flip|count)_25t$
// Checked JSDoc: a package's verified functions with number, string and boolean JSDoc parameters, called with every
// value kind. Calls with the declared types reach the typed clone; every other value takes the untyped body, which
// does what JavaScript does (no TypeError JavaScript would not throw), and a typed result returns the same value.
import { main } from "./checked-jsdoc-basic-lib/entry.ts";
main();
