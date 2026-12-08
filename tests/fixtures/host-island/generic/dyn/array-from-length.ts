// `Array.from({ length }, mapper?, thisArg?)` from untyped JavaScript (lib/array-from-length.js): the mapper's index,
// undefined slots, a thisArg, a shorthand length, ToLength of a string and a negative length, and a mapper that is not
// a function.
import { badMapper, blank, counted, shorthandLength, withThis } from "./lib/array-from-length.js";

console.log(counted(4).join(","), counted(0).length);
const b: any = blank(3);
console.log(b.length, 0 in b, b[1] === undefined, b.join("|"));
console.log(withThis(3, 10).join(","));
console.log(shorthandLength(2).join(","), shorthandLength("3").length, shorthandLength(-2).length);
try {
  badMapper(2);
} catch (e) {
  console.log((e as Error).name, (e as Error).message);
}
