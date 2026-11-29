// @known-defect(engine,native,native-any): a JavaScript array literal of numbers is a number array: an untyped write or push of another value throws a TypeError; JavaScript stores it.
// @known-defect-expect: stdout: threw TypeError
// A JavaScript array literal of numbers holds any value an untyped write stores in it, and its callbacks see that value.
import { iterated, mapped, slot, summed } from "./js-boundary-array-element-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(slot(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(mapped(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(summed(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(iterated(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
