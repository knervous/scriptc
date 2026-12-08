// @known-defect(native-any): a value seen as another type is copied, so a keyed write through the cast is lost
// @known-defect-expect: stdout: 1 undefined
// @native-any-only: the production recipe's lane
interface Patch { a?: number; b?: number }
const patch: Patch = { a: 1 };
(patch as Record<string, number>)["b"] = 4;
console.log(patch.a, patch.b);
export {};
