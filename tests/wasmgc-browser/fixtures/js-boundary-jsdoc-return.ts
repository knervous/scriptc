// @known-defect(engine,native,native-any): a JSDoc number return type is checked on return and throws a TypeError for another value; JavaScript returns it.
// @known-defect-expect: stdout: threw TypeError
// A JSDoc number return type is not a run-time contract: the function returns the value it computed.
import { back, maybe, viaCall } from "./js-boundary-jsdoc-return-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  try { line.push(viaCall(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(back(v))); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(maybe(v))); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
