// A package's own CommonJS module as a value: re-exported whole (`exports.CST = cst`), held in an object, listed. The
// constant `merge` is written twice, so both writes and what they reach stay together.
import { check, CST, names } from "cjsobj";
export function run(): void {
  console.log(names(), check());
  console.log(typeof CST, CST.n, JSON.stringify(Object.keys(CST)));
}
