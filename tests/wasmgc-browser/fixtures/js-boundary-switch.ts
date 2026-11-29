// A switch on a number compares its case values with strict equality, whatever an untyped value gives a case.
import { first, pick } from "./js-boundary-switch-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(pick(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(first(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
