// Straight-line arithmetic over constant-index elements of untyped arrays (a matrix product, a point through a matrix) is
// versioned as a whole: one guard for its arrays and outside values, then plain f64 code (backend/wasmgc/number-runs.ts).
// Whatever fails the guard takes the ordinary code, and undefined elements, which the guard does not look for, count as NaN
// in arithmetic and stay undefined where they are only copied.
// @hits(native,native-any): ^\$hit\.number\.run$
import { run } from "./js-number-runs-helper.js";
run((line: string) => console.log(line));
