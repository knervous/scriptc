// @known-defect(engine,native,native-any): a read of a JavaScript class field the constructor set to a number, used as a number (`this.level + 1`), checks the field against number and throws a TypeError for a value an untyped write stored there; JavaScript uses the value.
// @known-defect-expect: stdout: threw TypeError
// A JavaScript class field that started as a number and later holds another value reads as that value where the code uses it as a number: `+` concatenates a string and ToNumber converts the rest.
import { Gauge, set } from "./js-boundary-field-read-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  const g = new Gauge();
  try { line.push(set(g, v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(((g as any).level = v, tsShow(g.bump()))); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
