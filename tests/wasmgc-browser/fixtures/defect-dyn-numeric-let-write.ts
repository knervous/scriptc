// A `let` that holds a number can later hold any value an untyped write gives it: a string, undefined, an object,
// null or a boolean is stored and read back unchanged.
import { makeDial } from "./defect-dyn-numeric-let-write-helper.js";

const dial: any = makeDial();
dial.value = 4;
console.log(dial.value, typeof dial.value);
for (const v of ["0.5", undefined, { valueOf() { return 7; } }, null, true]) {
  try { dial.value = v; console.log(String(dial.value), typeof dial.value); } catch (e) { console.log("threw", (e as Error).name, (e as Error).message); }
}
