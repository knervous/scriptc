// Array.prototype.reverse from untyped code on typed arrays (numbers, strings, records; odd, even, one and none):
// the typed array itself is reversed in place, as the typed side then sees, and the call answers that array.
import { flip } from "./typed-array-reverse-untyped-helper.js";
const nums: number[] = [1, 2.5, 3];
console.log(flip(nums), nums.join(","));
const words: string[] = ["a", "b", "c", "d"];
console.log(flip(words), words.join(""));
interface Point { x: number; y: number }
const points: Point[] = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
console.log(flip(points), points[0]!.x, points[1]!.y);
points.push({ x: 5, y: 6 });
console.log(points.map((p) => p.x).join(","));
const one: number[] = [7];
const none: number[] = [];
console.log(flip(one), one[0], flip(none), none.length);
