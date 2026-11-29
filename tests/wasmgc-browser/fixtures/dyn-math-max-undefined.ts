// @known-defect(native,native-any): Math.max or Math.min over an untyped value that is undefined throws "expected number" instead of answering NaN (ToNumber of undefined)
// @known-defect-expect: stdout: throw expected number
// An untyped element read past the end is undefined, and Math.max and Math.min convert it with ToNumber: NaN.
import { largest, smallest } from "./dyn-math-max-undefined-helper.js";
const t = (f: () => unknown) => { try { return String(f()); } catch (e: any) { return "throw " + e.message; } };
console.log(t(() => largest([1, 2, 3, 4], [5, 6, 7, 8])), t(() => largest([1, 2], [3])));
console.log(t(() => smallest([1, 2, 3, 4], [5, 6, 7, 8])), t(() => smallest([1], [])));
