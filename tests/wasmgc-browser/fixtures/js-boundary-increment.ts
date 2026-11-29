// Increment and decrement of a JavaScript let that started as a number follow JavaScript for every value an untyped write gives it.
import { dec, inc, old } from "./js-boundary-increment-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(inc(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(dec(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(old(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
