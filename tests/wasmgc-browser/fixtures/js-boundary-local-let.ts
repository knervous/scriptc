// @known-defect(engine,native,native-any): a let a destructuring declaration defines keeps the element's number type and throws a TypeError on an untyped write of another value; JavaScript stores the value.
// @known-defect-expect: stdout: threw TypeError
// A JavaScript local that started as a number holds any value an untyped write gives it, and compound updates follow JavaScript.
import { between, bump, hold, unpack } from "./js-boundary-local-let-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  try { line.push(hold(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(bump(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(between(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(unpack(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
