// Two constructors hold `tag`: Root's is an int field (set from a constant), Item's holds any value (set from a
// parameter). Comparisons of `x.tag` with numbers test Root's int field first, then Item's field inline.
function Root(id) { this.tag = 3; this.id = id; this.count = 0; }
function Item(tag, id) { this.tag = tag; this.id = id; this.next = null; }
export function classify(list) {
  let s = "";
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    s += (5 === x.tag ? "five" : 3 !== x.tag ? "other" : "three") + ":" + (x.tag | 0) + " ";
  }
  return s;
}
export function clean() {
  return [new Root("r"), new Item(5, "a"), new Item("5", "b"), new Item(3, "c"), { tag: 5, id: "p" }, new Item(null, "n")];
}
// Objects converted (a key added, a value an int field cannot hold): after these, the constructors are no longer clean.
export function converted() {
  const item = new Item(5, "x");
  item.extra = 1;
  item.tag = 3;
  const root = new Root("q"), half = (n) => n / 2;
  root.tag = half(11);
  return [item, root, ...clean()];
}
