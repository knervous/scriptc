// @native-only: a compiled Map or Set held as an untyped value (the engine lane hands it to the page)
// `size` of a Map or Set held untyped, read as a number: its count; of anything else, the member, checked.
const numberOf = (x: any): number => x.size;
const map: any = new Map<string, number>([["a", 1], ["b", 2]]), set: any = new Set([1, 2, 3]), empty: any = new Map();
console.log(numberOf(map), numberOf(set), numberOf(empty), numberOf({ size: 7.5 }));
map.set("c", 3); map.delete("a"); set.clear(); empty.set({}, 1); console.log(numberOf(map), numberOf(set), numberOf(empty), numberOf(map) > 1 && numberOf(empty) < 2);
class Bag { items = [1, 2]; get size(): number { return this.items.length * 10; } }
class Fixed { size = 4; }
const bag: any = new Bag(), fixed: any = new Fixed(); console.log(numberOf(bag), numberOf(fixed));
let order = "";
const pick = (x: any, name: string): any => { order += name; return x; };
const first: number = pick(map, "m").size, second: number = pick(set, "s").size; console.log(first + second * 2, order);
for (const wrong of [null, undefined]) { try { console.log(numberOf(wrong)); } catch (e) { console.log(e instanceof TypeError); } }
// Counted while it changes under a loop.
let steps = 0; const queue: any = new Set([3]); queue.forEach((n: number) => { steps++; if (n > 0) queue.add(n - 1); if (numberOf(queue) > 9) throw new Error("too many"); }); console.log(steps, numberOf(queue));
// A typed map read through untyped code.
const typed = new Map<number, string>([[1, "x"]]), viewed: any = typed; typed.set(2, "y"); console.log(numberOf(viewed), typed.size);
