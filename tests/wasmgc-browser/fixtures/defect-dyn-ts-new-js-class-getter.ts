// @native-only: engine dyn cannot marshal the class values the helper reads
// @known-defect(native): instances of a helper's JavaScript class that TypeScript constructs and hands back untyped read their getter as undefined in the helper
// @known-defect-expect: stdout: undefined:undefined
// TypeScript constructs instances of a JavaScript class from a helper and passes them back in an untyped array: the
// helper's reads of the class's getter answer the field values.
import { Gauge, describe } from "./defect-dyn-ts-new-js-class-getter-helper.js";
const list: any[] = [];
for (let i = 0; i < 4; i++) list.push(new Gauge(i * 2));
console.log(describe(list));
