/* A double as an int32, for a test that then compares it with the double.
 *
 * `i32.trunc_sat_f64_s` is one instruction on arm64 only. On x64 V8 rounds, converts, converts back and compares before
 * it has the saturated value, and the test at the site then converts and compares once more: 2 to 8 ns an index. Adding
 * 1.5 * 2^52 to a double leaves its integer value in the low bits of the sum's significand, so an int32's 32 bits are the
 * sum's low word. Any other double leaves some other int32 there, which never equals it: the site's comparison
 * (`f64.convert_i32_s` of the result against the double, or their bits where -0 must differ) decides as before. */
import binaryenModule from "binaryen";

/** 1.5 * 2^52: every int32 added to it lies in [2^52, 2^53), where doubles are the integers. */
const BIAS = 6755399441055744;

/** The int32 an f64 expression is, or an int32 that differs from it when it is none. Also the low 32 bits of any integer
 * within 2^51, so a uint32's. Fractions round here and truncate under trunc_sat: use it only where the value is compared
 * with the double afterwards, or the double is known to be an integer.
 * SCRIPTC_WASMGC_NO_FAST_INT_TESTS=1 keeps the saturating truncations (an A/B switch). */
export const int32Candidate = (m: binaryenModule.Module): ((x: number) => number) => {
  if (!fastIntTests()) return (x) => m.i32.trunc_s_sat.f64(x);
  return (x) => {
    // A 32-bit integer widened on the spot is its own candidate (wasm-opt folds trunc_sat(convert(i)), not the sum).
    if (binaryenModule.getExpressionId(x) === binaryenModule.UnaryId) {
      const { op, value } = binaryenModule.getExpressionInfo(x) as binaryenModule.UnaryInfo;
      if (op === binaryenModule.ConvertSInt32ToFloat64 || op === binaryenModule.ConvertUInt32ToFloat64) return value;
    }
    return m.i32.wrap(m.i64.reinterpret(m.f64.add(x, m.f64.const(BIAS))));
  };
};

export const fastIntTests = (): boolean => !(typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_FAST_INT_TESTS"] === "1");
