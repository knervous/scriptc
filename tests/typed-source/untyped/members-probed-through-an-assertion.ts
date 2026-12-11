// a member read through an assertion, to find out what the value is
interface Expr { keys(): string[] }
class Has implements Expr { readonly key: string; constructor(key: string) { this.key = key; } keys(): string[] { return [this.key]; } }
class Not implements Expr { readonly key: string; constructor(key: string) { this.key = key; } keys(): string[] { return ["!" + this.key]; } }
interface Toggle { condition: Expr; icon?: string }
interface Item { id: string; toggled?: Has | Not | Toggle }
function probe(item: Item): string {
  if (!item.toggled) return item.id;
  return (item.toggled as { condition: Expr }).condition ? "record " + (item.toggled as { condition: Expr }).condition.keys().join() : "value";
}
console.log(probe({ id: "1" })); console.log(probe({ id: "2", toggled: new Has("k") })); console.log(probe({ id: "4", toggled: { condition: new Not("m"), icon: "i" } }));
interface A { kind: "a"; list: string[] } interface B { text: string }
const read = (x: A | B | string): string => (x as A).list ? (x as A).list.join() : (x as B).text ?? (x as string).toUpperCase();
console.log(read({ kind: "a", list: ["p"] }), read({ text: "t" }), read("s"));
export {};
