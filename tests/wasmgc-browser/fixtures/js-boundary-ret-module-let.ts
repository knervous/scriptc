// @known-defect(engine,native,native-any): a function returning a module-level let checks its result against the let's inferred number type and throws a TypeError for a value an untyped write stored there; JavaScript returns it.
// @known-defect-expect: stdout: threw TypeError
// A function returning a module-level let that started as a number returns any value an untyped write stored there.
import { get, put, shown } from "./js-boundary-ret-module-let-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  try { line.push((put(v), shown())); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(get())); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
