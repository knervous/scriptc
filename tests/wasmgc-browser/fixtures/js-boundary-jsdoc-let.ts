// @known-defect(engine,native,native-any): a JSDoc number type on a let is checked on every write and throws a TypeError for another value; JavaScript stores it.
// @known-defect-expect: stdout: threw TypeError
// A JSDoc number type on a JavaScript let is not a run-time contract: the let holds any value written to it.
import { captured, hold } from "./js-boundary-jsdoc-let-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(hold(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  const c = captured();
  try { line.push((c.set(v), c.look())); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
