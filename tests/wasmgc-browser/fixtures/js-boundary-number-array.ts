// @hits(native,native-any): ^\$arr\.unpack$
// A JavaScript array literal of numbers, held unboxed, takes a non-number write: the element is stored, numeric reads of the other elements still see numbers, and the array keeps its length.
import { Mat, grow, put } from "./js-boundary-number-array-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(put(new Mat(), v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(grow(new Mat(), v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
