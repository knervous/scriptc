// @known-defect(engine,native,native-any): an inferred number return of a JavaScript function checks its result, so a value an untyped argument stored in the returned let throws a TypeError; JavaScript returns it.
// @known-defect-expect: stdout: threw TypeError
// An inferred number return of a JavaScript function returns whatever an untyped write stored in the returned let.
import { arrow, passOn, viaCall } from "./js-boundary-ret-let-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  try { line.push(viaCall(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(passOn(v))); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(arrow(v))); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
