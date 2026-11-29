// @known-defect(engine,native,native-any): a JavaScript class field the constructor sets to a number is a number slot: an untyped write of another value throws a TypeError, and so does a method returning the field; JavaScript stores and returns it.
// @known-defect-expect: stdout: threw TypeError
// A method returning a field that the constructor set to a number returns any value an untyped write stored there.
import { Cell, store } from "./js-boundary-ret-field-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  const c = new Cell();
  try { line.push(store(c, v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(c.val())); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(c.twice())); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(((c as any).v = v, tsShow(c.val()))); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
