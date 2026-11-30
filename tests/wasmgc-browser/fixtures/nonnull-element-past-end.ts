// `xs[i]!` is a type assertion, not a bounds proof: past the end, at a negative index and on an empty array's last
// element it reads what JavaScript reads where the element type can hold it (a union with undefined); present
// elements, stored and compared, and a counted loop read as before.
const nums = [1, 2, 3];
const maybe: (string | undefined)[] = ["a", undefined];
function last<T>(xs: T[]): T { return xs[xs.length - 1]!; }
function show(label: string, v: unknown): void { console.log(label, v === undefined, typeof v); }
show("union past end", maybe[5]!);
show("union negative", maybe[-1]!);
show("union present", maybe[0]!);
const stored = nums[1]!;
console.log("stored", stored, stored === 2, last(nums) === 3, last([7]) * 2, last(["x", "y"]));
let sum = 0;
for (let i = 0; i < nums.length; i++) sum += nums[i]!;
console.log("loop", sum);
