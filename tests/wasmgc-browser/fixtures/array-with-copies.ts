// Array.prototype.with on typed arrays: a copy with one element replaced, the receiver unchanged. The index is
// relative (negative counts from the end), truncated, NaN reads as 0; an index outside the array throws a RangeError
// after both arguments evaluate; holes in the copy read as present undefined.
const a = [1, 2, 3];
const b = a.with(1, 9);
console.log(String(a), String(b), String(a.with(-1, 7)), String(a.with(1.7, 5)), String(a.with(NaN, 4)));
const s: string[] = ["x"];
s[2] = "z";
const t = s.with(0, "y");
console.log(JSON.stringify(t), t.length, 1 in t, t[1] === undefined, 1 in s);
for (const k of [3, -4, Infinity]) {
  try {
    a.with(k, 0);
    console.log("no error");
  } catch (e) {
    console.log(k, e instanceof RangeError);
  }
}
let n = 0;
const r = a.with(n++, n++);
console.log(String(r), n);
class Item {
  id: number;
  constructor(id: number) {
    this.id = id;
  }
}
const items = [new Item(1), new Item(2)];
const swapped = items.with(0, new Item(5));
console.log(swapped.map((i) => i.id).join(","), items[0]!.id, swapped[1] === items[1]);
