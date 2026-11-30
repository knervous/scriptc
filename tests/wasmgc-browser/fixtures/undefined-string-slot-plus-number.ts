// @options: {"experimentalUndefinedSlots": true}
// @known-defect(engine,native,native-any): a string slot holding undefined, added to a number, concatenates ("undefined1") because the static type picks string concatenation; JavaScript adds numbers (undefined + 1 is NaN). Matching it needs a run-time test on every string-and-number `+`.
// @known-defect-expect: stdout: undefined1
const words = ["a"];
const wordAt = (i: number): string => words[i];
const v = wordAt(5);
console.log(v + 1);
console.log(typeof (v + 1));
