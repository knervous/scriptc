// @known-defect(engine,native,native-any): an array element read past the end keeps JavaScript's undefined in expressions, but crossing a slot declared `number` (a function's result) traps where JavaScript returns undefined. The owner's answer is to match JavaScript; experimentalUndefinedSlots (SCRIPTC_WASMGC_UNDEFINED_SLOTS=1) holds it (undefined-number-slot), opt-in while it is measured
// @known-defect-expect: run: exit:1 undefined is not representable in the target union
// The same read, returned through a declared result type.
const xs = [1, 2, 3];
const at = (i: number): number => xs[i];
console.log(at(1));
console.log(at(7) === undefined);
