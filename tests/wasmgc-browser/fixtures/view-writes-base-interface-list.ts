// @known-defect(native-any): a value seen as another type is copied, so a function that takes a list of a base interface writes to copies of the elements
// @known-defect-expect: stdout: a 1
// @native-any-only: the production recipe's lane
interface Named { name: string }
interface Item extends Named { price: number }
const items: Item[] = [{ name: "a", price: 1 }];
const rename = (list: Named[]): void => { for (const entry of list) entry.name = "b"; };
rename(items);
console.log(items[0]!.name, items[0]!.price);
export {};
