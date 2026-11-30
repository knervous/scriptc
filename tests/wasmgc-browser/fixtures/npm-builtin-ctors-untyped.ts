// @options: {"npmStatic": ["bctors"]}
// @native-only: the engine lane refuses a view over an untyped ArrayBuffer first (a separate gap, as in npm-biguint64-mapped)
// `new AggregateError` (an iterable of errors, a cause) and `new BigUint64Array` / `new BigInt64Array` (a length, a
// list, a buffer with an offset) constructed directly in untyped code.
import { run } from "./npm-builtin-ctors-untyped-lib/entry.ts";
run();
