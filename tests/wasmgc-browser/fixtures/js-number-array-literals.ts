// @native-only: the engine dyn model has no iterator for an untyped array (iterNew); the unboxed arrays pinned here are native-dyn values
// Array literals of numbers stored through untyped values hold their elements unboxed; every array operation, a
// write of another kind of value, a hole, a length change, or a freeze answers exactly as JavaScript does.
import { run, crossing } from "./js-number-array-literals-helper.js";
console.log(run());
const c = crossing() as unknown as number[];
console.log(c.length, c[0], Object.is(c[1], -0), c.map((x) => x + 1).join(","));
