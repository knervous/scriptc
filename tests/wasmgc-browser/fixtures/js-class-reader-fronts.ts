// @native-only: `delete` of a class instance's property from untyped code compiles on the native object model
// An untyped member read answers a class's own field, a defined property or a name nothing has in a small front, and takes
// the reader's full body (`.slow`) for the rest. The front is made from the form the body's fallback has in the IR
// (backend/wasmgc/emitter.ts readerFallback): the hit below says one was made for these readers.
// @hits(native,native-any): ^_25dyn\.class\.property\.[0-9a-f]+\.slow
import { run } from "./js-class-reader-fronts-helper.js";
run((line: string) => console.log(line));
