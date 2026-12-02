// flatMap over a callback whose result is a union of array shapes in JavaScript (a one-pair tuple array or an empty
// array): every value is an array, so each flattens, as JavaScript's flatMap does.
import { run } from "./js-flatmap-array-union-helper.js";
run((line: string) => console.log(line), { "studio.key": 3, "studio.fill": 0.25 });
