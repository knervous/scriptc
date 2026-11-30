// @known-defect(engine,native,native-any): a string element read past the end keeps JavaScript's undefined in expressions, but crossing a slot declared `string` (a function's result) traps where JavaScript returns undefined. The owner's answer is to match JavaScript; experimentalUndefinedSlots (SCRIPTC_WASMGC_UNDEFINED_SLOTS=1) holds it (undefined-string-slot), opt-in while it is measured
// @known-defect-expect: run: exit:1 undefined is not representable in the target union
const text = "abc";
const words = ["a", "b"];
const charAt = (i: number): string => text[i];
const wordAt = (i: number): string => words[i];
console.log(charAt(1), wordAt(1));
console.log(charAt(7) === undefined, wordAt(7) === undefined);
