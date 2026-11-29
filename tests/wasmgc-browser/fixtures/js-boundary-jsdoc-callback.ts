// A JSDoc callback type is not a run-time contract: the callback sees the argument it was given.
import { each, run } from "./js-boundary-jsdoc-callback-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
const tsShow = (v: unknown): string => typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v);
for (const v of values) {
  const line: string[] = [];
  try { line.push(run(v)); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push(each((n: any) => tsShow(n), v)); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
