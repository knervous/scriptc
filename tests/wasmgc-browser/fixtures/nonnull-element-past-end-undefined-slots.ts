// @options: {"experimentalUndefinedSlots": true}
// With experimentalUndefinedSlots a number or string slot holds JavaScript's undefined, so `xs[i]!` past the end
// reads it exactly: stored, compared, returned, and used in arithmetic (NaN) and templates.
const nums = [1, 2, 3];
const words = ["a", "b"];
function last<T>(xs: T[]): T { return xs[xs.length - 1]!; }
const n = nums[3]!, w = words[-1]!;
console.log(n === undefined, typeof n, n + 1, `${n}`, w === undefined, typeof w, `<${w}>`);
console.log(last<number>([]) === undefined, last<string>([]) ?? "none", last(nums), last(words));
const at = (i: number): number => nums[i]!;
console.log(at(0), at(9) === undefined, Number.isNaN(at(9) * 2));
