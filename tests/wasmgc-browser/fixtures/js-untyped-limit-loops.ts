// A tight loop over an untyped limit (`for (let i = 0, l = b.length; i < l; i++) a[i] = b[i]`) runs, behind one test that
// the limit is a number and a positive int32, as a copy whose counter and limit are int32s (ir/integer-limit-loops-wasmgc.ts);
// any other limit takes the loop as it is, with JavaScript's comparison at every step.
import { run } from "./js-untyped-limit-loops-helper.js";
run((line: string) => console.log(line));
