// Untyped arithmetic over BigInts written to number fields through receivers the checker does not tie to the class.
import { Counter, bump, bumpKeyed, bumpCompound, readBack } from "./js-bigint-number-field-other-receiver-helper.js";
const show = (x: unknown): string => (typeof x === "bigint" ? `${x}n` : String(x));
const rows: unknown[][] = [[3, 4], [3n, 4n]];
for (let i = 0; i < rows.length; i++) {
  const a = rows[i]![0], b = rows[i]![1];
  const c = new Counter();
  for (const [name, f] of [["bump", bump], ["keyed", bumpKeyed], ["compound", bumpCompound]] as const) {
    try { console.log(`${name} ${show(f(c, a, b))}`); } catch (e) { console.log(`${name} threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  }
  try { console.log(`sum ${(readBack(c) as unknown[]).map(show).join(",")}`); } catch (e) { console.log(`sum threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
}
