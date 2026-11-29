// Untyped arithmetic over BigInts written into elements of class fields that hold numbers (one with a JSDoc number[] type).
import { Grid, Doc } from "./js-bigint-number-element-field-helper.js";
const show = (v: unknown[]): string => v.map((x) => (typeof x === "bigint" ? `${x}n` : String(x))).join(",");
const rows: unknown[][] = [[3, 4], [3n, 4n]];
for (let i = 0; i < rows.length; i++) {
  const a = rows[i]![0], b = rows[i]![1];
  try { console.log(show(new Grid().fill(a, b) as unknown[])); } catch (e) { console.log(`threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  try { console.log(show(new Doc().fill(a, b) as unknown[])); } catch (e) { console.log(`documented threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
}
