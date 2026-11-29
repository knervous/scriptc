// @known-defect(engine,native,native-any): an element read of a JSDoc number array is checked against number and throws a TypeError for an element of another kind; JavaScript reads it.
// @known-defect-expect: stdout: threw TypeError
// A JSDoc number array parameter is not a run-time contract: its element reads see the values the array holds.
import { first, lead, sum2, viaJs } from "./js-boundary-jsdoc-element-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(viaJs(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(first([v])); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(sum2([v, 1])); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(lead({ elements: [v] })); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
