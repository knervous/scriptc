// `let s = 0; for (const x of a) s += x`: an accumulator that starts as an int and sums values nothing proves an int is held
// as a number, whatever it sums: once it is a string, a BigInt or undefined's NaN it is that value from there on.
// @hits(native,native-any): ^\$hit\.nshadow\.def$
import { run } from "./js-number-accumulators-helper.js";
run((line: string) => console.log(line));
