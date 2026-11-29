// @known-defect(engine,native,native-any): a closure or method returning a captured let checks its result against the let's inferred number type and throws a TypeError for a value an untyped write stored there; JavaScript returns it.
// @known-defect-expect: stdout: threw TypeError
// A closure returning a captured let that started as a number returns whatever an untyped write stored there.
import { holder } from "./js-boundary-ret-closure-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  const h = holder();
  try { line.push((h.put(v), h.shown())); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(h.read())); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(tsShow(h.peek())); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
