// @known-defect(engine,native,native-any): a function returning its parameter checks the result against the parameter default's number type and throws a TypeError for any other argument; JavaScript returns it.
// @known-defect-expect: stdout: threw TypeError
// A parameter whose default is a number returns any argument an untyped caller passes.
import { orZero, viaCall } from "./js-boundary-ret-default-param-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  try { line.push(viaCall(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(orZero(v))); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
