// @known-defect(native-any): a value seen as another type is copied, so a keyed write through a Record<string, number> binding is lost
// @known-defect-expect: stdout: 1 2
// @native-any-only: the production recipe's lane
const counts: Record<"a" | "b", number> = { a: 1, b: 2 };
const all: Record<string, number> = counts;
all["a"] = 7;
console.log(counts.a, counts.b);
export {};
