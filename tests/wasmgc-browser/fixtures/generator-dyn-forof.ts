class Bag {
  items: string[] = ["a", "b", "c"];
  *[Symbol.iterator](): Generator<string> {
    for (const it of this.items) yield it;
  }
}
const bag = new Bag();
for (const x of bag[Symbol.iterator]()) console.log(x);
