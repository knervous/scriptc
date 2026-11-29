// @known-defect(engine,native,native-any): a JSDoc number parameter type is checked on entry and throws a TypeError for another argument; JavaScript passes it.
// @known-defect-expect: stdout: threw TypeError
// A JSDoc number parameter type is not a run-time contract: the function sees the argument it was given.
import { pair, seen, viaCall } from "./js-boundary-jsdoc-param-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(seen(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(pair(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(viaCall(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
