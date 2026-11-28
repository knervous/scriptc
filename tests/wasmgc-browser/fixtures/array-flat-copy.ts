// `.flat(depth)` over an array whose elements cannot be arrays: a fresh copy without the holes, present undefined
// kept, for any depth (0, negative, NaN, large); the receiver is unchanged.
const nums: number[] = [1, 2];
nums[4] = 5;
for (const depth of [1, 0, -1, NaN, 3, Infinity]) {
  const flat = nums.flat(depth);
  console.log(depth, flat.length, JSON.stringify(flat), flat === nums, nums.length);
}
const opt: (string | undefined)[] = ["a", undefined];
opt[3] = "d";
const f = opt.flat(2);
console.log(f.length, JSON.stringify(f), 1 in f, f[1] === undefined);
const empty: boolean[] = [];
console.log(empty.flat(1).length);
