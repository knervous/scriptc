// isNaN and isFinite in JavaScript convert a string, boolean, null or undefined argument as Number(x) does
// (frontend/lowering/lower-calls.ts, convertsToNumberInJs).
import { numberGlobals } from "./js-number-globals-coerce-helper.js";
console.log(numberGlobals());
