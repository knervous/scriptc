// @known-defect(engine,native,native-any): a JSDoc number field type is checked on every write and throws a TypeError for another value; JavaScript stores it.
// @known-defect-expect: stdout: threw TypeError
// A JSDoc number field type is not a run-time contract: the field holds any value written to it.
import { Spot, put } from "./js-boundary-jsdoc-field-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  const s = new Spot();
  try { line.push(put(s, v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(((s as any).x = v, tsShow(s.get()))); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
