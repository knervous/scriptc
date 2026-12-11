// @known-defect(engine): engine dyn's page prototype of Bag does not carry its [Symbol.iterator] method, so the untyped for-of refuses (TypeError); the generator itself crosses as a facade
// @known-defect-expect: run: exit:1 Bag.prototype.[Symbol.iterator] is not available to JavaScript
class Bag {
  items: string[] = ["a", "b", "c"];
  *[Symbol.iterator](): Generator<string> {
    for (const it of this.items) yield it;
  }
}
const bag = new Bag();
for (const x of bag[Symbol.iterator]()) console.log(x);
