// @known-defect(native-any): a value seen as another type is copied, so a function's keyed writes to its Record<string, number> argument are lost
// @known-defect-expect: stdout: 1 2
// @native-any-only: the production recipe's lane
const full = { a: 1, b: 2 };
function fill(target: Record<string, number>): void { for (const key of ["a", "b"]) target[key] = 5; }
fill(full);
console.log(full.a, full.b);
export {};
