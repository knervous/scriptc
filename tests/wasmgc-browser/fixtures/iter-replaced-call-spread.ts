// @known-defect(engine, native, native-any): a JS call spread over a compiled array runs a replaced Array.prototype[Symbol.iterator] twice (js.iterator opens one iterator and js.spreadValues a second), so a reversing replacement cancels out
// @known-defect-expect: stdout: spread pqr opened 2
// A spread in a call runs the array iteration protocol once: with a replacement that yields elements last to first,
// the callee sees them reversed, and the replacement was opened once.
import { backwards, engineOrder, opened, spreadInto } from "./iter-replaced-call-spread-helper.js";
const before = spreadInto(["p", "q", "r"]);
const openedBefore = opened();
backwards();
const during = spreadInto(["p", "q", "r"]);
const openedDuring = opened();
engineOrder();
console.log(`before ${before} opened ${openedBefore}`);
console.log(`spread ${during} opened ${openedDuring}`);
