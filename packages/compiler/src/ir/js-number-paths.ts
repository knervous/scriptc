/** Number paths in untyped JavaScript (browser native dyn): number shadows for dynamic class fields and captured or
 * local lets (backend/wasmgc/number-shadows.ts), number clones of functions with untyped parameters
 * (number-clones-wasmgc.ts), and dyn class fields for JavaScript fields the checker infers as numbers
 * (frontend/lowering/lower-classes.ts). On by default; SCRIPTC_NO_JS_NUMBER_PATHS=1 turns them off (an A/B switch).
 * The one place every half reads. */
export function jsNumberPathsEnabled(): boolean {
  return typeof process === "undefined" || process.env?.["SCRIPTC_NO_JS_NUMBER_PATHS"] !== "1";
}
