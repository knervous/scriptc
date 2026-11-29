// A `let` that a numeric tuple element defines can later hold any value an untyped write gives it: a numeric or other
// string, undefined, an object with valueOf (called once per arithmetic use), null, a boolean and a BigInt are stored
// and read back unchanged, and arithmetic on them coerces (or throws) as JavaScript's does.
import { makeDial } from "./dyn-numeric-let-untyped-writes-helper.js";

const dial: any = makeDial();
dial.value = 4;
console.log(dial.value, typeof dial.value, dial.doubled);
let seen = 0;
const counted = { valueOf() { seen++; return 7; } };
const values: any[] = ["0.5", "abc", undefined, counted, null, true, 5n];
for (const v of values) {
  try { dial.value = v; console.log(String(dial.value), typeof dial.value, String(dial.doubled)); } catch (e) { console.log("threw", (e as Error).name, (e as Error).message); }
}
console.log("valueOf calls", seen, "getter calls", dial.calls);
