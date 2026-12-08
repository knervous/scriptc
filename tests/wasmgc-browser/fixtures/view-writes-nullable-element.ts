// @known-defect(native-any): a value seen as another type is copied, so a push through T[] seen as (T | null)[] is lost (a write to an element is kept)
// @known-defect-expect: stdout: 9 1
// @native-any-only: the production recipe's lane
const list: { a: number }[] = [{ a: 1 }];
const nullable: ({ a: number } | null)[] = list;
nullable[0]!.a = 9;
nullable.push(null);
console.log(list[0]!.a, list.length);
export {};
