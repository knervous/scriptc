// `a.length` of an untyped `a`, compared and computed with: a compiled array's length is read as a number, any other
// receiver's `length` is whatever it is (a string, a getter, undefined, a BigInt), and it is read where the source reads it.
// @hits(native,native-any): ^\$hit\.length\.number$
import { run } from "./js-array-length-numbers-helper.js";
run((line: string) => console.log(line));
