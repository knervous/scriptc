// Two classes lowering refuses, as arms of one union and as arguments: the rest of the program builds and runs, and the
// code that would use them throws only when it runs.
class FirstFailure extends Error { override cause: string = "first"; }
class SecondFailure extends Error { override cause: string = "second"; }
class Holder {
  last: FirstFailure | SecondFailure | undefined;
  count = 0;
  note(failure: FirstFailure | SecondFailure): string { this.last = failure; return failure.cause; }
  add(by: number): number { return this.count += by; }
}
const holder = new Holder();
console.log(holder.add(2), holder.add(3), holder.last);
if (holder.count > 99) console.log(holder.note(new FirstFailure("one")), holder.note(new SecondFailure("two")));
console.log("done", [1, 2, 3].map((n) => n * holder.count).join(" "));
