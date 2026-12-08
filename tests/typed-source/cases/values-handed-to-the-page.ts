// Typed values handed to a host function (console.log): one form for absent, plain and nested values.
class First { name = "first"; }
class Second { title = "second"; }
class Holder {
  last: First | Second | undefined; one: First | undefined; nothing: First | Second | null = null;
  text: string | undefined; amount: number | undefined; record: { a: number } | undefined; list: number[] | undefined; run: (() => void) | undefined;
}
const holder = new Holder();
console.log(holder.last, holder.one, holder.nothing, holder.text, holder.amount, holder.record, holder.list, holder.run);
let later: First | undefined;
console.log(later);
console.log([1, undefined, 3], { b: null, c: [1, "two", true] }, ["x", "y"]);
holder.record = { a: 1 }; holder.list = [1, 2];
console.log(holder.record, holder.list);
console.log(holder.last === undefined, holder.last === null, typeof holder.last);
holder.last = new Second();
console.log(holder.last instanceof Second, holder.last instanceof First, typeof holder.last);
