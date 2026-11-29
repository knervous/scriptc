// Untyped arithmetic over BigInts passed to JavaScript parameters: one whose default is a number, ones with a JSDoc number type, and what their functions compute from them.
import { run, runDocumented, runForwarded, runMethod } from "./js-bigint-jsdoc-number-parameter-helper.js";
const show = (v: unknown[]): string => v.map((x) => (typeof x === "bigint" ? `${x}n` : String(x))).join(",");
const rows: unknown[][] = [[3, 4], [3n, 4n]];
const cases: [string, (a: unknown, b: unknown) => unknown][] = [
  ["default", run], ["documented", runDocumented], ["forwarded", runForwarded], ["method", runMethod],
];
for (let i = 0; i < rows.length; i++) {
  const a = rows[i]![0], b = rows[i]![1];
  for (const [name, f] of cases) {
    try { console.log(`${name} ${show(f(a, b) as unknown[])}`); } catch (e) { console.log(`${name} threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  }
}
