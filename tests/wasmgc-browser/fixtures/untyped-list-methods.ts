// @native-only: the engine model gives untyped code a copy of a typed array
// Array methods called through an untyped reference on arrays of one element type work on the array itself, without a copy of it with
// every element boxed (SCRIPTC_WASMGC_NO_LIST_METHODS=1: on such a copy). The answers are Node's: for elements that are missing, NaN, -0,
// undefined or holes, for odd arguments, for a result that is changed afterwards, and for frozen arrays and tuples.
class Item { id: number; constructor(id: number) { this.id = id; } }
interface Row { id: number; tag: string }
const gapped = (): number[] => { const a: number[] = [1]; a.length = 2; a.push(3); return a; };
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return (e as Error).name; } };
const nums: number[] = [3, 1.5, NaN, -0, 7, 3], words: string[] = ["a", "", "b", "a"], flags: boolean[] = [true, false];
const items = [new Item(0), new Item(1), new Item(2)], rows: Row[] = [{ id: 0, tag: "x" }, { id: 1, tag: "y" }], mixed: any[] = [1, "1", null, undefined, items[0], NaN];
const l: any = { nums, words, flags, items, rows, mixed };

/* Searches: a hit, a miss, another type, and what only includes finds. */
console.log(l.nums.indexOf(3), l.nums.lastIndexOf(3), l.nums.includes(7), l.nums.indexOf(8), l.nums.indexOf("3"), l.nums.indexOf(NaN), l.nums.includes(NaN), l.nums.indexOf(0), l.nums.includes(-0), l.nums.indexOf(undefined), l.nums.includes(null));
console.log(l.words.indexOf("a"), l.words.lastIndexOf("a"), l.words.indexOf(""), l.words.includes("c"), l.words.indexOf(1), l.words.includes(undefined), l.words.indexOf(["b"][0]), l.words.lastIndexOf(["", "b"].join("")));
console.log(l.flags.indexOf(false), l.flags.includes(true), l.flags.indexOf(0));
console.log(l.items.indexOf(items[1]), l.items.includes(new Item(1)), l.items.lastIndexOf(items[2]), l.items.indexOf(null), l.items.includes(undefined), l.items.indexOf(rows[0]), l.items.indexOf("0"));
console.log(l.rows.indexOf(rows[1]), l.rows.includes(rows[0]), l.rows.indexOf({ id: 1, tag: "y" }), l.rows.lastIndexOf(rows[0]), l.rows.indexOf(items[0]));
console.log(l.mixed.indexOf("1"), l.mixed.indexOf(undefined), l.mixed.includes(NaN), l.mixed.indexOf(NaN), l.mixed.indexOf(null), l.mixed.lastIndexOf(items[0]));
console.log(l.nums.indexOf(3, 1), l.nums.indexOf(3, -1), l.nums.lastIndexOf(3, 4), l.nums.lastIndexOf(3, undefined), l.nums.includes(3, 9), l.words.indexOf("a", "1"), l.nums.indexOf());

/* at, slice, concat: positions from either end, and a result that is an array of its own. */
console.log(l.nums.at(0), l.nums.at(-1), l.nums.at(-9), l.nums.at(6), l.nums.at("1"), l.words.at(1.9), l.words.at(), l.items.at(-1).id, l.rows.at(-2).tag, l.nums.at(NaN));
console.log(l.nums.slice(1, 3).length, l.nums.slice(-2).join(), l.nums.slice(4, 2).length, l.nums.slice(-99, 99).length, l.nums.slice("1", "2")[0], l.nums.slice(undefined, -4).join(), l.words.slice().join("+"));
const part = l.nums.slice(0, 2);
part.push("text", items[0]);
part[0] = "first";
console.log(part.length, part[0], part[2], part[3].id, nums[0], nums.length, l.items.slice(1)[0] === items[1], Array.isArray(part));
const joined = l.items.concat(l.rows, 5, [6, [7]], "s");
console.log(joined.length, joined[0] === items[0], joined[3] === rows[0], joined[5], joined[7].length, joined[8], items.length, l.nums.concat().length);
const page: any = globalThis, spread = l.nums.slice(0, 1).concat(page.eval("[3, , 'p']"), page.eval("({ length: 2 })"), gapped(), page.eval("[]"));
console.log(spread.length, spread[1], 2 in spread, spread[3], spread[4].length, 6 in spread, spread[7]);
console.log(l.nums.slice({ valueOf() { nums.push(1, 2, 3); return 7; } } as any).join(), nums.length);
nums.length = 6;
console.log(l.nums.slice({ valueOf() { nums.length = 1; return 3; } } as any).length, nums.length);
nums.push(1.5, NaN, -0, 7, 3);

/* join and toString: separators of other types, converted once. */
let asked = 0;
console.log(l.nums.join(), l.nums.join("-"), l.nums.join(0), l.nums.join(null), l.nums.join(undefined), l.words.join(""), l.words.join({ toString() { asked++; return "/"; } }), asked);
console.log(l.flags.join("|"), l.nums.toString(), l.words.toString(), String(l.words), `${l.flags}`, l.mixed.join(";").length, l.rows.join().length);

/* Taking elements out: shift, splice, reverse, in place. */
console.log(l.nums.shift(), l.nums.length, nums[0], l.words.shift(), words.join(), l.items.shift().id, items.length, l.flags.shift(), l.flags.shift(), l.flags.shift(), flags.length);
console.log(l.nums.splice(1, 2).join("|"), nums.join(), l.nums.splice(-1).join(), nums.length, l.nums.splice(9, 1).length, l.nums.splice(0, -3).length, l.nums.splice(0, 0).length, nums.length);
const gone = l.items.splice(0, 1);
gone.push("other");
console.log(gone.length, gone[0].id, items.length, l.items[0].id, l.words.splice(0, "1").length, words.join("+"), l.words.splice(0, 1, "in", "side").join(), words.join());
console.log(l.words.reverse() === words, words.join(), l.nums.reverse().join(), nums.join(), l.rows.reverse()[0].tag, rows[0]!.tag, l.items.reverse().length);
l.words.push("p"); l.words.unshift("q");
console.log(words.join(), l.words.shift(), l.words.pop(), words.length);

/* Holes and undefined elements. */
const gaps: number[] = [1, 2, 3], g: any = gaps;
gaps.length = 5;
console.log(g.indexOf(undefined), g.includes(undefined), g.indexOf(3), g.join("."), g.slice(2).length, 3 in g.slice(1), g.at(-1), g.reverse().join("."), g.shift(), g.length, g.splice(0, 2).length, g.join("."));
const unset: (string | undefined)[] = ["x", undefined, "y"], u: any = unset;
console.log(u.indexOf(undefined), u.indexOf("y"), u.join("."), u.slice(1).join("."), u.at(1), u.shift(), u.shift(), u.length);

/* Frozen arrays, tuples and empty ones. */
const frozen: any = Object.freeze([1.5, 2, 3]);
console.log(frozen.indexOf(2), frozen.slice(1).join(), attempt(() => frozen.shift()), attempt(() => frozen.reverse()), attempt(() => frozen.splice(0, 1)), frozen.join(), frozen.concat(4).length);
const pair: [number, string] = [1, "two"], t: any = pair;
console.log(t.indexOf("two"), t.includes(1), t.slice(1)[0], t.join("&"), t.at(-1), t.concat([3]).length);
const empty: any = [] as number[];
console.log(empty.indexOf(1), empty.shift(), empty.join() === "", empty.slice().length, empty.splice(0).length, empty.reverse().length, empty.at(0));
export {};
