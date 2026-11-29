// @native-only: engine dyn refuses a new property on a compiled class instance
// Instances of a JavaScript class held in local bindings and parameters: fields, accessors and methods (chained),
// identity and equality, `in`, keys, expandos added and deleted, spreads and JSON, a field replaced by a function and
// called, `instanceof`, and instances returned through closures or stored in objects all behave as JavaScript's.
import { run } from "./dyn-class-typed-instance-helper.js";
run((line: string) => console.log(line));
