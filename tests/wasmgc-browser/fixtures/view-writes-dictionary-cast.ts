// @known-defect(native-any): a value seen as another type is copied, so a keyed write through the cast would be lost; since the front-end rebase (upstream's asserted-receiver.ts) the compiler refuses the write instead of losing it
// @known-defect-expect: compile: a keyed write through a type assertion that converts
// @native-any-only: the production recipe's lane
interface Patch { a?: number; b?: number }
const patch: Patch = { a: 1 };
(patch as Record<string, number>)["b"] = 4;
console.log(patch.a, patch.b);
export {};
