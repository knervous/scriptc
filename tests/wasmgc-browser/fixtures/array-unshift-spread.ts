// `a.unshift(...src)` on a typed array: the source's elements go to the front in order, the new length is returned,
// a self-spread doubles the array from its state before the call, and an empty spread changes nothing.
const a = [3, 4];
const pre: number[] = [1, 2];
const none: number[] = [];
console.log(a.unshift(...pre), String(a));
console.log(a.unshift(...a), String(a));
console.log(a.unshift(...none), a.length);
const words = ["c"];
const more = ["a", "b"];
console.log(words.unshift(...more), words.join(""), more.join(""));
class Item {
  id: number;
  constructor(id: number) {
    this.id = id;
  }
}
const items = [new Item(3)];
const front = [new Item(1), new Item(2)];
items.unshift(...front);
console.log(items.map((i) => i.id).join(","), items[0] === front[0]);
let calls = 0;
const source = (): number[] => {
  calls++;
  return [7, 8];
};
const nums = [9];
console.log(nums.unshift(...source()), String(nums), calls);
