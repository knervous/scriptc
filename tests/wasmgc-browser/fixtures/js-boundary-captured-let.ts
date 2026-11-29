// A captured JavaScript let that started as a number holds any value an untyped write gives it.
import { counter } from "./js-boundary-captured-let-helper.js";

let calls = 0;
const values: any[] = [3, "0.5", "abc", undefined, { valueOf() { calls++; return 7; } }, null, true, 10n, NaN, -0, Infinity];
for (const v of values) {
  const line: string[] = [];
  const k = counter();
  try { line.push((k.set(v), k.look())); } catch (e) { line.push("threw " + (e as Error).name); }
  try { line.push((k.add(), k.look())); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
console.log("valueOf calls", calls);
