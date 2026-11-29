// @known-defect(native,native-any): Reflect.deleteProperty of a declared field of a compiled JavaScript class instance throws "Cannot delete property … of a compiled … instance"; JavaScript deletes it. A computed key on an untyped value (`delete o[k]`) works.
// @native-only: engine dyn refuses deleting a compiled class instance's field
// @known-defect-expect: run: exit:1 Cannot delete property
// Deleting a declared field of a JavaScript class instance through Reflect removes it: `in` and the instance's keys
// stop listing it.
import { run } from "./defect-dyn-class-field-delete-helper.js";
run((line: string) => console.log(line));
