// @native-any-only: the production recipe's lane
const list: { a: number }[] = [{ a: 1 }];
const nullable: ({ a: number } | null)[] = list;
nullable[0]!.a = 9;
nullable.push(null);
console.log(list[0]!.a, list.length);
export {};
