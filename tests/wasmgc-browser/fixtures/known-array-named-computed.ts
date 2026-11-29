// @known-defect(native,native-any): a computed string-key read of an array's named property (`list[k]`, `list["label"]`, `list["2.5"]`) answers undefined; `list.label` reads it
// @known-defect-expect: stdout: L||||10|2
// An array's named properties (`list.label`, `list["2.5"]`) read back through computed string keys.
import { readBack } from "./known-array-named-computed-helper.js";
console.log(readBack());
