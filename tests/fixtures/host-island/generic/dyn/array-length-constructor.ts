// `new Array(x)` and `Array(x)` with one argument from untyped JavaScript (lib/array-length.js) on the native dyn
// model: a valid length makes that many holes, an invalid one throws a RangeError, and any other value is the array's
// one element. The repeated form builds a list of text, as generated shader source does.
import { called, holes, made, repeated } from "./lib/array-length.js";

console.log(repeated(4, "1.0"));
console.log(repeated(0, "x") === "");

const empty: any = holes(3);
console.log(empty.length, 0 in empty, empty[2] === undefined, Object.keys(empty).length);
empty[1] = "b";
console.log(empty.length, 1 in empty, empty[1], empty.join("|"));

const viaCall: any = called(2);
console.log(viaCall.length, 0 in viaCall);

const one: any = made("x");
console.log(one.length, one[0]);
const pair: any = made(true);
console.log(pair.length, pair[0]);

for (const length of [-1, 1.5, 2 ** 32, NaN]) {
  try {
    console.log("made", made(length).length);
  } catch (e) {
    console.log((e as Error).name, (e as Error).message);
  }
}
