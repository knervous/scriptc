// @native-any-only: the production recipe's lane
interface Named { name: string }
interface Item extends Named { price: number }
const items: Item[] = [{ name: "a", price: 1 }];
const rename = (list: Named[]): void => { for (const entry of list) entry.name = "b"; };
rename(items);
console.log(items[0]!.name, items[0]!.price);
export {};
