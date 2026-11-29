// Number keys of untyped objects and arrays (the key is the number's string form) and the string forms of the same
// numbers in typed code, across small integers, larger integers, the 2^31 edge, negatives, fractions and exponents.
import { run } from "./dyn-number-keys-helper.js";
console.log(run());
const nums: number[] = [0, 1023, 1024, 2884, 2884 + 16777216, 2884, 2884 + 4096, 32823, 2147483647, 2147483648, -0, -5, 0.1, 1e21, 5000, 5000 + 4096, 5000];
console.log(nums.map((n) => String(n)).join(" "), nums.map((n) => `${n}`).join(" "));
const table: Record<string, number> = {};
for (const n of nums) table[String(n)] = (table[String(n)] ?? 0) + n;
console.log(Object.keys(table).join(","), Object.values(table).join(","));
