// An array's named properties (`list.label`, `list["2.5"]`) read back through computed string keys.
import { readBack } from "./known-array-named-computed-helper.js";
console.log(readBack());
