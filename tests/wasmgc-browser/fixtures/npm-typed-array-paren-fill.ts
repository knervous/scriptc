// @options: {"npmStatic": ["taparen"], "experimentalPageBuffersStayPage": true}
// @native-only: experimentalPageBuffersStayPage is a native dyn option
// A typed-array method on a parenthesized `new` expression in a compiled-in package, in a `let` list whose later binding
// is a record of closures over the array.
import { run } from "./npm-typed-array-paren-fill-lib/entry.ts";
run();
