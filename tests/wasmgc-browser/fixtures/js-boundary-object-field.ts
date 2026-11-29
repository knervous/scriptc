// @known-defect(engine,native,native-any): a method of a JavaScript object literal returning a field checks the result against the field's number type, so a value an untyped write stored there throws a TypeError; JavaScript returns it.
// @known-defect-expect: stdout: threw TypeError
// A JavaScript object literal's field that started as a number holds any value an untyped write gives it.
import { make, write } from "./js-boundary-object-field-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  try { line.push(write(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  const o: any = make();
  try { line.push((o.x = v, tsShow(o.x))); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(o.read())); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
